"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { filterHref, type FeedFilter } from "@/lib/feed-params";
import { CloseIcon, SearchIcon } from "@/components/ui/icons";
import { TapeSpinner } from "@/components/brand/TapeLoader";

/** Instagram-style rounded search field; submitting updates ?q= (tab and city are kept). */
export function SearchBox({ filter }: { filter: FeedFilter | null }) {
  const router = useRouter();
  const [value, setValue] = useState(filter?.q ?? "");
  const [pending, start] = useTransition();
  const submit = (q: string) => start(() => router.push(filterHref("/search", { ...filter, q: q.trim() || null })));

  return (
    <form
      role="search"
      className="flex h-14 items-center gap-2 px-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
    >
      <label className="relative flex-1">
        <span className="sr-only">Search looks, makers&rsquo; cities and styles</span>
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">
          {pending ? <TapeSpinner label="Searching" /> : <SearchIcon size={18} />}
        </span>
        <input
          type="search"
          name="q"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Search: agbada, aso-ebi, Kano…"
          maxLength={80}
          enterKeyHint="search"
          autoComplete="off"
          disabled={!filter}
          className="h-10 w-full rounded-xl bg-canvas pr-9 pl-10 text-[16px] ring-1 ring-line outline-none placeholder:text-muted focus:ring-2 focus:ring-focus [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setValue("");
              submit("");
            }}
            className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink"
          >
            <CloseIcon size={16} />
          </button>
        )}
      </label>
    </form>
  );
}
