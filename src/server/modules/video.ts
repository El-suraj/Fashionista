// Video on posts, web side: reserve an upload slot in R2, confirm it arrived, queue the
// compressor. The compressor itself (ffmpeg on our own server) is in src/server/video/compress.ts.
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { listings, mediaAssets } from "../db/schema";
import { AppError, forbidden, invalid, notFound } from "../errors";
import { rateLimit } from "../lib/rate-limit";
import { r2PublicUrl } from "../storage/r2";
import type { Ctx, VideoStore } from "../ports";
import { enqueue } from "./jobs";
import { requireMaker, type Actor } from "./makers";

export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB: a 60 s phone video at 1080p is ~130 MB
export const MAX_VIDEO_SECONDS = 60;
/** MP4 and WebM from Android and browsers, MOV from iPhones, 3GP from older phones. */
export const VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm", "video/3gpp"] as const;
export const VIDEO_JOB = "media.video";
/** New video uploads per maker per day: enough for real use, a ceiling on storage abuse. */
const VIDEO_UPLOADS_PER_DAY = 20;

type Asset = typeof mediaAssets.$inferSelect;

export const videoKeys = (assetId: string) => ({
  mp4: `videos/${assetId}/video.mp4`,
  poster: `videos/${assetId}/poster.webp`,
});

export function requireVideos(ctx: Ctx): VideoStore {
  if (!ctx.videos) throw new AppError("unavailable", "Video uploads aren't switched on yet.");
  return ctx.videos;
}

/** Public URLs for a ready video, or null. */
export function videoUrls(variants: Record<string, string> | null | undefined) {
  if (!variants?.mp4 || !variants.poster) return null;
  const src = r2PublicUrl(variants.mp4);
  const poster = r2PublicUrl(variants.poster);
  return src && poster ? { src, poster } : null;
}

const reserveVideoInput = z.object({
  listingId: z.uuid(),
  contentType: z.enum(VIDEO_TYPES, { message: "Use an MP4, MOV or WebM video." }),
  byteSize: z
    .number()
    .int()
    .positive()
    .max(MAX_VIDEO_BYTES, `Videos must be ${MAX_VIDEO_BYTES / 1024 / 1024} MB or smaller.`),
  /** What the browser read from the file. A hint only: the compressor checks the real length. */
  durationSeconds: z.number().nonnegative().max(MAX_VIDEO_SECONDS + 0.5, `Videos can be up to ${MAX_VIDEO_SECONDS} seconds.`).optional(),
});

/**
 * Step 1: check the post, create the asset row, return a signed R2 link the browser PUTs the
 * original to. The link only accepts this exact type and size.
 */
export async function reserveVideoUpload(ctx: Ctx, actor: Actor | null, raw: unknown) {
  requireMaker(actor);
  const videos = requireVideos(ctx);
  const input = reserveVideoInput.parse(raw);
  await rateLimit(ctx.db, `video:m:${actor.makerId}`, VIDEO_UPLOADS_PER_DAY, 86_400);

  const asset = await ctx.db.transaction(async (tx) => {
    const [l] = await tx.select().from(listings).where(eq(listings.id, input.listingId)).for("update").limit(1);
    if (!l) throw notFound("Listing not found");
    if (l.makerId !== actor.makerId) throw forbidden("You can only add a video to your own posts.");
    if (l.status !== "draft" && l.status !== "published") throw new AppError("conflict", "This post is under review.");
    const [{ n, maxSort }] = await tx.execute<{ n: number; maxSort: number | null }>(sql`
      select count(*) filter (where kind = 'video')::int as n, max(sort_order) as "maxSort"
      from media_assets where listing_id = ${input.listingId} and state <> 'failed'`);
    if (Number(n) >= 1) throw invalid({ video: "A post can have one video. Remove the current one first." });

    const id = crypto.randomUUID();
    const [row] = await tx
      .insert(mediaAssets)
      .values({
        id,
        makerId: actor.makerId,
        listingId: input.listingId,
        purpose: "listing",
        kind: "video",
        state: "pending",
        originalKey: `incoming/${actor.makerId}/${id}/original`,
        contentType: input.contentType,
        byteSize: input.byteSize,
        sortOrder: (maxSort ?? -1) + 1,
      })
      .returning();
    return row;
  });

  const uploadUrl = await videos.presignUpload(asset.originalKey, asset.contentType, asset.byteSize);
  return { assetId: asset.id, uploadUrl, contentType: asset.contentType, byteSize: asset.byteSize, maxBytes: MAX_VIDEO_BYTES };
}

