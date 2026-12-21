// No land, renderer, radio or DOM is needed for the score and the sight lines.
import assert from 'node:assert/strict';
import { Box3, Color, DirectionalLight, Group, HemisphereLight, Raycaster, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { band } from '../web/src/train-band.ts';
import { audience, gulls, lawnGull } from '../web/src/train-cast.ts';
import { ARRIVE, BOARD, cueTime, listening, litWindows, passage, score } from '../web/src/train-score.ts';
import { deckLight, onCauseway, stageLight } from '../web/src/train-strait.ts';
import { crossing, EYE, SHOW } from '../web/src/ferry-deck.ts';
import { ferryWater } from '../web/src/ferry-water.ts';
import { ferryShadows } from '../web/src/ferry-model.ts';
import { GRANVILLE_GREEN } from '../web/src/granville-green-data.ts';

assert.equal(cueTime(.055), .03);
assert.equal(passage(BOARD), 0);
assert.equal(passage(ARRIVE), 1);
assert.equal(passage(151), 1);
assert.ok(passage(66) < .4, 'still in open water during the train');
let last = 0;
for (let frame = 0; frame < 145 * 60; frame++) {
  const progress = passage(frame / 60);
  assert.ok(progress >= last && progress - last < .00017, 'continuous crossing');
  last = progress;
}
for (const t of [12.7, 24.9, 57.4, 99.3, 109.5]) {
  assert.ok(score(t).lead && !score(t).group, 'lead at ' + t);
}
for (const t of [28.6, 42, 72, 85.82, 92.34, 124, 134.69, 140.52]) {
  assert.ok(score(t).group, 'sing together at ' + t);
}
for (const t of [7, 26, 44, 50.8, 64, 87, 116, 142]) assert.equal(score(t).lead, 0, 'instrumental at ' + t);
assert.equal(score(64).night, 1);
assert.equal(score(86).solo, 1);
assert.equal(score(109).whistle, 1);
assert.equal(score(109).fog, 1);
assert.equal(score(125).sunset, 1);
assert.equal(score(144).pack, 1);
const drummer = listening(1.83, 8.4, -Math.PI / 2, 0);
const { x, z, heading } = SHOW.audience;
const seat = listening(x, z, heading, 0);
assert.ok(drummer.drums > .9 && seat.drums === 0);
const bow = listening(0, -44, 0, 0), turn = listening(0, -44, Math.PI, 0);
assert.ok(bow.gain > .4 && bow.gain < turn.gain && bow.treble < turn.treble);
assert.ok(bow.sea > seat.sea && seat.steam < listening(-5, 0, 0, 0).steam);
assert.ok(listening(-3, 11, 0, 0).pan > 0 && listening(-3, 11, Math.PI, 0).pan < 0);

// Test the actual mesh in the same raised stage frame as the show.
const lip = new Group(), fly = lawnGull(lip), box = new Box3();
lip.position.y = -GRANVILLE_GREEN.deckDrop;
// The header in buildStage and the fascia in Kit.roof hang below the eave.
const { shell: [, , back, front], eave, rise, overhang } = GRANVILLE_GREEN;
const header = eave - .42, fascia = eave - overhang * rise / ((front - back) / 2) - .22;
for (let frame = 0; frame <= 210; frame++) {
  fly(frame / 60, false);
  box.setFromObject(lip, true);
  if (box.min.z <= front + overhang) assert.ok(box.max.y < Math.min(header, fascia), 'gull below header and fascia');
  if (box.max.z > 3.58 && box.min.z < 3.65) assert.ok(box.max.y < 2.14, 'gull below the pennants');
}
const lights = { sunColor:new Color(), skyColor:new Color(), sunDir:new Vector3(),
  sunLight:new DirectionalLight(), skyFill:new HemisphereLight(), haze:{value:0} };
const boat = new Group();
boat.add(ferryShadows()); ferryWater(boat);
const tint = deckLight(boat, new Group());
const paint = () => ['pennant','deck shadows','steam'].map(n=>boat.getObjectByName('Scotia II • '+n).material.color.getHex());
const initial = paint();
assert.deepEqual(initial,[0xef4029,0x142c42,0xfff0cc]);
for (const t of [16,64,109,135,0]) {
  const s = score(t);
  tint(s); stageLight(lights,s);
  assert.ok(lights.sunLight.color.equals(lights.sunColor) && lights.skyFill.color.equals(lights.skyColor));
  if (t === 64) assert.ok(lights.sunLight.color.r < .01 && paint()[0] !== 0xffffff);
  if (t === 109) assert.ok(lights.haze.value > .00025 && lights.skyFill.color.r > .4);
  if (t === 135) assert.ok(lights.sunLight.color.r > 3 * lights.sunLight.color.b);
  if (!t || t === 16) assert.deepEqual(paint(),initial,'daylight restores the painted colours');
}

const stage = new Group(), mount = new Group();
mount.position.set(SHOW.band.x, 0, SHOW.band.z); stage.add(mount);
const play = band(mount, false), birds = gulls(stage, false), crowd = audience(stage);
crowd.place(stage);
for (const t of [57.21,57.41,57.46,64,69.72,69.78]) {
  birds(score(t));
  assert.equal(stage.getObjectByName('Runaway hat').visible, litWindows(t,true) === 10, 'hat and light agree');
  assert.equal(litWindows(t,true) === 10, t < 57.43 || t > 69.75);
}
const ray = new Raycaster(), eye = new Vector3(x, EYE, z);
function placement(t) {
  const s = score(t);
  play(s); birds(s); crowd.dance(s, { x, z, level:'deck' });
  stage.updateMatrixWorld(true);
}
// The east end of the rockfill must be visible from the opening mark past the
// moving brass, even on the upbeat. Check the actual actor triangles.
for (let i = 0; i < 96; i++) {
  const t = 60 + i / 12;
  placement(t);
  const p = crossing(passage(t)), target = onCauseway(5 / 7);
  const e = target.e - p.e, n = target.n - p.n;
  const c = Math.cos(p.heading), s = Math.sin(p.heading);
  const dir = new Vector3(e * c - n * s - x, 51, -e * s - n * c - z);
  const gap = z + (SHOW.cars[0].x - x) * dir.z / dir.x;
  assert.ok(gap > SHOW.carLength / 2 && gap < SHOW.cars[1].z - SHOW.carLength / 2);
  ray.set(eye, dir.normalize());
  const hits = ray.intersectObject(stage).filter(hit => hit.object.visible && hit.object.parent.visible);
  assert.deepEqual(hits.map(hit => hit.object.name), [], 'blocked at ' + t);
}
function pose(t) {
  placement(t);
  const parts = [];
  stage.traverse(o => { if (o.isMesh) parts.push([o.name, o.visible, ...o.matrixWorld.elements]); });
  return parts;
}
const repeat = pose(89.2); assert.notDeepEqual(pose(89.37), repeat);
pose(144); pose(17);
assert.deepEqual(pose(89.2), repeat, 'cueing back repeats the same performance');
console.log('PASS train concert • crossing, solo, chorus, calls, sound at the rail and sight through the band');
