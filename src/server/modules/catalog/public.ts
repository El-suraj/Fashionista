import { sql, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client";
import type { Storage } from "../../ports";
import { MEDIA_PUBLIC_BUCKET } from "../../env";
import { escapeLike, normalizeCity } from "../../lib/text";
import type { DiscoveryCounts, FeedPage, FeedTab, PublicImage, PublicListing, PublicMakerCard, PublicVideo } from "@/lib/types";
import { videoUrls } from "../video";

// ---------------------------------------------------------------------------
// Row → public DTO. This is the ONLY place listing rows become public JSON,
// so private fields (verified phone, report counts, guest hashes…) can't leak.
// ---------------------------------------------------------------------------

type ImageJson = { id: string; alt: string | null; w: number | null; h: number | null; v: Record<string, string> };
type VideoJson = { id: string; w: number | null; h: number | null; d: number | null; v: Record<string, string>; pos: number };

export type PublicListingRow = {
  id: string;
  slug: string;
  heading: string | null;
  description: string | null;
  selling_type: PublicListing["sellingType"];
  price_kind: PublicListing["price"]["kind"];
  amount_minor: string | number | null;
  currency: string;
  price_covers: PublicListing["price"]["covers"];
  city_display: string;
  like_count: number;
  published_at: Date | string;
  published_key: string;
  maker_handle: string;
  maker_name: string;
  maker_city: string;
  maker_logo: ImageJson | null;
  tags: string[] | null;
  images: ImageJson[] | null;
  video: VideoJson | null;
  design_title: string | null;
  credited_name: string | null;
  credited_handle: string | null;
  credited_maker_name: string | null;
  tier: number;
};

export function toPublicImage(storage: Storage, img: ImageJson): PublicImage {
  const src: Record<string, string> = {};
  for (const [w, key] of Object.entries(img.v ?? {})) src[w] = storage.publicUrl(MEDIA_PUBLIC_BUCKET(), key);
  return { id: img.id, alt: img.alt, width: img.w, height: img.h, src };
}

export function toPublicVideo(v: VideoJson | null): PublicVideo | null {
  const urls = v ? videoUrls(v.v) : null;
  if (!v || !urls) return null;
  return {
    id: v.id,
    src: urls.src,
    poster: urls.poster,
    width: v.w,
    height: v.h,
    durationSeconds: Math.round((v.d ?? 0) / 100) / 10,
    position: Number(v.pos),
  };
}

export function toPublicListing(storage: Storage, r: PublicListingRow): PublicListing {
  return {
    id: r.id,
    slug: r.slug,
    heading: r.heading,
    description: r.description,
    sellingType: r.selling_type,
    price: {
      kind: r.price_kind,
      amountMinor: r.amount_minor == null ? null : Number(r.amount_minor),
      currency: r.currency,
      covers: r.price_covers,
    },
    city: r.city_display,
    tags: (r.tags ?? []) as PublicListing["tags"],
    likeCount: Number(r.like_count),
    publishedAt: new Date(r.published_at).toISOString(),
    maker: {
      handle: r.maker_handle,
      displayName: r.maker_name,
      city: r.maker_city,
      logo: r.maker_logo ? toPublicImage(storage, r.maker_logo) : null,
    },
    images: (r.images ?? []).map((i) => toPublicImage(storage, i)),
    video: toPublicVideo(r.video),
    design: r.design_title
      ? {
          title: r.design_title,
          creditName: r.credited_maker_name ?? r.credited_name ?? "",
          creditHandle: r.credited_handle,
        }
      : null,
  };
}

/** Shared SELECT for anything that renders a public listing card. */
function selectPublic(tier: SQL) {
  return sql`
    select
      l.id, l.slug, l.heading, l.description, l.selling_type, l.price_kind, l.amount_minor,
      l.currency, l.price_covers, l.city_display, l.like_count, l.published_at,
      l.published_at::text as published_key,
      m.handle as maker_handle, m.display_name as maker_name, m.city_display as maker_city,
      case when lm.id is null then null
           else json_build_object('id', lm.id, 'alt', lm.alt_text, 'w', lm.width, 'h', lm.height, 'v', lm.variants)
      end as maker_logo,
      coalesce((select array_agg(t.tag::text order by t.tag) from listing_tags t where t.listing_id = l.id), '{}') as tags,
      coalesce((
        select json_agg(json_build_object('id', a.id, 'alt', a.alt_text, 'w', a.width, 'h', a.height, 'v', a.variants)
                        order by a.sort_order, a.created_at)
        from media_assets a
        where a.listing_id = l.id and a.state = 'ready' and a.kind = 'image'
      ), '[]'::json) as images,
      (
        select json_build_object('id', v.id, 'w', v.width, 'h', v.height, 'd', v.duration_ms, 'v', v.variants,
          'pos', (select count(*) from media_assets i
                  where i.listing_id = l.id and i.state = 'ready' and i.kind = 'image'
                    and (i.sort_order, i.created_at) < (v.sort_order, v.created_at)))
        from media_assets v
        where v.listing_id = l.id and v.state = 'ready' and v.kind = 'video'
        limit 1
      ) as video,
      d.title as design_title, d.credited_name, cm.handle as credited_handle, cm.display_name as credited_maker_name,
      ${tier} as tier
    from listings l
    join maker_profiles m on m.id = l.maker_id
    left join media_assets lm on lm.id = m.logo_asset_id and lm.state = 'ready'
    left join designs d on d.id = l.design_id
    left join maker_profiles cm on cm.id = d.credited_maker_id`;
}

// ---------------------------------------------------------------------------
// Cursor: (tier, published_at, id). Opaque base64url JSON.
// ---------------------------------------------------------------------------
type Cursor = { t: number; p: string; i: string };

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

export function decodeCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null;
  try {
    const c = JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as Cursor;
    if (typeof c.t !== "number" || typeof c.p !== "string" || typeof c.i !== "string") return null;
    // c.p is Postgres' own text form of published_at (microsecond precision)
    if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)$/.test(c.p)) return null;
    if (!/^[0-9a-f-]{36}$/i.test(c.i)) return null;
    return c;
  } catch {
    return null;
  }
}

