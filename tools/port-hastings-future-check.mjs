// Node check for the proposed Future Port Hastings roundabout & Trunk 4 overpass.
// node tools/run-node-check.mjs tools/port-hastings-future-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { highwayChains } from '../web/src/ambient-traffic.ts';
import {
  FUTURE_PH,
  futureBridgeDeckHeight,
  futureExcludesTree,
  futureFilterBuildings,
  futureGroundHeight,
  futurePortHastingsPlaces,
  futurePortHastingsUrl,
  futureRoadOverrides,
  futureRoadSurface,
  futureSolids,
  futureSwingSignalLamp,
  hwy104HalfWidthAt,
  isFuturePortHastings,
  overpassDeckRawAt,
  rawToWorldY,
} from '../web/src/port-hastings-future-rules.ts';
import { resolveHeightSolid } from '../web/src/stunt-solids.ts';
import { paintSiteSurface } from '../web/src/terrain.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { AreaContacts } from '../web/src/world-contacts.ts';

const root = process.env.MMM_ROOT ?? '.';
const manifestPath = `${root}/data/baked/areas/cansocauseway/manifest.json`;
const hasBakedLand = existsSync(manifestPath);
const manifest = hasBakedLand
  ? JSON.parse(readFileSync(manifestPath, 'utf8'))
  : { village: [623862.811, 5056466.743] };
