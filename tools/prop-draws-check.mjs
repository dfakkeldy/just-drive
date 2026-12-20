import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as T from '../web/node_modules/three/build/three.module.js';
import { Props } from '../web/src/props.ts';

const camera = new T.PerspectiveCamera();
function scene(low, equipped, count, order) {
  const mailboxes = Array.from({ length: count }, (_, i) => ({
    x: 10 + 2*i, y: -40, heading: 31, tilt: 4, style: i%8, parcelBox: i >= 8, group: i >= 16 ? 1 : null,
  }));
  const poles = equipped === null ? [] : [{ x: 80, y: -40, heading: 47, road: 1, n: 0, transformer: equipped, light: equipped }];
  const communityBoxes = count > 3 ? [{ x: 90, y: -40, heading: 12, modules: 2 }] : [];
  if (order) {
    mailboxes.push(...mailboxes.slice(0, 8).reverse().map(m => ({ ...m, x: m.x + 1024 })));
    poles.push({ ...poles[0], x: 1104, road: 2 });
  }
  const props = new Props({ crs: 'EPSG:2961', mailboxes, communityBoxes, poles }, [0,0],
    { low, surfaceAt: () => ({ level: 8 }), heightAt: () => 3 });
  for (const x of order ?? [20]) {
    camera.position.set(x, 4, 40);
    props.nextUpdate = 0;
    props.update(camera);
  }
  return { props, meshes: props.group.children[0].children.filter(m => m.isInstancedMesh) };
}

function parts(meshes) {
  const rows = [];
  for (const mesh of meshes) for (let i = 0; i < mesh.count; i++) {
    const m = new T.Matrix4(), c = new T.Color(), g = mesh.geometry;
    mesh.getMatrixAt(i, m);
    if (mesh.instanceColor) mesh.getColorAt(i, c);
    c.multiply(mesh.material.color);
    rows.push([mesh.userData.partKeys?.[i] ?? mesh.name, g.type, (g.index ?? g.attributes.position).count / 3,
      ...[...m.elements, ...c.toArray()].map(v => Math.round(v * 1e5))]);
  }
  return rows.sort();
}

// Sorted part records from 2defbede, independent of mesh order and batch boundaries.
function verify(meshes, expected) {
  const rows = parts(meshes);
  assert.equal(rows.length, 249);
  // Account for the eight buried triangles in the original digest.
  for (const row of rows) if (row[0] === 'pole') row[2] += 8;
  assert.equal(createHash('sha256').update(JSON.stringify(rows)).digest('hex'), expected);
}
for (const low of [true, false]) {
  const mailboxOnly = scene(low, null, 1).meshes;
  assert.equal(mailboxOnly.length, 2, 'one arch and one box batch without poles');
  for (const [equipped, count, draws] of [[false, 0, 3], [true, 0, 4], [true, 3, low ? 6 : 9]]) {
    const { props, meshes } = scene(low, equipped, count);
    const g = props.templates.get('pole'), indices = g.index.array;
    assert.equal(indices.length / 3, 24, 'pole triangle count');
    let top = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const points = [0, 1, 2].map(j => new T.Vector3().fromBufferAttribute(g.attributes.position, indices[i+j]));
      const normal = T.Triangle.getNormal(...points, new T.Vector3());
      assert.ok(normal.y >= 0, 'pole triangle faces down');
      if (normal.y > .99) top++;
    }
    assert.equal(top, 8, 'pole top cap');
    const tall = ['pole', 'crossarm', 'crossarm'];
    const keys = [...tall, ...Array(4).fill('insulator')];
    if (equipped) keys.push('transformer', 'transformer', 'lamp', 'lamp');
    for (let i = 0; i < count; i++) {
      keys.push(i === 2 ? 'pipe' : 'wood', 'wood', 'box-'+i, 'box-'+i, 'latch', 'flag', 'flag');
    }
    assert.deepEqual(parts(meshes).map(r => r[0]).sort(), keys.sort());
    assert.equal(meshes.length, draws, low ? 'phone draws' : 'desktop draws');
    const meshFor = key => meshes.find(m => m.userData.partKeys.includes(key));
    if (count) {
      const arches = ['box-0', 'box-1', 'box-2'].map(meshFor);
      assert.equal(new Set(arches).size, low ? 1 : 3);
      assert.ok(arches.every(m => m.geometry === props.templates.get('arch')));
      assert.deepEqual(arches.map(m => m.name), low ? ['arch', 'arch', 'arch'] : ['box-0', 'box-1', 'box-2']);
      assert.ok(meshFor('lamp') === meshFor('insulator'));
      assert.equal(meshFor('lamp') === meshFor('wood'), low);
    }
    camera.position.x = -600;
    props.nextUpdate = 0;
    props.update(camera);
    assert.deepEqual(parts(meshes.filter(m => m.visible)).map(r => r[0]).sort(), low ? tall.sort() : keys);
  }
  let reference;
  for (const order of [[20, 1044], [1044, 20]]) {
    const { props } = scene(low, true, 18, order);
    const cells = props.group.children;
    assert.equal(cells.length, 2);
    const material = cells[0].children[0].material;
    assert.ok(material.isMeshLambertMaterial && material.vertexColors);
    for (const cell of cells) for (const mesh of cell.children) assert.equal(mesh.material, material);
    for (const geo of props.templates.values()) {
      const colors = geo.getAttribute('color');
      assert.equal(colors.count, geo.getAttribute('position').count);
      assert.ok(colors.array.every(v => v === 1), 'template vertex colours must be white');
    }
    const records = parts(cells.flatMap(c => c.children));
    if (reference) assert.deepEqual(records, reference, 'part records must be independent of build order');
    reference = records;
  }
  const { props, meshes } = scene(low, true, 18);
  const cabinet = meshes.find(m => m.userData.partKeys.includes('cabinet'));
  assert.ok(cabinet.userData.partKeys.includes('wood'));
  assert.equal(cabinet.userData.partKeys.includes('lamp'), low);
  verify(meshes, '21c9ccf7cc31bdcd898b637234c533b710e4dd694cb9af63367828f8d40e07fb');
  props.serve(0);
  Object.assign(props.mail[1], { flagUp: true });
  props.mail[1].motion.dirty = true;
  props.serve(2);
  props.mail[2].flagUp = false;
  props.knockMailbox(3, 3, 4);
  props.knockMailbox(16, 1, 0);
  props.update(camera, 2);
  verify(meshes, '4fe5658832af80f55e0ee34a6c2aa53fd638b5f001c3b0575268c37cbf525d31');
  // Poles are static in Props. Exercise a fall through the same paint path.
  const pole = [...props.cells.values()][0].pending.at(-1);
  pole.motion = { ...props.mail[3].motion, x: 80, z: 40 };
  props.paint(pole);
  verify(meshes, '186d10bc1db22a72b4f6a52c031acb839ccac187b7d46dcc0bfd8aa3b9e19312');
}
// Today's wood is below the dent threshold. Raise a support to isolate the key rule.
const mailbox = Props.prototype.mailbox;
Props.prototype.mailbox = function (...args) {
  const list = mailbox.apply(this, args);
  list.find(p => p.key === 'wood').matrix.elements[13] = 1.2;
  return list;
};
const { props, meshes } = scene(false, false, 1);
const wood = () => parts(meshes).filter(r => r[0] === 'wood');
const before = wood();
Object.assign(props.mail[0].motion, { damage: 2, dirty: true });
props.update(camera);
assert.deepEqual(wood(), before, 'wood must not dent');
console.log('PASS prop draws, phone range, part transforms, colours and triangles');
