create schema if not exists private;
grant usage on schema private to authenticated,anon,service_role;

create table public.profiles(
 user_id uuid primary key references auth.users on delete cascade,
 goal integer not null default 2000 check(goal between 1 and 20000),
 unit text not null default 'glasses' check(unit in ('ml','glasses')),
 cup integer not null default 250 check(cup between 1 and 5000),
 wake time not null default '08:00', sleep time not null default '22:00',
 zone text not null default 'UTC' check(timezone(zone,now()) is not null),
 minutes int not null default 60 check(minutes in (15,30,45,60,90,120,180)),
 pack text not null default 'Hindi' check(pack in ('Hindi','Punjabi','English','Hinglish')),
 shared boolean not null default false, slug text unique not null default gen_random_uuid()::text,
 last_sent timestamptz,check(wake<>sleep)
);
create table public.intake_logs(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles on delete cascade,
 ml int not null check(ml between 1 and 5000),target int not null check(target between 1 and 20000),
 created_at timestamptz not null default now()
);
create index intake_day on public.intake_logs(user_id,created_at);
create table public.push_subscriptions(
 endpoint text primary key, user_id uuid not null references profiles on delete cascade,
 device jsonb not null,created_at timestamptz not null default now()
);
create index subscriptions_owner on public.push_subscriptions(user_id);
create table public.voice_lines(id text primary key,pack text not null, text text not null,audio_path text,is_custom boolean not null default false);
create table public.user_roles(user_id uuid primary key references profiles on delete cascade, role text not null check(role in ('admin','owner')));
create table public.purchases(user_id uuid primary key references profiles on delete cascade,session_id text unique not null,paid_at timestamptz default now());

create function private.signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(user_id) values(new.id);
 return new;
end $$;
create trigger signup after insert on auth.users for each row execute function private.signup();

alter table profiles enable row level security;
alter table intake_logs enable row level security;
alter table push_subscriptions enable row level security;
alter table user_roles enable row level security;
alter table purchases enable row level security;
alter table voice_lines enable row level security;
revoke all on profiles,intake_logs,push_subscriptions,user_roles,purchases,voice_lines from anon,authenticated,public;
grant select on profiles,intake_logs,push_subscriptions,user_roles,purchases,voice_lines to authenticated;
grant update(goal,unit,cup,wake,sleep,zone,minutes,pack,shared) on profiles to authenticated;
grant insert(user_id,ml,target),delete on intake_logs to authenticated;
grant delete on push_subscriptions to authenticated;
grant update(audio_path,is_custom) on voice_lines to authenticated;
grant all on profiles,intake_logs,push_subscriptions,user_roles,purchases,voice_lines to service_role;
create policy own_role on user_roles for select to authenticated using(user_id=(select auth.uid()));
create policy own_receipt on purchases for select to authenticated using(user_id=(select auth.uid()));
create table public.sandbox_receipts(
 session_id text primary key,
 user_id uuid not null references public.profiles on delete cascade,
 received_at timestamptz not null default now()
);
create index sandbox_user on public.sandbox_receipts(user_id,received_at);
alter table public.sandbox_receipts enable row level security;
revoke all on public.sandbox_receipts from public,anon,authenticated;
grant select on public.sandbox_receipts to authenticated;
grant select,insert on public.sandbox_receipts to service_role;
create policy own_test_receipt on public.sandbox_receipts for select to authenticated using(user_id=(select auth.uid()));
create or replace function public.unlocked() returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select from public.user_roles where user_id=(select auth.uid()) and role='owner')
 or exists(select from public.purchases where user_id=(select auth.uid()))
 or exists(select from public.sandbox_receipts where user_id=(select auth.uid()) and received_at>now()-interval '1 hour')
