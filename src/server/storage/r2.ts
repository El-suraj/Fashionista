import { createWriteStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { AwsClient } from "aws4fetch";
import type { VideoStore } from "../ports";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** e.g. https://media.example.com or https://pub-….r2.dev, no trailing slash. */
  publicUrl: string;
}

/** R2 settings from the environment, or null when video isn't set up (uploads are then switched off). */
export function r2ConfigFromEnv(e: NodeJS.ProcessEnv = process.env): R2Config | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = e;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) return null;
  return {
    accountId: R2_ACCOUNT_ID,
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    bucket: R2_BUCKET,
    publicUrl: R2_PUBLIC_URL.replace(/\/+$/, ""),
  };
}

/** Public address of an R2 object (feed, post page, editor), or null when R2_PUBLIC_URL isn't set. */
export function r2PublicUrl(key: string): string | null {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  return base ? `${base}/${key}` : null;
}

const UPLOAD_LINK_SECONDS = 60 * 60; // a 200 MB video on a slow connection can take a while

/** Cloudflare R2 over its S3 API. Server and compressor only: the keys never reach the browser. */
export function r2VideoStore(cfg: R2Config): VideoStore {
  const client = new AwsClient({
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    service: "s3",
    region: "auto",
    retries: 2,
  });
  const base = `https://${cfg.accountId}.r2.cloudflarestorage.com/${cfg.bucket}`;
  const objectUrl = (key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

  async function ok(res: Response, what: string) {
    if (res.ok) return res;
    const body = await res.text().catch(() => "");
    const code = /<Code>([^<]+)<\/Code>/.exec(body)?.[1] ?? "";
    throw new Error(`R2 ${what} failed: ${res.status} ${code}`.trim());
  }

  return {
    async presignUpload(key, contentType, byteSize) {
      const url = new URL(objectUrl(key));
      url.searchParams.set("X-Amz-Expires", String(UPLOAD_LINK_SECONDS));
      // Signing content-type and content-length makes R2 refuse any other type or size.
      const signed = await client.sign(url.toString(), {
        method: "PUT",
        headers: { "content-type": contentType, "content-length": String(byteSize) },
        aws: { signQuery: true, allHeaders: true },
      });
      return signed.url;
    },

    async stat(key) {
      const res = await client.fetch(objectUrl(key), { method: "HEAD" });
      if (res.status === 404) return null;
      await ok(res, "stat");
      return { size: Number(res.headers.get("content-length") ?? 0), contentType: res.headers.get("content-type") };
    },

    async downloadToFile(key, path) {
      const res = await ok(await client.fetch(objectUrl(key)), "download");
      if (!res.body) throw new Error("R2 download failed: empty body");
      await pipeline(Readable.fromWeb(res.body as unknown as WebReadableStream), createWriteStream(path));
    },

    async uploadFile(key, path, contentType) {
      // Outputs are small (a 60 s 720p MP4 is ~20 MB), so one PUT is fine.
      const body = await readFile(path);
      await ok(
        await client.fetch(objectUrl(key), {
          method: "PUT",
          body,
          headers: { "content-type": contentType, "cache-control": "public, max-age=31536000, immutable" },
        }),
        "upload",
      );
    },

    async remove(keys) {
      // One DELETE per key: R2's bulk delete needs a Content-MD5 header; we never delete more than a few.
      await Promise.all(
        keys.map(async (k) => {
          const res = await client.fetch(objectUrl(k), { method: "DELETE" });
          if (res.status !== 404) await ok(res, "delete");
        }),
      );
    },

    publicUrl(key) {
      return `${cfg.publicUrl}/${key}`;
    },
  };
}
