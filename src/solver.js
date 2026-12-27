// ---------------------------------------------------------------------------
// One strand of yarn. An ordered chain of points; only neighbours along the
// chain are connected. Everything else is contact and friction.
// Units: 1 length = 1 yarn thickness, seconds, every point has mass 1.
// The solver knows nothing about loops, rows or stitches.
// ---------------------------------------------------------------------------
function Yarn(n, h, P) {
  const N3 = 3 * n, E = n - 1;
  const Y = {
    n, h, P, time: 0, steps: 0, parts: 0,
    x: new Float64Array(N3), xp: new Float64Array(N3), v: new Float64Array(N3),
    w: new Float64Array(n).fill(1),                       // inverse mass, 0 = held by the hand
    hx: new Float64Array(N3),                             // where the hand wants its points
    m1: new Float64Array(3 * E), tg: new Float64Array(3 * E), tw: new Float64Array(n),
    k1: new Float64Array(n), k2: new Float64Array(n),     // remembered bend, in the yarn's own frame
    radius: 0.5, contact: true, rod: null, groundY: -1e9,
    stats: null, tension: new Float64Array(E),
  };
  const { x, xp, v, w, hx, m1, tg, tw, k1, k2 } = Y;

  // ---- bending: (I + beta D'D) x = rhs, factorised once ----
  const dg = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n), M = new Float64Array(n);
  const rhs = new Float64Array(N3), Ls = new Float64Array(N3), Lr = new Float64Array(N3);
  let beta = 0, beta0 = 0, gam = 0, fdt = -1, fbend = -1;
  function factor(dt) {
    beta0 = P.bend * dt * dt / (h * h * h * h); gam = P.bendDamp * dt / (h * h * h * h); beta = beta0 + gam;
    const ok = i => i >= 1 && i <= n - 2 ? 1 : 0;
    for (let i = 0; i < n; i++) M[i] = w[i] > 0 ? 1 / w[i] : 1e9;
    for (let i = 0; i < n; i++) {
      let d = M[i] + beta * (4 * ok(i) + ok(i - 1) + ok(i + 1));
      let a1 = i >= 1 ? -2 * beta * (ok(i - 1) + ok(i)) : 0;       // A[i][i-1]
      let a2 = i >= 2 ? beta * ok(i - 1) : 0;                      // A[i][i-2]
      const L2 = i >= 2 ? a2 / dg[i - 2] : 0;
      const L1 = i >= 1 ? (a1 - (i >= 2 ? L2 * dg[i - 2] * l1[i - 1] : 0)) / dg[i - 1] : 0;
      l1[i] = L1; l2[i] = L2;
      dg[i] = d - (i >= 1 ? L1 * L1 * dg[i - 1] : 0) - (i >= 2 ? L2 * L2 * dg[i - 2] : 0);
    }
  }
  function bendSolve() {
    // rhs = M*xhat + D'(beta0*L* + gam*D*xp): elastic pull to the remembered bend, plus loss inside the yarn
    for (let q = 3; q < N3 - 3; q++) Lr[q] = beta0 * Ls[q] + gam * (xp[q - 3] - 2 * xp[q] + xp[q + 3]);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
      const q = 3 * i + c;
      rhs[q] = M[i] * x[q] - 2 * Lr[q] + (i > 0 ? Lr[q - 3] : 0) + (i < n - 1 ? Lr[q + 3] : 0);
    }
    for (let i = 1; i < n; i++) {
      const a = l1[i], b = l2[i], q = 3 * i;
      if (i > 1) { rhs[q] -= a * rhs[q - 3] + b * rhs[q - 6]; rhs[q + 1] -= a * rhs[q - 2] + b * rhs[q - 5]; rhs[q + 2] -= a * rhs[q - 1] + b * rhs[q - 4]; }
      else { rhs[q] -= a * rhs[q - 3]; rhs[q + 1] -= a * rhs[q - 2]; rhs[q + 2] -= a * rhs[q - 1]; }
    }
    for (let i = n - 1; i >= 0; i--) {
      const q = 3 * i, id = 1 / dg[i];
      for (let c = 0; c < 3; c++) {
        let s = rhs[q + c] * id;
        if (i + 1 < n) s -= l1[i + 1] * x[q + 3 + c];
        if (i + 2 < n) s -= l2[i + 2] * x[q + 6 + c];
        x[q + c] = s;
      }
    }
  }

  // ---- the yarn's own frame: carried along without spinning, plus real twist ----
  function edgeDir(e, out, o) {
    const a = 3 * e, dx = x[a + 3] - x[a], dy = x[a + 4] - x[a + 1], dz = x[a + 5] - x[a + 2];
    const L = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    out[o] = dx * L; out[o + 1] = dy * L; out[o + 2] = dz * L;
  }
  Y.initFrames = function (angles) {
    let ux = 0, uy = 0, uz = 1;
    const t = [0, 0, 0];
    for (let e = 0; e < E; e++) {
      edgeDir(e, t, 0);
      if (e === 0) {
        if (Math.abs(t[2]) > 0.9) { ux = 1; uz = 0; }
        const d = ux * t[0] + uy * t[1] + uz * t[2]; ux -= d * t[0]; uy -= d * t[1]; uz -= d * t[2];
      } else {
        const p = 3 * (e - 1), c = t[0] * tg[p] + t[1] * tg[p + 1] + t[2] * tg[p + 2];
        const k = (ux * t[0] + uy * t[1] + uz * t[2]) / (1 + c);
        ux -= k * (t[0] + tg[p]); uy -= k * (t[1] + tg[p + 1]); uz -= k * (t[2] + tg[p + 2]);
      }
      const L = 1 / Math.sqrt(ux * ux + uy * uy + uz * uz); ux *= L; uy *= L; uz *= L;
      const q = 3 * e; tg[q] = t[0]; tg[q + 1] = t[1]; tg[q + 2] = t[2];
      m1[q] = ux; m1[q + 1] = uy; m1[q + 2] = uz;
      if (angles && angles[e]) spin(e, angles[e]);
    }
    if (angles) measureTwist();
  };
  // stored angles are relative to the twist-free frame; the running u must stay unspun, so spin only the stored m1
  function spin(e, a) {
    const q = 3 * e, c = Math.cos(a), s = Math.sin(a), tx = tg[q], ty = tg[q + 1], tz = tg[q + 2];
    const ax = m1[q], ay = m1[q + 1], az = m1[q + 2];
    m1[q] = c * ax + s * (ty * az - tz * ay); m1[q + 1] = c * ay + s * (tz * ax - tx * az); m1[q + 2] = c * az + s * (tx * ay - ty * ax);
  }
  Y.frameAngles = function () { // angle of each edge's frame relative to the twist-free one
    const keep = m1.slice(), out = new Float64Array(E); Y.initFrames(null);
    for (let e = 0; e < E; e++) {
      const q = 3 * e, c = keep[q] * m1[q] + keep[q + 1] * m1[q + 1] + keep[q + 2] * m1[q + 2];
      const bx = tg[q + 1] * m1[q + 2] - tg[q + 2] * m1[q + 1], by = tg[q + 2] * m1[q] - tg[q] * m1[q + 2], bz = tg[q] * m1[q + 1] - tg[q + 1] * m1[q];
      out[e] = Math.atan2(keep[q] * bx + keep[q + 1] * by + keep[q + 2] * bz, c);
    }
    m1.set(keep); measureTwist(); return out;
  };
  function measureTwist() {
    for (let i = 1; i < n - 1; i++) {
      const p = 3 * (i - 1), q = 3 * i;
      const c = tg[p] * tg[q] + tg[p + 1] * tg[q + 1] + tg[p + 2] * tg[q + 2];
      const k = (m1[p] * tg[q] + m1[p + 1] * tg[q + 1] + m1[p + 2] * tg[q + 2]) / (1 + c);
      const ux = m1[p] - k * (tg[p] + tg[q]), uy = m1[p + 1] - k * (tg[p + 1] + tg[q + 1]), uz = m1[p + 2] - k * (tg[p + 2] + tg[q + 2]);
      const cs = ux * m1[q] + uy * m1[q + 1] + uz * m1[q + 2];
      const cx = uy * m1[q + 2] - uz * m1[q + 1], cy = uz * m1[q] - ux * m1[q + 2], cz = ux * m1[q + 1] - uy * m1[q];
      tw[i] = Math.atan2(cx * tg[q] + cy * tg[q + 1] + cz * tg[q + 2], cs);
    }
  }
  function carryFrames() {
    const t = [0, 0, 0];
    for (let e = 0; e < E; e++) {
      const q = 3 * e; edgeDir(e, t, 0);
      const c = t[0] * tg[q] + t[1] * tg[q + 1] + t[2] * tg[q + 2];
      const k = (m1[q] * t[0] + m1[q + 1] * t[1] + m1[q + 2] * t[2]) / (1 + c);
      let ux = m1[q] - k * (t[0] + tg[q]), uy = m1[q + 1] - k * (t[1] + tg[q + 1]), uz = m1[q + 2] - k * (t[2] + tg[q + 2]);
      const L = 1 / Math.sqrt(ux * ux + uy * uy + uz * uz);
      m1[q] = ux * L; m1[q + 1] = uy * L; m1[q + 2] = uz * L;
      tg[q] = t[0]; tg[q + 1] = t[1]; tg[q + 2] = t[2];
    }
  }
  // Remembered bend expressed in space. Both edge frames are carried onto the direction halfway between the two edges,
  // which is exactly at right angles to the bend, so turning the strand does no false work.
  const dLa = new Float64Array(N3), dLb = new Float64Array(N3), kb3 = new Float64Array(N3), fT = new Float64Array(N3);
  function bendTargets() {
    for (let i = 1; i < n - 1; i++) {
      const p = 3 * (i - 1), q = 3 * i, a = 0.5 * k1[i], b = 0.5 * k2[i];
      let hx_ = tg[p] + tg[q], hy_ = tg[p + 1] + tg[q + 1], hz_ = tg[p + 2] + tg[q + 2];
      const S = hx_ * hx_ + hy_ * hy_ + hz_ * hz_, iS = 1 / Math.sqrt(S); hx_ *= iS; hy_ *= iS; hz_ *= iS;
      const r = 4 / S; // 2 / (1 + t0.t1)
      kb3[q] = r * (tg[p + 1] * tg[q + 2] - tg[p + 2] * tg[q + 1]); kb3[q + 1] = r * (tg[p + 2] * tg[q] - tg[p] * tg[q + 2]); kb3[q + 2] = r * (tg[p] * tg[q + 1] - tg[p + 1] * tg[q]);
      for (let s = 0; s < 2; s++) {
        const o = s ? q : p, D = s ? dLb : dLa, tx = tg[o], ty = tg[o + 1], tz = tg[o + 2];
        const k = (m1[o] * hx_ + m1[o + 1] * hy_ + m1[o + 2] * hz_) / (1 + tx * hx_ + ty * hy_ + tz * hz_);
        const mx = m1[o] - k * (tx + hx_), my = m1[o + 1] - k * (ty + hy_), mz = m1[o + 2] - k * (tz + hz_);
        const nx = hy_ * mz - hz_ * my, ny = hz_ * mx - hx_ * mz, nz = hx_ * my - hy_ * mx;
        const gx = a * mx + b * nx, gy = a * my + b * ny, gz = a * mz + b * nz;
        if (s) { Ls[q] += gx; Ls[q + 1] += gy; Ls[q + 2] += gz; } else { Ls[q] = gx; Ls[q + 1] = gy; Ls[q + 2] = gz; }
        D[q] = a * nx - b * mx; D[q + 1] = a * ny - b * my; D[q + 2] = a * nz - b * mz; // change when that edge spins
      }
    }
  }
  // stored twist pushes on the shape of the strand as well (why a twisted cord curls up). Changing the shape turns the
  // two frames at a point against each other, so both the twist and the remembered bend feel it.
  function twistForce(out, scale) {
    const kt = P.twist * P.bend / h, kb = P.bend / (h * h * h), g = scale / (2 * h);
    for (let i = 1; i < n - 1; i++) {
      const q = 3 * i, rx = x[q - 3] - 2 * x[q] + x[q + 3] - Ls[q], ry = x[q - 2] - 2 * x[q + 1] + x[q + 4] - Ls[q + 1], rz = x[q - 1] - 2 * x[q + 2] + x[q + 5] - Ls[q + 2];
      const sp = rx * (dLa[q] - dLb[q]) + ry * (dLa[q + 1] - dLb[q + 1]) + rz * (dLa[q + 2] - dLb[q + 2]);
      const f = g * (kt * tw[i] + 0.5 * kb * sp), fx = f * kb3[q], fy = f * kb3[q + 1], fz = f * kb3[q + 2];
      fT[q - 3] += fx; fT[q - 2] += fy; fT[q - 1] += fz; fT[q + 3] -= fx; fT[q + 4] -= fy; fT[q + 5] -= fz;
    }
    for (let q = 0; q < N3; q++) { out[q] += fT[q]; fT[q] = 0; }
  }
  // used by the test that compares the force with a numerical gradient of this energy
  Y.bendEnergy = function () {
    measureTwist(); bendTargets(); let e = 0; const kb = P.bend / (h * h * h), kt = P.twist * P.bend / h;
    for (let i = 1; i < n - 1; i++) { const q = 3 * i; let s = 0; for (let c = 0; c < 3; c++) s += (x[q + c - 3] - 2 * x[q + c] + x[q + c + 3] - Ls[q + c]) ** 2; e += 0.5 * kb * s + 0.5 * kt * tw[i] * tw[i]; }
    return e;
  };
  Y.bendForce = function () {
    measureTwist(); bendTargets(); const f = new Float64Array(N3), kb = P.bend / (h * h * h);
    for (let i = 1; i < n - 1; i++) for (let c = 0; c < 3; c++) { const q = 3 * i + c, r = kb * (x[q - 3] - 2 * x[q] + x[q + 3] - Ls[q]); f[q - 3] -= r; f[q] += 2 * r; f[q + 3] -= r; }
    twistForce(f, 1); return f;
  };
  Y.carryFrames = () => carryFrames();

  // twist settles between substeps: one damped Newton step on (twist + bend mismatch), tridiagonal
  const ta = new Float64Array(E), tb = new Float64Array(E), tc = new Float64Array(E);
  function relaxTwist(dt) {
    measureTwist();
    const kb = P.bend / (h * h * h), kt = P.twist * P.bend / h, damp = P.twistDamp / dt;
    for (let e = 0; e < E; e++) { ta[e] = damp; tb[e] = 0; tc[e] = 0; }
    for (let i = 1; i < n - 1; i++) {
      const q = 3 * i, e0 = i - 1, e1 = i;
      ta[e0] += kt; ta[e1] += kt; tb[e0] -= kt;
      tc[e0] += kt * tw[i]; tc[e1] -= kt * tw[i];
      if (k1[i] === 0 && k2[i] === 0) continue;
      const rx = x[q - 3] - 2 * x[q] + x[q + 3] - Ls[q], ry = x[q - 2] - 2 * x[q + 1] + x[q + 4] - Ls[q + 1], rz = x[q - 1] - 2 * x[q + 2] + x[q + 5] - Ls[q + 2];
      tc[e0] += kb * (rx * dLa[q] + ry * dLa[q + 1] + rz * dLa[q + 2]);
      tc[e1] += kb * (rx * dLb[q] + ry * dLb[q + 1] + rz * dLb[q + 2]);
      const g = kb * (dLa[q] * dLa[q] + dLa[q + 1] * dLa[q + 1] + dLa[q + 2] * dLa[q + 2]);
      const gg = kb * (dLb[q] * dLb[q] + dLb[q + 1] * dLb[q + 1] + dLb[q + 2] * dLb[q + 2]);
      ta[e0] += 2 * g; ta[e1] += 2 * gg;
    }
    for (let e = 1; e < E; e++) { const m = tb[e - 1] / ta[e - 1]; ta[e] -= m * tb[e - 1]; tc[e] -= m * tc[e - 1]; }
    let next = 0;
    for (let e = E - 1; e >= 0; e--) {
      let a = (tc[e] - (e < E - 1 ? tb[e] * next : 0)) / ta[e]; next = a;
      if (a > 0.5) a = 0.5; else if (a < -0.5) a = -0.5;
      spin(e, a);
    }
  }
  // remember the present shape as the yarn's own bend (used once, when the knit is "blocked")
  Y.rememberBend = function (amount) {
    for (let i = 1; i < n - 1; i++) { // read the bend through the same two frames the force uses
      const q = 3 * i; k1[i] = 1; k2[i] = 0;
    }
    bendTargets(); const A = Ls.slice(); k1.fill(0); k2.fill(1); k2[0] = k2[n - 1] = 0; bendTargets();
    for (let i = 1; i < n - 1; i++) {
      const q = 3 * i, lx = x[q - 3] - 2 * x[q] + x[q + 3], ly = x[q - 2] - 2 * x[q + 1] + x[q + 4], lz = x[q - 1] - 2 * x[q + 2] + x[q + 5];
      const aa = A[q] * A[q] + A[q + 1] * A[q + 1] + A[q + 2] * A[q + 2];
      k1[i] = amount * (lx * A[q] + ly * A[q + 1] + lz * A[q + 2]) / aa;
      k2[i] = amount * (lx * Ls[q] + ly * Ls[q + 1] + lz * Ls[q + 2]) / aa;
    }
  };

  // ---- candidate pairs: every pair of segments that could touch soon ----
  // A pair is listed when the middles of its segments, each as last looked up, are within reach. A segment is looked up again
  // once it has moved a third of the skin, and only then, so yarn at rest costs nothing. Pairs keep their forces.
  const HB = 1 << 14, head = new Int32Array(HB), nextS = new Int32Array(E), prevS = new Int32Array(E), cell = new Int32Array(E), mid = new Float64Array(3 * E);
  const MAX = 96, adj = new Int32Array(E * MAX), deg = new Int32Array(E), dirty = new Uint8Array(E), todo = new Int32Array(E);
  let cap = 24 * n, np = 0, tick = 0; let pa = new Int32Array(cap), pb = new Int32Array(cap), seen = new Int32Array(cap);
  let lam = new Float64Array(cap), lt = new Float64Array(3 * cap), gap = new Float64Array(cap), su = new Float64Array(cap), sv = new Float64Array(cap); // su, sv: where along the two segments they touch
  Y.pairs = () => np; Y.nearCount = () => nn;
  let listOK = false;
  function clearPairs() { np = 0; deg.fill(0); head.fill(-1); cell.fill(-1); listOK = false; }
  clearPairs();
  function hash(a, b, c) { return ((a * 73856093) ^ (b * 19349663) ^ (c * 83492791)) & (HB - 1); }
  function unhook(e, k) { const o = e * MAX, m = --deg[e]; let j = o; while (adj[j] !== k) j++; adj[j] = adj[o + m]; }
  function rename(e, from, to) { let j = e * MAX; while (adj[j] !== from) j++; adj[j] = to; }
  function dropPair(k) {
    unhook(pa[k], k); unhook(pb[k], k); const l = --np; if (l === k) return;
    rename(pa[l], l, k); rename(pb[l], l, k); pa[k] = pa[l]; pb[k] = pb[l]; seen[k] = seen[l]; lam[k] = lam[l]; gap[k] = gap[l]; su[k] = su[l]; sv[k] = sv[l]; lt[3 * k] = lt[3 * l]; lt[3 * k + 1] = lt[3 * l + 1]; lt[3 * k + 2] = lt[3 * l + 2];
  }
  function addPair(a, b) {
    if (np === cap) { cap *= 2; const I = o => { const q = new Int32Array(cap); q.set(o); return q; }, F = (o, m) => { const q = new Float64Array(m * cap); q.set(o); return q; }; pa = I(pa); pb = I(pb); seen = I(seen); lam = F(lam, 1); lt = F(lt, 3); gap = F(gap, 1); su = F(su, 1); sv = F(sv, 1); }
    if (deg[a] === MAX || deg[b] === MAX) { if (!Y.contact) return; throw new Error('too many neighbours'); } // with contact off everything falls into one place; the list is for measuring then
    const k = np++; pa[k] = a; pb[k] = b; seen[k] = tick; lam[k] = lt[3 * k] = lt[3 * k + 1] = lt[3 * k + 2] = 0; adj[a * MAX + deg[a]++] = k; adj[b * MAX + deg[b]++] = k;
    gap[k] = Math.sqrt(closest(x, a, b)); su[k] = cp[0]; sv[k] = cp[1];
  }
  function updatePairs() {
    const reach = h * 1.03 + 1 + P.skin, inv = 1 / reach, r2 = reach * reach, lim = listOK ? P.skin * P.skin / 9 : -1, skip = Math.ceil(P.near / h); let m = 0; tick++;
    for (let e = 0; e < E; e++) {
      const q = 3 * e, a = 0.5 * (x[q] + x[q + 3]), b = 0.5 * (x[q + 1] + x[q + 4]), c = 0.5 * (x[q + 2] + x[q + 5]), u = a - mid[q], v_ = b - mid[q + 1], t = c - mid[q + 2];
      if (u * u + v_ * v_ + t * t <= lim) continue;
      mid[q] = a; mid[q + 1] = b; mid[q + 2] = c; dirty[e] = 1; todo[m++] = e;
      const H = hash(Math.floor(a * inv), Math.floor(b * inv), Math.floor(c * inv)); if (H === cell[e]) continue;
      if (cell[e] >= 0) { const p = prevS[e], g = nextS[e]; if (p >= 0) nextS[p] = g; else head[cell[e]] = g; if (g >= 0) prevS[g] = p; }
      cell[e] = H; prevS[e] = -1; nextS[e] = head[H]; if (head[H] >= 0) prevS[head[H]] = e; head[H] = e;
    }
    for (let z = 0; z < m; z++) {
      const e = todo[z], q = 3 * e, mx = mid[q], my = mid[q + 1], mz = mid[q + 2], cx = Math.floor(mx * inv), cy = Math.floor(my * inv), cz = Math.floor(mz * inv);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        for (let f = head[hash(cx + a, cy + b, cz + c)]; f >= 0; f = nextS[f]) {
          const g = 3 * f, dx = mx - mid[g], dy = my - mid[g + 1], dz = mz - mid[g + 2]; if (dx * dx + dy * dy + dz * dz >= r2) continue;
          const t = f - e; if ((t < 0 ? -t : t) <= skip || dirty[f] === 2) continue; // 2 = already done in this round
          let k = -1; for (let j = e * MAX, l = j + deg[e]; j < l; j++) if (pa[adj[j]] === f || pb[adj[j]] === f) { k = adj[j]; break; }
          if (k >= 0) seen[k] = tick; else if (t > 0) addPair(e, f); else addPair(f, e);
        }
      }
      for (let j = deg[e] - 1; j >= 0; j--) { const k = adj[e * MAX + j]; if (seen[k] !== tick) dropPair(k); }
      dirty[e] = 2;
    }
    for (let z = 0; z < m; z++) dirty[todo[z]] = 0;
    listOK = true;
    if (m) { if (near.length < cap) near = new Int32Array(cap); const far = 2 * Y.radius + NEAR; nn = 0; for (let k = 0; k < np; k++) if (gap[k] < far) near[nn++] = k; }
  }

  // closest points of two segments: returns squared distance, writes the two positions along them to cp
  const cp = new Float64Array(2);
  function closest(X, a, b) {
    const p = 3 * a, q = 3 * b;
    const ux = X[p + 3] - X[p], uy = X[p + 4] - X[p + 1], uz = X[p + 5] - X[p + 2];
    const vx = X[q + 3] - X[q], vy = X[q + 4] - X[q + 1], vz = X[q + 5] - X[q + 2];
    const rx = X[p] - X[q], ry = X[p + 1] - X[q + 1], rz = X[p + 2] - X[q + 2];
    const A = ux * ux + uy * uy + uz * uz, C = vx * vx + vy * vy + vz * vz, B = ux * vx + uy * vy + uz * vz;
    const D = ux * rx + uy * ry + uz * rz, F = vx * rx + vy * ry + vz * rz;
    const den = A * C - B * B;
    let s = den > 1e-9 * A * C ? (B * F - C * D) / den : 0.5; if (s < 0) s = 0; else if (s > 1) s = 1;
    let t = (B * s + F) / C;
    if (t < 0) { t = 0; s = -D / A; if (s < 0) s = 0; else if (s > 1) s = 1; }
    else if (t > 1) { t = 1; s = (B - D) / A; if (s < 0) s = 0; else if (s > 1) s = 1; }
    cp[0] = s; cp[1] = t;
    const x1 = rx + ux * s - vx * t, y1 = ry + uy * s - vy * t, z1 = rz + uz * s - vz * t;
    return x1 * x1 + y1 * y1 + z1 * z1;
  }

  // Where two segments touch, for the contact forces. Between almost parallel segments the closest spot can jump from one end to the
  // other on a hair's breadth of motion, and the push would jump with it. So the spot is drawn a little to where it was before.
  function touching(X, k) {
    const p = 3 * pa[k], q = 3 * pb[k], K = P.keepSpot;
    const ux = X[p + 3] - X[p], uy = X[p + 4] - X[p + 1], uz = X[p + 5] - X[p + 2], vx = X[q + 3] - X[q], vy = X[q + 4] - X[q + 1], vz = X[q + 5] - X[q + 2];
    const rx = X[p] - X[q], ry = X[p + 1] - X[q + 1], rz = X[p + 2] - X[q + 2];
    const A = ux * ux + uy * uy + uz * uz + K, C = vx * vx + vy * vy + vz * vz + K, B = ux * vx + uy * vy + uz * vz;
    const D = ux * rx + uy * ry + uz * rz - K * su[k], F = vx * rx + vy * ry + vz * rz + K * sv[k];
    let s = (B * F - C * D) / (A * C - B * B); if (s < 0) s = 0; else if (s > 1) s = 1;
    let t = (B * s + F) / C; if (t < 0) t = 0; else if (t > 1) t = 1;
    s = (B * t - D) / A; if (s < 0) s = 0; else if (s > 1) s = 1;
    su[k] = cp[0] = s; sv[k] = cp[1] = t;
    const a = rx + ux * s - vx * t, b = ry + uy * s - vy * t, c = rz + uz * s - vz * t; return a * a + b * b + c * c;
  }

  // the pairs close enough to touch during this step; refreshed after every step
  let near = new Int32Array(cap), nn = 0, touch = new Int32Array(cap), nt = 0; const NEAR = 0.4;
  function mayTouch() { // of those, the ones that push already or could have closed their gap with this step's move
    if (touch.length < cap) touch = new Int32Array(cap); nt = 0; const lim = 2 * Y.radius + 0.05;
    for (let r = 0; r < nn; r++) { const k = near[r]; if (lam[k] !== 0 || gap[k] <= lim + mv[pa[k]] + mv[pb[k]]) touch[nt++] = k; }
  }
  // how far each segment has moved in this step; two segments can't have closed a gap wider than both moves together
  const mv = new Float64Array(n);
  function moved() {
    let last = 0;
    for (let i = 0; i < n; i++) {
      const q = 3 * i, a = x[q] - xp[q], b = x[q + 1] - xp[q + 1], c = x[q + 2] - xp[q + 2], d = Math.sqrt(a * a + b * b + c * c);
      if (i > 0) mv[i - 1] = d > last ? d : last; last = d;
    }
  }
  // One sweep over the touching pairs. lam = push so far this step, lt = friction so far; both start from the last step.
  // start = true only re-applies the carried-over forces.
  let calm = 0, split = 1; // how many parts the present step is cut into; forces below are per part, so they scale with its square
  function contacts(rev, start) {
    const D = 2 * Y.radius, mu = P.mu, soft = P.soft, softMax = P.softMax, unit = split * split;
    const list = start ? near : touch, m = start ? nn : nt;
    for (let r = 0; r < m; r++) {
      const k = list[rev ? m - 1 - r : r]; if (start && lam[k] === 0) continue;
      const X = start ? xp : x, a = pa[k], b = pb[k];
      const d2 = touching(X, k); if (lam[k] === 0 && d2 >= D * D) continue;
      const s = cp[0], t = cp[1], s0 = 1 - s, t0 = 1 - t, p = 3 * a, q = 3 * b, d = Math.sqrt(d2) + 1e-12, g = 3 * k;
      const nx = (s0 * X[p] + s * X[p + 3] - t0 * X[q] - t * X[q + 3]) / d;
      const ny = (s0 * X[p + 1] + s * X[p + 4] - t0 * X[q + 1] - t * X[q + 4]) / d;
      const nz = (s0 * X[p + 2] + s * X[p + 5] - t0 * X[q + 2] - t * X[q + 5]) / d;
      const wa = w[a], wb = w[a + 1], wc = w[b], we = w[b + 1];
      let jx, jy, jz;
      if (start) {
        const tn = lt[g] * nx + lt[g + 1] * ny + lt[g + 2] * nz; lt[g] -= tn * nx; lt[g + 1] -= tn * ny; lt[g + 2] -= tn * nz;
        jx = lam[k] * nx + lt[g]; jy = lam[k] * ny + lt[g + 1]; jz = lam[k] * nz + lt[g + 2];
      } else {
        const W = wa * s0 * s0 + wb * s * s + wc * t0 * t0 + we * t * t; if (W === 0) continue;
        // wool gives a little under load, less and less, never more than softMax: rest distance = D - give(push)
        const f0 = lam[k] * unit, c0 = softMax + soft * f0, give = soft * softMax * f0 / c0, slope = soft * softMax * softMax / (c0 * c0) * unit;
        const rate = gap[k] < D - give ? P.recover : 1, from_ = rate < 1 ? gap[k] : 0; // old overlap comes out gradually
        let l = lam[k] + (from_ + rate * (D - give - from_) - d) / (W + rate * slope); if (l < 0) l = 0; // contact pushes, never pulls
        const dl = l - lam[k]; lam[k] = l;
        // friction: undo sliding since the start of this step, never more than mu times the push
        const ux = s0 * (x[p] - xp[p]) + s * (x[p + 3] - xp[p + 3]) - t0 * (x[q] - xp[q]) - t * (x[q + 3] - xp[q + 3]);
        const uy = s0 * (x[p + 1] - xp[p + 1]) + s * (x[p + 4] - xp[p + 4]) - t0 * (x[q + 1] - xp[q + 1]) - t * (x[q + 4] - xp[q + 4]);
        const uz = s0 * (x[p + 2] - xp[p + 2]) + s * (x[p + 5] - xp[p + 5]) - t0 * (x[q + 2] - xp[q + 2]) - t * (x[q + 5] - xp[q + 5]);
        const un = ux * nx + uy * ny + uz * nz, iw = 1 / W;
        let fx = lt[g] - (ux - un * nx) * iw, fy = lt[g + 1] - (uy - un * ny) * iw, fz = lt[g + 2] - (uz - un * nz) * iw;
        const f2 = fx * fx + fy * fy + fz * fz, lim = mu * l;
        if (f2 > lim * lim) { const c = lim / Math.sqrt(f2); fx *= c; fy *= c; fz *= c; }
        jx = fx - lt[g] + dl * nx; jy = fy - lt[g + 1] + dl * ny; jz = fz - lt[g + 2] + dl * nz;
        lt[g] = fx; lt[g + 1] = fy; lt[g + 2] = fz;
      }
      let c = wa * s0; x[p] += c * jx; x[p + 1] += c * jy; x[p + 2] += c * jz;
      c = wb * s; x[p + 3] += c * jx; x[p + 4] += c * jy; x[p + 5] += c * jz;
      c = wc * t0; x[q] -= c * jx; x[q + 1] -= c * jy; x[q + 2] -= c * jz;
      c = we * t; x[q + 3] -= c * jx; x[q + 4] -= c * jy; x[q + 5] -= c * jz;
    }
  }

  // ---- the yarn's own thickness limits its bend: the inside of a turn can't be tighter than the yarn is thick ----
  // Two edges meet at every point. In a turn of radius R their outer ends are 2h cos(turn/2) apart; they may not come closer than
  // that value for R = P.minBend. A push along the strand only, one-sided, carried over like the contact pushes.
  const lb = new Float64Array(n);
  function bendLimit(start) {
    const a = Math.atan(h / (2 * P.minBend)), lim = 2 * h * Math.cos(a), lim2 = lim * lim, X = start ? xp : x;
    for (let i = 1; i < n - 1; i++) {
      if (w[i] === 0) continue; // the fold at the edge of the grip is the fingers' doing
      const q = 3 * i, dx = X[q + 3] - X[q - 3], dy = X[q + 4] - X[q - 2], dz = X[q + 5] - X[q - 1], d2 = dx * dx + dy * dy + dz * dz;
      if (lb[i] === 0 && (start || d2 >= lim2)) continue;
      const wa = w[i - 1], wb = w[i + 1], W = wa + wb, d = Math.sqrt(d2) + 1e-12; if (W === 0) continue;
      let l = lb[i], dl = l; if (!start) { l += (lim - d) / W; if (l < 0) l = 0; dl = l - lb[i]; lb[i] = l; }
      const a_ = wa * dl / d, b_ = wb * dl / d;
      x[q - 3] -= a_ * dx; x[q - 2] -= a_ * dy; x[q - 1] -= a_ * dz; x[q + 3] += b_ * dx; x[q + 4] += b_ * dy; x[q + 5] += b_ * dz;
    }
  }

  // ---- things in the scene: a round rod along x, and the table. Contact and friction only ----
  const lr = new Float64Array(n), ltr = new Float64Array(N3), lg = new Float64Array(n), ltg = new Float64Array(N3);
  function push(i, dx, dy, dz, depth, L, LT, mu, start) { // depth > 0: overlapping by that much
    const q = 3 * i; let l = L[i], fx = LT[q], fy = LT[q + 1], fz = LT[q + 2], dl = l;
    if (!start) {
      l = Math.max(0, l + depth); dl = l - L[i]; L[i] = l;
      const ux = x[q] - xp[q], uy = x[q + 1] - xp[q + 1], uz = x[q + 2] - xp[q + 2], un = ux * dx + uy * dy + uz * dz;
      fx -= ux - un * dx; fy -= uy - un * dy; fz -= uz - un * dz;
      const f2 = fx * fx + fy * fy + fz * fz, lim = mu * l;
      if (f2 > lim * lim) { const c = lim / Math.sqrt(f2); fx *= c; fy *= c; fz *= c; }
      const ox = LT[q], oy = LT[q + 1], oz = LT[q + 2]; LT[q] = fx; LT[q + 1] = fy; LT[q + 2] = fz; fx -= ox; fy -= oy; fz -= oz;
    }
    x[q] += dl * dx + fx; x[q + 1] += dl * dy + fy; x[q + 2] += dl * dz + fz;
  }
  function scene(start) {
    const R = Y.rod, r = Y.radius, X = start ? xp : x;
    if (R) {
      const lim = R.r + r;
      for (let i = 0; i < n; i++) {
        const q = 3 * i, dy = X[q + 1] - R.y, dz = X[q + 2] - R.z;
        if (lr[i] === 0 && (start || dy > lim || dy < -lim || dz > lim || dz < -lim)) continue;
        if (w[i] === 0) continue;
        const cx = X[q] < R.x0 ? R.x0 : X[q] > R.x1 ? R.x1 : X[q], dx = X[q] - cx;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12;
        if (lr[i] === 0 && d >= lim) continue;
        push(i, dx / d, dy / d, dz / d, lim - d, lr, ltr, P.muRod, start);
        if (lr[i] === 0) ltr[q] = ltr[q + 1] = ltr[q + 2] = 0;
      }
    }
    const gy = Y.groundY + r;
    for (let i = 0; i < n; i++) {
      const dep = gy - x[3 * i + 1]; if (w[i] === 0 || (lg[i] === 0 && (start || dep <= 0))) continue;
      push(i, 0, 1, 0, dep, lg, ltg, P.muTable, start);
      if (lg[i] === 0) ltg[3 * i] = ltg[3 * i + 1] = ltg[3 * i + 2] = 0;
    }
  }

  // ---- length: all segments solved together, exactly, along the chain ----
  const nx_ = new Float64Array(E), ny_ = new Float64Array(E), nz_ = new Float64Array(E);
  const sa = new Float64Array(E), sb = new Float64Array(E), sc = new Float64Array(E);
  function pullAgain() { // last step's tension, along the segments as they lay at the start of this step
    for (let e = 0; e < E; e++) {
      const q = 3 * e, dx = xp[q + 3] - xp[q], dy = xp[q + 4] - xp[q + 1], dz = xp[q + 5] - xp[q + 2], i = Y.tension[e] / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const a = w[e] * i, b = w[e + 1] * i; x[q] += a * dx; x[q + 1] += a * dy; x[q + 2] += a * dz; x[q + 3] -= b * dx; x[q + 4] -= b * dy; x[q + 5] -= b * dz;
    }
  }
  // The first solve of a step (X = xp) measures along the directions at the start of the step, so a large carried-over
  // pull can never flip a segment round; the later ones use the present directions.
  function stretch(X) {
    for (let e = 0; e < E; e++) {
      const q = 3 * e, dx = X[q + 3] - X[q], dy = X[q + 4] - X[q + 1], dz = X[q + 5] - X[q + 2];
      let L = Math.sqrt(dx * dx + dy * dy + dz * dz); const i = 1 / L;
      if (X !== x) L = ((x[q + 3] - x[q]) * dx + (x[q + 4] - x[q + 1]) * dy + (x[q + 5] - x[q + 2]) * dz) * i;
      nx_[e] = dx * i; ny_[e] = dy * i; nz_[e] = dz * i;
      sa[e] = w[e] + w[e + 1] + P.give; sc[e] = L - h;
      if (sa[e] === 0) { sa[e] = 1; sc[e] = 0; } // both ends in the hand
      if (e > 0) {
        const o = -w[e] * (nx_[e] * nx_[e - 1] + ny_[e] * ny_[e - 1] + nz_[e] * nz_[e - 1]);
        const m = o / sa[e - 1]; sa[e] -= m * o; sc[e] -= m * sc[e - 1]; sb[e - 1] = o;
      }
    }
    let nl = 0;
    for (let e = E - 1; e >= 0; e--) {
      const l = (sc[e] - (e < E - 1 ? sb[e] * nl : 0)) / sa[e]; nl = l; Y.tension[e] += l;
      const q = 3 * e, a = w[e] * l, b = w[e + 1] * l;
      x[q] += a * nx_[e]; x[q + 1] += a * ny_[e]; x[q + 2] += a * nz_[e];
      x[q + 3] -= b * nx_[e]; x[q + 4] -= b * ny_[e]; x[q + 5] -= b * nz_[e];
    }
  }

  // ---- measuring, on the real positions after every step ----
  Y.resetStats = function () {
    Y.stats = { minDist: Infinity, minMargin: Infinity, maxMove: 0, maxStretch: 0, maxSquash: 0, minDistT: 0, maxMoveT: 0, maxStretchT: 0, minBend: Infinity, minBendT: 0, minBendAt: 0, minBendGrip: Infinity };
  };
  Y.resetStats();
  function measure() {
    const S = Y.stats; let mm = 0;
    for (let i = 0; i < N3; i += 3) {
      const a = x[i] - xp[i], b = x[i + 1] - xp[i + 1], c = x[i + 2] - xp[i + 2], d = a * a + b * b + c * c; if (d > mm) mm = d;
    }
    if (!(x[0] + x[N3 >> 1] + x[N3 - 1] < 1e12)) S.broken = true; // NaN never passes a check quietly
    mm = Math.sqrt(mm); if (mm > S.maxMove) { S.maxMove = mm; S.maxMoveT = Y.time; }
    for (let e = 0; e < E; e++) {
      const q = 3 * e, dx = x[q + 3] - x[q], dy = x[q + 4] - x[q + 1], dz = x[q + 5] - x[q + 2];
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz) / h - 1;
      if (r > S.maxStretch) { S.maxStretch = r; S.maxStretchT = Y.time; } if (-r > S.maxSquash) S.maxSquash = -r;
    }
    let sharp = -1, at = 0, grip = -1; // tightest bend: largest tan^2 of half the turn, at free points and at held ones
    for (let i = 1; i < n - 1; i++) {
      const p = 3 * i - 3, q = 3 * i, c = tg[p] * tg[q] + tg[p + 1] * tg[q + 1] + tg[p + 2] * tg[q + 2], k = (1 - c) / (1 + c);
      if (w[i] === 0) { if (k > grip) grip = k; } else if (k > sharp) { sharp = k; at = i; }
    }
    sharp = h / (2 * Math.sqrt(Math.max(1e-12, sharp))); if (sharp < S.minBend) { S.minBend = sharp; S.minBendT = Y.time; S.minBendAt = at; }
    if (grip >= 0) S.minBendGrip = Math.min(S.minBendGrip, h / (2 * Math.sqrt(Math.max(1e-12, grip))));
    // Distances between parts that are not neighbours, over every candidate pair. "margin" is the proof that nothing
    // crossed in this step: moving in straight lines, two segments that end a distance d apart can only have touched
    // or crossed if some pair of their ends moved at least d relative to each other. margin = d - that move, must stay > 0.
    const D = 2 * Y.radius, far = D + NEAR; let now = Infinity, best = S.minMargin * D; nn = 0;
    if (near.length < cap) near = new Int32Array(cap);
    moved();
    for (let k = 0; k < np; k++) {
      const a = pa[k], b = pb[k], both = mv[a] + mv[b], least = gap[k] - both;
      if (least > D + 0.1 && least - both > best && lam[k] === 0) { gap[k] = least; if (least < far) near[nn++] = k; continue; } // still apart: keep a safe lower bound
      const d2 = closest(x, a, b); if (d2 < now) now = d2;
      const d = Math.sqrt(d2); gap[k] = d;
      if (d < far) near[nn++] = k; else if (lam[k] !== 0) lam[k] = lt[3 * k] = lt[3 * k + 1] = lt[3 * k + 2] = 0;
      if (d - 2 * mm >= best) continue;
      let rel = 0;
      for (let u = 0; u < 2; u++) for (let y = 0; y < 2; y++) {
        const p = 3 * (a + u), q = 3 * (b + y);
        const dx = x[p] - xp[p] - x[q] + xp[q], dy = x[p + 1] - xp[p + 1] - x[q + 1] + xp[q + 1], dz = x[p + 2] - xp[p + 2] - x[q + 2] + xp[q + 2];
        const r = dx * dx + dy * dy + dz * dz; if (r > rel) rel = r;
      }
      const m = d - Math.sqrt(rel); if (m < best) { best = m; S.minMargin = m / D; S.minMarginT = Y.time; }
    }
    now = Math.sqrt(now) / D; Y.nowMin = now;
    if (now < S.minDist) { S.minDist = now; S.minDistT = Y.time; }
  }

  // One step of fixed length, cut into equal parts when the last one showed large forces or speeds. The choice depends only
  // on the strand's own state, so the same start always gives the same motion.
  Y.step = function (dt) {
    let big = 0, fast = 0; const u = split * split;
    for (let e = 0; e < E; e++) { const a = Y.tension[e]; if (a > big) big = a; else if (-a > big) big = -a; }
    for (let k = 0; k < nn; k++) if (lam[near[k]] > big) big = lam[near[k]];
    for (let q = 0; q < N3; q += 3) { const a = v[q] * v[q] + v[q + 1] * v[q + 1] + v[q + 2] * v[q + 2]; if (a > fast) fast = a; }
    const need = Math.min(P.maxParts, Math.max(1, Math.sqrt(big * u / P.maxForce), Math.sqrt(fast) * dt / P.maxMove));
    let parts = Math.ceil(need); // more parts at once, fewer only after a calm while
    if (parts >= split) calm = 0; else if (need < 0.9 * (split - 1) && ++calm > 12) { parts = split - 1; calm = 0; } else parts = split;
    if (parts !== split) { const f = u / (parts * parts); for (let e = 0; e < E; e++) Y.tension[e] *= f; for (let k = 0; k < np; k++) lam[k] *= f; for (let k = 0; k < 3 * np; k++) lt[k] *= f;
      for (let i = 0; i < n; i++) { lr[i] *= f; lg[i] *= f; lb[i] *= f; } for (let q = 0; q < N3; q++) { ltr[q] *= f; ltg[q] *= f; } split = parts; }
    const h0 = split > 1 ? hx.slice() : null; let hs = null;
    if (h0) { hs = new Float64Array(N3); for (let i = 0; i < n; i++) if (w[i] === 0) for (let q = 3 * i; q < 3 * i + 3; q++) hs[q] = x[q]; }
    for (let k = 1; k <= split; k++) {
      if (h0) for (let i = 0; i < n; i++) if (w[i] === 0) for (let q = 3 * i; q < 3 * i + 3; q++) hx[q] = hs[q] + (h0[q] - hs[q]) * k / split;
      part(dt / split); Y.parts++; if (Y.afterPart) Y.afterPart(); // hook for the outside check only
    }
    Y.steps++; Y.time = Y.steps * dt;
  };
  function part(dt) {
    if (dt !== fdt || P.bend !== fbend) { factor(dt); fdt = dt; fbend = P.bend; }
    xp.set(x);
    updatePairs();
    const drag = Math.exp(-P.drag * dt), g = -P.gravity * dt * dt;
    twistForce(x, dt * dt / h); // mass per point is 1, bend is per unit of mass per length
    for (let q = 0; q < N3; q += 3) { x[q] += v[q] * dt * drag; x[q + 1] += v[q + 1] * dt * drag + g; x[q + 2] += v[q + 2] * dt * drag; }
    pullAgain(); bendLimit(true); if (Y.contact) contacts(0, true); scene(true);
    for (let i = 0; i < n; i++) if (w[i] === 0) { const q = 3 * i; x[q] = hx[q]; x[q + 1] = hx[q + 1]; x[q + 2] = hx[q + 2]; }
    bendSolve();
    for (let k = 0; k < P.iters; k++) {
      stretch(k === 0 ? xp : x); if (k === 0) { moved(); mayTouch(); }
      bendLimit(false);
      if (Y.contact) contacts(k & 1, false);
      scene(false);
    }
    stretch(x);
    const inv = 1 / dt;
    for (let i = 0; i < N3; i++) v[i] = (x[i] - xp[i]) * inv;
    carryFrames(); bendTargets(); relaxTwist(dt); measureTwist(); bendTargets();
    measure();
  }
  // tension where the hand's points meet the free yarn, in the force unit of an uncut step
  Y.pullOnHand = function () { let m = 0; for (let e = 0; e < E; e++) if ((w[e] === 0) !== (w[e + 1] === 0) && Y.tension[e] > m) m = Y.tension[e]; return m * split * split; };
  // everything needed to put the strand back exactly as it lay: points, remembered bend, twist, tension and contact forces
  Y.save = function () {
    const u = split * split, c = [], g = []; for (let q = 0; q < N3; q++) if (Math.abs(v[q]) > 1) throw new Error('save at rest only'); // forces are stored for an uncut step
    for (let k = 0; k < np; k++) if (lam[k] > 0) c.push(pa[k], pb[k], u * lam[k], u * lt[3 * k], u * lt[3 * k + 1], u * lt[3 * k + 2], su[k], sv[k]);
    for (let i = 0; i < n; i++) if (lr[i] > 0) g.push(i, u * lr[i], u * ltr[3 * i], u * ltr[3 * i + 1], u * ltr[3 * i + 2]);
    return { n, h, x: Array.from(x), k1: Array.from(k1), k2: Array.from(k2), tw: Array.from(Y.frameAngles()), ten: Array.from(Y.tension, q => u * q), touch: c, onRod: g };
  };
  Y.load = function (s) {
    x.set(s.x); xp.set(s.x); v.fill(0); k1.set(s.k1); k2.set(s.k2); w.fill(1); Y.tension.set(s.ten); lam.fill(0); lt.fill(0); lr.fill(0); ltr.fill(0); lg.fill(0); ltg.fill(0); lb.fill(0);
    clearPairs(); Y.initFrames(s.tw); bendTargets(); Y.time = 0; Y.steps = 0; Y.parts = 0; split = 1; calm = 0; Y.resetStats(); fdt = -1;
    updatePairs();
    for (let j = 0; j < s.touch.length; j += 8) {
      const a = s.touch[j]; for (let i = a * MAX, l = i + deg[a]; i < l; i++) { const k = adj[i]; if (pa[k] === a && pb[k] === s.touch[j + 1]) { lam[k] = s.touch[j + 2]; su[k] = s.touch[j + 6]; sv[k] = s.touch[j + 7]; for (let c = 0; c < 3; c++) lt[3 * k + c] = s.touch[j + 3 + c]; } }
    }
    for (let j = 0; j < s.onRod.length; j += 5) { const i = s.onRod[j]; lr[i] = s.onRod[j + 1]; for (let c = 0; c < 3; c++) ltr[3 * i + c] = s.onRod[j + 2 + c]; }
  };
  // call after changing which points the hand holds, or after setting x directly
  Y.changed = () => { listOK = false; fdt = -1; };
  return Y;
}
