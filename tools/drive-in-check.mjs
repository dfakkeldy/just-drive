// Drive-in cinemas rules, catalogue, site geometry, land safety and Screen View framing check.
// node tools/run-node-check.mjs tools/drive-in-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import * as rulesProd from '../web/src/drive-in-rules.ts';
import * as siteProd from '../web/src/drive-in-site.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';

const root = process.env.MMM_ROOT ?? '.';
const baked = `${root}/data/baked`;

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

function pointToSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function verifyAll(rules, siteMod, catalogue) {
  const {
    DRIVE_IN_BUILD_RANGE,
    DRIVE_IN_LEAVE_RANGE,
    DRIVE_IN_LOT,
    DRIVE_IN_MAX_SITE_BYTES,
    DRIVE_IN_OFFERED,
    DRIVE_IN_SITES,
    driveInCameraPose,
    driveInClockAt,
    driveInDistance,
    driveInEnabled,
    driveInLocalToWorld,
    driveInLoopPlaylist,
    driveInOpen,
    driveInPlaces,
    driveInRadioLabel,
    driveInScreenHeading,
    driveInSitesForArea,
    driveInWorldToLocal,
    inDriveInLot,
    readDriveInFilms,
  } = rules;
  const { DriveInSite } = siteMod;

  // 1. Catalogue schema & public flags
  assert.ok(catalogue.maxSiteBytes > 0 && catalogue.maxSiteBytes <= DRIVE_IN_MAX_SITE_BYTES && catalogue.maxSiteBytes < 25 * 1024 * 1024,
    'maxSiteBytes must stay under 24 MB / Cloudflare 25 MiB cap');
  assert.ok(Array.isArray(catalogue.films) && catalogue.films.length >= 5, 'catalogue must list all five music videos');
  for (const f of catalogue.films) {
    assert.equal(f.public, true, `${f.id} is approved public: true`);
    assert.ok(Array.isArray(f.modes) && f.modes.length > 0, `${f.id} needs modes`);
    assert.ok(typeof f.source === 'string' && f.source.endsWith('.mp4'), `${f.id} needs mp4 source`);
  }
  const rivers = catalogue.films.find(f => f.id === 'where-two-rivers-meet-beat');
  assert.ok(rivers, 'where-two-rivers-meet-beat must be listed');
  assert.deepEqual(rivers.modes, ['mail', 'just'], 'owner approved where-two-rivers-meet-beat for both Mail and Just Drive');
  assert.ok(catalogue.films.some(f => f.id === 'word-is-bond'), 'word-is-bond must be listed');
  assert.ok(catalogue.films.some(f => f.id === 'put-it-in-writing'), 'put-it-in-writing must be listed');

  // 2. Published-by-default gate, ?drivein=0 disable flag, and 1884 exclusion
  assert.equal(DRIVE_IN_OFFERED, true, 'drive-ins are offered by default once owner approved publishing');
  assert.equal(driveInEnabled('mabou', true, new URLSearchParams()), true, 'enabled by default in Mabou');
  assert.equal(driveInEnabled('pointtupper', true, new URLSearchParams()), true, 'enabled by default in Point Tupper');
  assert.equal(driveInEnabled('judique', true, new URLSearchParams()), true, 'enabled by default in Judique');
  assert.equal(driveInEnabled('mabou', true, new URLSearchParams('drivein=0')), false, '?drivein=0 disables Mabou drive-in');
  assert.equal(driveInEnabled('mabou', true, new URLSearchParams('drivein=1'), false), true, '?drivein=1 enables even when offered=false');
  assert.equal(driveInEnabled('mabou', false, new URLSearchParams('drivein=1')), false, 'kept out of 1884 even with ?drivein=1');
  assert.equal(driveInEnabled('glencoe', true, new URLSearchParams('drivein=1')), false, 'areas without a site stay disabled');
  assert.equal(driveInEnabled('mabou', true, new URLSearchParams('drivein=0'), true), false, '?drivein=0 disables even when offered');
  assert.equal(driveInPlaces('mabou', false).length, 0, 'no drive-in Places entry in 1884');
  assert.equal(driveInPlaces('pointtupper', false).length, 0, 'no drive-in Places entry in 1884');
  assert.equal(driveInPlaces('judique', false).length, 0, 'no drive-in Places entry in 1884');

  // 3. Invented sites, transforms, grading, highway preservation, gravel surface & multi-circle pushOut solids
  assert.ok(DRIVE_IN_SITES.length >= 4, 'initial Mabou, Port Hawkesbury and two Judique drive-ins');
  assert.equal(driveInSitesForArea('judique').length, 2, 'two looping drive-ins in Judique');
  assert.ok(DRIVE_IN_BUILD_RANGE >= 600 && DRIVE_IN_BUILD_RANGE <= 1500, 'lazy build range reasonable');
  assert.ok(DRIVE_IN_LEAVE_RANGE > DRIVE_IN_LOT.halfWidth, 'leave range wider than lot');

  for (const spec of DRIVE_IN_SITES) {
    assert.equal(spec.invented, true, `${spec.id} must be marked invented`);
    assert.match(spec.note, /\binvented\b/i, `${spec.id} note must state it is invented`);
    assert.ok(Math.abs(Math.hypot(spec.inE, spec.inN) - 1) < 1e-6, `${spec.id} in vector must be unit length`);
    assert.ok(rules.driveInSitesForArea(spec.area).includes(spec), `${spec.area} lookup includes ${spec.id}`);

    const village = [spec.centerE - 1000, spec.centerN + 1000];
    for (const [u, v] of [[0, 0], [15, -20], [-22.5, 12], [0, DRIVE_IN_LOT.screenV]]) {
      const w = driveInLocalToWorld(spec, village, u, v);
      const back = driveInWorldToLocal(spec, village, w.x, w.z);
      assert.ok(Math.abs(back.u - u) < 1e-6 && Math.abs(back.v - v) < 1e-6, `${spec.id} local<->world roundtrip`);
    }

    const places = driveInPlaces(spec.area, true);
    const pl = places.find(p => p.id === spec.id);
    assert.ok(pl, `${spec.area} exposes Places entry for ${spec.id}`);
    assert.ok(pl.start, `${spec.id} Places entry has off-road start`);
    const startW = { x: pl.start.e - village[0], z: village[1] - pl.start.n };
    assert.ok(inDriveInLot(spec, village, startW.x, startW.z), `${spec.id} Places start is inside viewing lot`);
    assert.ok(Math.abs(pl.start.heading - driveInScreenHeading(spec)) < 1e-6, `${spec.id} start faces screen`);

    const site = new DriveInSite(spec, village);
    assert.equal(site.roadField, 'painted', `${spec.id} sets roadField='painted' so coarse tiles allocate no extra road texture`);
    assert.equal(site.preserveRoads, true, `${spec.id} sets preserveRoads=true`);
    const centerW = driveInLocalToWorld(spec, village, 0, 0);
    assert.equal(site.surface(centerW.x, centerW.z)?.kind, 8, `${spec.id} lot centre is yard gravel (kind 8)`);
    assert.ok(Math.abs(site.height(centerW.x, centerW.z, spec.padElevation + 4) - spec.padElevation) < 1e-6, `${spec.id} grades centre to padElevation`);
    const farW = driveInLocalToWorld(spec, village, 200, 200);
    assert.equal(site.surface(farW.x, farW.z), null, `${spec.id} paints nothing far away`);
    assert.equal(site.height(farW.x, farW.z, 123.45), 123.45, `${spec.id} changes no height far away`);
    assert.ok(driveInDistance(spec, village, centerW.x, centerW.z) < 1e-6);

    // Highway height and surface must be 100% untouched along the entire road & shoulder (v <= highwayV + 4.5).
    for (const u of [-40, -24, -18, -12, 0, 14, 20, 26, 40]) {
      for (const v of [DRIVE_IN_LOT.highwayV - 3, DRIVE_IN_LOT.highwayV, DRIVE_IN_LOT.highwayV + 3.5, DRIVE_IN_LOT.highwayV + 4.4]) {
        const rw = driveInLocalToWorld(spec, village, u, v);
        assert.equal(site.height(rw.x, rw.z, 77.25), 77.25, `${spec.id} highway height untouched at u=${u}, v=${v}`);
        assert.equal(site.surface(rw.x, rw.z), null, `${spec.id} highway surface untouched at u=${u}, v=${v}`);
      }
    }
    const entryW = driveInLocalToWorld(spec, village, -18, -36);
    assert.equal(site.surface(entryW.x, entryW.z)?.kind, 8, `${spec.id} entry driveway is yard gravel`);

    // Gravel edge distance increases monotonically away from the lot boundary (never inverted).
    const edgeNear = site.surface(
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 0.5, 0).x,
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 0.5, 0).z,
    );
    const edgeFar = site.surface(
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 2.5, 0).x,
      driveInLocalToWorld(spec, village, DRIVE_IN_LOT.halfWidth + 2.5, 0).z,
    );
    assert.ok(edgeNear && edgeFar && edgeFar.dist > edgeNear.dist, `${spec.id} gravel edge dist rises outward`);

    // Real CAR_SPEC multi-circle envelope collision tests via pushOut():
    const heading = driveInScreenHeading(spec);
    // 1) All parking bays stay completely clear for a full-length car.
    for (const rowV of DRIVE_IN_LOT.rowsV) {
      for (const bayU of DRIVE_IN_LOT.baysU) {
        const bayW = driveInLocalToWorld(spec, village, bayU, rowV);
        const car = { x: bayW.x, z: bayW.z, heading, vx: 0, vz: 0, speed: 0, spec: CAR_SPEC };
        assert.equal(site.resolveSolids(car), 0, `${spec.id} bay (${bayU},${rowV}) clear for CAR_SPEC`);
        assert.ok(Math.hypot(car.x - bayW.x, car.z - bayW.z) < 1e-6, `${spec.id} bay car stays unmoved`);
      }
    }
    // 2) Nose-first into the concession booth (car centre outside box, front circle inside!) must push out, zero inward speed, and trigger onSolidImpact.
    const boothFrontV = DRIVE_IN_LOT.concession.v + DRIVE_IN_LOT.concession.d / 2 + 0.3;
    const carNoseV = boothFrontV + 1.1; // centre 1.1 m outside booth, but front circle (1.35 + 0.95 = 2.3 m) penetrates 1.2 m!
    const noseHeading = heading + Math.PI; // facing -v (toward concession booth)
    const carW = driveInLocalToWorld(spec, village, 0, carNoseV);
    let impactSpeed = 0;
    const car = {
      x: carW.x, z: carW.z, heading: noseHeading,
      vx: Math.sin(noseHeading) * 8, vz: -Math.cos(noseHeading) * 8, speed: 8,
      spec: CAR_SPEC,
      onSolidImpact: s => { impactSpeed = Math.max(impactSpeed, s); },
    };
    const hit = site.resolveSolids(car);
    assert.ok(hit > 0, `${spec.id} nose-first CAR_SPEC collision against concession detected (front circle)`);
    assert.ok(impactSpeed > 7, `${spec.id} onSolidImpact reports real collision speed`);
    const afterLoc = driveInWorldToLocal(spec, village, car.x, car.z);
    // Front bumper circle (1.35 m ahead + 0.95 m radius) must be pushed cleanly outside boothFrontV.
    assert.ok(afterLoc.v - 1.35 - CAR_SPEC.envelope.radius >= boothFrontV - 0.02, `${spec.id} front circle pushed outside concession wall`);
    assert.ok(Math.abs(car.speed) < 0.2, `${spec.id} inward speed removed without artificial bounce (got ${car.speed})`);
  }

  // 4. Film manifest reader & brand filtering
  assert.deepEqual(readDriveInFilms(sampleManifest, 'mail').map(f => f.id), ['boat', 'rivers']);
  assert.deepEqual(readDriveInFilms(sampleManifest, 'just').map(f => f.id), ['boat']);
  assert.deepEqual(readDriveInFilms(null, 'mail'), []);

  // 4b. Multi-site lookup, 24/7 loop playlist ordering (graceful skip of missing IDs), live clock & radio label
  assert.equal(driveInSitesForArea('mabou').length, 1, 'driveInSitesForArea returns array for mabou');
  assert.equal(driveInSitesForArea('nonexistent').length, 0, 'driveInSitesForArea returns empty array for unknown area');
  const loopFilms = [
    { id: 'boat', file: 'boat.mp4', title: 'Boat', subtitle: '', seconds: 100, bytes: 1, modes: ['mail', 'just'], creditText: '' },
    { id: 'mine', file: 'mine.mp4', title: 'Mine', subtitle: '', seconds: 200, bytes: 1, modes: ['mail', 'just'], creditText: '' },
    { id: 'rivers', file: 'rivers.mp4', title: 'Rivers', subtitle: '', seconds: 150, bytes: 1, modes: ['mail'], creditText: '' },
  ];
  // Missing IDs ('word-is-bond', 'put-it-in-writing') are skipped without breaking playback order.
  assert.deepEqual(
    driveInLoopPlaylist(loopFilms, ['word-is-bond', 'put-it-in-writing', 'mine', 'rivers', 'boat']).map(f => f.id),
    ['mine', 'rivers', 'boat'],
    'playlist preserves requested order and skips missing films',
  );
  assert.deepEqual(
    driveInLoopPlaylist(loopFilms, ['missing-only']).map(f => f.id),
    ['boat', 'mine', 'rivers'],
    'playlist falls back to available films when none match',
  );
  assert.equal(driveInClockAt([], 1000), null, 'empty playlist returns null clock');
  assert.deepEqual(driveInClockAt(loopFilms, 0, 0), { index: 0, at: 0 });
  assert.deepEqual(driveInClockAt(loopFilms, 125_000, 0), { index: 1, at: 25 }, 'clock enters second film at 25s');
  assert.deepEqual(driveInClockAt(loopFilms, 450_000, 0), { index: 0, at: 0 }, 'clock wraps cleanly at 450s loop end');
  assert.deepEqual(driveInClockAt(loopFilms, 0, 310), { index: 2, at: 10 }, 'clock applies phase offset');
  assert.deepEqual(driveInRadioLabel(DRIVE_IN_SITES[0]), { dial: 'DRIVE-IN', name: DRIVE_IN_SITES[0].name });
  assert.deepEqual(driveInRadioLabel({ ...DRIVE_IN_SITES[0], radioDial: '99.1', radioName: 'Shore Rd FM' }), { dial: '99.1', name: 'Shore Rd FM' });

  // 4c. When a drive-in is open: "Drive with others" never closes it (each driver watches their own film)
  const free = { driving: true, flipped: false, screenTaken: false, room: false };
  assert.equal(driveInOpen(free), true, 'open while driving alone');
  assert.equal(driveInOpen({ ...free, room: true }), true, 'open with Drive with others on');
  for (const shut of [{ driving: false }, { flipped: true }, { screenTaken: true }]) {
    for (const room of [false, true]) assert.equal(driveInOpen({ ...free, room, ...shut }), false, `closed when ${JSON.stringify(shut)}`);
  }

  // 5. Screen View camera framing across desktop, phone landscape, portrait phone, and ultra-narrow phone
  const concessionFront = DRIVE_IN_LOT.concession.v + DRIVE_IN_LOT.concession.d / 2 + 0.3;
  for (const [label, aspect] of [['desktop 16:9', 16 / 9], ['phone landscape', 844 / 390], ['phone portrait', 390 / 844], ['narrow phone', 0.28]]) {
    const cam = driveInCameraPose(aspect, { u: -4.5, v: -10 });
    const dist = DRIVE_IN_LOT.screenV - cam.v;
    assert.ok(dist >= 18 && dist <= 50, `${label}: camera distance ${dist} stays inside lot`);
    assert.ok(cam.v > concessionFront, `${label}: camera v=${cam.v.toFixed(1)} stays in front of concession booth (${concessionFront})`);
    const tanV = Math.tan((cam.fov * Math.PI) / 360);
    const tanH = tanV * aspect;
    const halfScreenAngle = (DRIVE_IN_LOT.screenWidth / 2) / Math.hypot(dist, cam.u);
    assert.ok(halfScreenAngle < tanH * 0.98, `${label}: full 16:9 screen width fits in horizontal FOV (${halfScreenAngle.toFixed(3)} vs ${tanH.toFixed(3)})`);
    const halfScreenHeightAngle = (DRIVE_IN_LOT.screenHeight / 2) / dist;
    assert.ok(halfScreenHeightAngle < tanV * 0.90, `${label}: full 16:9 screen height fits in vertical FOV`);
  }
}

