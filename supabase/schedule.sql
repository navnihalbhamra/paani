-- Store remind_url and cron_secret in Vault before scheduling.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('paani','*/5 * * * *',$job$
 select net.http_post(
 url:=(select decrypted_secret from vault.decrypted_secrets where name='remind_url'),
 headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='cron_secret')),
 body:='{}'::jsonb,timeout_milliseconds:=60000);
$job$);
