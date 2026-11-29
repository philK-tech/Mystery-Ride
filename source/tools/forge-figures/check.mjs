// Freiraumprüfung der Creature-Forge-Figuren im Verlies: node tools/forge-figures/check.mjs
// Wertet die gebackenen Dateien (assets/forge/*.cfg) Vertex für Vertex in allen benutzten Clips aus,
// an den Plätzen aus vault.js, gegen Gangwände, Gewölbe, Nische, Podest, Säulen, Boden und Boot
// (dieselben Maße wie vaultClearanceReport in procfig.js).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, '..', '..', 'src');
const ctx = vm.createContext({ Math, console });
vm.runInContext(readFileSync(path.join(src, 'math.js'), 'utf8') + '\nthis.M = { riverCenterX, riverHalfWidth, riverWaterY };', ctx);
const { riverCenterX, riverHalfWidth, riverWaterY } = ctx.M;

const half = (h) => {
  const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  return e === 0 ? s * 2 ** -14 * (m / 1024) : s * 2 ** (e - 15) * (1 + m / 1024);
};
function load(name) {
  const buf = gunzipSync(readFileSync(path.join(here, '..', '..', 'assets', 'forge', `${name}.cfg`)));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
  const jl = new DataView(ab).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 8, jl)));
  const base = 8 + Math.ceil(jl / 4) * 4;
  const sec = (s, T) => new T(ab.slice(base + head.sections[s][0], base + head.sections[s][0] + head.sections[s][1]));
  const pos = sec('pos', Uint16Array), skin = sec('skin', Uint8Array);
  const B = head.bones.length, n = head.n;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) P[i] = head.bmin[i % 3] + (pos[i] / 65535) * (head.bmax[i % 3] - head.bmin[i % 3]);
  const clips = {};
  for (const c of head.clips) {
    const h = new Uint16Array(ab, base + c.off, c.frames * B * 7);
    clips[c.name] = { ...c, data: Float32Array.from(h, half), dur: (c.frames - (c.loop ? 0 : 1)) / c.fps };
  }
  return { head, B, n, P, skin, clips };
}
// Skinning-Matrizen (3x4-Zeilen) für einen Clip-Frame
function pose(fig, clip, f) {
  const { B, head } = fig, d = clip.data, world = new Float64Array(B * 12), out = new Float64Array(B * 12);
  const mul = (o, A, a, M, m) => {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      o[r * 4 + c] = A[a + r * 4] * M[m + c] + A[a + r * 4 + 1] * M[m + 4 + c] + A[a + r * 4 + 2] * M[m + 8 + c] + (c === 3 ? A[a + r * 4 + 3] : 0);
    }
  };
  const tmp = new Float64Array(12);
  for (let b = 0; b < B; b++) {
    const o = (f * B + b) * 7;
    let [x, y, z, w] = [d[o], d[o + 1], d[o + 2], d[o + 3]];
    const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l;
    const L = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), d[o + 4],
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), d[o + 5],
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), d[o + 6]];
    const p = head.bones[b].parent;
    if (p < 0) world.set(L, b * 12); else { mul(tmp, world, p * 12, L, 0); world.set(tmp, b * 12); }
    mul(tmp, world, b * 12, head.invBind, b * 12); out.set(tmp, b * 12);
  }
  return out;
}
function* vertices(fig, M, place, step = 2) {
  const { n, P, skin } = fig, cy = Math.cos(place.yaw), sy = Math.sin(place.yaw);
  const base = place.y + riverWaterY(place.waterZ ?? place.z);
  for (let v = 0; v < n; v += step) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const w = skin[v * 8 + 4 + k] / 255;
      if (!w) continue;
      const j = skin[v * 8 + k] * 12;
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
      x += w * (M[j] * px + M[j + 1] * py + M[j + 2] * pz + M[j + 3]);
      y += w * (M[j + 4] * px + M[j + 5] * py + M[j + 6] * pz + M[j + 7]);
      z += w * (M[j + 8] * px + M[j + 9] * py + M[j + 10] * pz + M[j + 11]);
    }
    // Mat4.compose mit rotY: x' = cy x + sy z, z' = -sy x + cy z
    yield [place.x + cy * x + sy * z, base + y, place.z - sy * x + cy * z, y];
  }
}

const vx = (z, side, off) => riverCenterX(z) + side * (riverHalfWidth(z) + off);
const zR = -190, zD = -226;
const at = (z, side, off, y, yaw, extra = {}) => ({ x: vx(z, side, off), y, z, yaw, ...extra });
// Boot: Bug 6,5 m vor der Kamera, Bugspitze bis 2,7 m über dem Wasser, halbe Breite 1,1 m.
// Der Wraith kreischt 10 m vor der Kamera; geprüft wird er dort, wo die Kamera ihm am nächsten kommt.
const CAM_Z_SHRIEK = -195.0;
const CASES = [
  ['skel', 'skeleton', ['dance', 'idle'], [at(-170.5, -1, 0.88, 1.05, Math.PI * 0.5)]],
  ['cultist', 'cultist', ['idle', 'summon', 'cast', 'alert'], [at(zR, 1, 3.1, 1.05, -Math.PI * 0.5, { waterZ: zR })]],
  ['hellhound', 'hellhound', ['howl', 'idle', 'look'], [at(zR, 1, 2.2, 1.05, -Math.PI * 0.5, { waterZ: zR })]],
  ['hellhound emerge', 'hellhound', ['emerge'], [at(zR, 1, 2.2, 1.05, -Math.PI * 0.5, { waterZ: zR, noFloor: true })]],
  ['wraith', 'wraith', ['rush', 'shriek'], [{ x: riverCenterX(-208), y: 1.4, z: -208, yaw: 0 }, { x: riverCenterX(CAM_Z_SHRIEK - 10), y: 2.0, z: CAM_Z_SHRIEK - 10, yaw: 0, boat: CAM_Z_SHRIEK }]],
  ['hero', 'hero', ['idle', 'attack1', 'attack2', 'attack3', 'heavy', 'block', 'victory'], [at(-225.8, -1, 3.35, 1.4, Math.atan2(-1.1, -2.5), { waterZ: zD })]],
  ['boss', 'boss', ['idle', 'roar', 'attack', 'hit', 'death'], [at(-228.3, -1, 4.45, 1.4, Math.atan2(1.1, 2.5), { waterZ: zD })]]
];
const pillarsZ = [-174, -194, -214, -232];
const figs = {};
const worst = new Map();
const note = (key, depth) => { if (depth > 0.01 && depth > (worst.get(key) || 0)) worst.set(key, depth); };

