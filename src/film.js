// ---------------------------------------------------------------------------
// The film's camera: one unbroken move. It follows the clock only and never looks at the strand.
// Each key: film time, where the camera is, what it looks at, how much it sees (vertical angle in radians),
// how much nearer than that place it is sharp, and how much of the stored half frame the shutter is open (it opens and closes softly).
// Two shapes of picture, two sets of keys: 16:9 and 4:5. Same motion, same clock.
// ---------------------------------------------------------------------------
// What stands around the yarn: the wall's place (z), the pegs the needle lies on (x). Drawn only; the yarn never gets there (measured, see the report).
const STAGE = { wall: -30, pegs: [-35.5, 35.5] };
const FILM = (() => {
  const shapes = {
    wide: [
      [0, [-4.1, -111.1, 41.6], [-2.4, -112.3, 0], 0.46, 5.5, 0.35],
      [1.19, [2.6, -110.9, 42.7], [3.6, -112.1, 0], 0.46, 5.3, 0.35],
      [2.37, [5.9, -108.9, 43.8], [6.1, -110.2, 0], 0.46, 4.5, 0.35],
      [3.56, [-1.2, -106.5, 44.8], [-1.6, -107.8, 0], 0.46, 4.5, 0.35],
      [4.61, [2.5, -90.8, 102.1], [0.5, -91.8, 0], 0.48, 4, 0.35],
      [5.86, [9.9, -49, 223], [1, -49, 0], 0.5, 3, 0.35],
      [8.62, [6.5, -55.2, 129], [0, -59, 0], 0.5, 3, 0.35],
      [10.84, [5.1, -39.3, 101.7], [0, -42.4, 0], 0.5, 3, 0.35],
      [12.82, [4.8, -22.5, 95.8], [0, -25.4, 0], 0.5, 3, 0.35],
      [14.46, [5.7, -5.4, 113.4], [0, -8.8, 0], 0.5, 3, 0.35],
      [15.72, [6.6, -14.4, 132.8], [0, -21, 0], 0.5, 3, 0.28],
      [16.41, [14.2, -32.6, 269.4], [1, -51, 6], 0.5, 2, 0.18],
      [16.73, [20.3, -113.9, 289.5], [1, -180, 14], 0.5, 0, 0.18],
      [17.37, [32.4, -178.1, 137.1], [2, -239, 20], 0.45, 3, 0.18],
      [20.5, [36.5, -193.5, 114.1], [2, -247.5, 21], 0.41, 4, 0.3],
    ],
    tall: [
      [0, [-5.1, -110.6, 55.5], [-2.9, -112.3, 0], 0.46, 5.5, 0.35],
      [1.19, [3, -110.4, 56.9], [4.3, -112.1, 0], 0.46, 5.3, 0.35],
      [2.37, [7.1, -108.4, 58.3], [7.4, -110.2, 0], 0.46, 4.5, 0.35],
      [3.56, [-1.3, -106, 59.8], [-1.9, -107.8, 0], 0.46, 4.5, 0.35],
      [4.61, [3, -88.2, 122.6], [0.5, -89.4, 0], 0.48, 4, 0.35],
      [5.86, [11, -49, 250.4], [1, -49, 0], 0.5, 3, 0.35],
      [8.62, [7.2, -53.1, 144.7], [0, -57.4, 0], 0.5, 3, 0.35],
      [10.84, [5.9, -37.3, 117.3], [0, -40.8, 0], 0.5, 3, 0.35],
      [12.82, [5.7, -20.2, 113.4], [0, -23.6, 0], 0.5, 3, 0.35],
      [14.46, [8.6, -9.8, 172], [0, -15, 0], 0.5, 3, 0.35],
      [15.72, [10.9, -15.1, 218.8], [0, -26, 0], 0.5, 3, 0.28],
      [16.41, [15.6, -36.5, 298.6], [1, -57, 6], 0.5, 2, 0.18],
      [16.81, [24.9, -97.9, 355.9], [1, -180, 14], 0.5, 0, 0.18],
      [17.62, [43.2, -156.5, 178.6], [2, -239, 20], 0.45, 3, 0.18],
      [20.5, [54.8, -164.8, 163.6], [2, -247.5, 21], 0.41, 4, 0.3],
    ],
  }; let keys = shapes.wide, lines = 1080;
  const at = (t, pick, c) => { // smooth through all keys (cubic, with flattened slopes at both ends)
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const v = k => { const q = pick(keys[k]); return c === undefined ? q : q[c]; }, T = k => keys[k][0];
    const d = k => (v(k + 1) - v(k)) / (T(k + 1) - T(k)), m = k => k <= 0 || k >= keys.length - 1 || d(k) * d(k - 1) <= 0 ? 0 : Math.sign(d(k)) * Math.min(Math.abs(v(k + 1) - v(k - 1)) / (T(k + 1) - T(k - 1)), 3 * Math.abs(d(k)), 3 * Math.abs(d(k - 1))); // never past a key and back
    const h = T(i + 1) - T(i), u = Math.min(1, Math.max(0, (t - T(i)) / h)), a = v(i), b = v(i + 1), p = m(i) * h, q = m(i + 1) * h;
    return a + p * u + (3 * (b - a) - 2 * p - q) * u * u + (2 * (a - b) + p + q) * u * u * u;
  };
  // The shutter stays open longer in the close-up, where the yarn crosses the most of the picture; it eases to the keys' value while the camera moves back.
  const opening = t => { if (t >= 5) return null; const u = Math.max(0, (t - 3.5) / 1.5); return 0.6 + (0.35 - 0.6) * u * u * (3 - 2 * u); };
  return {
    lead: 0.55, length: 20.5, shapes,
    use: a => { [keys, lines] = a < 1 ? [shapes.tall, 1350] : [shapes.wide, 1080]; }, // the picture's shape: 16:9, or 4:5 for phones
    shot: t => { const c = FILM.camera(t); return { ...c, focus: Math.hypot(...c.eye.map((v, k) => v - c.at[k])) - at(t, k => k[4]), lens: 1.3, lines, shutter: { open: opening(t) ?? at(t, k => k[5] ?? 0.35), soft: 1 } }; },
    camera: t => ({ eye: [0, 1, 2].map(c => at(t, k => k[1], c)), at: [0, 1, 2].map(c => at(t, k => k[2], c)), fov: at(t, k => k[3]) }),
    still: { wide: { eye: [14, -36, 172], at: [5, -39, 0], fov: 0.5 }, close: { eye: [-6, -62, 50], at: [-1, -64, 0], fov: 0.46 }, side: { eye: [150, -30, 90], at: [0, -38, 0], fov: 0.5 }, table: { eye: [-30, 40, 300], at: [-60, -50, 20], fov: 0.6 }, pile: { eye: [-130, -30, 214], at: [-142, -84, 88], fov: 0.44 }, needle: { eye: [-6, 4, 62], at: [-4, -6, 0], fov: 0.46 } },
  };
})();
