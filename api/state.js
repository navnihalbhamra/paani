import {
  INTERVALS,
  PACKS,
  baseLines,
  getCustomVoices,
  getUserRecord,
  isUnlocked,
  requireUser,
  saveUserRecord,
} from "./_lib/store.js";

const PUSH_ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)\//;

function json(data, status = 200) {
  return Response.json(data, { status });
}

function validateZone(zone) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export async function GET(request) {
  try {
    const userId = await requireUser(request);
    const [record, custom] = await Promise.all([
      getUserRecord(userId),
      getCustomVoices(),
    ]);
    return json({
      unlocked: isUnlocked(record),
      admin: record.role === "owner" || record.role === "admin",
      profile: record.profile,
      logs: record.logs || [],
      voices: baseLines.map((l) => ({
        ...l,
        audio_path: custom[l.id]
          ? `/api/voices?id=${encodeURIComponent(l.id)}`
          : null,
      })),
      endpoints: (record.subscriptions || []).map((s) => s.endpoint),
    });
  } catch (e) {
    return json({ error: e.message || "Error" }, e.status || 500);
  }
}

export async function POST(request) {
  try {
    const userId = await requireUser(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.action !== "string")
      return json({ error: "Invalid request" }, 400);

    const record = await getUserRecord(userId);
    const unlocked = isUnlocked(record);

    if (body.action === "unsubscribe") {
      record.subscriptions = (record.subscriptions || []).filter(
        (s) => s.endpoint !== body.endpoint,
      );
      await saveUserRecord(userId, record);
      return json({
        profile: record.profile,
        logs: record.logs,
        endpoints: record.subscriptions.map((s) => s.endpoint),
      });
    }

    if (!unlocked) return json({ error: "Locked" }, 403);

    if (body.action === "drink") {
      const ml = Math.round(Number(body.ml));
      if (!Number.isFinite(ml) || ml < 1 || ml > 5000)
        return json({ error: "Invalid cup size" }, 400);
      record.logs = [
        ...(record.logs || []),
        {
          id: crypto.randomUUID(),
          ml,
          target: record.profile.goal,
          created_at: new Date().toISOString(),
        },
      ];
      await saveUserRecord(userId, record);
    } else if (body.action === "undo") {
      const logs = record.logs || [];
      if (body.id) record.logs = logs.filter((l) => l.id !== body.id);
      else if (logs.length) record.logs = logs.slice(0, -1);
      await saveUserRecord(userId, record);
    } else if (body.action === "saveCup") {
      const cup = Math.round(Number(body.cup));
      if (!Number.isFinite(cup) || cup < 1 || cup > 5000)
        return json({ error: "Choose a cup size between 1 and 5000 ml." }, 400);
      record.profile = { ...record.profile, cup };
      await saveUserRecord(userId, record);
    } else if (body.action === "saveProfile") {
      const p = body.profile || {};
      const goal = Math.round(Number(p.goal));
      const cup = Math.round(Number(p.cup ?? record.profile.cup ?? 250));
      const minutes = Number(p.minutes);
      const wake = String(p.wake || "").slice(0, 5);
      const sleep = String(p.sleep || "").slice(0, 5);
      if (
        !Number.isFinite(goal) ||
        goal < 1 ||
        goal > 20000 ||
        !Number.isFinite(cup) ||
        cup < 1 ||
        cup > 5000 ||
        !["ml", "glasses"].includes(p.unit) ||
        !/^\d{2}:\d{2}$/.test(wake) ||
        !/^\d{2}:\d{2}$/.test(sleep) ||
        wake === sleep ||
        !validateZone(p.zone) ||
        !INTERVALS.includes(minutes) ||
        !PACKS.includes(p.pack)
      ) {
        return json({ error: "Invalid profile settings" }, 400);
      }
      record.profile = {
        ...record.profile,
        goal,
        cup,
        unit: p.unit,
        wake,
        sleep,
        zone: p.zone,
        minutes,
        pack: p.pack,
        shared: Boolean(p.shared),
      };
      await saveUserRecord(userId, record);
    } else if (body.action === "subscribe") {
      const device = body.device;
      if (
        !device ||
        JSON.stringify(device).length > 4096 ||
        !PUSH_ENDPOINT.test(device.endpoint || "")
      ) {
        return json({ error: "Invalid push endpoint" }, 400);
      }
      const subs = (record.subscriptions || []).filter(
        (s) => s.endpoint !== device.endpoint,
      );
      subs.push({
        endpoint: device.endpoint,
        device,
        created_at: new Date().toISOString(),
      });
      record.subscriptions = subs;
      await saveUserRecord(userId, record);
    } else {
      return json({ error: "Unknown action" }, 400);
    }

    return json({
      profile: record.profile,
      logs: record.logs,
      endpoints: (record.subscriptions || []).map((s) => s.endpoint),
    });
  } catch (e) {
    return json({ error: e.message || "Error" }, e.status || 500);
  }
}
