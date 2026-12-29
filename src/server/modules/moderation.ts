import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { listings, makerNotices, moderationCases } from "../db/schema";
import { AppError, notFound } from "../errors";
import { rateLimit } from "../lib/rate-limit";
import type { Ctx } from "../ports";
import { MEDIA_PUBLIC_BUCKET } from "../env";
import { audit } from "./audit";
import { videoUrls } from "./video";
import type { Guest } from "./engagement";
import { requireMaker, requireModerator, type Actor } from "./makers";

/** Five distinct browsers within one review cycle hide a post for review. */
export const HIDE_THRESHOLD = 5;
export const REVIEW_TARGET_HOURS = 24;
export const REVIEW_LIMIT_HOURS = 78;

const reportInput = z.object({
  reason: z.enum(["spam", "offensive", "not_original", "misleading", "other"]),
  details: z.string().trim().max(300).optional(),
});

/**
 * Report a post. In ONE transaction, with the listing row locked:
 *   dedupe (listing, cycle, browser) → count → at the 5th distinct report
 *   hide for review + open exactly one case + notify the maker.
 * The response is the same whether or not this report counted, so repeat
 * reporters learn nothing.
 */
export async function reportListing(ctx: Ctx, guest: Guest, listingId: string, raw: unknown) {
  const input = reportInput.parse(raw);
  await rateLimit(ctx.db, `report:g:${guest.hash}`, 10, 3600);
  if (guest.ip) await rateLimit(ctx.db, `report:ip:${guest.ip}`, 40, 3600);
  if (!z.uuid().safeParse(listingId).success) throw notFound("This post isn't available.");

  const outcome = await ctx.db.transaction(async (tx) => {
    const [l] = await tx
      .select({ id: listings.id, status: listings.status, reviewCycle: listings.reviewCycle, makerId: listings.makerId })
      .from(listings)
      .where(eq(listings.id, listingId))
      .for("update")
      .limit(1);
    if (!l || l.status !== "published") throw notFound("This post isn't available.");

    const inserted = await tx.execute<{ id: string }>(sql`
      insert into reports (listing_id, review_cycle, guest_hash, reason, details)
      values (${l.id}, ${l.reviewCycle}, ${guest.hash}, ${input.reason}::report_reason, ${input.details ?? null})
      on conflict (listing_id, review_cycle, guest_hash) do nothing
      returning id`);
    if (inserted.length === 0) return { counted: false, hidden: false };

    const [{ report_count }] = await tx.execute<{ report_count: number }>(sql`
      update listings set report_count = report_count + 1 where id = ${l.id} returning report_count`);
    if (Number(report_count) < HIDE_THRESHOLD) return { counted: true, hidden: false };

    await tx
      .update(listings)
      .set({ status: "hidden_for_review", hiddenAt: new Date(), version: sql`${listings.version} + 1`, updatedAt: new Date() })
      .where(eq(listings.id, l.id));
    await tx.execute(sql`
      insert into moderation_cases (listing_id, review_cycle) values (${l.id}, ${l.reviewCycle})
      on conflict (listing_id, review_cycle) do nothing`);
    await tx.insert(makerNotices).values({
      makerId: l.makerId,
      listingId: l.id,
      kind: "listing_hidden",
      message: "Your post was reported several times and is hidden while the Fashionista team reviews it. We aim to review within 24 hours.",
    });
    await audit(tx, { actorAccountId: null, action: "listing.auto_hide", entity: "listing", entityId: l.id, data: { reportCount: report_count } });
    return { counted: true, hidden: true };
  });

  if (outcome.hidden) ctx.publicChanged();
  return { received: true, message: "Thanks — the Fashionista team will take a look.", _internal: outcome };
}

// ---------------------------------------------------------------------------
// Staff queue
// ---------------------------------------------------------------------------

