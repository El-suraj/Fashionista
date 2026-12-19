import { createHmac, randomBytes } from "node:crypto";

export const GUEST_COOKIE = "fx_gid";

/** A new opaque browser token. It identifies a browser, not a person. */
export function newGuestToken(): string {
  return randomBytes(24).toString("base64url");
}

export function isGuestToken(v: string | undefined): v is string {
  return !!v && /^[A-Za-z0-9_-]{32}$/.test(v);
}

/** Only this HMAC is stored, so a database leak can't be replayed as cookies. */
export function hashGuest(token: string, secret: string): string {
  return createHmac("sha256", secret).update(token).digest("base64url");
}
