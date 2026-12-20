// Drive-in cinemas rules, catalogue, site geometry, land safety and Screen View framing check.
// node tools/run-node-check.mjs tools/drive-in-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { transform } from '../web/node_modules/esbuild/lib/main.js';
import {
  DRIVE_IN_BUILD_RANGE,
  DRIVE_IN_LEAVE_RANGE,
  DRIVE_IN_LOT,
  DRIVE_IN_MAX_SITE_BYTES,
  DRIVE_IN_OFFERED,
  DRIVE_IN_SITES,
  driveInCameraPose,
  driveInDistance,
  driveInEnabled,
  driveInLocalToEpsg,
  driveInLocalToWorld,
  driveInPlaces,
  driveInScreenHeading,
  driveInSiteForArea,
  driveInWorldToLocal,
  inDriveInLot,
  readDriveInFilms,
} from '../web/src/drive-in-rules.ts';
import { DriveInSite, DRIVE_IN_SOLIDS } from '../web/src/drive-in-site.ts';

const root = process.env.MMM_ROOT ?? '.';
const baked = `${root}/data/baked`;

// 1. Film catalogue JSON and Python validator
const cataloguePath = `${root}/tools/drive_in_films.json`;
const catalogue = JSON.parse(readFileSync(cataloguePath, 'utf8'));
assert.ok(catalogue.maxSiteBytes > 0 && catalogue.maxSiteBytes <= DRIVE_IN_MAX_SITE_BYTES && catalogue.maxSiteBytes < 25 * 1024 * 1024,
  'maxSiteBytes must stay under 24 MB / Cloudflare 25 MiB cap');
assert.ok(Array.isArray(catalogue.films) && catalogue.films.length >= 3, 'catalogue must list the three stand-in films');
for (const f of catalogue.films) {
  assert.equal(f.public, false, `${f.id} must remain public: false until owner approval`);
  assert.ok(Array.isArray(f.modes) && f.modes.length > 0, `${f.id} needs modes`);
  assert.ok(typeof f.source === 'string' && f.source.endsWith('.mp4'), `${f.id} needs mp4 source`);
}
// Mail-themed film stays out of standalone Just Drive by default.
const rivers = catalogue.films.find(f => f.id === 'where-two-rivers-meet-beat');
assert.ok(rivers, 'where-two-rivers-meet-beat must be listed');
assert.deepEqual(rivers.modes, ['mail'], 'mail-route film stays out of Just Drive by default');

execFileSync('python3', [`${root}/tools/build_drive_in_videos.py`, '--check-only'], { stdio: 'pipe' });

// 2. Hidden-by-default gate and 1884 exclusion
assert.equal(DRIVE_IN_OFFERED, false, 'drive-ins stay hidden until owner approval');
assert.equal(driveInEnabled('mabou', true, new URLSearchParams()), false, 'hidden by default in Mabou');
assert.equal(driveInEnabled('pointtupper', true, new URLSearchParams()), false, 'hidden by default in Point Tupper');
assert.equal(driveInEnabled('mabou', true, new URLSearchParams('drivein=1')), true, '?drivein=1 enables Mabou drive-in');
assert.equal(driveInEnabled('pointtupper', true, new URLSearchParams('drivein=1')), true, '?drivein=1 enables Port Hawkesbury drive-in');
assert.equal(driveInEnabled('mabou', false, new URLSearchParams('drivein=1')), false, 'kept out of 1884 even with ?drivein=1');
assert.equal(driveInEnabled('judique', true, new URLSearchParams('drivein=1')), false, 'areas without a site stay disabled');
assert.equal(driveInEnabled('mabou', true, new URLSearchParams('drivein=0'), true), false, '?drivein=0 disables even when offered');
assert.equal(driveInPlaces('mabou', false).length, 0, 'no drive-in Places entry in 1884');
assert.equal(driveInPlaces('pointtupper', false).length, 0, 'no drive-in Places entry in 1884');

// 3. Invented site metadata, coordinates, grading, gravel surface, solids & Places entries
assert.equal(DRIVE_IN_SITES.length, 2, 'two initial sites: Mabou and Port Hawkesbury');
assert.ok(DRIVE_IN_BUILD_RANGE >= 600 && DRIVE_IN_BUILD_RANGE <= 1500, 'lazy build range reasonable');
assert.ok(DRIVE_IN_LEAVE_RANGE > DRIVE_IN_LOT.halfWidth, 'leave range wider than lot');

