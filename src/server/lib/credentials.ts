import { z } from "zod";
import type { AuthError } from "@supabase/supabase-js";
import { AppError, invalid } from "../errors";

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address, e.g. ada@example.com"));

/** Supabase hashes with bcrypt, which reads at most 72 bytes. */
export const passwordField = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use 72 characters or fewer");

/** Only same-site paths, so a crafted link can't bounce people elsewhere. */
export function safeNext(raw: string | null | undefined, fallback = "/studio"): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\") ? raw : fallback;
}

/** Turns Supabase's answer to a password change into a message for the person changing it. */
export function passwordChangeError(error: AuthError): AppError {
  if (error.code === "same_password") return invalid({ password: "Choose a password you haven't used here before." });
  if (error.code === "weak_password") return invalid({ password: "Choose a stronger password." });
  if (error.code === "reauthentication_needed") {
    return new AppError("forbidden", "For your safety, sign out and sign in again, then change your password.");
  }
  return new AppError("bad_request", "We couldn't change your password. Please try again.");
}

/**
 * Where links in sign-up and reset emails send people back to: the site's own configured address
 * (NEXT_PUBLIC_SITE_URL), not the address the request seemed to come from. A request's own origin
 * can read as an internal or local host, and Supabase only honours return addresses on its
 * Redirect URLs list; anything else falls back to the project's Site URL.
 */
export function authReturnBase(siteUrl: string): string {
  return siteUrl.replace(/\/+$/, "");
}
