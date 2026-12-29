// The video compressor. Runs on our own server (it needs ffmpeg and minutes of CPU, which
// Vercel functions don't give), one video at a time. It only makes outgoing connections:
// it takes jobs from the database and reads and writes R2. Nothing connects to it.
//   pnpm video-worker              (here, with ffmpeg installed)
//   pnpm video-worker:build        → dist/video-worker.mjs, the single file copied to the server
// Settings: DATABASE_URL and R2_* (see .env.example). Optional: FFMPEG_PATH, FFPROBE_PATH, VIDEO_THREADS.
import { config } from "dotenv";
import { createDb } from "@/server/db/client";
import { reclaimStuckJobs } from "@/server/modules/jobs";
import type { Ctx, Storage } from "@/server/ports";
import { r2ConfigFromEnv, r2VideoStore } from "@/server/storage/r2";
import { runOneVideo } from "@/server/video/compress";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const IDLE_MS = 5000; // one tiny query every 5 s while there's nothing to do
const SWEEP_MS = 60_000;

const log = (m: string) => console.log(`[video ${new Date().toISOString()}] ${m}`);

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? fail("Missing DATABASE_URL.");
const r2 = r2ConfigFromEnv() ?? fail("Missing R2 settings (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL).");
const { db, sql } = createDb(url, { max: 2 });

const noPhotos = new Proxy({} as Storage, {
  get: () => () => {
    throw new Error("The video compressor doesn't handle photos.");
  },
});
const ctx: Ctx = {
  db,
  storage: noPhotos,
  videos: r2VideoStore(r2),
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "",
  guestSecret: "",
  publicChanged: () => {}, // the feed cache refreshes on its own within a minute
};
const opts = {
  ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH || "ffprobe",
  threads: Number(process.env.VIDEO_THREADS || 2),
  log,
};

let stopping = false;
let wake: (() => void) | null = null;
const sleep = (ms: number) =>
  new Promise<void>((r) => {
    const t = setTimeout(r, ms);
    wake = () => {
      clearTimeout(t);
      r();
    };
  });

async function main() {
  log(`started (bucket ${r2.bucket})`);
  let lastSweep = 0;
  while (!stopping) {
    try {
      if (Date.now() - lastSweep > SWEEP_MS) {
        // Running jobs send a heartbeat every 20 s, so 5 minutes of silence means a crash.
        await reclaimStuckJobs(db, 300);
        lastSweep = Date.now();
      }
      const worked = await runOneVideo(ctx, opts);
      if (!worked) await sleep(IDLE_MS);
    } catch (e) {
      log(`loop error: ${e instanceof Error ? e.message : e}`);
      await sleep(10_000);
    }
  }
  await sql.end({ timeout: 5 });
  log("stopped");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log(`${sig} received, finishing the current video first…`);
    stopping = true;
    wake?.();
  });
}

main();
