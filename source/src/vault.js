// vault.js: Verlies-Szenen (z = -160 bis -240), Laufsteg, Nische, Podest und Figurensteuerung
// Angepasst für kollisionsfreie Bewegung (Gangwände, Säulen, Nische, Podest, Boot) und präzise Treffer (strikeAt).

const VAULT_STONE_TINT = [0.14, 0.15, 0.19, 1.0];
const VAULT_ALTAR_TINT = [0.18, 0.20, 0.24, 1.0];
const VAULT_RITUAL_GREEN = [0.35, 1.0, 0.55, 1.0];
const VAULT_NORMAL_TINT = [1.0, 1.0, 1.0, 1.0];

const VAULT_SCENES = [
  { type: "vaultGuard",  z: -172, side: -1, dur: 11.0, trigger: 10.5, slow: 0.14, zoom: 0.25 },
  { type: "vaultRitual", z: -190, side:  1, dur: 11.5, trigger: 14.5, slow: 0.14, zoom: 0.30 },
  { type: "vaultWraith", z: -206, side:  1, dur: 9.0,  trigger: 16.0, slow: 0.12, zoom: 0.20 },
  { type: "vaultDuel",   z: -226, side: -1, dur: 14.0, trigger: 14.0, slow: 0.12, zoom: 0.35 }
];

const VAULT_RIT = { z: -190.0, w: 11.6 };
const VAULT_DUEL = { z: -226.0, w: 12.4 };

const VAULT_LIGHTS = (() => {
  const zRit = VAULT_RIT.z, xRit = riverCenterX(zRit) + (riverHalfWidth(zRit) + 4.2);
  const zDuel = VAULT_DUEL.z, xDuel = riverCenterX(zDuel) - (riverHalfWidth(zDuel) + 6.5);
  return [
    { x: xRit, y: 2.5 + riverWaterY(zRit), z: zRit, color: [0.35, 0.95, 0.55], radius: 7.5, flicker: true },
    { x: xDuel, y: 4.2 + riverWaterY(zDuel), z: zDuel - 3.5, color: [1.0, 0.62, 0.24], radius: 10.0, flicker: true },
    { x: xDuel, y: 4.2 + riverWaterY(zDuel), z: zDuel + 3.5, color: [1.0, 0.62, 0.24], radius: 10.0, flicker: true }
  ];
})();

function vaultWallGap(z, side) {
  if (side > 0 && z <= -185.0 && z >= -195.0) return true;
  if (side < 0 && z <= -221.0 && z >= -231.0) return true;
  return false;
}

function buildVaultWalkwayMesh() {
  const b = createGeometryBuilder();
  addBox(b, [0, -0.10, 0], [1.0, 0.20, 1.0], 0, 0, 36, 0.0);
  addBox(b, [0, -0.01, 0], [1.02, 0.03, 1.02], 0, 0, 36, 0.15);
  b.computeFacetedNormals();
  return b;
}

function buildVaultAltarMesh() {
  const b = createGeometryBuilder();
  addBox(b, [0, 0.12, 0], [0.95, 0.24, 0.95], 0, 0, 36, 0.0);
  addBox(b, [0, 0.55, 0], [0.62, 0.65, 0.52], 0, 0, 36, 0.1);
  addBox(b, [0, 0.94, 0], [0.74, 0.14, 0.64], 0, 0, 36, 0.25);
  addBox(b, [0, 1.06, -0.20], [0.12, 0.10, 0.12], 0, 0, 38, 0.0);
  addBox(b, [0, 1.06,  0.20], [0.12, 0.10, 0.12], 0, 0, 38, 0.0);
  b.computeFacetedNormals();
  return b;
}

