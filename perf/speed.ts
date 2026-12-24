// Speed test: "a usable first set of listings within three seconds on a mid-range Android
// device under a repeatable 4G test" (Product Requirements). Uses Lighthouse's standard
// mobile settings: 150 ms latency, 1.6 Mbps down / 750 kbps up, CPU slowed 4×.
//   pnpm perf:speed
import { mkdirSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { chromium, devices, type Browser } from "@playwright/test";
import { perfEnv } from "./env";
import { startApp } from "./server";

const RUNS = Number(process.env.PERF_RUNS ?? 5);
const TARGET_MS = 3000;
const PROFILE = { latencyMs: 150, downKbps: 1638.4, upKbps: 750, cpuSlowdown: 4 };

type Check = { name: string; path: string };
type Sample = { ttfb: number; fcp: number; photo: number; usable: number; interactive: number; kb: number };

// Recorded inside the page. "photo": the first post's photo has loaded. "usable": that photo plus
// its price and contact button are on screen (the 3-second target). "interactive": the contact
// button responds (React has hydrated it).
const PROBE = `(() => {
  const w = window;
  w.__t = {};
  const firstImg = () => document.querySelector('article img, main ul img');
  document.addEventListener('load', (e) => {
    if (!w.__t.photo && e.target === firstImg()) w.__t.photo = performance.now();
  }, true);
  const tick = () => {
    const img = firstImg();
    const loaded = img && img.complete && img.naturalWidth > 0;
    if (loaded && !w.__t.photo) w.__t.photo = performance.now();
    const card = document.querySelector('article');
    const cta = card ? [...card.querySelectorAll('button')].find((b) => /Enquire|Ask if available/.test(b.textContent || '')) : null;
    const grid = !card && document.querySelector('main ul a');
    if (loaded && (cta || grid) && !w.__t.usable) w.__t.usable = w.__t.photo;
    const target = cta || grid;
    if (target && !w.__t.interactive && Object.keys(target).some((k) => k.startsWith('__reactProps'))) w.__t.interactive = performance.now();
    if (!(w.__t.usable && w.__t.interactive)) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

async function measure(browser: Browser, url: string): Promise<Sample> {
  const context = await browser.newContext({ ...devices["Moto G4"] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  let bytes = 0;
  cdp.on("Network.loadingFinished", (e) => (bytes += e.encodedDataLength));
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: PROFILE.latencyMs,
    downloadThroughput: (PROFILE.downKbps * 1024) / 8,
    uploadThroughput: (PROFILE.upKbps * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: PROFILE.cpuSlowdown });
  await page.addInitScript(PROBE);

  await page.goto(url, { waitUntil: "commit", timeout: 60_000 });
  await page.waitForFunction("window.__t && window.__t.usable && window.__t.interactive", undefined, { timeout: 60_000, polling: 100 });
  await page.waitForLoadState("load");
  const t = (await page.evaluate(`(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { ttfb: nav.responseStart, fcp: fcp ? fcp.startTime : 0, ...window.__t };
  })()`)) as { ttfb: number; fcp: number; photo: number; usable: number; interactive: number };
  await context.close();
  return { ...t, kb: bytes / 1024 };
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const ms = (x: number) => `${Math.round(x)} ms`;

async function main() {
  const env = perfEnv();
  const sql = postgres(env.DATABASE_URL_DIRECT, { max: 1, onnotice: () => {} });
  const [post] = await sql<{ slug: string }[]>`
    select l.slug from listings l join maker_profiles p on p.id = l.maker_id
    where l.status = 'published' and p.handle = 'amaka.stitches' order by l.published_at desc limit 1`;
  const [{ live }] = await sql<{ live: number }[]>`select count(*)::int as live from listings where status = 'published'`;
  await sql.end();

  const checks: Check[] = [
    { name: "Home feed", path: "/" },
    { name: "Embroidery in Abuja", path: "/?tab=embroidery&city=Abuja" },
    { name: "Search \"lace\"", path: "/search?q=lace" },
    { name: "Post page", path: `/l/${post.slug}` },
    { name: "Maker page", path: "/m/amaka.stitches" },
  ];

  console.log(`[perf:speed] ${live} live posts; ${RUNS} cold loads per page; 4G (150 ms, 1.6 Mbps), CPU 4× slower`);
  const app = await startApp();
  const browser = await chromium.launch(process.platform === "win32" ? { channel: "msedge" } : {});
  const results: { name: string; path: string; samples: Sample[] }[] = [];
  try {
    // A live site has warm caches; load each page once unthrottled first.
    for (const c of checks) await fetch(`${app.base}${c.path}`).then((r) => r.text());
    for (const c of checks) {
      const samples: Sample[] = [];
      for (let i = 0; i < RUNS; i++) samples.push(await measure(browser, `${app.base}${c.path}`));
      results.push({ name: c.name, path: c.path, samples });
      const u = samples.map((s) => s.usable);
      console.log(
        `  ${c.name.padEnd(22)} usable ${ms(median(u)).padStart(8)} (worst ${ms(Math.max(...u)).padStart(7)})  ` +
          `tap-ready ${ms(median(samples.map((s) => s.interactive))).padStart(7)}  TTFB ${ms(median(samples.map((s) => s.ttfb)))}  ` +
          `${Math.round(median(samples.map((s) => s.kb)))} KB  ${Math.max(...u) <= TARGET_MS ? "PASS" : "FAIL"}`,
      );
    }
  } finally {
    await browser.close();
    await app.stop();
  }

  mkdirSync("perf/results", { recursive: true });
  const file = `perf/results/speed-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify({ profile: PROFILE, targetMs: TARGET_MS, livePosts: live, results }, null, 2));
  const failed = results.filter((r) => Math.max(...r.samples.map((s) => s.usable)) > TARGET_MS);
  console.log(`[perf:speed] ${failed.length ? `${failed.length} page(s) over ${TARGET_MS} ms` : `all pages under ${TARGET_MS} ms`}; saved ${file}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`[perf:speed] ${e instanceof Error ? e.stack : e}`);
  process.exit(1);
});
