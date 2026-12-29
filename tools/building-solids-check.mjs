// Node check and mutation suite for ordinary Mabou building collisions (web/src/building-solids.ts):
//   1. Area gating & registry wiring: only Mabou has buildingSolids; wired once through siteContacts in main.ts;
//      ?looks=0 never gates BuildingSolids; drone stays independent.
//   2. Footprint exactness: every solid matches its drawn building wall rectangle (including split wings),
//      open wing corners stay passable, gone buildings are not solid, large rotated building corners stop the car.
//   3. Real Vehicle + AreaContacts physics: drive into a house (stops cleanly, no launch/spin/bounce,
//      reverse frees it); 16% and 33% grass-bank slopes; tight 4.5 m driveway between two houses; pickup + trailer
//      backing up into a house and pulling forward cleanly.
//   4. When baked Mabou land is present: all ~1,042 drawn Mabou ordinary solids, real winged building 44/1720/1721,
//      all 26 Mabou gone buildings, real Mabou driveway 10, all active Mabou mailboxes, Birch Street school bus loop,
//      Highway 19 ambient traffic, Highway 19 & Highland Street AI/Santa autopilot, plus 7-area cost measurement.
//   5. --mutations: in-memory mutants prove the check fails without the fix or on regressions.
//
// Run:
//   node tools/run-node-check.mjs tools/building-solids-check.mjs
//   node tools/run-node-check.mjs tools/building-solids-check.mjs --mutations
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { AREAS } from '../web/src/area.ts';
import { BuildingSolids, buildingSolid, clearBuildingsForRoads } from '../web/src/building-solids.ts';
import { applyPropertyLooks, filterGoneBuildings, goneBuildingIds, goneMailboxIndices } from '../web/src/property-looks.ts';
import { buildingSites } from '../web/src/buildings.ts';
import { AreaContacts } from '../web/src/world-contacts.ts';
import { MabouMainSite } from '../web/src/mabou-main-site.ts';
import { PorchSite } from '../web/src/porch-site.ts';
import { BlackstoneSite } from '../web/src/blackstone-site.ts';
import { BrookVillageSite } from '../web/src/brook-village-site.ts';
import { Yard } from '../web/src/yard.ts';
import { YardSite } from '../web/src/yard-site.ts';
import { isHillsideBuilding } from '../web/src/november-buildings.ts';
import { mabouRoadOverrides } from '../web/src/november-bridges.ts';
import { drawnWithout } from '../web/src/place.ts';
import { Roads } from '../web/src/roads.ts';
import { Vehicle, autopilot } from '../web/src/vehicle.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { Towing } from '../web/src/towing.ts';
import { TRAILER_SPEC } from '../web/src/trailer.ts';
import { BUS } from '../web/src/school-bus-rules.ts';
import { SceneRoad } from '../web/src/road-scene-rules.ts';
import { highwayChains } from '../web/src/ambient-traffic.ts';

const MUTATIONS = process.argv.includes('--mutations');
const HAS_BAKED = existsSync('data/baked/terrain/manifest.json')
  && existsSync('data/baked/terrain/buildings.json')
  && existsSync('data/baked/terrain/roads.json')
  && existsSync('data/baked/terrain/props.json');
const require = createRequire(import.meta.url);

function stubRig() {
  const mk = () => new THREE.Group();
  const root = mk(), body = mk(), driverEye = new THREE.Object3D();
  const fl = mk(), fr = mk(), rl = mk(), rr = mk();
  const sfl = mk(), sfr = mk();
  root.add(body);
  return { root, body, wheels: { fl, fr, rl, rr }, steer: { fl: sfl, fr: sfr }, driverEye, brakeLights: [] };
}

function flatTerrain(heightFn = () => 10, surfaceKind = 0) {
  return {
    seaLevel: -0.2,
    exag: 1.5,
    cartRoads: false,
    heightAt(x, z) { return heightFn(x, z); },
    surfaceAt(x, z) {
      const ground = heightFn(x, z);
      return {
        ground, level: 8, kind: surfaceKind, roadDist: surfaceKind ? 0 : 50, halfWidth: surfaceKind ? 3.5 : 0,
        gravel: false, rough: false, washboard: false, bridge: false, canopy: 0, water: 0, waterLimit: 0,
        mineral: false, lotAsphalt: false, lotGravel: false, brook: 50,
      };
    },
    withGroundContact(_body, fn) { return fn(); },
    withContactHeight(_body, fn) { return fn(); },
    coverAt() { return 0; },
    waterAt() { return false; },
  };
}

function distPointToOBB(px, pz, s) {
  const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
  const dx = px - s.x, dz = pz - s.z;
  const a = dx * ax + dz * az;
  const b = dx * -az + dz * ax;
  const qa = Math.max(-s.half, Math.min(s.half, a));
  const qb = Math.max(-s.halfWidth, Math.min(s.halfWidth, b));
  return Math.hypot(a - qa, b - qb);
}

function signedDepthInOBB(px, pz, s) {
  const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
  const dx = px - s.x, dz = pz - s.z;
  const a = dx * ax + dz * az;
  const b = dx * -az + dz * ax;
  const da = s.half - Math.abs(a);
  const db = s.halfWidth - Math.abs(b);
  if (da > 0 && db > 0) return Math.min(da, db);
  return -Math.hypot(Math.max(0, -da), Math.max(0, -db));
}

function mabouDrawnBuildings(rawBuildings, village, withLooks = true) {
  const yardSite = new YardSite(village, 'default');
  const mabouSite = new MabouMainSite(village);
  const surveyed = Yard.buildings(rawBuildings, yardSite, village);
  const propertyLooks = withLooks ? applyPropertyLooks('mabou', surveyed) : null;
  const goneIds = propertyLooks?.goneIds ?? new Set();
  const buildingList = filterGoneBuildings(surveyed, goneIds);
  const porchBox = PorchSite.find(buildingList);
  const blackstoneBox = BlackstoneSite.find(buildingList);
  const brookBoxes = BrookVillageSite.find(buildingList);
  const drawn = drawnWithout(
    buildingList, porchBox, null, null, blackstoneBox,
    brookBoxes?.store ?? null, brookBoxes?.church ?? null, null,
  );
  const drawnIds = new Set(drawn.map((b) => b.id));
  const looked = propertyLooks ? propertyLooks.buildings.filter((b) => drawnIds.has(b.id)) : drawn;
  const finalBuildings = looked.filter((b) => !isHillsideBuilding(b));
  return {
    drawn: mabouSite.drawn(finalBuildings),
    goneIds,
    surveyed,
    preGoneProperties: buildingSites(surveyed),
  };
}

