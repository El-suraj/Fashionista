"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

const KEY = "fx-liked";

function readLiked(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function writeLiked(s: Set<string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s].slice(-500)));
  } catch {}
  window.dispatchEvent(new Event(CHANGED)); // same-tab listeners; "storage" covers other tabs
}

const CHANGED = "fx-liked-changed";
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/**
 * Guest like with an optimistic UI. The server is idempotent per browser, so a
 * retry or double-tap never double-counts. The UI rolls back if the call fails,
 * so it never shows a like that didn't save.
 */
export function useLike(listingId: string, initialCount: number) {
  // What this browser remembers (false during SSR), overridden while a change is in flight.
  const stored = useSyncExternalStore(subscribe, () => readLiked().has(listingId), () => false);
  const [override, setLiked] = useState<boolean | null>(null);
  const liked = override ?? stored;
  const [count, setCount] = useState(initialCount);
  const pending = useRef(false);

  const set = useCallback(
    async (next: boolean) => {
      if (pending.current) return;
      pending.current = true;
      const prev = { count };
      setLiked(next);
      setCount((c) => Math.max(0, c + (next === liked ? 0 : next ? 1 : -1)));
      try {
        const r = await api<{ liked: boolean; likeCount: number }>(`/listings/${listingId}/like`, { method: next ? "PUT" : "DELETE" });
        setCount(r.likeCount);
        const s = readLiked();
        if (r.liked) s.add(listingId);
        else s.delete(listingId);
        writeLiked(s);
        setLiked(null); // storage now holds the saved answer
      } catch {
        setLiked(null); // storage still holds the last saved answer
        setCount(prev.count);
      } finally {
        pending.current = false;
      }
    },
    [listingId, liked, count],
  );

  return { liked, count, toggle: () => set(!liked), like: () => set(true) };
}
