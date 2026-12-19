import type { ArtSpec, Fabric, Garment } from "./art";

export interface SeedMaker {
  n: number; // phone suffix → +23480000000NN (configure as Supabase test numbers)
  handle: string;
  displayName: string;
  city: string;
  specialties: ("tailor" | "designer" | "embroiderer" | "pattern_maker" | "other")[];
  contacts: { whatsapp?: string; phone?: string; instagram?: string; otherLinks?: string[] };
  logo: { initials: string; bg: string; fg: string };
}

export const seedPhone = (n: number) => `+234800000${String(n).padStart(4, "0")}`;
export const MODERATOR_PHONE_N = 99;
/** Demo sign-in emails (reserved .example domain, so they can never receive mail). */
export const seedEmail = (handle: string) => `${handle}@makers.fashionista.example`;
export const MODERATOR_EMAIL = "moderator@fashionista.example";
/** Dev-only demo password for every seeded account. Override with SEED_PASSWORD. */
export const seedPassword = () => process.env.SEED_PASSWORD || "Fashionista-demo-2026";

export const MAKERS: SeedMaker[] = [
  { n: 1, handle: "amaka.stitches", displayName: "Amaka Stitches", city: "Abuja", specialties: ["tailor"], contacts: { whatsapp: "08030000001", instagram: "amaka.stitches" }, logo: { initials: "AS", bg: "#1f3a8a", fg: "#f5d27a" } },
  { n: 2, handle: "zainab.couture", displayName: "Zainab Couture", city: "Kano", specialties: ["designer", "tailor"], contacts: { whatsapp: "08030000002" }, logo: { initials: "ZC", bg: "#7a1f3d", fg: "#ffe2b8" } },
  { n: 3, handle: "threadsbytunde", displayName: "Threads by Tunde", city: "Lagos", specialties: ["tailor"], contacts: { whatsapp: "08030000003", phone: "08030000003" }, logo: { initials: "TT", bg: "#22313f", fg: "#d9c38c" } },
  { n: 4, handle: "kemi.embroidery", displayName: "Kemi Embroidery Studio", city: "Abuja", specialties: ["embroiderer"], contacts: { whatsapp: "08030000004", instagram: "kemi.embroidery" }, logo: { initials: "KE", bg: "#0f5132", fg: "#f2c14e" } },
  { n: 5, handle: "hausa.heritage", displayName: "Hausa Heritage Wear", city: "Kano", specialties: ["designer"], contacts: { instagram: "hausaheritage" }, logo: { initials: "HH", bg: "#5b3a29", fg: "#f1d9a7" } },
  { n: 6, handle: "adire.house", displayName: "The Adire House", city: "Lagos", specialties: ["designer"], contacts: { whatsapp: "08030000006", otherLinks: ["https://example.com/adire-house"] }, logo: { initials: "AH", bg: "#203a5c", fg: "#a9c5e8" } },
  { n: 7, handle: "patternlab.ng", displayName: "PatternLab NG", city: "Abuja", specialties: ["pattern_maker"], contacts: { whatsapp: "08030000007" }, logo: { initials: "PL", bg: "#cc6b3d", fg: "#fff3e6" } },
  { n: 8, handle: "obi.tailoring", displayName: "Obi Bespoke Tailoring", city: "Port Harcourt", specialties: ["tailor"], contacts: { phone: "08030000008" }, logo: { initials: "OB", bg: "#111827", fg: "#e5e7eb" } },
  { n: 9, handle: "fatima.threads", displayName: "Fatima Hand Embroidery", city: "Abuja", specialties: ["embroiderer", "designer"], contacts: { whatsapp: "08030000009", instagram: "fatima.threads" }, logo: { initials: "FH", bg: "#6d28d9", fg: "#f5e1ff" } },
  { n: 10, handle: "eko.readywear", displayName: "Eko Ready-Wear", city: "Lagos", specialties: ["designer"], contacts: { whatsapp: "08030000010" }, logo: { initials: "ER", bg: "#be123c", fg: "#ffe4e6" } },
  { n: 11, handle: "gwarimpa.tailors", displayName: "Gwarimpa Tailors Hub", city: "Abuja", specialties: ["tailor"], contacts: { whatsapp: "08030000011", phone: "08030000011" }, logo: { initials: "GT", bg: "#0e7490", fg: "#cffafe" } },
  { n: 12, handle: "nneka.designs", displayName: "Nneka Designs", city: "Enugu", specialties: ["designer"], contacts: { instagram: "nneka.designs" }, logo: { initials: "ND", bg: "#a16207", fg: "#fef3c7" } },
];