// Run the actual registration block with distinct lists. A name check on the
// input to clearBuildingsForRoads can't tell which list the renderer consumes.
function checkBuildingLists(source) {
  const start = source.indexOf('const rawDrawnOrdinaryBuildings =');
  const end = source.indexOf(';', source.indexOf('const buildingSolids =', start));
  assert.ok(start >= 0 && end > start, 'ordinary building registration in main.ts');
  const { transformSync } = require('../web/node_modules/esbuild');
  const { code } = transformSync(source.slice(start, end + 1), { loader: 'ts' });
  const village = [624271, 5103301], roads = [], overrides = [];
  const raw = [{ id: 1 }], surveyed = [{ id: 2 }], cleared = [{ id: 3 }], present = [{ id: 4 }];
  for (const area of ['mabou', 'pointtupper']) for (const looks of [true, false]) {
    const mabou = area === 'mabou';
    const calls = [], mapped = [], excluded = new Set([9]);
    let input = mabou ? surveyed : raw;
    const trades = {
      complete(list, paths, existing) {
        assert.ok(!mabou && looks, 'only complete an active town site');
        assert.equal(list, raw);
        assert.equal(paths, roads);
        assert.equal(existing, mapped);
        input = [...raw, { id: 5 }];
        return input;
      },
      fronts(list) { assert.equal(list, cleared, 'fit fronts after road clearance'); },
    };
    const context = {
      AREA: { id: area, buildingSolids: mabou }, ERA: { modern: true }, smashEligible: !mabou,
      manifest: { village }, roadData: { roads }, finalBuildings: raw, mappedBuildings: mapped,
      EXAG: 1, SEA_LEVEL: 0, LOW: false, buildingStyles: {}, novemberBuildings: null, shared: {},
      mabouSite: mabou ? { drawn(list) { assert.equal(list, raw); return surveyed; } } : null,
      hawkesburySite: mabou ? null : { trades }, propertyLooks: looks ? { goneIds: excluded } : null,
      goneIds: looks ? excluded : new Set(), surveyedBuildings: surveyed,
      goneBuildingIds(id, list) {
        assert.equal(id, area);
        assert.equal(list, surveyed);
        assert.ok(!looks);
        return excluded;
      },
      mabouRoadOverrides(r, modern, id) {
        assert.equal(r, roads);
        assert.equal(modern, true);
        assert.equal(id, area);
        return overrides;
      },
      clearBuildingsForRoads(list, origin, lines) {
        assert.equal(list, input, 'clear the buildings selected by the site');
        assert.equal(origin, village);
        assert.equal(lines, overrides);
        calls.push('clear');
        return cleared;
      },
      Buildings: class {
        constructor(list, origin) {
          assert.equal(list, cleared, 'draw the cleared buildings');
          assert.equal(origin, village);
          calls.push('draw');
        }
      },
      filterGoneBuildings(list, ids) {
        assert.equal(list, cleared, 'filter the same cleared buildings for contacts');
        assert.equal(ids, excluded, 'gone buildings excluded with and without looks');
        return present;
      },
      BuildingSolids: class {
        constructor(list, origin) {
          assert.equal(list, present, 'exclude gone buildings from contacts');
          assert.equal(origin, village);
          calls.push('contacts');
        }
      },
    };
    new Function(...Object.keys(context), code)(...Object.values(context));
    assert.deepEqual(calls, ['clear', 'draw', 'contacts']);
  }
}

