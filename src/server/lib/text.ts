import { randomBytes } from "node:crypto";

/** "  Port-Harcourt " → "port harcourt"; "Abújá" → "abuja". Used for city filter + search. */
export function normalizeCity(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[-_.,/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tidy the display form a maker typed, without restricting it to a list. */
export function tidyCity(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Short share code for listing URLs (/l/<code>), Instagram-shortcode style. */
export function shortCode(len = 11): string {
  const bytes = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** Escape LIKE/ILIKE wildcards in user input. */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Nigerian-friendly phone normalisation to E.164. Returns null when unusable. */
export function normalizePhone(raw: string): string | null {
  const s = raw.replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(s)) return s;
  if (/^0[789][01]\d{8}$/.test(s)) return `+234${s.slice(1)}`; // 0803… → +234803…
  if (/^234[789][01]\d{8}$/.test(s)) return `+${s}`;
  return null;
}

export function instagramHandle(raw: string): string | null {
  const s = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/\/.*$/, "");
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : null;
}
