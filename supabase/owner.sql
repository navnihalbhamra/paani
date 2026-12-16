create unique index single_owner on public.user_roles(role) where role='owner';
create function private.grant_verified_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.email_confirmed_at is not null and lower(new.email)='REPLACE_WITH_VERIFIED_EMAIL' and new.deleted_at is null and not exists(select from public.user_roles where role='owner') then
 insert into public.user_roles(user_id,role) values(new.id,'owner');
 update public.profiles set slug='navnihal',shared=true,zone='Asia/Kolkata' where user_id=new.id;
 end if;
 return new;
end $$;
revoke execute on function private.grant_verified_owner() from public,anon,authenticated;
create trigger verified_owner after insert or update of email,email_confirmed_at on auth.users for each row execute function private.grant_verified_owner();
