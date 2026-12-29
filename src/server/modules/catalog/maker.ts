import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../db/client";
import { designs, listings, listingTags, makerProfiles, mediaAssets } from "../../db/schema";
import { videoUrls } from "../video";
import { AppError, forbidden, invalid, notFound, type FieldErrors } from "../../errors";
import { normalizeCity, shortCode, tidyCity } from "../../lib/text";
import type { Ctx } from "../../ports";
import { MEDIA_PUBLIC_BUCKET } from "../../env";
import { audit } from "../audit";
import { hasPublicContact, isCheckViolation, isUniqueViolation, requireMaker, type Actor } from "../makers";

// ---------------------------------------------------------------------------
// Input — everything optional while drafting; publish checks completeness.
// ---------------------------------------------------------------------------

export const listingInput = z
  .object({
    heading: z.string().trim().max(80, "80 characters max").nullish(),
    description: z.string().trim().max(256, "256 characters max").nullish(),
    sellingType: z.enum(["ready_made", "made_to_order"]).nullish(),
    priceKind: z.enum(["fixed", "starting", "quote"]).nullish(),
    /** Whole kobo (₦1 = 100). Integer to avoid float money. */
    amountMinor: z.number().int().min(0).max(100_000_000_00).nullish(),
    currency: z.string().length(3).toUpperCase().optional(),
    priceCovers: z.enum(["complete_garment", "sewing_labour", "design_embroidery", "pattern"]).nullish(),
    city: z.string().trim().max(60).nullish(),
    tags: z.array(z.enum(["embroidery", "sewing_patterns"])).max(2).optional(),
    designId: z.uuid().nullish(),
  })
  .strict();

export type ListingInput = z.infer<typeof listingInput>;

function toColumns(input: ListingInput) {
  const c: Partial<typeof listings.$inferInsert> = {};
  if (input.heading !== undefined) c.heading = input.heading || null;
  if (input.description !== undefined) c.description = input.description || null;
  if (input.sellingType !== undefined) c.sellingType = input.sellingType ?? null;
  if (input.priceKind !== undefined) c.priceKind = input.priceKind ?? null;
  if (input.amountMinor !== undefined) c.amountMinor = input.amountMinor ?? null;
  if (input.currency !== undefined) c.currency = input.currency;
  if (input.priceCovers !== undefined) c.priceCovers = input.priceCovers ?? null;
  if (input.city !== undefined) {
    const city = input.city ? tidyCity(input.city) : null;
    if (city !== null && city.length < 2) throw invalid({ city: "Enter a city" });
    c.cityDisplay = city;
    c.cityNorm = city ? normalizeCity(city) : null;
  }
  if (input.designId !== undefined) c.designId = input.designId ?? null;
  // "Price on request" never carries an amount
  if (c.priceKind === "quote") c.amountMinor = null;
  return c;
}

async function assertDesignUsable(db: Tx, makerId: string, designId: string | null | undefined) {
  if (!designId) return;
  const d = await db.select({ by: designs.createdByMakerId }).from(designs).where(eq(designs.id, designId)).limit(1);
  if (!d[0] || d[0].by !== makerId) throw invalid({ designId: "Choose one of your design credits." });
}

async function replaceTags(db: Tx, listingId: string, tags: ListingInput["tags"]) {
  if (tags === undefined) return;
  await db.delete(listingTags).where(eq(listingTags.listingId, listingId));
  const unique = [...new Set(tags)];
  if (unique.length) await db.insert(listingTags).values(unique.map((tag) => ({ listingId, tag })));
}

