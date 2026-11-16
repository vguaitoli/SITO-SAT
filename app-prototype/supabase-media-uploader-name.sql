-- Etichetta leggibile nell'album condiviso.
-- Eseguire una sola volta nel SQL Editor Supabase.
begin;

alter table public.sta_tour_media
  add column if not exists uploader_name text;

update public.sta_tour_media
  set uploader_name = 'Partecipante STA'
  where uploader_name is null or btrim(uploader_name) = '';

alter table public.sta_tour_media
  alter column uploader_name set default 'Partecipante STA';

alter table public.sta_tour_media
  alter column uploader_name set not null;

commit;
