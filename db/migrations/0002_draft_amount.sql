-- Drafts may be saved half-finished (e.g. "starting from" before the amount is typed).
-- Live posts still must match price kind and amount; publish also validates this.
alter table listings drop constraint listings_amount_matches_kind;
alter table listings add constraint listings_amount_matches_kind check (
  price_kind is null
  or (price_kind = 'quote' and amount_minor is null)
  or (price_kind in ('fixed', 'starting') and (amount_minor is not null or status = 'draft'))
);
