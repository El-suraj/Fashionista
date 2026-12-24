import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cachedDiscoveryCounts, cachedFeed } from "@/server/feed-cache";
import { filterHref, readFilter } from "@/lib/feed-params";
import { FEED_TABS, type DiscoveryCounts } from "@/lib/types";
import { Column } from "@/components/layout/Column";
import { CATEGORY_STYLE } from "@/components/post/CategoryChips";
import { CITY_COLORS } from "@/components/feed/HomeRail";
import { FeedFilters } from "@/components/feed/FeedFilters";
import { EmptyState, FeedList } from "@/components/feed/FeedList";
import { GridSkeleton } from "@/components/feed/Skeletons";
import { SearchBox } from "@/components/feed/SearchBox";

export const metadata: Metadata = {
  title: "Search",
  description: "Search looks by style, city or maker, and filter ready-made, embroidery and sewing patterns.",
};

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Column size="wide" className="lg:pt-6">
      <Suspense
        fallback={
          <>
            <SearchBox filter={null} />
            <FeedFilters base="/search" filter={null} />
            <GridSkeleton label="Searching…" />
          </>
        }
      >
        <SearchResults searchParams={searchParams} />
      </Suspense>
    </Column>
  );
}

async function SearchResults({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const filter = readFilter(await searchParams);
  const exploring = !filter.q && !filter.city && filter.tab === "all";
  const [page, counts] = await Promise.all([
    cachedFeed({ tab: filter.tab, city: filter.city, q: filter.q, limit: 24 }),
    exploring ? cachedDiscoveryCounts() : null,
  ]);
  return (
    <>
      <SearchBox key={filter.q ?? ""} filter={filter} />
      <FeedFilters base="/search" filter={filter} />
      {counts && <Explore counts={counts} />}
      {filter.q && (
        <p className="px-4 pt-3 pb-2 text-sm text-ink-2" aria-live="polite">
          Results for <span className="font-semibold text-ink">&ldquo;{filter.q}&rdquo;</span>
          {filter.city && <> in {filter.city}</>}
        </p>
      )}
      <FeedList
        key={`${filter.q ?? ""}|${filter.tab}|${filter.city ?? ""}`}
        initial={page}
        source={{ kind: "feed", filter }}
        layout="grid"
        empty={
          <EmptyState
            title="No matches"
            body={
              filter.q
                ? `Nothing found for “${filter.q}”. Try a city, a style like “aso-ebi”, or fewer words.`
                : "No posts match these filters yet."
            }
            href="/search"
            cta="Clear search"
          />
        }
      />
    </>
  );
}

/** Explore: categories and cities as colour blocks, each in its own cloth colour. */
function Explore({ counts }: { counts: DiscoveryCounts }) {
  return (
    <div className="space-y-6 px-3 pt-4 pb-6">
      <section aria-labelledby="explore-cats">
        <h2 id="explore-cats" className="mb-3 font-display text-xl font-bold">
          Browse by category
        </h2>
        {/* Phones: two across, the last card full width. Three across leaves ~70px per label on
            a 320px phone, too narrow for "Embroidery" in Bodoni at a readable size. */}
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FEED_TABS.filter((t) => t.id !== "all").map((t, i, all) => {
            const style = CATEGORY_STYLE[t.id as keyof typeof CATEGORY_STYLE];
            const last = i === all.length - 1;
            return (
              <li key={t.id} className={last ? "col-span-2 sm:col-span-1" : undefined}>
                <Link
                  href={filterHref("/search", { tab: t.id })}
                  className={`flex h-20 flex-col justify-end rounded-2xl p-3 transition-opacity hover:opacity-90 sm:h-24 lg:h-32 ${style.solid}`}
                >
                  <span className="min-w-0">
                    <span className="block font-display text-[1.05rem] leading-tight font-bold break-words lg:text-xl">{t.label}</span>
                    <span className="text-xs opacity-85">
                      {counts.tabs[t.id]} {counts.tabs[t.id] === 1 ? "look" : "looks"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {counts.cities.length > 0 && (
        <section aria-labelledby="explore-cities">
          <h2 id="explore-cities" className="mb-3 font-display text-xl font-bold">
            Browse by city
          </h2>
          <ul className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3">
            {counts.cities.map((c, i) => (
              <li key={c.city} className="shrink-0">
                <Link
                  href={filterHref("/search", { city: c.city })}
                  className={`flex h-16 min-w-32 flex-col justify-center rounded-xl px-3.5 text-white transition-opacity hover:opacity-90 ${CITY_COLORS[i % CITY_COLORS.length]}`}
                >
                  <span className="font-display text-base leading-tight font-bold">{c.city}</span>
                  <span className="text-xs text-white/85">
                    {c.count} {c.count === 1 ? "look" : "looks"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="font-display text-xl font-bold">Latest looks</h2>
    </div>
  );
}
