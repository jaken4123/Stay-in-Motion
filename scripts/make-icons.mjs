// Generates the home-screen icons from one SVG. Run: npm run icons
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const lanes = ["#B389FF", "#4D9EFF", "#FF5267", "#FF963D"];
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#090D14"/>
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">
    ${lanes.map((c, i) => `<rect x="96" y="${150 + i * 54}" width="${320 - i * 40}" height="22" rx="11" fill="${c}"/>`).join("")}
    <rect x="96" y="372" width="320" height="6" rx="3" fill="#F8FAFC"/>
  </g>
</svg>`;

mkdirSync("public/icons", { recursive: true });
const out = [
  ["public/icons/icon-192.png", 192, 0],
  ["public/icons/icon-512.png", 512, 0],
  ["public/icons/icon-maskable-512.png", 512, 70],
  ["public/apple-touch-icon.png", 180, 24],
];
for (const [file, size, pad] of out) {
  await sharp(Buffer.from(svg(pad))).resize(size, size).flatten({ background: "#090D14" }).png().toFile(file);
  console.log("wrote", file);
}
