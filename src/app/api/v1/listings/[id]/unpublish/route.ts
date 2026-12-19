import { route } from "@/server/http";
import { unpublishListing } from "@/server/modules/catalog/maker";

export const POST = route<{ id: string }>(async (_req, h) => {
  const row = await unpublishListing(h.ctx, await h.actor(), h.params.id);
  return { id: row.id, status: row.status, version: row.version };
});
