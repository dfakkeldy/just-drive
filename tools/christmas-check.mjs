// Pure Node check for the Christmas look, display kit, car topper, depot decor and parcel rush.
// Runs in clean-clone CI without data/; runs full baked-land area & street budget audits when data/baked exists.
// Usage: node tools/run-node-check.mjs tools/christmas-check.mjs
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import {
  isChristmasDate,
  readChristmasSettings,
  saveChristmasChoice,
  saveCarTopper,
  CHRISTMAS_STORAGE_KEY,
  TOPPER_STORAGE_KEY,
} from '../web/src/christmas/season.ts';
import {
  BEACON_ANCHOR,
  ChristmasCarTopper,
  buildSantaHatGeometry,
  christmasBeaconPhase,
} from '../web/src/christmas/car.ts';
import {
  AREA_BUDGET,
  HOUSE_BUDGET,
  STREET_BUDGET,
  auditAreaBudget,
  auditHouseBudget,
  auditStreetBudget,
} from '../web/src/christmas/budgets.ts';
import {
  DISPLAY_AREAS,
  PALETTES,
  PRESET_IDS,
  resolvePalette,
  validateDisplaySpec,
} from '../web/src/christmas/display-schema.ts';
import {
  DISPLAY_PRESETS,
  genericDisplayForHouse,
  loadAreaCustomDisplays,
  resolveDisplaySpec,
} from '../web/src/christmas/presets.ts';
import { buildingAnchors } from '../web/src/christmas/placement.ts';
import {
  ChristmasDisplays,
  DisplayAccumulator,
  compileHouseDisplay,
} from '../web/src/christmas/display-builder.ts';
import { emitDepotChristmas, depotTerrainReady } from '../web/src/christmas/depot-decor.ts';
import { galleryPoseForHouse } from '../web/src/christmas/gallery.ts';
import { createCar } from '../web/src/car.ts';
import { applyPropertyLooks } from '../web/src/property-looks.ts';
import { LoadingRun, dayBundles } from '../web/src/depot-rules.ts';
import { makeDay } from '../web/src/shift-rules.ts';
import { CHRISTMAS_MAIL_CYCLE, MAIL_CYCLE } from '../web/src/mail-flight.ts';
import { Night, NightShading } from '../web/src/night.ts';
import { nightPalette } from '../web/src/night-rules.ts';
import { DepotSite } from '../web/src/depot-site.ts';
import { isTestVisit } from '../web/src/visit.ts';
import { weatherSettings } from '../web/src/weather.ts';
import { christmasAddress } from '../web/src/christmas/ui.ts';

const root = process.env.MMM_ROOT ?? process.cwd();

// 1. Season date boundaries (1 Dec to 6 Jan inclusive) & switches
assert.equal(isChristmasDate('2026-11-30'), false, 'Nov 30 is before season');
assert.equal(isChristmasDate('2026-12-01'), true, 'Dec 1 starts season');
assert.equal(isChristmasDate('2026-12-25'), true, 'Dec 25 is in season');
assert.equal(isChristmasDate('2026-12-31'), true, 'Dec 31 is in season');
assert.equal(isChristmasDate('2027-01-01'), true, 'Jan 1 is in season');
assert.equal(isChristmasDate('2027-01-06'), true, 'Jan 6 ends season');
assert.equal(isChristmasDate('2027-01-07'), false, 'Jan 7 is after season');
assert.equal(isChristmasDate('2026-10-10'), false, 'default October date is off');
assert.equal(isChristmasDate('not-a-date'), false, 'bad date string is off');

