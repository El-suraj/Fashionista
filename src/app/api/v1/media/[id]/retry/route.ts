import { route } from "@/server/http";
import { retryProcessing } from "@/server/modules/media";
import { processPhotosSoon } from "@/server/photo-jobs";

export const maxDuration = 60;

export const POST = route<{ id: string }>(async (_req, h) => {
  const r = await retryProcessing(h.ctx, await h.actor(), h.params.id);
  processPhotosSoon(h.ctx);
  return r;
});
