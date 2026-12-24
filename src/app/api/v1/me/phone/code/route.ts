import { z } from "zod";
import { route } from "@/server/http";
import { startPhoneVerification } from "@/server/modules/phone";
import { appPhoneVerifier } from "@/server/phone";

/**
 * POST { phone } — Tier 1 verification, step 1: send a 6-digit code to the number
 * (Sendchamp, or the server terminal in development). The number stays private.
 */
export const POST = route(async (_req, h) => {
  const { phone } = z.object({ phone: z.string().max(30) }).parse(await h.body());
  const r = await startPhoneVerification(h.ctx, appPhoneVerifier(), await h.actor(), phone);
  return { sent: true, phone: r.phone, minutes: r.minutes, devMode: r.devMode };
});
