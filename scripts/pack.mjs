// Puts solver, measuring, drawing, page code and the stored resting shape into one file: node pack.mjs <state.json> <out.html>
import fs from 'node:fs'; import path from 'node:path'; import { here } from './lib.mjs';
const [,, st = path.join(here, 'state.json'), out = path.join(here, '..', 'index.html')] = process.argv, s = JSON.parse(fs.readFileSync(st));
const b64 = a => Buffer.from(Float64Array.from(a).buffer).toString('base64'), rd = f => fs.readFileSync(path.join(here, f), 'utf8');
const state = { n: s.n, h: s.h, cols: s.cols, rows: s.rows, rod: s.rod, ground: s.ground, ranges: s.ranges }; for (const k of ['x', 'k1', 'k2', 'tw', 'ten', 'touch', 'onRod']) state[k] = b64(s[k]);
const js = `'use strict';\n${rd('solver.js')}\n${rd('hand.js')}\n${rd('measure.js')}\n${rd('render.js')}\n${rd('film.js')}\n${rd('wool.js')}\n${rd('look.js')}\n${rd('photo.js')}\nconst PARAMS = ${JSON.stringify(JSON.parse(rd('params.json')))};\n// The resting scarf: made by build/tools/make_state.mjs with the solver above, from build/tools/pattern.mjs.\nconst STATE = ${JSON.stringify(state)};\n${rd('main.js')}`;
fs.writeFileSync(out, `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>One strand</title>\n<style>html,body{margin:0;height:100%;background:#1a1816;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style>\n</head>\n<body>\n<canvas id="c"></canvas>\n<script>\n${js}\n</script>\n</body>\n</html>\n`);
console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
