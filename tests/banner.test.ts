import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makerProfiles, mediaAssets } from "@/server/db/schema";
import { MEDIA_PUBLIC_BUCKET } from "@/server/env";
import { completeUpload, deleteAsset, reserveUpload } from "@/server/modules/media";
import { getMe, getPublicProfile } from "@/server/modules/makers";
import type { Actor } from "@/server/modules/makers";
import { drain } from "@/server/worker-core";
import { closeDb, jpeg, makeMaker, testCtx, wipe } from "./helpers";

let ctx: Awaited<ReturnType<typeof testCtx>>;
beforeEach(async () => {
  ctx = await testCtx();
  await wipe(ctx.db);
});
afterAll(closeDb);

/** Reserve → browser PUT → complete → worker, for a logo or banner. */
async function upload(actor: Actor, purpose: "logo" | "banner", body: Buffer) {
  const r = await reserveUpload(ctx, actor, { purpose, contentType: "image/jpeg", byteSize: body.length });
  ctx.storage.put(r.bucket, r.path, body);
  await completeUpload(ctx, actor, r.assetId);
  await drain(ctx);
  return r.assetId;
}

async function profileOf(makerId: string) {
  const [p] = await ctx.db.select().from(makerProfiles).where(eq(makerProfiles.id, makerId));
  return p;
}

describe("Maker page banner", () => {
  it("a banner becomes the page's banner, in wide 640/1080/1600 variants", async () => {
    const m = await makeMaker(ctx);
    const id = await upload(m, "banner", await jpeg(1800, 600));

    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, id));
    expect(a.state).toBe("ready");
    expect(a.purpose).toBe("banner");
    expect(Object.keys(a.variants ?? {}).sort()).toEqual(["1080", "1600", "640"]);
    expect((await profileOf(m.makerId)).bannerAssetId).toBe(id);
    // It doesn't touch the logo.
    expect((await profileOf(m.makerId)).logoAssetId).toBeNull();

    const pub = await getPublicProfile(ctx, m.makerHandle!);
    expect(pub?.banner?.id).toBe(id);
    expect(Object.keys(pub!.banner!.src).sort()).toEqual(["1080", "1600", "640"]);
    const me = await getMe(ctx.db, m, ctx.storage);
    expect(me?.profile?.bannerAssetId).toBe(id);
    expect(me?.profile?.bannerSrc?.["1600"]).toBeTruthy();
  });

  it("without a banner the public profile has none, so the page falls back to the logo", async () => {
    const m = await makeMaker(ctx);
    const logo = await upload(m, "logo", await jpeg(600, 600));
    const pub = await getPublicProfile(ctx, m.makerHandle!);
    expect(pub?.banner).toBeNull();
    expect(pub?.logo?.id).toBe(logo);
  });

  it("a banner too narrow for a phone screen is refused and the page keeps its old one", async () => {
    const m = await makeMaker(ctx);
    const good = await upload(m, "banner", await jpeg(1500, 500));
    const narrow = await upload(m, "banner", await jpeg(500, 400));

    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, narrow));
    expect(a.state).toBe("failed");
    expect(a.failureReason).toMatch(/at least 600px wide/);
    expect((await profileOf(m.makerId)).bannerAssetId).toBe(good);
  });

  it("a new banner replaces the old one, whose files are deleted", async () => {
    const m = await makeMaker(ctx);
    const first = await upload(m, "banner", await jpeg(1500, 500, "#1f3a8a"));
    const second = await upload(m, "banner", await jpeg(1500, 500, "#e8b23a"));

    expect((await profileOf(m.makerId)).bannerAssetId).toBe(second);
    expect(await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, first))).toHaveLength(0);
    expect(ctx.storage.keysWithPrefix(`${MEDIA_PUBLIC_BUCKET()}/${first}/`)).toHaveLength(0);
    expect(ctx.storage.keysWithPrefix(`${MEDIA_PUBLIC_BUCKET()}/${second}/`)).toHaveLength(3);
  });

  it("a new logo replaces the old logo the same way, and leaves the banner alone", async () => {
    const m = await makeMaker(ctx);
    const banner = await upload(m, "banner", await jpeg(1500, 500));
    const oldLogo = await upload(m, "logo", await jpeg(600, 600));
    const newLogo = await upload(m, "logo", await jpeg(600, 600, "#0f5132"));

    const p = await profileOf(m.makerId);
    expect(p.logoAssetId).toBe(newLogo);
    expect(p.bannerAssetId).toBe(banner);
    expect(await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, oldLogo))).toHaveLength(0);
  });

  it("removing the banner clears it from the page", async () => {
    const m = await makeMaker(ctx);
    const id = await upload(m, "banner", await jpeg(1500, 500));
    await deleteAsset(ctx, m, id);
    expect((await profileOf(m.makerId)).bannerAssetId).toBeNull();
    expect((await getPublicProfile(ctx, m.makerHandle!))?.banner).toBeNull();
    expect(ctx.storage.keysWithPrefix(`${MEDIA_PUBLIC_BUCKET()}/${id}/`)).toHaveLength(0);
  });

  it("only the owner can remove their banner", async () => {
    const m = await makeMaker(ctx);
    const other = await makeMaker(ctx);
    const id = await upload(m, "banner", await jpeg(1500, 500));
    await expect(deleteAsset(ctx, other, id)).rejects.toMatchObject({ code: "forbidden" });
    expect((await profileOf(m.makerId)).bannerAssetId).toBe(id);
  });
});
