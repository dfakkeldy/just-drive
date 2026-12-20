// LOW (phones): small roadside props (mailboxes, insulators, transformers, lamps) draw within LOW_SMALL_RANGE of the
// camera; poles, crossarms and the wire line keep the cell range (900 m). Desktop (HIGH) keeps every part to 900 m.
// Node only: the real Props class on flat invented land, no data. Usage: node tools/run-node-check.mjs tools/props-low-range-check.mjs
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Props, LOW_SMALL_RANGE } from '../web/src/props.ts';
const TALL = ['pole', 'crossarm', 'Sagging wires and service drops'];
// One mailbox and two poles with a transformer, together in one 256 m cell centred near (128, 128).
const data = { crs: 'EPSG:2961', communityBoxes: [],
  mailboxes: [{ x: 100, y: -100, heading: 0, style: 0, tilt: 0, group: null, parcelBox: false }],
  poles: [{ x: 110, y: -100, heading: 0, road: 1, n: 0, transformer: true, light: true }, { x: 150, y: -100, heading: 0, road: 1, n: 1, transformer: false, light: false }] };
const pairs = cell => cell.children.flatMap(m =>
  (m.userData.partKeys ?? [m.name]).map(key => [key, m.visible]));
const visibility = (low, distance) => {
  const terrain = { cartRoads: false, low, dataRevision: 1, exag: 1, seaLevel: 0, heightAt: () => 0, meshHeightAt: () => 0, surfaceAt: () => ({ ground: 0, level: 8, canopy: 0 }) };
  const props = new Props(data, [0, 0], terrain), camera = new THREE.PerspectiveCamera();
  camera.position.set(110, 2, 100); camera.updateMatrixWorld(); props.update(camera, 0);   // build the cell from close by
  camera.position.set(110 - 128 - distance, 2, 100); camera.updateMatrixWorld(); props.nextUpdate = 0; props.update(camera, 0);
  const cell = props.group.children[0];
  assert.ok(cell && cell.visible === distance < 900, `cell shown within 900 m (${distance} m)`);
  return pairs(cell);
};
for (const distance of [0, LOW_SMALL_RANGE - 20, LOW_SMALL_RANGE + 20, 800]) {
  for (const low of [false, true]) {
    const shown = visibility(low, distance);
    assert.ok(shown.length > 8, 'the cell has its parts');
    for (const [name, visible] of shown) {
      const want = TALL.includes(name) || !low || distance < LOW_SMALL_RANGE;
      assert.equal(visible, want, `${low ? 'LOW' : 'HIGH'} ${distance} m: ${name} ${want ? 'shown' : 'hidden'}`);
    }
  }
}
// A cell first built beyond the range on LOW never shows its small parts, not even for one update.
{
  const terrain = { cartRoads: false, low: true, dataRevision: 1, exag: 1, seaLevel: 0, heightAt: () => 0, meshHeightAt: () => 0, surfaceAt: () => ({ ground: 0, level: 8, canopy: 0 }) };
  const props = new Props(data, [0, 0], terrain), camera = new THREE.PerspectiveCamera();
  camera.position.set(110 - 128 - (LOW_SMALL_RANGE + 50), 2, 100); camera.updateMatrixWorld(); props.update(camera, 0);
  const cell = props.group.children[0];
  assert.ok(cell, 'built within 600 m');
  assert.ok(pairs(cell).every(([key, visible]) => visible === TALL.includes(key)), 'small parts hidden at once on a far build');
}
// Each mailbox style batches its body and inset door in one InstancedMesh (no separate door-<style> draw).
{
  const terrain = { cartRoads: false, low: true, dataRevision: 1, exag: 1, seaLevel: 0, heightAt: () => 0, meshHeightAt: () => 0, surfaceAt: () => ({ ground: 0, level: 8, canopy: 0 }) };
  const mailboxes = Array.from({ length: 8 }, (_, style) => ({ x: 100 + style * 2, y: -100, heading: 0, style, tilt: 0, group: null, parcelBox: false }));
  const props = new Props({ crs: 'EPSG:2961', mailboxes, communityBoxes: [], poles: [] }, [0, 0], terrain);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(100, 2, 100); camera.updateMatrixWorld();
  props.update(camera, 0);
  const meshes = props.group.children.flatMap(c => c.children);
  for (let style = 0; style < 8; style++) {
    const box = meshes.find(m => m.userData.partKeys.includes(`box-${style}`));
    assert.ok(box && box.userData.partKeys.filter(k => k === `box-${style}`).length === 2, `style ${style}: body and inset door share one box-${style} mesh (count 2)`);
    assert.equal(meshes.find(m => m.userData.partKeys.includes(`door-${style}`)), undefined, `style ${style}: no separate door-${style} draw`);
  }
}
// Static multi-colour community cabinet, transformer and street-lamp parts batch via per-instance colours.
{
  const terrain = { cartRoads: false, low: true, dataRevision: 1, exag: 1, seaLevel: 0, heightAt: () => 0, meshHeightAt: () => 0, surfaceAt: () => ({ ground: 0, level: 8, canopy: 0 }) };
  const props = new Props({
    crs: 'EPSG:2961',
    mailboxes: [],
    communityBoxes: [{ x: 100, y: -100, heading: 0, modules: 2 }],
    poles: [{ x: 110, y: -100, heading: 0, road: 1, n: 0, transformer: true, light: true }],
  }, [0, 0], terrain);
  const camera = new THREE.PerspectiveCamera(); camera.position.set(100, 2, 100); camera.updateMatrixWorld();
  props.update(camera, 0);
  const meshes = props.group.children.flatMap(c => c.children);
  const c = new THREE.Color();
  const hexAt = (mesh, index) => { mesh.getColorAt(index, c); return c.getHex(); };
  function batch(key) {
    const mesh = meshes.find(m => m.userData.partKeys.includes(key));
    const indices = mesh.userData.partKeys.flatMap((k, i) => k === key ? [i] : []);
    return { count: indices.length, instanceColor: mesh.instanceColor, getColorAt: (i, c) => mesh.getColorAt(indices[i], c) };
  }
  const cabinet = batch('cabinet');
  assert.ok(cabinet && cabinet.count === 1 + 2 * 36 && cabinet.instanceColor, 'community cabinet batches pad/body/cap/doors/locks into one coloured mesh');
  assert.equal(hexAt(cabinet, 0), 0x929084, 'cabinet[0] keeps pad colour');
  for (let mod = 0; mod < 2; mod++) {
    const base = 1 + mod * 36;
    assert.equal(hexAt(cabinet, base), 0x746f61, `module ${mod} body colour`);
    assert.equal(hexAt(cabinet, base + 1), 0x5b5b55, `module ${mod} cap colour`);
    for (let k = 0; k < 15; k++) {
      assert.equal(hexAt(cabinet, base + 2 + k * 2), 0x99968a, `module ${mod} small-door ${k} colour`);
      assert.equal(hexAt(cabinet, base + 3 + k * 2), 0x454846, `module ${mod} small-lock ${k} colour`);
    }
    for (let k = 0; k < 2; k++) {
      assert.equal(hexAt(cabinet, base + 32 + k * 2), 0x8c887b, `module ${mod} parcel-door ${k} colour`);
      assert.equal(hexAt(cabinet, base + 33 + k * 2), 0x454846, `module ${mod} parcel-lock ${k} colour`);
    }
  }
  for (const old of ['pad', 'cap', 'small-door', 'lock', 'parcel-door']) assert.equal(meshes.find(m => m.userData.partKeys.includes(old)), undefined, `no separate ${old} draw`);
  const transformer = batch('transformer');
  assert.ok(transformer && transformer.count === 2 && transformer.instanceColor, 'transformer and can-lid share one coloured mesh');
  assert.equal(hexAt(transformer, 0), 0x989d96, 'transformer body colour');
  assert.equal(hexAt(transformer, 1), 0x686f6c, 'transformer lid colour');
  assert.equal(meshes.find(m => m.userData.partKeys.includes('can-lid')), undefined, 'no separate can-lid draw');
  const lamp = batch('lamp');
  assert.ok(lamp && lamp.count === 2 && lamp.instanceColor, 'lamp and lamp-arm share one coloured mesh');
  assert.equal(hexAt(lamp, 0), 0x797d77, 'lamp arm colour');
  assert.equal(hexAt(lamp, 1), 0xc6bd97, 'lamp head colour');
  assert.equal(meshes.find(m => m.userData.partKeys.includes('lamp-arm')), undefined, 'no separate lamp-arm draw');
}
console.log(`PASS props LOW range: small parts within ${LOW_SMALL_RANGE} m on LOW, poles, crossarms and wires to 900 m; HIGH unchanged`);
