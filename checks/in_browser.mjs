// The checks in the real page, in the recorder's browser setup: node checks/in_browser.mjs <hold|unravel|nocontact|first|letgo|same> [folder for shapes, twice a second]
import { flags } from '../scripts/chrome.mjs'; import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { fileURLToPath } from 'node:url'; const here = path.dirname(fileURLToPath(import.meta.url));
const [,, what, dir] = process.argv, page_ = path.resolve(process.env.PAGE || path.join(here, '..', 'index.html')), results = process.env.OUT || path.join(here, 'out'); // PAGE, OUT: another page, another folder for the results
const J = { hold: ['pull=0', 60, 5], unravel: ['pull=last', 22.05, 0.5], nocontact: ['contact=0', 4, 0.5], first: ['pull=first', 8, 1], letgo: ['pull=last&release=8', 20, 1] }[what];
fs.mkdirSync(results, { recursive: true }); const b = await chromium.launch({ headless: true, args: flags });
const p = await b.newPage({ viewport: { width: 480, height: 270 } }), errors = []; p.setDefaultTimeout(0); p.on('pageerror', e => errors.push(e.message)); p.on('request', r => { if (!r.url().startsWith('file:')) errors.push('network: ' + r.url()); });
const open = q => p.goto(pathToFileURL(page_).href + '?still=1&' + q), f = (v, d) => v === undefined || v === null ? v : +v.toFixed(d);
const slim = c => ({ t: f(c.seconds, 2), loops: c.loopsInPlace, knitted: c.loopsStillKnitted, d: f(c.smallestDistance, 4), margin: f(c.crossingMargin, 4), step: f(c.largestStep, 4), stretchPct: f(100 * c.largestStretch, 4), bend: f(c.tightestBend, 3), length: f(c.length, 4), drift: f(c.drift, 5), speed: f(c.fastestPoint, 4), pull: f(c.hardestPull, 2), grips: c.grips, notFree: c.gripsNotFree, handInFrame: c.secondsHandInFrame });
const t0 = Date.now(), rows = [], out = path.join(results, what + '.txt'), say = l => { rows.push(l); fs.writeFileSync(out, rows.join('\n') + '\n'); console.log(l); };
if (what === 'same') { // the same film time gives the same points and the same picture: straight there, after a jump back, and frame by frame
  await open(''); const sum = () => p.evaluate(() => { let h = 5381; const u = new Uint32Array(Y.x.buffer); for (const v of u) h = (Math.imul(h, 33) ^ v) >>> 0; const g = document.getElementById('c').toDataURL(); let q = 5381; for (let i = 0; i < g.length; i++) q = (Math.imul(q, 33) ^ g.charCodeAt(i)) >>> 0; return h + ' ' + q + ' ' + g.length; });
  const N = +(process.env.FRAMES || 36), T = N / 30; /* whole film frames, so all three ways end at the same moment */ await p.evaluate(t => seek(t), T); const a = await sum(); await p.evaluate(() => seek(0.03)); await p.evaluate(t => seek(t), T); const c = await sum(); await p.evaluate(() => seek(0)); for (let k = 0; k <= N; k++) await p.evaluate(t => seek(t), k / 30); const d = await sum();
  say(JSON.stringify({ direct: a, afterJumpBack: c, frameByFrame: d, identical: a === c && c === d }));
} else {
  const [q, secs, every] = J; await open(q); if (what === 'hold') await p.evaluate(() => markDrift());
  let marked = false; for (let k = 0; k * every <= secs + 1e-9; k++) { const t = k * every; for (let z = Math.max(0, t - every) + 0.25; z <= t + 1e-9 || Math.abs(z - t) < 1e-9; z += 0.25) await p.evaluate(s => window.seek(s - LEAD), z);
    say(Object.entries(slim(await p.evaluate(() => window.checks()))).map(([k, v]) => k + ' ' + v).join('  ')); if (what === 'letgo' && t >= 11 && !marked) { marked = true; await p.evaluate(() => markDrift()); say('drift is measured from here, 3 s after letting go'); }
    if (dir && what === 'unravel') fs.writeFileSync(path.join(dir, `f${String(k).padStart(3, '0')}.json`), JSON.stringify({ x: await p.evaluate(() => Array.from(Y.x)) })); }
  if (secs % every > 1e-9) { await p.evaluate(s => window.seek(s - LEAD), secs); const c = await p.evaluate(() => window.checks()); say(Object.entries(slim(c)).map(([k, v]) => k + ' ' + v).join('  ')); }
  fs.writeFileSync(path.join(results, what + '.json'), JSON.stringify(await p.evaluate(() => window.checks()), null, 1));
}
say(`${what} ${((Date.now() - t0) / 1000).toFixed(0)} s of computing, Chromium ${b.version()}, ${errors.length ? errors.join('; ') : 'no page errors, no network'}`); await b.close(); if (errors.length) process.exitCode = 1;
