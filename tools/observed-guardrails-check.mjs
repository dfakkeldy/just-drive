import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from '../web/node_modules/three/build/three.module.js';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { AREAS } from '../web/src/area.ts';
import { railAccess } from '../web/src/guardrail-access.ts';
import { planRails, railPoint, roadLength, RAIL } from '../web/src/guardrail-rules.ts';
import { Guardrails } from '../web/src/guardrails.ts';
import { Landmarks } from '../web/src/landmarks.ts';
import { applyObservedGuardrails, matchObservedRun, OBSERVED_GUARDRAILS } from '../web/src/observed-guardrails.ts';
import { Roads } from '../web/src/roads.ts';
import { railLand } from './guardrail-land.mjs';

const rawJson = readFileSync('web/src/observed-guardrails.json', 'utf8');
const parsed = JSON.parse(rawJson);

// 1. Check privacy and schema for the original survey and the full runtime list.
assert.equal(parsed.provenance, 'from dash-cam footage, approximate position', 'provenance must use approved public wording');
assert.ok(Array.isArray(parsed.runs) && parsed.runs.length > 0, 'observed guardrail runs must be non-empty');
assert.deepEqual(OBSERVED_GUARDRAILS.slice(0, parsed.runs.length), parsed.runs, 'the original catalogue stays in order');
const allRecords = JSON.stringify(OBSERVED_GUARDRAILS);
for (const banned of [/GRMN/i, /\bNB\d{3}/, /\.(jpg|jpeg|png)\b/i, /\b\d{2}:\d{2}\b/, /202\d-\d{2}-\d{2}/, /\/Users\//, /reference\//, /data\/work\//]) {
  assert.doesNotMatch(rawJson, banned, `public data must not contain private pattern ${banned}`);
  assert.doesNotMatch(allRecords, banned, `runtime records must not contain private pattern ${banned}`);
}
for (let i = 0; i < OBSERVED_GUARDRAILS.length; i++) {
  const r = OBSERVED_GUARDRAILS[i];
  assert.deepEqual(Object.keys(r).sort(), ['from', 'posts', 'road', 'side', 'to'], `entry ${i} keys`);
  assert.ok(typeof r.road === 'string' && r.road.length > 0, `entry ${i} road name`);
  assert.ok(Array.isArray(r.from) && r.from.length === 2 && r.from.every(Number.isFinite), `entry ${i} from`);
  assert.ok(Array.isArray(r.to) && r.to.length === 2 && r.to.every(Number.isFinite), `entry ${i} to`);
  assert.ok(Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]) >= 10, `entry ${i} span >= 10 m`);
  assert.ok(r.side === -1 || r.side === 1, `entry ${i} side`);
  assert.ok(r.posts === 'timber' || r.posts === 'metal', `entry ${i} posts`);
}

const hillsdale = OBSERVED_GUARDRAILS.filter(r => r.road === 'Hillsdale Road');
assert.deepEqual(hillsdale.map(r => r.side).sort(), [-1, 1], 'one rail on each side of the Hillsdale bend');