for (const spec of DRIVE_IN_SITES) {
  assert.equal(spec.invented, true, `${spec.id} must be marked invented`);
  assert.match(spec.note, /\binvented\b/i, `${spec.id} note must state it is invented`);
  assert.ok(Math.abs(Math.hypot(spec.inE, spec.inN) - 1) < 1e-3, `${spec.id} in vector must be unit length`);
  assert.equal(driveInSiteForArea(spec.area), spec, `${spec.area} lookup matches`);

  // Round-trip local <-> world
  const village = [spec.centerE - 1000, spec.centerN + 1000];
  for (const [u, v] of [[0, 0], [15, -20], [-22.5, 12], [0, DRIVE_IN_LOT.screenV]]) {
    const w = driveInLocalToWorld(spec, village, u, v);
    const back = driveInWorldToLocal(spec, village, w.x, w.z);
    assert.ok(Math.abs(back.u - u) < 1e-6 && Math.abs(back.v - v) < 1e-6, `${spec.id} local<->world roundtrip`);
  }

  // Places entry starts in Row 2 inside the viewing lot and faces the screen
  const places = driveInPlaces(spec.area, true);
  assert.equal(places.length, 1, `${spec.area} exposes one Places entry`);
  const pl = places[0];
  assert.ok(pl.start, `${spec.id} Places entry has off-road start`);
  const startW = { x: pl.start.e - village[0], z: village[1] - pl.start.n };
  assert.ok(inDriveInLot(spec, village, startW.x, startW.z), `${spec.id} Places start is inside viewing lot`);
  assert.ok(Math.abs(pl.start.heading - driveInScreenHeading(spec)) < 1e-6, `${spec.id} start faces screen`);

  // Site grading, surface and solid colliders
  const site = new DriveInSite(spec, village);
  const centerW = driveInLocalToWorld(spec, village, 0, 0);
  assert.equal(site.surface(centerW.x, centerW.z)?.kind, 8, `${spec.id} lot centre is yard gravel (kind 8)`);
  assert.ok(Math.abs(site.height(centerW.x, centerW.z, spec.padElevation + 4) - spec.padElevation) < 1e-6, `${spec.id} grades centre to padElevation`);
  const farW = driveInLocalToWorld(spec, village, 200, 200);
  assert.equal(site.surface(farW.x, farW.z), null, `${spec.id} paints nothing far away`);
  assert.equal(site.height(farW.x, farW.z, 123.45), 123.45, `${spec.id} changes no height far away`);
  const roadW = driveInLocalToWorld(spec, village, -18, DRIVE_IN_LOT.highwayV);
  assert.equal(site.surface(roadW.x, roadW.z), null, `${spec.id} leaves highway asphalt untouched`);
  const entryW = driveInLocalToWorld(spec, village, -18, -36);
  assert.equal(site.surface(entryW.x, entryW.z)?.kind, 8, `${spec.id} entry driveway is yard gravel`);
  assert.ok(driveInDistance(spec, village, centerW.x, centerW.z) < 1e-6);

  // Parking bays must NOT overlap any solid collider
  for (const rowV of DRIVE_IN_LOT.rowsV) {
    for (const bayU of DRIVE_IN_LOT.baysU) {
      const bayW = driveInLocalToWorld(spec, village, bayU, rowV);
      const probe = { x: bayW.x, z: bayW.z, vx: 0, vz: 0, radius: 1.5 };
      assert.equal(site.resolveSolids(probe), false, `${spec.id} bay (${bayU},${rowV}) must be clear of solids`);
    }
  }
  // Driving straight into the screen tower or ticket booth must be pushed back
  for (const solid of DRIVE_IN_SOLIDS) {
    const midW = driveInLocalToWorld(spec, village, (solid.u0 + solid.u1) / 2, (solid.v0 + solid.v1) / 2);
    const body = { x: midW.x, z: midW.z, vx: 1, vz: 1, radius: 1.25 };
    assert.equal(site.resolveSolids(body), true, `${spec.id} solid ${solid.name} pushes vehicle out`);
  }
}

// 4. Film manifest reader & brand filtering
const sampleManifest = {
  films: [
    { id: 'boat', file: 'boat.mp4', title: 'Boat', subtitle: 'Strait', seconds: 144, bytes: 18_000_000, modes: ['mail', 'just'], creditText: 'Credit' },
    { id: 'rivers', file: 'rivers.mp4', title: 'Rivers', subtitle: 'Mail', seconds: 146, bytes: 19_000_000, modes: ['mail'], creditText: 'Credit' },
    { id: 'bad-path', file: '../secret.mp4', title: 'Bad', seconds: 100, bytes: 1000, modes: ['mail', 'just'] },
    { id: 'bad-ext', file: 'clip.webm', title: 'Bad', seconds: 100, bytes: 1000, modes: ['mail', 'just'] },
    { id: 'too-short', file: 'short.mp4', title: 'Short', seconds: 0.5, bytes: 1000, modes: ['mail', 'just'] },
    { id: 'boat', file: 'boat.mp4', title: 'Duplicate', seconds: 144, bytes: 1000, modes: ['mail', 'just'] },
  ],
};
assert.deepEqual(readDriveInFilms(sampleManifest, 'mail').map(f => f.id), ['boat', 'rivers']);
assert.deepEqual(readDriveInFilms(sampleManifest, 'just').map(f => f.id), ['boat']);
assert.deepEqual(readDriveInFilms(null, 'mail'), []);

