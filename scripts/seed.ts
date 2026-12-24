// Seed the database with realistic demo makers, listings, photos, suggestions,
// likes and moderation states. Publishes through the real publish rules.
//   pnpm db:seed            (refuses if listings exist)
//   pnpm db:seed --reset    (wipes all app data first — dev projects only)
import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import sharp from "sharp";
import { scriptCtx, need } from "@/server/script-context";
import { migrate } from "./migrate";
import { MEDIA_ORIGINALS_BUCKET } from "@/server/env";
import { accounts, designs, listingTags, listings, makerContacts, makerProfiles, mediaAssets, suggestions } from "@/server/db/schema";
import { normalizeCity, shortCode, normalizePhone } from "@/server/lib/text";
import { enqueue } from "@/server/modules/jobs";
import { PROCESS_JOB } from "@/server/modules/media";
import { getActorByAuthUser } from "@/server/modules/makers";
import { publishListing } from "@/server/modules/catalog/maker";
import { reportListing, resolveCase, HIDE_THRESHOLD } from "@/server/modules/moderation";
import { drain } from "@/server/worker-core";
import { renderArt } from "./seed/art";
import { fetchPhoto, photoAlt, PHOTOS } from "./seed/photos";
import { loadSeedUsers, upsertSeedUser } from "./seed/users";
import { artFor, LISTINGS, MAKERS, MODERATOR_EMAIL, MODERATOR_PHONE_N, REPORT_DEMO, seedEmail, seedPhone, SUGGESTIONS } from "./seed/data";

const APP_TABLES = [
  "audit_events", "maker_notices", "moderation_cases", "reports", "suggestions", "likes", "listing_tags",
  "media_assets", "listings", "designs", "maker_contacts", "maker_profiles", "accounts", "jobs", "rate_limits",
];

const log = (m: string) => console.log(`[seed] ${m}`);

