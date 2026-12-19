import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "./db/client";
import { appStorage, FEED_TAG } from "./app-context";
import { queryActiveMakers, queryDiscoveryCounts, queryFeed, type FeedQuery } from "./modules/catalog/public";
import type { DiscoveryCounts, FeedPage, PublicMakerCard } from "@/lib/types";

/**
 * The only cached reads in the app: public feed/search pages and discovery, briefly.
 * Listing detail, profiles, contact options and moderation never use this.
 * Invalidated on publish / edit / unpublish / hide / remove / restore.
 */
export async function cachedFeed(query: FeedQuery): Promise<FeedPage> {
  "use cache";
  cacheTag(FEED_TAG);
  cacheLife({ stale: 30, revalidate: 45, expire: 300 });
  return queryFeed(getDb(), appStorage(), query);
}

export async function cachedActiveMakers(city: string | null, limit = 12): Promise<PublicMakerCard[]> {
  "use cache";
  cacheTag(FEED_TAG);
  cacheLife({ stale: 30, revalidate: 120, expire: 600 });
  return queryActiveMakers(getDb(), appStorage(), { city, limit });
}

export async function cachedDiscoveryCounts(): Promise<DiscoveryCounts> {
  "use cache";
  cacheTag(FEED_TAG);
  cacheLife({ stale: 30, revalidate: 120, expire: 600 });
  return queryDiscoveryCounts(getDb());
}