export async function listCases(ctx: Ctx, actor: Actor | null, state: "open" | "restored" | "removed" = "open") {
  requireModerator(actor);
  const rows = await ctx.db.execute<{
    id: string; state: string; opened_at: Date; resolved_at: Date | null; decision_reason: string | null;
    listing_id: string; slug: string; heading: string | null; description: string | null; hidden_at: Date | null;
    price_kind: "fixed" | "starting" | "quote" | null; amount_minor: number | null; currency: string;
    price_covers: string | null; city: string | null; selling_type: string | null;
    maker_handle: string; maker_name: string; reasons: Record<string, number> | null; details: string[] | null;
    photos: { id: string; alt: string | null; v: Record<string, string> }[] | null;
    video: Record<string, string> | null;
  }>(sql`
    select c.id, c.state, c.opened_at, c.resolved_at, c.decision_reason,
           l.id as listing_id, l.slug, l.heading, l.description, l.hidden_at,
           l.price_kind, l.amount_minor, l.currency, l.price_covers, l.city_display as city, l.selling_type,
           m.handle as maker_handle, m.display_name as maker_name,
           (select json_agg(json_build_object('id', a.id, 'alt', a.alt_text, 'v', a.variants) order by a.sort_order, a.created_at)
              from media_assets a
              where a.listing_id = l.id and a.kind = 'image' and a.state = 'ready' and a.variants is not null) as photos,
           (select v.variants from media_assets v
              where v.listing_id = l.id and v.kind = 'video' and v.state = 'ready' limit 1) as video,
           (select json_object_agg(reason, n) from (
              select r.reason, count(*)::int as n from reports r
              where r.listing_id = c.listing_id and r.review_cycle = c.review_cycle group by r.reason) x) as reasons,
           (select array_agg(r.details) filter (where r.details is not null) from reports r
              where r.listing_id = c.listing_id and r.review_cycle = c.review_cycle) as details
    from moderation_cases c
    join listings l on l.id = c.listing_id
    join maker_profiles m on m.id = l.maker_id
    where c.state = ${state}::case_state
    order by c.opened_at asc
    limit 100`);
  const now = Date.now();
  return rows.map((r) => {
    const opened = new Date(r.opened_at).getTime();
    const ageHours = Math.round(((now - opened) / 36e5) * 10) / 10;
    return {
      id: r.id,
      state: r.state,
      openedAt: new Date(r.opened_at).toISOString(),
      resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : null,
      decisionReason: r.decision_reason,
      ageHours,
      targetDueAt: new Date(opened + REVIEW_TARGET_HOURS * 36e5).toISOString(),
      limitDueAt: new Date(opened + REVIEW_LIMIT_HOURS * 36e5).toISOString(),
      overdue: ageHours > REVIEW_LIMIT_HOURS,
      listing: {
        id: r.listing_id,
        slug: r.slug,
        heading: r.heading,
        description: r.description,
        hiddenAt: r.hidden_at ? new Date(r.hidden_at).toISOString() : null,
        sellingType: r.selling_type,
        city: r.city,
        price:
          r.price_kind && r.price_covers
            ? { kind: r.price_kind, amountMinor: r.amount_minor, currency: r.currency, covers: r.price_covers }
            : null,
        // Hidden posts keep their resized copies, so staff see exactly what shoppers saw.
        photos: (r.photos ?? []).map((ph) => ({
          id: ph.id,
          alt: ph.alt,
          src: Object.fromEntries(Object.entries(ph.v).map(([w, k]) => [w, ctx.storage.publicUrl(MEDIA_PUBLIC_BUCKET(), k)])),
        })),
        video: videoUrls(r.video),
      },
      maker: { handle: r.maker_handle, displayName: r.maker_name },
      reportReasons: r.reasons ?? {},
      reportDetails: r.details ?? [],
      reportCount: Object.values(r.reasons ?? {}).reduce((a, b) => a + Number(b), 0),
    };
  });
}

/**
 * Suggestions that guests' reports hid automatically (no person has decided yet).
 * Staff either show them again or remove them for good.
 */
