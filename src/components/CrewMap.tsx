"use client";
import { useId } from "react";
import { LEGS, ROUTE, roadTrip, type Stop } from "@/lib/insights";
import type { Member } from "@/lib/types";

// ── Projection: equirectangular, scaled for ~35°N so miles look right ──
const LON0 = -97.6, LON1 = -93.25, LAT0 = 32.72, LAT1 = 36.66;
const KX = Math.cos((34.7 * Math.PI) / 180);
export const MAP_W = 340;
const S = MAP_W / ((LON1 - LON0) * KX);
export const MAP_H = Math.round((LAT1 - LAT0) * S);
const P = (lon: number, lat: number): [number, number] => [(lon - LON0) * KX * S, (LAT1 - lat) * S];
const line = (pts: [number, number][]) => pts.map(([lon, lat], i) => { const [x, y] = P(lon, lat); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(" ");
const shape = (pts: [number, number][]) => `${line(pts)} Z`;
const sp = (s: { lon: number; lat: number }) => P(s.lon, s.lat);

// ── Geography (simplified from real coordinates) ──
const BORDERS: [number, number][][] = [
  [[-94.485, 33.637], [-94.45, 34.6], [-94.43, 35.39], [-94.55, 35.95], [-94.618, 36.5], [-94.618, 36.62]], // OK | AR (+MO)
  [[-94.618, 36.5], [-93.85, 36.5]],                                                                      // AR | MO
  [[-94.043, 32.75], [-94.043, 33.55], [-94.485, 33.637]],                                                // TX | AR
  [[-94.043, 33.0], [-93.85, 33.0]],                                                                      // AR | LA
];
const RED_RIVER: [number, number][] = [[-94.485, 33.637], [-94.75, 33.66], [-95.0, 33.86], [-95.3, 33.88], [-95.55, 33.92], [-95.8, 33.86], [-96.1, 33.83], [-96.35, 33.7], [-96.55, 33.82], [-96.8, 33.86], [-96.95, 33.95], [-97.15, 33.75], [-97.25, 33.83]];
const ARKANSAS_RIVER: [number, number][] = [[-96.3, 36.25], [-95.99, 36.15], [-95.95, 36.0], [-95.7, 35.9], [-95.37, 35.78], [-95.2, 35.55], [-95.13, 35.51], [-94.85, 35.35], [-94.6, 35.38], [-94.43, 35.39], [-94.2, 35.45], [-93.85, 35.4]];
const LAKES: { name?: string; at?: [number, number]; pts: [number, number][] }[] = [
  { name: "Lake Texoma", at: [-96.95, 34.04], pts: [[-96.95, 33.9], [-96.8, 33.96], [-96.62, 33.89], [-96.55, 33.83], [-96.66, 33.8], [-96.83, 33.83]] },
  { name: "Lake Eufaula", at: [-95.95, 35.08], pts: [[-95.85, 35.3], [-95.65, 35.42], [-95.45, 35.35], [-95.35, 35.22], [-95.55, 35.17], [-95.75, 35.2]] },
  { name: "Grand Lake", at: [-95.18, 36.52], pts: [[-94.95, 36.62], [-94.84, 36.55], [-94.9, 36.46], [-95.05, 36.42], [-95.02, 36.55]] },
  { name: "Beaver Lake", at: [-93.9, 36.2], pts: [[-93.85, 36.45], [-93.95, 36.35], [-94.02, 36.28], [-93.98, 36.24], [-93.85, 36.3]] },
  { pts: [[-97.08, 33.15], [-96.98, 33.13], [-96.95, 33.05], [-97.03, 33.07]] }, // Lewisville Lake
  { pts: [[-94.95, 35.36], [-94.8, 35.4], [-94.7, 35.36], [-94.85, 35.32]] },     // Kerr Reservoir
];
const OZARKS: [number, number][] = [[-95.3, 36.62], [-93.85, 36.62], [-93.85, 35.55], [-94.4, 35.6], [-94.9, 35.85], [-95.3, 36.2]];
const MOUNTAINS: { name: string; at: [number, number]; lon: [number, number]; lat: [number, number] }[] = [
  { name: "BOSTON MTNS", at: [-93.98, 35.72], lon: [-94.65, -93.9], lat: [35.62, 35.92] },
  { name: "OUACHITA MTNS", at: [-94.75, 34.3], lon: [-95.4, -93.95], lat: [34.35, 34.85] },
];
const SHIELDS: { t: string; at: [number, number] }[] = [
  { t: "I-49", at: [-94.02, 35.55] }, { t: "412", at: [-94.88, 36.29] }, { t: "75", at: [-95.78, 35.55] },
  { t: "69", at: [-95.75, 34.62] }, { t: "75", at: [-96.48, 33.42] },
];

function hills(lon: [number, number], lat: [number, number]) {
  const out: string[] = [];
  for (let la = lat[0]; la <= lat[1]; la += 0.1) {
    for (let lo = lon[0] + ((Math.round(la * 10) % 2) * 0.06); lo <= lon[1]; lo += 0.12) {
      const [x, y] = P(lo, la);
      out.push(`M${(x - 3).toFixed(1)} ${(y + 1.5).toFixed(1)} l3 -3.5 l3 3.5`);
    }
  }
  return out.join(" ");
}

export type MapMember = Pick<Member, "slug" | "color" | "short_name">;

/** The crew route on a detailed regional map. `focusLeg` zooms in (for postcards). */
export function CrewMap({ totalMiles, members, focusLeg, drawClass, label = true }: {
  totalMiles: number; members: MapMember[]; focusLeg?: 1 | 2 | 3; drawClass?: string; label?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const t = roadTrip(totalMiles);
  const color = (slug?: string) => members.find((m) => m.slug === slug)?.color ?? "#F8FAFC";
  const name = (slug?: string) => (slug === "stephen" ? "Steve" : members.find((m) => m.slug === slug)?.short_name ?? "");

  // travelled path: every stop passed + the exact current position
  const travelled: [number, number][] = [...ROUTE.slice(0, t.passedIndex + 1).map((s) => [s.lon, s.lat] as [number, number]), [t.pos.lon, t.pos.lat]];
  const doneForLeg = (n: 1 | 2 | 3): [number, number][] => {
    const l = LEGS[n - 1];
    if (t.into <= l.start) return [];
    const pts: [number, number][] = ROUTE.filter((s) => s.mi >= l.start && s.mi <= Math.min(l.end, t.into)).map((s) => [s.lon, s.lat]);
    if (t.into < l.end) pts.push([t.pos.lon, t.pos.lat]);
    return pts;
  };
  const greenway = ROUTE.filter((s) => s.greenway).map((s) => [s.lon, s.lat] as [number, number]);

  // viewBox: whole map, or zoomed to one leg at ~16:10
  let vb = `0 0 ${MAP_W} ${MAP_H}`;
  if (focusLeg) {
    const l = LEGS[focusLeg - 1];
    const pts = ROUTE.filter((s) => s.mi >= l.start && s.mi <= l.end).map(sp);
    let x0 = Math.min(...pts.map((p) => p[0])) - 62, x1 = Math.max(...pts.map((p) => p[0])) + 62;
    let y0 = Math.min(...pts.map((p) => p[1])) - 24, y1 = Math.max(...pts.map((p) => p[1])) + 24;
    const want = 1.6;
    if ((x1 - x0) / (y1 - y0) < want) { const w = (y1 - y0) * want, cx = (x0 + x1) / 2; x0 = cx - w / 2; x1 = cx + w / 2; }
    else { const h = (x1 - x0) / want, cy = (y0 + y1) / 2; y0 = cy - h / 2; y1 = cy + h / 2; }
    vb = `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`;
  }
  const z = focusLeg ? 0.75 : 1; // label scale when zoomed in
  const [px, py] = P(t.pos.lon, t.pos.lat);
  const scale50 = (50 / 69) * S; // 50 miles in px (1° lat ≈ 69 mi)

  return (
    <svg viewBox={vb} className="w-full" role="img" preserveAspectRatio="xMidYMid slice"
      aria-label={`Crew route map: ${Math.round(t.into)} of ${ROUTE[ROUTE.length - 1].mi} miles, past ${t.last.name}${t.next ? `, next ${t.next.name}` : ""}.`}
      style={{ background: "radial-gradient(120% 80% at 70% 20%, #101826 0%, #0A0F18 70%)" }}>
      <defs>
        <pattern id={`${uid}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="#1B2433" strokeWidth="2" />
        </pattern>
        <filter id={`${uid}-glow`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
        {LEGS.map((l) => {
          const a = sp(ROUTE.find((s) => s.mi === l.start)!), b = sp(ROUTE.find((s) => s.mi === l.end)!);
          return (
            <linearGradient key={l.n} id={`${uid}-leg${l.n}`} gradientUnits="userSpaceOnUse" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}>
              <stop offset="0%" stopColor={color(l.fromHome)} /><stop offset="100%" stopColor={color(l.toHome)} />
            </linearGradient>
          );
        })}
        {ROUTE.filter((s) => s.home).map((s) => { const [x, y] = sp(s); return <clipPath key={s.home} id={`${uid}-c-${s.home}`}><circle cx={x} cy={y} r={11 * z} /></clipPath>; })}
      </defs>

      {/* graticule */}
      {[33, 34, 35, 36].map((la) => { const [, y] = P(LON0, la); return <g key={la}><line x1={0} x2={MAP_W} y1={y} y2={y} stroke="#141C29" strokeDasharray="2 4" /><text x={3} y={y - 2} fontSize={6 * z} fill="#2E3A4E">{la}°N</text></g>; })}
      {[-97, -96, -95, -94].map((lo) => { const [x] = P(lo, LAT1); return <g key={lo}><line x1={x} x2={x} y1={0} y2={MAP_H} stroke="#141C29" strokeDasharray="2 4" /><text x={x + 2} y={MAP_H - 3} fontSize={6 * z} fill="#2E3A4E">{-lo}°W</text></g>; })}

      {/* terrain */}
      <path d={shape(OZARKS)} fill={`url(#${uid}-hatch)`} opacity={0.9} />
      <text {...(() => { const [x, y] = P(-94.95, 36.42); return { x, y }; })()} fontSize={7 * z} letterSpacing={2} fill="#2F3B50" fontWeight={700}>OZARK PLATEAU</text>
      {MOUNTAINS.map((m) => (
        <g key={m.name}>
          <path d={hills(m.lon, m.lat)} fill="none" stroke="#2A3445" strokeWidth={0.8} />
          <text {...(() => { const [x, y] = P(...m.at); return { x, y }; })()} fontSize={6.5 * z} letterSpacing={1.5} fill="#3A4659" fontWeight={700} textAnchor="end">{m.name}</text>
        </g>
      ))}

      {/* water */}
      <path d={line(ARKANSAS_RIVER)} fill="none" stroke="#1D4E7A" strokeWidth={1.6} strokeLinecap="round" />
      <text {...(() => { const [x, y] = P(-95.28, 35.62); return { x, y }; })()} fontSize={6 * z} fill="#2B6496" fontStyle="italic" transform={`rotate(38 ${P(-95.28, 35.62).join(" ")})`}>Arkansas River</text>
      <path d={line(RED_RIVER)} fill="none" stroke="#7A3B2E" strokeWidth={1.6} strokeLinecap="round" />
      <text {...(() => { const [x, y] = P(-95.55, 33.8); return { x, y }; })()} fontSize={6 * z} fill="#9A4E3C" fontStyle="italic">Red River</text>
      {LAKES.map((l, i) => (
        <g key={i}>
          <path d={shape(l.pts)} fill="#163B5E" stroke="#21557F" strokeWidth={0.6} />
          {l.name && l.at && <text {...(() => { const [x, y] = P(...l.at!); return { x, y }; })()} fontSize={5.5 * z} fill="#2E6A9E" fontStyle="italic">{l.name}</text>}
        </g>
      ))}

      {/* states */}
      {BORDERS.map((b, i) => <path key={i} d={line(b)} fill="none" stroke="#3A4659" strokeWidth={0.9} strokeDasharray="5 3 1 3" />)}
      {[["OKLAHOMA", -96.35, 35.05], ["ARKANSAS", -94.3, 34.98], ["TEXAS", -95.6, 33.15], ["MO", -94.2, 36.57], ["LA", -93.95, 32.85]].map(([n, lo, la]) => {
        const [x, y] = P(lo as number, la as number);
        return <text key={n as string} x={x} y={y} fontSize={(n === "MO" || n === "LA" ? 8 : 13) * z} letterSpacing={n === "MO" || n === "LA" ? 2 : 5} fill="#1E2838" fontWeight={800} textAnchor="middle">{n as string}</text>;
      })}

      {/* the route: casing, upcoming dashes, travelled legs in the hosts' colors */}
      <path d={line(ROUTE.map((s) => [s.lon, s.lat]))} fill="none" stroke="#05080D" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
      <path d={line(ROUTE.map((s) => [s.lon, s.lat]))} fill="none" stroke="#3B4659" strokeWidth={2} strokeDasharray="1 4" strokeLinecap="round" />
      {LEGS.map((l) => {
        const pts = doneForLeg(l.n);
        if (pts.length < 2) return null;
        return (
          <g key={l.n}>
            <path d={line(pts)} fill="none" stroke={`url(#${uid}-leg${l.n})`} strokeWidth={7} opacity={0.35} filter={`url(#${uid}-glow)`} />
            <path d={line(pts)} className={drawClass} pathLength={drawClass ? 1 : undefined} fill="none" stroke={`url(#${uid}-leg${l.n})`} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        );
      })}
      {/* Razorback Greenway overlay */}
      <path d={line(greenway)} fill="none" stroke="#22C55E" strokeWidth={1.3} strokeDasharray="2.5 2" strokeLinecap="round" />


      {/* highway shields */}
      {SHIELDS.map((h, i) => {
        const [x, y] = P(...h.at);
        const w = (h.t.length * 4.2 + 6) * z;
        const interstate = h.t.startsWith("I-");
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect x={-w / 2} y={-5 * z} width={w} height={10 * z} rx={interstate ? 2.5 : 1.5} fill={interstate ? "#1E3A8A" : "#F8FAFC"} stroke={interstate ? "#B91C1C" : "#0A0F18"} strokeWidth={0.8} />
            <text y={2.6 * z} fontSize={6.5 * z} fontWeight={800} textAnchor="middle" fill={interstate ? "#F8FAFC" : "#0A0F18"}>{h.t}</text>
          </g>
        );
      })}

      {/* stops */}
      {ROUTE.map((s: Stop, i) => {
        const [x, y] = sp(s);
        const passed = i <= t.passedIndex;
        if (s.home) return null;
        return (
          <g key={s.name}>
            <circle cx={x} cy={y} r={(s.label ? 2.6 : 1.8) * z} fill={passed ? "#F8FAFC" : "#0A0F18"} stroke={passed ? "#F8FAFC" : "#56627A"} strokeWidth={0.9} />
            {label && s.label && !(s.greenway && !focusLeg) && (
              <text x={s.name === "Bobby Hopper Tunnel" ? x - 5 * z : x + 5 * z} y={y + (s.name === "Oklahoma line" ? 10 : 2.4) * z} textAnchor={s.name === "Bobby Hopper Tunnel" ? "end" : "start"} fontSize={7 * z} fill={passed ? "#CBD5E1" : "#7B8698"} fontWeight={600}
                stroke="#0A0F18" strokeWidth={2.4 * z} paintOrder="stroke" strokeLinejoin="round">{s.name}</text>
            )}
          </g>
        );
      })}

      {/* homes: each runner's face at their place */}
      {ROUTE.filter((s) => s.home).map((s) => {
        const [x, y] = sp(s);
        const c = color(s.home);
        const above = s.home === "chaz";
        return (
          <g key={s.home}>
            <circle cx={x} cy={y} r={17 * z} fill={c} opacity={0.18} filter={`url(#${uid}-glow)`} />
            <circle cx={x} cy={y} r={12.6 * z} fill="#0A0F18" stroke={c} strokeWidth={2.2} />
            <image href={`/avatars/${s.home}.webp`} x={x - 11 * z} y={y - 11 * z} width={22 * z} height={22 * z} clipPath={`url(#${uid}-c-${s.home})`} preserveAspectRatio="xMidYMid slice" />
            <text x={above ? x - 4 * z : x} y={above ? y - 16 * z : y + 22 * z} textAnchor={above ? "end" : "middle"} fontSize={7.5 * z} fontWeight={800} letterSpacing={0.8}
              fill={c} stroke="#0A0F18" strokeWidth={2.6 * z} paintOrder="stroke">{name(s.home).toUpperCase()}&apos;S · {s.name.toUpperCase()}</text>
          </g>
        );
      })}

      {/* the crew, right now */}
      <g>
        <circle cx={px} cy={py} r={16 * z} fill="#F8FAFC" opacity={0.12} />
        <circle cx={px} cy={py} r={9 * z} fill="#F8FAFC" opacity={0.22} />
        <circle cx={px} cy={py} r={5 * z} fill="#F8FAFC" stroke="#0A0F18" strokeWidth={1.6} />
        <g transform={`translate(${px} ${py - 16 * z})`}>
          <rect x={-17 * z} y={-7.5 * z} width={34 * z} height={11 * z} rx={5.5 * z} fill="#F8FAFC" />
          <text y={0.8 * z} fontSize={6.5 * z} fontWeight={800} textAnchor="middle" fill="#0A0F18" letterSpacing={0.8}>CREW</text>
        </g>
      </g>

      {/* Razorback Greenway inset (full map only) */}
      {!focusLeg && (() => {
        const gwStops = ROUTE.filter((s) => s.greenway);
        const g0 = gwStops[0].mi;
        const IW = 118, IH = 150, IX = MAP_W - IW - 8, IY = MAP_H - IH - 30;
        const lo0 = -94.36, lo1 = -94.02, la0 = 35.99, la1 = 36.43;
        const s2 = Math.min((IW - 16) / ((lo1 - lo0) * KX), (IH - 30) / (la1 - la0));
        const Q = (lon: number, lat: number): [number, number] => [IX + 8 + (lon - lo0) * KX * s2, IY + 22 + (la1 - lat) * s2];
        const qline = (pts: { lon: number; lat: number }[]) => pts.map((p, i) => { const [x, y] = Q(p.lon, p.lat); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(" ");
        const doneGw = gwStops.filter((s) => s.mi <= t.into);
        const onGw = t.into > g0 && t.into < gwStops[gwStops.length - 1].mi;
        const trail = [...doneGw, ...(onGw ? [{ lon: t.pos.lon, lat: t.pos.lat }] : [])];
        // box around the corridor on the big map + leader line to the inset
        const [bx0, by0] = P(-94.3, 36.45), [bx1, by1] = P(-94.05, 35.98);
        return (
          <g>
            <rect x={bx0} y={by0} width={bx1 - bx0} height={by1 - by0} fill="none" stroke="#22C55E" strokeWidth={0.8} strokeDasharray="2 2" rx={3} />
            <path d={`M${bx1} ${by1} L${IX + IW / 2} ${IY}`} stroke="#22C55E" strokeWidth={0.6} strokeDasharray="2 3" opacity={0.7} />
            <rect x={IX} y={IY} width={IW} height={IH} rx={8} fill="#0B1220" stroke="#1F7A44" strokeWidth={1} />
            <text x={IX + IW / 2} y={IY + 11} textAnchor="middle" fontSize={6.4} fontWeight={800} letterSpacing={1} fill="#4ADE80">RAZORBACK GREENWAY</text>
            <text x={IX + IW / 2} y={IY + 18.5} textAnchor="middle" fontSize={5} fill="#3F8F60">Fayetteville → Bentonville</text>
            <path d={qline(gwStops)} fill="none" stroke="#14532D" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
            <path d={qline(gwStops)} fill="none" stroke="#22C55E" strokeWidth={1.4} strokeDasharray="2.5 2" strokeLinecap="round" />
            {trail.length > 1 && <path d={qline(trail)} fill="none" stroke={`url(#${uid}-leg1)`} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />}
            {gwStops.map((s, i) => {
              const [x, y] = Q(s.lon, s.lat);
              const passed = s.mi <= t.into;
              const left = i % 2 === 1;
              const dy = i === 0 ? 7 : 0;
              return (
                <g key={s.name}>
                  <circle cx={x} cy={y} r={s.home ? 3.4 : 2.4} fill={passed ? "#F8FAFC" : "#0B1220"} stroke={s.home ? color(s.home) : passed ? "#F8FAFC" : "#4ADE80"} strokeWidth={s.home ? 1.6 : 0.9} />
                  <text x={left ? x - 5 : x + 5} y={y + 2 + dy} textAnchor={left ? "end" : "start"} fontSize={5.6} fontWeight={600} fill={passed ? "#E2E8F0" : "#8B93A1"}
                    stroke="#0B1220" strokeWidth={2} paintOrder="stroke">{s.name === "Greenway Mile 0" ? "Kessler Mtn" : s.name}</text>
                  <text x={left ? x - 5 : x + 5} y={y + 8 + dy} textAnchor={left ? "end" : "start"} fontSize={4.6} fill="#3F8F60">mi {s.mi - g0}</text>
                </g>
              );
            })}
            {onGw && (() => { const [x, y] = Q(t.pos.lon, t.pos.lat); return <g><circle cx={x} cy={y} r={6} fill="#F8FAFC" opacity={0.2} /><circle cx={x} cy={y} r={3} fill="#F8FAFC" stroke="#0A0F18" strokeWidth={1} /></g>; })()}
          </g>
        );
      })()}

      {/* compass + scale (full map only) */}
      {!focusLeg && (
        <g>
          <g transform={`translate(22 30)`}>
            <circle r={13} fill="#0A0F18" stroke="#2A3445" />
            <path d="M0 -10 L3.5 0 L0 -2.5 L-3.5 0 Z" fill="#F8FAFC" />
            <path d="M0 10 L3.5 0 L0 2.5 L-3.5 0 Z" fill="#3A4659" />
            <text y={-15} fontSize={7} fontWeight={800} textAnchor="middle" fill="#8B93A1">N</text>
          </g>
          <g transform={`translate(44 34)`}>
            <rect width={scale50} height={3} fill="#F8FAFC" opacity={0.8} />
            <rect x={scale50 / 2} width={scale50 / 2} height={3} fill="#3A4659" />
            <text y={-3} fontSize={6.5} fill="#8B93A1">0</text>
            <text x={scale50} y={-3} fontSize={6.5} fill="#8B93A1" textAnchor="end">50 mi</text>
          </g>
        </g>
      )}
    </svg>
  );
}