// 5. Screen View camera framing across desktop, phone landscape, and phone portrait
for (const [label, aspect] of [['desktop 16:9', 16 / 9], ['phone landscape', 844 / 390], ['phone portrait', 390 / 844]]) {
  const cam = driveInCameraPose(aspect, { u: -4.5, v: -10 });
  const dist = DRIVE_IN_LOT.screenV - cam.v;
  assert.ok(dist >= 18 && dist <= 54, `${label}: camera distance ${dist} stays inside lot`);
  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * aspect;
  // Horizontal angular half-extent of the 16:9 screen seen from cam
  const leftEdge = Math.abs(-DRIVE_IN_LOT.screenWidth / 2 - cam.u) / dist;
  const rightEdge = Math.abs(DRIVE_IN_LOT.screenWidth / 2 - cam.u) / dist;
  // Note: camera looks slightly yawed toward (0, lookY, screenV), so half-width angle is atan(W/2 / dist)
  const halfScreenAngle = (DRIVE_IN_LOT.screenWidth / 2) / Math.hypot(dist, cam.u);
  assert.ok(halfScreenAngle < tanH * 0.98, `${label}: full 16:9 screen width fits in horizontal FOV (${halfScreenAngle.toFixed(3)} vs ${tanH.toFixed(3)}, edges ${leftEdge.toFixed(2)}/${rightEdge.toFixed(2)})`);
  const halfScreenHeightAngle = (DRIVE_IN_LOT.screenHeight / 2) / dist;
  assert.ok(halfScreenHeightAngle < tanV * 0.90, `${label}: full 16:9 screen height fits in vertical FOV`);
}

// 6. Real baked-land verification (runs locally when data/baked is present; skipped cleanly in no-data CI)
const mabouManifestPath = `${baked}/terrain/manifest.json`;
const ptManifestPath = `${baked}/areas/pointtupper/manifest.json`;
if (existsSync(mabouManifestPath) && existsSync(ptManifestPath)) {
  const areas = [
    { area: 'mabou', dir: `${baked}/terrain`, budgetPts: [[624230, 5103300], [619062, 5104643], [618976, 5109274], [620525, 5099316], [624467, 5103372]] },
    { area: 'pointtupper', dir: `${baked}/areas/pointtupper`, budgetPts: [[628087, 5052827], [628218, 5052158], [628708, 5052921], [627728, 5052338]] },
  ];
  for (const cfg of areas) {
    const spec = driveInSiteForArea(cfg.area);
    const manifest = JSON.parse(readFileSync(`${cfg.dir}/manifest.json`, 'utf8'));
    const mid = manifest.mid;
    assert.ok(spec.centerE > mid[0] + 250 && spec.centerE < mid[2] - 250 && spec.centerN > mid[1] + 250 && spec.centerN < mid[3] - 250,
      `${spec.id} must sit well inside baked mid bounds`);
    for (const [be, bn] of cfg.budgetPts) {
      const d = Math.hypot(spec.centerE - be, spec.centerN - bn);
      assert.ok(d > DRIVE_IN_BUILD_RANGE + 500, `${spec.id} must be outside start-up budget build range (${d.toFixed(0)} m)`);
    }
    const blds = JSON.parse(readFileSync(`${cfg.dir}/buildings.json`, 'utf8')).buildings;
    let minBld = Infinity;
    for (const b of blds) {
      const r = Math.max(b.length ?? 12, b.width ?? 12) * 0.5;
      minBld = Math.min(minBld, Math.hypot(b.x - spec.centerE, b.y - spec.centerN) - r);
    }
    assert.ok(minBld >= 150, `${spec.id} must be >= 150 m from every real building (got ${minBld.toFixed(1)} m)`);
    const entryEpsg = driveInLocalToEpsg(spec, -18, DRIVE_IN_LOT.highwayV);
    assert.ok(Math.hypot(entryEpsg.e - spec.roadE, entryEpsg.n - spec.roadN) < 30, `${spec.id} entry meets highway`);
  }
  console.log('PASS drive-in baked-land checks (Mabou + Point Tupper bounds, >=150 m building clearance, budget isolation)');
}

