import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../db/client";
import { listings, suggestionReports, suggestions } from "../db/schema";
import { AppError, forbidden, notFound } from "../errors";
import { rateLimit } from "../lib/rate-limit";
import type { Ctx } from "../ports";
import type { PublicSuggestion } from "@/lib/types";
import { audit } from "./audit";
import type { Actor } from "./makers";

export interface Guest {
  hash: string;
  ip: string | null;
}

/** Only published listings accept guest interactions; anything else looks absent. */
async function publishedListingId(db: Tx, listingId: string, lock = false): Promise<string> {
  if (!z.uuid().safeParse(listingId).success) throw notFound("Listing not found");
  const q = db.select({ id: listings.id, status: listings.status }).from(listings).where(eq(listings.id, listingId)).limit(1);
  const [l] = lock ? await q.for("update") : await q;
  if (!l || l.status !== "published") throw notFound("This post isn't available.");
  return l.id;
}

// ---------------------------------------------------------------------------
// Likes — idempotent per (listing, browser). Retries never inflate the count.
// ---------------------------------------------------------------------------

export async function like(ctx: Ctx, guest: Guest, listingId: string) {
  await rateLimit(ctx.db, `like:g:${guest.hash}`, 120, 60);
  return ctx.db.transaction(async (tx) => {
    await publishedListingId(tx, listingId);
    const inserted = await tx.execute<{ listing_id: string }>(sql`
      insert into likes (listing_id, guest_hash) values (${listingId}, ${guest.hash})
      on conflict do nothing returning listing_id`);
    const [row] = inserted.length
      ? await tx.execute<{ like_count: number }>(sql`
          update listings set like_count = like_count + 1 where id = ${listingId} returning like_count`)
      : await tx.execute<{ like_count: number }>(sql`select like_count from listings where id = ${listingId}`);
    return { liked: true, likeCount: Number(row.like_count) };
  });
}

export async function unlike(ctx: Ctx, guest: Guest, listingId: string) {
  await rateLimit(ctx.db, `like:g:${guest.hash}`, 120, 60);
  return ctx.db.transaction(async (tx) => {
    await publishedListingId(tx, listingId);
    const deleted = await tx.execute<{ listing_id: string }>(sql`
      delete from likes where listing_id = ${listingId} and guest_hash = ${guest.hash} returning listing_id`);
    const [row] = deleted.length
      ? await tx.execute<{ like_count: number }>(sql`
          update listings set like_count = greatest(like_count - 1, 0) where id = ${listingId} returning like_count`)
      : await tx.execute<{ like_count: number }>(sql`select like_count from listings where id = ${listingId}`);
    return { liked: false, likeCount: Number(row.like_count) };
  });
}

export async function likeState(ctx: Ctx, guest: Guest | null, listingId: string) {
  if (!guest) return { liked: false };
  const r = await ctx.db.execute(sql`select 1 from likes where listing_id = ${listingId} and guest_hash = ${guest.hash} limit 1`);
  return { liked: r.length > 0 };
}

// ---------------------------------------------------------------------------
// Suggestions — public as soon as they're posted (shown as "Guest"). The listing's
// maker or a moderator can hide one afterwards. Spam guards: no links, rate limits.
// ---------------------------------------------------------------------------

const suggestionInput = z.object({
  body: z
    .string()
    .trim()
    .min(2, "Write a short suggestion.")
    .max(500, "500 characters max.")
    // Obvious spam: links and contact-harvesting. Plain-text feedback only.
    .refine((s) => !/(https?:\/\/|www\.)/i.test(s), "Links aren't allowed in suggestions.")
    .refine((s) => !/(.)\1{9,}/.test(s), "That looks like spam."),
});

export async function createSuggestion(
  ctx: Ctx,
  guest: Guest,
  listingId: string,
  raw: unknown,
): Promise<{ suggestion: PublicSuggestion; message: string }> {
  const input = suggestionInput.parse(raw);
  await rateLimit(ctx.db, `suggest:g:${guest.hash}`, 5, 3600);
  if (guest.ip) await rateLimit(ctx.db, `suggest:ip:${guest.ip}`, 30, 3600);
  await publishedListingId(ctx.db, listingId);
  // "approved" = visible. Posted straight away; the maker can hide it later.
  const [s] = await ctx.db
    .insert(suggestions)
    .values({ listingId, body: input.body, guestHash: guest.hash, state: "approved" })
    .returning({ id: suggestions.id, body: suggestions.body, createdAt: suggestions.createdAt });
  return {
    suggestion: { id: s.id, body: s.body, author: "Guest", createdAt: s.createdAt.toISOString() },
    message: "Suggestion posted",
  };
}

/** Public: visible suggestions only. Hidden / rejected ones never leave the server. */
export async function listApprovedSuggestions(ctx: Ctx, listingId: string): Promise<PublicSuggestion[]> {
  await publishedListingId(ctx.db, listingId);
  const rows = await ctx.db
    .select({ id: suggestions.id, body: suggestions.body, createdAt: suggestions.createdAt })
    .from(suggestions)
    .where(and(eq(suggestions.listingId, listingId), eq(suggestions.state, "approved")))
    .orderBy(desc(suggestions.createdAt))
    .limit(50);
  return rows.map((r) => ({ id: r.id, body: r.body, author: "Guest" as const, createdAt: r.createdAt.toISOString() }));
}

