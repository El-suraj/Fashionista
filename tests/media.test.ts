import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { listings, mediaAssets } from "@/server/db/schema";
import { MEDIA_PUBLIC_BUCKET } from "@/server/env";
import { createDraft, getOwnerListing } from "@/server/modules/catalog/maker";
import { completeUpload, deleteAsset, processImageJob, reserveUpload, retryProcessing } from "@/server/modules/media";
import { drain } from "@/server/worker-core";
import { addReadyPhoto, closeDb, completeFields, jpeg, makeMaker, publishedListing, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

describe("Release check 3 — upload failure preserves the draft", () => {
  it("an upload that never arrived is refused, and the draft is untouched", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, { ...completeFields, description: "My best kaftan" });
    const r = await reserveUpload(ctx, m, { purpose: "listing", listingId: d.id, contentType: "image/jpeg", byteSize: 1000 });
    // browser upload never happens
    await expect(completeUpload(ctx, m, r.assetId)).rejects.toMatchObject({ code: "conflict" });

    const owner = await getOwnerListing(ctx, m, d.id);
    expect(owner.status).toBe("draft");
    expect(owner.description).toBe("My best kaftan");
    expect(owner.version).toBe(d.version);
  });

  it("a corrupt file fails permanently without retries; the draft survives; retry after re-upload works", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserveUpload(ctx, m, { purpose: "listing", listingId: d.id, contentType: "image/jpeg", byteSize: 20 });
    ctx.storage.put(r.bucket, r.path, Buffer.from("definitely not an image"));
    await completeUpload(ctx, m, r.assetId);
    await drain(ctx);

    const [failed] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, r.assetId));
    expect(failed.state).toBe("failed");
    expect(failed.failureReason).toMatch(/supported image/i);
    const [job] = await ctx.db.execute<{ attempts: number; state: string }>(sql`select attempts, state from jobs`);
    expect(job.state).toBe("failed");
    expect(Number(job.attempts)).toBe(1); // permanent: no pointless retries

    const [draft] = await ctx.db.select().from(listings).where(eq(listings.id, d.id));
    expect(draft.status).toBe("draft");

    // maker replaces the bytes and retries
    ctx.storage.put(r.bucket, r.path, await jpeg());
    await retryProcessing(ctx, m, r.assetId);
    await drain(ctx);
    const [ready] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, r.assetId));
    expect(ready.state).toBe("ready");
  });

  it("rejects too-small photos and unsupported types", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    await expect(
      reserveUpload(ctx, m, { purpose: "listing", listingId: d.id, contentType: "image/gif", byteSize: 100 }),
    ).rejects.toThrow();
    await expect(
      reserveUpload(ctx, m, { purpose: "listing", listingId: d.id, contentType: "image/jpeg", byteSize: 11 * 1024 * 1024 }),
    ).rejects.toThrow();
    const id = await addReadyPhoto(ctx, m, d.id, await jpeg(200, 200));
    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, id));
    expect(a.state).toBe("failed");
    expect(a.failureReason).toMatch(/too small/i);
  });
});

describe("Image worker", () => {
  it("produces 320/640/1080 WebP variants, stripped of metadata", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const id = await addReadyPhoto(ctx, m, d.id, await jpeg(1600, 2000));
    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, id));
    expect(Object.keys(a.variants!).sort()).toEqual(["1080", "320", "640"]);
    expect(a.width).toBe(1600);
    const sharp = (await import("sharp")).default;
    const meta = await sharp(await ctx.storage.download(MEDIA_PUBLIC_BUCKET(), a.variants!["640"])).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(640);
    expect(meta.exif).toBeUndefined();
  });

  it("job retries never duplicate variants (deterministic keys)", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const id = await addReadyPhoto(ctx, m, d.id);
    const before = ctx.storage.keysWithPrefix(`${MEDIA_PUBLIC_BUCKET()}/${id}/`).length;
    await ctx.db.update(mediaAssets).set({ state: "processing" }).where(eq(mediaAssets.id, id));
    await processImageJob(ctx, { payload: { assetId: id } });
    await processImageJob(ctx, { payload: { assetId: id } });
    expect(ctx.storage.keysWithPrefix(`${MEDIA_PUBLIC_BUCKET()}/${id}/`).length).toBe(before);
    expect(before).toBe(3);
  });

  it("completing twice queues one job", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserveUpload(ctx, m, { purpose: "listing", listingId: d.id, contentType: "image/jpeg", byteSize: 100 });
    ctx.storage.put(r.bucket, r.path, await jpeg());
    await completeUpload(ctx, m, r.assetId);
    await completeUpload(ctx, m, r.assetId);
    const [{ n }] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from jobs`);
    expect(Number(n)).toBe(1);
  });

  it("a live post can't lose its last photo", async () => {
    const m = await makeMaker(ctx);
    const l = await publishedListing(ctx, m);
    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.listingId, l.id));
    await expect(deleteAsset(ctx, m, a.id)).rejects.toMatchObject({ code: "validation_failed" });
  });
});
