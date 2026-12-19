import { route } from "@/server/http";
import { listMyNotices } from "@/server/modules/moderation";

export const GET = route(async (_req, h) => ({ items: await listMyNotices(h.ctx, await h.actor()) }));
