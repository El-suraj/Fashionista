// Read-only: row counts of the app tables.
import { sql } from "drizzle-orm";
import { scriptCtx } from "@/server/script-context";
const { ctx, close } = scriptCtx({ direct: true, max: 1 });
const rows = await ctx.db.execute<{ t: string; n: number }>(sql`
  select 'accounts' t, count(*)::int n from accounts union all select 'maker_profiles', count(*)::int from maker_profiles
  union all select 'listings', count(*)::int from listings union all select 'media_assets', count(*)::int from media_assets
  union all select 'jobs', count(*)::int from jobs`);
for (const r of rows) console.log(r.t.padEnd(16), r.n);
await close();
