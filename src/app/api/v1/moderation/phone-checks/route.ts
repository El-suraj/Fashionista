import { route } from "@/server/http";
import { listPhoneChecks } from "@/server/modules/phone";

/** GET — WhatsApp phone checks waiting for staff (moderators only). */
export const GET = route(async (_req, h) => ({ items: await listPhoneChecks(h.ctx, await h.actor()) }));
