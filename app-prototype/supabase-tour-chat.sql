begin;

create table if not exists public.sta_tour_messages (
  id uuid primary key,
  tour_slug text not null,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  body text not null check (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create index if not exists sta_tour_messages_order_idx
  on public.sta_tour_messages (tour_slug, created_at desc, id desc);

alter table public.sta_tour_messages enable row level security;
revoke all on public.sta_tour_messages from public, anon, authenticated;
grant select on public.sta_tour_messages to authenticated;
drop policy if exists sta_tour_messages_read on public.sta_tour_messages;
create policy sta_tour_messages_read on public.sta_tour_messages for select to authenticated
  using (public.sta_can_access_tour_media(tour_slug));

create or replace function public.sta_send_tour_message(p_id uuid, p_tour_slug text, p_body text)
returns public.sta_tour_messages
language plpgsql security definer set search_path = ''
as $$
declare
  sender uuid := auth.uid();
  sender_name text;
  saved public.sta_tour_messages;
begin
  if sender is null or not public.sta_can_access_tour_media(p_tour_slug) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select coalesce(nullif(btrim(g.display_name), ''), nullif(btrim(p.full_name), ''), 'Gruppo STA')
    into sender_name
    from (select sender as user_id) u
    left join public.sta_guides g using (user_id)
    left join public.sta_profiles p using (user_id);

  insert into public.sta_tour_messages(id, tour_slug, author_id, author_name, body)
    values (p_id, p_tour_slug, sender, sender_name, btrim(p_body))
  on conflict (id) do nothing
  returning * into saved;

  if not found then
    select * into saved from public.sta_tour_messages
    where id = p_id and tour_slug = p_tour_slug and author_id = sender and body = btrim(p_body);
    if not found then
      raise exception 'Message ID already in use' using errcode = '23505';
    end if;
  end if;

  return saved;
end;
$$;

revoke all on function public.sta_send_tour_message(uuid,text,text) from public, anon, authenticated;
grant execute on function public.sta_send_tour_message(uuid,text,text) to authenticated;

commit;
