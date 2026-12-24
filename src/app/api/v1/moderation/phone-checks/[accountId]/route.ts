import { route } from "@/server/http";
import { confirmPhoneCheck, declinePhoneCheck } from "@/server/modules/phone";
import { appPhoneVerifier } from "@/server/phone";

/** POST { code } — staff confirm a WhatsApp check with the code from the maker's message. */
export const POST = route<{ accountId: string }>(async (_req, h) => {
  const r = await confirmPhoneCheck(h.ctx, appPhoneVerifier(), await h.actor(), h.params.accountId, await h.body());
  h.ctx.publicChanged("soon"); // the "Phone verified" mark on the maker's page
  return r;
});

/** DELETE — staff turn a check down; the maker can start a new one. */
export const DELETE = route<{ accountId: string }>(async (_req, h) => declinePhoneCheck(h.ctx, await h.actor(), h.params.accountId));
