// A production-like catalogue for the load test: 10,000 published posts from 40 test makers,
// mixed cities and categories, built inside the database (no photo uploads; the posts reuse
// the demo photos already in storage).
//   pnpm perf:seed              add them (skips if already there)
//   pnpm perf:seed --remove     delete every load maker and their posts
import postgres from "postgres";
import { LOAD_PREFIX, perfEnv } from "./env";

const MAKERS = 40;
const LISTINGS = Number(process.env.PERF_LISTINGS ?? 10_000);
const log = (m: string) => console.log(`[perf:seed] ${m}`);

async function main() {
  const env = perfEnv();
  const sql = postgres(env.DATABASE_URL_DIRECT, { max: 1, onnotice: () => {} });
  try {
    if (process.argv.includes("--remove")) {
      // Cascades to listings, tags, media rows, likes, suggestions and contacts.
      const r = await sql`delete from accounts a using maker_profiles p
                          where p.account_id = a.id and p.handle like ${LOAD_PREFIX + "%"} returning a.id`;
      log(`removed ${r.length} load makers and everything they posted`);
      return;
    }

    const [{ n }] = await sql<{ n: number }[]>`
      select count(*)::int as n from listings l join maker_profiles p on p.id = l.maker_id where p.handle like ${LOAD_PREFIX + "%"}`;
    if (n >= LISTINGS) {
      log(`already seeded (${n} load posts)`);
      return;
    }
    if (n > 0) throw new Error(`Found ${n} load posts, fewer than ${LISTINGS}. Run with --remove first.`);

    const photos = await sql<{ variants: unknown; width: number; height: number }[]>`
      select variants, width, height from media_assets where state = 'ready' and purpose = 'listing' and variants is not null limit 60`;
    if (!photos.length) throw new Error("No ready demo photos to reuse. Run pnpm e2e:prepare first.");

    await sql.begin(async (tx) => {
      // 40 makers in real cities, weighted towards the Abuja pilot.
      await tx`
        with m as (
          select g as n,
                 (array['Abuja','Abuja','Abuja','Abuja','Lagos','Lagos','Lagos','Kano','Kano','Port Harcourt','Enugu','Ibadan'])[1 + (g % 12)] as city
          from generate_series(1, ${MAKERS}) g
        ), a as (
          insert into accounts (auth_user_id, role, verified_phone, phone_verified_at)
          select gen_random_uuid(), 'maker', '+234809' || lpad(n::text, 7, '0'), now() from m
          returning id, verified_phone
        ), am as (
          select a.id, m.n, m.city from a join m on a.verified_phone = '+234809' || lpad(m.n::text, 7, '0')
        ), p as (
          insert into maker_profiles (account_id, handle, display_name, city_display, city_norm, specialties)
          select id, ${LOAD_PREFIX} || 'maker' || lpad(n::text, 2, '0'), 'Load Maker ' || n, city, lower(city),
                 array[(array['tailor','designer','embroiderer','pattern_maker'])[1 + (n % 4)]]::specialty[]
          from am
          returning id
        )
        insert into maker_contacts (maker_id, kind, value)
        select id, 'whatsapp', '0809' || lpad((row_number() over ())::text, 7, '0') from p`;

      // 10,000 published posts, newest first over the last 120 days.
      await tx`
        with makers as (
          select p.id, p.city_display, row_number() over (order by p.handle) - 1 as i
          from maker_profiles p where p.handle like ${LOAD_PREFIX + "%"}
        ), g as (
          select s as n,
                 (array['Emerald','Royal blue','Wine','Ivory','Gold','Coral','Teal','Burnt orange','Lilac','Black'])[1 + (s % 10)] as colour,
                 (array['lace iro and buba','agbada','kaftan','ankara gown','senator set','aso-oke set','boubou','corset gown','adire two-piece','wrapper and blouse'])[1 + ((s / 10) % 10)] as garment
          from generate_series(1, ${LISTINGS}) s
        ), l as (
          insert into listings (slug, maker_id, heading, description, selling_type, price_kind, amount_minor, price_covers,
                                city_display, city_norm, status, published_at, like_count, created_at, updated_at)
          -- letters and digits only: public post links reject anything else
          select 'load' || g.n || substr(md5(g.n::text), 1, 6),
                 m.id,
                 g.colour || ' ' || g.garment,
                 case when g.n % 3 = 0 then 'Made to measure. Fabric can be changed. Ready in about two weeks.' end,
                 case when g.n % 4 = 0 then 'ready_made'::selling_type when g.n % 4 = 1 then 'made_to_order'::selling_type end,
                 case when g.n % 7 = 0 then 'quote'::price_kind when g.n % 5 = 0 then 'starting'::price_kind else 'fixed'::price_kind end,
                 case when g.n % 7 = 0 then null else (15000 + (g.n * 7919) % 285000) * 100 end,
                 (array['complete_garment','complete_garment','sewing_labour','design_embroidery','pattern'])[1 + (g.n % 5)]::price_covers,
                 m.city_display, lower(m.city_display), 'published',
                 now() - (g.n * interval '17 minutes'),
                 (g.n * 31) % 240,
                 now() - (g.n * interval '17 minutes'), now()
          from g join makers m on m.i = g.n % ${MAKERS}
          returning id, maker_id, slug
        ), tags as (
          insert into listing_tags (listing_id, tag)
          select id, case when abs(hashtext(slug)) % 10 < 7 then 'embroidery'::listing_tag else 'sewing_patterns'::listing_tag end
          from l where abs(hashtext(slug)) % 3 = 0
          returning listing_id
        )
        insert into media_assets (maker_id, listing_id, purpose, kind, state, original_key, content_type, byte_size, width, height, variants, sort_order)
        select l.maker_id, l.id, 'listing', 'image', 'ready', 'load/' || l.id || '/original.jpg', 'image/jpeg', 250000,
               p.width, p.height, p.variants, 0
        from l, lateral (select * from jsonb_to_recordset(${sql.json(photos as unknown as postgres.JSONValue)})
                         as x(variants jsonb, width int, height int)
                         offset abs(hashtext(l.slug)) % ${photos.length} limit 1) p`;
    });
    await sql`analyze listings`;
    await sql`analyze media_assets`;
    const [c] = await sql<{ live: number; abuja: number; tagged: number }[]>`
      select count(*)::int as live, count(*) filter (where city_norm = 'abuja')::int as abuja,
             (select count(*)::int from listing_tags) as tagged
      from listings where status = 'published'`;
    log(`done: ${c.live} live posts in the test project (${c.abuja} in Abuja, ${c.tagged} tagged)`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(`[perf:seed] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
