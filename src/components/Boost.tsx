"use client";
import { useEffect, useState } from "react";
import type { ClubData, PushSub } from "@/lib/types";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { Notice } from "./ui";

type Support = "ok" | "ios-install" | "unsupported";

export function pushSupport(): Support {
  if (typeof window === "undefined") return "unsupported";
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const hasPush = "serviceWorker" in nav && "PushManager" in window && "Notification" in window;
  if (ios && !standalone) return "ios-install"; // iPhone only allows web notifications from the Home Screen app
  return hasPush ? "ok" : ios ? "ios-install" : "unsupported";
}

function keyBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function toRow(s: PushSubscription): PushSub {
  const j = s.toJSON();
  return {
    endpoint: s.endpoint,
    p256dh: j.keys?.p256dh ?? "",
    auth: j.keys?.auth ?? "",
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Chicago",
  };
}

async function registration() {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

const IOS_INSTALL = "On iPhone, Morning Boost works from the Home Screen app: tap Share → Add to Home Screen, open Stay in Motion from there, then turn this on.";
const BLOCKED = "Notifications are turned off for this app in your phone's settings. To use Morning Boost, turn them on in Settings → Notifications → In Motion, then try again.";

export function MorningBoost({ data, backend, refresh }: { data: ClubData; backend: ClubBackend; refresh: () => void }) {
  const [local, setLocal] = useState<boolean | null>(null);
  const on = local ?? !!data.prefs?.morning_boost_enabled;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [revoked, setRevoked] = useState(false);

  // While on: notice if permission was revoked, and keep this device's
  // subscription + time zone current (subscriptions can expire; people travel).
  useEffect(() => {
    if (!on || pushSupport() !== "ok") return;
    let cancelled = false;
    (async () => {
      if (Notification.permission !== "granted") { if (!cancelled) setRevoked(true); return; }
      setRevoked(false);
      try {
        const reg = await registration();
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const key = await backend.pushPublicKey();
          if (!key) return;
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource });
        }
        await backend.savePushSubscription(toRow(sub));
      } catch { /* quiet: the toggle still reflects the saved setting */ }
    })();
    return () => { cancelled = true; };
  }, [on, backend]);

  async function turnOn() {
    setMsg(null);
    const sup = pushSupport();
    if (sup === "ios-install") return setMsg({ tone: "info", text: IOS_INSTALL });
    if (sup === "unsupported") return setMsg({ tone: "info", text: "This browser can't show notifications. Try the Home Screen app on your phone." });
    if (Notification.permission === "denied") return setMsg({ tone: "error", text: BLOCKED });
    setBusy(true);
    let sub: PushSubscription | null = null;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setMsg({ tone: "info", text: perm === "denied" ? BLOCKED : "No problem — Morning Boost stays off. You can turn it on anytime." });
        return;
      }
      const key = await backend.pushPublicKey();
      if (!key) { setMsg({ tone: "error", text: "Morning Boost isn't ready on the server yet. Try again in a few minutes." }); return; }
      const reg = await registration();
      sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource }));
      await backend.savePushSubscription(toRow(sub));
      await backend.setPrefs({ morning_boost_enabled: true });
      setLocal(true);
      setRevoked(false);
      setMsg({ tone: "ok", text: "On. You'll get one gentle note around 7am your time. Nothing personal shows on your lock screen." });
      refresh();
    } catch (e) {
      // Leave nothing half-on: drop the device subscription if saving failed.
      if (sub) { await backend.deletePushSubscription(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => false); }
      setMsg({ tone: "error", text: e instanceof BackendError ? `${e.message} Morning Boost is still off.` : "Couldn't turn on Morning Boost. It's still off — retry." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setMsg(null);
    setBusy(true);
    try {
      await backend.setPrefs({ morning_boost_enabled: false }); // the server stops sending immediately
      setLocal(false);
      setRevoked(false);
      refresh();
      if (pushSupport() === "ok") {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (sub) { await backend.deletePushSubscription(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => false); }
      }
      setMsg({ tone: "ok", text: "Morning Boost is off." });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof BackendError ? e.message : "Couldn't turn it off. Retry." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex min-h-11 items-center justify-between text-[14px]">
        <span className="flex flex-col">
          Morning Boost
          <span className="text-[12px] text-muted">One gentle note around 7am. Off unless you turn it on.</span>
        </span>
        <input type="checkbox" checked={on} disabled={busy} onChange={() => void (on ? turnOff() : turnOn())} className="h-5 w-5 accent-[#3DFF8F]" />
      </label>
      {on && revoked && <Notice tone="error">{BLOCKED.replace("To use Morning Boost, turn", "Turn")} Or switch Morning Boost off.</Notice>}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
