# Paani 💧

[Try the tracker](https://navnihalbhamra.github.io/paani/)

Log a 250 ml glass, undo it, set a daily goal and listen to 12 reminders in Hindi, Punjabi, English and Hinglish. The last seven days show which goals you reached. The streak counts consecutive completed days up to seven and keeps yesterday’s streak until today ends.

The public preview stores data only in this browser. It has no accounts, billing, cloud reminders or live owner data. The cloud implementation in this repository needs a separate deployment and end-to-end verification.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for Postgres rule tests with simulated auth roles and Stripe signature fixtures. Run `npm run browser` with Chrome installed for desktop and mobile tracker checks and audio decoding. Run `npm run build` for a root deployment or `npm run build -- --base=/paani/` for the static preview.

## Connecting a cloud project

1. Enable Lovable Cloud or provide a compatible Supabase project with Auth, Storage, Realtime, Edge Functions, Vault, pg_cron and pg_net. Use a dedicated staging project for testing. Apply [the schema](supabase/schemas/paani.sql) once before creating accounts. Enable Google OAuth and email magic links with your app origin in the redirect allowlist.
2. Configure only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the web build initially. Host at the root of a dedicated HTTPS origin. Never expose the service role key in a frontend variable. Sign in and verify the owner's exact UUID in the authentication dashboard. Run the following as the database operator after replacing both UUIDs.

```sql
begin;
insert into public.user_roles(user_id,role) values ('OWNER_UUID','owner');
update public.profiles set slug='navnihal',shared=true,zone='Asia/Kolkata' where user_id='OWNER_UUID';
commit;
```

3. Run `node scripts/upload.mjs` from the project root with server-only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. This seeds the public voices bucket and inserts missing lines. The owner or an admin can open Voice packs to replace a line with a public MP3 up to 5 MB. Use only recordings you want to share. The included demo clips were synthesized via edge-tts. Punjabi uses phonetic input with a Hindi voice. Review pronunciation and voice usage rights before commercial release. To regenerate missing files, install Python edge-tts 7.4.2 and run `python scripts/voices.py`.
4. Generate a VAPID key pair and a strong random CRON_SECRET. Set VAPID_SUBJECT (a mailto address), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and CRON_SECRET as function secrets. Deploy remind with the included function config. It verifies its own cron bearer secret. Save its HTTPS URL as remind_url and its matching bearer secret as cron_secret in Vault. Apply [schedule.sql](supabase/schedule.sql). Use VITE_VAPID_PUBLIC_KEY, VITE_ENABLE_PUSH=true and VITE_PRODUCTION_HOST set to the exact production hostname for the production web build only. Enable notifications separately on each device. On iPhone use the installed home screen app. No offline cache is installed.
5. Set your time zone, hours and pack in Settings. Verify delivery with two devices, including a closed browser. Audio playback can require a second tap under browser autoplay rules. The five-minute job claims the interval before delivery. A failed send waits for the next interval. The first deployment targets a small user base. Add pagination before exceeding the project RPC row limit.

## Embed

After the owner enables sharing, replace APP_HOST with the configured cloud frontend host in this navnihal.com snippet. The iframe calls the public progress RPC every 15 seconds. It exposes only total and goal in ml. The owner demo appears under About Paani. Other users have randomized slugs and start private.

```html
<iframe title="Navnihal’s water today" src="https://APP_HOST/?progress=navnihal" width="100%" height="94" style="border:0;max-width:420px"></iframe>
```

## Payments are disabled

Run recommend_payment_provider and verify merchant eligibility before provisioning any provider. The optional Stripe code is a test adapter only, pending that decision. If eligible, create one USD 1.00 one-time test price. In an isolated test environment deploy checkout and webhook with APP_ORIGIN (no trailing slash), STRIPE_TEST_KEY, STRIPE_TEST_PRICE, STRIPE_TEST_WEBHOOK_SECRET and PAYMENT_SANDBOX=enabled. Subscribe the test webhook to checkout.session.completed. Enable VITE_TEST_CHECKOUT=true only on this staging frontend.

The webhook checks the raw request signature and verifies the price, quantity, payment status, amount and currency. Only server-side credentials can write purchases. The checkout blocks existing purchasers and owners. Never attach test transactions to the production database. Live payments require owner verification and a separately reviewed production integration.

## License

MIT for the source code and original artwork. Third-party fonts, libraries and synthesized audio remain subject to their respective terms.
