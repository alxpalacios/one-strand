// ---------------------------------------------------------------------------
// The photo look. Reads the strand, never changes it.
// The yarn is drawn as what it is: three plies twisted round each other, each made of many separate fibres (thin ribbons with their own
// place, crimp and tint), plus stray fibres that stick out. Where two strands press together the fibres give way, up to the middle.
// One picture is the average of many plain renders. Each of them has its own point on the window, its own piece of the room's light,
// its own point on the lens and its own spot inside the pixel. Soft shadows, dark folds, focus and smooth edges all come from that average.
// ---------------------------------------------------------------------------
function Wool(canvas, scene, LOOK, K = 16) {
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) throw new Error('WebGL2 with float targets is needed');
  const KP = K + 1, PER = Math.floor(4080 / KP), TW = PER * KP; // a chunk: one fibre over 2 solver segments in K pieces; PER chunks per row of the texture
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
#define KP ${KP}
#define PER ${PER}
const float PI = 3.14159265;
uint hu(uint x){ x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16); }
float rnd(uint a, uint b){ return float(hu(a * 747796405u + hu(b + 2891336453u))) / 4294967295.0; }
float n1(uint seed, float x){ float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); uint k = uint(int(i) + 100000); return mix(rnd(seed, k), rnd(seed, k + 1u), f) * 2.0 - 1.0; }
float h2(vec2 p){ return rnd(uint(int(floor(p.x)) + 70000), uint(int(floor(p.y)) + 70000)); }
float n2(vec2 p){ vec2 f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h2(p), h2(p + vec2(1, 0)), f.x), mix(h2(p + vec2(0, 1)), h2(p + 1.0), f.x), f.y); }
float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int i = 0; i < 5; i++) { a += w * n2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; w *= 0.5; } return a; }
`;
  function prog(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, HEAD + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); } return { p, u };
  }
  const FULL = `void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(q, 0.0, 1.0); }`;

  // --- 1. where every fibre runs -------------------------------------------------------------------------------------------------------
  const fibreP = prog(FULL, `
layout(location = 0) out vec4 oP; layout(location = 1) out vec4 oN;
uniform sampler2D uPos, uDir, uNb, uGrp; uniform int uN, uF, uFib, uHairA, uTotal; uniform float uPlyC, uPlyR, uFuzz, uSlub, uGround; uniform vec3 uLint;
vec3 P(int i){ i = clamp(i, 0, uN - 1); return texelFetch(uPos, ivec2(i & 1023, i >> 10), 0).xyz; }
vec3 D(int i){ i = clamp(i, 0, uN - 2); return texelFetch(uDir, ivec2(i & 1023, i >> 10), 0).xyz; }
void line(float s, out vec3 c, out vec3 t, out vec3 u, out vec3 v){ // the solver's strand as a smooth curve, with its own twist
  s = clamp(s, 0.0, float(uN - 1) - 0.001); int i = int(s); float f = s - float(i); vec3 a = P(i - 1), b = P(i), d = P(i + 1), e = P(i + 2);
  if (i == 0) a = 2.0 * b - d; if (i == uN - 2) e = 2.0 * d - b;
  c = 0.5 * (2.0 * b + (d - a) * f + (2.0 * a - 5.0 * b + 4.0 * d - e) * f * f + (3.0 * b - a - 3.0 * d + e) * f * f * f);
  t = normalize(d - a + 2.0 * (2.0 * a - 5.0 * b + 4.0 * d - e) * f + 3.0 * (3.0 * b - a - 3.0 * d + e) * f * f + 1e-6);
  u = f < 0.5 ? mix(D(i - 1), D(i), f + 0.5) : mix(D(i), D(i + 1), f - 0.5); u = normalize(u - dot(u, t) * t); v = cross(t, u); }
vec3 onSeg(vec3 p, vec3 a, vec3 b){ vec3 d = b - a; return a + d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); }
vec3 squeeze(vec3 p, vec3 c, float s, float soft){ // fibres give way to the strand next door: nobody gets past the middle between the two
  int i = clamp(int(s), 0, uN - 2); vec4 nb = texelFetch(uNb, ivec2(i & 1023, i >> 10), 0);
  for (int k = 0; k < 4; k++) { int b = int(nb[k]); if (b < 0) continue; vec3 q = onSeg(p, P(b), P(b + 1)); float e = distance(p, q);
    for (int j = -2; j <= 2; j++) if (j != 0) { vec3 r = onSeg(p, P(b + j), P(b + j + 1)); float g = distance(p, r); if (g < e) { e = g; q = r; } }
    float x = distance(p, c) - e; p += (p - q) / max(e, 0.05) * 0.25 * (x + sqrt(x * x + soft * soft)) * (1.0 - smoothstep(1.35, 1.7, distance(c, q))); } // fades out before the neighbour leaves the list, so nothing jumps
  return p; }
