import React, { useState as state, useEffect as effect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Moon,
  Sun,
  Settings,
  Volume2,
  Undo2,
  GlassWater,
  Flame,
  Check,
  Droplet,
  X,
  Bell,
  Play,
  ArrowRight,
  LogOut,
  Headphones,
  ChevronRight,
  UserRound,
  Sparkles,
  Clock,
  ShieldCheck,
} from "lucide-react";
import "@fontsource-variable/nunito";
import "@fontsource-variable/dm-sans";
import "@fontsource/noto-sans-devanagari/700.css";
import Scene from "./Scene";
import {
  db,
  defaults,
  lines,
  query,
  dateKey,
  worker,
  isIOS,
  isStandalone,
  subscribe,
  disconnect,
  testNotification,
  unlockAudio,
  play,
  publicProgress,
} from "./data";
import "./style.css";
const base = new URL(import.meta.env.BASE_URL, location.origin).href;
const paymentMode = import.meta.env.VITE_POLAR_ENVIRONMENT;
const sandbox =
  paymentMode === "sandbox" &&
  new URL(location.href).searchParams.get("sandbox") === "1";
const billing = paymentMode === "production" || sandbox;
const url = new URL(location.href),
  slug = url.searchParams.get("progress");
const read = (key, fallback) =>
  JSON.parse(localStorage.getItem("paani." + key) || "null") ?? fallback;
