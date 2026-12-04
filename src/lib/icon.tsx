import { ImageResponse } from "next/og";

const LANES = ["#B389FF", "#4D9EFF", "#FF5267", "#FF963D"];

/** Home-screen icon: four runner lanes over a finish line. */
export function renderIcon(size: number, pad = 0) {
  const s = (size - 2 * pad) / 512;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#090D14" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 320 * s, gap: 32 * s }}>
          {LANES.map((c, i) => (
            <div key={c} style={{ width: (320 - i * 40) * s, height: 22 * s, borderRadius: 11 * s, background: c }} />
          ))}
          <div style={{ width: 320 * s, height: 6 * s, borderRadius: 3 * s, background: "#F8FAFC" }} />
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
