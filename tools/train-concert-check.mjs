// No land, renderer, radio or DOM is needed for the score and the sight lines.
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { band } from '../web/src/train-band.ts';
import { audience, gulls } from '../web/src/train-cast.ts';
import { ARRIVE, BOARD, cueTime, listening, passage, score } from '../web/src/train-score.ts';
import { onCauseway } from '../web/src/train-strait.ts';
import { crossing, EYE, SHOW } from '../web/src/ferry-deck.ts';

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

const stage = new Group(), mount = new Group();
mount.position.set(SHOW.band.x, 0, SHOW.band.z); stage.add(mount);
const play = band(mount, false), birds = gulls(stage, false), crowd = audience(stage);
crowd.place(stage);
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
