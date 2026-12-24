-- Tier 1 phone checks, now run by our server (Sendchamp in production, a console
-- stand-in during development) instead of Supabase Auth's SMS.
-- One pending code per account. We never store the code: only the provider's
-- reference for it (in development, a salted hash).
create table if not exists phone_verifications (
  account_id  uuid primary key references accounts(id) on delete cascade,
  phone       text not null,
  reference   text not null,
  attempts    int not null default 0,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);

-- Same rule as every app table: no direct client access.
alter table phone_verifications enable row level security;
