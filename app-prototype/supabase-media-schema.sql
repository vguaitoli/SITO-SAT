-- Archivio privato foto/video per i tour STA.
-- Da eseguire dopo app-prototype/supabase-schema.sql nel SQL Editor Supabase.
begin;

create table if not exists public.sta_tour_media (
  id uuid primary key,
  tour_slug text not null,
  uploader_id uuid references auth.users(id) on delete set null default auth.uid(), -- resta nell'album anche se l'account viene eliminato: vedi supabase-media-keep-on-account-delete.sql
  storage_path text not null unique,
  original_name text not null,
  uploader_name text not null default 'Partecipante STA',
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 47185920),
  created_at timestamptz not null default now()
);
create index if not exists sta_tour_media_tour_idx on public.sta_tour_media(tour_slug,created_at desc);

alter table public.sta_tour_media enable row level security;
revoke all on public.sta_tour_media from anon, authenticated;
grant select, insert, delete on public.sta_tour_media to authenticated;

create or replace function public.sta_can_access_tour_media(p_tour_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sta_bookings where tour_slug = p_tour_slug and user_id = (select auth.uid()) and status in ('confirmed','completed'))
    or exists (select 1 from public.sta_tour_guides where tour_slug = p_tour_slug and guide_id = (select auth.uid()));
$$;
revoke all on function public.sta_can_access_tour_media(text) from public;
grant execute on function public.sta_can_access_tour_media(text) to authenticated;

drop policy if exists sta_tour_media_read on public.sta_tour_media;
create policy sta_tour_media_read on public.sta_tour_media for select to authenticated
  using ((select public.sta_can_access_tour_media(tour_slug)));
drop policy if exists sta_tour_media_upload on public.sta_tour_media;
create policy sta_tour_media_upload on public.sta_tour_media for insert to authenticated
  with check (uploader_id = (select auth.uid()) and (select public.sta_can_access_tour_media(tour_slug)));
drop policy if exists sta_tour_media_delete on public.sta_tour_media;
create policy sta_tour_media_delete on public.sta_tour_media for delete to authenticated
  using (uploader_id = (select auth.uid()) or exists (select 1 from public.sta_tour_guides where tour_slug = sta_tour_media.tour_slug and guide_id = (select auth.uid())));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  values ('tour-media','tour-media',false,47185920,array['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','video/webm'])
  on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists sta_tour_media_files_read on storage.objects;
create policy sta_tour_media_files_read on storage.objects for select to authenticated
  using (bucket_id = 'tour-media' and (select public.sta_can_access_tour_media((storage.foldername(name))[1])));
drop policy if exists sta_tour_media_files_upload on storage.objects;
create policy sta_tour_media_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'tour-media' and owner_id = (select auth.uid()::text) and (select public.sta_can_access_tour_media((storage.foldername(name))[1])));
drop policy if exists sta_tour_media_files_delete on storage.objects;
create policy sta_tour_media_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tour-media' and (owner_id = (select auth.uid()::text) or exists (select 1 from public.sta_tour_guides where tour_slug = (storage.foldername(name))[1] and guide_id = (select auth.uid()))));

commit;
