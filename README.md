# Paani 💧

[Try the tracker](https://navnihalbhamra.github.io/paani/)

Log a glass or custom bottle size (default 250 ml, presets up to 1000 ml or custom ml), undo it, set a daily goal and listen to 12 reminders in Hindi, Punjabi, English and Hinglish. The last seven days show which goals you reached. The streak counts consecutive completed days up to seven and keeps yesterday’s streak until today ends.

The public build connects to Supabase. Guest drinks stay in the browser. Signed-in users need an owner role or a verified Polar purchase for cloud tracking. Account setup and payments are still being tested.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for Postgres rule tests with simulated auth roles and Polar SDK and webhook fixtures. Run `npm run browser` with Chrome installed for desktop and mobile tracker checks and audio decoding. Run `npm run build` for a root deployment or `npm run build -- --base=/paani/` for the static preview.

## Supabase

Use a separate Supabase project for sandbox testing. Apply [the schema](supabase/schemas/paani.sql), [voice lines](supabase/voices.sql) and [owner trigger](supabase/owner.sql) before signup. For existing databases created before custom cup sizes, also apply [cup.sql](supabase/cup.sql) in the SQL Editor. Substitute the owner's lowercase email privately in the trigger. It grants the owner role only after Supabase verifies the address, sets the time zone to Asia/Kolkata and enables public sharing at the navnihal slug. All other profiles default to private.

In Auth, set the Site URL and allowed redirect URL to the exact deployment path, including the trailing slash (for example `https://your-app.vercel.app/`). Enable email magic links and [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for users outside the project team. Enable Google OAuth with the callback shown in Supabase Auth before setting `VITE_GOOGLE_AUTH=true`.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.production.local` for local production builds, or in Vercel Project Settings → Environment Variables (see `.env.example`). Keep all server secrets out of Vite and source control. The guest tracker also works with no environment variables.

## Vercel production deployment

1. Import the repository into Vercel (Vite preset, `npm run build`, output `dist`, configured in `vercel.json` with Service Worker no-cache headers and immutable `/audio/*` caching).
2. Add the public frontend variables from `.env.example` in Vercel (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_ENABLE_PUSH=true`, `VITE_PRODUCTION_HOST` set to your Vercel production domain or comma-separated hostnames, `VITE_GOOGLE_AUTH`, `VITE_POLAR_ENVIRONMENT=production`).
3. Update Supabase Auth **Site URL** and **Redirect URLs** to `https://your-app.vercel.app/`, and update Supabase Edge Function secret `APP_URL=https://your-app.vercel.app/`.
4. Redeploy `remind`, `checkout`, and `webhook` Edge Functions if modified, and keep `POLAR_ENVIRONMENT=production` with `POLAR_PRODUCTION_*` secrets for live billing.

### Push and recordings

Apply [push.sql](supabase/push.sql), deploy remind with the included function configuration, then substitute your project ref in [schedule.sql](supabase/schedule.sql) and apply it. The five-minute job uses an internal bearer token stored in Vault. The first dispatch generates VAPID keys in Vault and copies the 12 pinned clips to the voices bucket. For a fork, update the source URL or seed the bucket using `node scripts/upload.mjs` with server-only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Set VAPID_SUBJECT to your own contact URI.

Retrieve only the public key with `select decrypted_secret::jsonb->>'publicKey' from vault.decrypted_secrets where name='paani_vapid';`. Set `VITE_VAPID_PUBLIC_KEY`, `VITE_ENABLE_PUSH=true` and `VITE_PRODUCTION_HOST` to enable push on the intended HTTPS hostname(s). Enable notifications separately per device.

On iPhone:
1. Open the Vercel site in Safari, tap **Share → Add to Home Screen**, and launch Paani from the Home Screen.
2. Sign in and tap **Enable reminders here** in Settings (then test with **Test voice notification**).
3. **Voice playback behavior on iOS**: Apple's iOS WebKit does not allow Web Push payloads to play custom `.mp3` files while the phone is locked or the PWA is closed. When Paani is open or tapped from a notification, Paani plays the selected Hindi/Punjabi/English/Hinglish voice clip (or prompts for a single tap if iOS blocks cold-start autoplay). For **hands-free spoken alerts while locked** with AirPods/headphones or CarPlay, enable **Settings → Notifications → Announce Notifications → Paani** on iPhone so Siri reads each reminder aloud. True custom `.mp3`/`.caf` audio directly on the lock screen without headphones or tapping requires packaging the app as a native iOS app with APNs.

The job claims an interval before delivery. Failed sends wait for the next interval. Add pagination before exceeding the project RPC row limit.

The owner or admin can replace public recordings under Voice packs. Files must be MP3s up to 5 MB. The demo clips were synthesized with edge-tts. Punjabi uses phonetic input with a Hindi voice. Review pronunciation and usage rights before commercial release. Regenerate missing clips with Python edge-tts 7.4.2 and `python scripts/voices.py`.

### Embed

The public RPC exposes only today's total and goal in ml for shared profiles. The iframe refreshes every 15 seconds. Use this snippet on navnihal.com after verified owner sign-in.

```html
<iframe title="Navnihal’s water today" src="https://navnihalbhamra.github.io/paani/?progress=navnihal" width="100%" height="94" style="border:0;max-width:420px"></iframe>
```

## Polar

1. Create a single fixed USD 1.00 one-time product in [Polar Sandbox](https://sandbox.polar.sh/). Use a sandbox organization access token with product read and checkout write scopes.
2. Deploy checkout and webhook with [the included configuration](supabase/config.toml). In Polar subscribe a raw webhook to [order.paid](https://polar.sh/docs/api-reference/webhooks/order.paid) at `https://PROJECT_REF.supabase.co/functions/v1/webhook` using API version 2026-10.
3. Store APP_URL (the full web URL with trailing slash), POLAR_ENVIRONMENT=sandbox, POLAR_SANDBOX_PRODUCT_ID, POLAR_SANDBOX_ACCESS_TOKEN, POLAR_SANDBOX_USER_ID (a dedicated test user UUID) and POLAR_SANDBOX_WEBHOOK_SECRET in Supabase Edge Function secrets. Only VITE_POLAR_ENVIRONMENT=sandbox belongs in the frontend build.
4. Open the app with `?sandbox=1` and verify a test order with that non-owner account. Sandbox orders are stored in sandbox_receipts and unlock only one hour of app access. They never count as paid for reminder delivery. Checkout checks the Supabase session and product price, rejects owners and paid users, and binds the checkout to the authenticated UUID. Only a signed paid order for that product and UUID can write a purchase. The return URL only triggers status checks.
5. After merchant verification, use a separate production project with production credentials under POLAR_PRODUCTION_* and both environment selectors set to production. Never reuse the sandbox purchases table in production.

## License

MIT for the source code and original artwork. Third-party fonts, libraries and synthesized audio remain subject to their respective terms.
