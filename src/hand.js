// The hand: pulls the yarn hand over hand. It closes on whatever yarn lies nearest to a place in space, carries that short
// piece to another place, lets go, and a moment later closes again. It knows nothing about loops, rows or points in the knit.
// It has limited strength: as the pull on the yarn nears `strength` it slows, at `strength` it stands still.
function Hand(Y, plan, strength) {
  const x = Y.x, w = Y.w, n = Y.n, rnd = (s => () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1)(plan.seed || 7919);
  const jig = p => p.map(c => c + (plan.jitter || 0) * rnd());
  let held = [], off = null, from = null, to = null, d = 0, L = 1, wait = 0, t = 0, v = 0, stall = 0, place = plan.first || plan.reach, done = false;
  const H = { most: 0, grips: 0, travelled: 0, holding: () => held, log: [], open: false,
    close(p) { // the nearest point of the yarn to this place, if it is within reach, and the yarn a finger's width either side
      let best = plan.within * plan.within, at = -1;
      for (let i = 0; i < n; i++) { const a = x[3 * i] - p[0], b = x[3 * i + 1] - p[1], c = x[3 * i + 2] - p[2], q = a * a + b * b + c * c; if (q < best) { best = q; at = i; } }
      if (at < 0) return false;
      const k = Math.round(plan.width / 2 / Y.h); held = []; for (let i = Math.max(0, at - k); i <= Math.min(n - 1, at + k); i++) held.push(i);
      off = new Float64Array(3 * held.length); held.forEach((i, j) => { w[i] = 0; for (let c = 0; c < 3; c++) off[3 * j + c] = x[3 * i + c]; });
      from = [x[3 * at], x[3 * at + 1], x[3 * at + 2]]; to = jig(plan.to); L = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]); d = 0; v = 0; stall = 0;
      H.grips++; if (H.onGrip) H.onGrip(held); Y.changed(); return true;
    },
    letGo() { for (const i of held) w[i] = 1; held = []; wait = 0; place = jig(plan.reach); Y.changed(); },
    move(dt) {
      t += dt; const speed = plan.speed(t); if (H.open) return;
      if (!held.length) { wait += dt; if (wait >= plan.gap && !done && !H.close(place) && wait > plan.patience) done = true; if (!held.length) return; }
      const f = Y.pullOnHand(), room = (strength - f) / (0.4 * strength), up = speed / 0.08 * dt; if (f > H.most) H.most = f;
      const want = Math.min(speed, 0.15 * speed + (L - d) * 24); // eases into the end of the stroke
      v = Math.min(want, v + up); const go = v * (room < 0 ? 0 : room > 1 ? 1 : room) * dt; d += go; H.travelled += go; stall = go < 0.1 * v * dt ? stall + dt : 0;
      held.forEach((i, j) => { for (let c = 0; c < 3; c++) Y.hx[3 * i + c] = off[3 * j + c] + d * (to[c] - from[c]) / L; });
      if (d >= L - 0.5 || stall > 0.4) H.next = true;
    },
    after() { if (H.next) { H.next = false; H.letGo(); } },
    stop() { if (held.length) H.letGo(); H.open = true; }, finished: () => done };
  return H;
}
// The film's hand. Places in thicknesses, x to the right, y up, z towards the viewer; the needle is at 0, 0, 0.
// It works below the scarf: closes on the hanging yarn, pulls it down, and lets it fall on the table.
const HAND = { first: [-12, -140, 6], reach: [0, -140, 14], to: [2, -236, 24], within: 45, width: 5.6, gap: 0.05, patience: 0.6, jitter: 4, seed: 7919,
  speed: t => { const a = Math.min(1, Math.max(0, (t - 3.5) / 4)); return 60 + 420 * a * a * (3 - 2 * a); } };
// The other end, where the knitting began: hangs behind the needle on the left. One long pull to the left.
const HAND_OTHER_END = { ...HAND, first: [-33, -10, -2], to: [-900, -30, 90], jitter: 0, speed: t => 150 };
