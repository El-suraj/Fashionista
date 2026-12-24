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
    // Off by default for Supabase's transaction pooler (port 6543). Unprepared queries with
    // parameters cost an extra round trip each (the driver asks the server for their types
    // first). DB_PREPARE=1 turns prepared statements on, for a pooler that supports them.
    prepare: process.env.DB_PREPARE === "1",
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
    // DB_POOL_MAX: connections per server process (default 10). Raise it only when the
    // database is far away (each query holds a connection for a full round trip).
    const max = Number(process.env.DB_POOL_MAX) || undefined;
    g.__fxDb = createDb(url, { max });
  }
  return g.__fxDb.db;
}
