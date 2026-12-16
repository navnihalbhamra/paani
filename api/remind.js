import { handleSchedule } from "@vercel/schedules";
import { sendNotification, setVapidDetails } from "web-push";
import {
  baseLines,
  isDue,
  listUserKeys,
  readJson,
  saveUserRecord,
  totalForDay,
} from "./_lib/store.js";

export const POST = handleSchedule(async () => {
  const publicKey =
    process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    console.warn("VAPID keys missing; skipping reminder dispatch");
    return;
  }
  setVapidDetails(
    process.env.VAPID_SUBJECT || "https://paani-ten.vercel.app",
    publicKey,
    privateKey,
  );

  const now = new Date();
  const keys = await listUserKeys();
  for (const key of keys) {
    const userId = key.replace(/^users\//, "").replace(/\.json$/, "");
    const record = await readJson(key).catch(() => null);
    if (!record) continue;
    const paid = record.role === "owner" || Boolean(record.purchase);
    const subs = record.subscriptions || [];
    if (!paid || !subs.length) continue;

    const total = totalForDay(record.logs, record.profile.zone, now);
    if (!isDue(record.profile, total, now)) continue;

    const packLines = baseLines.filter((l) => l.pack === record.profile.pack);
    const chosen = packLines[Math.floor(Math.random() * packLines.length)];
    if (!chosen) continue;

    record.profile.last_sent = now.toISOString();
    const expired = new Set();

    await Promise.all(
      subs.map(async ({ device, endpoint }) => {
        try {
          await sendNotification(
            device,
            JSON.stringify({ line: chosen.id, body: chosen.text }),
            { TTL: 300, timeout: 10000, urgency: "high" },
          );
        } catch (e) {
          const code = Number(e?.statusCode);
          if (code === 404 || code === 410) expired.add(endpoint);
        }
      }),
    );

    if (expired.size) {
      record.subscriptions = subs.filter((s) => !expired.has(s.endpoint));
    }
    await saveUserRecord(userId, record);
  }
});
