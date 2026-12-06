"use client";
import { useEffect, useMemo, useState } from "react";
import { fmtLong } from "@/lib/dates";
import { formatDuration, formatPace } from "@/lib/stats";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import { looksLogged, stravaApi, type StravaRun, type StravaStatus } from "@/lib/strava";
import { GhostButton, Notice } from "./ui";

const STRAVA_ORANGE = "#FC4C02";
const errText = (e: unknown, fb: string) => (e instanceof BackendError ? e.message : fb);

function useStravaStatus(mode: "live" | "demo") {
  const api = useMemo(() => stravaApi(mode), [mode]);
  const [status, setStatus] = useState<StravaStatus | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api.status().then((s) => alive && setStatus(s)).catch(() => alive && setStatus(null));
    void load();
    const onVis = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; document.removeEventListener("visibilitychange", onVis); };
  }, [api]);
  return { api, status, setStatus };
}

/** Settings row: connect / disconnect your own Strava. Hidden until the server is set up. */
export function StravaSettings({ backend }: { backend: ClubBackend }) {
  const { api, status, setStatus } = useStravaStatus(backend.mode);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  if (!status?.configured) return null;
  async function connect() {
    setBusy(true); setMsg(null);
    try { await api.connect(); } catch (e) { setMsg({ tone: "error", text: errText(e, "Couldn't start. Retry.") }); setBusy(false); }
  }
  async function disconnect() {
    setBusy(true); setMsg(null);
    try { await api.disconnect(); setStatus({ configured: true, connected: false }); setMsg({ tone: "ok", text: "Strava disconnected." }); }
    catch (e) { setMsg({ tone: "error", text: errText(e, "Couldn't disconnect. Retry.") }); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-2 py-1" aria-label="Strava">
      <div className="flex min-h-11 items-center justify-between gap-3 text-[14px]">
        <span>
          Strava import
          <span className="block text-[12px] text-muted">
            {status.connected ? "Connected · pre-fill Log Run from your Strava runs" : "Pre-fill Log Run from your own Strava runs"}
          </span>
        </span>
        {status.connected ? (
          <GhostButton onClick={() => void disconnect()} disabled={busy}>{busy ? "…" : "Disconnect"}</GhostButton>
        ) : (
          <button onClick={() => void connect()} disabled={busy} className="min-h-11 shrink-0 rounded-full px-4 text-[13px] font-semibold text-white disabled:opacity-60" style={{ background: STRAVA_ORANGE }}>
            {busy ? "Opening…" : "Connect Strava"}
          </button>
        )}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <p className="text-[11px] text-muted">Only you see your Strava runs. Nothing goes to the crew unless you save it as a run.</p>
    </div>
  );
}

/** Log Run helper: pick one of your recent Strava runs to fill the form. */
export function StravaImport({ backend, myRuns, onPick }: {
  backend: ClubBackend;
  myRuns: { run_date: string; distance_mi: number }[];
  onPick: (r: StravaRun) => void;
}) {
  const { api, status } = useStravaStatus(backend.mode);
  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState<StravaRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!status?.configured || !status.connected) return null;

  async function load() {
    setOpen(true); setError(null); setRuns(null);
    try { setRuns((await api.recent(25)).filter((r) => r.isRun !== false && !r.imported).slice(0, 8)); } catch (e) { setError(errText(e, "Couldn't load your Strava runs.")); }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => void load()} className="flex min-h-11 items-center justify-center gap-2 rounded-[12px] border text-[14px] font-semibold"
        style={{ borderColor: STRAVA_ORANGE, color: STRAVA_ORANGE }}>
        Import from Strava
      </button>
    );
  }
  return (
    <section aria-label="Your recent Strava runs" className="flex flex-col gap-1 rounded-[14px] border border-line-2 p-2">
      <div className="flex items-center justify-between px-1">
        <span className="label" style={{ color: STRAVA_ORANGE }}>Your recent Strava runs</span>
        <button type="button" onClick={() => setOpen(false)} className="min-h-9 px-2 text-[12px] text-muted">Close</button>
      </div>
      {error && <Notice tone="error" action={<button type="button" className="min-h-11 underline" onClick={() => void load()}>Retry</button>}>{error}</Notice>}
      {!runs && !error && <p className="px-1 py-2 text-[13px] text-muted">Loading…</p>}
      {runs?.length === 0 && <p className="px-1 py-2 text-[13px] text-muted">No runs on Strava yet.</p>}
      {runs?.map((r) => {
        const dup = looksLogged(r, myRuns);
        return (
          <button key={r.id} type="button" onClick={() => { onPick(r); setOpen(false); }}
            className="flex min-h-12 items-center justify-between gap-3 rounded-[10px] px-2 py-1.5 text-left hover:bg-white/[0.04]">
            <span className="min-w-0">
              <span className="block truncate text-[14px]">{r.name || "Run"}</span>
              <span className="text-[12px] text-muted">{fmtLong(r.date)}{dup ? " · looks already logged" : ""}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="num block text-[18px] font-semibold">{r.miles.toFixed(2)} mi</span>
              <span className="text-[11px] text-muted">{formatDuration(r.seconds)} · {formatPace(r.miles, r.seconds)}</span>
            </span>
          </button>
        );
      })}
    </section>
  );
}
