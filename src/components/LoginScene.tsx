// Race-poster login scene: the four of us mid-stride on a track at dusk.
// Faces come from /public/avatars; kits are drawn in each runner's color.

type Runner = { slug: string; name: string; initials: string; color: string; skin: string; x: number; y: number; scale: number; phase: 0 | 1 };

const RUNNERS: Runner[] = [
  { slug: "stephen", name: "Steve", initials: "SE", color: "#B389FF", skin: "#E2AE8A", x: 52, y: 572, scale: 0.6, phase: 1 },
  { slug: "jordan", name: "Jordan", initials: "JS", color: "#FF963D", skin: "#C98F6A", x: 250, y: 566, scale: 0.6, phase: 0 },
  { slug: "jake", name: "Jake", initials: "JN", color: "#FF5267", skin: "#E6B28F", x: 26, y: 770, scale: 0.94, phase: 0 },
  { slug: "chaz", name: "Chaz", initials: "CN", color: "#4D9EFF", skin: "#E8B996", x: 222, y: 764, scale: 0.94, phase: 1 },
];

/** One runner, drawn facing right in a 120×200 box, feet at the bottom. */
function RunnerFigure({ r }: { r: Runner }) {
  const a = r.phase === 0;
  // limbs: [shoulder/hip, elbow/knee, hand/ankle]
  const frontArm = a ? "M60 64 L80 84 L95 70" : "M60 64 L70 90 L86 98";
  const backArm = a ? "M54 64 L38 86 L26 76" : "M54 64 L42 84 L30 96";
  const frontLeg = a ? "M50 112 L76 128 L68 158" : "M50 112 L60 142 L52 172";
  const backLeg = a ? "M46 112 L32 142 L8 154" : "M46 112 L70 132 L88 120";
  const frontShoe = a ? { x: 62, y: 156, rot: 8 } : { x: 46, y: 170, rot: -4 };
  const backShoe = a ? { x: 0, y: 150, rot: -28 } : { x: 82, y: 114, rot: 38 };
  const clip = `face-${r.slug}`;
  return (
    <g transform={`translate(${r.x} ${r.y - 200 * r.scale}) scale(${r.scale})`}>
      {/* speed lines */}
      <g stroke={r.color} strokeLinecap="round" opacity="0.55">
        <line x1="-46" y1="70" x2="-14" y2="70" strokeWidth="3" />
        <line x1="-60" y1="92" x2="-22" y2="92" strokeWidth="2" />
        <line x1="-40" y1="114" x2="-12" y2="114" strokeWidth="2" />
      </g>
      {/* ground shadow */}
      <ellipse cx="52" cy="198" rx="44" ry="6" fill="#000" opacity="0.35" />
      {/* back limbs (shaded) */}
      <path d={backLeg} stroke={r.skin} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.85" />
      <g transform={`translate(${backShoe.x} ${backShoe.y}) rotate(${backShoe.rot})`}>
        <rect x="0" y="-6" width="26" height="12" rx="6" fill="#E9EEF5" />
        <rect x="0" y="3" width="26" height="4" rx="2" fill={r.color} />
      </g>
      <path d={backArm} stroke={r.skin} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.85" />
      {/* shorts */}
      <path d="M40 104 L62 102 L66 124 L54 128 L48 118 L38 126 Z" fill="#141B2B" />
      <path d="M62 102 L66 124" stroke={r.color} strokeWidth="3" />
      {/* front leg + shoe */}
      <path d={frontLeg} stroke={r.skin} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <g transform={`translate(${frontShoe.x} ${frontShoe.y}) rotate(${frontShoe.rot})`}>
        <rect x="0" y="-6" width="28" height="12" rx="6" fill="#FFFFFF" />
        <path d="M6 -2 L18 -2 L22 2" stroke={r.color} strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <rect x="0" y="3" width="28" height="4" rx="2" fill="#3DFF8F" />
      </g>
      {/* singlet with race bib */}
      <path d="M46 56 L66 56 L70 104 L40 106 Z" fill={r.color} />
      <path d="M46 56 L52 56 L48 104 L40 106 Z" fill="#000" opacity="0.12" />
      <rect x="45" y="73" width="23" height="16" rx="2" fill="#F8FAFC" transform="rotate(-6 56 81)" />
      <text x="56.5" y="85" textAnchor="middle" fontSize="9" fontWeight="800" fill="#090D14" transform="rotate(-6 56 81)" fontFamily="var(--font-barlow), sans-serif">{r.initials}</text>
      {/* front arm */}
      <path d={frontArm} stroke={r.skin} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {/* neck + photo head */}
      <rect x="54" y="44" width="10" height="14" rx="4" fill={r.skin} />
      <defs>
        <clipPath id={clip}>
          <circle cx="62" cy="28" r="23" />
        </clipPath>
      </defs>
      <circle cx="62" cy="28" r="26" fill={r.color} />
      <image href={`/avatars/${r.slug}.webp`} x="39" y="5" width="46" height="46" clipPath={`url(#${clip})`} preserveAspectRatio="xMidYMid slice" />
      {/* name tag */}
      <g transform="translate(62 -14)">
        <rect x="-32" y="-11" width="64" height="18" rx="9" fill="#090D14" opacity="0.75" stroke={r.color} strokeWidth="1.5" />
        <text x="0" y="2.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#F8FAFC" fontFamily="var(--font-barlow), sans-serif" letterSpacing="0.5">{r.name.toUpperCase()}</text>
      </g>
    </g>
  );
}

