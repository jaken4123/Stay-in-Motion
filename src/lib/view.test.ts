// Verifies the four preview states display exact, traceable numbers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DemoBackend } from "./backend/demo";
import { home, recap, badgeTotals } from "./view";

test("empty state: real zeros, no fake stats", async () => {
  const be = new DemoBackend("empty");
  const h = home(await be.load(), be.today());
  assert.equal(h.teamMiles, 0);
  assert.equal(h.teamChange.kind, "none");
  assert.ok(h.runners.every((r) => r.progress.kind === "unset"));
  assert.equal(h.hasAnyRuns, false);
});

test("midweek close battle: exact totals", async () => {
  const be = new DemoBackend("midweek");
  const data = await be.load();
  const h = home(data, be.today());
  assert.equal(h.weekLabel, "Week 03");
  assert.equal(h.teamMiles, 32.4);
  assert.equal(h.teamGoal, 50);
  assert.ok(h.teamProgress.kind === "set" && h.teamProgress.remaining === 17.6);
  assert.ok(h.teamChange.kind === "pct" && h.teamChange.baseline === 28.3 && h.teamChange.delta === 4.1);
  const b = h.myBattle!;
  assert.equal(b.a.member.slug, "jake"); assert.equal(b.b.member.slug, "jordan");
  assert.equal(b.a.score, 78); assert.equal(b.b.score, 71);
  assert.equal(b.status, "in_progress"); assert.equal(b.marginPts, 7); assert.equal(b.daysLeft, 4);
  const other = h.battles.find((x) => x !== b)!;
  assert.equal(other.status, "no_result"); // Stephen has no goal
  assert.deepEqual(h.runners.map((r) => r.member.slug), ["jordan", "jake", "stephen", "chaz"]);
  assert.deepEqual(badgeTotals(data, "demo-jake"), { receivedSim: 3, receivedGso: 1, sentSim: 1, sentGso: 1 });
});

test("goal reached: true % over 100", async () => {
  const be = new DemoBackend("goal");
  const h = home(await be.load(), be.today());
  assert.equal(h.teamMiles, 50.9);
  assert.ok(h.teamProgress.kind === "set" && h.teamProgress.reached && h.teamProgress.barPct === 100);
  const jake = h.runners.find((r) => r.member.slug === "jake")!;
  assert.ok(jake.progress.kind === "set" && Math.round(jake.progress.pct * 10) / 10 === 114.7);
  assert.equal(h.myBattle!.a.score, 100);
  assert.equal(h.myBattle!.b.score, 96);
});

test("completed week: Monday recap shows final results", async () => {
  const be = new DemoBackend("complete");
  const data = await be.load();
  const r = recap(data, be.today())!;
  assert.equal(r.ws, "2026-11-30");
  assert.equal(r.teamMiles, 60.9);
  assert.ok(r.teamReached);
  assert.deepEqual(r.goalsCompleted.map((g) => g.member.slug), ["jake"]);
  const jj = r.battles.find((b) => b.a.member.slug === "jake")!;
  assert.equal(jj.status, "finished"); assert.equal(jj.leaderId, "demo-jake"); assert.equal(jj.marginPts, 4);
  const h = home(data, be.today());
  assert.equal(h.weekLabel, "Week 04");
  assert.equal(h.myBattle!.b.member.slug, "chaz"); // rotation moved on
});
