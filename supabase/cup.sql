-- Run on existing Supabase projects to support custom cup/bottle sizes (e.g. 750 ml).
alter table public.profiles
  add column if not exists cup integer not null default 250 check (cup between 1 and 5000);

grant update (goal, unit, cup, wake, sleep, zone, minutes, pack, shared)
  on public.profiles to authenticated;

alter table public.intake_logs
  drop constraint if exists intake_logs_ml_check;

alter table public.intake_logs
  add constraint intake_logs_ml_check check (ml between 1 and 5000);