type Palette = { base: string; accent: string; trim: string };
const P: Record<string, Palette> = {
  royal: { base: "#1f3a8a", accent: "#e8b23a", trim: "#f5d27a" },
  wine: { base: "#7a1f3d", accent: "#f0a35e", trim: "#ffd88a" },
  ivory: { base: "#ece6d8", accent: "#c9a24a", trim: "#b8892f" },
  emerald: { base: "#0f5132", accent: "#3fae7a", trim: "#f2c14e" },
  indigo: { base: "#22313f", accent: "#6f8fb3", trim: "#d9c38c" },
  coral: { base: "#e4572e", accent: "#ffc857", trim: "#fff1d0" },
  plum: { base: "#4c1d95", accent: "#c084fc", trim: "#fde68a" },
  teal: { base: "#0e7490", accent: "#f59e0b", trim: "#fef3c7" },
  black: { base: "#1c1917", accent: "#a8a29e", trim: "#d6b46a" },
  rust: { base: "#9a3412", accent: "#fdba74", trim: "#fff7ed" },
  sky: { base: "#bfdbfe", accent: "#1d4ed8", trim: "#1e3a8a" },
  blush: { base: "#fbcfe8", accent: "#be185d", trim: "#831843" },
};
const BACKDROPS: [string, string][] = [
  ["#f4efe6", "#e6dccb"], ["#eef1f4", "#d9dee5"], ["#f1ebe2", "#ded3c2"], ["#f3eee6", "#e2d8c8"], ["#efece7", "#dcd6cc"],
];

export interface SeedListing {
  maker: string;
  heading: string;
  description?: string;
  garment: Garment;
  fabric: Fabric;
  palette: keyof typeof P;
  sellingType?: "ready_made" | "made_to_order";
  priceKind: "fixed" | "starting" | "quote";
  naira?: number;
  covers: "complete_garment" | "sewing_labour" | "design_embroidery" | "pattern";
  tags?: ("embroidery" | "sewing_patterns")[];
  city?: string;
  images: number;
  creditHandle?: string; // design credit to another maker
  creditName?: string; // design credit to someone off-platform
  daysAgo: number;
  state?: "draft" | "draft_failed_upload";
  alt?: string;
}

