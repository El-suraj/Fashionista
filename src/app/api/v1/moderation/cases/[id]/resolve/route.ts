import { route } from "@/server/http";
import { resolveCase } from "@/server/modules/moderation";

/** POST { outcome: restore | remove, reason } — recorded, audited, maker notified. */
export const POST = route<{ id: string }>(async (_req, h) => resolveCase(h.ctx, await h.actor(), h.params.id, await h.body()));
