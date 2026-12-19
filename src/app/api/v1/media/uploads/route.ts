import { route } from "@/server/http";
import { reserveUpload } from "@/server/modules/media";

/** POST — reserve an upload slot; returns a short-lived signed URL for a direct browser upload. */
export const POST = route(async (_req, h) => reserveUpload(h.ctx, await h.actor(), await h.body()));
