// Pure helpers for Strava activity streams (no network, unit-tested).

export type Streams = {
  mi: number[];                 // distance along the activity, miles (x axis)
  hr?: (number | null)[];       // heart rate, bpm
  ft?: (number | null)[];       // elevation, feet
  pace?: (number | null)[];     // seconds per mile (runs/walks); null when stopped
  mph?: (number | null)[];      // speed (rides)
  cad?: (number | null)[];      // cadence (spm for runs, rpm for rides)
  watts?: (number | null)[];
  tempF?: (number | null)[];
  grade?: (number | null)[];    // percent
};
export type Zone = { n: number; min: number; max: number; seconds: number };

export type SeriesKey = Exclude<keyof Streams, "mi">;

/** Basic stats for a series (ignores gaps). */
export function seriesStats(v: (number | null)[]) {
  const xs = v.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (!xs.length) return null;
  const min = Math.min(...xs), max = Math.max(...xs);
  return { min, max, avg: xs.reduce((a, b) => a + b, 0) / xs.length };
}

/** Total climb and descent from an elevation series, ignoring jitter under `noise` feet. */
export function gainLoss(ft: (number | null)[], noise = 3) {
  let gain = 0, loss = 0, ref: number | null = null;
  for (const v of ft) {
    if (v == null) continue;
    if (ref == null) { ref = v; continue; }
    const d = v - ref;
    if (d >= noise) { gain += d; ref = v; } else if (d <= -noise) { loss -= d; ref = v; }
  }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}

/** Index of the sample closest to a distance. */
export function nearestIndex(mi: number[], at: number) {
  if (!mi.length) return -1;
  let lo = 0, hi = mi.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (mi[mid] < at) lo = mid + 1; else hi = mid;
  }
  return lo > 0 && Math.abs(mi[lo - 1] - at) <= Math.abs(mi[lo] - at) ? lo - 1 : lo;
}

/**
 * SVG area + line paths for a series plotted against distance.
 * `invert` puts small values at the top (pace: faster is higher).
 */
export function chartPaths(mi: number[], v: (number | null)[], w: number, h: number, opts: { invert?: boolean; pad?: number } = {}) {
  const pad = opts.pad ?? 4;
  const st = seriesStats(v);
  const x1 = mi.length ? mi[mi.length - 1] : 0;
  if (!st || x1 <= 0) return null;
  const span = st.max - st.min || 1;
  const lo = st.min - span * 0.08, hi = st.max + span * 0.08;
  const X = (m: number) => pad + (m / x1) * (w - 2 * pad);
  const Y = (y: number) => {
    const t = (y - lo) / (hi - lo);
    return pad + (opts.invert ? t : 1 - t) * (h - 2 * pad);
  };
  let line = "", area = "", open = false, startX = 0, lastX = 0;
  for (let i = 0; i < mi.length; i++) {
    const y = v[i];
    if (y == null || !Number.isFinite(y)) {
      if (open) { area += `L${lastX.toFixed(1)} ${h - pad} L${startX.toFixed(1)} ${h - pad} Z `; open = false; }
      continue;
    }
    const px = X(mi[i]), py = Y(y);
    if (!open) { line += `M${px.toFixed(1)} ${py.toFixed(1)} `; area += `M${px.toFixed(1)} ${py.toFixed(1)} `; startX = px; open = true; }
    else { line += `L${px.toFixed(1)} ${py.toFixed(1)} `; area += `L${px.toFixed(1)} ${py.toFixed(1)} `; }
    lastX = px;
  }
  if (open) area += `L${lastX.toFixed(1)} ${h - pad} L${startX.toFixed(1)} ${h - pad} Z`;
  return { line: line.trim(), area: area.trim(), stats: st, X, Y };
}

/** Miles per ISO week (Mon-start) for the last `weeks` weeks ending at `today`. */
export function weeklyMiles(acts: { date: string; miles: number }[], today: string, weeks = 8) {
  const t = new Date(today + "T12:00:00Z");
  const dow = (t.getUTCDay() + 6) % 7;
  const monday = new Date(t.getTime() - dow * 86400000);
  const out: { start: string; miles: number }[] = [];
  for (let k = weeks - 1; k >= 0; k--) {
    const s = new Date(monday.getTime() - k * 7 * 86400000);
    const e = new Date(s.getTime() + 7 * 86400000);
    const sIso = s.toISOString().slice(0, 10), eIso = e.toISOString().slice(0, 10);
    out.push({ start: sIso, miles: Math.round(acts.filter((a) => a.date >= sIso && a.date < eIso).reduce((x, a) => x + a.miles, 0) * 10) / 10 });
  }
  return out;
}
