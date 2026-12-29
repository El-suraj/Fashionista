import { route } from "@/server/http";
import { reserveVideoUpload } from "@/server/modules/video";

/**
 * POST — reserve a video slot on a post; returns a signed R2 link (valid 1 hour) that only
 * accepts this exact file type and size. Then PUT the file to it and POST /media/:id/complete.
 */
export const POST = route(async (_req, h) => reserveVideoUpload(h.ctx, await h.actor(), await h.body()));
