import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import sharp from "sharp";
import { listings, makerProfiles, mediaAssets } from "../db/schema";
import { AppError, forbidden, invalid, notFound } from "../errors";
import { MEDIA_ORIGINALS_BUCKET, MEDIA_PUBLIC_BUCKET } from "../env";
import type { Ctx } from "../ports";
import { enqueue, type JobRow } from "./jobs";
import { requireMaker, type Actor } from "./makers";
import { completeVideoUpload, removeVideoObjects, retryVideo, videoUrls } from "./video";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PHOTOS_PER_LISTING = 10;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const VARIANT_WIDTHS = [320, 640, 1080] as const;
/** Banners run the full width of the maker page, up to ~1000 px wide on a laptop screen. */
export const BANNER_WIDTHS = [640, 1080, 1600] as const;
/** A banner is a wide strip: anything narrower than this looks blurry stretched across a phone. */
export const MIN_BANNER_WIDTH = 600;
export const MIN_EDGE_PX = 300;
export const PROCESS_JOB = "media.process";

const reserveInput = z.discriminatedUnion("purpose", [
  z.object({
    purpose: z.literal("listing"),
    listingId: z.uuid(),
    contentType: z.enum(ACCEPTED_TYPES, { message: "Use a JPEG, PNG or WebP photo." }),
    byteSize: z.number().int().positive().max(MAX_UPLOAD_BYTES, "Photos must be 10 MB or smaller."),
    altText: z.string().trim().max(200).optional(),
  }),
  z.object({
    purpose: z.enum(["logo", "banner"]),
    contentType: z.enum(ACCEPTED_TYPES, { message: "Use a JPEG, PNG or WebP image." }),
    byteSize: z.number().int().positive().max(MAX_UPLOAD_BYTES, "Images must be 10 MB or smaller."),
  }),
]);

/**
 * Step 1 — reserve: check ownership, create the asset row, return a short-lived
 * signed URL. The browser then PUTs the bytes straight to private storage;
 * they never pass through our API.
 */
export async function reserveUpload(ctx: Ctx, actor: Actor | null, raw: unknown) {
  requireMaker(actor);
  const input = reserveInput.parse(raw);

  const asset = await ctx.db.transaction(async (tx) => {
    let sortOrder = 0;
    if (input.purpose === "listing") {
      const [l] = await tx.select().from(listings).where(eq(listings.id, input.listingId)).for("update").limit(1);
      if (!l) throw notFound("Listing not found");
      if (l.makerId !== actor.makerId) throw forbidden("You can only add photos to your own posts.");
      if (l.status !== "draft" && l.status !== "published") throw new AppError("conflict", "This post is under review.");
      const [{ n, maxSort }] = await tx.execute<{ n: number; maxSort: number | null }>(sql`
        select count(*)::int as n, max(sort_order) as "maxSort"
        from media_assets where listing_id = ${input.listingId} and state <> 'failed'
        and kind = 'image'`);
      if (Number(n) >= MAX_PHOTOS_PER_LISTING) throw invalid({ photos: `Up to ${MAX_PHOTOS_PER_LISTING} photos per post.` });
      const [{ top }] = await tx.execute<{ top: number | null }>(sql`
        select max(sort_order) as top from media_assets where listing_id = ${input.listingId} and state <> 'failed'`);
      sortOrder = Math.max(maxSort ?? -1, top ?? -1) + 1;
    }
    const id = crypto.randomUUID();
    const [row] = await tx
      .insert(mediaAssets)
      .values({
        id,
        makerId: actor.makerId,
        listingId: input.purpose === "listing" ? input.listingId : null,
        purpose: input.purpose,
        kind: "image",
        state: "pending",
        originalKey: `${actor.makerId}/${id}/original`,
        contentType: input.contentType,
        byteSize: input.byteSize,
        altText: input.purpose === "listing" ? (input.altText ?? null) : null,
        sortOrder,
      })
      .returning();
    return row;
  });

  const { signedUrl, token } = await ctx.storage.createSignedUpload(MEDIA_ORIGINALS_BUCKET(), asset.originalKey);
  return {
    assetId: asset.id,
    bucket: MEDIA_ORIGINALS_BUCKET(),
    path: asset.originalKey,
    uploadUrl: signedUrl,
    token,
    contentType: asset.contentType,
    maxBytes: MAX_UPLOAD_BYTES,
  };
}

