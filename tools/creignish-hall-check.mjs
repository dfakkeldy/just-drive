// Node check for Creignish Community Centre (web/src/creignish-hall-data.ts, web/src/creignish-hall.ts).
// Run via: node tools/run-node-check.mjs tools/creignish-hall-check.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  CREIGNISH_HALL,
  creignishHallClear,
  creignishHallExcludesGrass,
  creignishHallReplaceBuildings,
  creignishHallReplacedIds,
  creignishHallRoofAt,
  creignishHallSolids,
  hallToMap,
} from '../web/src/creignish-hall-data.ts';
import { CreignishHall } from '../web/src/creignish-hall.ts';
import { pushOut } from '../web/src/parked.ts';
import { CORNER_SLACK } from '../web/src/site-solids.ts';

const AREA = 'data/baked/areas/cansocauseway/';
const hasLand = existsSync(AREA + 'manifest.json') && existsSync(AREA + 'roads.json') && existsSync(AREA + 'buildings.json');
const manifest = hasLand ? JSON.parse(readFileSync(AREA + 'manifest.json', 'utf8')) : { village: [623862.811, 5056466.743] };
const roads = hasLand ? JSON.parse(readFileSync(AREA + 'roads.json', 'utf8')).roads : [];
const buildings = hasLand ? JSON.parse(readFileSync(AREA + 'buildings.json', 'utf8')).buildings : [];
const V = manifest.village;
const toMap = (x, z) => [x + V[0], V[1] - z];

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

// 1. Replaces baked building 387 and lidar box 910 by position (resilient to renumbering).
if (hasLand) {
  const replaced = [...creignishHallReplacedIds(buildings)].sort((a, b) => a - b);
  assert.deepEqual(replaced, [387, 910], `expected replaced [387, 910], got ${JSON.stringify(replaced)}`);
  const kept = creignishHallReplaceBuildings(buildings);
  assert.equal(kept.length, buildings.length - 2);
  const renumbered = buildings.map(b => ({ ...b, id: b.id + 5000, ...(b.buildingId === undefined ? {} : { buildingId: b.buildingId + 5000 }) }));
  assert.equal(creignishHallReplacedIds(renumbered).size, 2, 'replacement matches by position regardless of ID');
} else {
  const synth = [
    { id: 1, x: 619764.19, y: 5065514.86 },
    { id: 2, x: 619786.57, y: 5065545.0 },
    { id: 3, x: 619877.59, y: 5065481.53 },
  ];
  assert.deepEqual([...creignishHallReplacedIds(synth)].sort((a, b) => a - b), [1, 2]);
}

// 2. Every solid satisfies CORNER_SLACK and clears every mapped road, lane and trail by >= 2.5 m.
const nearRoads = roads.filter(r => r.pts.some(([e, n]) => e > 619680 && e < 619860 && n > 5065440 && n < 5065620));
const roadGap = (e, n) => Math.min(...nearRoads.flatMap(r => r.pts.slice(1).map((q, i) => segDist([e, n], r.pts[i], q) - r.halfWidth)));

const solids = creignishHallSolids(V);
assert.ok(solids.length >= 12, `expected solids for hall, wing, porch, ramp, playground, sheds, sign; got ${solids.length}`);
let worstGap = Infinity;
for (const s of solids) {
  assert.ok(s.half >= s.halfWidth, 'solid half >= halfWidth');
  assert.ok(Math.hypot(s.half, s.halfWidth) - s.half <= CORNER_SLACK + 1e-9, 'solid within CORNER_SLACK');
  if (hasLand) {
    const ux = Math.sin(s.heading), uz = -Math.cos(s.heading), vx = Math.cos(s.heading), vz = Math.sin(s.heading);
    for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [e, n] = toMap(s.x + ux * s.half * i + vx * s.halfWidth * j, s.z + uz * s.half * i + vz * s.halfWidth * j);
      const gap = roadGap(e, n);
      worstGap = Math.min(worstGap, gap);
      assert.ok(gap >= 2.5, `hall solid corner at ${e.toFixed(1)},${n.toFixed(1)} is ${gap.toFixed(2)} m from a carriageway`);
    }
  }
}

// 3. Cars cannot drive through the hall, sea-side wing, entrance porch, timber ramp, playground, trailer, red shed or highway sign.
for (const [label, pt] of [
  ['main hall', hallToMap(2, 0)],
  ['sea-side wing', hallToMap(-9.5, -5)],
  ['entrance porch', hallToMap(3.4, 11.2)],
  ['timber ramp', hallToMap(-8.2, 6.0)],
  ['playground', [CREIGNISH_HALL.playground.e, CREIGNISH_HALL.playground.n]],
  ['storage trailer', [CREIGNISH_HALL.trailer.e, CREIGNISH_HALL.trailer.n]],
  ['red shed', [CREIGNISH_HALL.redShed.e, CREIGNISH_HALL.redShed.n]],
  ['highway sign', [CREIGNISH_HALL.hwySign.e, CREIGNISH_HALL.hwySign.n]],
  ['west tall pole', CREIGNISH_HALL.tallPoleW],
  ['SW yard pole', CREIGNISH_HALL.yardPoleSW],
]) {
  const x = pt[0] - V[0], z = V[1] - pt[1];
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading: 0 };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) > 0.1, `${label}: car entering must be pushed out`);
}

// Open gravel yard and Highway 19 stay completely unobstructed.
for (const [label, e, n] of [
  ['Highway 19', 619820.0, 5065532.0],
  ['entrance lane', 619772.5, 5065569.2],
  ['south gravel yard', 619766.0, 5065493.0],
  ['west gravel yard', 619740.0, 5065518.0],
  ['east gravel drive', 619784.0, 5065520.0],
]) {
  const x = e - V[0], z = V[1] - n;
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading: 0 };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) < 1e-9, `${label}: open road/yard must not push car`);
}

