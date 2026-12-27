// The film's motion, once: takes the solver, the hand and the scarf OUT OF the page, runs the pull and stores where the strand is, three times per film frame
// (when the shutter opens, halfway, when it closes; the shutter is open for half a frame). The pictures are made from these files, so film and checks share one motion.
// node solve.mjs <page.html> <folder> <frames> [fps]      Writes f0000.bin: 3 x places (Float32) and 3 x twist direction (Int16). info.json: numbers, and which point the hand holds in each frame (-1: none). Files that exist are kept.
import fs from 'node:fs'; import path from 'node:path';
const [,, page, dir, frames = '600', fps = '30'] = process.argv, html = fs.readFileSync(page, 'utf8'), js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const T = new Function(js.slice(0, js.indexOf('const canvas = document')).replace('location.search', "'?pull=last'") + '\nreset(); return { Y, S, step, hand: () => hand, lead: FILM.lead, loops: () => knittedPart(Y, S.ranges, S.cols, S.rows)[2] };')(), { Y, S } = T, n = S.n;
fs.mkdirSync(dir, { recursive: true }); const per = 1440 / +fps, half = per / 2, lead = Math.round(T.lead * 1440), t0 = Date.now(), name = k => path.join(dir, `f${String(k).padStart(4, '0')}.bin`);
const to = s => { while (Y.steps < s) { T.step(); if (Y.stats.minMargin <= 0 || Y.stats.broken) throw new Error('the strand crossed itself at step ' + Y.steps); } };
const held = []; for (let k = 0; k < +frames; k++) { const buf = Buffer.alloc(3 * n * 12 + 3 * n * 6);
  for (let j = 0; j < 3; j++) { to(lead + k * per + j * half / 2); for (let i = 0; i < 3 * n; i++) { buf.writeFloatLE(Y.x[i], j * n * 12 + 4 * i); buf.writeInt16LE(Math.round(32767 * (i < 3 * (n - 1) ? Y.m1[i] : 0)), 3 * n * 12 + j * n * 6 + 2 * i); } }
  const g = T.hand().holding(); held.push(g.length ? g[g.length >> 1] : -1);
  if (!fs.existsSync(name(k))) { fs.writeFileSync(name(k) + '.part', buf); fs.renameSync(name(k) + '.part', name(k)); }
  if (k % 30 === 0) console.log(`frame ${k} loops ${T.loops()} smallest ${Y.stats.minDist.toFixed(3)} margin ${Y.stats.minMargin.toFixed(3)} ${((Date.now() - t0) / 1000).toFixed(0)} s`); }
fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify({ n, h: S.h, rod: S.rod, ground: S.ground, frames: +frames, fps: +fps, lead: T.lead, stats: { ...Y.stats }, hand: { grips: T.hand().grips, most: T.hand().most }, held, node: process.version, machine: process.platform + ' ' + process.arch }, null, 1));
