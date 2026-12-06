"use client";
// Me → Strava: YOUR OWN Strava runs, fetched live, shown only to you, never stored.
import { useCallback, useEffect, useMemo, useState } from "react";
import { type ISODate, addDays, fmtLong } from "@/lib/dates";
import { formatDuration, formatPace } from "@/lib/stats";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import type { ClubData, Run } from "@/lib/types";
import { decodePolyline, looksLogged, routePath, stravaApi, type StravaDetail, type StravaRun, type StravaStatus } from "@/lib/strava";
import { RunFormSheet } from "./LogRun";
import { GhostButton, Notice, Sheet } from "./ui";

const ORANGE = "#FC4C02";
const errText = (e: unknown, fb: string) => (e instanceof BackendError ? e.message : fb);
const stravaUrl = (id: number) => `https://www.strava.com/activities/${id}`;

function Route({ polyline, w, h, color, indoor, label }: { polyline?: string; w: number; h: number; color: string; indoor?: boolean; label: string }) {
  const d = useMemo(() => (polyline ? routePath(decodePolyline(polyline), w, h, 6) : ""), [polyline, w, h]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" role="img" aria-label={d ? `Route map for ${label}` : `${label}: no route (indoor or private)`}
      className="block rounded-[10px]" style={{ background: "radial-gradient(120% 90% at 30% 20%, #142032 0%, #0A0F18 75%)" }}>
      {d ? (
        <>
          <path d={d} fill="none" stroke={color} strokeWidth={Math.max(2, w / 40)} strokeOpacity={0.3} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke={color} strokeWidth={Math.max(1.4, w / 90)} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fontSize={Math.max(9, w / 9)} fill="#56627A">{indoor ? "Treadmill" : "No map"}</text>
      )}
    </svg>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[12px] border border-line px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted">{label}</div>
      <div className="num text-[20px] font-semibold leading-tight">{value}</div>
      {sub && <div className="text-[11px] text-muted">{sub}</div>}
    </div>
  );
}

