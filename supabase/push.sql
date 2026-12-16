-- Keep secrets in Vault. Only the service_role may read push credentials.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'paani_cron');
create function private.push_config(token text, new_keys jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare keys jsonb;
begin
 if token is null or not exists(select from vault.decrypted_secrets where name='paani_cron' and decrypted_secret=token)
 then return null; end if;
 perform pg_advisory_xact_lock(120292);
 select decrypted_secret::jsonb into keys from vault.decrypted_secrets where name='paani_vapid';
 if keys is null and new_keys is not null then
  perform vault.create_secret(new_keys::text,'paani_vapid');
  keys:=new_keys;
 end if;
 return coalesce(keys,'{}'::jsonb);
end $$;
create function public.push_config(token text,new_keys jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select private.push_config(token,new_keys)$$;
revoke all on function private.push_config(text,jsonb),public.push_config(text,jsonb) from public,anon,authenticated;
grant execute on function private.push_config(text,jsonb),public.push_config(text,jsonb) to service_role;