const memStore = () => {
  const map = new Map();
  return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
{
  const s = memStore();
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-10-10', true, s).active, false);
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-12-15', true, s).active, true);
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-12-15', false, s).active, false, 'never active in 1884');
  assert.equal(readChristmasSettings(new URLSearchParams('christmas=1'), '2026-10-10', true, s).active, true);
  assert.equal(readChristmasSettings(new URLSearchParams('christmas=0'), '2026-12-25', true, s).active, false);
  assert.equal(readChristmasSettings(new URLSearchParams('xmas=1&carTopper=hat'), '2026-10-10', true, s).topper, 'hat');
  const gal = readChristmasSettings(new URLSearchParams('xmas=gallery&house=92'), '2026-10-10', true, s);
  assert.equal(gal.active, true);
  assert.equal(gal.gallery, true);
  assert.equal(gal.galleryHouse, 92);
  assert.equal(readChristmasSettings(new URLSearchParams('xmas=gallery&house=92'), '2026-10-10', false, s).gallery, false, 'gallery disabled in 1884');

  assert.equal(saveChristmasChoice('on', s), true);
  assert.equal(s.getItem(CHRISTMAS_STORAGE_KEY), 'on');
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-10-10', true, s).active, true);
  assert.equal(readChristmasSettings(new URLSearchParams('christmas=0'), '2026-10-10', true, s).active, false, 'URL beats storage');
  assert.equal(saveCarTopper('hat', s), true);
  assert.equal(s.getItem(TOPPER_STORAGE_KEY), 'hat');
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-12-15', true, s).topper, 'hat');

  const blocked = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(saveChristmasChoice('on', blocked), false);
  assert.equal(saveCarTopper('hat', blocked), false);
  assert.equal(readChristmasSettings(new URLSearchParams(''), '2026-12-20', true, blocked).active, true);
}

// 2. Car topper: red/green alternating beacon & low-poly Santa hat (zero cabin clipping)
{
  const p0 = christmasBeaconPhase(0.1, true, false);
  const p1 = christmasBeaconPhase(0.7, true, false);
  const pNight = christmasBeaconPhase(0.1, true, true);
  assert.equal(p0.isRed, true);
  assert.equal(p1.isRed, false, 'beacon alternates to green');
  assert.notEqual(p0.emissiveHex, p1.emissiveHex);
  assert.ok(pNight.intensity > p0.intensity, 'night beacon glows brighter');

  const hatGeo = buildSantaHatGeometry();
  const pos = hatGeo.getAttribute('position');
  const norm = hatGeo.getAttribute('normal');
  const tris = pos.count / 3;
  assert.ok(tris >= 80 && tris <= 320, `Santa hat triangle count ${tris} in low-poly budget`);
  for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]), 'hat positions finite');
  for (let i = 0; i < norm.count; i++) {
    const len = Math.hypot(norm.getX(i), norm.getY(i), norm.getZ(i));
    assert.ok(Math.abs(len - 1) < 0.01, 'hat unit normals');
  }
  hatGeo.computeBoundingBox();
  // Seat-view safety: hat sits strictly above roof line (y >= 1.69) and well behind driverEye (z = -0.08).
  const minWorldY = BEACON_ANCHOR.y + hatGeo.boundingBox.min.y;
  const minWorldZ = BEACON_ANCHOR.z + hatGeo.boundingBox.min.z;
  assert.ok(minWorldY >= 1.69, `hat sits above roofline (${minWorldY.toFixed(3)} m)`);
  assert.ok(minWorldZ >= 0.70, `hat sits strictly behind driverEye (${minWorldZ.toFixed(3)} m)`);
  hatGeo.dispose();

  // Exercise real createCar (mock minimal canvas for Node).
  const fakeCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '',
    fillRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    fillText() {}, ellipse() {}, createLinearGradient: () => ({ addColorStop() {} }),
  };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }) };
  const car = createCar(true, false);
  const topper = new ChristmasCarTopper('beacon', true, true);
  topper.attach(car, true);
  assert.equal(car.beacon.visible, true);
  topper.update(0.1, 2);
  const firstColor = car.beacon.material.emissive.getHex();
  topper.update(0.6, 2);
  const secondColor = car.beacon.material.emissive.getHex();
  assert.notEqual(firstColor, secondColor, 'live beacon alternates red and green');
  topper.setTopper('hat');
  assert.equal(car.beacon.visible, false, 'Santa hat hides beacon');
  assert.ok(topper.hatWorldBounds && topper.hatWorldBounds.min.y >= 1.69, 'attached hat clears cabin');
  topper.detach();
  assert.equal(car.beacon.visible, true, 'detach restores beacon');
  assert.equal(car.beacon.material.emissive.getHex(), 0xff8b00, 'detach restores amber emissive');
  topper.dispose();
  delete globalThis.document;
}