export const LISTINGS: SeedListing[] = [
  { maker: "amaka.stitches", heading: "Royal blue kaftan with gold cuffs", description: "Classic men's kaftan in heavy cotton-blend with hand-finished gold cuff embroidery. Measurements taken at fitting.", garment: "kaftan", fabric: "circles", palette: "royal", sellingType: "made_to_order", priceKind: "starting", naira: 45000, covers: "complete_garment", tags: ["embroidery"], images: 3, daysAgo: 0.2, alt: "Royal blue kaftan with gold circle print and embroidered neckline on a hanger" },
  { maker: "zainab.couture", heading: "Wine chevron occasion gown", description: "Flared occasion gown with fitted bodice. Fabric sourced in Kano; can be made in your own fabric.", garment: "gown", fabric: "chevron", palette: "wine", sellingType: "made_to_order", priceKind: "starting", naira: 65000, covers: "complete_garment", images: 2, daysAgo: 0.5 },
  { maker: "kemi.embroidery", heading: "Neckline embroidery — floral motif", description: "Hand embroidery on your garment's neckline. Bring the sewn piece; 5–7 days turnaround.", garment: "hoop", fabric: "solid", palette: "emerald", sellingType: "made_to_order", priceKind: "fixed", naira: 15000, covers: "design_embroidery", tags: ["embroidery"], images: 1, daysAgo: 0.8 },
  { maker: "patternlab.ng", heading: "Kaftan sewing pattern, sizes S–XXL", description: "Printable PDF pattern with seam allowances and cutting guide.", garment: "pattern", fabric: "dots", palette: "rust", priceKind: "fixed", naira: 5000, covers: "pattern", tags: ["sewing_patterns"], images: 1, daysAgo: 1 },
  { maker: "eko.readywear", heading: "Ankara wrap dress — size 12", description: "One piece in stock, size 12. Ask if it's still available before you visit.", garment: "gown", fabric: "circles", palette: "coral", sellingType: "ready_made", priceKind: "fixed", naira: 28000, covers: "complete_garment", images: 2, daysAgo: 1.3 },
  { maker: "hausa.heritage", heading: "Ivory agbada, three-piece", description: "Agbada, inner tunic and trousers with traditional Hausa embroidery.", garment: "agbada", fabric: "solid", palette: "ivory", sellingType: "made_to_order", priceKind: "quote", covers: "complete_garment", tags: ["embroidery"], images: 3, daysAgo: 1.7 },
  { maker: "threadsbytunde", heading: "Indigo senator set", description: "Senator top and trousers in adire-inspired indigo. Sewing only: bring 4 yards.", garment: "senator", fabric: "adire", palette: "indigo", sellingType: "made_to_order", priceKind: "fixed", naira: 18000, covers: "sewing_labour", images: 2, daysAgo: 2 },
  { maker: "gwarimpa.tailors", heading: "Royal kaftan (Amaka Stitches design)", description: "We sew Amaka Stitches' royal kaftan in your fabric. Design credit to the original maker.", garment: "kaftan", fabric: "circles", palette: "royal", sellingType: "made_to_order", priceKind: "starting", naira: 25000, covers: "sewing_labour", images: 1, creditHandle: "amaka.stitches", daysAgo: 2.4 },
  { maker: "fatima.threads", heading: "Gold thread cuff embroidery", description: "Hand-stitched cuff detail for kaftans and senators.", garment: "hoop", fabric: "solid", palette: "plum", sellingType: "made_to_order", priceKind: "starting", naira: 8000, covers: "design_embroidery", tags: ["embroidery"], images: 1, daysAgo: 2.8 },
  { maker: "adire.house", heading: "Hand-dyed adire maxi dress", description: "Each piece is hand-dyed, so patterns vary slightly.", garment: "gown", fabric: "adire", palette: "indigo", sellingType: "ready_made", priceKind: "fixed", naira: 35000, covers: "complete_garment", images: 2, daysAgo: 3.1 },
  { maker: "obi.tailoring", heading: "Black senator with gold piping", garment: "senator", fabric: "solid", palette: "black", sellingType: "made_to_order", priceKind: "starting", naira: 30000, covers: "complete_garment", images: 2, daysAgo: 3.5 },
  { maker: "nneka.designs", heading: "Coral peplum blouse", description: "Peplum blouse pattern-matched to your wrapper.", garment: "blouse", fabric: "chevron", palette: "coral", sellingType: "made_to_order", priceKind: "quote", covers: "design_embroidery", images: 1, daysAgo: 3.9 },
  { maker: "amaka.stitches", heading: "Teal ankara kaftan for him", garment: "kaftan", fabric: "diamonds", palette: "teal", sellingType: "made_to_order", priceKind: "starting", naira: 38000, covers: "complete_garment", images: 2, daysAgo: 4.3 },
  { maker: "zainab.couture", heading: "Plum lace-effect evening gown", description: "Design-only: I'll sketch and spec it; your tailor sews it.", garment: "gown", fabric: "dots", palette: "plum", priceKind: "fixed", naira: 20000, covers: "design_embroidery", images: 1, daysAgo: 4.8 },
  { maker: "patternlab.ng", heading: "Peplum blouse pattern — beginner friendly", garment: "pattern", fabric: "chevron", palette: "blush", priceKind: "fixed", naira: 3500, covers: "pattern", tags: ["sewing_patterns"], images: 1, daysAgo: 5.2 },
  { maker: "eko.readywear", heading: "Sky stripe shirt-dress — size 10", garment: "gown", fabric: "stripes", palette: "sky", sellingType: "ready_made", priceKind: "fixed", naira: 22000, covers: "complete_garment", images: 1, daysAgo: 5.6 },
  { maker: "kemi.embroidery", heading: "Agbada chest embroidery panel", description: "Traditional chest panel embroidery for agbada.", garment: "agbada", fabric: "solid", palette: "ivory", sellingType: "made_to_order", priceKind: "starting", naira: 25000, covers: "design_embroidery", tags: ["embroidery"], images: 2, daysAgo: 6 },
  { maker: "threadsbytunde", heading: "Wrapper and blouse set (sewing)", garment: "wrapper", fabric: "circles", palette: "emerald", sellingType: "made_to_order", priceKind: "fixed", naira: 15000, covers: "sewing_labour", images: 1, city: "Lagos", daysAgo: 6.5 },
  { maker: "hausa.heritage", heading: "Embroidered babban riga, emerald", garment: "agbada", fabric: "solid", palette: "emerald", sellingType: "ready_made", priceKind: "fixed", naira: 120000, covers: "complete_garment", tags: ["embroidery"], images: 2, daysAgo: 7 },
  { maker: "gwarimpa.tailors", heading: "School uniform & casual alterations", description: "Hems, waist and sleeve alterations while you wait.", garment: "blouse", fabric: "solid", palette: "sky", sellingType: "made_to_order", priceKind: "starting", naira: 2000, covers: "sewing_labour", images: 1, daysAgo: 7.4 },
  { maker: "fatima.threads", heading: "Embroidered hijab border", garment: "wrapper", fabric: "solid", palette: "blush", sellingType: "made_to_order", priceKind: "fixed", naira: 6000, covers: "design_embroidery", tags: ["embroidery"], images: 1, daysAgo: 8 },
  { maker: "adire.house", heading: "Adire kaftan — ready to wear, L", garment: "kaftan", fabric: "adire", palette: "indigo", sellingType: "ready_made", priceKind: "fixed", naira: 30000, covers: "complete_garment", images: 2, daysAgo: 8.5 },
  { maker: "obi.tailoring", heading: "Rust two-piece agbada (design by Zainab Couture)", garment: "agbada", fabric: "chevron", palette: "rust", sellingType: "made_to_order", priceKind: "quote", covers: "sewing_labour", creditHandle: "zainab.couture", images: 1, daysAgo: 9 },
  { maker: "nneka.designs", heading: "Black and gold aso-ebi gown", description: "Group orders welcome; quote depends on headcount.", garment: "gown", fabric: "diamonds", palette: "black", sellingType: "made_to_order", priceKind: "quote", covers: "complete_garment", images: 2, daysAgo: 9.5 },
  { maker: "amaka.stitches", heading: "Ivory wedding kaftan", garment: "kaftan", fabric: "solid", palette: "ivory", sellingType: "made_to_order", priceKind: "starting", naira: 55000, covers: "complete_garment", tags: ["embroidery"], images: 2, daysAgo: 10 },
  { maker: "patternlab.ng", heading: "Senator trousers pattern", garment: "pattern", fabric: "stripes", palette: "indigo", priceKind: "fixed", naira: 3000, covers: "pattern", tags: ["sewing_patterns"], images: 1, daysAgo: 11 },
  { maker: "eko.readywear", heading: "Coral ankara blouse — size 14", garment: "blouse", fabric: "circles", palette: "coral", sellingType: "ready_made", priceKind: "fixed", naira: 15000, covers: "complete_garment", images: 1, daysAgo: 12 },
  { maker: "zainab.couture", heading: "Teal diamond-print maxi", garment: "gown", fabric: "diamonds", palette: "teal", sellingType: "made_to_order", priceKind: "starting", naira: 48000, covers: "complete_garment", images: 2, daysAgo: 13 },
  { maker: "kemi.embroidery", heading: "Monogram embroidery for gifts", garment: "hoop", fabric: "solid", palette: "wine", sellingType: "made_to_order", priceKind: "fixed", naira: 5000, covers: "design_embroidery", tags: ["embroidery"], images: 1, daysAgo: 14 },
  { maker: "threadsbytunde", heading: "Slim-fit kaftan, sewing only", garment: "kaftan", fabric: "stripes", palette: "black", sellingType: "made_to_order", priceKind: "fixed", naira: 14000, covers: "sewing_labour", images: 1, daysAgo: 15 },
  { maker: "gwarimpa.tailors", heading: "Senator set in your fabric", garment: "senator", fabric: "solid", palette: "wine", sellingType: "made_to_order", priceKind: "starting", naira: 16000, covers: "sewing_labour", images: 1, daysAgo: 16 },
  { maker: "fatima.threads", heading: "Embroidered kaftan, plum and gold", garment: "kaftan", fabric: "solid", palette: "plum", sellingType: "ready_made", priceKind: "fixed", naira: 42000, covers: "complete_garment", tags: ["embroidery"], images: 2, daysAgo: 17 },
  { maker: "adire.house", heading: "Adire fabric — custom dye, 6 yards", garment: "wrapper", fabric: "adire", palette: "sky", sellingType: "made_to_order", priceKind: "starting", naira: 24000, covers: "design_embroidery", images: 1, daysAgo: 18 },
  { maker: "hausa.heritage", heading: "Kano-style cap and kaftan set", garment: "kaftan", fabric: "diamonds", palette: "rust", sellingType: "made_to_order", priceKind: "quote", covers: "complete_garment", images: 1, daysAgo: 19 },
  { maker: "nneka.designs", heading: "Blush wrapper set", creditName: "Mama Ijeoma (Onitsha)", garment: "wrapper", fabric: "chevron", palette: "blush", sellingType: "made_to_order", priceKind: "starting", naira: 20000, covers: "complete_garment", images: 1, daysAgo: 20 },
  { maker: "obi.tailoring", heading: "Teal native for boys (ages 4–12)", garment: "senator", fabric: "diamonds", palette: "teal", sellingType: "made_to_order", priceKind: "starting", naira: 12000, covers: "complete_garment", images: 1, daysAgo: 21 },
  { maker: "amaka.stitches", heading: "Wine kaftan with chest embroidery", garment: "kaftan", fabric: "solid", palette: "wine", sellingType: "made_to_order", priceKind: "starting", naira: 42000, covers: "complete_garment", tags: ["embroidery"], images: 2, daysAgo: 22 },
  { maker: "eko.readywear", heading: "Emerald stripe gown — size 8", garment: "gown", fabric: "stripes", palette: "emerald", sellingType: "ready_made", priceKind: "fixed", naira: 26000, covers: "complete_garment", images: 1, daysAgo: 23 },
  { maker: "patternlab.ng", heading: "Agbada pattern — full set", garment: "pattern", fabric: "diamonds", palette: "ivory", priceKind: "fixed", naira: 7000, covers: "pattern", tags: ["sewing_patterns", "embroidery"], images: 1, daysAgo: 24 },
  { maker: "zainab.couture", heading: "Royal peplum two-piece", garment: "blouse", fabric: "circles", palette: "royal", sellingType: "made_to_order", priceKind: "starting", naira: 35000, covers: "complete_garment", images: 1, daysAgo: 26 },
  { maker: "kemi.embroidery", heading: "Bridal veil edge embroidery", garment: "wrapper", fabric: "solid", palette: "ivory", sellingType: "made_to_order", priceKind: "quote", covers: "design_embroidery", tags: ["embroidery"], images: 1, daysAgo: 28 },
  { maker: "gwarimpa.tailors", heading: "Coral ankara kaftan for women", garment: "kaftan", fabric: "circles", palette: "coral", sellingType: "made_to_order", priceKind: "fixed", naira: 20000, covers: "complete_garment", images: 1, daysAgo: 30 },

  // Drafts (never public)
  { maker: "amaka.stitches", heading: "Draft: green brocade kaftan", garment: "kaftan", fabric: "diamonds", palette: "emerald", priceKind: "starting", naira: 40000, covers: "complete_garment", images: 1, daysAgo: 0, state: "draft" },
  { maker: "eko.readywear", heading: "Draft: denim shirt-dress", garment: "gown", fabric: "stripes", palette: "sky", priceKind: "fixed", naira: 18000, covers: "complete_garment", images: 0, daysAgo: 0, state: "draft_failed_upload" },
];

