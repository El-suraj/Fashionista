import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { mediaAssets } from "@/server/db/schema";
import { createDraft, getOwnerListing, publishListing } from "@/server/modules/catalog/maker";
import { getPublicListing } from "@/server/modules/catalog/public";
import { completeUpload, deleteAsset, getAssetStatus, retryProcessing, updateAsset } from "@/server/modules/media";
import { reserveVideoUpload, VIDEO_JOB } from "@/server/modules/video";
import type { VideoStore } from "@/server/ports";
import { runOneVideo } from "@/server/video/compress";
import { drain } from "@/server/worker-core";
import { addReadyPhoto, closeDb, completeFields, makeMaker, testCtx, wipe } from "./helpers";

process.env.R2_PUBLIC_URL = "https://videos.test";

/** R2 stand-in: objects live in temp files, like the real one streams them. */
class MemoryVideoStore implements VideoStore {
  objects = new Map<string, { file: string; type: string }>();
  constructor(private dir: string) {}
  async presignUpload(key: string, contentType: string, byteSize: number) {
    return `https://r2.test/${key}?type=${encodeURIComponent(contentType)}&size=${byteSize}`;
  }
  async stat(key: string): Promise<{ size: number; contentType: string | null } | null> {
    const o = this.objects.get(key);
    if (!o) return null;
    return { size: (await readFile(o.file)).length, contentType: o.type };
  }
  async downloadToFile(key: string, path: string) {
    const o = this.objects.get(key);
    if (!o) throw new Error(`missing ${key}`);
    await copyFile(o.file, path);
  }
  async uploadFile(key: string, path: string, contentType: string) {
    const file = join(this.dir, `${this.objects.size}-${key.replace(/\W/g, "_")}`);
    await copyFile(path, file);
    this.objects.set(key, { file, type: contentType });
  }
  async remove(keys: string[]) {
    for (const k of keys) this.objects.delete(k);
  }
  publicUrl(key: string) {
    return `https://videos.test/${key}`;
  }
  /** Simulate the browser's PUT to the signed link. */
  async put(key: string, source: string, type = "video/mp4") {
    const file = join(this.dir, `in-${this.objects.size}-${key.replace(/\W/g, "_")}`);
    await copyFile(source, file);
    this.objects.set(key, { file, type });
  }
}

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;
const ff = (args: string[]) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);

let dir: string;
const clip = { portrait: "", long: "", silent: "", fake: "" };
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "fashionista-video-test-"));
  clip.fake = join(dir, "fake.mp4");
  await writeFile(clip.fake, "this is not a video");
  if (!hasFfmpeg) return;
  clip.portrait = join(dir, "portrait.mp4");
  clip.long = join(dir, "long.mp4");
  clip.silent = join(dir, "silent.mp4");
  // 1080x1920 (a phone held upright), with sound and a location tag that must not survive.
  ff(["-f", "lavfi", "-i", "testsrc2=size=1080x1920:rate=60:duration=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
    "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-metadata", "location=+06.5244+003.3792/", "-movflags", "+use_metadata_tags", clip.portrait]);
  ff(["-f", "lavfi", "-i", "color=c=black:size=160x284:rate=5:duration=63", "-c:v", "libx264", "-preset", "ultrafast", clip.long]);
  ff(["-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=2", "-c:v", "libx264", "-preset", "ultrafast", clip.silent]);
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
  await closeDb();
});

let ctx: Awaited<ReturnType<typeof testCtx>> & { videos: MemoryVideoStore };
beforeEach(async () => {
  const base = await testCtx();
  ctx = Object.assign(base, { videos: new MemoryVideoStore(dir) });
  await wipe(ctx.db);
});

async function reserve(actor: Awaited<ReturnType<typeof makeMaker>>, listingId: string, file: string, extra: Record<string, unknown> = {}) {
  const size = (await readFile(file)).length;
  const r = await reserveVideoUpload(ctx, actor, { listingId, contentType: "video/mp4", byteSize: size, ...extra });
  const [row] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, r.assetId));
  return { ...r, key: row.originalKey };
}

