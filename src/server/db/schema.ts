// Drizzle mirror of db/migrations/*.sql — the SQL files are the source of truth
// for constraints, partial indexes and RLS. This file gives typed queries.
import {
  pgTable, pgEnum, uuid, text, timestamp, integer, bigint, char, jsonb, primaryKey,
} from "drizzle-orm/pg-core";

export const accountRole = pgEnum("account_role", ["maker", "moderator"]);
export const specialty = pgEnum("specialty", ["tailor", "designer", "embroiderer", "pattern_maker", "other"]);
export const contactKind = pgEnum("contact_kind", ["whatsapp", "phone", "instagram", "other_link"]);
export const listingStatus = pgEnum("listing_status", ["draft", "published", "hidden_for_review", "removed"]);
export const sellingType = pgEnum("selling_type", ["ready_made", "made_to_order"]);
export const priceKind = pgEnum("price_kind", ["fixed", "starting", "quote"]);
export const priceCovers = pgEnum("price_covers", ["complete_garment", "sewing_labour", "design_embroidery", "pattern"]);
export const listingTag = pgEnum("listing_tag", ["embroidery", "sewing_patterns"]);
export const mediaPurpose = pgEnum("media_purpose", ["listing", "logo", "banner"]);
export const mediaKind = pgEnum("media_kind", ["image", "video"]);
export const mediaState = pgEnum("media_state", ["pending", "processing", "ready", "failed"]);
export const suggestionState = pgEnum("suggestion_state", ["pending", "approved", "rejected", "hidden"]);
export const reportReason = pgEnum("report_reason", ["spam", "offensive", "not_original", "misleading", "other"]);
export const caseState = pgEnum("case_state", ["open", "restored", "removed"]);
export const noticeKind = pgEnum("notice_kind", ["listing_hidden", "listing_restored", "listing_removed"]);
export const jobState = pgEnum("job_state", ["queued", "running", "done", "failed"]);

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  authUserId: uuid("auth_user_id").notNull().unique(),
  role: accountRole("role").notNull().default("maker"),
  email: text("email"),
  verifiedPhone: text("verified_phone"),
  phoneVerifiedAt: ts("phone_verified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** A pending Tier 1 code: the provider's reference, never the code itself. One per account. */
export const phoneVerifications = pgTable("phone_verifications", {
  accountId: uuid("account_id").primaryKey(),
  phone: text("phone").notNull(),
  reference: text("reference").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const makerProfiles = pgTable("maker_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().unique(),
  handle: text("handle").notNull().unique(),
  displayName: text("display_name").notNull(),
  cityDisplay: text("city_display").notNull(),
  cityNorm: text("city_norm").notNull(),
  specialties: specialty("specialties").array().notNull(),
  logoAssetId: uuid("logo_asset_id"),
  bannerAssetId: uuid("banner_asset_id"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const makerContacts = pgTable("maker_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  makerId: uuid("maker_id").notNull(),
  kind: contactKind("kind").notNull(),
  value: text("value").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const designs = pgTable("designs", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdByMakerId: uuid("created_by_maker_id").notNull(),
  title: text("title").notNull(),
  creditedMakerId: uuid("credited_maker_id"),
  creditedName: text("credited_name"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const listings = pgTable("listings", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  makerId: uuid("maker_id").notNull(),
  designId: uuid("design_id"),
  heading: text("heading"),
  description: text("description"),
  sellingType: sellingType("selling_type"),
  priceKind: priceKind("price_kind"),
  amountMinor: bigint("amount_minor", { mode: "number" }),
  currency: char("currency", { length: 3 }).notNull().default("NGN"),
  priceCovers: priceCovers("price_covers"),
  cityDisplay: text("city_display"),
  cityNorm: text("city_norm"),
  status: listingStatus("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  reviewCycle: integer("review_cycle").notNull().default(0),
  reportCount: integer("report_count").notNull().default(0),
  likeCount: integer("like_count").notNull().default(0),
  publishedAt: ts("published_at"),
  hiddenAt: ts("hidden_at"),
  removedAt: ts("removed_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const listingTags = pgTable("listing_tags", {
  listingId: uuid("listing_id").notNull(),
  tag: listingTag("tag").notNull(),
}, (t) => [primaryKey({ columns: [t.listingId, t.tag] })]);

export const mediaAssets = pgTable("media_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  makerId: uuid("maker_id").notNull(),
  listingId: uuid("listing_id"),
  purpose: mediaPurpose("purpose").notNull(),
  kind: mediaKind("kind").notNull().default("image"),
  state: mediaState("state").notNull().default("pending"),
  originalKey: text("original_key").notNull().unique(),
  contentType: text("content_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  width: integer("width"),
  height: integer("height"),
  /** Videos only. */
  durationMs: integer("duration_ms"),
  variants: jsonb("variants").$type<Record<string, string>>(),
  altText: text("alt_text"),
  sortOrder: integer("sort_order").notNull().default(0),
  failureReason: text("failure_reason"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const likes = pgTable("likes", {
  listingId: uuid("listing_id").notNull(),
  guestHash: text("guest_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.listingId, t.guestHash] })]);

export const suggestions = pgTable("suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: uuid("listing_id").notNull(),
  body: text("body").notNull(),
  state: suggestionState("state").notNull().default("approved"),
  guestHash: text("guest_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  decidedAt: ts("decided_at"),
  decidedByAccountId: uuid("decided_by_account_id"),
});

export const suggestionReports = pgTable("suggestion_reports", {
  suggestionId: uuid("suggestion_id").notNull(),
  guestHash: text("guest_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: uuid("listing_id").notNull(),
  reviewCycle: integer("review_cycle").notNull(),
  guestHash: text("guest_hash").notNull(),
  reason: reportReason("reason").notNull(),
  details: text("details"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const moderationCases = pgTable("moderation_cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: uuid("listing_id").notNull(),
  reviewCycle: integer("review_cycle").notNull(),
  state: caseState("state").notNull().default("open"),
  openedAt: ts("opened_at").notNull().defaultNow(),
  resolvedAt: ts("resolved_at"),
  resolvedByAccountId: uuid("resolved_by_account_id"),
  decisionReason: text("decision_reason"),
});

export const makerNotices = pgTable("maker_notices", {
  id: uuid("id").primaryKey().defaultRandom(),
  makerId: uuid("maker_id").notNull(),
  listingId: uuid("listing_id"),
  kind: noticeKind("kind").notNull(),
  message: text("message").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  readAt: ts("read_at"),
});

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorAccountId: uuid("actor_account_id"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: uuid("entity_id"),
  data: jsonb("data"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const jobs = pgTable("jobs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  kind: text("kind").notNull(),
  payload: jsonb("payload").notNull(),
  dedupeKey: text("dedupe_key").notNull().unique(),
  state: jobState("state").notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  runAfter: ts("run_after").notNull().defaultNow(),
  lockedAt: ts("locked_at"),
  lastError: text("last_error"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export type Listing = typeof listings.$inferSelect;
export type MakerProfile = typeof makerProfiles.$inferSelect;
export type MediaAsset = typeof mediaAssets.$inferSelect;
