// The pulls and rests behind the numbers in the front page's table, in plain Node, each in its own process.
// node checks/all.mjs            everything, two at a time (long: each one follows thousands of points for thousands of steps)
// node checks/all.mjs try        the same runs cut to a twentieth of a second, only to see that they start
// node checks/all.mjs hold_60s other_end     only these       AT_ONCE=4 node checks/all.mjs     more at a time
// Results go to checks/out/. The ones that belong to the film are in checks/results/.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), state = path.join(here, '..', 'src', 'state.json'), args = process.argv.slice(2), short = args[0] === 'try', only = short ? [] : args, out = path.join(here, 'out');
const RUNS = {
  hold_60s: [60, { end: 'none', rest: 5 }],
  let_go_at_8s: [20, { release: 8, rest: 11 }],
  other_end: [8, { end: 'first' }],
  no_contact: [4, { contact: 0 }],
  'seed1_pace0.95': [22.55, { pace: 0.95, hand: { seed: 101 } }],
  'seed2_pace1.1': [22.55, { pace: 1.1, hand: { seed: 202 } }],
  seed3_to_the_right: [22.55, { hand: { seed: 303, to: [45, -228, 30] } }],
  seed4_to_the_front: [22.55, { hand: { seed: 404, to: [5, -215, 70], reach: [0, -135, 30] } }],
  seed5_from_the_left: [22.55, { hand: { seed: 505, to: [-45, -236, 24], reach: [-30, -140, 16] } }],
  seed6_rough_hand: [22.55, { pace: 1.05, hand: { seed: 606, jitter: 12 } }],
};
for (const n of only) if (!RUNS[n]) { console.error(`no run called ${n}. There are: ${Object.keys(RUNS).join(', ')}`); process.exit(2); }
fs.mkdirSync(out, { recursive: true }); const names = only.length ? only : Object.keys(RUNS); let next = 0, failed = 0;
const run = name => new Promise(ok => { const [seconds, options] = RUNS[name], c = spawn(process.execPath, [path.join(here, 'pull.mjs'), state, name, String(short ? 0.05 : seconds), JSON.stringify(options)]); let o = '', e = '';
  c.stdout.on('data', d => o += d); c.stderr.on('data', d => e += d); c.on('close', code => { fs.writeFileSync(path.join(out, name + '.txt'), o + (e ? '\n--- progress\n' + e : '')); if (code || /CROSSED/.test(o)) failed++; console.log(code ? `${name}: stopped with an error\n${e}` : o.trim()); ok(); }); });
await Promise.all(Array.from({ length: +(process.env.AT_ONCE || 2) }, async () => { while (next < names.length) await run(names[next++]); })); process.exit(failed ? 1 : 0);
