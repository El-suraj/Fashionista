import { route } from "@/server/http";
import { getMe } from "@/server/modules/makers";

/** GET — the signed-in account (null for guests). Only ever returns your own private fields. */
export const GET = route(async (_req, h) => ({ me: await getMe(h.ctx.db, await h.actor(), h.ctx.storage) }));
