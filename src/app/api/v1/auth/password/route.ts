import { z } from "zod";
import { route } from "@/server/http";
import { supabaseAuth } from "@/server/auth";
import { AppError, invalid } from "@/server/errors";
import { passwordField } from "@/server/lib/credentials";

/** POST { password } — set a new password (signed in, e.g. from a reset link). */
export const POST = route(async (_req, h) => {
  const { password } = z.object({ password: passwordField }).parse(await h.body());
  if (!(await h.actor())) throw new AppError("unauthenticated", "Your reset link has expired. Request a new one.");
  const supabase = await supabaseAuth();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") throw invalid({ password: "Choose a password you haven't used here before." });
    if (error.code === "weak_password") throw invalid({ password: "Choose a stronger password." });
    throw new AppError("bad_request", "We couldn't change your password. Please try again.");
  }
  return { changed: true, message: "Password changed" };
});
