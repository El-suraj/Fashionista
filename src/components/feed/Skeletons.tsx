import { TapeLoader } from "@/components/brand/TapeLoader";

/** Feed placeholder: one post-shaped card with the measuring tape in the photo area. */
export function FeedSkeleton({ label = "Loading looks…" }: { label?: string }) {
  return (
    <div aria-busy="true">
      {[0, 1].map((i) => (
        <div key={i} className="border-b border-line pb-4">
          <div className="flex items-center gap-3 px-3 py-2.5">
            <span className="size-[34px] rounded-full bg-line/70" />
            <span className="space-y-1.5">
              <span className="block h-3 w-28 rounded bg-line/70" />
              <span className="block h-2.5 w-20 rounded bg-line/50" />
            </span>
          </div>
          <div className="grid aspect-[4/5] place-items-center bg-line/40">{i === 0 && <TapeLoader label={label} />}</div>
          <div className="space-y-2 px-3 pt-3">
            <span className="block h-3 w-16 rounded bg-line/70" />
            <span className="block h-3.5 w-48 rounded bg-line/60" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Explore/profile grid placeholder. */
export function GridSkeleton({ label = "Loading…" }: { label?: string }) {
  return (
    <div aria-busy="true" className="relative">
      <div className="grid grid-cols-3 gap-0.5">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="aspect-[4/5] bg-line/50" />
        ))}
      </div>
      <div className="absolute inset-x-0 top-16 flex justify-center">
        <div className="rounded-2xl bg-surface/90 px-4 py-3 shadow-sm">
          <TapeLoader label={label} />
        </div>
      </div>
    </div>
  );
}
