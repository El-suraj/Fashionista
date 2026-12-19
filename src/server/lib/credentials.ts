import { z } from "zod";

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
