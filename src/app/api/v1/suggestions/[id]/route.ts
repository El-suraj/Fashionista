import { route } from "@/server/http";
import { decideSuggestion } from "@/server/modules/engagement";

/** PATCH { state: approved | rejected | hidden } — listing owner or moderator only. */
export const PATCH = route<{ id: string }>(async (_req, h) => decideSuggestion(h.ctx, await h.actor(), h.params.id, await h.body()));
