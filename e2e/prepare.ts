// Gets the TEST Supabase project ready for the browser tests, then builds the app for it.
//   pnpm e2e:prepare            buckets, demo data (if missing), QA cleanup, build
//   pnpm e2e:prepare --fresh    also wipes and reseeds the demo data
//   E2E_SKIP_BUILD=1            reuse the last e2e build
// The unit tests share this database and wipe it, so the demo data is reseeded whenever it's gone.
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { migrate } from "../scripts/migrate";
import { checkE2EConfig, e2eEnv } from "./env";

const log = (m: string) => console.log(`[e2e] ${m}`);

async function main() {
  checkE2EConfig();
  const env = e2eEnv();
  const run = (cmd: string) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

  log("storage buckets");
  run("pnpm exec tsx scripts/setup-storage.ts");

  log("database schema");
  await migrate(env.DATABASE_URL, (m) => log(m));

  const sql = postgres(env.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const seeded = await isSeeded(sql);
    if (!seeded || process.argv.includes("--fresh")) {
      log(seeded ? "--fresh: wiping and reseeding demo data" : "demo data missing (the unit tests wipe this database): seeding");
      await emptyBuckets(env);
      run("pnpm exec tsx scripts/seed.ts --reset");
    } else {
      log("demo data present");
    }
    await cleanQaData(sql);
  } finally {
    await sql.end({ timeout: 5 });
  }

  if (process.env.E2E_SKIP_BUILD === "1") log("E2E_SKIP_BUILD=1: reusing the last build");
  else {
    log("building the app for the test project");
    run("pnpm exec next build");
  }
}

async function isSeeded(sql: postgres.Sql) {
  try {
    const [r] = await sql`
      select (select count(*)::int from maker_profiles where handle = 'amaka.stitches') as amaka,
             (select count(*)::int from listings where status = 'published') as live,
             (select count(*)::int from accounts where role = 'moderator') as mods`;
    return r.amaka === 1 && r.live >= 30 && r.mods >= 1;
  } catch {
    return false; // tables don't exist yet
  }
}

/** Remove what earlier browser-test runs created (headings start with "E2E"), and reset rate limits. */
async function cleanQaData(sql: postgres.Sql) {
  const qa = await sql<{ id: string }[]>`select id from listings where heading like 'E2E%'`;
  const ids = qa.map((r) => r.id);
  if (ids.length) {
    await sql.begin(async (tx) => {
      const assets = (await tx<{ id: string }[]>`select id from media_assets where listing_id in ${tx(ids)}`).map((a) => a.id);
      if (assets.length) await tx`delete from jobs where payload->>'assetId' in ${tx(assets)}`;
      await tx`delete from suggestion_reports where suggestion_id in (select id from suggestions where listing_id in ${tx(ids)})`;
      await tx`delete from maker_notices where listing_id in ${tx(ids)}`;
      await tx`delete from moderation_cases where listing_id in ${tx(ids)}`;
      await tx`delete from reports where listing_id in ${tx(ids)}`;
      await tx`delete from suggestions where listing_id in ${tx(ids)}`;
      await tx`delete from likes where listing_id in ${tx(ids)}`;
      await tx`delete from listing_tags where listing_id in ${tx(ids)}`;
      await tx`delete from media_assets where listing_id in ${tx(ids)}`;
      await tx`delete from listings where id in ${tx(ids)}`;
    });
  }
  await sql`delete from designs d where d.title like 'E2E%' and not exists (select 1 from listings l where l.design_id = d.id)`;
  await sql`delete from suggestion_reports where suggestion_id in (select id from suggestions where body like 'E2E%')`;
  await sql`delete from suggestions where body like 'E2E%'`;
  await sql`delete from rate_limits`;
  log(`cleaned ${ids.length} QA posts from earlier runs; rate limits reset`);
}

async function emptyBuckets(env: Record<string, string>) {
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  for (const bucket of [env.MEDIA_ORIGINALS_BUCKET, env.MEDIA_PUBLIC_BUCKET]) {
    const { error } = await admin.storage.emptyBucket(bucket);
    if (error) throw new Error(`Couldn't empty ${bucket}: ${error.message}`);
  }
  log("emptied the test buckets");
}

main().catch((e) => {
  console.error(`[e2e] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
