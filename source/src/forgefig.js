// forgefig.js: Verliesfiguren aus Creature Forge (gebacken mit Creature-Forge/tools/vault-figures/bake-mystery-ride.mjs)
// Format CFG1 (siehe dort): Mesh mit sRGB-Grundfarbe und Leuchtmaske je Vertex, Skinning mit bis zu 64 Knochen,
// Clips als lokale Drehung und Verschiebung je Knochen. Die Knochenmatrizen entstehen hier auf der CPU,
// damit der Kopf einem Ziel folgen kann (lookAt). Gezeichnet wird mit FS_OPAQUE, Material 40.
//
// Gleiche Bedienung wie spawnProcFigure (procfig.js):
//   const f = spawnForgeFigure('skeleton', { x, y, z, yaw, waterZ, clip: 'idle', tint, visible });
//   f.play('alert', 0.25, 1.0); f.clipDone(); f.lookAt = [x, y, z] | null;
//   f.dissolve = 0..1 löst die Figur auf (Farbe des glühenden Rands: f.dissolveColor)
// y ist die Höhe der Fußsohlen über dem Wasser bei waterZ (bzw. z), wie bei den prozeduralen Figuren.

const FORGE_FIGURE_ASSETS = {
  hero: () => __ASSET__("cf-hero"),
  skeleton: () => __ASSET__("cf-skeleton"),
  cultist: () => __ASSET__("cf-cultist"),
  wraith: () => __ASSET__("cf-wraith"),
  boss: () => __ASSET__("cf-boss"),
  hellhound: () => __ASSET__("cf-hellhound"),
};

const VS_FORGE_SKIN = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;       // 0..1, quantisiert zwischen uQMin und uQMin + uQSize
layout(location = 1) in vec3 aNormal;
layout(location = 3) in vec4 aColor;     // sRGB-Grundfarbe, Alpha = Leuchtmaske
layout(location = 6) in uvec4 aJoints;
layout(location = 7) in vec4 aWeights;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform vec3 uOffset;
uniform vec4 uTint;
uniform vec3 uQMin;
uniform vec3 uQSize;
uniform vec4 uBones[192];                // bis 64 Knochen, je 3 Zeilen einer 3x4-Matrix

out vec3 vWorldPos;
out vec3 vLocalPos;
out vec3 vObjPos;
out vec3 vNormal;
out vec2 vUv;
out vec3 vExtra;
out vec4 vTint;
out float vMatId;
out float vSeed;

mat4 boneMat(uint i) {
  vec4 r0 = uBones[i * 3u], r1 = uBones[i * 3u + 1u], r2 = uBones[i * 3u + 2u];
  return mat4(vec4(r0.x, r1.x, r2.x, 0.0), vec4(r0.y, r1.y, r2.y, 0.0), vec4(r0.z, r1.z, r2.z, 0.0), vec4(r0.w, r1.w, r2.w, 1.0));
}

