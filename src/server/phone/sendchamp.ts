import type { PhoneVerifier } from "../ports";

// Sendchamp Verification API (https://sendchamp.readme.io/reference/send-otp-api):
//   POST {base}/verification/create   → data.reference
//   POST {base}/verification/confirm  → 200 when the code is right, 400 "invalid token" when not
// Sendchamp bills for sending a code; confirming is free.

export const SENDCHAMP_BASE_URL = "https://api.sendchamp.com/api/v1";

/** The provider failed (network, auth, no balance…). The message is for logs, not for users. */
export class SmsProviderError extends Error {}

type SendchampBody = { status?: string; message?: string; error?: string; errors?: unknown; data?: { reference?: string } | null };

export function sendchampPhoneVerifier(opts: {
  apiKey: string;
  /** Approved sender name, e.g. "Fashionista". Empty = the account's default sender. */
  sender?: string;
  channel?: "sms" | "whatsapp";
  baseUrl?: string;
  fetch?: typeof fetch;
}): PhoneVerifier {
  const base = (opts.baseUrl ?? SENDCHAMP_BASE_URL).replace(/\/$/, "");
  const doFetch = opts.fetch ?? fetch;

  async function post(path: string, body: Record<string, unknown>) {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      throw new SmsProviderError(`Sendchamp ${path}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const json = (await res.json().catch(() => null)) as SendchampBody | null;
    return { res, json };
  }

  const describe = (status: number, json: SendchampBody | null) => `HTTP ${status} ${json?.message ?? json?.error ?? ""}`.trim();

  return {
    name: "sendchamp",
    async send({ phone, firstName, minutes, length }) {
      const { res, json } = await post("/verification/create", {
        channel: opts.channel ?? "sms",
        ...(opts.sender ? { sender: opts.sender } : {}),
        token_type: "numeric",
        token_length: length,
        expiration_time: minutes,
        customer_mobile_number: phone.replace(/^\+/, ""), // international format without "+"
        meta_data: { first_name: firstName },
      });
      const reference = json?.data?.reference;
      if (!res.ok || json?.status !== "success" || !reference) throw new SmsProviderError(`Sendchamp send: ${describe(res.status, json)}`);
      return { reference };
    },
    async confirm(reference, code) {
      const { res, json } = await post("/verification/confirm", { verification_reference: reference, verification_code: code });
      if (res.ok && json?.status === "success") return true;
      if (res.status === 400) return false; // wrong or expired code
      throw new SmsProviderError(`Sendchamp confirm: ${describe(res.status, json)}`);
    },
  };
}
