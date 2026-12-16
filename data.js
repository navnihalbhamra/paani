import { createClient } from "@supabase/supabase-js";
import packs from "./lines.json";
const {
  VITE_SUPABASE_URL: url,
  VITE_SUPABASE_PUBLISHABLE_KEY: key,
  VITE_VAPID_PUBLIC_KEY: vapid,
  VITE_ENABLE_PUSH: enable,
} = import.meta.env;
export const db = url && key ? createClient(url, key) : null;
export const defaults = {
  goal: 2000,
  unit: "glasses",
  wake: "08:00",
  sleep: "22:00",
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  minutes: 60,
  pack: "Hindi",
  shared: false,
};
export const lines = Object.entries(packs).flatMap(([pack, texts]) =>
  texts.map((text, i) => ({ id: pack + i, pack, text })),
);
export async function query(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
export function dateKey(time, zone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(time),
  );
}
export const worker = !!(
  db &&
  import.meta.env.PROD &&
  enable === "true" &&
  vapid &&
  "serviceWorker" in navigator &&
  location.hostname === import.meta.env.VITE_PRODUCTION_HOST
);
export async function subscribe(uid) {
  if (!worker || !("PushManager" in window))
    throw Error("Push is unavailable in this build or browser.");
  if ((await Notification.requestPermission()) !== "granted")
    throw Error("Allow notifications in your browser settings.");
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: vapid,
  });
  await query(db.rpc("register_device", { device: sub.toJSON() }));
  localStorage.deviceOwner = uid;
}
export async function disconnect(uid) {
  if (worker && localStorage.deviceOwner === uid) {
    const sub = await (
      await navigator.serviceWorker.ready
    ).pushManager.getSubscription();
    if (sub) {
      await query(
        db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint),
      );
      await sub.unsubscribe();
    }
    delete localStorage.deviceOwner;
  }
}
let audio;
export function play(line, done) {
  audio?.pause();
  window.speechSynthesis?.cancel();
  audio = new Audio(
    line.audio_path
      ? db.storage.from("voices").getPublicUrl(line.audio_path).data.publicUrl
      : import.meta.env.BASE_URL + "audio/" + line.id + ".mp3",
  );
  audio.onended = done;
  const current = audio;
  audio.play().catch(() => {
    if (current !== audio) return;
    if (!window.speechSynthesis) return done("Audio unavailable.");
    const s = new SpeechSynthesisUtterance(line.text);
    s.lang = {
      Hindi: "hi-IN",
      Punjabi: "pa-IN",
      English: "en-IN",
      Hinglish: "en-IN",
    }[line.pack];
    s.onend = () => done();
    s.onerror = () => done("Tap the speaker to play.");
    speechSynthesis.speak(s);
  });
}
export async function publicProgress(slug) {
  if (!db) return null;
  return (await query(db.rpc("progress", { handle: slug })))[0];
}
