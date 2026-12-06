import { test } from "node:test";
import assert from "node:assert/strict";
import { decodePolyline, looksLogged, routePath } from "./route";

test("decodes Google's reference polyline", () => {
  const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.deepEqual(pts, [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

test("route path fits the box and starts with M", () => {
  const d = routePath([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]], 100, 60);
  assert.ok(d.startsWith("M"));
  for (const n of d.replace(/[ML]/g, " ").trim().split(/\s+/).map(Number)) assert.ok(n >= 0 && n <= 100);
});

test("empty or single-point routes give no path", () => {
  assert.equal(routePath([], 10, 10), "");
  assert.equal(routePath([[1, 1]], 10, 10), "");
  assert.deepEqual(decodePolyline(""), []);
});

test("looksLogged matches same day within 0.05 mi", () => {
  const r = { id: 1, name: "x", date: "2026-12-05", miles: 3.1, seconds: 1500 };
  assert.equal(looksLogged(r, [{ run_date: "2026-12-05", distance_mi: 3.12 }]), true);
  assert.equal(looksLogged(r, [{ run_date: "2026-12-04", distance_mi: 3.1 }]), false);
  assert.equal(looksLogged(r, [{ run_date: "2026-12-05", distance_mi: 3.3 }]), false);
});