void main() {
  vec3 p = uQMin + aPos * uQSize;
  mat4 skin = boneMat(aJoints.x) * aWeights.x + boneMat(aJoints.y) * aWeights.y
            + boneMat(aJoints.z) * aWeights.z + boneMat(aJoints.w) * aWeights.w;
  vec4 sp = skin * vec4(p, 1.0);
  vec3 sn = mat3(skin) * aNormal;
  vec4 wp = uModel * sp;
  vLocalPos = wp.xyz;
  vObjPos = p;
  vWorldPos = wp.xyz + uOffset;
  vNormal = normalize(mat3(uModel) * sn);
  vUv = vec2(aColor.a, 0.0);
  vExtra = aColor.rgb;
  vTint = uTint;
  vMatId = 40.0;
  vSeed = fract(uModel[3].x * 0.137 + uModel[3].z * 0.071);
  gl_Position = uViewProj * vec4(vWorldPos, 1.0);
}`;

let _ffProg = null;
const _ffData = new Map();      // Name -> Figurdaten oder Promise
const _FF_FIGS = [];

function _ffHalf(h) {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m ? NaN : s * Infinity;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}

function _ffParse(buf) {
  const u8 = new Uint8Array(buf);
  if (u8[0] !== 67 || u8[1] !== 70 || u8[2] !== 71 || u8[3] !== 49) throw new Error("kein CFG1");
  const jl = new DataView(buf).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl)));
  const base = 8 + Math.ceil(jl / 4) * 4;
  const sec = (s) => buf.slice(base + head.sections[s][0], base + head.sections[s][0] + head.sections[s][1]);
  const B = head.bones.length;
  const clips = {};
  for (const c of head.clips) {
    const n = c.frames * B * 7;
    const half = new Uint16Array(buf, base + c.off, n);
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = _ffHalf(half[i]);
    clips[c.name] = { fps: c.fps, frames: c.frames, loop: c.loop, data: f, dur: (c.frames - (c.loop ? 0 : 1)) / c.fps };
  }
  return { head, pos: sec("pos"), nrm: sec("nrm"), col: sec("col"), skin: sec("skin"), idx: sec("idx"), clips };
}

function _ffUpload(d) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  buf(d.pos); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 6, 0);
  buf(d.nrm); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
  buf(d.col); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 4, 0);
  buf(d.skin);
  gl.enableVertexAttribArray(6); gl.vertexAttribIPointer(6, 4, gl.UNSIGNED_BYTE, 8, 0);
  gl.enableVertexAttribArray(7); gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, true, 8, 4);
  for (const loc of [2, 4, 5, 8, 9]) gl.disableVertexAttribArray(loc);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const h = d.head;
  return {
    vao, count: h.ni, idx32: h.idx32, head: h, clips: d.clips, bones: h.bones.length,
    headBone: h.bones.findIndex((b) => b.id === "head"),
    invBind: new Float32Array(h.invBind),
    qmin: h.bmin, qsize: [h.bmax[0] - h.bmin[0], h.bmax[1] - h.bmin[1], h.bmax[2] - h.bmin[2]],
  };
}

function _ffLoad(name) {
  if (_ffData.has(name)) return _ffData.get(name);
  const p = (async () => {
    if (typeof DecompressionStream === "undefined") throw new Error("DecompressionStream fehlt");
    const bytes = Uint8Array.from(atob(FORGE_FIGURE_ASSETS[name]()), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    const buf = await new Response(stream).arrayBuffer();
    const fig = _ffUpload(_ffParse(buf));
    _ffData.set(name, fig);
    return fig;
  })();
  p.catch((e) => console.warn("Figur " + name + " konnte nicht geladen werden:", e));
  _ffData.set(name, p);
  return p;
}

// Ungefähre Maße bis die Daten geladen sind (danach aus der Datei)
const _FF_SIZE = { hero: [0.45, 1.85], skeleton: [0.5, 1.87], cultist: [0.45, 1.79], wraith: [0.6, 2.04], boss: [1.3, 4.26], hellhound: [0.6, 1.1] };

function spawnForgeFigure(name, o = {}) {
  const size = _FF_SIZE[name] || [0.5, 1.8];
  const scale = o.scale !== undefined ? o.scale : 1.0;
  const f = {
    type: name, x: o.x || 0, y: o.y || 0, z: o.z || 0, yaw: o.yaw || 0, scale,
    tint: o.tint ? [o.tint[0], o.tint[1], o.tint[2], 1] : [1, 1, 1, 1],
    visible: o.visible !== undefined ? !!o.visible : true,
    waterZ: o.waterZ, lookAt: null, strikeAt: null,
    radius: size[0] * scale, top: size[1] * scale,
    ready: false, fig: null, clip: o.clip || "idle", clipNames: [],
    t: 0, prev: null, pt: 0, fade: 0, fadeDur: 0, speed: 1, headYaw: 0,
    dissolve: 0, dissolveColor: [1.0, 0.45, 0.1],
    bones: new Float32Array(192 * 4),
    play(clip, fade = 0.2, speed = 1) {
      if (this.fig && !this.fig.clips[clip]) return false;
      if (clip === this.clip && !this.clipDone()) { this.speed = speed; return true; }
      if (fade > 0 && clip !== this.clip) { this.prev = this.clip; this.pt = this.t; } else this.prev = null;
      this.clip = clip; this.t = 0; this.fade = 0; this.fadeDur = Math.max(0.0001, fade); this.speed = speed;
      return true;
    },
    clipDone() { const c = this.fig && this.fig.clips[this.clip]; return !!c && !c.loop && this.t >= c.dur; },
  };
  _ffLoad(name).then((fig) => {
    f.fig = fig; f.ready = true; f.clipNames = Object.keys(fig.clips);
    if (!fig.clips[f.clip]) f.clip = f.clipNames[0];
    f.radius = fig.head.radius * f.scale; f.top = fig.head.height * f.scale;
  });
  _FF_FIGS.push(f);
  return f;
}

function removeForgeFigure(f) {
  const i = _FF_FIGS.indexOf(f);
  if (i >= 0) _FF_FIGS.splice(i, 1);
}

// Lokale Transformationen (Quaternion + Verschiebung) eines Clips zur Zeit t, gewichtet in acc addieren
function _ffSample(fig, clipName, t, w, acc) {
  const c = fig.clips[clipName];
  if (!c) return;
  const B = fig.bones, n = c.frames;
  let ft = t * c.fps;
  if (c.loop) ft = ((ft % n) + n) % n; else ft = Math.min(Math.max(ft, 0), n - 1);
  const f0 = Math.floor(ft), f1 = c.loop ? (f0 + 1) % n : Math.min(f0 + 1, n - 1), a = ft - f0;
  const d = c.data, o0 = f0 * B * 7, o1 = f1 * B * 7;
  for (let b = 0; b < B; b++) {
    const i0 = o0 + b * 7, i1 = o1 + b * 7, k = b * 7;
    // Quaternionen auf dieselbe Halbkugel bringen, bevor gemischt wird
    let s1 = d[i0] * d[i1] + d[i0 + 1] * d[i1 + 1] + d[i0 + 2] * d[i1 + 2] + d[i0 + 3] * d[i1 + 3] < 0 ? -1 : 1;
    let qx = d[i0] * (1 - a) + d[i1] * a * s1, qy = d[i0 + 1] * (1 - a) + d[i1 + 1] * a * s1;
    let qz = d[i0 + 2] * (1 - a) + d[i1 + 2] * a * s1, qw = d[i0 + 3] * (1 - a) + d[i1 + 3] * a * s1;
    const s2 = acc[k] * qx + acc[k + 1] * qy + acc[k + 2] * qz + acc[k + 3] * qw < 0 ? -1 : 1;
    acc[k] += qx * w * s2; acc[k + 1] += qy * w * s2; acc[k + 2] += qz * w * s2; acc[k + 3] += qw * w * s2;
    for (let j = 4; j < 7; j++) acc[k + j] += (d[i0 + j] * (1 - a) + d[i1 + j] * a) * w;
  }
}

const _ffAcc = new Float32Array(64 * 7);
const _ffWorld = new Float32Array(64 * 12);

function _ffPose(f) {
  const fig = f.fig, B = fig.bones;
  _ffAcc.fill(0, 0, B * 7);
  const k = f.prev ? Math.min(1, f.fade / f.fadeDur) : 1;
  _ffSample(fig, f.clip, f.t, k, _ffAcc);
  if (f.prev && k < 1) _ffSample(fig, f.prev, f.pt, 1 - k, _ffAcc);
  else f.prev = null;
  const heads = fig.head.bones;
  for (let b = 0; b < B; b++) {
    const o = b * 7;
    let x = _ffAcc[o], y = _ffAcc[o + 1], z = _ffAcc[o + 2], w = _ffAcc[o + 3];
    // Kopf wendet sich dem Ziel zu: zusätzliche Drehung um die Hochachse
    if (b === fig.headBone && f.headYaw !== 0) {
      const h = f.headYaw * 0.5, hs = Math.sin(h), hc = Math.cos(h);
      const nx = hc * x + hs * z, ny = hc * y + hs * w, nz = hc * z - hs * x, nw = hc * w - hs * y;
      x = nx; y = ny; z = nz; w = nw;
    }
    const len = Math.hypot(x, y, z, w) || 1;
    x /= len; y /= len; z /= len; w /= len;
    // lokale 3x4-Matrix (Zeilen)
    const l = [
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), _ffAcc[o + 4],
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), _ffAcc[o + 5],
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), _ffAcc[o + 6],
    ];
    const p = heads[b].parent, W = b * 12;
    if (p < 0) { for (let i = 0; i < 12; i++) _ffWorld[W + i] = l[i]; }
    else _ffMul(_ffWorld, W, _ffWorld, p * 12, l, 0);
    // Skinning-Matrix = Welt * inverse Ruhelage
    _ffMul(f.bones, b * 12, _ffWorld, W, fig.invBind, b * 12);
  }
}

// out[o..o+12] = A[a..] * B[b..] (3x4-Zeilenmatrizen, letzte Zeile 0 0 0 1)
function _ffMul(out, o, A, a, Bm, b) {
  for (let r = 0; r < 3; r++) {
    const a0 = A[a + r * 4], a1 = A[a + r * 4 + 1], a2 = A[a + r * 4 + 2], a3 = A[a + r * 4 + 3];
    for (let c = 0; c < 4; c++) {
      out[o + r * 4 + c] = a0 * Bm[b + c] + a1 * Bm[b + 4 + c] + a2 * Bm[b + 8 + c] + (c === 3 ? a3 : 0);
    }
  }
}

function updateForgeFigures(dt, cam) {
  const stepDt = Math.max(0.0, Math.min(0.1, dt || 0));
  for (const f of _FF_FIGS) {
    f.t += stepDt * f.speed;
    if (f.prev) f.pt += stepDt;
    if (f.fade < f.fadeDur) f.fade += stepDt;
    if (!f.fig || !f.visible) continue;
    // Kopf zum Ziel drehen (weich, höchstens 70 Grad)
    let target = 0;
    if (f.lookAt) {
      const dx = f.lookAt[0] - f.x, dz = f.lookAt[2] - f.z;
      let a = Math.atan2(dx, dz) - f.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      target = Math.max(-1.2, Math.min(1.2, a));
    }
    f.headYaw += (target - f.headYaw) * Math.min(1, stepDt * 5.0);
    if (cam) {
      const dx = f.x - cam[0], dz = f.z - cam[2];
      if (dx * dx + dz * dz > 90.0 * 90.0) continue;
    }
    _ffPose(f);
  }
}

const _ffModel = new Float32Array(16);
const _ffPosV = [0, 0, 0];
// innerhalb von drawScene aufrufen; übernimmt dieselben Szenen-Uniforms wie progOpaque
function drawForgeFigures(pass, vp, cam) {
  if (!_FF_FIGS.some((f) => f.visible && f.fig)) return;
  if (!_ffProg) _ffProg = createProgram(gl, VS_FORGE_SKIN, FS_OPAQUE);
  const u = _ffProg.u;
  gl.useProgram(_ffProg.prog);
  gl.uniform3fv(u.uZoneW, camZone);
  gl.uniform1f(u.uVault, camVault);
  setPointLightUniforms(u);
  gl.uniformMatrix4fv(u.uViewProj, false, vp);
  gl.uniform1f(u.uTime, state.time);
  gl.uniform3fv(u.uCamPos, cam);
  gl.uniform3fv(u.uRidePos, ridePos);
  gl.uniform4f(u.uBoat, ridePos[0], ridePos[2], boatHeading, 0.0);
  gl.uniform1f(u.uClip, pass.reflect ? 1.0 : 0.0);
  gl.uniform2f(u.uScreen, canvas.width, canvas.height);
  gl.uniform3f(u.uOffset, 0, 0, 0);
  for (const f of _FF_FIGS) {
    if (!f.visible || !f.fig || f.dissolve >= 1.0) continue;
    _ffPosV[0] = f.x;
    _ffPosV[1] = f.y + riverWaterY(f.waterZ !== undefined ? f.waterZ : f.z);
    _ffPosV[2] = f.z;
    Mat4.compose(_ffModel, _ffPosV, f.yaw, 0, 0, [f.scale, f.scale, f.scale]);
    gl.uniformMatrix4fv(u.uModel, false, _ffModel);
    gl.uniform4fv(u.uTint, f.tint);
    gl.uniform1f(u.uDissolve, f.dissolve);
    gl.uniform3fv(u.uDissolveCol, f.dissolveColor);
    gl.uniform3fv(u.uQMin, f.fig.qmin);
    gl.uniform3fv(u.uQSize, f.fig.qsize);
    gl.uniform4fv(u.uBones, f.bones);
    gl.bindVertexArray(f.fig.vao);
    gl.drawElements(gl.TRIANGLES, f.fig.count, f.fig.idx32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
  }
  gl.bindVertexArray(null);
  gl.useProgram(progOpaque.prog);
}

// --- Rauch, Feuer und Glut für die Verliesszenen ---
// forgeFx(kind, x, y, z, n, spread): y in Weltkoordinaten. kind: "smoke", "mist" (bläulicher Rauch), "fire", "ember".
// Rauch deckt ab (vormultipliziertes Alpha), Feuer und Glut leuchten additiv.
const VS_FORGE_FX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aPosSize;
layout(location = 1) in vec4 aColor;    // vormultipliziert: rgb * a, a (0 = rein additiv)
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uViewH;
out vec4 vColor;
void main() {
  float dist = length(aPosSize.xyz - uCamPos);
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPosSize.xyz, 1.0);
  gl_PointSize = clamp(aPosSize.w * uViewH / max(dist, 0.5), 1.0, 384.0);
}`;
const FS_FORGE_FX = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float k = (1.0 - r2) * (1.0 - r2);
  fragColor = vColor * k;
}`;
const _FFX_MAX = 900;
const _ffx = { list: [], data: new Float32Array(_FFX_MAX * 8), vao: null, buf: null, prog: null };

function forgeFx(kind, x, y, z, n, spread = 0.3) {
  for (let i = 0; i < n && _ffx.list.length < _FFX_MAX; i++) {
    const a = Math.random() * 6.2832, r = Math.sqrt(Math.random()) * spread;
    const p = { kind, x: x + Math.cos(a) * r, y: y + (Math.random() - 0.5) * spread * 0.6, z: z + Math.sin(a) * r, vx: 0, vy: 0, vz: 0, age: 0, life: 1, seed: Math.random() };
    if (kind === "fire") { p.vy = 1.6 + Math.random() * 1.8; p.vx = (Math.random() - 0.5) * 0.6; p.vz = (Math.random() - 0.5) * 0.6; p.life = 0.5 + Math.random() * 0.6; }
    else if (kind === "ember") { p.vy = 0.8 + Math.random() * 2.2; p.vx = (Math.random() - 0.5) * 1.6; p.vz = (Math.random() - 0.5) * 1.6; p.life = 1.0 + Math.random() * 1.2; }
    else { p.vy = 0.35 + Math.random() * 0.6; p.vx = (Math.random() - 0.5) * 0.5; p.vz = (Math.random() - 0.5) * 0.5; p.life = 2.2 + Math.random() * 1.8; }
    _ffx.list.push(p);
  }
}

function updateForgeFx(dt) {
  const d = Math.max(0, Math.min(0.1, dt || 0));
  const L = _ffx.list;
  for (let i = L.length - 1; i >= 0; i--) {
    const p = L[i];
    p.age += d;
    if (p.age >= p.life) { L[i] = L[L.length - 1]; L.pop(); continue; }
    const drag = p.kind === "ember" ? 0.4 : 1.2;
    p.vx -= p.vx * drag * d; p.vz -= p.vz * drag * d;
    if (p.kind === "ember") p.vy -= 1.2 * d;
    p.x += p.vx * d; p.y += p.vy * d; p.z += p.vz * d;
  }
}

function drawForgeFx(vp, cam, viewH) {
  const L = _ffx.list;
  if (!L.length) return;
  if (!_ffx.prog) {
    _ffx.prog = createProgram(gl, VS_FORGE_FX, FS_FORGE_FX);
    _ffx.vao = gl.createVertexArray();
    gl.bindVertexArray(_ffx.vao);
    _ffx.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, _ffx.buf);
    gl.bufferData(gl.ARRAY_BUFFER, _ffx.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    gl.bindVertexArray(null);
  }
  const D = _ffx.data;
  for (let i = 0; i < L.length; i++) {
    const p = L[i], u = p.age / p.life, o = i * 8;
    let size, r, g, b, a, k;
    if (p.kind === "fire") {
      size = 0.55 * (1.0 - u * 0.7); k = (1.0 - u) * 2.6;
      r = 1.0 * k; g = (0.6 - 0.4 * u) * k; b = 0.12 * (1.0 - u) * k; a = 0.0;
    } else if (p.kind === "ember") {
      size = 0.07; k = (1.0 - u) * 3.0;
      r = 1.0 * k; g = 0.45 * k; b = 0.08 * k; a = 0.0;
    } else {
      const mist = p.kind === "mist";
      size = (mist ? 0.5 : 0.6) + u * (mist ? 1.4 : 2.0);
      a = 0.42 * Math.sin(Math.min(1.0, u * 3.0) * 1.5708) * (1.0 - u);
      const c = mist ? [0.30, 0.40, 0.50] : [0.20, 0.19, 0.20];
      r = c[0] * a; g = c[1] * a; b = c[2] * a;
    }
    D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = size;
    D[o + 4] = r; D[o + 5] = g; D[o + 6] = b; D[o + 7] = a;
  }
  const u = _ffx.prog.u;
  gl.useProgram(_ffx.prog.prog);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniformMatrix4fv(u.uViewProj, false, vp);
  gl.uniform3fv(u.uCamPos, cam);
  gl.uniform1f(u.uViewH, viewH);
  gl.bindVertexArray(_ffx.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, _ffx.buf);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, D.subarray(0, L.length * 8));
  gl.drawArrays(gl.POINTS, 0, L.length);
  gl.bindVertexArray(null);
  gl.blendFunc(gl.ONE, gl.ONE);
}
