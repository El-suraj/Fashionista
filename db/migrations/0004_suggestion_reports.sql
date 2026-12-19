-- Guests can report a live suggestion. 3 distinct reports hide it automatically;
-- the maker (or a moderator) can show it again or keep it hidden.
create table suggestion_reports (
  suggestion_id uuid not null references suggestions(id) on delete cascade,
  guest_hash    text not null,
  created_at    timestamptz not null default now(),
  primary key (suggestion_id, guest_hash)
);
alter table suggestion_reports enable row level security;
