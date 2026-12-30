import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { env } from "@/server/env";
import { AppError, invalid } from "@/server/errors";
import { rateLimit } from "@/server/lib/rate-limit";
import { passwordChangeError, passwordField } from "@/server/lib/credentials";

/**
 * POST { currentPassword, password }: change the password from the Account settings,
 * for makers and staff alike.
 *
 * Unlike the reset-link route, this asks for the current password first, so someone
 * who picks up a phone that's still signed in can't lock the owner out. Afterwards the
 * account's other sessions are signed out; this one stays signed in.
 */
export const POST = route(async (_req, h) => {
  const { currentPassword, password } = z
    .object({
      currentPassword: z.string().min(1, "Enter your current password").max(72),
      password: passwordField,
    })
    .parse(await h.body());
  const actor = await h.actor();
  if (!actor) throw new AppError("unauthenticated", "Sign in again to change your password.");
  await rateLimit(h.ctx.db, `password-change:${actor.accountId}`, 5, 900);

  const supabase = await supabaseAuth();
  const { data: user, error: userError } = await supabase.auth.getUser();
  const email = user.user?.email;
  if (userError || !email) throw new AppError("unauthenticated", "Sign in again to change your password.");

  // Check the current password on a separate client that keeps nothing, so the
  // signed-in session in the cookies is left alone; then end that throwaway session.
  const e = env();
  const check = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { error: wrong } = await check.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (wrong) {
    if (wrong.status && wrong.status >= 500) throw new AppError("unavailable", "We couldn't check your password just now. Try again in a moment.");
    throw invalid({ currentPassword: "That isn't your current password." });
  }
  await check.auth.signOut({ scope: "local" }).catch(() => {});

  if (currentPassword === password)
    throw invalid({
      password: "Choose a password you haven't used here before.",
    });
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw passwordChangeError(error);
  await supabase.auth.signOut({ scope: "others" }).catch(() => {});
  return { changed: true, message: "Password changed" };
});
