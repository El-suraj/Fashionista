/**
 * Fashionista mark: a clothes hanger whose hook is a needle with a thread
 * looping through its eye. Reads as "fashion" at favicon size.
 */
export function HangerMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* thread: loops from the needle eye down across the bar */}
      <path
        d="M27.5 9.2c3.6 1.2 4.4 4.6 1.6 6.4-2 1.3-4.6.9-5.1-1.1"
        stroke="var(--color-thread)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* needle hook */}
      <path
        d="M24 19.5v-4.2c0-2.3 1.1-3.6 2.4-4.6 1.4-1.1 2-2.4 1.7-3.9-.4-1.9-2.2-3-4.1-2.8-1.6.2-2.8 1.3-3.1 2.8"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* needle eye */}
      <ellipse cx="27.6" cy="7.7" rx="0.9" ry="1.6" transform="rotate(25 27.6 7.7)" fill="var(--color-canvas, #fff)" />
      {/* hanger shoulders + bar */}
      <path
        d="M24 19.5 5.5 33.2c-1.4 1-.7 3.3 1 3.3h35c1.7 0 2.4-2.3 1-3.3L24 19.5Z"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* stitch line on the bar */}
      <path d="M10 33.5h28" stroke="var(--color-thread)" strokeWidth="1.6" strokeDasharray="1.5 2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display text-[1.7rem] leading-none font-bold tracking-[-0.01em] italic ${className}`}>
      Fashionista
    </span>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-ink ${className}`}>
      <HangerMark size={30} className="text-primary" />
      <Wordmark />
    </span>
  );
}