function runSuite({ BuildingSolidsCtor = BuildingSolids, clearForRoadsFn = clearBuildingsForRoads, VehicleCtor = Vehicle, areas = AREAS, mainSource = readFileSync('web/src/main.ts', 'utf8'), droneSource = readFileSync('web/src/drone.ts', 'utf8'), keepGoneSolid = false } = {}) {
  // 1. Area gating & main.ts registry wiring.
  const enabledAreas = areas.filter((a) => a.buildingSolids).map((a) => a.id);
  assert.deepEqual(enabledAreas, ['mabou'], `only mabou has buildingSolids enabled (got ${enabledAreas.join(',')})`);
  assert.match(mainSource, /\['buildings',\s*buildingSolids\s*&&\s*\{\s*resolve:\s*body\s*=>\s*buildingSolids\.resolveSolids\(body\)\s*\}\]/,
    'main.ts registers buildingSolids through siteContacts');
  assert.match(mainSource, /const\s+solidGoneIds\s*=\s*goneIds\.size\s*\|\|\s*!surveyedBuildings\s*\?\s*goneIds\s*:\s*goneBuildingIds\(AREA\.id,\s*surveyedBuildings\);/,
    'main.ts computes solidGoneIds independently of ?looks=0');
  assert.match(mainSource, /const\s+buildingSolids\s*=\s*ERA\.modern\s*&&\s*\(AREA\.buildingSolids\s*\|\|\s*smashEligible\)\s*&&\s*drawnOrdinaryBuildings[\s\S]{0,120}new\s+BuildingSolids\(filterGoneBuildings\(drawnOrdinaryBuildings,\s*solidGoneIds\),\s*manifest\.village\)/,
    'main.ts creates buildingSolids from drawnOrdinaryBuildings with gone buildings excluded regardless of ?looks=0');
  checkBuildingLists(mainSource);
  assert.doesNotMatch(mainSource, /propertyLooks[\s\S]{0,80}new\s+BuildingSolids/, 'BuildingSolids must not depend on propertyLooks');
  assert.doesNotMatch(droneSource, /buildingSolids|soloContacts|fleetContacts/, 'drone.ts stays independent of vehicle contacts');

  // 2. Pure synthetic suite (runs everywhere, including clean-clone CI without data/).
  const synthVillage = [624271, 5103301];
  const synthHouse = { id: 1644, x: 624597.1, y: 5103467.8, axisDeg: 57, length: 21.7, width: 12.4 };
  const synthBig = { id: 5, x: 623975.1, y: 5102868.0, axisDeg: 45, length: 50.6, width: 33.4 };
  const synthWingMain = { id: 44, buildingId: 44, x: 624204.1, y: 5103515.8, axisDeg: 116, length: 43.9, width: 13.1 };
  const synthWingA = { id: 1720, buildingId: 44, x: 624183.4, y: 5103510.5, axisDeg: 26, length: 14.8, width: 11.3 };
  const synthWingB = { id: 1721, buildingId: 44, x: 624213.3, y: 5103495.8, axisDeg: 26, length: 14.8, width: 9.8 };
  const synthGone = { id: 1137, x: 624716.7, y: 5103456.4, axisDeg: 60, length: 12.0, width: 9.0 };
  const synthList = keepGoneSolid
    ? [synthHouse, synthBig, synthWingMain, synthWingA, synthWingB, synthGone]
    : [synthHouse, synthBig, synthWingMain, synthWingA, synthWingB];

  const synthBs = new BuildingSolidsCtor(synthList, synthVillage);
  const synthContacts = new AreaContacts();
  synthContacts.add({ resolve: (body) => synthBs.resolveSolids(body) });
  assert.equal(synthBs.solids.length, synthList.length, 'synthetic solid count matches drawn list');
  for (let i = 0; i < synthList.length; i++) {
    const b = synthList[i], s = synthBs.solids[i];
    assert.ok(Math.abs(s.half - b.length / 2) < 1e-9, `building ${b.id} half-length exact`);
    assert.ok(Math.abs(s.halfWidth - b.width / 2) < 1e-9, `building ${b.id} half-width exact`);
    assert.ok(Math.abs(s.heading - b.axisDeg * Math.PI / 180) < 1e-9, `building ${b.id} heading exact`);
  }

  // Winged building: all wings solid, open courtyard between wings passable.
  for (const w of [synthWingMain, synthWingA, synthWingB]) {
    assert.equal(synthContacts.allows({ x: w.x - synthVillage[0], z: synthVillage[1] - w.y, y: 10, heading: 0, spec: CAR_SPEC }), false,
      `wing ${w.id} is solid`);
  }
  assert.equal(synthContacts.allows({
    x: ((synthWingA.x + synthWingB.x) / 2) - synthVillage[0],
    z: synthVillage[1] - ((synthWingA.y + synthWingB.y) / 2),
    y: 10, heading: 0, spec: CAR_SPEC,
  }), true, 'open courtyard between wings 1720 and 1721 stays open');

  // Gone building must not be solid.
  assert.equal(synthContacts.allows({
    x: synthGone.x - synthVillage[0], z: synthVillage[1] - synthGone.y, y: 10, heading: 0, spec: CAR_SPEC,
  }), true, 'gone building 1137 is not solid');

  // Large rotated building corner check (proves coupled=true reach in pushOut).
  {
    const s = buildingSolid(synthBig, synthVillage);
    const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
    const vx = Math.cos(s.heading), vz = Math.sin(s.heading);
    let bestCorner = null, bestMaxAxis = -1;
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const cx = s.x + ax * (su * s.half) + vx * (sv * s.halfWidth);
      const cz = s.z + az * (su * s.half) + vz * (sv * s.halfWidth);
      const m = Math.max(Math.abs(cx - s.x), Math.abs(cz - s.z));
      if (m > bestMaxAxis) { bestMaxAxis = m; bestCorner = { cx, cz }; }
    }
    const nx = bestCorner.cx - s.x, nz = bestCorner.cz - s.z, nl = Math.hypot(nx, nz);
    const probe = {
      x: bestCorner.cx + (nx / nl) * 0.55,
      z: bestCorner.cz + (nz / nl) * 0.55,
      y: 10, heading: Math.atan2(-nx, nz), vx: -nx / nl * 5, vz: -nz / nl * 5, speed: 5, spec: CAR_SPEC,
    };
    const px0 = probe.x, pz0 = probe.z;
    synthBs.resolveSolids(probe);
    const pushed = Math.hypot(probe.x - px0, probe.z - pz0);
    assert.ok(pushed > 0.3, `large rotated building ${synthBig.id} corner pushes car out (pushed=${pushed.toFixed(3)} m)`);
  }

  // Real Vehicle drive straight into house 1644, stop cleanly, reverse away.
  const emptyRoads = new Roads({ roads: [] }, synthVillage, flatTerrain());
  {
    const s = buildingSolid(synthHouse, synthVillage);
    const vx = Math.cos(s.heading), vz = Math.sin(s.heading);
    const startX = s.x + vx * (s.halfWidth + 14);
    const startZ = s.z + vz * (s.halfWidth + 14);
    const heading = Math.atan2(-vx, vz);
    const terrain = flatTerrain(() => 10, 0);
    const car = new Vehicle(stubRig(), terrain, emptyRoads, -0.2, CAR_SPEC);
    car.place(startX, startZ, heading, 10);
    let maxAirY = 10, maxYawDrift = 0, maxDepth = -Infinity;
    for (let i = 0; i < 240; i++) {
      car.update(1 / 60, { throttle: 1, steer: 0, handbrake: false }, () => synthContacts.resolve(car));
      maxAirY = Math.max(maxAirY, car.y);
      const yawErr = Math.abs(Math.atan2(Math.sin(car.heading - heading), Math.cos(car.heading - heading)));
      maxYawDrift = Math.max(maxYawDrift, yawErr);
      maxDepth = Math.max(maxDepth, signedDepthInOBB(car.x, car.z, s));
    }
    const wallDist = distPointToOBB(car.x, car.z, s);
    assert.ok(maxDepth < 0, `car centre never enters house 1644 (maxDepth=${maxDepth.toFixed(3)})`);
    assert.ok(wallDist >= 1.8 && wallDist <= 3.2, `car stops cleanly against house 1644 wall (dist=${wallDist.toFixed(2)} m)`);
    assert.ok(Math.abs(car.speed) < 0.6, `car stopped against house 1644 (speed=${car.speed.toFixed(2)} m/s)`);
    assert.equal(car.airborne, false, 'car did not launch');
    assert.ok(maxAirY - 10 < 0.1, `no vertical launch (maxAirY=${maxAirY.toFixed(3)})`);
    assert.ok(maxYawDrift < 0.15, `no spin on wall hit (maxYawDrift=${maxYawDrift.toFixed(3)} rad)`);

    const hitX = car.x, hitZ = car.z;
    for (let i = 0; i < 180; i++) {
      car.update(1 / 60, { throttle: -1, steer: 0, handbrake: false }, () => synthContacts.resolve(car));
    }
    const backed = Math.hypot(car.x - hitX, car.z - hitZ);
    assert.ok(backed > 5, `reverse frees car from house 1644 (backed=${backed.toFixed(2)} m)`);
  }

  // Slope cases: 16% downhill, 33% downhill, 33% uphill and 33% cross-slope grass banks — reverse must free the car in every case.
  const slopeCases = [
    { label: '16% downhill grass bank', sign: 1, cross: 0, grade: 0.16, expectReverse: 2.5 },
    { label: '33% downhill grass bank', sign: 1, cross: 0, grade: 0.33, expectReverse: 2.5 },
    { label: '33% uphill grass bank', sign: -1, cross: 0, grade: 0.33, expectReverse: 5.0 },
    { label: '33% cross-slope grass bank', sign: 0, cross: 1, grade: 0.33, expectReverse: 4.0 },
  ];
  for (const sc of slopeCases) {
    const s = buildingSolid(synthHouse, synthVillage);
    const ax = Math.sin(s.heading), az = -Math.cos(s.heading);
    const vx = Math.cos(s.heading), vz = Math.sin(s.heading);
    const startX = s.x + vx * (s.halfWidth + 14);
    const startZ = s.z + vz * (s.halfWidth + 14);
    const heading = Math.atan2(-vx, vz);
    const slopeH = (x, z) => 10
      + ((x - s.x) * vx + (z - s.z) * vz) * sc.grade * sc.sign
      + ((x - s.x) * ax + (z - s.z) * az) * sc.grade * sc.cross;
    const terrain = flatTerrain(slopeH, 0);
    const car = new VehicleCtor(stubRig(), terrain, emptyRoads, -0.2, CAR_SPEC);
    car.place(startX, startZ, heading, slopeH(startX, startZ));
    let maxDepth = -Infinity, launched = false;
    for (let i = 0; i < 240; i++) {
      car.update(1 / 60, { throttle: 1, steer: 0, handbrake: false }, () => synthContacts.resolve(car));
      if (car.airborne) launched = true;
      maxDepth = Math.max(maxDepth, signedDepthInOBB(car.x, car.z, s));
    }
    assert.ok(maxDepth < 0, `${sc.label}: car never enters house (maxDepth=${maxDepth.toFixed(3)})`);
    assert.equal(launched, false, `${sc.label}: no launch on hit`);
    const hitX = car.x, hitZ = car.z;
    for (let i = 0; i < 180; i++) {
      car.update(1 / 60, { throttle: -1, steer: 0, handbrake: false }, () => synthContacts.resolve(car));
    }
    const backed = Math.hypot(car.x - hitX, car.z - hitZ);
    assert.ok(backed >= sc.expectReverse, `${sc.label}: reverse frees car (backed=${backed.toFixed(2)} m)`);
    assert.ok(signedDepthInOBB(car.x, car.z, s) < 0, `${sc.label}: stays outside wall after reverse`);
  }

  // Tight 4.5 m driveway between two houses: drive through and reverse back out cleanly.
  {
    const terrain = flatTerrain(() => 10, 4);
    const pairSolids = new BuildingSolidsCtor([
      { x: synthVillage[0] - 6.25, y: synthVillage[1], axisDeg: 0, length: 12, width: 8 },
      { x: synthVillage[0] + 6.25, y: synthVillage[1], axisDeg: 0, length: 12, width: 8 },
    ], synthVillage);
    const pairContacts = new AreaContacts();
    pairContacts.add({ resolve: (body) => pairSolids.resolveSolids(body) });
    const narrowCar = new Vehicle(stubRig(), terrain, emptyRoads, -0.2, CAR_SPEC);
    narrowCar.place(0, 14, 0, 10);
    for (let i = 0; i < 240; i++) {
      narrowCar.update(1 / 60, { throttle: 0.9, steer: 0, handbrake: false }, () => pairContacts.resolve(narrowCar));
    }
    assert.ok(narrowCar.z < -8, `car passes cleanly through 4.5 m driveway between two houses (z=${narrowCar.z.toFixed(2)})`);
    for (let i = 0; i < 300 && Math.abs(narrowCar.speed) > 0.05; i++) {
      narrowCar.update(1 / 60, { throttle: -1, steer: 0, handbrake: true }, () => pairContacts.resolve(narrowCar));
    }
    const farZ = narrowCar.z;
    for (let i = 0; i < 240; i++) {
      narrowCar.update(1 / 60, { throttle: -1, steer: 0, handbrake: false }, () => pairContacts.resolve(narrowCar));
    }
    assert.ok(narrowCar.z - farZ > 10, `car reverses cleanly back out of 4.5 m driveway (backed=${(narrowCar.z - farZ).toFixed(2)} m)`);
  }

  // Pickup + trailer backing up into house 1644, then pulling forward cleanly.
  {
    const s = buildingSolid(synthHouse, synthVillage);
    const vx = Math.cos(s.heading), vz = Math.sin(s.heading);
    const terrain = flatTerrain(() => 10, 0);
    const truck = new Vehicle(stubRig(), terrain, emptyRoads, -0.2, TRUCK_SPEC);
    const startX = s.x + vx * (s.halfWidth + 16);
    const startZ = s.z + vz * (s.halfWidth + 16);
    const heading = Math.atan2(vx, -vz);
    truck.place(startX, startZ, heading, 10);
    const towing = new Towing(truck, terrain, emptyRoads, true, false, { contacts: synthContacts }, true, true);
    assert.equal(towing.attached, true, 'trailer attaches cleanly in front of house 1644');
    let minTrailerDist = Infinity, maxTrailerDepth = -Infinity;
    for (let i = 0; i < 360; i++) {
      truck.update(1 / 60, { throttle: -0.9, steer: 0, handbrake: false }, () => {
        synthContacts.resolve(truck);
        towing.step();
      });
      const fx = Math.sin(towing.heading), fz = -Math.cos(towing.heading);
      const bx = towing.x - fx * TRAILER_SPEC.bodyOffset, bz = towing.z - fz * TRAILER_SPEC.bodyOffset;
      minTrailerDist = Math.min(minTrailerDist, distPointToOBB(bx, bz, s));
      maxTrailerDepth = Math.max(maxTrailerDepth, signedDepthInOBB(bx, bz, s));
    }
    assert.ok(Number.isFinite(truck.x) && Number.isFinite(towing.x), 'trailer contact stays finite');
    assert.ok(maxTrailerDepth < 0, `trailer never enters house 1644 (maxDepth=${maxTrailerDepth.toFixed(3)})`);
    assert.ok(minTrailerDist < 6.0 && minTrailerDist > 2.5, `trailer stops cleanly against house 1644 (minDist=${minTrailerDist.toFixed(2)} m)`);
    assert.ok(towing.impacts > 0, `trailer recorded house impact (impacts=${towing.impacts})`);
    const stopX = truck.x, stopZ = truck.z;
    for (let i = 0; i < 200; i++) {
      truck.update(1 / 60, { throttle: 1, steer: 0, handbrake: false }, () => {
        synthContacts.resolve(truck);
        towing.step();
      });
    }
    const pulled = Math.hypot(truck.x - stopX, truck.z - stopZ);
    assert.ok(pulled > 6, `truck + trailer pull forward cleanly after backing into house (pulled=${pulled.toFixed(2)} m)`);
  }

  if (!HAS_BAKED) return { mabouSolids: synthBs.solids.length, goneCount: 1, baked: false };

  // 3. Full baked Mabou land suite.
  const manifest = JSON.parse(readFileSync('data/baked/terrain/manifest.json', 'utf8'));
  const rawBuildings = JSON.parse(readFileSync('data/baked/terrain/buildings.json', 'utf8')).buildings;
  const roadData = JSON.parse(readFileSync('data/baked/terrain/roads.json', 'utf8'));
  const propsData = JSON.parse(readFileSync('data/baked/terrain/props.json', 'utf8'));
  const village = manifest.village;

  const roadLines = mabouRoadOverrides(roadData.roads, true, 'mabou');
  const roads = new Roads({ ...roadData, roads: roadLines }, village, flatTerrain());
  const { drawn: rawMabouDrawn, goneIds, surveyed, preGoneProperties } = mabouDrawnBuildings(rawBuildings, village, true);
  const { drawn: rawMabouLooksOff } = mabouDrawnBuildings(rawBuildings, village, false);
  const mabouDrawn = clearForRoadsFn(rawMabouDrawn, village, roadLines);
  const solidGoneIds = goneBuildingIds('mabou', surveyed);
  assert.deepEqual([...solidGoneIds].sort((a, b) => a - b), [...goneIds].sort((a, b) => a - b),
    'goneBuildingIds matches applyPropertyLooks goneIds');
  const mabouLooksOffSolidsInput = filterGoneBuildings(clearForRoadsFn(rawMabouLooksOff, village, roadLines), solidGoneIds);
  const inputBuildings = keepGoneSolid ? clearForRoadsFn(rawMabouLooksOff, village, roadLines) : mabouDrawn;

  const bs = new BuildingSolidsCtor(inputBuildings, village);
  const bsLooksOff = new BuildingSolidsCtor(mabouLooksOffSolidsInput, village);
  const contacts = new AreaContacts();
  contacts.add({ resolve: (body) => bs.resolveSolids(body) });
  const looksOffContacts = new AreaContacts();
  looksOffContacts.add({ resolve: (body) => bsLooksOff.resolveSolids(body) });

  assert.equal(bs.solids.length, inputBuildings.length, 'one solid per drawn ordinary Mabou building');
  assert.equal(bsLooksOff.solids.length, bs.solids.length, '?looks=0 produces the exact same solid count (gone stay non-solid)');
  assert.ok(bs.solids.length > 900 && bs.solids.length < 1100, `expected ~1000 drawn Mabou solids (got ${bs.solids.length})`);

  // Drawn geometry and contact geometry share the exact same road-cleared rectangles: zero discrepancy allowed.
  for (let i = 0; i < inputBuildings.length; i++) {
    const b = inputBuildings[i], s = bs.solids[i];
    assert.ok(Math.abs(s.x - (b.x - village[0])) < 1e-9, `building ${b.id} x exact`);
    assert.ok(Math.abs(s.z - (village[1] - b.y)) < 1e-9, `building ${b.id} z exact`);
    assert.ok(Math.abs(s.half - b.length / 2) < 1e-9, `building ${b.id} half-length exact`);
    assert.ok(Math.abs(s.halfWidth - b.width / 2) < 1e-9, `building ${b.id} half-width exact`);
    assert.ok(Math.abs(s.heading - b.axisDeg * Math.PI / 180) < 1e-9, `building ${b.id} heading exact`);
  }

  // All Mabou gone buildings are excluded both normally and with ?looks=0.
  assert.ok(goneIds.size >= 10, `Mabou has gone buildings (${goneIds.size})`);
  for (const g of surveyed.filter((b) => goneIds.has(b.buildingId ?? b.id))) {
    const gx = g.x - village[0], gz = village[1] - g.y;
    const tooCloseToOther = mabouDrawn.some((o) => {
      const os = buildingSolid(o, village);
      return os && distPointToOBB(gx, gz, os) < CAR_SPEC.envelope.reach + 1;
    });
    if (tooCloseToOther) continue;
    assert.equal(contacts.allows({ x: gx, z: gz, y: 10, heading: 0, spec: CAR_SPEC }), true,
      `gone building ${g.id} is not solid`);
    assert.equal(looksOffContacts.allows({ x: gx, z: gz, y: 10, heading: 0, spec: CAR_SPEC }), true,
      `gone building ${g.id} is not solid with ?looks=0`);
  }

  // ?looks=0 produces the exact same solid set for every building.
  const looksOffByPos = new Map(bsLooksOff.solids.map((s) => [`${s.x.toFixed(3)},${s.z.toFixed(3)}`, s]));
  for (const s of bs.solids) {
    const match = looksOffByPos.get(`${s.x.toFixed(3)},${s.z.toFixed(3)}`);
    assert.ok(match && Math.abs(match.half - s.half) < 1e-9 && Math.abs(match.halfWidth - s.halfWidth) < 1e-9 && Math.abs(match.heading - s.heading) < 1e-9,
      '?looks=0 preserves the exact solid for every existing Mabou building');
  }

  // Real Mabou driveway 10 (between buildings 1483 and 600).
  {
    const drive = roadData.roads.find((r) => r.id === 10);
    assert.ok(drive && drive.kind === 4, 'Mabou driveway 10 found');
    const p0 = [drive.pts[0][0] - village[0], village[1] - drive.pts[0][1]];
    const p1 = [drive.pts[10][0] - village[0], village[1] - drive.pts[10][1]];
    const heading = Math.atan2(p1[0] - p0[0], p0[1] - p1[1]);
    const terrain = flatTerrain(() => 10, 4);
    const car = new Vehicle(stubRig(), terrain, emptyRoads, -0.2, CAR_SPEC);
    assert.equal(contacts.allows({ x: p0[0], z: p0[1], y: 10, heading, spec: CAR_SPEC }), true, 'driveway 10 mouth is clear');
    car.place(p0[0], p0[1], heading, 10);
    let driveHits = 0;
    car.onSolidImpact = () => { driveHits++; };
    for (let i = 0; i < 240; i++) car.update(1 / 60, { throttle: 0.9, steer: 0, handbrake: false }, () => contacts.resolve(car));
    const inDist = Math.hypot(car.x - p0[0], car.z - p0[1]);
    assert.ok(inDist > 20 && driveHits === 0, `car drives cleanly into Mabou driveway 10 (inDist=${inDist.toFixed(2)} m, hits=${driveHits})`);
    for (let i = 0; i < 300 && Math.abs(car.speed) > 0.05; i++) car.update(1 / 60, { throttle: -1, steer: 0, handbrake: true }, () => contacts.resolve(car));
    const turnX = car.x, turnZ = car.z;
    for (let i = 0; i < 240; i++) car.update(1 / 60, { throttle: -1, steer: 0, handbrake: false }, () => contacts.resolve(car));
    const backDist = Math.hypot(car.x - turnX, car.z - turnZ);
    assert.ok(backDist > 12 && driveHits === 0, `car reverses cleanly out of Mabou driveway 10 (backDist=${backDist.toFixed(2)} m, hits=${driveHits})`);
  }

  // All active Mabou mailboxes stay clear and reachable.
  const retired = goneMailboxIndices(preGoneProperties, goneIds, propsData.mailboxes, roadData.roads, 'mabou');
  let checkedBoxes = 0, minBoxDist = Infinity;
  for (let i = 0; i < propsData.mailboxes.length; i++) {
    if (retired.has(i)) continue;
    checkedBoxes++;
    const mb = propsData.mailboxes[i];
    const mx = mb.x - village[0], mz = village[1] - mb.y;
    for (const s of bs.solids) {
      if (Math.abs(s.x - mx) > s.half + s.halfWidth + 6 || Math.abs(s.z - mz) > s.half + s.halfWidth + 6) continue;
      const d = distPointToOBB(mx, mz, s);
      if (d < minBoxDist) minBoxDist = d;
    }
    assert.equal(contacts.allows({ x: mx, z: mz, y: 10, heading: 0, spec: CAR_SPEC }), true,
      `active Mabou mailbox ${i} is clear of every building solid`);
  }
  assert.ok(checkedBoxes > 440, `checked ${checkedBoxes} active Mabou mailboxes`);
  assert.ok(minBoxDist >= 3.0, `all active Mabou mailboxes >= 3 m from every building (min=${minBoxDist.toFixed(2)} m)`);

  // School bus loop on Birch Street.
  const loop = roads.roads.find((r) => r.name === BUS.road && r.pts.length > 2
    && Math.hypot(r.pts[0][0] - r.pts[r.pts.length - 1][0], r.pts[0][1] - r.pts[r.pts.length - 1][1]) < 1);
  assert.ok(loop, 'Mabou Birch Street school bus loop found');
  const busRoad = new SceneRoad(loop.pts, 0, 1);
  const busLen = busRoad.cumulative.at(-1);
  const busSpec = {
    ...CAR_SPEC, halfLength: BUS.half, halfWidth: BUS.halfWidth,
    envelope: { ...CAR_SPEC.envelope, circles: [-3.1, -1.55, 0, 1.55, 3.1], radius: BUS.halfWidth, reach: BUS.half + BUS.halfWidth },
  };
  const pose = { x: 0, z: 0, heading: 0 };
  for (let s = 0; s < busLen; s += 1) {
    busRoad.at(s, BUS.lane, pose);
    assert.equal(contacts.allows({ ...pose, y: 10, spec: busSpec }), true, `school bus clear at s=${s} m`);
  }

  // Ambient traffic on Highway 19 chains (both directions, right lane).
  const chains = highwayChains(roads.roads);
  assert.ok(chains.length > 0, 'Mabou Highway 19 traffic chains found');
  for (const chain of chains) {
    for (const dir of [1, -1]) {
      const path = new SceneRoad(dir === 1 ? chain.pts : [...chain.pts].reverse(), 0, 1);
      const len = path.cumulative.at(-1);
      const lane = Math.min(1.6, chain.halfWidth * 0.5);
      for (let s = 0; s < len; s += 2) {
        path.at(s, lane, pose);
        assert.equal(contacts.allows({ ...pose, y: 10, spec: CAR_SPEC }), true,
          `ambient traffic clear on ${chain.name} dir=${dir} s=${s}`);
      }
    }
  }

  // Santa / AI autopilot along Highway 19 through Mabou village AND Highland Street past building 91.
  for (const [label, roadId, startAlong, cruise, steps, minTravel] of [
    ['Highway 19 village', 26, 100, 10.5, 600, 75],
    ['Highland Street past building 91', 24, 5, 7, 420, 40],
  ]) {
    const r = roads.roads.find((x) => x.id === roadId);
    assert.ok(r, `road ${roadId} found`);
    const path = new SceneRoad(r.pts, 0, 1);
    const sp = { x: 0, z: 0, heading: 0 };
    path.at(startAlong, Math.min(1.6, r.halfWidth * 0.5), sp);
    const aiTerrain = flatTerrain(() => 10, r.kind);
    const aiCar = new Vehicle(stubRig(), aiTerrain, roads, -0.2, CAR_SPEC);
    aiCar.place(sp.x, sp.z, sp.heading, 10);
    let hits = 0, offRoad = false;
    aiCar.onSolidImpact = () => { hits++; };
    const eligible = (rd) => rd.kind <= 3 && rd.halfWidth >= 2.6;
    for (let i = 0; i < steps; i++) {
      const inp = autopilot(aiCar, roads, cruise, eligible);
      aiCar.update(1 / 60, inp, () => contacts.resolve(aiCar));
      const nearest = roads.nearest(aiCar.x, aiCar.z, 12, eligible);
      if (!nearest || nearest.dist > nearest.road.halfWidth + 0.4) offRoad = true;
    }
    const dist = Math.hypot(aiCar.x - sp.x, aiCar.z - sp.z);
    assert.ok(dist >= minTravel && !offRoad && hits === 0,
      `${label}: AI/Santa stays on road with 0 building hits (dist=${dist.toFixed(1)} m, offRoad=${offRoad}, hits=${hits})`);
  }

  return { mabouSolids: bs.solids.length, goneCount: goneIds.size, baked: true };
}