async function main() {
  const reset = process.argv.includes("--reset");
  await migrate(process.env.DATABASE_URL_DIRECT ?? need("DATABASE_URL"), log);
  const { ctx, close } = scriptCtx({ direct: true, max: 6 });
  const admin = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });

  try {
    const [{ n }] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from listings`);
    if (Number(n) > 0 && !reset) {
      log(`database already has ${n} listings. Re-run with --reset to wipe and reseed (dev only).`);
      return;
    }
    if (reset) {
      await ctx.db.execute(sql.raw(`truncate ${APP_TABLES.join(", ")} restart identity cascade`));
      log("wiped app tables");
    }

    // ---- Auth users: email + password sign-in, phone already verified (Tier 1) ----------
    const users = await loadSeedUsers(admin);
    const authUserFor = (phone: string, email: string) => upsertSeedUser(admin, users, phone, email);

    // ---- Moderator ---------------------------------------------------------------------
    const modPhone = seedPhone(MODERATOR_PHONE_N);
    const modAuth = await authUserFor(modPhone, MODERATOR_EMAIL);
    await ctx.db.insert(accounts).values({ authUserId: modAuth, role: "moderator", email: MODERATOR_EMAIL, verifiedPhone: modPhone, phoneVerifiedAt: new Date() });
    const moderator = (await getActorByAuthUser(ctx.db, modAuth))!;
    log(`moderator ready (${modPhone})`);

    // ---- Makers, logos, contacts -------------------------------------------------------
    const makerIds = new Map<string, string>();
    const makerAuth = new Map<string, string>();
    for (const m of MAKERS) {
      const phone = seedPhone(m.n);
      const authId = await authUserFor(phone, seedEmail(m.handle));
      makerAuth.set(m.handle, authId);
      const [acc] = await ctx.db
        .insert(accounts)
        .values({ authUserId: authId, email: seedEmail(m.handle), verifiedPhone: phone, phoneVerifiedAt: new Date() })
        .returning();
      const [prof] = await ctx.db
        .insert(makerProfiles)
        .values({
          accountId: acc.id,
          handle: m.handle,
          displayName: m.displayName,
          cityDisplay: m.city,
          cityNorm: normalizeCity(m.city),
          specialties: m.specialties,
        })
        .returning();
      makerIds.set(m.handle, prof.id);

      const contacts: (typeof makerContacts.$inferInsert)[] = [];
      if (m.contacts.whatsapp) contacts.push({ makerId: prof.id, kind: "whatsapp", value: normalizePhone(m.contacts.whatsapp)!, sortOrder: 0 });
      if (m.contacts.phone) contacts.push({ makerId: prof.id, kind: "phone", value: normalizePhone(m.contacts.phone)!, sortOrder: 1 });
      if (m.contacts.instagram) contacts.push({ makerId: prof.id, kind: "instagram", value: m.contacts.instagram, sortOrder: 2 });
      (m.contacts.otherLinks ?? []).forEach((u, i) => contacts.push({ makerId: prof.id, kind: "other_link", value: u, sortOrder: 10 + i }));
      if (contacts.length) await ctx.db.insert(makerContacts).values(contacts);

      // Logo: monogram on brand colour, processed by the real worker path.
      const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="${m.logo.bg}"/>
        <text x="320" y="390" text-anchor="middle" font-family="Georgia, serif" font-size="220" fill="${m.logo.fg}">${m.logo.initials}</text></svg>`;
      await addAsset(prof.id, null, "logo", await sharp(Buffer.from(logoSvg)).png().toBuffer(), "image/png", `${m.displayName} logo`, 0);
    }
    log(`${MAKERS.length} makers created`);

    async function addAsset(makerId: string, listingId: string | null, purpose: "listing" | "logo", body: Buffer, type: string, alt: string | null, sort: number) {
      const id = crypto.randomUUID();
      const key = `${makerId}/${id}/original`;
      await ctx.storage.upload(MEDIA_ORIGINALS_BUCKET(), key, body, type);
      await ctx.db.insert(mediaAssets).values({
        id, makerId, listingId, purpose, kind: "image", state: "processing", originalKey: key,
        contentType: type, byteSize: body.length, altText: alt, sortOrder: sort,
      });
      await enqueue(ctx.db, PROCESS_JOB, { assetId: id }, `${PROCESS_JOB}:${id}`);
      return id;
    }

    // ---- Listings (as drafts first) + photos ---------------------------------------------
    const listingIds = new Map<string, string>();
    let i = 0;
    for (const l of LISTINGS) {
      const makerId = makerIds.get(l.maker)!;
      const city = l.city ?? MAKERS.find((m) => m.handle === l.maker)!.city;
      let designId: string | null = null;
      if (l.creditHandle || l.creditName) {
        const [d] = await ctx.db
          .insert(designs)
          .values({
            createdByMakerId: makerId,
            title: l.heading.replace(/\s*\(.*\)$/, ""),
            creditedMakerId: l.creditHandle ? makerIds.get(l.creditHandle)! : null,
            creditedName: l.creditName ?? null,
          })
          .returning();
        designId = d.id;
      }
      const [row] = await ctx.db
        .insert(listings)
        .values({
          slug: shortCode(),
          makerId,
          designId,
          heading: l.heading,
          description: l.description ?? null,
          sellingType: l.sellingType ?? null,
          priceKind: l.priceKind,
          amountMinor: l.priceKind === "quote" ? null : (l.naira ?? 0) * 100,
          priceCovers: l.covers,
          cityDisplay: city,
          cityNorm: normalizeCity(city),
          status: "draft",
        })
        .returning();
      listingIds.set(l.heading, row.id);
      if (l.tags?.length) await ctx.db.insert(listingTags).values(l.tags.map((tag) => ({ listingId: row.id, tag })));

      // Real photos (Unsplash, see seed/photos.ts); the drawn art is the offline fallback.
      // SEED_PHOTOS=off skips the downloads (browser tests seed offline and faster).
      const wanted = process.env.SEED_PHOTOS === "off" ? [] : (PHOTOS[l.heading] ?? []);
      const photos = await Promise.all(wanted.map(fetchPhoto)).catch((e: Error) => {
        log(`photo download failed for "${l.heading}", using drawn art (${e.message})`);
        return null;
      });
      const bodies = photos?.length ? photos : await Promise.all(Array.from({ length: l.images }, (_, v) => renderArt(artFor(l, i, v as 0 | 1 | 2))));
      for (const [v, body] of bodies.entries()) {
        await addAsset(makerId, row.id, "listing", body, "image/jpeg", photoAlt(l.heading, l.alt, v), v);
      }
      if (l.state === "draft_failed_upload") {
        // An upload that never completed: the draft survives untouched.
        await ctx.db.insert(mediaAssets).values({
          makerId, listingId: row.id, purpose: "listing", state: "failed", originalKey: `${makerId}/${crypto.randomUUID()}/original`,
          contentType: "image/jpeg", byteSize: 1, failureReason: "Upload interrupted. Retry or choose the photo again.",
        });
      }
      i++;
      if (i % 10 === 0) log(`${i}/${LISTINGS.length} listings drafted`);
    }

    // ---- Real worker processing ---------------------------------------------------------
    log("processing photos with the image worker…");
    const processed = await drain(ctx, { log: () => {} });
    log(`${processed} photos processed`);

    // ---- Publish through the real rules, then spread publish times ------------------------
    for (const l of LISTINGS) {
      if (l.state) continue;
      const actor = (await getActorByAuthUser(ctx.db, makerAuth.get(l.maker)!))!;
      const id = listingIds.get(l.heading)!;
      await publishListing(ctx, actor, id);
      await ctx.db.execute(sql`
        update listings set published_at = now() - make_interval(secs => ${Math.round(l.daysAgo * 86400)})
        where id = ${id}`);
    }
    log(`${LISTINGS.filter((l) => !l.state).length} listings published`);

    // ---- Likes (fake browsers) ------------------------------------------------------------
    let likeTotal = 0;
    let k = 0;
    for (const l of LISTINGS) {
      if (l.state) continue;
      const id = listingIds.get(l.heading)!;
      const count = Math.max(0, Math.round(60 / (1 + l.daysAgo / 3)) - (k++ % 7) * 3);
      if (count === 0) continue;
      await ctx.db.execute(sql`
        insert into likes (listing_id, guest_hash)
        select ${id}, 'seed-' || ${id} || '-' || g from generate_series(1, ${count}) g`);
      await ctx.db.execute(sql`update listings set like_count = ${count} where id = ${id}`);
      likeTotal += count;
    }
    log(`${likeTotal} likes`);

    // ---- Suggestions ------------------------------------------------------------------------
    for (const s of SUGGESTIONS) {
      await ctx.db.insert(suggestions).values({
        listingId: listingIds.get(s.listing)!,
        body: s.body,
        state: s.state,
        guestHash: `seed-guest-${crypto.randomUUID()}`,
        decidedAt: s.state === "pending" ? null : new Date(),
      });
    }
    log(`${SUGGESTIONS.length} suggestions (approved/pending/rejected)`);

    // ---- Moderation demo, through the real report flow --------------------------------------
    const guest = (g: string) => ({ hash: `seed-reporter-${g}`, ip: null });
    for (let r = 1; r < HIDE_THRESHOLD; r++) {
      await reportListing(ctx, guest(`a${r}`), listingIds.get(REPORT_DEMO.fourReports)!, { reason: "misleading" });
    }
    for (let r = 1; r <= HIDE_THRESHOLD; r++) {
      await reportListing(ctx, guest(`b${r}`), listingIds.get(REPORT_DEMO.hiddenForReview)!, {
        reason: r % 2 ? "not_original" : "misleading",
        details: r === 1 ? "Looks copied from another maker's post" : undefined,
      });
    }
    for (let r = 1; r <= HIDE_THRESHOLD; r++) {
      await reportListing(ctx, guest(`c${r}`), listingIds.get(REPORT_DEMO.removed)!, { reason: "offensive" });
    }
    const [removedCase] = await ctx.db.execute<{ id: string }>(sql`
      select id from moderation_cases where listing_id = ${listingIds.get(REPORT_DEMO.removed)!}`);
    await resolveCase(ctx, moderator, removedCase.id, { outcome: "remove", reason: "Seed demo: violates the community policy on offensive content." });
    log("moderation demo: 1 post at 4 reports, 1 hidden for review (open case), 1 removed");

    log("done ✔");
    log(`Sign in as a maker with ${seedPhone(1)} … ${seedPhone(MAKERS.length)}, moderator ${modPhone} (configure as Supabase test numbers).`);
  } finally {
    await close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
