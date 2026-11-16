-- STA Area personale: eseguire nel SQL Editor del progetto Supabase.
-- Il ruolo guida si assegna solo dal SQL Editor, dopo che l'utente si e registrato.
begin;

create table if not exists public.sta_guides (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.sta_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text not null default '',
  privacy_version text,
  privacy_acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.sta_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  newsletter boolean not null default false,
  marketing boolean not null default false,
  new_tours boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.sta_consent_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  newsletter boolean not null,
  marketing boolean not null,
  new_tours boolean not null,
  recorded_at timestamptz not null default now()
);
create table if not exists public.sta_vehicles (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null check (length(trim(name)) > 0),
  category text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.sta_bookings (
  id uuid primary key,
  user_id uuid references auth.users(id) on delete set null default auth.uid(), -- la prenotazione resta se l'account viene eliminato: vedi supabase-bookings-keep-on-account-delete.sql
  tour_slug text not null,
  status text not null default 'pending' check (status in ('pending','confirmed','declined','withdrawn','cancelled','completed','absent')),
  participant_name text not null,
  email text not null,
  phone text not null,
  vehicle_name text not null,
  vehicle_category text not null,
  people integer not null check (people between 1 and 20),
  passengers jsonb not null default '[]'::jsonb,
  selected_options jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz
);
create table if not exists public.sta_tour_guides (
  tour_slug text primary key,
  guide_id uuid not null references public.sta_guides(user_id),
  assigned_by uuid not null references public.sta_guides(user_id),
  updated_at timestamptz not null default now()
);
create table if not exists public.sta_guide_assignment_events (
  id bigint generated always as identity primary key,
  tour_slug text not null,
  guide_id uuid,
  assigned_by uuid not null,
  recorded_at timestamptz not null default now()
);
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
create index if not exists sta_bookings_user_idx on public.sta_bookings(user_id);
create index if not exists sta_bookings_tour_idx on public.sta_bookings(tour_slug);
create index if not exists sta_tour_media_tour_idx on public.sta_tour_media(tour_slug,created_at desc);
create unique index if not exists sta_bookings_one_active_per_tour on public.sta_bookings(user_id,tour_slug)
  where status in ('pending','confirmed','completed');

create or replace function public.sta_create_account_rows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.sta_profiles(user_id,email,full_name,phone,privacy_version,privacy_acknowledged_at)
  values (new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce(new.raw_user_meta_data->>'phone',''),
    new.raw_user_meta_data->>'privacy_version',
    case when new.raw_user_meta_data->>'privacy_version' is not null then now() else null end)
  on conflict (user_id) do update set email = excluded.email;
  insert into public.sta_preferences(user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists sta_account_created on auth.users;
create trigger sta_account_created after insert or update of email on auth.users
  for each row execute function public.sta_create_account_rows();
insert into public.sta_profiles(user_id,email,full_name)
  select id,coalesce(email,''),coalesce(raw_user_meta_data->>'full_name','') from auth.users
  on conflict (user_id) do nothing;
insert into public.sta_preferences(user_id)
  select id from auth.users on conflict (user_id) do nothing;

create or replace function public.sta_is_guide()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sta_guides where user_id = (select auth.uid()));
$$;
revoke all on function public.sta_is_guide() from public;
grant execute on function public.sta_is_guide() to authenticated;

alter table public.sta_guides enable row level security;
alter table public.sta_profiles enable row level security;
alter table public.sta_preferences enable row level security;
alter table public.sta_consent_events enable row level security;
alter table public.sta_vehicles enable row level security;
alter table public.sta_bookings enable row level security;
alter table public.sta_tour_guides enable row level security;
alter table public.sta_guide_assignment_events enable row level security;
alter table public.sta_tour_media enable row level security;
revoke all on public.sta_guides, public.sta_profiles, public.sta_preferences, public.sta_consent_events, public.sta_vehicles, public.sta_bookings, public.sta_tour_guides, public.sta_guide_assignment_events from anon, authenticated;
revoke all on public.sta_tour_media from anon, authenticated;
grant select on public.sta_guides to authenticated;
grant select on public.sta_tour_guides, public.sta_guide_assignment_events to authenticated;
grant select on public.sta_profiles, public.sta_preferences, public.sta_consent_events to authenticated;
grant update (full_name, phone) on public.sta_profiles to authenticated;
grant update (newsletter, marketing, new_tours) on public.sta_preferences to authenticated;
grant select, insert, update, delete on public.sta_vehicles to authenticated;
grant select, insert on public.sta_bookings to authenticated;
grant select, insert, delete on public.sta_tour_media to authenticated;

drop policy if exists sta_guides_self on public.sta_guides;
create policy sta_guides_self on public.sta_guides for select to authenticated
  using (true);
drop policy if exists sta_tour_guides_read on public.sta_tour_guides;
create policy sta_tour_guides_read on public.sta_tour_guides for select to authenticated using (true);
drop policy if exists sta_assignment_events_read on public.sta_guide_assignment_events;
create policy sta_assignment_events_read on public.sta_guide_assignment_events for select to authenticated
  using ((select public.sta_is_guide()));
drop policy if exists sta_profiles_read on public.sta_profiles;
create policy sta_profiles_read on public.sta_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.sta_is_guide()));
drop policy if exists sta_profiles_update on public.sta_profiles;
create policy sta_profiles_update on public.sta_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists sta_preferences_read on public.sta_preferences;
create policy sta_preferences_read on public.sta_preferences for select to authenticated
  using (user_id = (select auth.uid()) or (select public.sta_is_guide()));