float slub(float x){ return uSlub * (0.42 * smoothstep(0.42, 0.88, n1(71u, x * 0.13)) - 0.20 * smoothstep(0.35, 0.85, n1(72u, x * 0.10))); } // hand-spun: thick here, thin there
float tuft(float s){ return uSlub * smoothstep(0.50, 0.92, n1(63u, s * 0.075)); }
void lint(int f, float a, out vec3 p, out vec3 n, out float tint, out float where_){ // what falls off wool lies about on the table: single fibres and a few small tufts
  uint q = hu(uint(f) * 7919u + 17u); bool ball = rnd(q, 1u) < 0.45; uint b = ball ? uint(rnd(q, 2u) * 9.0) + 50000u : q; float an = rnd(b, 3u) * 6.2832, rr = uLint.z * (0.35 + 1.0 * rnd(b, 4u)), sz = ball ? 0.35 + 0.5 * rnd(b, 5u) : 0.0;
  vec2 c = uLint.xy + rr * vec2(cos(an), 0.75 * sin(an)); if (ball) c += sz * (vec2(rnd(q, 6u), rnd(q, 7u)) - 0.5) * 1.6; float h = rnd(q, 8u) * 6.2832, len = ball ? 0.5 + 1.0 * rnd(q, 9u) : 0.6 + 2.6 * rnd(q, 9u) * rnd(q, 10u), turn = (rnd(q, 11u) - 0.5) * (ball ? 9.0 : 3.6), x = a - 0.5, w = h + turn * x + 0.5 * sin(6.0 * x + 40.0 * rnd(q, 12u));
  p = vec3(c.x + len * x * cos(w), uGround + 0.02 + (ball ? sz * 0.55 * rnd(q, 13u) * (1.0 - 2.0 * x * x) + 0.05 : 0.10 * rnd(q, 13u) * abs(sin(3.0 * x + 5.0 * rnd(q, 14u)))), c.y + len * x * sin(w)); n = vec3(0, 1, 0); tint = rnd(q, 15u) * 2.0 - 1.0; where_ = float(uN) * (ball ? rnd(b, 16u) : rnd(q, 16u)); }
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy); int k = px.x % KP, ch = px.y * PER + px.x / KP; if (ch >= uTotal) discard; int g = ch / uF, f = ch % uF;
  float s0 = texelFetch(uGrp, ivec2(g & 1023, g >> 10), 0).x, a = float(k) / float(KP - 1); uint id = f < uFib ? uint(f) : f < uFib + uHairA ? uint(f - uFib) + 1000u : uint(f - uFib - uHairA) + 2000u; vec3 c, t, u, v, p, n; float tint = 0.0;
  if (s0 < 0.0) { float at_; lint(f, a, p, n, tint, at_); if (f < 3) p = vec3(0.0, uGround - 50.0, 0.0); oP = vec4(p, at_); oN = vec4(n, tint); return; }
  if (f < uFib) { // a fibre inside one of the three plies (the first three are the plies' cores)
    float L = float(uN - 1), cut = 2.4 * rnd(id, 40u) * rnd(id, 41u) + (f < 3 ? 1.6 : 0.0), s = clamp(s0 + 2.0 * a, cut, L - cut), x = s * 0.8, fray = 1.0 - smoothstep(0.0, 3.2, min(s, L - s)); line(s, c, t, u, v); int j = f % 3; bool core = f < 3; uint pj = uint(j) + 900u;
    float thick = 1.0 + 0.08 * n1(77u, x * 0.23) + 0.09 * n1(pj, x * 0.37) + slub(x), phi = float(j) * 2.0944 + 1.95 * x + 1.1 * n1(55u, x * 0.13) + 0.30 * n1(pj + 9u, x * 0.31);
    vec2 pc = uPlyC * (1.0 + 0.06 * n1(pj + 5u, x * 0.7)) * vec2(cos(phi), sin(phi)); float r = 0.0, psi = 0.0;
    if (!core) { float h = rnd(id, 1u); r = uPlyR * thick * (0.45 + 0.55 * sqrt(rnd(id, 2u))) * (1.0 + 0.16 * n1(id + 4000u, x * 0.45 + h * 9.0));
      if (rnd(id, 6u) > 0.8) r *= 1.0 + 0.22 * max(0.0, n1(id + 8000u, x * 0.8)); // some work themselves loose for a stretch
      psi = h * 6.2832 - 1.75 * x - 1.0 * n1(55u, x * 0.13) + 0.55 * n1(id + 2000u, x * 0.5) + 0.05 * sin(x * (7.0 + 4.0 * h) + h * 40.0); }
    vec2 q = pc * thick + r * vec2(cos(psi), sin(psi)); q *= 1.0 + fray * (0.35 + 1.1 * rnd(id, 42u) * rnd(id, 43u)); q += fray * 0.22 * vec2(n1(id + 600u, x * 1.3), n1(id + 700u, x * 1.3)); p = squeeze(c + q.x * u + q.y * v, c, s, 0.14);
    vec2 np = normalize(q) * 0.5 + (core ? normalize(pc) : vec2(cos(psi), sin(psi))) * 0.8; n = normalize(np.x * u + np.y * v); tint = rnd(id, 3u) * 2.0 - 1.0;
  } else { // stray fibres: some leave the yarn and come back, some just end in the air
    uint q = hu(uint(int(s0)) * 131u + id * 7919u); float r1 = rnd(q, 1u), r2 = rnd(q, 2u), r3 = rnd(q, 3u), r4 = rnd(q, 4u), r5 = rnd(q, 5u), r6 = rnd(q, 6u);
    float th = r1 * 6.2832, dir = r2 < 0.5 ? -1.0 : 1.0, s = s0 + 2.0 * r3, R = (uPlyC + uPlyR) * (1.0 + slub(s * 0.8)); bool back = f < uFib + uHairA; tint = r6 * 2.0 - 1.0; float uneven = uFuzz * (0.45 + 1.1 * smoothstep(-0.7, 0.9, n1(61u, s0 * 0.09) + 0.5 * n1(62u, s0 * 0.31)) + 1.5 * tuft(s0));
    if (back) { float len = 1.0 + 2.6 * r4, h = uneven * (0.03 + 0.30 * r5 * r5 * r5 + 0.06 * r6), w = sin(PI * a); line(s + dir * len * a / 0.8, c, t, u, v); float an = th + (r6 - 0.5) * 2.4 * a + 0.3 * n1(q, a * 5.0);
      vec3 o = cos(an) * u + sin(an) * v; p = squeeze(c + o * (R - 0.10 + h * pow(w, 0.7) + 0.10 * w), c, s + dir * len * a / 0.8, 0.10); n = o; }
    else { float len = uneven * ((f - uFib - uHairA) % 4 == 0 ? 0.30 + 0.75 * r4 + 1.6 * pow(r5, 8.0) : 0.14 + 0.34 * r4); line(s, c, t, u, v); vec3 o = cos(th) * u + sin(th) * v, w = cos(th + 1.57) * u + sin(th + 1.57) * v;
      vec3 d0 = normalize(t * dir * (0.5 + r6) + o * (0.25 + 0.75 * r5) + w * (rnd(q, 7u) - 0.5) * 1.4), b1 = vec3(rnd(q, 8u), rnd(q, 9u), rnd(q, 10u)) * 2.0 - 1.0, b2 = vec3(rnd(q, 11u), rnd(q, 12u), rnd(q, 13u)) * 2.0 - 1.0;
      p = squeeze(c + o * (R - 0.08), c, s, 0.10) + len * (a * d0 + 0.42 * a * a * b1 + 0.34 * a * a * a * b2) + 0.018 * len * (sin(a * (9.0 + 9.0 * r3) + r1 * 30.0) * w + cos(a * (8.0 + 9.0 * r2)) * o); n = o; } }
  oP = vec4(p, s0 + 2.0 * a); oN = vec4(n, tint); }`);

  // --- 2. drawing fibres as thin ribbons that face the viewer (or the light) -------------------------------------------------------------
  const RIB = `
