import push from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const env = (name: string) => Deno.env.get(name)!;
Deno.serve(async (req) => {
  if (
    req.method !== "POST" ||
    !env("CRON_SECRET") ||
    req.headers.get("authorization") !== "Bearer " + env("CRON_SECRET")
  )
    return new Response(null, { status: 401 });
  push.setVapidDetails(
    env("VAPID_SUBJECT"),
    env("VAPID_PUBLIC_KEY"),
    env("VAPID_PRIVATE_KEY"),
  );
  const db = createClient(
    env("SUPABASE_URL"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
  );
  const { data, error } = await db.rpc("claim_reminders");
  if (error) throw error;
  let failed = 0;
  for (let i = 0; i < data.length; i += 20)
    await Promise.all(
      data.slice(i, i + 20).map(async ({ device, line, body }) => {
        try {
          await push.sendNotification(device, JSON.stringify({ line, body }), {
            TTL: 300,
            timeout: 10000,
          });
        } catch (e) {
          if ([404, 410].includes(e.statusCode))
            await db
              .from("push_subscriptions")
              .delete()
              .eq("endpoint", device.endpoint);
          else failed++;
        }
      }),
    );
  return Response.json({ devices: data.length, failed });
});
