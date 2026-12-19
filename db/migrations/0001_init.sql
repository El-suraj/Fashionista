-- Fashionista V1 — initial schema
-- Source of truth: 13 Dec 2026 Decision Record + Developer Handoff.
-- No stock counter, no sold state, no reservations; Design is optional.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type account_role      as enum ('maker', 'moderator');
create type specialty         as enum ('tailor', 'designer', 'embroiderer', 'pattern_maker', 'other');
create type contact_kind      as enum ('whatsapp', 'phone', 'instagram', 'other_link');
create type listing_status    as enum ('draft', 'published', 'hidden_for_review', 'removed');
create type selling_type      as enum ('ready_made', 'made_to_order');
create type price_kind        as enum ('fixed', 'starting', 'quote');
create type price_covers      as enum ('complete_garment', 'sewing_labour', 'design_embroidery', 'pattern');
create type listing_tag       as enum ('embroidery', 'sewing_patterns');
create type media_purpose     as enum ('listing', 'logo');
create type media_kind        as enum ('image', 'video');
create type media_state       as enum ('pending', 'processing', 'ready', 'failed');
create type suggestion_state  as enum ('pending', 'approved', 'rejected', 'hidden');
create type report_reason     as enum ('spam', 'offensive', 'not_original', 'misleading', 'other');
create type case_state        as enum ('open', 'restored', 'removed');
create type notice_kind       as enum ('listing_hidden', 'listing_restored', 'listing_removed');
create type job_state         as enum ('queued', 'running', 'done', 'failed');

