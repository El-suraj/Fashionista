import { route } from "@/server/http";
import { like, likeState, unlike } from "@/server/modules/engagement";

/** Guest likes — idempotent per browser; no account needed. */
export const GET = route<{ id: string }>(async (_req, h) => likeState(h.ctx, await h.existingGuest(), h.params.id));
export const PUT = route<{ id: string }>(async (_req, h) => like(h.ctx, await h.guest(), h.params.id));
export const DELETE = route<{ id: string }>(async (_req, h) => unlike(h.ctx, await h.guest(), h.params.id));
