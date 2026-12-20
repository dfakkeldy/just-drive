// Node check for the proposed Future Port Hastings roundabout & Trunk 4 overpass.
// node tools/run-node-check.mjs tools/port-hastings-future-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { highwayChains } from '../web/src/ambient-traffic.ts';
import { buildCrossingUrl, crossingsForArea } from '../web/src/area-crossings-rules.ts';
import { CausewayFixtures } from '../web/src/causeway-fixtures.ts';
import { CausewaySite } from '../web/src/causeway-riprap.ts';
import { RAIL, railPoint, roadLength } from '../web/src/guardrail-rules.ts';
import { applyObservedGuardrails } from '../web/src/observed-guardrails.ts';
import {
  FUTURE_PH,
  SHOW_FUTURE_PORT_HASTINGS_LINKS,
  futureBridgeDeckHeight,
  futureExcludesTree,
  futureFilterBuildings,
  futureGroundHeight,
  futurePortHastingsPlaces,
  futurePortHastingsUrl,
  futureRoadOverrides,
  futureRoadSurface,
  futureSwingSignalLamp,
  hwy104HalfWidthAt,
  isFuturePortHastings,
  offsetPolyline,
  overpassDeckRawAt,
  rawToWorldY,
  showFuturePortHastingsControls,
} from '../web/src/port-hastings-future-rules.ts';
import { PortHastingsFuture } from '../web/src/port-hastings-future.ts';
import { resolveHeightSolid } from '../web/src/stunt-solids.ts';
import { paintSiteSurface } from '../web/src/terrain.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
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
    { id: 34, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: false, pts: [[623711, 5056108], [623726.5, 5056113.2], [624294, 5056028]] },
    { id: 35, name: 'Highway 104', kind: 1, halfWidth: 3.6, bridge: true, pts: [[623625, 5056078], [623711, 5056108]] },
    { id: 38, name: 'Highway 105 Rotary', kind: 2, halfWidth: 3.0, bridge: false, pts: [[624280, 5056081], [624355, 5056051], [624280, 5056081]] },
    { id: 40, name: 'Highway 105', kind: 1, halfWidth: 3.6, bridge: false, pts: [[624635, 5056064], [624645.35, 5056075.88], [624673.3, 5056114.8], [624715, 5056250]] },
    {
      id: 42,
      name: 'Highway 19',
      kind: 1,
      halfWidth: 3.6,
      bridge: false,
      pts: [[624284, 5056129], [624078.2, 5056207.98], [624054.91, 5056223.44], [624024.98, 5056249.88], [623964.5, 5056334.0], [623876, 5056448]],
    },
    { id: 48, name: 'Highway 4', kind: 1, halfWidth: 3.6, bridge: false, pts: [[624478, 5055938], [624673.2, 5055845.6], [624899, 5055795]] },
    { id: 75, name: 'Old Victoria Road', kind: 2, halfWidth: 3.0, bridge: false, pts: [[624490, 5055987], [624485.6, 5056175.9], [624537, 5056317]] },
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
const mainSrcBase = readFileSync(`${root}/web/src/main.ts`, 'utf8');
const crossingRulesSrc = readFileSync(`${root}/web/src/area-crossings-rules.ts`, 'utf8');

const SEA_LEVEL = -0.2;
const FORBIDDEN_JUST_DRIVE = /\b(mail|post|route|shift|carrier|delivery)\b/i;

function toWorld(e, n) {
  return [e - village[0], village[1] - n];
}

function makeBody(e, n, y, heading = 0, spec = CAR_SPEC) {
  const [x, z] = toWorld(e, n);
  return { x, z, y, heading, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
}

function distToPoly(e, n, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [e0, n0] = pts[i], [e1, n1] = pts[i + 1];
    const de = e1 - e0, dn = n1 - n0, l2 = de * de + dn * dn;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((e - e0) * de + (n - n0) * dn) / l2)) : 0;
    const d = Math.hypot(e - (e0 + de * t), n - (n0 + dn * t));
    if (d < best) best = d;
  }
  return best;
}

