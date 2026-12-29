import Link from "next/link";
import { Suspense } from "react";
import { cachedActiveMakers, cachedDiscoveryCounts, cachedFeed } from "@/server/feed-cache";
import { filterHref, readFilter } from "@/lib/feed-params";
import { FEED_TABS } from "@/lib/types";
import { HomeHeader } from "@/components/nav/TopBar";
import { FeedFilters } from "@/components/feed/FeedFilters";
import { EmptyState, FeedList } from "@/components/feed/FeedList";
import { FeedSkeleton } from "@/components/feed/Skeletons";
import { HomeRail } from "@/components/feed/HomeRail";
import { MakersRow } from "@/components/feed/MakersRow";
import { PullToRefresh } from "@/components/feed/PullToRefresh";
import { HelpIcon, SearchIcon } from "@/components/ui/icons";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <>
      <HomeHeader
        right={
          <div className="flex items-center">
            <Link href="/help" aria-label="Help and support" className="grid size-11 place-items-center rounded-full hover:bg-canvas">
              <HelpIcon />
            </Link>
            <Link href="/search" aria-label="Search" className="grid size-11 place-items-center rounded-full hover:bg-canvas">
              <SearchIcon />
            </Link>
          </div>
        }
      />
      <PullToRefresh />
      {/* Static shell: filter bar + tape loader; makers and posts stream in. */}
      <Suspense
        fallback={
          <HomeLayout>
            <FeedFilters base="/" filter={null} />
            <FeedSkeleton />
          </HomeLayout>
        }
      >
        <HomeFeed searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Feed column, plus the right rail on wide screens (Instagram's desktop arrangement). */
function HomeLayout({ children, rail }: { children: React.ReactNode; rail?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[1010px] justify-center gap-14 lg:px-6 lg:pt-6">
      <div className="w-full max-w-[470px] min-w-0">{children}</div>
      <aside aria-label="Discover" className="hidden w-[300px] shrink-0 xl:block">
        {rail}
      </aside>
    </div>
  );
}

async function HomeFeed({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const filter = { ...readFilter(await searchParams), q: null };
  const [page, makers, counts] = await Promise.all([
    cachedFeed({ tab: filter.tab, city: filter.city, limit: 12 }),
    cachedActiveMakers(filter.city, 15),
    cachedDiscoveryCounts(),
  ]);
  const tabLabel = FEED_TABS.find((t) => t.id === filter.tab)!.label;

  return (
    <HomeLayout rail={<HomeRail counts={counts} makers={makers} />}>
      <MakersRow makers={makers} label={filter.city ? `Makers in ${filter.city}` : "Makers"} />
      <FeedFilters base="/" filter={filter} />
      <FeedList
        key={`${filter.tab}|${filter.city ?? ""}`}
        initial={page}
        source={{ kind: "feed", filter }}
        layout="feed"
        refreshable
        empty={
          filter.city ? (
            <EmptyState
              title={`Nothing in ${filter.city} yet`}
              body={`No ${filter.tab === "all" ? "" : `${tabLabel.toLowerCase()} `}posts from makers in ${filter.city} right now.`}
              href={filterHref("/", { tab: filter.tab })}
              cta="Show all locations"
            />
          ) : (
            <EmptyState title="No posts yet" body="New looks from makers will show up here." href="/" cta="See everything" />
          )
        }
      />
    </HomeLayout>
  );
}
