import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../db/client";
import { accounts, makerContacts, makerProfiles, mediaAssets } from "../db/schema";
import { AppError, invalid, notFound } from "../errors";
import { instagramHandle, normalizeCity, normalizePhone, tidyCity } from "../lib/text";
import type { Ctx } from "../ports";
import { MEDIA_PUBLIC_BUCKET } from "../env";
import type { PublicContactOption, PublicMakerProfile } from "@/lib/types";
import { queryFeed } from "./catalog/public";

export interface Actor {
  accountId: string;
  role: "maker" | "moderator";
  phoneVerified: boolean;
  makerId: string | null;
  makerHandle: string | null;
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

/**
 * Makes sure a signed-in Supabase user has an account row (created on first
 * sign-in, after email + password). Keeps the stored email in step with Auth.
 */
export async function ensureAccount(db: Tx, authUserId: string, email: string | null): Promise<string> {
  const rows = await db
    .insert(accounts)
    .values({ authUserId, email })
    .onConflictDoUpdate({ target: accounts.authUserId, set: { email, updatedAt: new Date() } })
    .returning({ id: accounts.id });
  return rows[0].id;
}

/** Tier 1 verification: Supabase confirmed the SMS code, so record the phone privately. */
export async function recordVerifiedPhone(db: Tx, accountId: string, phone: string) {
  try {
    await db
      .update(accounts)
      .set({ verifiedPhone: phone, phoneVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(accounts.id, accountId));
  } catch (e) {
    if (isUniqueViolation(e, "accounts_verified_phone_key")) {
      throw invalid({ phone: "That number is already verified on another account." });
    }
    throw e;
  }
}

export async function getActorByAuthUser(db: Tx, authUserId: string): Promise<Actor | null> {
  const rows = await db
    .select({
      accountId: accounts.id,
      role: accounts.role,
      phoneVerifiedAt: accounts.phoneVerifiedAt,
      makerId: makerProfiles.id,
      makerHandle: makerProfiles.handle,
    })
    .from(accounts)
    .leftJoin(makerProfiles, eq(makerProfiles.accountId, accounts.id))
    .where(eq(accounts.authUserId, authUserId))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return {
    accountId: r.accountId,
    role: r.role,
    phoneVerified: r.phoneVerifiedAt != null,
    makerId: r.makerId,
    makerHandle: r.makerHandle,
  };
}

export function requireMaker(actor: Actor | null): asserts actor is Actor & { makerId: string } {
  if (!actor) throw new AppError("unauthenticated", "Please sign in as a maker.");
  if (!actor.makerId) throw new AppError("forbidden", "Complete your maker profile first.");
}

export function requireModerator(actor: Actor | null): asserts actor is Actor {
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
  if (actor.role !== "moderator") throw new AppError("forbidden", "Staff only.");
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export const profileInput = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.]{3,30}$/, "3–30 characters: letters, numbers, dot or underscore"),
  displayName: z.string().trim().min(2, "At least 2 characters").max(60),
  city: z.string().trim().min(2, "Enter a city").max(60),
  specialties: z
    .array(z.enum(["tailor", "designer", "embroiderer", "pattern_maker", "other"]))
    .min(1, "Choose at least one type of work")
    .max(5),
});