const summary = runSuite();
console.log(`PASS building-solids baseline (${summary.baked ? 'baked Mabou land' : 'synthetic CI'}): ${summary.mabouSolids} solids, ${summary.goneCount} gone excluded, car/slope/driveway/trailer/mail/bus/traffic checks green`);

// 5. Measure 7-area cost when baked land is available.
if (!MUTATIONS && HAS_BAKED) {
  const areaDirs = [
    ['mabou', 'data/baked/terrain'],
    ['judique', 'data/baked/areas/judique'],
    ['porthood', 'data/baked/areas/porthood'],
    ['glencoe', 'data/baked/areas/glencoe'],
    ['pointtupper', 'data/baked/areas/pointtupper'],
    ['westbay', 'data/baked/areas/westbay'],
    ['cansocauseway', 'data/baked/areas/cansocauseway'],
  ];
  let totalBuildings = 0;
  console.log('\n7-area contact cost (BuildingSolids spatial grid, 2 steps/frame at 60 fps):');
  for (const [id, dir] of areaDirs) {
    if (!existsSync(`${dir}/buildings.json`)) continue;
    const m = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
    const b = JSON.parse(readFileSync(`${dir}/buildings.json`, 'utf8')).buildings;
    const r = JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8'));
    const tBuild0 = performance.now();
    const cleared = clearBuildingsForRoads(b, m.village, r.roads);
    const grid = new BuildingSolids(cleared, m.village);
    const buildMs = performance.now() - tBuild0;
    const samples = [];
    for (const road of r.roads) {
      if (road.kind > 3) continue;
      for (let i = 0; i < road.pts.length; i += 3) {
        samples.push([road.pts[i][0] - m.village[0], m.village[1] - road.pts[i][1]]);
        if (samples.length >= 2000) break;
      }
      if (samples.length >= 2000) break;
    }
    const probe = { x: 0, z: 0, y: 10, heading: 0, vx: 10, vz: 0, speed: 10, spec: CAR_SPEC };
    for (let i = 0; i < 10000; i++) {
      const p = samples[i % samples.length];
      probe.x = p[0]; probe.z = p[1];
      grid.resolveSolids(probe);
    }
    const STEPS = 200000;
    const t0 = performance.now();
    for (let i = 0; i < STEPS; i++) {
      const p = samples[i % samples.length];
      probe.x = p[0]; probe.z = p[1];
      grid.resolveSolids(probe);
    }
    const elapsedMs = performance.now() - t0;
    const usPerStep = (elapsedMs * 1000) / STEPS;
    const usPerFrame60 = usPerStep * 2;
    totalBuildings += b.length;
    console.log(`  ${id.padEnd(14)} buildings=${String(b.length).padStart(4)}  build=${buildMs.toFixed(2).padStart(5)} ms  step=${usPerStep.toFixed(3)} us  frame(60fps)=${usPerFrame60.toFixed(3)} us`);
  }
  console.log(`  TOTAL          buildings=${totalBuildings}`);
}

