import { z } from "zod";

// Read lazily so `next build` and unit tests don't need every secret present.
const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
  SUPABASE_SECRET_KEY: z.string().min(10),
  DATABASE_URL: z.string().startsWith("postgres"),
  GUEST_TOKEN_SECRET: z.string().min(32, "GUEST_TOKEN_SECRET must be at least 32 characters"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const missing = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n  ");
      throw new Error(`Invalid environment configuration:\n  ${missing}\nSee .env.example.`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Private bucket: untouched originals (may carry EXIF/GPS). Only the worker reads it. */
export const MEDIA_ORIGINALS_BUCKET = () => process.env.MEDIA_ORIGINALS_BUCKET || "media-originals";
/** Public bucket: worker-made, metadata-stripped WebP variants served via Supabase's CDN. */
export const MEDIA_PUBLIC_BUCKET = () => process.env.MEDIA_PUBLIC_BUCKET || "media-public";
