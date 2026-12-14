/**
 * Draws the app icon (a kalimba seen from above) and writes PNGs for the
 * PWA manifest. No image libraries: it rasterises shapes and encodes PNG.
 *   npm run icons
 */
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

type RGBA = [number, number, number, number];
const BG: RGBA = [23, 18, 14, 255];
const BODY: RGBA = [201, 133, 58, 255];
const BODY_DARK: RGBA = [150, 92, 38, 255];
const BRIDGE: RGBA = [58, 38, 21, 255];
const TINE: RGBA = [236, 228, 216, 255];
const HOLE: RGBA = [58, 38, 21, 255];

function inRoundRect(x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** Colour at a point in a 1x1 square, (0,0) top left. maskable keeps a safe zone. */
function colourAt(u: number, v: number, maskable: boolean): RGBA {
  const s = maskable ? 0.72 : 0.86;
  const x = 0.5 + (u - 0.5) / s;
  const y = 0.5 + (v - 0.5) / s;
  if (!maskable && !inRoundRect(u, v, 0, 0, 1, 1, 0.22)) return [0, 0, 0, 0];
  if (!inRoundRect(x, y, 0.12, 0.06, 0.88, 0.94, 0.12)) return BG;
  // Tines: 9 bars, longest in the middle, hanging from the bridge.
  const n = 9;
  for (let i = 0; i < n; i++) {
    const cx = 0.2 + (0.6 * (i + 0.5)) / n;
    const len = 0.22 + 0.3 * (1 - Math.abs(i - (n - 1) / 2) / ((n - 1) / 2));
    if (inRoundRect(x, y, cx - 0.022, 0.16, cx + 0.022, 0.16 + len, 0.02)) return TINE;
  }
  if (y > 0.17 && y < 0.22) return BRIDGE;
  if ((x - 0.5) ** 2 + (y - 0.78) ** 2 < 0.075 ** 2) return HOLE;
  return y > 0.86 ? BODY_DARK : BODY;
}

function png(size: number, maskable: boolean): Buffer {
  const ss = 4; // supersampling for smooth edges
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++)
        for (let sx = 0; sx < ss; sx++) {
          const c = colourAt((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, maskable);
          const a = c[3] / 255;
          acc[0] += c[0] * a;
          acc[1] += c[1] * a;
          acc[2] += c[2] * a;
          acc[3] += c[3];
        }
      const alpha = acc[3] / (ss * ss);
      const o = py * (size * 4 + 1) + 1 + px * 4;
      const div = alpha > 0 ? alpha / 255 : 1;
      raw[o] = Math.round(acc[0] / (ss * ss) / div);
      raw[o + 1] = Math.round(acc[1] / (ss * ss) / div);
      raw[o + 2] = Math.round(acc[2] / (ss * ss) / div);
      raw[o + 3] = Math.round(alpha);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

writeFileSync("public/icon-192.png", png(192, false));
writeFileSync("public/icon-512.png", png(512, false));
writeFileSync("public/icon-maskable-512.png", png(512, true));
writeFileSync("src/app/apple-icon.png", png(180, true));
writeFileSync("src/app/icon.png", png(64, false));
console.log("Icons written.");