uniform sampler2D uFP, uFQ, uFN; uniform int uF, uFib, uBase, uStep; uniform float uMix; uniform mat4 uVP; uniform vec4 uFrom; uniform vec3 uW, uFade; uniform int uHairA; // uFrom.w: 1 = a place, 0 = a direction
vec4 at(int ch, int k){ ivec2 q = ivec2((ch % PER) * KP + clamp(k, 0, KP - 1), ch / PER); vec4 p = texelFetch(uFP, q, 0); if (uMix > 0.0) p.xyz = mix(p.xyz, texelFetch(uFQ, q, 0).xyz, uMix); return p; } // the yarn moves while the shutter is open
void rib(out vec4 p, out vec3 t, out int f, out int ch, out int k, out float side){ ch = gl_InstanceID + uBase; f = ch % uF; k = (gl_VertexID >> 1) * uStep; side = float(gl_VertexID & 1) * 2.0 - 1.0; p = at(ch, k);
  t = normalize(at(ch, k + 1).xyz - at(ch, k - 1).xyz + 1e-7); vec3 e = uFrom.w > 0.5 ? uFrom.xyz - p.xyz : uFrom.xyz; float a = float(k) / float(KP - 1), w = f < 3 ? uW.x : f < uFib ? uW.y * (0.7 + 0.6 * rnd(uint(f), 21u)) : uW.z * (1.0 - 0.8 * a * a * a);
  w *= f < 3 ? 1.0 : clamp(f < uFib ? uFade.x - float((f - 3) / 3) : f < uFib + uHairA ? uFade.y - float(f - uFib) : uFade.z - float(f - uFib - uHairA), 0.0, 1.0); p.xyz += normalize(cross(t, e)) * side * w * 0.5; }
`;
  const shadowP = prog(RIB + `void main(){ vec4 p; vec3 t; int f, c, k; float s; rib(p, t, f, c, k, s); vec4 q = uVP * vec4(p.xyz, 1.0); gl_Position = vec4(q.xy, max(q.z, -1.0) * q.w, q.w); }`, `void main(){}`);
  const LIGHT = `
uniform sampler2D uS0, uS1; uniform mat4 uL0, uL1; uniform vec3 uW0, uD1, uC0, uC1, uEye; uniform float uSpan, uRef; // uW0: this render's point on the window, uD1: this render's direction into the room
float deep(sampler2D S, mat4 L, vec3 p){ // how far the light has gone since it first met anything, in thicknesses
  vec4 h = L * vec4(p, 1.0); vec3 q = vec3(h.xy / h.w, h.z) * 0.5 + 0.5; if (any(greaterThan(abs(q.xy - 0.5), vec2(0.5)))) return 0.0; float d = texture(S, q.xy).x; return d >= 1.0 ? 0.0 : max(0.0, (q.z - d) * uSpan); }
float fall(vec3 p){ vec3 d = p - uW0; float r2 = dot(d, d); return uRef * max(d.x, 0.0) / (r2 * sqrt(r2)); } // the window is near and in the left wall: things closer to it are brighter
`;
  const yarnP = prog(RIB + `out vec3 wp, wt, wn; flat out vec2 vF; out float vS, vA; void main(){ vec4 p; vec3 t; int f, c, k; float s; rib(p, t, f, c, k, s); wp = p.xyz; wt = t; vec4 n = texelFetch(uFN, ivec2((c % PER) * KP + k, c / PER), 0); wn = n.xyz;
  vF = vec2(f < 3 ? 0.0 : f < uFib ? 1.0 : 2.0, n.w); vS = p.w; vA = s; gl_Position = uVP * vec4(p.xyz, 1.0); }`, LIGHT + `
in vec3 wp, wt, wn; flat in vec2 vF; in float vS, vA; out vec4 o; uniform float uLen; uniform vec3 uDye[5]; uniform vec4 uGloss; uniform float uTint; // R, TT, soft, depth; how much single fibres differ
vec3 dye(float s){ float f = s / uLen, k = clamp(f + 0.018 * n1(31u, s * 0.021) + 0.012 * n1(32u, s * 0.11), 0.0, 0.9999) * 4.0; int i = int(k); vec3 c = mix(uDye[i], uDye[i + 1], smoothstep(0.0, 1.0, fract(k)));
  float w = 0.16 * n1(33u, s * 0.045) + 0.10 * n1(34u, s * 0.19); return c * (1.0 + w); } // hand-dyed: the colour takes unevenly
vec3 fibre(vec3 alb, vec3 t, vec3 n, vec3 l, vec3 v, float d, float cls){
  float tl = dot(t, l), tv = dot(t, v), cl = sqrt(max(1e-4, 1.0 - tl * tl)), cv = sqrt(max(1e-4, 1.0 - tv * tv)); vec3 lp = (l - tl * t) / cl, vp = (v - tv * t) / cv;
  float cp = clamp(dot(lp, vp), -1.0, 1.0), ph = acos(cp), th = asin(clamp(tl, -1.0, 1.0)) + asin(clamp(tv, -1.0, 1.0));
  float dif = cl * (sin(ph) + (PI - ph) * cp) / PI, R = exp(-(th - 0.1) * (th - 0.1) / 0.10) * sqrt(max(0.0, 0.5 + 0.5 * cp)), q = PI - ph, TT = exp(-th * th / 0.16) * exp(-q * q / 0.5);
  vec3 sg = uGloss.w * (1.35 - alb), T = exp(-sg * d), T2 = exp(-sg * 0.34 * d); float wr = clamp((dot(n, l) + 0.45) / 1.45, 0.0, 1.0); if (cls > 1.5) wr = 0.65;
  return T * (alb * dif * 0.75 + uGloss.x * R + uGloss.y * sqrt(alb) * alb * TT) + uGloss.z * T2 * alb * (0.55 + 0.45 * alb) * wr; }