export const SUGGESTIONS: { listing: string; body: string; state: "approved" | "pending" | "rejected" }[] = [
  { listing: "Royal blue kaftan with gold cuffs", body: "Try gold embroidery on the cuffs.", state: "approved" },
  { listing: "Royal blue kaftan with gold cuffs", body: "Would love this in emerald for a wedding.", state: "approved" },
  { listing: "Royal blue kaftan with gold cuffs", body: "Could the sleeves be a bit shorter?", state: "pending" },
  { listing: "Wine chevron occasion gown", body: "A matching gele would complete this!", state: "approved" },
  { listing: "Wine chevron occasion gown", body: "Add a slit at the back for movement.", state: "pending" },
  { listing: "Hand-dyed adire maxi dress", body: "Please do a version with long sleeves.", state: "approved" },
  { listing: "Ivory agbada, three-piece", body: "Contrast embroidery in navy would look sharp.", state: "pending" },
  { listing: "Teal ankara kaftan for him", body: "spam spam spam", state: "rejected" },
];

export function artFor(l: SeedListing, index: number, view: 0 | 1 | 2): ArtSpec {
  const p = P[l.palette];
  return {
    garment: l.garment,
    fabric: l.fabric,
    ...p,
    backdrop: BACKDROPS[index % BACKDROPS.length],
    seed: index * 31 + view * 7 + 1,
    view,
  };
}

/** Which listings demonstrate moderation in the seeded data. */
export const REPORT_DEMO = {
  fourReports: "Teal native for boys (ages 4–12)", // one more distinct report hides it
  hiddenForReview: "Coral ankara kaftan for women", // 5 reports → hidden + open case
  removed: "Rust two-piece agbada (design by Zainab Couture)", // reviewed and removed
};
