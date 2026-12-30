import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError } from "@/server/errors";
import { passwordChangeError, passwordField } from "@/server/lib/credentials";

/** POST { password } — set a new password (signed in, e.g. from a reset link). */
export const POST = route(async (_req, h) => {
  const { password } = z.object({ password: passwordField }).parse(await h.body());
  if (!(await h.actor())) throw new AppError("unauthenticated", "Your reset link has expired. Request a new one.");
  const supabase = await supabaseAuth();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw passwordChangeError(error);
  return { changed: true, message: "Password changed" };
});
