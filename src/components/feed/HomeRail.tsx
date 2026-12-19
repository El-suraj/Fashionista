import Link from "next/link";
import type { DiscoveryCounts, PublicMakerCard } from "@/lib/types";
import { SPECIALTY_LABEL } from "@/lib/format";
import { filterHref } from "@/lib/feed-params";
import { Avatar } from "@/components/ui/Avatar";

/** Cloth colours for city tiles, in a fixed order so a city keeps its colour. */
export const CITY_COLORS = ["bg-indigo", "bg-magenta", "bg-emerald", "bg-coral-deep", "bg-gold-deep"];

/** Desktop right column: cities with live looks, and makers to visit. */
export function HomeRail({ counts, makers }: { counts: DiscoveryCounts; makers: PublicMakerCard[] }) {
  return (
    <div className="sticky top-8 space-y-8">
      {counts.cities.length > 0 && (
        <section aria-labelledby="rail-cities">
          <h2 id="rail-cities" className="mb-3 font-display text-lg font-bold">
            Shop by city
          </h2>
          <ul className="grid grid-cols-2 gap-2">
            {counts.cities.slice(0, 6).map((c, i) => (
              <li key={c.city}>
                <Link
                  href={filterHref("/", { city: c.city })}
                  className={`flex h-[72px] flex-col justify-end rounded-xl px-3 pb-2.5 text-white transition-opacity hover:opacity-90 ${CITY_COLORS[i % CITY_COLORS.length]}`}
                >
                  <span className="font-display text-lg leading-tight font-bold">{c.city}</span>
                  <span className="text-xs text-white/85">
                    {c.count} {c.count === 1 ? "look" : "looks"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {makers.length > 0 && (
        <section aria-labelledby="rail-makers">
          <h2 id="rail-makers" className="mb-2 font-display text-lg font-bold">
            Makers to visit
          </h2>
          <ul className="space-y-1">
            {makers.slice(0, 6).map((m) => (
              <li key={m.handle}>
                <Link href={`/m/${m.handle}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-canvas">
                  <Avatar name={m.displayName} logo={m.logo} size={40} ring />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{m.displayName}</span>
                    <span className="block truncate text-xs text-muted">
                      {m.specialties.map((s) => SPECIALTY_LABEL[s]).join(", ")} in {m.city}
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-primary">View</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="rail-how" className="rounded-2xl bg-canvas p-4">
        <h2 id="rail-how" className="font-display text-lg font-bold">
          How Fashionista works
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
          Browse for free, no account needed. When a look catches your eye, contact the maker directly on WhatsApp, by phone or on Instagram. Each maker sets their own price and confirms details with you.
        </p>
      </section>
    </div>
  );
}
