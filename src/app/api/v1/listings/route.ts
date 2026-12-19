import { route } from "@/server/http";
import { createDraft } from "@/server/modules/catalog/maker";

/** POST /api/v1/listings — create a draft (maker). */
export const POST = route(async (_req, h) => {
  const row = await createDraft(h.ctx, await h.actor(), await h.body());
  return { id: row.id, slug: row.slug, status: row.status, version: row.version };
});
