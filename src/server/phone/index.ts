import { env } from "../env";
import type { PhoneVerifier } from "../ports";
import { consolePhoneVerifier } from "./console";
import { sendchampPhoneVerifier } from "./sendchamp";

/**
 * Which service sends Tier 1 codes, from SMS_PROVIDER:
 *   console    (default) prints the code in the server terminal. Free; development only.
 *   sendchamp  real codes by SMS or WhatsApp. Needs SENDCHAMP_API_KEY.
 * Returns null in production when no real provider is set, so makers see "not available yet"
 * instead of codes quietly going to a log.
 */
export function appPhoneVerifier(): PhoneVerifier | null {
  const provider = (process.env.SMS_PROVIDER || "console").toLowerCase();
  if (provider === "sendchamp") {
    const apiKey = process.env.SENDCHAMP_API_KEY;
    if (!apiKey) throw new Error("SMS_PROVIDER=sendchamp needs SENDCHAMP_API_KEY in the environment.");
    const channel = process.env.SENDCHAMP_CHANNEL === "whatsapp" ? "whatsapp" : "sms";
    return sendchampPhoneVerifier({ apiKey, sender: process.env.SENDCHAMP_SENDER || undefined, channel });
  }
  if (provider !== "console") throw new Error(`Unknown SMS_PROVIDER "${provider}". Use console or sendchamp.`);
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_CONSOLE_SMS !== "1") return null;
  return consolePhoneVerifier({ secret: env().GUEST_TOKEN_SECRET });
}
