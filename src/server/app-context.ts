import { revalidateTag } from "next/cache";
import { getDb } from "./db/client";
import { env } from "./env";
import type { Ctx, Storage, VideoStore } from "./ports";
import { r2ConfigFromEnv, r2VideoStore } from "./storage/r2";
import { supabaseStorage } from "./storage/supabase";

export const FEED_TAG = "feed";

let storageSingleton: Storage | undefined;
export function appStorage(): Storage {
  if (!storageSingleton) {
    const e = env();
    storageSingleton = supabaseStorage(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SECRET_KEY);
  }
  return storageSingleton;
}

let videosSingleton: VideoStore | null | undefined;
export function appVideos(): VideoStore | null {
  if (videosSingleton === undefined) {
    const cfg = r2ConfigFromEnv();
    videosSingleton = cfg ? r2VideoStore(cfg) : null;
  }
  return videosSingleton;
}

/** Context for code running inside Next.js (route handlers, server components). */
export function appCtx(): Ctx {
  const e = env();
  return {
    db: getDb(),
    storage: appStorage(),
    videos: appVideos(),
    siteUrl: e.NEXT_PUBLIC_SITE_URL,
    guestSecret: e.GUEST_TOKEN_SECRET,
    // "now" → expire: 0, the next feed read is fresh; moderated posts never linger.
    // "soon" → stale-while-revalidate: readers get the cached feed while it refreshes.
    publicChanged: (urgency = "now") => revalidateTag(FEED_TAG, urgency === "soon" ? "max" : { expire: 0 }),
  };
}
