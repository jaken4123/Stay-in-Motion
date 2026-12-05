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

// ───────────── The Crew Route: home to home to home to home.
// Steve's (Fort Smith) → Chaz's (Bentonville) → Jordan's (Tulsa) → Jake's (Coppell).
// Leg 1 runs I-49 to Fayetteville, then the Razorback Regional Greenway (Mile 0 at
// Kessler Mountain) north into Bentonville. Leg 2 heads west on US-412 / the Cherokee
// Turnpike. Leg 3 runs US-75 / US-69 down through Oklahoma, over the Red River into Texas.
// Leg totals follow published driving distances (~57 mi Fort Smith–Fayetteville,
// ~116 mi Bentonville–Tulsa, ~257 mi Tulsa–Coppell); in-between stops are approximate.
export type Stop = {
  name: string;
  mi: number;            // cumulative miles from Fort Smith
  lat: number;
  lon: number;
  leg: 1 | 2 | 3;
  home?: "stephen" | "chaz" | "jordan" | "jake";
  greenway?: boolean;    // on the Razorback Regional Greenway
  note?: string;         // shown on the postcard
  label?: boolean;       // label it on the big map
};

export const ROUTE: Stop[] = [
  { name: "Fort Smith", mi: 0, lat: 35.3859, lon: -94.3985, leg: 1, home: "stephen", label: true, note: "Steve's place. Where it all starts, right on the Arkansas River." },
  { name: "Alma", mi: 15, lat: 35.4776, lon: -94.2219, leg: 1, note: "Spinach Capital of the World. Turn north onto I-49." },
  { name: "Mountainburg", mi: 28, lat: 35.6365, lon: -94.1693, leg: 1, note: "Climbing into the Boston Mountains." },
  { name: "Bobby Hopper Tunnel", mi: 36, lat: 35.7700, lon: -94.1540, leg: 1, label: true, note: "Straight through the mountain — Arkansas' only highway tunnel." },
  { name: "West Fork", mi: 48, lat: 35.9245, lon: -94.1885, leg: 1, note: "Out of the mountains, down into the White River valley." },
  { name: "Greenway Mile 0", mi: 55, lat: 36.0297, lon: -94.2093, leg: 1, greenway: true, label: true, note: "Kessler Mountain, Fayetteville. Off the highway and onto the Razorback Greenway." },
  { name: "Fayetteville", mi: 59, lat: 36.0687, lon: -94.1724, leg: 1, greenway: true, label: true, note: "Past Old Main and the University of Arkansas. Woo Pig." },
  { name: "Springdale", mi: 70, lat: 36.1867, lon: -94.1288, leg: 1, greenway: true, note: "Along Spring Creek, past the Shiloh Museum of Ozark History." },
  { name: "Lowell", mi: 76, lat: 36.2554, lon: -94.1308, leg: 1, greenway: true, note: "Halfway up the Greenway." },
  { name: "Rogers", mi: 81, lat: 36.3320, lon: -94.1185, leg: 1, greenway: true, label: true, note: "Through Lake Atalanta and the Railyard." },
  { name: "Bentonville", mi: 89, lat: 36.3826, lon: -94.2027, leg: 2, home: "chaz", greenway: true, label: true, note: "Chaz's place. Crystal Bridges, the Square — Leg 1 done." },
  { name: "Siloam Springs", mi: 117, lat: 36.1881, lon: -94.5405, leg: 2, note: "Last stop in Arkansas." },
  { name: "Oklahoma line", mi: 119, lat: 36.1868, lon: -94.6170, leg: 2, label: true, note: "Welcome to Oklahoma. Cherokee Nation country." },
  { name: "Cherokee Turnpike", mi: 151, lat: 36.2009, lon: -95.1680, leg: 2, note: "Rolling west through the Grand River hills." },
  { name: "Chouteau", mi: 162, lat: 36.1856, lon: -95.3430, leg: 2, note: "Oldest town in Oklahoma." },
  { name: "Catoosa", mi: 188, lat: 36.1890, lon: -95.7458, leg: 2, note: "Say hi to the Blue Whale of Catoosa." },
  { name: "Tulsa", mi: 205, lat: 36.1540, lon: -95.9928, leg: 3, home: "jordan", label: true, note: "Jordan's place. The River Parks trails — Leg 2 done." },
  { name: "Okmulgee", mi: 243, lat: 35.6234, lon: -95.9605, leg: 3, note: "South on US-75." },
  { name: "Henryetta", mi: 257, lat: 35.4398, lon: -95.9819, leg: 3, note: "Lake Eufaula off to the east." },
  { name: "McAlester", mi: 295, lat: 34.9334, lon: -95.7697, leg: 3, label: true, note: "Halfway down Oklahoma on US-69." },
  { name: "Atoka", mi: 333, lat: 34.3859, lon: -96.1283, leg: 3, note: "Into the Choctaw Nation." },
  { name: "Durant", mi: 357, lat: 33.9940, lon: -96.3708, leg: 3, note: "Lake Texoma's backyard." },
  { name: "Red River", mi: 370, lat: 33.8000, lon: -96.5600, leg: 3, label: true, note: "Cross the Red River. Welcome to Texas." },
  { name: "Sherman", mi: 381, lat: 33.6357, lon: -96.6089, leg: 3, note: "First Texas town of the run." },
  { name: "McKinney", mi: 418, lat: 33.1972, lon: -96.6398, leg: 3, note: "Into the Metroplex." },
  { name: "Plano", mi: 431, lat: 33.0198, lon: -96.6989, leg: 3, note: "West across the north side of Dallas." },
  { name: "Coppell", mi: 462, lat: 32.9546, lon: -97.0150, leg: 3, home: "jake", label: true, note: "Jake's place. The whole crew route — done." },
];
export const ROUTE_LENGTH = ROUTE[ROUTE.length - 1].mi;
export const LEGS = [
  { n: 1 as const, from: "Fort Smith", to: "Bentonville", fromHome: "stephen", toHome: "chaz", start: 0, end: 89, via: "I-49 + Razorback Greenway" },
  { n: 2 as const, from: "Bentonville", to: "Tulsa", fromHome: "chaz", toHome: "jordan", start: 89, end: 205, via: "US-412 + Cherokee Turnpike" },
  { n: 3 as const, from: "Tulsa", to: "Coppell", fromHome: "jordan", toHome: "jake", start: 205, end: 462, via: "US-75 + US-69, over the Red River" },
];

export function roadTrip(totalMiles: number) {
  const total = Math.max(0, totalMiles);
  const lap = Math.floor(total / ROUTE_LENGTH) + 1;
  const into = total - (lap - 1) * ROUTE_LENGTH;
  let i = 0;
  while (i < ROUTE.length - 1 && ROUTE[i + 1].mi <= into) i++;
  const last = ROUTE[i];
  const next = i < ROUTE.length - 1 ? ROUTE[i + 1] : null;
  const seg = next ? (into - last.mi) / (next.mi - last.mi) : 1;
  const pos = next ? { lat: last.lat + (next.lat - last.lat) * seg, lon: last.lon + (next.lon - last.lon) * seg } : { lat: last.lat, lon: last.lon };
  const leg = LEGS.find((l) => into >= l.start && into < l.end) ?? LEGS[LEGS.length - 1];
  return { lap, into: round2(into), pct: into / ROUTE_LENGTH, last, next, toNext: next ? round2(next.mi - into) : 0, pos, passedIndex: i, leg };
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
