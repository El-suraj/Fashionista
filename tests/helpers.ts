import { sql } from "drizzle-orm";
import sharp from "sharp";
import { createDb, type DB } from "@/server/db/client";
import { accounts, makerContacts, makerProfiles } from "@/server/db/schema";
import type { Ctx, Storage } from "@/server/ports";
import { normalizeCity } from "@/server/lib/text";
import { getActorByAuthUser, type Actor } from "@/server/modules/makers";
import { createDraft, publishListing } from "@/server/modules/catalog/maker";
import { completeUpload, reserveUpload } from "@/server/modules/media";
import { drain } from "@/server/worker-core";
import { migrate } from "../scripts/migrate";

// ---------------------------------------------------------------------------
// In-memory storage double
// ---------------------------------------------------------------------------
export class MemoryStorage implements Storage {
  objects = new Map<string, { body: Buffer; type: string }>();
  uploads = 0;
  async createSignedUpload(bucket: string, key: string) {
    return { signedUrl: `https://storage.test/upload/${bucket}/${key}?token=t`, token: "t" };
  }
  async stat(bucket: string, key: string) {
    const o = this.objects.get(`${bucket}/${key}`);
    return o ? { size: o.body.length, contentType: o.type } : null;
  }
  async download(bucket: string, key: string) {
    const o = this.objects.get(`${bucket}/${key}`);
    if (!o) throw new Error(`missing ${bucket}/${key}`);
    return o.body;
  }
  async upload(bucket: string, key: string, body: Buffer, type: string) {
    this.uploads++;
    this.objects.set(`${bucket}/${key}`, { body, type });
  }
  async remove(bucket: string, keys: string[]) {
    for (const k of keys) this.objects.delete(`${bucket}/${k}`);
  }
  publicUrl(bucket: string, key: string) {
    return `https://cdn.test/${bucket}/${key}`;
  }
  /** Simulate the browser PUT to the signed URL. */
  put(bucket: string, key: string, body: Buffer, type = "image/jpeg") {
    this.objects.set(`${bucket}/${key}`, { body, type });
  }
  keysWithPrefix(prefix: string) {
    return [...this.objects.keys()].filter((k) => k.startsWith(prefix));
  }
}

// ---------------------------------------------------------------------------
// DB lifecycle
// ---------------------------------------------------------------------------
let shared: { db: DB; end: () => Promise<void> } | undefined;
let migrated = false;

export async function testCtx(): Promise<Ctx & { storage: MemoryStorage; publicChanges: number }> {
  const url = process.env.TEST_DATABASE_URL!;
  if (!migrated) {
    await migrate(url, () => {});
    migrated = true;
  }
  if (!shared) {
    const { db, sql: client } = createDb(url, { max: Number(process.env.TEST_DB_POOL_MAX ?? 5) });
    shared = { db, end: () => client.end({ timeout: 5 }) };
  }
  const ctx = {
    db: shared.db,
    storage: new MemoryStorage(),
    siteUrl: "https://fashionista.test",
    guestSecret: "test-secret-test-secret-test-secret-123",
    publicChanges: 0,
    publicChanged() {
      ctx.publicChanges++;
    },
  };
  return ctx;
}

export async function closeDb() {
  await shared?.end();
  shared = undefined;
}

export async function wipe(db: DB) {
  await db.execute(sql`truncate audit_events, maker_notices, moderation_cases, reports, suggestion_reports, suggestions, likes, listing_tags,
    media_assets, listings, designs, maker_contacts, maker_profiles, accounts, jobs, rate_limits restart identity cascade`);
}

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------
let seq = 0;

export async function makeMaker(
  ctx: Ctx,
  opts: { city?: string; contact?: boolean; phoneVerified?: boolean; handle?: string; role?: "maker" | "moderator"; profile?: boolean } = {},
): Promise<Actor & { makerId: string }> {
  seq++;
  const authUserId = crypto.randomUUID();
  const [acc] = await ctx.db
    .insert(accounts)
    .values({
      authUserId,
      role: opts.role ?? "maker",
      verifiedPhone: opts.phoneVerified === false ? null : `+23480300${String(seq).padStart(5, "0")}`,
      phoneVerifiedAt: opts.phoneVerified === false ? null : new Date(),
    })
    .returning();
  if (opts.profile !== false) {
    const city = opts.city ?? "Abuja";
    const [p] = await ctx.db
      .insert(makerProfiles)
      .values({
        accountId: acc.id,
        handle: opts.handle ?? `maker_${seq}_${Math.random().toString(36).slice(2, 6)}`,
        displayName: `Maker ${seq}`,
        cityDisplay: city,
        cityNorm: normalizeCity(city),
        specialties: ["tailor"],
      })
      .returning();
    if (opts.contact !== false) {
      await ctx.db.insert(makerContacts).values({ makerId: p.id, kind: "whatsapp", value: "+2348030000001" });
    }
  }
  return (await getActorByAuthUser(ctx.db, authUserId)) as Actor & { makerId: string };
}

export async function makeModerator(ctx: Ctx) {
  return makeMaker(ctx, { role: "moderator", profile: false });
}

export async function jpeg(width = 800, height = 1000, color = "#7a1f3d"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
}

/** Reserve → browser PUT → complete → worker. Returns the asset id. */
export async function addReadyPhoto(ctx: Ctx & { storage: MemoryStorage }, actor: Actor, listingId: string, body?: Buffer) {
  const buf = body ?? (await jpeg());
  const r = await reserveUpload(ctx, actor, { purpose: "listing", listingId, contentType: "image/jpeg", byteSize: buf.length });
  ctx.storage.put(r.bucket, r.path, buf);
  await completeUpload(ctx, actor, r.assetId);
  await drain(ctx);
  return r.assetId;
}

export const completeFields = {
  heading: "Royal blue kaftan",
  priceKind: "fixed" as const,
  amountMinor: 4_500_000,
  priceCovers: "complete_garment" as const,
  city: "Abuja",
};

/** A published listing with one ready photo. */
export async function publishedListing(
  ctx: Ctx & { storage: MemoryStorage },
  actor: Actor,
  fields: Record<string, unknown> = {},
) {
  const draft = await createDraft(ctx, actor, { ...completeFields, ...fields });
  await addReadyPhoto(ctx, actor, draft.id);
  return publishListing(ctx, actor, draft.id);
}
