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

/** Everything a module function needs from the outside world. */
export interface Ctx {
  db: DB;
  storage: Storage;
  siteUrl: string;
  guestSecret: string;
  /** Called after a commit that changes what the public feed shows. */
  publicChanged(): void;
}
