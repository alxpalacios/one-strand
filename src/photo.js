// ---------------------------------------------------------------------------
// The film's pictures: ?photo=1. A frame averages many renders. The strand's places come from the solver above, at three moments while the shutter is open
// (half a frame's time); every render has its own instant in between, for the yarn and for the camera. Nothing here moves the yarn.
// ---------------------------------------------------------------------------
function Photo(canvas, scene) {
  let wool = null; const PLAIN = { ...LOOK }, nap = () => new Promise(r => setTimeout(r)), mix = (a, c, f) => Array.isArray(a) ? a.map((v, i) => v + (c[i] - v) * f) : a + (c - a) * f, short = v => v / 32767;
  // The shutter: open = how much of the stored half frame it uses; soft = it opens and closes gradually, so more of the instants lie near the middle (all renders count the same).
  const instant = (q, s) => { if (!s.soft) return s.open * q; let a = 0, b = 1; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (m - Math.sin(2 * Math.PI * m) / (2 * Math.PI) < q) a = m; else b = m; } return s.open * (a + b) / 2; };
  const unbox = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
  return async (b64, pts, cams, n, w, h, seed, change) => { // b64: 3 x places (Float32), then 3 x twist direction (Int16)
    const b = unbox(b64), t0 = performance.now(), still = cams.length === 1, xs = (still ? [0] : [0, 1, 2]).map(j => new Float32Array(b, j * pts * 12, 3 * pts)), dir = j => Float32Array.from(new Int16Array(b, pts * 36 + j * pts * 6, 3 * pts), short);
    Object.assign(LOOK, PLAIN, detail(cams[0]), { shutter: cams[0].shutter }, change || {}); LOOK.lens = cams[0].lens; if (!wool || wool.K !== LOOK.K) { if (wool) wool.free(); wool = Wool(canvas, scene, LOOK, LOOK.K); } const size = wool.begin(w, h, pts, cams, xs); wool.pose(xs[0], dir(0)); let k = 0; const poseMs = performance.now() - t0;
    if (still) for (; k < n; k++) { wool.sample(cams[0]); if (k % 8 === 7) await nap(); }
    else for (let j = -1; k < n; k++) { const u = 2 * instant((k + 0.5) / n, LOOK.shutter), i = u < 1 ? 0 : 1, f = u - i, c = {}; while (j < i) { j++; wool.pose(xs[j + 1], dir(j + 1)); } for (const q of ['eye', 'at', 'fov', 'focus']) c[q] = mix(cams[j][q], cams[j + 1][q], f); wool.sample(c, f); if (k % 8 === 7) await nap(); }
    wool.show(seed); const ms = performance.now() - t0, g = document.createElement('canvas'); g.width = 64; g.height = 36; const q = g.getContext('2d'); q.drawImage(canvas, 0, 0, 64, 36); const d = q.getImageData(0, 0, 64, 36).data; let lo = 255, hi = 0, sum = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; }
    if (!(sum / 2304 > 8 && hi - lo > 12)) throw new Error(`empty picture: mean ${(sum / 2304).toFixed(1)}, range ${(hi - lo).toFixed(1)}`); // a black picture is never a success
    return { ...size, poseMs: Math.round(poseMs), ms: Math.round(ms), mean: +(sum / 2304).toFixed(1) };
  };
}