function buildVaultChamberMesh() {
  const b = createGeometryBuilder();
  addBox(b, [0, 0.10, 0], [1.0, 0.20, 1.0], 0, 0, 36, 0.0);
  addBox(b, [0, 0.50, -0.46], [1.0, 1.0, 0.08], 0, 0, 36, 0.0);
  addBox(b, [-0.46, 0.50, 0], [0.08, 1.0, 1.0], 0, 0, 36, 0.0);
  addBox(b, [ 0.46, 0.50, 0], [0.08, 1.0, 1.0], 0, 0, 36, 0.0);
  addBox(b, [0, 0.96, 0], [1.0, 0.08, 1.0], 0, 0, 36, 0.0);
  b.computeFacetedNormals();
  return b;
}

const VAULT_PROP_GROUPS = [
  ["vaultWalkway", buildVaultWalkwayMesh, 3.0],
  ["vaultAltar",   buildVaultAltarMesh,   2.0],
  ["vaultChamber", buildVaultChamberMesh, 7.0]
];

function placeVaultProps(pushInst) {
  for (let z = -158.0; z >= -242.0; z -= 4.0) {
    const cx = riverCenterX(z), hw = riverHalfWidth(z), slope = -Math.atan(riverSlopeX(z));
    for (const side of [-1, 1]) pushInst("vaultWalkway", [cx + side * (hw + 1.155), 1.05, z], slope, 0, 0, [0.95, 1.0, 4.32], VAULT_STONE_TINT);
  }
  {
    const z = VAULT_RIT.z, cx = riverCenterX(z), hw = riverHalfWidth(z), D = 4.6, H = 9.0;
    pushInst("vaultChamber", [cx + (hw + 1.4 + D * 0.5), 1.05 - 0.20 * H, z], -Math.PI * 0.5, 0, 0, [VAULT_RIT.w, H, D], VAULT_STONE_TINT, false);
    pushInst("vaultAltar", [cx + (hw + 4.4), 1.05, z], -Math.PI * 0.5, 0, 0, [1.5, 1.15, 1.6], VAULT_ALTAR_TINT, false);
  }
  {
    const z = VAULT_DUEL.z, cx = riverCenterX(z), hw = riverHalfWidth(z), D = 7.0, H = 9.5;
    pushInst("vaultChamber", [cx - (hw + 1.2 + D * 0.5), 1.4 - 0.20 * H, z], Math.PI * 0.5, 0, 0, [VAULT_DUEL.w, H, D], VAULT_STONE_TINT, false);
  }
}

const _vault = { inited: false, reported: false, figs: null, howled: false };
const _vx = (z, side, off) => riverCenterX(z) + side * (riverHalfWidth(z) + off);

function _initVaultFigures() {
  if (_vault.inited) return;
  _vault.inited = true;
  const hidden = { tint: VAULT_NORMAL_TINT, clip: "idle", visible: false, scale: 1.0 };
  const zR = VAULT_RIT.z, zD = VAULT_DUEL.z;

  // Positionen auf 0.88 m ab Ufer auf dem Steg (Mitte zwischen Kaimauer 0.71 m und Wand 1.60 m, Abstand zu Säulen bei 1.25 m und Wand bei 1.60 m)
  _vault.figs = {
    // Szene 1: ein Skelett ohne Waffen tanzt auf dem Steg (3,5 m vor der Säule bei z -174)
    skel: spawnForgeFigure("skeleton", { ...hidden, x: _vx(-170.5, -1, 0.88), y: 1.05, z: -170.5, yaw: Math.PI * 0.5, clip: "dance" }),
    cultist: spawnForgeFigure("cultist", { ...hidden, waterZ: zR, x: _vx(zR, 1, 3.1), y: 1.05, z: zR, yaw: -Math.PI * 0.5 }),
    // Szene 2: die Beschwörerin ruft den Höllenhund aus dem Boden der Nische
    hellhound: spawnForgeFigure("hellhound", { ...hidden, waterZ: zR, x: _vx(zR, 1, 2.2), y: -1.2, z: zR, yaw: -Math.PI * 0.5, clip: "emerge" }),
    wraith: spawnForgeFigure("wraith", { ...hidden, x: riverCenterX(-208), y: 1.4, z: -208, yaw: 0.0, clip: "rush" }),
    // Szene 4: Held und Boss auf dem Podest mit ~2.7 m Abstand, sicher entfernt von Säule (-232, +1.25) und Rückwand (+7.6)
    hero: spawnForgeFigure("hero", { ...hidden, waterZ: zD, x: _vx(-225.8, -1, 3.35), y: 1.4, z: -225.8, yaw: Math.atan2(-1.1, -2.5) }),
    boss: spawnForgeFigure("boss", { ...hidden, waterZ: zD, x: _vx(-228.3, -1, 4.45), y: 1.4, z: -228.3, yaw: Math.atan2(1.1, 2.5) })
  };


  if (!_vault.reported && typeof vaultClearanceReport === "function") {
    _vault.reported = true;
    const rep = vaultClearanceReport();
    if (rep.length === 0) console.log("[vaultClearanceReport] 0 Verstöße.");
    else console.warn("[vaultClearanceReport] Verstöße:", rep);
  }
}

