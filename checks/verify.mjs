// Independent check of the finished page: takes the solver, the hand and the stored scarf OUT OF index.html, runs the pull, and after
// every single part of every step looks at every pair of segments again with its own code and its own search. Shares no measuring code.
// node checks/verify.mjs <seconds> <page options, for example "pull=last&seed=3&speed=1.1"> [label]
// PAGE: another page. MOTION: the film's stored motion; every stored moment is then compared with this run, so it is certain that this is the run that was checked.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; const here = path.dirname(fileURLToPath(import.meta.url));
const [,, secs = '20.55', query = 'pull=last', label = query] = process.argv;
const html = fs.readFileSync(process.env.PAGE || path.join(here, '..', 'index.html'), 'utf8'), js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const head = js.slice(0, js.indexOf('const canvas = document')).replace('location.search', JSON.stringify('?' + query));
const T = new Function(head + '\nreset(); return { Y, S, step, loops: () => knittedPart(Y, S.ranges, S.cols, S.rows)[2], hand: () => ({ grips: hand.grips, notFree, seen, most: hand.most }) };')();
const { Y, S, step } = T, n = S.n, E = n - 1, h = S.h, prev = new Float64Array(3 * n), SKIP = 2, CELL = 2.8;
// exact segment distance: smallest of the inside solution and the four end cases
const sq2 = (a, b, c) => a * a + b * b + c * c, k01 = z => z < 0 ? 0 : z > 1 ? 1 : z;
function dist(X, a, b) {
  const p = 3 * a, q = 3 * b, gx = X[p] - X[q], gy = X[p + 1] - X[q + 1], gz = X[p + 2] - X[q + 2];
  const ux = X[p + 3] - X[p], uy = X[p + 4] - X[p + 1], uz = X[p + 5] - X[p + 2], vx = X[q + 3] - X[q], vy = X[q + 4] - X[q + 1], vz = X[q + 5] - X[q + 2];
  const A = ux * ux + uy * uy + uz * uz, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz, D = ux * gx + uy * gy + uz * gz, F = vx * gx + vy * gy + vz * gz;
  const den = A * C - B * B, s = (B * F - C * D) / den, t = (A * F - B * D) / den;
  if (den > 1e-10 && s > 0 && s < 1 && t > 0 && t < 1) return Math.sqrt(sq2(gx + ux * s - vx * t, gy + uy * s - vy * t, gz + uz * s - vz * t)); // closest inside both
  const t0 = k01(F / C), t1 = k01((F + B) / C), s0 = k01(-D / A), s1 = k01((B - D) / A);
  return Math.sqrt(Math.min(sq2(gx - vx * t0, gy - vy * t0, gz - vz * t0), sq2(gx + ux - vx * t1, gy + uy - vy * t1, gz + uz - vz * t1),
    sq2(gx + ux * s0, gy + uy * s0, gz + uz * s0), sq2(gx + ux * s1 - vx, gy + uy * s1 - vy, gz + uz * s1 - vz)));
}
function relative(X, a, b) { let r = 0; for (let i = a; i <= a + 1; i++) for (let j = b; j <= b + 1; j++) { const p = 3 * i, q = 3 * j, x = X[p] - prev[p] - X[q] + prev[q], y = X[p + 1] - prev[p + 1] - X[q + 1] + prev[q + 1], z = X[p + 2] - prev[p + 2] - X[q + 2] + prev[q + 2]; r = Math.max(r, x * x + y * y + z * z); } return Math.sqrt(r); }
let sharp = 1, bend = 9, bendT = 0, minD = 9, minT = 0, margin = 9, marT = 0, big = 0, str = 0, sq = 0, pairs = 0, rows = [], t0 = Date.now(), len0 = 0, lenMin = 1e9, lenMax = 0, pen10 = 0;
for (let e = 0; e < E; e++) len0 += Math.hypot(Y.x[3 * e + 3] - Y.x[3 * e], Y.x[3 * e + 4] - Y.x[3 * e + 1], Y.x[3 * e + 5] - Y.x[3 * e + 2]);
const total = Math.round(+secs * 1440), SLOTS = 65536, first = new Int32Array(SLOTS), next = new Int32Array(E), mid = new Float64Array(3 * E), mv = new Float64Array(n);
const slot = (a, b, c) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & (SLOTS - 1); // two cells in one slot only means looking at a pair twice
let s = 0, partsSeen = 0;
function look() { // after every part of every step
  partsSeen++; const X = Y.x; let len = 0; first.fill(-1);
  for (let i = 0; i < n; i++) { mv[i] = Math.sqrt(sq2(X[3 * i] - prev[3 * i], X[3 * i + 1] - prev[3 * i + 1], X[3 * i + 2] - prev[3 * i + 2])); if (mv[i] > big) big = mv[i]; if (!(mv[i] < 5)) { console.log(label, 'BROKEN at', s / 1440); process.exit(1); } }
  for (let i = 1; i < n - 1; i++) { if (Y.w[i] === 0) continue; // tightest bend: radius of the circle that touches both edges in their middles, held points left out
    const q = 3 * i, ax = X[q] - X[q - 3], ay = X[q + 1] - X[q - 2], az = X[q + 2] - X[q - 1], bx = X[q + 3] - X[q], by = X[q + 4] - X[q + 1], bz = X[q + 5] - X[q + 2], dot = ax * bx + ay * by + az * bz, c2 = dot * Math.abs(dot) / ((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz)); if (c2 > sharp) continue; sharp = c2;
    const turn = Math.acos(Math.max(-1, Math.min(1, Math.sign(c2) * Math.sqrt(Math.abs(c2))))), R = turn < 1e-6 ? 1e6 : h / 2 / Math.tan(turn / 2); if (R < bend) { bend = R; bendT = s / 1440; } }
  for (let e = 0; e < E; e++) {
    const q = 3 * e, l = Math.sqrt(sq2(X[q + 3] - X[q], X[q + 4] - X[q + 1], X[q + 5] - X[q + 2])); len += l; str = Math.max(str, l / h - 1); sq = Math.max(sq, 1 - l / h);
    const mx = (X[q] + X[q + 3]) / 2, my = (X[q + 1] + X[q + 4]) / 2, mz = (X[q + 2] + X[q + 5]) / 2, cx = Math.floor(mx / CELL), cy = Math.floor(my / CELL), cz = Math.floor(mz / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++)
      for (let f = first[slot(cx + i, cy + j, cz + k)]; f >= 0; f = next[f]) { if (e - f <= SKIP) continue; const ax = mx - mid[3 * f], ay = my - mid[3 * f + 1], az = mz - mid[3 * f + 2], dd = ax * ax + ay * ay + az * az;
        if (dd > CELL * CELL) continue; const low = Math.sqrt(dd) - 0.82, mo = Math.max(mv[e], mv[e + 1]) + Math.max(mv[f], mv[f + 1]); if (low > minD && low - mo > margin) continue;
        pairs++; const d = dist(X, f, e); if (d < minD) { minD = d; minT = s / 1440; } 
        // straight-line motion: they can only have met if some pair of ends moved at least d relative to each other
        if (d - mo >= margin) continue; const rel = relative(X, f, e); if (d - rel < margin) { margin = d - rel; marT = s / 1440; } }
    mid[q] = mx; mid[q + 1] = my; mid[q + 2] = mz; const g = slot(cx, cy, cz); next[e] = first[g]; first[g] = e;
  }
  lenMin = Math.min(lenMin, len); lenMax = Math.max(lenMax, len); prev.set(X);
}
prev.set(Y.x); Y.afterPart = look; const M = process.env.MOTION, LEAD = Math.round(0.55 * 1440); let same = 0, off = 0;
for (s = 1; s <= total; s++) { step(); if (s % 720 === 0) rows.push(T.loops()); if (s % 7200 === 0) console.error(`${s / 1440} s, ${((Date.now() - t0) / 1000).toFixed(0)} s of computing`);
  const q = s - LEAD, k = Math.floor(q / 48), j = (q - 48 * k) / 12; if (M && q >= 0 && (j === 0 || j === 1 || j === 2) && fs.existsSync(path.join(M, `f${String(k).padStart(4, '0')}.bin`))) { const b = fs.readFileSync(path.join(M, `f${String(k).padStart(4, '0')}.bin`)); let d = 0; for (let i = 0; i < 3 * n; i++) d = Math.max(d, Math.abs(Math.fround(Y.x[i]) - b.readFloatLE(j * n * 12 + 4 * i))); same++; off = Math.max(off, d); } }
console.log(JSON.stringify({ label, seconds: total / 1440, steps: total, partsChecked: partsSeen, pairsMeasured: pairs, smallestDistance: +minD.toFixed(4), at: +minT.toFixed(2), crossingMargin: +margin.toFixed(4), marginAt: +marT.toFixed(2), largestStep: +big.toFixed(4), largestStretchPct: +(100 * str).toFixed(3), largestSquashPct: +(100 * sq).toFixed(3), tightestBend: +bend.toFixed(3), bendAt: +bendT.toFixed(2), lengthStart: +len0.toFixed(4), lengthMin: +lenMin.toFixed(4), lengthMax: +lenMax.toFixed(4), storedMomentsCompared: same, worstDifferenceFromStored: off, knittedLoopsEveryHalfSecond: rows.join(' '), hand: T.hand(), solverSays: { d: +Y.stats.minDist.toFixed(4), margin: +Y.stats.minMargin.toFixed(4), step: +Y.stats.maxMove.toFixed(4), stretch: +(100 * Y.stats.maxStretch).toFixed(3), bend: +Y.stats.minBend.toFixed(3) }, wall: Math.round((Date.now() - t0) / 1000) }));
