import { route } from "@/server/http";
import { retryProcessing } from "@/server/modules/media";

export const POST = route<{ id: string }>(async (_req, h) => retryProcessing(h.ctx, await h.actor(), h.params.id));
