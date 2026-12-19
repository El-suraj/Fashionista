import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError, invalid } from "@/server/errors";
import { normalizePhone } from "@/server/lib/text";
import { rateLimit } from "@/server/lib/rate-limit";

/**
 * POST { phone } — Tier 1 verification, step 1: text a 6-digit code to the
 * number. The number stays private; only "Phone verified" is ever shown.
 */
export const POST = route(async (_req, h) => {
  const actor = await h.actor();
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
  const { phone: raw } = z.object({ phone: z.string().max(30) }).parse(await h.body());
  const phone = normalizePhone(raw);
  if (!phone) throw invalid({ phone: "Enter a valid phone number, e.g. 0803 000 0000" });
  await rateLimit(h.ctx.db, `kyc:account:${actor.accountId}`, 5, 3600);
  await rateLimit(h.ctx.db, `kyc:phone:${phone}`, 5, 3600);
  const supabase = await supabaseAuth();
  const { error } = await supabase.auth.updateUser({ phone });
  if (error) {
    if (error.code === "phone_exists") throw invalid({ phone: "That number is already verified on another account." });
    if (error.code === "over_sms_send_rate_limit") throw new AppError("rate_limited", "Too many codes sent. Wait a few minutes and try again.");
    throw new AppError("bad_request", "We couldn't send a code to that number. Please try again.");
  }
  return { sent: true, phone };
});
