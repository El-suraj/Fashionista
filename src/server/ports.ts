import type { DB } from "./db/client";

/** Object storage, abstracted so tests can run without Supabase. */
export interface Storage {
  /** Signed URL the browser PUTs the original to. Expires quickly. */
  createSignedUpload(bucket: string, key: string): Promise<{ signedUrl: string; token: string }>;
  /** Size + type of an uploaded object, or null when it isn't there. */
  stat(bucket: string, key: string): Promise<{ size: number; contentType: string | null } | null>;
  download(bucket: string, key: string): Promise<Buffer>;
  upload(bucket: string, key: string, body: Buffer, contentType: string): Promise<void>;
  remove(bucket: string, keys: string[]): Promise<void>;
  publicUrl(bucket: string, key: string): string;
}

/** Sends and checks one-time phone codes (Tier 1): Sendchamp, the free WhatsApp check, or a console stand-in in development and tests. */
export interface PhoneVerifier {
  readonly name: "console" | "sendchamp" | "whatsapp";
  /**
   * Set when the maker sends the code to us instead (the free WhatsApp check): send() only
   * makes a reference, the maker is shown the code, and staff confirm it from the review desk.
   */
  readonly inbound?: {
    /** Our WhatsApp number, e.g. +2348030000000. */
    number: string;
    /** The code for a reference, to show the maker again. Null if the reference isn't ours. */
    revealCode(reference: string): string | null;
    /** A link that opens WhatsApp with the message ready to send. */
    link(code: string): string;
  };
  /** Send a code. The returned reference stays on the server and is what confirm() checks against. */
  send(input: { phone: string; firstName: string; minutes: number; length: number }): Promise<{ reference: string }>;
  /** True when the code is right. Throws only when the provider can't be reached or answers unexpectedly. */
  confirm(reference: string, code: string): Promise<boolean>;
}

/** Everything a module function needs from the outside world. */
export interface Ctx {
  db: DB;
  storage: Storage;
  siteUrl: string;
  guestSecret: string;
  /**
   * Called after a commit that changes what the public feed shows.
   * "now" (default): the next feed read is fresh. For anything that must disappear at once:
   *   hide, remove, unpublish, a deleted photo.
   * "soon": the feed keeps serving its copy while one fresh copy is built in the background
   *   (a few seconds). For routine edits and publishes, so busy makers don't keep the feed cache empty.
   */
  publicChanged(urgency?: "now" | "soon"): void;
}
