# Alienworld: Aufbau für Mitarbeitende

Alienworld ist eine prozedurale Bootsfahrt in WebGL2 ohne Bibliotheken. Alles entsteht im Code; die fertige Seite ist eine einzige Datei `index.html`.

## Bauen und testen

- Quellen liegen in `source/src/`. `node source/build.mjs` hängt die Dateien in fester Reihenfolge zu einem Skript zusammen und schreibt `index.html`.
  Reihenfolge (`FILES` in `build.mjs`): `setup, math, geometry, meshes, sdfmesh, procfig, forgefig, vault, gates, shaders, world, renderer, boat, creatures, audio, main`.
  Alle Dateien teilen sich einen gemeinsamen Gültigkeitsbereich (kein `import`/`export`). Eine Funktion aus `math.js` ist in `world.js` einfach verfügbar.
- Binäre Daten (Boot, gebackene Figuren) bettet der Build über `__ASSET__("name")` als gzip+base64 ein, siehe `ASSETS` in `build.mjs`.
- Öffnen: `index.html` direkt im Browser (kein Server nötig).
- Testsprung: `index.html#t=54` startet 54 s in der Fahrt, `#t=54&s=4` zusätzlich 4 s in die nächste Szene. Der Blick rastet in den ersten Bildern sofort ein.
- `#figs` stellt alle Verliesfiguren vor die Startposition, `#figs&clip=roar` spielt dort einen Clip.
- Shaderfehler erscheinen in einem roten Banner.

## Welt und Koordinaten

- Das Boot fährt entlang −z. `state.travelDist` ist die gefahrene Strecke, die aktuelle Position `zCur = −(travelDist mod LOOP_LENGTH)`.
- Die Strecke ist eine Schleife der Länge `LOOP_LENGTH = 480` (`math.js`). Die Welt wird bei −L, 0 und +L dreimal gezeichnet (`updateCopies`), damit der Übergang nahtlos ist.
- Der Fluss schlängelt sich: `riverCenterX(z)`, `riverHalfWidth(z)` (etwa 5,6 bis 8,8). Gelände: `terrainHeight(x, z)`. Wasser liegt bei y = 0.
- Zonen (je 160 Einheiten, weiche Übergänge von ±14):
  - A „Finsterer Nebelwald“: z 0 bis −160, Nacht, Mond `SUN_A`/`MOON_A`, Schloss `CASTLE` auf dem Felsen über dem Verliestor (z −168), der Fluss biegt davor nach rechts in den Felsen
  - B „Wald der Riesenpilze“: z −160 bis −320, Biolumineszenz
  - C „Ebene der Schwebefelsen“: z −320 bis −480, Tag
  - `zoneWeights(z)` gibt es identisch in JS (`math.js`) und GLSL (`GLSL_ZONE` in `shaders.js`). `camZone` ist die Gewichtung an der Kamera, `zoneMix(a, b, c)` mischt Werte danach (Belichtung, Bloom-Schwelle).

## Rendern (main.js, renderer.js, shaders.js)

- Pipeline: HDR-Ziel RGBA16F mit 4x MSAA, Spiegelung des Flusses in halber Auflösung, Bloom-Kette, Abschluss mit ACES, Filmkorn, Vignette und Farbsäumen (`FS_COMPOSITE`).
- `drawScene(pass)` zeichnet alles Opake mit dem Programm `progOpaque` (`VS_WORLD` + `FS_OPAQUE`). `pass.reflect` ist der Spiegeldurchgang.
- Statische Meshes: `createGeometryBuilder()` (Positionen, Normalen, UV, `extra` vec3, `matId`) → `uploadStaticMesh()`. Instanzen: `pushInst(gruppe, pos, rotY, ..., scale, tint)` in `world.js`, gezeichnet nach z sortiert.
- Material wählt `FS_OPAQUE` über `matId` (Vertexattribut). Wichtige IDs: 0 Gelände, 2 Fels, 30 Kiefer, 32 Riesenpilz, 34 Tentakel, 36 Mauerwerk (dunkle Tönung = Schlossstein mit Quadern und Fugen), 37 Dach, 38 Lichter, 40 gebackene Figur.
- Licht ist je Zone im Fragment-Shader festgelegt (Abschnitt „Licht“ am Ende von `FS_OPAQUE`). Punktlichter gibt es nicht; Leuchten entsteht über `emissive` plus Bloom.
- Nebel: `applyFog(col, worldPos, camPos, t)` in `GLSL_COMMON`.

## Szenen (world.js, creatures.js, main.js)

