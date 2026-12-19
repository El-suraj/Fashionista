import { FEED_TABS, type FeedTab } from "./types";

/** What the feed/search URL can filter on. Shared by server pages and client controls. */
export interface FeedFilter {
  tab: FeedTab;
  city: string | null;
  q: string | null;
}

export const DEFAULT_FILTER: FeedFilter = { tab: "all", city: null, q: null };

export const POPULAR_CITIES = ["Lagos", "Abuja", "Kano", "Port Harcourt", "Enugu", "Ibadan", "Kaduna", "Benin City"];

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined | null) => (Array.isArray(v) ? v[0] : v) ?? null;
const clean = (v: string | null, max: number) => {
  const s = v?.replace(/\s+/g, " ").trim().slice(0, max);
  return s ? s : null;
};

export function readFilter(sp: RawParams): FeedFilter {
  const tab = first(sp.tab);
  return {
    tab: FEED_TABS.some((t) => t.id === tab) ? (tab as FeedTab) : "all",
    city: clean(first(sp.city), 60),
    q: clean(first(sp.q), 80),
  };
}

/** Canonical URL for a filter; defaults are left out so links stay short and cacheable. */
export function filterHref(base: "/" | "/search", f: Partial<FeedFilter>): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.tab && f.tab !== "all") p.set("tab", f.tab);
  if (f.city) p.set("city", f.city);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Query string for /api/v1/feed. */
export function feedApiQuery(f: FeedFilter, cursor: string | null, limit = 12): string {
  const p = new URLSearchParams({ tab: f.tab, limit: String(limit) });
  if (f.city) p.set("city", f.city);
  if (f.q) p.set("q", f.q);
  if (cursor) p.set("cursor", cursor);
  return p.toString();
}
