import { route } from "@/server/http";
import { markNoticeRead } from "@/server/modules/moderation";

export const POST = route<{ id: string }>(async (_req, h) => markNoticeRead(h.ctx, await h.actor(), h.params.id));