/** Build a real PortHastingsFuture instance in Node using a lightweight 2D canvas mock for SignAtlas. */
function buildRealFutureInstance(exag, low = false) {
  const prevDoc = globalThis.document;
  const noop = () => {};
  const mockCtx = {
    fillStyle: '', strokeStyle: '', lineCap: '', lineJoin: '', lineWidth: 1, filter: 'none', globalAlpha: 1,
    font: '', textAlign: '', textBaseline: '', globalCompositeOperation: 'source-over',
    fillRect: noop, clearRect: noop, save: noop, restore: noop, beginPath: noop, closePath: noop,
    moveTo: noop, lineTo: noop, quadraticCurveTo: noop, rect: noop, clip: noop, translate: noop, scale: noop,
    rotate: noop, setTransform: noop, fill: noop, stroke: noop, strokeRect: noop,
    fillText: noop, measureText: (s) => ({ width: String(s).length * 10 }),
    getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: noop,
  };
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => mockCtx }),
  };
  try {
    let rev = 1;
    const mockTerrain = {
      get dataRevision() { return rev; },
      heightAt: (x, z) => rawToWorldY(futureGroundHeight(x, z, 21.0, village), exag, SEA_LEVEL),
      levelAt: () => 8,
    };
    const inst = new PortHastingsFuture(village, mockTerrain, exag, SEA_LEVEL, low);
    return {
      inst,
      bumpTerrain: () => { rev++; },
    };
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

/**
 * Extract and execute the real siteContacts -> fleetContacts / soloContacts registration block from web/src/main.ts
 * against a real PortHastingsFuture instance so any disconnection (removing from siteContacts, fleetContacts.add, or
 * soloContacts.add) fails directly at runtime in Node.
 */
function runMainContactRegistration(mainSrc, futureInterchange) {
  const startMarker = 'const fleetContacts = new AreaContacts();';
  const endMarker = 'if (parkContacts) soloContacts.add(parkContacts);';
  const i0 = mainSrc.indexOf(startMarker);
  const i1 = mainSrc.indexOf(endMarker);
  assert.ok(i0 >= 0 && i1 > i0, 'main.ts contains fleetContacts / siteContacts / soloContacts registration block');
  const tsBlock = mainSrc.slice(i0, i1 + endMarker.length);
  const jsBlock = stripTypeScriptTypes(tsBlock, { mode: 'strip' }) + '\nreturn { fleetContacts, soloContacts };';
  const fn = new Function(
    'AreaContacts', 'stuntPark', 'quarry', 'yard', 'history', 'places', 'placeContact', 'lotProps',
    'tallKey', 'tall', 'waterfrontParkSite', 'postOffice', 'creignishHall', 'futureInterchange',
    'novemberBuildings', 'buildingSolids', 'cemeteries', 'waterTowers', 'causewayFixtures', 'troyTrailhead',
    jsBlock,
  );
  return fn(
    AreaContacts, null, null, null, null, {}, () => null, null,
    null, null, null, null, null, futureInterchange,
    null, null, null, null, null, null,
  );
}

/** Restore the pre-fix unbroken bypass median crossing the east connector and loop ramp (for mutation testing). */
function unbrokenMedianSolids(exag) {
  const oldPts = offsetPolyline([
    [624382.0, 5056058.0],
    [624366.3, 5056076.3],
    [624350.7, 5056094.6],
  ], 4.5);
  const out = [];
  for (let i = 1; i < oldPts.length; i++) {
    const [e0, n0] = oldPts[i - 1], [e1, n1] = oldPts[i];
    const de = e1 - e0, dn = n1 - n0, len = Math.hypot(de, dn);
    const me = e0 + de * 0.5, mn = n0 + dn * 0.5;
    const [x, z] = toWorld(me, mn);
    const gy = rawToWorldY(futureGroundHeight(x, z, 21.5, village), exag, SEA_LEVEL);
    const heading = Math.atan2(de, dn);
    out.push({
      x,
      z,
      half: len * 0.5 + 0.15,
      halfWidth: 0.36,
      heading,
      bottom: gy - 0.5,
      top: gy + 0.92,
      underDeck: false,
      ax: Math.sin(heading),
      az: -Math.cos(heading),
    });
  }
  return out;
}

function verifyAll(mutants = {}) {
  // 1. Opt-in gate preserves present-day default everywhere, URL toggle preserves saved room params,
  //    and entry links are hidden on present-day rotary behind one named constant.
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams()), false, 'present-day default off');
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams('future=1')), true, 'future=1 enables in cansocauseway');
  assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams('interchange=future')), true, 'interchange=future enables');
  for (const q of ['future=true', 'future=roundabout', 'future=port-hastings', 'future=0', 'interchange=1']) {
    assert.equal(isFuturePortHastings('cansocauseway', true, false, new URLSearchParams(q)), false, `${q} stays on the present-day layout`);
  }
  assert.equal(isFuturePortHastings('mabou', true, false, new URLSearchParams('future=1')), false, 'disabled outside cansocauseway');
  assert.equal(isFuturePortHastings('cansocauseway', false, false, new URLSearchParams('future=1')), false, 'disabled in 1884 era');
  assert.equal(isFuturePortHastings('cansocauseway', true, true, new URLSearchParams('future=1')), false, 'disabled in mail mode');

  const showLinksFlag = mutants.showLinksDefault ? true : SHOW_FUTURE_PORT_HASTINGS_LINKS;
  assert.equal(showLinksFlag, false, 'SHOW_FUTURE_PORT_HASTINGS_LINKS is false while entry links are hidden');
  // Test both values of the named constant:
  assert.equal(showFuturePortHastingsControls('cansocauseway', true, false, false, showLinksFlag), false, 'entry links hidden on present-day rotary when flag is false');
  assert.equal(showFuturePortHastingsControls('cansocauseway', true, false, true, false), true, 'ways back shown when future layout is active even when flag is false');
  assert.equal(showFuturePortHastingsControls('cansocauseway', true, false, false, true), true, 'entry links shown on present-day rotary when flag is flipped to true');
  assert.equal(showFuturePortHastingsControls('cansocauseway', true, false, true, true), true, 'ways back shown when future layout is active and flag is true');
  for (const flag of [false, true]) {
    assert.equal(showFuturePortHastingsControls('mabou', true, false, false, flag), false, `controls hidden outside cansocauseway (flag=${flag})`);
    assert.equal(showFuturePortHastingsControls('cansocauseway', false, false, true, flag), false, `controls hidden in 1884 era (flag=${flag})`);
    assert.equal(showFuturePortHastingsControls('cansocauseway', true, true, true, flag), false, `controls hidden in mail mode (flag=${flag})`);
  }

  const onUrl = futurePortHastingsUrl('/cansocauseway', new URLSearchParams('site=just&vehicle=truck&room=abcd&start=port-hastings'), true);
  assert.equal(onUrl, '/cansocauseway?site=just&vehicle=truck&room=abcd&future=1', 'enabling URL keeps vehicle/site/room and clears transient start');
  const offUrl = futurePortHastingsUrl('/cansocauseway', new URLSearchParams('site=just&future=1&vehicle=truck&room=abcd'), false);
  assert.equal(offUrl, '/cansocauseway?site=just&vehicle=truck&room=abcd', 'disabling URL removes future flag and preserves room cleanly');

  // 1b. Driving over an area boundary strips future and interchange (same as area picker).
  const cansoCrossings = crossingsForArea('cansocauseway');
  assert.ok(cansoCrossings.length > 0, 'cansocauseway has area crossings');
  const crossingHref = buildCrossingUrl(
    { brand: 'just', area: 'cansocauseway' },
    cansoCrossings[0],
    '/cansocauseway',
    new URLSearchParams('vehicle=truck&future=1&interchange=future'),
    { vehicleId: 'truck' },
  );
  const crossingUrl = new URL(crossingHref, 'https://justdrive.fakkeldy.ca');
  if (mutants.keepFutureCrossing) crossingUrl.searchParams.set('future', '1');
  assert.equal(crossingUrl.searchParams.get('future'), null, 'area crossing strips future=1');
  assert.equal(crossingUrl.searchParams.get('interchange'), null, 'area crossing strips interchange');
  assert.match(crossingRulesSrc, /STRIP_ON_CROSSING[\s\S]*?'future'[\s\S]*?'interchange'/, 'STRIP_ON_CROSSING includes future and interchange');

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

  // 3b. Present-day ambient traffic stays untouched on baked roads (swing-bridge chain still extends >450 m east).
  //     In Future Port Hastings, ambient traffic is turned off cleanly in main.ts (verified in section 10).
  const presentWorldRoads = roadsData.map(r => ({ ...r, pts: r.pts.map(([e, n]) => toWorld(e, n)) }));
  const presentChains = highwayChains(presentWorldRoads);
  const presentSwingChain = presentChains.find(c => [...c.pieces].some(p => p.id === 35));
  assert.ok(presentSwingChain, 'present-day Canso Canal swing bridge belongs to an ambient traffic highway chain');
  const maxEastWorld = Math.max(...presentSwingChain.pts.map(p => p[0]));
  const swingEastWorld = 623711 - village[0];
  assert.ok(maxEastWorld - swingEastWorld > 450, `present-day swing-bridge chain extends >450 m east (got ${(maxEastWorld - swingEastWorld).toFixed(1)} m)`);

  // 4. Expanded 2-lane westbound Highway 104 storage width taper & observed timber guardrail clearance.
  assert.ok(hwy104HalfWidthAt(0) <= 3.7, 'standard width at swing bridge join');
  assert.ok(hwy104HalfWidthAt(0.5) >= 6.0, 'expanded 2-lane WB + 1 EB width (12+ m total) across storage zone');
  const withGuardrails = applyObservedGuardrails(overriddenRoads, true);
  const h104WithG = withGuardrails.find(r => r.id === 950002);
  const h104World = { ...h104WithG, pts: h104WithG.pts.map(([e, n]) => toWorld(e, n)) };
  const h104Len = roadLength(h104World);
  const timberRuns = mutants.emptyTimberRuns ? [] : (h104WithG.guardrailRuns ?? []);
  assert.ok(timberRuns.length >= 5, `expected at least 5 observed timber guardrail runs on widened Hwy 104 (got ${timberRuns.length})`);
  for (const run of timberRuns) {
    for (let s = run.start; s <= run.end; s += 2) {
      const p = railPoint(h104World, s, run.side * (h104World.halfWidth + RAIL.shoulder));
      const e = p.x + village[0], n = village[1] - p.z;
      const paintedHw = hwy104HalfWidthAt(s / h104Len);
      assert.ok(h104World.halfWidth + RAIL.shoulder >= paintedHw + 1.0, `Hwy 104 guardrail clears painted lane at s=${s.toFixed(1)}`);
      for (const other of FUTURE_PH.roads) {
        if (other.id === 950002) continue;
        const d = distToPoly(e, n, other.pts);
        assert.ok(d > other.halfWidth + 1.0, `Hwy 104 guardrail clears ${other.name} at (${e.toFixed(1)}, ${n.toFixed(1)}) (d=${d.toFixed(2)})`);
      }
    }
  }

  // 4b. CausewayFixtures east-approach steel guardrails and streetlights clear widened Hwy 104 lanes when futurePortHastings is active.
  if (hasBakedLand) {
    const cwSite = CausewaySite.forArea('cansocauseway', roadsData, village, manifest.roads?.encoding);
    assert.ok(cwSite, 'CausewaySite builds on baked cansocauseway');
    const mockCwTerrain = { low: false, heightAt: () => 15.0, uniforms: {} };
    const cwFixtures = new CausewayFixtures(cwSite, mockCwTerrain, false, false, !mutants.narrowEastFixtures);
    const h104Spec = FUTURE_PH.roads.find(r => r.id === 950002);
    for (let i = 0; i < h104Spec.pts.length - 1; i++) {
      const [e0, n0] = h104Spec.pts[i], [e1, n1] = h104Spec.pts[i + 1];
      const de = e1 - e0, dn = n1 - n0, len = Math.hypot(de, dn) || 1;
      const rE = dn / len, rN = -de / len;
      const heading = Math.atan2(de, dn);
      const frac = i / Math.max(1, h104Spec.pts.length - 1);
      const hw = hwy104HalfWidthAt(frac);
      const latMax = Math.max(0, hw - TRUCK_SPEC.halfWidth - 0.15);
      for (const lat of [-latMax, 0, latMax]) {
        const e = (e0 + e1) * 0.5 + rE * lat;
        const n = (n0 + n1) * 0.5 + rN * lat;
        const [x, z] = toWorld(e, n);
        const body = { x, z, vx: 0, vz: 0, speed: 0, heading, spec: TRUCK_SPEC };
        cwFixtures.resolveSolids(body);
        const push = Math.hypot(body.x - x, body.z - z);
        assert.equal(push, 0, `CausewayFixtures solid pushed truck ${push.toFixed(3)} m on widened Hwy 104 at (${e.toFixed(1)}, ${n.toFixed(1)}) lat=${lat.toFixed(2)}`);
      }
    }
  }

  // 5. Overpass bridge vs Trunk 4 underpass elevation, clearance, and contact separation at EXAG=1.0 and EXAG=1.5.
  const ov = FUTURE_PH.overpass;
  for (const exag of [1.0, 1.5]) {
    const [cx, cz] = toWorld(ov.centerE, ov.centerN);
    const deckMidY = rawToWorldY(overpassDeckRawAt(0), exag, SEA_LEVEL);
    const underRaw = futureGroundHeight(cx, cz, 21.0, village);
    const underWorldY = rawToWorldY(underRaw, exag, SEA_LEVEL);
    const headroom = deckMidY - ov.girderDepth - underWorldY;
    assert.ok(headroom >= 5.0, `bridge headroom >= 5.0 m at exag=${exag} (got ${headroom.toFixed(2)} m)`);

    const onDeck = futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, deckMidY);
    assert.ok(onDeck !== null && Math.abs(onDeck - deckMidY) < 1e-6, `vehicle on bridge receives deck height at exag=${exag}`);

    const underHit = mutants.snapUnderpass
      ? deckMidY
      : futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, underWorldY);
    assert.equal(underHit, null, `vehicle under bridge on Trunk 4 stays below deck at exag=${exag}`);
    assert.equal(futureBridgeDeckHeight(cx, cz, village, exag, SEA_LEVEL, undefined), null, 'unreferenced deck query returns null');

    for (const [label, pt] of [['west', ov.westAbut], ['east', ov.eastAbut]]) {
      const [ax, az] = toWorld(pt[0], pt[1]);
      const embRaw = futureGroundHeight(ax, az, 21.5, village);
      assert.ok(Math.abs(embRaw - ov.deckRawAbut) < 0.15, `${label} embankment matches abutment elevation (${embRaw.toFixed(2)} vs ${ov.deckRawAbut})`);
    }
  }

  // 6. Real PortHastingsFuture instance (both desktop & phone LOW) + real main.ts contact registration + ALL-road vehicle clearance.
  const exag = 1.5;
  const { inst: realFuture } = buildRealFutureInstance(exag, false);
  const { inst: realFutureLow } = buildRealFutureInstance(exag, true);
  assert.ok(realFuture.group.children.length >= 4, 'real PortHastingsFuture builds civil, markings, signs, and signal lamps');
  assert.ok(realFutureLow.group.children.length >= 4, 'real PortHastingsFuture LOW builds all meshes');
  assert.ok(realFuture.solids.length > 0, 'real PortHastingsFuture builds height-aware solids');

  const solids = mutants.unbrokenMedian
    ? [...realFuture.solids, ...unbrokenMedianSolids(exag)]
    : realFuture.solids;
  const deckY = rawToWorldY(overpassDeckRawAt(0), exag, SEA_LEVEL);
  const underY = rawToWorldY(ov.underpassRaw, exag, SEA_LEVEL);

  // 6a. Drive BOTH car-width (CAR_SPEC) and truck-width (TRUCK_SPEC) bodies along the centreline of EVERY drivable
  // proposed road at its own height against ALL solids of the feature; fail on ANY push!
  const deB = ov.eastAbut[0] - ov.westAbut[0], dnB = ov.eastAbut[1] - ov.westAbut[1];
  const uEB = deB / ov.length, uNB = dnB / ov.length;
  const bridgeBearing = Math.atan2(uEB, uNB);
  const deckAbutY = rawToWorldY(ov.deckRawAbut, exag, SEA_LEVEL);

  for (const road of FUTURE_PH.roads) {
    for (let i = 0; i < road.pts.length - 1; i++) {
      const [e0, n0] = road.pts[i], [e1, n1] = road.pts[i + 1];
      const len = Math.hypot(e1 - e0, n1 - n0);
      const steps = Math.max(1, Math.ceil(len / 1.0));
      const heading = Math.atan2(e1 - e0, n1 - n0);
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const e = e0 + (e1 - e0) * f;
        const n = n0 + (n1 - n0) * f;
        const [x, z] = toWorld(e, n);
        let y = rawToWorldY(futureGroundHeight(x, z, 21.0, village), exag, SEA_LEVEL);
        if (road.elevatedSpan) {
          const deckH = futureBridgeDeckHeight(x, z, village, exag, SEA_LEVEL, deckY);
          if (deckH !== null) y = deckH;
        }
        for (const [label, spec] of [['car', CAR_SPEC], ['truck', TRUCK_SPEC]]) {
          const body = { x, z, y, heading, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
          for (const sol of solids) resolveHeightSolid(body, sol);
          const push = Math.hypot(body.x - x, body.z - z);
          assert.equal(
            push,
            0,
            `${label} pushed ${push.toFixed(3)} m on road ${road.id} (${road.name}) at E ${e.toFixed(2)} N ${n.toFixed(2)} y=${y.toFixed(2)}`,
          );
        }
      }
    }
  }

  // A truck or car whose side touches the edge of the asphalt, on either side of any proposed road, must clear the median.
  const edgeHits = [];
  const medianSolids = solids.filter(s => FUTURE_PH.bypassMedian.some(([e, n]) => { const [x, z] = toWorld(e, n); return Math.hypot(s.x - x, s.z - z) < 3; }));
  assert.ok(medianSolids.length >= 20, 'median solids found');
  for (const road of FUTURE_PH.roads) for (let i = 0; i < road.pts.length - 1; i++) {
    const [e0, n0] = road.pts[i], [e1, n1] = road.pts[i + 1];
    const len = Math.hypot(e1 - e0, n1 - n0), steps = Math.max(1, Math.ceil(len / 0.5)), heading = Math.atan2(e1 - e0, n1 - n0);
    for (let s = 0; s <= steps; s++) for (const [label, spec] of [['car', CAR_SPEC], ['truck', TRUCK_SPEC]]) for (const side of [-1, 1]) {
      const f = s / steps, off = side * (road.halfWidth - spec.envelope.radius);
      const [x, z] = toWorld(e0 + (e1 - e0) * f + (n1 - n0) / len * off, n0 + (n1 - n0) * f - (e1 - e0) / len * off);
      const body = { x, z, y: rawToWorldY(futureGroundHeight(x, z, 21.0, village), exag, SEA_LEVEL), heading, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
      for (const sol of medianSolids) resolveHeightSolid(body, sol);
      const push = Math.hypot(body.x - x, body.z - z);
      if (push > 0) edgeHits.push(`${label} on ${road.name} side ${side} at E ${(x + village[0]).toFixed(1)} N ${(village[1] - z).toFixed(1)}: ${push.toFixed(2)} m`);
    }
  }
  assert.deepEqual(edgeHits, [], 'the median clears the full asphalt width of every proposed road');

  // 6b. Drawn concrete bypass median base (+-0.34 m) must clear every proposed road's full truck width and every crossing ramp edge.
  const medianConcreteHalf = 0.34;
  for (const [me, mn] of FUTURE_PH.bypassMedian) {
    for (const road of FUTURE_PH.roads) {
      const d = distToPoly(me, mn, road.pts);
      assert.ok(
        d >= TRUCK_SPEC.halfWidth + medianConcreteHalf + 0.5,
        `drawn median at (${me.toFixed(1)}, ${mn.toFixed(1)}) clears full truck width on ${road.name} (d=${d.toFixed(2)} m)`,
      );
      if (road.id === 950007 || road.id === 950008) {
        assert.ok(
          d >= road.halfWidth + medianConcreteHalf + 1.0,
          `drawn median clears full asphalt width of ${road.name} (d=${d.toFixed(2)} m)`,
        );
      }
    }
  }

  // 6c. Execute web/src/main.ts's ACTUAL fleetContacts / soloContacts registration code against the real PortHastingsFuture instance!
  let mainSrc = mainSrcBase;
  if (mutants.disconnectedMain) mainSrc = mainSrc.replace(/futureInterchange\.contactProvider\(\)/g, 'null');
  if (mutants.dropFromFleetContacts) {
    mainSrc = mainSrc.replace(
      'for (const [, row] of siteContacts) if (row) fleetContacts.add(row);',
      "for (const [name, row] of siteContacts) if (row && name !== 'futureInterchange') fleetContacts.add(row);",
    );
  }
  if (mutants.dropFromSoloContacts) {
    mainSrc = mainSrc.replace(
      "for (const [, row] of [...siteContacts.filter(([name]) => name !== 'tall'), ...siteContacts.filter(([name]) => name === 'tall')]) if (row) soloContacts.add(row);",
      "for (const [name, row] of [...siteContacts.filter(([name]) => name !== 'tall'), ...siteContacts.filter(([name]) => name === 'tall')]) if (row && name !== 'futureInterchange') soloContacts.add(row);",
    );
  }
  if (mutants.mpInFuture) mainSrc = mainSrc.replace(/\s*&&\s*!futurePortHastings\s*&&\s*ERA\.modern;/, ' && ERA.modern;');
  if (mutants.trafficInFuture) mainSrc = mainSrc.replace(/trafficWanted\s*&&\s*!futurePortHastings/, 'trafficWanted');

  const { fleetContacts, soloContacts } = runMainContactRegistration(mainSrc, mutants.pitchlessBypass
    ? { contactProvider: () => ({ resolve: (b) => { for (const s of realFuture.solids) resolveHeightSolid(b, s); } }) }
    : realFuture);

  const [waX, waZ] = toWorld(ov.centerE - uEB * (ov.portalHalfSpan + 2.4), ov.centerN - uNB * (ov.portalHalfSpan + 2.4));
  const [bpX, bpZ] = toWorld(ov.centerE + 1.5, ov.centerN + 6.9);
  const medMid = FUTURE_PH.bypassMedian[Math.floor(FUTURE_PH.bypassMedian.length / 2)];
  const [mx, mz] = toWorld(medMid[0], medMid[1]);
  const medY = rawToWorldY(futureGroundHeight(mx, mz, 21.5, village), exag, SEA_LEVEL);

  for (const [regName, contacts] of [['fleetContacts', fleetContacts], ['soloContacts', soloContacts]]) {
    assert.equal(contacts.allows({ x: waX, z: waZ, y: deckAbutY, heading: bridgeBearing, spec: CAR_SPEC }), true, `${regName} allows car on deck over west abutment`);
    assert.equal(contacts.allows({ x: bpX, z: bpZ, y: underY, heading: (346 * Math.PI) / 180, spec: CAR_SPEC }), true, `${regName} allows car on Trunk 4 under north parapet`);
    assert.equal(contacts.allows({ x: bpX, z: bpZ, y: deckY, heading: bridgeBearing, spec: CAR_SPEC }), false, `${regName} blocks car inside north parapet at deck height`);

    const belowCar = makeBody(ov.centerE + 1.5, ov.centerN + 6.9, underY, (346 * Math.PI) / 180);
    const px0 = belowCar.x, pz0 = belowCar.z;
    contacts.resolve(belowCar);
    assert.equal(Math.hypot(belowCar.x - px0, belowCar.z - pz0), 0, `${regName} parapet does not push a car on Trunk 4 below`);

    const bridgeCar = makeBody(ov.centerE + 1.5, ov.centerN + 6.9, deckY, (103 * Math.PI) / 180);
    const bx0 = bridgeCar.x, bz0 = bridgeCar.z;
    if (!mutants.dropParapets) contacts.resolve(bridgeCar);
    assert.ok(Math.hypot(bridgeCar.x - bx0, bridgeCar.z - bz0) > 0.05, `${regName} parapet blocks car at deck height`);

    const medCar = makeBody(medMid[0], medMid[1], medY, 0);
    const mx0 = medCar.x, mz0 = medCar.z;
    if (!mutants.dropMedian) contacts.resolve(medCar);
    assert.ok(Math.hypot(medCar.x - mx0, medCar.z - mz0) > 0.1, `${regName} concrete bypass median blocks crossing vehicle`);
  }

  // Pitching heavy truck (TRUCK_SPEC) on top of bridge deck upstream of west abutment clears abutment below soffit.
  const testSolids = mutants.abutmentTop
    ? solids.map(s => (s.underDeck ? { ...s, top: deckAbutY - 0.5 } : s))
    : solids;
  const uTruck = -(ov.portalHalfSpan + 2.4 + TRUCK_SPEC.halfLength);
  const pitchTruck = makeBody(
    ov.centerE + uEB * uTruck,
    ov.centerN + uNB * uTruck,
    rawToWorldY(overpassDeckRawAt(uTruck), exag, SEA_LEVEL),
    bridgeBearing,
    TRUCK_SPEC,
  );
  pitchTruck.pitch = -0.22;
  const tx0 = pitchTruck.x, tz0 = pitchTruck.z;
  for (const s of testSolids) resolveHeightSolid(pitchTruck, s);
  assert.equal(Math.hypot(pitchTruck.x - tx0, pitchTruck.z - tz0), 0, 'nose-down pitching truck on bridge deck clears abutment below soffit');

  // 7. Swing-bridge traffic signals synchronize with Canso Canal swing cycle.
  assert.equal(futureSwingSignalLamp(0), 'green', 'signal green when swing bridge open');
  assert.equal(futureSwingSignalLamp(10), 'amber', 'signal amber during pre-closure warning');
  assert.equal(mutants.alwaysGreen ? 'green' : futureSwingSignalLamp(25), 'red', 'signal red during vessel transit');
  assert.equal(futureSwingSignalLamp(70), 'green', 'signal returns green after reopening');

  // 8. Surface replacement erases obsolete rotary + old Hwy 19 approach up to the splice while keeping the shared tie-in.
  const [oldRx, oldRz] = toWorld(624335, 5056050);
  const eraseSurf = futureRoadSurface(oldRx, oldRz, village);
  assert.ok(eraseSurf && eraseSurf.kind === 0 && eraseSurf.replaceRoad === true, 'old rotary erased to grass with replaceRoad');
  const bakedRoadSample = new Uint8ClampedArray([128, 72, 1, 0]);
  paintSiteSurface(bakedRoadSample, 0, eraseSurf, 128, 0.1, 0.05);
  assert.equal(bakedRoadSample[2], 0, 'paintSiteSurface(replaceRoad, kind=0) clears baked road to grass');

  const [old19x, old19z] = toWorld(624078.20, 5056207.98);
  const old19Surf = mutants.keepOldHwy19 ? null : futureRoadSurface(old19x, old19z, village);
  assert.ok(old19Surf && old19Surf.kind === 0 && old19Surf.replaceRoad === true, 'old Highway 19 approach at (624078.20, 5056207.98) cleared to grass');

  const old42 = roadsData.find(r => r.id === 42);
  for (const [e, n] of old42.pts) {
    if (n >= 5056333) continue;
    const [x, z] = toWorld(e, n);
    const s = mutants.keepOldHwy19 ? null : futureRoadSurface(x, z, village);
    assert.ok(s !== null && s.replaceRoad === true, `old Hwy 19 removed vertex (${e.toFixed(2)}, ${n.toFixed(2)}) covered by futureRoadSurface`);
  }
  const [tieX, tieZ] = toWorld(623964.5, 5056334.0);
  const tieSurf = futureRoadSurface(tieX, tieZ, village);
  assert.ok(tieSurf && tieSurf.kind === 1 && tieSurf.replaceRoad === true, 'Hwy 19 splice vertex painted cleanly');
  const [nwX, nwZ] = toWorld(623955.0, 5056347.0);
  assert.equal(futureRoadSurface(nwX, nwZ, village), null, 'shared Hwy 19 tie-in NW of splice stays untouched');

  const old40 = roadsData.find(r => r.id === 40);
  for (const [e, n] of old40.pts) {
    if (n >= 5056114) continue;
    const [x, z] = toWorld(e, n);
    const s = futureRoadSurface(x, z, village);
    assert.ok(s !== null && s.replaceRoad === true, `old Hwy 105 removed vertex (${e.toFixed(2)}, ${n.toFixed(2)}) covered by futureRoadSurface`);
  }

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

  // 10. Production wiring in web/src/main.ts.
  assert.match(mainSrc, /const futurePortHastings\s*=\s*isFuturePortHastings\(AREA\.id,\s*ERA\.modern,\s*mailMode,\s*params\)/, 'main.ts gates futurePortHastings');
  assert.match(mainSrc, /const MULTIPLAYER\s*=\s*[^;\n]*&&\s*!futurePortHastings\s*&&\s*ERA\.modern\s*;/, 'main.ts disables MULTIPLAYER in Future Port Hastings');
  assert.match(mainSrc, /const ambientTraffic\s*=\s*[^;\n]*&&\s*ERA\.modern\s*&&\s*params\.get\('traffic'\)\s*!==\s*'0'\s*&&\s*trafficWanted\s*&&\s*!futurePortHastings\s*\?\s*new AmbientTraffic\(roads,\s*terrain,\s*LOW\)\s*:\s*null\s*;/, 'main.ts disables ambientTraffic in Future Port Hastings and keeps present-day roads untouched');
  assert.match(mainSrc, /new CausewayFixtures\(causewaySite,\s*terrain,\s*LOW,\s*!AREA\.canal,\s*futurePortHastings\)/, 'main.ts widens CausewayFixtures east approach in Future Port Hastings');
  assert.match(mainSrc, /terrain\.sites\.push\(futureInterchange\.site\)/, 'main.ts pushes futureInterchange.site');
  assert.match(mainSrc, /if \(fleet \|\| quarry\) fleetContacts\.resolve\(vehicle\);\n\s*else soloContacts\.resolve\(vehicle\);/, 'main.ts resolves vehicle against fleetContacts / soloContacts');
  assert.match(mainSrc, /futurePortHastings\s*\?\s*futureFilterBuildings\(/, 'main.ts filters demolished VIC buildings');
  assert.match(mainSrc, /if\s*\(futurePortHastings\)\s*roadLines\.splice\(0,\s*roadLines\.length,\s*\.\.\.futureRoadOverrides\(roadLines\)\)/, 'main.ts applies futureRoadOverrides');
  assert.match(mainSrc, /futureInterchange\.update\(canal\?\.seconds\s*\?\?\s*0\)/, 'main.ts updates futureInterchange in worldUpdates');
  assert.match(mainSrc, /futurePortHastingsPlaces\(\)/, 'main.ts splices futurePortHastingsPlaces into placeList');
  const controlMatches = mainSrc.match(/showFuturePortHastingsControls\(AREA\.id,\s*ERA\.modern,\s*mailMode,\s*futurePortHastings\)/g) ?? [];
  assert.equal(controlMatches.length, 3, 'main.ts gates title, settings and places controls through showFuturePortHastingsControls');
}

verifyAll();
console.log('PASS port-hastings-future base checks');

if (process.argv.includes('--mutations')) {
  for (const name of [
    'unbrokenMedian',
    ...(hasBakedLand ? ['narrowEastFixtures'] : []),
    'emptyTimberRuns',
    'showLinksDefault',
    'mpInFuture',
    'trafficInFuture',
    'disconnectedMain',
    'dropFromFleetContacts',
    'dropFromSoloContacts',
    'keepOldHwy19',
    'keepFutureCrossing',
    'keepVic',
    'snapUnderpass',
    'dropParapets',
    'abutmentTop',
    'pitchlessBypass',
    'dropMedian',
    'alwaysGreen',
  ]) {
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
