# Fashionista

Fashionista brings the fashion ecosystem into one place. Designers, tailors, embroiderers, and other makers post work once; shoppers discover who made it and can ask for that exact look or reserve a ready-made piece. The first release tests whether that connection is valuable before adding checkout or a full social network.

**Status:** V1. A pilot in Abuja is planned.

## What's in V1

- **Shoppers (no account):** a photo and video feed with category and city filters, search, post pages, maker pages, likes, suggestions, reports, and Enquire by WhatsApp, phone or Instagram.
- **Makers:** email and password sign-in; phone verification (Tier 1) before a post can go live; a studio to create posts, upload photos and one short video per post, set prices, credit another maker's design, and edit or take posts offline.
- **Fashionista team:** a review desk for posts hidden by reports (five reports hide a post) and for reported suggestions. Restoring or removing a post notifies its maker.

## Stack

- Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4
- Supabase: Postgres, Auth and Storage
- Drizzle ORM on postgres.js
- Photo processing (resizing uploads to WebP with sharp) through a job queue, run inside the web app; a separate worker (`worker/index.ts`) is optional
- Video (one per post, up to a minute): uploaded straight to Cloudflare R2, compressed to 720p H.264 MP4 by ffmpeg on our own small server (`worker/video.ts`), served from R2
- Phone verification: a free WhatsApp check confirmed by staff, or Sendchamp text codes; console mode in development
- Vitest for unit tests, Playwright for browser tests

## Project layout

```
src/app/              pages, and the API under /api/v1
src/components/       UI
src/server/modules/   business logic: catalog, media, engagement, moderation, makers, phone, jobs
src/server/db/        schema and database client
worker/               optional standalone photo worker; the video compressor (video.ts)
deploy/               systemd service for the video compressor
mobile/               the Android app (Expo): the live site in a full-screen app; see mobile/README.md
db/migrations/        SQL migrations, applied in order
scripts/              migrate, seed, storage setup
tests/                Vitest suite (runs against a test database)
e2e/                  Playwright release checks and the responsiveness check
perf/                 speed and load tests
```

## Getting started

Requires Node.js 20.9 or later and pnpm.

1. Install packages: `pnpm install`
2. Copy `.env.example` to `.env.local` and fill it in. It explains every variable. Keep `SUPABASE_SECRET_KEY` and `SENDCHAMP_API_KEY` on the server; never expose them to the browser.
3. Create the storage buckets: `pnpm storage:setup`
4. Apply migrations: `pnpm db:migrate`
5. Optional demo data: `pnpm db:seed`, then `pnpm db:seed-photos` for demo photos (credits in `scripts/seed/CREDITS.md`)
6. Run the app: `pnpm dev`

Photos are processed by the app itself, right after each upload. Videos need R2 (the `R2_*` settings) and the compressor: with ffmpeg installed, run `pnpm video-worker` in a second terminal. Without the `R2_*` settings, video uploads are switched off. To test the standalone worker instead, set `PHOTO_WORKER=external` and run `pnpm worker` in a second terminal.

In development, phone codes are printed in the server log (`SMS_PROVIDER=console`). Console mode is refused in production unless `ALLOW_CONSOLE_SMS=1`. There are two real options:

