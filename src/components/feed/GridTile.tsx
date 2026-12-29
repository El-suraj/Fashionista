import Link from "next/link";
import type { PublicListing } from "@/lib/types";
import { bestSrc, formatPriceAmount, srcSet } from "@/lib/format";
import { PlayIcon } from "@/components/ui/icons";

/** Explore / profile tile: photo, video or multi-photo mark, price at a glance. */
export function GridTile({ listing, priority = false }: { listing: PublicListing; priority?: boolean }) {
  const img = listing.images[0];
  const title = listing.heading ?? `Look by ${listing.maker.displayName}`;
  return (
    <Link href={`/l/${listing.slug}`} className="group relative block aspect-[4/5] overflow-hidden bg-line/40" aria-label={`${title}, ${formatPriceAmount(listing.price)}`}>
      {img && (
        // eslint-disable-next-line @next/next/no-img-element -- worker-produced, pre-sized CDN variants
        <img
          src={bestSrc(img.src, 320)}
          srcSet={srcSet(img.src)}
          sizes="(max-width: 1023px) 33vw, 310px"
          alt=""
          width={img.width ?? 1080}
          height={img.height ?? 1350}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          className="size-full object-cover transition-opacity group-hover:opacity-90"
        />
      )}
      {listing.video ? (
        <PlayIcon size={20} className="absolute top-1.5 right-1.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]" />
      ) : listing.images.length > 1 && (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute top-1.5 right-1.5 size-5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]" fill="currentColor">
          <path d="M8 3h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm-4 4v12a2 2 0 0 0 2 2h12v-2H6V7H4Z" />
        </svg>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 pt-5 pb-1 text-left text-[11px] font-semibold text-white">
        {formatPriceAmount(listing.price)}
      </span>
    </Link>
  );
}
