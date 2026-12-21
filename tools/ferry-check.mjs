// node tools/run-node-check.mjs tools/ferry-check.mjs
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { BRIDGE, DECK, EYE, SHOW, STAIRS, TRACKS, crossing, floorHeight, halfBeam, walkDeck } from '../web/src/ferry-deck.ts';
import { ferrySteel } from '../web/src/ferry-model.ts';

const person = (x, z, level = 'deck') => ({ x, z, level });
function near(got, want, label, tolerance = 1e-7) {
  assert.ok(Math.abs(got - want) <= tolerance, `${label}: wanted ${want}, got ${got}`);
}
function reach(p, x, z, level = 'deck') {
  walkDeck(p, x - p.x, z - p.z);
  near(p.x, x, 'side'); near(p.z, z, 'along');
  assert.equal(p.level, level);
}
assert.equal(TRACKS.length, 3);
assert.ok(SHOW.carLength * 6 < DECK.halfLength * 2);
assert.ok(SHOW.carLength * 6 > 82.2);
const p = person(SHOW.audience.x, SHOW.audience.z);
reach(p, -2, 13); reach(p, -2, 6); reach(p, 2.4, 6);
reach(p, 2.4, 10); reach(p, 7.46, 10); reach(p, 7.46, 20);
reach(p, 5, 20); reach(p, 5, 10); reach(p, 2, 10);
reach(p, 2, 17); reach(p, -3, 17); reach(p, -3, -3.6);
reach(p, STAIRS.x, -3.6); reach(p, STAIRS.x, (STAIRS.foot + STAIRS.head) / 2, 'stairs');
near(floorHeight(p), BRIDGE.height / 2, 'halfway up');
walkDeck(p, -10, 0); assert.ok(p.x >= -6.74 && p.x < -6.5, 'port stair rail');
reach(p, -6, -15.7, 'bridge'); near(floorHeight(p), 6.4, 'bridge');
// Go all the way around the house, in through the rear door and up to the helm.
for (const [x, z] of [[-6,-20.4],[5,-20.4],[5,-15.6],[0,-15.6],[0,-17.8]]) reach(p, x, z, 'bridge');
walkDeck(p, 0, -5); near(p.z, -18.28, 'helm', 0.13);
walkDeck(p, 5, 0); near(p.x, 2.6, 'starboard wheelhouse wall', 0.13);
reach(p, 0, p.z, 'bridge'); reach(p, 0, -15.6, 'bridge');
walkDeck(p, 0, 6); near(p.z, -15.12, 'bridge after rail', 0.13);
reach(p, -6, -15.6, 'bridge'); reach(p, -6, -8, 'stairs');
reach(p, -6, -3.6); near(floorHeight(p), 0, 'back on deck');
reach(p, -3, -3.6); reach(p, -3, -18); reach(p, 3, -18);
near(floorHeight(p), 0, 'walk underneath without being lifted');
reach(p, 3, -43); reach(p, 0, -43);
walkDeck(p, 0, -90); near(p.z, -45.68, 'bow', 0.13);
walkDeck(p, 60, 0); near(p.x, halfBeam(p.z) - 0.42, 'tapered corner', 0.13);
reach(p, 2, p.z); reach(p, 2, 44); walkDeck(p, 0, 8); near(p.z, 45.68, 'stern', 0.13);
for (const [x, z, dx, dz, stop, name] of [
  [-6, 11, 50, 0, -1.52, 'band'], [2, 4, 65, 0, 3.56, 'paper front'],
  [5, 20, -60, 0, 4.44, 'paper back'], [4, 10, 0, -8, 7.178, 'cut edge'],
  [-2, 0.5, -10, 0, -5.37, 'funnel casing'], [0,-9,-12,0,-4.63,'stair side'],
  [-6,-19,0,12,-15.12,'stair back'], [5,25,10,0,6.055,'lifeboat rack'],
  [-3,40,-8,0,-5.005,'capstan'], [3,36,10,0,7.58,'starboard rail'],
]) {
  const q = person(x, z);
  walkDeck(q, dx, dz);
  near(dx ? q.x : q.z, stop, name, 0.13);
  assert.equal(q.level, 'deck');
}
const steel = ferrySteel(), geo = steel.geometry;
const vertices = geo.attributes.position.count;
assert.ok(vertices > 10000 && vertices < 250000, 'one bounded static mesh');
for (const a of Object.values(geo.attributes)) assert.ok(a.array.every(Number.isFinite), 'finite mesh');
const ray = new Raycaster();
// Ray through the stage opening to the eastern rockfill on Highway 104.
// The sightline check concerns the boat. The mainland closes in near arrival.
for (let i = 0; i <= 20; i++) {
  const pose = crossing(i / 20);
  const { x, z } = SHOW.audience;
  const e = 623395 - pose.e, n = 5055963 - pose.n;
  const c = Math.cos(pose.heading), s = Math.sin(pose.heading);
  const dir = new Vector3(e * c - n * s - x, 0, -e * s - n * c - z);
  const gapZ = z + (4 - x) * dir.z / dir.x;
  assert.ok(gapZ > 7.1 && gapZ < 12.9, 'in the gap between the two paper cars');
  ray.set(new Vector3(x, EYE, z), dir.normalize());
  assert.equal(ray.intersectObject(steel).length, 0, `rigging cuts the line of sight at ${i}/20`);
}
for (const [x,y,z,d] of [[0, EYE + BRIDGE.height, -17.6, -1], [0,EYE,41,1], [0,EYE,-38,-1]]) {
  ray.set(new Vector3(x,y,z), new Vector3(0,0,d));
  assert.equal(ray.intersectObject(steel).length, 0, 'open view ahead and astern');
}
assert.deepEqual(crossing(-1), crossing(0));
assert.deepEqual(crossing(1.1), crossing(1));
assert.ok(crossing(0).heading !== crossing(1).heading);
console.log(`PASS ferry: three tracks, two levels, stairs both ways, clear sights and blocked edges. ${vertices/3} static triangles.`);
