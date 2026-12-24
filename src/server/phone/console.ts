import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { PhoneVerifier } from "../ports";

/** "+2348031112222" → "+234803•••2222", for logs. */
export const maskPhone = (phone: string) => (phone.length > 8 ? `${phone.slice(0, 7)}•••${phone.slice(-4)}` : "•••");

/**
 * Development and tests: no SMS. The code is handed to `onCode` (by default printed in the
 * server terminal). The reference is a salted HMAC of the code, so nothing readable is stored
 * and it keeps working across restarts.
 */
export function consolePhoneVerifier(opts: {
  secret: string;
  onCode?: (phone: string, code: string) => void;
}): PhoneVerifier {
  const onCode =
    opts.onCode ??
    ((phone: string, code: string) => console.log(`\n[phone] Development mode, no SMS sent. Code for ${maskPhone(phone)}: ${code}\n`));
  const digest = (salt: string, code: string) => createHmac("sha256", opts.secret).update(`${salt}:${code}`).digest("base64url");

  return {
    name: "console",
    async send({ phone, length }) {
      const code = String(randomInt(0, 10 ** length)).padStart(length, "0");
      const salt = randomBytes(12).toString("base64url");
      onCode(phone, code);
      return { reference: `console.${salt}.${digest(salt, code)}` };
    },
    async confirm(reference, code) {
      const [kind, salt, hash] = reference.split(".");
      if (kind !== "console" || !salt || !hash) return false;
      const a = Buffer.from(hash);
      const b = Buffer.from(digest(salt, code));
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}
