// Pure rules + mutation check for the Highland bull painting side quest (#1676).
// Runs in clean-clone CI without data/; also checks real baked Mabou Mines Road when data/baked exists.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import * as rules from '../web/src/bull-paint-rules.ts';
import { chooseMode } from '../web/src/mode.ts';
import { vehicleChoice } from '../web/src/vehicle-choice.ts';
import { PAINTER, painterPose } from '../web/src/painter-rules.ts';
import { SceneRoad } from '../web/src/road-scene-rules.ts';

const ROOT = resolve(import.meta.dirname, '..');
const MAIL_WORDS = /\b(mail|post|route|shift|carrier|delivery|flyers?)\b/i;

function makeMemoryStorage(opts = {}) {
  const map = new Map();
  let calls = 0;
  return {
    getItem(k) {
      if (opts.throwRead) throw new Error('blocked');
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      calls++;
      if (opts.throwWrite) throw new Error('quota');
      if (opts.throwFirstWrite && calls === 1) throw new Error('quota');
      map.set(k, String(v));
    },
  };
}

function syntheticRoad() {
  // Straight N-S gravel road at x=0, halfWidth=2.6, length 200 m (z from 0 to -200).
  const pts = [];
  for (let i = 0; i <= 20; i++) pts.push([0, -i * 10]);
  return { id: 55, halfWidth: 2.6, kind: 3, pts };
}

