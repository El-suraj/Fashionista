// Public API shapes, shared by server and UI. Anything not listed here is never sent publicly.

export type FeedTab = "all" | "ready_made" | "embroidery" | "sewing_patterns";
export const FEED_TABS: { id: FeedTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ready_made", label: "Ready-made" },
  { id: "embroidery", label: "Embroidery" },
  { id: "sewing_patterns", label: "Sewing Patterns" },
];

export type PriceKind = "fixed" | "starting" | "quote";
export type PriceCovers = "complete_garment" | "sewing_labour" | "design_embroidery" | "pattern";
export type SellingType = "ready_made" | "made_to_order";
export type ListingTag = "embroidery" | "sewing_patterns";
export type Specialty = "tailor" | "designer" | "embroiderer" | "pattern_maker" | "other";

export interface PublicImage {
  id: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  /** width → URL, e.g. { "320": "...", "640": "...", "1080": "..." } */
  src: Record<string, string>;
}

/** A post's video (at most one). Shown as a carousel slide, loaded only when tapped. */
export interface PublicVideo {
  id: string;
  /** 720p H.264 MP4. */
  src: string;
  /** WebP still from the start of the video. */
  poster: string;
  width: number | null;
  height: number | null;
  durationSeconds: number;
  /** Where it sits among the photos: 0 = before the first photo. */
  position: number;
}

export interface PublicPrice {
  kind: PriceKind;
  amountMinor: number | null;
  currency: string;
  covers: PriceCovers;
}

export interface PublicMakerSummary {
  handle: string;
  displayName: string;
  city: string;
  logo: PublicImage | null;
}

export interface PublicListing {
  id: string;
  slug: string;
  heading: string | null;
  description: string | null;
  sellingType: SellingType | null;
  price: PublicPrice;
  city: string;
  tags: ListingTag[];
  likeCount: number;
  publishedAt: string;
  maker: PublicMakerSummary;
  images: PublicImage[];
  video: PublicVideo | null;
  design: { title: string; creditName: string; creditHandle: string | null } | null;
}

/** A maker in the "makers" row / rail: someone with live posts. */
export interface PublicMakerCard extends PublicMakerSummary {
  specialties: Specialty[];
  postCount: number;
  /** Cover photo: their newest post's first image. */
  cover: PublicImage | null;
}

/** How many live posts each city / category has, for the explore tiles. */
export interface DiscoveryCounts {
  cities: { city: string; count: number }[];
  tabs: Record<FeedTab, number>;
}

export interface FeedPage {
  items: PublicListing[];
  nextCursor: string | null;
}

export interface PublicContactOption {
  kind: "whatsapp" | "phone" | "instagram";
  label: string;
  href: string;
}

export interface InquiryOptions {
  listingId: string;
  /** "Ask if available" for ready-made, otherwise "Enquire about this look". */
  primaryLabel: string;
  options: PublicContactOption[];
  /** Fallback when WhatsApp can't open: paste this anywhere. */
  copyText: string;
  listingUrl: string;
}

export interface PublicMakerProfile {
  handle: string;
  displayName: string;
  city: string;
  specialties: Specialty[];
  phoneVerified: boolean;
  logo: PublicImage | null;
  /** Wide photo across the top of the page. Without one, the page uses the logo. */
  banner: PublicImage | null;
  contacts: PublicContactOption[];
  otherLinks: { label: string; href: string }[];
  postCount: number;
  listings: FeedPage;
}

export interface PublicSuggestion {
  id: string;
  body: string;
  author: "Guest";
  createdAt: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string>; retryAfterSeconds?: number };
}
