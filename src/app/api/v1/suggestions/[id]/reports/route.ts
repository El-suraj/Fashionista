import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { reportSuggestion } from "@/server/modules/engagement";

/** POST — a guest reports a live suggestion. The reply never says whether it was hidden. */
export const POST = route<{ id: string }>(async (_req, h) => {
  const { received, message } = await reportSuggestion(h.ctx, await h.guest(), h.params.id);
  return NextResponse.json({ received, message }, { status: 202, headers: { "Cache-Control": "private, no-store" } });
});
