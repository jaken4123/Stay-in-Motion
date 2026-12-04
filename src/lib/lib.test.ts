import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays, weekStart, weekdayIndex, zonedMidnight, todayInClub, monthStart, monthEnd, isISODate, addMonths,
} from "./dates";
import {
  sumMiles, dailySeries, cumulative, weekToDateChange, monthToDateChange, goalProgress, lockedGoal,
  change, leaderboard, teamGoalFor,
} from "./stats";
import { ROTATION, pairingsForWeek, computeBattle, battlesForWeek, clubWeekNumber, battleHeadline } from "./battles";
import type { Member, PersonalGoal, Run } from "./types";

const M = (slug: string, slot: number, active = true): Member => ({
  id: slug, slug, display_name: slug, short_name: slug[0].toUpperCase() + slug.slice(1),
  initials: slug.slice(0, 2).toUpperCase(), color: "#fff", rotation_slot: slot, is_admin: slot === 0, active,
});
const jake = M("jake", 0), chaz = M("chaz", 1), stephen = M("stephen", 2), jordan = M("jordan", 3);
const members = [jake, chaz, stephen, jordan];
let n = 0;
const R = (member: string, date: string, mi: number): Run => ({
  id: `r${++n}`, member_id: member, run_date: date, distance_mi: mi, duration_s: Math.round(mi * 540),
  notes: null, client_id: `c${n}`, created_at: "", updated_at: "",
});
const G = (member: string, mi: number, setAt: string): PersonalGoal => ({ id: ++n, member_id: member, weekly_goal_mi: mi, set_at: setAt });

test("calendar basics", () => {
  assert.equal(weekdayIndex("2026-12-07"), 0); // Monday
  assert.equal(weekdayIndex("2026-12-06"), 6); // Sunday
  assert.equal(weekStart("2026-12-06"), "2026-11-30");
  assert.equal(weekStart("2026-12-07"), "2026-12-07");
  assert.equal(weekStart("2027-01-01"), "2026-12-28"); // across a year
  assert.equal(monthStart("2026-02-14"), "2026-02-01");
  assert.equal(monthEnd("2028-02-03"), "2028-02-29"); // leap year
  assert.equal(addMonths("2026-01-31", 1), "2026-02-01");
  assert.ok(isISODate("2026-02-28") && !isISODate("2026-02-30") && !isISODate("12/4/2026"));
});

test("Chicago midnight across DST", () => {
  assert.equal(zonedMidnight("2026-12-07").toISOString(), "2026-12-07T06:00:00.000Z"); // CST
  assert.equal(zonedMidnight("2026-03-09").toISOString(), "2026-03-09T05:00:00.000Z"); // CDT
  assert.equal(zonedMidnight("2026-11-02").toISOString(), "2026-11-02T06:00:00.000Z"); // day after fall back
  assert.equal(zonedMidnight("2026-03-08").toISOString(), "2026-03-08T06:00:00.000Z"); // spring-forward day itself
});

test("today uses America/Chicago, not UTC", () => {
  // 2026-12-05 03:30Z is still Friday Dec 4, 9:30pm in Chicago
  assert.equal(todayInClub(new Date("2026-12-05T03:30:00Z")), "2026-12-04");
  assert.equal(todayInClub(new Date("2026-12-05T06:00:00Z")), "2026-12-05");
});

test("Sunday/Monday and month boundaries", () => {
  const runs = [R("jake", "2026-11-29", 3), R("jake", "2026-11-30", 4.2), R("chaz", "2026-12-01", 1.15),
    R("jake", "2026-12-06", 5), R("chaz", "2026-12-07", 2)];
  // week Mon Nov 30 – Sun Dec 6 spans two months
  assert.equal(sumMiles(runs, "2026-11-30", "2026-12-06"), 10.35);
  assert.equal(sumMiles(runs, "2026-12-07", "2026-12-13"), 2);
  assert.equal(sumMiles(runs, "2026-11-01", "2026-11-30"), 7.2);
  assert.equal(sumMiles(runs, "2026-12-01", "2026-12-31"), 8.15);
  assert.equal(sumMiles(runs, "2026-11-30", "2026-12-06", new Set(["chaz"])), 1.15);
});

test("floating point never drifts", () => {
  const runs = Array.from({ length: 10 }, () => R("jake", "2026-12-01", 0.1));
  assert.equal(sumMiles(runs, "2026-12-01", "2026-12-01"), 1);
});

