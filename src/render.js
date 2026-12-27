// ---------------------------------------------------------------------------
// Drawing. Reads the strand, never changes it. Plain look (stages 1 and 2a): shaded tube with ply grooves, one light, soft shadow.
// ---------------------------------------------------------------------------
function Renderer(canvas, Y, scene) {
  const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL2 is needed');
  const H = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
`;
  const YARN_POS = `
uniform sampler2D uPos, uDir; uniform int uN; uniform float uR; in vec2 aTA;
vec3 P(int i){ i = clamp(i, 0, uN - 1); return texelFetch(uPos, ivec2(i & 1023, i >> 10), 0).xyz; }
vec3 F(int i){ i = clamp(i, 0, uN - 2); return texelFetch(uDir, ivec2(i & 1023, i >> 10), 0).xyz; }
void yarn(out vec3 pos, out vec3 nor, out vec3 tan_, out float s){
  int i = gl_InstanceID; float t = aTA.x; vec3 a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
  vec3 p = 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t);
  tan_ = normalize(c - a + 2.0 * (2.0 * a - 5.0 * b + 4.0 * c - d) * t + 3.0 * (3.0 * b - a - 3.0 * c + d) * t * t + 1e-6);
  vec3 u = t < 0.5 ? mix(F(i - 1), F(i), t + 0.5) : mix(F(i), F(i + 1), t - 0.5);
  u = normalize(u - dot(u, tan_) * tan_); vec3 v = cross(tan_, u);
  s = float(i) + t; float e = min(s, float(uN - 1) - s); float r = uR * sqrt(clamp(e * (1.6 - e) / 0.64, 0.0, 1.0)); if (e > 0.8) r = uR;
  nor = cos(aTA.y) * u + sin(aTA.y) * v; pos = p + nor * r;
}`;
  const LIGHT = `
uniform sampler2DShadow uShadow; uniform mat4 uLight; uniform vec3 uL, uEye;
float shade(vec3 p, vec3 n){
  vec4 q = uLight * vec4(p + n * 0.12, 1.0); vec3 c = q.xyz * 0.5 + 0.5; if (any(greaterThan(abs(c - 0.5), vec3(0.5)))) return 1.0;
  float s = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) s += texture(uShadow, vec3(c.xy + vec2(x, y) * 0.9 / 4096.0, c.z - 0.0006)); return s / 25.0;
}
vec3 lit(vec3 alb, vec3 p, vec3 n, float rough){
  float sh = shade(p, n), d = max(dot(n, uL), 0.0), wrap = max((dot(n, uL) + 0.35) / 1.35, 0.0);
  vec3 sky = mix(vec3(0.20, 0.17, 0.15), vec3(0.42, 0.47, 0.55), n.y * 0.5 + 0.5);
  vec3 h = normalize(uL + normalize(uEye - p)); float sp = pow(max(dot(n, h), 0.0), 24.0) * rough;
  return alb * (sky * 0.75 + vec3(1.0, 0.93, 0.82) * 2.1 * mix(d, wrap, 0.5) * sh) + sp * sh * vec3(1.0, 0.95, 0.88);
}
vec3 film(vec3 c){ c *= 0.72; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float hsh(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noi(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1, 0)), f.x), mix(hsh(i + vec2(0, 1)), hsh(i + 1.0), f.x), f.y); }
`;
  function prog(vs, fs) {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, H + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
    gl.bindAttribLocation(p, 0, 'aTA'); gl.bindAttribLocation(p, 1, 'aP'); gl.bindAttribLocation(p, 2, 'aNm'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u };
  }
  const yarnP = prog(YARN_POS + `uniform mat4 uVP; out vec3 wp, wn, wt; out float ws, wa; void main(){ vec3 p, n, t; float s; yarn(p, n, t, s); wp = p; wn = n; wt = t; ws = s; wa = aTA.y; gl_Position = uVP * vec4(p, 1.0); }`,
    LIGHT + `in vec3 wp, wn, wt; in float ws, wa; out vec4 o; uniform float uLen;
vec3 dye(float f){ // one strand dyed along its length
  vec3 c[6] = vec3[6](vec3(0.74,0.62,0.44), vec3(0.72,0.36,0.16), vec3(0.55,0.10,0.10), vec3(0.24,0.10,0.24), vec3(0.06,0.22,0.36), vec3(0.10,0.42,0.38));
  float k = clamp(f, 0.0, 0.9999) * 5.0; int i = int(k); return mix(c[i], c[i + 1], smoothstep(0.0, 1.0, fract(k))); }
