-- Add optional photo URL to existing reviews table.
alter table public.reviews add column if not exists image_url text;

-- Public read access is needed so approved review photos can be displayed on the website.
-- Uploads are performed only by the Edge Function using the service-role key.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