describe("Video upload: reserve and confirm", () => {
  it("is switched off when R2 isn't configured", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    await expect(
      reserveVideoUpload({ ...ctx, videos: null }, m, { listingId: d.id, contentType: "video/mp4", byteSize: 1000 }),
    ).rejects.toMatchObject({ code: "unavailable" });
  });

  it("refuses the wrong type, too big, too long, and someone else's post", async () => {
    const m = await makeMaker(ctx);
    const other = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    // Input errors are ZodErrors here; the API layer answers them with 422 and these messages.
    await expect(reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/x-msvideo", byteSize: 1000 })).rejects.toThrow(/MP4, MOV or WebM/);
    await expect(reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/mp4", byteSize: 201 * 1024 * 1024 })).rejects.toThrow(/200 MB/);
    await expect(
      reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/mp4", byteSize: 1000, durationSeconds: 75 }),
    ).rejects.toThrow(/up to 60 seconds/);
    await expect(reserveVideoUpload(ctx, other, { listingId: d.id, contentType: "video/mp4", byteSize: 1000 })).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("allows one video per post, alongside 10 photos", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/quicktime", byteSize: 5000 });
    expect(r.uploadUrl).toContain("video%2Fquicktime");
    await expect(reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/mp4", byteSize: 5000 })).rejects.toMatchObject({
      code: "validation_failed",
      fields: { video: expect.stringMatching(/one video/i) },
    });
    // The video doesn't use up a photo place.
    for (let i = 0; i < 10; i++) await addReadyPhoto(ctx, m, d.id);
    const owner = await getOwnerListing(ctx, m, d.id);
    expect(owner.media.filter((x) => x.kind === "image")).toHaveLength(10);
  });

  it("an upload that never arrived is refused; confirming queues one video job the photo processor leaves alone", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserve(m, d.id, clip.fake);
    await expect(completeUpload(ctx, m, r.assetId)).rejects.toMatchObject({ code: "conflict" });

    await ctx.videos.put(r.key, clip.fake);
    expect(await completeUpload(ctx, m, r.assetId)).toMatchObject({ state: "processing" });
    expect(await completeUpload(ctx, m, r.assetId)).toMatchObject({ state: "processing" }); // idempotent
    const jobs = await ctx.db.execute<{ kind: string; state: string }>(sql`select kind, state from jobs`);
    expect(jobs.map((j) => j.kind)).toEqual([VIDEO_JOB]);

    expect(await drain(ctx)).toBe(0); // photos only
    const [job] = await ctx.db.execute<{ state: string }>(sql`select state from jobs`);
    expect(job.state).toBe("queued");
  });

  it("deleting a video removes its files and frees the slot", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserve(m, d.id, clip.fake);
    await ctx.videos.put(r.key, clip.fake);
    await deleteAsset(ctx, m, r.assetId);
    expect(ctx.videos.objects.size).toBe(0);
    await expect(reserveVideoUpload(ctx, m, { listingId: d.id, contentType: "video/mp4", byteSize: 1000 })).resolves.toBeTruthy();
  });

  it("a post still needs a photo to go live; a video alone isn't enough", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    await reserve(m, d.id, clip.fake);
    await expect(publishListing(ctx, m, d.id)).rejects.toMatchObject({ fields: { photos: expect.any(String) } });
  });
});

