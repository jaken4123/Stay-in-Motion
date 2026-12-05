"use client";
import { useEffect, useMemo, useState } from "react";
import { roadTrip, ROUTE_66 } from "@/lib/insights";
import type { ClubData } from "@/lib/types";

const KEY = (meId: string) => `sim-trip-seen:${meId}`;
const read = (k: string): number | null => {
  try { const v = localStorage.getItem(k); return v == null ? null : Number(v); } catch { return null; }
};
const write = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* private mode: just skip */ } };

/** One-time "postcard" when the crew's combined miles reach a new Route 66 city. */
export function TripMilestone({ data }: { data: ClubData }) {
  const total = useMemo(() => data.runs.reduce((a, r) => a + r.distance_mi, 0), [data.runs]);
  const t = roadTrip(total);
  const progress = (t.lap - 1) * ROUTE_66.length + t.passedIndex;
  const [show, setShow] = useState(false);

  useEffect(() => {
    const k = KEY(data.meId);
    const seen = read(k);
    if (seen == null) { write(k, progress); return; } // first visit: start counting from here, no surprise popup
    if (progress > seen) setShow(true);
  }, [progress, data.meId]);

  if (!show) return null;
  const close = () => { write(KEY(data.meId), progress); setShow(false); };
  const stop = t.last;
  const crew = [...data.members].sort((a, b) => a.rotation_slot - b.rotation_slot);

  // mini map: route up to this stop
  const W = 280, H = 120, P = 10;
  const X = (x: number) => P + x * (W - 2 * P), Y = (y: number) => P + (y - 0.1) * (H - 2 * P) * 1.25;
  const pts = (n: number) => ROUTE_66.slice(0, n + 1).map((s) => `${X(s.x).toFixed(1)},${Y(s.y).toFixed(1)}`).join(" ");
  const confetti = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return { dx: Math.cos(a) * (60 + (i % 3) * 22), dy: Math.sin(a) * (44 + (i % 4) * 14), c: crew[i % crew.length]?.color ?? "#F8FAFC", d: (i % 5) * 30 };
  });

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 px-6" role="dialog" aria-modal="true" aria-label={`Milestone: the crew reached ${stop.name}`} onClick={close}>
      <style>{`
        @keyframes tm-in{from{opacity:0;transform:translateY(16px) scale(.94) rotate(-1.5deg)}to{opacity:1;transform:none}}
        @keyframes tm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
        @keyframes tm-pin{0%,70%{transform:scale(0)}85%{transform:scale(1.4)}100%{transform:scale(1)}}
        @keyframes tm-burst{0%{opacity:0;transform:translate(0,0) scale(.4)}15%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1)}}
        @keyframes tm-word{0%,45%{opacity:0;letter-spacing:.4em}100%{opacity:1;letter-spacing:.04em}}
        .tm-card{animation:tm-in 520ms cubic-bezier(.2,1.2,.4,1) both}
        .tm-route{stroke-dasharray:1;animation:tm-draw 1.4s ease-out 250ms both}
        .tm-pin{transform-box:fill-box;transform-origin:center;animation:tm-pin 1.7s ease-out both}
        .tm-dot{animation:tm-burst 1.1s ease-out 1.45s both}
        .tm-city{animation:tm-word 1.6s ease-out both}
        @media (prefers-reduced-motion: reduce){.tm-card,.tm-route,.tm-pin,.tm-dot,.tm-city{animation:none}.tm-dot{display:none}}
      `}</style>
      <div className="tm-card relative w-full max-w-[340px] overflow-hidden rounded-[20px] border border-line-2 bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${crew.map((m) => m.color).join(", ")})` }} />
        <div className="flex flex-col gap-3 px-5 pb-5 pt-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[.2em] text-muted">
            <span>Route 66 · Mile {stop.mi.toLocaleString()}</span>
            <span>{t.lap > 1 ? `Lap ${t.lap}` : "Postcard"}</span>
          </div>
          <div>
            <div className="text-[13px] text-sub">Greetings from</div>
            <div className="tm-city num text-[40px] font-bold uppercase leading-none">{stop.name}</div>
          </div>
          <div className="relative">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden="true">
              <polyline points={pts(ROUTE_66.length - 1)} fill="none" stroke="#2A3342" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
              <polyline className="tm-route" pathLength={1} points={pts(t.passedIndex)} fill="none" stroke="#F8FAFC" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
              {ROUTE_66.map((s, i) => <circle key={s.name} cx={X(s.x)} cy={Y(s.y)} r={2} fill={i <= t.passedIndex ? "#F8FAFC" : "#3B4554"} />)}
              <g className="tm-pin">
                <circle cx={X(stop.x)} cy={Y(stop.y)} r={9} fill="#F8FAFC" opacity={0.2} />
                <circle cx={X(stop.x)} cy={Y(stop.y)} r={5} fill="#F8FAFC" stroke="#090D14" strokeWidth={1.5} />
              </g>
            </svg>
            <div className="pointer-events-none absolute" style={{ left: `${(X(stop.x) / W) * 100}%`, top: `${(Y(stop.y) / H) * 100}%` }} aria-hidden="true">
              {confetti.map((c, i) => (
                <span key={i} className="tm-dot absolute h-2 w-2 rounded-[2px]"
                  style={{ background: c.c, ["--dx" as string]: `${c.dx}px`, ["--dy" as string]: `${c.dy}px`, animationDelay: `${1450 + c.d}ms` }} />
              ))}
            </div>
          </div>
          <p className="text-[14px] text-sub">
            The crew has run <b className="text-fg">{Math.round(total).toLocaleString()} miles</b> together.
            {t.next ? <> Next stop: <b className="text-fg">{t.next.name}</b>, {Math.round(t.toNext)} mi down the road.</> : " That's the whole road. Lap 2 starts now."}
          </p>
          <button onClick={close} className="h-12 w-full rounded-[14px] bg-fg text-[15px] font-semibold text-ink">Keep rolling</button>
        </div>
      </div>
    </div>
  );
}
