-- Prenotazioni: restano quando il cliente elimina l'account.
-- Eseguire una sola volta nel SQL Editor Supabase, dopo supabase-schema.sql.
--
-- Prima: sta_bookings era legata all'account con cancellazione a cascata, quindi
-- eliminare un account cancellava anche le sue prenotazioni. L'informativa invece
-- promette di conservare i dati di prenotazione per la durata del rapporto e per
-- i termini civili, fiscali e contabili.
--
-- Dopo:
-- 1. la prenotazione resta e il collegamento all'account si svuota;
-- 2. una richiesta ancora in attesa diventa "ritirata": nessuno deve confermare
--    la partecipazione di un account che non esiste più;
-- 3. il controllo "la prenotazione è tua?" usa IS DISTINCT FROM, così una
--    prenotazione senza account non può essere modificata da un cliente qualsiasi
--    (con <> il confronto con un valore vuoto non blocca nulla);
-- 4. decided_by si svuota se viene eliminato l'account della guida che ha deciso,
--    invece di impedire la cancellazione di quell'account.
--
-- I dati della prenotazione (nome, email, telefono, mezzo, passeggeri, note)
-- restano: vanno eliminati a mano alla scadenza dei termini di conservazione.
begin;

alter table public.sta_bookings alter column user_id drop not null;

alter table public.sta_bookings drop constraint if exists sta_bookings_user_id_fkey;
alter table public.sta_bookings
  add constraint sta_bookings_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

alter table public.sta_bookings drop constraint if exists sta_bookings_decided_by_fkey;
alter table public.sta_bookings
  add constraint sta_bookings_decided_by_fkey
  foreign key (decided_by) references auth.users(id) on delete set null;

create or replace function public.sta_withdraw_orphan_booking()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null and old.user_id is not null and new.status = 'pending' then
    new.status := 'withdrawn';
    new.updated_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.sta_withdraw_orphan_booking() from public, anon, authenticated;

drop trigger if exists sta_bookings_withdraw_orphan on public.sta_bookings;
create trigger sta_bookings_withdraw_orphan
  before update of user_id on public.sta_bookings
  for each row execute function public.sta_withdraw_orphan_booking();

create or replace function public.sta_change_booking_status(p_id uuid, p_status text)
returns public.sta_bookings language plpgsql security definer set search_path = '' as $$
declare
  current_booking public.sta_bookings;
  result public.sta_bookings;
begin
  select * into current_booking from public.sta_bookings where id = p_id for update;
  if not found then raise exception 'Richiesta non trovata'; end if;
  if not public.sta_is_guide() then
    if current_booking.user_id is distinct from auth.uid()
      or current_booking.status is distinct from 'pending'
      or p_status is distinct from 'withdrawn' then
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

commit;
