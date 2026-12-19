import { route } from "@/server/http";
import { listReportedSuggestions } from "@/server/modules/moderation";

/** GET — suggestions hidden by guest reports, waiting for staff (moderators only). */
export const GET = route(async (_req, h) => ({ items: await listReportedSuggestions(h.ctx, await h.actor()) }));