// 4. Drone roof height covers main hall, sea-side wing, trailer and red shed, and returns -Infinity outside.
const hallW = hallToMap(2, 0);
const wingW = hallToMap(-9.5, -5);
assert.ok(creignishHallRoofAt(hallW[0] - V[0], V[1] - hallW[1], V, 34.6) >= 39.5, 'drone roofAt covers main hall');
assert.ok(creignishHallRoofAt(wingW[0] - V[0], V[1] - wingW[1], V, 34.6) >= 39.0, 'drone roofAt covers sea-side wing');
assert.ok(
  creignishHallRoofAt(CREIGNISH_HALL.trailer.e - V[0], V[1] - CREIGNISH_HALL.trailer.n, V, 34.6) >= 37.5,
  'drone roofAt covers storage trailer',
);
assert.ok(
  creignishHallRoofAt(CREIGNISH_HALL.redShed.e - V[0], V[1] - CREIGNISH_HALL.redShed.n, V, 34.6) >= 37.5,
  'drone roofAt covers red shed',
);
assert.equal(creignishHallRoofAt(619820 - V[0], V[1] - 5065532, V, 34.6), -Infinity, 'drone roofAt returns -Infinity on Highway 19');

// 5. Sign header text is "CREIGNISH" only (no business or event text); clear boxes and grass exclusion work.
assert.equal(CREIGNISH_HALL.signHeader, 'CREIGNISH');
assert.ok(creignishHallClear(V).length >= 3);
assert.equal(creignishHallExcludesGrass(619766, 5065494), true, 'gravel yard excludes grass');
assert.equal(creignishHallExcludesGrass(619822, 5065532), false, 'Highway 19 not excluded');

// 6. Model lifecycle: unbuilt solids stay inactive, desktop & low builds work cleanly, dispose() permanently detaches.
const prevDoc = globalThis.document;
const noop = () => {};
const mockCtx = {
  fillStyle: '', strokeStyle: '', lineCap: '', lineJoin: '', lineWidth: 1, filter: 'none', globalAlpha: 1,
  font: '', textAlign: '', textBaseline: '', globalCompositeOperation: 'source-over',
  fillRect: noop, clearRect: noop, save: noop, restore: noop, beginPath: noop, closePath: noop,
  moveTo: noop, lineTo: noop, quadraticCurveTo: noop, fill: noop, stroke: noop, fillText: noop,
  getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: noop,
};
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx }),
};
try {
  for (const low of [false, true]) {
    let level = 7;
    const mockTerrain = {
      levelAt: () => level,
      constructionHeightAt: () => 34.6,
      heightAt: () => 34.6,
      uniforms: {},
    };
    const hall = new CreignishHall(V, mockTerrain, low);
    const view = { x: hall.centre.x, z: hall.centre.z };
    // Before level 8: does not build and does not push a car invisibly.
    hall.update(view, 1000);
    assert.equal(hall.built, false, `low=${low}: waits for level 8`);
    const probeBefore = { x: hall.centre.x, z: hall.centre.z, vx: 0, vz: 0, speed: 0, heading: 0 };
    hall.resolveSolids(probeBefore);
    assert.equal(probeBefore.x, hall.centre.x, `low=${low}: unbuilt hall must not push car`);
    // At level 8: builds cleanly and blocks cars + reports trailer/red-shed roofs.
    level = 8;
    hall.update(view, 1500);
    assert.equal(hall.built, true, `low=${low}: builds at level 8`);
    assert.ok(hall.triangles > 100, `low=${low}: built geometry has triangles`);
    const probeBuilt = { x: hall.centre.x, z: hall.centre.z, vx: 0, vz: 0, speed: 0, heading: 0 };
    hall.resolveSolids(probeBuilt);
    assert.ok(Math.hypot(probeBuilt.x - hall.centre.x, probeBuilt.z - hall.centre.z) > 0.1, `low=${low}: built hall pushes car`);
    assert.ok(hall.roofAt(CREIGNISH_HALL.trailer.e - V[0], V[1] - CREIGNISH_HALL.trailer.n) >= 37.5, `low=${low}: roofAt covers trailer`);
    // After dispose(): never rebuilds or restores collisions.
    hall.dispose();
    assert.equal(hall.built, false, `low=${low}: disposed clears built`);
    hall.update(view, 2500);
    assert.equal(hall.built, false, `low=${low}: update() after dispose() must not rebuild`);
    assert.equal(hall.roofAt(hall.centre.x, hall.centre.z), -Infinity, `low=${low}: disposed roofAt returns -Infinity`);
  }
} finally {
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
}

// 7. Main wiring: creignishHall is wired into siteContacts, roofAt and worldUpdates in web/src/main.ts.
const mainSrc = readFileSync('web/src/main.ts', 'utf8');
assert.match(mainSrc, /\['creignishHall',\s*creignishHall\s*&&\s*\{\s*resolve:\s*body\s*=>\s*creignishHall\.resolveSolids\(body\)\s*\}\]/);
assert.match(mainSrc, /creignishHall\s*\?\s*creignishHall\.roofAt\(x,\s*z\)\s*:\s*-Infinity/);
assert.match(mainSrc, /name:\s*'creignishHall'[\s\S]*?creignishHall\.update\(camera\.position,\s*now\)/);

console.log(`PASS creignish-hall: ${solids.length} solids (${hasLand ? `min road gap ${worstGap.toFixed(2)} m, replaced [387, 910]` : 'no-land CI'})`);
