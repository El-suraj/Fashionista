import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError, invalid } from "@/server/errors";
import { normalizePhone } from "@/server/lib/text";
import { rateLimit } from "@/server/lib/rate-limit";
import { getMe, recordVerifiedPhone } from "@/server/modules/makers";

/** POST { phone, code } — Tier 1 verification, step 2: check the code and record the phone. */
export const POST = route(async (_req, h) => {
  const actor = await h.actor();
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
  const body = z.object({ phone: z.string().max(30), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }).parse(await h.body());
  const phone = normalizePhone(body.phone);
  if (!phone) throw invalid({ phone: "Enter a valid phone number" });
  await rateLimit(h.ctx.db, `kyc-verify:account:${actor.accountId}`, 10, 3600);
  const supabase = await supabaseAuth();
  const { error } = await supabase.auth.verifyOtp({ phone, token: body.code, type: "phone_change" });
  if (error) throw invalid({ code: "That code didn't work. Check it or send a new one." });
  await recordVerifiedPhone(h.ctx.db, actor.accountId, phone);
  h.ctx.publicChanged(); // the "Phone verified" mark on the maker's page
  return { me: await getMe(h.ctx.db, { ...actor, phoneVerified: true }) };
});
