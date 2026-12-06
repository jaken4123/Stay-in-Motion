"use client";
import { useEffect, useState } from "react";
import { finishStravaConnect } from "@/lib/strava";

// Strava sends people back here after they approve (or cancel) the connection.
export default function StravaReturn() {
  const [state, setState] = useState<{ tone: "busy" | "ok" | "error"; text: string }>({ tone: "busy", text: "Connecting Strava…" });
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code"), st = q.get("state"), err = q.get("error");
    window.history.replaceState(null, "", "/strava"); // keep the one-time code out of history
    if (err || !code || !st) { setState({ tone: "error", text: "Strava wasn't connected. You can try again from Me → Settings." }); return; }
    finishStravaConnect(code, st, q.get("scope") ?? "")
      .then(() => setState({ tone: "ok", text: "Strava connected. Open Log Run and tap Import from Strava." }))
      .catch((e) => setState({ tone: "error", text: e instanceof Error ? e.message : "Couldn't connect. Try again." }));
  }, []);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[440px] flex-col justify-center gap-5 px-6">
      <div className="num text-[32px] font-bold tracking-[0.06em]">STAY IN MOTION</div>
      <p role="status" className={`text-[16px] ${state.tone === "error" ? "text-red-300" : state.tone === "ok" ? "text-emerald-300" : "text-sub"}`}>{state.text}</p>
      {state.tone !== "busy" && (
        <a href="/" className="flex h-12 items-center justify-center rounded-[14px] bg-fg text-[15px] font-semibold text-ink">Back to the app</a>
      )}
      <p className="text-[12px] text-muted">Only you see your Strava runs here. Nothing is shared with the crew unless you log it.</p>
    </main>
  );
}
