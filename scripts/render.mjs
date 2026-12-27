// Makes the film's pictures in pieces. Stop it at any time and give the same command again: pictures that are there are skipped.
//   node render.mjs <page.html> <folder with solve.mjs's files> <folder for pictures> <first frame> <last frame> [options as JSON]
//   w, h: size (1920, 1080)   n: renders per picture (64)   minutes: stop after so long (18)   rest: instead of stopping, pause so many minutes and go on
//   every: only every so many-th frame, for previews (1)     only: [12, 99] just these frames     jpeg: 0.92 writes jpg instead of png, for drafts
//   strict: stop as soon as a picture fails twice, memory is used up or the disk has less than so many GB   fresh: a new browser after so many pictures   report: a line about time, memory and disk after so many pictures
//   look: changes to LOOK     software: true allows a machine without a graphics card (very slow)
// Works on Windows (Direct3D) and on a Mac (Metal). Ends with an error code if any picture could not be made.
import { flags } from './chrome.mjs'; import { memory, freeGB } from './machine.mjs'; import { chromium } from 'playwright'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [,, page, shapes, out, first, last, opt = '{}'] = process.argv, o = { w: 1920, h: 1080, n: 64, minutes: 18, rest: 0, every: 1, ...JSON.parse(opt) }, info = JSON.parse(fs.readFileSync(path.join(shapes, 'info.json')));
const four = k => String(k).padStart(4, '0'), pic = k => path.join(out, `p${four(k)}.${o.jpeg ? 'jpg' : 'png'}`), sleep = ms => new Promise(r => setTimeout(r, ms)); fs.mkdirSync(out, { recursive: true });
const whole = f => { if (!fs.existsSync(f)) return false; const s = fs.statSync(f).size; if (s < 1000) return false; const d = fs.openSync(f, 'r'), e = Buffer.alloc(8); fs.readSync(d, e, 0, 8, s - 8); fs.closeSync(d); return o.jpeg ? e[6] === 0xff && e[7] === 0xd9 : e.toString('latin1', 0, 4) === 'IEND'; }; // a picture cut off halfway doesn't count
// one set of pictures = one page, one motion, one size: refuse to mix
const mark = JSON.stringify({ page: fs.statSync(page).size, w: o.w, h: o.h, n: o.n, look: o.look || null, jpeg: o.jpeg || 0, machine: process.platform + ' ' + process.arch, frames: info.frames, motion: info.stats }), mf = path.join(out, 'made_with.json');
if (fs.existsSync(mf) && fs.readFileSync(mf, 'utf8') !== mark) { console.error('This folder holds pictures made with another page, motion, size or computer. Use a new folder.'); process.exit(2); } fs.writeFileSync(mf, mark);
let b, p; const bad = [], start = async () => {
  b = await chromium.launch({ headless: true, args: flags });
  p = await b.newPage({ viewport: { width: o.w, height: o.h } }); p.setDefaultTimeout(0); p.on('pageerror', e => bad.push('page error: ' + e.message)); p.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) bad.push('network: ' + q.url()); }); await p.goto(pathToFileURL(path.resolve(page)).href + '?photo=1');
  const gpu = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g && g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu) && !o.software) throw new Error('no graphics card in use: ' + gpu); return gpu; };
const t0 = Date.now(); const parent = process.ppid; let made = 0, skipped = 0, failed = 0, stop = '', from = Date.now(), young = 0, since = Date.now(), ms = 0; console.log('graphics:', await start());
for (const k of o.only || Array.from({ length: Math.floor((+last - +first) / o.every) + 1 }, (_, i) => +first + i * o.every)) {
  if (whole(pic(k))) { skipped++; continue; } const f = path.join(shapes, `f${four(k)}.bin`); if (!fs.existsSync(f)) { console.error('no strand for frame', k); failed++; if (o.strict) { stop = 'no strand for picture ' + k; break; } continue; }
  if (o.strict) { if (process.ppid !== parent) { stop = 'the job that started this is gone'; break; } const gb = freeGB(out); if (gb < o.strict) { stop = `only ${gb.toFixed(1)} GB left on the disk`; break; }
    if (memory().level >= 4) { console.log(`frame ${k}: memory used up, ${memory().text}. Closing the browser and waiting a minute`); await b.close(); await sleep(o.wait ?? 60000); if (memory().level >= 4) { stop = 'memory is used up: ' + memory().text + '. Close other programs'; break; } await start(); young = 0; } }
  if (o.fresh && young >= o.fresh) { await b.close(); await start(); young = 0; }
  if (Date.now() - since > o.minutes * 60000) { if (!o.rest) { console.log(`stopped after ${o.minutes} minutes at frame ${k}: give the same command again to go on`); break; } await b.close(); await sleep(o.rest * 60000); await start(); since = Date.now(); }
  for (let attempt = 1; ; attempt++) try {
    const r = await p.evaluate(async ([s, pts, t, dt, n, w, h, seed, look, jpeg]) => { FILM.use(w / h); const a = await photo(s, pts, [0, 1, 2].map(j => FILM.shot(t + j * dt)), n, w, h, seed, look); return [a, document.getElementById('c').toDataURL(jpeg ? 'image/jpeg' : 'image/png', jpeg)]; }, [fs.readFileSync(f).toString('base64'), info.n, k / info.fps, 1 / info.fps / 4, o.n, o.w, o.h, k + 1, o.look, o.jpeg]);
    fs.writeFileSync(pic(k) + '.part', Buffer.from(r[1].split(',')[1], 'base64')); fs.renameSync(pic(k) + '.part', pic(k)); made++; young++; ms += r[0].ms; if (o.report && made % o.report === 0) { console.log(`picture ${k}: ${((Date.now() - from) / o.report / 1000).toFixed(1)} s a picture over the last ${o.report}, ${memory().text}, disk ${freeGB(out).toFixed(1)} GB free`); from = Date.now(); } if (made < 3 || k % 10 === 0) console.log('frame', k, JSON.stringify(r[0])); break;
  } catch (e) { console.error(`frame ${k}, try ${attempt}: ${String(e.message).split('\n')[0]}`); await b.close().catch(() => {}); if (attempt === 2) { failed++; if (o.strict) stop = `picture ${k} failed twice`; else await start(); break; } await sleep(3000); await start(); young = 0; }
  if (stop) break;
}
await b.close().catch(() => {}); if (stop) console.log('STOPPED: ' + stop + '. Everything made so far is kept: give the same command again to go on'); console.log(bad.length ? bad.join('\n') : 'no page errors, no network'); console.log(`made ${made}, already there ${skipped}, failed ${failed}, ${((Date.now() - t0) / 60000).toFixed(1)} minutes, ${made ? (ms / made / 1000).toFixed(1) : 0} s per picture`); process.exit(stop ? 3 : failed || bad.length ? 1 : 0);
