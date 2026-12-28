// Optional standalone photo worker. By default the web app processes photos itself
// (src/server/photo-jobs.ts); run this instead with PHOTO_WORKER=external on the app.
// Scale it by running more copies: jobs are claimed with FOR UPDATE SKIP LOCKED.
//   pnpm worker
import { scriptCtx } from "@/server/script-context";
import { housekeeping, runOne } from "@/server/worker-core";

const IDLE_MS = 1000;
const HOUSEKEEPING_MS = 60_000;

const { ctx, close } = scriptCtx({ max: 3 });
let stopping = false;
const log = (m: string) => console.log(`[worker ${new Date().toISOString()}] ${m}`);

async function main() {
  log("started");
  let lastHousekeeping = 0;
  while (!stopping) {
    try {
      if (Date.now() - lastHousekeeping > HOUSEKEEPING_MS) {
        await housekeeping(ctx);
        lastHousekeeping = Date.now();
      }
      const worked = await runOne(ctx, log);
      if (!worked) await new Promise((r) => setTimeout(r, IDLE_MS));
    } catch (e) {
      log(`loop error: ${e instanceof Error ? e.message : e}`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  await close();
  log("stopped");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    log(`${sig} received, finishing current job…`);
    stopping = true;
  });
}

main();