test("daily series includes zero days; cumulative stops at today", () => {
  const runs = [R("jake", "2026-12-01", 3), R("chaz", "2026-12-03", 2)];
  const s = dailySeries(runs, "2026-11-30", 7);
  assert.deepEqual(s.map((p) => p.miles), [0, 3, 0, 2, 0, 0, 0]);
  const c = cumulative(s, "2026-12-03");
  assert.deepEqual(c.map((p) => p.total), [0, 3, 3, 5, null, null, null]);
});

test("week-to-date compares the same elapsed days only", () => {
  const runs = [
    R("jake", "2026-11-23", 5), R("jake", "2026-11-26", 3), // last Mon, Thu
    R("jake", "2026-11-28", 20), // last Sat — must NOT count vs a Thursday
    R("jake", "2026-11-30", 6), R("jake", "2026-12-03", 4),
  ];
  const c = weekToDateChange(runs, "2026-12-03");
  assert.equal(c.kind, "pct");
  if (c.kind === "pct") { assert.equal(c.baseline, 8); assert.equal(c.current, 10); assert.equal(c.pct, 25); }
});

test("zero baseline never divides", () => {
  assert.equal(change(5, 0).kind, "new");
  assert.equal(change(0, 0).kind, "none");
  const c = weekToDateChange([R("jake", "2026-12-01", 2)], "2026-12-02");
  assert.equal(c.kind, "new");
});

test("month-to-date clamps to shorter previous month", () => {
  const runs = [R("jake", "2026-02-28", 4), R("jake", "2026-03-31", 5), R("jake", "2026-02-27", 1)];
  const c = monthToDateChange(runs, "2026-03-31");
  assert.equal(c.kind, "pct");
  if (c.kind === "pct") assert.equal(c.baseline, 5);
});

test("goal progress: true % over 100, bar capped, unset is not 0%", () => {
  const over = goalProgress(60, 50);
  assert.ok(over.kind === "set" && over.pct === 120 && over.barPct === 100 && over.remaining === 0 && over.reached);
  assert.equal(goalProgress(10, null).kind, "unset");
  assert.equal(goalProgress(10, 0).kind, "unset");
  const part = goalProgress(32.4, 50);
  assert.ok(part.kind === "set" && Math.abs(part.pct - 64.8) < 1e-9 && part.remaining === 17.6);
});

test("team goal falls back to default 50", () => {
  assert.equal(teamGoalFor("2026-12-07", [], 50), 50);
  assert.equal(teamGoalFor("2026-12-07", [{ week_start: "2026-12-07", goal_mi: 60 }], 50), 60);
});

test("goal locks at Monday 00:00 Chicago", () => {
  const goals = [
    G("jake", 15, "2026-12-07T05:59:59Z"), // Sun 11:59:59pm CST → counts for week of Dec 7
    G("jake", 99, "2026-12-07T06:00:00Z"), // Mon 00:00 CST → too late, next week
  ];
  assert.equal(lockedGoal(goals, "jake", "2026-12-07"), 15);
  assert.equal(lockedGoal(goals, "jake", "2026-12-14"), 99);
  assert.equal(lockedGoal(goals, "jake", "2026-11-30"), null);
});

test("rotation covers every pairing once per three weeks, then repeats", () => {
  const seen = new Set<string>();
  for (const wk of ROTATION) for (const [a, b] of wk) seen.add([a, b].sort().join("-"));
  assert.equal(seen.size, 6);
  const season = "2026-12-07";
  assert.deepEqual(pairingsForWeek(season, "2026-12-07"), [[0, 1], [2, 3]]);
  assert.deepEqual(pairingsForWeek(season, "2026-12-14"), [[0, 2], [1, 3]]);
  assert.deepEqual(pairingsForWeek(season, "2026-12-21"), [[0, 3], [1, 2]]);
  assert.deepEqual(pairingsForWeek(season, "2026-12-28"), [[0, 1], [2, 3]]);
  assert.deepEqual(pairingsForWeek(season, "2026-11-30"), []);
  assert.equal(clubWeekNumber(season, "2026-12-21"), 3);
});

const season = "2026-12-07";
const ws = "2026-12-07";
const goalsBefore = [G("jake", 20, "2026-12-01T12:00:00Z"), G("chaz", 10, "2026-12-01T12:00:00Z"),
  G("stephen", 30, "2026-12-01T12:00:00Z")];