- `SMS_PROVIDER=whatsapp` (free): the maker gets a 6-digit code and a button that opens WhatsApp with the message ready, addressed to `WHATSAPP_VERIFY_NUMBER`. They send it from WhatsApp on the number they're verifying. A staff member opens the review desk's Phones tab, checks the message came from that number, and types in the code. The code must match, so staff can't pass a check without the maker's message. Checks last 3 days.
- `SMS_PROVIDER=sendchamp`: Sendchamp texts the code and the maker types it in. Needs a funded Sendchamp account.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm worker` | Standalone photo worker (optional; see `PHOTO_WORKER`) |
| `pnpm video-worker` | Video compressor (needs ffmpeg and the `R2_*` settings) |
| `pnpm video-worker:build` | Bundle the compressor into `dist/video-worker.mjs`, the one file the server runs |
| `pnpm lint`, `pnpm typecheck` | ESLint and TypeScript |
| `pnpm db:migrate` | Apply new migrations from `db/migrations/` |
| `pnpm db:seed`, `db:reseed`, `db:seed-logins`, `db:seed-photos` | Demo data |
| `pnpm storage:setup` | Create the storage buckets |
| `pnpm test` | Unit tests |
| `pnpm test:e2e` | Browser release checks and the responsiveness check |
| `pnpm test:responsive` | Responsiveness check only |
| `pnpm perf:seed`, `perf:build`, `perf:speed`, `perf:load` | Speed and load tests |

## Testing

All tests use a **separate Supabase project**, never the app's. The unit tests wipe every table on each run. The test setup refuses to start if it is pointed at the app project.

Add these to `.env.local`:

- `TEST_DATABASE_URL`: the test project's session pooler (port 5432)
- `E2E_SUPABASE_URL`, `E2E_SUPABASE_PUBLISHABLE_KEY`, `E2E_SUPABASE_SECRET_KEY`: the test project's API settings

**Unit tests** (`pnpm test`) cover accounts, discovery, publishing, photos, likes and suggestions, moderation, and phone verification, against the test database.

**Browser tests** (`pnpm test:e2e`) prepare the test project first: buckets, migrations, demo data if missing, cleanup of earlier runs, and a production build. Then they run the built app and the worker on a phone-sized screen:

1. Find a post by category and city, and enquire on WhatsApp.
2. Publish a post, edit it, take it offline.
3. A failed upload keeps the draft; guest suggestions.
4. Five reports hide a post; the review desk restores it.
5. A maker's verified phone number never appears on public pages.

**Responsiveness check** (`pnpm test:responsive`) opens 12 screens (public, studio and review desk) at 320, 360, 390, 768, 1024 and 1440 px. It fails if a page scrolls sideways, text spills out of its box, or a word is split across two lines. It lists tap targets under 24 px as warnings. It writes `responsive-report/index.html` with a screenshot of every screen at every width, for a manual review.

## Speed and load tests

These also run against the test project.

```
pnpm perf:seed      # add 10,000 demo posts (pnpm perf:seed --remove takes them out)
pnpm perf:build     # production build for the perf runs
pnpm perf:speed     # first screen on a mid-range phone over 4G; target under 3 seconds
pnpm perf:load      # pilot traffic for 5 minutes, then a 3x read spike for 2 minutes
```

`perf:load` options: `--quick` (30 s at 20%), `--prepare` (prepared statements), `--workers N`, `--cleanup-only` (remove what an interrupted run left behind). Set `PERF_DATABASE_URL` to point it at a database next to the machine running it. Results are written to `perf/results/`.

Load tests run from a home computer measure that computer's internet link to the database more than the app itself. Test from the database's region for a real pass or fail.

## Running in production

- **Database connections:** the app uses Supabase's transaction pooler (`DATABASE_URL`, port 6543); photo processing uses it too. Migrations and other scripts use `DATABASE_URL_DIRECT`. `DB_POOL_MAX` sets connections per app process (default 10).
- **Prepared statements:** `DB_PREPARE=1` makes each query one round trip instead of two. It worked through the pooler on the test project; try it on the app project before turning it on there.
- **Stuck transactions:** migration 0007 makes the database end any session left idle inside a transaction after 30 seconds, so a crashed app process can't keep posts locked.
- **Feed cache:** the feed is cached briefly. Routine edits refresh it in the background; hiding, removing or unpublishing a post clears it at once.
- **Rate limits:** per-IP limits read `X-Forwarded-For`. Host the app behind a proxy that sets this header itself, such as Vercel, so it can't be faked.
- **Photo processing:** each upload queues a job, and the app processes it right after responding (Next's `after()`). That is best-effort, so the queue makes it reliable: while the studio waits for a photo it checks every few seconds, and each check nudges the queue again; failed attempts are retried with backoff; jobs cut off mid-run are picked up again after 2 minutes; and a daily housekeeping call (`/api/v1/cron/housekeeping`, run by Vercel Cron) clears anything left over. If uploads grow to the point where the photo queue age (shown by `/api/v1/health`) keeps rising, run `pnpm worker` on its own host and set `PHOTO_WORKER=external` on the app.

- **Video:** the browser uploads the original straight to R2 with a signed link that only accepts the declared type and size (up to 200 MB). The compressor on our server takes `media.video` jobs from the same queue (one at a time), checks the length (up to 60 seconds), makes a 720p H.264 MP4 with no metadata (phones store the recording location there) plus a WebP poster, uploads both and deletes the original. A 60-second video takes a few minutes on a small server. While working it updates the job every 20 seconds so the stuck-job sweep leaves it alone. The feed shows the poster and loads the video only when tapped.

## Deploying

The app runs on Vercel, including photo processing. Video needs two more things: a Cloudflare R2 bucket, and the compressor on a small Linux server of ours.

### Before the first deploy

1. **Database:** run `pnpm db:migrate` against the app project, so every migration up to 0008 is applied.
2. **Storage:** run `pnpm storage:setup` once against the app project to create the two photo buckets.
3. **Supabase Auth** (Authentication → URL configuration):
   - Set Site URL to the live address, for example `https://fashionista.vercel.app`.
   - Add `https://<live address>/auth/callback` to Redirect URLs. Sign-up and password-reset links come back there.
   - To let preview deployments sign people in too, also add `https://*-<vercel-team>.vercel.app/auth/callback`.
4. **Email:** Supabase's built-in email sends only a few messages an hour. Set up your own SMTP provider (Authentication → Emails → SMTP settings) before inviting makers, or sign-up and reset emails will stop arriving.
5. **Phone checks:** for the pilot, use the free WhatsApp check (`SMS_PROVIDER=whatsapp`). Choose the WhatsApp number makers will message, and make sure someone on the team checks the review desk's Phones tab at least daily: makers can't put posts live until their phone is verified. Switch to Sendchamp later if staff checks become too much work.

### Vercel

