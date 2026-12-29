import { route } from "@/server/http";
import { getOwnerListing } from "@/server/modules/catalog/maker";
import { processPhotosSoon } from "@/server/photo-jobs";

export const maxDuration = 60;

/** GET — the maker's own post. While a photo is still being prepared, also nudges the photo queue. */
export const GET = route<{ id: string }>(async (_req, h) => {
  const l = await getOwnerListing(h.ctx, await h.actor(), h.params.id);
  if (l.media.some((m) => m.kind === "image" && m.state === "processing")) processPhotosSoon(h.ctx);
  return l;
});