void main(){ vec3 t = normalize(wt), n = normalize(wn), v = normalize(uEye - wp), a = dye(vS); float g = vF.y; a *= 1.0 + uTint * g; a = mix(a, vec3(dot(a, vec3(0.3, 0.5, 0.2))) * vec3(1.15, 1.05, 0.9), 0.04 + 0.5 * uTint * max(0.0, -g)); if (vF.x < 0.5) a *= 0.70; if (vF.x > 1.5) a = mix(a, vec3(0.75, 0.68, 0.58), 0.12);
  a = clamp(a, 0.0, 0.95); vec3 c = uC0 * fall(wp) * fibre(a, t, n, normalize(uW0 - wp), v, deep(uS0, uL0, wp), vF.x) + uC1 * fibre(a, t, n, uD1, v, deep(uS1, uL1, wp), vF.x);
  o = vec4(c, 1.0); }`);

  // --- 3. wall, table, needle -----------------------------------------------------------------------------------------------------------
  const solidS = prog(`layout(location = 1) in vec3 aP; uniform mat4 uVP; void main(){ vec4 q = uVP * vec4(aP, 1.0); gl_Position = vec4(q.xy, max(q.z, -1.0) * q.w, q.w); }`, `void main(){}`);
  const solidP = prog(`layout(location = 1) in vec3 aP; layout(location = 2) in vec3 aN; uniform mat4 uVP; out vec3 wp, wn; void main(){ wp = aP; wn = aN; gl_Position = uVP * vec4(aP, 1.0); }`, LIGHT + `
in vec3 wp, wn; out vec4 o; uniform int uKind; uniform vec3 uWall;
float pores(vec2 q){ float a = 0.0; for (int i = 0; i < 3; i++) { float fi = float(i), s = 4.3 + 2.9 * fi, y = q.y * s + 0.9 * n2(q * vec2(0.05, 0.5) + 31.0 * fi), c = floor(y); uint k = uint(int(c) + 60000) * 3u + uint(i); float r1 = rnd(k, 1u), r2 = rnd(k, 2u), r3 = rnd(k, 3u);
  float l = 0.5 + 0.5 * n1(k, q.x * (0.16 + 1.5 * r1 * r1) + 90.0 * r2), w = 1.0 - abs(fract(y) - 0.35 - 0.3 * r2) / (0.16 + 0.26 * r3); a = max(a, smoothstep(0.60, 0.80, l + 0.22 * (r3 - 0.5)) * smoothstep(0.0, 0.55, w) * (0.35 + 0.65 * r1)); } return a; }
float grain(vec2 p, out float dark, out float knot){ // a board sawn from a log: year rings that wander round knots, and open pores along the grain
  float b = floor(p.y / 37.0), y = p.y - 37.0 * b - 18.5; uint k = uint(int(b) + 500); float o1 = rnd(k, 1u), o2 = rnd(k, 2u); vec2 q = vec2(p.x + 900.0 * o1, y); knot = 0.0; float push = 0.0;
  float cell = floor(q.x / 95.0); for (int i = -1; i <= 1; i++) { uint c = uint(int(cell) + i + 9000) * 31u + k; if (rnd(c, 1u) > 0.62) continue; vec2 m = vec2((cell + float(i) + rnd(c, 2u)) * 95.0, (rnd(c, 3u) - 0.5) * 26.0), e = (q - m) * vec2(0.42, 1.0); float z = 1.6 + 2.0 * rnd(c, 4u), d = length(e); knot = max(knot, 1.0 - smoothstep(0.75 * z, 1.05 * z, d)); push += sign(e.y + 0.001) * 5.5 * z * exp(-d * d / (z * z * 9.0)) * smoothstep(0.0, z, abs(e.y) + 0.3 * z); }
  float wob = 13.0 * (fbm(q * vec2(0.009, 0.035) + 40.0 * o2) - 0.5) + 1.3 * (fbm(q * vec2(0.05, 0.35)) - 0.5), r = abs(y - push * 0.55 + wob + 30.0 * (o1 - 0.5)) * 0.55 + 0.006 * q.x * (o2 - 0.5); r = sqrt(r * r + 16.0);
  float w = r / 0.62, f = fract(w), ring = smoothstep(0.0, 0.8, f) * (1.0 - smoothstep(0.84, 1.0, f)); ring *= 0.35 + 0.65 * rnd(uint(int(w) + 4000), k); ring = mix(ring, 0.5 + 0.5 * n2(q * vec2(0.2, 3.0)), 0.35);
  dark = pores(q + vec2(0.0, 0.35 * push)) * (0.30 + 0.70 * ring) * smoothstep(0.22, 0.62, n2(q * vec2(0.045, 0.33) + 5.0));
  float gap = 18.5 - abs(y) - 0.35 * n2(q * vec2(0.12, 1.0)) - 0.12 * n2(q * vec2(0.9, 1.0)); return gap < 0.25 ? -1.0 : ring; }
