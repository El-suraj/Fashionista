import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { listings } from "../db/schema";
import { notFound } from "../errors";
import type { Ctx } from "../ports";
import { formatPriceAmount, PRICE_COVERS_LABEL } from "@/lib/format";
import type { InquiryOptions } from "@/lib/types";
import { getContacts, publicContactOptions } from "./makers";

/**
 * Build the contact sheet for a listing from CURRENT data (never the feed cache).
 * A tap on any option is not a sent message, an order or a reservation —
 * it only opens the maker's chosen channel with a prefilled draft.
 */
export async function getInquiryOptions(ctx: Ctx, listingId: string): Promise<InquiryOptions> {
  if (!z.uuid().safeParse(listingId).success) throw notFound("This post isn't available.");
  const rows = await ctx.db.execute<{
    id: string; slug: string; heading: string | null; selling_type: string | null; status: string;
    price_kind: "fixed" | "starting" | "quote"; amount_minor: string | null; currency: string;
    price_covers: keyof typeof PRICE_COVERS_LABEL; city_display: string; maker_id: string; maker_name: string;
  }>(sql`
    select l.id, l.slug, l.heading, l.selling_type, l.status, l.price_kind, l.amount_minor, l.currency,
           l.price_covers, l.city_display, l.maker_id, m.display_name as maker_name
    from listings l join maker_profiles m on m.id = l.maker_id
    where l.id = ${listingId} limit 1`);
  const l = rows[0];
  // Hidden or removed listings must not expose a contact action.
  if (!l || l.status !== "published") throw notFound("This post isn't available.");

  const listingUrl = `${ctx.siteUrl.replace(/\/$/, "")}/l/${l.slug}`;
  const title = l.heading ? `"${l.heading}"` : "this look";
  const price = formatPriceAmount({
    kind: l.price_kind,
    amountMinor: l.amount_minor == null ? null : Number(l.amount_minor),
    currency: l.currency,
    covers: l.price_covers,
  });
  const readyMade = l.selling_type === "ready_made";

  const message = readyMade
    ? `Hi ${l.maker_name}, I saw ${title} on Fashionista (${price}). Is it still available?\n${listingUrl}`
    : `Hi ${l.maker_name}, I'm interested in ${title} on Fashionista (${price}, ${PRICE_COVERS_LABEL[l.price_covers]}).\n` +
      `Fabric / colour / size / deadline: \n${listingUrl}`;

  const contacts = await getContacts(ctx.db, l.maker_id);
  return {
    listingId: l.id,
    primaryLabel: readyMade ? "Ask if available" : "Enquire about this look",
    options: publicContactOptions(contacts, message),
    copyText: message,
    listingUrl,
  };
}

/** Cheap existence check used by share links. */
export async function listingSlugById(ctx: Ctx, id: string) {
  const [l] = await ctx.db.select({ slug: listings.slug }).from(listings).where(eq(listings.id, id)).limit(1);
  return l?.slug ?? null;
}
