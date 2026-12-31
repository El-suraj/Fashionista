import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta's WhatsApp Cloud API, the parts the phone check needs:
 *  - checking that a webhook really came from Meta (X-Hub-Signature-256, HMAC-SHA256 of the raw body
 *    keyed with the app secret),
 *  - pulling incoming text messages out of a webhook payload,
 *  - optionally replying in the chat (free within Meta's monthly allowance of service messages).
 */

/** True when the header is Meta's signature of exactly this body. */
export function validMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith("sha256=") || !appSecret) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  const given = Buffer.from(header.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface InboundText {
  /** Meta's message id (wamid…). Retries repeat it. */
  id: string;
  /**
   * The sender's phone number as digits (e.g. 2348031112222), or null when WhatsApp left it out:
   * a user who has adopted a WhatsApp username may only be identified by a business-scoped ID.
   */
  from: string | null;
  text: string;
  /** Our number's Cloud API id, needed to reply. */
  phoneNumberId: string | null;
}

/** The text messages in a webhook payload. Anything else (statuses, images, calls) is skipped. */
export function inboundTexts(payload: unknown): InboundText[] {
  const out: InboundText[] = [];
  const p = payload as { object?: unknown; entry?: unknown };
  if (p?.object !== "whatsapp_business_account" || !Array.isArray(p.entry)) return out;
  for (const entry of p.entry as { changes?: unknown }[]) {
    if (!Array.isArray(entry?.changes)) continue;
    for (const change of entry.changes as { field?: unknown; value?: unknown }[]) {
      if (change?.field !== "messages") continue;
      const value = change.value as { metadata?: { phone_number_id?: unknown }; messages?: unknown } | undefined;
      if (!Array.isArray(value?.messages)) continue;
      const phoneNumberId = typeof value.metadata?.phone_number_id === "string" ? value.metadata.phone_number_id : null;
      for (const m of value.messages as { id?: unknown; from?: unknown; type?: unknown; text?: { body?: unknown } }[]) {
        if (m?.type !== "text" || typeof m.text?.body !== "string" || typeof m.id !== "string") continue;
        const from = typeof m.from === "string" && /^\d{8,15}$/.test(m.from) ? m.from : null;
        out.push({ id: m.id, from, text: m.text.body, phoneNumberId });
      }
    }
  }
  return out;
}

/** The first standalone 6-digit number in a message, e.g. "Fashionista phone check: 123456". */
export function codeIn(text: string, length = 6): string | null {
  const m = text.match(new RegExp(`(?:^|\\D)(\\d{${length}})(?!\\d)`));
  return m ? m[1] : null;
}

/**
 * Reply in the chat. Only sent when WHATSAPP_ACCESS_TOKEN is set; a failure is logged, never thrown,
 * because the phone is already verified by then and the studio page shows it either way.
 */
export async function sendWhatsAppReply(opts: { token: string; phoneNumberId: string; to: string; text: string; fetchImpl?: typeof fetch }) {
  const version = process.env.WHATSAPP_GRAPH_VERSION || "v23.0";
  try {
    const res = await (opts.fetchImpl ?? fetch)(`https://graph.facebook.com/${version}/${opts.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: opts.to, type: "text", text: { body: opts.text } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error(`[whatsapp] reply failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  } catch (e) {
    console.error(`[whatsapp] reply failed: ${e instanceof Error ? e.message : e}`);
  }
}