- Import the GitHub repository. Vercel detects Next.js and pnpm (from `packageManager`). If the install step fails on the pnpm version, add the environment variable `ENABLE_EXPERIMENTAL_COREPACK=1`.
- `vercel.json` pins the functions to Frankfurt (`fra1`), next to the database. Without it, Vercel runs them in Washington, D.C. and every query crosses the Atlantic.
- Vercel's free Hobby plan is for non-commercial use only. Move to Pro before the marketplace earns money.
- Environment variables (Settings → Environment Variables):

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | app project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app project publishable key |
| `SUPABASE_SECRET_KEY` | app project secret key (server only, never prefix with `NEXT_PUBLIC_`) |
| `DATABASE_URL` | transaction pooler, port 6543 |
| `DATABASE_URL_DIRECT` | session pooler or direct connection |
| `GUEST_TOKEN_SECRET` | a new random value, at least 32 characters; don't reuse the development one |
| `NEXT_PUBLIC_SITE_URL` | the live address, no trailing slash |
| `MEDIA_ORIGINALS_BUCKET`, `MEDIA_PUBLIC_BUCKET` | only if the bucket names differ from the defaults |
| `SMS_PROVIDER` | `whatsapp` for the pilot (or `sendchamp`) |
| `WHATSAPP_VERIFY_NUMBER` | the team's WhatsApp number, e.g. `+2348030000000` (with `whatsapp`) |
| `SENDCHAMP_API_KEY`, `SENDCHAMP_SENDER`, `SENDCHAMP_CHANNEL` | from the Sendchamp dashboard (with `sendchamp` only) |
| `SUPPORT_WHATSAPP`, `SUPPORT_EMAIL` | optional; the contact shown on `/help` (WhatsApp falls back to `WHATSAPP_VERIFY_NUMBER`) |
| `CRON_SECRET` | a new random value, at least 16 characters; Vercel sends it with the daily housekeeping call |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | Cloudflare R2, for video (leave unset to switch video off) |
| `DB_POOL_MAX` | optional; leave unset at first |

Changing a `NEXT_PUBLIC_` variable only takes effect after a new deploy.

### Optional: a separate photo worker

Only needed if uploads outgrow processing inside the app.

- The host must run it as a background worker, not a web service: it opens no port, so hosts waiting for one (such as a Render web service) mark the deploy as failed. On Render that means a Background Worker, which is a paid plan.
- Build command: `pnpm install`. Start command: `pnpm worker`.
- Environment variables: `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `GUEST_TOKEN_SECRET` (the same values as on Vercel), plus the bucket names if you changed them.
- Pick a region in or near Frankfurt, and set `PHOTO_WORKER=external` on Vercel.

### Video: Cloudflare R2

1. Create a bucket (e.g. `fashionista-media`) and an API token with **Object Read & Write** on that bucket only.
2. **CORS** (bucket → Settings → CORS policy), so browsers can upload:
   ```json
   [{ "AllowedOrigins": ["https://<live address>", "http://localhost:3000"],
      "AllowedMethods": ["PUT", "GET", "HEAD"], "AllowedHeaders": ["content-type"],
      "ExposeHeaders": ["etag"], "MaxAgeSeconds": 3600 }]
   ```
3. **Lifecycle rule** (bucket → Settings → Object lifecycle rules): delete objects with prefix `incoming/` after 1 day. That's where originals wait for the compressor; it deletes them itself, the rule catches uploads nobody finished.
4. **Public address:** for testing, turn on the bucket's r2.dev address. For real traffic connect your own domain (bucket → Settings → Custom domains); Cloudflare rate-limits r2.dev. Put the address in `R2_PUBLIC_URL`.

### Video: the compressor

Any small Linux server with ffmpeg and Node.js 22 works (ours: AWS t3.micro, Ubuntu 24.04, 2 GB swap). It only makes outgoing connections, so it needs no open port.

1. Build the single file: `pnpm video-worker:build`, then copy `dist/video-worker.mjs` to `/opt/fashionista/` on the server.
2. Settings in `/etc/fashionista/video.env` (owner `root`, group `fashionista`, mode `640`): `DATABASE_URL` (the same transaction pooler address as Vercel) and the five `R2_*` values.
3. Install the service: copy `deploy/fashionista-video.service` to `/etc/systemd/system/`, then `systemctl daemon-reload && systemctl enable --now fashionista-video`. It runs as the unprivileged `fashionista` user inside `fashionista.slice`, which caps its CPU and memory.
4. Logs: `journalctl -u fashionista-video -f`. To update, copy the new file and `systemctl restart fashionista-video` (it finishes the current video first).

### After deploying

1. Open `/api/v1/health`. It should show `"ok": true`, a `dbMs` of a few milliseconds (a large number means the app isn't running in Frankfurt), and an `imageQueueAgeSeconds` near 0.
2. Sign up as a maker, check the confirmation email arrives, verify a phone (send the WhatsApp code, then confirm it from the review desk's Phones tab), and upload a photo. The photo should finish processing within a minute.
3. Publish a post and check it appears on the home feed. Then hide it from the review desk and check it disappears straight away.
4. The feed cache lives in each server instance's memory. On Vercel instances come and go, so watch home feed speed in the first weeks. If it is often slow, try Next's `"use cache: remote"`.
