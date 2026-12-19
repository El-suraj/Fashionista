"use client";

import { useEffect, useState } from "react";

/**
 * Measuring-tape loader. While waiting, the tape unrolls from its case and
 * rolls back in, looping. When `done` turns true it snaps in and calls onDone.
 * Never shown for fast responses (< delayMs). Reduced motion → static icon.
 */
export function TapeLoader({
  label = "Loading…",
  size = 44,
  delayMs = 300,
  done = false,
  onDone,
  className = "",
}: {
  label?: string;
  size?: number;
  delayMs?: number;
  done?: boolean;
  onDone?: () => void;
  className?: string;
}) {
  const [visible, setVisible] = useState(delayMs === 0);

  useEffect(() => {
    if (delayMs === 0) return;
    const t = setTimeout(() => setVisible(true), delayMs);
    return () => clearTimeout(t);
  }, [delayMs]);

  useEffect(() => {
    if (!done) return;
    // Not visible yet → nothing to animate, finish immediately.
    const t = setTimeout(() => onDone?.(), visible ? 220 : 0);
    return () => clearTimeout(t);
  }, [done, visible, onDone]);

  if (!visible) return <span className="sr-only" role="status">{label}</span>;

  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center gap-2 text-ink ${className}`}>
      <TapeGlyph size={size} snapping={done} />
      <span className="text-xs font-medium text-muted">{label}</span>
    </div>
  );
}

export function TapeGlyph({ size = 44, snapping = false, still = false }: { size?: number; snapping?: boolean; still?: boolean }) {
  const ticks = Array.from({ length: 11 }, (_, i) => 26 + i * 10);
  return (
    <svg width={size * 2.6} height={size} viewBox="0 0 130 50" aria-hidden="true" className="overflow-visible">
      {/* tape strip, revealed by dash offset */}
      <g
        className={still ? "" : snapping ? "transition-[stroke-dashoffset] duration-200" : "motion-safe:animate-tape-unroll"}
        style={{ strokeDasharray: 120, strokeDashoffset: still ? 40 : snapping ? 120 : undefined }}
      >
        <path d="M24 33 H128" stroke="var(--color-thread)" strokeWidth="12" strokeLinecap="butt" pathLength={120} />
      </g>
      {/* tick marks ride on the strip */}
      <g
        className={still ? "" : snapping ? "opacity-0 transition-opacity duration-150" : "motion-safe:animate-tape-unroll"}
        style={{ strokeDasharray: 120, strokeDashoffset: still ? 40 : undefined }}
      >
        <path
          d={ticks.map((x, i) => `M${x} 28 V${i % 2 ? 31.5 : 33.5}`).join(" ")}
          stroke="#3b2a0d"
          strokeWidth="1.2"
          pathLength={120}
        />
      </g>
      {/* the case: spins as tape pays out / reels in */}
      <g
        className={still ? "" : snapping ? "" : "motion-safe:animate-tape-spin"}
        style={{ transformOrigin: "24px 25px", transformBox: "view-box" }}
      >
        <circle cx="24" cy="25" r="20" fill="var(--color-indigo)" />
        <circle cx="24" cy="25" r="13" fill="none" stroke="var(--color-thread)" strokeWidth="2" strokeDasharray="3 3" />
        <circle cx="24" cy="25" r="4" fill="var(--color-thread)" />
        <path d="M24 9 v6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* tape tab */}
      <rect x="40" y="26" width="4" height="14" rx="1" fill="var(--color-indigo)" />
    </svg>
  );
}

/** Small inline variant for "Load more" and buttons. */
export function TapeSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <TapeGlyph size={16} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
