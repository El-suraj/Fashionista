import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/lib/rate-limit";
import { emailField } from "@/server/lib/credentials";
import { ensureAccount, getActorByAuthUser, getMe } from "@/server/modules/makers";

/** POST { email, password } — start a session. */
export const POST = route(async (_req, h) => {
  const { email, password } = z.object({ email: emailField, password: z.string().min(1, "Enter your password").max(72) }).parse(await h.body());
  await rateLimit(h.ctx.db, `signin:email:${email}`, 10, 900);
  if (h.ip) await rateLimit(h.ctx.db, `signin:ip:${h.ip}`, 40, 900);
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      throw new AppError("forbidden", "Confirm your email first. Open the link we sent you, then sign in.");
    }
    throw new AppError("unauthenticated", "That email and password don't match. Check them or reset your password.");
  }
  await ensureAccount(h.ctx.db, data.user.id, data.user.email ?? email);
  return { signedIn: true, me: await getMe(h.ctx.db, await getActorByAuthUser(h.ctx.db, data.user.id)) };
});
