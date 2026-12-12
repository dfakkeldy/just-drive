// River Denys Mountain church side-by-side parcel mission rules, route, copy and mutations.
// Run: node tools/run-node-check.mjs tools/church-parcel-check.mjs [--mutations]
// Baked Judique road assertions run when data/baked/areas/judique/roads.json exists and SKIP cleanly in CI.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import {
  CHURCH_DROPOFF_RADIUS,
  CHURCH_PARCEL_STORAGE_KEY,
  CLIMB_START,
  ChurchParcelState,
  DROPOFF_HOLD_SECONDS,
  DROPOFF_MAX_SPEED,
  OFF_SXS_HUD_LINE,
  PICKUP_MAX_SPEED,
  PROMPT_TEXT,
  PROMPT_TITLE,
  RATTLE_HIGH,
  RATTLE_MID,
  STORE_PICKUP_RADIUS,
  STORE_REARM_RADIUS,
  STORE_START,
  bootChurchParcelParams,
  buildChurchParcelRoute,
  churchParcelAddress,
  churchParcelDropWorld,
  churchParcelParams,
  churchParcelPlace,
  churchParcelTripId,
  churchStepsWorld,
  climbStartPose,
  completionCardCopy,
  drownedCardCopy,
  formatDistance,
  formatMissionClock,
  inChurchLot,
  parcelHudLine,
  parcelMountFor,
  parcelRouteProgress,
  parcelTierLabel,
  parcelTierOf,
  pickupButtonLabel,
  readChurchParcelBest,
  recordChurchParcelBest,
  startKindForTrip,
  storePickupWorld,
  storeStartPose,
  syncChurchParcelTripParams,
  tripIdForStartKind,
} from '../web/src/church-parcel-rules.ts';
import { ChurchSite } from '../web/src/church-site.ts';
import { pointClearOfSolids } from './church-parcel-solid-helper.mjs';

const FORBIDDEN_JUST = /\b(mail|post|route|shift|carrier|delivery)\b/i;
const FORBIDDEN_EXTRA = /\b(donate|donation|paypal|gofundme|canada\s+post|https?:\/\/)\b/i;