export async function listReportedSuggestions(ctx: Ctx, actor: Actor | null) {
  requireModerator(actor);
  const rows = await ctx.db.execute<{
    id: string; body: string; created_at: Date; report_count: number; last_report_at: Date | null;
    slug: string; heading: string | null; maker_handle: string; maker_name: string;
  }>(sql`
    select s.id, s.body, s.created_at,
           (select count(*)::int from suggestion_reports r where r.suggestion_id = s.id) as report_count,
           (select max(r.created_at) from suggestion_reports r where r.suggestion_id = s.id) as last_report_at,
           l.slug, l.heading, m.handle as maker_handle, m.display_name as maker_name
    from suggestions s
    join listings l on l.id = s.listing_id
    join maker_profiles m on m.id = l.maker_id
    where s.state = 'hidden' and s.decided_by_account_id is null
      and exists (select 1 from suggestion_reports r where r.suggestion_id = s.id)
    order by last_report_at asc nulls last
    limit 100`);
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    createdAt: new Date(r.created_at).toISOString(),
    reportCount: Number(r.report_count),
    lastReportAt: r.last_report_at ? new Date(r.last_report_at).toISOString() : null,
    listing: { slug: r.slug, heading: r.heading },
    maker: { handle: r.maker_handle, displayName: r.maker_name },
  }));
}

const resolveInput = z.object({
  outcome: z.enum(["restore", "remove"]),
  reason: z.string().trim().min(5, "Record a short reason for the maker.").max(500),
});

/** Restore (new review cycle, counter reset) or remove. Reason recorded, maker notified, audited. */
export async function resolveCase(ctx: Ctx, actor: Actor | null, caseId: string, raw: unknown) {
  requireModerator(actor);
  const input = resolveInput.parse(raw);
  if (!z.uuid().safeParse(caseId).success) throw notFound("Case not found");

  const result = await ctx.db.transaction(async (tx) => {
    const [c] = await tx.select().from(moderationCases).where(eq(moderationCases.id, caseId)).for("update").limit(1);
    if (!c) throw notFound("Case not found");
    if (c.state !== "open") throw new AppError("conflict", "This case is already resolved.");
    const [l] = await tx.select().from(listings).where(eq(listings.id, c.listingId)).for("update").limit(1);

    if (input.outcome === "restore") {
      await tx
        .update(listings)
        .set({
          status: "published",
          hiddenAt: null,
          reportCount: 0,
          reviewCycle: sql`${listings.reviewCycle} + 1`,
          version: sql`${listings.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(listings.id, l.id));
    } else {
      await tx
        .update(listings)
        .set({ status: "removed", removedAt: new Date(), version: sql`${listings.version} + 1`, updatedAt: new Date() })
        .where(eq(listings.id, l.id));
    }
    const state = input.outcome === "restore" ? "restored" : "removed";
    await tx
      .update(moderationCases)
      .set({ state, resolvedAt: new Date(), resolvedByAccountId: actor.accountId, decisionReason: input.reason })
      .where(eq(moderationCases.id, c.id));
    await tx.insert(makerNotices).values({
      makerId: l.makerId,
      listingId: l.id,
      kind: input.outcome === "restore" ? "listing_restored" : "listing_removed",
      message:
        input.outcome === "restore"
          ? `Your post has been reviewed and is visible again. Note from the team: ${input.reason}`
          : `Your post was removed after review. Reason: ${input.reason}`,
    });
    await audit(tx, {
      actorAccountId: actor.accountId,
      action: `case.${state}`,
      entity: "moderation_case",
      entityId: c.id,
      data: { listingId: l.id, reason: input.reason },
    });
    return { caseId: c.id, state, listingStatus: input.outcome === "restore" ? "published" : "removed" };
  });

  ctx.publicChanged();
  return result;
}

export async function listMyNotices(ctx: Ctx, actor: Actor | null) {
  requireMaker(actor);
  const rows = await ctx.db
    .select()
    .from(makerNotices)
    .where(eq(makerNotices.makerId, actor.makerId))
    .orderBy(desc(makerNotices.createdAt))
    .limit(50);
  return rows.map((n) => ({
    id: n.id,
    kind: n.kind,
    message: n.message,
    listingId: n.listingId,
    createdAt: n.createdAt.toISOString(),
    read: n.readAt != null,
  }));
}

export async function markNoticeRead(ctx: Ctx, actor: Actor | null, noticeId: string) {
  requireMaker(actor);
  if (!z.uuid().safeParse(noticeId).success) throw notFound("Notice not found");
  await ctx.db
    .update(makerNotices)
    .set({ readAt: new Date() })
    .where(and(eq(makerNotices.id, noticeId), eq(makerNotices.makerId, actor.makerId)));
  return { read: true };
}