function mapDbError(e: unknown): never {
  const check = isCheckViolation(e);
  if (check === "listings_amount_matches_kind") throw invalid({ amountMinor: "Enter a price for fixed or starting prices." });
  if (check) throw invalid({ _: `Invalid value (${check}).` });
  throw e;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createDraft(ctx: Ctx, actor: Actor | null, raw: unknown = {}) {
  requireMaker(actor);
  const input = listingInput.parse(raw ?? {});
  await assertDesignUsable(ctx.db, actor.makerId, input.designId);
  try {
    return await ctx.db.transaction(async (tx) => {
      // 11 chars over a 56-symbol alphabet ≈ 1.7e19 codes; a clash surfaces as a retryable 409.
      const [row] = await tx
        .insert(listings)
        .values({ ...toColumns(input), slug: shortCode(), makerId: actor.makerId, status: "draft" })
        .returning();
      await replaceTags(tx, row.id, input.tags);
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e, "listings_slug_key")) throw new AppError("conflict", "Please retry.");
    mapDbError(e);
  }
}

/** Loads a listing for its owner, or explains precisely why not. */
async function loadOwned(db: Tx, actor: Actor & { makerId: string }, listingId: string, lock = false) {
  if (!z.uuid().safeParse(listingId).success) throw notFound("Listing not found");
  const q = db.select().from(listings).where(eq(listings.id, listingId)).limit(1);
  const [row] = lock ? await q.for("update") : await q;
  if (!row) throw notFound("Listing not found");
  if (row.makerId !== actor.makerId) throw forbidden("You can only change your own posts.");
  return row;
}

/**
 * Edit with optimistic concurrency: the caller sends the version it last saw
 * (HTTP If-Match). A stale version gets 412 so two tabs can't overwrite each other.
 */
export async function updateListing(
  ctx: Ctx,
  actor: Actor | null,
  listingId: string,
  expectedVersion: number | null,
  raw: unknown,
) {
  requireMaker(actor);
  if (expectedVersion == null) {
    throw new AppError("precondition_required", "Send the listing version you edited (If-Match header).");
  }
  const input = listingInput.parse(raw ?? {});
  await assertDesignUsable(ctx.db, actor.makerId, input.designId);

  const result = await ctx.db
    .transaction(async (tx) => {
      const current = await loadOwned(tx, actor, listingId, true);
      if (current.status === "hidden_for_review" || current.status === "removed") {
        throw new AppError("conflict", "This post is under review and can't be edited right now.");
      }
      if (current.version !== expectedVersion) {
        throw new AppError("precondition_failed", "This post changed somewhere else. Reload to see the latest version.", undefined, {
          currentVersion: current.version,
        });
      }
      const cols = toColumns(input);
      // A live post must stay publishable after the edit.
      if (current.status === "published") {
        const merged = { ...current, ...cols };
        const errs = completenessErrors(merged);
        if (Object.keys(errs).length) throw invalid(errs, "A live post still needs these fields.");
      }
      const [row] = await tx
        .update(listings)
        .set({ ...cols, version: sql`${listings.version} + 1`, updatedAt: new Date() })
        .where(and(eq(listings.id, listingId), eq(listings.version, expectedVersion)))
        .returning();
      await replaceTags(tx, listingId, input.tags);
      return row;
    })
    .catch(mapDbError);

  if (result.status === "published") ctx.publicChanged("soon");
  return result;
}

function completenessErrors(l: {
  priceKind: string | null;
  amountMinor: number | null;
  priceCovers: string | null;
  cityNorm: string | null;
}): FieldErrors {
  const e: FieldErrors = {};
  if (!l.priceKind) e.priceKind = "Choose fixed price, starting price or price on request.";
  else if (l.priceKind !== "quote" && l.amountMinor == null) e.amountMinor = "Enter the price.";
  if (!l.priceCovers) e.priceCovers = "Say what the price covers.";
  if (!l.cityNorm) e.city = "Add the city for this post.";
  return e;
}

/**
 * Publish: the backend checks everything, whatever the UI did.
 * Needs: verified phone, a public contact, ≥1 ready photo, price type (+amount), price scope, city.
 */
export async function publishListing(ctx: Ctx, actor: Actor | null, listingId: string) {
  requireMaker(actor);
  const row = await ctx.db.transaction(async (tx) => {
    const current = await loadOwned(tx, actor, listingId, true);
    if (current.status === "published") return current; // idempotent
    if (current.status !== "draft") {
      throw new AppError("conflict", "This post is under review and can't be republished by its maker.");
    }

    const errors = completenessErrors(current);
    if (!actor.phoneVerified) errors.phone = "Verify your phone number (Tier 1) before going live.";
    if (!(await hasPublicContact(tx, actor.makerId))) {
      errors.contact = "Add a WhatsApp, phone or Instagram contact to your profile.";
    }
    const media = await tx.execute<{ ready: number; working: number }>(sql`
      select count(*) filter (where state = 'ready')::int as ready,
             count(*) filter (where state in ('pending', 'processing'))::int as working
      from media_assets where listing_id = ${listingId} and kind = 'image'`);
    const { ready, working } = media[0] ?? { ready: 0, working: 0 };
    if (Number(ready) < 1) {
      errors.photos = Number(working) > 0 ? "Your photo is still processing — try again in a moment." : "Add at least one photo.";
    }
    if (Object.keys(errors).length) throw invalid(errors, "This post isn't ready to publish yet.");

    const [published] = await tx
      .update(listings)
      .set({
        status: "published",
        publishedAt: current.publishedAt ?? new Date(),
        version: sql`${listings.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(listings.id, listingId))
      .returning();
    await audit(tx, { actorAccountId: actor.accountId, action: "listing.publish", entity: "listing", entityId: listingId });
    return published;
  });
  ctx.publicChanged("soon");
  return row;
}

export async function unpublishListing(ctx: Ctx, actor: Actor | null, listingId: string) {
  requireMaker(actor);
  const row = await ctx.db.transaction(async (tx) => {
    const current = await loadOwned(tx, actor, listingId, true);
    if (current.status === "draft") return current;
    if (current.status !== "published") throw new AppError("conflict", "This post is under review.");
    const [r] = await tx
      .update(listings)
      .set({ status: "draft", version: sql`${listings.version} + 1`, updatedAt: new Date() })
      .where(eq(listings.id, listingId))
      .returning();
    await audit(tx, { actorAccountId: actor.accountId, action: "listing.unpublish", entity: "listing", entityId: listingId });
    return r;
  });
  ctx.publicChanged();
  return row;
}

// ---------------------------------------------------------------------------
// Owner reads (include drafts, processing/failed photos, status, version)
// ---------------------------------------------------------------------------

export async function getOwnerListing(ctx: Ctx, actor: Actor | null, listingId: string) {
  requireMaker(actor);
  const l = await loadOwned(ctx.db, actor, listingId);
  return ownerView(ctx, l);
}

export async function listMyListings(ctx: Ctx, actor: Actor | null) {
  requireMaker(actor);
  const rows = await ctx.db
    .select()
    .from(listings)
    .where(eq(listings.makerId, actor.makerId))
    .orderBy(desc(listings.updatedAt))
    .limit(200);
  if (!rows.length) return [];
  // Two queries for the whole page (not two per post): many parallel queries
  // through Supabase's transaction pooler can stall the connection pool.
  const ids = rows.map((l) => l.id);
  const media = await ctx.db
    .select()
    .from(mediaAssets)
    .where(inArray(mediaAssets.listingId, ids))
    .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));
  const tags = await ctx.db.select().from(listingTags).where(inArray(listingTags.listingId, ids));
  return rows.map((l) =>
    toOwnerView(
      ctx,
      l,
      media.filter((m) => m.listingId === l.id),
      tags.filter((t) => t.listingId === l.id).map((t) => t.tag),
    ),
  );
}

async function ownerView(ctx: Ctx, l: typeof listings.$inferSelect) {
  const media = await ctx.db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.listingId, l.id))
    .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt));
  const tags = await ctx.db.select({ tag: listingTags.tag }).from(listingTags).where(eq(listingTags.listingId, l.id));
  return toOwnerView(ctx, l, media, tags.map((t) => t.tag));
}

function toOwnerView(
  ctx: Ctx,
  l: typeof listings.$inferSelect,
  media: (typeof mediaAssets.$inferSelect)[],
  tags: (typeof listingTags.$inferSelect)["tag"][],
) {
  return {
    id: l.id,
    slug: l.slug,
    status: l.status,
    version: l.version,
    heading: l.heading,
    description: l.description,
    sellingType: l.sellingType,
    priceKind: l.priceKind,
    amountMinor: l.amountMinor,
    currency: l.currency,
    priceCovers: l.priceCovers,
    city: l.cityDisplay,
    tags,
    designId: l.designId,
    likeCount: l.likeCount,
    publishedAt: l.publishedAt?.toISOString() ?? null,
    updatedAt: l.updatedAt.toISOString(),
    media: media.map((m) => ({
      id: m.id,
      kind: m.kind,
      state: m.state,
      altText: m.altText,
      sortOrder: m.sortOrder,
      failureReason: m.failureReason,
      src:
        m.kind === "image" && m.variants
          ? Object.fromEntries(Object.entries(m.variants).map(([w, k]) => [w, ctx.storage.publicUrl(MEDIA_PUBLIC_BUCKET(), k)]))
          : null,
      video: m.kind === "video" && m.state === "ready" ? videoUrls(m.variants) : null,
      durationSeconds: m.durationMs == null ? null : Math.round(m.durationMs / 1000),
    })),
  };
}

// ---------------------------------------------------------------------------
// Design credits (optional; never ownership)
// ---------------------------------------------------------------------------

const designInput = z
  .object({
    title: z.string().trim().min(2, "Give the design a name").max(80, "80 characters max"),
    creditedMakerHandle: z.string().trim().toLowerCase().max(40).nullish(),
    creditedName: z.string().trim().min(2, "At least 2 characters").max(80, "80 characters max").nullish(),
  })
  .refine((d) => d.creditedMakerHandle || d.creditedName, {
    message: "Credit a Fashionista maker or type the designer's name.",
    path: ["creditedName"],
  });

/** A maker's own design credits, ready to show: "Original design by <creditName>". */
export interface MyDesign {
  id: string;
  title: string;
  creditName: string;
  creditHandle: string | null;
  createdAt: string;
}

async function loadMyDesigns(db: Tx, makerId: string, id?: string): Promise<MyDesign[]> {
  const rows = await db
    .select({
      id: designs.id,
      title: designs.title,
      creditedName: designs.creditedName,
      creditHandle: makerProfiles.handle,
      creditMakerName: makerProfiles.displayName,
      createdAt: designs.createdAt,
    })
    .from(designs)
    .leftJoin(makerProfiles, eq(makerProfiles.id, designs.creditedMakerId))
    .where(id ? and(eq(designs.createdByMakerId, makerId), eq(designs.id, id)) : eq(designs.createdByMakerId, makerId))
    .orderBy(desc(designs.createdAt));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    creditName: r.creditMakerName ?? r.creditedName ?? "",
    creditHandle: r.creditHandle,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createDesign(ctx: Ctx, actor: Actor | null, raw: unknown): Promise<MyDesign> {
  requireMaker(actor);
  const input = designInput.parse(raw);
  let creditedMakerId: string | null = null;
  if (input.creditedMakerHandle) {
    const handle = input.creditedMakerHandle.replace(/^@/, "");
    if (handle === actor.makerHandle) throw invalid({ creditedMakerHandle: "That's you. Your own designs don't need a credit." });
    const m = await ctx.db.select({ id: makerProfiles.id }).from(makerProfiles).where(eq(makerProfiles.handle, handle)).limit(1);
    if (!m[0]) throw invalid({ creditedMakerHandle: "No maker with that handle." });
    creditedMakerId = m[0].id;
  }
  const [d] = await ctx.db
    .insert(designs)
    .values({
      createdByMakerId: actor.makerId,
      title: input.title,
      creditedMakerId,
      // A linked maker is credited by their current name; a typed name is only for people not on Fashionista.
      creditedName: creditedMakerId ? null : (input.creditedName ?? null),
    })
    .returning({ id: designs.id });
  return (await loadMyDesigns(ctx.db, actor.makerId, d.id))[0];
}

export async function listMyDesigns(ctx: Ctx, actor: Actor | null): Promise<MyDesign[]> {
  requireMaker(actor);
  return loadMyDesigns(ctx.db, actor.makerId);
}
