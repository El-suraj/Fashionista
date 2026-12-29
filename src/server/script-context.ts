// Context for code running OUTSIDE Next.js: the worker and scripts.
import { config } from "dotenv";
import { createDb } from "./db/client";
import type { Ctx } from "./ports";
import { r2ConfigFromEnv, r2VideoStore } from "./storage/r2";
import { supabaseStorage } from "./storage/supabase";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export function need(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}. Copy .env.example to .env.local and fill it in.`);
    process.exit(1);
  }
  return v;
}

/** `direct` uses DATABASE_URL_DIRECT (session pooler / direct) for migrations and long scripts. */
export function scriptCtx(opts: { direct?: boolean; max?: number } = {}) {
  const url = opts.direct ? (process.env.DATABASE_URL_DIRECT ?? need("DATABASE_URL")) : need("DATABASE_URL");
  const { db, sql } = createDb(url, { max: opts.max ?? 4 });
  const ctx: Ctx = {
    db,
    storage: supabaseStorage(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY")),
    videos: (() => {
      const cfg = r2ConfigFromEnv();
      return cfg ? r2VideoStore(cfg) : null;
    })(),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    guestSecret: need("GUEST_TOKEN_SECRET"),
    publicChanged: () => {}, // the feed cache lives in the web process; its 45s expiry covers worker changes
  };
  return { ctx, close: () => sql.end({ timeout: 5 }) };
}
