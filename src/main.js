// ---------------------------------------------------------------------------
// Page: loads the resting scarf, moves the hand, moves the camera, draws, answers checks().
// ?pull=last (default) | first | 0      which end the hand takes, or nobody touches it
// ?release=8                            the hand lets go for good after so many seconds
// ?contact=0                            yarn no longer feels yarn (needle and table still do); nobody pulls unless ?pull is given
// ?mu=0.35 ?speed=1 ?seed=7919          friction, hand speed as a share of the film's, other small differences in the hand's aim
// ?cam=film|wide|close|side|table|pile  ?still=1
// ---------------------------------------------------------------------------
const Q = new URLSearchParams(location.search), DT = 1 / 1440;
const unpack = (b64, T) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
const S = { ...STATE, ...STAGE }; for (const k of ['x', 'k1', 'k2', 'tw', 'ten', 'touch', 'onRod']) S[k] = unpack(STATE[k], Float64Array);
const P = { ...PARAMS }; if (Q.has('mu')) P.mu = +Q.get('mu');
const Y = Yarn(S.n, S.h, P); Y.rod = S.rod; Y.groundY = S.ground; Y.contact = Q.get('contact') !== '0';
const pull = Q.get('pull') || (Y.contact ? 'last' : '0'), pace = +(Q.get('speed') || 1), release = +(Q.get('release') || 1e9);
const base = pull === 'first' ? HAND_OTHER_END : HAND, plan = { ...base, seed: +(Q.get('seed') || base.seed), speed: t => pace * base.speed(t) };
let mark, markT, hand, notFree;
function reset() {
  Y.load(S); Y.w.fill(1); hand = Hand(Y, plan, P.strength); if (pull === '0') hand.stop(); Y.changed(); mark = Y.x.slice(); markT = 0; notFree = 0; seen = 0;
  hand.onGrip = held => { const [a, b] = knittedPart(Y, S.ranges, S.cols, S.rows); if (held.some(i => i >= a && i <= b)) notFree++; }; // measuring only
}
function step() { if (Y.steps * DT >= release && !hand.open) hand.stop(); hand.move(DT); Y.step(DT); inFrame(); hand.after(); }
let seen; // measuring only: for how long the yarn in the hand was inside the film's frame (16:9)
function inFrame() {
  const g = hand.holding(), t = Y.steps * DT - FILM.lead; if (!g.length || t < 0) return;
  const c = FILM.camera(t), i = 3 * g[g.length >> 1], f = [0, 1, 2].map(k => c.at[k] - c.eye[k]), l = Math.hypot(...f), z = f.map(k => k / l), s = Math.hypot(z[0], z[2]), r = [-z[2] / s, 0, z[0] / s];
  const u = [r[1] * z[2] - r[2] * z[1], r[2] * z[0] - r[0] * z[2], r[0] * z[1] - r[1] * z[0]], d = [0, 1, 2].map(k => Y.x[i + k] - c.eye[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], w = dot(d, z), h = Math.tan(c.fov / 2) * w;
  if (w > 0 && Math.abs(dot(d, u)) < h && Math.abs(dot(d, r)) < h * 16 / 9) seen += DT;
}

const canvas = document.getElementById('c'), draw = Q.has('photo') ? () => {} : Renderer(canvas, Y, S); // ?photo=1: waits for window.photo(), see photo.js
if (Q.has('photo')) window.photo = Photo(canvas, S);
const LEAD = Q.get('cam') && Q.get('cam') !== 'film' ? 0 : FILM.lead; // the film opens with the hand already pulling: solver time = film time + LEAD
const camera = t => FILM.still[Q.get('cam')] || FILM.camera(t);

let manual = false;
// same t, same frame: whole solver steps from 0; going back starts again from 0
window.seek = t => { manual = true; const k = Math.round((t + LEAD) / DT); if (k < Y.steps) reset(); while (Y.steps < k) step(); draw(camera(t)); };
window.advance = seconds => window.seek(Y.steps * DT - LEAD + seconds);
window.markDrift = () => { mark = Y.x.slice(); markT = Y.steps * DT; };

// every number below is measured from the strand as it is now, or kept as the worst value since t = 0
window.checks = () => {
  const x = Y.x, n = Y.n, s = Y.stats; let len = 0, pieces = 1, now = 0;
  for (let e = 0; e < n - 1; e++) { const l = Math.hypot(x[3 * e + 3] - x[3 * e], x[3 * e + 4] - x[3 * e + 1], x[3 * e + 5] - x[3 * e + 2]); len += l; now = Math.max(now, Math.abs(l / Y.h - 1)); if (!(l < 1.5 * Y.h)) pieces++; }
  let drift = 0, sq = 0, at = 0, sp = 0; for (let i = 0; i < n; i++) { const d = Math.hypot(x[3 * i] - mark[3 * i], x[3 * i + 1] - mark[3 * i + 1], x[3 * i + 2] - mark[3 * i + 2]); sq += d * d; if (d > drift) { drift = d; at = i; } sp = Math.max(sp, Math.hypot(Y.v[3 * i], Y.v[3 * i + 1], Y.v[3 * i + 2])); }
  const nowD = allPairsDistance(Y);
  return {
    pieces, points: n, restLength: (n - 1) * Y.h, length: len, stretchNow: now, largestStretch: s.maxStretch, largestSquash: s.maxSquash,
    smallestDistance: Math.min(s.minDist, nowD), smallestDistanceNow: nowD, largestStep: s.maxMove, crossingMargin: Math.min(s.minMargin, nowD),
    tightestBend: s.minBend, tightestBendInGrip: s.minBendGrip,
    loopsInPlace: loopsInPlace(Y, S.ranges, S.cols, S.rows), loopsStillKnitted: knittedPart(Y, S.ranges, S.cols, S.rows)[2], loopsTotal: S.cols * (S.rows - 1), seconds: Y.steps * DT, solverSteps: Y.steps,
    drift, driftAtPoint: at, driftRms: Math.sqrt(sq / n), driftSince: markT, fastestPoint: sp, broken: !!s.broken, neighboursWithin: Math.ceil(P.near / Y.h) + 1, contact: Y.contact, friction: P.mu, pull,
    grips: hand.grips, gripsNotFree: notFree, secondsHandInFrame: +seen.toFixed(3), handTravelled: hand.travelled, hardestPull: hand.most, scarfWeight: n * P.gravity * DT * DT, partsUsed: Y.parts,
  };
};
reset(); draw(camera(0));
if (!Q.has('still') && !Q.has('photo')) (function live() { if (manual) return; const t0 = performance.now(); for (let k = 0; k < 24 && performance.now() - t0 < 26; k++) step(); draw(camera(Y.steps * DT - LEAD)); requestAnimationFrame(live); })();
