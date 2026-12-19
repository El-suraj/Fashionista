import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { createSuggestion, listApprovedSuggestions } from "@/server/modules/engagement";

/** GET — approved suggestions only, each shown as "Guest". */
export const GET = route<{ id: string }>(async (_req, h) => ({ items: await listApprovedSuggestions(h.ctx, h.params.id) }));

/** POST — posted straight away as "Guest"; the maker can hide it later. */
export const POST = route<{ id: string }>(async (_req, h) => {
  const result = await createSuggestion(h.ctx, await h.guest(), h.params.id, await h.body());
  return NextResponse.json(result, { status: 201, headers: { "Cache-Control": "private, no-store" } });
});
