import { route } from "@/server/http";
import { setContacts } from "@/server/modules/makers";

/** PUT { whatsapp?, phone?, instagram?, otherLinks? } — public contact methods (separate from your verified phone). */
export const PUT = route(async (_req, h) => ({ contacts: await setContacts(h.ctx, await h.actor(), await h.body()) }));
