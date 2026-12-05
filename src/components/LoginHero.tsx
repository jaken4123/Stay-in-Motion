import type { ReactNode } from "react";

// Lane order = rotation slots: Jake, Chaz, Stephen, Jordan.
const LANES = ["#A855F7", "#3B82F6", "#EF4444", "#F97316"];
const NAMES = ["JAKE", "CHAZ", "STEVE", "JORDAN"];
const VP = { x: 200, y: 400 }; // vanishing point on the horizon
const FOOT = [-220, -10, 200, 410, 620]; // lane boundaries at the bottom edge (y = 860)

function at(xFoot: number, y: number) {
  const t = (y - VP.y) / (860 - VP.y);
  return VP.x + (xFoot - VP.x) * t;
}

/** Night-race login: four glowing lanes running to the horizon, our logo above. */
export function LoginHero({ button, error }: { button: ReactNode; error?: boolean }) {
  const marks = [430, 452, 482, 524, 584, 666, 780];
  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#010510] text-fg">
      <style>{`.lh-name{transform-box:fill-box;transform-origin:center;animation:lh-pop 420ms cubic-bezier(.2,1.4,.4,1) both}@keyframes lh-pop{from{opacity:0;transform:translateY(8px) scale(.6)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){.lh-name{animation:none}}`}</style>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 400 860" preserveAspectRatio="xMidYMax slice">
        <defs>
          <radialGradient id="lh-glow" cx="50%" cy="46.5%" r="55%">
            <stop offset="0" stopColor="#1B2B6B" stopOpacity="0.55" />
            <stop offset="0.45" stopColor="#0B1236" stopOpacity="0.35" />
            <stop offset="1" stopColor="#010510" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lh-horizon" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#EF4444" stopOpacity="0" />
            <stop offset="0.3" stopColor="#EF4444" stopOpacity="0.9" />
            <stop offset="0.5" stopColor="#FFFFFF" />
            <stop offset="0.7" stopColor="#3B82F6" stopOpacity="0.9" />
            <stop offset="1" stopColor="#3B82F6" stopOpacity="0" />
          </linearGradient>
          {LANES.map((c, i) => (
            <linearGradient key={c} id={`lh-lane-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c} stopOpacity="0" />
              <stop offset="1" stopColor={c} stopOpacity="0.32" />
            </linearGradient>
          ))}
          <linearGradient id="lh-fade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.68" stopColor="#010510" stopOpacity="0" />
            <stop offset="1" stopColor="#010510" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        <rect width="400" height="860" fill="url(#lh-glow)" />
        {/* faint stars */}
        <g fill="#fff">
          {[[34, 70], [96, 150], [158, 46], [252, 120], [318, 64], [368, 182], [58, 262], [342, 300], [212, 230]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 ? 0.7 : 1.1} opacity={0.18 + (i % 4) * 0.08} />
          ))}
        </g>

        {/* lanes */}
        <g className="lh-lanes">
          {LANES.map((_, i) => (
            <path key={i} d={`M${VP.x} ${VP.y} L${FOOT[i]} 860 L${FOOT[i + 1]} 860 Z`} fill={`url(#lh-lane-${i})`} />
          ))}
          {FOOT.map((x, i) => (
            <line key={i} x1={VP.x} y1={VP.y} x2={x} y2={860} stroke="#F8FAFC" strokeOpacity={i === 0 || i === 4 ? 0.5 : 0.28} strokeWidth="1.2"
              className="lh-draw" pathLength={1} style={{ animationDelay: `${i * 60}ms` }} />
          ))}
          {/* cross markings, perspective-spaced */}
          {marks.map((y, i) => (
            <line key={y} x1={at(FOOT[0], y)} y1={y} x2={at(FOOT[4], y)} y2={y} stroke="#F8FAFC" strokeOpacity={0.05 + i * 0.012} strokeWidth="1" />
          ))}
          {/* lane number + runner name, popping in once after the lanes draw */}
          {LANES.map((c, i) => {
            const y = 640;
            const mid = (at(FOOT[i], y) + at(FOOT[i + 1], y)) / 2;
            const x = Math.min(358, Math.max(42, mid));
            return (
              <g key={i} className="lh-name" style={{ animationDelay: `${650 + i * 120}ms` }}>
                <rect x={x - 34} y={y - 30} width="68" height="44" rx="10" fill="#010510" fillOpacity="0.55" stroke={c} strokeOpacity="0.7" strokeWidth="1.2" />
                <text x={x} y={y - 10} textAnchor="middle" fontSize="15" fontWeight="800" fontStyle="italic" fill={c}
                  fontFamily="var(--font-barlow), sans-serif">{i + 1}</text>
                <text x={x} y={y + 7} textAnchor="middle" fontSize="13" fontWeight="700" fill="#F8FAFC" letterSpacing="1.2"
                  fontFamily="var(--font-barlow), sans-serif">{NAMES[i]}</text>
              </g>
            );
          })}
          {/* start line */}
          <line x1={at(FOOT[0], 668)} y1="668" x2={at(FOOT[4], 668)} y2="668" stroke="#F8FAFC" strokeOpacity="0.7" strokeWidth="2.5" />
        </g>

        {/* horizon glow line */}
        <rect x="40" y={VP.y - 1} width="320" height="2" fill="url(#lh-horizon)" />
        <ellipse cx={VP.x} cy={VP.y} rx="120" ry="5" fill="#FFFFFF" opacity="0.08" />
        <rect width="400" height="860" fill="url(#lh-fade)" />
      </svg>

      <div className="relative mx-auto flex min-h-dvh max-w-[440px] flex-col px-6"
        style={{ paddingTop: "calc(22px + var(--safe-top))", paddingBottom: "calc(28px + var(--safe-bottom))" }}>
        <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.32em] text-white/55">
          <span>Private club</span>
          <span>4 lanes · Est. 2026</span>
        </div>

        <div className="lh-rise mt-[9dvh] flex flex-col items-center text-center">
          <div className="relative">
            <div className="absolute inset-[-30%] rounded-full bg-[radial-gradient(closest-side,rgba(77,158,255,0.22),rgba(255,82,103,0.12)_55%,transparent)]" aria-hidden="true" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.webp" alt="Stay in Motion logo" width={168} height={112} className="relative h-28 w-[168px]" />
          </div>
          <h1 className="login-title mt-5 text-[58px] leading-[0.86]">STAY IN MOTION</h1>
          <div className="mt-3 num text-[13px] font-semibold uppercase tracking-[0.34em] text-white/60">Four runners · One mission</div>
        </div>

        <div className="mt-auto flex flex-col gap-3">
          {error && <p role="alert" className="rounded-[10px] bg-white/5 px-3 py-2 text-[13px] text-red-200">Sign-in didn&apos;t complete. Try again.</p>}
          {button}
          <p className="text-center text-[12px] text-white/45">Only the four of us can see what&apos;s inside.</p>
        </div>
      </div>
    </main>
  );
}
