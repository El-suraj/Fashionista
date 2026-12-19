import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { listings, makerNotices } from "@/server/db/schema";
import { like, unlike, createSuggestion, decideSuggestion, listApprovedSuggestions, listSuggestionsForMaker, reportSuggestion } from "@/server/modules/engagement";
import { reportListing, listCases, listReportedSuggestions, resolveCase, HIDE_THRESHOLD } from "@/server/modules/moderation";
import { getPublicListing, queryFeed } from "@/server/modules/catalog/public";
import { getInquiryOptions } from "@/server/modules/inquiry";
import { updateListing } from "@/server/modules/catalog/maker";
import { closeDb, makeMaker, makeModerator, publishedListing, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

const guest = (n: string | number) => ({ hash: `browser-${n}`, ip: null });

describe("Guest likes", () => {
  it("retries from the same browser never inflate the count", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await like(ctx, guest(1), l.id);
    await like(ctx, guest(1), l.id);
    const r = await like(ctx, guest(1), l.id);
    expect(r.likeCount).toBe(1);
    expect((await like(ctx, guest(2), l.id)).likeCount).toBe(2);
    await unlike(ctx, guest(1), l.id);
    expect((await unlike(ctx, guest(1), l.id)).likeCount).toBe(1);
  });
});

describe("Release check 3b — guest suggestions post straight away; the maker can hide them", () => {
  it("a new suggestion is public at once as 'Guest', and disappears when the maker hides it", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    const r = await createSuggestion(ctx, guest(1), l.id, { body: "Try gold embroidery on the cuffs." });
    expect(r.suggestion).toMatchObject({ body: "Try gold embroidery on the cuffs.", author: "Guest" });
    const pub = await listApprovedSuggestions(ctx, l.id);
    expect(pub.map((p) => p.id)).toEqual([r.suggestion.id]);
    expect(JSON.stringify(pub)).not.toMatch(/guest_hash|guestHash/);
    expect((await listSuggestionsForMaker(ctx, m)).map((x) => x.id)).toContain(r.suggestion.id);

    await decideSuggestion(ctx, m, r.suggestion.id, { state: "hidden" });
    expect(await listApprovedSuggestions(ctx, l.id)).toHaveLength(0);
  });

  it("only the listing's maker can decide", async () => {
    const owner = await makeMaker(ctx);
    const other = await makeMaker(ctx);
    const l = await publishedListing(ctx, owner);
    const { suggestion: s } = await createSuggestion(ctx, guest(1), l.id, { body: "Shorter sleeves please" });
    await expect(decideSuggestion(ctx, other, s.id, { state: "hidden" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("3 distinct guest reports hide a suggestion; repeats from one guest don't count", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    const { suggestion: s } = await createSuggestion(ctx, guest(1), l.id, { body: "Rude remark" });
    const r1 = await reportSuggestion(ctx, guest(2), s.id);
    await reportSuggestion(ctx, guest(2), s.id);
    await reportSuggestion(ctx, guest(3), s.id);
    expect(r1).toMatchObject({ received: true });
    expect(await listApprovedSuggestions(ctx, l.id)).toHaveLength(1);
    const r3 = await reportSuggestion(ctx, guest(4), s.id);
    expect(r3._internal.hidden).toBe(true);
    expect(await listApprovedSuggestions(ctx, l.id)).toHaveLength(0);
    expect((await listSuggestionsForMaker(ctx, m, "hidden")).map((x) => x.id)).toEqual([s.id]);
    await expect(reportSuggestion(ctx, guest(5), s.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("rate-limits guest suggestions and rejects links", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await expect(createSuggestion(ctx, guest(9), l.id, { body: "buy at https://spam.example" })).rejects.toThrow(/Links/);
    for (let i = 0; i < 5; i++) await createSuggestion(ctx, guest(9), l.id, { body: `idea number ${i}` });
    await expect(createSuggestion(ctx, guest(9), l.id, { body: "one more" })).rejects.toMatchObject({ code: "rate_limited" });
  });
});

describe("Release check 4 — reports and staff review", () => {
  it("repeat reports don't count twice; the 5th distinct report hides, opens ONE case, blocks detail and contact", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    const changesBefore = ctx.publicChanges;

    // same browser five times → counts once
    for (let i = 0; i < 5; i++) await reportListing(ctx, guest("repeat"), l.id, { reason: "spam" });
    let [row] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(row.reportCount).toBe(1);
    expect(row.status).toBe("published");

    for (let i = 2; i < HIDE_THRESHOLD; i++) await reportListing(ctx, guest(i), l.id, { reason: "misleading" });
    [row] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(row.reportCount).toBe(4);
    expect(row.status).toBe("published");

    const fifth = await reportListing(ctx, guest(5), l.id, { reason: "not_original" });
    expect(fifth._internal).toEqual({ counted: true, hidden: true });
    expect(ctx.publicChanges).toBeGreaterThan(changesBefore); // feed cache invalidated

    [row] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(row.status).toBe("hidden_for_review");
    const [{ n }] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from moderation_cases where listing_id = ${l.id}`);
    expect(Number(n)).toBe(1);

    expect(await getPublicListing(ctx.db, ctx.storage, l.slug)).toBeNull();
    expect((await queryFeed(ctx.db, ctx.storage, {})).items).toHaveLength(0);
    await expect(getInquiryOptions(ctx, l.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(reportListing(ctx, guest(6), l.id, { reason: "spam" })).rejects.toMatchObject({ code: "not_found" });
    // the maker can't edit or republish their way out of review
    await expect(updateListing(ctx, m, l.id, row.version, { heading: "sneaky" })).rejects.toMatchObject({ code: "conflict" });

    const notices = await ctx.db.select().from(makerNotices).where(eq(makerNotices.makerId, m.makerId));
    expect(notices.map((x) => x.kind)).toEqual(["listing_hidden"]);
  });

  it("concurrent distinct reports still open exactly one case", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await Promise.all(Array.from({ length: 8 }, (_, i) => reportListing(ctx, guest(`c${i}`), l.id, { reason: "spam" }).catch(() => null)));
    const [{ n }] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from moderation_cases where listing_id = ${l.id}`);
    expect(Number(n)).toBe(1);
  });

  it("staff restore with a recorded reason: visible again, counter reset, maker notified, audited", async () => {
    const m = await makeMaker(ctx);
    const staff = await makeModerator(ctx);
    const l = await publishedListing(ctx, m);
    for (let i = 1; i <= HIDE_THRESHOLD; i++) await reportListing(ctx, guest(i), l.id, { reason: "misleading" });

    await expect(listCases(ctx, m)).rejects.toMatchObject({ code: "forbidden" }); // staff only
    const [c] = await listCases(ctx, staff);
    expect(c.reportReasons).toEqual({ misleading: 5 });
    expect(c.overdue).toBe(false);
    await expect(resolveCase(ctx, staff, c.id, { outcome: "restore", reason: "" })).rejects.toThrow();

    await resolveCase(ctx, staff, c.id, { outcome: "restore", reason: "Price scope is clear; reports not upheld." });
    const [row] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(row.status).toBe("published");
    expect(row.reportCount).toBe(0);
    expect(row.reviewCycle).toBe(1);
    expect(await getPublicListing(ctx.db, ctx.storage, l.slug)).not.toBeNull();

    // the same browsers can report again in the new cycle (fresh review)
    await reportListing(ctx, guest(1), l.id, { reason: "spam" });
    const [again] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(again.reportCount).toBe(1);

    const notices = await ctx.db.select().from(makerNotices).where(eq(makerNotices.makerId, m.makerId));
    expect(notices.map((x) => x.kind).sort()).toEqual(["listing_hidden", "listing_restored"]);
    const [{ n }] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from audit_events where action = 'case.restored'`);
    expect(Number(n)).toBe(1);
    await expect(resolveCase(ctx, staff, c.id, { outcome: "remove", reason: "second decision" })).rejects.toMatchObject({ code: "conflict" });
  });

  it("staff remove: stays out of public view", async () => {
    const m = await makeMaker(ctx);
    const staff = await makeModerator(ctx);
    const l = await publishedListing(ctx, m);
    for (let i = 1; i <= HIDE_THRESHOLD; i++) await reportListing(ctx, guest(i), l.id, { reason: "offensive" });
    const [c] = await listCases(ctx, staff);
    await resolveCase(ctx, staff, c.id, { outcome: "remove", reason: "Violates community policy." });
    const [row] = await ctx.db.select().from(listings).where(eq(listings.id, l.id));
    expect(row.status).toBe("removed");
    expect(await getPublicListing(ctx.db, ctx.storage, l.slug)).toBeNull();
    const [notice] = await ctx.db.select().from(makerNotices).where(eq(makerNotices.kind, "listing_removed"));
    expect(notice.message).toContain("Violates community policy.");
  });
});

describe("Review desk — suggestions hidden by reports", () => {
  async function reportedSuggestion() {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    const { suggestion: s } = await createSuggestion(ctx, guest("author"), l.id, { body: "Rude remark" });
    for (const g of ["a", "b", "c"]) await reportSuggestion(ctx, guest(g), s.id);
    return { m, l, s };
  }

  it("lists only suggestions hidden by reports, for staff only", async () => {
    const { m, l, s } = await reportedSuggestion();
    const { suggestion: own } = await createSuggestion(ctx, guest("other"), l.id, { body: "Nice idea" });
    await decideSuggestion(ctx, m, own.id, { state: "hidden" }); // hidden by the maker: not a staff matter
    const staff = await makeModerator(ctx);
    await expect(listReportedSuggestions(ctx, m)).rejects.toMatchObject({ code: "forbidden" });
    const queue = await listReportedSuggestions(ctx, staff);
    expect(queue.map((x) => x.id)).toEqual([s.id]);
    expect(queue[0].reportCount).toBe(3);
  });

  it("staff showing it again resets its reports, so one new report doesn't re-hide it", async () => {
    const { l, s } = await reportedSuggestion();
    const staff = await makeModerator(ctx);
    await decideSuggestion(ctx, staff, s.id, { state: "approved" });
    expect(await listApprovedSuggestions(ctx, l.id)).toHaveLength(1);
    const again = await reportSuggestion(ctx, guest("d"), s.id);
    expect(again._internal.hidden).toBe(false);
    expect(await listReportedSuggestions(ctx, staff)).toHaveLength(0);
  });

  it("a maker can't bring back a suggestion staff removed", async () => {
    const { m, s } = await reportedSuggestion();
    const staff = await makeModerator(ctx);
    await decideSuggestion(ctx, staff, s.id, { state: "rejected" });
    await expect(decideSuggestion(ctx, m, s.id, { state: "approved" })).rejects.toMatchObject({ code: "forbidden" });
  });
});