function verify(m, label = 'base') {
  const {
    BULL_PAINT,
    BullPaintSessionState,
    bootBullPaintParams,
    bullHeadTurnAt,
    bullPaintAvailable,
    bullPaintParams,
    bullPalette,
    bullPromptCopy,
    computeEaselStance,
    galleryStorageKey,
    isAllowedGalleryDataUrl,
    isBullPaintTrip,
    isSafeEaselStance,
    painterComment,
    passingVehicleDustsPaint,
    readGallery,
    removeFromGallery,
    saveToGallery,
    suggestTitle,
    titlePool,
  } = m;

  // 1. Availability gates
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: 'today', bare: false, drone: false, tour: false, multiplayer: false }), true, `${label}: modern Mabou available`);
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: '1884', bare: false, drone: false, tour: false, multiplayer: false }), false, `${label}: 1884 excluded`);
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: 'today', bare: false, drone: false, tour: false, multiplayer: true }), false, `${label}: multiplayer excluded`);
  assert.equal(bullPaintAvailable({ areaId: 'judique', era: 'today', bare: false, drone: false, tour: false, multiplayer: false }), false, `${label}: non-Mabou excluded`);
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: 'today', bare: false, drone: true, tour: false, multiplayer: false }), false, `${label}: drone excluded`);
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: 'today', bare: false, drone: false, tour: true, multiplayer: false }), false, `${label}: tour excluded`);
  assert.equal(bullPaintAvailable({ areaId: 'mabou', era: 'today', bare: true, drone: false, tour: false, multiplayer: false }), false, `${label}: bare excluded`);

  // Trip URL helper & boot canonicalisation
  assert.equal(isBullPaintTrip(new URLSearchParams('trip=paint-bull')), true, `${label}: trip=paint-bull`);
  assert.equal(isBullPaintTrip(new URLSearchParams('trip=church-parcel')), false, `${label}: other trip ignored`);
  {
    const bare = bullPaintParams(new URLSearchParams('trip=paint-bull'));
    assert.equal(bare.get('trip'), 'paint-bull', `${label}: bare bull trip kept`);
    assert.equal(bare.get('vehicle'), 'car', `${label}: bare bull trip defaults to car so saved drone never blocks it`);
    const withSxs = bullPaintParams(new URLSearchParams('trip=paint-bull&vehicle=sxs&start=mabou-harbour-road'));
    assert.equal(withSxs.get('trip'), 'paint-bull', `${label}: explicit sxs keeps bull trip`);
    assert.equal(withSxs.get('vehicle'), 'sxs', `${label}: explicit sxs preserved`);
    assert.equal(withSxs.has('start'), false, `${label}: conflicting start cleared`);
    const badArea = bullPaintParams(new URLSearchParams('trip=paint-bull&area=judique'));
    assert.equal(badArea.has('trip'), false, `${label}: non-Mabou area cancels bull trip`);
    const badEra = bullPaintParams(new URLSearchParams('trip=paint-bull&era=1884'));
    assert.equal(badEra.has('trip'), false, `${label}: 1884 era cancels bull trip`);
    const badDrone = bullPaintParams(new URLSearchParams('trip=paint-bull&vehicle=drone'));
    assert.equal(badDrone.has('trip'), false, `${label}: explicit drone cancels bull trip`);
    const badHorse = bullPaintParams(new URLSearchParams('trip=paint-bull&vehicle=horse'));
    assert.equal(badHorse.has('trip'), false, `${label}: explicit horse cancels bull trip`);
    const unrelated = new URLSearchParams('mode=explore&vehicle=drone');
    assert.strictEqual(bullPaintParams(unrelated), unrelated, `${label}: unrelated query untouched`);

    const savedLoc = globalThis.location;
    const savedHist = globalThis.history;
    try {
      let replaced = '';
      globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull', hash: '' };
      globalThis.history = { state: null, replaceState(_s, _t, u) { replaced = String(u); } };
      const booted = bootBullPaintParams(new URLSearchParams('trip=paint-bull'));
      assert.equal(booted.get('vehicle'), 'car', `${label}: boot sets vehicle=car`);
      assert.equal(replaced, '/?trip=paint-bull&vehicle=car', `${label}: boot canonicalises mail host URL`);

      replaced = '';
      globalThis.location = { hostname: 'justdrive.fakkeldy.ca', pathname: '/judique', search: '?trip=paint-bull', hash: '' };
      const bootedJust = bootBullPaintParams(new URLSearchParams('trip=paint-bull'));
      assert.equal(bootedJust.get('trip'), 'paint-bull', `${label}: boot keeps bull trip on Just Drive`);
      assert.equal(replaced, '/mabou?trip=paint-bull&vehicle=car', `${label}: boot routes Just Drive to /mabou`);

      replaced = '';
      globalThis.location = { hostname: 'justdrive.fakkeldy.ca', pathname: '/mabou-1884', search: '?trip=paint-bull', hash: '' };
      const booted1884 = bootBullPaintParams(new URLSearchParams('trip=paint-bull'));
      assert.equal(booted1884.has('trip'), false, `${label}: boot cancels bull trip on 1884 path`);
    } finally {
      if (savedLoc === undefined) delete globalThis.location; else globalThis.location = savedLoc;
      if (savedHist === undefined) delete globalThis.history; else globalThis.history = savedHist;
    }
  }

  // 2. Mode-separated gallery keys & controller Y badge
  assert.notEqual(galleryStorageKey(true), galleryStorageKey(false), `${label}: mail and explore use separate gallery keys`);
  assert.match(bullPromptCopy(false, 'gamepad').action, /· Y$/, `${label}: gamepad prompt advertises Y button`);

  // 3. Safe easel stance on synthetic road (bull at x=-5.3, z=-100)
  const synth = syntheticRoad();
  const stance = computeEaselStance(synth, { x: -5.3, z: -100 });
  assert.equal(isSafeEaselStance(stance), true, `${label}: synthetic stance safe`);
  assert.ok(stance.roadDist >= synth.halfWidth + BULL_PAINT.minRoadClearance, `${label}: clear of gravel road`);
  assert.ok(stance.side > 0, `${label}: easel on uphill side opposite seaward bull`);
  assert.ok(stance.distToBull >= 8 && stance.distToBull <= 18, `${label}: good portrait distance (${stance.distToBull.toFixed(1)} m)`);

  // Unsafe stance rejected (on the road or on the guardrail side)
  assert.equal(isSafeEaselStance({ ...stance, roadDist: 1.0, side: 1.0 }), false, `${label}: on-road stance rejected`);
  assert.equal(isSafeEaselStance({ ...stance, side: -4.2 }), false, `${label}: guardrail-side stance rejected`);

  // Places jump distance to bull is inside startRange
  const placeDist = Math.hypot(BULL_PAINT.placeSpawn.e - BULL_PAINT.bullEast, BULL_PAINT.placeSpawn.n - BULL_PAINT.bullNorth);
  assert.ok(placeDist <= BULL_PAINT.startRange, `${label}: highland-bull Places jump (${placeDist.toFixed(1)} m) inside startRange`);

  // 4. Start range, speed, dismiss, leave and resume state machine
  const s = new BullPaintSessionState();
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: 14, speed: 0, blocked: false, shiftEnded: false }), true, `${label}: stopped in range shows prompt`);
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: BULL_PAINT.startRange + 2, speed: 0, blocked: false, shiftEnded: false }), false, `${label}: out of range hides prompt`);
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: 14, speed: BULL_PAINT.maxSpeed + 0.5, blocked: false, shiftEnded: false }), false, `${label}: moving too fast hides prompt`);
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: 14, speed: 0, blocked: true, shiftEnded: false }), false, `${label}: blocked UI hides prompt`);
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: 14, speed: 0, blocked: false, shiftEnded: true }), false, `${label}: shift ended hides prompt`);

  // Dismiss and re-arm after driving away
  s.dismiss();
  assert.equal(s.shouldShowPrompt({ available: true, distToBull: 14, speed: 0, blocked: false, shiftEnded: false }), false, `${label}: dismissed hides prompt`);
  s.updateDistance(20);
  assert.equal(s.dismissed, true, `${label}: stays dismissed near bull`);
  s.updateDistance(BULL_PAINT.dismissClearRange + 1);
  assert.equal(s.dismissed, false, `${label}: driving away re-arms prompt`);
  s.dismiss();
  s.clearDismissed();
  assert.equal(s.dismissed, false, `${label}: Places jump clears dismissal`);

  // Leave blank vs leave mid-painting & resume
  s.openEasel();
  assert.equal(s.open, true);
  assert.equal(s.canFinish(), false, `${label}: blank canvas cannot finish`);
  s.leaveEasel(false);
  assert.equal(s.open, false);
  assert.equal(s.hasDraft, false, `${label}: blank leave creates no draft`);

  s.openEasel();
  s.recordStroke(0.02);
  s.recordStroke(0.18);
  assert.equal(s.canFinish(), true, `${label}: painted canvas can finish`);
  s.leaveEasel(false);
  assert.equal(s.open, false);
  assert.equal(s.hasDraft, true, `${label}: mid-painting leave preserves draft for resume`);
  assert.equal(s.strokes, 2);

  // Resume preserves strokes; finish clears draft and increments completedCount
  s.openEasel();
  assert.equal(s.strokes, 2, `${label}: resume keeps stroke count`);
  s.leaveEasel(true);
  assert.equal(s.open, false);
  assert.equal(s.hasDraft, false);
  assert.equal(s.strokes, 0);
  assert.equal(s.completedCount, 1);

  // Shift closing time closes easel cleanly and keeps draft resumable into the next shift
  s.openEasel();
  s.recordStroke(0.15);
  s.closeForShiftEnd();
  assert.equal(s.open, false);
  assert.equal(s.hasDraft, true);
  assert.equal(s.shiftEndedClosed, true);

  // Next shift resets transient state while keeping the interrupted draft resumable
  s.resetForNewShift();
  assert.equal(s.open, false);
  assert.equal(s.hasDraft, true, `${label}: interrupted draft survives into next shift`);
  assert.equal(s.strokes, 1);
  assert.equal(s.dustHits, 0);
  s.discardDraft();
  assert.equal(s.hasDraft, false);
  assert.equal(s.strokes, 0);

  // 5. Passing vehicle gravel dust rule (reusing painterDust)
  assert.equal(passingVehicleDustsPaint({ speed: 12, distance: 8, roadDistance: 1.0, halfWidth: 2.6, kind: 3, wetWeather: false, strokes: 3 }), true, `${label}: fast gravel pass dusts wet paint`);
  assert.equal(passingVehicleDustsPaint({ speed: 6, distance: 8, roadDistance: 1.0, halfWidth: 2.6, kind: 3, wetWeather: false, strokes: 3 }), false, `${label}: slow pass leaves no dust`);
  assert.equal(passingVehicleDustsPaint({ speed: 12, distance: 20, roadDistance: 1.0, halfWidth: 2.6, kind: 3, wetWeather: false, strokes: 3 }), false, `${label}: distant pass leaves no dust`);
  assert.equal(passingVehicleDustsPaint({ speed: 12, distance: 8, roadDistance: 1.0, halfWidth: 2.6, kind: 1, wetWeather: false, strokes: 3 }), false, `${label}: paved road leaves no gravel dust`);
  assert.equal(passingVehicleDustsPaint({ speed: 12, distance: 8, roadDistance: 1.0, halfWidth: 2.6, kind: 3, wetWeather: true, strokes: 3 }), false, `${label}: wet weather suppresses dry dust`);
  assert.equal(passingVehicleDustsPaint({ speed: 12, distance: 8, roadDistance: 1.0, halfWidth: 2.6, kind: 3, wetWeather: false, strokes: 0 }), false, `${label}: blank canvas has no wet paint`);

  // 6. Head turn schedule varies smoothly over time
  const h0 = bullHeadTurnAt(0), h1 = bullHeadTurnAt(10), h2 = bullHeadTurnAt(23);
  assert.ok(Math.abs(h1 - h0) > 0.2 && Math.abs(h2 - h0) > 0.2 && h1 * h2 < 0, `${label}: bull turns head both ways while posing`);

  // 7. Palette & Just Drive brand isolation (zero mail words when mailMode === false)
  assert.equal(bullPalette(false).length, 7);
  assert.equal(bullPalette(true)[6].name, 'Hat Red');
  assert.equal(bullPalette(false)[6].name, 'Barn Red');
  for (const device of ['keyboard', 'touch', 'gamepad']) {
    for (const resuming of [false, true]) {
      const c = bullPromptCopy(resuming, device);
      assert.doesNotMatch(`${c.heading} ${c.text} ${c.action} ${c.dismiss}`, MAIL_WORDS, `${label}: prompt free of mail words`);
    }
  }
  for (const hatOn of [false, true]) {
    for (const dustHits of [0, 1]) {
      for (const t of titlePool({ hatOn, dustHits, mailMode: false })) {
        assert.doesNotMatch(t, MAIL_WORDS, `${label}: explore title "${t}" free of mail words`);
      }
      for (let seed = 0; seed < 8; seed++) {
        for (const coverage of [0.15, 0.7]) {
          for (const painterPresent of [false, true]) {
            const line = painterComment({ hatOn, dustHits, mailMode: false, painterPresent, coverage, seed });
            assert.doesNotMatch(line, MAIL_WORDS, `${label}: explore comment "${line}" free of mail words`);
          }
        }
      }
    }
  }
  assert.notEqual(suggestTitle({ hatOn: true, dustHits: 0, mailMode: false, seed: 1 }), suggestTitle({ hatOn: false, dustHits: 0, mailMode: false, seed: 1 }), `${label}: hat title distinct`);
  assert.match(painterComment({ hatOn: true, dustHits: 0, mailMode: false, painterPresent: false, coverage: 0.6, seed: 1 }), /hat/i, `${label}: hat comment mentions hat`);
  assert.match(painterComment({ hatOn: false, dustHits: 1, mailMode: false, painterPresent: false, coverage: 0.6, seed: 1 }), /dust/i, `${label}: dust comment mentions dust`);

  // 8. Bounded mode-separated local-storage gallery + strict JPEG/PNG data-URL filter + blocked-storage memory fallback
  const mem = makeMemoryStorage();
  const exploreKey = galleryStorageKey(false);
  const mailKey = galleryStorageKey(true);
  let lastSaved = [];
  for (let i = 1; i <= 5; i++) {
    lastSaved = saveToGallery(mem, { id: `p${i}`, title: `Study ${i}`, date: '2026-12-12', comment: 'Good.', hat: false, dataUrl: 'data:image/jpeg;base64,AAAA' }, exploreKey).entries;
  }
  assert.equal(lastSaved.length, BULL_PAINT.maxSavedGallery, `${label}: saveToGallery caps write at ${BULL_PAINT.maxSavedGallery}`);
  const saved = readGallery(mem, exploreKey);
  assert.equal(saved.length, BULL_PAINT.maxSavedGallery, `${label}: gallery capped at ${BULL_PAINT.maxSavedGallery}`);
  assert.equal(saved[0].id, 'p5', `${label}: newest first`);
  assert.equal(readGallery(mem, mailKey).length, 0, `${label}: mail gallery isolated from explore gallery`);
  assert.equal(removeFromGallery(mem, 'p5', exploreKey).entries.length, BULL_PAINT.maxSavedGallery - 1, `${label}: remove works`);
  // Reject non-image and SVG dataUrls
  assert.equal(isAllowedGalleryDataUrl('data:image/jpeg;base64,AAAA'), true);
  assert.equal(isAllowedGalleryDataUrl('data:image/png;base64,AAAA'), true);
  assert.equal(isAllowedGalleryDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false, `${label}: SVG data URL rejected`);
  saveToGallery(mem, { id: 'bad', title: 'Bad', date: '2026-12-12', comment: 'No', hat: false, dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, exploreKey);
  assert.ok(!readGallery(mem, exploreKey).some(x => x.id === 'bad'), `${label}: SVG URL rejected on save`);
  // Read succeeds with old row, write throws: in-memory save and removal remain authoritative when preferFallback is used
  const readOnlyMem = makeMemoryStorage();
  saveToGallery(readOnlyMem, { id: 'old1', title: 'Old', date: '2026-12-12', comment: 'Ok', hat: false, dataUrl: 'data:image/jpeg;base64,AA' }, exploreKey);
  const roProxy = { getItem: k => readOnlyMem.getItem(k), setItem() { throw new Error('quota'); } };
  const addRes = saveToGallery(roProxy, { id: 'new1', title: 'New', date: '2026-12-12', comment: 'Ok', hat: false, dataUrl: 'data:image/jpeg;base64,AA' }, exploreKey, []);
  assert.equal(addRes.persisted, false, `${label}: write failure reported`);
  assert.equal(addRes.entries.length, 2, `${label}: new entry kept in memory after write failure`);
  const remRes = removeFromGallery(roProxy, 'old1', exploreKey, addRes.entries, true);
  assert.equal(remRes.persisted, false, `${label}: remove write failure reported`);
  assert.deepEqual(remRes.entries.map(e => e.id), ['new1'], `${label}: removed entry does not reappear in memory`);
  const memFallback = [{ id: 'mem1', title: 'In Memory', date: '2026-12-12', comment: 'Ok', hat: false, dataUrl: 'data:image/jpeg;base64,AA' }];
  assert.equal(readGallery(makeMemoryStorage({ throwRead: true }), exploreKey, memFallback).length, 1, `${label}: blocked read preserves in-memory fallback`);
}

