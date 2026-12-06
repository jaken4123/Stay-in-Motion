import { test } from "node:test";
import assert from "node:assert/strict";
import { chartPaths, gainLoss, nearestIndex, seriesStats, weeklyMiles } from "./streams";

test("series stats ignore gaps", () => {
  assert.deepEqual(seriesStats([100, null, 140, 120]), { min: 100, max: 140, avg: 120 });
  assert.equal(seriesStats([null, null]), null);
});

test("gain/loss ignores small jitter", () => {
  assert.deepEqual(gainLoss([100, 101, 100, 102, 110, 120, 118, 105, 104]), { gain: 20, loss: 15 });
  assert.deepEqual(gainLoss([null, 50, 50, 50]), { gain: 0, loss: 0 });
});

test("nearest index finds the closest distance", () => {
  const mi = [0, 0.5, 1, 1.5, 2];
  assert.equal(nearestIndex(mi, 0.7), 1);
  assert.equal(nearestIndex(mi, 0.8), 2);
  assert.equal(nearestIndex(mi, 9), 4);
  assert.equal(nearestIndex([], 1), -1);
});

test("chart paths stay inside the box and break at gaps", () => {
  const c = chartPaths([0, 1, 2, 3], [150, null, 160, 155], 100, 50)!;
  assert.ok(c.line.startsWith("M"));
  assert.equal((c.line.match(/M/g) ?? []).length, 2, "gap starts a new segment");
  for (const n of c.line.replace(/[ML]/g, " ").trim().split(/\s+/).map(Number)) assert.ok(n >= 0 && n <= 100);
  assert.equal(chartPaths([0, 1], [null, null], 100, 50), null);
});

test("inverted chart puts the smallest value on top", () => {
  const c = chartPaths([0, 1], [400, 600], 100, 50, { invert: true })!;
  assert.ok(c.Y(400) < c.Y(600));
});

test("weekly miles buckets by Monday weeks", () => {
  const w = weeklyMiles([{ date: "2026-12-01", miles: 3 }, { date: "2026-12-05", miles: 5.5 }, { date: "2026-11-24", miles: 4 }], "2026-12-05", 2);
  assert.deepEqual(w, [{ start: "2026-11-23", miles: 4 }, { start: "2026-11-30", miles: 8.5 }]);
});