/** Step 2: the bytes are in R2 and the right size; queue the compressor. Idempotent. */
export async function completeVideoUpload(ctx: Ctx, a: Asset) {
  if (a.state === "processing" || a.state === "ready") return { assetId: a.id, state: a.state };
  if (a.state === "failed") throw new AppError("conflict", "This upload failed. Try again or upload a different video.");
  const videos = requireVideos(ctx);

  const stat = await videos.stat(a.originalKey);
  if (!stat) throw new AppError("conflict", "We didn't receive the video yet. Please upload it again.");
  if (stat.size > MAX_VIDEO_BYTES) {
    await markVideoFailed(ctx, a.id, `File is larger than ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`);
    await videos.remove([a.originalKey]).catch(() => {});
    throw invalid({ video: `Videos must be ${MAX_VIDEO_BYTES / 1024 / 1024} MB or smaller.` });
  }

  await ctx.db.transaction(async (tx) => {
    await tx
      .update(mediaAssets)
      .set({ state: "processing", byteSize: stat.size || a.byteSize, updatedAt: new Date() })
      .where(and(eq(mediaAssets.id, a.id), eq(mediaAssets.state, "pending")));
    await enqueue(tx, VIDEO_JOB, { assetId: a.id }, `${VIDEO_JOB}:${a.id}`);
  });
  return { assetId: a.id, state: "processing" as const };
}

/** Maker-triggered retry after a failure. */
export async function retryVideo(ctx: Ctx, a: Asset) {
  if (a.state !== "failed") return { assetId: a.id, state: a.state };
  const videos = requireVideos(ctx);
  // A failed video doesn't count toward "one per post", so another may have been added since.
  const [{ others }] = await ctx.db.execute<{ others: number }>(sql`
    select count(*)::int as others from media_assets
    where listing_id = ${a.listingId} and kind = 'video' and state <> 'failed' and id <> ${a.id}`);
  if (Number(others) > 0) throw invalid({ video: "This post already has a video. Remove it first." });

  const stat = await videos.stat(a.originalKey);
  if (!stat) {
    await ctx.db.update(mediaAssets).set({ state: "pending", failureReason: null, updatedAt: new Date() }).where(eq(mediaAssets.id, a.id));
    const uploadUrl = await videos.presignUpload(a.originalKey, a.contentType, a.byteSize);
    return { assetId: a.id, state: "pending" as const, uploadUrl, contentType: a.contentType, byteSize: a.byteSize };
  }
  await ctx.db.transaction(async (tx) => {
    await tx.update(mediaAssets).set({ state: "processing", failureReason: null, updatedAt: new Date() }).where(eq(mediaAssets.id, a.id));
    await enqueue(tx, VIDEO_JOB, { assetId: a.id }, `${VIDEO_JOB}:${a.id}`);
  });
  return { assetId: a.id, state: "processing" as const };
}

/** Best-effort cleanup after the row is deleted. */
export async function removeVideoObjects(ctx: Ctx, a: Asset) {
  if (!ctx.videos) return;
  await ctx.videos.remove([a.originalKey, ...Object.values(a.variants ?? {})]);
}

export async function markVideoFailed(ctx: Ctx, assetId: string, reason: string) {
  await ctx.db
    .update(mediaAssets)
    .set({ state: "failed", failureReason: reason, updatedAt: new Date() })
    .where(and(eq(mediaAssets.id, assetId), ne(mediaAssets.state, "ready")));
}