function verifyRules(mod, label = 'base') {
  let checks = 0;
  const ok = (cond, msg) => { assert.ok(cond, `[${label}] ${msg}`); checks++; };

  // 1. Trip parameter parsing, Weather Apply driveAt preservation, legacy ?car=, 1884 era and cancellation rules.
  ok(mod.churchParcelTripId(new URLSearchParams('trip=church-parcel')) === 'church-parcel', 'recognises church-parcel');
  ok(mod.churchParcelTripId(new URLSearchParams('trip=church-parcel-climb')) === 'church-parcel-climb', 'recognises church-parcel-climb');
  ok(mod.startKindForTrip('church-parcel') === 'store' && mod.startKindForTrip('church-parcel-climb') === 'climb', 'startKindForTrip');
  for (const raw of ['', 'trip=quarry', 'trip=quarry-gate', 'trip=unknown', 'area=judique']) {
    const q = new URLSearchParams(raw);
    ok(mod.churchParcelTripId(q) === null, `ignores ${raw || '(empty)'}`);
    ok(mod.churchParcelParams(q) === q, `leaves ${raw || '(empty)'} untouched by identity`);
  }

  const expanded = mod.churchParcelParams(new URLSearchParams('trip=church-parcel&driveAt=620000,5080500,90&start=highway-19'));
  ok(expanded.get('area') === 'judique', 'expands area=judique');
  ok(expanded.get('vehicle') === 'sxs', 'defaults vehicle=sxs');
  ok(expanded.get('trip') === 'church-parcel', 'keeps trip key');
  ok(expanded.get('driveAt') === '620000,5080500,90', 'preserves driveAt across settings/weather reload');
  ok(!expanded.has('start'), 'clears conflicting start key');

  for (const variant of ['sxs', 'sxs-utility', 'sxs-crew', 'sxs-cabin']) {
    const q = mod.churchParcelParams(new URLSearchParams(`trip=church-parcel&vehicle=${variant}`));
    ok(q.get('vehicle') === variant && q.get('trip') === 'church-parcel', `keeps explicit SxS variant ${variant}`);
    const qCar = mod.churchParcelParams(new URLSearchParams(`trip=church-parcel&car=${variant}`));
    ok(qCar.get('car') === variant && qCar.get('trip') === 'church-parcel', `keeps explicit legacy ?car=${variant}`);
  }
  const wrongArea = mod.churchParcelParams(new URLSearchParams('trip=church-parcel&area=mabou'));
  ok(!wrongArea.has('trip') && wrongArea.get('area') === 'mabou', 'explicit non-judique area cancels trip');
  const wrongVeh = mod.churchParcelParams(new URLSearchParams('trip=church-parcel&vehicle=car'));
  ok(!wrongVeh.has('trip') && wrongVeh.get('vehicle') === 'car', 'explicit non-SxS vehicle cancels trip');
  for (const nonSxsCar of ['drone', 'bike', 'truck', 'horse', 'car']) {
    const q = mod.churchParcelParams(new URLSearchParams(`trip=church-parcel&car=${nonSxsCar}`));
    ok(!q.has('trip') && q.get('car') === nonSxsCar, `explicit legacy ?car=${nonSxsCar} cancels trip`);
  }
  const eraQuery = mod.churchParcelParams(new URLSearchParams('trip=church-parcel&era=1884'));
  ok(!eraQuery.has('trip') && eraQuery.get('era') === '1884', 'era=1884 cancels modern SxS trip');
  const eraPath = mod.churchParcelParams(new URLSearchParams('trip=church-parcel'), '1884');
  ok(!eraPath.has('trip'), 'siteEra=1884 (/judique-1884) cancels modern SxS trip');
  const eraPathWins = mod.churchParcelParams(new URLSearchParams('era=today&trip=church-parcel'), '1884');
  ok(!eraPathWins.has('trip'), 'path /judique-1884 takes precedence over ?era=today (matching readEra)');
  const mailExplicit = mod.churchParcelParams(new URLSearchParams('trip=church-parcel&mode=mail'));
  ok(mailExplicit.get('mode') === 'mail' && mailExplicit.get('trip') === 'church-parcel', 'preserves explicit mode=mail');

  // 1a. syncChurchParcelTripParams keeps in-place starts alive across Weather Apply and clears on end.
  const syncedCar = mod.syncChurchParcelTripParams(new URLSearchParams('vehicle=car&car=truck&driveAt=1,2,3'), 'church-parcel', 'sxs', true);
  ok(syncedCar.get('trip') === 'church-parcel', 'sync sets trip=church-parcel');
  ok(syncedCar.get('vehicle') === 'sxs', 'sync replaces contradicting vehicle=car with sxs');
  ok(!syncedCar.has('car'), 'sync removes contradicting legacy ?car=truck');
  ok(!syncedCar.has('driveAt'), 'sync clears stale driveAt on fresh recordable run');
  const syncedVariant = mod.syncChurchParcelTripParams(new URLSearchParams('site=just'), 'church-parcel-climb', 'sxs-utility', false);
  ok(syncedVariant.get('trip') === 'church-parcel-climb' && syncedVariant.get('vehicle') === 'sxs-utility', 'sync keeps non-default SxS variant');
  const syncedCleared = mod.syncChurchParcelTripParams(new URLSearchParams('trip=church-parcel&vehicle=sxs'), null);
  ok(!syncedCleared.has('trip') && syncedCleared.get('vehicle') === 'sxs', 'sync clears church-parcel trip on finish');
  const syncedQuarry = mod.syncChurchParcelTripParams(new URLSearchParams('trip=quarry'), null);
  ok(syncedQuarry.get('trip') === 'quarry', 'sync never deletes unrelated quarry trip');

  // 1b. bootChurchParcelParams & churchParcelAddress on mocked location/history (1884 path consistency + mail host mode=explore).
  const prevLoc = globalThis.location, prevHist = globalThis.history;
  try {
    let lastReplaced = null;
    globalThis.history = { state: null, replaceState(_s, _t, url) { lastReplaced = String(url); globalThis.location = new URL(url, globalThis.location); } };
    globalThis.location = new URL('https://justdrive.fakkeldy.ca/judique-1884?trip=church-parcel');
    const res1884 = mod.bootChurchParcelParams(new URLSearchParams(globalThis.location.search));
    ok(!res1884.has('trip'), 'boot on /judique-1884 cancels trip');
    ok(globalThis.location.pathname === '/judique-1884', '/judique-1884 pathname stays /judique-1884 (consistent on reload)');

    globalThis.location = new URL('https://justdrive.fakkeldy.ca/judique-1884?era=today&trip=church-parcel');
    const res1884Override = mod.bootChurchParcelParams(new URLSearchParams(globalThis.location.search));
    ok(!res1884Override.has('trip'), 'boot on /judique-1884?era=today&trip=church-parcel cancels trip');
    ok(globalThis.location.pathname === '/judique-1884', '/judique-1884?era=today stays on /judique-1884 so reload never switches era');

    globalThis.location = new URL('https://mmm.fakkeldy.ca/?area=judique&mode=explore&q=low');
    const exploreAddr = mod.churchParcelAddress('church-parcel');
    ok(exploreAddr.includes('mode=explore') && exploreAddr.includes('trip=church-parcel'), `mail host preserves mode=explore (${exploreAddr})`);
    const forcedExplore = mod.churchParcelAddress('church-parcel', 'explore');
    ok(forcedExplore.includes('mode=explore'), `forced explore mode preserved (${forcedExplore})`);
    globalThis.location = new URL('https://mmm.fakkeldy.ca/?area=judique&mode=mail');
    const mailAddr = mod.churchParcelAddress('church-parcel');
    ok(mailAddr.includes('mode=mail'), `mail host preserves mode=mail (${mailAddr})`);
    void lastReplaced;
  } finally {
    if (prevLoc === undefined) delete globalThis.location; else globalThis.location = prevLoc;
    if (prevHist === undefined) delete globalThis.history; else globalThis.history = prevHist;
  }

  // 2. Places entry & Just Drive forbidden-word / no-donation guard across ALL player-visible strings.
  const place = mod.churchParcelPlace();
  ok(place.id === 'church-parcel' && place.area === 'judique' && place.mission === 'church-parcel', 'Places entry identity and mission');
  const allStrings = [
    mod.PROMPT_TITLE,
    mod.PROMPT_TEXT,
    mod.OFF_SXS_HUD_LINE,
    place.name,
    place.note,
    ...['touch', 'keyboard', 'gamepad'].flatMap(d => [mod.pickupButtonLabel(false, d), mod.pickupButtonLabel(true, d)]),
    ...['snug', 'rattled', 'crooked'].flatMap(tier => {
      const c = mod.completionCardCopy(tier, 425, 410, false, true);
      const cNew = mod.completionCardCopy(tier, 390, 390, true, true);
      const cUnrec = mod.completionCardCopy(tier, 12, null, false, false);
      ok(!cUnrec.lines.join(' ').includes('best'), 'non-recordable run omits best text');
      return [c.tag, c.title, ...c.lines, c.primary, c.secondary, ...cNew.lines, ...cUnrec.lines, mod.parcelTierLabel(tier)];
    }),
    ...(() => {
      const d = mod.drownedCardCopy();
      return [d.tag, d.title, ...d.lines, d.primary, d.secondary];
    })(),
  ];
  const synthRoute = {
    points: [{ x: 0, z: 0 }, { x: 0, z: 60 }, { x: 14000, z: 0 }],
    cumulative: [0, 60, 14060],
    length: 14060,
    turnAt: 60,
    roughAt: 4860,
    trackAt: 12000,
    destination: { x: 14000, z: 0 },
  };
  for (const [along, remaining, off] of [[10, 14050, 2], [2000, 12060, 2], [6000, 8060, 2], [12500, 1560, 2], [13900, 160, 2], [5000, 2500, 600]]) {
    allStrings.push(mod.parcelHudLine(synthRoute, { along, remaining, offRouteDist: off }, 125, 'snug'));
  }
  for (const text of allStrings) {
    ok(!FORBIDDEN_JUST.test(text), `Just Drive forbidden word in: ${text}`);
    ok(!FORBIDDEN_EXTRA.test(text), `no donation/postal mark in: ${text}`);
  }

  // 3. Mount positions for all four SxS variants + fallback.
  for (const id of ['sxs', 'sxs-utility', 'sxs-crew', 'sxs-cabin', 'sxs-custom']) {
    const m = mod.parcelMountFor(id);
    ok(Number.isFinite(m.x) && m.y > 0.8 && m.y < 2.2 && m.z > 0.5 && m.z < 2.0, `mount valid for ${id}`);
  }

  // 4. Separate store vs climb best-time persistence (including blocked storage).
  ok(mod.formatMissionClock(0) === '0:00' && mod.formatMissionClock(65) === '1:05' && mod.formatMissionClock(600) === '10:00', 'clock format');
  ok(mod.formatDistance(15860) === '15.9 km' && mod.formatDistance(146) === '150 m', 'distance format');
  const mem = new Map();
  const store = () => ({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
  ok(mod.readChurchParcelBest('store', store) === null && mod.readChurchParcelBest('climb', store) === null, 'empty bests are null');
  const firstStore = mod.recordChurchParcelBest(512.4, 'store', store);
  ok(firstStore.best === 512.4 && firstStore.isNewBest === true, 'records first store best');
  const firstClimb = mod.recordChurchParcelBest(180.5, 'climb', store);
  ok(firstClimb.best === 180.5 && firstClimb.isNewBest === true, 'records climb best independently');
  ok(mod.readChurchParcelBest('store', store) === 512.4 && mod.readChurchParcelBest('climb', store) === 180.5, 'store and climb bests stay isolated');
  const slowerStore = mod.recordChurchParcelBest(600, 'store', store);
  ok(slowerStore.best === 512.4 && slowerStore.isNewBest === false, 'slower store run keeps previous store best');
  const fasterStore = mod.recordChurchParcelBest(450.2, 'store', store);
  ok(fasterStore.best === 450.2 && fasterStore.isNewBest === true, 'faster store run updates store best');
  ok(mod.readChurchParcelBest('climb', store) === 180.5, 'updating store best preserves climb best');
  const blocked = () => ({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
  ok(mod.readChurchParcelBest('store', blocked) === null, 'blocked storage read returns null');
  ok(mod.recordChurchParcelBest(320, 'store', blocked).best === 320, 'blocked storage write never throws');

  // 5. State machine: pickup prompt, dismiss/re-arm, SxS-only carry/drop-off/water, rattle tiers.
  const village = [617134.985, 5081420.851];
  const st = new mod.ChurchParcelState(village);
  const storeAt = st.storeSpot;
  const churchAt = st.churchSpot;

  st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 6, vy: 0, airborne: false, sunk: 0, rideKind: 'car', active: true });
  ok(!st.pickupPrompt, 'no pickup prompt while driving fast');
  for (const rideKind of ['bike', 'horse', 'drone']) {
    st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind, active: true });
    ok(!st.pickupPrompt, `no pickup prompt for ${rideKind}`);
  }
  st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 0.4, vy: 0, airborne: false, sunk: 0, rideKind: 'car', active: true });
  ok(st.pickupPrompt, 'pickup prompt opens when slowed outside store');
  st.dismissPickup();
  st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind: 'car', active: true });
  ok(!st.pickupPrompt, 'dismissed prompt stays hidden at store');
  st.update(0.1, { x: storeAt.x + mod.STORE_REARM_RADIUS + 5, z: storeAt.z, speed: 5, vy: 0, airborne: false, sunk: 0, rideKind: 'car', active: true });
  st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs', active: true });
  ok(st.pickupPrompt, 'pickup prompt re-arms after driving away and returning');

  st.start('store', true);
  ok(st.phase === 'active' && st.tier === 'snug' && !st.pickupPrompt, 'start sets active snug');
  st.update(0.1, { x: storeAt.x, z: storeAt.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs', active: false });
  ok(st.elapsed === 0, 'inactive frame adds no elapsed time');

  // Switching to a non-SxS fleet member (bike or truck) cannot deliver OR drown the parcel.
  for (const otherRide of ['bike', 'truck', 'car']) {
    for (let i = 0; i < 6; i++) {
      const ev = st.update(0.1, { x: churchAt.x, z: churchAt.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind: otherRide, active: true });
      ok(ev.kind === 'none', `${otherRide} cannot drop off the SxS parcel`);
    }
    const drownOther = st.update(0.1, { x: storeAt.x + 100, z: storeAt.z, speed: 0, vy: 0, airborne: false, sunk: 1, rideKind: otherRide, active: true });
    ok(drownOther.kind === 'none' && st.phase === 'active', `${otherRide} in water does not drown the SxS parcel`);
  }

  for (let i = 0; i < 6; i++) {
    st.update(0.05, { x: storeAt.x + 100, z: storeAt.z, speed: 15, vy: -7, airborne: true, sunk: 0, rideKind: 'sxs', active: true, surfaceName: 'rough gravel' });
    const ev = st.update(0.05, { x: storeAt.x + 101, z: storeAt.z, speed: 15, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs', active: true, surfaceName: 'rough gravel' });
    ok(ev.kind === 'none', 'hard landing never fails the mission');
  }
  ok(st.rattle >= mod.RATTLE_HIGH && st.tier === 'crooked', `hard landings rattle shortbread (${st.rattle.toFixed(1)}, ${st.tier})`);

  for (let i = 0; i < 6; i++) {
    const ev = st.update(0.1, { x: churchAt.x, z: churchAt.z, speed: mod.DROPOFF_MAX_SPEED + 2, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs', active: true });
    ok(ev.kind === 'none', 'high-speed flyby at church does not drop off');
  }
  let delivered = false;
  for (let i = 0; i < 5; i++) {
    const ev = st.update(0.1, { x: churchAt.x + 2, z: churchAt.z + 2, speed: 0.2, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs', active: true });
    if (ev.kind === 'delivered') { delivered = true; break; }
  }
  ok(delivered && st.phase === 'delivered', 'calm stop at church steps in SxS completes delivery');

  const lotState = new mod.ChurchParcelState(village);
  lotState.start('climb', true);
  const churchSite = new ChurchSite(village);
  const lotMid = churchSite.world(15, 11.5);
  ok(mod.inChurchLot(lotMid.x, lotMid.z, village), 'gravel lot midpoint is inChurchLot');
  let lotDelivered = false;
  for (let i = 0; i < 5; i++) {
    if (lotState.update(0.1, { x: lotMid.x, z: lotMid.z, speed: 0, vy: 0, airborne: false, sunk: 0, rideKind: 'sxs-utility', active: true }).kind === 'delivered') {
      lotDelivered = true;
      break;
    }
  }
  ok(lotDelivered, 'calm stop on church gravel lot in SxS variant completes delivery');

  const wet = new mod.ChurchParcelState(village);
  wet.start('store', true);
  ok(wet.recordable === true, 'fresh run starts recordable');
  wet.markUnrecordable();
  ok(wet.recordable === false, 'markUnrecordable excludes shortened Start-where-I-am run');
  const wetEv = wet.update(0.05, { x: storeAt.x + 200, z: storeAt.z, speed: 1, vy: 0, airborne: false, sunk: 0.5, rideKind: 'sxs', active: true });
  ok(wetEv.kind === 'drowned' && wet.phase === 'drowned', 'sinking SxS triggers drowned soft fail');

  return checks;
}

const baseChecks = verifyRules({
  CHURCH_DROPOFF_RADIUS,
  CHURCH_PARCEL_STORAGE_KEY,
  CLIMB_START,
  ChurchParcelState,
  DROPOFF_HOLD_SECONDS,
  DROPOFF_MAX_SPEED,
  OFF_SXS_HUD_LINE,
  PICKUP_MAX_SPEED,
  PROMPT_TEXT,
  PROMPT_TITLE,
  RATTLE_HIGH,
  RATTLE_MID,
  STORE_PICKUP_RADIUS,
  STORE_REARM_RADIUS,
  STORE_START,
  bootChurchParcelParams,
  buildChurchParcelRoute,
  churchParcelAddress,
  churchParcelDropWorld,
  churchParcelParams,
  churchParcelPlace,
  churchParcelTripId,
  churchStepsWorld,
  climbStartPose,
  completionCardCopy,
  drownedCardCopy,
  formatDistance,
  formatMissionClock,
  inChurchLot,
  parcelHudLine,
  parcelMountFor,
  parcelRouteProgress,
  parcelTierLabel,
  parcelTierOf,
  pickupButtonLabel,
  readChurchParcelBest,
  recordChurchParcelBest,
  startKindForTrip,
  storePickupWorld,
  storeStartPose,
  syncChurchParcelTripParams,
  tripIdForStartKind,
});

// 6. Integration & hygiene source guards.
const mainSrc = readFileSync(resolve('web/src/main.ts'), 'utf8');
const gamepadSrc = readFileSync(resolve('web/src/gamepad.ts'), 'utf8');
const placesUiSrc = readFileSync(resolve('web/src/places-ui.ts'), 'utf8');
const parcelSrc = readFileSync(resolve('web/src/church-parcel.ts'), 'utf8');

assert.ok(!/^import\s+[^t].*['"]\.\/church-parcel['"]/m.test(mainSrc), 'main.ts must not eagerly import ./church-parcel');
assert.ok(/AREA\.church[^;\n]*import\(['"]\.\/church-parcel['"]\)/.test(mainSrc), 'main.ts lazy-loads ./church-parcel only for AREA.church');
assert.ok(/expose\(\{\s*churchParcel\s*\},\s*false\)/.test(mainSrc), 'churchParcel dev hook is non-enumerable');
assert.ok(/if\s*\(churchParcel\?\.promptVisible\)\s*\{\s*ev\.preventDefault\(\);\s*churchParcel\.acceptPickup\(\);\s*return;\s*\}/.test(mainSrc), 'Enter consumes pickup prompt even if swap fails (never ends mail shift)');
assert.ok(/if\s*\(churchParcel\?\.promptVisible\)\s*churchParcel\.acceptPickup\(\);\s*else\s+if\s*\(mailMode\)/.test(mainSrc), 'gamepad Y activates pickup prompt before throwing mail');
assert.ok(/churchParcelAddress\('church-parcel',\s*'explore'\)/.test(mainSrc), 'Places fallback preserves explore mode on mail host');
assert.ok(/shift\.clockHold\s*=\s*started\s*&&\s*!!\s*\(churchParcel\?\.active\s*\|\|\s*churchParcel\?\.modalBusy\)/.test(mainSrc), 'mail shift holds only closing clock while church parcel mission or modal is active');
assert.ok(/startHere\([\s\S]{0,600}churchParcel\?\.markUnrecordable\(\)/.test(mainSrc), 'Start where I am marks active mission non-recordable');
assert.ok(/#churchParcelModal/.test(gamepadSrc), 'gamepad MENUS registers #churchParcelModal');
assert.ok(/if\(place\.mission\)\{this\.close\(false\);this\.actions\.startMission\?\.\(place\.mission\);return;\}/.test(placesUiSrc), 'places-ui dispatches mission click via startMission');
assert.ok(/removeEventListener\('focusin',\s*this\.onDocumentFocusIn\)/.test(parcelSrc) && /this\.styleEl\.remove\(\)/.test(parcelSrc) && /if\s*\(this\.disposed/.test(parcelSrc), 'ChurchParcelMission.dispose cleans up focusin listener, style element and guards pending callbacks');

// 7. Real baked Judique roads & ChurchSite solid clearance (skipped cleanly in CI when data/ is absent).
const judiqueManifestPath = resolve('data/baked/areas/judique/manifest.json');
const judiqueRoadsPath = resolve('data/baked/areas/judique/roads.json');
let landSummary = 'SKIP (no data/baked/areas/judique)';
if (existsSync(judiqueManifestPath) && existsSync(judiqueRoadsPath)) {
  const manifest = JSON.parse(readFileSync(judiqueManifestPath, 'utf8'));
  const rawRoads = JSON.parse(readFileSync(judiqueRoadsPath, 'utf8')).roads;
  const village = manifest.village;
  const worldRoads = rawRoads.map(r => ({
    ...r,
    pts: r.pts.map(([e, n]) => [e - village[0], village[1] - n]),
  }));
  const route = buildChurchParcelRoute(worldRoads, village);
  assert.ok(route.length > 15500 && route.length < 16300, `Judique route length ~15.9 km (got ${route.length.toFixed(0)} m)`);
  assert.ok(route.points.length >= 200 && route.points.length <= 1200, `decimated polyline points (${route.points.length})`);
  assert.ok(route.turnAt > 40 && route.turnAt < 100, `turn onto River Denys Road ~64 m (got ${route.turnAt.toFixed(1)} m)`);
  assert.ok(route.trackAt > 11500 && route.trackAt < 12600, `track transition ~12.1 km (got ${route.trackAt.toFixed(0)} m)`);

  const atStore = parcelRouteProgress(route, storeStartPose(village).x, storeStartPose(village).z);
  const atClimb = parcelRouteProgress(route, climbStartPose(village).x, climbStartPose(village).z);
  const atChurch = parcelRouteProgress(route, churchStepsWorld(village).x, churchStepsWorld(village).z);
  assert.ok(atStore.remaining > 15500 && atStore.offRouteDist < 5, 'store start sits on route start');
  assert.ok(atClimb.remaining > 3800 && atClimb.remaining < 4600 && atClimb.offRouteDist < 20, `climb start ~4.2 km left (got ${atClimb.remaining.toFixed(0)} m)`);
  assert.ok(atChurch.remaining < 5 && atChurch.offRouteDist < 5, 'church steps sit at route end');

  const altX = 631200 - village[0], altZ = village[1] - 5076600;
  const atAlt = parcelRouteProgress(route, altX, altZ);
  assert.ok(atAlt.offRouteDist > 250 && Math.abs(atAlt.remaining - Math.hypot(route.destination.x - altX, route.destination.z - altZ)) < 1,
    'alternate mountain road approach reports direct distance');

  const churchSite = new ChurchSite(village);
  const dropSpot = churchParcelDropWorld(village);
  assert.ok(pointClearOfSolids(dropSpot.x, dropSpot.z, 0.32, churchSite.solids), 'delivered parcel clears all ChurchSite solids');
  landSummary = `route=${(route.length / 1000).toFixed(2)}km (${route.points.length} pts), climb=${(atClimb.remaining / 1000).toFixed(2)}km, dropSpot clear of ${churchSite.solids.length} solids`;
}

console.log(`PASS church-parcel rules (${baseChecks} checks, ${landSummary})`);

if (process.argv.includes('--mutations')) {
  const rulesPath = resolve('web/src/church-parcel-rules.ts');
  const rulesSrc = readFileSync(rulesPath, 'utf8');
  const mutants = [
    {
      name: 'skip-contradictory-ride-cancel',
      from: '(explicitRide && !isSideBySideId(explicitRide))',
      to: 'false',
    },
    {
      name: 'skip-1884-cancel',
      from: "era === '1884'",
      to: 'false',
    },
    {
      name: 'prefer-query-era-over-path',
      from: "const era = siteEra ?? params.get('era') ?? null;",
      to: "const era = params.get('era') ?? siteEra ?? null;",
    },
    {
      name: 'skip-sync-trip-set',
      from: "next.set('trip', trip);",
      to: '/* skip trip sync */',
    },
    {
      name: 'allow-non-sxs-dropoff',
      from: 'if (!isSideBySideId(probe.rideKind)) {',
      to: 'if (false && !isSideBySideId(probe.rideKind)) {',
    },
    {
      name: 'skip-water-soft-fail',
      from: 'if (probe.sunk > 0) {',
      to: 'if (false && probe.sunk > 0) {',
    },
    {
      name: 'allow-high-speed-dropoff',
      from: 'Math.abs(probe.speed) <= DROPOFF_MAX_SPEED',
      to: 'true',
    },
    {
      name: 'inject-just-drive-forbidden-word',
      from: 'A box of choir hymnals',
      to: 'A delivery box of choir hymnals',
    },
    {
      name: 'merge-store-and-climb-bests',
      from: "readBestMap(storage)[kind] ?? null",
      to: "readBestMap(storage).store ?? null",
    },
  ];
  for (const m of mutants) {
    assert.ok(rulesSrc.includes(m.from), `mutant anchor present: ${m.name}`);
    const edited = rulesSrc.replace(m.from, m.to);
    const built = await build({
      stdin: { contents: edited, resolveDir: resolve('web/src'), loader: 'ts' },
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
    });
    const mod = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
    let failed = false;
    try {
      verifyRules(mod, m.name);
    } catch {
      failed = true;
    }
    assert.ok(failed, `mutant survived: ${m.name}`);
  }
  console.log(`PASS ${mutants.length} church-parcel mutations rejected`);
}