export async function upsertProfile(ctx: Ctx, actor: Actor | null, raw: unknown) {
  if (!actor) throw new AppError("unauthenticated", "Please sign in.");
  const input = profileInput.parse(raw);
  const values = {
    handle: input.handle,
    displayName: input.displayName,
    cityDisplay: tidyCity(input.city),
    cityNorm: normalizeCity(input.city),
    specialties: [...new Set(input.specialties)],
    updatedAt: new Date(),
  };
  try {
    const rows = await ctx.db
      .insert(makerProfiles)
      .values({ accountId: actor.accountId, ...values })
      .onConflictDoUpdate({ target: makerProfiles.accountId, set: values })
      .returning();
    ctx.publicChanged("soon"); // name / city show on feed cards
    return rows[0];
  } catch (e) {
    if (isUniqueViolation(e, "maker_profiles_handle_key")) throw invalid({ handle: "That handle is taken." });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Public contact methods (separate from the private verified phone)
// ---------------------------------------------------------------------------

const contactsInput = z.object({
  whatsapp: z.string().trim().max(30).nullish(),
  phone: z.string().trim().max(30).nullish(),
  instagram: z.string().trim().max(100).nullish(),
  otherLinks: z.array(z.url({ protocol: /^https?$/ }).max(200)).max(5).default([]),
});

export async function setContacts(ctx: Ctx, actor: Actor | null, raw: unknown) {
  requireMaker(actor);
  const input = contactsInput.parse(raw);
  const errors: Record<string, string> = {};
  const rows: { kind: "whatsapp" | "phone" | "instagram" | "other_link"; value: string; sortOrder: number }[] = [];

  if (input.whatsapp) {
    const v = normalizePhone(input.whatsapp);
    if (!v) errors.whatsapp = "Enter a valid WhatsApp number, e.g. 0803 000 0000";
    else rows.push({ kind: "whatsapp", value: v, sortOrder: 0 });
  }
  if (input.phone) {
    const v = normalizePhone(input.phone);
    if (!v) errors.phone = "Enter a valid phone number";
    else rows.push({ kind: "phone", value: v, sortOrder: 1 });
  }
  if (input.instagram) {
    const v = instagramHandle(input.instagram);
    if (!v) errors.instagram = "Enter an Instagram handle like @yourbrand";
    else rows.push({ kind: "instagram", value: v, sortOrder: 2 });
  }
  input.otherLinks.forEach((url, i) => rows.push({ kind: "other_link", value: url, sortOrder: 10 + i }));
  if (Object.keys(errors).length) throw invalid(errors);

  await ctx.db.transaction(async (tx) => {
    await tx.delete(makerContacts).where(eq(makerContacts.makerId, actor.makerId));
    if (rows.length) await tx.insert(makerContacts).values(rows.map((r) => ({ ...r, makerId: actor.makerId })));
  });
  return getContacts(ctx.db, actor.makerId);
}

export async function getContacts(db: Tx, makerId: string) {
  return db
    .select({ kind: makerContacts.kind, value: makerContacts.value })
    .from(makerContacts)
    .where(eq(makerContacts.makerId, makerId))
    .orderBy(asc(makerContacts.sortOrder));
}

/** Publishing needs WhatsApp, phone or Instagram (other links don't count). */
export async function hasPublicContact(db: Tx, makerId: string): Promise<boolean> {
  const rows = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from maker_contacts
    where maker_id = ${makerId} and kind in ('whatsapp', 'phone', 'instagram')`);
  return Number(rows[0]?.n ?? 0) > 0;
}

export function contactHref(kind: "whatsapp" | "phone" | "instagram", value: string, text?: string): string {
  switch (kind) {
    case "whatsapp": {
      const digits = value.replace(/\D/g, "");
      return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
    }
    case "phone":
      return `tel:${value}`;
    case "instagram":
      return `https://instagram.com/${encodeURIComponent(value)}`;
  }
}

const CONTACT_LABEL = { whatsapp: "WhatsApp", phone: "Call", instagram: "Instagram" } as const;

export function publicContactOptions(
  contacts: { kind: string; value: string }[],
  whatsappText?: string,
): PublicContactOption[] {
  return contacts
    .filter((c): c is { kind: "whatsapp" | "phone" | "instagram"; value: string } =>
      c.kind === "whatsapp" || c.kind === "phone" || c.kind === "instagram")
    .map((c) => ({
      kind: c.kind,
      label: CONTACT_LABEL[c.kind],
      href: contactHref(c.kind, c.value, c.kind === "whatsapp" ? whatsappText : undefined),
    }));
}

// ---------------------------------------------------------------------------
// Public profile — authoritative read; never exposes the verified phone.
// ---------------------------------------------------------------------------

export async function getPublicProfile(
  ctx: Ctx,
  handle: string,
  cursor?: string | null,
): Promise<PublicMakerProfile | null> {
  if (!/^[a-z0-9_.]{3,30}$/.test(handle)) return null;
  const rows = await ctx.db.execute<{
    id: string;
    handle: string;
    display_name: string;
    city_display: string;
    specialties: string[];
    phone_verified: boolean;
    logo: { id: string; alt: string | null; w: number | null; h: number | null; v: Record<string, string> } | null;
    banner: { id: string; alt: string | null; w: number | null; h: number | null; v: Record<string, string> } | null;
    post_count: number;
  }>(sql`
    select m.id, m.handle, m.display_name, m.city_display, m.specialties::text[] as specialties,
           (a.phone_verified_at is not null) as phone_verified,
           case when lm.id is null then null
                else json_build_object('id', lm.id, 'alt', lm.alt_text, 'w', lm.width, 'h', lm.height, 'v', lm.variants)
           end as logo,
           case when bm.id is null then null
                else json_build_object('id', bm.id, 'alt', bm.alt_text, 'w', bm.width, 'h', bm.height, 'v', bm.variants)
           end as banner,
           (select count(*)::int from listings l where l.maker_id = m.id and l.status = 'published') as post_count
    from maker_profiles m
    join accounts a on a.id = m.account_id
    left join media_assets lm on lm.id = m.logo_asset_id and lm.state = 'ready'
    left join media_assets bm on bm.id = m.banner_asset_id and bm.state = 'ready'
    where m.handle = ${handle}
    limit 1`);
  const m = rows[0];
  if (!m) return null;

  const contacts = await getContacts(ctx.db, m.id);
  const listings = await queryFeed(ctx.db, ctx.storage, { makerHandle: m.handle, cursor, limit: 24 });
  const image = (i: NonNullable<typeof m.logo>) => ({
    id: i.id,
    alt: i.alt,
    width: i.w,
    height: i.h,
    src: Object.fromEntries(Object.entries(i.v).map(([w, k]) => [w, ctx.storage.publicUrl(MEDIA_PUBLIC_BUCKET(), k)])),
  });
  const logo = m.logo ? image(m.logo) : null;
  const banner = m.banner ? image(m.banner) : null;

  return {
    handle: m.handle,
    displayName: m.display_name,
    city: m.city_display,
    specialties: m.specialties as PublicMakerProfile["specialties"],
    phoneVerified: m.phone_verified,
    logo,
    banner,
    contacts: publicContactOptions(contacts),
    otherLinks: contacts
      .filter((c) => c.kind === "other_link")
      .map((c) => ({ label: safeHost(c.value), href: c.value })),
    postCount: Number(m.post_count),
    listings,
  };
}

function safeHost(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}

/** Maker's own view (includes their private verified phone — only ever sent to themselves). */
export async function getMe(db: Tx, actor: Actor | null, storage?: Ctx["storage"]) {
  if (!actor) return null;
  const rows = await db
    .select({
      role: accounts.role,
      email: accounts.email,
      verifiedPhone: accounts.verifiedPhone,
      phoneVerifiedAt: accounts.phoneVerifiedAt,
      profile: makerProfiles,
    })
    .from(accounts)
    .leftJoin(makerProfiles, eq(makerProfiles.accountId, accounts.id))
    .where(eq(accounts.id, actor.accountId))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  const contacts = r.profile ? await getContacts(db, r.profile.id) : [];
  const readySrc = async (assetId: string | null | undefined): Promise<Record<string, string> | null> => {
    if (!storage || !assetId) return null;
    const [img] = await db
      .select({ variants: mediaAssets.variants })
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.state, "ready")))
      .limit(1);
    if (!img?.variants) return null;
    return Object.fromEntries(Object.entries(img.variants).map(([w, k]) => [w, storage.publicUrl(MEDIA_PUBLIC_BUCKET(), k)]));
  };
  const [logoSrc, bannerSrc] = await Promise.all([readySrc(r.profile?.logoAssetId), readySrc(r.profile?.bannerAssetId)]);
  return {
    role: r.role,
    email: r.email,
    verifiedPhone: r.verifiedPhone,
    phoneVerified: r.phoneVerifiedAt != null,
    /** 0 = email only; 1 = phone verified (needed to go live). */
    tier: r.phoneVerifiedAt != null ? 1 : 0,
    profile: r.profile
      ? {
          handle: r.profile.handle,
          displayName: r.profile.displayName,
          city: r.profile.cityDisplay,
          specialties: r.profile.specialties,
          logoAssetId: r.profile.logoAssetId,
          logoSrc,
          bannerAssetId: r.profile.bannerAssetId,
          bannerSrc,
        }
      : null,
    contacts,
    canPublish: r.phoneVerifiedAt != null && !!r.profile && contacts.some((c) => c.kind !== "other_link"),
  };
}

export async function getMakerIdByHandle(db: Tx, handle: string) {
  const r = await db.select({ id: makerProfiles.id }).from(makerProfiles).where(and(eq(makerProfiles.handle, handle))).limit(1);
  if (!r[0]) throw notFound("Maker not found");
  return r[0].id;
}

export function isUniqueViolation(e: unknown, constraint?: string): boolean {
  const err = (e as { cause?: unknown })?.cause ?? e;
  const pg = err as { code?: string; constraint_name?: string; constraint?: string };
  if (pg?.code !== "23505") return false;
  return !constraint || pg.constraint_name === constraint || pg.constraint === constraint;
}

export function isCheckViolation(e: unknown): string | null {
  const err = (e as { cause?: unknown })?.cause ?? e;
  const pg = err as { code?: string; constraint_name?: string; constraint?: string };
  return pg?.code === "23514" ? (pg.constraint_name ?? pg.constraint ?? "check") : null;
}
