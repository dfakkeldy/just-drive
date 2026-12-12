import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { AREAS } from '../web/src/area.ts';
import { matchObservedSign, OBSERVED_ROAD_SIGNS, resolveObservedSigns, RoadSigns } from '../web/src/road-signs.ts';
import { Roads } from '../web/src/roads.ts';

const VALID_KINDS = new Set([
  'stop', 'yield', 'speed', 'warning', 'regulatory',
  'arrow-left', 'arrow-right', 'arrow-both',
  'chevron-left', 'chevron-right',
  'hazard-left', 'hazard-right',
  'street-name', 'guide', 'route', 'rail-crossbuck',
]);

const ALLOWED_KEYS = new Set(['road', 'at', 'bearing', 'side', 'kind', 'text', 'symbol']);

const rawJson = readFileSync('web/src/observed-road-signs.json', 'utf8');
const parsed = JSON.parse(rawJson);

// 1. Privacy and schema checks on the public data file.
assert.equal(parsed.provenance, 'from dash-cam footage, approximate position', 'provenance must use approved public wording');
assert.ok(Array.isArray(parsed.signs) && parsed.signs.length > 0, 'observed road signs must be non-empty');
for (const banned of [/GRMN/i, /\bNB\d{3}/, /\.(jpg|jpeg|png)\b/i, /\b\d{2}:\d{2}\b/, /202\d-\d{2}-\d{2}/, /\/Users\//, /reference\//, /data\/work\//]) {
  assert.doesNotMatch(rawJson, banned, `public data must not contain private pattern ${banned}`);
}
for (let i = 0; i < parsed.signs.length; i++) {
  const s = parsed.signs[i];
  for (const k of Object.keys(s)) assert.ok(ALLOWED_KEYS.has(k), `sign ${i} unexpected key ${k}`);
  assert.ok(typeof s.road === 'string' && s.road.length > 0, `sign ${i} road name`);
  assert.ok(Array.isArray(s.at) && s.at.length === 2 && s.at.every(Number.isFinite), `sign ${i} at`);
  assert.ok(typeof s.bearing === 'number' && Number.isFinite(s.bearing) && s.bearing >= 0 && s.bearing < 360, `sign ${i} bearing`);
  assert.ok(s.side === -1 || s.side === 1, `sign ${i} side`);
  assert.ok(VALID_KINDS.has(s.kind), `sign ${i} valid kind ${s.kind}`);
  if (s.text !== undefined) {
    assert.ok(typeof s.text === 'string' && s.text.length > 0, `sign ${i} text`);
    assert.doesNotMatch(s.text, /^\s*\d{3,5}\s+[A-Za-z]/, `sign ${i} must not contain civic address`);
  }
}

// 2. Synthetic tests: direction invariance (straight + corner tie), 1884 gating, side & facing vector verification, and perpendicular rejection.
{
  const village = [100, 1100];
  const entry = { road: 'Test Road', at: [100, 1050], bearing: 0, side: 1, kind: 'stop' };
  const northRoad = { id: 1, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 100], [0, 0]] };
  const southRoad = { id: 2, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 0], [0, 100]] };
  const eastRoad = { id: 3, name: 'Test Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[-50, 50], [50, 50]] };

  const mN = matchObservedSign(northRoad, entry, village);
  const mS = matchObservedSign(southRoad, entry, village);
  assert.ok(mN && mS, 'matches both forward and reversed road polylines');
  assert.ok(Math.abs(mN.x - mS.x) < 1e-6 && Math.abs(mN.z - mS.z) < 1e-6, 'exact same world position regardless of polyline direction');
  assert.ok(Math.abs(mN.yaw - mS.yaw) < 1e-6, 'exact same facing yaw regardless of polyline direction');
  assert.ok(mN.x > 3.5, `right shoulder of northbound road is East (got x=${mN.x.toFixed(2)})`);
  assert.ok(Math.cos(mN.yaw) > 0.99 && Math.abs(Math.sin(mN.yaw)) < 0.01, `sign faces South toward northbound traffic (yaw=${mN.yaw.toFixed(3)})`);

  // Corner tie regression: 45-degree bearing right at a 90-degree vertex must stay invariant when polyline reverses.
  const cornerEntry = { road: 'Corner Road', at: [100, 1100], bearing: 45, side: 1, kind: 'warning', symbol: 'curve-right' };
  const cornerFwd = { id: 4, name: 'Corner Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 10], [0, 0], [10, 0]] };
  const cornerRev = { id: 5, name: 'Corner Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[10, 0], [0, 0], [0, 10]] };
  const cF = matchObservedSign(cornerFwd, cornerEntry, village);
  const cR = matchObservedSign(cornerRev, cornerEntry, village);
  assert.ok(cF && cR, 'corner sign matches both directions');
  assert.ok(Math.abs(cF.x - cR.x) < 1e-6 && Math.abs(cF.z - cR.z) < 1e-6, `corner position invariant (got (${cF.x},${cF.z}) vs (${cR.x},${cR.z}))`);
  assert.ok(Math.abs(cF.yaw - cR.yaw) < 1e-6, `corner yaw invariant (got ${cF.yaw} vs ${cR.yaw})`);

  assert.equal(matchObservedSign(eastRoad, entry, village), null, 'perpendicular road is rejected');
  assert.equal(resolveObservedSigns([northRoad], village, false, [entry]).length, 0, '1884 era has no modern road signs');
  assert.equal(resolveObservedSigns([northRoad], village, true, [entry]).length, 1, 'modern era resolves sign');
}

// 3. RoadSigns lifecycle test: spatial cell culling, shaped FrontSide + backplate, bridgeRevision re-grounding, out-of-range disposal.
{
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => null,
    }),
  };
  try {
    let groundY = 10;
    let bridgeRev = 0;
    const mockTerrain = {
      dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0,
      heightAt: () => groundY,
    };
    const mockRoads = {
      roads: [
        { id: 1, name: 'Near Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[0, 100], [0, -100]] },
        { id: 2, name: 'Far Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[3000, 100], [3000, -100]] },
      ],
      get bridgeRevision() { return bridgeRev; },
    };
    const village = [1000, 2000];
    const testEntries = [
      { road: 'Near Road', at: [1000, 2000], bearing: 0, side: 1, kind: 'stop' },
      { road: 'Far Road', at: [4000, 2000], bearing: 0, side: 1, kind: 'warning', symbol: 'curve-right' },
    ];
    const rs = new RoadSigns(mockRoads, mockTerrain, village, false, true, testEntries);
    assert.equal(rs.placed.length, 2, 'placed both near and far signs');
    assert.equal(rs.group.children.length, 0, 'zero GPU meshes before entering cull range');

    // Out of range: stays completely unbuilt.
    rs.update(new THREE.Vector3(1500, 20, 0));
    assert.equal(rs.group.children.length, 0, 'stays unbuilt out of range');

    // Near cell only: builds ONLY the near cell (2 meshes: posts+shaped back, face), frustumCulled=true, FrontSide face.
    rs.update(new THREE.Vector3(0, 20, 0));
    assert.equal(rs.group.children.length, 2, 'only near cell built; distant 3 km sign excluded');
    const postMesh = rs.group.children[0];
    const faceMesh = rs.group.children[1];
    assert.equal(postMesh.frustumCulled, true, 'post mesh uses frustum culling');
    assert.equal(faceMesh.frustumCulled, true, 'face mesh uses frustum culling');
    assert.equal(faceMesh.material.side, THREE.FrontSide, 'sign face is FrontSide only (no mirrored back)');
    // STOP sign has 1 post (20 verts) + 8-gon grey backplate (8 verts) = 28 verts.
    assert.equal(postMesh.geometry.attributes.position.count, 28, 'STOP sign includes octagonal grey backplate');
    // Verify shaped backplate triangles wind outward along -Z and intercept a rear-facing ray for every shaped sign kind.
    for (const kind of ['stop', 'yield', 'warning', 'rail-crossbuck']) {
      const probe = new RoadSigns(mockRoads, mockTerrain, village, false, true, [
        { road: 'Near Road', at: [1000, 2000], bearing: 0, side: 1, kind },
      ]);
      probe.update(new THREE.Vector3(0, 20, 0));
      const pm = probe.group.children[0];
      const g = pm.geometry, pos = g.attributes.position, norm = g.attributes.normal;
      let agree = 0, oppose = 0;
      for (let i = 0; i < g.index.count; i += 3) {
        const i0 = g.index.getX(i), i1 = g.index.getX(i + 1), i2 = g.index.getX(i + 2);
        if (i0 < 20) continue;
        const a = new THREE.Vector3().fromBufferAttribute(pos, i0);
        const b = new THREE.Vector3().fromBufferAttribute(pos, i1);
        const c = new THREE.Vector3().fromBufferAttribute(pos, i2);
        const cross = b.sub(a).cross(c.sub(a));
        const n = new THREE.Vector3().fromBufferAttribute(norm, i0);
        if (cross.dot(n) > 0) agree++; else oppose++;
      }
      assert.ok(agree > 0 && oppose === 0, `${kind} backplate triangles must align with -Z normal (agree=${agree}, oppose=${oppose})`);
      probe.group.updateMatrixWorld(true);
      const s = probe.placed[0];
      const ray = new THREE.Raycaster(new THREE.Vector3(s.x + 0.08, groundY + s.bottomY + s.height * 0.5 + 0.05, s.z - 2), new THREE.Vector3(0, 0, 1));
      assert.ok(ray.intersectObject(pm).length > 0, `${kind} backplate must be visible from behind`);
      probe.dispose();
    }
    const yBefore = faceMesh.geometry.attributes.position.getY(0);

    // Increment bridgeRevision without changing terrain.dataRevision -> sign re-grounds cleanly.
    groundY = 14.5;
    bridgeRev = 1;
    rs.update(new THREE.Vector3(0, 20, 0));
    const yAfter = faceMesh.geometry.attributes.position.getY(0);
    assert.ok(Math.abs((yAfter - yBefore) - 4.5) < 1e-4, `re-grounded on bridgeRevision change (delta=${(yAfter - yBefore).toFixed(3)})`);

    // Leave cull range: disposes cell and shared atlas/materials back to zero children.
    rs.update(new THREE.Vector3(1500, 20, 0));
    assert.equal(rs.group.children.length, 0, 'disposed back to zero GPU children out of range');
    assert.equal(rs.group.visible, false, 'hidden out of range');
    rs.dispose();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}
console.log(`PASS synthetic, privacy, corner-invariance, lifecycle and 1884 checks (${OBSERVED_ROAD_SIGNS.length} entries)`);

// 4. Real baked-land verification across all six areas when --land is passed.
if (process.argv.includes('--land')) {
  const flatTerrain = { dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0, heightAt: () => 20, meshHeightAt: () => 20, surfaceAt: () => ({ ground: 20, level: 8, canopy: 0 }) };
  const areaNets = AREAS.map(area => {
    const manifest = JSON.parse(readFileSync(`data/baked/${area.base}/manifest.json`, 'utf8'));
    const roadData = JSON.parse(readFileSync(`data/baked/${area.base}/roads.json`, 'utf8'));
    const net = new Roads(roadData, manifest.village, flatTerrain);
    return { area, village: manifest.village, net };
  });

  let totalMatches = 0, overlapSigns = 0;
  for (let i = 0; i < OBSERVED_ROAD_SIGNS.length; i++) {
    const entry = OBSERVED_ROAD_SIGNS[i];
    let areasMatched = 0;
    for (const { area, village, net } of areaNets) {
      const hits = resolveObservedSigns(net.roads, village, true, [entry]);
      if (!hits.length) continue;
      areasMatched++;
      for (const h of hits) {
        const own = net.roads.find(r => r.id === h.roadId);
        assert.ok(own, `${area.id} sign ${i}: matched road ${h.roadId} exists`);
        const distFromCentre = Math.hypot(h.x - h.cx, h.z - h.cz);
        assert.ok(distFromCentre >= own.halfWidth + 0.5, `${area.id} sign ${i} (${entry.road}): too close to lane (${distFromCentre.toFixed(2)} m)`);
        assert.ok(!net.bridgeDeck?.(h.x, h.z, 0.2), `${area.id} sign ${i} (${entry.road}): overlaps bridge deck`);
        totalMatches++;
      }
    }
    assert.ok(areasMatched > 0, `sign ${i} (${entry.road} at ${entry.at}) matched no baked area`);
    if (areasMatched > 1) overlapSigns++;
  }
  console.log(`PASS real baked land: ${OBSERVED_ROAD_SIGNS.length} entries, ${totalMatches} area matches (${overlapSigns} overlapping across areas)`);
}
