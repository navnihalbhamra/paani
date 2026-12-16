-- Replace PROJECT_REF before running after push.sql and deploying remind.
select vault.create_secret('https://PROJECT_REF.supabase.co/functions/v1/remind','paani_remind_url');
create function private.dispatch() returns bigint language sql security definer set search_path='' as $$
 select net.http_post(
 url:=(select decrypted_secret from vault.decrypted_secrets where name='paani_remind_url'),
 headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='paani_cron')),
 body:='{}'::jsonb,timeout_milliseconds:=60000);
$$;
revoke all on function private.dispatch() from public,anon,authenticated;
select cron.schedule('paani','*/5 * * * *','select private.dispatch()');
select private.dispatch();
