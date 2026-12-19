import { route } from "@/server/http";
import { createDesign, listMyDesigns } from "@/server/modules/catalog/maker";

export const GET = route(async (_req, h) => ({ items: await listMyDesigns(h.ctx, await h.actor()) }));
export const POST = route(async (_req, h) => createDesign(h.ctx, await h.actor(), await h.body()));
