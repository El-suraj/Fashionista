import { route } from "@/server/http";
import { notFound } from "@/server/errors";
import { getPublicProfile } from "@/server/modules/makers";

/** GET /api/v1/makers/:handle?cursor= — public profile + published posts. */
export const GET = route<{ handle: string }>(async (req, h) => {
  const profile = await getPublicProfile(h.ctx, h.params.handle.toLowerCase(), req.nextUrl.searchParams.get("cursor"));
  if (!profile) throw notFound("Maker not found");
  return profile;
});
