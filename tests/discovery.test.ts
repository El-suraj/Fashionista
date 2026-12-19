import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { queryFeed, getPublicListing } from "@/server/modules/catalog/public";
import { getPublicProfile } from "@/server/modules/makers";
import { getInquiryOptions } from "@/server/modules/inquiry";
import { createDraft } from "@/server/modules/catalog/maker";
import { closeDb, completeFields, makeMaker, publishedListing, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

describe("Release check 1 — guest discovery and contact", () => {
  it("combines the 'Abuja' city filter with the Embroidery tab, then opens the exact contact link", async () => {
    const m = await makeMaker(ctx);
    const target = await publishedListing(ctx, m, { heading: "Gold cuff kaftan", city: "Abuja", tags: ["embroidery"] });
    await publishedListing(ctx, m, { heading: "Plain kaftan", city: "Abuja" });
    await publishedListing(ctx, m, { heading: "Lagos embroidery", city: "Lagos", tags: ["embroidery"] });

    const page = await queryFeed(ctx.db, ctx.storage, { tab: "embroidery", city: "abuja" });
    expect(page.items.map((i) => i.id)).toEqual([target.id]);

    const options = await getInquiryOptions(ctx, target.id);
    const wa = options.options.find((o) => o.kind === "whatsapp")!;
    expect(wa.href).toMatch(/^https:\/\/wa\.me\/2348030000001\?text=/);
    expect(decodeURIComponent(wa.href)).toContain(`https://fashionista.test/l/${target.slug}`);
    expect(options.copyText).toContain(`/l/${target.slug}`);
    expect(options.primaryLabel).toBe("Enquire about this look");
  });

  it("an explicit city filters by listing location, never by text mentions", async () => {
    const m = await makeMaker(ctx);
    await publishedListing(ctx, m, { heading: "Kaftan shipped to Abuja", description: "We deliver to Abuja", city: "Kano" });
    const inAbuja = await publishedListing(ctx, m, { city: "Abuja" });
    const page = await queryFeed(ctx.db, ctx.storage, { city: "Abuja" });
    expect(page.items.map((i) => i.id)).toEqual([inAbuja.id]);
  });

  it("free-text search matches city, heading or description, exact city first", async () => {
    const m = await makeMaker(ctx);
    const mention = await publishedListing(ctx, m, { heading: "Inspired by Abuja nights", city: "Kano" });
    const exact = await publishedListing(ctx, m, { heading: "Kaftan", city: "Abuja" });
    await publishedListing(ctx, m, { heading: "Unrelated", city: "Lagos" });
    const page = await queryFeed(ctx.db, ctx.storage, { q: "abuja" });
    expect(page.items.map((i) => i.id)).toEqual([exact.id, mention.id]);
    const byDesc = await queryFeed(ctx.db, ctx.storage, { q: "nights" });
    expect(byDesc.items.map((i) => i.id)).toEqual([mention.id]);
  });

  it("city input is unrestricted and normalised (accents, case, dashes)", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m, { city: "Port-Harcourt" });
    expect((await queryFeed(ctx.db, ctx.storage, { city: "port harcourt" })).items[0]?.id).toBe(l.id);
    expect((await queryFeed(ctx.db, ctx.storage, { city: "PORT HARCOURT" })).items[0]?.id).toBe(l.id);
  });

  it("Ready-made comes from selling type; categories overlap", async () => {
    const m = await makeMaker(ctx);
    const both = await publishedListing(ctx, m, { sellingType: "ready_made", tags: ["embroidery"] });
    const mto = await publishedListing(ctx, m, { sellingType: "made_to_order", tags: ["embroidery"] });
    expect((await queryFeed(ctx.db, ctx.storage, { tab: "ready_made" })).items.map((i) => i.id)).toEqual([both.id]);
    const emb = (await queryFeed(ctx.db, ctx.storage, { tab: "embroidery" })).items.map((i) => i.id);
    expect(emb).toEqual(expect.arrayContaining([both.id, mto.id]));
  });

  it("cursor pagination returns every post exactly once, newest first", async () => {
    const m = await makeMaker(ctx);
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push((await publishedListing(ctx, m, { heading: `Look ${i}` })).id);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await queryFeed(ctx.db, ctx.storage, { limit: 3, cursor });
      seen.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toEqual([...ids].reverse());
  }, 120_000); // seven posts with real photo processing; slow against a remote DB

  it("drafts never appear in the feed, detail or profile", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    expect((await queryFeed(ctx.db, ctx.storage, {})).items).toHaveLength(0);
    expect(await getPublicListing(ctx.db, ctx.storage, d.slug)).toBeNull();
    expect((await getPublicProfile(ctx, m.makerHandle!))!.listings.items).toHaveLength(0);
  });
});

describe("Release check 5 — no stock promises, no private data in public payloads", () => {
  it("ready-made contact says 'Ask if available'; nothing claims stock", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m, { sellingType: "ready_made" });
    const options = await getInquiryOptions(ctx, l.id);
    expect(options.primaryLabel).toBe("Ask if available");
    expect(options.copyText).toMatch(/still available\?/);
    const json = JSON.stringify(await getPublicListing(ctx.db, ctx.storage, l.slug));
    expect(json).not.toMatch(/stock|quantity|sold|in_stock/i);
  });

  it("public feed, detail and profile never include the verified phone or internal fields", async () => {
    const m = await makeMaker(ctx, { contact: false });
    // public contact is Instagram only, so the verified phone must not appear anywhere
    await ctx.db.execute(
      (await import("drizzle-orm")).sql`insert into maker_contacts (maker_id, kind, value) values (${m.makerId}, 'instagram', 'maker.ig')`,
    );
    const l = await publishedListing(ctx, m);
    const [{ verified_phone }] = await ctx.db.execute<{ verified_phone: string }>(
      (await import("drizzle-orm")).sql`select verified_phone from accounts where id = ${m.accountId}`,
    );
    const payloads = JSON.stringify([
      await queryFeed(ctx.db, ctx.storage, {}),
      await getPublicListing(ctx.db, ctx.storage, l.slug),
      await getPublicProfile(ctx, m.makerHandle!),
      await getInquiryOptions(ctx, l.id),
    ]);
    expect(payloads).not.toContain(verified_phone);
    expect(payloads).not.toContain(verified_phone.replace("+", ""));
    for (const field of ["verified_phone", "verifiedPhone", "report_count", "reportCount", "guest_hash", "review_cycle", "account_id", "auth_user_id", "original_key", "media-originals"]) {
      expect(payloads).not.toContain(field);
    }
    const profile = await getPublicProfile(ctx, m.makerHandle!);
    expect(profile!.phoneVerified).toBe(true); // text label only — never the number
    expect(profile!.contacts).toEqual([{ kind: "instagram", label: "Instagram", href: "https://instagram.com/maker.ig" }]);
  });
});