verify(rules, 'base');

// Real baked Mabou Mines Road verification (skips cleanly on clean-clone CI without data/)
const manifestPath = resolve(ROOT, 'data/baked/terrain/manifest.json');
const roadsPath = resolve(ROOT, 'data/baked/terrain/roads.json');
if (existsSync(manifestPath) && existsSync(roadsPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const roads = JSON.parse(readFileSync(roadsPath, 'utf8')).roads;
  const [ve, vn] = manifest.village;
  const rawRoad = roads.find(r => r.id === 55) ?? roads.find(r => r.name === 'Mabou Mines Road');
  assert.ok(rawRoad, 'baked Mabou Mines Road found');
  const worldRoad = {
    id: rawRoad.id,
    halfWidth: rawRoad.halfWidth,
    kind: rawRoad.kind,
    pts: rawRoad.pts.map(([e, n]) => [e - ve, vn - n]),
  };
  const bullWorld = { x: rules.BULL_PAINT.bullEast - ve, z: vn - rules.BULL_PAINT.bullNorth };
  const stance = rules.computeEaselStance(worldRoad, bullWorld);
  assert.equal(rules.isSafeEaselStance(stance), true, 'baked Mabou Mines Road easel stance is safe');
  // Verify clear separation from existing roadside painter on painter days
  const rcX = 618982.72 - ve, rcZ = vn - 5109266.90;
  let along = 0, bestD = Infinity, bestAlong = 0;
  for (let i = 0; i < worldRoad.pts.length - 1; i++) {
    const [ax, az] = worldRoad.pts[i], [bx, bz] = worldRoad.pts[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const t = Math.max(0, Math.min(1, ((rcX - ax) * dx + (rcZ - az) * dz) / (len * len || 1)));
    const d = Math.hypot(rcX - (ax + dx * t), rcZ - (az + dz * t));
    if (d < bestD) { bestD = d; bestAlong = along + len * t; }
    along += len;
  }
  const sr = new SceneRoad(worldRoad.pts, bestAlong);
  const pPose = { x: 0, z: 0, heading: 0 };
  painterPose(sr, pPose);
  const distToPainter = Math.hypot(stance.x - pPose.x, stance.z - pPose.z);
  assert.ok(distToPainter >= 15, `easel (${distToPainter.toFixed(1)} m) stays clear of roadside painter`);
  console.log(`PASS baked Mabou Mines Road stance: roadDist=${stance.roadDist.toFixed(2)}m side=${stance.side.toFixed(2)}m distToBull=${stance.distToBull.toFixed(2)}m distToPainter=${distToPainter.toFixed(1)}m`);
} else {
  console.log('SKIP baked Mabou Mines Road check (data/baked absent in clean clone)');
}

// Source wiring guards: lazy load + zero normal-driving draw calls + mail clock + menu/controller/Esc exit + async open guard
const mainSrc = readFileSync(resolve(ROOT, 'web/src/main.ts'), 'utf8');
const triggerSrc = readFileSync(resolve(ROOT, 'web/src/bull-paint-trigger.ts'), 'utf8');
const studioSrc = readFileSync(resolve(ROOT, 'web/src/bull-paint.ts'), 'utf8');
assert.ok(!/import\s+[^'"]*['"]\.\/bull-paint['"]/.test(mainSrc), 'main.ts must not statically import bull-paint.ts');
assert.ok(triggerSrc.includes("import('./bull-paint')"), 'bull-paint-trigger.ts lazy-loads bull-paint.ts on open');
assert.ok(triggerSrc.includes('token !== this.openToken || !this.opts.canOpenNow()'), 'trigger cancels stale async open');
assert.ok(!triggerSrc.includes('THREE.Mesh') && !triggerSrc.includes('THREE.BufferGeometry'), 'trigger creates zero 3D meshes');
assert.ok(!studioSrc.includes('passingDustDelay') && !studioSrc.includes('passingDustTriggered'), 'studio uses real passing vehicles only (no fake dust timer)');
assert.ok(studioSrc.includes('token !== this.renderToken'), 'studio ignores stale async Share PNG encode callbacks');
assert.ok(studioSrc.includes('if (!this.storageWriteFailed)'), 'studio keeps in-memory gallery authoritative after storage write failure');
assert.ok(studioSrc.includes('else if (!this.titleEdited)'), 'studio preserves edited title across Keep Painting');
assert.ok(!/shift\.clockHold\s*=[^\n]*bullPaint/.test(mainSrc), 'main.ts shift.clockHold never holds the mail clock for bullPaint');
assert.ok(mainSrc.includes("ev.code === 'KeyL' || ev.code === 'KeyM' || ev.code === 'KeyP' || ev.code === 'KeyI' || ev.code === 'KeyO'"), 'capture key handler blocks L/M/P/I/O behind the easel');
assert.ok(mainSrc.includes('!interiors.busy && !bullPaint?.busy && (mode === \'drive\' || drone.active)'), 'canSavePicture blocks road screenshots while painting');
assert.ok(mainSrc.includes('bootBullPaintParams('), 'main.ts canonicalises ?trip=paint-bull on boot');
assert.ok(mainSrc.includes('if (bullPaint && bullPaintTrip && !multiplayer?.choice.on)'), 'pinned trip respects multiplayer gate');
assert.ok(mainSrc.includes('let placed = explicitUrlPlaced;') && mainSrc.includes('placed = placeVisit(bx, bz, BULL_PAINT.placeSpawn.heading);') && mainSrc.includes('if (placed) bullPaint.requestAutoOpen();'), 'main.ts tracks actual URL placement success and checks placeVisit result before arming auto-open');
assert.ok(mainSrc.includes('!churchTrip && !bullPaintTrip'), 'main.ts disables depotAutoLoad on ?trip=paint-bull');
assert.ok(mainSrc.includes('if (animals) animals.drone = droneVehicle;'), 'main.ts marks animals for standalone drone mode');
assert.ok(!mainSrc.includes("if (ride.kind !== 'drone') animals?.update"), 'main.ts no longer skips animals.update for standalone drone');

// Title-card mode and vehicle choices keep ?trip=paint-bull for paintable rides and clear it for drone
{
  const savedLoc = globalThis.location;
  const savedLs = globalThis.localStorage;
  const savedSs = globalThis.sessionStorage;
  try {
    const ls = makeMemoryStorage();
    const ss = makeMemoryStorage();
    globalThis.localStorage = ls;
    globalThis.sessionStorage = ss;
    let reloads = 0;
    globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull&vehicle=car', hash: '', reload() { reloads++; } };
    chooseMode('explore');
    assert.equal(reloads, 1, 'chooseMode reloads cleanly keeping ?trip=paint-bull');
    assert.equal(new URLSearchParams(globalThis.location.search).get('trip'), 'paint-bull', 'chooseMode preserves trip=paint-bull');

    globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull&vehicle=car&mode=mail', hash: '', reload() { reloads++; } };
    chooseMode('explore');
    assert.equal(new URLSearchParams(globalThis.location.search).get('trip'), 'paint-bull', 'chooseMode with explicit mode preserves trip=paint-bull');
    assert.equal(new URLSearchParams(globalThis.location.search).get('mode'), 'explore', 'chooseMode updates mode');

    globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull&vehicle=car&driveAt=618986.79,5109247.36,335', hash: '', reload() { reloads++; } };
    chooseMode('mail');
    assert.equal(new URLSearchParams(globalThis.location.search).get('trip'), 'paint-bull', 'chooseMode(mail) keeps trip=paint-bull');
    assert.equal(new URLSearchParams(globalThis.location.search).has('driveAt'), false, 'chooseMode(mail) clears stale driveAt');

    const fakeVehicle = { x: 1, z: 2, heading: 0, y: 10, bounds: null, place() {} };
    globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull&vehicle=car', hash: '', reload() { reloads++; } };
    vehicleChoice('car', fakeVehicle).choose('sxs');
    const qSxs = new URLSearchParams(globalThis.location.search);
    assert.equal(qSxs.get('trip'), 'paint-bull', 'vehicleChoice keeps trip=paint-bull when switching to sxs');
    assert.equal(qSxs.get('vehicle'), 'sxs', 'vehicleChoice switches vehicle to sxs');

    globalThis.location = { hostname: 'mmm.fakkeldy.ca', pathname: '/', search: '?trip=paint-bull&vehicle=car', hash: '', reload() { reloads++; } };
    vehicleChoice('car', fakeVehicle).choose('drone');
    const qDrone = new URLSearchParams(globalThis.location.search);
    assert.equal(qDrone.has('trip'), false, 'vehicleChoice clears trip=paint-bull when switching to drone');
    assert.equal(qDrone.get('vehicle'), 'drone', 'vehicleChoice switches vehicle to drone');
  } finally {
    if (savedLoc === undefined) delete globalThis.location; else globalThis.location = savedLoc;
    if (savedLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = savedLs;
    if (savedSs === undefined) delete globalThis.sessionStorage; else globalThis.sessionStorage = savedSs;
  }
}
assert.ok(mainSrc.includes('if ((shift.ended || endings.busy) && bullPaint?.busy) bullPaint.closeForShiftEnd()'), 'closing time and endings close easel cleanly');
assert.ok(readFileSync(resolve(ROOT, 'web/src/gamepad.ts'), 'utf8').includes('#bullPaintModal'), 'gamepad MENUS registers #bullPaintModal');
assert.ok(mainSrc.includes('interiors.busy || !!bullPaint?.busy'), 'Escape leaves bullPaint before toggling pause');
assert.ok(mainSrc.includes('if (bullPaint?.busy) bullPaint.leave()'), 'gamepad buttons leave bullPaint');
console.log('PASS bull-paint rules, privacy/Just Drive isolation, and lazy-load wiring');

if (process.argv.includes('--mutations')) {
  const rulesPath = resolve(ROOT, 'web/src/bull-paint-rules.ts');
  const orig = readFileSync(rulesPath, 'utf8');
  const mutants = [
    ['allow 1884 era', "info.era === 'today'", 'true'],
    ['allow multiplayer', '!info.multiplayer', 'true'],
    ['share gallery key across modes', 'return mailMode ? BULL_PAINT.storageKeyMail : BULL_PAINT.storageKeyExplore;', 'return BULL_PAINT.storageKeyExplore;'],
    ['allow SVG gallery URL', 'const ALLOWED_DATA_IMAGE = /^data:image\\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/;', 'const ALLOWED_DATA_IMAGE = /^data:image\\//;'],
    ['place easel on road', 'Math.max(BULL_PAINT.easelSideOffset, road.halfWidth + BULL_PAINT.minRoadClearance)', '0.5'],
    ['place easel on guardrail side', 'const easelSideSign = -bullSideSign;', 'const easelSideSign = bullSideSign;'],
    ['ignore speed limit on prompt', 'Math.abs(input.speed) <= BULL_PAINT.maxSpeed', 'true'],
    ['lose draft on mid-painting leave', 'this.hasDraft = this.strokes > 0;', 'this.hasDraft = false;'],
    ['wipe interrupted draft on next shift', 'this.open = false;\n    this.dismissed = false;\n    this.dustHits = 0;', 'this.open = false;\n    this.hasDraft = false;\n    this.dismissed = false;\n    this.dustHits = 0;'],
    ['dust during wet weather', 'if (args.wetWeather || args.strokes <= 0) return false;', 'if (args.strokes <= 0) return false;'],
    ['leak mail word into Just Drive comment', "if (ctx.mailMode) {", "if (true) {"],
    ['uncapped local-storage gallery', 'const next = valid ? [entry, ...prev].slice(0, BULL_PAINT.maxSavedGallery) : prev;', 'const next = valid ? [entry, ...prev] : prev;'],
    ['skip default car on bull trip', "if (!explicitRide) result.set('vehicle', 'car');", "if (false) result.set('vehicle', 'car');"],
    ['allow 1884 on bull trip', "|| era === '1884'", '|| false'],
    ['allow other area on bull trip', "(area && area !== 'mabou')", 'false'],
  ];

  async function loadMutated(source) {
    const out = await build({
      stdin: { contents: source, resolveDir: resolve(ROOT, 'web/src'), loader: 'ts', sourcefile: 'bull-paint-rules.ts' },
      bundle: true,
      format: 'esm',
      write: false,
      platform: 'node',
    });
    const code = out.outputFiles[0].text;
    return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  }

  for (const [name, from, to] of mutants) {
    assert.ok(orig.includes(from), `mutant anchor missing: ${name}`);
    const mutated = orig.replace(from, to);
    assert.notEqual(mutated, orig, `mutant no-op: ${name}`);
    const mod = await loadMutated(mutated);
    let killed = false;
    try {
      verify(mod, `mutant:${name}`);
    } catch {
      killed = true;
    }
    assert.equal(killed, true, `mutant survived: ${name}`);
  }
  console.log(`PASS ${mutants.length}/${mutants.length} bull-paint mutants killed`);
}