/** Shared validator used by both synthetic/negative tests and real-land checks. */
function verifyObservedSpans(entry, matched, road, spans, roads, village) {
  const inRange = spans.filter(s => s.b.along >= matched.start - RAIL.pitch && s.a.along <= matched.end + RAIL.pitch);
  const sameSide = inRange.filter(s => s.side === matched.side);
  assert.ok(sameSide.length > 0, `${entry.road} [${entry.from} -> ${entry.to}]: listed rail is missing`);

  // Outward unit normal in world (x = E - vE, z = vN - N): right of (from->to) is (-(toZ-fromZ), toX-fromX).
  const fx = entry.from[0] - village[0], fz = village[1] - entry.from[1];
  const tx = entry.to[0] - village[0], tz = village[1] - entry.to[1];
  const dLen = Math.hypot(tx - fx, tz - fz) || 1;
  const expectOx = (-(tz - fz) / dLen) * entry.side;
  const expectOz = ((tx - fx) / dLen) * entry.side;

  for (const s of sameSide) {
    const midAlong = (s.a.along + s.b.along) * 0.5;
    const c = railPoint(road, midAlong, 0);
    const mx = (s.a.x + s.b.x) * 0.5, mz = (s.a.z + s.b.z) * 0.5;
    const dot = (mx - c.x) * expectOx + (mz - c.z) * expectOz;
    assert.ok(dot > 0, `${entry.road} [${entry.from} -> ${entry.to}]: span at ${midAlong.toFixed(1)} m is on the wrong side`);

    // Must not overlap any bridge deck.
    assert.ok(!roads.bridgeDeck?.(mx, mz, RAIL.shoulder + 0.4),
      `${entry.road} [${entry.from} -> ${entry.to}]: span at ${midAlong.toFixed(1)} m overlaps a bridge deck`);

    // Must not cross any same-side driveway (kind 4), independent of vertex spacing.
    if (roads.forEachNearbySegment) {
      const cosH = Math.cos(s.a.heading), sinH = Math.sin(s.a.heading);
      roads.forEachNearbySegment(mx, mz, 12, (other, seg) => {
        if (other === road || other.bridge || other.kind !== 4) return;
        const [ax, az] = other.pts[seg], [bx, bz] = other.pts[seg + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (mz - az) * dz) / l2));
        const d = Math.hypot(mx - ax - dx * t, mz - az - dz * t);
        if (d > other.halfWidth + 0.5) return;
        // Independent check on this nearby segment: verify it extends onto the rail's side of the road.
        const aAcross = ((ax - c.x) * cosH + (az - c.z) * sinH) * s.side;
        const bAcross = ((bx - c.x) * cosH + (bz - c.z) * sinH) * s.side;
        if (Math.max(aAcross, bAcross) <= road.halfWidth * 0.5) return;
        assert.fail(
          `${entry.road} [${entry.from} -> ${entry.to}]: span at ${midAlong.toFixed(1)} m crosses driveway ${other.id} (gap ${d.toFixed(2)} m)`);
      }, road);
    }
  }
  return sameSide;
}

