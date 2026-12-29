-- Video on posts (one per post, shown as a carousel slide).
-- The original is uploaded straight to Cloudflare R2; the compressor on our own server
-- turns it into a 720p H.264 MP4 plus a poster image. variants holds { "mp4": key, "poster": key }.
alter table media_assets add column if not exists duration_ms integer;

-- At most one live (not failed) video per post.
create unique index if not exists media_assets_one_video_per_listing
  on media_assets (listing_id)
  where kind = 'video' and state <> 'failed' and listing_id is not null;
