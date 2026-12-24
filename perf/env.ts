// Speed and load tests run against the dedicated TEST Supabase project, like the browser tests.
// The app and workers use the transaction pooler (port 6543), as production does; scripts
// that need a session (migrations, bulk seeding) use the session pooler (port 5432).
import { checkE2EConfig, e2eEnv } from "../e2e/env";

export const PERF_PORT = Number(process.env.PERF_PORT ?? 3300);
export const PERF_BASE_URL = `http://localhost:${PERF_PORT}`;

export function perfEnv(): Record<string, string> {
  checkE2EConfig();
  const env = e2eEnv();
  // PERF_DATABASE_URL: a database next to this machine (e.g. a local copy of the test data),
  // to measure the app without the internet round trip to Supabase. Storage and sign-in
  // still use the TEST project.
  const local = process.env.PERF_DATABASE_URL;
  if (local) return { ...env, DATABASE_URL: local, DATABASE_URL_DIRECT: local, NEXT_PUBLIC_SITE_URL: PERF_BASE_URL };
  const session = new URL(env.DATABASE_URL);
  const transaction = new URL(env.DATABASE_URL);
  transaction.port = "6543";
  return {
    ...env,
    DATABASE_URL: transaction.toString(),
    DATABASE_URL_DIRECT: session.toString(),
    NEXT_PUBLIC_SITE_URL: PERF_BASE_URL,
  };
}

/** Load-test makers and their posts all use this handle prefix, so they're easy to remove. */
export const LOAD_PREFIX = "load.";