const village = manifest.village;
const roadsData = hasBakedLand
  ? JSON.parse(readFileSync(`${root}/data/baked/areas/cansocauseway/roads.json`, 'utf8')).roads
  : [
    { id: 34, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: false, pts: [[623711, 5056108], [623726, 5056113], [624294, 5056028]] },
    { id: 35, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: true, pts: [[623625, 5056078], [623711, 5056108]] },
    { id: 38, name: 'Highway 105 Rotary', kind: 2, halfWidth: 3.0, bridge: false, pts: [[624280, 5056081], [624355, 5056051], [624280, 5056081]] },
    { id: 40, name: 'Highway 105', kind: 1, halfWidth: 3.6, bridge: false, pts: [[624635, 5056064], [624673, 5056115], [624715, 5056250]] },
    { id: 42, name: 'Highway 19', kind: 1, halfWidth: 3.6, bridge: false, pts: [[624284, 5056129], [623964, 5056334], [623876, 5056448]] },
    { id: 48, name: 'Highway 4', kind: 1, halfWidth: 3.6, bridge: false, pts: [[624478, 5055938], [624673, 5055846], [624899, 5055795]] },
    { id: 75, name: 'Old Victoria Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[624490, 5055987], [624486, 5056176], [624537, 5056317]] },
  ];
const buildingsData = hasBakedLand
  ? JSON.parse(readFileSync(`${root}/data/baked/areas/cansocauseway/buildings.json`, 'utf8')).buildings
  : [
    { id: 5, x: 624450, y: 5056021 },
    { id: 6, x: 624464, y: 5056074 },
    { id: 13, x: 624344, y: 5056136 },
    { id: 16, x: 624394, y: 5056164 },
    { id: 30, x: 624231, y: 5056038 },
    { id: 73, x: 624260, y: 5056016 },
  ];

const SEA_LEVEL = -0.2;
const FORBIDDEN_JUST_DRIVE = /\b(mail|post|route|shift|carrier|delivery)\b/i;

const TRUCK_SPEC = {
  ...CAR_SPEC,
  halfLength: 3.4,
  envelope: { ...CAR_SPEC.envelope, circles: [-2.4, -0.8, 0.8, 2.4], radius: 1.0, reach: 3.6 },
};

function toWorld(e, n) {
  return [e - village[0], village[1] - n];
}

function makeBody(e, n, y, heading = 0, spec = CAR_SPEC) {
  const [x, z] = toWorld(e, n);
  return { x, z, y, heading, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
}

function verifyAll(mutants = {}) {
  // 1. Opt-in gate preserves present-day default everywhere.
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams()), false, 'present-day default off');
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams('future=1')), true, 'future=1 enables in cansocauseway');
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams('interchange=future')), true, 'interchange=future enables');
  assert.equal(isFuturePortHastings('mabou', true, false, new URLSearchParams('future=1')), false, 'disabled outside cansocauseway');
  assert.equal(isFuturePortHastings('cansocauseway', false, false, new URLSearchParams('future=1')), false, 'disabled in 1884 era');
  assert.equal(isFuturePortHastings('cansocauseway', true, true, new URLSearchParams('future=1')), false, 'disabled in mail mode');

  const onUrl = futurePortHastingsUrl('/cansocauseway', new URLSearchParams('site=just&vehicle=truck&start=port-hastings'), true);
  assert.equal(onUrl, '/cansocauseway?site=just&vehicle=truck&future=1', 'enabling URL keeps vehicle/site and clears transient start');
  const offUrl = futurePortHastingsUrl('/cansocauseway', new URLSearchParams('site=just&future=1&vehicle=truck'), false);
  assert.equal(offUrl, '/cansocauseway?site=just&vehicle=truck', 'disabling URL removes future flag cleanly');

  // 2. Demolished former Visitor Information Centre buildings removed while Port Hastings landmarks stay intact.
  const filteredBlds = mutants.keepVic ? buildingsData : futureFilterBuildings(buildingsData);
  assert.equal(filteredBlds.some(b => b.id === 73 || b.id === 30), false, 'former VIC buildings 73 and 30 removed');
  for (const keepId of [13, 16, 6, 5]) {
    assert.equal(filteredBlds.some(b => b.id === keepId), true, `Port Hastings landmark building ${keepId} preserved`);
  }

  // 3. Road overrides remove old rotary, keep Canso Canal swing bridge, and add all new Future interchange roads.
  const overriddenRoads = futureRoadOverrides(roadsData);
  assert.equal(overriddenRoads.some(r => r.id === 38), false, 'old Highway 105 Rotary removed');
  assert.equal(overriddenRoads.some(r => r.id === 35 && r.bridge), true, 'Canso Canal swing bridge span preserved');
  assert.equal(overriddenRoads.some(r => r.id === 950001 && r.name === 'Port Hastings Roundabout'), true, 'new roundabout added');
  assert.equal(overriddenRoads.some(r => r.id === 950005 && r.name === 'Highway 105'), true, 'new Hwy 105 overpass road added');
  assert.equal(overriddenRoads.some(r => r.id === 950006 && r.name === 'Highway 4'), true, 'new Trunk 4 underpass + bypass added');

  // 3b. AmbientTraffic road chain over the Canso Canal swing bridge continues smoothly east on Hwy 104 (950002)
  // so traffic stops >450 m past the swing bridge instead of stopping on/beside the canal barrier.
  const trafficWorldRoads = overriddenRoads
    .filter(r => r.id < 950000 || r.id === 950002)
    .map(r => ({ ...r, pts: r.pts.map(([e, n]) => toWorld(e, n)) }));
  const chains = highwayChains(trafficWorldRoads);
  const swingChain = chains.find(c => [...c.pieces].some(p => p.id === 35));
  assert.ok(swingChain, 'Canso Canal swing bridge belongs to an ambient traffic highway chain');
  assert.equal([...swingChain.pieces].some(p => p.id === 950002), true, 'Hwy 104 storage (950002) chains onto swing bridge');
  const maxEastWorld = Math.max(...swingChain.pts.map(p => p[0]));
  const swingEastWorld = 623711 - village[0];
  assert.ok(maxEastWorld - swingEastWorld > 450, `swing-bridge traffic chain extends >450 m east (got ${(maxEastWorld - swingEastWorld).toFixed(1)} m)`);

  // 4. Expanded 2-lane westbound Highway 104 storage width taper.
  assert.ok(hwy104HalfWidthAt(0) <= 3.7, 'standard width at swing bridge join');
  assert.ok(hwy104HalfWidthAt(0.5) >= 6.0, 'expanded 2-lane WB + 1 EB width (12+ m total) across storage zone');

  // 5. Overpass bridge vs Trunk 4 underpass elevation, clearance, and contact separation at EXAG=1.0 and EXAG=1.5.
  const ov = FUTURE_PH.overpass;
  for (const exag of [1.0, 1.5]) {
    const [cx, cz] = toWorld(ov.centerE, ov.centerN);
    const deckMidY = rawToWorldY(overpassDeckRawAt(0), exag, SEA_LEVEL);
    const underRaw = futureGroundHeight(cx, cz, 21.0, village);
    const underWorldY = rawToWorldY(underRaw, exag, SEA_LEVEL);
    const headroom = deckMidY - ov.girderDepth - underWorldY;
    assert.ok(headroom >= 5.0, `bridge headroom >= 5.0 m at exag=${exag} (got ${headroom.toFixed(2)} m)`);

    // Car on the bridge deck receives exact deck height.
    const onDeck = futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, deckMidY);
    assert.ok(onDeck !== null && Math.abs(onDeck - deckMidY) < 1e-6, `vehicle on bridge receives deck height at exag=${exag}`);

    // Car underneath on Trunk 4 NEVER snaps up to the bridge deck.
    const underHit = mutants.snapUnderpass
      ? deckMidY
      : futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, underWorldY);
    assert.equal(underHit, null, `vehicle under bridge on Trunk 4 stays below deck at exag=${exag}`);

    // Unreferenced height query returns null (land height).
    assert.equal(futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, undefined), null, 'unreferenced deck query returns null');

    // Approach embankments meet bridge abutments smoothly (step < 0.15 m raw).
    for (const [label, pt] of [['west', ov.westAbut], ['east', ov.eastAbut]]) {
      const [ax, az] = toWorld(pt[0], pt[1]);
      const embRaw = futureGroundHeight(ax, az, 21.5, village);
      assert.ok(Math.abs(embRaw - ov.deckRawAbut) < 0.15, `${label} embankment matches abutment elevation (${embRaw.toFixed(2)} vs ${ov.deckRawAbut})`);
    }
  }

  // 6. Height-aware collision solids: parapets hold bridge cars without blocking Trunk 4 underneath; abutments guard portal.
  const exag = 1.5;
  const solids = futureSolids(village, exag, SEA_LEVEL, (x, z) => rawToWorldY(futureGroundHeight(x, z, 21.0, village), exag, SEA_LEVEL));
  const deckY = rawToWorldY(overpassDeckRawAt(0), exag, SEA_LEVEL);
  const underY = rawToWorldY(ov.underpassRaw, exag, SEA_LEVEL);

  // Car driving straight down the center of Trunk 4 under the bridge hits NOTHING (clear portal & clear overhead).
  const underCar = makeBody(ov.centerE, ov.centerN, underY, (346 * Math.PI) / 180);
  const ux0 = underCar.x, uz0 = underCar.z;
  for (const s of solids) resolveHeightSolid(underCar, s);
  assert.equal(Math.hypot(underCar.x - ux0, underCar.z - uz0), 0, 'car on Trunk 4 passes cleanly underneath bridge');

  // Car drifting sideways onto the north bridge parapet at deck height IS stopped by parapet.
  const bridgeCar = makeBody(ov.centerE + 1.5, ov.centerN + 6.9, deckY, (103 * Math.PI) / 180);
  const bx0 = bridgeCar.x, bz0 = bridgeCar.z;
  if (!mutants.dropParapets) for (const s of solids) resolveHeightSolid(bridgeCar, s);
  assert.ok(Math.hypot(bridgeCar.x - bx0, bridgeCar.z - bz0) > 0.05, 'bridge concrete parapet blocks car at deck height');

  // Same (E, N) position directly beneath the parapet at Trunk 4 underpass height passes cleanly (no ghost wall below!).
  const belowParapetCar = makeBody(ov.centerE + 1.5, ov.centerN + 6.9, underY, (346 * Math.PI) / 180);
  const px0 = belowParapetCar.x, pz0 = belowParapetCar.z;
  for (const s of solids) resolveHeightSolid(belowParapetCar, s);
  assert.equal(Math.hypot(belowParapetCar.x - px0, belowParapetCar.z - pz0), 0, 'parapet does not block Trunk 4 below');

  // Pitching heavy truck (halfLength=3.4 m) on top of bridge deck 3.4 m upstream of west abutment center (u=-20.3 m)
  // must NOT snag the abutment solid beneath the soffit (catches deckAbutY - 0.5 vs deckAbutY - 1.2).
  const deB = ov.eastAbut[0] - ov.westAbut[0], dnB = ov.eastAbut[1] - ov.westAbut[1];
  const uEB = deB / ov.length, uNB = dnB / ov.length;
  const bridgeBearing = Math.atan2(uEB, uNB);
  const deckAbutY = rawToWorldY(ov.deckRawAbut, exag, SEA_LEVEL);
  const testSolids = mutants.abutmentTop
    ? solids.map(s => (s.underDeck ? { ...s, top: deckAbutY - 0.5 } : s))
    : solids;
  const uTruck = -(ov.portalHalfSpan + 2.4 + TRUCK_SPEC.halfLength); // -20.3 m
  const pitchTruck = makeBody(
    ov.centerE + uEB * uTruck,
    ov.centerN + uNB * uTruck,
    rawToWorldY(overpassDeckRawAt(uTruck), exag, SEA_LEVEL),
    bridgeBearing,
    TRUCK_SPEC,
  );
  pitchTruck.pitch = -0.22; // ~12.6 deg nose-down under hard braking (tan(-0.22)*3.4 = -0.76 m)
  const tx0 = pitchTruck.x, tz0 = pitchTruck.z;
  for (const s of testSolids) resolveHeightSolid(pitchTruck, s);
  assert.equal(Math.hypot(pitchTruck.x - tx0, pitchTruck.z - tz0), 0, 'nose-down pitching truck on bridge deck clears abutment below soffit');

  // Pitch-less ContactBody (AreaContacts.allows / respawn / Horse) must keep vertical height separation intact
  // instead of turning Math.tan(undefined) into NaN and bypassing the height gate.
  const probe = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec: CAR_SPEC };
  const contacts = new AreaContacts();
  contacts.add(mutants.pitchlessBypass
    ? {
      resolve: (b) => { for (const s of solids) resolveHeightSolid(b, s); },
    }
    : {
      revision: () => 1,
      resolve: (b) => { b.pitch ??= 0; b.roll ??= 0; for (const s of solids) resolveHeightSolid(b, s); },
      allows: (b) => {
        probe.y = b.y; probe.heading = b.heading; probe.spec = b.spec;
        probe.pitch = probe.roll = probe.vx = probe.vz = probe.speed = 0;
        for (const s of solids) {
          probe.x = b.x; probe.z = b.z;
          if (resolveHeightSolid(probe, s)) return false;
        }
        return true;
      },
    });
  const [waX, waZ] = toWorld(ov.centerE - uEB * (ov.portalHalfSpan + 2.4), ov.centerN - uNB * (ov.portalHalfSpan + 2.4));
  assert.equal(contacts.allows({ x: waX, z: waZ, y: deckAbutY, heading: bridgeBearing, spec: CAR_SPEC }), true, 'AreaContacts.allows permits car on deck directly over west abutment');
  const [bpX, bpZ] = toWorld(ov.centerE + 1.5, ov.centerN + 6.9);
  assert.equal(contacts.allows({ x: bpX, z: bpZ, y: underY, heading: (346 * Math.PI) / 180, spec: CAR_SPEC }), true, 'AreaContacts.allows permits car on Trunk 4 directly beneath north parapet');
  assert.equal(contacts.allows({ x: bpX, z: bpZ, y: deckY, heading: bridgeBearing, spec: CAR_SPEC }), false, 'AreaContacts.allows still blocks car inside north parapet at deck height');

  // Car hitting the concrete bypass Jersey median IS pushed back.
  const medMid = FUTURE_PH.bypassMedian[Math.floor(FUTURE_PH.bypassMedian.length / 2)];
  const [mx, mz] = toWorld(medMid[0], medMid[1]);
  const medY = rawToWorldY(futureGroundHeight(mx, mz, 21.5, village), exag, SEA_LEVEL);
  const medCar = makeBody(medMid[0], medMid[1], medY, 0);
  const mx0 = medCar.x, mz0 = medCar.z;
  if (!mutants.dropMedian) for (const s of solids) resolveHeightSolid(medCar, s);
  assert.ok(Math.hypot(medCar.x - mx0, medCar.z - mz0) > 0.1, 'concrete bypass median blocks crossing vehicle');

  // 7. Swing-bridge traffic signals synchronize with Canso Canal swing cycle.
  assert.equal(futureSwingSignalLamp(0), 'green', 'signal green when swing bridge open');
  assert.equal(futureSwingSignalLamp(10), 'amber', 'signal amber during pre-closure warning');
  assert.equal(mutants.alwaysGreen ? 'green' : futureSwingSignalLamp(25), 'red', 'signal red during vessel transit');
  assert.equal(futureSwingSignalLamp(70), 'green', 'signal returns green after reopening');

  // 8. Surface replacement erases obsolete rotary asphalt back to grass and overwrites overlapping surfaces cleanly.
  const [oldRx, oldRz] = toWorld(624335, 5056050); // inside old rotary, clear of new roads
  const eraseSurf = futureRoadSurface(oldRx, oldRz, village);
  assert.ok(eraseSurf && eraseSurf.kind === 0 && eraseSurf.replaceRoad === true, 'old rotary erased to grass with replaceRoad');
  const bakedRoadSample = new Uint8ClampedArray([128, 72, 1, 0]);
  paintSiteSurface(bakedRoadSample, 0, eraseSurf, 128, 0.1, 0.05);
  assert.equal(bakedRoadSample[2], 0, 'paintSiteSurface(replaceRoad, kind=0) clears baked road to grass');

  const [rbX, rbZ] = toWorld(FUTURE_PH.roundabout.e + FUTURE_PH.roundabout.radius, FUTURE_PH.roundabout.n);
  const rbSurf = futureRoadSurface(rbX, rbZ, village);
  assert.ok(rbSurf && rbSurf.kind === 1 && rbSurf.replaceRoad === true, 'roundabout circulating ring painted as highway asphalt');

  const [apronX, apronZ] = toWorld(FUTURE_PH.roundabout.e + 21.0, FUTURE_PH.roundabout.n);
  const apronSurf = futureRoadSurface(apronX, apronZ, village);
  assert.ok(apronSurf && apronSurf.kind === 9 && apronSurf.replaceRoad === true, 'roundabout truck apron painted as concrete');
  const overlapSample = new Uint8ClampedArray([128, 72, 1, 0]);
  paintSiteSurface(overlapSample, 0, apronSurf, 128, 0.1, 0.05);
  assert.equal(overlapSample[2], 9, 'paintSiteSurface(replaceRoad) overwrites old baked highway with concrete apron');

  const [t4X, t4Z] = toWorld(ov.centerE, ov.centerN);
  const t4Surf = futureRoadSurface(t4X, t4Z, village);
  assert.ok(t4Surf && t4Surf.kind === 1 && t4Surf.replaceRoad === true, 'Trunk 4 underpass painted as asphalt underneath bridge');

  const [vicX, vicZ] = toWorld(FUTURE_PH.vicSite.centerE, FUTURE_PH.vicSite.centerN);
  const vicSurf = futureRoadSurface(vicX, vicZ, village);
  assert.ok(vicSurf && vicSurf.kind === 8 && vicSurf.replaceRoad === true, 'demolished VIC footprint graded as packed earth/gravel');
  assert.equal(futureExcludesTree(FUTURE_PH.roundabout.e, FUTURE_PH.roundabout.n), true, 'trees excluded on roundabout');

  // 9. Just Drive privacy & forbidden-word compliance across all signs and Places entries.
  const places = futurePortHastingsPlaces();
  assert.ok(places.length >= 5, 'dedicated Future Port Hastings places provided');
  for (const p of places) {
    assert.doesNotMatch(p.name, FORBIDDEN_JUST_DRIVE, `place name clean: ${p.name}`);
    assert.doesNotMatch(p.note, FORBIDDEN_JUST_DRIVE, `place note clean: ${p.note}`);
    assert.ok(p.sources.length > 0, `place has public source: ${p.id}`);
  }
  for (const s of FUTURE_PH.signs) {
    const joined = s.lines.join(' ');
    assert.doesNotMatch(joined, FORBIDDEN_JUST_DRIVE, `sign text clean for Just Drive: ${joined}`);
  }
}

verifyAll();
console.log('PASS port-hastings-future base checks');

if (process.argv.includes('--mutations')) {
  for (const name of ['keepVic', 'snapUnderpass', 'dropParapets', 'abutmentTop', 'pitchlessBypass', 'dropMedian', 'alwaysGreen']) {
    let caught = false;
    try {
      verifyAll({ [name]: true });
    } catch {
      caught = true;
    }
    assert.ok(caught, `mutant ${name} must fail`);
    console.log(`PASS mutant rejected: ${name}`);
  }
}
