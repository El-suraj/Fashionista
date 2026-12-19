import { z } from "zod";
import { route } from "@/server/http";
import { listSuggestionsForMaker } from "@/server/modules/engagement";

export const GET = route(async (req, h) => {
  const state = z.enum(["pending", "approved", "rejected", "hidden"]).catch("approved").parse(req.nextUrl.searchParams.get("state"));
  return { items: await listSuggestionsForMaker(h.ctx, await h.actor(), state) };
});
