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
  SHOWCASE_BUDGET,
  STREET_BUDGET,
  auditAreaBudget,
  auditHouseBudget,
  auditShowcaseHouseBudget,
  auditShowcaseSpacing,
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
  loadAreaShowcaseDisplays,
  resolveDisplaySpec,
} from '../web/src/christmas/presets.ts';
import {
  SHOWCASE_EFFORTS,
  SHOWCASE_HOUSES,
  SHOWCASE_MODELS,
  showcaseHouseBySlug,
  showcaseHousesForArea,
} from '../web/src/christmas/showcase-registry.ts';
import { buildingAnchors } from '../web/src/christmas/placement.ts';
import {
  ChristmasDisplays,
  DisplayAccumulator,
  auditShowcaseDisplay,
  compileHouseDisplay,
} from '../web/src/christmas/display-builder.ts';
import { safeShowcaseImagePath, showcaseAreaUrl, showcasePageHtml } from './showcase-page.mjs';
import { readChristmasRadioSeason } from '../web/src/radio-season.ts';
import { emitDepotChristmas, depotTerrainReady } from '../web/src/christmas/depot-decor.ts';
import {
  BULL_FALLBACK_HAT_ANCHOR,
  BULL_FALLBACK_SCARF_ANCHOR,
  BULL_HAT_ANCHOR,
  BULL_HAT_NAME,
  BULL_RAIL_DROOP,
  BULL_RAIL_LIGHT_Y,
  BULL_RAIL_POOLS,
  BULL_RAIL_POST_OFFSET,
  BULL_RAIL_SPANS,
  BULL_SCARF_ANCHOR,
  BULL_SCARF_LOW_ANCHOR,
  BULL_SCARF_NAME,
  ChristmasBullHat,
  buildBullScarfGeometry,
  bullWorldOrigin,
  emitBullGuardrailChristmas,
} from '../web/src/christmas/bull.ts';
import { createHighlandBull, HIGHLAND_BULL_POSITION } from '../web/src/animals.ts';
import { damageShape } from '../web/src/guardrail-damage.ts';
import { LOOK, RailMesher, beamTopEdgePoint } from '../web/src/guardrail-look.ts';
import { Roads } from '../web/src/roads.ts';
import { GLTFLoader } from '../web/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import { galleryPoseForHouse } from '../web/src/christmas/gallery.ts';
import { createCar } from '../web/src/car.ts';
import { readBuildingStyles } from '../web/src/buildings.ts';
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

  // Zero Christmas static dependency in depot.ts and animals.ts (off-season must not download the display kit)
  const depotSrc = readFileSync(resolve(root, 'web/src/depot.ts'), 'utf8');
  assert.doesNotMatch(depotSrc, /christmas/i, 'depot.ts has zero Christmas imports');
  const animalsSrc = readFileSync(resolve(root, 'web/src/animals.ts'), 'utf8');
  assert.doesNotMatch(animalsSrc, /christmas/i, 'animals.ts has zero Christmas imports');

  // Today's Run (DAILY) locks Christmas look/parcel rules to shared DAILY.date while keeping radio overrides intact; depotDoor uses live topper getter; tour scores rendered decorated houses
  const mainSrc = readFileSync(resolve(root, 'web/src/main.ts'), 'utf8');
  assert.match(mainSrc, /import\('\.\/christmas\/bull'\)/, 'main.ts lazy-loads christmas/bull inside christmasChunk');
  assert.match(mainSrc, /new christmasModules\[4\]\.ChristmasBullHat\(/, 'main.ts gates ChristmasBullHat on christmasModules');
  assert.match(mainSrc, /emitBullGuardrailChristmas\(/, 'main.ts wires emitBullGuardrailChristmas');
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

  // 4b. Highland bull Santa hat + red knitted scarf (fallback -> GLB swap, clearance across turns, +0 draw calls) & guardrail Christmas lights
  assert.notEqual(BULL_HAT_NAME, 'Christmas Santa hat', 'bull hat name stays distinct from mail car hat');
  assert.notEqual(BULL_SCARF_NAME, BULL_HAT_NAME, 'bull scarf name stays distinct from bull hat');
  assert.notEqual(BULL_SCARF_NAME, 'Christmas Santa hat', 'bull scarf name stays distinct from mail car hat');
  assert.ok(BULL_RAIL_POOLS <= HOUSE_BUDGET.maxLightPools, 'bull guardrail light pools obey HOUSE_BUDGET');
  assert.ok(BULL_HAT_ANCHOR.y > 0 && BULL_FALLBACK_HAT_ANCHOR.y > 0, 'bull hat anchors positive');

  // Verify scarf geometry contract for all 3 models (desktop GLB, phone LOW GLB, built-in code bull)
  for (const [anchorLabel, scarfAnchor] of [
    ['desktop', BULL_SCARF_ANCHOR],
    ['low', BULL_SCARF_LOW_ANCHOR],
    ['fallback', BULL_FALLBACK_SCARF_ANCHOR],
  ]) {
    const sg = buildBullScarfGeometry(scarfAnchor);
    const sp = sg.getAttribute('position');
    const sn = sg.getAttribute('normal');
    const sc = sg.getAttribute('color');
    assert.ok(sp && sn && sc, `bull scarf (${anchorLabel}) has position, normal and colour attributes`);
    assert.equal(sg.getAttribute('uv'), undefined, `bull scarf (${anchorLabel}) uses zero textures (no uv attribute)`);
    const sTris = (sg.index ? sg.index.count : sp.count) / 3;
    assert.ok(sTris >= 200 && sTris <= 650, `bull scarf (${anchorLabel}) low-poly triangle count ${sTris} in [200, 650]`);
    for (let i = 0; i < sp.count; i++) {
      assert.ok(Number.isFinite(sp.getX(i)) && Number.isFinite(sp.getY(i)) && Number.isFinite(sp.getZ(i)), `bull scarf (${anchorLabel}) finite position`);
      const nl = Math.hypot(sn.getX(i), sn.getY(i), sn.getZ(i));
      assert.ok(nl > 0.95 && nl < 1.05, `bull scarf (${anchorLabel}) unit normal`);
      const r = sc.getX(i), g = sc.getY(i), b = sc.getZ(i);
      assert.ok(r > 0.35 && r > g * 5 && r > b * 5, `bull scarf (${anchorLabel}) vertex colour is winter red (${r.toFixed(2)},${g.toFixed(2)},${b.toFixed(2)})`);
    }
    const sb = sg.boundingBox;
    assert.ok(sb && sb.min.x < -0.20 && sb.max.x > 0.20, `bull scarf (${anchorLabel}) wraps both sides of neck`);
    const collarBotY = scarfAnchor.y - scarfAnchor.rBot * Math.cos(scarfAnchor.tiltX);
    assert.ok(sb.min.y < collarBotY - 0.05, `bull scarf (${anchorLabel}) hanging end drops below collar (${sb.min.y.toFixed(3)} < ${collarBotY.toFixed(3)})`);
    // Verify outward winding on every sub-part (collar, knot walls & caps, ribbon walls, bottom hem, tassels)
    const partSignedVolume = (t0, t1) => {
      const c = new THREE.Vector3();
      for (let t = t0; t < t1; t++) {
        for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(sp, t * 3 + k));
      }
      c.divideScalar((t1 - t0) * 3);
      let vol = 0;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), cr = new THREE.Vector3();
      for (let t = t0; t < t1; t++) {
        a.fromBufferAttribute(sp, t * 3).sub(c);
        b.fromBufferAttribute(sp, t * 3 + 1).sub(c);
        d.fromBufferAttribute(sp, t * 3 + 2).sub(c);
        vol += a.dot(cr.crossVectors(b, d)) / 6;
      }
      return vol;
    };
    assert.ok(partSignedVolume(0, 216) > 0.005, `bull scarf (${anchorLabel}) collar winds outward`);
    assert.ok(partSignedVolume(216, 296) > 0.0001, `bull scarf (${anchorLabel}) knot winds outward`);
    assert.ok(partSignedVolume(296, 330) > 0.0001, `bull scarf (${anchorLabel}) hanging end winds outward`);
    assert.ok(partSignedVolume(330, 346) > 0.000001, `bull scarf (${anchorLabel}) fringe tassels wind outward`);
    // Spot-check knot top normal points +Y, ribbon front normal points forward-right (+tn), bottom hem points -Y
    assert.ok(sn.getY(216 * 3) > 0.5, `bull scarf (${anchorLabel}) knot top normal faces +Y (got ${sn.getY(216 * 3).toFixed(3)})`);
    const tnX = Math.sin(0.36), tnZ = -Math.cos(0.36);
    const ribDot = sn.getX(296 * 3) * tnX + sn.getZ(296 * 3) * tnZ;
    assert.ok(ribDot > 0.5, `bull scarf (${anchorLabel}) ribbon front normal faces outward (dot=${ribDot.toFixed(3)})`);
    assert.ok(sn.getY(328 * 3) < -0.5, `bull scarf (${anchorLabel}) bottom hem normal faces -Y (got ${sn.getY(328 * 3).toFixed(3)})`);
    sg.dispose();
  }

  // Exact triangle-triangle intersection test using Three.js runtime XYZ head rotation
  const extractTris = (geo, matrix = null) => {
    const p = geo.getAttribute('position');
    const idx = geo.index;
    const count = idx ? idx.count : p.count;
    const tris = [];
    const readV = i => {
      const pt = new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i);
      if (matrix) pt.applyMatrix4(matrix);
      return pt;
    };
    for (let i = 0; i < count; i += 3) tris.push([readV(i), readV(i + 1), readV(i + 2)]);
    return tris;
  };
  const segIntersectsTri = (p0, p1, t0, t1, t2) => {
    const dirX = p1.x - p0.x, dirY = p1.y - p0.y, dirZ = p1.z - p0.z;
    const e1X = t1.x - t0.x, e1Y = t1.y - t0.y, e1Z = t1.z - t0.z;
    const e2X = t2.x - t0.x, e2Y = t2.y - t0.y, e2Z = t2.z - t0.z;
    const hX = dirY * e2Z - dirZ * e2Y, hY = dirZ * e2X - dirX * e2Z, hZ = dirX * e2Y - dirY * e2X;
    const det = e1X * hX + e1Y * hY + e1Z * hZ;
    if (Math.abs(det) < 1e-8) return false;
    const inv = 1 / det;
    const sX = p0.x - t0.x, sY = p0.y - t0.y, sZ = p0.z - t0.z;
    const u = inv * (sX * hX + sY * hY + sZ * hZ);
    if (u < 0 || u > 1) return false;
    const qX = sY * e1Z - sZ * e1Y, qY = sZ * e1X - sX * e1Z, qZ = sX * e1Y - sY * e1X;
    const v2 = inv * (dirX * qX + dirY * qY + dirZ * qZ);
    if (v2 < 0 || u + v2 > 1) return false;
    const t = inv * (e2X * qX + e2Y * qY + e2Z * qZ);
    return t > 1e-6 && t < 1 - 1e-6;
  };
  const triTriIntersect = (a0, a1, a2, b0, b1, b2) => {
    if (Math.max(a0.x, a1.x, a2.x) < Math.min(b0.x, b1.x, b2.x) || Math.min(a0.x, a1.x, a2.x) > Math.max(b0.x, b1.x, b2.x)) return false;
    if (Math.max(a0.y, a1.y, a2.y) < Math.min(b0.y, b1.y, b2.y) || Math.min(a0.y, a1.y, a2.y) > Math.max(b0.y, b1.y, b2.y)) return false;
    if (Math.max(a0.z, a1.z, a2.z) < Math.min(b0.z, b1.z, b2.z) || Math.min(a0.z, a1.z, a2.z) > Math.max(b0.z, b1.z, b2.z)) return false;
    return segIntersectsTri(a0, a1, b0, b1, b2) || segIntersectsTri(a1, a2, b0, b1, b2) || segIntersectsTri(a2, a0, b0, b1, b2)
      || segIntersectsTri(b0, b1, a0, a1, a2) || segIntersectsTri(b1, b2, a0, a1, a2) || segIntersectsTri(b2, b0, a0, a1, a2);
  };
  const headClearsScarfAnchor = (headTrisLocal, headPivot, scarfAnchor) => {
    const sg = buildBullScarfGeometry(scarfAnchor);
    const sTris = extractTris(sg);
    const sBox = sg.boundingBox;
    let hits = 0;
    const euler = new THREE.Euler(0, 0, 0, 'XYZ');
    const headMat = new THREE.Matrix4();
    const ta = new THREE.Vector3(), tb = new THREE.Vector3(), tc = new THREE.Vector3();
    for (const yaw of [-1.2, -1.15, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.15, 1.2]) {
      for (const pitch of [-0.25, -0.12, 0, 0.12, 0.25]) {
        euler.set(pitch, yaw, 0, 'XYZ');
        headMat.makeRotationFromEuler(euler);
        headMat.setPosition(headPivot);
        for (const [ha, hb, hc] of headTrisLocal) {
          ta.copy(ha).applyMatrix4(headMat);
          tb.copy(hb).applyMatrix4(headMat);
          tc.copy(hc).applyMatrix4(headMat);
          if (Math.max(ta.x, tb.x, tc.x) < sBox.min.x || Math.min(ta.x, tb.x, tc.x) > sBox.max.x) continue;
          if (Math.max(ta.y, tb.y, tc.y) < sBox.min.y || Math.min(ta.y, tb.y, tc.y) > sBox.max.y) continue;
          if (Math.max(ta.z, tb.z, tc.z) < sBox.min.z || Math.min(ta.z, tb.z, tc.z) > sBox.max.z) continue;
          for (const [sa, sb2, sc2] of sTris) {
            if (triTriIntersect(ta, tb, tc, sa, sb2, sc2)) hits++;
          }
        }
      }
    }
    sg.dispose();
    return hits;
  };

  for (const variant of ['highland-bull.glb', 'highland-bull-low.glb']) {
    const isLowVariant = variant.includes('-low');
    const buf = readFileSync(resolve(root, 'web/public/models', variant));
    const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
    gltf.scene.updateMatrixWorld(true);
    const bodyNode = gltf.scene.getObjectByName('body');
    const headNode = gltf.scene.getObjectByName('head');
    const headMesh = gltf.scene.getObjectByName('head_mesh');
    const torsoSrc = gltf.scene.getObjectByName('torso');
    assert.ok(bodyNode && headNode && headMesh && torsoSrc, `${variant}: body, head, head_mesh and torso exist`);
    const inv = new THREE.Matrix4().copy(headNode.matrixWorld).invert();
    const mat = new THREE.Matrix4().multiplyMatrices(inv, headMesh.matrixWorld);
    const bodyInv = new THREE.Matrix4().copy(bodyNode.matrixWorld).invert();
    const torsoMat = new THREE.Matrix4().multiplyMatrices(bodyInv, torsoSrc.matrixWorld);
    const posAttr = headMesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    let crownMaxY = -Infinity;
    let hornSpanX = 0;
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
      if (Math.abs(v.x) < 0.08 && v.z > -0.20 && v.z < 0.10) crownMaxY = Math.max(crownMaxY, v.y);
      hornSpanX = Math.max(hornSpanX, Math.abs(v.x));
    }
    const glbHeadTris = extractTris(headMesh.geometry, mat);
    const headPivotLocal = headNode.getWorldPosition(new THREE.Vector3()).sub(bodyNode.getWorldPosition(new THREE.Vector3()));
    const variantScarfAnchor = isLowVariant ? BULL_SCARF_LOW_ANCHOR : BULL_SCARF_ANCHOR;
    assert.equal(
      headClearsScarfAnchor(glbHeadTris, headPivotLocal, variantScarfAnchor),
      0,
      `${variant}: scarf clears head, horns and beard at every turn (XYZ Euler yaw ±1.2, pitch ±0.25)`,
    );

    const makeDecodedTorsoMesh = () => {
      const p = torsoSrc.geometry.getAttribute('position');
      const n = torsoSrc.geometry.getAttribute('normal');
      const c = torsoSrc.geometry.getAttribute('color');
      const positions = new Float32Array(p.count * 3);
      const normals = new Float32Array(p.count * 3);
      const colours = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(torsoMat);
        positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
        v.fromBufferAttribute(n, i).transformDirection(torsoMat);
        normals[i * 3] = v.x; normals[i * 3 + 1] = v.y; normals[i * 3 + 2] = v.z;
        colours[i * 3] = c ? c.getX(i) : 0.4;
        colours[i * 3 + 1] = c ? c.getY(i) : 0.2;
        colours[i * 3 + 2] = c ? c.getZ(i) : 0.1;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      if (torsoSrc.geometry.index) g.setIndex(Array.from(torsoSrc.geometry.index.array));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
      mesh.name = 'torso';
      return mesh;
    };

    // Exercise fallback rig FIRST (matching runtime startup order), checking crown, horn and scarf fit on fallback.
    const fallbackRig = createHighlandBull(false);
    fallbackRig.root.updateMatrixWorld(true);
    const fbInv = new THREE.Matrix4().copy(fallbackRig.head.matrixWorld).invert();
    const fbMat = new THREE.Matrix4();
    let fbCrownMaxY = -Infinity;
    let fbHornSpanX = 0;
    const fbHeadTris = [];
    fallbackRig.head.traverse(o => {
      if (!o.isMesh) return;
      fbMat.multiplyMatrices(fbInv, o.matrixWorld);
      fbHeadTris.push(...extractTris(o.geometry, fbMat));
      const p = o.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(fbMat);
        if (Math.abs(v.x) < 0.12 && v.z > -0.25 && v.z < 0.15) fbCrownMaxY = Math.max(fbCrownMaxY, v.y);
        fbHornSpanX = Math.max(fbHornSpanX, Math.abs(v.x));
      }
    });
    assert.equal(
      headClearsScarfAnchor(fbHeadTris, fallbackRig.head.position, BULL_FALLBACK_SCARF_ANCHOR),
      0,
      `${variant}: fallback scarf clears built-in code bull head across turns (XYZ Euler)`,
    );
    const fbTorsoTrisBefore = (fallbackRig.torso.geometry.index ? fallbackRig.torso.geometry.index.count : fallbackRig.torso.geometry.getAttribute('position').count) / 3;
    const bullHat = new ChristmasBullHat(true, isLowVariant);
    bullHat.attach(fallbackRig, false);
    assert.equal(bullHat.scarfAttached, true, `${variant}: fallback scarf attaches to built-in bull`);
    assert.equal(bullHat.mergedIntoTorso, true, `${variant}: fallback scarf merges into built-in torso (+0 draws)`);
    assert.equal(bullHat.scarfMesh, null, `${variant}: fallback merged scarf creates no separate mesh`);
    const fbTorsoTrisAfter = (fallbackRig.torso.geometry.index ? fallbackRig.torso.geometry.index.count : fallbackRig.torso.geometry.getAttribute('position').count) / 3;
    assert.equal(fbTorsoTrisAfter, fbTorsoTrisBefore + bullHat.scarfTriangles, `${variant}: fallback torso includes exact scarf triangles`);
    const fbScarfWorld = bullHat.scarfWorldBounds;
    assert.ok(fbScarfWorld && fbScarfWorld.min.y > 0.25 && fbScarfWorld.max.y < 1.25, `${variant}: fallback scarf seats around bull neck (y=${fbScarfWorld?.min.y.toFixed(2)}..${fbScarfWorld?.max.y.toFixed(2)})`);
    if (!isLowVariant) {
      assert.ok(bullHat.mesh && bullHat.mesh.parent === fallbackRig.head, `${variant}: fallback hat hangs from fallback head`);
      fallbackRig.root.updateMatrixWorld(true);
      const fbHatBox = new THREE.Box3();
      const fbHatInv = new THREE.Matrix4().copy(fallbackRig.head.matrixWorld).invert();
      const fbHatMat = new THREE.Matrix4().multiplyMatrices(fbHatInv, bullHat.mesh.matrixWorld);
      const hatPosAttr = bullHat.mesh.geometry.getAttribute('position');
      for (let i = 0; i < hatPosAttr.count; i++) {
        fbHatBox.expandByPoint(v.fromBufferAttribute(hatPosAttr, i).applyMatrix4(fbHatMat));
      }
      const fbMaxLocalX = Math.max(Math.abs(fbHatBox.min.x), Math.abs(fbHatBox.max.x));
      assert.ok(fbHatBox.min.y >= 0.10 && fbHatBox.min.y <= fbCrownMaxY + 0.02, `${variant}: fallback hat cuff (${fbHatBox.min.y.toFixed(3)}) sits on fallback crown (${fbCrownMaxY.toFixed(3)}) without floating`);
      assert.ok(fbHatBox.max.y > fbCrownMaxY + 0.15, `${variant}: fallback hat cone rises above fallback crown (${fbHatBox.max.y.toFixed(3)})`);
      assert.ok(fbMaxLocalX < fbHornSpanX * 0.45, `${variant}: fallback hat sits between fallback horns (|x|<=${fbMaxLocalX.toFixed(3)} vs ${fbHornSpanX.toFixed(3)})`);
    }
    const sharedGeo = bullHat.mesh?.geometry ?? null;
    const sharedMat = bullHat.mesh?.material ?? null;

    // Swap from fallback rig -> GLB rig (same order as animals.ts: attach to GLB BEFORE disposing fallback)
    const bullRoot = new THREE.Group();
    const bullBody = new THREE.Group();
    const bullHead = new THREE.Group();
    bullHead.position.copy(headNode.getWorldPosition(new THREE.Vector3()));
    const glbTorsoMesh = makeDecodedTorsoMesh();
    const glbTorsoBaseTris = (glbTorsoMesh.geometry.index ? glbTorsoMesh.geometry.index.count : glbTorsoMesh.geometry.getAttribute('position').count) / 3;
    bullBody.add(glbTorsoMesh);
    bullRoot.add(bullBody);
    bullBody.add(bullHead);
    bullHat.attach({ root: bullRoot, body: bullBody, head: bullHead, torso: glbTorsoMesh }, true);
    assert.equal(fallbackRig.head.getObjectByName(BULL_HAT_NAME), undefined, `${variant}: fallback head loses hat after GLB swap`);
    const fbTorsoTrisRestored = (fallbackRig.torso.geometry.index ? fallbackRig.torso.geometry.index.count : fallbackRig.torso.geometry.getAttribute('position').count) / 3;
    assert.equal(fbTorsoTrisRestored, fbTorsoTrisBefore, `${variant}: fallback torso restores original geometry on GLB swap`);
    fallbackRig.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    assert.equal(bullHat.scarfAttached, true, `${variant}: GLB scarf attaches`);
    assert.equal(bullHat.mergedIntoTorso, true, `${variant}: GLB scarf merges into rig.torso (+0 draw calls)`);
    assert.equal(bullHat.scarfMesh, null, `${variant}: GLB merged scarf adds no separate mesh`);
    const glbTorsoMergedTris = (glbTorsoMesh.geometry.index ? glbTorsoMesh.geometry.index.count : glbTorsoMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(glbTorsoMergedTris, glbTorsoBaseTris + bullHat.scarfTriangles, `${variant}: GLB torso includes exact scarf triangles`);
    const scarfBounds0 = bullHat.scarfWorldBounds;
    assert.ok(scarfBounds0 && scarfBounds0.min.y > 0.25 && scarfBounds0.max.y <= (isLowVariant ? 1.20 : 1.15), `${variant}: GLB scarf hugs nape without floating (y=${scarfBounds0?.min.y.toFixed(3)}..${scarfBounds0?.max.y.toFixed(3)})`);
    if (!isLowVariant) {
      assert.ok(bullHat.mesh && bullHat.mesh.parent === bullHead, `${variant}: hat hangs directly from GLB bull head`);
      assert.equal(bullHat.mesh.geometry, sharedGeo, `${variant}: GLB swap retains hat geometry`);
      assert.equal(bullHat.mesh.material, sharedMat, `${variant}: GLB swap retains hat material`);
      assert.equal(bullHat.mesh.name, BULL_HAT_NAME, `${variant}: hat has bull name`);
      assert.ok(bullHat.hatTriangles >= 80 && bullHat.hatTriangles <= 320, `${variant}: hat tris ${bullHat.hatTriangles} low-poly`);
      assert.equal(bullHat.mesh.material.map, null, `${variant}: hat has zero textures`);
      // Compute hat local bounds inside GLB bullHead
      bullRoot.updateMatrixWorld(true);
      const hatBox = new THREE.Box3().setFromObject(bullHat.mesh);
      const headOrigin = bullHead.getWorldPosition(new THREE.Vector3());
      const minLocalY = hatBox.min.y - headOrigin.y;
      const maxLocalY = hatBox.max.y - headOrigin.y;
      const maxLocalX = Math.max(Math.abs(hatBox.min.x - headOrigin.x), Math.abs(hatBox.max.x - headOrigin.x));
      assert.ok(minLocalY >= 0.08 && minLocalY <= crownMaxY + 0.01, `${variant}: hat cuff (${minLocalY.toFixed(3)}) sits on crown (${crownMaxY.toFixed(3)}) without floating`);
      assert.ok(maxLocalY > crownMaxY + 0.12, `${variant}: hat cone rises cleanly above crown (${maxLocalY.toFixed(3)})`);
      assert.ok(maxLocalX < hornSpanX * 0.65, `${variant}: hat sits between horns (|x|<=${maxLocalX.toFixed(3)} vs horn ${hornSpanX.toFixed(3)})`);
    }
    // Verify hat follows head rotation while scarf stays fixed on body
    bullHead.rotation.y = -0.8;
    bullRoot.updateMatrixWorld(true);
    const pLeft = bullHat.mesh ? bullHat.mesh.getWorldPosition(new THREE.Vector3()) : null;
    const sLeft = bullHat.scarfWorldBounds;
    bullHead.rotation.y = 0.8;
    bullRoot.updateMatrixWorld(true);
    const pRight = bullHat.mesh ? bullHat.mesh.getWorldPosition(new THREE.Vector3()) : null;
    const sRight = bullHat.scarfWorldBounds;
    if (pLeft && pRight) {
      assert.ok(pLeft.distanceTo(pRight) > 0.1, `${variant}: hat follows bull head rotation (delta=${pLeft.distanceTo(pRight).toFixed(3)} m)`);
    }
    assert.ok(sLeft && sRight && sLeft.min.distanceTo(sRight.min) < 1e-6 && sLeft.max.distanceTo(sRight.max) < 1e-6, `${variant}: scarf stays anchored on rig.body when head turns`);
    bullHat.dispose();
    assert.equal(bullHat.mesh, null, `${variant}: dispose removes bull hat`);
    assert.equal(bullHat.scarfAttached, false, `${variant}: dispose removes bull scarf`);
    const glbTorsoRestored = (glbTorsoMesh.geometry.index ? glbTorsoMesh.geometry.index.count : glbTorsoMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(glbTorsoRestored, glbTorsoBaseTris, `${variant}: dispose restores original GLB torso geometry`);
    glbTorsoMesh.geometry.dispose();
    glbTorsoMesh.material.dispose();

    // Separate-mesh fallback: when rig has no mergeable torso mesh, scarf mounts on rig.body (never rig.head) with 0 textures
    const noTorsoRoot = new THREE.Group();
    const noTorsoBody = new THREE.Group();
    const noTorsoHead = new THREE.Group();
    noTorsoHead.position.copy(headNode.getWorldPosition(new THREE.Vector3()));
    noTorsoRoot.add(noTorsoBody);
    noTorsoBody.add(noTorsoHead);
    const sepHat = new ChristmasBullHat(true, false);
    sepHat.attach({ root: noTorsoRoot, body: noTorsoBody, head: noTorsoHead }, true);
    assert.equal(sepHat.mergedIntoTorso, false, `${variant}: no-torso rig uses separate scarf mesh fallback`);
    assert.ok(sepHat.scarfMesh && sepHat.scarfMesh.parent === noTorsoBody, `${variant}: separate scarf fallback mounts on rig.body`);
    assert.equal(sepHat.scarfMesh.name, BULL_SCARF_NAME, `${variant}: separate scarf fallback uses BULL_SCARF_NAME`);
    assert.equal(sepHat.scarfMesh.material.map, null, `${variant}: separate scarf fallback uses zero textures`);
    sepHat.dispose();
    assert.equal(noTorsoBody.getObjectByName(BULL_SCARF_NAME), undefined, `${variant}: separate scarf fallback removed on dispose`);

    // Phone LOW: hat merges into rig.head and scarf merges into rig.torso (strictly 2 draws total, +0 draw calls)
    const lowFallback = createHighlandBull(false);
    const lowFbDrawsBefore = (() => { let n = 0; lowFallback.root.traverse(o => { if (o.isMesh) n++; }); return n; })();
    const lowHat = new ChristmasBullHat(true, true);
    lowHat.attach(lowFallback, false);
    const lowFbDrawsAfter = (() => { let n = 0; lowFallback.root.traverse(o => { if (o.isMesh) n++; }); return n; })();
    assert.equal(lowHat.mergedIntoHead, true, `${variant}: phone LOW merges hat into fallback head mesh`);
    assert.equal(lowHat.mergedIntoTorso, true, `${variant}: phone LOW merges scarf into fallback torso mesh`);
    assert.equal(lowHat.mesh, null, `${variant}: phone LOW creates zero separate hat mesh on fallback`);
    assert.equal(lowHat.scarfMesh, null, `${variant}: phone LOW creates zero separate scarf mesh on fallback`);
    assert.equal(lowFbDrawsAfter, lowFbDrawsBefore, `${variant}: phone LOW adds strictly 0 draw calls on fallback`);

    // Swap fallback -> GLB on phone LOW (must restore fallback geometry before fallback disposal and merge into GLB head_mesh + torso with +0 draws)
    const lowRoot = new THREE.Group();
    const lowBody = new THREE.Group();
    const lowHead = new THREE.Group();
    lowHead.position.copy(headNode.getWorldPosition(new THREE.Vector3()));
    const lowTorsoMesh = makeDecodedTorsoMesh();
    const lowTorsoBaseTris = (lowTorsoMesh.geometry.index ? lowTorsoMesh.geometry.index.count : lowTorsoMesh.geometry.getAttribute('position').count) / 3;
    lowBody.add(lowTorsoMesh);
    const glbHeadGeo = headMesh.geometry.clone();
    if (!glbHeadGeo.getAttribute('color')) {
      const c = new Float32Array(glbHeadGeo.getAttribute('position').count * 3).fill(0.4);
      glbHeadGeo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    const glbHeadMesh = new THREE.Mesh(glbHeadGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    glbHeadMesh.name = 'head_mesh';
    glbHeadMesh.applyMatrix4(mat);
    lowHead.add(glbHeadMesh);
    lowRoot.add(lowBody);
    lowBody.add(lowHead);
    const baseTris = (glbHeadMesh.geometry.index ? glbHeadMesh.geometry.index.count : glbHeadMesh.geometry.getAttribute('position').count) / 3;
    lowHat.attach({ root: lowRoot, body: lowBody, head: lowHead, torso: lowTorsoMesh }, true);
    lowFallback.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    let lowGlbDraws = 0;
    lowRoot.traverse(o => { if (o.isMesh) lowGlbDraws++; });
    assert.equal(lowHat.mergedIntoHead, true, `${variant}: phone LOW merges hat into GLB head_mesh`);
    assert.equal(lowHat.mergedIntoTorso, true, `${variant}: phone LOW merges scarf into GLB torso`);
    assert.equal(lowHat.mesh, null, `${variant}: phone LOW adds no separate mesh to GLB head`);
    assert.equal(lowHat.scarfMesh, null, `${variant}: phone LOW adds no separate mesh to GLB body`);
    assert.equal(lowGlbDraws, 2, `${variant}: phone LOW GLB stays 2 draws (torso + head_mesh, +0 draw calls)`);
    const mergedTris = (glbHeadMesh.geometry.index ? glbHeadMesh.geometry.index.count : glbHeadMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(mergedTris, baseTris + lowHat.hatTriangles, `${variant}: phone LOW merged head geometry includes exact hat triangles`);
    const mergedTorsoTris = (lowTorsoMesh.geometry.index ? lowTorsoMesh.geometry.index.count : lowTorsoMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(mergedTorsoTris, lowTorsoBaseTris + lowHat.scarfTriangles, `${variant}: phone LOW merged torso geometry includes exact scarf triangles`);
    const lowHatBounds = lowHat.hatWorldBounds;
    assert.ok(lowHatBounds && !lowHatBounds.isEmpty(), `${variant}: phone LOW merged hat exposes world bounds`);
    const lowHeadOrigin = lowHead.getWorldPosition(new THREE.Vector3());
    const lowMinY = lowHatBounds.min.y - lowHeadOrigin.y;
    const lowMaxY = lowHatBounds.max.y - lowHeadOrigin.y;
    assert.ok(lowMinY >= 0.08 && lowMinY <= crownMaxY + 0.01, `${variant}: phone LOW merged hat cuff sits on crown (${lowMinY.toFixed(3)})`);
    assert.ok(lowMaxY > crownMaxY + 0.12, `${variant}: phone LOW merged hat cone rises cleanly above crown (${lowMaxY.toFixed(3)})`);
    const lowScarfBounds = lowHat.scarfWorldBounds;
    assert.ok(lowScarfBounds && lowScarfBounds.min.y > 0.25 && lowScarfBounds.max.y <= 1.20, `${variant}: phone LOW merged scarf hugs nape (${lowScarfBounds?.min.y.toFixed(3)}..${lowScarfBounds?.max.y.toFixed(3)})`);
    lowHat.dispose();
    const restoredTris = (glbHeadMesh.geometry.index ? glbHeadMesh.geometry.index.count : glbHeadMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(restoredTris, baseTris, `${variant}: phone LOW dispose restores original GLB head geometry`);
    const restoredTorsoTris = (lowTorsoMesh.geometry.index ? lowTorsoMesh.geometry.index.count : lowTorsoMesh.geometry.getAttribute('position').count) / 3;
    assert.equal(restoredTorsoTris, lowTorsoBaseTris, `${variant}: phone LOW dispose restores original GLB torso geometry`);
    glbHeadGeo.dispose();
    glbHeadMesh.material.dispose();
    lowTorsoMesh.geometry.dispose();
    lowTorsoMesh.material.dispose();
  }

  // Synthetic road near HIGHLAND_BULL_POSITION: unique post bulbs, planned-rail seating, level-8 gate & HOUSE_BUDGET
  const synthVillage = [624271, 5103301];
  const bullOrigin = bullWorldOrigin(synthVillage);
  const synthRoad = {
    id: 55, kind: 3, bridge: false, halfWidth: 2.6, name: 'Mabou Mines Road',
    pts: Array.from({ length: 40 }, (_, i) => [bullOrigin.x + 5.3, bullOrigin.z + 100 - i * 5]),
  };
  const synthRoads = {
    nearest: (x, z, maxDist, filter) => {
      if (filter && !filter(synthRoad)) return null;
      let best = null;
      for (let i = 0; i < synthRoad.pts.length - 1; i++) {
        const [ax, az] = synthRoad.pts[i], [bx, bz] = synthRoad.pts[i + 1];
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len)));
        const px = ax + dx * t, pz = az + dz * t, dist = Math.hypot(x - px, z - pz);
        if (dist <= maxDist && (!best || dist < best.dist)) {
          best = { road: synthRoad, x: px, z: pz, heading: Math.atan2(dx, -dz), seg: i, t, dist };
        }
      }
      return best;
    },
  };
  for (const low of [false, true]) {
    const railAcc = new DisplayAccumulator(low);
    railAcc.beginHouse({ maxBulbs: HOUSE_BUDGET.maxBulbs, maxProps: HOUSE_BUDGET.maxProps, maxLightPools: HOUSE_BUDGET.maxLightPools });
    const res = emitBullGuardrailChristmas(railAcc, synthRoads, synthVillage, { levelAt: () => 8, heightAt: () => 80 });
    assert.equal(res.spans, BULL_RAIL_SPANS, `bull guardrail (${low ? 'phone' : 'desktop'}) emits ${BULL_RAIL_SPANS} spans`);
    assert.ok(res.bulbs >= 40 && res.bulbs <= HOUSE_BUDGET.maxBulbs, `bull guardrail bulbs ${res.bulbs} inside HOUSE_BUDGET`);
    assert.equal(res.pools, BULL_RAIL_POOLS, `bull guardrail emits ${BULL_RAIL_POOLS} night pools`);
    assert.equal(railAcc.totalTriangles, 0, 'bull guardrail light string adds 0 triangles');
    // Zero duplicate bulbs at interior posts
    const uniquePos = new Set();
    for (let i = 0; i < railAcc.bulbPos.length; i += 3) {
      uniquePos.add(`${railAcc.bulbPos[i].toFixed(3)},${railAcc.bulbPos[i + 1].toFixed(3)},${railAcc.bulbPos[i + 2].toFixed(3)}`);
    }
    assert.equal(uniquePos.size, res.bulbs, `bull guardrail (${low ? 'phone' : 'desktop'}) has zero duplicate post bulbs (${uniquePos.size} === ${res.bulbs})`);
  }
  const bullLatePools = [];
  let plannerReady = false;
  let railRev = 1;
  let railHasSpans = false;
  let railVisible = false;
  const mockGuardrails = {
    railReady: () => plannerReady,
    railStateKey: () => {
      if (!railVisible) return railHasSpans ? `culled:${plannerReady ? 1 : 0}` : `${railRev}:0:0`;
      return `${railRev}:1:${railHasSpans ? 12 : 0}:${plannerReady ? 1 : 0}`;
    },
    railTopAt: (_road, _side, along, requireVisible = true) => {
      if (!railHasSpans) return null;
      if (requireVisible && !railVisible) return null;
      // Simulate a rail run covering the main bull stretch; leave final 3 m unplanned to verify non-rail stations stay hidden.
      if (along > 128) return null;
      const z = bullOrigin.z + 100 - along;
      return { x: bullOrigin.x + 1.5, y: 80.71 + (z - bullOrigin.z) * 0.05, z };
    },
  };
  const lazyBullDisp = new ChristmasDisplays({
    area: 'mabou', buildings: [], styles: {}, village: synthVillage, exag: 1.5, seaLevel: 0,
    low: false, nightLevel: 1, groundAt: () => NaN, customModules: {},
    extraEmit: acc => { emitBullGuardrailChristmas(acc, synthRoads, synthVillage, null, mockGuardrails); },
    extraOrigin: bullOrigin,
    onLatePools: pools => bullLatePools.push(...pools),
  });
  assert.deepEqual(lazyBullDisp.violations, [], `bull guardrail display obeys budget: ${JSON.stringify(lazyBullDisp.violations)}`);
  assert.equal(lazyBullDisp.drawCalls, 1, 'bull guardrail lights render in 1 shared Points draw call');
  let bullLevel = 7;
  const bullTerrain = {
    levelAt: () => bullLevel,
    heightAt: (_x, z) => 80 + (z - bullOrigin.z) * 0.05,
  };
  const countSeatedBulbs = (attr) => {
    let seated = 0, hidden = 0;
    for (let i = 0; i < attr.count; i++) {
      if (attr.getY(i) < -400) hidden++; else seated++;
    }
    return { seated, hidden };
  };
  const railPts = lazyBullDisp.group.getObjectByName('christmas-bulbs');
  const seatedPos = railPts.geometry.getAttribute('position');
  // 1) At level 7 even if planner claims ready with visible spans, wait for level 8
  plannerReady = true; railHasSpans = true; railVisible = true;
  for (let i = 0; i < 15; i++) lazyBullDisp.update(i * 0.1, 900, 1, bullTerrain, bullOrigin);
  assert.equal(bullLatePools.length, 0, 'bull guardrail lights wait for level 8 before seating');
  assert.equal(countSeatedBulbs(seatedPos).seated, 0, 'bull guardrail bulbs stay hidden before level 8');
  // 2) At level 8 while rail has not built yet (no visible mesh / spans), wait
  bullLevel = 8; plannerReady = false; railHasSpans = false; railVisible = false;
  for (let i = 0; i < 15; i++) lazyBullDisp.update(i * 0.1, 900, 1, bullTerrain, bullOrigin);
  assert.equal(bullLatePools.length, 0, 'bull guardrail lights wait until rail chunk is built and visible');
  assert.equal(countSeatedBulbs(seatedPos).seated, 0, 'bull guardrail bulbs stay hidden before rail chunk builds');
  // 3) Staged tile load: planner is current at rev 1 with empty spans -> bulbs stay hidden, then rev 2 builds spans -> bulbs appear!
  plannerReady = true; railRev = 1; railHasSpans = false; railVisible = false;
  for (let i = 0; i < 15; i++) lazyBullDisp.update(i * 0.1, 900, 1, bullTerrain, bullOrigin);
  assert.equal(countSeatedBulbs(seatedPos).seated, 0, 'empty staged rail plan keeps bulbs hidden');
  assert.equal(bullLatePools.length, 0, 'empty staged rail plan holds back night pools');
  railRev = 2; railHasSpans = true; railVisible = true;
  for (let i = 0; i < 15; i++) lazyBullDisp.update(i * 0.1, 900, 1, bullTerrain, bullOrigin);
  assert.equal(bullLatePools.length, BULL_RAIL_POOLS, 'both bull guardrail night pools fire once staged rail appears');
  const afterBuild = countSeatedBulbs(seatedPos);
  for (let i = 0; i < seatedPos.count; i++) {
    const y = seatedPos.getY(i), z = seatedPos.getZ(i);
    if (y < -400) continue;
    const expectedTop = 80.71 + (z - bullOrigin.z) * 0.05 + BULL_RAIL_POST_OFFSET;
    assert.ok(y <= expectedTop + 0.005 && y >= expectedTop - BULL_RAIL_DROOP - 0.005, `seated guardrail bulb ${i} matches planned rail top (${y.toFixed(3)} vs ${expectedTop.toFixed(3)})`);
  }
  assert.ok(afterBuild.seated >= 75 && afterBuild.hidden >= 1, `planned stations seated (${afterBuild.seated}) and unplanned tail stayed hidden (${afterBuild.hidden})`);
  // 3b) Terrain revision bump while built rail mesh stays visible: bulbs MUST stay visible (zero flicker)
  plannerReady = false;
  for (let i = 0; i < 12; i++) lazyBullDisp.update(0.05 + i * 0.02, 900, 1, bullTerrain, bullOrigin);
  assert.equal(countSeatedBulbs(seatedPos).seated, afterBuild.seated, 'visible built rail keeps bulbs lit while waiting to replan after a terrain revision bump');
  plannerReady = true;
  // 4) LOW rail chunk culling: hides immediately on the VERY FIRST update (0-frame lag) and restores on return without duplicating pools
  railVisible = false;
  const farView = { x: bullOrigin.x + 600, z: bullOrigin.z };
  lazyBullDisp.update(0.1, 900, 1, bullTerrain, farView);
  assert.equal(countSeatedBulbs(seatedPos).seated, 0, 'culled rail chunk hides all guardrail bulbs on the very next update (0-frame lag)');
  // 5) Two-chunk boundary: one chunk culls and goes stale while its neighbour stays visible -> only culled chunk's bulbs hide!
  railVisible = true; plannerReady = true;
  lazyBullDisp.update(0.2, 900, 1, bullTerrain, bullOrigin);
  assert.equal(countSeatedBulbs(seatedPos).seated, afterBuild.seated, 'visible rail chunk restores all guardrail bulbs on first update');
  railVisible = false; plannerReady = false;
  lazyBullDisp.update(0.3, 900, 1, bullTerrain, farView);
  assert.equal(countSeatedBulbs(seatedPos).seated, 0, 'culled chunk hides immediately even while a neighbour chunk is replanning');
  railVisible = true; plannerReady = true;
  lazyBullDisp.update(0.4, 900, 1, bullTerrain, bullOrigin);
  assert.equal(countSeatedBulbs(seatedPos).seated, afterBuild.seated, 'visible rail chunk restores all guardrail bulbs after replan');
  assert.equal(bullLatePools.length, BULL_RAIL_POOLS, 're-showing culled rail does not duplicate night pools');
  assert.ok(BULL_RAIL_LIGHT_Y > 0.7, 'BULL_RAIL_LIGHT_Y above beam');
  lazyBullDisp.dispose();

  // 5b) Real two-chunk boundary probe: chunk A (along <= 105) culls and becomes stale while chunk B (along > 105) stays visible
  let chunkAVisible = true, chunkARev = 2, chunkBVisible = true;
  const splitGuardrails = {
    railReady: () => chunkARev === 2,
    railStateKey: () => `A:${chunkARev}:${chunkAVisible ? 1 : 0}|B:2:${chunkBVisible ? 1 : 0}|`,
    railTopAt: (_road, _side, along, requireVisible = true) => {
      if (along <= 105) {
        if (requireVisible && !chunkAVisible) return null;
      } else if (requireVisible && !chunkBVisible) {
        return null;
      }
      const z = bullOrigin.z + 100 - along;
      return { x: bullOrigin.x + 1.5, y: 80.71 + (z - bullOrigin.z) * 0.05, z };
    },
  };
  const splitDisp = new ChristmasDisplays({
    area: 'mabou', buildings: [], styles: {}, village: synthVillage, exag: 1.5, seaLevel: 0,
    low: true, nightLevel: 1, groundAt: () => NaN, customModules: {},
    extraEmit: acc => { emitBullGuardrailChristmas(acc, synthRoads, synthVillage, bullTerrain, splitGuardrails); },
    extraOrigin: bullOrigin,
  });
  const splitPos = splitDisp.group.getObjectByName('christmas-bulbs').geometry.getAttribute('position');
  const splitFull = countSeatedBulbs(splitPos).seated;
  assert.ok(splitFull >= 55, `two-chunk fixture starts with all ${splitFull} bulbs visible`);
  chunkAVisible = false; chunkARev = 1; // chunk A culled and stale; chunk B still visible!
  splitDisp.update(0.1, 844, 1, bullTerrain, bullOrigin);
  const splitPartial = countSeatedBulbs(splitPos);
  assert.ok(splitPartial.hidden > 0 && splitPartial.seated > 0, `culled stale chunk A hides (${splitPartial.hidden}) while visible neighbour chunk B keeps its bulbs (${splitPartial.seated})`);
  splitDisp.dispose();

  // Direct RailMesher geometry check across a rolled Mabou dent (both desktop & LOW section counts)
  const dentDamage = { road: synthRoad, start: 0, end: 20, tear: 10 };
  for (const low of [false, true]) {
    const pieces = low ? 2 : 4;
    const span = {
      ax: 0, az: 0, bx: 0, bz: -3.8, ya: 80, yb: 80.4, ua: 0, ub: 3.8, side: -1, pieces,
      shape: t => damageShape(8.1 + t * 3.8, dentDamage),
      drop: () => 0,
    };
    const mesher = new RailMesher(low);
    mesher.beam(span);
    const geo = mesher.geometry();
    const pos = geo.getAttribute('position');
    const railAttr = geo.getAttribute('rail');
    const topVerts = [];
    for (let i = 0; i < pos.count; i++) {
      if (railAttr.getZ(i) >= 0 && railAttr.getZ(i) < 1 && Math.abs(railAttr.getY(i) - 0.156) < 1e-4) {
        topVerts.push({ x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i) });
      }
    }
    assert.equal(topVerts.length, pieces + 1, `RailMesher (${low ? 'low' : 'high'}) emitted ${pieces + 1} top-edge vertices`);
    for (let j = 0; j <= pieces; j++) {
      const t = j / pieces;
      const got = beamTopEdgePoint(span, t);
      const tv = topVerts[j];
      const err = Math.hypot(got.x - tv.x, got.y - tv.y, got.z - tv.z);
      assert.ok(err < 1e-5, `beamTopEdgePoint agrees with RailMesher geometry at j=${j} (err=${err})`);
      // Independent roll check at the tear peak (t=0.5 -> along=10.0, roll=0.42 rad, ox=-1)
      if (Math.abs(t - 0.5) < 1e-6) {
        const d = span.shape(t);
        const vTop = 0.156 + d.lip;
        const expectedOut = d.bend + vTop * Math.sin(d.roll);
        const expectedX = -expectedOut;
        const expectedY = 80.2 + (LOOK.top - LOOK.depth / 2) - d.sag + vTop * Math.cos(d.roll);
        assert.ok(Math.abs(got.x - expectedX) < 1e-5 && Math.abs(got.y - expectedY) < 1e-5,
          `beamTopEdgePoint includes dent roll (${got.x.toFixed(4)} vs ${expectedX.toFixed(4)})`);
      }
    }
    geo.dispose();
  }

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
    assert.equal(signMesh.frustumCulled, true, 'christmas-signs enables frustum culling');
    assert.ok(signMesh.geometry.boundingSphere, 'christmas-signs has initial bounding sphere');
    const signSphereY0 = signMesh.geometry.boundingSphere.center.y;
    const signY0 = signMesh.geometry.getAttribute('position').getY(0);
    const bulbY0 = bulbMesh.geometry.getAttribute('position').getY(0);
    const riseTerrain = { levelAt: () => 6, heightAt: () => 24 };
    const viewAt = { x: signHouse.x - 624000, z: 5103000 - signHouse.y };
    for (let i = 0; i < 15; i++) signDisp.update(i * 0.1, 900, 1, riseTerrain, viewAt);
    const signY1 = signMesh.geometry.getAttribute('position').getY(0);
    const bulbY1 = bulbMesh.geometry.getAttribute('position').getY(0);
    assert.ok(Math.abs((signY1 - signY0) - 4) < 0.01, `yard sign rises +4 m with fine terrain (delta=${signY1 - signY0})`);
    assert.ok(Math.abs((signMesh.geometry.boundingSphere.center.y - signSphereY0) - 4) < 0.01, 'yard sign bounding sphere updates after terrain seating');
    assert.ok(Math.abs((bulbY1 - bulbY0) - 4) < 0.01, `yard sign corner bulbs rise +4 m too (delta=${bulbY1 - bulbY0})`);
    signDisp.dispose();

    // Solid + glow props merge into one christmas-props-solid draw call and seat both segments together
    const mergedSpec = {
      version: 1, area: 'mabou', buildingId: 801, title: 'Merged Solid Glow Test',
      eaves: { palette: 'warm-white', faces: 'front', pattern: 'steady' },
      figures: [{ kind: 'snowman', placement: 'front-left', lit: true, animate: 'sway' }],
    };
    const mergedDisp = new ChristmasDisplays({
      area: 'mabou', buildings: [signHouse], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
      low: true, nightLevel: 1, groundAt: () => 20,
      customModules: { './displays/mabou-801.json': mergedSpec },
    });
    assert.equal(mergedDisp.drawCalls, 2, 'bulbs + merged solid/glow props use 2 draw calls');
    const mergedMesh = mergedDisp.group.getObjectByName('christmas-props-solid');
    assert.ok(mergedMesh, 'merged christmas-props-solid mesh exists');
    assert.equal(mergedDisp.group.getObjectByName('christmas-props-glow'), undefined, 'no separate christmas-props-glow draw');
    const glowMask = mergedMesh.geometry.getAttribute('aGlow');
    const animAttr = mergedMesh.geometry.getAttribute('aAnim');
    const posAttr = mergedMesh.geometry.getAttribute('position');
    let solidIdx = -1, glowIdx = -1;
    for (let i = 0; i < glowMask.count; i++) {
      if (solidIdx < 0 && glowMask.getX(i) === 0) solidIdx = i;
      if (glowIdx < 0 && glowMask.getX(i) === 1) glowIdx = i;
    }
    assert.ok(solidIdx >= 0 && glowIdx > solidIdx, 'merged prop mesh contains both solid and glow vertices');
    const sY0 = posAttr.getY(solidIdx), gY0 = posAttr.getY(glowIdx), pY0 = animAttr.getY(glowIdx);
    for (let i = 0; i < 15; i++) mergedDisp.update(i * 0.1, 900, 1, riseTerrain, viewAt);
    assert.ok(Math.abs((posAttr.getY(solidIdx) - sY0) - 4) < 0.01, 'solid yard vertices seat +4 m in merged buffer');
    assert.ok(Math.abs((posAttr.getY(glowIdx) - gY0) - 4) < 0.01, 'glow yard vertices seat +4 m in merged buffer');
    assert.ok(Math.abs((animAttr.getY(glowIdx) - pY0) - 4) < 0.01, 'glow animation pivot seats +4 m in merged buffer');
    // Shadow pass excludes glow vertices via drawRange [0..solidVerts) and restores full drawRange afterwards
    assert.equal(mergedMesh.geometry.drawRange.count, Infinity, 'main pass draws full merged geometry');
    mergedMesh.onBeforeShadow();
    assert.equal(mergedMesh.geometry.drawRange.start, 0, 'shadow pass starts at solid vertex 0');
    assert.equal(mergedMesh.geometry.drawRange.count, glowIdx, 'shadow pass draws only solid vertices (excludes glow)');
    mergedMesh.onAfterShadow();
    assert.equal(mergedMesh.geometry.drawRange.count, Infinity, 'onAfterShadow restores full merged drawRange');
    mergedDisp.dispose();

    // Glow-only display opts out of shadow casting/receiving (shadowSet=true, castShadow=false)
    const glowOnlySpec = {
      version: 1, area: 'mabou', buildingId: 801, title: 'Glow Only Shadow Test',
      toppers: [{ kind: 'star', placement: 'gable-peak', palette: 'warm-white' }],
    };
    const glowOnlyDisp = new ChristmasDisplays({
      area: 'mabou', buildings: [signHouse], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
      low: false, nightLevel: 1, groundAt: () => 20,
      customModules: { './displays/mabou-801.json': glowOnlySpec },
    });
    const glowOnlyMesh = glowOnlyDisp.group.getObjectByName('christmas-props-solid');
    assert.ok(glowOnlyMesh, 'glow-only props still emit christmas-props-solid');
    assert.equal(glowOnlyMesh.castShadow, false, 'glow-only props do not cast shadows');
    assert.equal(glowOnlyMesh.receiveShadow, false, 'glow-only props do not receive shadows');
    assert.equal(glowOnlyMesh.userData.shadowSet, true, 'glow-only props mark shadowSet so shadows.ts skips them');
    glowOnlyDisp.dispose();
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
  const rawRoadsPath = area === 'mabou' ? resolve(root, 'data/baked/terrain/roads.json') : null;
  const mabouRoads = rawRoadsPath && existsSync(rawRoadsPath) ? new Roads(JSON.parse(readFileSync(rawRoadsPath, 'utf8')), manifest.village, { cartRoads: false, low: false }) : null;
  for (const low of [false, true]) {
    const depSite = area === 'porthood' ? new DepotSite(manifest.village) : null;
    const disp = new ChristmasDisplays({
      area, buildings, styles, village: manifest.village, exag: 1.5, seaLevel: manifest.seaLevel ?? 0,
      low, nightLevel: 1, groundAt: () => NaN, customModules: {},
      extraEmit: depSite
        ? acc => emitDepotChristmas(acc, depSite, 20, () => 20)
        : mabouRoads
          ? acc => { emitBullGuardrailChristmas(acc, mabouRoads, manifest.village, { levelAt: () => 8, heightAt: () => 80 }); }
          : undefined,
      extraOrigin: depSite?.centre ?? (mabouRoads ? bullWorldOrigin(manifest.village) : undefined),
    });
    assert.deepEqual(disp.violations, [], `${area} (${low ? 'phone' : 'desktop'}) budget violations: ${JSON.stringify(disp.violations)}`);
    assert.ok(disp.houses.length >= 10, `${area} decorates houses (${disp.houses.length})`);
    assert.ok(disp.drawCalls <= AREA_BUDGET.maxDisplayDrawCalls, `${area} draws ${disp.drawCalls} <= ${AREA_BUDGET.maxDisplayDrawCalls}`);
    disp.dispose();
  }
  auditedAreas++;
}

// 7. Showcase tier: SHOWCASE_BUDGET (15k tris / 2,500 bulbs), 27-house registry, strict audit, 400 m distance loading, phone simplified cap & comparison page
{
  assert.equal(SHOWCASE_BUDGET.maxTriangles, 15000, 'SHOWCASE_BUDGET maxTriangles is 15,000');
  assert.equal(SHOWCASE_BUDGET.maxBulbs, 2500, 'SHOWCASE_BUDGET maxBulbs is 2,500');
  assert.equal(SHOWCASE_BUDGET.minSpacingMetres, 250, 'SHOWCASE_BUDGET minSpacingMetres is 250 m');
  assert.equal(SHOWCASE_BUDGET.loadDistanceMetres, 400, 'SHOWCASE_BUDGET loadDistanceMetres is 400 m');

  // Registry integrity: 27 unique houses = 9 models x 3 efforts, unique blind indices 1..27, no civic numbers
  assert.equal(SHOWCASE_MODELS.length, 9, '9 showcase models');
  assert.equal(SHOWCASE_EFFORTS.length, 3, '3 showcase efforts');
  assert.equal(SHOWCASE_HOUSES.length, 27, '27 showcase houses');
  const slugs = new Set(SHOWCASE_HOUSES.map(h => h.slug));
  assert.equal(slugs.size, 27, '27 unique showcase house slugs');
  const blindIndices = new Set(SHOWCASE_HOUSES.map(h => h.blindIndex));
  assert.equal(blindIndices.size, 27, '27 unique blind indices');
  for (let i = 1; i <= 27; i++) assert.ok(blindIndices.has(i), `blindIndex ${i} present`);
  const combos = new Set(SHOWCASE_HOUSES.map(h => `${h.modelId}:${h.effort}`));
  assert.equal(combos.size, 27, 'every model x effort combination appears exactly once');
  for (const h of SHOWCASE_HOUSES) {
    assert.doesNotMatch(h.road, /^\d+\s/, `no civic number in road "${h.road}"`);
  }

  // tour=showcase turns Christmas season on off-season unless explicitly christmas=0 or stored off (matching radio-season precedence)
  assert.equal(readChristmasSettings(new URLSearchParams('tour=showcase'), '2026-10-10', true, memStore()).active, true, 'tour=showcase enables Christmas off-season');
  assert.equal(readChristmasSettings(new URLSearchParams('tour=showcase&christmas=0'), '2026-10-10', true, memStore()).active, false, 'christmas=0 overrides tour=showcase');
  const offStore = memStore();
  saveChristmasChoice('off', offStore);
  assert.equal(readChristmasSettings(new URLSearchParams('tour=showcase'), '2026-10-10', true, offStore).active, false, 'stored off beats tour=showcase in display season');
  assert.equal(readChristmasRadioSeason(new URLSearchParams('tour=showcase'), '2026-10-10', true, offStore).active, false, 'stored off beats tour=showcase in radio season');

  // Standard loader refuses tier="showcase" so showcase houses cannot bypass distance loading
  const stdReject = loadAreaCustomDisplays('mabou', {
    './displays/mabou-965.json': { version: 1, tier: 'showcase', area: 'mabou', buildingId: 965, title: 'Wrong Folder' },
  });
  assert.equal(stdReject.size, 0, 'standard custom loader rejects showcase-tier files');

  // Brand-aware comparison URLs & image path sanitization (matches web/src/site.ts exactly)
  assert.equal(showcaseAreaUrl('porthood', 'tour=showcase', 'justdrive.fakkeldy.ca', ''), '/porthood?tour=showcase', 'Just Drive puts area in path');
  assert.equal(showcaseAreaUrl('judique', 'xmas=gallery&house=277', 'mmm.fakkeldy.ca', ''), '/?area=judique&xmas=gallery&house=277', 'Mail puts area in query');
  assert.equal(showcaseAreaUrl('porthood', 'tour=showcase', 'localhost', '?site=just'), '/porthood?tour=showcase&site=just', 'localhost ?site=just preserves brand');
  assert.equal(showcaseAreaUrl('porthood', 'tour=showcase', '127.0.0.1', '?site=just'), '/?area=porthood&tour=showcase', '127.0.0.1 stays Mail brand matching site.ts');
  assert.equal(safeShowcaseImagePath('img/mabou-965.jpg'), '/showcase/img/mabou-965.jpg');
  assert.equal(safeShowcaseImagePath('../evil.png'), '', 'traversal image path rejected');
  assert.equal(safeShowcaseImagePath('javascript:alert(1)'), '', 'script URI image path rejected');

  // Showcase schema accepts primitives, lightStrings, lightArches, lightNets; standard tier rejects them
  const showcaseSynth = {
    id: 965, x: 624400, y: 5103300, ground: 20,
    footprint: [[0, 0], [16, 0], [16, 10], [0, 10]],
    axisDeg: 0, length: 16, width: 10, eave: 4.0, ridge: 6.8, roof: 'gable', kind: 'house', confidence: 0.9,
  };
  const validShowcase = {
    version: 1, tier: 'showcase', area: 'mabou', buildingId: 965, at: [624400, 5103300], title: 'Harbour Aurora Archway',
    eaves: { palette: 'warm-white', faces: 'all', icicles: true, spacing: 0.25, pattern: 'twinkle' },
    roofline: { palette: 'gold-red', ridge: true, rakes: true, spacing: 0.30, pattern: 'chase' },
    lightStrings: [{ points: [[-6, 3, 2.5], [0, 3.5, 3.2], [6, 3, 2.5]], palette: 'multicolour', spacing: 0.2, groundRelative: true }],
    lightArches: [
      { from: [-2.2, 2.5], to: [2.2, 2.5], height: 3.1, palette: 'candy-cane', spacing: 0.2, frame: true, frameColor: '#ffffff', glowFrame: true },
      { from: [-2.2, 5.0], to: [2.2, 5.0], height: 3.1, palette: 'gold-red', spacing: 0.2, frame: true, frameColor: '#ffd27f', glowFrame: true },
    ],
    lightNets: [{ origin: [-3, 0.2, 1.0], right: [6, 0, 0], up: [0, 0, 2.2], cols: 12, rows: 6, palette: 'blue-white', pattern: 'wave', mask: ['....####....', '..########..', '.##########.', '.##########.', '..########..', '....####....'] }],
    primitives: [
      { kind: 'box', at: [-4, 4, 0.5], size: [1, 1, 1], rot: [0, 15, 0], color: '#c81d25', glow: true, groundRelative: true },
      { kind: 'cylinder', at: [4, 4, 0], rBottom: 0.9, rTop: 0, height: 3.2, segs: 12, color: '#0f5c2e', groundRelative: true },
      { kind: 'sphere', at: [4, 4, 3.4], radius: 0.3, segs: 10, color: '#ffd27f', glow: true, groundRelative: true },
      { kind: 'torus', at: [0, 0.2, 4.5], radius: 0.7, tube: 0.12, segs: 16, tubeSegs: 8, color: '#1b6e34', glow: false },
      { kind: 'star', at: [0, 0.3, 6.2], points: 5, rOuter: 0.9, rInner: 0.4, depth: 0.2, color: '#ffe588', glow: true },
      { kind: 'tube', points: [[-3, 6, 0], [-3, 6, 1.8], [-2.5, 6, 2.1]], radius: 0.08, segs: 8, color: '#ff2630', glow: true, groundRelative: true },
    ],
    lightPools: [
      { placement: 'front-wall', color: '#ffd27f', intensity: 1.2 },
      { placement: 'yard-left', color: '#8ac8ff', intensity: 1.0 },
      { placement: 'yard-right', color: '#ff6060', intensity: 1.0 },
    ],
  };
  assert.deepEqual(validateDisplaySpec(validShowcase, 'mabou-965.json'), [], 'full showcase spec passes schema');
  assert.ok(validateDisplaySpec({ ...validShowcase, tier: 'standard' }, 'mabou-965.json').length > 0, 'standard tier rejects showcase-only keys');
  assert.ok(validateDisplaySpec({ ...validShowcase, primitives: [{ kind: 'box', at: [0, 25, 1], size: [1, 1, 1], color: '#ffffff' }] }).length > 0, 'out-of-bounds yard primitive rejected');
  assert.ok(validateDisplaySpec({ ...validShowcase, lightNets: [{ origin: [0, 1, 1], right: [2, 0, 0], up: [0, 0, 2], cols: 2, rows: 2, palette: 'warm-white', mask: ['XX', '..'] }] }).length > 0, 'invalid mask char rejected');
  assert.ok(validateDisplaySpec({ ...validShowcase, title: '１２ Main Street' }).length > 0, 'full-width civic digit in title rejected');

  const okAudit = auditShowcaseDisplay(validShowcase, 'mabou-965.json', showcaseSynth, undefined, [624400, 5103300], 1.5, 0);
  assert.deepEqual(okAudit.schemaErrors, [], 'valid showcase has 0 schema errors');
  assert.deepEqual(okAudit.violations, [], `valid showcase passes desktop+phone budget: ${JSON.stringify(okAudit.violations)}`);
  assert.ok(okAudit.desktopMetrics.triangles > 300 && okAudit.desktopMetrics.triangles <= 15000);
  assert.ok(okAudit.desktopMetrics.bulbs > 100 && okAudit.desktopMetrics.bulbs <= 2500);
  assert.ok(okAudit.phoneMetrics.triangles < okAudit.desktopMetrics.triangles, 'phone simplified showcase uses fewer triangles than desktop');
  assert.ok(okAudit.drawCalls <= SHOWCASE_BUDGET.maxDrawCalls);

  // Strict unclamped audit MUST catch designs exceeding 15,000 triangles or 2,500 bulbs
  const overTrisSpec = {
    ...validShowcase,
    primitives: Array.from({ length: 80 }, (_, i) => ({
      kind: 'sphere', at: [(i % 8) - 4, 2 + Math.floor(i / 8), 1], radius: 0.25, segs: 16, color: '#ffd27f', glow: true,
    })),
  };
  const overTrisAudit = auditShowcaseDisplay(overTrisSpec, 'mabou-965.json', showcaseSynth, undefined, [624400, 5103300], 1.5, 0);
  assert.ok(overTrisAudit.desktopMetrics.triangles > SHOWCASE_BUDGET.maxTriangles, `unclamped triangles ${overTrisAudit.desktopMetrics.triangles} > 15000`);
  assert.ok(overTrisAudit.violations.some(v => v.metric === 'triangles'), 'strict audit flags triangle overflow');

  const overBulbsSpec = {
    ...validShowcase,
    lightNets: Array.from({ length: 4 }, (_, i) => ({
      origin: [-4, 1 + i, 1], right: [8, 0, 0], up: [0, 0, 4], cols: 30, rows: 25, palette: 'warm-white',
    })),
  };
  const overBulbsAudit = auditShowcaseDisplay(overBulbsSpec, 'mabou-965.json', showcaseSynth, undefined, [624400, 5103300], 1.5, 0);
  assert.ok(overBulbsAudit.desktopMetrics.bulbs > SHOWCASE_BUDGET.maxBulbs, `unclamped bulbs ${overBulbsAudit.desktopMetrics.bulbs} > 2500`);
  assert.ok(overBulbsAudit.violations.some(v => v.metric === 'bulbs'), 'strict audit flags bulb overflow');

  // Strict audit resolves presets before counting AND does not hide bulbs behind 240-bulb string/180-bulb arch clamps
  const presetOverSpec = {
    version: 1, tier: 'showcase', area: 'mabou', buildingId: 965, preset: 'village-festive',
    lightNets: [
      { origin: [-4, 1, 1], right: [8, 0, 0], up: [0, 0, 4], cols: 40, rows: 31, palette: 'warm-white' },
      { origin: [-4, 2, 1], right: [8, 0, 0], up: [0, 0, 4], cols: 40, rows: 31, palette: 'cool-white' },
    ],
  };
  const presetOverAudit = auditShowcaseDisplay(presetOverSpec, 'mabou-965.json', showcaseSynth, undefined, [624400, 5103300], 1.5, 0);
  assert.ok(presetOverAudit.desktopMetrics.bulbs > 2480, `preset bulbs included in strict audit (got ${presetOverAudit.desktopMetrics.bulbs})`);
  assert.ok(presetOverAudit.violations.some(v => v.metric === 'bulbs'), 'preset + nets overflow caught by strict audit');

  const denseStringSpec = {
    version: 1, tier: 'showcase', area: 'mabou', buildingId: 965,
    lightStrings: Array.from({ length: 10 }, (_, i) => ({
      points: [[-20, 1 + i, 1], [20, 1 + i, 1]], palette: 'warm-white', spacing: 0.12,
    })),
  };
  const denseStringAudit = auditShowcaseDisplay(denseStringSpec, 'mabou-965.json', showcaseSynth, undefined, [624400, 5103300], 1.5, 0);
  assert.ok(denseStringAudit.desktopMetrics.bulbs > 3000, `unclamped string segment bulbs ${denseStringAudit.desktopMetrics.bulbs} > 3000`);
  assert.ok(denseStringAudit.violations.some(v => v.metric === 'bulbs'), 'strict audit rejects >2500 bulbs across long strings');

  // Showcase spacing audit catches pairs closer than 250 m
  assert.ok(auditShowcaseSpacing([{ buildingId: 1, x: 0, z: 0 }, { buildingId: 2, x: 200, z: 0 }]).length > 0, 'spacing audit catches < 250 m pair');
  assert.deepEqual(auditShowcaseSpacing([{ buildingId: 1, x: 0, z: 0 }, { buildingId: 2, x: 260, z: 0 }]), [], 'spacing audit accepts >= 250 m pair');

  // Distance loading (400 m load / 450 m unload desktop; single nearest <= 320 m phone) + shared <= 4 draw calls + pool swap
  const scA = { ...showcaseSynth, id: 965, x: 624000, y: 5103000 };
  const scB = { ...showcaseSynth, id: 1618, x: 624600, y: 5103000 }; // 600 m away
  const scMods = {
    './mabou-965.json': { ...validShowcase, buildingId: 965, at: [624000, 5103000] },
    './mabou-1618.json': { ...validShowcase, buildingId: 1618, at: [624600, 5103000] },
    './manifest.json': { version: 1, entries: [] },
  };
  assert.equal(loadAreaShowcaseDisplays('mabou', scMods).size, 2, 'showcase loader ignores manifest.json and loads both specs');
  assert.equal(loadAreaShowcaseDisplays('mabou', { './mabou-965.json': { ...validShowcase, at: undefined } }).size, 0, 'showcase loader rejects missing at anchor');
  let latestPools = [];
  const scDisp = new ChristmasDisplays({
    area: 'mabou', buildings: [scA, scB], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
    low: false, nightLevel: 1, groundAt: () => 20, customModules: {}, showcaseModules: scMods,
    onShowcasePools: pools => { latestPools = [...pools]; },
  });
  assert.equal(scDisp.loadedShowcaseIds.size, 0, 'far showcase houses stay unloaded before player approaches');
  assert.equal(scDisp.totalTriangles, 0, 'unloaded showcase houses emit 0 triangles');
  // Move within 400 m of scA (at x=100, dist to scA=100 m, dist to scB=500 m)
  assert.equal(scDisp.syncShowcase({ x: 100, z: 0 }), true, 'scA loads within 400 m');
  assert.deepEqual([...scDisp.loadedShowcaseIds], [965]);
  assert.ok(scDisp.drawCalls <= SHOWCASE_BUDGET.maxDrawCalls, `merged drawCalls ${scDisp.drawCalls} <= 4`);
  assert.equal(scDisp.drawCalls, okAudit.drawCalls, `runtime showcase drawCalls (${scDisp.drawCalls}) matches audit (${okAudit.drawCalls})`);
  assert.ok(latestPools.length === 3, 'showcase light pools load with scA');
  assert.deepEqual(scDisp.violations, [], `loaded scA passes area+street+showcase budgets: ${JSON.stringify(scDisp.violations)}`);
  // Hysteresis: at x=425 (dist to scA=425 m <= 450 m, dist to scB=175 m <= 400 m), both stay loaded
  scDisp.syncShowcase({ x: 425, z: 0 });
  assert.deepEqual([...scDisp.loadedShowcaseIds], [965, 1618], 'hysteresis keeps scA loaded at 425 m while loading scB at 175 m');
  // Move to x=500 (dist to scA=500 m > 450 m): scA unloads cleanly!
  scDisp.syncShowcase({ x: 500, z: 0 });
  assert.deepEqual([...scDisp.loadedShowcaseIds], [1618], 'scA unloads cleanly beyond 450 m');
  // Move far away (x=2000): both unload cleanly and pools clear
  scDisp.syncShowcase({ x: 2000, z: 0 });
  assert.equal(scDisp.loadedShowcaseIds.size, 0, 'all showcase houses unload beyond 450 m');
  assert.equal(latestPools.length, 0, 'showcase light pools clear on unload');
  // Reload then dispose: dispose clears showcase pools and rejects subsequent syncShowcase calls
  scDisp.syncShowcase({ x: 100, z: 0 });
  assert.equal(latestPools.length, 3);
  scDisp.dispose();
  assert.equal(latestPools.length, 0, 'dispose clears active showcase light pools');
  assert.equal(scDisp.syncShowcase({ x: 100, z: 0 }), false, 'syncShowcase after dispose is a no-op');
  assert.equal(scDisp.group.children.length, 0, 'disposed showcase group stays empty');

  // Two valid showcase houses 300 m apart never co-load into the same 250 m street window (zero street violations)
  const sc300B = { ...showcaseSynth, id: 1618, x: 624300, y: 5103000 };
  const sc300 = new ChristmasDisplays({
    area: 'mabou', buildings: [scA, sc300B], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
    low: false, nightLevel: 1, groundAt: () => 20, customModules: {},
    showcaseModules: {
      './mabou-965.json': { ...validShowcase, buildingId: 965, at: [624000, 5103000] },
      './mabou-1618.json': { ...validShowcase, buildingId: 1618, at: [624300, 5103000] },
    },
  });
  sc300.syncShowcase({ x: 150, z: 0 }); // 150 m from both
  assert.equal(sc300.loadedShowcaseIds.size, 1, 'at most one showcase house loads per 250 m street window');
  assert.deepEqual(sc300.violations, [], `300 m pair never breaks STREET_BUDGET: ${JSON.stringify(sc300.violations)}`);
  sc300.dispose();

  // Sloped arch endpoint seating: refining terrain from flat 20 m to sloped [20 m, 22 m] seats endpoints independently and refreshes solid normals
  const archOnlySpec = {
    version: 1, tier: 'showcase', area: 'mabou', buildingId: 965, at: [624000, 5103000],
    lightArches: [{ from: [-4, 4], to: [4, 4], height: 3.0, palette: 'warm-white', spacing: 0.5, frame: true, glowFrame: false }],
  };
  const archDisp = new ChristmasDisplays({
    area: 'mabou', buildings: [scA], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
    low: false, nightLevel: 1, groundAt: () => 20, customModules: {},
    showcaseModules: { './mabou-965.json': archOnlySpec },
    initialView: { x: 0, z: 0 },
  });
  const archBulbs = archDisp.group.getObjectByName('christmas-bulbs').geometry.getAttribute('position');
  const firstX = archBulbs.getX(0), firstZ = archBulbs.getZ(0);
  const lastIdx = archBulbs.count - 1;
  const lastX = archBulbs.getX(lastIdx), lastZ = archBulbs.getZ(lastIdx);
  const slopedTerrain = {
    levelAt: () => 6,
    heightAt: (x, z) => (Math.hypot(x - firstX, z - firstZ) < Math.hypot(x - lastX, z - lastZ) ? 20 : 22),
  };
  for (let i = 0; i < 15; i++) archDisp.update(i * 0.1, 900, 1, slopedTerrain, { x: 0, z: 0 });
  assert.ok(Math.abs(archBulbs.getY(0) - 20) < 0.05, `arch start stays grounded at 20 m (got ${archBulbs.getY(0)})`);
  assert.ok(Math.abs(archBulbs.getY(lastIdx) - 22) < 0.05, `arch end rises to 22 m (got ${archBulbs.getY(lastIdx)})`);
  const solidMesh = archDisp.group.getObjectByName('christmas-props-solid');
  assert.ok(solidMesh, 'solid arch frame renders into christmas-props-solid');
  const actualNorm = solidMesh.geometry.getAttribute('normal').array;
  const refGeo = new THREE.BufferGeometry();
  refGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(solidMesh.geometry.getAttribute('position').array), 3));
  refGeo.computeVertexNormals();
  const refNorm = refGeo.getAttribute('normal').array;
  let maxNormDiff = 0;
  for (let i = 0; i < actualNorm.length; i++) maxNormDiff = Math.max(maxNormDiff, Math.abs(actualNorm[i] - refNorm[i]));
  refGeo.dispose();
  assert.ok(maxNormDiff < 1e-4, `solid arch normals refreshed after sloped seating (maxDiff=${maxNormDiff})`);
  archDisp.dispose();

  // Mocked fetch lifecycle: bad `at: [0,0]` is rejected, and a nearer 404 does NOT evict an available phone showcase display
  const prevFetch = globalThis.fetch;
  try {
    const regA = SHOWCASE_HOUSES.find(h => h.slug === 'mabou-965');
    const regB = SHOWCASE_HOUSES.find(h => h.slug === 'mabou-1197');
    const bA = { ...showcaseSynth, id: regA.buildingId, x: regA.at[0], y: regA.at[1] };
    const bB = { ...showcaseSynth, id: regB.buildingId, x: regB.at[0], y: regB.at[1] };
    // Place them 280 m apart in local space via synthetic village so both sit within 320 m on phone
    const bA2 = { ...bA, x: regA.at[0], y: regA.at[1] };
    const bB2 = { ...bB, x: regB.at[0], y: regB.at[1] };
    globalThis.fetch = async (url) => {
      if (String(url).includes('mabou-965.json')) {
        return { ok: true, status: 200, json: async () => ({ ...validShowcase, buildingId: 965, at: [0, 0] }) };
      }
      if (String(url).includes('mabou-1197.json')) {
        return { ok: true, status: 200, json: async () => ({ ...validShowcase, buildingId: 1197, at: [...regB.at] }) };
      }
      return { ok: false, status: 404 };
    };
    const fetchDisp = new ChristmasDisplays({
      area: 'mabou', buildings: [bA2, bB2], styles: {}, village: [regA.at[0], regA.at[1]], exag: 1.5, seaLevel: 0,
      low: true, nightLevel: 1, groundAt: () => 20, customModules: {},
    });
    // View near bA (whose fetched spec has bad at:[0,0]): rejected and marked missing, never loads
    fetchDisp.syncShowcase({ x: 0, z: 0 });
    for (let i = 0; i < 10 && fetchDisp.pendingShowcase > 0; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(fetchDisp.loadedShowcaseIds.has(965), false, 'fetched showcase with mismatched at:[0,0] rejected');
    // View near bB: loads cleanly
    const bx = regB.at[0] - regA.at[0], bz = regA.at[1] - regB.at[1];
    fetchDisp.syncShowcase({ x: bx, z: bz });
    for (let i = 0; i < 10 && fetchDisp.pendingShowcase > 0; i++) await new Promise(r => setTimeout(r, 10));
    assert.deepEqual([...fetchDisp.loadedShowcaseIds], [1197], 'valid fetched showcase loads when nearer bad/missing house is skipped');
    fetchDisp.dispose();

    // Nearer 404 on phone must NOT evict an available loaded display within 320 m
    const bNear = { ...showcaseSynth, id: regA.buildingId, x: regA.at[0], y: regA.at[1] };
    const bAvail = { ...showcaseSynth, id: regB.buildingId, x: regA.at[0] + 270, y: regA.at[1], site: { x: regB.at[0], y: regB.at[1] } };
    globalThis.fetch = async (url) => {
      if (String(url).includes('mabou-965.json')) return { ok: false, status: 404 };
      if (String(url).includes('mabou-1197.json')) return { ok: true, status: 200, json: async () => ({ ...validShowcase, buildingId: 1197, at: [...regB.at] }) };
      return { ok: false, status: 404 };
    };
    const evDisp = new ChristmasDisplays({
      area: 'mabou', buildings: [bNear, bAvail], styles: {}, village: [regA.at[0], regA.at[1]], exag: 1.5, seaLevel: 0,
      low: true, nightLevel: 1, groundAt: () => 20, customModules: {},
    });
    evDisp.syncShowcase({ x: 250, z: 0 }); // near bAvail first
    for (let i = 0; i < 10 && evDisp.pendingShowcase > 0; i++) await new Promise(r => setTimeout(r, 10));
    assert.deepEqual([...evDisp.loadedShowcaseIds], [1197], 'bAvail loads initially on phone');
    evDisp.syncShowcase({ x: 10, z: 0 }); // move closer to 404 bNear while bAvail is 260 m away (<= 320 m)
    for (let i = 0; i < 10 && evDisp.pendingShowcase > 0; i++) await new Promise(r => setTimeout(r, 10));
    assert.deepEqual([...evDisp.loadedShowcaseIds], [1197], 'nearer 404 does not evict available phone showcase display');
    evDisp.dispose();

    // Transient HTTP 503 backs off instead of spinning, AND retries automatically for a parked (stationary) camera once backoff expires
    let calls503 = 0;
    const realDateNow = Date.now;
    let fakeNow = realDateNow();
    Date.now = () => fakeNow;
    try {
      globalThis.fetch = async () => {
        calls503++;
        if (calls503 === 1) return { ok: false, status: 503 };
        return { ok: true, status: 200, json: async () => ({ ...validShowcase, buildingId: 965, at: [...regA.at] }) };
      };
      const backoffDisp = new ChristmasDisplays({
        area: 'mabou', buildings: [bNear], styles: {}, village: [regA.at[0], regA.at[1]], exag: 1.5, seaLevel: 0,
        low: false, nightLevel: 1, groundAt: () => 20, customModules: {},
      });
      backoffDisp.update(0.1, 900, 1, null, { x: 0, z: 0 });
      for (let i = 0; i < 10; i++) await new Promise(r => setTimeout(r, 10));
      // Still within 5 s backoff window, stationary camera does not spin
      fakeNow += 2000;
      backoffDisp.update(2.1, 900, 1, null, { x: 0, z: 0 });
      for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 10));
      assert.equal(calls503, 1, `transient 503 backs off during 5 s window (got ${calls503})`);
      assert.equal(backoffDisp.loadedShowcaseIds.has(965), false, 'house not yet loaded before backoff expires');
      // Advance clock past 5 s backoff without moving camera: parked player retries and loads
      fakeNow += 4000;
      backoffDisp.update(6.1, 900, 1, null, { x: 0, z: 0 });
      for (let i = 0; i < 10 && backoffDisp.pendingShowcase > 0; i++) await new Promise(r => setTimeout(r, 10));
      assert.equal(calls503, 2, `parked player retries once backoff expires (got ${calls503})`);
      assert.equal(backoffDisp.loadedShowcaseIds.has(965), true, 'stationary camera loads display after transient 503 recovery');
      backoffDisp.dispose();
    } finally {
      Date.now = realDateNow;
    }
  } finally {
    globalThis.fetch = prevFetch;
  }

  // Phone mode loads ONLY the single nearest showcase house even when 2 well-spaced (>500 m) houses are both within 320 m
  const scPhone = new ChristmasDisplays({
    area: 'mabou', buildings: [scA, { ...scB, x: 624520 }], styles: {}, village: [624000, 5103000], exag: 1.5, seaLevel: 0,
    low: true, nightLevel: 1, groundAt: () => 20, customModules: {},
    showcaseModules: {
      './mabou-965.json': { ...validShowcase, buildingId: 965, at: [624000, 5103000] },
      './mabou-1618.json': { ...validShowcase, buildingId: 1618, at: [624520, 5103000] },
    },
  });
  scPhone.syncShowcase({ x: 250, z: 0 }); // 250 m from scA, 270 m from scB (both <= 320 m and 520 m apart)
  assert.deepEqual([...scPhone.loadedShowcaseIds], [965], 'phone loads ONLY the single nearest showcase house');
  assert.ok(scPhone.totalTriangles <= SHOWCASE_BUDGET.phoneMaxTriangles, 'phone showcase obeys phone triangle cap');
  assert.ok(scPhone.totalBulbs <= SHOWCASE_BUDGET.phoneMaxBulbs, 'phone showcase obeys phone bulb cap');
  assert.ok(scPhone.drawCalls <= SHOWCASE_BUDGET.maxDrawCalls, 'phone showcase obeys <= 4 draw calls');
  scPhone.dispose();

  // Validate real baked-land showcase registry + any committed JSON files in assets/christmas/showcase/
  const SHOWCASE_AREAS = [
    ['mabou', 'data/baked/terrain/manifest.json', 'data/baked/terrain/buildings.json', 'data/baked/terrain/building-styles.json'],
    ['porthood', 'data/baked/areas/porthood/manifest.json', 'data/baked/areas/porthood/buildings.json', 'data/baked/areas/porthood/building-styles.json'],
    ['judique', 'data/baked/areas/judique/manifest.json', 'data/baked/areas/judique/buildings.json', 'data/baked/areas/judique/building-styles.json'],
  ];
  const showcaseDir = resolve(root, 'assets/christmas/showcase');
  assert.ok(existsSync(resolve(showcaseDir, 'prompt.md')), 'showcase prompt.md committed');
  const manifestFile = resolve(showcaseDir, 'manifest.json');
  assert.ok(existsSync(manifestFile), 'showcase manifest.json committed');
  const manifestObj = JSON.parse(readFileSync(manifestFile, 'utf8'));
  assert.equal(manifestObj.entries.length, 27, 'showcase manifest lists 27 entries');
  const html = showcasePageHtml(manifestObj);
  assert.match(html, /Blind mode/, 'comparison page starts in blind mode');
  assert.match(html, /Reveal models &amp; stats/, 'comparison page has reveal control');
  assert.match(html, /9 × 3 Matrix/, 'comparison page has 9x3 matrix toggle');

  const SHOWCASE_AREA_VILLAGE = {
    mabou: [624271, 5103301],
    porthood: [614206.015, 5096202.736],
    judique: [617134.985, 5081420.851],
  };

  const showcaseFixtureFor = (reg, includeBakedStyle = true) => {
    const cx = reg.bakedCenter ? reg.bakedCenter[0] : reg.at[0];
    const cy = reg.bakedCenter ? reg.bakedCenter[1] : reg.at[1];
    const regB = {
      id: reg.buildingId,
      ...(reg.multiPart ? { buildingId: reg.buildingId } : {}),
      x: cx, y: cy, ground: 20,
      ...(reg.bakedCenter ? { site: { x: reg.at[0], y: reg.at[1] } } : {}),
      footprint: [[0, 0], [reg.length, 0], [reg.length, reg.width], [0, reg.width]],
      axisDeg: reg.axisDeg, length: reg.length, width: reg.width, eave: reg.eave, ridge: reg.ridge,
      roof: reg.roof, kind: 'house', confidence: 0.9,
    };
    const baseStyles = includeBakedStyle && (reg.bakedEntrance !== undefined || reg.bakedFront !== undefined)
      ? {
        [String(reg.buildingId)]: {
          wall: '#d9d6cc', roof: '#474a4d', trim: '#eceae2', roofMaterial: 'shingle',
          entrance: reg.bakedEntrance ?? 'none',
          ...(reg.bakedFront ? { front: reg.bakedFront } : {}),
          chimney: false, dormer: false, shutters: false, satelliteDish: false, skirting: false, silo: false,
        },
      }
      : undefined;
    const looked = applyPropertyLooks(reg.area, [regB], baseStyles);
    const mergedStyles = { ...baseStyles, ...looked?.styles };
    return {
      building: looked?.buildings?.[0] ?? regB,
      style: mergedStyles[String(reg.buildingId)],
    };
  };
  const segLenSum = (segs) => segs.reduce((acc, s) => acc + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y, s.b.z - s.a.z), 0);

  const buildingByArea = new Map();
  for (const [area, mPath, bPath, sPath] of SHOWCASE_AREAS) {
    const fullM = resolve(root, mPath), fullB = resolve(root, bPath), fullS = resolve(root, sPath);
    if (!existsSync(fullM) || !existsSync(fullB)) continue;
    const manifest = JSON.parse(readFileSync(fullM, 'utf8'));
    const rawBuildings = JSON.parse(readFileSync(fullB, 'utf8'));
    const list = Array.isArray(rawBuildings) ? rawBuildings : rawBuildings.buildings;
    const rawStylesJson = existsSync(fullS) ? JSON.parse(readFileSync(fullS, 'utf8')) : null;
    const bakedStyles = rawStylesJson ? readBuildingStyles(rawStylesJson) : undefined;
    const bakedStyleCount = Object.keys(bakedStyles ?? {}).length;
    assert.ok(manifest.buildingStyles && manifest.buildingStyles.file === 'building-styles.json',
      `${area} manifest.buildingStyles must declare building-styles.json`);
    assert.ok(rawStylesJson, `${area} manifest declares buildingStyles but ${sPath} is missing`);
    assert.equal(manifest.buildingStyles.count, bakedStyleCount,
      `${area} manifest.buildingStyles.count (${manifest.buildingStyles.count}) matches ${sPath} (${bakedStyleCount})`);
    const looked = applyPropertyLooks(area, list, bakedStyles);
    const buildings = looked?.buildings ?? list;
    const styles = { ...bakedStyles, ...looked?.styles };
    const byId = new Map(buildings.filter(b => (b.buildingId ?? b.id) === b.id).map(b => [b.id, b]));
    buildingByArea.set(area, { manifest, buildings, styles, byId });

    const regHouses = showcaseHousesForArea(area);
    const coords = [];
    for (const entry of regHouses) {
      const b = byId.get(entry.buildingId);
      assert.ok(b, `registry showcase house ${entry.slug} exists in baked ${area}`);
      assert.equal(b.kind, 'house', `${entry.slug} is a house`);
      const site = b.site ?? b;
      const drift = Math.hypot(site.x - entry.at[0], site.y - entry.at[1]);
      assert.ok(drift <= 4, `${entry.slug} anchor matches baked centre (drift=${drift.toFixed(2)} m)`);
      assert.ok(Math.abs(b.length - entry.length) <= 0.1 && Math.abs(b.width - entry.width) <= 0.1, `${entry.slug} registry dimensions match baked building`);
      assert.ok(Math.abs(b.eave - entry.eave) <= 0.1 && Math.abs(b.ridge - entry.ridge) <= 0.1, `${entry.slug} registry heights match baked building`);
      assert.equal(b.buildingId !== undefined, Boolean(entry.multiPart), `${entry.slug} multiPart matches baked buildingId presence`);
      // Verify clean-clone CI fixture produces identical effective placement anchors and semantic audit counts to baked land (with game style resolution).
      // Before the Judique building-styles delta installs, areas/judique/building-styles.json has 0 styles; once installed (or in Mabou/Port Hood), require full baked style parity.
      const bakedStyle = styles[String(entry.buildingId)];
      const bakedAnchors = buildingAnchors(b, bakedStyle, manifest.village, 1.5, manifest.seaLevel ?? 0);
      const useBakedStyle = area !== 'judique' || bakedStyleCount > 0;
      const ciFix = showcaseFixtureFor(entry, useBakedStyle);
      const ciAnchors = buildingAnchors(ciFix.building, ciFix.style, [entry.at[0], entry.at[1]], 1.5, 0);
      assert.equal(ciAnchors.roofShape, bakedAnchors.roofShape, `${entry.slug} CI fixture roofShape (${ciAnchors.roofShape}) matches baked (${bakedAnchors.roofShape})`);
      assert.ok(Math.hypot(ciAnchors.frontNormal.x - bakedAnchors.frontNormal.x, ciAnchors.frontNormal.z - bakedAnchors.frontNormal.z) < 0.01, `${entry.slug} CI fixture frontNormal matches baked land`);
      assert.equal(ciAnchors.eaves.length, bakedAnchors.eaves.length, `${entry.slug} CI fixture eave count matches baked land`);
      assert.equal(ciAnchors.rakes.length, bakedAnchors.rakes.length, `${entry.slug} CI fixture rake count matches baked land`);
      assert.equal(ciAnchors.ridges.length, bakedAnchors.ridges.length, `${entry.slug} CI fixture ridge count matches baked land`);
      assert.equal(ciAnchors.windows.length, bakedAnchors.windows.length, `${entry.slug} CI fixture window count matches baked land`);
      assert.equal(ciAnchors.porch.kind, bakedAnchors.porch.kind, `${entry.slug} CI fixture porch kind (${ciAnchors.porch.kind}) matches baked (${bakedAnchors.porch.kind})`);
      assert.equal(ciAnchors.porch.posts.length, bakedAnchors.porch.posts.length, `${entry.slug} CI fixture porch posts match baked land`);
      assert.equal(ciAnchors.porch.railSegments.length, bakedAnchors.porch.railSegments.length, `${entry.slug} CI fixture porch rail count matches baked land`);
      assert.equal(Boolean(ciAnchors.porch.eaveSegment), Boolean(bakedAnchors.porch.eaveSegment), `${entry.slug} CI fixture porch eave matches baked land`);
      assert.ok(Math.abs(segLenSum(ciAnchors.eaves) - segLenSum(bakedAnchors.eaves)) < 0.05, `${entry.slug} CI fixture eave length (${segLenSum(ciAnchors.eaves).toFixed(3)}) matches baked (${segLenSum(bakedAnchors.eaves).toFixed(3)})`);
      assert.ok(Math.abs(segLenSum(ciAnchors.rakes) - segLenSum(bakedAnchors.rakes)) < 0.05, `${entry.slug} CI fixture rake length (${segLenSum(ciAnchors.rakes).toFixed(3)}) matches baked (${segLenSum(bakedAnchors.rakes).toFixed(3)})`);
      assert.ok(Math.abs(segLenSum(ciAnchors.porch.railSegments) - segLenSum(bakedAnchors.porch.railSegments)) < 0.05, `${entry.slug} CI fixture porch rail length matches baked land`);
      // Audit a full semantic showcase spec against both CI fixture and baked building in the same coordinate frame
      // to prove exact desktop & phone bulb/triangle/prop parity.
      const paritySpec = {
        version: 1, tier: 'showcase', area: entry.area, buildingId: entry.buildingId, at: [...entry.at],
        eaves: { palette: 'warm-white', faces: 'all', icicles: true, spacing: 0.25 },
        roofline: { palette: 'gold-red', ridge: true, rakes: true, faces: 'all', spacing: 0.3 },
        windows: { palette: 'cool-white', faces: 'all', storeys: 'all', candles: true, spacing: 0.35 },
        porch: { palette: 'red-green', rail: true, posts: true, eave: true, spacing: 0.3 },
        wreaths: [{ target: 'door', lit: true }, { target: 'porch', lit: true }],
        garlands: [{ target: 'door', lit: true }, { target: 'porch-rail', lit: true }, { target: 'porch-eave', lit: true }],
      };
      const ciAligned = { ...ciFix.building, x: b.x, y: b.y, ground: b.floorGround ?? b.ground };
      const ciAudit = auditShowcaseDisplay(paritySpec, `${entry.slug}.json`, ciAligned, ciFix.style, manifest.village, 1.5, manifest.seaLevel ?? 0);
      const bakedAudit = auditShowcaseDisplay(paritySpec, `${entry.slug}.json`, b, bakedStyle, manifest.village, 1.5, manifest.seaLevel ?? 0);
      assert.deepEqual(ciAudit.schemaErrors, [], `${entry.slug} CI parity audit schema valid`);
      assert.deepEqual(bakedAudit.schemaErrors, [], `${entry.slug} baked parity audit schema valid`);
      assert.ok(ciAudit.desktopMetrics && bakedAudit.desktopMetrics, `${entry.slug} desktop metrics present`);
      assert.ok(ciAudit.phoneMetrics && bakedAudit.phoneMetrics, `${entry.slug} phone metrics present`);
      assert.ok(bakedAudit.desktopMetrics.bulbs > 0 && bakedAudit.phoneMetrics.bulbs > 0, `${entry.slug} parity audit emitted bulbs`);
      assert.equal(ciAudit.desktopMetrics.bulbs, bakedAudit.desktopMetrics.bulbs, `${entry.slug} CI desktop bulbs (${ciAudit.desktopMetrics.bulbs}) match baked (${bakedAudit.desktopMetrics.bulbs})`);
      assert.equal(ciAudit.desktopMetrics.triangles, bakedAudit.desktopMetrics.triangles, `${entry.slug} CI desktop triangles (${ciAudit.desktopMetrics.triangles}) match baked (${bakedAudit.desktopMetrics.triangles})`);
      assert.equal(ciAudit.desktopMetrics.props, bakedAudit.desktopMetrics.props, `${entry.slug} CI desktop props (${ciAudit.desktopMetrics.props}) match baked (${bakedAudit.desktopMetrics.props})`);
      assert.equal(ciAudit.phoneMetrics.bulbs, bakedAudit.phoneMetrics.bulbs, `${entry.slug} CI phone bulbs (${ciAudit.phoneMetrics.bulbs}) match baked (${bakedAudit.phoneMetrics.bulbs})`);
      assert.equal(ciAudit.phoneMetrics.triangles, bakedAudit.phoneMetrics.triangles, `${entry.slug} CI phone triangles (${ciAudit.phoneMetrics.triangles}) match baked (${bakedAudit.phoneMetrics.triangles})`);
      assert.equal(ciAudit.phoneMetrics.props, bakedAudit.phoneMetrics.props, `${entry.slug} CI phone props (${ciAudit.phoneMetrics.props}) match baked (${bakedAudit.phoneMetrics.props})`);
      coords.push({ buildingId: entry.buildingId, x: b.x - manifest.village[0], z: manifest.village[1] - b.y });
    }
    assert.deepEqual(auditShowcaseSpacing(coords), [], `${area} showcase houses are all >= 250 m apart`);
  }

  // Validate & budget-audit every committed showcase JSON in assets/christmas/showcase/ (using exact registered geometry + property looks even in clean-clone CI)
  if (existsSync(showcaseDir)) {
    for (const f of readdirSync(showcaseDir)) {
      const m = /^([a-z]+)-(\d+)\.json$/.exec(f);
      if (!m) continue;
      const slug = `${m[1]}-${m[2]}`;
      const reg = showcaseHouseBySlug(slug);
      assert.ok(reg, `showcase/${f} must belong to the 27-house showcase registry`);
      const parsed = JSON.parse(readFileSync(resolve(showcaseDir, f), 'utf8'));
      const errs = validateDisplaySpec(parsed, f);
      assert.deepEqual(errs, [], `showcase/${f} schema invalid: ${errs.join('; ')}`);
      assert.equal(parsed.tier, 'showcase', `showcase/${f} must have tier="showcase"`);
      assert.ok(Array.isArray(parsed.at) && parsed.at.length === 2, `showcase/${f} must include surveyed "at" anchor`);
      assert.ok(Math.hypot(parsed.at[0] - reg.at[0], parsed.at[1] - reg.at[1]) <= 4, `showcase/${f} "at" anchor must match registry`);
      const areaData = buildingByArea.get(m[1]);
      const ciFix = showcaseFixtureFor(reg);
      const ciVillage = SHOWCASE_AREA_VILLAGE[m[1]];
      const ciRes = auditShowcaseDisplay(parsed, f, ciFix.building, ciFix.style, ciVillage, 1.5, 0);
      assert.deepEqual(ciRes.schemaErrors, [], `showcase/${f} CI audit schema: ${ciRes.schemaErrors.join('; ')}`);
      assert.deepEqual(ciRes.violations, [], `showcase/${f} CI budget violations: ${JSON.stringify(ciRes.violations)}`);
      let res = ciRes;
      if (areaData) {
        const bakedB = areaData.byId.get(Number(m[2]));
        const bakedStyle = areaData.styles[m[2]];
        assert.ok(bakedB, `showcase/${f} exists in baked ${m[1]}`);
        assert.deepEqual(areaData.manifest.village, ciVillage, `${m[1]} CI village origin matches baked manifest`);
        res = auditShowcaseDisplay(parsed, f, bakedB, bakedStyle, areaData.manifest.village, 1.5, areaData.manifest.seaLevel ?? 0);
        assert.deepEqual(res.schemaErrors, [], `showcase/${f} baked audit schema: ${res.schemaErrors.join('; ')}`);
        assert.deepEqual(res.violations, [], `showcase/${f} baked budget violations: ${JSON.stringify(res.violations)}`);
        assert.equal(ciRes.desktopMetrics.bulbs, res.desktopMetrics.bulbs, `showcase/${f} CI desktop bulbs (${ciRes.desktopMetrics.bulbs}) match baked (${res.desktopMetrics.bulbs})`);
        assert.equal(ciRes.desktopMetrics.triangles, res.desktopMetrics.triangles, `showcase/${f} CI desktop triangles (${ciRes.desktopMetrics.triangles}) match baked (${res.desktopMetrics.triangles})`);
        assert.equal(ciRes.desktopMetrics.props, res.desktopMetrics.props, `showcase/${f} CI desktop props (${ciRes.desktopMetrics.props}) match baked (${res.desktopMetrics.props})`);
        assert.equal(ciRes.phoneMetrics.bulbs, res.phoneMetrics.bulbs, `showcase/${f} CI phone bulbs (${ciRes.phoneMetrics.bulbs}) match baked (${res.phoneMetrics.bulbs})`);
        assert.equal(ciRes.phoneMetrics.triangles, res.phoneMetrics.triangles, `showcase/${f} CI phone triangles (${ciRes.phoneMetrics.triangles}) match baked (${res.phoneMetrics.triangles})`);
        assert.equal(ciRes.phoneMetrics.props, res.phoneMetrics.props, `showcase/${f} CI phone props (${ciRes.phoneMetrics.props}) match baked (${res.phoneMetrics.props})`);
      }
      const manEntry = manifestObj.entries.find(e => e.slug === slug);
      if (manEntry && manEntry.status === 'passed') {
        assert.equal(manEntry.bulbs, res.desktopMetrics.bulbs, `manifest ${slug} bulbs (${manEntry.bulbs}) match audit (${res.desktopMetrics.bulbs})`);
        assert.equal(manEntry.triangles, res.desktopMetrics.triangles, `manifest ${slug} triangles (${manEntry.triangles}) match audit (${res.desktopMetrics.triangles})`);
        assert.equal(manEntry.props, res.desktopMetrics.props, `manifest ${slug} props (${manEntry.props}) match audit (${res.desktopMetrics.props})`);
        assert.equal(manEntry.drawCalls, res.drawCalls, `manifest ${slug} drawCalls (${manEntry.drawCalls}) match audit (${res.drawCalls})`);
      }
    }
  }
}

console.log(`PASS christmas rules, car topper, display kit, schema, presets, depot decor, parcel rush, showcase tier (${auditedAreas} baked areas audited).`);