/** Maker inbox: suggestions on their own listings (live ones by default). */
export async function listSuggestionsForMaker(
  ctx: Ctx,
  actor: Actor | null,
  state: "pending" | "approved" | "rejected" | "hidden" = "approved",
) {
  if (!actor?.makerId) throw new AppError("unauthenticated", "Please sign in as a maker.");
  const rows = await ctx.db.execute<{
    id: string; body: string; state: string; created_at: Date; listing_id: string; listing_slug: string; listing_heading: string | null;
  }>(sql`
    select s.id, s.body, s.state, s.created_at, l.id as listing_id, l.slug as listing_slug, l.heading as listing_heading
    from suggestions s join listings l on l.id = s.listing_id
    where l.maker_id = ${actor.makerId} and s.state = ${state}::suggestion_state
    order by s.created_at desc limit 100`);
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    state: r.state,
    createdAt: new Date(r.created_at).toISOString(),
    listing: { id: r.listing_id, slug: r.listing_slug, heading: r.listing_heading },
  }));
}

/** Distinct guests whose reports hide a suggestion until the maker looks at it. */
export const SUGGESTION_HIDE_THRESHOLD = 3;

/**
 * A guest reports a live suggestion. One report per guest per suggestion; the 3rd distinct
 * report hides it. The answer is the same either way, so reporters can't probe the threshold.
 */
export async function reportSuggestion(ctx: Ctx, guest: Guest, suggestionId: string) {
  if (!z.uuid().safeParse(suggestionId).success) throw notFound("Suggestion not found");
  await rateLimit(ctx.db, `sreport:g:${guest.hash}`, 20, 3600);
  if (guest.ip) await rateLimit(ctx.db, `sreport:ip:${guest.ip}`, 60, 3600);
  const hidden = await ctx.db.transaction(async (tx) => {
    const rows = await tx.execute<{ state: string; listing_status: string }>(sql`
      select s.state, l.status as listing_status
      from suggestions s join listings l on l.id = s.listing_id
      where s.id = ${suggestionId} for update of s`);
    const s = rows[0];
    if (!s || s.state !== "approved" || s.listing_status !== "published") throw notFound("Suggestion not found");
    await tx.execute(sql`
      insert into suggestion_reports (suggestion_id, guest_hash) values (${suggestionId}, ${guest.hash})
      on conflict do nothing`);
    const [{ n }] = await tx.execute<{ n: number }>(
      sql`select count(*)::int as n from suggestion_reports where suggestion_id = ${suggestionId}`,
    );
    if (Number(n) < SUGGESTION_HIDE_THRESHOLD) return false;
    await tx.update(suggestions).set({ state: "hidden", decidedAt: new Date(), decidedByAccountId: null }).where(eq(suggestions.id, suggestionId));
    await audit(tx, { actorAccountId: null, action: "suggestion.auto_hidden", entity: "suggestion", entityId: suggestionId, data: { reports: Number(n) } });
    return true;
  });
  return { received: true, message: "Thanks. We'll take a look.", _internal: { hidden } };
}

const decisionInput = z.object({ state: z.enum(["approved", "rejected", "hidden"]) });

/** Only the listing's maker (or a moderator) may hide a suggestion, or show it again. */
export async function decideSuggestion(ctx: Ctx, actor: Actor | null, suggestionId: string, raw: unknown) {
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
  const { state } = decisionInput.parse(raw);
  if (!z.uuid().safeParse(suggestionId).success) throw notFound("Suggestion not found");
  return ctx.db.transaction(async (tx) => {
    const rows = await tx.execute<{ id: string; maker_id: string; state: string }>(sql`
      select s.id, l.maker_id, s.state from suggestions s join listings l on l.id = s.listing_id
      where s.id = ${suggestionId} for update of s`);
    const s = rows[0];
    if (!s) throw notFound("Suggestion not found");
    const staff = actor.role === "moderator";
    if (s.maker_id !== actor.makerId && !staff) throw forbidden("Only this post's maker can decide.");
    if (s.state === "rejected" && !staff) throw forbidden("The Fashionista team removed this suggestion.");
    // Staff clearing a reported suggestion starts its report count again, so a
    // single new report doesn't hide it straight back.
    if (staff && state === "approved") await tx.delete(suggestionReports).where(eq(suggestionReports.suggestionId, suggestionId));
    const [u] = await tx
      .update(suggestions)
      .set({ state, decidedAt: new Date(), decidedByAccountId: actor.accountId })
      .where(eq(suggestions.id, suggestionId))
      .returning({ id: suggestions.id, state: suggestions.state });
    await audit(tx, { actorAccountId: actor.accountId, action: `suggestion.${state}`, entity: "suggestion", entityId: suggestionId });
    return u;
  });
}