async function loadOwnedAsset(ctx: Ctx, actor: Actor & { makerId: string }, assetId: string) {
  if (!z.uuid().safeParse(assetId).success) throw notFound("Photo not found");
  const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)).limit(1);
  if (!a) throw notFound("Photo not found");
  if (a.makerId !== actor.makerId) throw forbidden("Not your photo.");
  return a;
}

/**
 * Step 2 — complete: confirm the object really exists and is within limits,
 * then queue processing. Idempotent: calling twice queues once.
 */
export async function completeUpload(ctx: Ctx, actor: Actor | null, assetId: string) {
  requireMaker(actor);
  const a = await loadOwnedAsset(ctx, actor, assetId);
  if (a.kind === "video") return completeVideoUpload(ctx, a);
  if (a.state === "processing" || a.state === "ready") return { assetId: a.id, state: a.state };
  if (a.state === "failed") throw new AppError("conflict", "This upload failed. Retry processing or upload a new photo.");

  const stat = await ctx.storage.stat(MEDIA_ORIGINALS_BUCKET(), a.originalKey);
  if (!stat) throw new AppError("conflict", "We didn't receive the photo yet. Please upload it again.");
  if (stat.size > MAX_UPLOAD_BYTES) {
    await markFailed(ctx, a.id, "File is larger than 10 MB.");
    throw invalid({ photos: "Photos must be 10 MB or smaller." });
  }

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(mediaAssets)
      .set({ state: "processing", byteSize: stat.size || a.byteSize, updatedAt: new Date() })
      .where(and(eq(mediaAssets.id, a.id), eq(mediaAssets.state, "pending")));
    await enqueue(tx, PROCESS_JOB, { assetId: a.id }, `${PROCESS_JOB}:${a.id}`);
  });
  return { assetId: a.id, state: "processing" as const };
}

/** Maker-triggered retry after a failure. Never touches the draft itself. */
export async function retryProcessing(ctx: Ctx, actor: Actor | null, assetId: string) {
  requireMaker(actor);
  const a = await loadOwnedAsset(ctx, actor, assetId);
  if (a.kind === "video") return retryVideo(ctx, a);
  if (a.state !== "failed") return { assetId: a.id, state: a.state };
  const stat = await ctx.storage.stat(MEDIA_ORIGINALS_BUCKET(), a.originalKey);
  if (!stat) {
    // Bytes never arrived: let the browser upload again to the same slot.
    await ctx.db.update(mediaAssets).set({ state: "pending", failureReason: null, updatedAt: new Date() }).where(eq(mediaAssets.id, a.id));
    const { signedUrl, token } = await ctx.storage.createSignedUpload(MEDIA_ORIGINALS_BUCKET(), a.originalKey);
    return { assetId: a.id, state: "pending" as const, uploadUrl: signedUrl, token, path: a.originalKey };
  }
  await ctx.db.transaction(async (tx) => {
    await tx.update(mediaAssets).set({ state: "processing", failureReason: null, updatedAt: new Date() }).where(eq(mediaAssets.id, a.id));
    await enqueue(tx, PROCESS_JOB, { assetId: a.id }, `${PROCESS_JOB}:${a.id}`);
  });
  return { assetId: a.id, state: "processing" as const };
}

