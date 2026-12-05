"use client";
import type { ReactNode } from "react";
import { type ISODate, fmtLong, fmtShort } from "@/lib/dates";
import { STATUS_LABEL, battleHeadline, type Battle, type BattleSide } from "@/lib/battles";
import { formatPct, formatSigned } from "@/lib/stats";
import { badgeTotals, home, recap, sinceLastVisit, type RunnerCard } from "@/lib/view";
import type { ClubData } from "@/lib/types";
import { MileageChart } from "./MileageChart";
import { Avatar, Bar, PoopLabel, dashFor, textTint } from "./ui";

type Nav = { openBattle: (b: Battle) => void; openRunner: (id: string) => void; openLog: () => void; goMe: () => void };

export function Header({ today, weekLabel, rangeLabel, live }: { today: ISODate; weekLabel: string; rangeLabel: string; live: boolean }) {
  return (
    <header className="flex items-center justify-between">
      <div>
        <div className="wordmark text-[24px]">STAY IN MOTION</div>
        <div className="text-[12px] text-muted">
          {fmtLong(today)} · {weekLabel} · {rangeLabel}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {live && (
          <span className="flex items-center gap-1.5 text-[11px] text-muted" title="Updates from other phones arrive automatically">
            <span className="h-1.5 w-1.5 rounded-full bg-go" aria-hidden="true" /> Live
          </span>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo.webp" alt="Stay in Motion logo" width={54} height={36} className="h-9 w-[54px]" />
      </div>
    </header>
  );
}

export function Scoreboard({ h, celebrate }: { h: ReturnType<typeof home>; celebrate: boolean }) {
  const p = h.teamProgress;
  const c = h.teamChange;
  return (
    <section aria-label="Team weekly mileage" className="relative flex flex-col gap-3">
      <div className="label">Team this week</div>
      <div className="flex items-baseline gap-2">
        <span className="num text-[96px] font-semibold leading-[0.85]">{h.teamMiles.toFixed(1)}</span>
        <span className="num text-[26px] font-medium text-muted">/ {h.teamGoal} mi</span>
      </div>
      {p.kind === "set" ? (
        <>
          <Bar pct={p.barPct} label="Team goal progress" color={p.reached ? "#E5E7EB" : "#F8FAFC"} />
          <div className="flex justify-between text-[13px] text-muted">
            <span>
              <b className="text-fg">{formatPct(p.pct)}</b> · {p.reached ? "goal reached" : `${p.remaining.toFixed(1)} mi to go`}
            </span>
            <span>
              {c.kind === "pct" && `${formatSigned(c.delta)} mi ${h.changeLabel}`}
              {c.kind === "new" && `New this week · last week was 0 by now`}
              {c.kind === "none" && "—"}
            </span>
          </div>
        </>
      ) : (
        <div className="text-[13px] text-muted">Set a goal</div>
      )}
      {celebrate && p.kind === "set" && p.reached && (
        <div aria-hidden="true" className="animate-burst pointer-events-none absolute -inset-4 rounded-[24px]"
          style={{ boxShadow: "0 0 0 1px rgba(229,231,235,0.5), 0 0 40px rgba(229,231,235,0.25)" }} />
      )}
    </section>
  );
}

function SideScore({ s, align }: { s: BattleSide; align: "left" | "right" }) {
  const r = align === "right";
  return (
    <div className={`flex flex-col gap-0.5 ${r ? "items-end text-right" : ""}`}>
      <span className={`flex items-center gap-2 text-[13px] font-semibold ${r ? "flex-row-reverse" : ""}`} style={{ color: textTint(s.member.color) }}>
        <Avatar m={s.member} size={28} />
        {s.member.short_name}
      </span>
      <span className="num text-[44px] font-semibold leading-none">{s.score == null ? "—" : Math.round(s.score)}</span>
      <span className="text-[12px] text-muted">
        {s.goal == null ? "Goal not set" : `${s.miles.toFixed(1)}/${s.goal} mi · ${s.remaining! > 0 ? `${s.remaining!.toFixed(1)} left` : "goal hit"}`}
      </span>
    </div>
  );
}

export function SplitBar({ b }: { b: Battle }) {
  const a = b.a.score ?? 0, c = b.b.score ?? 0;
  if (a + c === 0) return <div className="h-[3px] w-full bg-line" />;
  return (
    <div className="flex h-[3px] gap-0.5" aria-hidden="true">
      <div className="bar-fill" style={{ flex: a || 0.001, background: b.a.member.color }} />
      <div className="bar-fill" style={{ flex: c || 0.001, background: b.b.member.color }} />
    </div>
  );
}

export function MatchupCard({ b, onOpen, title = "My matchup" }: { b: Battle; onOpen: () => void; title?: string }) {
  return (
    <button onClick={onOpen} className="flex w-full flex-col gap-3 border-t border-line pt-5 text-left" aria-label={`${title}: ${battleHeadline(b)}. Open battle`}>
      <div className="flex w-full justify-between">
        <span className="label">{title} · goal %</span>
        <span className="label">{b.status === "in_progress" ? `${b.daysLeft} day${b.daysLeft === 1 ? "" : "s"} left` : STATUS_LABEL[b.status]}</span>
      </div>
      <div className="flex w-full items-end justify-between">
        <SideScore s={b.a} align="left" />
        <span className="pb-6 text-[12px] text-muted">{b.marginPts ? `+${b.marginPts} pts` : b.status === "in_progress" ? "even" : ""}</span>
        <SideScore s={b.b} align="right" />
      </div>
      <SplitBar b={b} />
      <div className="text-[13px] text-sub">{battleHeadline(b)} · {STATUS_LABEL[b.status]}</div>
    </button>
  );
}

function Spark({ values, color, dash }: { values: number[]; color: string; dash?: string }) {
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${15 - (v / max) * 13}`).join(" ");
  return (
    <svg viewBox="0 0 100 16" className="h-4 w-full" aria-hidden="true" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.25} strokeDasharray={dash} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function RunnerGrid({ runners, onOpen, meId }: { runners: RunnerCard[]; onOpen: (id: string) => void; meId?: string }) {
  return (
    <section aria-label="Runners" className="grid grid-cols-2 gap-x-5 gap-y-5 border-t border-line pt-5">
      {runners.map((r) => (
        <button key={r.member.id} onClick={() => onOpen(r.member.id)}
          className={`flex flex-col gap-0.5 text-left ${r.member.id === meId ? "-ml-3 rounded-r-[10px] border-l-2 pl-2.5" : ""}`}
          style={r.member.id === meId ? { borderColor: r.member.color, background: `linear-gradient(90deg, ${r.member.color}1f, transparent 70%)` } : undefined}
          aria-label={`${r.member.display_name}, rank ${r.rank}, ${r.miles.toFixed(1)} miles this week`}>
          <span className="flex items-center gap-2 text-[12px] font-semibold" style={{ color: textTint(r.member.color) }}>
            <Avatar m={r.member} size={24} />
            {r.rank} · {r.member.short_name}
            {r.member.id === meId && <span className="rounded-full px-1.5 text-[10px] font-bold uppercase tracking-wider text-ink" style={{ background: r.member.color }}>You</span>}
          </span>
          <span className="num text-[30px] font-semibold leading-tight">
            {r.miles.toFixed(1)}{" "}
            <span className="text-[14px] font-medium text-muted">
              mi · {r.progress.kind === "set" ? formatPct(r.progress.pct) : r.pendingGoal ? "goal starts Mon" : "set a goal"}
            </span>
          </span>
          <Spark values={r.spark} color={r.member.color} dash={dashFor(r.member)} />
        </button>
      ))}
    </section>
  );
}

export function BadgeCounters({ sim, gso, compact }: { sim: number; gso: number; compact?: boolean }) {
  const cell = (label: ReactNode, n: number, accent: string) => (
    <div className="flex-1 rounded-[14px] border border-line px-4 py-3">
      <div className="label">{label}</div>
      <div className={`num font-bold leading-tight ${compact ? "text-[30px]" : "text-[40px]"}`} style={{ color: n > 0 ? accent : "var(--color-muted)" }}>
        {n}
      </div>
      {n === 0 && <div className="text-[11px] text-muted">None received yet</div>}
    </div>
  );
  return (
    <div className="flex gap-3" aria-label="Badges received">
      {cell("Stay in Motion", sim, "#F8FAFC")}
      {cell(<>Get Shit On <PoopLabel /></>, gso, "#F8FAFC")}
    </div>
  );
}

export function RecapTile({ data, today, onOpenBattle, onLog }: { data: ClubData; today: ISODate; onOpenBattle: (b: Battle) => void; onLog: () => void }) {
  const r = recap(data, today);
  if (!r) return null;
  const any = r.teamMiles > 0;
  return (
    <section aria-label="Weekly recap" className="flex flex-col gap-3 rounded-[16px] border border-line-2 p-4">
      <div className="label">Sunday recap · week of {fmtShort(r.ws)}</div>
      {!any ? (
        <div className="flex items-center justify-between gap-3 text-[14px] text-sub">
          No runs logged that week yet.
          <button onClick={onLog} className="min-h-11 text-go">Log your first run</button>
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between">
            <span className="num text-[34px] font-semibold">{r.teamMiles.toFixed(1)} mi</span>
            <span className="text-[13px] text-muted">{r.teamReached ? `Team goal ${r.teamGoal} mi reached` : `of ${r.teamGoal} mi team goal`}</span>
          </div>
          <div className="text-[13px] text-sub">
            Goals completed: {r.goalsCompleted.length ? r.goalsCompleted.map((g) => g.member.short_name).join(", ") : "none"}
          </div>
          {r.battles.map((b) => (
            <button key={b.a.member.id} onClick={() => onOpenBattle(b)} className="flex min-h-11 items-center justify-between text-left text-[13px]">
              <span>{b.a.member.short_name} vs {b.b.member.short_name}</span>
              <span className="text-muted">{battleHeadline(b)}</span>
            </button>
          ))}
        </>
      )}
    </section>
  );
}

export function HomeView({ data, today, now, live, celebrate, nav }: { data: ClubData; today: ISODate; now: Date; live: boolean; celebrate: boolean; nav: Nav }) {
  const h = home(data, today, now);
  const update = sinceLastVisit(data, today);
  const mine = badgeTotals(data, data.meId);
  return (
    <div className="flex flex-col gap-8">
      <Header today={today} weekLabel={h.weekLabel} rangeLabel={h.rangeLabel} live={live} />
      <Scoreboard h={h} celebrate={celebrate} />
      {h.myBattle ? (
        <MatchupCard b={h.myBattle} onOpen={() => nav.openBattle(h.myBattle!)} />
      ) : (
        <div className="border-t border-line pt-5 text-[13px] text-muted">
          {h.weekNumber < 1 ? `Battles start the week of ${fmtShort(data.settings.season_start)}.` : "No matchup for you this week."}
        </div>
      )}
      {update && <div className="text-[13px] text-sub">Since your last visit: {update}</div>}
      <RecapTile data={data} today={today} onOpenBattle={nav.openBattle} onLog={nav.openLog} />
      {!h.hasAnyRuns && (
        <div className="rounded-[14px] border border-line px-4 py-4 text-[14px] text-sub">
          No runs yet. Tap <b className="text-fg">Log Run</b> to put the first miles on the board.
        </div>
      )}
      <MileageChart data={data} today={today} now={now} />
      <RunnerGrid runners={h.runners} onOpen={nav.openRunner} meId={data.meId} />
      <button onClick={nav.goMe} className="text-left" aria-label="Your badges. Open profile">
        <BadgeCounters sim={mine.receivedSim} gso={mine.receivedGso} compact />
      </button>
    </div>
  );
}
