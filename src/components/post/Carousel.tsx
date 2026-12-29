"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { preload } from "react-dom";
import { srcSet, bestSrc, clock } from "@/lib/format";
import type { PublicImage, PublicVideo } from "@/lib/types";
import { ChevronLeftIcon, PlayIcon } from "@/components/ui/icons";

const PHONE = "(max-width: 480px)";
const NOT_PHONE = "(min-width: 481px)";
const PHONE_MAX = 640;

type Slide = { kind: "image"; img: PublicImage; n: number } | { kind: "video"; video: PublicVideo };

function slidesOf(images: PublicImage[], video: PublicVideo | null | undefined): Slide[] {
  const slides: Slide[] = images.map((img, i) => ({ kind: "image", img, n: i + 1 }));
  if (video) slides.splice(Math.min(Math.max(video.position, 0), slides.length), 0, { kind: "video", video });
  return slides;
}

function describe(title: string, photos: number, hasVideo: boolean) {
  const p = `${photos} photo${photos === 1 ? "" : "s"}`;
  return `${title}, ${hasVideo ? `${p} and a video` : p}`;
}

/**
 * Swipeable photo set (scroll-snap) with position dots, plus the post's video if it has one.
 * 4:5 portrait crop for every listing so the feed stays consistent. Double-tap calls onDoubleTap.
 */
export function Carousel({
  images,
  video,
  title,
  priority = false,
  onDoubleTap,
}: {
  images: PublicImage[];
  video?: PublicVideo | null;
  title: string;
  priority?: boolean;
  onDoubleTap?: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const lastTap = useRef(0);
  const slides = slidesOf(images, video);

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
        aria-label={describe(title, images.length, !!video)}
      >
        {slides.map((s, i) => {
          if (s.kind === "video") return <VideoSlide key={s.video.id} video={s.video} title={title} eager={priority && i === 0} />;
          const { img } = s;
          const first = priority && i === 0;
          // Phones get the 640 variant at most: 1080 is ~3x the bytes for no visible gain on a
          // 360-430px screen, and it decides when the first post shows on 4G.
          const phoneSet = srcSet(img.src, PHONE_MAX);
          if (first) {
            preload(bestSrc(img.src, PHONE_MAX), { as: "image", imageSrcSet: phoneSet, imageSizes: "100vw", media: PHONE, fetchPriority: "high" });
            preload(bestSrc(img.src, 640), { as: "image", imageSrcSet: srcSet(img.src), imageSizes: "470px", media: NOT_PHONE, fetchPriority: "high" });
          }
          return (
            <picture key={img.id} className="h-full w-full shrink-0 snap-center">
              <source media={PHONE} srcSet={phoneSet} sizes="100vw" />
              <img
                src={bestSrc(img.src, 640)}
                srcSet={srcSet(img.src)}
                sizes="470px"
                alt={img.alt || `${title}, photo ${s.n} of ${images.length}`}
                width={img.width ?? 1080}
                height={img.height ?? 1350}
                loading={first ? "eager" : "lazy"}
                fetchPriority={first ? "high" : "auto"}
                decoding="async"
                draggable={false}
                className="h-full w-full select-none object-cover"
              />
            </picture>
          );
        })}
      </div>

      {slides.length > 1 && (
        <>
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white" aria-hidden="true">
            {index + 1}/{slides.length}
          </span>
          {/* arrow buttons for keyboard / desktop */}
          {index > 0 && (
            <button
              type="button"
              onClick={() => go(index - 1)}
              className="absolute left-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-on-primary shadow sm:grid"
              aria-label="Previous"
            >
              <ChevronLeftIcon size={18} />
            </button>
          )}
          {index < slides.length - 1 && (
            <button
              type="button"
              onClick={() => go(index + 1)}
              className="absolute right-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-on-primary shadow sm:grid"
              aria-label="Next"
            >
              <ChevronLeftIcon size={18} className="rotate-180" />
            </button>
          )}
          <div className="absolute inset-x-0 -bottom-5 flex items-center justify-center gap-1" aria-hidden="true">
            {slides.map((s, i) =>
              s.kind === "video" ? (
                <PlayIcon key={s.video.id} size={9} className={i === index ? "text-primary" : "text-line"} />
              ) : (
                <span key={s.img.id} className={`size-1.5 rounded-full transition-colors ${i === index ? "bg-primary" : "bg-line"}`} />
              ),
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The video slide. Shows the poster until tapped, so scrolling the feed never downloads video.
 * Plays muted (the controls unmute) and pauses once it's scrolled out of view.
 */
function VideoSlide({ video, title, eager }: { video: PublicVideo; title: string; eager: boolean }) {
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!playing || !el) return;
    const io = new IntersectionObserver(([e]) => !e.isIntersecting && player.current?.pause(), { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [playing]);

  // Taps on the player belong to it, not to the carousel's double-tap like.
  const keep = (e: PointerEvent) => e.stopPropagation();

  return (
    <div ref={box} className="relative h-full w-full shrink-0 snap-center overflow-hidden bg-black">
      {/* The poster, blurred, fills the 4:5 frame behind a video of any shape. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- compressor-made poster on R2 */}
      <img src={video.poster} alt="" aria-hidden="true" loading={eager ? "eager" : "lazy"} decoding="async" className="absolute inset-0 size-full scale-110 object-cover opacity-50 blur-2xl" draggable={false} />
      {playing ? (
        <video
          ref={player}
          src={video.src}
          poster={video.poster}
          autoPlay
          muted
          playsInline
          controls
          controlsList="nodownload"
          preload="auto"
          onPointerUp={keep}
          aria-label={`Video: ${title}`}
          className="relative size-full object-contain"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          onPointerUp={keep}
          aria-label={`Play video, ${clock(video.durationSeconds)}`}
          className="group relative size-full"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- compressor-made poster on R2 */}
          <img src={video.poster} alt="" loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className="size-full select-none object-contain" />
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid size-16 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/30 backdrop-blur-sm transition-colors group-hover:bg-black/70 group-focus-visible:ring-2 group-focus-visible:ring-focus">
              <PlayIcon size={30} />
            </span>
          </span>
          <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium tabular-nums text-white">
            {clock(video.durationSeconds)}
          </span>
        </button>
      )}
    </div>
  );
}
