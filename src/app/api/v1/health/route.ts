import { sql } from "drizzle-orm";
import { route } from "@/server/http";
import { queueAgeSeconds } from "@/server/modules/jobs";

/** GET — liveness + the "image queue age" launch metric. */
export const GET = route(async (_req, h) => {
  const t = Date.now();
  await h.ctx.db.execute(sql`select 1`);
  return { ok: true, dbMs: Date.now() - t, imageQueueAgeSeconds: await queueAgeSeconds(h.ctx.db) };
});
