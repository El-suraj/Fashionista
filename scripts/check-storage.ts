// Read-only: show the storage buckets and whether they match what the app expects.
import { createClient } from "@supabase/supabase-js";
import { need } from "@/server/script-context";
import { MEDIA_ORIGINALS_BUCKET, MEDIA_PUBLIC_BUCKET } from "@/server/env";
const c = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), { auth: { persistSession: false } });
const { data, error } = await c.storage.listBuckets();
if (error) { console.error(error.message); process.exit(1); }
const want = { [MEDIA_ORIGINALS_BUCKET()]: false, [MEDIA_PUBLIC_BUCKET()]: true } as Record<string, boolean>;
for (const b of data ?? []) console.log(`${b.id.padEnd(18)} public=${b.public} limit=${b.file_size_limit ?? "none"} types=${(b.allowed_mime_types ?? []).join(",") || "any"}`);
for (const [id, pub] of Object.entries(want)) {
  const b = data?.find((x) => x.id === id);
  console.log(!b ? `✗ ${id} missing` : b.public !== pub ? `✗ ${id} should be ${pub ? "public" : "private"}` : `✓ ${id}`);
}
