// Pure calculations behind the Insights views. No I/O, fully unit-tested.
import { type ISODate, addDays, dayNum, weekStart, weekdayIndex } from "./dates";
import type { Member, Run } from "./types";

const round2 = (n: number) => Math.round(n * 100) / 100;

// ───────────── Crew Quilt: every day of the season, one square per day,
// split into four quarters — one per runner, in their signature color.
export type QuiltDay = { date: ISODate; future: boolean; byMember: Record<string, number>; total: number };

export function quilt(runs: Run[], today: ISODate, weeks = 26): { weeks: QuiltDay[][]; maxMemberDay: number; first: ISODate } {
  const first = addDays(weekStart(today), -7 * (weeks - 1));
  const byDay = new Map<ISODate, Record<string, number>>();
  for (const r of runs) {
    if (r.run_date < first || r.run_date > today) continue;
    const d = byDay.get(r.run_date) ?? {};
    d[r.member_id] = round2((d[r.member_id] ?? 0) + r.distance_mi);
    byDay.set(r.run_date, d);
  }
  let maxMemberDay = 0;
  const out: QuiltDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: QuiltDay[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(first, w * 7 + i);
      const byMember = byDay.get(date) ?? {};
      for (const v of Object.values(byMember)) maxMemberDay = Math.max(maxMemberDay, v);
      col.push({ date, future: date > today, byMember, total: round2(Object.values(byMember).reduce((a, b) => a + b, 0)) });
    }
    out.push(col);
  }
  return { weeks: out, maxMemberDay, first };
}

// ───────────── Road trip: the crew's combined miles, driven down Route 66.
// Cumulative mileages are approximate road distances from Chicago.
export type Stop = { name: string; mi: number; x: number; y: number };
export const ROUTE_66: Stop[] = [
  { name: "Chicago", mi: 0, x: 0.97, y: 0.18 },
  { name: "Springfield, IL", mi: 200, x: 0.9, y: 0.34 },
  { name: "St. Louis", mi: 300, x: 0.86, y: 0.42 },
  { name: "Springfield, MO", mi: 515, x: 0.76, y: 0.52 },
  { name: "Tulsa", mi: 695, x: 0.66, y: 0.6 },
  { name: "Oklahoma City", mi: 800, x: 0.6, y: 0.66 },
  { name: "Amarillo", mi: 1060, x: 0.47, y: 0.7 },
  { name: "Albuquerque", mi: 1345, x: 0.33, y: 0.68 },
  { name: "Flagstaff", mi: 1670, x: 0.2, y: 0.62 },
  { name: "Kingman", mi: 1820, x: 0.12, y: 0.6 },
  { name: "Barstow", mi: 2140, x: 0.07, y: 0.72 },
  { name: "Santa Monica Pier", mi: 2450, x: 0.02, y: 0.8 },
];
export const ROUTE_LENGTH = ROUTE_66[ROUTE_66.length - 1].mi;

export function roadTrip(totalMiles: number) {
  const total = Math.max(0, totalMiles);
  const lap = Math.floor(total / ROUTE_LENGTH) + 1;
  const into = total - (lap - 1) * ROUTE_LENGTH;
  let i = 0;
  while (i < ROUTE_66.length - 1 && ROUTE_66[i + 1].mi <= into) i++;
  const last = ROUTE_66[i];
  const next = i < ROUTE_66.length - 1 ? ROUTE_66[i + 1] : null;
  const seg = next ? (into - last.mi) / (next.mi - last.mi) : 1;
  const pos = next ? { x: last.x + (next.x - last.x) * seg, y: last.y + (next.y - last.y) * seg } : { x: last.x, y: last.y };
  return { lap, into: round2(into), pct: into / ROUTE_LENGTH, last, next, toNext: next ? round2(next.mi - into) : 0, pos, passedIndex: i };
}

/** Each runner's share of the crew total (fractions summing to 1). */
export function shares(runs: Run[], members: Member[]): { member: Member; miles: number; share: number }[] {
  const total = runs.reduce((a, r) => a + r.distance_mi, 0);
  return members.map((m) => {
    const miles = round2(runs.filter((r) => r.member_id === m.id).reduce((a, r) => a + r.distance_mi, 0));
    return { member: m, miles, share: total > 0 ? miles / total : 0 };
  });
}

// ───────────── Run DNA: which days of the week each runner actually runs.
/** Miles per weekday (Mon..Sun) as a fraction of that runner's total. */
export function rhythm(runs: Run[], memberId: string): number[] {
  const out = [0, 0, 0, 0, 0, 0, 0];
  let total = 0;
  for (const r of runs) {
    if (r.member_id !== memberId) continue;
    out[weekdayIndex(r.run_date)] += r.distance_mi;
    total += r.distance_mi;
  }
  return total > 0 ? out.map((v) => v / total) : out;
}

// ───────────── Personal records (celebratory only — nothing to "defend").
export type Records = {
  runs: number;
  miles: number;
  longest: Run | null;
  fastest: (Run & { paceS: number }) | null;
  bestWeek: { weekStart: ISODate; miles: number } | null;
  weekStreak: number;
  longestWeekStreak: number;
  favoriteDay: number | null;
};

export function records(runs: Run[], memberId: string, today: ISODate): Records {
  const mine = runs.filter((r) => r.member_id === memberId);
  const miles = round2(mine.reduce((a, r) => a + r.distance_mi, 0));
  let longest: Run | null = null;
  let fastest: (Run & { paceS: number }) | null = null;
  const weeks = new Map<ISODate, number>();
  for (const r of mine) {
    if (!longest || r.distance_mi > longest.distance_mi) longest = r;
    if (r.distance_mi >= 1) {
      const paceS = r.duration_s / r.distance_mi;
      if (!fastest || paceS < fastest.paceS) fastest = { ...r, paceS };
    }
    const ws = weekStart(r.run_date);
    weeks.set(ws, round2((weeks.get(ws) ?? 0) + r.distance_mi));
  }
  let bestWeek: Records["bestWeek"] = null;
  for (const [ws, m] of weeks) if (!bestWeek || m > bestWeek.miles) bestWeek = { weekStart: ws, miles: m };

  // Weeks in a row with at least one run. The current week only counts once
  // you've run in it, so an unfinished week never "breaks" a streak.
  const thisWeek = weekStart(today);
  let cursor = weeks.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  let weekStreak = 0;
  while (weeks.has(cursor)) { weekStreak++; cursor = addDays(cursor, -7); }
  const sorted = [...weeks.keys()].sort();
  let longestWeekStreak = 0, run = 0, prev: ISODate | null = null;
  for (const ws of sorted) {
    run = prev && dayNum(ws) - dayNum(prev) === 7 ? run + 1 : 1;
    longestWeekStreak = Math.max(longestWeekStreak, run);
    prev = ws;
  }
  const r = rhythm(runs, memberId);
  const favoriteDay = mine.length ? r.indexOf(Math.max(...r)) : null;
  return { runs: mine.length, miles, longest, fastest, bestWeek, weekStreak, longestWeekStreak, favoriteDay };
}
