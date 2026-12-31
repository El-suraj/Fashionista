import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { rateLimit } from "@/server/lib/rate-limit";
import { authReturnBase, emailField } from "@/server/lib/credentials";

/**
 * POST { email } — email a reset link. Always answers the same way, so this
 * can't be used to find out which emails have accounts.
 */
export const POST = route(async (_req, h) => {
  const { email } = z.object({ email: emailField }).parse(await h.body());
  await rateLimit(h.ctx.db, `forgot:email:${email}`, 3, 3600);
  if (h.ip) await rateLimit(h.ctx.db, `forgot:ip:${h.ip}`, 10, 3600);
  const supabase = await supabaseAuth();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${authReturnBase(h.ctx.siteUrl)}/auth/callback?next=/reset-password`,
  });
  return { sent: true, message: "If that email has an account, a reset link is on its way." };
});
