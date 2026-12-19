// Create / update the two storage buckets. Safe to run repeatedly.
//   pnpm storage:setup
import { createClient } from "@supabase/supabase-js";
import { MEDIA_ORIGINALS_BUCKET, MEDIA_PUBLIC_BUCKET } from "@/server/env";
import { need } from "@/server/script-context";

const client = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false },
});

const buckets = [
  {
    // Private: makers upload here via short-lived signed URLs; only the worker reads.
    id: MEDIA_ORIGINALS_BUCKET(),
    options: { public: false, fileSizeLimit: "10MB", allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] },
  },
  {
    // Public: only worker-produced, metadata-stripped WebP variants; served via Supabase's CDN.
    id: MEDIA_PUBLIC_BUCKET(),
    options: { public: true, fileSizeLimit: "5MB", allowedMimeTypes: ["image/webp"] },
  },
];

async function main() {
  const { data: existing, error } = await client.storage.listBuckets();
  if (error) throw error;
  for (const b of buckets) {
    const has = existing?.some((x) => x.id === b.id);
    const res = has ? await client.storage.updateBucket(b.id, b.options) : await client.storage.createBucket(b.id, b.options);
    if (res.error) throw res.error;
    console.log(`${has ? "updated" : "created"} bucket ${b.id} (${b.options.public ? "public" : "private"})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
