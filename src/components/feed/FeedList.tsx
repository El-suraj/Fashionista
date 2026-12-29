"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FeedPage, PublicListing, PublicMakerProfile } from "@/lib/types";
import { api, ApiError } from "@/lib/api";
import { feedApiQuery, type FeedFilter } from "@/lib/feed-params";
import { onFeedRefresh } from "@/lib/feed-refresh";
import { PostCard } from "@/components/post/PostCard";
import { TapeLoader } from "@/components/brand/TapeLoader";
import { GridTile } from "./GridTile";

export type FeedSource = { kind: "feed"; filter: FeedFilter } | { kind: "maker"; handle: string };

async function fetchPage(source: FeedSource, cursor: string): Promise<FeedPage> {
  if (source.kind === "feed") return api<FeedPage>(`/feed?${feedApiQuery(source.filter, cursor)}`);
  const profile = await api<PublicMakerProfile>(`/makers/${encodeURIComponent(source.handle)}?cursor=${encodeURIComponent(cursor)}`);
  return profile.listings;
}

/**
 * Server renders the first page; this keeps going. Scrolling near the end loads more
 * (IntersectionObserver), with a plain button as the fallback and for keyboard users.
 */
export function FeedList({
  initial,
  source,
  layout,
  empty,
  refreshable = false,
}: {
  initial: FeedPage;
  source: FeedSource;
  layout: "feed" | "grid";
  empty: React.ReactNode;
  /** Home feed: reload the first page when the feed is refreshed (Home or logo tap, pull down). */
  refreshable?: boolean;
}) {
  const [items, setItems] = useState<PublicListing[]>(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  /** Bumped by a refresh, so a "load more" that was already on its way is thrown away. */
  const generation = useRef(0);

  const loadMore = useCallback(async () => {
    if (!cursor || busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    const gen = generation.current;
    try {
      const page = await fetchPage(source, cursor);
      if (gen !== generation.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...page.items.filter((p) => !seen.has(p.id))];
      });
      setCursor(page.nextCursor);
    } catch (e) {
      if (gen === generation.current) setError(e instanceof ApiError ? e.message : "Couldn't load more posts.");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [cursor, source]);

  useEffect(() => {
    if (!refreshable || source.kind !== "feed") return;
    const filter = source.filter;
    return onFeedRefresh(async () => {
      const page = await api<FeedPage>(`/feed?${feedApiQuery(filter, null)}`);
      generation.current++;
      setItems(page.items);
      setCursor(page.nextCursor);
      setError(null);
    });
  }, [refreshable, source]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || error) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && loadMore(), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, error, loadMore]);

  if (items.length === 0) return <>{empty}</>;

  return (
    <>
      {layout === "feed" ? (
        <div>
          {items.map((l, i) => (
            <PostCard key={l.id} listing={l} priority={i === 0} />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-0.5 lg:gap-1">
          {items.map((l, i) => (
            <li key={l.id}>
              <GridTile listing={l} priority={i < 3} />
            </li>
          ))}
        </ul>
      )}

      <div ref={sentinel} className="flex min-h-20 flex-col items-center justify-center gap-2 px-4 py-6 text-center">
        {loading && <TapeLoader label="Loading more…" />}
        {error && (
          <>
            <p className="text-sm text-ink-2" role="alert">
              {error}
            </p>
            <button type="button" onClick={loadMore} className="h-10 rounded-full px-4 text-sm font-semibold ring-1 ring-line hover:bg-canvas">
              Try again
            </button>
          </>
        )}
        {!loading && !error && cursor && (
          <button type="button" onClick={loadMore} className="h-10 rounded-full px-4 text-sm font-semibold ring-1 ring-line hover:bg-canvas">
            Load more
          </button>
        )}
        {!cursor && items.length > 3 && <p className="text-sm text-muted">You&rsquo;re all caught up.</p>}
      </div>
    </>
  );
}

/** Friendly empty state with one way forward. */
export function EmptyState({ title, body, href, cta }: { title: string; body: string; href?: string; cta?: string }) {
  return (
    <div className="px-8 py-16 text-center">
      <p className="font-display text-xl font-bold">{title}</p>
      <p className="mt-2 text-sm text-ink-2">{body}</p>
      {href && cta && (
        <Link href={href} className="mt-5 inline-flex h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">
          {cta}
        </Link>
      )}
    </div>
  );
}
