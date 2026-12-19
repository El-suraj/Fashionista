// Apply db/migrations/*.sql in order, once each. Tracks applied files in _migrations.
//   pnpm db:migrate
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

export async function migrate(url: string, log = console.log) {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  try {
    await sql`create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())`;
    await sql`alter table _migrations enable row level security`;
    const done = new Set((await sql<{ name: string }[]>`select name from _migrations`).map((r) => r.name));
    const dir = join(process.cwd(), "db", "migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const body = readFileSync(join(dir, f), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into _migrations (name) values (${f})`;
      });
      log(`applied ${f}`);
    }
    log(files.every((f) => done.has(f)) ? "database already up to date" : "migrations complete");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const isMain = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/migrate.ts");
if (isMain) {
  const url = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL_DIRECT (or DATABASE_URL) in .env.local");
    process.exit(1);
  }
  migrate(url).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
