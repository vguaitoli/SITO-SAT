-- Notifiche push per le guide STA. Eseguire nel SQL Editor dopo lo schema principale.
begin;

create table if not exists public.sta_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sta_push_subscriptions_user_idx
  on public.sta_push_subscriptions(user_id);

alter table public.sta_push_subscriptions enable row level security;
revoke all on public.sta_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.sta_push_subscriptions to authenticated;

drop policy if exists sta_push_subscriptions_self_read on public.sta_push_subscriptions;
create policy sta_push_subscriptions_self_read on public.sta_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists sta_push_subscriptions_self_insert on public.sta_push_subscriptions;
create policy sta_push_subscriptions_self_insert on public.sta_push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists sta_push_subscriptions_self_update on public.sta_push_subscriptions;
create policy sta_push_subscriptions_self_update on public.sta_push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists sta_push_subscriptions_self_delete on public.sta_push_subscriptions;
create policy sta_push_subscriptions_self_delete on public.sta_push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

commit;
