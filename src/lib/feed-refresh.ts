"use client";

// One place that refreshes the home feed, whichever way it's asked for: tapping Home
// or the logo while already on the feed, or pulling down from the top.
// Parts of the page that can refresh register a handler; refreshFeed() runs them all
// once (a second request while one is running joins it) and tells the indicator.
import { useSyncExternalStore } from "react";

type Handler = () => unknown;
const handlers = new Set<Handler>();
const listeners = new Set<() => void>();
let refreshing = false;
let running: Promise<void> | null = null;

/** Long enough for the spinner to read as "done", not a flicker. */
const MIN_SPIN_MS = 600;

export function onFeedRefresh(handler: Handler): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

function setRefreshing(v: boolean) {
  refreshing = v;
  for (const l of listeners) l();
}

export function refreshFeed(): Promise<void> {
  if (running) return running;
  setRefreshing(true);
  const started = Date.now();
  running = Promise.allSettled([...handlers].map((h) => Promise.resolve().then(h)))
    .then(() => new Promise<void>((r) => setTimeout(r, Math.max(0, MIN_SPIN_MS - (Date.now() - started)))))
    .finally(() => {
      running = null;
      setRefreshing(false);
    });
  return running;
}

export function useFeedRefreshing(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => refreshing,
    () => false,
  );
}

/** On the unfiltered home feed: where Home and the logo refresh instead of navigating. */
export function onPlainHome(): boolean {
  return window.location.pathname === "/" && window.location.search === "";
}
