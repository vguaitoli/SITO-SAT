-- Apply in STA Area Personale before enabling Google sign-in in the app.
begin;

create or replace function public.sta_acknowledge_privacy(p_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Accesso richiesto' using errcode = '42501';
  end if;
  if p_version is null or p_version not in ('2026-11-13-area-personale-3', '2026-11-15-area-personale-4', '2026-11-16-area-personale-4', '2026-11-16-area-personale-5') then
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

commit;
