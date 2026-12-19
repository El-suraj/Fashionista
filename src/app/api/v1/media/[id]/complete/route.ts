import { route } from "@/server/http";
import { completeUpload } from "@/server/modules/media";

/** POST — confirm the bytes arrived; queues resizing. */
export const POST = route<{ id: string }>(async (_req, h) => completeUpload(h.ctx, await h.actor(), h.params.id));
