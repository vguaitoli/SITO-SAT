begin;

create table if not exists public.sta_app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  category text not null check (category in ('suggestion', 'feature', 'issue', 'other')),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  created_at timestamptz not null default now()
);

alter table public.sta_app_feedback enable row level security;
revoke all on public.sta_app_feedback from public, anon, authenticated;
grant select on public.sta_app_feedback to authenticated;
grant insert (user_id, category, message) on public.sta_app_feedback to authenticated;

drop policy if exists sta_app_feedback_submit on public.sta_app_feedback;
create policy sta_app_feedback_submit on public.sta_app_feedback for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists sta_app_feedback_guide_read on public.sta_app_feedback;
create policy sta_app_feedback_guide_read on public.sta_app_feedback for select to authenticated
  using ((select public.sta_is_guide()));

commit;
