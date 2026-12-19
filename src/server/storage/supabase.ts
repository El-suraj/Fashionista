import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Storage } from "../ports";

/** Supabase Storage via the secret key. Server and worker only — never shipped to the browser. */
export function supabaseStorage(url: string, secretKey: string): Storage {
  const client: SupabaseClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    async createSignedUpload(bucket, key) {
      const { data, error } = await client.storage.from(bucket).createSignedUploadUrl(key);
      if (error || !data) throw new Error(`Could not create upload URL: ${error?.message}`);
      return { signedUrl: data.signedUrl, token: data.token };
    },

    async stat(bucket, key) {
      const slash = key.lastIndexOf("/");
      const folder = key.slice(0, slash);
      const name = key.slice(slash + 1);
      const { data, error } = await client.storage.from(bucket).list(folder, { search: name, limit: 5 });
      if (error) throw new Error(`Storage list failed: ${error.message}`);
      const hit = data?.find((o) => o.name === name);
      if (!hit) return null;
      const meta = (hit.metadata ?? {}) as { size?: number; mimetype?: string };
      return { size: Number(meta.size ?? 0), contentType: meta.mimetype ?? null };
    },

    async download(bucket, key) {
      const { data, error } = await client.storage.from(bucket).download(key);
      if (error || !data) throw new Error(`Download failed: ${error?.message}`);
      return Buffer.from(await data.arrayBuffer());
    },

    async upload(bucket, key, body, contentType) {
      const { error } = await client.storage.from(bucket).upload(key, body, {
        contentType,
        upsert: true, // idempotent variant keys: retries overwrite, never duplicate
        cacheControl: "31536000",
      });
      if (error) throw new Error(`Upload failed: ${error.message}`);
    },

    async remove(bucket, keys) {
      if (keys.length === 0) return;
      const { error } = await client.storage.from(bucket).remove(keys);
      if (error) throw new Error(`Remove failed: ${error.message}`);
    },

    publicUrl(bucket, key) {
      return client.storage.from(bucket).getPublicUrl(key).data.publicUrl;
    },
  };
}