float hgt(vec2 p){ float d, kn, g = grain(p, d, kn), y = p.y - 37.0 * floor(p.y / 37.0) - 18.5, edge = smoothstep(16.9, 18.6, abs(y)); return g < 0.0 ? -0.8 : -0.026 * d - 0.022 * g + 0.22 * fbm(p * vec2(0.03, 0.10)) - 0.35 * edge * edge; }
float scratch(vec2 p){ float a = 0.0; for (int i = 0; i < 4; i++) { float an = 0.35 + 1.3 * float(i); vec2 q = mat2(cos(an), sin(an), -sin(an), cos(an)) * p; q.y += 5.0 * n2(q * 0.05); float c = floor(q.y / 7.0); uint k = uint(int(c) + 3000 + 700 * i); float l = abs(q.y - (c + 0.2 + 0.6 * rnd(k, 1u)) * 7.0), x = q.x / 11.0 + 10.0 * rnd(k, 2u); a = max(a, (1.0 - smoothstep(0.02, 0.07, l)) * smoothstep(0.80, 0.95, n2(vec2(x, float(k & 1023u))))); } return a; }
void main(){ vec3 n = normalize(wn), a, v = normalize(uEye - wp); float rough = 0.5, ks = 0.0;
  if (uKind == 1) { mat2 M = mat2(0.956, 0.292, -0.292, 0.956); vec2 p = M * wp.xz; float d, kn, g = grain(p, d, kn), e = 0.06, h0 = hgt(p); vec2 dh = vec2(hgt(p + vec2(e, 0)) - h0, hgt(p + vec2(0, e)) - h0) / e; dh = clamp(dh, -0.6, 0.6) * M;
    float b = floor(p.y / 37.0), t1 = fbm(p * vec2(0.025, 0.07) + 7.0), t2 = fbm(p * 0.22 + 90.0), wear = smoothstep(0.44, 0.66, t1), sc = scratch(p); vec3 lo = vec3(0.045, 0.027, 0.018), hi = vec3(0.150, 0.093, 0.061);
    a = mix(hi, lo, 0.75 * max(g, 0.0)); a *= mix(0.72, 1.18, rnd(uint(int(b) + 500), 5u)); a = mix(a, vec3(0.045, 0.024, 0.014), 0.8 * kn); a *= 1.0 - 0.78 * d; // oiled oak, gone dark
    a = mix(a, vec3(dot(a, vec3(0.33))) * vec3(1.12, 1.04, 0.97) * 1.4, 0.55 * wear); a *= 0.78 + 0.44 * t2; a = mix(a, vec3(0.20, 0.155, 0.12), 0.07 * sc); // worn pale and grey where hands and plates have been
    if (g < 0.0) { a *= 0.12; dh = vec2(0); } n = normalize(vec3(-dh.x, 1.0, -dh.y)); rough = mix(0.36, 0.52, wear) + 0.12 * d + 0.10 * (t2 - 0.5); ks = g < 0.0 ? 0.0 : 0.8; }
  else if (uKind == 3) { vec2 p = wp.xy; float h = fbm(p * vec2(0.05, 0.5)), chip = smoothstep(0.70, 0.76, fbm(p * vec2(0.11, 0.3) + 60.0) + 0.10 * smoothstep(0.5, 1.0, abs(n.y))); a = uWall * mix(vec3(0.94, 0.97, 1.0), vec3(1.10, 1.08, 1.04), h) * 1.10; a = mix(a, vec3(0.10, 0.07, 0.05), 0.0 * chip); rough = 0.46; ks = 0.7; } // painted rail
  else if (uKind == 4) { float g = n2(vec2(wp.z * 0.35, atan(n.y, n.x) * 6.0 + wp.x)) * 0.6 + n2(vec2(wp.z * 1.2, atan(n.y, n.x) * 24.0)) * 0.4; a = mix(vec3(0.075, 0.042, 0.024), vec3(0.165, 0.098, 0.060), g); rough = 0.40; ks = 0.9; } // pegs, the table's oak
  else if (uKind == 0) { float an = atan(n.y, n.z), g = n2(vec2(wp.x * 0.30, an * 7.0)) * 0.6 + n2(vec2(wp.x * 1.1, an * 30.0)) * 0.4; a = mix(vec3(0.26, 0.135, 0.06), vec3(0.50, 0.30, 0.155), g); rough = 0.38; ks = 1.0; }
  else { vec2 p = wp.xy; float e = 0.25; // lime plaster: smoothed by hand, broad waves and faint trowel marks
    #define PL(q) (1.5 * fbm((q) * 0.022) + 0.30 * fbm((q) * vec2(0.10, 0.17) + 9.0) + 0.045 * fbm((q) * 0.8))
    float h0 = PL(p); vec2 dh = vec2(PL(p + vec2(e, 0)) - h0, PL(p + vec2(0, e)) - h0) / e;
    n = normalize(vec3(-dh, 1.0)); a = uWall * (0.80 + 0.40 * fbm(p * 0.016 + 3.0)) * (0.95 + 0.10 * fbm(p * vec2(0.25, 0.4))); }
  float V0 = 1.0 - smoothstep(0.02, 0.10, deep(uS0, uL0, wp + n * 0.02)), V1 = 1.0 - smoothstep(0.02, 0.10, deep(uS1, uL1, wp + n * 0.02)); vec3 l0 = normalize(uW0 - wp), c = a * (uC0 * fall(wp) * max(0.0, dot(n, l0)) * V0 + uC1 * max(0.0, dot(n, uD1)) * V1);
  if (ks > 0.0) for (int i = 0; i < 2; i++) { vec3 l = i == 0 ? l0 : uD1, h = normalize(l + v); float nl = max(0.0, dot(n, l)), nh = max(0.0, dot(n, h)), nv = max(0.05, dot(n, v)), al = rough * rough, q = nh * nh * (al * al - 1.0) + 1.0, F = 0.035 + 0.965 * pow(1.0 - max(0.0, dot(h, v)), 5.0);
    c += (i == 0 ? uC0 * fall(wp) * V0 : uC1 * V1) * nl * min(4.0, al * al / (q * q) * F * 0.25 / (max(nl, nv) * mix(1.0, nv + nl, 0.5) + 0.02)); }
  o = vec4(c, 1.0); }`);

  // --- 4. adding up, and the camera's last step -------------------------------------------------------------------------------------------
  const addP = prog(FULL, `uniform sampler2D uT; out vec4 o; void main(){ o = min(texelFetch(uT, ivec2(gl_FragCoord.xy), 0), vec4(60.0)); }`);
  const endP = prog(FULL, `uniform sampler2D uT; uniform vec3 uE; uniform vec2 uR; uniform float uSeed; out vec4 o; // uE: exposure / samples, grain, vignette
