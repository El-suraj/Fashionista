import { route } from "@/server/http";
import { listMyListings } from "@/server/modules/catalog/maker";

export const GET = route(async (_req, h) => ({ items: await listMyListings(h.ctx, await h.actor()) }));
