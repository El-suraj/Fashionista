"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { onFeedRefresh, refreshFeed, useFeedRefreshing } from "@/lib/feed-refresh";
import { RefreshIcon } from "@/components/ui/icons";

/** How far to pull (after resistance) before letting go refreshes. */
const THRESHOLD = 64;
const MAX_PULL = 96;
/** Finger travel is halved, so the indicator moves a bit slower than the finger, like native pull-to-refresh. */
const RESISTANCE = 0.5;

/**
 * Home feed: pull down from the top to refresh. Also shows the spinner for the other
 * refresh triggers (tapping Home or the logo), and refreshes the server-rendered parts
 * (makers row, counts) alongside the posts.
 *
 * Mobile Chrome's own pull-to-refresh reloads the whole page; it's turned off here
 * (overscroll-behavior) in favour of this one, which only reloads the feed. The Android
 * app's WebView has none of its own.
 */
export function PullToRefresh() {
  const router = useRouter();
  const refreshing = useFeedRefreshing();
  const [pull, setPull] = useState(0);
  const pullRef = useRef(0);

  // The server-rendered parts of the home page refresh with the posts.
  useEffect(() => onFeedRefresh(() => startTransition(() => router.refresh())), [router]);

  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overscrollBehaviorY;
    html.style.overscrollBehaviorY = "contain";

    let startX = 0;
    let startY = 0;
    let tracking = false; // a touch that began at the top of the page
    let pulling = false; // ...and turned out to be a downward pull, not a scroll or a carousel swipe

    const set = (v: number) => {
      pullRef.current = v;
      setPull(v);
    };
    const onStart = (e: TouchEvent) => {
      tracking = e.touches.length === 1 && window.scrollY <= 0;
      pulling = false;
      if (!tracking) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!pulling) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; // not sure yet
        // Sideways (carousel), upwards (scrolling), or the page moved: not ours.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) || window.scrollY > 0) {
          tracking = false;
          return;
        }
        pulling = true;
      }
      if (e.cancelable) e.preventDefault();
      set(Math.min(MAX_PULL, Math.max(0, dy * RESISTANCE)));
    };
    const onEnd = () => {
      if (pulling && pullRef.current >= THRESHOLD) void refreshFeed();
      tracking = false;
      pulling = false;
      set(0);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false }); // must be able to stop the page bouncing mid-pull
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      html.style.overscrollBehaviorY = before;
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  const shown = refreshing || pull > 0;
  const ready = pull >= THRESHOLD;
  // While pulling the chip follows the finger; while refreshing it rests just below the header.
  const y = refreshing ? 84 : pull - 4;

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-40 flex justify-center"
        style={{
          transform: `translateY(${y}px)`,
          opacity: shown ? (refreshing ? 1 : Math.min(1, pull / THRESHOLD)) : 0,
          transition: pull > 0 ? "none" : "transform 200ms ease-out, opacity 200ms ease-out",
        }}
      >
        <span className={`grid size-10 place-items-center rounded-full bg-raised shadow-lg ring-1 ring-line ${ready || refreshing ? "text-primary" : "text-ink-2"}`}>
          <RefreshIcon
            size={20}
            strokeWidth={2.2}
            className={refreshing ? "motion-safe:animate-spin" : ""}
            style={refreshing ? undefined : { transform: `rotate(${(pull / THRESHOLD) * 270}deg)` }}
          />
        </span>
      </div>
      <p role="status" className="sr-only">
        {refreshing ? "Refreshing the feed" : ""}
      </p>
    </>
  );
}