function Progress({ handle }) {
  const [value, set] = state();
  effect(() => {
    const refresh = () =>
      publicProgress(handle)
        .then(set)
        .catch(() => set(null));
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [handle]);
  return value ? (
    <div className="embed">
      <div className="row">
        <b>
          <Droplet size={17} /> {handle === "navnihal" ? "Navnihal" : "Paani"}{" "}
          today
        </b>
        <b>
          {value.total} / {value.goal} ml
        </b>
      </div>
      <Meter {...value} />
    </div>
  ) : slug ? (
    <p>Progress unavailable</p>
  ) : null;
}
function Meter({ total, goal }) {
  return (
    <div
      className="meter"
      role="progressbar"
      aria-label="Water today"
      aria-valuemax={goal}
      aria-valuenow={Math.min(total, goal)}
    >
      <div style={{ width: Math.min(100, (total / goal) * 100) + "%" }} />
    </div>
  );
}
function App() {
  const [dark, theme] = state(read("night", false)),
    [modal, open] = state(""),
    [profile, setProfile] = state(read("profile", defaults)),
    [logs, setLogs] = state(read("logs", [])),
    [user, login] = state(null),
    [authReady, setAuthReady] = state(!db),
    [access, allow] = state(false),
    [admin, manage] = state(false);
  const [voices, setVoices] = state(lines),
    [index, choose] = state(0),
    [talking, talk] = state(""),
    [pendingVoice, setPendingVoice] = state(null),
    [now, tick] = state(Date.now()),
    [message, notify] = state(""),
    [busy, lock] = state(false),
    [install, prompt] = state(null);
  const activeUser = useRef(null),
    revision = useRef(0),
    hasCupColumn = useRef(false);
  activeUser.current = user?.id;
  const dialog = useRef(),
    pending = useRef(url.searchParams.get("say"));
  const today = dateKey(now, profile.zone),
    pack = voices.filter((v) => v.pack === profile.pack),
    current = pack[index % pack.length];
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today + "T12:00Z");
    d.setUTCDate(d.getUTCDate() + i - 6);
    const key = d.toISOString().slice(0, 10),
      items = logs.filter((l) => dateKey(l.created_at, profile.zone) === key);
    const total = items.reduce((n, l) => n + l.ml, 0);
    return {
      key,
      items,
      total,
      hit:
        total >=
        (i === 6 ? profile.goal : items.at(-1)?.target || profile.goal),
      label: d.toLocaleDateString("en", { weekday: "short", timeZone: "UTC" }),
    };
  });
  const { items, total, hit } = days[6];
  let streak = 0;
  for (let i = hit ? 6 : 5; i >= 0 && days[i].hit; i--) streak++;
  const cup = Math.min(5000, Math.max(1, Number(profile.cup) || 250)),
    glass = profile.unit === "glasses",
    unit = glass ? cup : 1,
    fmt = (n) => (glass ? Math.round((n / unit) * 10) / 10 : n);
  function say(line) {
    setPendingVoice(null);
    talk(line.id);
    play(line, (err) => {
      talk("");
      if (err === "blocked") {
        setPendingVoice(line);
        notify("Tap anywhere to hear your voice reminder.");
      } else if (typeof err === "string") notify(err);
    });
  }
  async function run(fn) {
    if (busy) return;
    lock(true);
    try {
      await fn();
    } catch (e) {
      notify(e.message || "Please try again.");
    } finally {
      lock(false);
    }
  }
  effect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage["paani.night"] = JSON.stringify(dark);
  }, [dark]);
  effect(() => {
    if (modal) dialog.current.showModal();
    else dialog.current.close();
  }, [modal]);
  effect(() => {
    const t = setTimeout(() => notify(""), 4000);
    return () => clearTimeout(t);
  }, [message]);
  effect(() => {
    if (!pendingVoice) return;
    const resume = () => {
      const line = pendingVoice;
      setPendingVoice(null);
      say(line);
    };
    window.addEventListener("pointerdown", resume, {
      once: true,
      capture: true,
    });
    window.addEventListener("keydown", resume, { once: true, capture: true });
    return () => {
      window.removeEventListener("pointerdown", resume, { capture: true });
      window.removeEventListener("keydown", resume, { capture: true });
    };
  }, [pendingVoice]);
  effect(() => {
    const handler = (e) => {
      e.preventDefault();
      prompt(e);
    };
    window.addEventListener("beforeinstallprompt", handler);
    const t = setInterval(() => tick(Date.now()), 15000);
    const auth = db?.auth.onAuthStateChange((_, s) => {
      login(s?.user || null);
      setAuthReady(true);
    });
    if (worker)
      navigator.serviceWorker
        .register(base + "sw.js")
        .catch((e) => notify(e.message));
    return () => {
      clearInterval(t);
      auth?.data.subscription.unsubscribe();
      window.removeEventListener("beforeinstallprompt", handler);
    };
  }, []);
  async function refresh() {
    const version = ++revision.current;
    const data = await query(
      db
        .from("intake_logs")
        .select("*")
        .gte("created_at", new Date(Date.now() - 9 * 86400000).toISOString())
        .order("created_at"),
    );
    if (activeUser.current === user?.id && version === revision.current)
      setLogs(data);
  }
  effect(() => {
    if (!db) return;
    let cancelled = false;
    query(db.from("voice_lines").select("*").order("id"))
      .then((v) => {
        if (v.length && !cancelled) setVoices(v);
      })
      .catch(() => {});
    if (!user) {
      setVoices(lines);
      setProfile(read("profile", defaults));
      setLogs(read("logs", []));
      allow(false);
      manage(false);
      return;
    }
    setLogs([]);
    allow(false);
    manage(false);
    open("");
    let retry,
      attempts = 0;
    const load = async () => {
      const [p, ok, role] = await Promise.all([
        query(db.from("profiles").select("*").single()),
        query(db.rpc("unlocked")),
        query(db.from("user_roles").select("*")),
      ]);
      if (cancelled) return;
      hasCupColumn.current = "cup" in p;
      setProfile({ ...p, cup: p.cup ?? read("cup." + user.id, 250) });
      allow(ok);
      manage(!!role.length);
      clearTimeout(retry);
      if (!ok && url.searchParams.has("paid") && attempts++ < 12) {
        open("Confirming payment");
        retry = setTimeout(() => load().catch((e) => notify(e.message)), 2500);
      } else if (!ok)
        open(url.searchParams.has("paid") ? "Payment pending" : "Unlock Paani");
      else {
        if (url.searchParams.has("paid")) {
          url.searchParams.delete("paid");
          history.replaceState({}, "", base);
          notify(
            "Paani unlocked! Open Settings to enable iPhone voice alerts.",
          );
        }
        open((m) =>
          ["Unlock Paani", "Confirming payment", "Payment pending"].includes(m)
            ? ""
            : m,
        );
        await refresh();
      }
    };
    load().catch((e) => notify(e.message));

    const sub = db
      .channel("today")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "intake_logs" },
        () => refresh().catch((e) => notify(e.message)),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles" },
        (e) =>
          setProfile((prev) => ({
            ...e.new,
            cup: e.new.cup ?? prev.cup ?? 250,
          })),
      )
      .subscribe();
    const sync = () => {
      if (document.visibilityState === "visible")
        load().catch((e) => notify(e.message));
    };
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelled = true;
      clearTimeout(retry);
      db.removeChannel(sub);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [user?.id]);
  effect(() => {
    const receive = (e) => {
      const id = e.data?.line;
      const line = voices.find((v) => v.id === id);
      if (line) {
        choose(Number(id.slice(-1)));
        say(line);
      }
    };
    if (pending.current && ((user && access) || (authReady && !user))) {
      receive({ data: { line: pending.current } });
      pending.current = null;
      history.replaceState({}, "", base);
    }
    navigator.serviceWorker?.addEventListener("message", receive);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", receive);
  }, [voices, access, authReady, user?.id]);
  async function drink(undo) {
    unlockAudio();
    if (user && !access) return open("Unlock Paani");
    const item = {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      ml: cup,
      target: profile.goal,
    };
    if (user) {
      try {
        await query(
          undo
            ? db.from("intake_logs").delete().eq("id", items.at(-1).id)
            : db
                .from("intake_logs")
                .insert({ user_id: user.id, ml: cup, target: profile.goal }),
        );
      } catch (e) {
        if (String(e?.message || "").includes("intake_logs_ml_check"))
          throw Error(
            `Run supabase/cup.sql in Supabase SQL Editor to log ${cup} ml cups.`,
          );
        throw e;
      }
      await refresh();
    } else {
      const result = undo
        ? logs.filter((l) => l.id !== items.at(-1).id)
        : [...logs, item];
      localStorage["paani.logs"] = JSON.stringify(result);
      setLogs(result);
    }
    if (!undo) {
      choose((i) => (i + 1) % 3);
      if (!hit && total + cup >= profile.goal)
        notify("Goal reached! Shabaash! 💙");
    }
    tick(Date.now());
  }
  function settings() {
    open(user && !access ? "Unlock Paani" : "Settings");
  }
  async function saveCup(value) {
    unlockAudio();
    const nextCup = Math.round(Number(value));
    if (!Number.isFinite(nextCup) || nextCup < 1 || nextCup > 5000)
      throw Error("Choose a cup size between 1 and 5000 ml.");
    const next = { ...profile, cup: nextCup };
    if (user) {
      localStorage["paani.cup." + user.id] = JSON.stringify(nextCup);
      if (hasCupColumn.current)
        await query(
          db
            .from("profiles")
            .update({ cup: nextCup })
            .eq("user_id", user.id)
            .select()
            .single(),
        );
    } else localStorage["paani.profile"] = JSON.stringify(next);
    setProfile(next);
    open("");
    notify(`Cup size set to ${nextCup} ml`);
  }
  async function save(e) {
    unlockAudio();
    const data = Object.fromEntries(new FormData(e.target));
    if (data.wake === data.sleep)
      throw Error("Choose different wake and sleep times.");
    const nextCup = Math.round(Number(data.cup) || cup);
    if (!Number.isFinite(nextCup) || nextCup < 1 || nextCup > 5000)
      throw Error("Choose a cup size between 1 and 5000 ml.");
    const p = {
      ...data,
      shared: !!data.shared,
      goal: Math.min(
        20000,
        Number(data.goal) * (data.unit === "glasses" ? nextCup : 1),
      ),
      minutes: Number(data.minutes),
    };
    delete p.cup;
    if (user) {
      localStorage["paani.cup." + user.id] = JSON.stringify(nextCup);
      const patch = hasCupColumn.current ? { ...p, cup: nextCup } : p;
      await query(
        db
          .from("profiles")
          .update(patch)
          .eq("user_id", user.id)
          .select()
          .single(),
      );
    } else
      localStorage["paani.profile"] = JSON.stringify({ ...p, cup: nextCup });
    setProfile({ ...profile, ...p, cup: nextCup });
    choose(0);
    open("");
    notify("Settings saved");
  }
  async function replace(line, file) {
    if (!file) return;
    const path = crypto.randomUUID() + ".mp3";
    await query(db.storage.from("voices").upload(path, file));
    await query(
      db
        .from("voice_lines")
        .update({ audio_path: path, is_custom: true })
        .eq("id", line.id)
        .select()
        .single(),
    );
    setVoices(voices.map((v) => (v === line ? { ...v, audio_path: path } : v)));
    notify("Recording updated");
  }
  return (
    <>
      <Scene />
      <header>
        <button className="brand" onClick={() => open("About Paani")}>
          <img src={import.meta.env.BASE_URL + "drop.svg"} />
          Paani
        </button>
        <nav>
          <button title="Switch theme" onClick={() => theme(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </button>
          <button title="Settings" onClick={settings}>
            <Settings />
          </button>
          <button
            className="sign"
            onClick={() =>
              open(user ? "Account" : db ? "Sign in" : "Voice packs")
            }
          >
            {user ? <UserRound /> : db ? "Sign in" : "Voices"}
            {!user && <ArrowRight size={18} />}
          </button>
        </nav>
      </header>
      <main>
        {!access && (
          <div className="hero-intro">
            <span className="hero-badge">
              <Sparkles size={14} /> Dehydration hits focus before thirst
            </span>
            <p className="hero-title">Water reminders with a real voice.</p>
          </div>
        )}
        {pendingVoice && !modal && (
          <button
            type="button"
            className="voice-prompt"
            onClick={() => say(pendingVoice)}
          >
            <Volume2 size={18} />
            Tap to play: “{pendingVoice.text}”
          </button>
        )}
        <button
          className={"bubble " + (talking ? "playing" : "")}
          onClick={() => say(current)}
          title="Play reminder"
        >
          <span>{current.text}</span>
          <i>
            <Volume2 size={21} />
          </i>
        </button>
        <div className="friend">
          <span>✦</span>
          <img
            className={talking ? "bounce" : ""}
            key={total}
            src={import.meta.env.BASE_URL + "drop.svg"}
            alt="Paani waving"
          />
          <span>✦</span>
        </div>
        <section className="card">
          <div className="row">
            <h1>Today’s water</h1>
            <div className="pills">
              <button
                type="button"
                className="cup-chip"
                onClick={() => open("Cup size")}
                title="Change cup or bottle size"
              >
                <GlassWater size={15} />
                {cup} ml
              </button>
              <button className="pill" onClick={() => open("Voice packs")}>
                <Headphones size={17} />
                {profile.pack}
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
          <div className="row numbers">
            <div>
              <strong>{fmt(total)}</strong> / {fmt(profile.goal)} {profile.unit}
            </div>
            <b>{Math.round((total / profile.goal) * 100)}%</b>
          </div>
          <Meter total={total} goal={profile.goal} />
          <div className="actions">
            <button
              className="primary drink"
              disabled={busy}
              onClick={() => run(() => drink(false))}
            >
              <GlassWater /> I drank <span>+{cup} ml</span>
            </button>
            <button
              className="undo"
              title="Undo last drink"
              disabled={!items.length || busy}
              onClick={() => run(() => drink(true))}
            >
              <Undo2 />
            </button>
          </div>
          <div className="row week">
            <h2>
              <Flame fill="#ffb137" color="#f87828" size={21} />
              {streak} day streak
            </h2>
            <span>Last 7 days</span>
          </div>
          <div className="row days">
            {days.map((d, i) => (
              <div
                key={d.key}
                className={i === 6 ? "today" : ""}
                title={d.key + " · " + d.total + " ml"}
              >
                <i className={d.hit ? "hit" : d.total ? "part" : ""}>
                  {d.hit ? (
                    <Check />
                  ) : (
                    <Droplet size={18} fill="currentColor" strokeWidth={1} />
                  )}
                </i>
                {d.label}
              </div>
            ))}
          </div>
        </section>
        {access ? (
          <button className="foot" onClick={() => open("Settings")}>
            <Bell size={16} />
            Reminder settings
          </button>
        ) : (
          <div className="hero-cta">
            <button
              type="button"
              className="primary hero-buy"
              onClick={() =>
                open(user ? "Unlock Paani" : db ? "Sign in" : "About Paani")
              }
            >
              {user
                ? "Unlock lifetime access · $1"
                : db
                  ? "Sign in · Unlock for $1 once"
                  : "About Paani · $1 lifetime unlock"}
              <ArrowRight size={18} />
            </button>
            <a className="foot" href="#landing-story">
              Why Paani works ↓
            </a>
          </div>
        )}
      </main>
      {!access && <LandingPage {...{ voices, talking, say, user, open }} />}
      <dialog
        ref={dialog}
        onCancel={() => open("")}
        onClick={(e) => {
          if (e.target === dialog.current) open("");
        }}
      >
        <article key={modal}>
          <div className="row">
            <h2>{modal}</h2>
            <button title="Close" onClick={() => open("")}>
              <X />
            </button>
          </div>
          {modal === "Settings" && (
            <SettingsForm
              {...{
                profile,
                user,
                open,
                save,
                run,
                busy,
                install,
                admin,
                current,
                say,
              }}
            />
          )}
          {modal === "Cup size" && <CupForm {...{ cup, saveCup, run, busy }} />}
          {modal === "Voice packs" && (
            <>
              <p>Tap to play a line. Choose your pack in Settings.</p>
              {Object.keys(Object.groupBy(voices, (v) => v.pack)).map(
                (name) => (
                  <div key={name}>
                    <h3>{name}</h3>
                    {voices
                      .filter((v) => v.pack === name)
                      .map((v) => (
                        <div key={v.id}>
                          <button className="line" onClick={() => say(v)}>
                            {talking === v.id ? (
                              <Volume2 />
                            ) : (
                              <Play size={16} />
                            )}
                            {v.text}
                          </button>
                          {admin && (
                            <label>
                              Replace MP3
                              <input
                                type="file"
                                accept="audio/mpeg"
                                onChange={(e) =>
                                  run(() => replace(v, e.target.files[0]))
                                }
                              />
                            </label>
                          )}
                        </div>
                      ))}
                  </div>
                ),
              )}
              <button className="primary" onClick={settings}>
                Choose voice
              </button>
            </>
          )}
          {modal === "About Paani" && (
            <>
              <h3>A little nudge to drink water.</h3>
              <p>
                Pick a voice and set your hours.{" "}
                {db
                  ? "The one-time unlock is $1. Your tracker works locally before sign-in."
                  : "The $1 unlock, sign-in and notifications are coming later."}{" "}
                Local drinks stay in this browser.
              </p>
              <button className="line" onClick={() => open("Voice packs")}>
                <Volume2 />
                Listen to four voice packs
              </button>
              <button
                className="line"
                onClick={() => open("Announce Notifications")}
              >
                <Bell />
                iPhone Announce Notifications guide
              </button>
              <Progress handle="navnihal" />
              <button
                className="primary"
                onClick={() => (user || !db ? settings() : open("Sign in"))}
              >
                {user || !db ? "Settings" : "Sign in"}
              </button>
            </>
          )}
          {modal === "Sign in" &&
            (db ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const email = e.target.email.value;
                  const password = e.target.password?.value;
                  run(async () => {
                    if (password)
                      return query(
                        db.auth.signInWithPassword({ email, password }),
                      );
                    await query(
                      db.auth.signInWithOtp({
                        email,
                        options: { emailRedirectTo: base },
                      }),
                    );
                    notify("Check your inbox for a sign-in link.");
                  });
                }}
              >
                <p>
                  {sandbox
                    ? "Sandbox only. No money will be charged."
                    : billing
                      ? "Unlock device sync and reminders for $1 once."
                      : "Email sign-in is currently limited to the Paani project team. You can keep tracking water on this device without signing in."}
                </p>
                <button
                  type="button"
                  disabled={import.meta.env.VITE_GOOGLE_AUTH !== "true"}
                  className="line"
                  onClick={() =>
                    run(() =>
                      query(
                        db.auth.signInWithOAuth({
                          provider: "google",
                          options: { redirectTo: base },
                        }),
                      ),
                    )
                  }
                >
                  {import.meta.env.VITE_GOOGLE_AUTH === "true"
                    ? "Continue with Google"
                    : "Google sign-in coming soon"}
                </button>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                {sandbox && (
                  <label>
                    Sandbox password
                    <input
                      type="password"
                      name="password"
                      autoComplete="current-password"
                      required
                    />
                  </label>
                )}
                <button disabled={busy} className="primary">
                  {sandbox
                    ? "Sign in to test checkout"
                    : "Email me a sign-in link"}
                </button>
              </form>
            ) : (
              <>
                <p>
                  This preview saves drinks in this browser. Google and email
                  sign-in, sync and payments need a cloud connection.
                </p>
                <button className="primary" onClick={() => open("")}>
                  Continue locally
                </button>
              </>
            ))}
          {modal === "Confirming payment" && (
            <p>Waiting for Polar to confirm your order…</p>
          )}
          {modal === "Payment pending" && (
            <>
              <p>
                Your order hasn’t been confirmed. If you paid, don’t pay again.
                Check your Polar receipt and refresh to retry.
              </p>
              <button className="primary" onClick={() => location.reload()}>
                Check again
              </button>
            </>
          )}
          {modal === "Unlock Paani" && (
            <>
              <p>
                Pay $1 once (no subscription ever) to unlock cloud sync,
                scheduled voice reminders in 4 languages, and the iPhone
                Announce Notifications setup.
              </p>
              {billing ? (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const session = await query(
                        db.functions.invoke("checkout", {
                          body: { environment: paymentMode },
                        }),
                      );
                      location.assign(session.url);
                    })
                  }
                >
                  {paymentMode === "sandbox"
                    ? "Test Polar checkout · $1"
                    : "Pay $1 once with Polar"}
                </button>
              ) : (
                <p>
                  Polar checkout isn’t open yet. You can sign out and keep
                  tracking locally.
                </p>
              )}
              <button onClick={() => open("Account")}>Account</button>
            </>
          )}
          {modal === "Announce Notifications" && (
            <AnnounceGuide
              {...{ user, open, run, busy, current, say, notify }}
            />
          )}
          {modal === "Account" && (
            <>
              <p>{user?.email}</p>
              <button
                className="line"
                onClick={() =>
                  run(async () => {
                    await disconnect(user.id);
                    await query(db.auth.signOut());
                    open("");
                  })
                }
              >
                <LogOut />
                Sign out
              </button>
            </>
          )}
          {message && <div role="status">{message}</div>}
        </article>
      </dialog>
      {message && !modal && <aside role="status">{message}</aside>}
    </>
  );
}
function CupForm({ cup: initial, saveCup, run, busy }) {
  const [value, setValue] = state(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveCup(value));
      }}
    >
      <p>
        Pick a quick preset or enter your exact cup, glass, or bottle size in
        ml.
      </p>
      <div className="presets">
        {[250, 350, 500, 750, 1000].map((ml) => (
          <button
            key={ml}
            type="button"
            className={"preset " + (Number(value) === ml ? "active" : "")}
            onClick={() => setValue(ml)}
          >
            {ml} ml
          </button>
        ))}
      </div>
      <label>
        Custom size (ml)
        <input
          name="cup"
          type="number"
          min="1"
          max="5000"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button className="primary" disabled={busy}>
        Save cup size
      </button>
    </form>
  );
}
function SettingsForm({
  profile: p,
  user,
  open,
  save,
  run,
  busy,
  install,
  current,
  say,
}) {
  const [unit, set] = state(p.unit);
  const [cup, setCup] = state(Number(p.cup) || 250);
  const cupNum = Math.min(5000, Math.max(1, Number(cup) || 250));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => save(e));
      }}
    >
      <div className="pair">
        <label>
          Daily goal
          <input
            key={unit}
            name="goal"
            type="number"
            min="1"
            max={unit === "ml" ? 20000 : Math.floor(20000 / cupNum)}
            required
            defaultValue={unit === "ml" ? p.goal : Math.ceil(p.goal / cupNum)}
          />
        </label>
        <label>
          Unit
          <select
            name="unit"
            value={unit}
            onChange={(e) => set(e.target.value)}
          >
            <option>glasses</option>
            <option>ml</option>
          </select>
        </label>
      </div>
      <label>
        Cup / bottle size (ml)
        <input
          name="cup"
          type="number"
          min="1"
          max="5000"
          required
          value={cup}
          onChange={(e) => setCup(e.target.value)}
        />
      </label>
      <div className="presets">
        {[250, 350, 500, 750, 1000].map((ml) => (
          <button
            key={ml}
            type="button"
            className={"preset " + (Number(cup) === ml ? "active" : "")}
            onClick={() => setCup(ml)}
          >
            {ml} ml
          </button>
        ))}
      </div>
      <small>One cup is {cupNum} ml.</small>
      <div className="pair">
        <label>
          Wake up
          <input
            name="wake"
            type="time"
            required
            defaultValue={p.wake.slice(0, 5)}
          />
        </label>
        <label>
          Bedtime
          <input
            name="sleep"
            type="time"
            required
            defaultValue={p.sleep.slice(0, 5)}
          />
        </label>
      </div>
      <label>
        Time zone
        <select name="zone" defaultValue={p.zone}>
          {[
            ...new Set([p.zone, "UTC", ...Intl.supportedValuesOf("timeZone")]),
          ].map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Remind every
          <select name="minutes" defaultValue={p.minutes}>
            {[15, 30, 45, 60, 90, 120, 180].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label>
          Voice
          <select name="pack" defaultValue={p.pack}>
            {["Hindi", "Punjabi", "English", "Hinglish"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      {user ? (
        <>
          <label>
            <input type="checkbox" defaultChecked={p.shared} name="shared" />{" "}
            Share daily progress publicly
          </label>
          {p.shared && (
            <a href={base + "?progress=" + p.slug}>View public progress</a>
          )}
          <button
            type="button"
            className="line"
            onClick={() =>
              run(() =>
                localStorage.deviceOwner === user.id
                  ? disconnect(user.id)
                  : subscribe(user.id),
              )
            }
          >
            <Bell />
            {localStorage.deviceOwner === user.id ? "Disable" : "Enable"}{" "}
            reminders here
          </button>
          {localStorage.deviceOwner === user.id && (
            <button
              type="button"
              className="line"
              onClick={() =>
                run(async () => {
                  say(current);
                  await testNotification(current);
                })
              }
            >
              <Volume2 />
              Test voice notification
            </button>
          )}
          <button
            type="button"
            className="line"
            onClick={() => open("Announce Notifications")}
          >
            <Headphones />
            iPhone Announce Notifications guide
          </button>
        </>
      ) : (
        <>
          <p>
            {db
              ? "Sign in to activate reminders."
              : "This preview saves settings locally. Cloud reminders are unavailable."}
          </p>
          <button
            type="button"
            className="line"
            onClick={() => open("Announce Notifications")}
          >
            <Headphones />
            iPhone Announce Notifications guide
          </button>
        </>
      )}
      <details>
        <summary>
          {isIOS && !isStandalone
            ? "Install & voice setup on iPhone"
            : "Install & voice on this device"}
        </summary>
        <p>
          {isIOS
            ? "In Safari, tap Share → Add to Home Screen, then open Paani from your Home Screen and enable reminders. For Siri voice alerts from your iPhone speaker while locked (no AirPods needed), turn on Settings → Accessibility → Siri → Announce Notifications on Speaker and allow Paani under Settings → Notifications → Announce Notifications."
            : "Use your browser’s Install or Add to Home Screen option. On iPhone, use Safari’s Share → Add to Home Screen first, then enable reminders in the installed app. When closed, tap the notification for voice audio."}
        </p>
        {install && (
          <button type="button" onClick={() => install.prompt()}>
            Install Paani
          </button>
        )}
      </details>
      <button className="primary" disabled={busy}>
        Save settings
      </button>
    </form>
  );
}
function AnnounceGuide({ user, open, busy, current, say, notify }) {
  const [countdown, setCountdown] = state(0);
  const perm =
    typeof Notification === "undefined"
      ? "unsupported"
      : Notification.permission;
  const subscribed = !!(user && localStorage.deviceOwner === user.id);
  effect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => {
      if (countdown === 1) {
        setCountdown(0);
        testNotification(current)
          .then(() => notify("Test notification sent."))
          .catch((e) => notify(e.message || "Could not send notification."));
      } else setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [countdown]);
  return (
    <>
      <p>
        Follow these steps on your iPhone to have Siri read your water reminders
        aloud automatically, and test whether you want it on.
      </p>
      <div className="tip">
        <div>
          <b>App mode:</b>{" "}
          {isIOS
            ? isStandalone
              ? "Installed on Home Screen"
              : "Safari browser (Add to Home Screen first)"
            : "Browser / Desktop"}
        </div>
        <div>
          <b>Notifications:</b>{" "}
          {perm === "granted"
            ? subscribed
              ? "Allowed & active on this device"
              : "Allowed in browser"
            : perm === "denied"
              ? "Blocked in iOS / browser Settings"
              : perm === "unsupported"
                ? "Add to Home Screen on iPhone to unlock"
                : "Not enabled yet"}
        </div>
      </div>
      <ol className="steps">
        <li>
          <b>Add Paani to your iPhone Home Screen</b>: Open this site in{" "}
          <b>Safari</b>, tap <b>Share</b>, choose <b>Add to Home Screen</b>, and
          open Paani from the new Home Screen icon.
        </li>
        <li>
          <b>Enable Paani notifications</b>: Sign in, open <b>Settings</b>, and
          tap <b>Enable reminders here</b>. Tap <b>Allow</b> when iPhone asks so
          Paani appears in iOS Settings.
        </li>
        <li>
          <b>Turn on Announce Notifications</b>: Open iPhone{" "}
          <b>Settings → Notifications → Announce Notifications</b>, turn{" "}
          <b>Announce Notifications</b> on, then scroll to <b>Paani</b> and
          switch it on.
        </li>
        <li>
          <b>Speak from iPhone speaker (no AirPods needed)</b>: Open iPhone{" "}
          <b>Settings → Accessibility → Siri</b> and turn on{" "}
          <b>Announce Notifications on Speaker</b> (also keep Silent Mode off).
          When locked, Siri speaks your reminder (for example, “{current.text}”)
          out loud—leave it off if you only want AirPods or regular chimes.
        </li>
      </ol>
      {perm === "granted" ? (
        <button
          type="button"
          className="primary"
          disabled={busy || countdown > 0}
          onClick={() => setCountdown(4)}
        >
          {countdown > 0
            ? `Sending in ${countdown}s — switch to Home or lock iPhone…`
            : "Send test notification (4s delay)"}
        </button>
      ) : (
        <button
          type="button"
          className="primary"
          onClick={() => open(user || !db ? "Settings" : "Sign in")}
        >
          {user
            ? "Go to Settings to enable"
            : db
              ? "Sign in to enable"
              : "Back to Settings"}
        </button>
      )}
      <button type="button" className="line" onClick={() => say(current)}>
        <Volume2 />
        Preview in-app voice clip
      </button>
    </>
  );
}
function LandingPage({ voices, talking, say, user, open }) {
  const packs = [
    {
      pack: "Hindi",
      note: "Warm, playful nudge you actually smile at",
    },
    {
      pack: "Punjabi",
      note: "High-energy reminder that feels like home",
    },
    {
      pack: "Hinglish",
      note: "Cuts straight through back-to-back meetings",
    },
    {
      pack: "English",
      note: "Crisp, uplifting cue to take a quick sip",
    },
  ];
  const primaryAction = () =>
    open(user ? "Unlock Paani" : db ? "Sign in" : "About Paani");
  return (
    <div className="landing" id="landing-story">
      <section className="lp-section">
        <span className="lp-eyebrow">The silent drain</span>
        <h2 className="lp-h2">
          By the time you feel thirsty, your brain is already running behind.
        </h2>
        <p className="lp-lead">
          You don’t skip water because you don’t care. You skip it because deep
          work, calls, and screens hijack your attention for hours—until the 3
          PM brain fog, dry lips, and evening headache show up.
        </p>
        <div className="lp-grid">
          <div className="lp-card">
            <span className="lp-icon">
              <Clock size={20} />
            </span>
            <h3>Silent pings disappear</h3>
            <p>
              Standard water apps send robotic banners you swipe away in half a
              second—and mute by Day 3.
            </p>
          </div>
          <div className="lp-card">
            <span className="lp-icon">
              <Flame size={20} />
            </span>
            <h3>Fatigue disguised as stress</h3>
            <p>
              Even mild dehydration quietly drains energy, mood, and focus
              before your body sends an obvious signal.
            </p>
          </div>
          <div className="lp-card">
            <span className="lp-icon">
              <ShieldCheck size={20} />
            </span>
            <h3>Subscription fatigue</h3>
            <p>
              Paying $5–$10 every single month just to be reminded to drink
              water shouldn’t be a recurring bill.
            </p>
          </div>
        </div>
      </section>

      <section className="lp-section">
        <span className="lp-eyebrow">The Paani solution</span>
        <h2 className="lp-h2">
          A friendly voice that makes reaching for your glass feel effortless.
        </h2>
        <p className="lp-lead">
          Tap any voice pack below to hear how Paani breaks through tunnel
          vision with real personality—and builds a 7-day hydration streak you
          won’t want to break.
        </p>
        <div className="lp-voices">
          {packs.map(({ pack, note }) => {
            const sample = voices.find((v) => v.pack === pack) || voices[0];
            const active = talking === sample?.id;
            return (
              <button
                key={pack}
                type="button"
                className={"lp-voice " + (active ? "playing" : "")}
                onClick={() => sample && say(sample)}
              >
                <div className="row">
                  <span className="lp-pack">{pack}</span>
                  <i>{active ? <Volume2 size={18} /> : <Play size={16} />}</i>
                </div>
                <div className="lp-quote">“{sample?.text}”</div>
                <small>{note}</small>
              </button>
            );
          })}
        </div>
        <div className="lp-grid">
          <div className="lp-card">
            <span className="lp-icon">
              <Bell size={20} />
            </span>
            <h3>Awake hours only</h3>
            <p>
              Set your wake time, bedtime, and interval. Zero midnight buzzes,
              and reminders pause automatically once you hit your goal.
            </p>
          </div>
          <div className="lp-card">
            <span className="lp-icon">
              <Headphones size={20} />
            </span>
            <h3>iPhone Announce Notifications</h3>
            <p>
              Includes a 60-second setup guide after sign-in so Siri reads your
              reminders aloud from your iPhone speaker or AirPods when locked.
            </p>
          </div>
          <div className="lp-card">
            <span className="lp-icon">
              <Droplet size={20} />
            </span>
            <h3>1-tap dopamine loop</h3>
            <p>
              Every tap fills your meter with your custom cup size, celebrates
              milestones, and syncs your 7-day streak across iPhone and desktop.
            </p>
          </div>
        </div>
      </section>

      <section className="lp-offer" id="offer">
        <span className="lp-eyebrow">Founding lifetime deal</span>
        <h2 className="lp-h2">
          One coffee costs $5. Lifetime hydration is $1.
        </h2>
        <div className="lp-price-row">
          <span className="lp-price">$1</span>
          <span className="lp-price-note">
            one-time unlock · keep it forever · zero subscriptions
          </span>
        </div>
        <ul className="lp-list">
          <li>
            <Check size={17} /> All 4 voice packs (Hindi, Punjabi, Hinglish &
            English)
          </li>
          <li>
            <Check size={17} /> Scheduled Web Push reminders inside your awake
            window
          </li>
          <li>
            <Check size={17} /> Guided iPhone Home Screen & Announce
            Notifications setup
          </li>
          <li>
            <Check size={17} /> Real-time cloud sync & 7-day streak history
          </li>
          <li>
            <Check size={17} /> Optional shareable live progress widget
          </li>
        </ul>
        <div className="lp-actions">
          <button type="button" className="primary" onClick={primaryAction}>
            {user
              ? "Unlock lifetime access for $1"
              : db
                ? "Sign in & claim $1 lifetime deal"
                : "About the $1 lifetime deal"}
            <ArrowRight size={18} />
          </button>
          <button
            type="button"
            className="line"
            onClick={() => open("Announce Notifications")}
          >
            <Headphones size={18} />
            See iPhone Announce Notifications guide
          </button>
        </div>
        <div className="lp-journey">
          <span>1. Sign in</span>
          <span>→</span>
          <span>2. Unlock once for $1</span>
          <span>→</span>
          <span>3. Enable iPhone Announce Notifications</span>
        </div>
      </section>
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  slug ? <Progress handle={slug} /> : <App />,
);
