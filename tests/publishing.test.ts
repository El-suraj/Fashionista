import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import { AppError } from "@/server/errors";
import { createDraft, publishListing, unpublishListing, updateListing, createDesign, listMyDesigns } from "@/server/modules/catalog/maker";
import { getPublicListing } from "@/server/modules/catalog/public";
import { addReadyPhoto, closeDb, completeFields, makeMaker, publishedListing, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

async function expectAppError(p: Promise<unknown>, code: string, field?: string) {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe(code);
    if (field) expect((e as AppError).fields?.[field]).toBeTruthy();
    return e as AppError;
  }
  throw new Error(`expected ${code}${field ? ` on ${field}` : ""}, but it succeeded`);
}

describe("Release check 2 — publish & edit", () => {
  it("a phone-verified maker publishes with photo, price and city — no selling type, no design", async () => {
    const tailor = await makeMaker(ctx);
    const l = await publishedListing(ctx, tailor);
    expect(l.status).toBe("published");
    expect(l.sellingType).toBeNull();
    expect(l.designId).toBeNull();
    expect(ctx.publicChanges).toBeGreaterThan(0);
  });

  it("cannot publish without a photo", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    await expectAppError(publishListing(ctx, m, d.id), "validation_failed", "photos");
  });

  it("cannot publish without choosing a price type, what it covers, or a city", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, { heading: "x" });
    await addReadyPhoto(ctx, m, d.id);
    const err = await expectAppError(publishListing(ctx, m, d.id), "validation_failed");
    expect(Object.keys(err.fields!)).toEqual(expect.arrayContaining(["priceKind", "priceCovers", "city"]));
  });

  it("fixed and starting prices need an amount; price-on-request has none", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, { ...completeFields, priceKind: "starting", amountMinor: null });
    await addReadyPhoto(ctx, m, d.id);
    await expectAppError(publishListing(ctx, m, d.id), "validation_failed", "amountMinor");

    const q = await publishedListing(ctx, m, { priceKind: "quote", amountMinor: 999 });
    expect(q.priceKind).toBe("quote");
    expect(q.amountMinor).toBeNull(); // amount dropped for quote
  });

  it("cannot publish without a public contact method", async () => {
    const m = await makeMaker(ctx, { contact: false });
    const d = await createDraft(ctx, m, completeFields);
    await addReadyPhoto(ctx, m, d.id);
    await expectAppError(publishListing(ctx, m, d.id), "validation_failed", "contact");
  });

  it("cannot publish without a verified phone", async () => {
    const m = await makeMaker(ctx, { phoneVerified: false });
    const d = await createDraft(ctx, m, completeFields);
    await addReadyPhoto(ctx, m, d.id);
    await expectAppError(publishListing(ctx, m, d.id), "validation_failed", "phone");
  });

  it("description is capped at 256 characters", async () => {
    const m = await makeMaker(ctx);
    await expect(createDraft(ctx, m, { description: "x".repeat(257) })).rejects.toThrow();
    const ok = await createDraft(ctx, m, { description: "x".repeat(256) });
    expect(ok.description).toHaveLength(256);
  });

  it("a maker edits their own post, but cannot edit, publish or unpublish someone else's", async () => {
    const owner = await makeMaker(ctx);
    const other = await makeMaker(ctx);
    const l = await publishedListing(ctx, owner);

    const edited = await updateListing(ctx, owner, l.id, l.version, { heading: "Updated heading" });
    expect(edited.heading).toBe("Updated heading");

    await expectAppError(updateListing(ctx, other, l.id, edited.version, { heading: "hijack" }), "forbidden");
    await expectAppError(unpublishListing(ctx, other, l.id), "forbidden");
    const d = await createDraft(ctx, owner, completeFields);
    await expectAppError(publishListing(ctx, other, d.id), "forbidden");
    await expectAppError(addReadyPhoto(ctx, other, d.id), "forbidden");
  });

  it("concurrent edits can't overwrite each other (If-Match → 412, missing → 428)", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await updateListing(ctx, m, l.id, l.version, { heading: "Tab A" });
    const stale = await expectAppError(updateListing(ctx, m, l.id, l.version, { heading: "Tab B" }), "precondition_failed");
    expect(stale.status).toBe(412);
    await expectAppError(updateListing(ctx, m, l.id, null, { heading: "no version" }), "precondition_required");
  });

  it("a live post can't be edited into an unpublishable state", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await expectAppError(updateListing(ctx, m, l.id, l.version, { city: null }), "validation_failed", "city");
  });

  it("selling type can be added later; design credit stays separate from ownership", async () => {
    const designer = await makeMaker(ctx, { handle: "zainab.couture" });
    const tailor = await makeMaker(ctx);
    const l = await publishedListing(ctx, tailor);
    const design = await createDesign(ctx, tailor, { title: "Royal kaftan", creditedMakerHandle: "zainab.couture" });
    const u = await updateListing(ctx, tailor, l.id, l.version, { sellingType: "ready_made", designId: design.id });
    expect(u.sellingType).toBe("ready_made");
    expect(u.makerId).toBe(tailor.makerId); // credit never transfers ownership

    const pub = await getPublicListing(ctx.db, ctx.storage, l.slug);
    expect(pub?.maker.handle).toBe(tailor.makerHandle);
    expect(pub?.design?.title).toBe("Royal kaftan");
    expect(pub?.design?.creditHandle).toBe("zainab.couture");
    expect(pub?.design?.creditName).toMatch(/^Maker \d+$/);
    // the designer can't edit the tailor's listing
    await expectAppError(updateListing(ctx, designer, l.id, u.version, { heading: "mine now" }), "forbidden");
  });

  it("design credits: a linked maker shows by their name, a typed name as written, never yourself or someone else's credit", async () => {
    const designer = await makeMaker(ctx, { handle: "kemi.embroidery" });
    const tailor = await makeMaker(ctx);
    const linked = await createDesign(ctx, tailor, { title: "Lace bridal set", creditedMakerHandle: "@Kemi.Embroidery" });
    expect(linked).toMatchObject({ title: "Lace bridal set", creditHandle: "kemi.embroidery" });
    expect(linked.creditName).toMatch(/^Maker \d+$/);
    const typed = await createDesign(ctx, tailor, { title: "Agbada pattern", creditedName: "A. Designer" });
    expect(typed).toMatchObject({ creditName: "A. Designer", creditHandle: null });
    expect((await listMyDesigns(ctx, tailor)).map((d) => d.id).sort()).toEqual([linked.id, typed.id].sort());

    await expectAppError(createDesign(ctx, tailor, { title: "Mine", creditedMakerHandle: tailor.makerHandle }), "validation_failed", "creditedMakerHandle");
    await expectAppError(createDesign(ctx, tailor, { title: "Ghost", creditedMakerHandle: "nobody.here" }), "validation_failed", "creditedMakerHandle");
    // Missing designer: a validation error the API turns into a message on the name field.
    const noOne = await createDesign(ctx, tailor, { title: "No one" }).catch((e) => e);
    expect(noOne).toBeInstanceOf(ZodError);
    expect((noOne as ZodError).issues[0].path).toEqual(["creditedName"]);

    // A maker can only attach their own credits, and can remove one again.
    const theirs = await createDesign(ctx, designer, { title: "Kemi's own", creditedName: "Guest designer" });
    const d = await createDraft(ctx, tailor, completeFields);
    await expectAppError(updateListing(ctx, tailor, d.id, d.version, { designId: theirs.id }), "validation_failed", "designId");
    const withCredit = await updateListing(ctx, tailor, d.id, d.version, { designId: linked.id });
    expect(withCredit.designId).toBe(linked.id);
    const removed = await updateListing(ctx, tailor, d.id, withCredit.version, { designId: null });
    expect(removed.designId).toBeNull();
  });

  it("unpublish hides the post publicly; republish keeps its original publish time", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    await unpublishListing(ctx, m, l.id);
    expect(await getPublicListing(ctx.db, ctx.storage, l.slug)).toBeNull();
    const again = await publishListing(ctx, m, l.id);
    expect(again.publishedAt?.getTime()).toBe(l.publishedAt?.getTime());
  });

  it("the database itself rejects a published row missing essentials (defence in depth)", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, {});
    await expect(ctx.db.execute(sql`update listings set status = 'published' where id = ${d.id}`)).rejects.toThrow();
  });
});
