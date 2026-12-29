import { route } from "@/server/http";
import { deleteAsset, getAssetStatus, updateAsset } from "@/server/modules/media";
import { processPhotosSoon } from "@/server/photo-jobs";

export const maxDuration = 60;

/** GET — a photo's state. While it isn't ready, also nudges the photo queue. */
export const GET = route<{ id: string }>(async (_req, h) => {
  const a = await getAssetStatus(h.ctx, await h.actor(), h.params.id);
  if (a.kind === "image" && a.state === "processing") processPhotosSoon(h.ctx);
  return a;
});
export const PATCH = route<{ id: string }>(async (_req, h) => updateAsset(h.ctx, await h.actor(), h.params.id, await h.body()));
export const DELETE = route<{ id: string }>(async (_req, h) => deleteAsset(h.ctx, await h.actor(), h.params.id));