// --- Run full baseline verification ---
const catalogue = JSON.parse(readFileSync(`${root}/tools/drive_in_films.json`, 'utf8'));
execFileSync('python3', [`${root}/tools/build_drive_in_videos.py`, '--check-only'], { stdio: 'pipe' });
verifyAll(rulesProd, siteProd, catalogue);

// 6. Real baked-land verification (runs locally when data/baked is present; skipped cleanly in no-data CI)
const areaCfgs = [
  existsSync(`${baked}/terrain/manifest.json`)
    ? { area: 'mabou', dir: `${baked}/terrain`, budgetPts: [[624230, 5103300], [619062, 5104643], [618976, 5109274], [620525, 5099316], [624467, 5103372]] }
    : null,
  existsSync(`${baked}/areas/pointtupper/manifest.json`)
    ? { area: 'pointtupper', dir: `${baked}/areas/pointtupper`, budgetPts: [[628087, 5052827], [628218, 5052158], [628708, 5052921], [627728, 5052338]] }
    : null,
  existsSync(`${baked}/areas/judique/manifest.json`)
    ? { area: 'judique', dir: `${baked}/areas/judique`, budgetPts: [[617135, 5081421]] }
    : null,
].filter(Boolean);
if (areaCfgs.length) {
  for (const cfg of areaCfgs) {
    const manifest = JSON.parse(readFileSync(`${cfg.dir}/manifest.json`, 'utf8'));
    const mid = manifest.mid;
    const vx = manifest.village[0], vn = manifest.village[1];
    const blds = JSON.parse(readFileSync(`${cfg.dir}/buildings.json`, 'utf8')).buildings;
    const allRoads = JSON.parse(readFileSync(`${cfg.dir}/roads.json`, 'utf8')).roads;
    for (const spec of rulesProd.driveInSitesForArea(cfg.area)) {
      assert.ok(spec.centerE > mid[0] + 250 && spec.centerE < mid[2] - 250 && spec.centerN > mid[1] + 250 && spec.centerN < mid[3] - 250,
        `${spec.id} must sit well inside baked mid bounds`);
      for (const [be, bn] of cfg.budgetPts) {
        const d = Math.hypot(spec.centerE - be, spec.centerN - bn);
        assert.ok(d > rulesProd.DRIVE_IN_BUILD_RANGE + 500, `${spec.id} must be outside start-up budget build range (${d.toFixed(0)} m)`);
      }
      let minBld = Infinity;
      for (const b of blds) {
        const r = Math.max(b.length ?? 12, b.width ?? 12) * 0.5;
        minBld = Math.min(minBld, Math.hypot(b.x - spec.centerE, b.y - spec.centerN) - r);
      }
      if (!spec.allowNearBuilding) {
        assert.ok(minBld >= 150, `${spec.id} must be >= 150 m from every real building (got ${minBld.toFixed(1)} m)`);
      }

      // Verify the actual baked highway/road polyline passes right past BOTH entry and exit driveway mouths!
      const roads = allRoads.filter(r => r.name === spec.roadName && !r.bridge);
      assert.ok(roads.length > 0, `${spec.id} baked road ${spec.roadName} exists`);
      for (const [mouthName, mouthU] of [['entry', -18], ['exit', 20]]) {
        const mouth = rulesProd.driveInLocalToEpsg(spec, mouthU, rulesProd.DRIVE_IN_LOT.highwayV);
        let minRd = Infinity;
        for (const r of roads) {
          const isEpsg = Math.abs(r.pts[0][0]) > 100000;
          for (let i = 1; i < r.pts.length; i++) {
            const ae = isEpsg ? r.pts[i - 1][0] : vx + r.pts[i - 1][0];
            const an = isEpsg ? r.pts[i - 1][1] : vn - r.pts[i - 1][1];
            const be = isEpsg ? r.pts[i][0] : vx + r.pts[i][0];
            const bn = isEpsg ? r.pts[i][1] : vn - r.pts[i][1];
            minRd = Math.min(minRd, pointToSegDist(mouth.e, mouth.n, ae, an, be, bn));
          }
        }
        assert.ok(minRd <= 6.0, `${spec.id} ${mouthName} mouth meets baked ${spec.roadName} (got ${minRd.toFixed(2)} m)`);
      }
    }
  }
  console.log('PASS drive-in baked-land checks (Mabou + Point Tupper + Judique bounds, >=150 m building clearance, road mouths, budget isolation)');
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

// 7c. main.ts names the room once, as `room` for driveInOpen(). A second mention would close the drive-in again.
function checkRoomCall(mainSource) {
  const block = /const allowDriveInUi =[\s\S]*?if \(active !== driveIn\)/.exec(mainSource)?.[0] ?? '';
  assert.match(block, /driveInOpen\(\{[^}]*\broom: !!multiplayer\?\.choice\.on,/, 'main.ts passes the room to driveInOpen()');
  assert.equal(block.match(/multiplayer/g)?.length, 1, 'main.ts does not close the drive-in for a room');
}
const mainSource = readFileSync(`${root}/web/src/main.ts`, 'utf8');
checkRoomCall(mainSource);

console.log('PASS drive-in rules, catalogue, site grading/solids, camera framing and offline isolation');

// 8. Negative-control mutations: every mutant runs through the real verifyAll() / validate_catalogue() oracle and MUST throw!
if (process.argv.includes('--mutations')) {
  const rulesPath = `${root}/web/src/drive-in-rules.ts`;
  const sitePath = `${root}/web/src/drive-in-site.ts`;
  const rulesSource = readFileSync(rulesPath, 'utf8');
  const siteSource = readFileSync(sitePath, 'utf8');

  async function loadMutated(entryFile, replacements) {
    const res = await build({
      entryPoints: [entryFile],
      bundle: true,
      write: false,
      format: 'esm',
      platform: 'node',
      plugins: [{
        name: 'mutate',
        setup(b) {
          b.onLoad({ filter: /\.ts$/ }, args => {
            const hits = replacements.filter(([targetFile]) => args.path.endsWith(targetFile));
            if (!hits.length) return null;
            let contents = readFileSync(args.path, 'utf8');
            for (const [targetFile, from, to] of hits) {
              assert.ok(contents.includes(from), `mutation anchor missing in ${targetFile}: ${from}`);
              contents = contents.replace(from, to);
            }
            return { contents, loader: 'ts' };
          });
        },
      }],
    });
    return import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].contents).toString('base64'));
  }

  // Mutant 1: DRIVE_IN_OFFERED flipped back to false -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'export const DRIVE_IN_OFFERED = true;', 'export const DRIVE_IN_OFFERED = false;']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /offered by default/, 'mutant 1 (DRIVE_IN_OFFERED=false) must be killed by verifyAll');
  }
  // Mutant 2: 1884 guard removed -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'if (!eraModern) return false;', '/* removed 1884 guard */']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /1884/, 'mutant 2 (1884 leak) must be killed by verifyAll');
  }
  // Mutant 3: brand filter removed from readDriveInFilms -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'if (!rawModes.includes(brand)) continue;', '/* removed brand filter */']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), 'mutant 3 (brand leak) must be killed by verifyAll');
  }
  // Mutant 4: portrait phone camera aspect ignored -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'const distForW = (screenWidth / 2) / (tanHalfH * fillW);', 'const distForW = 12;']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /horizontal FOV/, 'mutant 4 (portrait crop) must be killed by verifyAll');
  }
  // Mutant 5: restore old fixed roadElevation ramp blend past ROAD_KEEP_V -> verifyAll must reject
  {
    const m = await loadMutated(sitePath, [
      ['drive-in-site.ts', 'if (v <= ROAD_KEEP_V) return surveyed;', '/* removed highway height guard */'],
      ['drive-in-site.ts', 'const laneTarget = surveyed * (1 - s) + this.padHeight(DRIVE_IN_LOT.vNear) * s;', 'const laneTarget = this.spec.roadElevation * (1 - s) + this.padHeight(DRIVE_IN_LOT.vNear) * s;'],
    ]);
    assert.throws(() => verifyAll(rulesProd, m, catalogue), /highway height untouched/, 'mutant 5 (highway grading leak) must be killed by verifyAll');
  }
  // Mutant 6: multi-circle pushOut replaced with no-op in drive-in-site.ts -> verifyAll must reject
  {
    const m = await loadMutated(sitePath, [['drive-in-site.ts', 'return pushOut(body, this.solids);', 'return 0;']]);
    assert.throws(() => verifyAll(rulesProd, m, catalogue), /nose-first CAR_SPEC collision/, 'mutant 6 (no-op solid collision) must be killed by verifyAll');
  }
  // Mutant 7: Cloudflare size limit exceeded or boolean maxSiteBytes -> Python validator must reject
  {
    for (const badVal of [26 * 1024 * 1024, true]) {
      const badCat = { ...catalogue, maxSiteBytes: badVal };
      assert.throws(() => {
        execFileSync('python3', ['-c', `import json, sys; sys.path.insert(0, '${root}/tools'); import build_drive_in_videos as b; b.validate_catalogue(json.loads(sys.argv[1]))`, JSON.stringify(badCat)], { stdio: 'pipe' });
      }, `mutant 7 (maxSiteBytes=${badVal}) must be rejected by Python validator`);
    }
  }
  // Mutant 8: driveInLoopPlaylist ignores playlist order -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'return ordered.length ? ordered : [...films];', 'return [...films];']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /preserves requested order/, 'mutant 8 (playlist order ignored) must be killed by verifyAll');
  }
  // Mutant 9: driveInClockAt ignores phase offset -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'const raw = (nowMs / 1000) + (Number.isFinite(offsetSec) ? offsetSec : 0);', 'const raw = nowMs / 1000;']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /phase offset/, 'mutant 9 (clock offset ignored) must be killed by verifyAll');
  }
  // Mutant 10: a room closes the drive-in again -> verifyAll must reject
  {
    const m = await loadMutated(rulesPath, [['drive-in-rules.ts', 'return now.driving && !now.flipped && !now.screenTaken;', 'return now.driving && !now.flipped && !now.screenTaken && !now.room;']]);
    assert.throws(() => verifyAll(m, siteProd, catalogue), /open with Drive with others on/, 'mutant 10 (room closes the drive-in) must be killed by verifyAll');
  }
  // Mutant 11: main.ts closes the drive-in for a room, in any of three places -> checkRoomCall must reject
  for (const [from, to] of [
    ['replay.active || noHud,\n    });', 'replay.active || noHud,\n    }) && !multiplayer?.choice.on;'],
    ['vehicle, allowDriveInUi,', 'vehicle, allowDriveInUi && !multiplayer?.choice.on,'],
    ['screenTaken: scenePaused()', 'screenTaken: !!multiplayer?.choice.on || scenePaused()'],
  ]) {
    assert.ok(mainSource.includes(from), `mutation anchor missing in main.ts: ${from}`);
    assert.throws(() => checkRoomCall(mainSource.replace(from, to)), /does not close the drive-in for a room/, 'mutant 11 (room term back in main.ts) must be killed');
  }
  // Privacy guard: add_drive_in.py must refuse civic street addresses in public metadata
  assert.throws(() => {
    execFileSync('python3', ['-c', `import sys; sys.path.insert(0, '${root}/tools'); import add_drive_in as a; a.check_privacy('note', 'At 999 Sample Road')`], { stdio: 'pipe' });
  }, 'add_drive_in.py privacy check must reject civic numbers');
  // Verify sources were never mutated on disk
  assert.equal(readFileSync(rulesPath, 'utf8'), rulesSource);
  assert.equal(readFileSync(sitePath, 'utf8'), siteSource);
  console.log('PASS 11 drive-in mutations + privacy guard rejected by production verifyAll() and Python validators');
}