// 2. Synthetic tests: direction invariance, 1884 gating, bridge meeting, driveway opening, and negative fault tests.
{
  const entry = { road: 'Test Highway', from: [100, 1020], to: [100, 1080], side: 1, posts: 'timber' };
  const northRoad = { id: 1, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[100, 1000], [100, 1100]] };
  const southRoad = { id: 2, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[100, 1100], [100, 1000]] };
  const mN = matchObservedRun(northRoad, entry), mS = matchObservedRun(southRoad, entry);
  assert.ok(mN && mS);
  assert.equal(mN.side, 1, 'same-direction road keeps side +1');
  assert.equal(mS.side, -1, 'reversed road flips side to -1 for identical world side');
  assert.equal(applyObservedGuardrails([northRoad], false, [entry])[0].guardrailRuns, undefined, '1884 gets no modern observed rails');

  // Bridge abutment meeting (with subdivided deck vertices) + long same-side driveway gap + opposite-side driveway ignored.
  const synthEntries = [
    { road: 'Test Highway', from: [100, 1010], to: [100, 1050], side: 1, posts: 'timber' },
    { road: 'Test Highway', from: [100, 1050], to: [100, 1100], side: 1, posts: 'timber' },
  ];
  const baseRoads = [
    { id: 10, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[100, 1000], [100, 1100]] },
    { id: 11, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: true, pts: [[100, 1100], [100, 1102], [100, 1120]] },
    { id: 12, name: null, kind: 4, halfWidth: 1.5, bridge: false, pts: [[100, 1050], [150, 1050]] }, // 50 m east (same side) driveway
    { id: 13, name: null, kind: 4, halfWidth: 1.5, bridge: false, pts: [[100, 1075], [50, 1075]] },  // 50 m west (opposite side) driveway
  ];
  const applied = applyObservedGuardrails(baseRoads, true, synthEntries);
  const flatTerrain = { dataRevision: 1, cartRoads: false, low: false, exag: 1, seaLevel: 0, heightAt: () => 20, meshHeightAt: () => 20, surfaceAt: () => ({ ground: 20, level: 8, canopy: 0 }) };
  const net = new Roads({ roads: applied }, [100, 1100], flatTerrain);
  const acc = railAccess(net, () => 20, [100, 1100], false, []);
  const r10 = net.roads.find(r => r.id === 10);
  const spans = planRails(r10, () => 20, acc, 0, roadLength(r10), {});
  assert.ok(spans.length > 25, 'synthetic observed rail produces spans');
  // Meets bridge at station 100 within RAIL.pitch (no gap) and never overlaps bridge deck.
  const maxAlong = Math.max(...spans.map(s => s.b.along));
  assert.ok(roadLength(r10) - maxAlong <= RAIL.pitch + 1e-6, `meets bridge end within pitch (gap ${(roadLength(r10) - maxAlong).toFixed(2)} m)`);
  // Same-side driveway at station 50 stays open; opposite-side driveway at station 75 does not cut the east rail.
  assert.ok(spans.every(s => s.b.along <= 46 || s.a.along >= 54), 'same-side driveway stays open');
  assert.ok(spans.some(s => s.a.along < 75 && s.b.along > 75), 'opposite-side driveway does not cut east rail');
  verifyObservedSpans(synthEntries[0], matchObservedRun(baseRoads[0], synthEntries[0]), r10, spans, net, [100, 1100]);
  verifyObservedSpans(synthEntries[1], matchObservedRun(baseRoads[0], synthEntries[1]), r10, spans, net, [100, 1100]);

  // Bridge-abutment end stays level (no turndown dive into the bridge abutment), while free end turns down.
  const g = new Guardrails(net, flatTerrain);
  for (let i = 0; i < 500; i++) { g.update(new Vector3(0, 20, 50)); if (!g.audit.pending) break; }
  const built = g.chunks.flatMap(c => c.built ?? []);
  const bridgeEndSpan = built.find(b => b.bAlong === b.runEnd && roadLength(r10) - b.runEnd <= RAIL.pitch + 1e-6);
  assert.ok(bridgeEndSpan, 'built span reaches bridge end');
  assert.equal(bridgeEndSpan.endFall, 0, 'bridge-meeting end stays level without turning down');

  // Negative checks: prove verifier fails on missing rail, wrong side, and driveway crossing.
  assert.throws(() => verifyObservedSpans(synthEntries[0], matchObservedRun(baseRoads[0], synthEntries[0]), r10, [], net, [100, 1100]), /missing/);
  const wrongSideEntry = { ...synthEntries[0], side: -1 };
  assert.throws(() => verifyObservedSpans(wrongSideEntry, matchObservedRun(baseRoads[0], synthEntries[0]), r10, spans, net, [100, 1100]), /wrong side/);
  const unblockedSpans = planRails(r10, () => 20, () => false, 0, roadLength(r10), {});
  assert.throws(() => verifyObservedSpans(synthEntries[0], matchObservedRun(baseRoads[0], synthEntries[0]), r10, unblockedSpans, net, [100, 1100]), /crosses driveway/);

  // Regression: exact unclamped circle-segment clipping keeps an observed rail when a long oblique driveway
  // stays inside halfWidth * 0.5 within 35 m of the road centreline.
  const obliqueNet = new Roads({
    roads: [
      { id: 1, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[0, -98.8], [0, 101.2]], guardrailRuns: [{ start: 98.8, end: 114, side: 1, posts: 'timber' }] },
      { id: 2, name: null, kind: 4, halfWidth: 1.5, bridge: false, pts: [[0, -2.5], [5.4, -102.5]] },
    ],
  }, [0, 0], flatTerrain);
  const obliqueRoad = obliqueNet.roads[0];
  const obliqueAccess = railAccess(obliqueNet, () => 20, undefined, false, []);
  const obliqueSpans = planRails(obliqueRoad, () => 20, obliqueAccess, 0, roadLength(obliqueRoad), {});
  assert.ok(obliqueSpans.length >= 8, `oblique driveway within half-width*0.5 must not block valid observed rail (got ${obliqueSpans.length} spans)`);
  // Regression: a slightly curved approach meeting a bridge deck still reaches the abutment on the inside of the bend,
  // and a non-pitch-multiple road length still closes to 0.00 m at the abutment.
  const bentNet = new Roads({
    roads: [
      { id: 1, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: false, pts: [[100, 1000], [100, 1099.5]], guardrailRuns: [{ start: 60, end: 99.5, side: 1, posts: 'timber' }] },
      { id: 2, name: 'Test Highway', kind: 1, halfWidth: 3.6, bridge: true, pts: [[100, 1099.5], [104.5, 1119.5]] },
    ],
  }, [100, 1099.5], flatTerrain);
  const bentRoad = bentNet.roads[0];
  const bentAccess = railAccess(bentNet, () => 20, undefined, false, []);
  const bentSpans = planRails(bentRoad, () => 20, bentAccess, 0, roadLength(bentRoad), {});
  const bentMax = Math.max(...bentSpans.map(s => s.b.along));
  assert.ok(roadLength(bentRoad) - bentMax <= 0.05 + 1e-6, `curved bridge approach meets abutment cleanly (gap ${(roadLength(bentRoad) - bentMax).toFixed(2)} m)`);

  // Landmarks batch body and tower into 2 meshes sharing the scene's double-sided vertex-coloured Lambert program.
  const lmFixture = [{
    name: 'Test church', x: 624152.5, y: 5103407.0, ground: 17.8,
    footprint: [[624142, 5103385], [624161, 5103385], [624161, 5103432], [624142, 5103432]],
    axisDeg: 3.7, eave: 8.8, ridge: 17.7,
    spire: { x: 624153.0, y: 5103387.5, height: 37.3 },
  }];
  const clearLm = new Landmarks(lmFixture, [624230, 5103300], 1.5, 0);
  const clearMeshes = [];
  clearLm.group.traverse(o => { if (o.isMesh) clearMeshes.push(o); });
  assert.equal(clearMeshes.length, 2, 'one landmark draws as 2 merged meshes (body + tower)');
  assert.equal(clearMeshes[0].material, clearMeshes[1].material, 'body and tower share one material');
  assert.equal(clearMeshes[0].material.vertexColors, true, 'landmark material uses vertex colors to share the Lambert program');
  assert.equal(clearMeshes[0].material.side, THREE.DoubleSide, 'landmark material matches the double-sided Lambert program');
  assert.equal(clearMeshes[0].material.shadowSide, THREE.BackSide, 'landmark material keeps back-face shadow culling');
  const clearTris = clearMeshes.reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0);
  assert.equal(clearTris, 40, 'merged landmark keeps exact 40 triangles');
  clearLm.update({ position: new Vector3(0, 10, 0) });
  assert.equal(clearMeshes[1].scale.x, 1, 'near camera keeps spire width at 1x');
  clearLm.update({ position: new Vector3(0, 10, 4000) });
  assert.equal(clearMeshes[1].scale.x, 2.2, 'far camera widens spire up to 2.2x');
  const winterLm = new Landmarks(lmFixture, [624230, 5103300], 1.5, 0, { value: 1 });
  const winterMeshes = [];
  winterLm.group.traverse(o => { if (o.isMesh) winterMeshes.push(o); });
  assert.equal(winterMeshes[0].material.customProgramCacheKey(), 'winter-roof', 'winter landmark shares the winter-roof program');
  const bodySnow = winterMeshes[0].geometry.getAttribute('snowHeight');
  const towerSnow = winterMeshes[1].geometry.getAttribute('snowHeight');
  assert.ok(bodySnow && towerSnow, 'winter landmark sets snowHeight on both meshes');
  let roofSnowVerts = 0, wallZeroVerts = 0;
  for (let i = 0; i < bodySnow.count; i++) {
    if (bodySnow.getX(i) > 0) roofSnowVerts++; else wallZeroVerts++;
  }
  assert.equal(wallZeroVerts, 36, 'box walls stay snow-free (snowHeight === 0)');
  assert.equal(roofSnowVerts, 24, 'gable roof keeps positive snowHeight');
  for (let i = 0; i < towerSnow.count; i++) assert.equal(towerSnow.getX(i), 0, 'tower and spire stay snow-free');
}
console.log(`PASS synthetic, privacy, bridge-meeting, driveway-clearance and negative fault checks (${OBSERVED_GUARDRAILS.length} entries)`);

