// Swap the demo listings' drawn art for the real photos in seed/photos.ts, without a reseed.
//   pnpm db:seed-photos
// Only touches listings owned by the seeded demo makers. New photos go through the real
// image worker; a listing's old photos are deleted only once all its new ones are ready,
// so live posts never lose their cover. Safe to re-run: listings already swapped are skipped.
import { and, eq, inArray, sql } from "drizzle-orm";
import { scriptCtx } from "@/server/script-context";
import { MEDIA_ORIGINALS_BUCKET, MEDIA_PUBLIC_BUCKET } from "@/server/env";
import { listings, makerProfiles, mediaAssets } from "@/server/db/schema";
import { enqueue } from "@/server/modules/jobs";
import { PROCESS_JOB } from "@/server/modules/media";
import { drain } from "@/server/worker-core";
import { LISTINGS, MAKERS } from "./seed/data";
import { fetchPhoto, photoAlt, PHOTOS } from "./seed/photos";

/** Headings renamed to match their new photos (old → new). */
const RENAMED: Record<string, string> = {
  "Royal blue kaftan with gold cuffs": "Ice blue kaftan with gold cuffs",
  "Wine chevron occasion gown": "Plaid mermaid occasion gown",
  "Indigo senator set": "Charcoal senator set",
  "Sky stripe shirt-dress — size 10": "Sky blue coat dress — size 10",
  "Embroidered babban riga, emerald": "Embroidered babban riga, olive",
  "Coral peplum blouse": "Coral ruffle blouse",
  "Wine kaftan with chest embroidery": "Lilac agbada with chest embroidery",
  "Emerald stripe gown — size 8": "Emerald floral kaftan gown — size 8",
  "Royal peplum two-piece": "Royal print two-piece",
};

const log = (m: string) => console.log(`[photos] ${m}`);

async function main() {
  const { ctx, close } = scriptCtx({ direct: true, max: 4 });
  try {
    const makers = await ctx.db
      .select({ id: makerProfiles.id, handle: makerProfiles.handle })
      .from(makerProfiles)
      .where(inArray(makerProfiles.handle, MAKERS.map((m) => m.handle)));
    const makerId = new Map(makers.map((m) => [m.handle, m.id]));

    // 1. Renames (heading + seeded description), bumping the version like a real edit.
    for (const [from, to] of Object.entries(RENAMED)) {
      const l = LISTINGS.find((x) => x.heading === to)!;
      const mid = makerId.get(l.maker);
      if (!mid) continue;
      const rows = await ctx.db
        .update(listings)
        .set({ heading: to, description: l.description ?? null, version: sql`${listings.version} + 1`, updatedAt: new Date() })
        .where(and(eq(listings.makerId, mid), eq(listings.heading, from)))
        .returning({ id: listings.id });
      if (rows.length) {
        log(`renamed "${from}" → "${to}"`);
      }
    }

    // 2. Upload the new photos as extra assets and queue them for the worker.
    const pending: { listingId: string; heading: string; newIds: string[]; oldIds: string[] }[] = [];
    for (const l of LISTINGS) {
      const photos = PHOTOS[l.heading];
      const mid = makerId.get(l.maker);
      if (!photos?.length || !mid) continue;
      const [row] = await ctx.db
        .select({ id: listings.id })
        .from(listings)
        .where(and(eq(listings.makerId, mid), eq(listings.heading, l.heading)))
        .limit(1);
      if (!row) {
        log(`skip "${l.heading}": not in the database`);
        continue;
      }
      const old = await ctx.db
        .select({ id: mediaAssets.id, byteSize: mediaAssets.byteSize, state: mediaAssets.state })
        .from(mediaAssets)
        .where(eq(mediaAssets.listingId, row.id));
      const bodies = await Promise.all(photos.map(fetchPhoto));
      const sizes = (xs: number[]) => [...xs].sort((a, b) => a - b).join(",");
      if (old.length === bodies.length && old.every((a) => a.state === "ready") && sizes(old.map((a) => a.byteSize)) === sizes(bodies.map((b) => b.length))) {
        continue; // already swapped
      }
      const newIds: string[] = [];
      for (const [v, body] of bodies.entries()) {
        const id = crypto.randomUUID();
        const key = `${mid}/${id}/original`;
        await ctx.storage.upload(MEDIA_ORIGINALS_BUCKET(), key, body, "image/jpeg");
        await ctx.db.insert(mediaAssets).values({
          id, makerId: mid, listingId: row.id, purpose: "listing", kind: "image", state: "processing",
          originalKey: key, contentType: "image/jpeg", byteSize: body.length,
          altText: photoAlt(l.heading, l.alt, v), sortOrder: 100 + v, // after the old ones until the swap
        });
        await enqueue(ctx.db, PROCESS_JOB, { assetId: id }, `${PROCESS_JOB}:${id}`);
        newIds.push(id);
      }
      pending.push({ listingId: row.id, heading: l.heading, newIds, oldIds: old.map((a) => a.id) });
    }
    if (!pending.length) {
      log("nothing to swap");
      return;
    }
    log(`${pending.reduce((n, p) => n + p.newIds.length, 0)} photos uploaded for ${pending.length} listings; processing…`);

    // 3. Process (another running worker may take some jobs; wait for those too).
    await drain(ctx, { log: () => {} });
    const allNew = pending.flatMap((p) => p.newIds);
    for (let t = 0; t < 60; t++) {
      const states = await ctx.db.select({ state: mediaAssets.state }).from(mediaAssets).where(inArray(mediaAssets.id, allNew));
      if (states.every((s) => s.state === "ready" || s.state === "failed")) break;
      await new Promise((r) => setTimeout(r, 2000));
      await drain(ctx, { log: () => {} });
    }

    // 4. Swap: drop the old photos only where every new one is ready.
    let swapped = 0;
    for (const p of pending) {
      const fresh = await ctx.db.select().from(mediaAssets).where(inArray(mediaAssets.id, p.newIds));
      if (!fresh.every((a) => a.state === "ready")) {
        log(`kept old photos on "${p.heading}": a new photo didn't process`);
        await removeAssets(ctx, fresh);
        continue;
      }
      if (p.oldIds.length) {
        const old = await ctx.db.select().from(mediaAssets).where(inArray(mediaAssets.id, p.oldIds));
        await removeAssets(ctx, old);
      }
      for (const a of fresh) {
        await ctx.db.update(mediaAssets).set({ sortOrder: a.sortOrder - 100 }).where(eq(mediaAssets.id, a.id));
      }
      swapped++;
    }
    log(`${swapped}/${pending.length} listings now show real photos (the feed cache refreshes within a minute)`);
  } finally {
    await close();
  }
}

async function removeAssets(ctx: ReturnType<typeof scriptCtx>["ctx"], rows: (typeof mediaAssets.$inferSelect)[]) {
  if (!rows.length) return;
  await ctx.db.delete(mediaAssets).where(inArray(mediaAssets.id, rows.map((a) => a.id)));
  await Promise.allSettled([
    ctx.storage.remove(MEDIA_ORIGINALS_BUCKET(), rows.map((a) => a.originalKey)),
    ctx.storage.remove(MEDIA_PUBLIC_BUCKET(), rows.flatMap((a) => Object.values(a.variants ?? {}))),
  ]);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