function _setClipOnce(fig, key, clip, blend = 0.2, speed = 1.0) {
  if (fig._curClipKey !== key) {
    fig._curClipKey = key;
    fig.play(clip, blend, speed);
  }
}

function updateVault(ctx) {
  _initVaultFigures();
  const { cam, t, scene, st, aheadDist, focus, duck, cue, light } = ctx;
  const f = _vault.figs;
  const inRange = (z) => { const d = aheadDist(z); return d <= 60.0 && d >= -20.0; };

  // --- Szene 1: Der Tanz der Toten (z ≈ -172, links) ---
  {
    f.skel.visible = inRange(-170.5);
    _setClipOnce(f.skel, "g_dance", "dance", 0.3);
    if (scene === "vaultGuard") {
      f.skel.lookAt = st < 8.0 ? cam : null;
      cue("boneRattle", 0.3, -0.65);
      cue("boneRattle", 4.0, -0.65);
      cue("boneRattle", 7.5, -0.65);
      focus(f.skel.x + 0.6, 2.05, f.skel.z);
    } else {
      f.skel.lookAt = null;
    }
  }

  // --- Szene 2: Die Beschwörung (z ≈ -190, rechts) ---
  {
    const zR = VAULT_RIT.z, dog = f.hellhound;
    f.cultist.visible = inRange(zR);
    if (scene === "vaultRitual") {
      const pulse = 0.85 + 0.15 * Math.sin(t * 7.0);
      if (st < 2.2) {
        _setClipOnce(f.cultist, "r_idle", "idle", 0.2);
        f.cultist.tint = VAULT_NORMAL_TINT;
        dog.visible = false;
      } else if (st < 7.2) {
        _setClipOnce(f.cultist, "r_summon", "summon", 0.25);
        f.cultist.tint = VAULT_RITUAL_GREEN;
        cue("chant", 2.3, 0.7);
        // der Hund steigt aus dem Boden der Nische, umweht von Rauch
        const u = Math.max(0.0, Math.min(1.0, (st - 2.6) / 3.0));
        dog.visible = st > 2.6;
        dog.y = -1.2 + u * u * (3.0 - 2.0 * u) * 2.25;
        _setClipOnce(dog, "r_dog_emerge", "emerge", 0.2);
        if (st > 2.6 && st < 6.2 && Math.random() < 0.5) forgeFx("mist", dog.x, 1.15 + riverWaterY(zR), dog.z, 2, 0.7);
        if (st > 2.6 && st < 6.2 && Math.random() < 0.3) forgeFx("ember", dog.x, 1.2 + riverWaterY(zR), dog.z, 1, 0.5);
        cue("boneRattle", 3.0, 0.65);
        light(dog.x, 1.9, zR, [0.25 * 3, 1.0 * 3, 0.5 * 3 * pulse], 8.5);
      } else {
        if (st < 8.6) {
          _setClipOnce(f.cultist, "r_cast", "cast", 0.2);
          cue("ritualBurst", 7.3, 0.75);
        } else {
          _setClipOnce(f.cultist, "r_alert", "alert", 0.25);
        }
        f.cultist.tint = VAULT_NORMAL_TINT;
        dog.visible = true;
        dog.y = 1.05;
        // der Höllenhund heult wie der Wolf im Nebelwald
        if (st >= 7.6) _setClipOnce(dog, "r_dog_howl", "howl", 0.3);
        if (st >= 7.9 && !_vault.howled) { _vault.howled = true; if (typeof playHowl === "function") playHowl(); }
        light(dog.x, 1.8, zR, [0.9, 0.35, 0.08], 5.0);
      }
      focus(lerp(dog.x, f.cultist.x, 0.4), 1.9, zR);
    } else {
      _vault.howled = false;
      if (aheadDist(zR) > 14.5) {
        f.cultist.tint = VAULT_NORMAL_TINT;
        _setClipOnce(f.cultist, "r_idle0", "idle", 0.3);
        dog.visible = false;
        dog.y = -1.2;
        _setClipOnce(dog, "r_dog_wait", "emerge", 0.0);
      } else {
        dog.visible = inRange(zR);
        dog.y = 1.05;
        _setClipOnce(dog, "r_dog_idle", "idle", 0.3);
      }
    }
  }

  // --- Szene 3: Der Wraith (z ≈ -206): stürmt heran, kreischt hoch über dem Bug und zerfällt zu Rauch ---
  {
    const w = f.wraith;
    w.visible = scene === "vaultWraith" && w.dissolve < 1.0;
    if (scene === "vaultWraith") {
      // 10 m vor der Kamera: der Bug endet 6,5 m vor der Kamera und ragt bis 2,7 m über das Wasser
      const zStart = -208.0, zRoar = cam[2] - 10.0;
      if (st < 4.2) {
        const u = st / 4.2, e = u * u * (3.0 - 2.0 * u);
        const zW = lerp(zStart, zRoar, e);
        w.z = zW;
        w.x = riverCenterX(zW) + Math.sin(st * 1.4) * 0.65 * (1.0 - e);
        w.y = lerp(1.4, 2.0, e) + Math.sin(st * 3.0) * 0.08;
        w.yaw = 0.0;
        w.dissolve = 0.0;
        _setClipOnce(w, "w_rush", "rush", 0.2, 1.1);
        light(w.x, w.y + 0.8, w.z, [0.35, 0.6, 0.9], 6.0);
      } else if (st < 5.7) {
        w.z = zRoar;
        w.x = riverCenterX(zRoar);
        w.y = 2.0 + (st - 4.2) * 0.25;
        w.yaw = 0.0;
        _setClipOnce(w, "w_shriek", "shriek", 0.15);
        cue("wraithShriek", 4.25, 0.0);
        duck(0.25);
        light(w.x, w.y + 1.3, w.z, [0.6, 1.0, 1.4], 9.0);
      } else {
        // zerfällt von unten nach oben zu Rauch
        const u = Math.min(1.0, (st - 5.7) / 1.8);
        w.dissolve = u * 1.05;
        w.dissolveColor = [0.35, 0.65, 0.9];
        w.y = 2.37 + (st - 5.7) * 0.15;
        cue("wraithWhoosh", 5.8, 0.0);
        if (u < 1.0) {
          const base = w.y + riverWaterY(w.z);
          forgeFx("mist", w.x, base + 0.3 + u * 1.6, w.z, 4, 0.55);
        }
        light(w.x, w.y + 1.2, w.z, [0.4 * (1.0 - u), 0.7 * (1.0 - u), 1.0 * (1.0 - u)], 7.0);
      }
      if (st < 7.6) focus(w.x, w.y + 1.3, w.z);
    } else {
      w.dissolve = 0.0;
    }
  }

  // --- Szene 4: Das Duell (z ≈ -226, links auf dem Podest) ---
  {
    const zD = VAULT_DUEL.z;
    const baseD = riverWaterY(zD);
    const boss = f.boss, hero = f.hero;
    hero.visible = inRange(zD);
    boss.visible = inRange(zD) && boss.dissolve < 1.0;
    const flash = (fig, k) => light(fig.x + 0.6, 2.6, fig.z, [1.0 * k, 0.75 * k, 0.35 * k], 6.5);

    if (scene === "vaultDuel") {
      if (st < 2.0) {
        _setClipOnce(boss, "d_boss_roar", "roar", 0.2);
        _setClipOnce(hero, "d_hero_idle1", "idle", 0.2);
        cue("bossRoar", 0.2, -0.75);
      } else if (st < 3.0) {
        _setClipOnce(hero, "d_hero_a1", "attack1", 0.12);
        _setClipOnce(boss, "d_boss_hit1", "hit", 0.12);
        cue("swordClash", 2.25, -0.7);
        if (st < 2.5) flash(boss, 3);
      } else if (st < 4.2) {
        _setClipOnce(hero, "d_hero_a2", "attack2", 0.12);
        _setClipOnce(boss, "d_boss_atk1", "attack", 0.15);
        cue("swordClash", 3.2, -0.7);
        if (st < 3.5) flash(hero, 3);
      } else if (st < 5.5) {
        _setClipOnce(hero, "d_hero_a3", "attack3", 0.12);
        _setClipOnce(boss, "d_boss_hit2", "hit", 0.12);
        cue("swordClash", 4.45, -0.7);
        if (st < 4.8) flash(boss, 3);
      } else if (st < 7.2) {
        _setClipOnce(hero, "d_hero_h1", "heavy", 0.12);
        _setClipOnce(boss, "d_boss_hit3", "hit", 0.12);
        cue("swordClash", 5.8, -0.75);
        if (st < 6.2) flash(boss, 4);
      } else if (st < 8.3) {
        _setClipOnce(hero, "d_hero_block", "block", 0.15);
        _setClipOnce(boss, "d_boss_atk2", "attack", 0.15);
        cue("bossRoar", 7.3, -0.75);
      } else if (st < 9.6) {
        _setClipOnce(hero, "d_hero_h2", "heavy", 0.12);
        _setClipOnce(boss, "d_boss_hit4", "hit", 0.12);
        cue("swordClash", 8.6, -0.75);
        if (st < 9.0) flash(boss, 4);
      } else {
        // der Boss bäumt sich nach hinten auf und vergeht in Feuer und Rauch
        _setClipOnce(boss, "d_boss_death", "death", 0.15);
        _setClipOnce(hero, "d_hero_stand", "victory", 0.35);
        cue("bossFall", 9.75, -0.75);
        const u = Math.max(0.0, Math.min(1.0, (st - 10.6) / 2.4));
        boss.dissolve = u * 1.05;
        boss.dissolveColor = [1.0, 0.42, 0.08];
        if (st > 10.3 && u < 1.0) {
          const by = boss.y + baseD;
          for (let i = 0; i < 3; i++) {
            const h = (0.2 + Math.random() * 0.75) * 4.2 * Math.min(1.0, u + 0.25);
            forgeFx("fire", boss.x, by + h, boss.z, 1, 0.9);
          }
          forgeFx("ember", boss.x, by + 1.5 + Math.random() * 2.5, boss.z, 2, 0.9);
          if (Math.random() < 0.6) forgeFx("smoke", boss.x, by + 2.0 + u * 2.0, boss.z, 1, 0.8);
        }
        if (st > 10.3) light(boss.x, 2.8, boss.z, [3.0 * (1.0 - u * 0.7), 1.3 * (1.0 - u * 0.7), 0.3], 9.0);
      }
      focus(lerp(hero.x, boss.x, 0.5) + 0.3, 2.8, lerp(hero.z, boss.z, 0.5));
    } else if (aheadDist(zD) > 14.0) {
      boss.dissolve = 0.0;
      _setClipOnce(boss, "d_boss_idle0", "idle", 0.3);
      _setClipOnce(hero, "d_hero_idle0", "idle", 0.3);
    }
  }
}