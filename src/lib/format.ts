import type { PriceCovers, PublicPrice, SellingType, Specialty } from "./types";

export const PRICE_COVERS_LABEL: Record<PriceCovers, string> = {
  complete_garment: "complete garment",
  sewing_labour: "sewing / labour only",
  design_embroidery: "design or embroidery only",
  pattern: "pattern only",
};

/** Same scope, as a standalone label ("Complete garment"). */
export const PRICE_COVERS_TITLE: Record<PriceCovers, string> = {
  complete_garment: "Complete garment",
  sewing_labour: "Sewing only",
  design_embroidery: "Design or embroidery only",
  pattern: "Pattern only",
};

/** Long relative time for captions: "5 hours ago", "3 days ago", "12 Dec". */
export function timeAgoLong(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Just now";
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"} ago`;
  if (s < 3600) return plural(Math.round(s / 60), "minute");
  if (s < 86400) return plural(Math.round(s / 3600), "hour");
  if (s < 7 * 86400) return plural(Math.round(s / 86400), "day");
  return new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "long" });
}

export const SPECIALTY_LABEL: Record<Specialty, string> = {
  tailor: "Tailor",
  designer: "Designer",
  embroiderer: "Embroiderer",
  pattern_maker: "Pattern maker",
  other: "Maker",
};

/** Each kind of maker keeps one cloth colour everywhere (profile chips, studio). */
export const SPECIALTY_CHIP: Record<string, string> = {
  tailor: "bg-indigo-soft text-indigo-ink",
  designer: "bg-magenta-soft text-magenta-ink",
  embroiderer: "bg-emerald-soft text-emerald-ink",
  pattern_maker: "bg-gold-soft text-gold-ink",
  other: "bg-canvas text-ink-2",
};

export const SELLING_TYPE_LABEL: Record<SellingType, string> = {
  ready_made: "Ready-made",
  made_to_order: "Made to order",
};

export function formatMoney(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: major % 1 === 0 ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toLocaleString("en-NG")}`;
  }
}

/** "₦45,000" · "From ₦20,000" · "Price on request" */
export function formatPriceAmount(p: PublicPrice): string {
  if (p.kind === "quote" || p.amountMinor == null) return "Price on request";
  const money = formatMoney(p.amountMinor, p.currency);
  return p.kind === "starting" ? `From ${money}` : money;
}

/** "₦45,000 · complete garment" */
export function formatPrice(p: PublicPrice): string {
  return `${formatPriceAmount(p)} · ${PRICE_COVERS_LABEL[p.covers]}`;
}

export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short" });
}

/** Best <img srcset> for a variant map. */
/** `max` drops variants wider than it (e.g. keep phones off the 1080 file). */
export function srcSet(src: Record<string, string>, max = Infinity): string {
  return Object.entries(src)
    .filter(([w]) => Number(w) <= max)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([w, url]) => `${url} ${w}w`)
    .join(", ");
}

export function bestSrc(src: Record<string, string>, target = 640): string {
  const widths = Object.keys(src).map(Number).sort((a, b) => a - b);
  const w = widths.find((x) => x >= target) ?? widths[widths.length - 1];
  return src[String(w)];
}

/** "+2348031112222" → "+234 803 111 2222", the way WhatsApp shows Nigerian numbers. Others are left as they are. */
export function spacedPhone(p: string): string {
  return /^\+234\d{10}$/.test(p) ? `+234 ${p.slice(4, 7)} ${p.slice(7, 10)} ${p.slice(10)}` : p;
}

/** 42 → "0:42", 60 → "1:00". */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
