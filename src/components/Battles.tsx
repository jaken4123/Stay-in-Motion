"use client";
import { useState } from "react";
import { type ISODate, addDays, fmtWeekRange, weekStart, DOW_LETTERS } from "@/lib/dates";
import { STATUS_LABEL, battleHeadline, battlesForWeek, clubWeekNumber, type Battle, type BattleSide } from "@/lib/battles";
import { formatPct } from "@/lib/stats";
import type { ClubData } from "@/lib/types";
import { MatchupCard, SplitBar } from "./Home";
import { Avatar, Sheet, dashFor, textTint } from "./ui";

export function BattlesView({ data, today, onOpen }: { data: ClubData; today: ISODate; onOpen: (b: Battle) => void }) {
  const current = weekStart(today);
  const season = data.settings.season_start;
  const first = weekStart(season);
  const [ws, setWs] = useState(current);
  const battles = battlesForWeek(data.members, ws, season, data.runs, data.goals, today);
  const n = clubWeekNumber(season, ws);
  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="num text-[30px] font-semibold tracking-wide">BATTLES</h1>
          <div className="text-[12px] text-muted">{n >= 1 ? `Week ${String(n).padStart(2, "0")} · ` : ""}{fmtWeekRange(ws)} · Mon–Sun Central</div>
        </div>
        <div className="flex items-center">
          <button aria-label="Previous week" className="min-h-11 min-w-11 text-[20px] disabled:opacity-30" disabled={ws <= first} onClick={() => setWs(addDays(ws, -7))}>‹</button>
          <button aria-label="Next week" className="min-h-11 min-w-11 text-[20px] disabled:opacity-30" disabled={ws >= current} onClick={() => setWs(addDays(ws, 7))}>›</button>
        </div>
      </header>
      {battles.length === 0 ? (
        <p className="text-[14px] text-muted">Battles begin the week of {season}. Set your weekly goal before Monday so it locks in.</p>
      ) : (
        battles.map((b) => <MatchupCard key={b.a.member.id} b={b} title={`${b.a.member.short_name} vs ${b.b.member.short_name}`} onOpen={() => onOpen(b)} />)
      )}
      <p className="border-t border-line pt-5 text-[12px] leading-relaxed text-muted">
        Score = miles ÷ your own weekly goal, locked when the week starts (Monday 00:00 Central). Capped at 100 points, so two runners who hit goal tie — no need to pile on miles. Rest days are part of training.
        Rotation: Jake–Chaz & Stephen–Jordan → Jake–Stephen & Chaz–Jordan → Jake–Jordan & Chaz–Stephen, then repeat.
      </p>
    </div>
  );
}

function SideDetail({ s }: { s: BattleSide }) {
  return (
    <div className="flex flex-1 flex-col gap-1">
      <div className="flex items-center gap-2"><Avatar m={s.member} size={28} /><span className="text-[14px] font-semibold" style={{ color: textTint(s.member.color) }}>{s.member.short_name}</span></div>
      <div className="num text-[48px] font-semibold leading-none">{s.score == null ? "—" : s.score.toFixed(s.score % 1 ? 1 : 0)}<span className="text-[16px] text-muted"> pts</span></div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px]">
        <dt className="text-muted">Miles</dt><dd>{s.miles.toFixed(1)}</dd>
        <dt className="text-muted">Goal</dt><dd>{s.goal == null ? "Goal not set" : `${s.goal} mi (locked)`}</dd>
        <dt className="text-muted">Goal %</dt><dd>{s.pct == null ? "—" : formatPct(s.pct)}</dd>
        <dt className="text-muted">To goal</dt><dd>{s.remaining == null ? "—" : s.remaining > 0 ? `${s.remaining.toFixed(1)} mi` : "Done"}</dd>
      </dl>
    </div>
  );
}

function ProgressChart({ b }: { b: Battle }) {
  const usePct = b.a.goal != null && b.b.goal != null;
  const conv = (s: BattleSide) => s.cumulative.map((v) => (v == null ? null : usePct ? (v / s.goal!) * 100 : v));
  const a = conv(b.a), c = conv(b.b);
  const vals = [...a, ...c].filter((v): v is number => v != null);
  const max = Math.max(usePct ? 100 : 1, ...vals) * 1.1;
  const W = 340, H = 130, P = 8;
  const x = (i: number) => P + ((W - 2 * P) * i) / 6;
  const y = (v: number) => P + (H - 2 * P - 12) * (1 - v / max);
  const path = (vs: (number | null)[]) => vs.reduce<string>((acc, v, i) => (v == null ? acc : `${acc}${acc ? " L" : "M"}${x(i)},${y(v)}`), "");
  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="label">Cumulative {usePct ? "% of goal" : "miles"} · Mon–Sun</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Cumulative progress for ${b.a.member.short_name} and ${b.b.member.short_name}`}>
        {usePct && <line x1={P} x2={W - P} y1={y(100)} y2={y(100)} stroke="#2A3444" strokeDasharray="2 3" />}
        {usePct && <text x={W - P} y={y(100) - 3} textAnchor="end" fontSize={9} fill="#8B93A1">goal</text>}
        <path d={path(a)} fill="none" stroke={b.a.member.color} strokeWidth={2} strokeDasharray={dashFor(b.a.member)} />
        <path d={path(c)} fill="none" stroke={b.b.member.color} strokeWidth={2} strokeDasharray={dashFor(b.b.member)} />
        {DOW_LETTERS.map((l, i) => <text key={i} x={x(i)} y={H - 2} textAnchor="middle" fontSize={10} fill="#8B93A1">{l}</text>)}
      </svg>
    </figure>
  );
}

export function BattleDetail({ b, onClose }: { b: Battle | null; onClose: () => void }) {
  if (!b) return null;
  return (
    <Sheet open onClose={onClose} title={`${b.a.member.short_name} vs ${b.b.member.short_name}`}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="rounded-full border border-line-2 px-3 py-1 font-semibold uppercase tracking-wider">{STATUS_LABEL[b.status]}</span>
          <span className="text-muted">Week {String(b.weekNumber).padStart(2, "0")} · {fmtWeekRange(b.weekStart)}{b.status === "in_progress" ? ` · ${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"} left` : ""}</span>
        </div>
        <div className="text-[16px] font-medium">{battleHeadline(b)}</div>
        <div className="flex gap-4"><SideDetail s={b.a} /><SideDetail s={b.b} /></div>
        <SplitBar b={b} />
        <ProgressChart b={b} />
        <p className="text-[12px] text-muted">Recalculated from saved runs, so an edited run updates this result. Actual miles and uncapped % are shown; the score stops at 100.</p>
      </div>
    </Sheet>
  );
}
