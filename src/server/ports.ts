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

/**
 * Video storage (Cloudflare R2). Originals sit under incoming/ until the compressor
 * has made the MP4 and poster; it then deletes them.
 */
export interface VideoStore {
  /** A signed PUT URL bound to this exact type and size: R2 refuses anything else. */
  presignUpload(key: string, contentType: string, byteSize: number): Promise<string>;
  stat(key: string): Promise<{ size: number; contentType: string | null } | null>;
  /** Streams the object to a file on disk (videos are too big to hold in memory on a small server). */
  downloadToFile(key: string, path: string): Promise<void>;
  uploadFile(key: string, path: string, contentType: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  publicUrl(key: string): string;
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
    /**
     * True when Meta's WhatsApp Cloud API forwards incoming messages to us (WHATSAPP_APP_SECRET is set),
     * so a check passes by itself seconds after the maker sends it. Staff confirm anything it can't match.
     */
    auto: boolean;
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
  /** Unset when R2 isn't configured: video uploads are then switched off. */
  videos?: VideoStore | null;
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
