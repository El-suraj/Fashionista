import { route } from "@/server/http";
import { completeUpload } from "@/server/modules/media";
import { processPhotosSoon } from "@/server/photo-jobs";

export const maxDuration = 60; // photo processing runs after the response, within this limit

/** POST — confirm the bytes arrived; queues resizing, which starts right after the response. */
export const POST = route<{ id: string }>(async (_req, h) => {
  const r = await completeUpload(h.ctx, await h.actor(), h.params.id);
  processPhotosSoon(h.ctx);
  return r;
});
