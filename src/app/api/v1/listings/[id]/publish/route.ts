import { route } from "@/server/http";
import { publishListing } from "@/server/modules/catalog/maker";

export const POST = route<{ id: string }>(async (_req, h) => {
  const row = await publishListing(h.ctx, await h.actor(), h.params.id);
  return { id: row.id, slug: row.slug, status: row.status, version: row.version };
});
