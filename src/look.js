// The look: light, colours, lens, and how much detail a frame needs. One set of numbers for the whole film.
const LOOK = {
  plyC: 0.255, plyR: 0.320, fuzz: 1.0, slub: 1.0, tint: 0.10, // plies: how far from the middle, how thick; stray fibres; slubs, thin spots and tufts; how much single fibres differ
  dye: [[0.70, 0.585, 0.475], [0.655, 0.43, 0.30], [0.55, 0.245, 0.135], [0.42, 0.108, 0.062], [0.25, 0.040, 0.038]], // madder: deep at the loose end, fading to undyed wool at the needle
  gloss: [0.035, 0.6, 0.90, 6.5], wall: [0.135, 0.150, 0.148], exposure: 0.52, grain: 0.022, vignette: 0.22,
  window: { at: [-265, -15, 60], w: 150, h: 370, light: [7.4, 6.55, 5.4] }, // one tall window in the wall on the left, the same for every shot
  room: d => { const up = 0.5 + 0.5 * d[1], f = 0.5 + 0.5 * d[2]; return [0.75 + 0.35 * f - 0.25 * up, 0.68 + 0.40 * f - 0.08 * up, 0.60 + 0.46 * f + 0.12 * up].map(v => v * 0.74); },
  lint: [0, 18, 34], // where lint lies on the table: x, z, how far
};
// How much detail a frame needs, from the size of the yarn in the picture (pixels per thickness at 1080 lines).
// Everything changes smoothly with the camera: fibres grow in and out through their width. px: fibres per ply, their width; two kinds of stray fibres per 1.6 of yarn, their width
const DETAIL = [[8, 26, 0.050, 8, 20, 0.024], [23, 64, 0.026, 18, 44, 0.013], [50, 115, 0.0165, 26, 30, 0.009]];
const detail = cam => {
  const px = (cam.lines || 1080) / 2 / (Math.tan(cam.fov / 2) * Math.hypot(...cam.eye.map((v, k) => v - cam.at[k]))), l = Math.log(px); let i = 0; while (i < DETAIL.length - 2 && px > DETAIL[i + 1][0]) i++;
  const [a, b] = [DETAIL[i], DETAIL[i + 1]], f = Math.min(1, Math.max(0, (l - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0])))), at = k => Math.exp(Math.log(a[k]) + f * (Math.log(b[k]) - Math.log(a[k])));
  return { px, fibres: at(1), hairA: at(3), hairB: at(4), width: [0.36, at(2), at(5)], K: px > 26 ? 16 : 8, step: 1 };
};
