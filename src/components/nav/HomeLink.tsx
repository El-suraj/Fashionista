"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { onPlainHome, refreshFeed } from "@/lib/feed-refresh";

/**
 * A link to the home feed. Tapped while already on the (unfiltered) feed, it scrolls
 * back to the top and refreshes the posts in place, like Instagram's Home tab.
 */
export function HomeLink({ onClick, ...props }: Omit<ComponentProps<typeof Link>, "href">) {
  return (
    <Link
      {...props}
      href="/"
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (!onPlainHome()) return;
        e.preventDefault();
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
        void refreshFeed();
      }}
    />
  );
}
