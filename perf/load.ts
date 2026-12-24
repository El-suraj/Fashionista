// Load test for the pilot baseline, against the TEST Supabase project.
//
//   pnpm perf:load                    5 min at target rates, then a 2 min 3x read spike
//   pnpm perf:load --quick            30 s at 20% (checks the script itself)
//   pnpm perf:load --cleanup-only     remove what an interrupted run left behind
//   options: --minutes 5 --spike 2 --workers 15 --scale 1 --prepare
//
// Target rates (docs: load pilot baseline): 100 feed reads/s, 25 post-page reads/s (some on
// one hot post), 10 guest/maker writes/s, 5 photo uploads/s. Arrivals are scheduled on the
// clock (open model), so a slow server shows up as latency, not as a politely lower rate.
//
// Pass criteria: feed p95 < 500 ms, post p95 < 500 ms, writes p95 < 750 ms (file transfer
// not counted), 5xx < 1%, photo ready p95 < 60 s, reported posts stop showing.
//
// Needs `pnpm perf:seed` (10,000 posts) and the perf build. Cleans up its own drafts, photos,
// suggestions and rate limits afterwards. Results go to perf/results/load-<time>.json.
import { mkdirSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { seedEmail } from "../scripts/seed/data";
import { LOAD_PREFIX, perfEnv } from "./env";
import { startApp } from "./server";

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const QUICK = process.argv.includes("--quick");
const SCALE = arg("scale", QUICK ? 0.2 : 1);
const STEADY_S = Math.round(arg("minutes", QUICK ? 0.5 : 5) * 60);
const SPIKE_S = Math.round(arg("spike", QUICK ? 0 : 2) * 60);
const WORKERS = arg("workers", QUICK ? 3 : 15);
const PREPARE = process.argv.includes("--prepare"); // DB_PREPARE=1: prepared statements through the pooler
const DRAIN_S = 120;
const TIMEOUT_MS = 30_000;
const MAX_IN_FLIGHT = 3000;

/** Requests per second at 1x. */
const RATE = { feed: 100, post: 25, like: 5, suggest: 2, edit: 2, report: 1, upload: 5 };
const READS = new Set(["feed", "post"]);
const HOT_SHARE = 0.3; // share of post-page reads that go to the one hot post
const VICTIMS = 3; // posts that get 5 reports each and must disappear

const log = (m: string) => console.log(`[perf:load] ${m}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const randomIp = () => `10.${1 + Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 256)}.${1 + Math.floor(Math.random() * 250)}`;

// ---------------------------------------------------------------------------
// Measurements
// ---------------------------------------------------------------------------

type Phase = "steady" | "spike" | "drain";
let phase: Phase = "steady";
const samples: Record<string, Record<string, number[]>> = {}; // class -> phase -> ms
const statuses: Record<string, Record<string, number>> = {}; // class -> status -> n
let inFlight = 0;
let dropped = 0;

function record(cls: string, ms: number, status: number) {
  ((samples[cls] ??= {})[phase] ??= []).push(ms);
  const s = (statuses[cls] ??= {});
  s[status] = (s[status] ?? 0) + 1;
}

function pct(a: number[], p: number) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

async function call(cls: string, url: string, init: RequestInit = {}) {
  const t = performance.now();
  inFlight++;
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await r.text();
    record(cls, performance.now() - t, r.status);
    return { status: r.status, headers: r.headers, text };
  } catch {
    record(cls, performance.now() - t, 0); // timeout or connection error
    return null;
  } finally {
    inFlight--;
  }
}

const json = <T>(res: { text: string } | null): T | null => {
  try {
    return res ? (JSON.parse(res.text) as T) : null;
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const env = perfEnv();
  const sql = postgres(env.DATABASE_URL_DIRECT, { max: 3, onnotice: () => {} });
  if (process.argv.includes("--cleanup-only")) {
    await cleanup(sql, env, "earlier runs").finally(() => sql.end());
    return;
  }
  const runTag = `LOAD ${new Date().toISOString().slice(0, 16)}`;
  let app: Awaited<ReturnType<typeof startApp>> | null = null;
  const assets = new Map<string, { completedAt: number; readyMs?: number; failed?: boolean }>();

  try {
    // ---- data the run needs -------------------------------------------------
    const posts = await sql<{ id: string; slug: string; city: string }[]>`
      select l.id, l.slug, l.city_display as city from listings l join maker_profiles p on p.id = l.maker_id
      where l.status = 'published' and p.handle like ${LOAD_PREFIX + "%"}`;
    if (posts.length < 1000) throw new Error(`Only ${posts.length} load posts. Run pnpm perf:seed first.`);
    const [{ live }] = await sql<{ live: number }[]>`select count(*)::int as live from listings where status = 'published'`;

    // The victims become the newest posts, so they sit on the first feed page (earlier runs' victims step back).
    await sql`update listings set published_at = now() - interval '1 day' where published_at > now()`;
    const victims = posts.splice(0, VICTIMS);
    await sql`update listings set published_at = now() + interval '1 hour' where id in ${sql(victims.map((v) => v.id))}`;
    const hot = posts[0];

    const makers = await sql<{ handle: string }[]>`
      select p.handle from maker_profiles p join accounts a on a.id = p.account_id
      where p.handle not like ${LOAD_PREFIX + "%"} and a.verified_phone is not null
        and exists (select 1 from listings l where l.maker_id = p.id and l.status = 'published')
      order by p.handle limit 4`;
    if (!makers.length) throw new Error("No demo makers with live posts. Run pnpm e2e:prepare first.");
    await sql`delete from rate_limits`;

    // One small photo, like a phone upload after the browser's resize (about 70 KB).
    const photo = await sharp({
      create: { width: 1200, height: 1500, channels: 3, background: { r: 120, g: 40, b: 70 } },
    })
      .composite([{ input: Buffer.from(Array.from({ length: 150 * 200 * 3 }, () => Math.floor(Math.random() * 255))), raw: { width: 150, height: 200, channels: 3 }, tile: true, blend: "overlay" }])
      .jpeg({ quality: 70 })
      .toBuffer();

    // ---- start the app ------------------------------------------------------
    log(`starting the app and ${WORKERS} image workers…`);
    // Every query from this PC crosses the internet to the database (~130 ms there and back),
    // so give the app more connections to stand in for the short hop it has in production.
    app = await startApp({ workers: WORKERS, extraEnv: { DB_POOL_MAX: "40", ...(PREPARE ? { DB_PREPARE: "1" } : {}) } });
    const base = app.base;
    const api = (p: string) => `${base}/api/v1${p}`;

    // Sign the demo makers in once and remember their cookies.
    const sessions: { cookie: string; draft: { id: string; used: number } | null; drafting: Promise<void> | null }[] = [];
    for (const m of makers) {
      const r = await fetch(api("/auth/signin"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: seedEmail(m.handle), password: env.SEED_PASSWORD }),
      });
      if (!r.ok) throw new Error(`Couldn't sign in ${m.handle}: ${r.status} ${(await r.text()).slice(0, 200)}`);
      const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
      sessions.push({ cookie, draft: null, drafting: null });
    }

    // Published demo posts the makers will edit (same heading back: a real save, no visible change).
    const editable: { id: string; version: number; heading: string | null; cookie: string; busy: boolean }[] = [];
    for (const s of sessions) {
      const mine = await fetch(api("/me/listings"), { headers: { cookie: s.cookie } }).then((r) => r.json());
      for (const l of mine.items ?? []) {
        if (l.status === "published") editable.push({ id: l.id, version: l.version, heading: l.heading, cookie: s.cookie, busy: false });
      }
    }
    if (!editable.length) throw new Error("The demo makers have no live posts to edit.");

    // Warm-up: one request of each read kind, then the clock starts.
    await fetch(api("/feed")).then((r) => r.text());
    await fetch(api(`/listings/${hot.slug}`)).then((r) => r.text());

    // ---- request kinds ------------------------------------------------------
    const TABS = ["all", "all", "all", "ready_made", "embroidery", "sewing_patterns"];
    const CITIES = ["", "", "", "Abuja", "Abuja", "Lagos", "Kano", "Port Harcourt", "Enugu", "Ibadan"];
    const cursors: string[] = [];
    const likers = Array.from({ length: 300 }, () => ({ ip: randomIp(), cookie: "" }));

    const feed = async () => {
      let qs: string;
      if (cursors.length && Math.random() < 0.3) {
        qs = `cursor=${encodeURIComponent(pick(cursors))}`; // scrolling: next page
      } else {
        const city = pick(CITIES);
        qs = `tab=${pick(TABS)}${city ? `&city=${encodeURIComponent(city)}` : ""}`;
      }
      const page = json<{ nextCursor?: string | null }>(await call("feed", api(`/feed?${qs}`)));
      if (page?.nextCursor && cursors.length < 500) cursors.push(page.nextCursor);
    };

    const post = () => call("post", api(`/listings/${Math.random() < HOT_SHARE ? hot.slug : pick(posts).slug}`));

    const like = async () => {
      const g = pick(likers);
      const r = await call("like", api(`/listings/${Math.random() < 0.2 ? hot.id : pick(posts).id}/like`), {
        method: "PUT",
        headers: { "x-forwarded-for": g.ip, ...(g.cookie ? { cookie: g.cookie } : {}) },
      });
      if (!g.cookie && r) g.cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    };

    // Each suggestion and report comes from a new browser on its own network.
    const suggest = () =>
      call("suggest", api(`/listings/${pick(posts).id}/suggestions`), {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": randomIp() },
        body: JSON.stringify({ body: `${runTag} suggestion: the sleeve would look great a little longer.` }),
      });

    const hiddenAt = new Map<string, number>();
    const report = async (listingId: string, reason = "spam") => {
      const r = await call("report", api(`/listings/${listingId}/reports`), {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": randomIp() },
        body: JSON.stringify({ reason }),
      });
      return r;
    };
    let victimReports = 0;
    const reportOne = () => {
      // The first 15 reports go to the victims (5 each); the rest land on random posts.
      if (victimReports < VICTIMS * 5) {
        const v = victims[Math.floor(victimReports++ / 5)];
        return report(v.id).then(() => {
          if (victimReports % 5 === 0) hiddenAt.set(v.id, Date.now());
        });
      }
      return report(pick(posts).id, "other");
    };

    const edit = async () => {
      const free = editable.filter((e) => !e.busy);
      if (!free.length) return;
      const e = pick(free);
      e.busy = true;
      try {
        const r = await call("edit", api(`/listings/${e.id}`), {
          method: "PATCH",
          headers: { "content-type": "application/json", cookie: e.cookie, "if-match": `"${e.version}"` },
          body: JSON.stringify({ heading: e.heading }),
        });
        const v = json<{ version?: number; details?: { currentVersion?: number } }>(r);
        if (v?.version) e.version = v.version;
        else if (v?.details?.currentVersion) e.version = v.details.currentVersion;
      } finally {
        e.busy = false;
      }
    };

    let uploadTurn = 0;
    const transfer: number[] = [];
    const upload = async () => {
      const s = sessions[uploadTurn++ % sessions.length];
      // A maker fills one draft with up to 10 photos, then starts another.
      while (!s.draft || s.draft.used >= 10) {
        if (!s.drafting) {
          s.drafting = (async () => {
            const d = json<{ id: string }>(
              await call("draft", api("/listings"), {
                method: "POST",
                headers: { "content-type": "application/json", cookie: s.cookie },
                body: JSON.stringify({ heading: runTag }),
              }),
            );
            if (d?.id) s.draft = { id: d.id, used: 0 };
          })().finally(() => (s.drafting = null));
        }
        await s.drafting;
        if (!s.draft) return;
      }
      s.draft.used++;
      const slot = json<{ assetId: string; uploadUrl: string }>(
        await call("reserve", api("/media/uploads"), {
          method: "POST",
          headers: { "content-type": "application/json", cookie: s.cookie },
          body: JSON.stringify({ purpose: "listing", listingId: s.draft.id, contentType: "image/jpeg", byteSize: photo.length }),
        }),
      );
      if (!slot?.uploadUrl) return;
      const t = performance.now();
      const form = new FormData();
      form.append("cacheControl", "3600");
      form.append("", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), "photo.jpg");
      const put = await fetch(slot.uploadUrl, { method: "PUT", headers: { "x-upsert": "false" }, body: form, signal: AbortSignal.timeout(60_000) }).catch(() => null);
      transfer.push(performance.now() - t);
      if (!put?.ok) {
        record("transfer", performance.now() - t, put?.status ?? 0);
        return;
      }
      const done = await call("complete", api(`/media/${slot.assetId}/complete`), {
        method: "POST",
        headers: { "content-type": "application/json", cookie: s.cookie },
        body: "{}",
      });
      if (done && done.status < 300) assets.set(slot.assetId, { completedAt: Date.now() });
    };

    const kinds: Record<keyof typeof RATE, () => Promise<unknown>> = { feed, post, like, suggest, edit, report: reportOne, upload };

    // ---- background watchers ------------------------------------------------
    const health: { t: number; phase: Phase; dbMs: number; queueAge: number; inFlight: number }[] = [];
    const visible: { id: string; hiddenAt: number; feedGoneMs?: number; postGoneMs?: number }[] = [];
    let watching = true;
    const t0 = Date.now();

    const watchHealth = (async () => {
      while (watching) {
        const h = json<{ dbMs: number; imageQueueAgeSeconds: number }>(await call("health", api("/health")));
        if (typeof h?.dbMs === "number") health.push({ t: Math.round((Date.now() - t0) / 1000), phase, dbMs: h.dbMs, queueAge: Number(h.imageQueueAgeSeconds) || 0, inFlight });
        await sleep(5000);
      }
    })();

    const watchMedia = (async () => {
      while (watching) {
        const waiting = [...assets].filter(([, a]) => a.readyMs === undefined && !a.failed).map(([id]) => id);
        if (waiting.length) try {
          const rows = await sql<{ id: string; state: string }[]>`
            select id, state from media_assets where id in ${sql(waiting)} and state in ('ready', 'failed')`;
          const now = Date.now();
          for (const r of rows) {
            const a = assets.get(r.id)!;
            if (r.state === "ready") a.readyMs = now - a.completedAt;
            else a.failed = true;
          }
        } catch {
          /* a dropped connection to the database: try again on the next round */
        }
        await sleep(2000);
      }
    })();

    const watchVictims = (async () => {
      while (watching) {
        for (const [id, at] of hiddenAt) {
          let v = visible.find((x) => x.id === id);
          if (!v) visible.push((v = { id, hiddenAt: at }));
          const slug = victims.find((x) => x.id === id)!.slug;
          if (v.feedGoneMs === undefined) {
            const page = await fetch(api("/feed")).then((r) => r.json()).catch(() => null);
            if (page && !JSON.stringify(page).includes(id)) v.feedGoneMs = Date.now() - at;
          }
          if (v.postGoneMs === undefined) {
            const r = await fetch(api(`/listings/${slug}`)).catch(() => null);
            if (r?.status === 404) v.postGoneMs = Date.now() - at;
          }
        }
        await sleep(1000);
      }
    })();

    // ---- the run ------------------------------------------------------------
    const pending = new Set<Promise<unknown>>();
    const runPhase = async (name: Phase, seconds: number, readMul: number) => {
      phase = name;
      log(`${name}: ${seconds} s at ${readMul}x reads${SCALE !== 1 ? ` (scale ${SCALE})` : ""}`);
      const start = performance.now();
      const owed: Record<string, number> = {};
      let lastReport = start;
      while (performance.now() - start < seconds * 1000) {
        const now = performance.now();
        const elapsed = (now - start) / 1000;
        for (const [k, rate] of Object.entries(RATE)) {
          const target = Math.floor(elapsed * rate * SCALE * (READS.has(k) ? readMul : 1));
          while ((owed[k] ?? 0) < target) {
            owed[k] = (owed[k] ?? 0) + 1;
            if (inFlight >= MAX_IN_FLIGHT) {
              dropped++;
              continue;
            }
            const p = kinds[k as keyof typeof RATE]().catch(() => {});
            pending.add(p);
            p.finally(() => pending.delete(p));
          }
        }
        if (now - lastReport > 30_000) {
          lastReport = now;
          const f = samples.feed?.[name] ?? [];
          const d = samples.post?.[name] ?? [];
          log(`  ${Math.round(elapsed)} s: feed p95 ${Math.round(pct(f.slice(-3000), 95))} ms, post p95 ${Math.round(pct(d.slice(-1000), 95))} ms, in flight ${inFlight}, photos ready ${[...assets.values()].filter((a) => a.readyMs !== undefined).length}/${assets.size}`);
        }
        await sleep(10);
      }
    };

    await runPhase("steady", STEADY_S, 1);
    if (SPIKE_S > 0) await runPhase("spike", SPIKE_S, 3);
    phase = "drain";
    log(`waiting for requests in flight and photos still being resized (up to ${DRAIN_S} s)…`);
    await Promise.allSettled([...pending]);
    const drainEnd = Date.now() + DRAIN_S * 1000;
    while (Date.now() < drainEnd && [...assets.values()].some((a) => a.readyMs === undefined && !a.failed)) await sleep(2000);
    await sleep(3000);
    watching = false;
    await Promise.all([watchHealth, watchMedia, watchVictims]);

    // ---- report -------------------------------------------------------------
    // What the server logged as errors, grouped (no request bodies or secrets, just the kind).
    const serverErrors: Record<string, number> = {};
    for (const m of app.log().matchAll(/(QUEUE_TIMEOUT|CONNECT_TIMEOUT|CONNECTION_\w+|ECONNRESET|ETIMEDOUT|MaxClients\w*|too many \w+|timeout exceeded[^\n]{0,40}|unhandled error[^\n]{0,60})/gi)) {
      serverErrors[m[1]] = (serverErrors[m[1]] ?? 0) + 1;
    }
    const all = (cls: string) => Object.values(samples[cls] ?? {}).flat();
    const fails = (cls: string) => Object.entries(statuses[cls] ?? {}).filter(([s]) => Number(s) >= 500 || Number(s) === 0).reduce((n, [, c]) => n + c, 0);
    const total = (cls: string) => Object.values(statuses[cls] ?? {}).reduce((n, c) => n + c, 0);
    const row = (cls: string, ph?: Phase) => {
      const a = ph ? (samples[cls]?.[ph] ?? []) : all(cls);
      return { n: a.length, p50: Math.round(pct(a, 50)), p95: Math.round(pct(a, 95)), p99: Math.round(pct(a, 99)) };
    };
    const WRITE_CLASSES = ["like", "suggest", "edit", "report", "draft", "reserve", "complete"];
    const writes = WRITE_CLASSES.flatMap(all);
    const classes = ["feed", "post", ...WRITE_CLASSES, "health"];
    const sent = classes.reduce((n, c) => n + total(c), 0);
    const failed = classes.reduce((n, c) => n + fails(c), 0);
    const ready = [...assets.values()].filter((a) => a.readyMs !== undefined).map((a) => a.readyMs!);
    const stuck = [...assets.values()].filter((a) => a.readyMs === undefined && !a.failed).length;
    const photoFailed = [...assets.values()].filter((a) => a.failed).length;

    const checks = [
      { name: "Feed p95 < 500 ms", value: row("feed").p95, ok: row("feed").p95 < 500 },
      { name: "Post page p95 < 500 ms", value: row("post").p95, ok: row("post").p95 < 500 },
      { name: "Writes p95 < 750 ms", value: Math.round(pct(writes, 95)), ok: pct(writes, 95) < 750 },
      { name: "Server errors < 1%", value: Number(((failed / Math.max(1, sent)) * 100).toFixed(2)), ok: failed / Math.max(1, sent) < 0.01 },
      { name: "Photo ready p95 < 60 s", value: Math.round(pct(ready, 95) / 100) / 10, ok: pct(ready, 95) < 60_000 && stuck === 0 },
      {
        name: "Reported posts stop showing",
        value: visible.map((v) => `${v.feedGoneMs ?? "never"}/${v.postGoneMs ?? "never"} ms`).join(", "),
        ok: visible.length === VICTIMS && visible.every((v) => v.feedGoneMs !== undefined && v.postGoneMs !== undefined),
      },
    ];

    console.log("");
    console.log(`Live posts: ${live}. Steady ${STEADY_S} s${SPIKE_S ? ` + spike ${SPIKE_S} s` : ""}, scale ${SCALE}, ${WORKERS} image workers, prepared statements ${PREPARE ? "on" : "off"}.`);
    console.log("");
    console.log("Kind        phase    requests    p50     p95     p99   errors");
    for (const cls of classes) {
      for (const ph of ["steady", "spike", "drain"] as Phase[]) {
        const r = row(cls, ph);
        if (!r.n) continue;
        console.log(`${cls.padEnd(11)} ${ph.padEnd(7)} ${String(r.n).padStart(9)} ${String(r.p50).padStart(6)} ${String(r.p95).padStart(7)} ${String(r.p99).padStart(7)}`);
      }
      const e = fails(cls);
      if (e) console.log(`${"".padEnd(11)} ${"".padEnd(7)} ${"".padStart(9)} ${"".padStart(6)} ${"".padStart(7)} ${"".padStart(7)}   ${e} (status ${JSON.stringify(statuses[cls])})`);
    }
    console.log("");
    console.log(`Photos: ${assets.size} uploaded, ${ready.length} ready (p50 ${(pct(ready, 50) / 1000).toFixed(1)} s, p95 ${(pct(ready, 95) / 1000).toFixed(1)} s), ${photoFailed} failed, ${stuck} not done. File transfer p95 ${Math.round(pct(transfer, 95))} ms.`);
    const dbMs = health.map((h) => h.dbMs);
    console.log(`Database round trip from the app (health): p50 ${pct(dbMs, 50)} ms, p95 ${pct(dbMs, 95)} ms. Max photo queue age ${Math.max(0, ...health.map((h) => h.queueAge))} s.`);
    if (Object.keys(serverErrors).length) console.log(`Server errors logged: ${JSON.stringify(serverErrors)}`);
    if (dropped) console.log(`Load generator skipped ${dropped} requests (more than ${MAX_IN_FLIGHT} in flight).`);
    console.log("");
    for (const c of checks) console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name.padEnd(30)} ${c.value}`);

    mkdirSync("perf/results", { recursive: true });
    const file = `perf/results/load-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.json`;
    const summary: Record<string, unknown> = {};
    for (const cls of classes) summary[cls] = { all: row(cls), steady: row(cls, "steady"), spike: row(cls, "spike"), statuses: statuses[cls] };
    writeFileSync(
      file,
      JSON.stringify(
        {
          config: { steadySeconds: STEADY_S, spikeSeconds: SPIKE_S, scale: SCALE, workers: WORKERS, rates: RATE, dbPoolMax: 40, prepare: PREPARE, livePosts: live },
          serverErrors,
          summary,
          writes: { n: writes.length, p95: Math.round(pct(writes, 95)) },
          photos: { uploaded: assets.size, ready: ready.length, failed: photoFailed, stuck, p50: pct(ready, 50), p95: pct(ready, 95), transferP95: pct(transfer, 95) },
          victims: visible,
          health,
          dropped,
          checks,
        },
        null,
        1,
      ),
    );
    log(`saved ${file}`);
    process.exitCode = checks.every((c) => c.ok) ? 0 : 1;
  } finally {
    await app?.stop();
    await cleanup(sql, env, runTag).catch((e) => log(`cleanup failed: ${e instanceof Error ? e.message : e}`));
    await sql.end();
  }
}

/** Removes this run's drafts, photos (rows and files), suggestions and rate limits. */
async function cleanup(sql: postgres.Sql, env: Record<string, string>, runTag: string) {
  const drafts = (await sql<{ id: string }[]>`select id from listings where heading like 'LOAD 20%'`).map((r) => r.id);
  const files = drafts.length
    ? await sql<{ id: string; original_key: string; variants: Record<string, string> | null }[]>`
        select id, original_key, variants from media_assets where listing_id in ${sql(drafts)}`
    : [];
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const originals = files.map((f) => f.original_key);
  const variants = files.flatMap((f) => Object.values(f.variants ?? {}));
  for (const [bucket, keys] of [
    [env.MEDIA_ORIGINALS_BUCKET, originals],
    [env.MEDIA_PUBLIC_BUCKET, variants],
  ] as const) {
    for (let i = 0; i < keys.length; i += 500) {
      const { error } = await admin.storage.from(bucket).remove(keys.slice(i, i + 500));
      if (error) throw new Error(`Couldn't delete files from ${bucket}: ${error.message}`);
    }
  }
  if (files.length) await sql`delete from jobs where payload->>'assetId' in ${sql(files.map((f) => f.id))}`;
  if (drafts.length) await sql`delete from listings where id in ${sql(drafts)}`; // cascades to media rows
  const s = await sql`delete from suggestions where body like 'LOAD 20%' returning id`;
  await sql`delete from rate_limits`;
  log(`cleaned up ${drafts.length} drafts, ${files.length} photos (${originals.length + variants.length} files), ${s.length} suggestions (${runTag})`);
}

main().catch((e) => {
  console.error(`[perf:load] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