export interface FeedQuery {
  tab?: FeedTab;
  /** Explicit city filter: matches listing location only, never text mentions. */
  city?: string | null;
  /** Free text: city, heading or description. Exact city matches rank first. */
  q?: string | null;
  makerHandle?: string | null;
  cursor?: string | null;
  limit?: number;
}

export async function queryFeed(db: Tx, storage: Storage, query: FeedQuery): Promise<FeedPage> {
  const limit = Math.min(Math.max(query.limit ?? 12, 1), 30);
  const q = query.q?.trim().slice(0, 80) || null;
  const qNorm = q ? normalizeCity(q) : null;
  const city = query.city?.trim() ? normalizeCity(query.city) : null;
  const cursor = decodeCursor(query.cursor);

  const tier = qNorm ? sql`(case when l.city_norm = ${qNorm} then 0 else 1 end)` : sql`0`;
  const where: SQL[] = [sql`l.status = 'published'`];

  switch (query.tab ?? "all") {
    case "ready_made":
      where.push(sql`l.selling_type = 'ready_made'`);
      break;
    case "embroidery":
      where.push(sql`exists (select 1 from listing_tags t where t.listing_id = l.id and t.tag = 'embroidery')`);
      break;
    case "sewing_patterns":
      where.push(sql`exists (select 1 from listing_tags t where t.listing_id = l.id and t.tag = 'sewing_patterns')`);
      break;
  }
  if (city) where.push(sql`l.city_norm = ${city}`);
  if (query.makerHandle) where.push(sql`m.handle = ${query.makerHandle}`);
  if (q && qNorm) {
    const textLike = `%${escapeLike(q)}%`;
    const cityLike = `%${escapeLike(qNorm)}%`;
    where.push(sql`(
      l.city_norm = ${qNorm}
      or l.city_norm like ${cityLike}
      or (coalesce(l.heading, '') || ' ' || coalesce(l.description, '')) ilike ${textLike}
    )`);
  }
  if (cursor) {
    where.push(sql`(
      ${tier} > ${cursor.t}
      or (${tier} = ${cursor.t} and (l.published_at, l.id) < (${cursor.p}::timestamptz, ${cursor.i}::uuid))
    )`);
  }

  const rows = await db.execute<PublicListingRow>(sql`
    ${selectPublic(tier)}
    where ${sql.join(where, sql` and `)}
    order by tier asc, l.published_at desc, l.id desc
    limit ${limit + 1}`);

  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => toPublicListing(storage, r)),
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({ t: Number(last.tier), p: last.published_key, i: last.id })
        : null,
  };
}

/**
 * Authoritative listing detail — always read from the primary, never from the feed cache.
 * Hidden, removed and draft listings return null (public sees "not available").
 */
