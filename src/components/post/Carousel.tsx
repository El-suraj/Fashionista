"use client";

import { useRef, useState } from "react";
import { srcSet, bestSrc } from "@/lib/format";
import type { PublicImage } from "@/lib/types";
import { ChevronLeftIcon } from "@/components/ui/icons";

/**
 * Swipeable photo set (scroll-snap) with position dots. 4:5 portrait crop for
 * every listing so the feed stays consistent. Double-tap calls onDoubleTap.
 */
export function Carousel({
  images,
  title,
  priority = false,
  onDoubleTap,
}: {
  images: PublicImage[];
  title: string;
  priority?: boolean;
  onDoubleTap?: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const lastTap = useRef(0);

  const go = (i: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="relative bg-line/40">
      <div
        ref={scroller}
        className="no-scrollbar flex aspect-[4/5] w-full snap-x snap-mandatory overflow-x-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        onPointerUp={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          const now = Date.now();
          if (now - lastTap.current < 300) onDoubleTap?.();
          lastTap.current = now;
        }}
        aria-roledescription="carousel"
        aria-label={`${title} — ${images.length} photo${images.length === 1 ? "" : "s"}`}
      >
        {images.map((img, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- worker-produced, pre-sized CDN variants
          <img
            key={img.id}
            src={bestSrc(img.src, 640)}
            srcSet={srcSet(img.src)}
            sizes="(max-width: 480px) 100vw, 470px"
            alt={img.alt || `${title}, photo ${i + 1} of ${images.length}`}
            width={img.width ?? 1080}
            height={img.height ?? 1350}
            loading={priority && i === 0 ? "eager" : "lazy"}
            fetchPriority={priority && i === 0 ? "high" : "auto"}
            decoding="async"
            draggable={false}
            className="h-full w-full shrink-0 snap-center select-none object-cover"
          />
        ))}
      </div>

      {images.length > 1 && (
        <>
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white" aria-hidden="true">
            {index + 1}/{images.length}
          </span>
          {/* arrow buttons for keyboard / desktop */}
          {index > 0 && (
            <button
              type="button"
              onClick={() => go(index - 1)}
              className="absolute left-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-on-primary shadow sm:grid"
              aria-label="Previous photo"
            >
              <ChevronLeftIcon size={18} />
            </button>
          )}
          {index < images.length - 1 && (
            <button
              type="button"
              onClick={() => go(index + 1)}
              className="absolute right-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-on-primary shadow sm:grid"
              aria-label="Next photo"
            >
              <ChevronLeftIcon size={18} className="rotate-180" />
            </button>
          )}
          <div className="absolute inset-x-0 -bottom-5 flex justify-center gap-1" aria-hidden="true">
            {images.map((img, i) => (
              <span key={img.id} className={`size-1.5 rounded-full transition-colors ${i === index ? "bg-primary" : "bg-line"}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
