"use client";
import { useEffect, useMemo, useState } from "react";
import { roadTrip, ROUTE } from "@/lib/insights";
import type { ClubData } from "@/lib/types";
import { CrewMap } from "./CrewMap";

const KEY = (meId: string) => `sim-trip-seen:${meId}`;
const read = (k: string): number | null => {
  try { const v = localStorage.getItem(k); return v == null ? null : Number(v); } catch { return null; }
};
const write = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* private mode: just skip */ } };

/** One-time "postcard" when the crew's combined miles reach a new stop on the crew route. */
export function TripMilestone({ data }: { data: ClubData }) {
  const total = useMemo(() => data.runs.reduce((a, r) => a + r.distance_mi, 0), [data.runs]);
  const t = roadTrip(total);
  const progress = (t.lap - 1) * ROUTE.length + t.passedIndex;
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
  const host = stop.home ? data.members.find((m) => m.slug === stop.home) : null;
  const hostName = stop.home === "stephen" ? "Steve" : host?.short_name;
  const legShown = (stop.home && stop.mi > 0 ? Math.max(1, t.leg.n - 1) : t.leg.n) as 1 | 2 | 3;
  const confetti = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    return { dx: Math.cos(a) * (70 + (i % 3) * 26), dy: Math.sin(a) * (40 + (i % 4) * 16), c: crew[i % crew.length]?.color ?? "#F8FAFC", d: (i % 5) * 30 };
  });

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-5" role="dialog" aria-modal="true" aria-label={`Milestone: the crew reached ${stop.name}`} onClick={close}>
      <style>{`
        @keyframes tm-in{from{opacity:0;transform:translateY(16px) scale(.94) rotate(-1.5deg)}to{opacity:1;transform:none}}
        @keyframes tm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
        @keyframes tm-burst{0%{opacity:0;transform:translate(0,0) scale(.4)}15%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1) rotate(160deg)}}
        @keyframes tm-word{0%,40%{opacity:0;letter-spacing:.4em}100%{opacity:1;letter-spacing:.02em}}
        .tm-card{animation:tm-in 520ms cubic-bezier(.2,1.2,.4,1) both}
        .tm-route{stroke-dasharray:1;animation:tm-draw 1.6s ease-out 300ms both}
        .tm-dot{animation:tm-burst 1.2s ease-out both}
        .tm-city{animation:tm-word 1.5s ease-out both}
        @media (prefers-reduced-motion: reduce){.tm-card,.tm-route,.tm-dot,.tm-city{animation:none}.tm-dot{display:none}}
      `}</style>
      <div className="tm-card relative w-full max-w-[360px] overflow-hidden rounded-[20px] border border-line-2 bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="h-1.5 w-full" style={{ background: `linear-gradient(90deg, ${crew.map((m) => m.color).join(", ")})` }} />
        <div className="flex items-center justify-between px-5 pt-4 text-[11px] font-semibold uppercase tracking-[.2em] text-muted">
          <span>Leg {legShown} · Mile {stop.mi}</span>
          <span>{t.lap > 1 ? `Lap ${t.lap}` : stop.greenway ? "Greenway" : "Postcard"}</span>
        </div>
        <div className="relative px-5 pt-2">
          <div className="text-[13px] text-sub">{host ? "Pulling into" : "Greetings from"}</div>
          <div className="tm-city num text-[38px] font-bold uppercase leading-[0.95]" style={host ? { color: host.color } : undefined}>
            {host ? `${hostName}'s place` : stop.name}
          </div>
          {host && <div className="mt-1 text-[12px] font-semibold uppercase tracking-[.2em] text-muted">{stop.name}</div>}
          <div className="pointer-events-none absolute left-1/2 top-10" aria-hidden="true">
            {confetti.map((c, i) => (
              <span key={i} className="tm-dot absolute h-2 w-2 rounded-[2px]"
                style={{ background: c.c, ["--dx" as string]: `${c.dx}px`, ["--dy" as string]: `${c.dy}px`, animationDelay: `${1300 + c.d}ms` }} />
            ))}
          </div>
        </div>
        <div className="mt-3 border-y border-line">
          <CrewMap totalMiles={total} members={data.members} focusLeg={legShown} drawClass="tm-route" />
        </div>
        <div className="flex flex-col gap-3 px-5 pb-5 pt-3">
          {stop.note && <p className="text-[14px] text-fg">{stop.note}</p>}
          <p className="text-[13px] text-sub">
            The crew has run <b className="text-fg">{Math.round(total).toLocaleString()} miles</b> together.
            {t.next ? <> Next stop: <b className="text-fg">{t.next.name}</b>, {Math.round(t.toNext)} mi down the road.</> : " That's the whole route. Lap 2 starts back at Steve's."}
          </p>
          <button onClick={close} className="h-12 w-full rounded-[14px] bg-fg text-[15px] font-semibold text-ink">Keep rolling</button>
        </div>
      </div>
    </div>
  );
}
