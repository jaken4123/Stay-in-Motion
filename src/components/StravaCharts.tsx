"use client";
// Activity charts (heart rate, elevation, pace, cadence, power, grade, temp) + HR zones + weekly miles.
import { useMemo, useRef, useState } from "react";
import { formatDuration } from "@/lib/stats";
import { type SeriesKey, type Streams, type Zone, chartPaths, gainLoss, nearestIndex, seriesStats, weeklyMiles } from "@/lib/streams";

const W = 340, H = 150;
const fmtPace = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

type Def = { key: SeriesKey; label: string; color: string; unit: string; fmt: (v: number) => string; invert?: boolean };
const DEFS: Def[] = [
  { key: "hr", label: "Heart rate", color: "#EF4444", unit: "bpm", fmt: (v) => String(Math.round(v)) },
  { key: "ft", label: "Elevation", color: "#22C55E", unit: "ft", fmt: (v) => Math.round(v).toLocaleString() },
  { key: "pace", label: "Pace", color: "#3B82F6", unit: "/mi", fmt: fmtPace, invert: true },
  { key: "mph", label: "Speed", color: "#3B82F6", unit: "mph", fmt: (v) => v.toFixed(1) },
  { key: "cad", label: "Cadence", color: "#A855F7", unit: "spm", fmt: (v) => String(Math.round(v)) },
  { key: "watts", label: "Power", color: "#F59E0B", unit: "W", fmt: (v) => String(Math.round(v)) },
  { key: "grade", label: "Grade", color: "#14B8A6", unit: "%", fmt: (v) => v.toFixed(1) },
  { key: "tempF", label: "Temp", color: "#F97316", unit: "°F", fmt: (v) => String(Math.round(v)) },
];
const ZONE_COLORS = ["#64748B", "#3B82F6", "#22C55E", "#F59E0B", "#EF4444", "#B91C1C", "#7F1D1D"];
const ZONE_NAMES = ["Recovery", "Endurance", "Tempo", "Threshold", "Anaerobic", "Max", "Max+"];

export function StravaCharts({ streams, zones, isRun }: { streams: Streams; zones?: Zone[] | null; isRun: boolean }) {
  const defs = DEFS.filter((d) => {
    const v = streams[d.key];
    return !!v && !!seriesStats(v);
  }).map((d) => (d.key === "cad" && !isRun ? { ...d, unit: "rpm" } : d));
  const [tab, setTab] = useState<SeriesKey | "zones">(defs[0]?.key ?? "zones");
  const [at, setAt] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const def = defs.find((d) => d.key === tab);
  const series = def ? streams[def.key] ?? [] : [];
  const c = useMemo(() => (def ? chartPaths(streams.mi, series, W, H, { invert: def.invert, pad: 6 }) : null), [def, streams.mi, series]);
  const total = streams.mi[streams.mi.length - 1] ?? 0;

  if (!defs.length && !zones?.length) return null;

  const scrub = (clientX: number) => {
    const r = svg.current?.getBoundingClientRect();
    if (!r || total <= 0) return;
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    setAt(nearestIndex(streams.mi, ((f * W - 6) / (W - 12)) * total));
  };
  const i = at != null && at >= 0 ? at : null;
  const val = i != null ? series[i] : null;
  const gl = tab === "ft" && streams.ft ? gainLoss(streams.ft) : null;

  return (
    <section aria-label="Activity charts" className="flex flex-col gap-2">
      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Chart">
        {defs.map((d) => (
          <button key={d.key} role="tab" aria-selected={tab === d.key} onClick={() => { setTab(d.key); setAt(null); }}
            className={`min-h-9 shrink-0 rounded-full border px-3 text-[12px] ${tab === d.key ? "font-semibold text-ink" : "border-line-2 text-sub"}`}
            style={tab === d.key ? { background: d.color, borderColor: d.color } : undefined}>{d.label}</button>
        ))}
        {!!zones?.length && (
          <button role="tab" aria-selected={tab === "zones"} onClick={() => setTab("zones")}
            className={`min-h-9 shrink-0 rounded-full border px-3 text-[12px] ${tab === "zones" ? "border-fg bg-fg font-semibold text-ink" : "border-line-2 text-sub"}`}>HR zones</button>
        )}
      </div>

      {tab === "zones" && zones ? (
        <Zones zones={zones} />
      ) : def && c ? (
        <>
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="text-muted">
              {i != null ? <>at <b className="text-fg">{streams.mi[i].toFixed(2)} mi</b></> : <>avg <b className="text-fg">{def.fmt(c.stats.avg)}</b> {def.unit}</>}
            </span>
            <span className="num text-[20px] font-semibold" style={{ color: def.color }}>
              {i != null ? (val != null ? `${def.fmt(val)} ${def.unit}` : "—") : `${def.fmt(def.invert ? c.stats.min : c.stats.max)} ${def.invert ? "best" : "max"}`}
            </span>
          </div>
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full touch-none select-none rounded-[12px]" role="img"
            aria-label={`${def.label} chart: average ${def.fmt(c.stats.avg)} ${def.unit}, range ${def.fmt(c.stats.min)} to ${def.fmt(c.stats.max)}`}
            style={{ background: "#0B111B" }}
            onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); scrub(e.clientX); }}
            onPointerMove={(e) => scrub(e.clientX)}
            onPointerLeave={() => setAt(null)}>
            <defs>
              <linearGradient id={`g-${def.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={def.color} stopOpacity={0.45} />
                <stop offset="100%" stopColor={def.color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={6} x2={W - 6} y1={6 + f * (H - 12)} y2={6 + f * (H - 12)} stroke="#1B2433" strokeDasharray="2 4" />)}
            {def.key !== "pace" && <line x1={6} x2={W - 6} y1={c.Y(c.stats.avg)} y2={c.Y(c.stats.avg)} stroke={def.color} strokeOpacity={0.5} strokeDasharray="4 3" />}
            <path d={c.area} fill={`url(#g-${def.key})`} />
            <path d={c.line} fill="none" stroke={def.color} strokeWidth={1.8} strokeLinejoin="round" />
            {i != null && val != null && (
              <g>
                <line x1={c.X(streams.mi[i])} x2={c.X(streams.mi[i])} y1={4} y2={H - 4} stroke="#F8FAFC" strokeOpacity={0.6} />
                <circle cx={c.X(streams.mi[i])} cy={c.Y(val)} r={4} fill={def.color} stroke="#0B111B" strokeWidth={2} />
              </g>
            )}
            <text x={W - 8} y={14} textAnchor="end" fontSize={9} fill="#56627A">{def.fmt(def.invert ? c.stats.min : c.stats.max)}</text>
            <text x={W - 8} y={H - 8} textAnchor="end" fontSize={9} fill="#56627A">{def.fmt(def.invert ? c.stats.max : c.stats.min)}</text>
          </svg>
          <div className="flex justify-between text-[10px] text-muted"><span>0 mi</span><span>{(total / 2).toFixed(1)}</span><span>{total.toFixed(1)} mi</span></div>
          <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
            <div className="rounded-[10px] border border-line py-1.5"><div className="text-[10px] uppercase text-muted">{def.invert ? "Best" : "Min"}</div><b>{def.fmt(c.stats.min)}</b></div>
            <div className="rounded-[10px] border border-line py-1.5"><div className="text-[10px] uppercase text-muted">Avg</div><b>{def.fmt(c.stats.avg)}</b></div>
            <div className="rounded-[10px] border border-line py-1.5"><div className="text-[10px] uppercase text-muted">{def.invert ? "Slowest" : "Max"}</div><b>{def.fmt(c.stats.max)}</b></div>
          </div>
          {gl && <p className="text-[12px] text-muted">Climbed <b className="text-fg">{gl.gain.toLocaleString()} ft</b> · descended <b className="text-fg">{gl.loss.toLocaleString()} ft</b></p>}
          <p className="text-[11px] text-muted">Drag across the chart to read any point.</p>
        </>
      ) : null}
    </section>
  );
}

