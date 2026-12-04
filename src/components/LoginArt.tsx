import type { CSSProperties } from "react";

// Login backdrop: a running track in perspective, one lane per runner.
// Lanes sweep in once on load (no looping motion) and respect reduced motion.
const LANES = [
  { color: "#B389FF", dash: "18 82" }, // Jake
  { color: "#4D9EFF", dash: "15 85" }, // Chaz
  { color: "#FF5267", dash: "12 88" }, // Stephen
  { color: "#FF963D", dash: "9 91" }, // Jordan
];

export function LoginArt() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 400 860"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id="sim-glow" cx="50%" cy="72%" r="65%">
          <stop offset="0" stopColor="#1A2B4A" stopOpacity="0.95" />
          <stop offset="0.55" stopColor="#0E1626" stopOpacity="0.6" />
          <stop offset="1" stopColor="#090D14" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sim-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.22" stopColor="#090D14" stopOpacity="1" />
          <stop offset="0.5" stopColor="#090D14" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sim-infield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#111C2E" />
          <stop offset="1" stopColor="#0B1220" />
        </linearGradient>
      </defs>

      <rect width="400" height="860" fill="url(#sim-glow)" />

      {/* infield */}
      <ellipse cx="200" cy="610" rx="120" ry="52" fill="url(#sim-infield)" stroke="#FFFFFF" strokeOpacity="0.12" />
      {/* lane lines */}
      {[0, 1, 2, 3, 4].map((i) => (
        <ellipse key={i} cx="200" cy="610" rx={120 + i * 34} ry={52 + i * 16} fill="none" stroke="#FFFFFF" strokeOpacity={0.1 - i * 0.012} />
      ))}
      {/* runners: one bright streak per lane */}
      {LANES.map((l, i) => (
        <ellipse
          key={l.color}
          className="lane-sweep"
          cx="200"
          cy="610"
          rx={137 + i * 34}
          ry={60 + i * 16}
          fill="none"
          stroke={l.color}
          strokeWidth={3}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={l.dash}
          style={{ animationDelay: `${i * 0.12}s`, filter: `drop-shadow(0 0 6px ${l.color})`, "--lane-end": `${-14 - i * 4}` } as CSSProperties}
        />
      ))}
      {/* finish line */}
      <line x1="200" y1="662" x2="200" y2="730" stroke="#F8FAFC" strokeOpacity="0.6" strokeWidth="2" strokeDasharray="4 3" />

      <rect width="400" height="860" fill="url(#sim-fade)" />
    </svg>
  );
}