export function LoginScene() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 400 860" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0B1030" />
          <stop offset="0.38" stopColor="#3A1F5C" />
          <stop offset="0.52" stopColor="#B4466E" />
          <stop offset="0.6" stopColor="#FF8A4C" />
        </linearGradient>
        <radialGradient id="sun" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#FFE3B0" />
          <stop offset="0.55" stopColor="#FFB46A" />
          <stop offset="1" stopColor="#FF8A4C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="trackfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B9452F" />
          <stop offset="1" stopColor="#6E2318" />
        </linearGradient>
        <linearGradient id="bottomfade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.72" stopColor="#090D14" stopOpacity="0" />
          <stop offset="0.95" stopColor="#090D14" stopOpacity="0.92" />
        </linearGradient>
      </defs>

      <rect width="400" height="860" fill="url(#sky)" />
      {/* stars */}
      <g fill="#FFFFFF">
        {[[40, 60], [120, 30], [210, 80], [300, 40], [360, 110], [80, 150], [260, 160], [330, 210], [24, 230]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.4 : 0.9} opacity={0.5 + (i % 4) * 0.1} />
        ))}
      </g>
      {/* setting sun + city/stadium skyline */}
      <circle cx="300" cy="470" r="90" fill="url(#sun)" opacity="0.9" />
      <path d="M0 470 L0 438 L22 438 L22 420 L40 420 L40 446 L62 446 L62 410 L78 400 L94 410 L94 450 L118 450 L118 430 L150 430 L150 452 L176 452 L176 418 L190 418 L190 452 L232 452 L232 440 L262 440 L262 456 L300 456 L300 426 L316 426 L316 456 L352 456 L352 436 L374 436 L374 458 L400 458 L400 470 Z" fill="#1A1033" opacity="0.85" />
      {/* stadium light towers */}
      {[[18, 330], [382, 340]].map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 2} y={y} width="4" height={470 - y} fill="#140C28" />
          <rect x={x - 12} y={y - 8} width="24" height="10" rx="2" fill="#FFF4D6" />
          <circle cx={x} cy={y - 3} r="34" fill="#FFF4D6" opacity="0.12" />
        </g>
      ))}

      {/* track in perspective */}
      <path d="M-40 470 Q200 452 440 470 L440 860 L-40 860 Z" fill="url(#trackfill)" />
      <path d="M-40 470 Q200 452 440 470" stroke="#F8FAFC" strokeWidth="3" fill="none" opacity="0.9" />
      {[0, 1, 2, 3, 4].map((i) => {
        const y = 520 + i * i * 14 + i * 40;
        return <path key={i} d={`M-40 ${y} Q200 ${y - 18 - i * 4} 440 ${y}`} stroke="#F8FAFC" strokeWidth={1.4 + i * 0.5} fill="none" opacity="0.75" />;
      })}
      {/* finish line */}
      <path d="M326 470 L392 860" stroke="#F8FAFC" strokeWidth="5" strokeDasharray="10 8" opacity="0.6" />

      {RUNNERS.map((r) => (
        <RunnerFigure key={r.slug} r={r} />
      ))}

      <rect width="400" height="860" fill="url(#bottomfade)" />
    </svg>
  );
}
