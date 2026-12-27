// Measuring only, never used by the solver: is each loop still drawn through the loop above it?
// ranges[2*id], ranges[2*id+1] = first and last point that stitch id had in the starting piece.
// A stitch is in place when its yarn passes through the surface spanned by the stitch above both ways (in and out).
function loopsInPlace(Y, ranges, cols, rows, list) {
  const x = Y.x; let count = 0;
  const tri = (p, d, a, b, c) => { // segment p + d*t against triangle abc: +1, -1 or 0
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const det = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]); if (Math.abs(det) < 1e-14) return 0;
    const ao = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], t = (ao[0] * n[0] + ao[1] * n[1] + ao[2] * n[2]) / det; if (t < 0 || t >= 1) return 0;
    const da = [ao[1] * d[2] - ao[2] * d[1], ao[2] * d[0] - ao[0] * d[2], ao[0] * d[1] - ao[1] * d[0]];
    const u = (e2[0] * da[0] + e2[1] * da[1] + e2[2] * da[2]) / det, v = -(e1[0] * da[0] + e1[1] * da[1] + e1[2] * da[2]) / det;
    return u >= 0 && v >= 0 && u + v < 1 ? (det > 0 ? 1 : -1) : 0;
  };
  const P = i => [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
  for (let id = cols; id < cols * rows; id++) {
    const up = id - cols, a0 = ranges[2 * up], a1 = ranges[2 * up + 1], b0 = Math.max(0, ranges[2 * id] - 1), b1 = Math.min(Y.n - 1, ranges[2 * id + 1] + 1);
    const c = [0, 0, 0]; for (let i = a0; i <= a1; i++) { const p = P(i); for (let k = 0; k < 3; k++) c[k] += p[k] / (a1 - a0 + 1); }
    let plus = 0, minus = 0;
    for (let j = b0; j < b1; j++) {
      const p = P(j), q = P(j + 1), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      for (let i = a0; i <= a1; i++) { const s = tri(p, d, c, P(i), P(i === a1 ? a0 : i + 1)); if (s > 0) plus++; else if (s < 0) minus++; }
    }
    const ok = plus > 0 && minus > 0; if (ok) count++; if (list) list[id] = ok ? 1 : 0;
  }
  return count;
}
// Smallest distance right now over ALL pairs of segments, without the solver's own pair list (share of yarn thickness).
function allPairsDistance(Y) {
  const x = Y.x, E = Y.n - 1, skip = Math.ceil(Y.P.near / Y.h), cl = v => v < 0 ? 0 : v > 1 ? 1 : v; let best = Infinity;
  for (let a = 0; a < E; a++) {
    const p = 3 * a, ux = x[p + 3] - x[p], uy = x[p + 4] - x[p + 1], uz = x[p + 5] - x[p + 2], A = ux * ux + uy * uy + uz * uz;
    for (let b = a + skip + 1; b < E; b++) {
      const q = 3 * b, rx = x[p] - x[q], ry = x[p + 1] - x[q + 1], rz = x[p + 2] - x[q + 2];
      if (rx * rx + ry * ry + rz * rz > 9) continue; // starts more than 3 apart, segments under 1 long
      const vx = x[q + 3] - x[q], vy = x[q + 4] - x[q + 1], vz = x[q + 5] - x[q + 2], C = vx * vx + vy * vy + vz * vz;
      const gap = (s, t) => { const dx = rx + ux * s - vx * t, dy = ry + uy * s - vy * t, dz = rz + uz * s - vz * t; return dx * dx + dy * dy + dz * dz; };
      const B = ux * vx + uy * vy + uz * vz, D = ux * rx + uy * ry + uz * rz, F = vx * rx + vy * ry + vz * rz, den = A * C - B * B;
      // inside minimum if there is one, and the four end-on-segment cases
      let m = Math.min(gap(0, cl(F / C)), gap(1, cl((F + B) / C)), gap(cl(-D / A), 0), gap(cl((B - D) / A), 1));
      if (den > 1e-9 * A * C) { const s = (B * F - C * D) / den, t = (A * F - B * D) / den; if (s > 0 && s < 1 && t > 0 && t < 1) m = Math.min(m, gap(s, t)); }
      if (m < best) best = m;
    }
  }
  return Math.sqrt(best) / (2 * Y.radius);
}
// First and last point of the knitting that still hangs together: a loop counts when the loops above it, up to the first row,
// are in place too, so a chance loop in the pile doesn't.
function knittedPart(Y, ranges, cols, rows) {
  const l = []; loopsInPlace(Y, ranges, cols, rows, l); let a = Infinity, b = -1, count = 0;
  for (let id = cols; id < cols * rows; id++) { if (id >= 2 * cols && !l[id - cols]) l[id] = 0; if (l[id]) { count++; a = Math.min(a, ranges[2 * (id - cols)]); b = Math.max(b, ranges[2 * id + 1]); } }
  return [a, b, count];
}
