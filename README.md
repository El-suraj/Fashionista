# Fashionista

Fashionista brings the fashion ecosystem into one place. Designers, tailors, embroiderers, and other makers post work once; shoppers discover who made it and can ask for that exact look or reserve a ready-made piece. The first release tests whether that connection is valuable before adding checkout or a full social network.

**Status:** V1. A pilot in Abuja is planned.

## What's in V1

- **Shoppers (no account):** a photo feed with category and city filters, search, post pages, maker pages, likes, suggestions, reports, and Enquire by WhatsApp, phone or Instagram.
- **Makers:** email and password sign-in; phone verification (Tier 1) before a post can go live; a studio to create posts, upload photos, set prices, credit another maker's design, and edit or take posts offline.
- **Fashionista team:** a review desk for posts hidden by reports (five reports hide a post) and for reported suggestions. Restoring or removing a post notifies its maker.

## Stack

- Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4
- Supabase: Postgres, Auth and Storage
- Drizzle ORM on postgres.js
- A separate image worker (`worker/index.ts`) that resizes uploads to WebP with sharp
- Sendchamp for phone verification codes; free console mode in development
- Vitest for unit tests, Playwright for browser tests

## Project layout

```
src/app/              pages, and the API under /api/v1
src/components/       UI
src/server/modules/   business logic: catalog, media, engagement, moderation, makers, phone, jobs
src/server/db/        schema and database client
worker/               image worker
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
6. Run the app and the image worker in two terminals:
   ```
   pnpm dev
   pnpm worker
   ```

Photos stay "processing" until the worker is running.

In development, phone codes are printed in the server log (`SMS_PROVIDER=console`). Set `SMS_PROVIDER=sendchamp` with a funded Sendchamp account to send real codes. Console mode is refused in production unless `ALLOW_CONSOLE_SMS=1`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `build` / `start` | Next.js |
| `pnpm worker` | Image worker |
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

- **Database connections:** the app uses Supabase's transaction pooler (`DATABASE_URL`, port 6543); scripts and the worker use `DATABASE_URL_DIRECT`. `DB_POOL_MAX` sets connections per app process (default 10).
- **Prepared statements:** `DB_PREPARE=1` makes each query one round trip instead of two. It worked through the pooler on the test project; try it on the app project before turning it on there.
- **Stuck transactions:** migration 0007 makes the database end any session left idle inside a transaction after 30 seconds, so a crashed app process can't keep posts locked.
- **Feed cache:** the feed is cached briefly. Routine edits refresh it in the background; hiding, removing or unpublishing a post clears it at once.
- **Rate limits:** per-IP limits read `X-Forwarded-For`. Host the app behind a proxy that sets this header itself, such as Vercel, so it can't be faked.
- **Image worker:** run it as its own long-lived process. Add workers if the photo queue age (shown by `/api/v1/health`) keeps rising.
