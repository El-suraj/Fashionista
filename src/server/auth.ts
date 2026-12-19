import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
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

/** The signed-in maker/moderator, or null for guests. Verified against Supabase Auth. */
export async function currentActor(): Promise<Actor | null> {
  const store = await cookies();
  if (!store.getAll().some((c) => c.name.startsWith("sb-"))) return null; // guest: skip the network hop
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const db = getDb();
  const actor = await getActorByAuthUser(db, data.user.id);
  if (actor) return actor;
  // First request after sign-up / email confirmation: create the account row.
  await ensureAccount(db, data.user.id, data.user.email ?? null);
  return getActorByAuthUser(db, data.user.id);
}