// 3. Schema validator, privacy guard & committed per-house JSON files
{
  const validSpec = {
    version: 1, area: 'mabou', buildingId: 92, title: 'Warm Village Gable',
    eaves: { palette: 'warm-white', faces: 'all', icicles: true, pattern: 'twinkle', speed: 0.8 },
    roofline: { palette: 'warm-white', rakes: true, ridge: true, pattern: 'steady' },
    windows: { palette: 'warm-white', faces: 'front', candles: true },
    porch: { palette: 'red-green', rail: true, posts: true, eave: true, pattern: 'chase', speed: 1.1 },
    wreaths: [{ target: 'door', lit: true }, { target: 'gable', lit: true, size: 1.2 }],
    garlands: [{ target: 'porch-rail', lit: true, bows: true }],
    yardTrees: [{ placement: 'flank-door', palette: 'multicolour', height: 2.8, star: true, pattern: 'twinkle' }],
    figures: [{ kind: 'snowman', placement: 'front-left', lit: true, animate: 'sway' }, { kind: 'reindeer', placement: 'front-right', lit: true }],
    toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white' }, { kind: 'sign', placement: 'yard-front', text: 'JOY', palette: 'gold-red' }],
    pathLights: { palette: 'candy-cane', stakeKind: 'candy-cane', length: 5 },
    lightPools: [{ placement: 'front-wall', color: '#ffcf86', intensity: 1.0 }, { placement: 'yard-left', color: '#8ac8ff', intensity: 0.7 }],
  };
  assert.deepEqual(validateDisplaySpec(validSpec, 'mabou-92.json'), [], 'full valid display spec passes');
  assert.ok(validateDisplaySpec(validSpec, 'porthood-92.json').length > 0, 'mismatched area filename rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, extraKey: 1 }).length > 0, 'unknown key rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, lightPools: [...validSpec.lightPools, { placement: 'roof', color: '#ffffff' }] }).length > 0, '>2 light pools rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, eaves: { palette: 'neon-party' } }).length > 0, 'unknown palette rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, eaves: { palette: ['#123'] } }).length > 0, 'bad hex rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, toppers: [{ kind: 'sign', placement: 'yard-front', text: 'Canada Post' }] }).length > 0, 'brand sign rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, toppers: [{ kind: 'sign', placement: 'yard-front', text: '12 Main Street' }] }).length > 0, 'civic address sign rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, toppers: [{ kind: 'sign', placement: 'yard-front', text: 'HELLO WORLD' }] }).length > 0, 'non-allowlisted sign rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, title: '12 Main Street' }).length > 0, 'short civic address in title rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, title: '1234 Main Street' }).length > 0, 'civic address in title rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, eaves: { palette: 'constructor' } }).length > 0, 'Object.prototype palette rejected');
  assert.ok(validateDisplaySpec({ ...validSpec, eaves: { palette: 'warm-white', faces: ['all'] } }).length > 0, 'array enum coercion rejected');
  assert.deepEqual(resolvePalette('constructor'), PALETTES['warm-white'], 'resolvePalette ignores prototype keys');
  // Malformed objects with null toString must never throw during validation or loading
  const nullToString = { toString: null };
  assert.ok(validateDisplaySpec({ ...validSpec, eaves: { palette: 'warm-white', pattern: nullToString } }).length > 0, 'null-toString pattern rejected without throwing');
  assert.ok(validateDisplaySpec({ version: 1, area: nullToString, buildingId: nullToString }, 'mabou-1.json').length > 0, 'null-toString area/id rejected without throwing');
  const loadedBad = loadAreaCustomDisplays('mabou', {
    './displays/mabou-1.json': { ...validSpec, buildingId: 1, eaves: { palette: 'warm-white', pattern: nullToString } },
    './displays/mabou-92.json': validSpec,
  });
  assert.equal(loadedBad.size, 1, 'malformed JSON skipped while valid file still loads');
  assert.ok(loadedBad.has(92), 'valid file loaded alongside malformed sibling');

  // Visit policy parity: ?xmas=auto / ?xmas=1 stay ordinary player visits (live Atlantic clock + title card); gallery is test-only unless daily=1
  assert.equal(isTestVisit(new URLSearchParams('xmas=auto')), false, 'xmas=auto is a player visit');
  assert.equal(isTestVisit(new URLSearchParams('mode=mail&xmas=1')), false, 'mode=mail&xmas=1 is a player visit');
  assert.equal(isTestVisit(new URLSearchParams('xmas=gallery')), true, 'xmas=gallery is a test visit');
  assert.equal(isTestVisit(new URLSearchParams('daily=1&xmas=gallery')), false, 'daily suppresses xmas=gallery test visit');
  const dec15 = new Date('2026-12-15T16:00:00Z');
  assert.equal(weatherSettings(new URLSearchParams('xmas=auto'), { modern: true, now: dec15 }).date, '2026-12-15', 'xmas=auto keeps live Dec 15 Atlantic date');
  assert.equal(weatherSettings(new URLSearchParams('christmas=auto'), { modern: true, now: dec15 }).date, '2026-12-15', 'christmas=auto keeps live Dec 15 Atlantic date');
  // Applying Automatic from a house gallery clears ?house= so the visit returns to normal live-clock play
  const leftGallery = christmasAddress('https://example.test/?xmas=gallery&house=104', 'auto', 'beacon', true);
  assert.equal(leftGallery.searchParams.has('house'), false, 'leaving gallery clears house param');
  assert.equal(leftGallery.searchParams.has('xmas'), false, 'leaving gallery clears xmas param');
  assert.equal(isTestVisit(leftGallery.searchParams), false, 'leaving gallery restores player visit');
  assert.equal(weatherSettings(leftGallery.searchParams, { modern: true, now: dec15 }).date, '2026-12-15', 'leaving gallery restores live Atlantic date');

  // Read-only storage: preserve explicit URL values independently for each failed save so saved On/hat cannot override Auto/beacon
  const roStorage = { getItem: (k) => (k === 'mmm.christmas' ? 'on' : k === 'mmm.christmasTopper' ? 'hat' : null) };
  const autoFailed = christmasAddress('https://example.test/?christmas=1&carTopper=hat', 'auto', 'beacon', false, true);
  assert.equal(autoFailed.searchParams.get('christmas'), 'auto', 'failed season save preserves explicit christmas=auto');
  assert.equal(autoFailed.searchParams.has('carTopper'), false, 'successful topper save drops carTopper from URL');
  assert.equal(readChristmasSettings(autoFailed.searchParams, '2026-10-10', true, roStorage).active, false, 'christmas=auto overrides read-only saved On in October');
  const topperFailed = christmasAddress('https://example.test/?christmas=1&carTopper=hat', 'auto', 'beacon', true, false);
  assert.equal(topperFailed.searchParams.has('christmas'), false, 'successful season save drops christmas from URL');
  assert.equal(topperFailed.searchParams.get('carTopper'), 'beacon', 'failed topper save preserves explicit carTopper=beacon');
  assert.equal(readChristmasSettings(topperFailed.searchParams, '2026-12-20', true, roStorage).topper, 'beacon', 'carTopper=beacon overrides read-only saved hat');
  const bothFailed = christmasAddress('https://example.test/?xmas=1', 'auto', 'beacon', false, false);
  assert.equal(bothFailed.searchParams.get('christmas'), 'auto', 'both failed preserves christmas=auto');
  assert.equal(bothFailed.searchParams.get('carTopper'), 'beacon', 'both failed preserves carTopper=beacon');

  // Blocked localStorage getter (SecurityError) must never abort startup or Settings saves
  const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('SecurityError: storage blocked'); },
  });
  try {
    assert.equal(readChristmasSettings(new URLSearchParams(), '2026-10-10', true).active, false, 'throwing localStorage off-season safe');
    assert.equal(readChristmasSettings(new URLSearchParams(), '2026-12-20', true).active, true, 'throwing localStorage in-season safe');
    assert.equal(readChristmasSettings(new URLSearchParams(), '2026-12-20', false).active, false, 'throwing localStorage 1884 safe');
    assert.equal(saveChristmasChoice('on'), false, 'saveChristmasChoice returns false when localStorage getter throws');
    assert.equal(saveCarTopper('hat'), false, 'saveCarTopper returns false when localStorage getter throws');
  } finally {
    if (prevDesc) Object.defineProperty(globalThis, 'localStorage', prevDesc);
    else delete globalThis.localStorage;
  }

  // Validate any committed JSON files in web/src/christmas/displays/
  const displaysDir = resolve(root, 'web/src/christmas/displays');
  if (existsSync(displaysDir)) {
    for (const f of readdirSync(displaysDir)) {
      if (!f.endsWith('.json')) continue;
      const parsed = JSON.parse(readFileSync(resolve(displaysDir, f), 'utf8'));
      const errs = validateDisplaySpec(parsed, f);
      assert.deepEqual(errs, [], `displays/${f} valid: ${errs.join('; ')}`);
    }
  }

  // Privacy/mark guard + GLSL ascending smoothstep guard on all christmas source files
  const FORBIDDEN = /\b(canada\s*post|postes\s*canada|coca[\s-]?cola|walmart|sobeys|tim\s*hortons|purolator|fedex|ups)\b/i;
  for (const f of readdirSync(resolve(root, 'web/src/christmas'))) {
    if (!f.endsWith('.ts') || f === 'display-schema.ts') continue;
    const src = readFileSync(resolve(root, 'web/src/christmas', f), 'utf8');
    assert.doesNotMatch(src, FORBIDDEN, `${f} has no real business/postal names`);
    for (const m of src.matchAll(/smoothstep\(\s*([+-]?\d*\.?\d+)\s*,\s*([+-]?\d*\.?\d+)\s*,/g)) {
      const lo = Number(m[1]), hi = Number(m[2]);
      assert.ok(lo < hi, `${f}: GLSL smoothstep edges must ascend (${lo} < ${hi})`);
    }
  }

  // Zero Christmas static dependency in depot.ts (off-season Port Hood must not download the display kit)
  const depotSrc = readFileSync(resolve(root, 'web/src/depot.ts'), 'utf8');
  assert.doesNotMatch(depotSrc, /christmas/i, 'depot.ts has zero Christmas imports');

  // Today's Run (DAILY) locks Christmas look/parcel rules to shared DAILY.date while keeping radio overrides intact; depotDoor uses live topper getter; tour scores rendered decorated houses
  const mainSrc = readFileSync(resolve(root, 'web/src/main.ts'), 'utf8');
  assert.match(mainSrc, /for \(const key of \['playerDate', 'playerTime', 'driveAt', 'house'\]\) params\.delete\(key\);/, 'DAILY strips house while preserving radio season overrides');
  assert.match(mainSrc, /const christmasSettings = DAILY\s*\?\s*readChristmasSettings\(new URLSearchParams\(\), DAILY\.date, ERA\.modern, null\)/, 'DAILY locks Christmas rules to shared date');
  assert.match(mainSrc, /const radioSeason = readChristmasRadioSeason\(params, weather\.date, ERA\.modern\);/, 'radioSeason keeps access to URL overrides');
  assert.match(mainSrc, /if \(!DAILY && ERA\.modern && params\.get\('xmas'\)/, 'DAILY disables gallery clock override');
  assert.match(mainSrc, /if \(!DAILY && christmasSettings\.gallery/, 'DAILY preserves seeded start pose');
  assert.match(mainSrc, /depotRoom\.depotDoor\(depotSite,[^\n]*\(\) => christmasCar\?\.mode \?\? christmasSettings\.topper\)/, 'depotDoor reads live carTopper');
  assert.match(mainSrc, /new Set\(christmasDisplays\.houses\.map\(h => h\.buildingId\)\)/, 'TourMode receives rendered decorated house IDs');

  // 4. Placement helpers, all presets, maxed-out display & budget enforcement
  const synthHouse = (id, roof = 'gable', entrance = 'front porch') => ({
    b: {
      id, x: 624000 + id * 30, y: 5103000, ground: 20,
      footprint: [[0, 0], [14, 0], [14, 10], [0, 10]],
      axisDeg: 25, length: 14, width: 10, eave: 4.5, ridge: 7.2, roof, kind: 'house', confidence: 0.9,
    },
    style: {
      wall: '#dcd9ce', roof: '#45484c', trim: '#f2f0e6', roofMaterial: 'shingle',
      entrance, chimney: true, dormer: false, shutters: false, satelliteDish: false, skirting: false, silo: false,
      roofShape: roof, storeys: 2,
    },
  });
  for (const preset of PRESET_IDS) {
    const { b, style } = synthHouse(10, 'gable', 'front porch');
    const spec = resolveDisplaySpec({ version: 1, area: 'mabou', buildingId: b.id, preset });
    assert.deepEqual(validateDisplaySpec(spec), [], `preset ${preset} passes schema`);
    const acc = new DisplayAccumulator(false);
    const anchors = buildingAnchors(b, style, [624000, 5103000], 1.5, 0);
    const metrics = compileHouseDisplay(acc, spec, anchors, () => anchors.base, false);
    assert.deepEqual(auditHouseBudget(metrics), [], `preset ${preset} obeys per-house budget`);
    assert.ok(metrics.bulbs > 0, `preset ${preset} emits bulbs`);
  }
  for (const roof of ['gable', 'hip', 'gambrel', 'flat', 'shed']) {
    const { b, style } = synthHouse(92, roof, roof === 'gable' ? 'front porch' : 'deck');
    const acc = new DisplayAccumulator(false);
    const anchors = buildingAnchors(b, style, [624000, 5103000], 1.5, 0);
    const metrics = compileHouseDisplay(acc, validSpec, anchors, () => anchors.base, true);
    assert.deepEqual(auditHouseBudget(metrics), [], `full showcase spec on ${roof} roof obeys budget`);
    assert.ok(metrics.bulbs > 20 && metrics.bulbs <= HOUSE_BUDGET.maxBulbs, `capped bulbs ${metrics.bulbs}`);
    assert.ok(metrics.lightPools <= HOUSE_BUDGET.maxLightPools, `capped pools ${metrics.lightPools}`);
  }
  // Over-budget audit rejects violations
  assert.ok(auditHouseBudget({ buildingId: 1, x: 0, z: 0, bulbs: HOUSE_BUDGET.maxBulbs + 1, props: 1, lightPools: 1, triangles: 100, custom: true }).length > 0);
  assert.ok(auditStreetBudget(
    Array.from({ length: 15 }, (_, i) => ({ buildingId: i, x: i * 10, z: 0, bulbs: 300, props: 30, lightPools: 2, triangles: 500, custom: true })),
    false,
  ).length > 0, 'street budget catches overcrowded block');
  assert.ok(auditAreaBudget([], { drawCalls: AREA_BUDGET.maxDisplayDrawCalls + 1, triangles: 0, bulbs: 0 }, false).length > 0);

  // Gallery framing aims directly toward the house front in both chase and seat views
  const { b: gb, style: gs } = synthHouse(92, 'gable', 'front porch');
  for (const v of ['chase', 'seat']) {
    const gp = galleryPoseForHouse(gb, gs, [624000, 5103000], 1.5, 0, v);
    const dx = gp.houseCenter.x - gp.x, dz = gp.houseCenter.z - gp.z;
    const dist = Math.hypot(dx, dz);
    assert.ok(dist > 10 && dist < 35, `gallery ${v} distance ${dist.toFixed(1)} m`);
    const fwdX = Math.sin(gp.heading), fwdZ = -Math.cos(gp.heading);
    const dot = (dx * fwdX + dz * fwdZ) / dist;
    assert.ok(dot > 0.75, `gallery ${v} aims toward house front (dot=${dot.toFixed(2)})`);
  }

  // Depot exterior emitter shares the area accumulator (total Port Hood draw calls <= 4)
  const depAcc = new DisplayAccumulator(false);
  emitDepotChristmas(depAcc, { village: [615000, 5096000], centre: { x: 0, z: 0 } }, 20, () => 20);
  assert.ok(depAcc.totalBulbs > 25 && depAcc.totalTriangles > 100 && depAcc.lightPools.length === 1, 'depot decor emits lights, props and dock pool');

  // Dense 15-house showcase street enforces STREET_BUDGET caps DURING compilation (desktop & phone)
  const denseBuildings = Array.from({ length: 15 }, (_, i) => ({
    id: 500 + i, x: 624000 + i * 8, y: 5103000, ground: 20,
    footprint: [[0, 0], [14, 0], [14, 10], [0, 10]],
    axisDeg: 0, length: 14, width: 10, eave: 4.5, ridge: 7.2, roof: 'gable', kind: 'house', confidence: 0.9,
  }));
  const denseCustom = Object.fromEntries(denseBuildings.map(b => [
    `./displays/mabou-${b.id}.json`,
    { ...validSpec, area: 'mabou', buildingId: b.id, toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white' }] },
  ]));
  for (const low of [false, true]) {
    const dense = new ChristmasDisplays({
      area: 'mabou', buildings: denseBuildings, styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
      low, nightLevel: 1, groundAt: () => 20, customModules: denseCustom,
    });
    assert.deepEqual(dense.violations, [], `15 packed specs (${low ? 'phone' : 'desktop'}) obey all street/area budgets: ${JSON.stringify(dense.violations)}`);
    const streetCap = low ? STREET_BUDGET.maxBulbsPhone : STREET_BUDGET.maxBulbsDesktop;
    assert.ok(dense.totalBulbs <= streetCap, `15 packed specs bulbs ${dense.totalBulbs} <= ${streetCap}`);
    assert.ok(dense.drawCalls <= AREA_BUDGET.maxDisplayDrawCalls, `15 packed specs drawCalls ${dense.drawCalls} <= ${AREA_BUDGET.maxDisplayDrawCalls}`);
    dense.dispose();
  }

  // Two-cluster 250 m window regression (phone): two clusters 300 m apart share a midpoint window covering both
  const twoClusterBuildings = [
    ...Array.from({ length: 3 }, (_, i) => ({
      id: 600 + i, x: 624000 - 150 + i * 8, y: 5103000, ground: 20,
      footprint: [[0, 0], [14, 0], [14, 10], [0, 10]],
      axisDeg: 0, length: 14, width: 10, eave: 4.5, ridge: 7.2, roof: 'gable', kind: 'house', confidence: 0.9,
    })),
    ...Array.from({ length: 3 }, (_, i) => ({
      id: 610 + i, x: 624000 + 150 + i * 8, y: 5103000, ground: 20,
      footprint: [[0, 0], [14, 0], [14, 10], [0, 10]],
      axisDeg: 0, length: 14, width: 10, eave: 4.5, ridge: 7.2, roof: 'gable', kind: 'house', confidence: 0.9,
    })),
  ];
  const twoClusterCustom = Object.fromEntries(twoClusterBuildings.map(b => [
    `./displays/mabou-${b.id}.json`,
    { ...validSpec, area: 'mabou', buildingId: b.id, toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white' }] },
  ]));
  const twoClusterDisp = new ChristmasDisplays({
    area: 'mabou', buildings: twoClusterBuildings, styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
    low: true, nightLevel: 1, groundAt: () => 20, customModules: twoClusterCustom,
  });
  assert.deepEqual(twoClusterDisp.violations, [], `two-cluster phone street violations: ${JSON.stringify(twoClusterDisp.violations)}`);
  assert.ok(twoClusterDisp.totalBulbs <= STREET_BUDGET.maxBulbsPhone, `two-cluster phone bulbs ${twoClusterDisp.totalBulbs} <= ${STREET_BUDGET.maxBulbsPhone}`);
  twoClusterDisp.dispose();
  // Synthetic audit check: two clusters of 960 bulbs 300 m apart MUST be caught by auditStreetBudget on phone
  const syntheticTwoClusters = [
    { buildingId: 1, x: -150, z: 0, bulbs: 960, props: 10, lightPools: 1, triangles: 200, custom: true },
    { buildingId: 2, x: 150, z: 0, bulbs: 960, props: 10, lightPools: 1, triangles: 200, custom: true },
  ];
  assert.ok(auditStreetBudget(syntheticTwoClusters, true).some(v => v.metric === 'bulbs'), 'auditStreetBudget catches two-cluster midpoint window');

  // Port Hood packed street + depot combined enforces phone bulb AND light-pool caps (<= 1800 bulbs, <= 4 pools)
  const phVillage = [615000, 5096000];
  const phDepot = new DepotSite(phVillage);
  const phNearHouses = Array.from({ length: 8 }, (_, i) => ({
    id: 700 + i, x: phVillage[0] + phDepot.centre.x + 25 + i * 12, y: phVillage[1] - phDepot.centre.z, ground: 20,
    footprint: [[0, 0], [14, 0], [14, 10], [0, 10]],
    axisDeg: 0, length: 14, width: 10, eave: 4.5, ridge: 7.2, roof: 'gable', kind: 'house', confidence: 0.9,
  }));
  const phCustom = Object.fromEntries(phNearHouses.map(b => [
    `./displays/porthood-${b.id}.json`,
    { ...validSpec, area: 'porthood', buildingId: b.id, toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white' }] },
  ]));
  const phPacked = new ChristmasDisplays({
    area: 'porthood', buildings: phNearHouses, styles: {}, village: phVillage, exag: 1.5, seaLevel: 0,
    low: true, nightLevel: 1, groundAt: () => 20, customModules: phCustom,
    extraEmit: acc => emitDepotChristmas(acc, phDepot, 20, () => 20),
    extraOrigin: phDepot.centre,
  });
  assert.deepEqual(phPacked.violations, [], `Port Hood packed + depot phone violations: ${JSON.stringify(phPacked.violations)}`);
  assert.ok(phPacked.totalBulbs <= STREET_BUDGET.maxBulbsPhone, `Port Hood packed + depot bulbs ${phPacked.totalBulbs} <= ${STREET_BUDGET.maxBulbsPhone}`);
  assert.ok(phPacked.lightPools.length <= STREET_BUDGET.maxActiveLightPoolsPhone, `Port Hood packed + depot pools ${phPacked.lightPools.length} <= ${STREET_BUDGET.maxActiveLightPoolsPhone}`);
  phPacked.dispose();

  // Port Hood Depot level-7-to-8 terrain probe: decorations must NOT lock at level 7 when finest (8) exists
  const lateDepotPools = [];
  const lazyDepotDisp = new ChristmasDisplays({
    area: 'porthood', buildings: [], styles: {}, village: phVillage, exag: 1.5, seaLevel: 0,
    low: false, nightLevel: 1, groundAt: () => NaN, customModules: {},
    extraEmit: acc => emitDepotChristmas(acc, phDepot, null),
    extraOrigin: phDepot.centre,
    onLatePools: pools => lateDepotPools.push(...pools),
  });
  let probeLevel = 7, probeHeight = 20.0;
  const depotTerrain = {
    levelAt: () => probeLevel,
    hasFinest: () => true,
    meshHeightAt: () => probeHeight,
    heightAt: () => probeHeight,
  };
  assert.equal(depotTerrainReady(phDepot, depotTerrain), false, 'level 7 is not depot-ready when finest exists');
  for (let i = 0; i < 15; i++) lazyDepotDisp.update(i * 0.1, 900, 1, depotTerrain, phDepot.centre);
  assert.equal(lateDepotPools.length, 0, 'depot decorations wait for level 8 before seating');
  probeLevel = 8; probeHeight = 21.2;
  assert.equal(depotTerrainReady(phDepot, depotTerrain), true, 'level 8 is depot-ready');
  for (let i = 0; i < 15; i++) lazyDepotDisp.update(i * 0.1, 900, 1, depotTerrain, phDepot.centre);
  assert.equal(lateDepotPools.length, 1, 'depot light pool fires once level 8 arrives');
  assert.ok(Math.abs(lateDepotPools[0].y - (21.2 + 3.1)) < 0.01, `depot pool seated at level-8 height (got ${lateDepotPools[0].y})`);
  const depotPts = lazyDepotDisp.group.getObjectByName('christmas-bulbs');
  const firstBulbY = depotPts.geometry.getAttribute('position').getY(0);
  assert.ok(Math.abs(firstBulbY - (21.2 + 4.32)) < 0.05, `depot bulbs seated at level-8 height (got ${firstBulbY})`);
  lazyDepotDisp.dispose();

  // Yard-front sign + corner bulbs must shift together when fine terrain rises +4 m
  const signCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    fillRect() {}, strokeRect() {}, fillText() {},
  };
  globalThis.document = { createElement: () => ({ width: 256, height: 64, getContext: () => signCtx }) };
  try {
    const signHouse = synthHouse(801, 'gable', 'front porch').b;
    const signSpec = {
      version: 1, area: 'mabou', buildingId: 801, title: 'Yard Sign Test',
      toppers: [{ kind: 'sign', placement: 'yard-front', text: 'JOY', palette: 'gold-red' }],
    };
    const signDisp = new ChristmasDisplays({
      area: 'mabou', buildings: [signHouse], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
      low: false, nightLevel: 1, groundAt: () => 20,
      customModules: { './displays/mabou-801.json': signSpec },
    });
    const signMesh = signDisp.group.getObjectByName('christmas-signs');
    const bulbMesh = signDisp.group.getObjectByName('christmas-bulbs');
    assert.ok(signMesh && bulbMesh, 'yard-front sign and corner bulbs built');
    const signY0 = signMesh.geometry.getAttribute('position').getY(0);
    const bulbY0 = bulbMesh.geometry.getAttribute('position').getY(0);
    const riseTerrain = { levelAt: () => 6, heightAt: () => 24 };
    const viewAt = { x: signHouse.x - 624000, z: 5103000 - signHouse.y };
    for (let i = 0; i < 15; i++) signDisp.update(i * 0.1, 900, 1, riseTerrain, viewAt);
    const signY1 = signMesh.geometry.getAttribute('position').getY(0);
    const bulbY1 = bulbMesh.geometry.getAttribute('position').getY(0);
    assert.ok(Math.abs((signY1 - signY0) - 4) < 0.01, `yard sign rises +4 m with fine terrain (delta=${signY1 - signY0})`);
    assert.ok(Math.abs((bulbY1 - bulbY0) - 4) < 0.01, `yard sign corner bulbs rise +4 m too (delta=${bulbY1 - bulbY0})`);
    signDisp.dispose();
  } finally {
    delete globalThis.document;
  }

  // Direct Night regression: addExtraLamps() must NEVER block ordinary street/yard lamps from finding ground
  const pal = nightPalette(-18, true);
  assert.ok(pal, 'night palette active at -18 deg');
  const shading = new NightShading(pal, false);
  const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const scene = new THREE.Scene();
  const carRoot = new THREE.Group();
  const night = new Night(shading, {
    scene, sky, fog: new THREE.Color(0.05, 0.06, 0.09), sunDir: new THREE.Vector3(0, 0.01, -1),
    car: { root: carRoot, brakeLights: [] },
    heightAt: () => 27.82,
    level: () => 6,
    streets: [{ x: 10, z: 0, heading: 0 }],
    yards: [],
    village: { x: 0, z: 0 },
    when: new Date('2026-12-20T23:30:00Z'),
    lat: 46.07,
    lon: -61.39,
  });
  night.addExtraLamps([{ x: 12, y: 31, z: 2, colour: [1, 0.8, 0.4], power: 14 }]);
  const fakeRenderer = { getDrawingBufferSize: v => v.set(1400, 900), getPixelRatio: () => 1 };
  const fakeCamera = new THREE.PerspectiveCamera();
  fakeCamera.position.set(0, 29, 0);
  for (let i = 0; i < 12; i++) night.update(fakeRenderer, fakeCamera);
  assert.ok(night.lamps[0].y !== null && night.lamps[0].y > 27.82 && night.lamps[0].y < 40,
    `ordinary lamp still grounds when extra festive pool is added (got y=${night.lamps[0].y})`);

  // Real Vite build path test: import.meta.glob('./displays/*.json') loads custom JSON and overrides generic preset
  const viteEntry = resolve(root, 'web/node_modules/vite/dist/node/index.js');
  if (existsSync(viteEntry)) {
    const { build: viteBuild } = await import(pathToFileURL(viteEntry).href);
    const tmp = mkdtempSync(resolve(tmpdir(), 'mmm-xmas-vite-'));
    try {
      mkdirSync(resolve(tmp, 'displays'), { recursive: true });
      const presetsSrc = process.env.MMM_PRESETS_OVERRIDE ?? readFileSync(resolve(root, 'web/src/christmas/presets.ts'), 'utf8');
      writeFileSync(resolve(tmp, 'presets.ts'), presetsSrc);
      writeFileSync(resolve(tmp, 'display-schema.ts'), readFileSync(resolve(root, 'web/src/christmas/display-schema.ts'), 'utf8'));
      writeFileSync(resolve(tmp, 'budgets.ts'), readFileSync(resolve(root, 'web/src/christmas/budgets.ts'), 'utf8'));
      writeFileSync(resolve(tmp, 'displays/mabou-92.json'), JSON.stringify({
        version: 1, area: 'mabou', buildingId: 92, title: 'Fixture Custom Gable',
        eaves: { palette: 'blue-white', faces: 'front', pattern: 'twinkle' },
      }));
      await viteBuild({
        root: tmp,
        logLevel: 'silent',
        build: {
          outDir: resolve(tmp, 'dist'),
          lib: { entry: resolve(tmp, 'presets.ts'), formats: ['es'], fileName: () => 'presets.mjs' },
          minify: false,
        },
      });
      const builtMod = await import(pathToFileURL(resolve(tmp, 'dist/presets.mjs')).href);
      const loaded = builtMod.loadAreaCustomDisplays('mabou');
      assert.equal(loaded.size, 1, 'Vite production glob loads custom JSON display');
      assert.equal(loaded.get(92)?.title, 'Fixture Custom Gable', 'Vite glob overrides generic preset for building 92');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
}

// 5. Tons of packages: loading bay & route/shift rules
{
  for (let day = 1; day <= 10; day++) {
    const norm = dayBundles(day, false, 35, false);
    const xmas = dayBundles(day, false, 35, true);
    const xmasDbl = dayBundles(day, true, 35, true);
    assert.ok(xmas.length >= 10 && xmas.length <= 12, `day ${day} Christmas bay bundles ${xmas.length}`);
    assert.equal(xmasDbl.length, 14, 'Christmas double mail loads 14 bundles');
    assert.ok(xmas.length > norm.length, 'Christmas bay has more bundles than ordinary');
    const parcelShare = xmas.filter(b => b.kind === 'parcel' || b.kind === 'oversize').length / xmas.length;
    assert.ok(parcelShare >= 0.5, `Christmas bay parcel share ${(parcelShare * 100).toFixed(0)}% >= 50%`);
  }
  const run = new LoadingRun(1, false, 35, true);
  assert.ok(/Christmas|December/i.test(run.bossLine), 'Boss mentions Christmas rush');
  while (run.phase === 'loading') { run.needle = 0; run.toss(); }
  for (let i = 0; i < 20; i++) run.update(0.1);
  assert.equal(run.phase, 'done');
  assert.equal(run.neatCount, run.total, 'Christmas loading bay stays fair and playable');

  const route = { rural: Array.from({ length: 56 }, (_, i) => i), sites: [467], allRural: Array.from({ length: 363 }, (_, i) => i), downCandidates: Array.from({ length: 56 }, (_, i) => i) };
  let normStops = 0, xmasStops = 0, normPieces = 0, xmasPieces = 0;
  for (let day = 1; day <= 10; day++) {
    const n = makeDay(day, 473, route, false, [], false);
    const x = makeDay(day, 473, route, false, [], true);
    normStops += n.pieces.filter(p => p > 0).length;
    xmasStops += x.pieces.filter(p => p > 0).length;
    normPieces += n.pieces.reduce((a, b) => a + b, 0);
    xmasPieces += x.pieces.reduce((a, b) => a + b, 0);
    const xd = makeDay(day, 473, route, true, [], true);
    assert.ok(Math.max(...xd.pieces) <= 6, 'Christmas double day pieces capped for playability');
  }
  assert.ok(xmasStops > normStops, `Christmas route has more stops (${xmasStops} > ${normStops})`);
  assert.ok(xmasPieces > normPieces * 1.25, `Christmas route has far more pieces (${xmasPieces} vs ${normPieces})`);

  const normOversize = MAIL_CYCLE.filter(k => k === 3).length;
  const xmasOversize = CHRISTMAS_MAIL_CYCLE.filter(k => k === 3).length;
  const xmasSmallParcels = CHRISTMAS_MAIL_CYCLE.filter(k => k === 2).length;
  assert.equal(xmasOversize, normOversize, 'oversize knockdown rate stays unchanged');
  assert.ok(xmasSmallParcels >= 7, `Christmas throw cycle is parcel-heavy (${xmasSmallParcels}/${CHRISTMAS_MAIL_CYCLE.length})`);
}

// 6. Baked-land audit across showcase areas (runs locally; skips cleanly in clean-clone CI without data/)
const AREAS = [
  ['mabou', 'data/baked/terrain/manifest.json', 'data/baked/terrain/buildings.json'],
  ['porthood', 'data/baked/areas/porthood/manifest.json', 'data/baked/areas/porthood/buildings.json'],
  ['pointtupper', 'data/baked/areas/pointtupper/manifest.json', 'data/baked/areas/pointtupper/buildings.json'],
];
let auditedAreas = 0;
for (const [area, mPath, bPath] of AREAS) {
  const fullM = resolve(root, mPath), fullB = resolve(root, bPath);
  if (!existsSync(fullM) || !existsSync(fullB)) continue;
  const manifest = JSON.parse(readFileSync(fullM, 'utf8'));
  const rawBuildings = JSON.parse(readFileSync(fullB, 'utf8'));
  const list = Array.isArray(rawBuildings) ? rawBuildings : rawBuildings.buildings;
  const looked = applyPropertyLooks(area, list);
  const buildings = looked?.buildings ?? list;
  const styles = looked?.styles ?? {};
  for (const low of [false, true]) {
    const depSite = area === 'porthood' ? new DepotSite(manifest.village) : null;
    const disp = new ChristmasDisplays({
      area, buildings, styles, village: manifest.village, exag: 1.5, seaLevel: manifest.seaLevel ?? 0,
      low, nightLevel: 1, groundAt: () => NaN, customModules: {},
      extraEmit: depSite ? acc => emitDepotChristmas(acc, depSite, 20, () => 20) : undefined,
      extraOrigin: depSite?.centre,
    });
    assert.deepEqual(disp.violations, [], `${area} (${low ? 'phone' : 'desktop'}) budget violations: ${JSON.stringify(disp.violations)}`);
    assert.ok(disp.houses.length >= 10, `${area} decorates houses (${disp.houses.length})`);
    assert.ok(disp.drawCalls <= AREA_BUDGET.maxDisplayDrawCalls, `${area} draws ${disp.drawCalls} <= ${AREA_BUDGET.maxDisplayDrawCalls}`);
    disp.dispose();
  }
  auditedAreas++;
}

console.log(`PASS christmas rules, car topper, display kit, schema, presets, depot decor, parcel rush (${auditedAreas} baked areas audited).`);
