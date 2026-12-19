-- Email + password is now the way makers sign in; the verified phone becomes
-- Tier 1 verification (KYC), added later from the Studio.
alter table accounts add column if not exists email text;

-- One verified phone per account (Tier 1 means one person, one number).
create unique index if not exists accounts_verified_phone_key
  on accounts (verified_phone) where verified_phone is not null;
