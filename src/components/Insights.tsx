"use client";
import { useMemo, useState, type ReactNode } from "react";
import { type ISODate, DOW_LETTERS, DOW_NAMES, fmtLong, fmtShort, fmtWeekRange } from "@/lib/dates";
import { formatPace } from "@/lib/stats";
import { LEGS, quilt, records, rhythm, roadTrip, ROUTE_LENGTH, shares } from "@/lib/insights";
import { CrewMap } from "./CrewMap";
import type { ClubData } from "@/lib/types";
import { Avatar, textTint } from "./ui";

const fmtMi = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));

function Card({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="num text-[22px] font-semibold tracking-wide">{title}</h2>
        {sub && <span className="text-right text-[11px] text-muted">{sub}</span>}
      </div>
      {children}
    </section>
  );
}

// ───────────────────────── 1. The Crew Route ─────────────────────────
function CrewRoute({ data }: { data: ClubData }) {
  const total = useMemo(() => data.runs.reduce((a, r) => a + r.distance_mi, 0), [data.runs]);
  const t = roadTrip(total);
  const crew = shares(data.runs, [...data.members].sort((a, b) => a.rotation_slot - b.rotation_slot));
  const bySlug = (slug: string) => data.members.find((m) => m.slug === slug);
  const nick = (slug: string) => (slug === "stephen" ? "Steve" : bySlug(slug)?.short_name ?? slug);
  return (
    <Card title="THE CREW ROUTE" sub={`Fort Smith → Coppell · ${ROUTE_LENGTH} mi${t.lap > 1 ? ` · lap ${t.lap}` : ""}`}>
      <p className="text-[13px] text-sub">
        Every mile any of us logs moves the whole crew along the real roads from Steve&apos;s to Chaz&apos;s to Jordan&apos;s to Jake&apos;s, including the Razorback Greenway.
      </p>
      <div className="-mx-5 overflow-hidden border-y border-line">
        <CrewMap totalMiles={total} members={data.members} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="num text-[40px] font-semibold leading-none">{fmtMi(t.into)}<span className="ml-1 text-[16px] text-muted">mi</span></div>
          <div className="mt-1 text-[12px] text-muted">{t.lap > 1 ? `lap ${t.lap} · ` : ""}{Math.round(t.pct * 100)}% of the route · Leg {t.leg.n}</div>
        </div>
        <div className="text-right text-[13px]">
          <div className="text-muted">Passed</div>
          <div className="text-fg">{t.last.name}</div>
          {t.next && <div className="mt-1 text-[12px] text-muted">{fmtMi(t.toNext)} mi to <span className="text-sub">{t.next.name}</span></div>}
        </div>
      </div>
      <ol className="flex flex-col gap-2" aria-label="Legs">
        {LEGS.map((l) => {
          const p = Math.max(0, Math.min(1, (t.into - l.start) / (l.end - l.start)));
          const a = bySlug(l.fromHome), b = bySlug(l.toHome);
          return (
            <li key={l.n} className={`flex flex-col gap-2 rounded-[14px] border px-3 py-2.5 ${p > 0 && p < 1 ? "border-line-2 bg-white/[0.02]" : "border-line"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[.18em] text-muted">Leg {l.n}</span>
                <span className={`text-[12px] font-semibold ${p >= 1 ? "text-emerald-300" : p > 0 ? "text-fg" : "text-muted"}`}>{p >= 1 ? "✓ Done" : p > 0 ? `${Math.round(p * 100)}%` : "Up next"}</span>
              </div>
              <div className="flex items-center gap-2 text-[14px]">
                {a && <Avatar m={a} size={22} />}
                <span style={{ color: a ? textTint(a.color) : undefined }}>{nick(l.fromHome)}&apos;s</span>
                <span className="text-muted">→</span>
                {b && <Avatar m={b} size={22} />}
                <span style={{ color: b ? textTint(b.color) : undefined }}>{nick(l.toHome)}&apos;s</span>
                <span className="ml-auto text-[12px] text-muted">{l.end - l.start} mi</span>
              </div>
              <div className="text-[11px] text-muted">{l.from} → {l.to} · {l.via}</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${p * 100}%`, background: `linear-gradient(90deg, ${a?.color ?? "#fff"}, ${b?.color ?? "#fff"})` }} />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-line" role="img" aria-label={crew.map((c) => `${c.member.short_name} ${fmtMi(c.miles)} mi`).join(", ")}>
        {crew.map((c) => <div key={c.member.id} style={{ width: `${c.share * 100}%`, background: c.member.color }} />)}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12px]">
        {crew.map((c) => (
          <div key={c.member.id} className="flex justify-between">
            <span style={{ color: textTint(c.member.color) }}>{c.member.short_name}</span>
            <span className="text-muted">{fmtMi(c.miles)} mi · {Math.round(c.share * 100)}%</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ───────────────────────── 2. The Crew Quilt ─────────────────────────
function CrewQuilt({ data, today }: { data: ClubData; today: ISODate }) {
  const q = useMemo(() => quilt(data.runs, today, 26), [data.runs, today]);
  const members = [...data.members].sort((a, b) => a.rotation_slot - b.rotation_slot).slice(0, 4);
  const [picked, setPicked] = useState<string | null>(null);
  const C = 12, G = 1.5, Q = (C - 1) / 2; // cell, gap, quarter
  const W = q.weeks.length * (C + G) + 14, H = 7 * (C + G) + 16;
  const runDays = q.weeks.flat().filter((d) => d.total > 0).length;
  const shade = (mi: number) => 0.35 + 0.65 * Math.min(1, mi / Math.max(1, q.maxMemberDay));
  let lastMonth = "";
  const pickedDay = picked ? q.weeks.flat().find((d) => d.date === picked) : null;
  return (
    <Card title="THE CREW QUILT" sub="last 26 weeks">
      <p className="text-[13px] text-sub">
        One square per day, one corner per runner. Brighter means more miles. Empty squares are rest days — recovery counts.
      </p>
      <div className="-mx-1 overflow-x-auto px-1">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[340px]" role="img" aria-label={`Crew quilt: ${runDays} days with at least one run in the last 26 weeks.`}>
          {q.weeks.map((week, wi) => {
            const m = new Date(week[0].date + "T12:00:00Z").toLocaleString("en-US", { month: "short", timeZone: "UTC" });
            const label = m !== lastMonth ? m : null;
            lastMonth = m;
            return (
              <g key={week[0].date} transform={`translate(${14 + wi * (C + G)}, 14)`}>
                {label && <text x={0} y={-4} fontSize={8} fill="#8B93A1">{label}</text>}
                {week.map((d, di) => (
                  <g key={d.date} transform={`translate(0, ${di * (C + G)})`} onClick={() => !d.future && setPicked(d.date === picked ? null : d.date)}
                    style={{ cursor: d.future ? "default" : "pointer" }}>
                    {d.future ? (
                      <rect width={C} height={C} rx={2} fill="none" stroke="#1B2230" strokeWidth={0.6} />
                    ) : (
                      <>
                        <rect width={C} height={C} rx={2} fill={d.date === today ? "#1E2735" : "#131A25"} stroke={d.date === picked ? "#F8FAFC" : "none"} strokeWidth={1} />
                        {members.map((mem, mi) => {
                          const v = d.byMember[mem.id];
                          if (!v) return null;
                          return <rect key={mem.id} x={(mi % 2) * (Q + 1)} y={Math.floor(mi / 2) * (Q + 1)} width={Q} height={Q} rx={1} fill={mem.color} opacity={shade(v)} />;
                        })}
                      </>
                    )}
                    <title>{`${fmtLong(d.date)}${d.total ? ` · ${members.filter((mm) => d.byMember[mm.id]).map((mm) => `${mm.short_name} ${d.byMember[mm.id]} mi`).join(", ")}` : d.future ? "" : " · rest"}`}</title>
                  </g>
                ))}
              </g>
            );
          })}
          {DOW_LETTERS.map((l, i) => i % 2 === 0 && <text key={i} x={0} y={14 + i * (C + G) + 9} fontSize={8} fill="#56627A">{l}</text>)}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
        {members.map((m, i) => (
          <span key={m.id} className="flex items-center gap-1.5">
            <svg width={12} height={12} aria-hidden="true"><rect width={12} height={12} rx={2} fill="#131A25" /><rect x={(i % 2) * 6} y={Math.floor(i / 2) * 6} width={5.5} height={5.5} rx={1} fill={m.color} /></svg>
            <span style={{ color: textTint(m.color) }}>{m.short_name}</span>
          </span>
        ))}
      </div>
      {pickedDay && (
        <div className="rounded-[12px] border border-line px-3 py-2 text-[13px]" role="status">
          <span className="text-fg">{fmtLong(pickedDay.date)}</span>{" "}
          <span className="text-muted">
            {pickedDay.total ? members.filter((m) => pickedDay.byMember[m.id]).map((m) => `${m.short_name} ${pickedDay.byMember[m.id]} mi`).join(" · ") : "Rest day for the whole crew"}
          </span>
        </div>
      )}
    </Card>
  );
}

// ───────────────────────── 3. Run DNA + records ─────────────────────────
function RunDNA({ data, today }: { data: ClubData; today: ISODate }) {
  const members = [...data.members].sort((a, b) => a.rotation_slot - b.rotation_slot);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const shapes = members.map((m) => ({ m, r: rhythm(data.runs, m.id) }));
  const max = Math.max(0.0001, ...shapes.flatMap((s) => s.r));
  const S = 220, c = S / 2, R = 80;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 7;
    return [c + Math.cos(a) * R * v, c + Math.sin(a) * R * v];
  };
  const poly = (r: number[]) => r.map((v, i) => pt(i, 0.08 + 0.92 * (v / max)).map((n) => n.toFixed(1)).join(",")).join(" ");
  const me = members.find((m) => m.id === data.meId)!;
  const rec = records(data.runs, me.id, today);
  const toggle = (id: string) => setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Card title="RUN DNA" sub="which days each of us runs">
      <div className="flex justify-center">
        <svg viewBox={`0 0 ${S} ${S}`} className="w-full max-w-[280px]" role="img"
          aria-label={shapes.map((s) => `${s.m.short_name}: mostly ${s.r.some((v) => v > 0) ? DOW_NAMES[s.r.indexOf(Math.max(...s.r))] : "no runs yet"}`).join("; ")}>
          {[0.33, 0.66, 1].map((k) => <polygon key={k} points={[0, 1, 2, 3, 4, 5, 6].map((i) => pt(i, k).join(",")).join(" ")} fill="none" stroke="#1E2735" strokeWidth={1} />)}
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const [x, y] = pt(i, 1);
            const [lx, ly] = pt(i, 1.17);
            return (
              <g key={i}>
                <line x1={c} y1={c} x2={x} y2={y} stroke="#1E2735" />
                <text x={lx} y={ly + 3} textAnchor="middle" fontSize={10} fill="#8B93A1">{DOW_LETTERS[i]}</text>
              </g>
            );
          })}
          {shapes.filter((s) => !hidden.has(s.m.id) && s.r.some((v) => v > 0)).map((s) => (
            <polygon key={s.m.id} points={poly(s.r)} fill={s.m.color} fillOpacity={0.14} stroke={s.m.color} strokeWidth={s.m.id === data.meId ? 2.2 : 1.4} strokeLinejoin="round" />
          ))}
        </svg>
      </div>
      <div className="flex flex-wrap justify-center gap-2" aria-label="Show runners">
        {members.map((m) => (
          <button key={m.id} onClick={() => toggle(m.id)} aria-pressed={!hidden.has(m.id)}
            className="min-h-9 rounded-full border px-3 text-[12px]"
            style={{ borderColor: hidden.has(m.id) ? "#2A3342" : m.color, color: hidden.has(m.id) ? "#56627A" : textTint(m.color) }}>
            {m.short_name}
          </button>
        ))}
      </div>

      <div className="mt-2 label">Your records</div>
      {rec.runs === 0 ? (
        <p className="text-[13px] text-muted">Log a run and your records start here.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2" role="list" aria-label="Your records">
          <Rec label="Longest run" value={rec.longest ? `${rec.longest.distance_mi.toFixed(2)} mi` : "—"} sub={rec.longest ? fmtShort(rec.longest.run_date) : ""} color={me.color} />
          <Rec label="Fastest pace" value={rec.fastest ? formatPace(rec.fastest.distance_mi, rec.fastest.duration_s) : "—"} sub={rec.fastest ? `${rec.fastest.distance_mi} mi · ${fmtShort(rec.fastest.run_date)}` : "runs of 1 mi+"} color={me.color} />
          <Rec label="Biggest week" value={rec.bestWeek ? `${fmtMi(rec.bestWeek.miles)} mi` : "—"} sub={rec.bestWeek ? fmtWeekRange(rec.bestWeek.weekStart) : ""} color={me.color} />
          <Rec label="Weeks in a row" value={String(rec.weekStreak)} sub={`best ${rec.longestWeekStreak}`} color={me.color} />
          <Rec label="Favorite day" value={rec.favoriteDay == null ? "—" : DOW_NAMES[rec.favoriteDay]} sub="by miles" color={me.color} />
          <Rec label="All time" value={`${fmtMi(rec.miles)} mi`} sub={`${rec.runs} run${rec.runs === 1 ? "" : "s"}`} color={me.color} />
        </div>
      )}
    </Card>
  );
}

function Rec({ label, value, sub, color }: { label: string; value: string; sub: string; color: string }) {
  return (
    <div role="listitem" className="rounded-[12px] border border-line px-3 py-2.5" style={{ borderLeft: `3px solid ${color}` }}>
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="num text-[24px] font-semibold leading-tight">{value}</div>
      <div className="text-[11px] text-muted">{sub}</div>
    </div>
  );
}

export function InsightsView({ data, today }: { data: ClubData; today: ISODate }) {
  return (
    <div className="flex flex-col gap-6">
      <CrewRoute data={data} />
      <CrewQuilt data={data} today={today} />
      <RunDNA data={data} today={today} />
    </div>
  );
}
