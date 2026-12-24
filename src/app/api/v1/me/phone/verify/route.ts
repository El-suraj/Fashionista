import { z } from "zod";
import { route } from "@/server/http";
import { getMe } from "@/server/modules/makers";
import { confirmPhoneVerification } from "@/server/modules/phone";
import { appPhoneVerifier } from "@/server/phone";

/** POST { phone, code } — Tier 1 verification, step 2: check the code and record the phone. */
export const POST = route(async (_req, h) => {
  const body = z.object({ phone: z.string().max(30), code: z.string().max(10) }).parse(await h.body());
  const actor = await h.actor();
  await confirmPhoneVerification(h.ctx, appPhoneVerifier(), actor, body.phone, body.code);
  h.ctx.publicChanged("soon"); // the "Phone verified" mark on the maker's page
  return { me: await getMe(h.ctx.db, { ...actor!, phoneVerified: true }) };
});
