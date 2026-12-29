// The video compressor: one job = download the original from R2, check it, make a 720p H.264
// MP4 (no location or other metadata) and a WebP poster, upload both, delete the original.
// Runs on our own server (worker/video.ts), never on Vercel. Doesn't import sharp, so it
// bundles into a single file.
import { spawn } from "node:child_process";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { mediaAssets } from "../db/schema";
import { claimJob, completeJob, failJob, touchJob, type JobRow } from "../modules/jobs";
import { markVideoFailed, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, requireVideos, VIDEO_JOB, videoKeys } from "../modules/video";
import type { Ctx } from "../ports";

/** An error retrying won't fix (not a video, too long…). Its message is shown to the maker. */
export class PermanentVideoError extends Error {}

export interface CompressOptions {
  ffmpeg?: string;
  ffprobe?: string;
  /** Threads for x264. The server's systemd slice caps CPU anyway. */
  threads?: number;
  /** Longest a single ffmpeg run may take before we give up on it. */
  timeoutMs?: number;
  log?: (m: string) => void;
}

/** Short side of the output. 720 keeps a 60 s video around 15-20 MB. */
export const OUTPUT_SHORT_SIDE = 720;
const HEARTBEAT_MS = 20_000;

type Probe = { durationSeconds: number; hasVideo: boolean; hasAudio: boolean };