$$;
revoke execute on function public.unlocked() from public,anon;
grant execute on function public.unlocked() to authenticated;
create policy own_profile on profiles for select to authenticated using(user_id=(select auth.uid()));
create policy paid_settings on profiles for update to authenticated using(user_id=(select auth.uid()) and (select public.unlocked())) with check(user_id=(select auth.uid()) and (select public.unlocked()));
create policy own_logs on intake_logs for all to authenticated using(user_id=(select auth.uid()) and (select public.unlocked())) with check(user_id=(select auth.uid()) and (select public.unlocked()));
create policy own_devices on push_subscriptions for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and (select public.unlocked()));
create policy listen on voice_lines for select to authenticated using(true);
create policy manage_voices on voice_lines for update to authenticated using(exists(select from user_roles where user_id=(select auth.uid()))) with check(exists(select from user_roles where user_id=(select auth.uid())));

create function private.add_device(device jsonb) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not public.unlocked() then raise exception 'Locked'; end if;
 if length(device::text)>4096 or device->>'endpoint' !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)/' then raise exception 'Invalid push endpoint'; end if;
 insert into public.push_subscriptions(endpoint,user_id,device) values(device->>'endpoint',uid,device)
 on conflict(endpoint) do update set user_id=excluded.user_id,device=excluded.device;
end $$;
create function public.register_device(device jsonb) returns void language sql security invoker set search_path='' as $$select private.add_device(device)$$;
revoke execute on function private.add_device(jsonb),public.register_device(jsonb) from public,anon;
grant execute on function private.add_device(jsonb),public.register_device(jsonb) to authenticated;

create function private.total(uid uuid,z text,t timestamptz) returns int language sql stable set search_path='' as $$
 select coalesce(sum(ml),0)::int from public.intake_logs where user_id=uid
 and created_at>=((t at time zone z)::date::timestamp at time zone z)
 and created_at<(((t at time zone z)::date+1)::timestamp at time zone z)
$$;
create function private.shared_total(handle text) returns table(total int,goal int) language sql stable security definer set search_path='' as $$
 select private.total(user_id,zone,now()),goal from public.profiles where shared and slug=handle
$$;
create function public.progress(handle text) returns table(total int,goal int) language sql stable security invoker set search_path='' as $$select * from private.shared_total(handle)$$;
grant execute on function public.progress(text),private.shared_total(text) to anon,authenticated;

create function private.due(t timestamptz,z text,w time,s time,minutes int,last_sent timestamptz,total int,goal int)
returns boolean language sql stable set search_path='' as $$
 select total<goal and (last_sent is null or last_sent+make_interval(mins=>minutes)<=t)
 and case when w<s then local_time>=w and local_time<s else local_time>=w or local_time<s end
 from (select (t at time zone z)::time local_time) a
$$;
create function public.claim_reminders() returns table(device jsonb,line text,body text) language sql security invoker set search_path='' as $$
 with claimed as (
 update public.profiles p set last_sent=now()
 where (exists(select from public.purchases r where r.user_id=p.user_id)
 or exists(select from public.user_roles r where r.user_id=p.user_id and role='owner'))
 and exists(select from public.push_subscriptions s where s.user_id=p.user_id)
 and private.due(now(),p.zone,p.wake,p.sleep,p.minutes,p.last_sent,private.total(p.user_id,p.zone,now()),p.goal)
 returning p.user_id,p.pack||floor(random()*3)::int as choice
 )
 select s.device,v.id,v.text from claimed c join public.push_subscriptions s using(user_id) join public.voice_lines v on v.id=c.choice
$$;
revoke execute on function public.claim_reminders() from public,anon,authenticated;
grant execute on function public.claim_reminders() to service_role;
alter publication supabase_realtime add table public.intake_logs,public.profiles;
alter table public.intake_logs replica identity full;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('voices','voices',true,5000000,array['audio/mpeg']);
create policy upload_voice on storage.objects for insert to authenticated with check(bucket_id='voices' and exists(select from public.user_roles where user_id=(select auth.uid())));
