// Node check for Granville Green, Port Hawkesbury (web/src/granville-green-data.ts, web/src/granville-green.ts).
// Run via: node tools/run-node-check.mjs tools/granville-green-check.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  GRANVILLE_GREEN,
  granvilleGreenAimDrops,
  granvilleGreenClear,
  granvilleGreenExcludesGrass,
  granvilleGreenReplaceBuildings,
  granvilleGreenReplacedIds,
  granvilleGreenRoofAt,
  granvilleGreenSolids,
  greenToLocal,
  greenToMap,
} from '../web/src/granville-green-data.ts';
import { GranvilleGreen } from '../web/src/granville-green.ts';
import { pushOut } from '../web/src/parked.ts';
import { CORNER_SLACK } from '../web/src/site-solids.ts';

const AREA = 'data/baked/areas/pointtupper/';
const hasLand = existsSync(AREA + 'manifest.json') && existsSync(AREA + 'roads.json') && existsSync(AREA + 'buildings.json');
const manifest = hasLand ? JSON.parse(readFileSync(AREA + 'manifest.json', 'utf8')) : { village: [628151.016, 5052750.5] };
const roads = hasLand ? JSON.parse(readFileSync(AREA + 'roads.json', 'utf8')).roads : [];
const buildings = hasLand ? JSON.parse(readFileSync(AREA + 'buildings.json', 'utf8')).buildings : [];
const V = manifest.village;
const toMap = (x, z) => [x + V[0], V[1] - z];

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

// 1. The stage replaces only baked building 1967 (the guessed house), by position.
if (hasLand) {
  const replaced = [...granvilleGreenReplacedIds(buildings)];
  assert.deepEqual(replaced, [1967], `expected replaced [1967], got ${JSON.stringify(replaced)}`);
  assert.equal(granvilleGreenReplaceBuildings(buildings).length, buildings.length - 1);
  const renumbered = buildings.map(b => ({ ...b, id: b.id + 5000, ...(b.buildingId === undefined ? {} : { buildingId: b.buildingId + 5000 }) }));
  assert.equal(granvilleGreenReplacedIds(renumbered).size, 1, 'replacement matches by position regardless of ID');
} else {
  const synth = [{ id: 1, x: 627688.66, y: 5052351.73 }, { id: 2, x: 627733.55, y: 5052393.45 }];
  assert.deepEqual([...granvilleGreenReplacedIds(synth)], [1]);
}

// 2. The stage frame sits on the LiDAR roof: its centre is within 4 m of the baked box it replaces, and it faces up the lawn
//    (east-south-east), away from the rail.
const [fe, fn] = greenToMap(0, 0);
assert.ok(Math.hypot(fe - 627688.66, fn - 5052351.73) < 4, 'stage centre is on the surveyed stage');
const [frontE, frontN] = greenToMap(0, 10);
assert.ok(frontE > fe + 9, 'the open front faces east, up the lawn');
const [le, ln] = greenToLocal(...greenToMap(2.5, -1.25));
assert.ok(Math.abs(le - 2.5) < 1e-9 && Math.abs(ln + 1.25) < 1e-9, 'greenToLocal inverts greenToMap');

// 3. Every solid keeps CORNER_SLACK and stands at least 2.5 m clear of every street. The fence stands beside the rail by design,
//    so rails are only held to 2 m from their centre line.
const solids = granvilleGreenSolids(V);
assert.ok(solids.length >= 8, `expected solids for shell, deck, benches, spruce and fence; got ${solids.length}`);
const near = roads.filter(r => r.pts.some(([e, n]) => e > 627600 && e < 627840 && n > 5052230 && n < 5052440));
const streets = near.filter(r => r.name !== 'Railroad'), rails = near.filter(r => r.name === 'Railroad');
const gap = (list, e, n, edge) => Math.min(...list.flatMap(r => r.pts.slice(1).map((q, i) => segDist([e, n], r.pts[i], q) - (edge ? r.halfWidth : 0))));
let worstStreet = Infinity, worstRail = Infinity;
for (const s of solids) {
  assert.ok(s.half >= s.halfWidth, 'solid half >= halfWidth');
  assert.ok(Math.hypot(s.half, s.halfWidth) - s.half <= CORNER_SLACK + 1e-9, 'solid within CORNER_SLACK');
  if (!hasLand) continue;
  const ux = Math.sin(s.heading), uz = -Math.cos(s.heading), vx = Math.cos(s.heading), vz = Math.sin(s.heading);
  for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const [e, n] = toMap(s.x + ux * s.half * i + vx * s.halfWidth * j, s.z + uz * s.half * i + vz * s.halfWidth * j);
    const g = gap(streets, e, n, true), gr = gap(rails, e, n, false);
    worstStreet = Math.min(worstStreet, g); worstRail = Math.min(worstRail, gr);
    assert.ok(g >= 2.5, `solid corner at ${e.toFixed(1)},${n.toFixed(1)} is ${g.toFixed(2)} m from a street`);
    assert.ok(gr >= 2, `solid corner at ${e.toFixed(1)},${n.toFixed(1)} is ${gr.toFixed(2)} m from a rail`);
  }
}

