import { bestSrc } from "@/lib/format";
import type { PublicImage } from "@/lib/types";

export function Avatar({
  name,
  logo,
  size = 36,
  ring = false,
}: {
  name: string;
  logo: PublicImage | null;
  size?: number;
  ring?: boolean;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const inner = logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized CDN variant
    <img
      src={bestSrc(logo.src, size * 2)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className="size-full rounded-full object-cover"
    />
  ) : (
    <span className={`grid size-full place-items-center rounded-full font-display ${CLOTH[hash(name) % CLOTH.length]}`} style={{ fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
  return (
    <span
      className={`inline-block shrink-0 rounded-full ${ring ? "ring-woven p-[2.5px]" : ""}`}
      style={{ width: size + (ring ? 5 : 0), height: size + (ring ? 5 : 0) }}
      aria-hidden="true"
    >
      <span className={`block size-full rounded-full ${ring ? "bg-surface p-[2px]" : ""}`}>{inner}</span>
    </span>
  );
}

/** Monogram backgrounds drawn from the cloth palette, stable per name. */
const CLOTH = [
  "bg-indigo-soft text-indigo-ink",
  "bg-magenta-soft text-magenta-ink",
  "bg-emerald-soft text-emerald-ink",
  "bg-gold-soft text-gold-ink",
  "bg-coral-soft text-coral-ink",
];
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
