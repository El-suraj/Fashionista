import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { PhoneVerifier } from "../ports";

/**
 * Free phone check, run the other way round: we don't send anything. The maker sends a code
 * to our WhatsApp number from WhatsApp on their own phone, and a staff member confirms it from
 * the review desk. WhatsApp only works on a number that received WhatsApp's own registration
 * code, so a message from that number shows the maker holds it.
 *
 * With the WhatsApp Cloud API connected (auto), our webhook reads the message and confirms it
 * at once; staff only handle what it can't match.
 *
 * The code is worked out from a random salt and the phone number, so only the salt is stored
 * and the maker can be shown the same code again after a reload.
 */
export function whatsappPhoneVerifier(opts: { secret: string; number: string; auto?: boolean }): PhoneVerifier {
  const digits = opts.number.replace(/\D/g, "");
  if (digits.length < 8) throw new Error("WHATSAPP_VERIFY_NUMBER must be a full phone number, e.g. +2348030000000.");

  const codeFor = (salt: string, phone: string, length: number) => {
    const h = createHmac("sha256", opts.secret).update(`wa:${salt}:${phone}`).digest();
    return String(h.readUInt32BE(0) % 10 ** length).padStart(length, "0");
  };
  // reference = wa.<salt>.<length>.<phone>; the phone is kept so the code can be worked out again.
  const parse = (reference: string) => {
    const [kind, salt, length, phone] = reference.split(".");
    return kind === "wa" && salt && Number(length) > 0 && phone ? { salt, length: Number(length), phone } : null;
  };

  return {
    name: "whatsapp",
    inbound: {
      number: `+${digits}`,
      auto: opts.auto ?? false,
      revealCode(reference) {
        const r = parse(reference);
        return r ? codeFor(r.salt, r.phone, r.length) : null;
      },
      link(code) {
        const text = `Fashionista phone check: ${code}`;
        return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
      },
    },
    async send({ phone, length }) {
      return { reference: `wa.${randomBytes(12).toString("base64url")}.${length}.${phone}` };
    },
    async confirm(reference, code) {
      const r = parse(reference);
      if (!r) return false;
      const a = Buffer.from(codeFor(r.salt, r.phone, r.length));
      const b = Buffer.from(code);
      return a.length === b.length && timingSafeEqual(a, b);
    },
  };
}