// 6. Mutation suite (--mutations): in-memory esbuild builds, zero source writes.
if (MUTATIONS) {
  const esbuild = require('../web/node_modules/esbuild');
  const bsSource = readFileSync('web/src/building-solids.ts', 'utf8');
  const mainSource = readFileSync('web/src/main.ts', 'utf8');
  const areaSource = readFileSync('web/src/area.ts', 'utf8');
  const vehicleSource = readFileSync('web/src/vehicle.ts', 'utf8');

  function compileMutatedModule(mutatedTs, exportName) {
    const out = esbuild.buildSync({
      stdin: { contents: mutatedTs, resolveDir: `${process.cwd()}/web/src`, loader: 'ts' },
      bundle: true,
      format: 'cjs',
      platform: 'node',
      write: false,
    });
    const mod = { exports: {} };
    new Function('exports', 'require', 'module', out.outputFiles[0].text)(mod.exports, require, mod);
    return mod.exports[exportName];
  }
  const compileMutatedBuildingSolids = (ts) => compileMutatedModule(ts, 'BuildingSolids');

  const mutants = [
    ...[
      ['bypass-site-list', /clearBuildingsForRoads\(\w+,/, 'clearBuildingsForRoads(finalBuildings,'],
      ['bypass-site-with-looks', /clearBuildingsForRoads\((\w+),/, 'clearBuildingsForRoads(propertyLooks ? finalBuildings : $1,'],
      ['draw-raw-town-with-looks', /new Buildings\(drawnOrdinaryBuildings,/,
        'new Buildings(hawkesburySite && propertyLooks ? rawDrawnOrdinaryBuildings : drawnOrdinaryBuildings,'],
      ['draw-uncleared-walls', /new Buildings\(drawnOrdinaryBuildings,/, 'new Buildings(rawDrawnOrdinaryBuildings,'],
      ['collide-with-uncleared-walls', /filterGoneBuildings\(drawnOrdinaryBuildings,/, 'filterGoneBuildings(rawDrawnOrdinaryBuildings,'],
    ].map(([name, pattern, replacement]) => {
      const changed = mainSource.replace(pattern, replacement);
      assert.notEqual(changed, mainSource, name + ' matched main.ts');
      return { name, run: () => checkBuildingLists(changed) };
    }),
    {
      name: 'remove-main-site-contact',
      run: () => {
        const from = "  ['buildings', buildingSolids && { resolve: body => buildingSolids.resolveSolids(body) }],";
        assert.ok(mainSource.includes(from), 'anchor present in main.ts');
        runSuite({ mainSource: mainSource.replace(from, '') });
      },
    },
    {
      name: 'noop-resolve-solids',
      run: () => {
        const from = '  resolveSolids(body: Pushable): void {';
        assert.ok(bsSource.includes(from), 'anchor present in building-solids.ts');
        const Ctor = compileMutatedBuildingSolids(bsSource.replace(from, '  resolveSolids(_body: Pushable): void { return;'));
        runSuite({ BuildingSolidsCtor: Ctor });
      },
    },
    {
      name: 'drop-coupled-reach',
      run: () => {
        const from = 'pushOut(body, bucket.solids, true)';
        assert.ok(bsSource.includes(from), 'anchor present in building-solids.ts');
        const Ctor = compileMutatedBuildingSolids(bsSource.replaceAll(', true)', ', false)'));
        runSuite({ BuildingSolidsCtor: Ctor });
      },
    },
    {
      name: 'oversized-footprint-box',
      run: () => {
        const from = 'const half = b.length / 2, halfWidth = b.width / 2;';
        assert.ok(bsSource.includes(from), 'anchor present in building-solids.ts');
        const Ctor = compileMutatedBuildingSolids(bsSource.replace(from, 'const half = b.length / 2 + 3, halfWidth = b.width / 2 + 3;'));
        runSuite({ BuildingSolidsCtor: Ctor });
      },
    },
    {
      name: 'keep-gone-buildings-solid',
      run: () => {
        runSuite({ keepGoneSolid: true });
      },
    },
    {
      name: 'looks0-gates-building-solids',
      run: () => {
        const from = 'const buildingSolids = ERA.modern && (AREA.buildingSolids || smashEligible) && drawnOrdinaryBuildings';
        assert.ok(mainSource.includes(from), 'anchor present in main.ts');
        runSuite({ mainSource: mainSource.replace(from, 'const buildingSolids = ERA.modern && (AREA.buildingSolids || smashEligible) && propertyLooks && drawnOrdinaryBuildings') });
      },
    },
    {
      name: 'looks0-makes-gone-solid',
      run: () => {
        const from = 'const solidGoneIds = goneIds.size || !surveyedBuildings ? goneIds : goneBuildingIds(AREA.id, surveyedBuildings);';
        assert.ok(mainSource.includes(from), 'anchor present in main.ts');
        runSuite({ mainSource: mainSource.replace(from, 'const solidGoneIds = goneIds;') });
      },
    },
    {
      name: 'no-reverse-slope-crawl',
      run: () => {
        const from = 'if (!horse && t < 0 && !input.handbrake && vf < 0.5 && vf > -3 && slopeF < -0.1) {';
        assert.ok(vehicleSource.includes(from), 'anchor present in vehicle.ts');
        const MutVehicle = compileMutatedModule(vehicleSource.replace(from, 'if (false) {'), 'Vehicle');
        runSuite({ VehicleCtor: MutVehicle });
      },
    },
    {
      name: 'enable-other-area',
      run: () => {
        assert.ok(areaSource.includes('buildingSolids: enabled'), 'anchor present in area.ts');
        const widened = AREAS.map((a) => (a.id === 'judique' ? { ...a, buildingSolids: true } : a));
        runSuite({ areas: widened });
      },
    },
    ...(HAS_BAKED ? [{
      name: 'no-road-lane-trim',
      run: () => {
        runSuite({ clearForRoadsFn: (list) => list });
      },
    }] : []),
  ];

  for (const m of mutants) {
    let failed = false;
    try {
      m.run();
    } catch (err) {
      failed = true;
      console.log(`PASS mutant killed [${m.name}]: ${err.message.split('\n')[0]}`);
    }
    assert.ok(failed, `mutant [${m.name}] SURVIVED — check did not fail!`);
  }
  console.log(`PASS building-solids mutations: all ${mutants.length} mutants killed`);
}