// 3. Full real baked-land verification across all six areas when --land is passed.
if (process.argv.includes('--land')) {
  const areaData = new Map();
  for (const area of AREAS) {
    const raw = JSON.parse(readFileSync(`data/baked/${area.base}/roads.json`, 'utf8')).roads;
    areaData.set(area.id, { area, raw, land: null, spansByRoad: new Map() });
  }

  let matchedChecks = 0, overlapEntries = 0, bridgeChecks = 0;
  for (let idx = 0; idx < OBSERVED_GUARDRAILS.length; idx++) {
    const entry = OBSERVED_GUARDRAILS[idx];
    const matchedAreas = [];
    for (const [areaId, info] of areaData) {
      const hits = [];
      for (const rawRoad of info.raw) {
        const m = matchObservedRun(rawRoad, entry);
        if (m) hits.push({ rawRoad, matched: m });
      }
      if (!hits.length) continue;
      if (!info.land) info.land = railLand(info.area.base);
      const { roads, ground, access, context, village } = info.land;

      let areaBuilt = false;
      for (const { rawRoad, matched } of hits) {
        const road = roads.roads.find(r => r.id === rawRoad.id);
        assert.ok(road, `${areaId}: road ${rawRoad.id} present in Roads`);
        // An overlapping area's roads.json can extend beyond its fine level-8 terrain tiles; skip only where this area has no fine ground at all.
        const hasGround = [matched.start, (matched.start + matched.end) * 0.5, matched.end].some(s => {
          const p = railPoint(road, s, 0);
          return ground(p.x, p.z) !== null;
        });
        if (!hasGround) continue;
        areaBuilt = true;
        let spans = info.spansByRoad.get(road.id);
        if (!spans) {
          spans = [];
          const len = roadLength(road);
          for (let i = 0; i * RAIL.chunk < len; i++) {
            const start = i * RAIL.chunk;
            spans.push(...planRails(road, ground, access, start, Math.min(start + RAIL.chunk, len), context));
          }
          info.spansByRoad.set(road.id, spans);
        }
        const sameSide = verifyObservedSpans(entry, matched, road, spans, roads, village);

        // If an endpoint of the entry meets a bridge abutment on this road, verify zero gap (<= 0.05 m when
        // within 0.5 m of the abutment, and <= RAIL.pitch for entries ending 0.5..2 m from the abutment).
        const len = roadLength(road);
        for (const [atStart, bound] of [[true, matched.start], [false, matched.end]]) {
          const distToEnd = atStart ? bound : len - bound;
          if (distToEnd > 2) continue;
          const endPt = atStart ? road.pts[0] : road.pts[road.pts.length - 1];
          const br = roads.nearest(endPt[0], endPt[1], 3, r => r.bridge && r !== road);
          if (!br || br.dist > 2.5) continue;
          bridgeChecks++;
          const limit = distToEnd <= 0.5 ? 0.05 : RAIL.pitch;
          if (atStart) {
            const minA = Math.min(...sameSide.map(s => s.a.along));
            assert.ok(minA <= limit + 1e-6, `${areaId} entry ${idx} (${entry.road}): gap ${minA.toFixed(2)} m at bridge start (limit ${limit} m)`);
          } else {
            const maxB = Math.max(...sameSide.map(s => s.b.along));
            assert.ok(len - maxB <= limit + 1e-6, `${areaId} entry ${idx} (${entry.road}): gap ${(len - maxB).toFixed(2)} m at bridge end (limit ${limit} m)`);
          }
        }
        matchedChecks++;
      }
      if (areaBuilt) matchedAreas.push(areaId);
    }
    assert.ok(matchedAreas.length > 0, `entry ${idx} (${entry.road} ${entry.from} -> ${entry.to}) matched no area`);
    if (matchedAreas.length > 1) overlapEntries++;
  }

  // Verify Southwest Ridge Road repair in Mabou: zero west-side rail, real east-side rail.
  const mabou = areaData.get('mabou');
  assert.ok(mabou.land, 'mabou loaded');
  const swRoad = mabou.land.roads.roads.find(r => r.name === 'Southwest Ridge Road' && r.kind === 2 && !r.bridge);
  assert.ok(swRoad, 'Southwest Ridge Road found in mabou');
  const swSpans = mabou.spansByRoad.get(swRoad.id) ?? [];
  const v = mabou.land.village;
  const nearSw = swSpans.filter(s => Math.hypot((s.a.x + v[0]) - 624360, (v[1] - s.a.z) - 5100100) < 120);
  assert.ok(nearSw.length > 20, 'Southwest Ridge Road has observed east-side rail spans');
  for (const s of nearSw) {
    const c = railPoint(swRoad, (s.a.along + s.b.along) * 0.5, 0);
    assert.ok(s.a.x > c.x, `Southwest Ridge Road span at ${s.a.along.toFixed(1)} m must be on EAST side (x > centre)`);
  }

  console.log(`PASS real baked land: ${OBSERVED_GUARDRAILS.length} entries, ${matchedChecks} area-road matches (${overlapEntries} overlapping across areas), ${bridgeChecks} bridge-abutment joins, Southwest Ridge east-side verified`);
}
