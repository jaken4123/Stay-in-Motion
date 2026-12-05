"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";

const WORDS = ["YOU", "KICKED", "ASS"];
const TOTAL_MS = 1500;
const REDUCED_MS = 1300;

// Fixed spark vectors per letter (deterministic, no Math.random during render).
function sparkVec(i: number, k: number) {
  const a = ((i * 67 + k * 131) % 360) * (Math.PI / 180);
  const d = 34 + ((i * 13 + k * 29) % 40);
  return { x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d - 12) };
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Full-screen "YOU KICKED ASS" title card, shown once after a new run saves.
 * Title card slams in → finish-line stripe sweeps through → letters burst into sparks → clears.
 * ~1.5s, tap to skip, plain fade under Reduce Motion. No sound, no flashing.
 */
export function KickAssCelebration({ color, miles, onDone }: { color: string; miles: number; onDone: () => void }) {
  const [reduced] = useState(prefersReducedMotion);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };

  useEffect(() => {
    const t = setTimeout(finish, reduced ? REDUCED_MS : TOTAL_MS);
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter" || e.key === " ") && finish();
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const label = `${miles.toFixed(2).replace(/0$/, "")} mi logged`;
  let n = 0;

  return (
    <div
      role="status"
      aria-label={`You kicked ass. ${label}. Tap to continue.`}
      onClick={finish}
      className={`ka-root fixed inset-0 z-[70] flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden ${reduced ? "ka-reduced" : ""}`}
      style={{ "--ka": color } as CSSProperties}
      data-testid="kick-ass"
    >
      <div className="ka-backdrop absolute inset-0" aria-hidden="true" />
      {!reduced && <div className="ka-stripe absolute" aria-hidden="true" />}
      <div className="ka-card relative flex flex-col items-center" aria-hidden="true">
        {WORDS.map((w) => (
          <div key={w} className="ka-word poster-plain flex">
            {w.split("").map((ch) => {
              const i = n++;
              return (
                <span key={i} className="ka-letter relative inline-block" style={{ "--i": i } as CSSProperties}>
                  {ch}
                  {!reduced && [0, 1, 2].map((k) => {
                    const v = sparkVec(i, k);
                    return <span key={k} className="ka-spark absolute" style={{ "--sx": `${v.x}px`, "--sy": `${v.y}px` } as CSSProperties} />;
                  })}
                </span>
              );
            })}
          </div>
        ))}
        <div className="ka-sub num mt-3 text-[22px] font-semibold uppercase tracking-[0.18em] text-fg">{label}</div>
      </div>
      <div className="ka-skip absolute text-[11px] text-muted" style={{ bottom: "calc(28px + var(--safe-bottom))" }} aria-hidden="true">Tap to skip</div>
    </div>
  );
}
