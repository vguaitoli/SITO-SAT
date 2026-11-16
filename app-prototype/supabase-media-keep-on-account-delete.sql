-- Album: foto e video restano nel tour quando chi li ha caricati elimina l'account.
-- Eseguire una sola volta nel SQL Editor Supabase, dopo supabase-schema.sql.
--
-- Prima: la riga in sta_tour_media veniva cancellata a cascata con l'account.
-- Il file restava nel bucket tour-media ma spariva dall'album, perché l'app
-- elenca solo i file che hanno una riga.
--
-- Dopo: la riga resta, il collegamento all'account si svuota e il nome mostrato
-- torna quello generico. Nessuno diventa "proprietario" del file: con
-- uploader_id vuoto lo possono eliminare solo le guide assegnate al tour.
begin;

alter table public.sta_tour_media alter column uploader_id drop not null;

alter table public.sta_tour_media drop constraint if exists sta_tour_media_uploader_id_fkey;
alter table public.sta_tour_media
  add constraint sta_tour_media_uploader_id_fkey
  foreign key (uploader_id) references auth.users(id) on delete set null;

-- Il nome di chi ha caricato è un dato dell'account eliminato: si sostituisce.
create or replace function public.sta_anonymize_tour_media_uploader()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.uploader_id is null and old.uploader_id is not null then
    new.uploader_name := 'Partecipante STA';
  end if;
  return new;
end;
$$;
revoke all on function public.sta_anonymize_tour_media_uploader() from public, anon, authenticated;

drop trigger if exists sta_tour_media_anonymize_uploader on public.sta_tour_media;
create trigger sta_tour_media_anonymize_uploader
  before update of uploader_id on public.sta_tour_media
  for each row execute function public.sta_anonymize_tour_media_uploader();

commit;

-- Verifica dopo l'esecuzione (deve restituire 'SET NULL'):
-- select rc.delete_rule from information_schema.referential_constraints rc
-- where rc.constraint_name = 'sta_tour_media_uploader_id_fkey';
