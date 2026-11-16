-- Informativa: versione 6 e presa visione degli aggiornamenti.
-- Eseguire una sola volta nel SQL Editor Supabase, dopo supabase-google-privacy.sql.
--
-- privacy_version / privacy_acknowledged_at restano la PRIMA presa visione e
-- non cambiano più. L'ultima versione letta si registra a parte, in
-- privacy_current_version / privacy_current_at, solo quando il cliente preme
-- «Ho letto» nell'avviso dell'app. Vedere o chiudere l'avviso non conta.
--
-- Le versioni ammesse stanno in un'unica funzione: per una nuova versione
-- basta aggiungerla lì.
begin;

alter table public.sta_profiles add column if not exists privacy_current_version text;
alter table public.sta_profiles add column if not exists privacy_current_at timestamptz;

create or replace function public.sta_valid_privacy_version(p_version text)
returns boolean language sql immutable set search_path = '' as $$
  select p_version in (
    '2026-11-13-area-personale-3',
    '2026-11-15-area-personale-4',
    '2026-11-16-area-personale-4',
    '2026-11-16-area-personale-5',
    '2026-11-16-area-personale-6'
  );
$$;

create or replace function public.sta_acknowledge_privacy(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if not coalesce(public.sta_valid_privacy_version(p_version), false) then
    raise exception 'Versione dell’informativa non valida' using errcode = '22023';
  end if;

  update public.sta_profiles
  set privacy_version = p_version,
      privacy_acknowledged_at = now()
  where user_id = current_user_id
    and privacy_acknowledged_at is null;

  if not found and not exists (
    select 1 from public.sta_profiles where user_id = current_user_id
  ) then
    raise exception 'Profilo non disponibile' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.sta_acknowledge_privacy(text) from public, anon;
grant execute on function public.sta_acknowledge_privacy(text) to authenticated;

create or replace function public.sta_confirm_privacy_update(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if not coalesce(public.sta_valid_privacy_version(p_version), false) then
    raise exception 'Versione dell’informativa non valida' using errcode = '22023';
  end if;

  update public.sta_profiles
  set privacy_current_version = p_version,
      privacy_current_at = now()
  where user_id = current_user_id;

  if not found then
    raise exception 'Profilo non disponibile' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.sta_confirm_privacy_update(text) from public, anon;
grant execute on function public.sta_confirm_privacy_update(text) to authenticated;

commit;

-- Verifica dopo l'esecuzione (deve restituire: 2 colonne, true, 1):
-- select
--   (select count(*) from information_schema.columns where table_name = 'sta_profiles'
--    and column_name in ('privacy_current_version', 'privacy_current_at')) as colonne,
--   public.sta_valid_privacy_version('2026-11-16-area-personale-6') as versione_6,
--   (select count(*) from pg_proc where proname = 'sta_confirm_privacy_update') as funzione;
