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
  compileKeptFutureRoads,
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
  hwy105HalfWidthAt,
  isFuturePortHastings,
  offsetPolyline,
  onKeptFutureRoad,
  overpassDeckRawAt,
  overpassLocal,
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
    { id: 112, name: '', kind: 4, halfWidth: 1.5, bridge: false, pts: [[624484.41, 5056116.34], [624453.0, 5056151.0], [624401.11, 5056185.74]] },
    { id: 115, name: '', kind: 4, halfWidth: 1.5, bridge: false, pts: [[623797.08, 5056135.46], [623775.0, 5056137.4], [623498.95, 5056310.72]] },
    { id: 479, name: '', kind: 4, halfWidth: 1.5, bridge: false, pts: [[624139.01, 5056187.84], [624131.6, 5056178.5], [624072.18, 5056171.26]] },
    { id: 597, name: '', kind: 4, halfWidth: 1.5, bridge: false, pts: [[623737.41, 5056116.34], [623741.0, 5056109.1], [623794.71, 5056043.44]] },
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
    const inst = new PortHastingsFuture(village, mockTerrain, exag, SEA_LEVEL, low, roadsData);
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
    'tallKey', 'tall', 'waterfrontParkSite', 'postOffice', 'creignishHall', 'granvilleGreen', 'futureInterchange',
    'novemberBuildings', 'buildingSolids', 'cemeteries', 'waterTowers', 'causewayFixtures', 'troyTrailhead', 'driveInSite',
    jsBlock,
  );
  return fn(
    AreaContacts, null, null, null, null, {}, () => null, null,
    null, null, null, null, null, null, futureInterchange,
    null, null, null, null, null, null, null,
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

  // 6a2. Truck & car at BOTH asphalt edges of the Highway 105 bridge deck and approaches must get zero push from parapets,
  //      while drifting 20 cm past the asphalt edge into either parapet must be blocked at midspan AND both deck ends (+-25 m).
  const deckSolids = (mutants.narrowParapet2cm || mutants.shortParapetSolid)
    ? solids.map(s => {
        if (s.underDeck) return s;
        const se = s.x + village[0], sn = village[1] - s.z;
        const { u, v } = overpassLocal(se, sn);
        if (Math.abs(u) < 5 && Math.abs(v) > 6.5) {
          if (mutants.shortParapetSolid) {
            return { ...s, half: ov.contactHalfLength - 1.0 };
          }
          // Reproduce the pre-fix 0.32 m solid halfWidth placed at driveHalfWidth + 0.30 (inner face at 6.88 m, 2 cm inside edge).
          const side = Math.sign(v);
          const vE = -uNB, vN = uEB;
          const pe = ov.centerE + vE * (side * (ov.driveHalfWidth + 0.30));
          const pn = ov.centerN + vN * (side * (ov.driveHalfWidth + 0.30));
          const [px, pz] = toWorld(pe, pn);
          return { ...s, x: px, z: pz, halfWidth: 0.32 };
        }
        return s;
      })
    : solids;
  const h105Spec = FUTURE_PH.roads.find(r => r.id === 950005);
  // Check straightness of Hwy 105 alignment across the entire bridge deck contact span.
  for (const [e, n] of h105Spec.pts) {
    const { u, v } = overpassLocal(e, n);
    if (Math.abs(u) <= ov.contactHalfLength) {
      assert.ok(Math.abs(v) < 0.02, `Hwy 105 spline aligns with bridge axis at u=${u.toFixed(1)} (v=${v.toFixed(4)} m)`);
    }
  }
  // Check Hwy 105 4-lane width matches bridge deck at both abutments, holds full width through Old Victoria Rd
  // (E 624511 N 5055970, t = 0.5514) and the East Connector Ramp (E 624564 N 5055990.3, t = 0.6644) through t = 0.72,
  // then tapers cleanly to 3.6 m before the swing-bridge signal (t = 0.8385) and road 40 splice.
  const hw105At = t => (mutants.earlyHwy105Taper
    ? (() => {
        const u = Math.max(0, Math.min(1, (t - 0.58) / 0.22));
        return ov.driveHalfWidth - (ov.driveHalfWidth - 3.6) * (u * u * (3 - 2 * u));
      })()
    : hwy105HalfWidthAt(t));
  assert.equal(hw105At(0.31), ov.driveHalfWidth, 'Hwy 105 west approach halfWidth matches bridge deck');
  assert.equal(hw105At(0.40), ov.driveHalfWidth, 'Hwy 105 east approach halfWidth matches bridge deck');
  assert.equal(hw105At(0.5514), ov.driveHalfWidth, 'Hwy 105 holds full 4-lane width at Old Victoria Rd junction');
  assert.equal(hw105At(0.6644), ov.driveHalfWidth, 'Hwy 105 holds full 4-lane width through East Connector Ramp');
  assert.equal(hw105At(0.719), ov.driveHalfWidth, 'Hwy 105 holds full 4-lane width through t=0.719 before tapering east');
  assert.ok(Math.abs(hw105At(0.8385) - 3.6) < 1e-6, 'Hwy 105 reaches 3.6 m halfWidth before swing-bridge signal');
  assert.ok(Math.abs(hw105At(1.0) - 3.6) < 1e-6, 'Hwy 105 tapers to standard 3.6 m halfWidth at road 40 splice');
  const [ovjX, ovjZ] = toWorld(624511.0, 5055970.0);
  const ovjSurf = futureRoadSurface(ovjX, ovjZ, village);
  assert.ok(ovjSurf && ovjSurf.kind === 1 && Math.abs(ovjSurf.half - ov.driveHalfWidth) < 1e-6, `futureRoadSurface at Old Victoria Rd junction holds full ${ov.driveHalfWidth} m halfWidth (got ${ovjSurf?.half})`);
  const [ecX, ecZ] = toWorld(624564.0, 5055990.3);
  const ecSurf = futureRoadSurface(ecX, ecZ, village);
  assert.ok(ecSurf && ecSurf.kind === 1 && Math.abs(ecSurf.half - ov.driveHalfWidth) < 1e-6, `futureRoadSurface at East Connector Ramp holds full ${ov.driveHalfWidth} m halfWidth (got ${ecSurf?.half})`);

  // Verify parapet solid box half-length matches drawn parapet extent (+-contactHalfLength = +-25 m).
  const parapetSolids = deckSolids.filter(s => {
    if (s.underDeck) return false;
    const { u, v } = overpassLocal(s.x + village[0], village[1] - s.z);
    return Math.abs(u) < 5 && Math.abs(v) > 6.5;
  });
  assert.equal(parapetSolids.length, 2, 'two bridge parapet solids present');
  for (const ps of parapetSolids) {
    assert.equal(ps.half, ov.contactHalfLength, `parapet solid half-length (${ps.half}) matches drawn deck end (${ov.contactHalfLength})`);
  }

  const deckEdgeHits = [];
  const vEB = -uNB, vNB = uEB;
  for (let u = -ov.contactHalfLength; u <= ov.contactHalfLength; u += 0.5) {
    const dy = rawToWorldY(overpassDeckRawAt(u), exag, SEA_LEVEL);
    for (const [label, spec] of [['car', CAR_SPEC], ['truck', TRUCK_SPEC]]) {
      for (const side of [-1, 1]) {
        const vEdge = side * (ov.driveHalfWidth - spec.envelope.radius);
        const e = ov.centerE + uEB * u + vEB * vEdge;
        const n = ov.centerN + uNB * u + vNB * vEdge;
        const [x, z] = toWorld(e, n);
        const body = { x, z, y: dy, heading: bridgeBearing, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
        for (const sol of deckSolids) resolveHeightSolid(body, sol);
        const push = Math.hypot(body.x - x, body.z - z);
        if (push > 0) deckEdgeHits.push(`${label} deck edge side=${side} u=${u.toFixed(1)} (E ${e.toFixed(2)} N ${n.toFixed(2)}): push=${(push * 100).toFixed(2)} cm`);
      }
    }
  }
  // Also test along HWY105_PTS itself across deck AND 5 m onto both approaches (proves +-25 m parapets never touch approach asphalt).
  for (let i = 0; i < h105Spec.pts.length - 1; i++) {
    const [e0, n0] = h105Spec.pts[i], [e1, n1] = h105Spec.pts[i + 1];
    const len = Math.hypot(e1 - e0, n1 - n0), steps = Math.max(1, Math.ceil(len / 0.5));
    const heading = Math.atan2(e1 - e0, n1 - n0);
    for (let s = 0; s <= steps; s++) {
      const f = s / steps, ce = e0 + (e1 - e0) * f, cn = n0 + (n1 - n0) * f;
      const { u } = overpassLocal(ce, cn);
      if (Math.abs(u) > ov.contactHalfLength + 5.0) continue;
      const dy = Math.abs(u) <= ov.contactHalfLength
        ? rawToWorldY(overpassDeckRawAt(u), exag, SEA_LEVEL)
        : rawToWorldY(futureGroundHeight(ce - village[0], village[1] - cn, ov.deckRawAbut, village), exag, SEA_LEVEL);
      for (const [label, spec] of [['car', CAR_SPEC], ['truck', TRUCK_SPEC]]) {
        for (const side of [-1, 1]) {
          const off = side * (ov.driveHalfWidth - spec.envelope.radius);
          const e = ce + ((n1 - n0) / len) * off;
          const n = cn - ((e1 - e0) / len) * off;
          const [x, z] = toWorld(e, n);
          const body = { x, z, y: dy, heading, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec };
          for (const sol of deckSolids) resolveHeightSolid(body, sol);
          const push = Math.hypot(body.x - x, body.z - z);
          if (push > 0) deckEdgeHits.push(`${label} h105 edge side=${side} u=${u.toFixed(1)} E ${e.toFixed(2)} N ${n.toFixed(2)}: push=${(push * 100).toFixed(2)} cm`);
        }
      }
    }
  }
  assert.deepEqual(deckEdgeHits, [], 'car and truck at both asphalt edges of the Highway 105 deck and approaches clear parapets with zero push');
  // Verify parapets block a truck 20 cm past either asphalt edge at midspan AND BOTH deck ends (u = -24.5, 0, +24.5 m).
  for (const uProbe of [-ov.contactHalfLength + 0.5, 0, ov.contactHalfLength - 0.5]) {
    const py = rawToWorldY(overpassDeckRawAt(uProbe), exag, SEA_LEVEL);
    for (const side of [-1, 1]) {
      const vPast = side * (ov.driveHalfWidth + 0.20 - TRUCK_SPEC.envelope.radius);
      const [x, z] = toWorld(ov.centerE + uEB * uProbe + vEB * vPast, ov.centerN + uNB * uProbe + vNB * vPast);
      const body = { x, z, y: py, heading: bridgeBearing, pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec: TRUCK_SPEC };
      for (const sol of deckSolids) resolveHeightSolid(body, sol);
      assert.ok(Math.hypot(body.x - x, body.z - z) > 0.05, `parapet side=${side} blocks truck past asphalt edge at u=${uProbe.toFixed(1)} m`);
    }
  }
  // Verify the longer (+-25 m) parapet solids never touch a truck driving under the bridge on Trunk 4 (at exag 1.0 and 1.5).
  for (const underExag of [1.0, 1.5]) {
    const uSolids = futureSolids(village, underExag, SEA_LEVEL, (x, z) => rawToWorldY(futureGroundHeight(x, z, 20.0, village), underExag, SEA_LEVEL));
    const uParapets = uSolids.filter(s => !s.underDeck && Math.abs(overpassLocal(s.x + village[0], village[1] - s.z).u) < 5 && Math.abs(overpassLocal(s.x + village[0], village[1] - s.z).v) > 6.5);
    const t4UnderY = rawToWorldY(ov.underpassRaw, underExag, SEA_LEVEL);
    for (const vUnder of [-7.5, -7.25, 0, 7.25, 7.5]) {
      const [x, z] = toWorld(ov.centerE + vEB * vUnder, ov.centerN + vNB * vUnder);
      const body = { x, z, y: t4UnderY, heading: Math.atan2(vEB, vNB), pitch: 0, roll: 0, vx: 0, vz: 0, speed: 0, spec: TRUCK_SPEC };
      for (const ps of uParapets) resolveHeightSolid(body, ps);
      assert.equal(Math.hypot(body.x - x, body.z - z), 0, `parapet solids clear Trunk 4 underpass truck at exag=${underExag} v=${vUnder}`);
    }
  }

  // 6a3. Full footprint check of EVERY pedestrian path and sidewalk against concrete structures, all solids, and all roads.
  const pathsToCheck = mutants.oldCrossingPath
    ? [
        ...FUTURE_PH.pedestrianPaths.filter(p => p.id !== 'multi-use-path-nw'),
        {
          id: 'multi-use-path-nw',
          halfWidth: 1.15,
          pts: [
            [624178.0, 5056174.0],
            [624222.0, 5056155.0],
            [624256.0, 5056140.0],
            [624289.22, 5056141.16],
            [624306.0, 5056140.0],
            [624344.0, 5056116.0],
          ],
        },
      ]
    : FUTURE_PH.pedestrianPaths;
  assert.ok(pathsToCheck.length >= 3, 'all pedestrian paths and sidewalks registered in pedestrianPaths');
  const pathViolations = [];
  for (const path of pathsToCheck) {
    for (let i = 0; i < path.pts.length - 1; i++) {
      const [e0, n0] = path.pts[i], [e1, n1] = path.pts[i + 1];
      const len = Math.hypot(e1 - e0, n1 - n0);
      if (len < 1e-6) continue;
      const steps = Math.max(1, Math.ceil(len / 0.5));
      const rE = (n1 - n0) / len, rN = -(e1 - e0) / len;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const ce = e0 + (e1 - e0) * f, cn = n0 + (n1 - n0) * f;
        // 1) Concrete bypass median clearance (path halfWidth + drawn concrete halfWidth 0.34 m)
        const dMed = distToPoly(ce, cn, FUTURE_PH.bypassMedian);
        if (dMed < path.halfWidth + 0.36 + 0.25) {
          pathViolations.push(`${path.id} near E ${ce.toFixed(2)} N ${cn.toFixed(2)} hits bypass median (d=${dMed.toFixed(2)} m)`);
        }
        // 2) Roundabout concrete truck apron clearance
        const dRb = Math.hypot(ce - FUTURE_PH.roundabout.e, cn - FUTURE_PH.roundabout.n);
        if (dRb < FUTURE_PH.roundabout.outerRadius + path.halfWidth) {
          pathViolations.push(`${path.id} near E ${ce.toFixed(2)} N ${cn.toFixed(2)} enters roundabout (d=${dRb.toFixed(2)} m)`);
        }
        // 3) Concrete splitter islands clearance
        for (const sp of FUTURE_PH.splitters) {
          const awayE = Math.sin(sp.bearing), awayN = Math.cos(sp.bearing);
          const rightE = Math.cos(sp.bearing), rightN = -Math.sin(sp.bearing);
          const deS = ce - sp.e, dnS = cn - sp.n;
          const along = deS * awayE + dnS * awayN;
          const across = deS * rightE + dnS * rightN;
          if (Math.abs(along) <= sp.length * 0.5 + path.halfWidth && Math.abs(across) <= sp.widthNear * 0.5 + path.halfWidth) {
            pathViolations.push(`${path.id} near E ${ce.toFixed(2)} N ${cn.toFixed(2)} hits ${sp.id}`);
          }
        }
        // 4) Exact footprint check against every solid in realFuture.solids (centreline and both edges +-halfWidth)
        for (const lat of [-path.halfWidth, 0, path.halfWidth]) {
          const pe = ce + rE * lat, pn = cn + rN * lat;
          const [px, pz] = toWorld(pe, pn);
          for (const sol of solids) {
            const dx = px - sol.x, dz = pz - sol.z;
            const a = dx * sol.ax + dz * sol.az;
            const b = dx * -sol.az + dz * sol.ax;
            if (Math.abs(a) <= sol.half + 0.1 && Math.abs(b) <= sol.halfWidth + 0.1) {
              pathViolations.push(`${path.id} edge lat=${lat} at E ${pe.toFixed(2)} N ${pn.toFixed(2)} overlaps solid at (${(sol.x + village[0]).toFixed(1)}, ${(village[1] - sol.z).toFixed(1)})`);
            }
          }
        }
        // 5) Raised concrete walkway footprint clears every drivable road asphalt surface
        for (const road of FUTURE_PH.roads) {
          const dRoad = distToPoly(ce, cn, road.pts);
          if (dRoad < road.halfWidth + path.halfWidth) {
            pathViolations.push(`${path.id} near E ${ce.toFixed(2)} N ${cn.toFixed(2)} overlaps road ${road.id} (${road.name}) (d=${dRoad.toFixed(2)} < ${(road.halfWidth + path.halfWidth).toFixed(2)})`);
          }
        }
      }
    }
  }
  assert.deepEqual(pathViolations, [], 'every pedestrian path and sidewalk footprint clears all concrete, solids and roads');

  // 6a4. Splitter islands, yield bars and roadside signs stay clear of the circulating ring and driving lanes.
  for (const sp of FUTURE_PH.splitters) {
    const dCenter = Math.hypot(sp.e - FUTURE_PH.roundabout.e, sp.n - FUTURE_PH.roundabout.n);
    const nearDist = dCenter - sp.length * 0.5;
    assert.ok(nearDist >= FUTURE_PH.roundabout.outerRadius + 0.5, `${sp.id} near nose stays outside roundabout outerRadius (${nearDist.toFixed(2)})`);
  }
  for (const sign of FUTURE_PH.signs) {
    if (sign.kind === 'chevron' || sign.kind === 'closed') continue;
    for (const road of FUTURE_PH.roads) {
      if (road.id === 950001) continue;
      const d = distToPoly(sign.e, sign.n, road.pts);
      const minHw = road.widthAt ? Math.min(road.halfWidth, 3.6) : road.halfWidth;
      assert.ok(d >= minHw + 0.8, `sign ${sign.id} clears road ${road.id} (${road.name}) (d=${d.toFixed(2)} vs hw=${minHw})`);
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

  // Old Highway 19 alignment at (624078.20, 5056207.98) lies 6.52 m from realigned Highway 19.
  // Because futureRoadSurface keeps a 5.5 m outer distance ramp so coarse 4 m grid texels cover
  // every road shoulder without clipping, this point receives a signed Highway 19 distance sample
  // rather than kind === 0. That replaces the old kind === 0 rule: we verify instead that the
  // terrain shader (shaders.ts:836-839, 1091-1105, 1221) draws pure grass here (onRoad === 0,
  // shoulder === 0) on the 1 m, 2 m and 4 m grids at aa = 0.80 m (margin > 1.0 m; this proves
  // grass at aa = 0.80 m, not for every aa).
  const keptRoads = compileKeptFutureRoads(roadsData);
  const [old19x, old19z] = toWorld(624078.20, 5056207.98);
  const old19Surf = mutants.keepOldHwy19 ? null : futureRoadSurface(old19x, old19z, village, keptRoads, 8);
  assert.ok(old19Surf && old19Surf.replaceRoad === true, 'old Highway 19 approach at (624078.20, 5056207.98) replaced by futureRoadSurface');
  const smoothstep01 = (e0, e1, v) => {
    const u = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return u * u * (3 - 2 * u);
  };
  // Matches roadCode() in web/src/shaders.ts:836-839 (strips rough bit 128 only on kinds 3 and 4; keeps bit 64).
  const roadCodeByte = b => {
    const k = b & 15;
    return (k === 3 || k === 4) && b >= 128 ? b - 128 : b;
  };
  const evalRoadShader = (e, n, mpp, aa) => {
    const level = Math.round(Math.log2(256 / mpp));
    const sampleBuf = (te, tn) => {
      const buf = new Uint8ClampedArray([255, 0, 0, 0]);
      const s = mutants.keepOldHwy19 ? null : futureRoadSurface(...toWorld(te, tn), village, keptRoads, level);
      if (s) {
        const adj = mutants.wideHwy19 && s.kind === 1 ? { ...s, half: 4.5 } : s;
        paintSiteSurface(buf, 0, adj, 128, 0.1, 0.05);
      }
      return buf;
    };
    const e0 = Math.floor(e / mpp) * mpp, n0 = Math.floor(n / mpp) * mpp;
    const fx = (e - e0) / mpp, fy = (n - n0) / mpp;
    const qa = sampleBuf(e0, n0), qb = sampleBuf(e0 + mpp, n0);
    const qc = sampleBuf(e0, n0 + mpp), qd = sampleBuf(e0 + mpp, n0 + mpp);
    const sa = qa[2] > 0 ? (qa[0] - 128) * 0.1 : 13.0, sb = qb[2] > 0 ? (qb[0] - 128) * 0.1 : 13.0;
    const sc = qc[2] > 0 ? (qc[0] - 128) * 0.1 : 13.0, sd = qd[2] > 0 ? (qd[0] - 128) * 0.1 : 13.0;
    const ca = roadCodeByte(qa[2]), cb = roadCodeByte(qb[2]), cc = roadCodeByte(qc[2]), cd = roadCodeByte(qd[2]);
    const oneRoad = qa[2] > 0 && ca === cb && ca === cc && ca === cd
      && qa[1] === qb[1] && qa[1] === qc[1] && qa[1] === qd[1]
      && Math.max(Math.abs(sa - sb), Math.abs(sa - sc), Math.abs(sd - sb), Math.abs(sd - sc)) < 1.6 * mpp + 0.2;
    const rsigned = (sa * (1 - fx) + sb * fx) * (1 - fy) + (sc * (1 - fx) + sd * fx) * fy;
    const rdist = oneRoad
      ? Math.abs(rsigned)
      : (Math.abs(sa) * (1 - fx) + Math.abs(sb) * fx) * (1 - fy) + (Math.abs(sc) * (1 - fx) + Math.abs(sd) * fx) * fy;
    const rk = fx < 0.5 ? (fy < 0.5 ? qa : qc) : (fy < 0.5 ? qb : qd);
    const rhalf = rk[1] * 0.05, rkind = rk[2] & 15;
    if (rkind === 0 || rdist >= 11.5) return { rkind, rhalf, rdist, onRoad: 0, shoulder: 0, margin: Infinity };
    const paved = rkind <= 2 ? 1 : 0;
    const onRoad = 1 - smoothstep01(rhalf - aa, rhalf + aa, rdist);
    const shoulder = (1 - smoothstep01(rhalf + (paved ? 1.3 : 0.5), rhalf + (paved ? 1.9 : 1.1) + aa, rdist)) * (1 - onRoad);
    return { rkind, rhalf, rdist, onRoad, shoulder, margin: rdist - (rhalf + (paved ? 1.9 : 1.1)) };
  };
  for (const mpp of [1, 2, 4]) {
    const drawn = evalRoadShader(624078.20, 5056207.98, mpp, 0.80);
    assert.equal(drawn.onRoad, 0, `old Highway 19 draws no asphalt on ${mpp} m grid`);
    assert.equal(drawn.shoulder, 0, `old Highway 19 draws no shoulder on ${mpp} m grid at aa=0.80 m (rdist=${drawn.rdist.toFixed(2)}, rhalf=${drawn.rhalf.toFixed(2)}, margin=${drawn.margin.toFixed(2)} m)`);
    assert.ok(drawn.margin >= 0.80, `old Highway 19 grass margin on ${mpp} m grid >= 0.80 m (got ${drawn.margin.toFixed(2)} m)`);
  }

  // 8b. Signed road-field distances cross zero cleanly (no broken yellow diamonds), plainPaint bit 64 suppresses duplicate
  //     shader lines on Highway 104 / Roundabout / Highway 105, and smooth outer distance ramps prevent jagged edges.
  for (const [label, roadId, idxFrac, expectPlain, rampSide] of [
    ['Hwy 104', 950002, 0.5, true, 1],
    ['Hwy 19', 950003, 0.5, false, 1],
    ['Hwy 105 east', 950005, 0.50, true, -1],
    ['Trunk 4', 950006, 0.25, false, -1],
    ['Trunk 4 SB', 950009, 0.5, false, -1],
  ]) {
    const spec = FUTURE_PH.roads.find(r => r.id === roadId);
    const idx = Math.floor(spec.pts.length * idxFrac);
    const [e0, n0] = spec.pts[idx - 1], [e1, n1] = spec.pts[idx + 1];
    const de = e1 - e0, dn = n1 - n0, len = Math.hypot(de, dn);
    const leftE = -dn / len, leftN = de / len;
    const ce = spec.pts[idx][0], cn = spec.pts[idx][1];
    const [lx, lz] = toWorld(ce + leftE * 1.2, cn + leftN * 1.2);
    const [rx, rz] = toWorld(ce - leftE * 1.2, cn - leftN * 1.2);
    const lSurf = futureRoadSurface(lx, lz, village);
    const rSurf = futureRoadSurface(rx, rz, village);
    assert.ok(lSurf && rSurf && lSurf.kind === 1 && rSurf.kind === 1, `${label} left/right samples painted as highway`);
    const lSigned = mutants.unsignedRoadField ? Math.abs(lSurf.signedDist) : lSurf.signedDist;
    const rSigned = mutants.unsignedRoadField ? Math.abs(rSurf.signedDist) : rSurf.signedDist;
    assert.ok(lSigned < -0.6 && rSigned > 0.6, `${label} signedDist crosses zero smoothly (${lSigned?.toFixed(2)} .. ${rSigned?.toFixed(2)})`);
    const lBuf = new Uint8ClampedArray([255, 0, 0, 0]);
    const rBuf = new Uint8ClampedArray([255, 0, 0, 0]);
    paintSiteSurface(lBuf, 0, { ...lSurf, signedDist: lSigned, plainPaint: mutants.dropPlainPaint ? false : lSurf.plainPaint }, 128, 0.1, 0.05);
    paintSiteSurface(rBuf, 0, { ...rSurf, signedDist: rSigned, plainPaint: mutants.dropPlainPaint ? false : rSurf.plainPaint }, 128, 0.1, 0.05);
    assert.ok(lBuf[0] < 128 && rBuf[0] > 128, `${label} road field R byte crosses zero=128 (${lBuf[0]} .. ${rBuf[0]})`);
    assert.equal(lBuf[2], expectPlain ? 65 : 1, `${label} road field flags byte matches expected plainPaint=${expectPlain}`);
    // Outer distance ramp extends smoothly at least 4.5 m beyond asphalt edge (so 4 m coarse-grid texels never clip shoulders).
    const hw = lSurf.half;
    for (const extra of [2.5, 4.5]) {
      const [ox, oz] = toWorld(ce + rampSide * leftE * (hw + extra), cn + rampSide * leftN * (hw + extra));
      const oSurf = mutants.shortOuterRamp ? { dist: 99, half: 0, kind: 0, replaceRoad: true } : futureRoadSurface(ox, oz, village);
      assert.ok(oSurf && oSurf.kind > 0 && oSurf.dist >= hw + extra - 0.6, `${label} outer ramp smooth at hw+${extra} m (got kind=${oSurf?.kind} dist=${oSurf?.dist?.toFixed(2)})`);
    }
  }

  // 8b2. Coarse-grid shoulder nearest-texel coverage (1 m L8, 2 m L7, 4 m L6):
  //      Every shoulder point on every new road edge must land on a nearest texel belonging to the
  //      tested road (matching its kind and half-width), unless a closer/higher-priority new road
  //      wins at a junction or a kept baked road sits in the outer ramp (> half + 1.9 m), in which
  //      case the texel intentionally yields (null) so the kept road's baked sample stays intact.
  const activeKept = mutants.rampOverKept ? undefined : keptRoads;
  const querySurfaceWithRamp = (e, n, level) => {
    const s = futureRoadSurface(...toWorld(e, n), village, activeKept, level);
    if (mutants.ramp2_8 && s && s.kind > 0 && s.kind <= 2 && s.dist > s.half + 2.8) return null;
    return s;
  };
  // Sol's Highway 104 shoulder point (624090.1, 5056094.1) -> 4 m nearest texel (624092, 5056096).
  const solTexelSurf = querySurfaceWithRamp(Math.round(624090.1 / 4) * 4, Math.round(5056094.1 / 4) * 4, 6);
  assert.ok(
    solTexelSurf && solTexelSurf.kind === 1 && Math.abs(solTexelSurf.half - 6.2) <= 0.05,
    `Highway 104 shoulder nearest 4 m texel (624092, 5056096) belongs to Hwy 104 (got kind=${solTexelSurf?.kind}, half=${solTexelSurf?.half})`,
  );

  // Precompute polyline cumulative lengths once for exact half-width lookup at each texel.
  const roadMeta = FUTURE_PH.roads.map(road => {
    const cum = [0];
    for (let i = 1; i < road.pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(road.pts[i][0] - road.pts[i - 1][0], road.pts[i][1] - road.pts[i - 1][1]));
    }
    return { road, cum, tot: cum[cum.length - 1] || 1 };
  });
  const nearestRoadMeta = (rm, e, n) => {
    let bestD2 = Infinity, bestT = 0, bestSeg = 0, bestRawF = 0;
    const pts = rm.road.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const e0 = pts[i][0], n0 = pts[i][1], de = pts[i + 1][0] - e0, dn = pts[i + 1][1] - n0;
      const l2 = de * de + dn * dn;
      if (l2 < 1e-12) continue;
      const rawF = ((e - e0) * de + (n - n0) * dn) / l2;
      const f = Math.max(0, Math.min(1, rawF));
      const d2 = (e - (e0 + de * f)) ** 2 + (n - (n0 + dn * f)) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestT = (rm.cum[i] + (rm.cum[i + 1] - rm.cum[i]) * f) / rm.tot;
        bestSeg = i;
        bestRawF = rawF;
      }
    }
    const len0 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    const last = pts.length - 2;
    const lenL = Math.hypot(pts[last + 1][0] - pts[last][0], pts[last + 1][1] - pts[last][1]);
    const pastStart = bestSeg === 0 && bestRawF < 0 ? -bestRawF * len0 : 0;
    const pastEnd = bestSeg === last && bestRawF > 1 ? (bestRawF - 1) * lenL : 0;
    return { dist: Math.sqrt(bestD2), t: bestT, pastStart, pastEnd };
  };
  const expectedNewWinner = (e, n) => {
    const rbRef = FUTURE_PH.roundabout;
    let bestKind = 0, bestHalf = 0, bestMargin = Infinity, bestPri = 0;
    const rbD = Math.hypot(e - rbRef.e, n - rbRef.n);
    const rbRingD = Math.abs(rbD - rbRef.radius);
    if (rbD >= rbRef.apronOuterRadius && rbRingD <= Math.min(12.7, rbRef.laneHalfWidth + 5.5)) {
      bestKind = 1; bestHalf = rbRef.laneHalfWidth; bestMargin = rbRingD - rbRef.laneHalfWidth;
      bestPri = bestMargin <= 0.35 ? 3 : 1;
    }
    if (rbD <= rbRef.apronOuterRadius + 0.5 && rbD >= rbRef.islandRadius - 4.0) {
      const aCenter = (rbRef.apronOuterRadius + rbRef.islandRadius) * 0.5;
      const aHalf = (rbRef.apronOuterRadius - rbRef.islandRadius) * 0.5;
      const m = Math.abs(rbD - aCenter) - aHalf;
      if (rbD < rbRef.apronOuterRadius || m < bestMargin) {
        bestKind = 9; bestHalf = aHalf; bestMargin = m; bestPri = rbD < rbRef.apronOuterRadius ? 3 : 1;
      }
    }
    const { u: bu, v: bv } = overpassLocal(e, n);
    const onSpan = Math.abs(bu) < ov.portalHalfSpan + 5.5 && Math.abs(bv) < ov.halfWidth + 6.0;
    for (let i = 1; i < roadMeta.length; i++) {
      const rm = roadMeta[i];
      if (rm.road.elevatedSpan && onSpan) continue;
      const hit = nearestRoadMeta(rm, e, n);
      if ((rm.road.spliceStart && hit.pastStart > 0.5) || (rm.road.spliceEnd && hit.pastEnd > 0.5)) continue;
      const hw = rm.road.widthAt ? rm.road.widthAt(hit.t) : rm.road.halfWidth;
      if (hit.dist > Math.min(12.7, hw + 5.5)) continue;
      const m = hit.dist - hw;
      const pri = rm.road.kind === 1 && m <= 0.75 ? 2 : 1;
      if (pri > bestPri || (pri === bestPri && m < bestMargin)) {
        bestKind = rm.road.kind; bestHalf = hw; bestMargin = m; bestPri = pri;
      }
    }
    return { kind: bestKind, half: bestHalf, margin: bestMargin };
  };

  const shoulderTexelMisses = [];
  const rbRef = FUTURE_PH.roundabout;
  for (const [mpp, level] of [[1, 8], [2, 7], [4, 6]]) {
    for (let a = 0; a < 72; a++) {
      const ang = (a / 72) * Math.PI * 2;
      for (const extra of [0.2, 0.7, 1.3, 1.85]) {
        const r = rbRef.outerRadius + extra;
        const e = rbRef.e + Math.cos(ang) * r, n = rbRef.n + Math.sin(ang) * r;
        const te = Math.round(e / mpp) * mpp, tn = Math.round(n / mpp) * mpp;
        const s = querySurfaceWithRamp(te, tn, level);
        const exp = expectedNewWinner(te, tn);
        if (exp.margin > 1.9 && onKeptFutureRoad(te, tn, keptRoads, level)) {
          if (s !== null) shoulderTexelMisses.push(`mpp=${mpp} roundabout kept-road ramp texel (${te},${tn}) was not yielded`);
          continue;
        }
        if (!s || s.kind !== exp.kind || Math.abs(s.half - exp.half) > 0.05) {
          shoulderTexelMisses.push(`mpp=${mpp} roundabout extra=${extra} texel=(${te},${tn}) got={k:${s?.kind},h:${s?.half?.toFixed(2)}} exp={k:${exp.kind},h:${exp.half.toFixed(2)}}`);
        }
      }
    }
    for (let ri = 1; ri < roadMeta.length; ri++) {
      const { road, cum, tot } = roadMeta[ri];
      const pts = road.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const [e0, n0] = pts[i], [e1, n1] = pts[i + 1];
        const len = Math.hypot(e1 - e0, n1 - n0);
        if (len < 1e-6) continue;
        const leftE = -(n1 - n0) / len, leftN = (e1 - e0) / len;
        const steps = Math.max(1, Math.ceil(len / 2.0));
        for (let st = 0; st <= steps; st++) {
          const f = st / steps, sDist = cum[i] + len * f;
          if (road.spliceStart && sDist < mpp + 1.0) continue;
          if (road.spliceEnd && tot - sDist < mpp + 1.0) continue;
          const ce = e0 + (e1 - e0) * f, cn = n0 + (n1 - n0) * f;
          if (road.elevatedSpan && Math.abs(overpassLocal(ce, cn).u) < ov.portalHalfSpan + 5.5 + mpp) continue;
          const t = sDist / tot;
          const hw = road.widthAt ? road.widthAt(t) : road.halfWidth;
          for (const side of [-1, 1]) {
            for (const extra of [0.2, 0.7, 1.3, 1.85]) {
              const e = ce + side * leftE * (hw + extra), n = cn + side * leftN * (hw + extra);
              const te = Math.round(e / mpp) * mpp, tn = Math.round(n / mpp) * mpp;
              const s = querySurfaceWithRamp(te, tn, level);
              const exp = expectedNewWinner(te, tn);
              if (exp.margin > 1.9 && onKeptFutureRoad(te, tn, keptRoads, level)) {
                if (s !== null) shoulderTexelMisses.push(`mpp=${mpp} road=${road.id} kept-road ramp texel (${te},${tn}) was not yielded`);
                continue;
              }
              if (!s || s.kind !== exp.kind || Math.abs(s.half - exp.half) > 0.05) {
                shoulderTexelMisses.push(`mpp=${mpp} road=${road.id} t=${t.toFixed(2)} side=${side} extra=${extra} texel=(${te},${tn}) got={k:${s?.kind},h:${s?.half?.toFixed(2)}} exp={k:${exp.kind},h:${exp.half.toFixed(2)}}`);
              }
            }
          }
        }
      }
    }
  }
  assert.deepEqual(shoulderTexelMisses, [], 'every shoulder point on every new road edge matches its winning road kind and half-width (or yields to a kept road in the outer ramp) on 1 m, 2 m and 4 m grids');

  // 8b3. Kept baked roads inside the interchange bounds must never be overwritten outside new roads'
  //      own asphalt and shoulder (half + 1.9 m) on the 1 m, 2 m and 4 m grids.
  const keptById = new Map(keptRoads.map(kr => [kr.id, kr]));
  for (const trackId of [112, 115, 479, 597]) {
    assert.ok(keptById.has(trackId), `kept track ${trackId} present in compileKeptFutureRoads`);
  }
  // Sol's exact 1 m texel (624453, 5056151) on kept track 112 (2 mm from centreline, in Old Victoria Rd outer ramp).
  const track112Texel = futureRoadSurface(...toWorld(624453, 5056151), village, activeKept, 8);
  assert.equal(track112Texel, null, 'kept track 112 1 m texel (624453, 5056151) stays untouched outside new road asphalt+shoulder');

  const keptRoadHits = [];
  const [bE0, bN0, bE1, bN1] = FUTURE_PH.boundsEN;
  const keptPolys = futureRoadOverrides(roadsData).filter(r => r.id < 950000 && keptById.has(r.id));
  for (const [mpp, level] of [[1, 8], [2, 7], [4, 6]]) {
    for (const kr of keptPolys) {
      const seen = new Set();
      for (let i = 0; i < kr.pts.length - 1; i++) {
        const [e0, n0] = kr.pts[i], [e1, n1] = kr.pts[i + 1];
        const len = Math.hypot(e1 - e0, n1 - n0);
        if (len < 1e-6) continue;
        const lE = -(n1 - n0) / len, lN = (e1 - e0) / len;
        const steps = Math.max(1, Math.ceil(len / 1.0));
        for (let st = 0; st <= steps; st++) {
          const f = st / steps, ce = e0 + (e1 - e0) * f, cn = n0 + (n1 - n0) * f;
          if (ce < bE0 || ce > bE1 || cn < bN0 || cn > bN1) continue;
          for (const lat of [-kr.halfWidth, 0, kr.halfWidth]) {
            const pe = ce + lE * lat, pn = cn + lN * lat;
            const te = Math.round(pe / mpp) * mpp, tn = Math.round(pn / mpp) * mpp;
            const key = `${te},${tn}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const rawSurf = futureRoadSurface(...toWorld(te, tn), village);
            // New road wins on its own asphalt and shoulder (to half + 1.9 m).
            if (rawSurf && rawSurf.kind > 0 && rawSurf.dist <= rawSurf.half + 1.9) continue;
            const actual = futureRoadSurface(...toWorld(te, tn), village, activeKept, level);
            if (actual !== null) {
              keptRoadHits.push(`mpp=${mpp} kept=${kr.id} texel=(${te},${tn}) replaced by {k:${actual.kind},d:${actual.dist.toFixed(2)},h:${actual.half.toFixed(2)}}`);
            }
          }
        }
      }
    }
  }
  assert.deepEqual(keptRoadHits, [], 'no kept road texel outside new roads asphalt and shoulder is replaced on 1 m, 2 m or 4 m grids');

  // 8c. Byte-for-byte non-regression proof for paintSiteSurface on EVERY existing non-replaceRoad site pattern.
  function legacyPaintSiteSurface(road, k, f, zero, dScale, wScale) {
    if (f.coverage !== undefined) road[k + 3] = Math.round(Math.max(0, Math.min(1, f.coverage)) * 255);
    if (f.kind === 11) { road[k + 3] = Math.max(0, Math.min(255, Math.round((2 + f.half - f.dist) * 255 / 4))); return; }
    const flags = road[k + 2];
    if (f.rough) {
      const kind = flags & 15;
      const baked = Math.abs(road[k] - zero) * dScale;
      if ((kind === 3 || kind === 4) && (flags & 192) === 0 && baked < road[k + 1] * wScale + 2.6 && Math.abs(baked - f.dist) < 1) road[k + 2] = flags | 128;
      return;
    }
    if (f.paveGravel) {
      if (flags === 3) road[k + 2] = 2;
      return;
    }
    if (flags > 0 && (flags & 15) <= 3 && Math.abs(road[k] - zero) * dScale < road[k + 1] * wScale + 1.2) return;
    road[k] = Math.min(255, zero + Math.round(f.dist / dScale));
    road[k + 1] = Math.min(255, Math.round(f.half / wScale));
    road[k + 2] = f.gravelDrive ? 68 : f.kind;
  }
  const initialBuffers = [
    [255, 0, 0, 0],     // blank grass
    [128, 72, 1, 0],    // highway centreline
    [140, 60, 2, 0],    // paved road
    [138, 52, 3, 0],    // gravel road
    [135, 30, 4, 0],    // dirt track
    [195, 72, 1, 0],    // far outside highway
  ];
  const existingSiteInputs = [
    { dist: 3.2, half: 8.0, kind: 8 },
    { dist: 1.5, half: 6.0, kind: 9 },
    { dist: 4.0, half: 10.0, kind: 10 },
    { dist: 2.0, half: 5.0, kind: 11 },
    { dist: 0.8, half: 4.5, kind: 12 },
    { dist: 1.0, half: 2.0, kind: 4, gravelDrive: true },
    { dist: 0.5, half: 3.0, kind: 2, paveGravel: true },
    { dist: 1.0, half: 2.6, kind: 3, rough: true },
    { dist: 0.7, half: 1.5, kind: 4, rough: true },
    { dist: 2.5, half: 8.0, kind: 8, coverage: 0.65 },
  ];
  for (const init of initialBuffers) {
    for (const surf of existingSiteInputs) {
      const cur = new Uint8ClampedArray(init);
      const ref = new Uint8ClampedArray(init);
      paintSiteSurface(cur, 0, surf, 128, 0.1, 0.05);
      legacyPaintSiteSurface(ref, 0, surf, 128, 0.1, 0.05);
      assert.deepEqual([...cur], [...ref], `paintSiteSurface byte-identical for existing site input ${JSON.stringify(surf)} on ${JSON.stringify(init)}`);
    }
  }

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
  assert.match(mainSrc, /PortHastingsFuture\(manifest\.village,\s*terrain,\s*EXAG,\s*SEA_LEVEL,\s*LOW,\s*roadData\.roads\)/, 'main.ts passes roadData.roads to PortHastingsFuture so kept roads win in outer ramps');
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
    'narrowParapet2cm',
    'shortParapetSolid',
    'earlyHwy105Taper',
    'oldCrossingPath',
    'unsignedRoadField',
    'dropPlainPaint',
    'shortOuterRamp',
    'wideHwy19',
    'ramp2_8',
    'rampOverKept',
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