test("battle: score is goal %, capped at 100, both at goal tie", () => {
  const runs = [R("jake", "2026-12-08", 25), R("chaz", "2026-12-09", 12)];
  const bt = computeBattle(jake, chaz, ws, season, runs, goalsBefore, "2026-12-14"); // after week
  assert.equal(bt.a.score, 100); assert.equal(bt.b.score, 100);
  assert.equal(bt.a.pct, 125); assert.equal(bt.b.pct, 120); // true % shown outside the score
  assert.equal(bt.status, "tied");
  assert.equal(battleHeadline(bt), "Tied — both scores equal");
});

test("battle: in progress lead, margin, days left, remaining", () => {
  const runs = [R("jake", "2026-12-07", 10), R("chaz", "2026-12-08", 3)];
  const bt = computeBattle(jake, chaz, ws, season, runs, goalsBefore, "2026-12-10"); // Thursday
  assert.equal(bt.status, "in_progress");
  assert.equal(bt.a.score, 50); assert.equal(bt.b.score, 30);
  assert.equal(bt.leaderId, "jake"); assert.equal(bt.marginPts, 20);
  assert.equal(bt.daysLeft, 4); // Thu, Fri, Sat, Sun
  assert.equal(bt.a.remaining, 10); assert.equal(bt.b.remaining, 7);
  assert.deepEqual(bt.a.cumulative, [10, 10, 10, 10, null, null, null]);
  assert.equal(battleHeadline(bt), "Jake leads by 20 pts");
});

test("battle: no goal → no result, never a fake %", () => {
  const runs = [R("jordan", "2026-12-08", 50)];
  const bt = computeBattle(stephen, jordan, ws, season, runs, goalsBefore, "2026-12-14");
  assert.equal(bt.status, "no_result"); assert.equal(bt.b.pct, null); assert.equal(bt.b.score, null);
  assert.equal(bt.leaderId, null);
});

test("battle: goal changed mid-week does not affect scoring", () => {
  const goals = [...goalsBefore, G("chaz", 1, "2026-12-09T15:00:00Z")];
  const runs = [R("chaz", "2026-12-08", 3)];
  const bt = computeBattle(jake, chaz, ws, season, runs, goals, "2026-12-14");
  assert.equal(bt.b.goal, 10); assert.equal(bt.b.score, 30);
});

test("battle: not started, finished winner, and corrected run recomputes", () => {
  assert.equal(computeBattle(jake, chaz, ws, season, [], goalsBefore, "2026-12-05").status, "not_started");
  const run = R("chaz", "2026-12-08", 9);
  const before = computeBattle(jake, chaz, ws, season, [R("jake", "2026-12-08", 10), run], goalsBefore, "2026-12-14");
  assert.equal(before.status, "finished"); assert.equal(before.leaderId, "chaz"); // 90 vs 50
  const corrected = { ...run, distance_mi: 4 };
  const after = computeBattle(jake, chaz, ws, season, [R("jake", "2026-12-08", 10), corrected], goalsBefore, "2026-12-14");
  assert.equal(after.leaderId, "jake"); assert.equal(after.marginPts, 10);
});

test("runs outside the week don't leak into a battle", () => {
  const runs = [R("jake", "2026-12-06", 40), R("jake", "2026-12-14", 40), R("jake", "2026-12-13", 2)];
  const bt = computeBattle(jake, chaz, ws, season, runs, goalsBefore, "2026-12-20");
  assert.equal(bt.a.miles, 2);
});

test("battlesForWeek yields two matchups", () => {
  assert.equal(battlesForWeek(members, ws, season, [], goalsBefore, "2026-12-08").length, 2);
});

test("leaderboard ties share rank", () => {
  const runs = [R("jake", "2026-12-08", 5), R("chaz", "2026-12-08", 5), R("stephen", "2026-12-08", 2)];
  const lb = leaderboard(runs, ["jake", "chaz", "stephen", "jordan"], ws, addDays(ws, 6));
  assert.deepEqual(lb.map((r) => r.rank), [1, 1, 3, 4]);
});

test("same point last week respects time of day", () => {
  const run = (date: string, mi: number, created: string): Run => ({ ...R("jake", date, mi), created_at: created });
  const runs = [run("2026-11-30", 5, "2026-11-30T23:00:00Z")]; // last Mon, logged 5pm CT
  const morning = new Date("2026-12-07T15:00:00Z"); // this Mon 9am CT
  const evening = new Date("2026-12-08T01:00:00Z"); // this Mon 7pm CT
  assert.equal(weekToDateChange(runs, "2026-12-07", null, morning).kind, "none");
  const c = weekToDateChange(runs, "2026-12-07", null, evening);
  assert.ok(c.kind === "pct" && c.baseline === 5);
});