// 4. A car cannot drive into the stage, the deck, a bench or the spruce; the streets and the open lawn stay free.
for (const [label, pt] of [
  ['stage', greenToMap(0, 0)],
  ['deck', greenToMap(2, 4.6)],
  ['bench', [GRANVILLE_GREEN.benches[0].e, GRANVILLE_GREEN.benches[0].n]],
  ['second bench', [GRANVILLE_GREEN.benches[1].e, GRANVILLE_GREEN.benches[1].n]],
  ['fence', GRANVILLE_GREEN.fence[1].map((v, i) => (v + GRANVILLE_GREEN.fence[2][i]) / 2)],
  ['spruce', [GRANVILLE_GREEN.spruce.e, GRANVILLE_GREEN.spruce.n]],
]) {
  const x = pt[0] - V[0], z = V[1] - pt[1];
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading: 0 };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) > 0.1, `${label}: a car entering must be pushed out`);
}
for (const [label, e, n] of [
  ['Granville Street', 627735.0, 5052357.0],
  ['Pitt Street corner', 627760.0, 5052330.0],
  ['Water Street', 627690.0, 5052279.0],
  ['the lawn in front of the stage', 627722.0, 5052335.0],
]) {
  const x = e - V[0], z = V[1] - n;
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading: 0 };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) < 1e-9, `${label}: must not push a car`);
}

// 5. The drone floor covers the roof only; tree-clear boxes and the mown lawn.
const roofTop = 5.85 + GRANVILLE_GREEN.eave + GRANVILLE_GREEN.rise;
assert.equal(granvilleGreenRoofAt(fe - V[0], V[1] - fn, V, 5.85), roofTop, 'roofAt covers the stage');
assert.equal(granvilleGreenRoofAt(627722 - V[0], V[1] - 5052335, V, 5.85), -Infinity, 'roofAt is open over the lawn');
assert.equal(granvilleGreenClear(V).length, 2);
assert.equal(granvilleGreenExcludesGrass(627722, 5052335), true, 'the green is mown');
assert.equal(granvilleGreenExcludesGrass(...greenToMap(0, 5)), true, 'no grass through the deck');
assert.equal(granvilleGreenExcludesGrass(627640, 5052300), false, 'the shore is not part of the green');

// 5b. The service drop for the replaced box lands on the stage's south end wall, at a wall height, with no dangling ground point.
{
  const drops = [{ building: 1967, x: 627688.66, y: 5052351.73, height: 6.4, ground: 5.1, groundX: 0, groundY: 0 },
    { building: 12, x: 1, y: 2, height: 3, ground: 4, groundX: 1, groundY: 2 }];
  const [moved, kept] = granvilleGreenAimDrops(drops, new Set([1967]));
  assert.equal(kept, drops[1], 'other drops are untouched');
  const [lx, lz] = greenToLocal(moved.x, moved.y);
  assert.ok(Math.abs(lx - GRANVILLE_GREEN.shell[0]) < 0.05, `the drop meets the south end wall (local x ${lx.toFixed(2)})`);
  assert.ok(lz > GRANVILLE_GREEN.shell[2] && lz < GRANVILLE_GREEN.shell[3], 'the drop is within the wall');
  assert.ok(moved.height < GRANVILLE_GREEN.eave + GRANVILLE_GREEN.floorLift, 'the drop is below the eave');
  assert.equal(moved.ground, null);
}

