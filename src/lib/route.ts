// Pure helpers for Strava runs (no network, unit-tested).
/** A Strava run that already looks logged (same day, within 0.05 mi). */
export function looksLogged(r: { date: string; miles: number }, mine: { run_date: string; distance_mi: number }[]) {
  return mine.some((m) => m.run_date === r.date && Math.abs(m.distance_mi - r.miles) <= 0.05);
}

/** Decode a Google-encoded polyline (Strava's route summary) into [lat, lng] pairs. */
export function decodePolyline(str: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        if (i >= str.length) return out;
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d; else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

/** Fit route points into a w×h box (keeps shape; north up). Returns an SVG path. */
export function routePath(pts: [number, number][], w: number, h: number, pad = 4): string {
  if (pts.length < 2) return "";
  const lats = pts.map((p) => p[0]), lngs = pts.map((p) => p[1]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const x0 = Math.min(...lngs) * kx, x1 = Math.max(...lngs) * kx, y0 = Math.min(...lats), y1 = Math.max(...lats);
  const s = Math.min((w - 2 * pad) / Math.max(1e-9, x1 - x0), (h - 2 * pad) / Math.max(1e-9, y1 - y0));
  const ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
  return pts.map(([la, ln], k) => `${k ? "L" : "M"}${(ox + (ln * kx - x0) * s).toFixed(1)} ${(oy + (y1 - la) * s).toFixed(1)}`).join(" ");
}
