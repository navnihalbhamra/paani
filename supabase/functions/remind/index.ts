import push from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";
const env = (name: string) => Deno.env.get(name)!;
Deno.serve(async (req) => {
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (req.method !== "POST" || !token)
    return new Response(null, { status: 401 });
  const db = createClient(
    env("SUPABASE_URL"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
  );
  let { data: keys, error: configError } = await db.rpc("push_config", {
    token,
  });
  if (configError) throw configError;
  if (!keys) return new Response(null, { status: 401 });
  if (!keys.publicKey) {
    const initialized = await db.rpc("push_config", {
      token,
      new_keys: push.generateVAPIDKeys(),
    });
    if (initialized.error) throw initialized.error;
    keys = initialized.data;
  }
  push.setVapidDetails(
    env("VAPID_SUBJECT") || "https://navnihal.com",
    keys.publicKey,
    keys.privateKey,
  );
  // Copy missing demo audio once from the pinned public source. Never overwrite custom recordings.
  const missing = await db
    .from("voice_lines")
    .select("id")
    .is("audio_path", null)
    .eq("is_custom", false);
  if (missing.error) throw missing.error;
  const imported = await Promise.allSettled(
    missing.data.map(async ({ id }) => {
      if (!/^(English|Hindi|Punjabi|Hinglish)[0-2]$/.test(id))
        throw Error("Invalid line");
      const path = id + ".mp3";
      const response = await fetch(
        "https://raw.githubusercontent.com/navnihalbhamra/paani/ff62949a17e0c1bf3d2fb558f453923a62169668/public/audio/" +
          path,
        { signal: AbortSignal.timeout(8000) },
      );
      if (!response.ok) throw Error("Clip unavailable");
      const uploaded = await db.storage
        .from("voices")
        .upload(path, await response.arrayBuffer(), {
          contentType: "audio/mpeg",
          upsert: true,
        });
      if (uploaded.error) throw uploaded.error;
      const updated = await db
        .from("voice_lines")
        .update({ audio_path: path })
        .eq("id", id)
        .is("audio_path", null)
        .eq("is_custom", false);
      if (updated.error) throw updated.error;
    }),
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
            urgency: "high",
          });
        } catch (e) {
          if (
            e &&
            typeof e === "object" &&
            "statusCode" in e &&
            [404, 410].includes(Number(e.statusCode))
          )
            await db
              .from("push_subscriptions")
              .delete()
              .eq("endpoint", device.endpoint);
          else failed++;
        }
      }),
    );
  return Response.json({
    devices: data.length,
    failed,
    importFailures: imported.filter((r) => r.status === "rejected").length,
  });
});