function run(cmd: string, args: string[], timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    // ffmpeg is chatty on stderr; keep only the tail for error messages.
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} ${signal ? `was stopped (${signal})` : `exited with ${code}`}: ${stderr.trim().split("\n").slice(-3).join(" | ")}`));
    });
  });
}

export async function probe(file: string, opts: CompressOptions = {}): Promise<Probe> {
  let out: string;
  try {
    ({ stdout: out } = await run(
      opts.ffprobe ?? "ffprobe",
      ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", file],
      60_000,
    ));
  } catch {
    throw new PermanentVideoError("This file isn't a video we can read. Try exporting it as MP4.");
  }
  const j = JSON.parse(out) as { format?: { duration?: string }; streams?: { codec_type?: string }[] };
  const streams = j.streams ?? [];
  return {
    durationSeconds: Number(j.format?.duration ?? 0),
    hasVideo: streams.some((s) => s.codec_type === "video"),
    hasAudio: streams.some((s) => s.codec_type === "audio"),
  };
}

/** ffmpeg arguments for the feed MP4. Exported for tests. */
export function mp4Args(input: string, output: string, p: Probe, threads: number): string[] {
  const s = OUTPUT_SHORT_SIDE;
  // Shrink so the short side is at most 720 (never enlarge), keep the shape, even sizes for H.264.
  // ffmpeg applies the phone's rotation flag first, so portrait videos stay portrait.
  const scale =
    `scale=w='if(gt(iw,ih),-2,trunc(min(${s},iw)/2)*2)':h='if(gt(iw,ih),trunc(min(${s},ih)/2)*2,-2)'`;
  return [
    "-hide_banner", "-nostdin", "-y",
    "-i", input,
    "-map", "0:v:0",
    ...(p.hasAudio ? ["-map", "0:a:0"] : []),
    "-t", String(MAX_VIDEO_SECONDS + 1),
    "-vf", `${scale},format=yuv420p`,
    "-fpsmax", "30",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-profile:v", "high",
    "-maxrate", "2500k", "-bufsize", "5000k",
    ...(p.hasAudio ? ["-c:a", "aac", "-b:a", "96k", "-ac", "2"] : ["-an"]),
    // No GPS location, camera model or other metadata from the original.
    "-map_metadata", "-1", "-map_chapters", "-1",
    "-movflags", "+faststart", // playback starts before the whole file has downloaded
    "-threads", String(threads),
    output,
  ];
}

export function posterArgs(video: string, output: string, durationSeconds: number): string[] {
  const at = Math.min(1, durationSeconds / 3).toFixed(2); // a frame just after the start, not a black first frame
  return ["-hide_banner", "-nostdin", "-y", "-ss", at, "-i", video, "-frames:v", "1", "-c:v", "libwebp", "-quality", "78", output];
}

async function outputSize(file: string, opts: CompressOptions) {
  const { stdout } = await run(
    opts.ffprobe ?? "ffprobe",
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", file],
    60_000,
  );
  const j = JSON.parse(stdout) as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } };
  return { width: j.streams?.[0]?.width ?? null, height: j.streams?.[0]?.height ?? null, durationSeconds: Number(j.format?.duration ?? 0) };
}

/** Compress one video. Idempotent: output keys are fixed, so a retry overwrites. */
export async function processVideoJob(ctx: Ctx, job: Pick<JobRow, "id" | "payload">, opts: CompressOptions = {}) {
  const videos = requireVideos(ctx);
  const assetId = String(job.payload.assetId ?? "");
  const [a] = await ctx.db.select().from(mediaAssets).where(eq(mediaAssets.id, assetId)).limit(1);
  if (!a || a.kind !== "video" || a.state === "ready") return; // deleted meanwhile, or done already

  const dir = await mkdtemp(join(tmpdir(), "fashionista-video-"));
  const heartbeat = setInterval(() => touchJob(ctx.db, job.id).catch(() => {}), HEARTBEAT_MS);
  try {
    const input = join(dir, "original");
    const mp4 = join(dir, "video.mp4");
    const poster = join(dir, "poster.webp");
    const timeoutMs = opts.timeoutMs ?? 15 * 60_000;

    const original = await videos.stat(a.originalKey);
    if (!original) throw new PermanentVideoError("We didn't receive the video. Please upload it again.");
    if (original.size > MAX_VIDEO_BYTES) throw new PermanentVideoError(`File is larger than ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`);
    await videos.downloadToFile(a.originalKey, input);

    const p = await probe(input, opts);
    if (!p.hasVideo) throw new PermanentVideoError("This file has no video in it.");
    if (p.durationSeconds < 1) throw new PermanentVideoError("This video is too short.");
    if (p.durationSeconds > MAX_VIDEO_SECONDS + 0.5) {
      throw new PermanentVideoError(`Videos can be up to ${MAX_VIDEO_SECONDS} seconds. This one is ${Math.round(p.durationSeconds)} seconds.`);
    }

    const started = Date.now();
    try {
      await run(opts.ffmpeg ?? "ffmpeg", mp4Args(input, mp4, p, opts.threads ?? 2), timeoutMs);
    } catch (e) {
      // A file ffprobe could read but ffmpeg can't decode won't get better on retry.
      if (e instanceof Error && /Invalid data|could not find codec|Decoder .* not found/i.test(e.message)) {
        throw new PermanentVideoError("This video uses a format we can't convert. Try exporting it as MP4.");
      }
      throw e;
    }
    await run(opts.ffmpeg ?? "ffmpeg", posterArgs(mp4, poster, p.durationSeconds), 60_000);
    const out = await outputSize(mp4, opts);
    const bytes = (await stat(mp4)).size;
    opts.log?.(
      `compressed ${a.id}: ${(original.size / 1e6).toFixed(1)} MB → ${(bytes / 1e6).toFixed(1)} MB, ` +
        `${out.width}x${out.height}, ${out.durationSeconds.toFixed(1)} s, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
    );

    const keys = videoKeys(a.id);
    await videos.uploadFile(keys.poster, poster, "image/webp");
    await videos.uploadFile(keys.mp4, mp4, "video/mp4");

    // Only mark ready if it still exists: the maker may have deleted it while we worked.
    const updated = await ctx.db
      .update(mediaAssets)
      .set({
        state: "ready",
        variants: { mp4: keys.mp4, poster: keys.poster },
        width: out.width,
        height: out.height,
        durationMs: Math.round(out.durationSeconds * 1000),
        byteSize: bytes,
        failureReason: null,
        updatedAt: new Date(),
      })
      .where(eq(mediaAssets.id, a.id))
      .returning({ id: mediaAssets.id });
    if (!updated.length) await videos.remove([keys.mp4, keys.poster]).catch(() => {});
    // The original may carry the phone's location: don't keep it.
    await videos.remove([a.originalKey]).catch(() => {});
  } finally {
    clearInterval(heartbeat);
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Process one video job if any is waiting. Returns false when the queue is empty. */
export async function runOneVideo(ctx: Ctx, opts: CompressOptions = {}): Promise<boolean> {
  const job = await claimJob(ctx.db, [VIDEO_JOB]);
  if (!job) return false;
  const log = opts.log ?? (() => {});
  try {
    await processVideoJob(ctx, job, opts);
    await completeJob(ctx.db, job.id);
    log(`✓ ${job.payload.assetId}`);
  } catch (e) {
    const permanent = e instanceof PermanentVideoError;
    const message = e instanceof Error ? e.message : String(e);
    const gaveUp = await failJob(ctx.db, job, message, permanent);
    if (gaveUp) {
      await markVideoFailed(
        ctx,
        String(job.payload.assetId),
        permanent ? message : "We couldn't prepare this video. Try again or upload a different one.",
      );
    }
    log(`✗ ${job.payload.assetId} attempt ${job.attempts}: ${message}${gaveUp ? " (gave up)" : " (will retry)"}`);
  }
  return true;
}
