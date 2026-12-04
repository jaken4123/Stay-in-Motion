"use client";
import { useMemo, useRef, useState, type PointerEvent } from "react";
import {
  type ISODate, addDays, addMonths, daysInMonth, fmtLong, fmtMonth, monthStart, weekStart, DOW_LETTERS,
} from "@/lib/dates";
import {
  change, cumulative, dailySeries, formatPct, formatSigned, monthToDateChange, sumMiles, weekToDateChange,
  type Change,
} from "@/lib/stats";
import type { ClubData, Member } from "@/lib/types";
import { Segmented, dashFor, textTint } from "./ui";

type Mode = "day" | "week" | "month";
type Key = "team" | string;

type Series = {
  key: Key;
  member: Member | null;
  color: string;
  values: (number | null)[];
  compare: (number | null)[] | null;
};

const W = 350, H = 150, PL = 4, PR = 30, PT = 10, PB = 20;

function changeText(c: Change, what: string): string {
  if (c.kind === "none") return `— no miles ${what}`;
  if (c.kind === "new") return `New this period · ${what} was 0`;
  return `${c.pct >= 0 ? "▲" : "▼"} ${formatPct(Math.abs(c.pct))} (${formatSigned(c.delta)} mi) ${what}`;
}

export function MileageChart({ data, today, now }: { data: ClubData; today: ISODate; now: Date }) {
  const [mode, setMode] = useState<Mode>("week");
  const [sel, setSel] = useState<Key[]>(["team"]);
  const [compare, setCompare] = useState(true);
  const [monthOffset, setMonthOffset] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const active = data.members.filter((m) => m.active);
  const teamIds = useMemo(() => new Set(active.map((m) => m.id)), [active]);
  const setFor = (k: Key) => (k === "team" ? teamIds : new Set([k]));
  const bigSet: Set<string> = sel.includes("team") ? teamIds : new Set(sel);

  const firstMonth = monthStart(data.runs.reduce((min, r) => (r.run_date < min ? r.run_date : min), today));
  const month = addMonths(monthStart(today), -monthOffset);
  const canOlder = month > firstMonth;

  const view = useMemo(() => {
    let labels: string[] = [];
    let dates: ISODate[] = [];
    let total = 0;
    let delta: Change;
    let compareWhat = "";
    const series: Series[] = sel.map((k) => {
      const m = k === "team" ? null : active.find((x) => x.id === k) ?? null;
      return { key: k, member: m, color: m ? m.color : "#F8FAFC", values: [], compare: null };
    });

    if (mode === "day") {
      const start = addDays(today, -6);
      dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));
      labels = dates.map((d) => DOW_LETTERS[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7]);
      for (const s of series) s.values = dailySeries(data.runs, start, 7, setFor(s.key)).map((p) => p.miles);
      total = sumMiles(data.runs, start, today, bigSet);
      delta = change(total, sumMiles(data.runs, addDays(start, -7), addDays(today, -7), bigSet));
      compareWhat = "vs prior 7 days";
    } else if (mode === "week") {
      const ws = weekStart(today);
      dates = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
      labels = DOW_LETTERS;
      for (const s of series) {
        s.values = cumulative(dailySeries(data.runs, ws, 7, setFor(s.key)), today).map((p) => p.total);
        s.compare = compare ? cumulative(dailySeries(data.runs, addDays(ws, -7), 7, setFor(s.key))).map((p) => p.total) : null;
      }
      const c = weekToDateChange(data.runs, today, bigSet, now);
      total = c.current;
      delta = c;
      compareWhat = "vs same point last week";
    } else {
      const days = daysInMonth(month);
      const prev = addMonths(month, -1);
      const isCurrent = monthOffset === 0;
      dates = Array.from({ length: days }, (_, i) => addDays(month, i));
      labels = dates.map((d) => {
        const n = Number(d.slice(8));
        return n === 1 || n % 7 === 1 ? String(n) : "";
      });
      for (const s of series) {
        s.values = cumulative(dailySeries(data.runs, month, days, setFor(s.key)), isCurrent ? today : null).map((p) => p.total);
        s.compare = compare
          ? cumulative(dailySeries(data.runs, prev, daysInMonth(prev), setFor(s.key))).map((p) => p.total)
          : null;
      }
      if (isCurrent) {
        const c = monthToDateChange(data.runs, today, bigSet);
        total = c.current;
        delta = c;
        compareWhat = `vs same point in ${fmtMonth(prev).split(" ")[0]}`;
      } else {
        total = sumMiles(data.runs, month, addDays(month, days - 1), bigSet);
        delta = change(total, sumMiles(data.runs, prev, addDays(prev, daysInMonth(prev) - 1), bigSet));
        compareWhat = `vs all of ${fmtMonth(prev).split(" ")[0]}`;
      }
    }
    return { labels, dates, series, total, delta: delta!, compareWhat };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sel, compare, monthOffset, data, today]);

  const n = view.dates.length;
  const allVals = view.series.flatMap((s) => [...s.values, ...(s.compare ?? [])]).filter((v): v is number => v != null);
  const max = Math.max(1, ...allVals) * 1.12;
  const x = (i: number) => PL + ((W - PL - PR) * (mode === "day" ? i + 0.5 : i)) / (mode === "day" ? n : Math.max(1, n - 1));
  const y = (v: number) => PT + (H - PT - PB) * (1 - v / max);
  const path = (vals: (number | null)[]) =>
    vals.reduce<string>((acc, v, i) => (v == null ? acc : `${acc}${acc ? " L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`), "");

  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0, dist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(x(i) - px);
      if (d < dist) { dist = d; best = i; }
    }
    setHover(best);
  };

  const toggle = (k: Key) => {
    setHover(null);
    setSel((cur) => {
      if (cur.includes(k)) return cur.length === 1 ? cur : cur.filter((c) => c !== k);
      return [...cur, k];
    });
  };

  const gridVals = [...new Set([max / 1.12, max / 2.24].map((v) => Math.round(v)))].filter((v) => v > 0);
  const h = hover != null && hover < n ? hover : null;
  const big = view.series.length === 1 && view.series[0].member ? view.series[0].member.short_name : sel.includes("team") ? "Team" : "Selected";
  const empty = allVals.every((v) => v === 0);

  return (
    <section aria-label="Mileage chart" className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <div className="label">{big} · {mode === "day" ? "last 7 days" : mode === "week" ? "this week" : fmtMonth(month)}</div>
          <div className="num text-[34px] font-semibold leading-tight">{view.total.toFixed(1)} mi</div>
        </div>
        <div className="max-w-[55%] text-right text-[12px] leading-snug text-muted">{changeText(view.delta, view.compareWhat)}</div>
      </div>

      <div className="min-h-[34px] text-[12px] text-sub" aria-live="polite">
        {h != null ? (
          <span>
            {fmtLong(view.dates[h])} ·{" "}
            {view.series.map((s, i) => {
              const v = s.values[h];
              const prevV = h > 0 ? s.values[h - 1] : 0;
              const dayDelta = mode === "day" ? null : v != null && prevV != null ? v - prevV : null;
              return (
                <span key={s.key} style={{ color: s.member ? textTint(s.color) : undefined }}>
                  {i > 0 ? " · " : ""}
                  {s.member ? s.member.initials : "Team"} <b className="text-fg">{v == null ? "—" : `${v.toFixed(1)} mi`}</b>
                  {dayDelta != null && dayDelta > 0 ? ` (+${dayDelta.toFixed(1)} that day)` : ""}
                  {s.compare && s.compare[h] != null ? ` · prev ${s.compare[h]!.toFixed(1)}` : ""}
                </span>
              );
            })}
          </span>
        ) : empty ? (
          <span className="text-muted">No runs in this period yet. Zero-mile days show as zero.</span>
        ) : (
          <span className="text-muted">Touch the chart to inspect a day. Miles {mode === "day" ? "per day" : "cumulative"}.</span>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full select-none"
        style={{ touchAction: "pan-y" }}
        role="img"
        aria-label={`${big} miles, ${mode} view`}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
      >
        {gridVals.map((g) => (
          <g key={g}>
            <line x1={PL} x2={W - PR} y1={y(g)} y2={y(g)} stroke="#1C2533" strokeWidth={1} />
            <text x={W - PR + 4} y={y(g) + 3} fill="#8B93A1" fontSize={9}>{g} mi</text>
          </g>
        ))}
        <line x1={PL} x2={W - PR} y1={y(0)} y2={y(0)} stroke="#1F2937" strokeWidth={1} />
        {mode === "day"
          ? view.series.map((s, si) => {
              const slot = (W - PL - PR) / n;
              const bw = Math.min(14, (slot * 0.7) / view.series.length);
              return s.values.map((v, i) => {
                const vv = v ?? 0;
                const bx = x(i) - (bw * view.series.length) / 2 + si * bw;
                return (
                  <rect key={`${s.key}-${i}`} x={bx} y={y(vv)} width={Math.max(1, bw - 1)} height={Math.max(vv > 0 ? 1.5 : 0.75, y(0) - y(vv))}
                    fill={s.member ? s.color : "#E5E7EB"} opacity={h == null || h === i ? 1 : 0.45} />
                );
              });
            })
          : view.series.map((s) => (
              <g key={s.key}>
                {s.compare && <path d={path(s.compare)} fill="none" stroke={s.member ? s.color : "#8B93A1"} strokeOpacity={0.5} strokeWidth={1.25} strokeDasharray="2 4" />}
                <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth={s.member ? 1.75 : 2.25} strokeDasharray={dashFor(s.member)} strokeLinejoin="round" />
              </g>
            ))}
        {h != null && (
          <g>
            <line x1={x(h)} x2={x(h)} y1={PT - 4} y2={y(0)} stroke="#C7F9DA" strokeWidth={1} />
            {mode !== "day" && view.series.map((s) => s.values[h] != null && (
              <circle key={s.key} cx={x(h)} cy={y(s.values[h]!)} r={3.5} fill="#090D14" stroke={s.color} strokeWidth={2} />
            ))}
          </g>
        )}
        {view.labels.map((l, i) => l && (
          <text key={i} x={x(i)} y={H - 5} fill="#8B93A1" fontSize={10} textAnchor="middle">{l}</text>
        ))}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-y-1">
        <Segmented<Mode>
          label="Period"
          value={mode}
          onChange={(m) => { setMode(m); setHover(null); }}
          options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }]}
        />
        <div className="flex items-center" role="group" aria-label="Runners shown">
          {[{ key: "team" as Key, member: null as Member | null }, ...active.map((m) => ({ key: m.id as Key, member: m }))].map(({ key, member }) => {
            const on = sel.includes(key);
            const c = member ? member.color : "#F8FAFC";
            return (
              <button key={key} onClick={() => toggle(key)} aria-pressed={on}
                aria-label={member ? member.short_name : "Team"} className="flex h-11 min-w-9 items-center justify-center px-1">
                <span className="flex h-6 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold"
                  style={{ border: `1.5px solid ${c}`, background: on ? c : "transparent", color: on ? "#090D14" : textTint(c) }}>
                  {member ? member.initials : "ALL"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {mode !== "day" && (
        <div className="flex items-center justify-between text-[12px] text-muted">
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} className="h-4 w-4 accent-[#8B93A1]" />
            Dotted line: {mode === "week" ? "last week" : "previous month"}
          </label>
          {mode === "month" && (
            <div className="flex items-center gap-1">
              <button className="min-h-11 min-w-11 disabled:opacity-30" disabled={!canOlder} onClick={() => setMonthOffset((o) => o + 1)} aria-label="Previous month">‹</button>
              <span className="text-sub">{fmtMonth(month)}</span>
              <button className="min-h-11 min-w-11 disabled:opacity-30" disabled={monthOffset === 0} onClick={() => setMonthOffset((o) => o - 1)} aria-label="Next month">›</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
