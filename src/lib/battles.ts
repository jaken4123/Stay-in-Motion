// Weekly head-to-head battles, scored on personal-goal completion.
// Everything is recomputed from saved runs, so corrected runs flow through.

import { type ISODate, addDays, diffDays, weekStart } from "./dates";
import { dailySeries, cumulative, goalProgress, lockedGoal, sumMiles } from "./stats";
import type { Member, PersonalGoal, Run } from "./types";

/** Rotation by member rotation_slot: Jake 0, Chaz 1, Stephen 2, Jordan 3. */
export const ROTATION: [number, number][][] = [
  [[0, 1], [2, 3]], // Week 1: Jake–Chaz, Stephen–Jordan
  [[0, 2], [1, 3]], // Week 2: Jake–Stephen, Chaz–Jordan
  [[0, 3], [1, 2]], // Week 3: Jake–Jordan, Chaz–Stephen
];

export const SCORE_CAP = 100;

/** 1-based club week number; ≤ 0 means before the season began. */
export function clubWeekNumber(seasonStart: ISODate, ws: ISODate): number {
  return Math.floor(diffDays(ws, weekStart(seasonStart)) / 7) + 1;
}

export function pairingsForWeek(seasonStart: ISODate, ws: ISODate): [number, number][] {
  const n = clubWeekNumber(seasonStart, ws);
  if (n < 1) return [];
  return ROTATION[(n - 1) % ROTATION.length];
}

export type BattleStatus = "not_started" | "in_progress" | "tied" | "finished" | "no_result";

export const STATUS_LABEL: Record<BattleStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  tied: "Tied",
  finished: "Finished",
  no_result: "No result",
};

export type BattleSide = {
  member: Member;
  goal: number | null; // locked at week start
  miles: number; // actual, uncapped
  pct: number | null; // uncapped goal %, null if no goal
  score: number | null; // min(100, pct) rounded to 0.1, null if no goal
  remaining: number | null;
  cumulative: (number | null)[]; // 7 values Mon..Sun, null for future days
};

export type Battle = {
  weekStart: ISODate;
  weekNumber: number;
  a: BattleSide;
  b: BattleSide;
  status: BattleStatus;
  leaderId: string | null; // current leader (in progress) or winner (finished)
  marginPts: number | null;
  daysLeft: number; // including today while in progress
};

function side(member: Member, runs: Run[], goals: PersonalGoal[], ws: ISODate, through: ISODate): BattleSide {
  const goal = lockedGoal(goals, member.id, ws);
  const only = new Set([member.id]);
  const end = through < addDays(ws, 6) ? through : addDays(ws, 6);
  const miles = through < ws ? 0 : sumMiles(runs, ws, end, only);
  const gp = goalProgress(miles, goal);
  const series = cumulative(dailySeries(runs, ws, 7, only), through).map((p) => p.total);
  if (gp.kind === "unset") return { member, goal: null, miles, pct: null, score: null, remaining: null, cumulative: series };
  const score = Math.round(Math.min(SCORE_CAP, gp.pct) * 10) / 10;
  return { member, goal, miles, pct: gp.pct, score, remaining: gp.remaining, cumulative: series };
}

export function computeBattle(
  a: Member,
  b: Member,
  ws: ISODate,
  seasonStart: ISODate,
  runs: Run[],
  goals: PersonalGoal[],
  today: ISODate,
): Battle {
  const we = addDays(ws, 6);
  const sa = side(a, runs, goals, ws, today);
  const sb = side(b, runs, goals, ws, today);
  const base = { weekStart: ws, weekNumber: clubWeekNumber(seasonStart, ws), a: sa, b: sb };
  const daysLeft = today < ws ? 7 : today > we ? 0 : diffDays(we, today) + 1;

  if (today < ws) return { ...base, status: "not_started", leaderId: null, marginPts: null, daysLeft };
  if (sa.score == null || sb.score == null || !a.active || !b.active)
    return { ...base, status: "no_result", leaderId: null, marginPts: null, daysLeft };

  const margin = Math.round(Math.abs(sa.score - sb.score) * 10) / 10;
  const leaderId = margin === 0 ? null : sa.score > sb.score ? a.id : b.id;
  if (today > we) {
    return { ...base, status: margin === 0 ? "tied" : "finished", leaderId, marginPts: margin, daysLeft: 0 };
  }
  return { ...base, status: "in_progress", leaderId, marginPts: margin, daysLeft };
}

export function battlesForWeek(
  members: Member[],
  ws: ISODate,
  seasonStart: ISODate,
  runs: Run[],
  goals: PersonalGoal[],
  today: ISODate,
): Battle[] {
  const bySlot = new Map(members.map((m) => [m.rotation_slot, m]));
  return pairingsForWeek(seasonStart, ws).flatMap(([x, y]) => {
    const a = bySlot.get(x);
    const b = bySlot.get(y);
    return a && b ? [computeBattle(a, b, ws, seasonStart, runs, goals, today)] : [];
  });
}

export function battleHeadline(bt: Battle): string {
  const name = (id: string | null) => (id === bt.a.member.id ? bt.a.member.short_name : bt.b.member.short_name);
  switch (bt.status) {
    case "not_started":
      return "Starts Monday";
    case "no_result":
      return bt.a.score == null || bt.b.score == null ? "Goal not set — no result this week" : "No result";
    case "tied":
      return "Tied — both scores equal";
    case "finished":
      return `${name(bt.leaderId)} won by ${bt.marginPts} pts`;
    case "in_progress":
      return bt.leaderId ? `${name(bt.leaderId)} leads by ${bt.marginPts} pts` : "All square";
  }
}
