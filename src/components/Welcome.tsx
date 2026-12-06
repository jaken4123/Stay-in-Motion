"use client";
import { useEffect, useState } from "react";
import type { ClubData } from "@/lib/types";
import type { ClubBackend } from "@/lib/backend/types";
import { Avatar, PrimaryButton, Sheet, textTint } from "./ui";

const KEY = (meId: string) => `sim-welcome:${meId}`;

/** One-time intro the first time someone opens the app on a device. */
export function Welcome({ data, backend }: { data: ClubData; backend: ClubBackend }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const demoAsk = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("welcome");
    if (backend.mode !== "live" && !demoAsk) return;
    try { if (!localStorage.getItem(KEY(data.meId))) setOpen(true); } catch { /* storage blocked: skip intro */ }
  }, [backend.mode, data.meId]);
  if (!open) return null;
  const me = data.members.find((m) => m.id === data.meId);
  const done = () => { try { localStorage.setItem(KEY(data.meId), "1"); } catch { /* ignore */ } setOpen(false); };
  const ios = typeof navigator !== "undefined" && /iPhone|iPad/.test(navigator.userAgent);
  const steps: [string, string, string][] = [
    ["🏃", "Log Run", "Miles + time after every run. You'll get a YOU KICKED ASS moment, then can send the crew some energy."],
    ["📸", "Photos", "Add a photo to any run. Location data is stripped before it leaves your phone."],
    ["👥", "Crew", "Tap anyone's face to see their profile, photos and recent runs."],
    ["🟠", "Strava", "Connect Strava on the Strava tab to see every stat, and log runs in one tap (or turn on auto-log)."],
    ["🗺️", "Crew Route", "Every mile any of us runs moves the crew from Steve's to Chaz's to Jordan's to Jake's (My runs → Insights)."],
    ["🔒", "Private by default", "Gratitude, Poop Log and Vent Room are yours alone (Me → 🔒 Private). Feedback goes only to Jake."],
  ];
  return (
    <Sheet open onClose={done} title="Welcome to the crew">
      <div className="flex flex-col gap-4">
        {me && (
          <div className="flex items-center gap-3">
            <Avatar m={me} size={44} />
            <div className="text-[15px]">Hey <b style={{ color: textTint(me.color) }}>{me.short_name}</b> — you&apos;re in. Here&apos;s the 20-second tour.</div>
          </div>
        )}
        <ul className="flex flex-col gap-3">
          {steps.map(([icon, title, body]) => (
            <li key={title} className="flex gap-3">
              <span className="text-[20px] leading-6" aria-hidden="true">{icon}</span>
              <span className="text-[13px] text-sub"><b className="text-fg">{title}.</b> {body}</span>
            </li>
          ))}
        </ul>
        <div className="rounded-[12px] border border-line px-3 py-2.5 text-[12px] text-muted">
          <b className="text-sub">Make it an app:</b> {ios ? "tap Share → Add to Home Screen" : "browser menu → Add to Home screen"}, then open it from there.
        </div>
        <PrimaryButton onClick={done}>Let&apos;s run</PrimaryButton>
      </div>
    </Sheet>
  );
}
