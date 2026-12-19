import { route } from "@/server/http";
import { upsertProfile } from "@/server/modules/makers";

export const PUT = route(async (_req, h) => {
  const p = await upsertProfile(h.ctx, await h.actor(), await h.body());
  return { handle: p.handle, displayName: p.displayName, city: p.cityDisplay, specialties: p.specialties };
});
