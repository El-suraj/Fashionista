import { z } from "zod";
import { route } from "@/server/http";
import { cachedFeed } from "@/server/feed-cache";

const q = z.object({
  tab: z.enum(["all", "ready_made", "embroidery", "sewing_patterns"]).catch("all"),
  city: z.string().max(60).optional(),
  q: z.string().max(80).optional(),
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(30).catch(12),
});

/** GET /api/v1/feed?tab=&city=&q=&cursor=&limit= — public, briefly cached server-side. */
export const GET = route(async (req) => {
  const p = q.parse(Object.fromEntries(req.nextUrl.searchParams));
  return cachedFeed({ tab: p.tab, city: p.city || null, q: p.q || null, cursor: p.cursor || null, limit: p.limit });
});