describe.skipIf(!hasFfmpeg)("Video compressor (ffmpeg)", () => {
  it("makes a 720p MP4 with no location tag and a poster, deletes the original, and shows it on the post", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    await addReadyPhoto(ctx, m, d.id);
    const r = await reserve(m, d.id, clip.portrait);
    await addReadyPhoto(ctx, m, d.id); // after the video
    await ctx.videos.put(r.key, clip.portrait);
    await completeUpload(ctx, m, r.assetId);

    const logs: string[] = [];
    expect(await runOneVideo(ctx, { log: (l) => logs.push(l) })).toBe(true);
    expect(logs.join("\n")).toMatch(/✓/);

    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, r.assetId));
    expect(a.state).toBe("ready");
    expect([a.width, a.height]).toEqual([720, 1280]); // portrait stays portrait, short side 720
    expect(a.durationMs).toBeGreaterThan(2500);
    expect(a.variants).toEqual({ mp4: `videos/${a.id}/video.mp4`, poster: `videos/${a.id}/poster.webp` });
    expect(ctx.videos.objects.has(r.key)).toBe(false); // original gone

    const mp4 = ctx.videos.objects.get(a.variants!.mp4)!;
    const tags = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format_tags:stream=codec_name", "-of", "json", mp4.file]).toString();
    expect(tags).not.toMatch(/location|\+06\.5244/);
    expect(tags).toMatch(/"h264"/);
    expect(tags).toMatch(/"aac"/);
    expect(mp4.type).toBe("video/mp4");
    expect(ctx.videos.objects.get(a.variants!.poster)?.type).toBe("image/webp");
    expect((await readFile(mp4.file)).length).toBeLessThan((await readFile(clip.portrait)).length);

    const status = await getAssetStatus(ctx, m, r.assetId);
    expect(status).toMatchObject({ kind: "video", state: "ready", video: { src: `https://videos.test/videos/${a.id}/video.mp4` } });

    await publishListing(ctx, m, d.id);
    const pub = await getPublicListing(ctx.db, ctx.storage, d.slug);
    expect(pub?.images).toHaveLength(2);
    expect(pub?.video).toMatchObject({
      id: a.id,
      src: `https://videos.test/videos/${a.id}/video.mp4`,
      poster: `https://videos.test/videos/${a.id}/poster.webp`,
      width: 720,
      height: 1280,
      position: 1, // between the two photos
    });

    // Moving it first puts it before the photos.
    await updateAsset(ctx, m, r.assetId, { sortOrder: 0 });
    const photos = (await getOwnerListing(ctx, m, d.id)).media.filter((x) => x.kind === "image");
    for (const [i, p] of photos.entries()) await updateAsset(ctx, m, p.id, { sortOrder: i + 1 });
    expect((await getPublicListing(ctx.db, ctx.storage, d.slug))?.video?.position).toBe(0);
  });

  it("a video with no sound works too", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserve(m, d.id, clip.silent);
    await ctx.videos.put(r.key, clip.silent);
    await completeUpload(ctx, m, r.assetId);
    await runOneVideo(ctx);
    const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, r.assetId));
    expect(a.state).toBe("ready");
    expect([a.width, a.height]).toEqual([1280, 720]); // landscape: 720 tall
  });

  it("too long, or not a video: fails at once with a reason the maker can act on", async () => {
    const m = await makeMaker(ctx);
    const d1 = await createDraft(ctx, m, completeFields);
    const d2 = await createDraft(ctx, m, completeFields);
    const long = await reserve(m, d1.id, clip.long);
    const fake = await reserve(m, d2.id, clip.fake);
    await ctx.videos.put(long.key, clip.long);
    await ctx.videos.put(fake.key, clip.fake);
    await completeUpload(ctx, m, long.assetId);
    await completeUpload(ctx, m, fake.assetId);
    await runOneVideo(ctx);
    await runOneVideo(ctx);

    const rows = await ctx.db.select().from(mediaAssets);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[long.assetId]).toMatchObject({ state: "failed", failureReason: expect.stringMatching(/up to 60 seconds\. This one is 63/) });
    expect(byId[fake.assetId]).toMatchObject({ state: "failed", failureReason: expect.stringMatching(/isn't a video we can read/) });
    const jobs = await ctx.db.execute<{ attempts: number; state: string }>(sql`select attempts, state from jobs`);
    expect(jobs.every((j) => j.state === "failed" && Number(j.attempts) === 1)).toBe(true); // no pointless retries

    // A failed video frees the slot; retrying it then is refused rather than making two.
    const again = await reserve(m, d2.id, clip.silent);
    await expect(retryProcessing(ctx, m, fake.assetId)).rejects.toMatchObject({ fields: { video: expect.any(String) } });
    await deleteAsset(ctx, m, again.assetId);
    // With the original still there, retry queues it again.
    expect(await retryProcessing(ctx, m, fake.assetId)).toMatchObject({ state: "processing" });
  });

  it("a video deleted while it was being compressed leaves nothing behind", async () => {
    const m = await makeMaker(ctx);
    const d = await createDraft(ctx, m, completeFields);
    const r = await reserve(m, d.id, clip.silent);
    await ctx.videos.put(r.key, clip.silent);
    await completeUpload(ctx, m, r.assetId);
    // Delete the row as the job starts (the store's first call is the original's stat).
    const stat = ctx.videos.stat.bind(ctx.videos);
    ctx.videos.stat = async (key) => {
      const s = await stat(key);
      await ctx.db.delete(mediaAssets).where(eq(mediaAssets.id, r.assetId));
      return s;
    };
    await runOneVideo(ctx);
    expect([...ctx.videos.objects.keys()].filter((k) => k.startsWith("videos/"))).toEqual([]);
  });
});
