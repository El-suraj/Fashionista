import { NextResponse } from "next/server";
import { route, ifMatchVersion } from "@/server/http";
import { notFound } from "@/server/errors";
import { getPublicListing } from "@/server/modules/catalog/public";
import { updateListing } from "@/server/modules/catalog/maker";

/** GET /api/v1/listings/:slug — authoritative public detail (never cached). */
export const GET = route<{ id: string }>(async (_req, h) => {
  const listing = await getPublicListing(h.ctx.db, h.ctx.storage, h.params.id);
  if (!listing) throw notFound("This post isn't available.");
  return listing;
});

/** PATCH /api/v1/listings/:id — owner edit; requires If-Match: <version>. */
export const PATCH = route<{ id: string }>(async (req, h) => {
  const row = await updateListing(h.ctx, await h.actor(), h.params.id, ifMatchVersion(req), await h.body());
  const res = NextResponse.json({ id: row.id, status: row.status, version: row.version });
  res.headers.set("ETag", `"${row.version}"`);
  res.headers.set("Cache-Control", "private, no-store");
  return res;
});
