import { test } from "node:test";
import assert from "node:assert/strict";
import { LEGS, quilt, records, rhythm, roadTrip, ROUTE, ROUTE_LENGTH, shares } from "./insights.ts";
import type { Member, Run } from "./types.ts";

let n = 0;
const run = (member_id: string, run_date: string, distance_mi: number, duration_s = distance_mi * 540): Run => ({
  id: `r${++n}`, member_id, run_date, distance_mi, duration_s, notes: null, client_id: `c${n}`, created_at: `${run_date}T12:00:00Z`, updated_at: `${run_date}T12:00:00Z`,
});
const member = (id: string, slot: number): Member => ({ id, slug: id, display_name: id, short_name: id, initials: id.slice(0, 2), color: "#fff", rotation_slot: slot, is_admin: false, active: true });

test("quilt: weeks run Mon→Sun, splits miles by runner, marks future days", () => {
  const today = "2026-12-03"; // Thursday
  const q = quilt([run("a", "2026-12-01", 3), run("a", "2026-12-01", 2), run("b", "2026-12-01", 4), run("a", "2026-01-01", 9)], today, 4);
  assert.equal(q.weeks.length, 4);
  assert.equal(q.weeks[0][0].date, "2026-11-09");
  const last = q.weeks[3];
  assert.equal(last[0].date, "2026-11-30"); // Monday
  assert.deepEqual(last[1].byMember, { a: 5, b: 4 });
  assert.equal(last[1].total, 9);
  assert.ok(last[4].future && !last[3].future);
  assert.equal(q.maxMemberDay, 5, "runs outside the window are ignored");
});

test("crew route: home to home, legs, laps", () => {
  const start = roadTrip(0);
  assert.equal(start.last.name, "Fort Smith");
  assert.equal(start.last.home, "stephen");
  assert.equal(start.leg.n, 1);
  const gw = roadTrip(60);
  assert.equal(gw.last.name, "Fayetteville");
  assert.ok(gw.last.greenway, "Fayetteville is on the Greenway");
  const benton = roadTrip(90);
  assert.equal(benton.last.home, "chaz");
  assert.equal(benton.leg.n, 2);
  const tulsa = roadTrip(205);
  assert.equal(tulsa.last.name, "Tulsa");
  assert.equal(tulsa.leg.n, 3);
  assert.equal(tulsa.next?.name, "Okmulgee");
  assert.equal(roadTrip(ROUTE_LENGTH - 1).next?.home, "jake");
  const lap2 = roadTrip(ROUTE_LENGTH + 20);
  assert.equal(lap2.lap, 2);
  assert.equal(lap2.into, 20);
  // stops are in order, legs line up with the homes
  for (let i = 1; i < ROUTE.length; i++) assert.ok(ROUTE[i].mi > ROUTE[i - 1].mi, `${ROUTE[i].name} after ${ROUTE[i - 1].name}`);
  for (const l of LEGS) assert.ok(ROUTE.some((s) => s.mi === l.end && s.home === l.toHome), `leg ${l.n} ends at a home`);
});

test("shares add up to the crew total", () => {
  const ms = [member("a", 0), member("b", 1)];
  const s = shares([run("a", "2026-12-01", 3), run("b", "2026-12-01", 1)], ms);
  assert.equal(s[0].share, 0.75);
  assert.equal(s[1].miles, 1);
});

test("rhythm: weekday fractions per runner", () => {
  const r = rhythm([run("a", "2026-11-30", 3), run("a", "2026-12-06", 1), run("b", "2026-12-01", 5)], "a");
  assert.equal(r[0], 0.75); // Monday
  assert.equal(r[6], 0.25); // Sunday
  assert.equal(r[1], 0);
});

test("records: longest, fastest (≥1 mi), best week, gentle week streak", () => {
  const today = "2026-12-03";
  const rs = [
    run("a", "2026-11-16", 6, 3600),
    run("a", "2026-11-24", 3, 1500), // fastest pace 500 s/mi
    run("a", "2026-11-25", 4, 2400),
    run("a", "2026-11-26", 0.5, 120), // too short to count as fastest
    run("a", "2026-12-01", 2, 1200),
  ];
  const rec = records(rs, "a", today);
  assert.equal(rec.longest?.distance_mi, 6);
  assert.equal(rec.fastest?.paceS, 500);
  assert.deepEqual(rec.bestWeek, { weekStart: "2026-11-23", miles: 7.5 });
  assert.equal(rec.weekStreak, 3, "Nov 16, Nov 23, Nov 30 weeks");
  assert.equal(rec.longestWeekStreak, 3);
  assert.equal(rec.runs, 5);
  // A week you haven't run in yet doesn't break the streak
  const rec2 = records(rs.slice(0, 4), "a", today);
  assert.equal(rec2.weekStreak, 2);
  assert.equal(records([], "a", today).favoriteDay, null);
});
