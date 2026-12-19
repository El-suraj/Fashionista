import { route } from "@/server/http";
import { getOwnerListing } from "@/server/modules/catalog/maker";

export const GET = route<{ id: string }>(async (_req, h) => getOwnerListing(h.ctx, await h.actor(), h.params.id));
