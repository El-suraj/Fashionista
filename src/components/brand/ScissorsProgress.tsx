import { useId } from "react";

/**
 * Upload progress as scissors cutting along a fabric strip. `progress` is the
 * REAL upload fraction (0–1) from the browser, so the cut tracks the bytes.
 * Used by the maker upload screen (Build 2).
 */
export function ScissorsProgress({ progress, label }: { progress: number; label?: string }) {
  const weave = `${useId()}-weave`;
  const p = Math.max(0, Math.min(1, progress));
  const pct = Math.round(p * 100);
  const x = 8 + p * 224; // scissors position along the strip
  return (
    <div className="w-full">
      <svg
        viewBox="0 0 260 56"
        className="w-full"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={label ?? "Upload progress"}
      >
        <defs>
          <pattern id={weave} width="8" height="8" patternUnits="userSpaceOnUse">
            <rect width="8" height="8" fill="var(--color-magenta-soft)" />
            <path d="M0 4h8M4 0v8" stroke="var(--color-magenta)" strokeOpacity="0.15" strokeWidth="1" />
          </pattern>
        </defs>
        {/* fabric: uncut part */}
        <rect x="8" y="18" width="240" height="22" rx="3" fill={`url(#${weave})`} />
        {/* cut part: the strip opens along the cut line */}
        <path d={`M8 18 H${x} V28.4 H8 Z`} fill={`url(#${weave})`} transform="translate(0 -3)" />
        <path d={`M8 29.6 H${x} V40 H8 Z`} fill={`url(#${weave})`} transform="translate(0 3)" />
        {/* dashed guide still to cut */}
        <path d={`M${x} 29 H248`} stroke="var(--color-magenta)" strokeWidth="1.2" strokeDasharray="4 4" />
        {/* scissors */}
        <g transform={`translate(${x} 29)`} className="transition-transform duration-200">
          <g fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round">
            <circle cx="-14" cy="-9" r="5" />
            <circle cx="-14" cy="9" r="5" />
            <path d={p < 1 ? "M-10 -6 L10 3" : "M-10 -6 L10 0"} />
            <path d={p < 1 ? "M-10 6 L10 -3" : "M-10 6 L10 0"} />
          </g>
          <circle cx="-1" cy="0" r="1.6" fill="var(--color-thread)" />
        </g>
      </svg>
      <p className="mt-1 text-xs text-muted" aria-hidden="true">
        {p < 1 ? `Uploading… ${pct}%` : "Uploaded — preparing mobile sizes"}
      </p>
    </div>
  );
}