-- ---------------------------------------------------------------------------
-- Accounts & makers
-- ---------------------------------------------------------------------------
create table accounts (
  id                 uuid primary key default gen_random_uuid(),
  auth_user_id       uuid not null unique,            -- Supabase auth.users.id (no FK: we can leave Supabase later)
  role               account_role not null default 'maker',
  verified_phone     text,                             -- PRIVATE: never in public payloads
  phone_verified_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table maker_profiles (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null unique references accounts(id) on delete cascade,
  handle         text not null unique check (handle ~ '^[a-z0-9_.]{3,30}$'),
  display_name   text not null check (char_length(display_name) between 2 and 60),
  city_display   text not null check (char_length(city_display) between 2 and 60),
  city_norm      text not null,
  specialties    specialty[] not null check (cardinality(specialties) >= 1),
  logo_asset_id  uuid,                                 -- FK added after media_assets
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Public contact preferences — deliberately separate from accounts.verified_phone
create table maker_contacts (
  id          uuid primary key default gen_random_uuid(),
  maker_id    uuid not null references maker_profiles(id) on delete cascade,
  kind        contact_kind not null,
  value       text not null check (char_length(value) between 2 and 200),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
-- one WhatsApp / phone / Instagram each; other links may repeat
create unique index maker_contacts_one_per_primary_kind
  on maker_contacts (maker_id, kind) where kind in ('whatsapp', 'phone', 'instagram');

-- ---------------------------------------------------------------------------
-- Designs (optional credit; never ownership)
-- ---------------------------------------------------------------------------
create table designs (
  id                   uuid primary key default gen_random_uuid(),
  created_by_maker_id  uuid not null references maker_profiles(id) on delete cascade,
  title                text not null check (char_length(title) between 2 and 80),
  credited_maker_id    uuid references maker_profiles(id) on delete set null,
  credited_name        text check (char_length(credited_name) between 2 and 80),
  created_at           timestamptz not null default now(),
  constraint designs_has_credit check (credited_maker_id is not null or credited_name is not null)
);

-- ---------------------------------------------------------------------------
-- Listings
-- ---------------------------------------------------------------------------
create table listings (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  maker_id       uuid not null references maker_profiles(id) on delete cascade,
  design_id      uuid references designs(id) on delete set null,
  heading        text check (char_length(heading) <= 80),
  description    text check (char_length(description) <= 256),
  selling_type   selling_type,
  price_kind     price_kind,
  amount_minor   bigint check (amount_minor >= 0),
  currency       char(3) not null default 'NGN',
  price_covers   price_covers,
  city_display   text check (char_length(city_display) between 2 and 60),
  city_norm      text,
  status         listing_status not null default 'draft',
  version        int not null default 1,
  review_cycle   int not null default 0,
  report_count   int not null default 0 check (report_count >= 0),
  like_count     int not null default 0 check (like_count >= 0),
  published_at   timestamptz,
  hidden_at      timestamptz,
  removed_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  -- fixed / starting need an amount; quote must not have one
  constraint listings_amount_matches_kind check (
    price_kind is null
    or (price_kind in ('fixed', 'starting') and amount_minor is not null)
    or (price_kind = 'quote' and amount_minor is null)
  ),
  -- anything that has ever left draft must carry the publish essentials
  constraint listings_publishable_fields check (
    status = 'draft'
    or (price_kind is not null and price_covers is not null
        and city_norm is not null and city_display is not null and published_at is not null)
  )
);

create table listing_tags (
  listing_id  uuid not null references listings(id) on delete cascade,
  tag         listing_tag not null,
  primary key (listing_id, tag)
);

-- Feed: public rows only, newest first, cursor = (published_at, id)
create index listings_feed_idx
  on listings (published_at desc, id desc) where status = 'published';
create index listings_feed_city_idx
  on listings (city_norm, published_at desc, id desc) where status = 'published';
create index listings_feed_ready_made_idx
  on listings (published_at desc, id desc) where status = 'published' and selling_type = 'ready_made';
create index listings_maker_idx on listings (maker_id, published_at desc);
create index listings_search_trgm_idx
  on listings using gin ((coalesce(heading, '') || ' ' || coalesce(description, '')) extensions.gin_trgm_ops)
  where status = 'published';
create index listings_city_trgm_idx
  on listings using gin (city_norm extensions.gin_trgm_ops) where status = 'published';
create index listing_tags_tag_idx on listing_tags (tag, listing_id);

-- ---------------------------------------------------------------------------
-- Media
-- ---------------------------------------------------------------------------
create table media_assets (
  id              uuid primary key default gen_random_uuid(),
  maker_id        uuid not null references maker_profiles(id) on delete cascade,
  listing_id      uuid references listings(id) on delete cascade,
  purpose         media_purpose not null,
  kind            media_kind not null default 'image',
  state           media_state not null default 'pending',
  original_key    text not null unique,
  content_type    text not null,
  byte_size       int not null check (byte_size > 0),
  width           int,
  height          int,
  variants        jsonb,           -- { "320": "key", "640": "key", "1080": "key" }
  alt_text        text check (char_length(alt_text) <= 200),
  sort_order      int not null default 0,
  failure_reason  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint media_listing_purpose check ((purpose = 'listing') = (listing_id is not null)),
  constraint media_ready_has_variants check (state <> 'ready' or variants is not null)
);
create index media_listing_idx on media_assets (listing_id, sort_order) where listing_id is not null;

alter table maker_profiles
  add constraint maker_profiles_logo_fk foreign key (logo_asset_id) references media_assets(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Guest engagement (guest_hash = HMAC of an opaque browser cookie; not a person)
-- ---------------------------------------------------------------------------
create table likes (
  listing_id  uuid not null references listings(id) on delete cascade,
  guest_hash  text not null,
  created_at  timestamptz not null default now(),
  primary key (listing_id, guest_hash)
);

create table suggestions (
  id                     uuid primary key default gen_random_uuid(),
  listing_id             uuid not null references listings(id) on delete cascade,
  body                   text not null check (char_length(body) between 2 and 500),
  state                  suggestion_state not null default 'pending',
  guest_hash             text not null,
  created_at             timestamptz not null default now(),
  decided_at             timestamptz,
  decided_by_account_id  uuid references accounts(id) on delete set null
);
create index suggestions_listing_state_idx on suggestions (listing_id, state, created_at desc);

-- ---------------------------------------------------------------------------
-- Reports & moderation
-- ---------------------------------------------------------------------------
create table reports (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references listings(id) on delete cascade,
  review_cycle  int not null,
  guest_hash    text not null,
  reason        report_reason not null,
  details       text check (char_length(details) <= 300),
  created_at    timestamptz not null default now(),
  unique (listing_id, review_cycle, guest_hash)       -- a repeat report never counts twice
);

create table moderation_cases (
  id                     uuid primary key default gen_random_uuid(),
  listing_id             uuid not null references listings(id) on delete cascade,
  review_cycle           int not null,
  state                  case_state not null default 'open',
  opened_at              timestamptz not null default now(),
  resolved_at            timestamptz,
  resolved_by_account_id uuid references accounts(id) on delete set null,
  decision_reason        text check (char_length(decision_reason) <= 500),
  unique (listing_id, review_cycle),                  -- exactly one case per hide
  constraint cases_resolved_has_reason check (
    state = 'open' or (resolved_at is not null and decision_reason is not null)
  )
);
create index moderation_cases_open_idx on moderation_cases (opened_at) where state = 'open';

create table maker_notices (
  id          uuid primary key default gen_random_uuid(),
  maker_id    uuid not null references maker_profiles(id) on delete cascade,
  listing_id  uuid references listings(id) on delete set null,
  kind        notice_kind not null,
  message     text not null,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index maker_notices_maker_idx on maker_notices (maker_id, created_at desc);

create table audit_events (
  id                uuid primary key default gen_random_uuid(),
  actor_account_id  uuid references accounts(id) on delete set null,
  action            text not null,
  entity            text not null,
  entity_id         uuid,
  data              jsonb,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Infrastructure: jobs + rate limits (Postgres-backed; no Redis at pilot scale)
-- ---------------------------------------------------------------------------
create table jobs (
  id            bigint generated always as identity primary key,
  kind          text not null,
  payload       jsonb not null,
  dedupe_key    text not null unique,
  state         job_state not null default 'queued',
  attempts      int not null default 0,
  max_attempts  int not null default 5,
  run_after     timestamptz not null default now(),
  locked_at     timestamptz,
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index jobs_ready_idx on jobs (run_after) where state = 'queued';

create table rate_limits (
  bucket        text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- Row Level Security: ON for every table with NO policies.
-- The browser never reads data through Supabase's Data API; only our server
-- (connecting as the database owner) touches these tables.
-- ---------------------------------------------------------------------------
alter table accounts          enable row level security;
alter table maker_profiles    enable row level security;
alter table maker_contacts    enable row level security;
alter table designs           enable row level security;
alter table listings          enable row level security;
alter table listing_tags      enable row level security;
alter table media_assets      enable row level security;
alter table likes             enable row level security;
alter table suggestions       enable row level security;
alter table reports           enable row level security;
alter table moderation_cases  enable row level security;
alter table maker_notices     enable row level security;
alter table audit_events      enable row level security;
alter table jobs              enable row level security;
alter table rate_limits       enable row level security;
