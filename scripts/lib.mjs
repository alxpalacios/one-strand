import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
export const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src'); // the parts of the page;
const src = ['solver.js', 'hand.js', 'measure.js'].map(f => fs.existsSync(path.join(here, f)) ? fs.readFileSync(path.join(here, f), 'utf8') : '').join('\n');
export const { Yarn, Hand, loopsInPlace } = new Function(src + '\nreturn { Yarn, Hand, loopsInPlace: typeof loopsInPlace === "function" ? loopsInPlace : null };')();
export const params = JSON.parse(fs.readFileSync(path.join(here, 'params.json'), 'utf8'));
// quick look: draws the strand as shaded balls, colour = position along the strand
export function snapshot(file, x, n, view = {}) {
  const { w = 900, h = 700, cx = 0, cy = -14, scale = 16, yaw = 0, pitch = 0, rod = null, r = 0.5 } = view;
  const img = new Uint8Array(w * h * 3).fill(24), zb = new Float32Array(w * h).fill(-1e9);
  const cA = Math.cos(yaw), sA = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
  const ball = (X, Y, Z, R, col) => {
    Y -= cy; X -= cx; const a = X * cA + Z * sA, c0 = -X * sA + Z * cA, b = Y * cP - c0 * sP, c = Y * sP + c0 * cP;
    const px = w / 2 + a * scale, py = h / 2 - b * scale, pr = R * scale;
    for (let j = Math.max(0, Math.ceil(py - pr)); j <= Math.min(h - 1, py + pr); j++) for (let i = Math.max(0, Math.ceil(px - pr)); i <= Math.min(w - 1, px + pr); i++) {
      const nx = (i - px) / pr, ny = -(j - py) / pr, q = 1 - nx * nx - ny * ny; if (q < 0) continue;
      const nz = Math.sqrt(q), z = c + nz * R, k = j * w + i; if (z < zb[k]) continue; zb[k] = z;
      const l = 0.25 + 0.75 * Math.max(0, 0.4 * nx + 0.6 * ny + 0.69 * nz); const e = nz < 0.35 ? 0.45 : 1;
      for (let m = 0; m < 3; m++) img[3 * k + m] = Math.min(255, col[m] * l * e);
    }
  };
  if (rod) for (let X = rod.x0; X <= rod.x1; X += 0.1) ball(X, rod.y, rod.z, rod.r, [150, 110, 70]);
  for (let i = 0; i < n - 1; i++) { const f = i / n, c = [128 + 120 * Math.cos(6.28 * f * 2), 128 + 110 * Math.cos(6.28 * (f * 2 + 0.33)), 128 + 110 * Math.cos(6.28 * (f * 2 + 0.67))];
    for (let s = 0; s < 1; s += 0.2) ball(x[3 * i] * (1 - s) + x[3 * i + 3] * s, x[3 * i + 1] * (1 - s) + x[3 * i + 4] * s, x[3 * i + 2] * (1 - s) + x[3 * i + 5] * s, r, c); }
  const raw = Buffer.alloc(h * (w * 3 + 1)); for (let j = 0; j < h; j++) Buffer.from(img.buffer, j * w * 3, w * 3).copy(raw, j * (w * 3 + 1) + 1);
  const crcT = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = ~0 >>> 0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
