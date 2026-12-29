"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { PublicListing, PublicSuggestion } from "@/lib/types";
import {
  compactCount,
  formatPriceAmount,
  PRICE_COVERS_TITLE,
  timeAgo,
  timeAgoLong,
} from "@/lib/format";
import { Avatar } from "@/components/ui/Avatar";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  CopyIcon,
  FlagIcon,
  HeartIcon,
  MoreIcon,
  PinIcon,
  ShareIcon,
  SuggestIcon,
} from "@/components/ui/icons";
import { Carousel } from "./Carousel";
import { CategoryChips } from "./CategoryChips";
import {
  ContactSheet,
  ReportSheet,
  SuggestSheet,
  shareListing,
} from "./sheets";
import { SuggestionComposer, SuggestionList } from "./Suggestions";
import { useLike } from "./useLike";

/**
 * One post. Feed: Instagram's single column. Detail (`suggestions` given): on desktop the
 * photos sit left and the maker, price and suggestions sit in a column on the right.
 */
export function PostCard({
  listing,
  priority = false,
  suggestions,
}: {
  listing: PublicListing;
  priority?: boolean;
  suggestions?: PublicSuggestion[];
}) {
  const detail = suggestions !== undefined;
  const titleId = useId(); // the same post can be mounted on two routes at once (Activity)
  const { liked, count, toggle, like } = useLike(listing.id, listing.likeCount);
  const [sheet, setSheet] = useState<
    null | "contact" | "suggest" | "report" | "more"
  >(null);
  const [burst, setBurst] = useState(0);
  const [expanded, setExpanded] = useState(detail);
  const [posted, setPosted] = useState<PublicSuggestion[]>([]);
  const allSuggestions = [...posted, ...(suggestions ?? [])];
  const title = listing.heading ?? `Look by ${listing.maker.displayName}`;
  const href = `/l/${listing.slug}`;
  const readyMade = listing.sellingType === "ready_made";
  const url = () => `${window.location.origin}${href}`;

  const header = (
    <header
      className={`flex items-center gap-3 px-3 py-2.5 ${detail ? "lg:col-start-2 lg:row-start-1 lg:border-b lg:border-line lg:px-4 lg:py-3.5" : ""}`}
    >
      <Link
        href={`/m/${listing.maker.handle}`}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <Avatar
          name={listing.maker.displayName}
          logo={listing.maker.logo}
          size={36}
          ring
        />
        <span className="min-w-0">
          <span className="block truncate text-[15px] leading-tight font-semibold">
            {listing.maker.displayName}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
            <PinIcon size={12} />
            {listing.city}
            {!detail && (
              <>
                <span className="sr-only">, posted</span>
                <time
                  dateTime={listing.publishedAt}
                  className="ml-1.5 border-l border-line pl-1.5"
                >
                  {timeAgo(listing.publishedAt)}
                </time>
              </>
            )}
          </span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => setSheet("more")}
        className="grid size-10 place-items-center rounded-full hover:bg-canvas"
        aria-label="More options"
      >
        <MoreIcon />
      </button>
    </header>
  );

  const actions = (
    <div className="flex items-center gap-0.5 px-1.5 pt-1.5">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={liked}
        aria-label={liked ? "Unlike" : "Like"}
        className={`grid size-11 place-items-center rounded-full transition-transform active:scale-90 ${liked ? "text-coral" : "text-ink"} hover:bg-canvas`}
      >
        <HeartIcon filled={liked} size={26} />
      </button>
      <button
        type="button"
        onClick={() => setSheet("suggest")}
        aria-label="Suggest a change"
        className="grid size-11 place-items-center rounded-full hover:bg-canvas"
      >
        <SuggestIcon size={25} />
      </button>
      <button
        type="button"
        onClick={() => shareListing(url(), title)}
        aria-label="Share"
        className="grid size-11 place-items-center rounded-full hover:bg-canvas"
      >
        <ShareIcon size={24} />
      </button>
      <button
        type="button"
        onClick={() => setSheet("contact")}
        className={`mr-1.5 ml-auto h-10 rounded-full px-5 text-sm font-semibold shadow-sm transition-colors ${
          readyMade
            ? "bg-emerald text-white hover:bg-emerald-2"
            : "bg-primary text-on-primary hover:bg-primary-2"
        }`}
      >
        {readyMade ? "Ask if available" : "Enquire"}
      </button>
    </div>
  );

  return (
    <article
      aria-labelledby={titleId}
      className={
        detail
          ? "bg-surface pb-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-line lg:pb-0"
          : "border-b border-line bg-surface pb-5"
      }
    >
      {header}

      {/* Photos (double-tap to like) */}
      <div
        className={`relative ${detail ? "lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:bg-canvas" : ""}`}
      >
        <Carousel
          images={listing.images}
          video={listing.video}
          title={title}
          priority={priority}
          onDoubleTap={() => {
            setBurst((b) => b + 1);
            if (!liked) like();
          }}
        />
        {burst > 0 && (
          <span
            key={burst}
            className="pointer-events-none absolute inset-0 grid place-items-center"
            aria-hidden="true"
          >
            <HeartIcon
              size={104}
              filled
              className="animate-heart-pop text-white drop-shadow-[0_4px_18px_rgba(229,72,77,0.65)]"
            />
          </span>
        )}
      </div>

      {/* Desktop detail: this column takes the photo's height and scrolls inside it. */}
      <div
        className={detail ? "lg:relative lg:col-start-2 lg:row-start-2" : ""}
      >
        <div className={detail ? "flex flex-col lg:absolute lg:inset-0" : ""}>
          {actions}

          <div
            className={`space-y-2 px-3.5 ${detail ? "lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-2" : ""}`}
          >
            <p className="text-sm font-semibold" aria-live="polite">
              {compactCount(count)} {count === 1 ? "like" : "likes"}
            </p>

            {/* Price: the line shoppers compare on */}
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <p className="text-[1.3rem] leading-none font-bold tracking-tight text-primary">
                {formatPriceAmount(listing.price)}
              </p>
              <p className="text-sm text-ink-2">
                {PRICE_COVERS_TITLE[listing.price.covers]}
              </p>
            </div>

            <CategoryChips
              sellingType={listing.sellingType}
              tags={listing.tags}
            />

            {/* Caption */}
            <div className="text-sm leading-relaxed">
              <h2 id={titleId} className="inline font-semibold">
                {detail ? title : <Link href={href}>{title}</Link>}
              </h2>
              {listing.description && (
                <>
                  {" "}
                  <span
                    className={`text-ink-2 ${expanded ? "" : "line-clamp-2"}`}
                  >
                    {listing.description}
                  </span>
                  {!expanded && listing.description.length > 90 && (
                    <button
                      type="button"
                      onClick={() => setExpanded(true)}
                      className="-my-1 py-1 text-muted"
                    >
                      more
                    </button>
                  )}
                </>
              )}
            </div>

            {listing.design && (
              <p className="text-xs text-ink-2">
                Original design by{" "}
                {listing.design.creditHandle ? (
                  <Link
                    href={`/m/${listing.design.creditHandle}`}
                    className="font-semibold text-gold-ink"
                  >
                    {listing.design.creditName}
                  </Link>
                ) : (
                  <span className="font-semibold">
                    {listing.design.creditName}
                  </span>
                )}
              </p>
            )}

            {readyMade && (
              <p className="text-xs text-emerald-ink">
                The maker confirms availability. Ask before you visit.
              </p>
            )}

            {detail ? (
              <section
                aria-label="Suggestions"
                className="border-t border-line pt-3"
              >
                <h3 className="mb-3 text-sm font-semibold">Suggestions</h3>
                <SuggestionList items={allSuggestions} />
                <time
                  dateTime={listing.publishedAt}
                  className="mt-4 block text-xs text-muted"
                >
                  Posted {timeAgoLong(listing.publishedAt).toLowerCase()}
                </time>
              </section>
            ) : (
              <>
                {posted.length > 0 && <SuggestionList items={posted} />}
                <Link href={href} className="-my-1 block py-1 text-sm text-muted">
                  View suggestions
                </Link>
              </>
            )}
          </div>

          {detail && (
            <div className="mt-2 border-t border-line px-3.5">
              <SuggestionComposer
                listingId={listing.id}
                compact
                onPosted={(s) => setPosted((p) => [s, ...p])}
              />
            </div>
          )}
        </div>
      </div>

      <ContactSheet
        listingId={listing.id}
        title={title}
        heading={readyMade ? "Ask if available" : "Enquire about this look"}
        open={sheet === "contact"}
        onClose={() => setSheet(null)}
      />
      <SuggestSheet
        listingId={listing.id}
        open={sheet === "suggest"}
        onClose={() => setSheet(null)}
        onPosted={(s) => setPosted((p) => [s, ...p])}
      />
      <ReportSheet
        listingId={listing.id}
        open={sheet === "report"}
        onClose={() => setSheet(null)}
      />
      <BottomSheet
        open={sheet === "more"}
        onClose={() => setSheet(null)}
        title="Options"
      >
        <ul className="space-y-1 pb-4">
          <li>
            <button
              type="button"
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-canvas"
              onClick={() => {
                setSheet(null);
                shareListing(url(), title);
              }}
            >
              <CopyIcon /> Share or copy link
            </button>
          </li>
          <li>
            <Link
              href={`/m/${listing.maker.handle}`}
              className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-canvas"
            >
              <Avatar
                name={listing.maker.displayName}
                logo={listing.maker.logo}
                size={24}
              />{" "}
              View {listing.maker.displayName}
            </Link>
          </li>
          <li>
            <button
              type="button"
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left font-medium text-coral-ink hover:bg-canvas"
              onClick={() => setSheet("report")}
            >
              <FlagIcon /> Report
            </button>
          </li>
        </ul>
      </BottomSheet>
    </article>
  );
}