function Zones({ zones }: { zones: Zone[] }) {
  const total = zones.reduce((a, z) => a + z.seconds, 0) || 1;
  return (
    <div className="flex flex-col gap-1.5" aria-label="Time in heart-rate zones">
      <div className="flex h-3 overflow-hidden rounded-full">
        {zones.map((z, k) => <div key={z.n} style={{ width: `${(z.seconds / total) * 100}%`, background: ZONE_COLORS[k] }} />)}
      </div>
      {zones.map((z, k) => (
        <div key={z.n} className="flex items-center gap-2 text-[12px]">
          <span className="w-16 shrink-0 font-semibold" style={{ color: ZONE_COLORS[k] }}>Z{z.n}</span>
          <span className="w-24 shrink-0 text-muted">{ZONE_NAMES[k]} <span className="text-[10px]">{z.max > 0 ? `${z.min}–${z.max}` : `${z.min}+`}</span></span>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-line/40"><div className="h-full rounded-full" style={{ width: `${(z.seconds / total) * 100}%`, background: ZONE_COLORS[k] }} /></div>
          <span className="w-12 shrink-0 text-right">{formatDuration(z.seconds)}</span>
          <span className="w-9 shrink-0 text-right text-muted">{Math.round((z.seconds / total) * 100)}%</span>
        </div>
      ))}
      <p className="text-[11px] text-muted">Time in each zone, using the heart-rate zones from your Strava settings.</p>
    </div>
  );
}

/** Weekly miles on Strava (runs only), last 8 weeks. */
export function WeeklyStrava({ runs, today, color }: { runs: { date: string; miles: number }[]; today: string; color: string }) {
  const weeks = weeklyMiles(runs, today, 8);
  const max = Math.max(1, ...weeks.map((w) => w.miles));
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="label">Running miles · last 8 weeks</figcaption>
      <svg viewBox="0 0 340 96" className="w-full" role="img" aria-label={weeks.map((w) => `week of ${w.start}: ${w.miles} mi`).join(", ")}>
        {weeks.map((w, k) => {
          const h = (w.miles / max) * 64;
          return (
            <g key={w.start}>
              <rect x={k * 42 + 4} y={74 - h} width={34} height={Math.max(w.miles > 0 ? 2 : 1, h)} rx={4} fill={k === weeks.length - 1 ? color : "#3B4554"} />
              {w.miles > 0 && <text x={k * 42 + 21} y={70 - h} textAnchor="middle" fontSize={9} fill="#CBD5E1">{w.miles}</text>}
              <text x={k * 42 + 21} y={90} textAnchor="middle" fontSize={8.5} fill="#8B93A1">{w.start.slice(5).replace("-", "/")}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