export function StravaTab({ data, today, backend, refresh }: { data: ClubData; today: ISODate; backend: ClubBackend; refresh: () => void }) {
  const api = useMemo(() => stravaApi(backend.mode), [backend.mode]);
  const me = data.members.find((m) => m.id === data.meId)!;
  const mine = data.runs.filter((r) => r.member_id === data.meId);
  const [status, setStatus] = useState<StravaStatus | null>(null);
  const [runs, setRuns] = useState<StravaRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<StravaRun | null>(null);
  const [logging, setLogging] = useState<StravaRun | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const s = await api.status();
      setStatus(s);
      if (s.connected) setRuns(await api.recent(30));
    } catch (e) { setError(errText(e, "Couldn't load Strava.")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  async function connect() {
    setBusy(true); setError(null);
    try { await api.connect(); } catch (e) { setError(errText(e, "Couldn't start. Retry.")); setBusy(false); }
  }

  if (!status && !error) return <p className="text-[13px] text-muted">Loading Strava…</p>;
  if (error && !runs) return <Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void load()}>Retry</button>}>{error}</Notice>;
  if (status && !status.configured) return <p className="text-[13px] text-muted">Strava isn&apos;t set up for the club yet.</p>;

  if (status && !status.connected) {
    return (
      <section className="flex flex-col gap-4 rounded-[16px] border border-line-2 p-4" aria-label="Connect Strava">
        <div className="num text-[22px] font-semibold" style={{ color: ORANGE }}>YOUR STRAVA</div>
        <p className="text-[14px] text-sub">Connect your Strava to see your runs here with route maps, mile splits, heart rate and best efforts, and log any of them to the club in one tap.</p>
        <p className="text-[12px] text-muted">Only you can see this tab. Your Strava data is fetched live and never stored or shown to the crew. Only runs you choose to log count for the club.</p>
        <button onClick={() => void connect()} disabled={busy} className="h-12 rounded-[14px] text-[15px] font-semibold text-white disabled:opacity-60" style={{ background: ORANGE }}>
          {busy ? "Opening Strava…" : "Connect Strava"}
        </button>
      </section>
    );
  }

  // Last 30 days from your Strava runs.
  const since = addDays(today, -29);
  const month = (runs ?? []).filter((r) => r.date >= since);
  const mMiles = month.reduce((a, r) => a + r.miles, 0);
  const mSecs = month.reduce((a, r) => a + r.seconds, 0);
  const mElev = month.reduce((a, r) => a + (r.elev_ft ?? 0), 0);
  const unlogged = (runs ?? []).filter((r) => r.date <= today && !looksLogged(r, mine));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col">
        <span className="num text-[22px] font-semibold" style={{ color: ORANGE }}>YOUR STRAVA</span>
        <span className="text-[11px] text-muted">Only you see this tab · Powered by Strava</span>
      </div>
      {toast && <Notice tone="ok">{toast}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="grid grid-cols-2 gap-2" aria-label="Last 30 days on Strava">
        <Stat label="Runs · 30 days" value={String(month.length)} />
        <Stat label="Miles · 30 days" value={mMiles.toFixed(1)} />
        <Stat label="Avg pace" value={mMiles > 0 ? formatPace(mMiles, mSecs) : "—"} />
        <Stat label="Climbed" value={`${Math.round(mElev).toLocaleString()} ft`} />
      </div>
      {unlogged.length > 0 && (
        <p className="text-[12px] text-sub">{unlogged.length} recent Strava run{unlogged.length === 1 ? "" : "s"} not logged to the club yet. Tap <b>Log it</b> to add one.</p>
      )}
      {runs?.length === 0 && <p className="text-[13px] text-muted">No runs on your Strava yet.</p>}
      <ul className="flex flex-col gap-2" aria-label="Your Strava runs">
        {runs?.map((r) => {
          const logged = looksLogged(r, mine);
          return (
            <li key={r.id} className="flex gap-3 rounded-[14px] border border-line p-2">
              <button onClick={() => setOpen(r)} className="h-[72px] w-[72px] shrink-0" aria-label={`Open ${r.name || "run"} details`}>
                <Route polyline={r.polyline} w={72} h={72} color={me.color} indoor={r.indoor} label={r.name || "run"} />
              </button>
              <button onClick={() => setOpen(r)} className="flex min-w-0 flex-1 flex-col text-left">
                <span className="truncate text-[14px] font-semibold">{r.name || "Run"}</span>
                <span className="text-[11px] text-muted">{fmtLong(r.date)}{r.start ? ` · ${r.start.slice(11, 16)}` : ""}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] text-sub">
                  <b className="num text-[15px] text-fg">{r.miles.toFixed(2)} mi</b>
                  <span>{formatDuration(r.seconds)}</span>
                  <span>{formatPace(r.miles, r.seconds)}</span>
                  {!!r.elev_ft && <span>↑{r.elev_ft} ft</span>}
                  {r.avg_hr && <span>♥ {r.avg_hr}</span>}
                </span>
                <span className="text-[11px] text-muted">{[r.prs ? `🏆 ${r.prs} PR${r.prs > 1 ? "s" : ""}` : "", r.kudos ? `👍 ${r.kudos}` : ""].filter(Boolean).join(" · ")}</span>
              </button>
              <div className="flex shrink-0 items-center">
                {logged ? (
                  <span className="text-[11px] font-semibold text-emerald-300">Logged ✓</span>
                ) : r.date <= today ? (
                  <button onClick={() => setLogging(r)} className="min-h-11 rounded-full px-3 text-[12px] font-semibold text-white" style={{ background: ORANGE }}>Log it</button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <StravaDisconnect api={api} onDone={() => { setRuns(null); void load(); }} />

      {open && <RunDetail run={open} api={api} color={me.color} logged={looksLogged(open, mine)} canLog={open.date <= today}
        onClose={() => setOpen(null)} onLog={() => { setLogging(open); setOpen(null); }} />}
      {logging && (
        <RunFormSheet open onClose={() => setLogging(null)} backend={backend} today={today} editing={null} myRuns={mine} prefill={logging}
          onSaved={(r: Run) => { setLogging(null); setToast(`Logged ${r.distance_mi} mi to the club.`); refresh(); }} />
      )}
    </div>
  );
}

function StravaDisconnect({ api, onDone }: { api: ReturnType<typeof stravaApi>; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure) return <button onClick={() => setSure(true)} className="min-h-11 self-start text-[12px] text-muted underline">Disconnect Strava</button>;
  return (
    <div className="flex items-center gap-2 text-[12px] text-muted">
      Disconnect Strava from the app?
      <GhostButton disabled={busy} onClick={() => { setBusy(true); void api.disconnect().finally(onDone); }}>{busy ? "…" : "Disconnect"}</GhostButton>
      <button onClick={() => setSure(false)} className="min-h-11 px-2 underline">Cancel</button>
    </div>
  );
}

function RunDetail({ run, api, color, logged, canLog, onClose, onLog }: {
  run: StravaRun; api: ReturnType<typeof stravaApi>; color: string; logged: boolean; canLog: boolean; onClose: () => void; onLog: () => void;
}) {
  const [d, setD] = useState<StravaDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.detail(run.id).then((x) => alive && setD(x)).catch((e) => alive && setError(errText(e, "Couldn't load this run.")));
    return () => { alive = false; };
  }, [api, run.id]);
  const r = d?.run ?? run;
  const full = d?.splits.filter((s) => s.miles >= 0.95) ?? [];
  const paces = full.map((s) => s.seconds / s.miles);
  const fast = paces.length ? Math.min(...paces) : 0, slow = paces.length ? Math.max(...paces) : 0;
  return (
    <Sheet open onClose={onClose} title={r.name || "Run"}>
      <div className="flex flex-col gap-4">
        <div className="text-[12px] text-muted">{fmtLong(r.date)}{r.start ? ` · ${r.start.slice(11, 16)}` : ""}{d?.device ? ` · ${d.device}` : ""}</div>
        <div className="h-[200px] w-full"><Route polyline={r.polyline} w={340} h={200} color={color} indoor={r.indoor} label={r.name || "run"} /></div>
        <div className="grid grid-cols-3 gap-2">
          <Stat label="Distance" value={`${r.miles.toFixed(2)}`} sub="miles" />
          <Stat label="Pace" value={formatPace(r.miles, r.seconds).replace("/mi", "")} sub="per mile" />
          <Stat label="Moving" value={formatDuration(r.seconds)} sub={r.elapsed && r.elapsed > r.seconds + 30 ? `${formatDuration(r.elapsed)} total` : undefined} />
          <Stat label="Climb" value={`${r.elev_ft ?? 0}`} sub="feet" />
          <Stat label="Heart rate" value={r.avg_hr ? String(r.avg_hr) : "—"} sub={r.max_hr ? `max ${r.max_hr}` : "avg bpm"} />
          <Stat label="Cadence" value={r.cadence ? String(r.cadence) : "—"} sub="steps/min" />
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {!d && !error && <p className="text-[13px] text-muted">Loading splits…</p>}
        {full.length > 0 && (
          <section aria-label="Mile splits" className="flex flex-col gap-1">
            <div className="label">Mile splits</div>
            {d!.splits.map((s) => {
              const p = s.seconds / Math.max(0.01, s.miles);
              const w = slow > fast ? 40 + 60 * ((slow - p) / (slow - fast)) : 100;
              return (
                <div key={s.n} className="flex items-center gap-2 text-[12px]">
                  <span className="w-6 text-right text-muted">{s.n}</span>
                  <div className="h-5 flex-1 overflow-hidden rounded-[6px] bg-line/40">
                    <div className="flex h-full items-center rounded-[6px] px-2 text-[11px] font-semibold text-ink" style={{ width: `${s.miles < 0.95 ? 30 : w}%`, background: color }}>
                      {s.miles < 0.95 ? `${s.miles.toFixed(2)} mi` : formatPace(s.miles, s.seconds).replace("/mi", "")}
                    </div>
                  </div>
                  <span className="w-14 text-right text-muted">{s.elev_ft > 0 ? `↑${s.elev_ft}` : s.elev_ft < 0 ? `↓${-s.elev_ft}` : "flat"}</span>
                  <span className="w-10 text-right text-muted">{s.hr ? `♥${s.hr}` : ""}</span>
                </div>
              );
            })}
          </section>
        )}
        {d && d.efforts.length > 0 && (
          <section aria-label="Best efforts" className="flex flex-col gap-1">
            <div className="label">Best efforts on this run</div>
            <div className="grid grid-cols-2 gap-2">
              {d.efforts.map((e) => (
                <div key={e.name} className="flex justify-between rounded-[10px] border border-line px-3 py-1.5 text-[13px]">
                  <span className="text-muted">{e.name}</span>
                  <span className="num font-semibold">{formatDuration(e.seconds)}{e.pr ? " 🏆" : ""}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        {d && (d.calories || d.gear) && (
          <div className="text-[12px] text-muted">{[d.calories ? `${d.calories} cal` : "", d.gear ? `Shoes: ${d.gear}` : ""].filter(Boolean).join(" · ")}</div>
        )}
        {d?.description && <p className="text-[13px] text-sub">{d.description}</p>}
        {logged ? (
          <Notice tone="ok">This run looks already logged to the club.</Notice>
        ) : canLog ? (
          <button onClick={onLog} className="h-12 rounded-[14px] text-[15px] font-semibold text-white" style={{ background: ORANGE }}>Log this run to the club</button>
        ) : null}
        <a href={stravaUrl(r.id)} target="_blank" rel="noopener noreferrer" className="text-center text-[13px] font-semibold underline" style={{ color: ORANGE }}>View on Strava</a>
      </div>
    </Sheet>
  );
}
