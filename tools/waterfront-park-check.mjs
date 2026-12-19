// Node check for Port Hawkesbury waterfront park (web/src/waterfront-park.ts).
// Run via: node tools/run-node-check.mjs tools/waterfront-park-check.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { WATERFRONT_PARK, buildSculptureGeometry, waterfrontParkSolids } from '../web/src/waterfront-park.ts';
import { waterfrontParkClear, waterfrontParkExcludesGrass } from '../web/src/waterfront-park-data.ts';
import { pushOut } from '../web/src/parked.ts';
import { CORNER_SLACK } from '../web/src/site-solids.ts';

const AREA = 'data/baked/areas/pointtupper/';
const hasLand = existsSync(AREA + 'manifest.json') && existsSync(AREA + 'roads.json');
const manifest = hasLand ? JSON.parse(readFileSync(AREA + 'manifest.json', 'utf8')) : { village: [628151.016, 5052750.5] };
const roads = hasLand ? JSON.parse(readFileSync(AREA + 'roads.json', 'utf8')).roads : [];
const V = manifest.village;
const toMap = (x, z) => [x + V[0], V[1] - z];

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

const nearRoads = roads.filter(r => r.pts.some(([e, n]) => e > 627120 && e < 627340 && n > 5053100 && n < 5053320));
const roadGap = (e, n) => Math.min(...nearRoads.flatMap(r => r.pts.slice(1).map((q, i) => segDist([e, n], r.pts[i], q) - r.halfWidth)));

const solids = waterfrontParkSolids(V);
assert.ok(solids.length >= 7, `expected solids for sculpture, bench, gazebo, planter, fences; got ${solids.length}`);

// 1. Every solid obeys CORNER_SLACK and stays well off every mapped carriageway.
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
      assert.ok(gap >= 3.0, `park solid corner at ${e.toFixed(1)},${n.toFixed(1)} is ${gap.toFixed(2)} m from a carriageway`);
    }
  }
}

// 2. Cars cannot drive through the sculpture, gazebo, planter or fences, and driving in the gravel lot or on Granville St is unobstructed.
for (const [label, pt, heading] of [
  ['sculpture', [WATERFRONT_PARK.sculpture.e, WATERFRONT_PARK.sculpture.n], 0],
  ['gazebo', [WATERFRONT_PARK.gazebo.e, WATERFRONT_PARK.gazebo.n], 0],
  ['planter', [WATERFRONT_PARK.planter.e, WATERFRONT_PARK.planter.n], 0],
  ['southFence', [(WATERFRONT_PARK.southFence[0][0] + WATERFRONT_PARK.southFence[1][0]) / 2, (WATERFRONT_PARK.southFence[0][1] + WATERFRONT_PARK.southFence[1][1]) / 2 + 0.3], Math.PI],
  ['northFenceA', [(WATERFRONT_PARK.northFenceA[0][0] + WATERFRONT_PARK.northFenceA[1][0]) / 2 + 0.25, (WATERFRONT_PARK.northFenceA[0][1] + WATERFRONT_PARK.northFenceA[1][1]) / 2 - 0.3], 0],
  ['northFenceB', [(WATERFRONT_PARK.northFenceB[0][0] + WATERFRONT_PARK.northFenceB[1][0]) / 2, (WATERFRONT_PARK.northFenceB[0][1] + WATERFRONT_PARK.northFenceB[1][1]) / 2 - 0.3], 0],
]) {
  const x = pt[0] - V[0], z = V[1] - pt[1];
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) > 0.1, `${label}: car entering must be pushed out`);
}

for (const [label, e, n] of [
  ['Granville Street', 627236.2, 5053176.5],
  ['gravel lot centre', 627219.5, 5053192.0],
  ['accessible bay approach', 627217.5, 5053182.0],
]) {
  const x = e - V[0], z = V[1] - n;
  const car = { x, z, vx: 0, vz: 0, speed: 0, heading: 0 };
  pushOut(car, solids);
  assert.ok(Math.hypot(car.x - x, car.z - z) < 1e-9, `${label}: open ground/road must not push car`);
}