export async function getPublicListing(db: Tx, storage: Storage, slug: string): Promise<PublicListing | null> {
  if (!/^[A-Za-z0-9]{6,20}$/.test(slug)) return null;
  const rows = await db.execute<PublicListingRow>(sql`
    ${selectPublic(sql`0`)}
    where l.slug = ${slug} and l.status = 'published'
    limit 1`);
  return rows[0] ? toPublicListing(storage, rows[0]) : null;
}

/** Status lookup that also distinguishes "hidden for review" for a friendlier message. */
export async function getListingVisibility(db: Tx, slug: string): Promise<"published" | "unavailable" | "missing"> {
  const rows = await db.execute<{ status: string }>(sql`select status from listings where slug = ${slug} limit 1`);
  if (!rows[0]) return "missing";
  return rows[0].status === "published" ? "published" : rows[0].status === "draft" ? "missing" : "unavailable";
}

// ---------------------------------------------------------------------------
// Discovery: active makers and counts (feed-cached, invalidated with the feed).
// ---------------------------------------------------------------------------

/** Makers with live posts, most recently active first; exact-city filter optional. */
export async function queryActiveMakers(
  db: Tx,
  storage: Storage,
  opts: { city?: string | null; limit?: number } = {},
): Promise<PublicMakerCard[]> {
  const limit = Math.min(Math.max(opts.limit ?? 12, 1), 30);
  const city = opts.city?.trim() ? normalizeCity(opts.city) : null;
  const rows = await db.execute<{
    handle: string;
    display_name: string;
    city_display: string;
    specialties: string[];
    post_count: number;
    logo: ImageJson | null;
    cover: ImageJson | null;
  }>(sql`
    with live as (
      select l.maker_id, count(*)::int as post_count, max(l.published_at) as latest
      from listings l
      where l.status = 'published' ${city ? sql`and l.city_norm = ${city}` : sql``}
      group by l.maker_id
    )
    select m.handle, m.display_name, m.city_display, m.specialties::text[] as specialties, live.post_count,
      case when lm.id is null then null
           else json_build_object('id', lm.id, 'alt', lm.alt_text, 'w', lm.width, 'h', lm.height, 'v', lm.variants)
      end as logo,
      (select json_build_object('id', a.id, 'alt', a.alt_text, 'w', a.width, 'h', a.height, 'v', a.variants)
         from listings l2 join media_assets a on a.listing_id = l2.id and a.state = 'ready' and a.kind = 'image'
         where l2.maker_id = m.id and l2.status = 'published'
         order by l2.published_at desc, a.sort_order, a.created_at limit 1) as cover
    from live
    join maker_profiles m on m.id = live.maker_id
    left join media_assets lm on lm.id = m.logo_asset_id and lm.state = 'ready'
    order by live.latest desc
    limit ${limit}`);
  return rows.map((r) => ({
    handle: r.handle,
    displayName: r.display_name,
    city: r.city_display,
    specialties: r.specialties as PublicMakerCard["specialties"],
    postCount: Number(r.post_count),
    logo: r.logo ? toPublicImage(storage, r.logo) : null,
    cover: r.cover ? toPublicImage(storage, r.cover) : null,
  }));
}

/** Live post counts per city (top 12) and per feed tab. */
export async function queryDiscoveryCounts(db: Tx): Promise<DiscoveryCounts> {
  const cities = await db.execute<{ city: string; count: number }>(sql`
    select min(city_display) as city, count(*)::int as count
    from listings where status = 'published'
    group by city_norm order by count(*) desc, min(city_display) limit 12`);
  const [t] = await db.execute<{ all: number; ready_made: number; embroidery: number; sewing_patterns: number }>(sql`
    select count(*)::int as all,
      count(*) filter (where l.selling_type = 'ready_made')::int as ready_made,
      count(*) filter (where exists (select 1 from listing_tags x where x.listing_id = l.id and x.tag = 'embroidery'))::int as embroidery,
      count(*) filter (where exists (select 1 from listing_tags x where x.listing_id = l.id and x.tag = 'sewing_patterns'))::int as sewing_patterns
    from listings l where l.status = 'published'`);
  return {
    cities: cities.map((c) => ({ city: c.city, count: Number(c.count) })),
    tabs: {
      all: Number(t?.all ?? 0),
      ready_made: Number(t?.ready_made ?? 0),
      embroidery: Number(t?.embroidery ?? 0),
      sewing_patterns: Number(t?.sewing_patterns ?? 0),
    },
  };
}