for (const [name, figName, clipNames, places] of CASES) {
  const fig = figs[figName] || (figs[figName] = load(figName));
  for (const clipName of clipNames) {
    const clip = fig.clips[clipName];
    if (!clip) { console.log(`FEHLT: ${figName} hat keinen Clip "${clipName}"`); continue; }
    for (let f = 0; f < clip.frames; f += 2) {
      const M = pose(fig, clip, f);
      for (const place of places) {
        const floor = place.y + riverWaterY(place.waterZ ?? place.z);
        for (const [sx, sy, sz, localY] of vertices(fig, M, place)) {
          const key = (what) => `${name} | ${clipName} | ${what}`;
          const cx = riverCenterX(sz), hw = riverHalfWidth(sz), relX = sx - cx;
          const inNiche = sz <= -184.2 && sz >= -195.8, inPed = sz <= -219.8 && sz >= -232.2;
          if (inNiche && relX > hw + 1.55) {
            note(key('Nische Rückwand'), relX - (hw + 5.6));
            note(key('Nische Decke'), sy - 7.5);
          } else if (inPed && relX < -(hw + 1.55)) {
            note(key('Podest Rückwand'), -relX - (hw + 7.6));
            note(key('Podest Decke'), sy - 8.2);
          } else if (!((inNiche && relX > 0) || (inPed && relX < 0))) {
            const wall = hw + 1.6;
            note(key(relX > 0 ? 'Gangwand rechts' : 'Gangwand links'), Math.abs(relX) - wall);
            const nx = Math.min(1, Math.abs(relX) / wall);
            note(key('Gewölbe'), sy - (5.4 + 5.1 * Math.sqrt(Math.max(0, 1 - nx * nx))));
          }
          for (const pz of pillarsZ) {
            if (Math.abs(sz - pz) > 1.5) continue;
            for (const side of [-1, 1]) {
              const px = riverCenterX(pz) + side * (riverHalfWidth(pz) + 1.25);
              note(key(`Säule ${side > 0 ? 'R' : 'L'} z=${pz}`), 0.35 - Math.hypot(sx - px, sz - pz));
            }
          }
          // Boden: Teile unter der Standfläche (ausser beim Aufsteigen aus dem Boden)
          if (!place.noFloor && !name.startsWith('wraith')) note(key('Boden'), floor - sy - 0.02);
          // Kante zum Wasser: Figuren auf dem Steg / Podest ragen nicht über die Kaimauer (hw + 0.71) hinaus nach unten
          if (place.boat !== undefined) {
            // Boot als Kasten: von 0,8 m hinter der Kamera bis zur Bugspitze 6,5 m davor, 1,1 m halbe Breite, bis 2,7 m hoch, plus 0,3 m Abstand
            const ahead = place.boat - sz;
            if (ahead > -0.8 && ahead < 6.5 + 0.3 && Math.abs(relX) < 1.1 + 0.3) note(key('Boot'), 2.7 + 0.3 + riverWaterY(sz) - sy);
          }
        }
      }
    }
  }
}
if (!worst.size) console.log('0 Verstöße.');
for (const [k, d] of [...worst.entries()].sort((a, b) => b[1] - a[1])) console.log(`${d.toFixed(3)} m  ${k}`);

// Duell: Ritter und Boss nach dem Ablauf in vault.js. Gezählt werden Vertices, die einander näher als
// 4 cm kommen (Waffentreffer sind gewollt, eine größere Zahl heißt, dass Körper ineinander stecken).
{
  const hero = figs.hero, boss = figs.boss;
  const ph = CASES.find((c) => c[0] === 'hero')[3][0], pb = CASES.find((c) => c[0] === 'boss')[3][0];
  const pairs = [['idle', 'roar'], ['attack1', 'hit'], ['attack2', 'attack'], ['attack3', 'hit'], ['heavy', 'hit'], ['block', 'attack'], ['victory', 'death']];
  for (const [hc, bc] of pairs) {
    let worstN = 0, worstT = 0;
    const ch = hero.clips[hc], cb = boss.clips[bc];
    for (let s = 0; s <= 10; s++) {
      const t = (s / 10) * Math.min(ch.dur, cb.dur);
      const grid = new Map(), cell = 0.04;
      for (const [x, y, z] of vertices(boss, pose(boss, cb, Math.min(cb.frames - 1, Math.round(t * cb.fps))), pb, 1)) {
        const k = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
        grid.set(k, true);
      }
      let n = 0;
      for (const [x, y, z] of vertices(hero, pose(hero, ch, Math.min(ch.frames - 1, Math.round(t * ch.fps))), ph, 1)) {
        if (grid.has(`${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`)) n++;
      }
      if (n > worstN) { worstN = n; worstT = t; }
    }
    console.log(`Duell ${hc} / ${bc}: höchstens ${worstN} Ritter-Vertices in Berührung (t = ${worstT.toFixed(2)} s)`);
  }
}
