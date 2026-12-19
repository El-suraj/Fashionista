import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { reportListing } from "@/server/modules/moderation";

/** POST — same response whether or not the report counted (repeat reporters learn nothing). */
export const POST = route<{ id: string }>(async (_req, h) => {
  const { received, message } = await reportListing(h.ctx, await h.guest(), h.params.id, await h.body());
  return NextResponse.json({ received, message }, { status: 202, headers: { "Cache-Control": "private, no-store" } });
});
