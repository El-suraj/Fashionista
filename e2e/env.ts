// Environment for the browser tests: the app, worker and seed all run against the
// dedicated TEST Supabase project, never the one in NEXT_PUBLIC_SUPABASE_URL.
//   .env.local needs: TEST_DATABASE_URL (session pooler, port 5432),
//   E2E_SUPABASE_URL, E2E_SUPABASE_PUBLISHABLE_KEY, E2E_SUPABASE_SECRET_KEY
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3200);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DIST_DIR = ".next-e2e";

const REQUIRED = ["TEST_DATABASE_URL", "E2E_SUPABASE_URL", "E2E_SUPABASE_PUBLISHABLE_KEY", "E2E_SUPABASE_SECRET_KEY"] as const;

/** The Supabase project ref: the subdomain of its URL, or the suffix of a pooler user "postgres.<ref>". */
function refOfUrl(url: string) {
  return new URL(url).hostname.split(".")[0];
}
function refOfDb(url: string) {
  const u = new URL(url);
  return u.username.includes(".") ? u.username.split(".").pop()! : u.hostname.split(".")[1] ?? "";
}

/** Throws with a plain explanation when the test setup is missing or points at the app's own project. */
export function checkE2EConfig(): void {
  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(
      `Browser tests need these in .env.local: ${missing.join(", ")}.\n` +
        "Use the TEST Supabase project (Project Settings → API for the URL and keys; Connect → Session pooler for the database).",
    );
  }
  const e = process.env as Record<string, string>;
  if (!e.TEST_DATABASE_URL.startsWith("postgres")) throw new Error("TEST_DATABASE_URL must be a postgresql:// connection string.");
  const testRef = refOfUrl(e.E2E_SUPABASE_URL);
  const appRef = e.NEXT_PUBLIC_SUPABASE_URL ? refOfUrl(e.NEXT_PUBLIC_SUPABASE_URL) : "";
  if (testRef === appRef) throw new Error("E2E_SUPABASE_URL is the app's own Supabase project. Browser tests change data: point them at the test project.");
  if ([e.DATABASE_URL, e.DATABASE_URL_DIRECT].includes(e.TEST_DATABASE_URL)) throw new Error("TEST_DATABASE_URL must not be the app database.");
  const dbRef = refOfDb(e.TEST_DATABASE_URL);
  if (dbRef && dbRef !== testRef) throw new Error("TEST_DATABASE_URL and E2E_SUPABASE_URL belong to different Supabase projects.");
}

/** Variables for the e2e web server, worker and seed (they override .env.local in those processes). */
export function e2eEnv(): Record<string, string> {
  const e = process.env;
  return {
    NEXT_PUBLIC_SUPABASE_URL: e.E2E_SUPABASE_URL ?? "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: e.E2E_SUPABASE_PUBLISHABLE_KEY ?? "",
    SUPABASE_SECRET_KEY: e.E2E_SUPABASE_SECRET_KEY ?? "",
    DATABASE_URL: e.TEST_DATABASE_URL ?? "",
    DATABASE_URL_DIRECT: e.TEST_DATABASE_URL ?? "",
    GUEST_TOKEN_SECRET: e.E2E_GUEST_TOKEN_SECRET ?? "e2e-guest-secret-e2e-guest-secret-e2e",
    NEXT_PUBLIC_SITE_URL: E2E_BASE_URL,
    MEDIA_ORIGINALS_BUCKET: "media-originals",
    MEDIA_PUBLIC_BUCKET: "media-public",
    SEED_PASSWORD: e.E2E_SEED_PASSWORD ?? "Fashionista-e2e-2026",
    SEED_PHOTOS: "off",
    NEXT_DIST_DIR: E2E_DIST_DIR,
  };
}