vec3 tone(vec3 x){ x = max(vec3(0.0), x); return x * (2.4 * x + 0.045) / (x * (2.3 * x + 0.66) + 0.13); } // like film: a soft shoulder and a slight toe
void main(){ vec2 q = gl_FragCoord.xy / uR, d = q - 0.5; vec3 c; float ca = 0.0007; c.r = texture(uT, 0.5 + d * (1.0 + ca)).r; c.g = texture(uT, q).g; c.b = texture(uT, 0.5 + d * (1.0 - ca)).b; c *= uE.x;
  float r2 = dot(d * vec2(uR.x / uR.y, 1.0), d * vec2(uR.x / uR.y, 1.0)); c *= 1.0 - uE.z * r2; c = mix(vec3(dot(c, vec3(0.25, 0.65, 0.10))), c, 1.02);
  vec3 s = clamp(tone(c), 0.0, 1.0); s = mix(12.92 * s, 1.055 * pow(max(s, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, s));
  uint a = uint(gl_FragCoord.x) + 8192u * uint(gl_FragCoord.y) + uint(uSeed) * 77777777u; float g1 = rnd(a, 1u) + rnd(a, 2u) - 1.0, g2 = rnd(a, 3u) + rnd(a, 4u) - 1.0; float lum = dot(s, vec3(0.3, 0.6, 0.1));
  s += uE.y * (0.35 + 0.65 * (1.0 - lum)) * (g1 + 0.35 * vec3(g2, 0.0, -g2)); o = vec4(s, 1.0); }`);

  // --- textures, buffers -----------------------------------------------------------------------------------------------------------------
  const tex = (w, h, fmt, filt = gl.NEAREST) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filt); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
  const target = (cols, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); cols.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers(cols.length ? cols.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error('target ' + s); return f; };
  const mesh = (p, m, q) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); [[1, p], [2, m]].forEach(([l, d]) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(q), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: q.length }; };
  const none = gl.createVertexArray(), gy = scene.ground, far = 3000, zw = scene.wall ?? -40, R = scene.rod;
  const table = mesh([-far, gy, zw, far, gy, zw, far, gy, far, -far, gy, far], [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]), wall = mesh([-far, gy, zw, far, gy, zw, far, far, zw, -far, far, zw], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 0, 2, 3]);
  // turned shapes: a list of [along, radius] about an axis; slopes from the neighbours. Cut into short pieces, because the shadow maps need them.
  const turned = (list, place, way) => { const q = [], P = [], N = [], I = []; for (let i = 0; i < list.length - 1; i++) { const [a, ra] = list[i], [b, rb] = list[i + 1], m = Math.max(1, Math.ceil(Math.abs(b - a) / 2)); for (let k = 0; k < m; k++) q.push([a + (b - a) * k / m, ra + (rb - ra) * k / m]); } q.push(list[list.length - 1]);
    q.forEach(([u, r0], i) => { const A = q[Math.max(0, i - 1)], B = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, sl = -(B[1] - A[1]) / L, ra = (B[0] - A[0]) / L; for (let j = 0; j <= 48; j++) { const a = j / 24 * Math.PI, c = Math.cos(a), d = Math.sin(a); P.push(...place.map((v, k) => v + (way === 'x' ? [u, r0 * c, r0 * d] : [r0 * c, r0 * d, u])[k])); N.push(...(way === 'x' ? [sl, ra * c, ra * d] : [ra * c, ra * d, sl])); } });
    for (let i = 0; i < q.length - 1; i++) for (let j = 0; j < 48; j++) { const a = i * 49 + j, b = a + 49; I.push(a, a + 1, b, b, a + 1, b + 1); } return mesh(P, N, I); };
  const round = (x0, r, d, k = 8) => Array.from({ length: k + 1 }, (_, i) => [x0 + d * r * Math.sin(i / k * Math.PI / 2), r * Math.cos(i / k * Math.PI / 2)]);
  // the needle: straight where the yarn hangs (that part is the solver's rod), drawn on with a point at the right and a knob at the left
  const rod = turned([[R.x0 - 3.4, 0.02], [R.x0 - 3.35, 0.9], [R.x0 - 3.1, 1.7], [R.x0 - 2.5, 2.25], [R.x0 - 1.7, 2.4], [R.x0 - 0.9, 2.2], [R.x0 - 0.35, 1.7], [R.x0 - 0.1, R.r], [R.x0, R.r], [R.x1, R.r], [R.x1 + 2.5, 1.12], [R.x1 + 5, 0.72], [R.x1 + 6.6, 0.42], [R.x1 + 7.1, 0.24], [R.x1 + 7.25, 0.02]], [0, R.y, R.z], 'x');
  // what it rests on: two turned pegs in a painted rail on the wall
  const py = R.y - R.r - 1.15, pegs = (scene.pegs || [R.x0 + 3, R.x1 - 3]).map(px => turned([[zw, 1.5], [R.z - 7, 1.35], [R.z - 2.2, 1.15], [R.z + 1.7, 1.15], [R.z + 2.3, 1.35], [R.z + 3.0, 1.95], ...round(R.z + 3.9, 2.05, 1)], [px, py, 0], 'z'));
  const box = (() => { const z = zw + 3.2, a = py - 8.5, b = py + 8.5, c = 0.7, P = [], N = [], I = [], X = 24, prof = [[a, zw, 0, -1, 0], [a, z - c, 0, -1, 0], [a, z - c, 0, -0.707, 0.707], [a + c, z, 0, -0.707, 0.707], [a + c, z, 0, 0, 1], [b - c, z, 0, 0, 1], [b - c, z, 0, 0.707, 0.707], [b, z - c, 0, 0.707, 0.707], [b, z - c, 0, 1, 0], [b, zw, 0, 1, 0]];
    for (let i = 0; i <= X; i++) prof.forEach(([y, zz, , ny, nz]) => { P.push(-264 + 1264 * (i / X), y, zz); N.push(0, ny, nz); }); const m = prof.length; for (let i = 0; i < X; i++) for (let j = 0; j < m - 1; j += 2) { const u = i * m + j; I.push(u, u + 1, u + m, u + m, u + 1, u + m + 1); } return mesh(P, N, I); })();
  const SET = [[rod, 0], ...pegs.map(p => [p, 4]), [box, 3], [table, 1], [wall, 2]], CAST = [rod, ...pegs];
  const SM = LOOK.shadow || 4096, tS = [0, 1].map(() => tex(SM, SM, gl.DEPTH_COMPONENT32F)), fS = tS.map(t => target([], t));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = a => { const l = Math.hypot(...a); return a.map(c => c / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[4 * c + r] += a[4 * k + r] * b[4 * c + k]; return o; };
  const view = (x, y, z, e) => [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  let S = null; // everything that belongs to the current shape and size

  // One picture: begin (size, what the camera sees), pose (where all fibres run at one moment), sample (one plain render at one instant), show.
  const drop = l => (l || []).forEach(t => gl.deleteTexture(t));
  function begin(w, h, n, cams, xs) {
    if (!S || S.w !== w || S.h !== h) { if (S) { drop([S.one, S.dep, S.sum]); gl.deleteFramebuffer(S.fOne); gl.deleteFramebuffer(S.fSum); } S = { ...S, w, h }; canvas.width = w; canvas.height = h; S.one = tex(w, h, gl.RGBA16F); S.dep = tex(w, h, gl.DEPTH_COMPONENT32F); S.sum = tex(w, h, gl.RGBA32F, gl.getExtension('OES_texture_float_linear') ? gl.LINEAR : gl.NEAREST); S.fOne = target([S.one], S.dep); S.fSum = target([S.sum]); }
    // only the yarn the camera can see while the shutter is open, and what may shade it
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], pad = LOOK.pad ?? 7, seen = new Uint8Array(n);
    cams.forEach((cam, q) => { const x = xs[Math.min(q, xs.length - 1)], [X, U, z] = axes(cam), th = Math.tan(cam.fov / 2);
      for (let i = 0; i < n - 1; i += 2) { const d = [x[3 * i] - cam.eye[0], x[3 * i + 1] - cam.eye[1], x[3 * i + 2] - cam.eye[2]], f = -dot(d, z); if (f < 1 || Math.abs(dot(d, X)) > f * th * w / h + pad || Math.abs(dot(d, U)) > f * th + pad) continue; seen[i] = 1; for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], x[3 * i + c]); hi[c] = Math.max(hi[c], x[3 * i + c]); } } });
    const list = []; for (let i = 0; i < n - 1; i += 2) if (seen[i]) list.push(i); if (LOOK.lint) list.push(-1); if (!list.length) { list.push(0); const c = cams[0]; for (let k = 0; k < 3; k++) { lo[k] = c.at[k] - 20; hi[k] = c.at[k] + 20; } }
    const G = list.length, GH = Math.max(1, Math.ceil(G / 1024)), gb = new Float32Array(1024 * GH * 4); list.forEach((v, i) => { gb[4 * i] = v; }); drop([S.tG]); S.tG = tex(1024, GH, gl.RGBA32F); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, GH, gl.RGBA, gl.FLOAT, gb);
    const fib = 3 + 3 * Math.ceil(LOOK.fibres), hA = Math.ceil(LOOK.hairA), F = fib + hA + Math.ceil(LOOK.hairB), total = G * F, FH = Math.ceil(total / PER); if (FH > 16384) throw new Error('too many fibres: ' + FH);
    if (!S.cap || S.cap < FH || S.cap > 2 * FH + 64) { drop([S.tFP, S.tFQ, S.tFN]); S.cap = Math.min(16384, Math.ceil(FH * 1.08)); S.tFP = tex(TW, S.cap, gl.RGBA32F); S.tFQ = xs.length > 1 ? tex(TW, S.cap, gl.RGBA32F) : null; S.tFN = tex(TW, S.cap, gl.RGBA16F); }
    if (xs.length > 1 && !S.tFQ) S.tFQ = tex(TW, S.cap, gl.RGBA32F);
    Object.assign(S, { n, F, FH, fib, hA, total, G, posed: 0, mid: lo.map((v, c) => (v + hi[c]) / 2), rad: Math.hypot(...lo.map((v, c) => hi[c] - v)) / 2 + 2, count: 0 }); gl.bindFramebuffer(gl.FRAMEBUFFER, S.fSum); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { groups: G, fibresEach: F, points: total * KP, graphicsMB: Math.round((2 * SM * SM * 4 + w * h * 28 + TW * S.cap * (S.tFQ ? 40 : 24)) / 1e6) }; // what this page holds on the graphics card
  }
  const axes = cam => { const z = nrm(sub(cam.eye, cam.at)), X = nrm(crs([0, 1, 0], z)); return [X, crs(z, X), z]; };
  function pose(x, m1) { // works out where all fibres run at this moment; the moment before stays in the other texture
    if (S.posed > 1) { const t = S.tFP; S.tFP = S.tFQ; S.tFQ = t; } S.posed++; const into = S.posed > 1 && S.tFQ ? S.tFQ : S.tFP, n = S.n;
    const TH = Math.ceil(n / 1024), up = f => { const b = new Float32Array(1024 * TH * 4); for (let i = 0; i < n; i++) f(b, i); const t = tex(1024, TH, gl.RGBA32F); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, TH, gl.RGBA, gl.FLOAT, b); return t; }, nb = touching(x, n);
    const tP = up((b, i) => { b[4 * i] = x[3 * i]; b[4 * i + 1] = x[3 * i + 1]; b[4 * i + 2] = x[3 * i + 2]; }), tD = up((b, i) => { if (i < n - 1) { b[4 * i] = m1[3 * i]; b[4 * i + 1] = m1[3 * i + 1]; b[4 * i + 2] = m1[3 * i + 2]; } }), tN = up((b, i) => { for (let k = 0; k < 4; k++) b[4 * i + k] = nb[4 * i + k]; });
    const fF = target([into, S.tFN]); gl.useProgram(fibreP.p); const u = fibreP.u; [tP, tD, tN, S.tG].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.uniform1i(u.uPos, 0); gl.uniform1i(u.uDir, 1); gl.uniform1i(u.uNb, 2); gl.uniform1i(u.uGrp, 3); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.uniform1i(u.uN, n); gl.uniform1i(u.uF, S.F); gl.uniform1i(u.uFib, S.fib); gl.uniform1i(u.uHairA, S.hA); gl.uniform1i(u.uTotal, S.total); gl.uniform1f(u.uPlyC, LOOK.plyC); gl.uniform1f(u.uPlyR, LOOK.plyR); gl.uniform1f(u.uFuzz, LOOK.fuzz); gl.uniform1f(u.uSlub, LOOK.slub); gl.uniform1f(u.uGround, scene.ground); gl.uniform3fv(u.uLint, LOOK.lint || [0, 0, 0]);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, TW, S.cap); gl.bindVertexArray(none); gl.enable(gl.SCISSOR_TEST); for (let y = 0; y < S.FH; y += 128) { gl.bindFramebuffer(gl.FRAMEBUFFER, fF); gl.scissor(0, y, TW, Math.min(128, S.FH - y)); gl.drawArrays(gl.TRIANGLES, 0, 3); if (y % 512 === 384) wait(); else gl.flush(); } gl.disable(gl.SCISSOR_TEST); gl.deleteFramebuffer(fF); drop([tP, tD, tN]); wait();
  }

  function lightFrom(d) { const x = nrm(crs(Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], d)), y = crs(d, x), r = S.rad, e = S.mid.map((v, c) => v + d[c] * r); return mul([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -1 / r, 0, 0, 0, -1, 1], view(x, y, d, e)); }
  function lightAt(o) { const d = sub(o, S.mid), D = Math.hypot(...d), z = nrm(d), x = nrm(crs([0, 1, 0], z)), y = crs(z, x), r = S.rad, t = Math.sqrt(D * D - r * r) / r; return mul([t, 0, 0, 0, 0, t, 0, 0, 0, 0, -1 / r, -1, 0, 0, -D / r, 0], view(x, y, z, o)); } // third number: depth, evenly spaced; see deep()
  const fibres = (P, M, from, w, step) => { gl.useProgram(P.p); const u = P.u; gl.uniform1i(u.uFP, 0); gl.uniform1i(u.uFN, 1); gl.uniform1i(u.uFQ, 4); gl.uniform1f(u.uMix, S.mix); gl.uniform1i(u.uStep, step); gl.uniform1i(u.uHairA, S.hA); gl.uniform3f(u.uFade, LOOK.fibres, LOOK.hairA, LOOK.hairB); gl.uniform1i(u.uF, S.F); gl.uniform1i(u.uFib, S.fib); gl.uniformMatrix4fv(u.uVP, false, M); gl.uniform4fv(u.uFrom, from); gl.uniform3fv(u.uW, w); gl.bindVertexArray(none);
    for (let b = 0; b < S.total; b += 65536) { gl.uniform1i(u.uBase, b); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (K / step + 1), Math.min(65536, S.total - b)); gl.flush(); } };

  const wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, S.fSum); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4)); if (gl.isContextLost()) throw new Error('the graphics card was reset: no picture'); }; // short batches: Windows resets a card that is busy for 2 s
  function sample(cam, mix = 0) { // one plain render, added to the sum; mix: how far between the two moments
    S.mix = S.posed > 1 ? mix : 0; [S.X, S.U, S.Z] = axes(cam); const i = ++S.count, L = LOOK, h1 = halton(i, 2), h2 = halton(i, 3), h3 = halton(i, 5), h4 = halton(i, 7), h5 = halton(i, 11), h6 = halton(i, 13), h7 = halton(i, 17), h8 = halton(i, 19);
    const W = L.window, w0 = [W.at[0], W.at[1] + (h2 - 0.5) * W.h, W.at[2] + (h1 - 0.5) * W.w]; // a point on the window in the left wall
    const cz = 1 - 2 * h3, sz = Math.sqrt(1 - cz * cz), ph = 2 * Math.PI * h4, d1 = [sz * Math.cos(ph), cz, sz * Math.sin(ph)], room = L.room(d1), l0 = lightAt(w0), l1 = lightFrom(d1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.tFP); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.tFN); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, S.tFQ);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.viewport(0, 0, SM, SM);
    [[l0, [...w0, 1]], [l1, [...d1, 0]]].forEach(([M, d], k) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fS[k]); gl.clear(gl.DEPTH_BUFFER_BIT); fibres(shadowP, M, d, [L.width[0], L.width[1] * 1.15, L.width[2]], Math.min(K / 2, 2 * (L.step || 1))); gl.useProgram(solidS.p); gl.uniformMatrix4fv(solidS.u.uVP, false, M); for (const m of CAST) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); } wait(); });
    // lens: a point on the aperture; the plane in focus stays where it is
    let lr = Math.sqrt(h5), la = 2 * Math.PI * h6; const lx = L.lens * lr * Math.cos(la), ly = L.lens * lr * Math.sin(la), fo = cam.focus, eye = cam.eye.map((v, c) => v + S.X[c] * lx + S.U[c] * ly);
    const tri = u => u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u), jx = tri(h7) * 2 / S.w, jy = tri(h8) * 2 / S.h, sy = 1 / Math.tan(cam.fov / 2), sx = sy * S.h / S.w, n = 2, f = 4000;
    const VP = mul([sx, 0, 0, 0, 0, sy, 0, 0, -sx * lx / fo - jx, -sy * ly / fo - jy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0], view(S.X, S.U, S.Z, eye));
    const lit = P => { const u = P.u; gl.uniform1i(u.uS0, 2); gl.uniform1i(u.uS1, 3); gl.uniformMatrix4fv(u.uL0, false, l0); gl.uniformMatrix4fv(u.uL1, false, l1); gl.uniform3fv(u.uW0, w0); gl.uniform1f(u.uRef, Math.hypot(...W.at) ** 3 / Math.abs(W.at[0])); gl.uniform3fv(u.uD1, d1); gl.uniform3fv(u.uC0, W.light); gl.uniform3fv(u.uC1, room); gl.uniform3fv(u.uEye, eye); gl.uniform1f(u.uSpan, 2 * S.rad); };
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.fOne); gl.viewport(0, 0, S.w, S.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tS[0]); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tS[1]);
    gl.useProgram(yarnP.p); lit(yarnP); gl.uniform1f(yarnP.u.uLen, S.n - 1); gl.uniform3fv(yarnP.u.uDye, L.dye.flat()); gl.uniform4fv(yarnP.u.uGloss, L.gloss); gl.uniform1f(yarnP.u.uTint, L.tint); fibres(yarnP, VP, [...eye, 1], L.width, L.step || 1); wait(); gl.bindFramebuffer(gl.FRAMEBUFFER, S.fOne);
    gl.useProgram(solidP.p); lit(solidP); gl.uniformMatrix4fv(solidP.u.uVP, false, VP); gl.uniform3fv(solidP.u.uWall, L.wall); SET.forEach(([m, k]) => { gl.uniform1i(solidP.u.uKind, k); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.fSum); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(addP.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.one); gl.uniform1i(addP.u.uT, 0); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); wait();
  }
  function show(seed = 1) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.DEPTH_TEST); gl.useProgram(endP.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, S.sum); gl.uniform1i(endP.u.uT, 0); gl.uniform3f(endP.u.uE, LOOK.exposure / S.count, LOOK.grain, LOOK.vignette); gl.uniform2f(endP.u.uR, S.w, S.h); gl.uniform1f(endP.u.uSeed, seed); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  const free = () => { drop([...tS, ...(S ? [S.one, S.dep, S.sum, S.tFP, S.tFQ, S.tFN, S.tG] : [])].filter(Boolean)); S = null; };
  return { begin, pose, sample, show, wait, free, K, info: () => S };
}

// Which other strands press on each piece of yarn: up to 4 places per solver segment, the nearest first, one per passing strand.
function touching(x, n) {
  const C = 2, grid = new Map(), key = (a, b, c) => (a + 2048) * 16777216 + (b + 2048) * 4096 + c + 2048, E = n - 1, out = new Float32Array(4 * n).fill(-1), M = new Float32Array(3 * E);
  for (let e = 0; e < E; e++) { for (let c = 0; c < 3; c++) M[3 * e + c] = (x[3 * e + c] + x[3 * e + 3 + c]) / 2; const k = key(Math.floor(M[3 * e] / C), Math.floor(M[3 * e + 1] / C), Math.floor(M[3 * e + 2] / C)); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(e); }
  for (let e = 0; e < E; e++) { const near = [], a = Math.floor(M[3 * e] / C), b = Math.floor(M[3 * e + 1] / C), c = Math.floor(M[3 * e + 2] / C);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const f of grid.get(key(a + i, b + j, c + k)) || []) { if (Math.abs(f - e) < 4) continue; const d = Math.hypot(M[3 * e] - M[3 * f], M[3 * e + 1] - M[3 * f + 1], M[3 * e + 2] - M[3 * f + 2]); if (d < 1.75) near.push([d, f]); }
    near.sort((p, q) => p[0] - q[0]); const got = []; for (const [, f] of near) { if (got.length === 4) break; if (got.every(g => Math.abs(g - f) > 4)) got.push(f); } got.forEach((f, k) => { out[4 * e + k] = f; }); }
  return out;
}
