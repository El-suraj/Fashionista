import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { appCtx } from "@/server/app-context";
import { cachedFeed } from "@/server/feed-cache";
import { loadListing, loadVisibility } from "@/server/public-reads";
import { listApprovedSuggestions } from "@/server/modules/engagement";
import { formatPriceAmount, PRICE_COVERS_LABEL } from "@/lib/format";
import { BackHeader } from "@/components/nav/TopBar";
import { PostCard } from "@/components/post/PostCard";
import { GridTile } from "@/components/feed/GridTile";
import { EmptyState } from "@/components/feed/FeedList";
import { FeedSkeleton } from "@/components/feed/Skeletons";
import { Column } from "@/components/layout/Column";

export async function generateMetadata({ params }: PageProps<"/l/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const l = await loadListing(slug);
  if (!l) return { title: "Post not available", robots: { index: false } };
  const title = l.heading ?? `Look by ${l.maker.displayName}`;
  const summary = `${formatPriceAmount(l.price)} · ${PRICE_COVERS_LABEL[l.price.covers]} · ${l.city}`;
  const image = l.images[0]?.src["1080"] ?? l.images[0]?.src["640"];
  return {
    title: `${title} by ${l.maker.displayName}`,
    description: l.description ? `${summary}. ${l.description}` : summary,
    alternates: { canonical: `/l/${l.slug}` },
    openGraph: { type: "article", title, description: summary, images: image ? [{ url: image, width: 1080, height: 1350 }] : [] },
    twitter: { card: "summary_large_image" },
  };
}

export default function ListingPage({ params }: PageProps<"/l/[slug]">) {
  return (
    <>
      <div className="lg:hidden">
        <BackHeader title="Post" />
      </div>
      <Column size="wide" className="lg:pt-8">
        <Suspense fallback={<FeedSkeleton label="Loading post…" />}>
          <ListingDetail params={params} />
        </Suspense>
      </Column>
    </>
  );
}

async function ListingDetail({ params }: { params: PageProps<"/l/[slug]">["params"] }) {
  const { slug } = await params;
  const listing = await loadListing(slug);
  if (!listing) {
    if ((await loadVisibility(slug)) === "missing") notFound();
    return (
      <EmptyState
        title="This post isn't available"
        body="The maker may have taken it down. Their other looks are still on Fashionista."
        href="/"
        cta="Back to the feed"
      />
    );
  }

  const [suggestions, more] = await Promise.all([
    listApprovedSuggestions(appCtx(), listing.id),
    cachedFeed({ makerHandle: listing.maker.handle, limit: 7 }),
  ]);
  const others = more.items.filter((l) => l.id !== listing.id).slice(0, 6);

  return (
    <>
      <PostCard listing={listing} priority suggestions={suggestions} />
      {others.length > 0 && (
        <section aria-label={`More from ${listing.maker.displayName}`} className="pt-6 lg:pt-12">
          <h2 className="flex items-baseline justify-between gap-3 px-3 pb-3 lg:border-t lg:border-line lg:px-0 lg:pt-8">
            <span className="font-display text-xl font-bold">More from {listing.maker.displayName}</span>
            <Link href={`/m/${listing.maker.handle}`} className="-my-2 shrink-0 py-2 text-sm font-semibold text-primary">
              View profile
            </Link>
          </h2>
          <ul className="grid grid-cols-3 gap-0.5 lg:gap-1">
            {others.map((l) => (
              <li key={l.id}>
                <GridTile listing={l} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