export async function getAssetStatus(ctx: Ctx, actor: Actor | null, assetId: string) {
  requireMaker(actor);
  const a = await loadOwnedAsset(ctx, actor, assetId);
  if (a.kind === "video") {
    const urls = a.state === "ready" ? videoUrls(a.variants) : null;
    return { assetId: a.id, kind: a.kind, state: a.state, failureReason: a.failureReason, src: null, video: urls };
  }
  return {
    assetId: a.id,
    kind: a.kind,
    state: a.state,
    failureReason: a.failureReason,
    src: a.variants
      ? Object.fromEntries(Object.entries(a.variants).map(([w, k]) => [w, ctx.storage.publicUrl(MEDIA_PUBLIC_BUCKET(), k)]))
      : null,
  };
}

const updateAssetInput = z.object({
  altText: z.string().trim().max(200).nullish(),
  sortOrder: z.number().int().min(0).max(100).optional(),
});

export async function updateAsset(ctx: Ctx, actor: Actor | null, assetId: string, raw: unknown) {
  requireMaker(actor);
  const a = await loadOwnedAsset(ctx, actor, assetId);
  const input = updateAssetInput.parse(raw);
  const [row] = await ctx.db
    .update(mediaAssets)
    .set({
      ...(input.altText !== undefined ? { altText: input.altText || null } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      updatedAt: new Date(),
    })
    .where(eq(mediaAssets.id, a.id))
    .returning();
  if (a.listingId) ctx.publicChanged("soon");
  return { assetId: row.id, altText: row.altText, sortOrder: row.sortOrder };
}

/** A live post can't lose its last ready photo. */
export async function deleteAsset(ctx: Ctx, actor: Actor | null, assetId: string) {
  requireMaker(actor);
  const a = await loadOwnedAsset(ctx, actor, assetId);
  await ctx.db.transaction(async (tx) => {
    if (a.listingId) {
      const [l] = await tx.select().from(listings).where(eq(listings.id, a.listingId)).for("update").limit(1);
      if (l?.status === "published" && a.state === "ready" && a.kind === "image") {
        const [{ others }] = await tx.execute<{ others: number }>(sql`
          select count(*)::int as others from media_assets
          where listing_id = ${a.listingId} and state = 'ready' and kind = 'image' and id <> ${a.id}`);
        if (Number(others) < 1) throw invalid({ photos: "A live post needs at least one photo. Add another first." });
      }
    }
    await tx.update(makerProfiles).set({ logoAssetId: null }).where(eq(makerProfiles.logoAssetId, a.id));
    await tx.update(makerProfiles).set({ bannerAssetId: null }).where(eq(makerProfiles.bannerAssetId, a.id));
    await tx.delete(mediaAssets).where(eq(mediaAssets.id, a.id));
  });
  // Storage cleanup is best-effort; a lifecycle rule catches anything missed.
  if (a.kind === "video") {
    await removeVideoObjects(ctx, a).catch(() => {});
    if (a.listingId) ctx.publicChanged();
    return { deleted: true };
  }
  const variantKeys = Object.values(a.variants ?? {});
  await Promise.allSettled([
    ctx.storage.remove(MEDIA_ORIGINALS_BUCKET(), [a.originalKey]),
    ctx.storage.remove(MEDIA_PUBLIC_BUCKET(), variantKeys),
  ]);
  if (a.listingId) ctx.publicChanged();
  return { deleted: true };
}

async function markFailed(ctx: Ctx, assetId: string, reason: string) {
  await ctx.db
    .update(mediaAssets)
    .set({ state: "failed", failureReason: reason, updatedAt: new Date() })
    .where(and(eq(mediaAssets.id, assetId), ne(mediaAssets.state, "ready")));
}

// ---------------------------------------------------------------------------
// Worker side
// ---------------------------------------------------------------------------

/** An error retrying won't fix (bad file). */
export class PermanentMediaError extends Error {}

/**
 * Resize one original into mobile-size WebP variants. Idempotent:
 * variant keys are deterministic, so a retry overwrites instead of duplicating.
 */
export async function processImageJob(ctx: Ctx, job: Pick<JobRow, "payload">) {
  const assetId = String(job.payload.assetId ?? "");
  const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)).limit(1);
  if (!a) return; // asset deleted meanwhile — nothing to do
  if (a.state === "ready") return;

  const original = await ctx.storage.download(MEDIA_ORIGINALS_BUCKET(), a.originalKey);
  if (original.length > MAX_UPLOAD_BYTES) throw new PermanentMediaError("File is larger than 10 MB.");

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(original, { limitInputPixels: 50_000_000 }).metadata();
  } catch {
    throw new PermanentMediaError("This file isn't a supported image.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new PermanentMediaError("Use a JPEG, PNG or WebP photo.");
  }
  // EXIF orientation: swap for rotated images so we validate the visible size.
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;
  if (Math.min(width, height) < MIN_EDGE_PX) {
    throw new PermanentMediaError(`Photo is too small — at least ${MIN_EDGE_PX}px on the shortest side.`);
  }
  const banner = a.purpose === "banner";
  if (banner && width < MIN_BANNER_WIDTH) {
    throw new PermanentMediaError(`Banner is too small — at least ${MIN_BANNER_WIDTH}px wide.`);
  }

  const variants: Record<string, string> = {};
  for (const w of banner ? BANNER_WIDTHS : VARIANT_WIDTHS) {
    // .rotate() applies EXIF orientation; sharp drops all metadata (incl. GPS) by default.
    const out = await sharp(original, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    const key = `${a.id}/${w}.webp`;
    await ctx.storage.upload(MEDIA_PUBLIC_BUCKET(), key, out, "image/webp");
    variants[String(w)] = key;
  }

  let replaced: string | null = null;
  await ctx.db.transaction(async (tx) => {
    await tx
      .update(mediaAssets)
      .set({ state: "ready", variants, width, height, failureReason: null, updatedAt: new Date() })
      .where(eq(mediaAssets.id, a.id));
    if (a.purpose === "logo" || a.purpose === "banner") {
      const [before] = await tx
        .select({ logo: makerProfiles.logoAssetId, banner: makerProfiles.bannerAssetId })
        .from(makerProfiles)
        .where(eq(makerProfiles.id, a.makerId))
        .for("update")
        .limit(1);
      replaced = (a.purpose === "logo" ? before?.logo : before?.banner) ?? null;
      await tx
        .update(makerProfiles)
        .set(a.purpose === "logo" ? { logoAssetId: a.id, updatedAt: new Date() } : { bannerAssetId: a.id, updatedAt: new Date() })
        .where(eq(makerProfiles.id, a.makerId));
    }
  });
  // The logo or banner this one replaced: delete it and its files, so old images don't pile up.
  if (replaced && replaced !== a.id) await removeReplacedImage(ctx, replaced).catch(() => {});
}

async function removeReplacedImage(ctx: Ctx, assetId: string) {
  const [old] = await ctx.db
    .delete(mediaAssets)
    .where(and(eq(mediaAssets.id, assetId), inArray(mediaAssets.purpose, ["logo", "banner"])))
    .returning();
  if (!old) return;
  await Promise.allSettled([
    ctx.storage.remove(MEDIA_ORIGINALS_BUCKET(), [old.originalKey]),
    ctx.storage.remove(MEDIA_PUBLIC_BUCKET(), Object.values(old.variants ?? {})),
  ]);
}

/** Called by the worker when a job has permanently failed. Draft stays untouched. */
export async function markAssetFailed(ctx: Ctx, assetId: string, reason: string) {
  await markFailed(ctx, assetId, reason);
}

/** Housekeeping: reservations nobody uploaded to within a day. */
export async function expireAbandonedUploads(ctx: Ctx) {
  const stale = await ctx.db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.state, "pending"), sql`${mediaAssets.createdAt} < now() - interval '1 day'`));
  if (stale.length) {
    await ctx.db
      .update(mediaAssets)
      .set({ state: "failed", failureReason: "Upload never completed.", updatedAt: new Date() })
      .where(inArray(mediaAssets.id, stale.map((s) => s.id)));
  }
  return stale.length;
}
