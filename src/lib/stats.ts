// Mileage math. All sums are done in hundredths of a mile (integers) so
// totals never drift, then converted back for display.

import {
  type ISODate,
  addDays,
  diffDays,
  inRange,
  monthStart,
  monthEnd,
  weekStart,
  weekdayIndex,
  zonedMidnight,
  addMonths,
  daysInMonth,
} from "./dates";
import type { PersonalGoal, Run, TeamGoal } from "./types";

export const toHundredths = (mi: number) => Math.round(mi * 100);
export const fromHundredths = (h: number) => h / 100;

export type MemberFilter = ReadonlySet<string> | null; // null = whole team

function pick(runs: Run[], members: MemberFilter) {
  return members ? runs.filter((r) => members.has(r.member_id)) : runs;
}

/** Total miles for runs dated from..to inclusive. */
export function sumMiles(runs: Run[], from: ISODate, to: ISODate, members: MemberFilter = null): number {
  let h = 0;
  for (const r of pick(runs, members)) if (inRange(r.run_date, from, to)) h += toHundredths(r.distance_mi);
  return fromHundredths(h);
}

export type DayPoint = { date: ISODate; miles: number };

/** One point per day, including real zero-mile days. */
export function dailySeries(runs: Run[], start: ISODate, days: number, members: MemberFilter = null): DayPoint[] {
  const byDay = new Map<ISODate, number>();
  const end = addDays(start, days - 1);
  for (const r of pick(runs, members)) {
    if (inRange(r.run_date, start, end)) byDay.set(r.run_date, (byDay.get(r.run_date) ?? 0) + toHundredths(r.distance_mi));
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i);
    return { date, miles: fromHundredths(byDay.get(date) ?? 0) };
  });
}

/** Running total; points after `through` are null (not yet happened). */
export function cumulative(series: DayPoint[], through: ISODate | null = null): (DayPoint & { total: number | null })[] {
  let h = 0;
  return series.map((p) => {
    if (through && p.date > through) return { ...p, total: null };
    h += toHundredths(p.miles);
    return { ...p, total: fromHundredths(h) };
  });
}

export type Change =
  | { kind: "pct"; pct: number; delta: number; baseline: number; current: number }
  | { kind: "new"; delta: number; baseline: 0; current: number } // baseline zero, something now
  | { kind: "none"; delta: 0; baseline: 0; current: 0 }; // nothing either side

export function change(current: number, baseline: number): Change {
  const delta = fromHundredths(toHundredths(current) - toHundredths(baseline));
  if (baseline === 0) {
    return current === 0
      ? { kind: "none", delta: 0, baseline: 0, current: 0 }
      : { kind: "new", delta, baseline: 0, current };
  }
  return { kind: "pct", pct: (delta / baseline) * 100, delta, baseline, current };
}

/**
 * This week Monday→today vs. last week Monday→same weekday.
 * Never compares a partial week to a full one.
 */
export function weekToDateChange(runs: Run[], today: ISODate, members: MemberFilter = null, now: Date | null = null) {
  const ws = weekStart(today);
  const elapsed = weekdayIndex(today);
  const lws = addDays(ws, -7);
  const sameDay = addDays(lws, elapsed);
  const current = sumMiles(runs, ws, today, members);
  // Last week's matching weekday only counts what had been logged by this
  // time of day a week ago, so a morning check isn't compared to a full day.
  const cutoff = now ? now.getTime() - 7 * 86_400_000 : null;
  const baselineRuns = cutoff == null ? runs : runs.filter((r) => r.run_date !== sameDay || Date.parse(r.created_at) <= cutoff);
  const baseline = sumMiles(baselineRuns, lws, sameDay, members);
  return { ...change(current, baseline), throughDow: elapsed, lastWeekStart: lws };
}

/** Month-to-date vs. previous month through the same day-of-month (clamped). */
export function monthToDateChange(runs: Run[], today: ISODate, members: MemberFilter = null) {
  const ms = monthStart(today);
  const day = Number(today.slice(8));
  const pms = addMonths(ms, -1);
  const pDay = Math.min(day, daysInMonth(pms));
  const current = sumMiles(runs, ms, today, members);
  const baseline = sumMiles(runs, pms, addDays(pms, pDay - 1), members);
  return { ...change(current, baseline), throughDay: day };
}

export type GoalProgress =
  | { kind: "unset" }
  | { kind: "set"; goal: number; miles: number; pct: number; barPct: number; remaining: number; reached: boolean };

/** Completed ÷ goal. True % may exceed 100; the bar stops at 100. */
export function goalProgress(miles: number, goal: number | null | undefined): GoalProgress {
  if (goal == null || !(goal > 0)) return { kind: "unset" };
  const pct = (miles / goal) * 100;
  return {
    kind: "set",
    goal,
    miles,
    pct,
    barPct: Math.min(100, Math.max(0, pct)),
    remaining: Math.max(0, fromHundredths(toHundredths(goal) - toHundredths(miles))),
    reached: toHundredths(miles) >= toHundredths(goal),
  };
}

export function teamGoalFor(ws: ISODate, teamGoals: TeamGoal[], fallback: number): number {
  return teamGoals.find((g) => g.week_start === ws)?.goal_mi ?? fallback;
}

/** Latest goal set before the week began (Monday 00:00 America/Chicago). */
export function lockedGoal(goals: PersonalGoal[], memberId: string, ws: ISODate): number | null {
  const lockAt = zonedMidnight(ws).getTime();
  let best: PersonalGoal | null = null;
  for (const g of goals) {
    if (g.member_id !== memberId) continue;
    const t = Date.parse(g.set_at);
    if (t < lockAt && (!best || t > Date.parse(best.set_at))) best = g;
  }
  return best ? best.weekly_goal_mi : null;
}

/** The goal a member has queued up (latest set, applies from next lock). */
export function currentGoal(goals: PersonalGoal[], memberId: string): PersonalGoal | null {
  let best: PersonalGoal | null = null;
  for (const g of goals) if (g.member_id === memberId && (!best || g.set_at > best.set_at)) best = g;
  return best;
}

export type Standing = { memberId: string; miles: number; rank: number };

/** Rank by miles, ties share a rank (1, 2, 2, 4). */
export function leaderboard(runs: Run[], memberIds: string[], from: ISODate, to: ISODate): Standing[] {
  const rows = memberIds.map((id) => ({ memberId: id, miles: sumMiles(runs, from, to, new Set([id])) }));
  rows.sort((a, b) => b.miles - a.miles);
  return rows.map((r, i) => ({
    ...r,
    rank: rows.findIndex((x) => x.miles === r.miles) + 1 || i + 1,
  }));
}

export function monthDays(ms: ISODate): number {
  return diffDays(monthEnd(ms), ms) + 1;
}

export function formatMiles(mi: number, digits = 1): string {
  return mi.toFixed(digits);
}

export function formatPct(p: number): string {
  if (Math.abs(p) >= 10) return `${Math.round(p)}%`;
  return `${(Math.round(p * 10) / 10).toString()}%`;
}

export function formatSigned(mi: number): string {
  return `${mi > 0 ? "+" : mi < 0 ? "−" : "±"}${Math.abs(mi).toFixed(1)}`;
}

export function formatDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatPace(distance: number, s: number): string {
  if (!(distance > 0)) return "—";
  const per = Math.round(s / distance);
  return `${Math.floor(per / 60)}:${String(per % 60).padStart(2, "0")}/mi`;
}
