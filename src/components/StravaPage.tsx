"use client";
// Bottom tab "Strava": YOUR OWN Strava, fetched live, shown only to you, never stored.
// Runs can count for the club (one tap, or auto-log if you switch it on). Everything else is view-only.
import { useCallback, useEffect, useMemo, useState } from "react";
import { type ISODate, addDays, fmtLong } from "@/lib/dates";
import { formatDuration, formatPace } from "@/lib/stats";
import { BackendError, type ClubBackend } from "@/lib/backend/types";
import type { ClubData, Run } from "@/lib/types";
import {
  decodePolyline, looksLogged, routePath, stravaApi,
  type StravaDetail, type StravaRun, type StravaStats, type StravaStatus, type StravaTotals,
} from "@/lib/strava";
import { RunFormSheet } from "./LogRun";
import { StravaCharts, WeeklyStrava } from "./StravaCharts";
import { GhostButton, Notice, Sheet } from "./ui";

const ORANGE = "#FC4C02";
const errText = (e: unknown, fb: string) => (e instanceof BackendError ? e.message : fb);
const stravaUrl = (id: number) => `https://www.strava.com/activities/${id}`;
const ICON: Record<string, string> = {
  Run: "🏃", TrailRun: "⛰️", VirtualRun: "🏃", Walk: "🚶", Hike: "🥾", Ride: "🚴", VirtualRide: "🚴", MountainBikeRide: "🚵",
  GravelRide: "🚴", EBikeRide: "🚴", Swim: "🏊", WeightTraining: "🏋️", Workout: "💪", Yoga: "🧘", Rowing: "🚣", Elliptical: "⚙️",
  StairStepper: "🪜", Crossfit: "🏋️", Golf: "⛳", Pickleball: "🏓", Tennis: "🎾", Soccer: "⚽", Basketball: "🏀",
};
const icon = (t?: string) => ICON[t ?? ""] ?? "⚡";
const typeLabel = (t?: string) => (t ?? "Activity").replace(/([a-z])([A-Z])/g, "$1 $2").replace("Virtual Run", "Treadmill run");
const speedy = (t?: string) => /Ride|Ski|Skate|Row/i.test(t ?? "");
const paceOrSpeed = (r: StravaRun) =>
  r.miles <= 0 ? "" : speedy(r.type) ? `${(r.miles / (r.seconds / 3600)).toFixed(1)} mph` : formatPace(r.miles, r.seconds);

