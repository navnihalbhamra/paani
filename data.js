import packs from "./lines.json";
const {
  VITE_CLERK_PUBLISHABLE_KEY: clerkKey,
  VITE_VAPID_PUBLIC_KEY: vapid,
  VITE_ENABLE_PUSH: enable,
  VITE_PRODUCTION_HOST: prodHosts,
} = import.meta.env;
export const publishableKey = clerkKey || "";
export const cloud = Boolean(publishableKey);
export const defaults = {
  goal: 2000,
  unit: "glasses",
  cup: 250,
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
export async function apiFetch(path, getToken, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (getToken) {
    const token = await getToken();
    if (!token) throw Error("Please sign in again.");
    headers.Authorization = "Bearer " + token;
  }
  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body !== "string") {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const res = await fetch(path, { ...options, headers, body });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Error(data?.error || "Request failed.");
  return data;
}
export function dateKey(time, zone) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(
    new Date(time),
  );
}
export const isIOS =
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isStandalone =
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    navigator.standalone === true);
const allowedHosts = (prodHosts || "")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);
export const worker = !!(
  cloud &&
  import.meta.env.PROD &&
  enable === "true" &&
  vapid &&
  "serviceWorker" in navigator &&
  allowedHosts.includes(location.hostname)
);
export async function subscribe(uid, getToken) {
  unlockAudio();
  if (isIOS && !isStandalone)
    throw Error(
      "On iPhone, tap Share → Add to Home Screen first, then open Paani from your Home Screen.",
    );
  if (!worker || !("PushManager" in window))
    throw Error("Push is unavailable in this build or browser.");
  if ((await Notification.requestPermission()) !== "granted")
    throw Error("Allow notifications in your browser settings.");
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: vapid,
  });
  await apiFetch("/api/state", getToken, {
    method: "POST",
    body: { action: "subscribe", device: sub.toJSON() },
  });
  localStorage.deviceOwner = uid;
}
export async function disconnect(uid, getToken) {
  if (worker && localStorage.deviceOwner === uid) {
    const sub = await (
      await navigator.serviceWorker.ready
    ).pushManager.getSubscription();
    if (sub) {
      await apiFetch("/api/state", getToken, {
        method: "POST",
        body: { action: "unsubscribe", endpoint: sub.endpoint },
      }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    delete localStorage.deviceOwner;
  }
}
export async function testNotification(line) {
  if (!("Notification" in window) || Notification.permission !== "granted")
    throw Error("Enable reminders on this device first.");
  const payload = { line: line.id, body: line.text };
  const reg = await navigator.serviceWorker?.ready;
  if (reg) {
    await reg.showNotification("Paani", {
      body: line.text,
      icon: new URL("192.png", reg.scope).href,
      tag: "paani-test",
      renotify: true,
      data: payload,
    });
  } else {
    new Notification("Paani", { body: line.text });
  }
}
let audio,
  unlocked = false,
  playToken = 0,
  speaking = false;
const silentWav =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
export function unlockAudio() {
  if (unlocked || typeof Audio === "undefined") return;
  if (!audio) audio = new Audio();
  if (speaking || !audio.paused) return;
  audio.src = silentWav;
  audio.volume = 0;
  audio
    .play()
    .then(() => {
      if (!speaking) {
        audio.pause();
        audio.volume = 1;
      }
      unlocked = true;
    })
    .catch(() => {
      audio.volume = 1;
    });
}
function speak(line, token, done) {
  if (!window.speechSynthesis) return done("Audio unavailable.");
  const s = new SpeechSynthesisUtterance(line.text);
  s.lang = {
    Hindi: "hi-IN",
    Punjabi: "pa-IN",
    English: "en-IN",
    Hinglish: "en-IN",
  }[line.pack];
  s.onend = () => {
    if (token === playToken) {
      speaking = false;
      done();
    }
  };
  s.onerror = () => {
    if (token === playToken) {
      speaking = false;
      done("Tap the speaker to play.");
    }
  };
  speechSynthesis.speak(s);
}
export function play(line, done) {
  const token = ++playToken;
  speaking = true;
  if (!audio) audio = new Audio();
  audio.onended = null;
  audio.onerror = null;
  audio.pause();
  audio.volume = 1;
  window.speechSynthesis?.cancel();
  const localSrc = import.meta.env.BASE_URL + "audio/" + line.id + ".mp3";
  const remoteSrc = line.audio_path || "";
  const start = (src, fallbackSrc) => {
    if (token !== playToken) return;
    audio.onended = () => {
      if (token === playToken) {
        speaking = false;
        done();
      }
    };
    audio.onerror = () => {
      if (token === playToken) {
        if (fallbackSrc) return start(fallbackSrc, "");
        speak(line, token, done);
      }
    };
    audio.src = src;
    audio
      .play()
      .then(() => {
        unlocked = true;
      })
      .catch((err) => {
        if (token !== playToken) return;
        if (err?.name === "NotAllowedError") {
          speaking = false;
          done("blocked");
          return;
        }
        if (fallbackSrc) return start(fallbackSrc, "");
        speak(line, token, done);
      });
  };
  start(remoteSrc || localSrc, remoteSrc ? localSrc : "");
}
export async function publicProgress(slug) {
  if (!cloud) return null;
  const res = await fetch("/api/progress?handle=" + encodeURIComponent(slug));
  if (!res.ok) return null;
  return res.json();
}