// 3. Gazebo is at the south end near the road corner, separated from the sculpture (> 40 m south).
assert.ok(WATERFRONT_PARK.sculpture.n - WATERFRONT_PARK.gazebo.n > 45, 'gazebo sits at the south end, well south of sculpture');

// 4. Sculpture geometry: 3D curved ribbons with real depth, expected height (~3.8 m), consistent winding vs normals, low simpler than desktop.
const hi = buildSculptureGeometry(false);
const lo = buildSculptureGeometry(true);
hi.computeBoundingBox();
lo.computeBoundingBox();
const bb = hi.boundingBox;
assert.ok(bb.max.z - bb.min.z >= 1.05, `sculpture ribbon depth ${bb.max.z - bb.min.z}`);
assert.ok(bb.max.y >= 3.6 && bb.max.y <= 4.1, `sculpture total height ${bb.max.y}`);
assert.ok(bb.max.x - bb.min.x >= 1.6, `sculpture two-scroll span ${bb.max.x - bb.min.x}`);
assert.ok(lo.attributes.position.count < hi.attributes.position.count, 'LOW sculpture uses fewer triangles than desktop');
for (const [tag, g] of [['desktop', hi], ['low', lo]]) {
  const p = g.attributes.position, n = g.attributes.normal;
  let bad = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ux = p.getX(i + 1) - p.getX(i), uy = p.getY(i + 1) - p.getY(i), uz = p.getZ(i + 1) - p.getZ(i);
    const vx = p.getX(i + 2) - p.getX(i), vy = p.getY(i + 2) - p.getY(i), vz = p.getZ(i + 2) - p.getZ(i);
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nx = n.getX(i) + n.getX(i + 1) + n.getX(i + 2);
    const ny = n.getY(i) + n.getY(i + 1) + n.getY(i + 2);
    const nz = n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2);
    if (cx * nx + cy * ny + cz * nz < -1e-7) bad++;
  }
  assert.equal(bad, 0, `${tag} sculpture has ${bad} triangles wound opposite to their vertex normals`);
}
// Verify gravel entrance east edge stays clear of Granville Street carriageway when land is present.
if (hasLand) {
  for (const [e, n] of [[627231.2, 5053175.5], [627234.6, 5053194.5]]) {
    const gap = roadGap(e, n);
    assert.ok(gap >= 0.8, `gravel entrance corner (${e},${n}) is ${gap.toFixed(2)} m from a carriageway`);
  }
}

// 5. Shore chairs: 3 blue together, separate yellow/teal group, and north bank blue group.
assert.equal(WATERFRONT_PARK.blueChairs.length, 3, 'three blue chairs together on the shore pad');
assert.equal(WATERFRONT_PARK.brightChairs.length, 2, 'separate yellow and teal group');
assert.equal(WATERFRONT_PARK.northChairs.length, 3, 'north cove bank blue chairs');

// 6. Tree clear boxes and grass exclusion cover the gravel lot and leave Granville Street untouched.
assert.ok(waterfrontParkClear(V).length >= 1, 'park clear boxes present');
assert.equal(waterfrontParkExcludesGrass(627219, 5053190), true, 'gravel lot excludes grass');
assert.equal(waterfrontParkExcludesGrass(627213.4, 5053225.2), true, 'curved north shore path excludes grass');
assert.equal(waterfrontParkExcludesGrass(627245, 5053195), false, 'Granville St east side not excluded');

// 7. Main wiring: waterfrontPark is wired into siteContacts in web/src/main.ts.
const mainSrc = readFileSync('web/src/main.ts', 'utf8');
assert.match(mainSrc, /\['waterfrontPark',\s*waterfrontParkSite\s*&&\s*\{\s*resolve:\s*body\s*=>\s*waterfrontParkSite\.resolveSolids\(body\)\s*\}\]/);

hi.dispose();
lo.dispose();
console.log(`PASS waterfront-park: ${solids.length} solids (${hasLand ? `min road gap ${worstGap.toFixed(2)} m` : 'no-land CI'}), sculpture ${hi.attributes.position.count / 3} tris (low ${lo.attributes.position.count / 3})`);
