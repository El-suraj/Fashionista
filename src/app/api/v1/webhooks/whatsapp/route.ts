import { timingSafeEqual } from "node:crypto";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { confirmFromWhatsApp, whatsappReplyFor } from "@/server/modules/phone";
import { appPhoneVerifier } from "@/server/phone";
import { inboundTexts, sendWhatsAppReply, validMetaSignature } from "@/server/phone/whatsapp-cloud";
import { maskPhone } from "@/server/phone/console";

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * GET — Meta's one-time handshake when the webhook is set up in the App Dashboard:
 * echo hub.challenge back if hub.verify_token matches WHATSAPP_WEBHOOK_VERIFY_TOKEN.
 */
export const GET = route(async (req) => {
  const q = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (!token || q.get("hub.mode") !== "subscribe" || !same(q.get("hub.verify_token") ?? "", token)) {
    throw new AppError("forbidden", "Verification token doesn't match.");
  }
  return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
});

/**
 * POST — messages sent to our WhatsApp number, forwarded by Meta. Signed with the app secret
 * (X-Hub-Signature-256); anything unsigned is refused. A message from the number of a waiting
 * phone check, holding its code, verifies that maker at once. Meta retries anything that isn't a
 * 200 (for up to 7 days), so a repeat of the same message is harmless.
 */
export const POST = route(async (req, h) => {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) throw new AppError("unavailable", "WhatsApp webhook isn't configured.");
  const raw = await req.text();
  if (!validMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret)) {
    throw new AppError("unauthenticated", "Bad signature.");
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new AppError("bad_request", "Body isn't valid JSON.");
  }

  const verifier = appPhoneVerifier();
  if (!verifier?.inbound) return { ok: true, ignored: "whatsapp checks are off" };

  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  let verified = 0;
  for (const msg of inboundTexts(payload)) {
    const outcome = await confirmFromWhatsApp(h.ctx, verifier, msg);
    if (outcome.result === "verified") {
      verified++;
      console.log(`[whatsapp] verified ${maskPhone(outcome.phone)} automatically`);
    }
    const reply = whatsappReplyFor(outcome);
    if (reply && token && msg.phoneNumberId && msg.from) {
      await sendWhatsAppReply({ token, phoneNumberId: msg.phoneNumberId, to: msg.from, text: reply });
    }
  }
  if (verified) h.ctx.publicChanged("soon"); // the "Phone verified" mark on maker pages
  return { ok: true, verified };
});
