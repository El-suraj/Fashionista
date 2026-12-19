import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;
/** A database handle or an open transaction — module functions accept either. */
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0] | DB;

const g = globalThis as unknown as { __fxDb?: { db: DB; sql: postgres.Sql } };

export function createDb(url: string, opts: { max?: number } = {}) {
  const sql = postgres(url, {
    max: opts.max ?? 10,
    prepare: false, // required by Supabase's transaction pooler (port 6543)
    // One query per connection at a time. By default the driver pipelines extra
    // queries onto busy connections once all `max` are in use; through the
    // transaction pooler that can leave a server session stuck mid-statement
    // (open implicit transaction, row locks held). Queries queue instead.
    max_pipeline: 1,
    // Fail a request that can't get a connection, rather than hang it.
    queue_timeout: 20,
    idle_timeout: 20,
    connect_timeout: 15,
    onnotice: () => {},
  });
  return { db: drizzle(sql, { schema }), sql };
}

/** Process-wide singleton (survives Next.js dev hot reloads). */
export function getDb(): DB {
  if (!g.__fxDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. See .env.example.");
    g.__fxDb = createDb(url);
  }
  return g.__fxDb.db;
}
