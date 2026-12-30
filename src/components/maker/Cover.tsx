import type { PublicImage } from "@/lib/types";
import { bestSrc, srcSet } from "@/lib/format";

/**
 * The wide strip across the top of a maker's page.
 *   - the maker's banner photo, if they added one;
 *   - otherwise their logo, enlarged and slightly soft-focus, so it reads as their brand;
 *   - otherwise a strip of woven cloth.
 * Decorative: the name and logo below it say who this is.
 */
export function Cover({
  banner,
  logo,
  priority = false,
  className = "",
}: {
  banner: PublicImage | null;
  logo: PublicImage | null;
  /** On the maker page it's the first thing on screen: load it straight away. */
  priority?: boolean;
  className?: string;
}) {
  const box = `relative aspect-[3/1] w-full overflow-hidden lg:aspect-[4/1] ${className}`;

  // Keys: switching between banner and logo makes a new <img>, so the old picture
  // never lingers on screen (unblurred) while the new one loads.
  if (banner) {
    return (
      <div key={`banner-${banner.id}`} aria-hidden="true" className={`${box} bg-raised`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variants */}
        <img
          src={bestSrc(banner.src, 1080)}
          srcSet={srcSet(banner.src)}
          sizes="(min-width: 1024px) 935px, 100vw"
          alt=""
          className="absolute inset-0 size-full object-cover"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
        />
      </div>
    );
  }

  if (logo) {
    return (
      <div key={`logo-${logo.id}`} aria-hidden="true" className={`${box} bg-raised`}>
        {/* Soft focus hides that a square logo is stretched across a wide strip. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variant */}
        <img
          src={bestSrc(logo.src, 640)}
          alt=""
          className="absolute inset-0 size-full scale-110 object-cover blur-[6px]"
          loading={priority ? "eager" : "lazy"}
          decoding="async"
        />
        {/* Darkens only the bottom edge, where the strip meets the page and the logo circle. */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent from-50% to-black/45" />
        <div className="selvedge absolute inset-x-0 bottom-0 h-1.5" />
      </div>
    );
  }

  return <div aria-hidden="true" className={`selvedge h-20 w-full lg:h-36 ${className}`} />;
}
