// The bending and twisting force must equal minus the gradient of one energy. Random bent, twisted strand, central differences.
import { Yarn, params } from '../scripts/lib.mjs';
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
const n = 24, h = 0.8, Y = Yarn(n, h, { ...params }); let d = [1, 0, 0];
for (let i = 1; i < n; i++) { d = d.map(c => c + 0.9 * rnd()); const L = Math.hypot(...d); d = d.map(c => c / L); for (let c = 0; c < 3; c++) Y.x[3 * i + c] = Y.x[3 * i - 3 + c] + h * d[c]; }
const ang = Float64Array.from({ length: n - 1 }, () => 1.2 * rnd()); Y.initFrames(ang);
for (let i = 1; i < n - 1; i++) { Y.k1[i] = 0.5 * rnd(); Y.k2[i] = 0.5 * rnd(); }
const f = Y.bendForce().slice(), x0 = Y.x.slice(), m0 = Y.m1.slice(), t0 = Y.tg.slice(), eps = 1e-5;
const E = (q, s) => { Y.x.set(x0); Y.m1.set(m0); Y.tg.set(t0); Y.x[q] += s; Y.carryFrames(); return Y.bendEnergy(); };
let err = 0, size = 0; for (let q = 0; q < 3 * n; q++) { const g = -(E(q, eps) - E(q, -eps)) / (2 * eps); err = Math.max(err, Math.abs(g - f[q])); size = Math.max(size, Math.abs(g)); }
console.log(`largest force ${size.toExponential(3)}, largest error ${err.toExponential(3)}, relative ${(err / size).toExponential(2)}`);
