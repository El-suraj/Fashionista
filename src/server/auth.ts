import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { AppError } from "./errors";
import { env } from "./env";
import { getDb } from "./db/client";
import { ensureAccount, getActorByAuthUser, type Actor } from "./modules/makers";

/**
 * Supabase Auth client bound to the request cookies. Used ONLY for sign-in
 * (email + password), phone verification and session handling — never for data (all data goes through our modules).
 */
export async function supabaseAuth() {
  const e = env();
  const store = await cookies();
  return createServerClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there; the
          // route handlers that sign in/out do the writing.
        }
      },
    },
  });
}

/**
 * The signed-in maker/moderator, or null for guests.
 *
 * getClaims() checks the session token's signature with the project's public signing key
 * (cached), so most requests make no call to Supabase Auth. getUser() made one on every
 * signed-in request, and any network hiccup there signed the maker out mid-upload.
 * If Auth can't be reached, say so (503) instead of treating the maker as signed out.
 */
export async function currentActor(): Promise<Actor | null> {
  const store = await cookies();
  if (!store.getAll().some((c) => c.name.startsWith("sb-"))) return null; // guest: skip the network hop
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.getClaims();
  if (error) {
    if (isAuthRetryableFetchError(error)) {
      throw new AppError("unavailable", "We couldn't check your sign-in just now. Try again in a moment.");
    }
    return null;
  }
  const userId = data?.claims.sub;
  if (!userId) return null;
  const db = getDb();
  const actor = await getActorByAuthUser(db, userId);
  if (actor) return actor;
  // First request after sign-up / email confirmation: create the account row.
  await ensureAccount(db, userId, typeof data.claims.email === "string" ? data.claims.email : null);
  return getActorByAuthUser(db, userId);
}