function Route({ polyline, w, h, color, indoor, label }: { polyline?: string; w: number; h: number; color: string; indoor?: boolean; label: string }) {
  const d = useMemo(() => (polyline ? routePath(decodePolyline(polyline), w, h, 6) : ""), [polyline, w, h]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" role="img" aria-label={d ? `Route map for ${label}` : `${label}: no map`}
      className="block rounded-[10px]" style={{ background: "radial-gradient(120% 90% at 30% 20%, #142032 0%, #0A0F18 75%)" }}>
      {d ? (
        <>
          <path d={d} fill="none" stroke={color} strokeWidth={Math.max(2, w / 40)} strokeOpacity={0.3} strokeLinecap="round" strokeLinejoin="round" />
          <path d={d} fill="none" stroke={color} strokeWidth={Math.max(1.4, w / 90)} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fontSize={Math.max(9, w / 9)} fill="#56627A">{indoor ? "Indoor" : "No map"}</text>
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

type Filter = "all" | "runs" | "other";

export function StravaPage({ data, today, backend, refresh }: { data: ClubData; today: ISODate; backend: ClubBackend; refresh: () => unknown }) {
  const api = useMemo(() => stravaApi(backend.mode), [backend.mode]);
  const me = data.members.find((m) => m.id === data.meId)!;
  const mine = data.runs.filter((r) => r.member_id === data.meId);
  const [status, setStatus] = useState<StravaStatus | null>(null);
  const [acts, setActs] = useState<StravaRun[] | null>(null);
  const [stats, setStats] = useState<StravaStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<StravaRun | null>(null);
  const [logging, setLogging] = useState<StravaRun | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const s = await api.status();
      setStatus(s);
      if (s.connected) {
        const [a, t] = await Promise.all([api.recent(50), api.totals().catch(() => null)]);
        setActs(a); setStats(t);
      }
    } catch (e) { setError(errText(e, "Couldn't load Strava.")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  async function connect() {
    setBusy(true); setError(null);
    try { await api.connect(); } catch (e) { setError(errText(e, "Couldn't start. Retry.")); setBusy(false); }
  }
  async function setAuto(on: boolean) {
    setBusy(true); setError(null);
    try {
      await api.setAuto(on);
      setStatus((s) => (s ? { ...s, auto: on, autoSince: on ? new Date().toISOString() : null } : s));
      setToast(on ? "Auto-log is on. New Strava runs will count for the club." : "Auto-log is off. Use Log it to add runs.");
    } catch (e) { setError(errText(e, "Couldn't change auto-log. Retry.")); }
    finally { setBusy(false); }
  }

  const head = (
    <div className="flex flex-col">
      <h1 className="num text-[30px] font-semibold tracking-wide" style={{ color: ORANGE }}>STRAVA</h1>
      <span className="text-[11px] text-muted">Only you see this page · Powered by Strava</span>
    </div>
  );

  if (!status && !error) return <div className="flex flex-col gap-4">{head}<p className="text-[13px] text-muted">Loading Strava…</p></div>;
  if (error && !acts) return <div className="flex flex-col gap-4">{head}<Notice tone="error" action={<button className="min-h-11 underline" onClick={() => void load()}>Retry</button>}>{error}</Notice></div>;
  if (status && !status.configured) return <div className="flex flex-col gap-4">{head}<p className="text-[13px] text-muted">Strava isn&apos;t set up for the club yet.</p></div>;

  if (status && !status.connected) {
    return (
      <div className="flex flex-col gap-4">
        {head}
        <section className="flex flex-col gap-4 rounded-[16px] border border-line-2 p-4" aria-label="Connect Strava">
          <p className="text-[15px] text-fg">See everything Strava tracks, all in one place: route maps, mile splits, laps, heart rate, cadence, power, relative effort, best efforts, segments, PRs, shoes and lifetime totals.</p>
          <p className="text-[13px] text-sub">Runs can count for the club with one tap, or automatically if you turn on auto-log.</p>
          <p className="text-[12px] text-muted">Only you can see your Strava here. Nothing is shared with the crew unless a run gets logged.</p>
          <button onClick={() => void connect()} disabled={busy} className="h-12 rounded-[14px] text-[15px] font-semibold text-white disabled:opacity-60" style={{ background: ORANGE }}>
            {busy ? "Opening Strava…" : "Connect Strava"}
          </button>
        </section>
      </div>
    );
  }

  const all = acts ?? [];
  const runs = all.filter((a) => a.isRun ?? true);
  const shown = filter === "runs" ? runs : filter === "other" ? all.filter((a) => a.isRun === false) : all;
  const since = addDays(today, -29);
  const month = runs.filter((r) => r.date >= since);
  const mMiles = month.reduce((a, r) => a + r.miles, 0);
  const mSecs = month.reduce((a, r) => a + r.seconds, 0);
  const mElev = month.reduce((a, r) => a + (r.elev_ft ?? 0), 0);
  const counted = (r: StravaRun) => r.imported || looksLogged(r, mine);
  const unlogged = runs.filter((r) => r.date <= today && !counted(r));

  return (
    <div className="flex flex-col gap-5">
      {head}
      {toast && <Notice tone="ok">{toast}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      <section aria-label="Auto-log" className="flex flex-col gap-2 rounded-[16px] border p-4" style={{ borderColor: status?.auto ? ORANGE : "var(--color-line-2, #2A3342)" }}>
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-[15px] font-semibold">Auto-log my Strava runs</span>
          <input type="checkbox" checked={!!status?.auto} disabled={busy} onChange={(e) => void setAuto(e.target.checked)} className="h-6 w-6" style={{ accentColor: ORANGE }} />
        </label>
        <p className="text-[12px] text-sub">
          {status?.auto
            ? `On since ${fmtLong((status.autoSince ?? new Date().toISOString()).slice(0, 10) as ISODate)}. Every new run you save on Strava counts for the club automatically, usually within a minute. Edits and deletes on Strava follow.`
            : "When on, every new run you save on Strava counts for the club automatically. Only runs, not walks, rides or workouts. Turning it on is you choosing to share those runs with the crew."}
        </p>
      </section>

      <div className="grid grid-cols-2 gap-2" aria-label="Last 30 days of running">
        <Stat label="Runs · 30 days" value={String(month.length)} />
        <Stat label="Miles · 30 days" value={mMiles.toFixed(1)} />
        <Stat label="Avg pace" value={mMiles > 0 ? formatPace(mMiles, mSecs) : "—"} />
        <Stat label="Climbed" value={`${Math.round(mElev).toLocaleString()} ft`} />
      </div>

      <WeeklyStrava runs={runs} today={today} color={me.color} />

      {stats && <Totals stats={stats} />}

      {unlogged.length > 0 && (
        <p className="text-[12px] text-sub">{unlogged.length} Strava run{unlogged.length === 1 ? "" : "s"} below {unlogged.length === 1 ? "isn't" : "aren't"} counted for the club yet. Tap <b>Log it</b> to add one.</p>
      )}

      <div className="flex gap-2" role="tablist" aria-label="Activity filter">
        {(["all", "runs", "other"] as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`min-h-9 rounded-full border px-3 text-[12px] ${filter === f ? "border-fg bg-fg font-semibold text-ink" : "border-line-2 text-sub"}`}>
            {f === "all" ? `All (${all.length})` : f === "runs" ? `Runs (${runs.length})` : `Other (${all.length - runs.length})`}
          </button>
        ))}
      </div>

      {shown.length === 0 && <p className="text-[13px] text-muted">Nothing here yet.</p>}
      <ul className="flex flex-col gap-2" aria-label="Your Strava activities">
        {shown.map((r) => {
          const isRun = r.isRun ?? true;
          return (
            <li key={r.id} className="flex gap-3 rounded-[14px] border border-line p-2">
              <button onClick={() => setOpen(r)} className="h-[72px] w-[72px] shrink-0" aria-label={`Open ${r.name || "activity"} details`}>
                <Route polyline={r.polyline} w={72} h={72} color={isRun ? me.color : "#8B93A1"} indoor={r.indoor} label={r.name || "activity"} />
              </button>
              <button onClick={() => setOpen(r)} className="flex min-w-0 flex-1 flex-col text-left">
                <span className="truncate text-[14px] font-semibold"><span aria-hidden="true">{icon(r.type)} </span>{r.name || typeLabel(r.type)}</span>
                <span className="text-[11px] text-muted">{fmtLong(r.date as ISODate)}{r.start ? ` · ${r.start.slice(11, 16)}` : ""}{r.tag ? ` · ${r.tag}` : ""}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 text-[12px] text-sub">
                  {r.miles > 0 && <b className="num text-[15px] text-fg">{r.miles.toFixed(2)} mi</b>}
                  <span>{formatDuration(r.seconds)}</span>
                  {r.miles > 0 && <span>{paceOrSpeed(r)}</span>}
                  {!!r.elev_ft && <span>↑{r.elev_ft} ft</span>}
                  {r.avg_hr && <span>♥ {r.avg_hr}</span>}
                </span>
                <span className="text-[11px] text-muted">
                  {[r.prs ? `🏆 ${r.prs} PR${r.prs > 1 ? "s" : ""}` : "", r.effort ? `Effort ${r.effort}` : "", r.kudos ? `👍 ${r.kudos}` : "", r.comments ? `💬 ${r.comments}` : ""].filter(Boolean).join(" · ")}
                </span>
              </button>
              <div className="flex w-[64px] shrink-0 items-center justify-end text-right">
                {!isRun ? (
                  <span className="text-[10px] text-muted">Not counted</span>
                ) : r.imported ? (
                  <span className="text-[11px] font-semibold" style={{ color: ORANGE }}>Auto ⚡</span>
                ) : looksLogged(r, mine) ? (
                  <span className="text-[11px] font-semibold text-emerald-300">Logged ✓</span>
                ) : r.date <= today ? (
                  <button onClick={() => setLogging(r)} className="min-h-11 rounded-full px-3 text-[12px] font-semibold text-white" style={{ background: ORANGE }}>Log it</button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <Disconnect api={api} onDone={() => { setActs(null); setStats(null); void load(); }} />

      {open && <Detail act={open} api={api} color={me.color} logged={counted(open)} canLog={(open.isRun ?? true) && open.date <= today}
        onClose={() => setOpen(null)} onLog={() => { setLogging(open); setOpen(null); }} />}
      {logging && (
        <RunFormSheet open onClose={() => setLogging(null)} backend={backend} today={today} editing={null} myRuns={mine} prefill={logging}
          onSaved={(r: Run) => { setLogging(null); setToast(`Logged ${r.distance_mi} mi to the club.`); void refresh(); }} />
      )}
    </div>
  );
}

function Totals({ stats }: { stats: StravaStats }) {
  const [kind, setKind] = useState<"run" | "ride" | "swim">("run");
  const has = (t: { all: StravaTotals }) => (t.all?.count ?? 0) > 0;
  const kinds = (["run", "ride", "swim"] as const).filter((k) => k === "run" || has(stats[k]));
  const t = stats[kind];
  const row = (label: string, v: StravaTotals) => (
    <div className="grid grid-cols-4 gap-1 border-t border-line/60 py-1.5 text-[12px]">
      <span className="text-muted">{label}</span>
      <span className="num text-right font-semibold">{v ? `${v.miles.toLocaleString()} mi` : "—"}</span>
      <span className="text-right text-sub">{v ? `${v.count} · ${v.hours} h` : ""}</span>
      <span className="text-right text-muted">{v ? `↑${v.elev_ft.toLocaleString()} ft` : ""}</span>
    </div>
  );
  return (
    <section aria-label="Strava totals" className="flex flex-col gap-1 rounded-[14px] border border-line p-3">
      <div className="flex items-center justify-between">
        <span className="label">Strava totals</span>
        {kinds.length > 1 && (
          <div className="flex gap-1">
            {kinds.map((k) => (
              <button key={k} onClick={() => setKind(k)} className={`min-h-8 rounded-full px-2 text-[11px] ${kind === k ? "bg-fg text-ink" : "text-muted"}`}>{k === "run" ? "🏃" : k === "ride" ? "🚴" : "🏊"}</button>
            ))}
          </div>
        )}
      </div>
      {row("Last 4 wks", t.recent)}
      {row("This year", t.ytd)}
      {row("All time", t.all)}
    </section>
  );
}

function Disconnect({ api, onDone }: { api: ReturnType<typeof stravaApi>; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure) return <button onClick={() => setSure(true)} className="min-h-11 self-start text-[12px] text-muted underline">Disconnect Strava</button>;
  return (
    <div className="flex items-center gap-2 text-[12px] text-muted">
      Disconnect Strava? Runs already logged stay.
      <GhostButton disabled={busy} onClick={() => { setBusy(true); void api.disconnect().finally(onDone); }}>{busy ? "…" : "Disconnect"}</GhostButton>
      <button onClick={() => setSure(false)} className="min-h-11 px-2 underline">Cancel</button>
    </div>
  );
}

function Bars({ title, rows, color }: { title: string; rows: { n: number; miles: number; seconds: number; elev_ft: number; hr: number | null }[]; color: string }) {
  const full = rows.filter((s) => s.miles >= 0.95);
  const paces = full.map((s) => s.seconds / s.miles);
  const fast = paces.length ? Math.min(...paces) : 0, slow = paces.length ? Math.max(...paces) : 0;
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <div className="label">{title}</div>
      {rows.map((s) => {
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
  );
}

function Detail({ act, api, color, logged, canLog, onClose, onLog }: {
  act: StravaRun; api: ReturnType<typeof stravaApi>; color: string; logged: boolean; canLog: boolean; onClose: () => void; onLog: () => void;
}) {
  const [d, setD] = useState<StravaDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    api.detail(act.id).then((x) => alive && setD(x)).catch((e) => alive && setError(errText(e, "Couldn't load this activity.")));
    return () => { alive = false; };
  }, [api, act.id]);
  const r = d?.run ?? act;
  const isRun = r.isRun ?? true;
  const stats: [string, string, string?][] = [
    ["Distance", r.miles > 0 ? r.miles.toFixed(2) : "—", "miles"],
    [speedy(r.type) ? "Speed" : "Pace", r.miles > 0 ? paceOrSpeed(r).replace("/mi", "") : "—", speedy(r.type) ? (r.max_mph ? `max ${r.max_mph} mph` : "") : "per mile"],
    ["Moving", formatDuration(r.seconds), r.elapsed && r.elapsed > r.seconds + 30 ? `${formatDuration(r.elapsed)} total` : undefined],
    ["Climb", `${r.elev_ft ?? 0}`, r.elev_high_ft != null ? `${r.elev_low_ft}–${r.elev_high_ft} ft` : "feet"],
    ["Heart rate", r.avg_hr ? String(r.avg_hr) : "—", r.max_hr ? `max ${r.max_hr}` : "avg bpm"],
    ["Cadence", r.cadence ? String(r.cadence) : "—", isRun ? "steps/min" : "rpm"],
  ];
  if (r.effort) stats.push(["Rel. effort", String(r.effort), "Strava score"]);
  if (r.watts) stats.push(["Power", `${r.watts} W`, r.kj ? `${r.kj} kJ` : undefined]);
  if (d?.calories) stats.push(["Calories", String(d.calories), "kcal"]);
  if (r.temp_f != null) stats.push(["Temp", `${r.temp_f}°F`, "avg"]);
  return (
    <Sheet open onClose={onClose} title={r.name || typeLabel(r.type)}>
      <div className="flex flex-col gap-4">
        <div className="text-[12px] text-muted">
          {icon(r.type)} {typeLabel(r.type)} · {fmtLong(r.date as ISODate)}{r.start ? ` · ${r.start.slice(11, 16)}` : ""}{r.tag ? ` · ${r.tag}` : ""}{d?.device ? ` · ${d.device}` : ""}
        </div>
        <div className="h-[200px] w-full"><Route polyline={r.polyline} w={340} h={200} color={isRun ? color : "#8B93A1"} indoor={r.indoor} label={r.name || "activity"} /></div>
        <div className="grid grid-cols-3 gap-2">{stats.map(([l, v, s]) => <Stat key={l} label={l} value={v} sub={s} />)}</div>
        {d?.streams && <StravaCharts streams={d.streams} zones={d.zones} isRun={isRun} />}
        <div className="flex flex-wrap gap-x-3 text-[12px] text-muted">
          {r.prs ? <span>🏆 {r.prs} PR{r.prs > 1 ? "s" : ""}</span> : null}
          {r.achievements ? <span>🎖️ {r.achievements} achievement{r.achievements > 1 ? "s" : ""}</span> : null}
          {r.kudos ? <span>👍 {r.kudos} kudos</span> : null}
          {r.comments ? <span>💬 {r.comments}</span> : null}
          {r.photos ? <span>📷 {r.photos}</span> : null}
          {r.commute ? <span>Commute</span> : null}
          {r.private ? <span>🔒 Only you on Strava</span> : null}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {!d && !error && <p className="text-[13px] text-muted">Loading charts and splits…</p>}
        {d && d.splits.some((s) => s.miles >= 0.95) && <Bars title="Mile splits" rows={d.splits} color={isRun ? color : "#8B93A1"} />}
        {d?.laps && d.laps.length > 1 && <Bars title="Laps" rows={d.laps} color="#56627A" />}
        {d && d.efforts.length > 0 && (
          <section aria-label="Best efforts" className="flex flex-col gap-1">
            <div className="label">Best efforts</div>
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
        {d?.segments && d.segments.length > 0 && (
          <section aria-label="Segments" className="flex flex-col gap-1">
            <div className="label">Segments</div>
            {d.segments.map((s, i) => (
              <div key={i} className="flex items-center justify-between gap-2 border-b border-line/60 py-1.5 text-[12px] last:border-0">
                <span className="min-w-0 truncate">{s.name}</span>
                <span className="shrink-0 text-muted">{s.miles.toFixed(2)} mi · <b className="num text-fg">{formatDuration(s.seconds)}</b>{s.pr === 1 ? " 🏆 PR" : s.pr ? ` · #${s.pr} best` : ""}{s.kom ? ` · 👑 #${s.kom}` : ""}</span>
              </div>
            ))}
          </section>
        )}
        {d && (d.gear) && <div className="text-[12px] text-muted">Gear: {d.gear}</div>}
        {d?.description && <p className="text-[13px] text-sub">{d.description}</p>}
        {!isRun ? (
          <p className="text-[12px] text-muted">Only runs count toward club miles.</p>
        ) : logged ? (
          <Notice tone="ok">{r.imported ? "Auto-logged to the club ⚡" : "This run is already logged to the club."}</Notice>
        ) : canLog ? (
          <button onClick={onLog} className="h-12 rounded-[14px] text-[15px] font-semibold text-white" style={{ background: ORANGE }}>Log this run to the club</button>
        ) : null}
        <a href={stravaUrl(r.id)} target="_blank" rel="noopener noreferrer" className="text-center text-[13px] font-semibold underline" style={{ color: ORANGE }}>View on Strava</a>
      </div>
    </Sheet>
  );
}
