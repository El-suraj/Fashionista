import { z } from "zod";
import { route } from "@/server/http";
import { listCases } from "@/server/modules/moderation";

export const GET = route(async (req, h) => {
  const state = z.enum(["open", "restored", "removed"]).catch("open").parse(req.nextUrl.searchParams.get("state"));
  return { items: await listCases(h.ctx, await h.actor(), state) };
});
