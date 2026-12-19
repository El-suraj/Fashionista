"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { FEED_TABS } from "@/lib/types";
import { filterHref, POPULAR_CITIES, type FeedFilter } from "@/lib/feed-params";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { CheckIcon, PinIcon } from "@/components/ui/icons";
import { TapeSpinner } from "@/components/brand/TapeLoader";

/**
 * X-style filter bar: underlined category tabs plus a location filter, all in the URL
 * so every view is linkable and Back works. `filter: null` = prerendered shell (nothing active).
 */
export function FeedFilters({ base, filter }: { base: "/" | "/search"; filter: FeedFilter | null }) {
  const [cityOpen, setCityOpen] = useState(false);
  return (
    <div className="sticky top-0 z-20 flex items-stretch border-b border-line bg-surface/95 backdrop-blur">
      <nav
        aria-label="Categories"
        className="no-scrollbar flex min-w-0 flex-1 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] pr-6"
      >
        {FEED_TABS.map((t) => {
          const on = filter?.tab === t.id;
          return (
            <Link
              key={t.id}
              href={filterHref(base, { ...filter, tab: t.id })}
              aria-current={on ? "page" : undefined}
              scroll={false}
              className={`relative flex h-12 shrink-0 items-center px-3.5 text-[15px] whitespace-nowrap hover:bg-canvas ${on ? "font-bold text-ink" : "font-medium text-muted"}`}
            >
              {t.label}
              <TabUnderline on={on} />
            </Link>
          );
        })}
      </nav>
      <button
        type="button"
        onClick={() => setCityOpen(true)}
        disabled={!filter}
        aria-label={filter?.city ? `Location: ${filter.city}. Change` : "Filter by location"}
        className={`my-2 mr-2 ml-1 flex shrink-0 items-center gap-1 rounded-full px-3 text-sm font-medium ring-1 ${
          filter?.city ? "bg-indigo text-white ring-indigo" : "text-ink-2 ring-line hover:bg-canvas"
        }`}
      >
        <PinIcon size={15} />
        <span className="max-w-24 truncate">{filter?.city ?? "Anywhere"}</span>
      </button>
      {filter && <CitySheet base={base} filter={filter} open={cityOpen} onClose={() => setCityOpen(false)} />}
    </div>
  );
}

/** Active tab: a strip of the woven selvedge. While a clicked tab loads, the strip pulses under it. */
function TabUnderline({ on }: { on: boolean }) {
  const { pending } = useLinkStatus();
  if (!on && !pending) return null;
  return <span aria-hidden="true" className={`selvedge absolute inset-x-3 bottom-0 h-1 rounded-full ${pending ? "animate-pulse" : ""}`} />;
}

function CitySheet({ base, filter, open, onClose }: { base: "/" | "/search"; filter: FeedFilter; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const go = (city: string | null) =>
    start(() => {
      router.push(filterHref(base, { ...filter, city }), { scroll: false });
      onClose();
    });

  return (
    <BottomSheet open={open} onClose={onClose} title="Location">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim()) go(typed.trim());
        }}
      >
        <label className="sr-only" htmlFor={inputId}>
          City
        </label>
        <input
          id={inputId}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Type a city, e.g. Kano"
          maxLength={60}
          autoComplete="address-level2"
          className="h-11 min-w-0 flex-1 rounded-xl bg-canvas px-3 text-[16px] ring-1 ring-line outline-none focus:ring-2 focus:ring-focus"
        />
        <button type="submit" className="h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50" disabled={!typed.trim() || pending}>
          {pending ? <TapeSpinner label="Applying" /> : "Apply"}
        </button>
      </form>
      <ul className="mt-3 pb-4" aria-label="Popular cities">
        {[null, ...POPULAR_CITIES].map((c) => {
          const on = (filter.city ?? null)?.toLowerCase() === c?.toLowerCase() || (!filter.city && c === null);
          return (
            <li key={c ?? "any"}>
              <button
                type="button"
                onClick={() => go(c)}
                aria-pressed={on}
                className="flex min-h-12 w-full items-center justify-between rounded-xl px-2 text-left hover:bg-canvas"
              >
                <span className={on ? "font-semibold" : ""}>{c ?? "Anywhere"}</span>
                {on && <CheckIcon size={20} />}
              </button>
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
}
