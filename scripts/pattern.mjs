// The knitted pattern: one continuous curve for a flat piece of stocking stitch, hanging from a rod by its first row.
// This only makes a starting shape. The solver never sees rows or stitches; stitch ranges are kept for measuring only.
// Pattern axes: u along the row, v in the direction of knitting (down in the scene), z towards the viewer.
export function makePattern(o) {
  const { cols: N, rows: R, W, C, H, A, D, ext, rodR, h, tail, start, side = 0, uneven = 0, seed = 4711 } = o;
  // a hand never knits two stitches alike: every loop a little longer or shorter, every row a little tighter or looser (fixed random numbers)
  const rnd = (k => () => ((k = (k * 48271) % 2147483647) / 2147483647) * 2 - 1)(seed), rowT = Array.from({ length: R }, () => 0.5 * uneven * rnd()), tall = Array.from({ length: N * R }, (_, id) => 1 + rowT[id / N | 0] + uneven * rnd()), wide = tall.map(() => 1 + 3 * uneven * rnd());
  const pts = [], tag = []; // dense polyline, with a stitch id per point (-1 = tails and turns)
  const add = (u, v, z, id) => { pts.push([u, v, z]); tag.push(id); };
  const spline = (P, id, k = 24) => { // centripetal-ish Catmull-Rom through control points (first and last are guides)
    for (let i = 1; i < P.length - 2; i++) for (let s = 0; s < k; s++) {
      const t = s / k, a = P[i - 1], b = P[i], c = P[i + 1], d = P[i + 2];
      const f = q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      add(f(0), f(1), f(2), typeof id === 'function' ? id(i, t) : id);
    }
  };
  // row 0: arcs over the rod, passing over its top alternately front-to-back and back-to-front (no winding round it)
  const rr = rodR + 0.55, top = -ext, P0 = [], neck = Math.max(0.62 * C, top + 2 * rr + 1.1);
  const own = [];
  const push0 = (u, v, z, id) => { P0.push([u, v, z]); own.push(id); };
  push0(-1.0, top + 2 * rr + start, -rr, -1); push0(-1.0, top + 2 * rr + start - 1, -rr, -1);
  push0(-1.0, top + 2 * rr, -rr, -1); push0(-0.8, top + rr, -rr, -1);
  for (let c = 0; c < N; c++) {
    const s = c % 2 ? -1 : 1, x = c * W;
    push0(x, top, 0, c);
    push0(x + 0.26 * W, top + rr, s * rr, c);
    push0(x + 0.30 * W, top + 2 * rr + 0.4, s * rr * 0.9, c);
    push0(x + 0.27 * W, neck, D, c);
    const h0 = H * tall[c]; push0(x + 0.16 * W, h0 - 1.1, 0.1, c);
    push0(x + 0.5 * W, h0, -D, c);
    push0(x + 0.84 * W, h0 - 1.1, 0.1, c);
    push0(x + 0.73 * W, neck, D, c);
    push0(x + 0.70 * W, top + 2 * rr + 0.4, s * rr * 0.9, c);
    push0(x + 0.74 * W, top + rr, s * rr, c);
  }
  // over the last arc and down to the first turn
  const sEnd = N % 2 ? -1 : 1;
  push0(N * W, top, 0, -1); push0(N * W + 0.9, top + rr, sEnd * rr, -1); push0(N * W + 1.4, top + 2 * rr + 0.5, sEnd * rr * 0.6, -1);
  push0(N * W + 1.2, Math.max(C * 0.5, top + 2 * rr + 0.9), -D * 0.8, -1); push0(N * W, C, -D, -1); push0(N * W - 0.3 * W, C - 0.1, -D, -1);
  spline(P0, i => own[i]);
  // rows 1..R-1
  for (let r = 1; r < R; r++) {
    const right = r % 2 === 1; // odd rows run right to left
    for (let k = 0; k < N; k++) {
      const c = right ? N - 1 - k : k, id = r * N + c;
      for (let s = 0; s < 160; s++) {
        const t = right ? 1 - s / 160 : s / 160;
        add(W * (c + t) + A * wide[id] * Math.sin(4 * Math.PI * t), r * C + H * tall[id] * (1 - Math.cos(2 * Math.PI * t)) / 2, -D * Math.cos(4 * Math.PI * t), id);
      }
    }
    const ue = right ? 0 : N * W, dir = right ? -1 : 1, v = r * C;
    if (r < R - 1) spline([[ue - dir * 1.2, v + 0.3, -D], [ue, v, -D], [ue + dir * 1.3, v + C * 0.5, -D], [ue, v + C, -D], [ue - dir * 1.2, v + C + 0.3, -D]], -1);
    else if (side) { // the loose end hangs a little, then runs off sideways, `side` lower than where it left the last row
      const T = [[ue - dir * 1.2, v + 0.3, -D], [ue, v, -D], [ue + dir * 1.6, v + 1.2, -D], [ue + dir * 2.4, v + 4, -D]];
      for (let q = 0; q * 6 < tail; q++) { const a = Math.min(1, q / 5); T.push([ue + dir * (4 + q * 6), v + 5 + (side - 5) * a * a * (3 - 2 * a), 2.5 * Math.sin(q * 0.55) * a]); }
      T.push(T[T.length - 1].map((c, i) => c + (i ? 0 : dir))); spline(T, -1);
    } else { // the loose end hangs straight down
      const T = [[ue - dir * 1.2, v + 0.3, -D], [ue, v, -D], [ue + dir * 1.6, v + 1.2, -D], [ue + dir * 2.4, v + 4, -D]]; for (let q = 1; q * 4 < tail + 4; q++) T.push([ue + dir * 2.4, v + 4 + q * 4, -D]); spline(T, -1); }
  }
  // walk along it at a fixed spacing
  const out = [pts[0].slice()], ids = [tag[0]]; let cur = pts[0];
  for (let i = 1; i < pts.length;) {
    const p = pts[i], d = Math.hypot(p[0] - cur[0], p[1] - cur[1], p[2] - cur[2]);
    if (d < h) { i++; continue; }
    // solve for the point at distance h on segment pts[i-1]..p
    const a = pts[i - 1], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], m = [a[0] - cur[0], a[1] - cur[1], a[2] - cur[2]];
    const AA = q[0] ** 2 + q[1] ** 2 + q[2] ** 2, BB = q[0] * m[0] + q[1] * m[1] + q[2] * m[2], CC = m[0] ** 2 + m[1] ** 2 + m[2] ** 2 - h * h;
    let t = (-BB + Math.sqrt(Math.max(0, BB * BB - AA * CC))) / AA; t = Math.min(1, Math.max(0, t));
    cur = [a[0] + q[0] * t, a[1] + q[1] * t, a[2] + q[2] * t]; out.push(cur.slice()); ids.push(tag[i]);
  }
  const n = out.length, x = new Float64Array(3 * n);
  out.forEach((p, i) => { x[3 * i] = p[0] - N * W / 2; x[3 * i + 1] = -p[1]; x[3 * i + 2] = p[2]; });
  const ranges = new Int32Array(2 * N * R).fill(-1);
  ids.forEach((id, i) => { if (id >= 0) { if (ranges[2 * id] < 0) ranges[2 * id] = i; ranges[2 * id + 1] = i; } });
  return { n, x, ranges, cols: N, rows: R, rod: { x0: -N * W / 2 - 17, x1: N * W / 2 + 17, y: ext - rr, z: 0, r: rodR } };
}