// 7. Verify web/public/video symlink, web/pwa/sw.js and tools/build-pwa.mjs never cache or bundle /video/
assert.equal(readlinkSync(`${root}/web/public/video`), '../../data/video/out', 'web/public/video symlink matches data/audio/out pattern');
const swSource = readFileSync(`${root}/web/pwa/sw.js`, 'utf8');
assert.equal(/\/video\//.test(swSource), false, 'service worker must not intercept /video/ (films stay online on-demand)');
const pwaSource = readFileSync(`${root}/tools/build-pwa.mjs`, 'utf8');
assert.equal(/walk\(['"]\/video/.test(pwaSource), false, 'offline PWA download must never include /video/');
// 7b. Verify 3D scene uses standard game materials (no ShaderMaterial, #1952) and iOS Safari inline video rules
const driveInScenePath = `${root}/web/src/drive-in.ts`;
if (existsSync(driveInScenePath)) {
  const sceneSrc = readFileSync(driveInScenePath, 'utf8');
  assert.equal(/ShaderMaterial/.test(sceneSrc), false, 'drive-in.ts must not introduce custom ShaderMaterial (#1952 art styles)');
  assert.ok(sceneSrc.includes("setAttribute('playsinline'"), 'drive-in.ts sets playsinline attribute for iOS Safari');
  assert.ok(sceneSrc.includes("setAttribute('webkit-playsinline'"), 'drive-in.ts sets webkit-playsinline attribute for iOS Safari');
  assert.ok(sceneSrc.includes("preload = 'none'"), 'drive-in.ts keeps preload=none until a film is chosen');
}

console.log('PASS drive-in rules, catalogue, site grading/solids, camera framing and offline isolation');

// 8. Negative-control mutations
if (process.argv.includes('--mutations')) {
  const rulesSource = readFileSync(`${root}/web/src/drive-in-rules.ts`, 'utf8');
  const loadRules = async (src) => {
    const { code } = await transform(src, { loader: 'ts', format: 'esm' });
    return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  };

  // Mutant 1: DRIVE_IN_OFFERED flipped to true prematurely
  {
    const m = await loadRules(rulesSource.replace('export const DRIVE_IN_OFFERED = false;', 'export const DRIVE_IN_OFFERED = true;'));
    assert.equal(m.driveInEnabled('mabou', true, new URLSearchParams()), true);
    assert.notEqual(m.DRIVE_IN_OFFERED, false, 'mutant 1 detected');
  }
  // Mutant 2: 1884 guard removed
  {
    const m = await loadRules(rulesSource.replace('if (!eraModern) return false;', '/* removed 1884 guard */'));
    assert.equal(m.driveInEnabled('mabou', false, new URLSearchParams('drivein=1')), true, 'mutant 2 leaks into 1884');
  }
  // Mutant 3: brand filter removed from readDriveInFilms
  {
    const m = await loadRules(rulesSource.replace('if (!rawModes.includes(brand)) continue;', '/* removed brand filter */'));
    assert.equal(m.readDriveInFilms(sampleManifest, 'just').length, 2, 'mutant 3 leaks mail film into Just Drive');
  }
  // Mutant 4: portrait phone camera aspect ignored (uses fixed desktop FOV/distance -> crops portrait width)
  {
    const m = await loadRules(rulesSource.replace('const distForW = (screenWidth / 2) / (tanHalfH * fillW);', 'const distForW = 12;'));
    const cam = m.driveInCameraPose(390 / 844, { u: 0, v: -10 });
    const dist = DRIVE_IN_LOT.screenV - cam.v;
    const tanH = Math.tan((cam.fov * Math.PI) / 360) * (390 / 844);
    assert.ok((DRIVE_IN_LOT.screenWidth / 2) / dist > tanH, 'mutant 4 crops portrait phone screen width');
  }
  // Mutant 5: catalogue public gate flipped -> caught by validation assertion
  {
    const badCat = structuredClone(catalogue);
    badCat.films[0].public = true;
    assert.throws(() => {
      for (const f of badCat.films) assert.equal(f.public, false);
    });
  }
  // Mutant 6: Cloudflare size limit exceeded -> caught by Python validator
  {
    const badCat = structuredClone(catalogue);
    badCat.maxSiteBytes = 26 * 1024 * 1024;
    assert.throws(() => {
      execFileSync('python3', ['-c', `import json, sys; sys.path.insert(0, '${root}/tools'); import build_drive_in_videos as b; b.validate_catalogue(json.loads(sys.argv[1]))`, JSON.stringify(badCat)], { stdio: 'pipe' });
    });
  }
  console.log('PASS 6 drive-in mutations rejected');
}