- `SCENES` in `world.js`: `{ type, z, side, dur, trigger, slow, zoom }`. Eine Szene startet, wenn das Boot noch `trigger` Einheiten vor `z` ist. Sie dauert `dur` Sekunden Echtzeit; das Boot fährt dabei mit dem Faktor `slow`, `zoom` verengt den Bildwinkel.
- `updateCreatures(camZ, t, sceneIdx, sceneT, cam)` in `creatures.js` baut pro Bild die Tiere jeder Szene. Hilfen darin:
  - `focus(x, y, z)` richtet die Kamera fest auf einen Punkt.
  - `cue(sc, st, name, at, pan)` spielt ein Geräusch einmal, wenn die Szenenzeit `at` erreicht.
  - Globale Effekte: `sceneDuck` (ducken 0..1), `sceneShake`, `sceneRock`, `sceneStand`, `sceneGrowl`.
  - `ease(t, t0, t1)` weiche Rampe.
- Kamera: automatischer Blick mit kurzen Blicken auf Sehenswürdigkeiten (`staticPois`), während einer Szene fest auf `sceneFocus`. Eigenes Umsehen per Ziehen.

## Verliesfiguren aus Creature Forge (forgefig.js)

Die sechs Figuren des Verlieses (`hero`, `skeleton`, `cultist`, `wraith`, `boss`, `hellhound`) stammen aus Creature Forge (`tools/vault-figures/` im Repository Creature-Forge) und liegen gebacken in `source/assets/forge/*.cfg` (Format CFG1, gzip). Der Build bettet sie als `cf-<name>` ein.

```js
const f = spawnForgeFigure('skeleton', { x, y, z, yaw, waterZ, clip: 'idle', visible: false });  // lädt im Hintergrund
f.play('alert', 0.25, 1.0);  // Clip, Überblendzeit in s, Tempo. Nicht schleifende Clips bleiben am Ende stehen.
f.clipDone();                // true, wenn ein nicht schleifender Clip fertig ist
f.lookAt = [x, y, z];        // Kopf dreht sich weich zum Ziel (null = geradeaus)
f.x = ...; f.y = ...; f.yaw = ...; f.visible = ...; f.tint = [r, g, b, 1];
```

- Dieselbe Bedienung wie `spawnProcFigure` (procfig.js): `y` ist die Höhe der Fußsohlen über dem Wasser bei `waterZ` (sonst `z`), yaw 0 schaut nach +z.
- Größen: Held 1,85 m, Skelett 1,87 m, Beschwörerin 1,79 m, Wraith 2,04 m (schwebt, Fetzen bis zum Boden), Höllenhund 1,05 m (Ohren 1,12 m), Boss 4,26 m.
- Clips:
  - hero: idle, attack1, attack2, attack3, heavy, block, victory, death
  - skeleton (ohne Waffen): idle, dance, alert, look
  - cultist: idle, summon, cast, alert
  - wraith: idle, rush, shriek
  - boss: idle, roar, attack, hit, death (bäumt sich nach hinten auf)
  - hellhound: idle, emerge, howl, look, roar, run
- `f.dissolve = 0..1` löst eine Figur auf (Rauschen im Ruheraum, von unten nach oben, glühender Rand in `f.dissolveColor`).
- `forgeFx(kind, x, y, z, n, spread)` erzeugt Rauch (`smoke`, bläulich `mist`), Feuer (`fire`) und Glut (`ember`); y in Weltkoordinaten. Rauch deckt ab, Feuer leuchtet additiv.
- Szenen: ein tanzendes Skelett ohne Waffen; die Beschwörerin ruft den Höllenhund aus dem Boden der Nische, er heult wie der Wolf; der Wraith kreischt 10 m vor der Kamera über dem Bug und zerfällt zu Rauch; im Duell bäumt sich der Boss nach hinten auf und vergeht in Feuer und Rauch.
- Gezeichnet wird mit eigenem Skinning-Shader (bis 64 Knochen, Umhänge und Röcke sind als Knochen mitgebacken) und `FS_OPAQUE`, Material 40: Grundfarbe im Vertex, Leuchtmaske im Alpha, `tint` färbt zusätzlich.
- Neu backen (im Repository Creature-Forge): `node tools/vault-figures/figures/build.mjs` und `node tools/vault-figures/bake-mystery-ride.mjs <Pfad zu source/assets/forge>`, danach `node source/build.mjs`.
- Freiraum prüfen: `node source/tools/forge-figures/check.mjs` wertet jeden Vertex aller benutzten Clips an den Plätzen aus `vault.js` gegen Wände, Gewölbe, Nische, Podest, Säulen, Boden und Boot aus und zählt Berührungen im Duell. Erwartet: „0 Verstöße.“
- `#figs` stellt die Figuren vor die Startposition, `#procfigs` die alten prozeduralen Figuren aus `procfig.js`.

## Ton (audio.js)

Alles synthetisch über Web Audio. Musik je Zone (`ZONE_MUSIC`), Atmosphäre je Zone, Geräusche über `sfx(name, pan)`. Neue Geräusche: einen Zweig in `sfx` ergänzen und in der Szene per `cue` auslösen.

## Regeln

- Keine externen Bibliotheken, kein three.js in Alienworld.
- Sparsam mit Lichtquellen und Leuchten; Stimmung über Nebel, Silhouetten und wenige Lichtpunkte.
- Jede Änderung mit `node source/build.mjs` bauen und per Testsprung prüfen.
