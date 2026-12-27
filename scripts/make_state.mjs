// Makes the resting start of the scarf: knitted pattern -> thicken and block lying weightless -> hang -> rest. Same solver as the page.
// node make_state.mjs <out.json> [params overrides] [pattern overrides]
import fs from 'node:fs'; import { makePattern } from './pattern.mjs'; import { Yarn, loopsInPlace, params } from './lib.mjs';
const [,, out = 'state.json', over = '{}', pat = '{}'] = process.argv;
const O = { cols: 14, rows: 20, W: 4.6, C: 3.6, H: 6.2, A: 0.75, D: 0.75, ext: 0.5, rodR: 1.25, h: 0.8, tail: 90, side: 13, start: 14, ground: -92, block: 0.85, rest: 8, muGrow: 0, ...JSON.parse(pat) };
const p = makePattern(O), Q = { ...params, ...JSON.parse(over) }, P = { ...Q, drag: 30, mu: 0 }, g = P.gravity, dt = 1 / 1440;
const t0 = Date.now(), Y = Yarn(p.n, O.h, P); Y.x.set(p.x); Y.initFrames(null); Y.rememberBend(0.9); Y.rod = p.rod; Y.groundY = O.ground;
const say = l => { const s = Y.stats; let k = 0; for (const q of Y.v) k += q * q; console.log(l, 't', Y.time.toFixed(1), 'min', s.minDist.toFixed(3), 'margin', s.minMargin.toFixed(3), 'stretch%', (100 * s.maxStretch).toFixed(3), 'rms', Math.sqrt(k / Y.n).toFixed(3), 'bend', s.minBend.toFixed(3), 'wall', ((Date.now() - t0) / 1000).toFixed(0) + ' s', 'loops', loopsInPlace(Y, p.ranges, p.cols, p.rows)); Y.resetStats(); };
const run = (sec, f) => { const m = Math.round(sec / dt); for (let i = 0; i < m; i++) { if (f) f(i / m); Y.step(dt); } };
// 1. lying weightless, as on a blocking board: the yarn grows to full thickness, then friction comes on, then it remembers its bend
P.gravity = 0; P.mu = O.muGrow; run(0.6, a => { Y.radius = 0.3 + 0.2 * a; }); Y.radius = 0.5; run(0.3); say('thickened');
P.mu = Q.mu; run(0.3); Y.rememberBend(O.block); say('blocked');
// 2. hung on the needle: weight comes on slowly, then it rests
run(0.6, a => { P.gravity = g * a; }); P.gravity = g; run(0.6); say('hung'); P.drag = Q.drag; run(O.rest); say('rested');
const rowsAt = []; for (let r = 0; r < p.rows; r += Math.max(1, (p.rows - 1) / 4 | 0)) { let a = 1e9, b = -1e9, yy = 0, m = 0; for (let i = p.ranges[2 * Math.min(r * p.cols, (r + 1) * p.cols - 1)], k = 0; k < p.cols; k++) for (let q = p.ranges[2 * (r * p.cols + k)]; q <= p.ranges[2 * (r * p.cols + k) + 1]; q++) { a = Math.min(a, Y.x[3 * q]); b = Math.max(b, Y.x[3 * q]); yy += Y.x[3 * q + 1]; m++; } rowsAt.push(`row ${r}: ${(b - a).toFixed(0)} wide at ${(yy / m).toFixed(0)}`); }
console.log(rowsAt.join(', '), '| strand', (p.n - 1) * O.h | 0);
fs.writeFileSync(out, JSON.stringify({ ...Y.save(), ranges: Array.from(p.ranges), cols: p.cols, rows: p.rows, rod: p.rod, ground: O.ground, pattern: O }));
