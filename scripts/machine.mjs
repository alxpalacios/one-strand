// What the machine has left: memory and disk. Mac: the system's own words; elsewhere only free memory.
import { execFileSync } from 'node:child_process'; import os from 'node:os'; import fs from 'node:fs';
const ask = (c, a) => { try { return execFileSync(c, a, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } };
export function memory() { // our: this job's own processes, MB; swap: MB in use; level: 1 fine, 2 tight, 4 used up (as macOS says it)
  if (process.platform !== 'darwin') return { our: null, swap: null, level: os.freemem() < 300e6 ? 4 : 1, text: `free memory ${(os.freemem() / 1e6).toFixed(0)} MB` };
  const rows = ask('ps', ['-axo', 'pid=,ppid=,rss=']).trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)), mine = new Set([process.pid]); for (let more = true; more;) { more = false; for (const [p, q] of rows) if (mine.has(q) && !mine.has(p)) { mine.add(p); more = true; } }
  const our = rows.reduce((a, [p, , r]) => a + (mine.has(p) ? r / 1024 : 0), 0), swap = +(ask('sysctl', ['-n', 'vm.swapusage']).match(/used = ([\d.]+)M/) || [0, 0])[1], level = +ask('sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']) || 1;
  return { our, swap, level, text: `our memory ${our.toFixed(0)} MB, swap ${swap.toFixed(0)} MB, system says ${{ 1: 'fine', 2: 'tight', 4: 'USED UP' }[level] || level}` }; }
export const freeGB = dir => { const s = fs.statfsSync(dir); return s.bavail * s.bsize / 1e9; };
