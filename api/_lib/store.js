import { createClerkClient, verifyToken } from "@clerk/backend";
import { get, put, del, list } from "@vercel/blob";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const linesJson = JSON.parse(
  readFileSync(resolve(process.cwd(), "lines.json"), "utf8"),
);

export const baseLines = Object.entries(linesJson).flatMap(([pack, texts]) =>
  texts.map((text, i) => ({ id: pack + i, pack, text })),
);

export const PACKS = ["Hindi", "Punjabi", "English", "Hinglish"];
export const INTERVALS = [15, 30, 45, 60, 90, 120, 180];

export function clerkClient() {
  return createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
}

export async function requireUser(request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw Object.assign(Error("Unauthorized"), { status: 401 });
  try {
    const payload = await verifyToken(token, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    return payload.sub;
  } catch {
    throw Object.assign(Error("Unauthorized"), { status: 401 });
  }
}

export async function readJson(pathname) {
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200 || !res.stream) return null;
  const text = await new Response(res.stream).text();
  return JSON.parse(text);
}

export async function writeJson(pathname, data) {
  await put(pathname, JSON.stringify(data), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
  });
}

export function defaultProfile(userId) {
  return {
    goal: 2000,
    unit: "glasses",
    cup: 250,
    wake: "08:00",
    sleep: "22:00",
    zone: "UTC",
    minutes: 60,
    pack: "Hindi",
    shared: false,
    slug: userId,
    last_sent: null,
  };
}

export function isUnlocked(record) {
  if (!record) return false;
  if (record.role === "owner") return true;
  if (record.purchase) return true;
  if (record.sandboxReceipt?.received_at) {
    const age =
      Date.now() - new Date(record.sandboxReceipt.received_at).getTime();
    return age < 3600000;
  }
  return false;
}

export function dateKey(time, zone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(time),
  );
}

export function localTimeHHMM(time, zone) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(time))
    .slice(0, 5);
}

export function totalForDay(logs, zone, now = new Date()) {
  const today = dateKey(now, zone);
  return (logs || [])
    .filter((l) => dateKey(l.created_at, zone) === today)
    .reduce((sum, l) => sum + l.ml, 0);
}

export function isDue(profile, total, now = new Date()) {
  if (total >= profile.goal) return false;
  if (profile.last_sent) {
    const nextAt =
      new Date(profile.last_sent).getTime() + profile.minutes * 60000;
    if (nextAt > now.getTime()) return false;
  }
  const local = localTimeHHMM(now, profile.zone);
  const w = profile.wake.slice(0, 5);
  const s = profile.sleep.slice(0, 5);
  return w < s ? local >= w && local < s : local >= w || local < s;
}

export async function getUserRecord(userId, emailHint) {
  let record = await readJson(`users/${userId}.json`);
  let changed = false;
  if (!record) {
    record = {
      profile: defaultProfile(userId),
      logs: [],
      subscriptions: [],
      role: null,
      purchase: null,
      sandboxReceipt: null,
    };
    changed = true;
  }
  const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
  let email = emailHint;
  if (!email && ownerEmail && record.role !== "owner") {
    const user = await clerkClient()
      .users.getUser(userId)
      .catch(() => null);
    const primary = user?.emailAddresses?.find(
      (e) => e.id === user.primaryEmailAddressId,
    );
    if (primary?.verification?.status === "verified") {
      email = primary.emailAddress;
    }
  }
  if (
    ownerEmail &&
    email &&
    email.toLowerCase() === ownerEmail &&
    record.role !== "owner"
  ) {
    record.role = "owner";
    record.profile.slug = "navnihal";
    record.profile.shared = true;
    record.profile.zone = "Asia/Kolkata";
    changed = true;
  }
  if (changed) {
    await saveUserRecord(userId, record);
  }
  return record;
}

export async function saveUserRecord(userId, record) {
  const cutoff = Date.now() - 10 * 86400000;
  record.logs = (record.logs || []).filter(
    (l) => new Date(l.created_at).getTime() >= cutoff,
  );
  await writeJson(`users/${userId}.json`, record);
  await syncPublicSlug(record);
}

export async function syncPublicSlug(record) {
  const slug = record?.profile?.slug;
  if (!slug) return;
  const path = `slugs/${slug}.json`;
  if (!record.profile.shared) {
    await del(path).catch(() => {});
    return;
  }
  const cutoff = Date.now() - 2 * 86400000;
  const recent = (record.logs || []).filter(
    (l) => new Date(l.created_at).getTime() >= cutoff,
  );
  await writeJson(path, {
    shared: true,
    goal: record.profile.goal,
    zone: record.profile.zone,
    logs: recent,
  });
}

export async function getCustomVoices() {
  return (await readJson("voices/custom.json")) || {};
}

export async function listUserKeys() {
  const keys = [];
  let cursor;
  do {
    const page = await list({ prefix: "users/", cursor, limit: 100 });
    for (const blob of page.blobs) keys.push(blob.pathname);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return keys;
}
