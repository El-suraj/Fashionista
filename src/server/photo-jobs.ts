// Photo processing inside the web app, so no separate always-on worker host is needed.
//
// After an upload (and whenever the studio checks on a photo that isn't ready), the request
// schedules a short drain of the photo queue to run after its response is sent. `after` is
// best-effort, so the queue itself is what makes it reliable: a job stays queued until a
// later nudge (the studio checks every few seconds), the next upload, or the daily
// housekeeping call picks it up. Several instances can drain at once: jobs are claimed
// with FOR UPDATE SKIP LOCKED.
//
// Set PHOTO_WORKER=external when a separate `pnpm worker` process runs instead.
import { after } from "next/server";
import type { Ctx } from "./ports";
import { reclaimStuckJobs } from "./modules/jobs";
import { drain } from "./worker-core";

/** Jobs left "running" this long were cut off (a request's time limit is 60 s). */
const STUCK_AFTER_SECONDS = 120;
const MAX_JOBS_PER_NUDGE = 10;

let draining = false;

export const inlinePhotoJobs = () => process.env.PHOTO_WORKER !== "external";

/** Process waiting photos after this response is sent. Cheap when the queue is empty. */
export function processPhotosSoon(ctx: Ctx) {
  if (!inlinePhotoJobs()) return;
  after(async () => {
    if (draining) return; // this instance is already working through the queue
    draining = true;
    try {
      await reclaimStuckJobs(ctx.db, STUCK_AFTER_SECONDS);
      await drain(ctx, { maxJobs: MAX_JOBS_PER_NUDGE, log: (m) => console.log(`[photos] ${m}`) });
    } catch (e) {
      console.error(`[photos] couldn't process the queue: ${e instanceof Error ? e.message : e}`);
    } finally {
      draining = false;
    }
  });
}