void main(){ float ply = 3.0 * wa + ws * 1.35, g = cos(ply); vec3 n = normalize(wn), t = normalize(wt), b = cross(t, n);
  n = normalize(n + 0.28 * sin(ply) * (b + 0.35 * t)); float groove = 0.80 + 0.20 * smoothstep(-1.0, 0.1, g);
  o = vec4(film(lit(dye(ws / uLen) * groove, wp, n, 0.05)), 1.0); }`);
  const yarnS = prog(YARN_POS + `uniform mat4 uVP; void main(){ vec3 p, n, t; float s; yarn(p, n, t, s); gl_Position = uVP * vec4(p, 1.0); }`, `void main(){}`);
  const solidP = prog(`in vec3 aP, aNm; uniform mat4 uVP; out vec3 wp, wn; void main(){ wp = aP; wn = aNm; gl_Position = uVP * vec4(aP, 1.0); }`,
    LIGHT + `in vec3 wp, wn; out vec4 o; uniform int uKind; void main(){ vec3 n = normalize(wn), a;
  if (uKind == 0) { float g = noi(vec2(wp.x * 0.35, atan(n.y, n.z) * 9.0)) * 0.6 + noi(vec2(wp.x * 1.3, atan(n.y, n.z) * 34.0)) * 0.4; a = mix(vec3(0.46, 0.27, 0.13), vec3(0.66, 0.43, 0.24), g); }
  else if (uKind == 1) { float g = noi(vec2(wp.x * 0.05 + noi(wp.xz * 0.02) * 2.0, wp.z * 1.1)); a = mix(vec3(0.30, 0.23, 0.17), vec3(0.38, 0.30, 0.22), g); }
  else a = vec3(0.215, 0.20, 0.185) * (0.96 + 0.04 * noi(wp.xy * 1.5));
  o = vec4(film(lit(a, wp, n, uKind == 0 ? 0.18 : 0.02)), 1.0); }`);
  const solidS = prog(`in vec3 aP; uniform mat4 uVP; void main(){ gl_Position = uVP * vec4(aP, 1.0); }`, `void main(){}`);

  // tube patch, drawn once per segment
  const RN = 4, AN = 12, tv = [], ti = [];
  for (let i = 0; i <= RN; i++) for (let j = 0; j <= AN; j++) tv.push(i / RN, j / AN * 2 * Math.PI);
  for (let i = 0; i < RN; i++) for (let j = 0; j < AN; j++) { const a = i * (AN + 1) + j, b = a + AN + 1; ti.push(a, a + 1, b, b, a + 1, b + 1); }
  function mesh(attrs, idx) { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); for (const [loc, size, data] of attrs) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, count: idx.length }; }
  const tube = mesh([[0, 2, tv]], ti);
  const rp = [], rn = [], ri = [], R = scene.rod, prof = [];
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * (1 - k / 8); prof.push([R.x0 - R.r * Math.sin(a), R.r * Math.cos(a), -Math.sin(a), Math.cos(a)]); }
  for (let k = 0; k <= 8; k++) { const a = Math.PI / 2 * k / 8; prof.push([R.x1 + R.r * Math.sin(a), R.r * Math.cos(a), Math.sin(a), Math.cos(a)]); }
  prof.forEach(q => { for (let j = 0; j <= 32; j++) { const a = j / 32 * 2 * Math.PI; rp.push(q[0], R.y + q[1] * Math.cos(a), R.z + q[1] * Math.sin(a)); rn.push(q[2], q[3] * Math.cos(a), q[3] * Math.sin(a)); } });
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < 32; j++) { const a = i * 33 + j, b = a + 33; ri.push(a, a + 1, b, b, a + 1, b + 1); }
  const rod = mesh([[1, 3, rp], [2, 3, rn]], ri);
  const pegs = scene.pegs.map(px => { const p = [], m = [], q = []; for (const z of [scene.wall, 2.6]) for (let j = 0; j <= 24; j++) { const a = j / 24 * 2 * Math.PI; p.push(px + 0.9 * Math.cos(a), R.y - R.r - 0.9 + 0.9 * Math.sin(a), z); m.push(Math.cos(a), Math.sin(a), 0); }
    const c = p.length / 3; p.push(px, R.y - R.r - 0.9, 2.6); m.push(0, 0, 1); for (let j = 0; j < 24; j++) q.push(j, j + 1, j + 25, j + 25, j + 1, j + 26, c, j + 25, j + 26); return mesh([[1, 3, p], [2, 3, m]], q); }); // what the needle rests on; only drawn, the yarn never gets there
  const gy = scene.ground, far = 4000, zw = scene.wall;
  const table = mesh([[1, 3, [-far, gy, zw, far, gy, zw, far, gy, far, -far, gy, far]], [2, 3, [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]]], [0, 1, 2, 0, 2, 3]);
  const wall = mesh([[1, 3, [-far, gy, zw, far, gy, zw, far, far, zw, -far, far, zw]], [2, 3, [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]]], [0, 1, 2, 0, 2, 3]);

  const TH = Math.ceil(Y.n / 1024), bufP = new Float32Array(1024 * TH * 4), bufD = new Float32Array(1024 * TH * 4);
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 1024, TH); return t; };
  const tP = tex(), tD = tex();
  const SM = 4096, tS = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tS); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, SM, SM);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tS, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = a => { const l = Math.hypot(...a); return a.map(c => c / l); }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[4 * c + r] += a[4 * k + r] * b[4 * c + k]; return o; };
  const look = (e, t) => { const z = nrm(sub(e, t)), x = nrm(crs([0, 1, 0], z)), y = crs(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
  const persp = (fov, asp, n, f) => { const s = 1 / Math.tan(fov / 2); return [s / asp, 0, 0, 0, 0, s, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  const ortho = (w, n, f) => [1 / w, 0, 0, 0, 0, 1 / w, 0, 0, 0, 0, 2 / (n - f), 0, 0, 0, (f + n) / (n - f), 1];
  const Ld = nrm([-0.42, 0.62, 0.72]), Lc = [0, scene.ground / 2, 10], Lm = mul(ortho(Math.max(120, 45 - scene.ground / 2), 10, 430), look([Lc[0] + Ld[0] * 220, Lc[1] + Ld[1] * 220, Lc[2] + Ld[2] * 220], Lc));

  return function draw(cam) {
    const w = canvas.clientWidth | 0, h = canvas.clientHeight | 0; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    for (let i = 0; i < Y.n; i++) { bufP[4 * i] = Y.x[3 * i]; bufP[4 * i + 1] = Y.x[3 * i + 1]; bufP[4 * i + 2] = Y.x[3 * i + 2]; if (i < Y.n - 1) { bufD[4 * i] = Y.m1[3 * i]; bufD[4 * i + 1] = Y.m1[3 * i + 1]; bufD[4 * i + 2] = Y.m1[3 * i + 2]; } }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tD); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, TH, gl.RGBA, gl.FLOAT, bufD);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tP); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, TH, gl.RGBA, gl.FLOAT, bufP);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    const eye = cam.eye, VP = mul(persp(cam.fov, w / h, 4, 6000), look(eye, cam.at));
    const drawYarn = (P, M) => { gl.useProgram(P.p); gl.uniform1i(P.u.uPos, 0); gl.uniform1i(P.u.uDir, 1); gl.uniform1i(P.u.uN, Y.n); gl.uniform1f(P.u.uR, Y.radius); gl.uniformMatrix4fv(P.u.uVP, false, M); if (P.u.uLen) gl.uniform1f(P.u.uLen, Y.n - 1); lightU(P); gl.bindVertexArray(tube.vao); gl.drawElementsInstanced(gl.TRIANGLES, tube.count, gl.UNSIGNED_SHORT, 0, Y.n - 1); };
    const lightU = P => { if (!P.u.uShadow) return; gl.uniform1i(P.u.uShadow, 2); gl.uniformMatrix4fv(P.u.uLight, false, Lm); gl.uniform3fv(P.u.uL, Ld); gl.uniform3fv(P.u.uEye, eye); };
    const drawSolid = (P, M, m, kind) => { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, M); if (P.u.uKind) gl.uniform1i(P.u.uKind, kind); lightU(P); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); };
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    drawYarn(yarnS, Lm); drawSolid(solidS, Lm, rod); pegs.forEach(g => drawSolid(solidS, Lm, g)); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, tS); gl.viewport(0, 0, w, h); gl.clearColor(0.1, 0.1, 0.1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawSolid(solidP, VP, wall, 2); drawSolid(solidP, VP, table, 1); drawSolid(solidP, VP, rod, 0); pegs.forEach(g => drawSolid(solidP, VP, g, 0)); drawYarn(yarnP, VP); gl.bindVertexArray(null);
  };
}
