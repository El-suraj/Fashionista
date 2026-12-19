import { sql } from "drizzle-orm";
import type { Ctx } from "./ports";
import { claimJob, completeJob, failJob, reclaimStuckJobs } from "./modules/jobs";
import { expireAbandonedUploads, markAssetFailed, PermanentMediaError, processImageJob, PROCESS_JOB } from "./modules/media";

/** Process one job if any is ready. Returns false when the queue is empty. */
export async function runOne(ctx: Ctx, log: (msg: string) => void = () => {}): Promise<boolean> {
  const job = await claimJob(ctx.db, [PROCESS_JOB]);
  if (!job) return false;
  const started = Date.now();
  try {
    await processImageJob(ctx, job);
    await completeJob(ctx.db, job.id);
    log(`✓ ${job.kind} ${job.payload.assetId} in ${Date.now() - started}ms`);
  } catch (e) {
    const permanent = e instanceof PermanentMediaError;
    const message = e instanceof Error ? e.message : String(e);
    const gaveUp = await failJob(ctx.db, job, message, permanent);
    if (gaveUp) {
      await markAssetFailed(
        ctx,
        String(job.payload.assetId),
        permanent ? message : "We couldn't process this photo. Retry or upload a different one.",
      );
    }
    log(`✗ ${job.kind} ${job.payload.assetId} attempt ${job.attempts}: ${message}${gaveUp ? " (gave up)" : " (will retry)"}`);
  }
  return true;
}

/** Drain the queue (used by the seed script and tests). Waits for backoff when asked. */
export async function drain(ctx: Ctx, opts: { log?: (m: string) => void; maxJobs?: number } = {}) {
  let n = 0;
  while (n < (opts.maxJobs ?? 10_000) && (await runOne(ctx, opts.log))) n++;
  return n;
}

export async function housekeeping(ctx: Ctx) {
  await reclaimStuckJobs(ctx.db);
  await expireAbandonedUploads(ctx);
  await ctx.db.execute(sql`delete from rate_limits where window_start < now() - interval '2 days'`);
}
