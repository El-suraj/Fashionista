import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError, invalid } from "@/server/errors";
import { rateLimit } from "@/server/lib/rate-limit";
import { authReturnBase, emailField, passwordField } from "@/server/lib/credentials";
import { ensureAccount, getActorByAuthUser, getMe } from "@/server/modules/makers";

/**
 * POST { email, password } — create a maker account.
 * If the Supabase project asks people to confirm their email, no session starts
 * yet: the answer says so and the confirmation link finishes sign-up.
 */
export const POST = route(async (_req, h) => {
  const { email, password } = z.object({ email: emailField, password: passwordField }).parse(await h.body());
  if (h.ip) await rateLimit(h.ctx.db, `signup:ip:${h.ip}`, 10, 3600);
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${authReturnBase(h.ctx.siteUrl)}/auth/callback?next=/studio` },
  });
  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      throw invalid({ email: "An account with this email already exists. Sign in instead." });
    }
    if (error.code === "weak_password") throw invalid({ password: "Choose a stronger password." });
    if (error.code === "over_email_send_rate_limit") {
      throw new AppError("rate_limited", "Too many sign-up emails right now. Try again in a few minutes.");
    }
    throw new AppError("bad_request", "We couldn't create your account. Please try again.");
  }
  if (!data.user) throw new AppError("bad_request", "We couldn't create your account. Please try again.");
  if (!data.session) return { signedIn: false, confirmEmail: true, email };

  await ensureAccount(h.ctx.db, data.user.id, email);
  return { signedIn: true, me: await getMe(h.ctx.db, await getActorByAuthUser(h.ctx.db, data.user.id)) };
});
