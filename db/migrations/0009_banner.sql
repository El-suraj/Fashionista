-- Maker page banner: a wide photo across the top of the maker's page.
-- Without one, the page shows a soft, blurred version of the logo instead.
alter type media_purpose add value if not exists 'banner';

alter table maker_profiles add column if not exists banner_asset_id uuid;

do $$ begin
  alter table maker_profiles
    add constraint maker_profiles_banner_fk foreign key (banner_asset_id) references media_assets(id) on delete set null;
exception when duplicate_object then null;
end $$;