// 6. Lifecycle: waits for the finest land, builds on desktop and Low, hides far away, and dispose() is final.
const prevDoc = globalThis.document;
const noop = () => {};
const mockCtx = { strokeStyle: '', lineWidth: 1, clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop };
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx }) };
try {
  for (const low of [false, true]) {
    let level = 7;
    const terrain = { levelAt: () => level, constructionHeightAt: () => 5.3, heightAt: () => 5.3, uniforms: {} };
    const green = new GranvilleGreen(V, terrain, low);
    const view = { x: green.centre.x, z: green.centre.z };
    green.update(view, 1000);
    assert.equal(green.built, false, `low=${low}: waits for level 8`);
    const before = { x: green.centre.x, z: green.centre.z, vx: 0, vz: 0, speed: 0, heading: 0 };
    green.resolveSolids(before);
    assert.equal(before.x, green.centre.x, `low=${low}: an unbuilt stage must not push a car`);
    level = 8;
    green.update({ x: green.centre.x + 2000, z: green.centre.z }, 1500);
    assert.equal(green.built, false, `low=${low}: does not build from far away`);
    green.update(view, 1700);
    assert.equal(green.built, true, `low=${low}: builds at level 8`);
    assert.ok(green.triangles > 200, `low=${low}: built geometry has triangles`);
    const names = green.group.children.map(c => c.name);
    assert.equal(names.includes('granville-green-fence-mesh'), !low, `low=${low}: chain-link mesh only on desktop`);
    const built = { x: green.centre.x, z: green.centre.z, vx: 0, vz: 0, speed: 0, heading: 0 };
    green.resolveSolids(built);
    assert.ok(Math.hypot(built.x - green.centre.x, built.z - green.centre.z) > 0.1, `low=${low}: built stage pushes a car`);
    assert.equal(green.roofAt(green.centre.x, green.centre.z), 5.3 + GRANVILLE_GREEN.floorLift + GRANVILLE_GREEN.eave + GRANVILLE_GREEN.rise);
    green.update({ x: green.centre.x + 2000, z: green.centre.z }, 1900);
    assert.equal(green.group.visible, false, `low=${low}: hidden far away`);
    green.update(view, 2100);
    assert.equal(green.group.visible, true, `low=${low}: shown again near`);
    green.dispose();
    green.update(view, 2500);
    assert.equal(green.built, false, `low=${low}: update() after dispose() must not rebuild`);
    assert.equal(green.roofAt(green.centre.x, green.centre.z), -Infinity, `low=${low}: disposed roofAt returns -Infinity`);
  }
  // On a lawn that climbs toward the street, the deck still stands clear of the highest ground under it.
  {
    const slope = 0.08;
    const [cx0] = greenToMap(0, 0);
    const h = (x) => 5 + slope * (x + V[0] - cx0);
    const terrain = { levelAt: () => 8, constructionHeightAt: (x) => h(x), heightAt: (x) => h(x), uniforms: {} };
    const green = new GranvilleGreen(V, terrain, true);
    green.update({ x: green.centre.x, z: green.centre.z }, 1000);
    assert.equal(green.built, true);
    const floorY = green.roofAt(green.centre.x, green.centre.z) - GRANVILLE_GREEN.eave - GRANVILLE_GREEN.rise;
    const [d0, d1, d2, d3] = GRANVILLE_GREEN.deck;
    let top = -Infinity;
    for (const [lx, lz] of [[d0, d2], [d0, d3], [d1, d2], [d1, d3]]) top = Math.max(top, h(greenToMap(lx, lz)[0] - V[0]));
    assert.ok(floorY - GRANVILLE_GREEN.deckDrop >= top + 0.07, `deck top ${(floorY - GRANVILLE_GREEN.deckDrop).toFixed(2)} clears ground ${top.toFixed(2)}`);
    green.dispose();
  }
  // The game starts about 600 m away at the village origin: nothing builds from there.
  {
    const terrain = { levelAt: () => 8, constructionHeightAt: () => 5.3, heightAt: () => 5.3, uniforms: {} };
    const green = new GranvilleGreen(V, terrain, true);
    assert.ok(Math.hypot(green.centre.x, green.centre.z) > 500);
    green.update({ x: 0, z: 0 }, 1000);
    assert.equal(green.built, false, 'no build from the start point');
    green.dispose();
  }
} finally {
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
}

// 7. Main wiring: replaced boxes, tree clearing, grass, contacts, drone roof and world update.
const mainSrc = readFileSync('web/src/main.ts', 'utf8');
assert.match(mainSrc, /granvilleGreenChunk \? granvilleGreenReplaceBuildings\(ch\) : ch/);
assert.match(mainSrc, /!granvilleGreenReplaced\.has\(b\.id\)/);
assert.match(mainSrc, /clear\.push\(\.\.\.granvilleGreenClear\(manifest\.village\)\)/);
assert.equal((mainSrc.match(/granvilleGreenExcludesGrass\(east, north\)/g) ?? []).length, 2, 'grass exclusion in both grass branches');
assert.match(mainSrc, /\['granvilleGreen',\s*granvilleGreen\s*&&\s*\{\s*resolve:\s*body\s*=>\s*granvilleGreen\.resolveSolids\(body\)\s*\}\]/);
assert.match(mainSrc, /granvilleGreen\s*\?\s*granvilleGreen\.roofAt\(x,\s*z\)\s*:\s*-Infinity/);
assert.match(mainSrc, /name:\s*'granvilleGreen'[\s\S]*?granvilleGreen\.update\(camera\.position,\s*now\)/);

console.log(`PASS granville-green: ${solids.length} solids (${hasLand ? `min street gap ${worstStreet.toFixed(2)} m, min rail gap ${worstRail.toFixed(2)} m, replaced [1967]` : 'no-land CI'})`);