drop policy if exists sta_preferences_update on public.sta_preferences;
create policy sta_preferences_update on public.sta_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists sta_consent_events_read on public.sta_consent_events;
create policy sta_consent_events_read on public.sta_consent_events for select to authenticated
  using (user_id = (select auth.uid()) or (select public.sta_is_guide()));
create or replace function public.sta_log_preferences()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.sta_consent_events(user_id,newsletter,marketing,new_tours)
      values(new.user_id,new.newsletter,new.marketing,new.new_tours);
  elsif row(new.newsletter,new.marketing,new.new_tours) is distinct from row(old.newsletter,old.marketing,old.new_tours) then
    insert into public.sta_consent_events(user_id,newsletter,marketing,new_tours)
      values(new.user_id,new.newsletter,new.marketing,new.new_tours);
  end if;
  return new;
end;
$$;
drop trigger if exists sta_preferences_audit on public.sta_preferences;
create trigger sta_preferences_audit after insert or update on public.sta_preferences
  for each row execute function public.sta_log_preferences();
drop policy if exists sta_vehicles_self on public.sta_vehicles;
create policy sta_vehicles_self on public.sta_vehicles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists sta_bookings_read on public.sta_bookings;
create policy sta_bookings_read on public.sta_bookings for select to authenticated
  using (user_id = (select auth.uid()) or (select public.sta_is_guide()));
drop policy if exists sta_bookings_request on public.sta_bookings;
create policy sta_bookings_request on public.sta_bookings for insert to authenticated
  with check (user_id = (select auth.uid()) and email = (select auth.jwt()->>'email')
    and status = 'pending' and decided_by is null and decided_at is null);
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

-- Archivio privato per foto e video del gruppo. Le operazioni sui file devono passare dall'API Storage.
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
create or replace function public.sta_change_booking_status(p_id uuid, p_status text)
returns public.sta_bookings language plpgsql security definer set search_path = '' as $$
declare
  current_booking public.sta_bookings;
  result public.sta_bookings;
begin
  select * into current_booking from public.sta_bookings where id = p_id for update;
  if not found then raise exception 'Richiesta non trovata'; end if;
  if not public.sta_is_guide() then
    if current_booking.user_id is distinct from auth.uid() or current_booking.status is distinct from 'pending' or p_status is distinct from 'withdrawn' then
      raise exception 'Operazione non autorizzata';
    end if;
  elsif not (
    (current_booking.status = 'pending' and p_status in ('confirmed','declined')) or
    (current_booking.status = 'confirmed' and p_status in ('completed','cancelled','absent'))
  ) then
    raise exception 'Transizione di stato non valida';
  end if;
  update public.sta_bookings set status = p_status, updated_at = now(),
    decided_by = case when public.sta_is_guide() then auth.uid() else null end,
    decided_at = now()
  where id = p_id returning * into result;
  return result;
end;
$$;
revoke all on function public.sta_change_booking_status(uuid,text) from public;
grant execute on function public.sta_change_booking_status(uuid,text) to authenticated;

create or replace function public.sta_assign_guide(p_tour_slug text, p_guide_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.sta_is_guide() then raise exception 'Operazione riservata alle guide'; end if;
  if p_tour_slug is null or length(trim(p_tour_slug)) = 0 then raise exception 'Tour non valido'; end if;
  if p_guide_id is not null and not exists (select 1 from public.sta_guides where user_id = p_guide_id) then
    raise exception 'Guida non autorizzata';
  end if;
  if p_guide_id is null then
    delete from public.sta_tour_guides where tour_slug = p_tour_slug;
  else
    insert into public.sta_tour_guides(tour_slug,guide_id,assigned_by)
      values(p_tour_slug,p_guide_id,auth.uid())
      on conflict (tour_slug) do update set guide_id=excluded.guide_id,assigned_by=excluded.assigned_by,updated_at=now();
  end if;
  insert into public.sta_guide_assignment_events(tour_slug,guide_id,assigned_by)
    values(p_tour_slug,p_guide_id,auth.uid());
end;
$$;
revoke all on function public.sta_assign_guide(text,uuid) from public;
grant execute on function public.sta_assign_guide(text,uuid) to authenticated;

-- L'API cliente non puo modificare direttamente le richieste dopo l'invio.
commit;
