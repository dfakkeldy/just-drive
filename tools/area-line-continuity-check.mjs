// Pure Node checks (+ in-memory mutations) for area-line continuity:
// neighbour fine-tile strip selection (same-origin & cross-origin extraRoots),
// ancestor closure & no local-tile overwrite, neighbour map road extraction,
// MiniMap/BigMap crossing continuations, arrival terrain readiness gate (desktop & phone LOW),
// crossing curtain frame storage/TTL/area/image-scheme validation, and HTML/main.ts wiring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../web/node_modules/esbuild/lib/main.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = resolve(ROOT, 'web/src');

function makeStorage(blocked = false) {
  const map = new Map();
  return {
    map,
    getItem(k) { if (blocked) throw new Error('blocked'); return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (blocked) throw new Error('blocked'); map.set(k, String(v)); },
    removeItem(k) { if (blocked) throw new Error('blocked'); map.delete(k); },
  };
}

async function bundleModules(overrides = {}) {
  const entry = [
    "export * from './neighbour-terrain';",
    "export * from './crossing-curtain';",
    "export * from './map-crossings';",
    "export { crossingsForArea } from './area-crossings-rules';",
  ].join('\n');
  const result = await build({
    stdin: { contents: entry, resolveDir: SRC, loader: 'ts' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'override-src',
      setup(b) {
        b.onLoad({ filter: /web\/src\/(neighbour-terrain|crossing-curtain|map-crossings)\.ts$/ }, (args) => {
          const name = args.path.split('/').pop();
          if (name && name in overrides) return { contents: overrides[name], loader: 'ts' };
          return undefined;
        });
      },
    }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}

function tileCoord(origin, size, lv, e, n) {
  const s = size / (2 ** lv);
  return [Math.floor((e - origin[0]) / s), Math.floor((origin[1] - n) / s)];
}

function makeSyntheticManifest(origin, mid, pointsByLevel) {
  const size = 65536;
  const levels = {};
  const roadLevels = {};
  for (const [lv, pts] of Object.entries(pointsByLevel)) {
    const lNum = Number(lv);
    const set = new Set();
    for (const [e, n] of pts) {
      const [i, j] = tileCoord(origin, size, lNum, e, n);
      set.add(`${i}_${j}`);
    }
    levels[lv] = [...set];
    if (lNum >= 5) roadLevels[lv] = [...set];
  }
  return {
    origin,
    size,
    mid,
    levels,
    height: { scale: 0.01, offset: -100 },
    canopy: { scale: 0.2 },
    roads: { levels: roadLevels, encoding: { distance: 0.1, halfWidth: 0.05, signed: true, zero: 128 } },
  };
}

async function verifySuite(mod, fileOverrides = {}) {
  const {
    selectNeighbourStripTiles,
    extractNeighbourMapRoads,
    buildCrossingContinuations,
    areaMapLabel,
    isArrivalTerrainReady,
    isSafeFallbackGround,
    CrossingCurtain,
    CURTAIN_MAX_WAIT_MS,
    saveCrossingFrame,
    readCrossingFrame,
    clearCrossingCurtain,
    CROSSING_FRAME_KEY,
    CROSSING_FRAME_TTL_MS,
    crossingsForArea,
  } = mod;

  const readSrc = (rel) => (rel in fileOverrides ? fileOverrides[rel] : readFileSync(resolve(ROOT, rel), 'utf8'));

  // 1. Same-origin neighbour strip (Judique -> Port Hood Highway 19):
  //    Borrows fine L5..L8 tiles past the line, preserves local tiles, closes ancestors, and needs no extraRoots.
  {
    const judCrossings = crossingsForArea('judique').filter((c) => c.to === 'porthood');
    const h19 = judCrossings.find((c) => c.road === 'Highway 19');
    assert.ok(h19, 'Judique -> Port Hood Highway 19 crossing exists');
    const origin = [591500, 5136100];
    const localPt = [h19.gateE, h19.gateN - 60];
    const pastPt = [h19.gateE + 60, h19.gateN + 200];
    const farPt = [h19.gateE + 8000, h19.gateN + 8000];
    const curManifest = makeSyntheticManifest(origin, [612000, 5070564, 626000, 5086828], {
      5: [localPt],
      6: [localPt],
      7: [localPt],
      8: [localPt],
    });
    const nbrManifest = makeSyntheticManifest(origin, [612000, 5082852, 626000, 5098500], {
      5: [localPt, pastPt, farPt],
      6: [localPt, pastPt, farPt],
      7: [localPt, pastPt, farPt],
      8: [localPt, pastPt, farPt],
    });
    const strip = selectNeighbourStripTiles(curManifest, nbrManifest, '/areas/porthood', [h19]);
    assert.ok(strip.entries.length >= 4, `same-origin strip selects L5..L8 past gate (got ${strip.entries.length})`);
    assert.equal(strip.roots.length, 0, 'same-origin strip inside 0/0_0 needs no extraRoots');

    const [p8i, p8j] = tileCoord(origin, 65536, 8, pastPt[0], pastPt[1]);
    const pastEntry = strip.entries.find((e) => e.level === 8 && e.i === p8i && e.j === p8j);
    assert.ok(pastEntry, 'borrowed L8 tile exists past Judique -> Port Hood gate');
    assert.equal(pastEntry.source.base, '/areas/porthood');
    assert.equal(pastEntry.source.hasRoad, true, 'borrowed tile preserves hasRoad');
    assert.equal(pastEntry.source.i, p8i);
    assert.equal(pastEntry.source.j, p8j);

    // Must NEVER overwrite a tile present in curManifest.levels.
    const curKeys = new Set();
    for (const [lv, names] of Object.entries(curManifest.levels)) {
      for (const n of names) curKeys.add(`${lv}/${n}`);
    }
    for (const e of strip.entries) {
      assert.equal(curKeys.has(`${e.level}/${e.i}_${e.j}`), false, `must not overwrite local tile ${e.level}/${e.i}_${e.j}`);
    }

    // Ancestor closure: every L8..L6 borrowed tile must have its parent in curManifest or strip.entries.
    const borrowedKeys = new Set(strip.entries.map((e) => `${e.level}/${e.i}_${e.j}`));
    for (const e of strip.entries) {
      if (e.level >= 6) {
        const pKey = `${e.level - 1}/${Math.floor(e.i / 2)}_${Math.floor(e.j / 2)}`;
        assert.ok(curKeys.has(pKey) || borrowedKeys.has(pKey), `missing ancestor ${pKey} for ${e.level}/${e.i}_${e.j}`);
      }
    }

    // Far tile (8 km away) must NOT be borrowed.
    const [f8i, f8j] = tileCoord(origin, 65536, 8, farPt[0], farPt[1]);
    assert.equal(borrowedKeys.has(`8/${f8i}_${f8j}`), false, 'far neighbour tile is not borrowed');
  }

  // 2. Cross-origin south edge exiting 0/0_0 (Judique -> Canso Causeway, origin[1] shifted by 32768 = size/2):
  //    Must map exact integer row offset +2^(L-1) and emit L4 extraRoots so Terrain descends past N=5070564.
  {
    const cansoCrossings = crossingsForArea('judique').filter((c) => c.to === 'cansocauseway');
    const h19s = cansoCrossings.find((c) => c.road === 'Highway 19');
    assert.ok(h19s, 'Judique -> Canso Causeway Highway 19 crossing exists');
    const judOrigin = [591500, 5136100];
    const cansoOrigin = [591500, 5103332]; // exact shift of 32768 = 65536/2
    const pastPt = [h19s.gateE, h19s.gateN - 220]; // south of 5070564, outside Judique's 0/0_0 box
    const curManifest = makeSyntheticManifest(judOrigin, [612000, 5070564, 626000, 5086828], {
      5: [[h19s.gateE, h19s.gateN + 60]],
    });
    const nbrManifest = makeSyntheticManifest(cansoOrigin, [606000, 5058000, 626000, 5072000], {
      4: [pastPt],
      5: [pastPt],
      6: [pastPt],
      7: [pastPt],
      8: [pastPt],
    });
    const strip = selectNeighbourStripTiles(curManifest, nbrManifest, '/areas/cansocauseway', [h19s]);
    assert.ok(strip.roots.length >= 1, 'cross-origin crossing outside 0/0_0 emits extraRoots');
    assert.ok(strip.roots.some((r) => r.level === 4 && r.j >= 16), 'extraRoot sits south of 0/0_0 (L4 j >= 16)');

    const [ni8, nj8] = tileCoord(cansoOrigin, 65536, 8, pastPt[0], pastPt[1]);
    const expectedCi8 = ni8;
    const expectedCj8 = nj8 + 128; // +2^(8-1)
    const entry8 = strip.entries.find((e) => e.level === 8 && e.i === expectedCi8 && e.j === expectedCj8);
    assert.ok(entry8, `cross-origin L8 mapped to (${expectedCi8}, ${expectedCj8}) from neighbour (${ni8}, ${nj8})`);
    assert.equal(entry8.source.i, ni8);
    assert.equal(entry8.source.j, nj8);

    // Opposite direction: Canso Causeway -> Judique uses -2^(L-1) row offset.
    const revCrossings = crossingsForArea('cansocauseway').filter((c) => c.to === 'judique');
    const revH19 = revCrossings[0];
    assert.ok(revH19, 'Canso Causeway -> Judique crossing exists');
    const revPast = [revH19.gateE, revH19.gateN + 200];
    const revCur = makeSyntheticManifest(cansoOrigin, [606000, 5058000, 626000, 5072000], { 5: [[revH19.gateE, revH19.gateN - 60]] });
    const revNbr = makeSyntheticManifest(judOrigin, [612000, 5070564, 626000, 5086828], { 5: [revPast], 6: [revPast], 7: [revPast], 8: [revPast] });
    const revStrip = selectNeighbourStripTiles(revCur, revNbr, '/areas/judique', [revH19]);
    const [rni8, rnj8] = tileCoord(judOrigin, 65536, 8, revPast[0], revPast[1]);
    assert.ok(
      revStrip.entries.some((e) => e.level === 8 && e.i === rni8 && e.j === rnj8 - 128),
      'reverse cross-origin L8 maps with -128 row offset',
    );
  }

  // 3. Empty crossings and mismatched tile sizes safely return empty.
  {
    const mA = makeSyntheticManifest([591500, 5136100], [0, 0, 1, 1], { 8: [[600000, 5100000]] });
    const mBadSize = { ...mA, size: 32768 };
    const h19 = crossingsForArea('judique')[0];
    assert.deepEqual(selectNeighbourStripTiles(mA, mA, '/areas/x', []), { entries: [], roots: [] });
    assert.deepEqual(selectNeighbourStripTiles(mA, mBadSize, '/areas/x', [h19]), { entries: [], roots: [] });
  }

  // 4. Neighbour map road extraction translates coordinates, clips cleanly, and preserves zero-gap boundary connector.
  {
    const h19 = crossingsForArea('judique').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
    const curMid = [612000, 5070564, 626000, 5086828];
    const village = [617135, 5081421];
    const roads = [
      {
        kind: 1,
        pts: [
          [h19.gateE, h19.gateN - 80], // interior only
          [h19.gateE, h19.gateN - 20], // connector point adjacent to outside
          [h19.gateE, h19.gateN + 40], // outside mid
          [h19.gateE + 10, h19.gateN + 300], // outside mid
        ],
      },
      {
        kind: 1,
        pts: [[h19.gateE + 9000, h19.gateN + 9000], [h19.gateE + 9200, h19.gateN + 9200]], // too far
      },
      {
        kind: 1,
        pts: [[h19.gateE, h19.gateN - 200], [h19.gateE, h19.gateN - 100]], // interior only -> ignored
      },
    ];
    const segs = extractNeighbourMapRoads('porthood', roads, curMid, village, [h19], 2400);
    assert.equal(segs.length, 1, 'extracts only the near crossing continuation polyline');
    assert.equal(segs[0].to, 'porthood');
    assert.equal(segs[0].pts.length, 3, 'keeps 1 interior connector + 2 outside points for zero gap');
    assert.ok(Math.abs(segs[0].pts[0][0] - (h19.gateE - village[0])) < 1e-6, 'world X = E - ve');
    assert.ok(Math.abs(segs[0].pts[0][1] - (village[1] - (h19.gateN - 20))) < 1e-6, 'world Z = vn - N');
  }

  // 5. Map crossing continuations & public labels across all 7 areas.
  {
    const mailWords = /\b(mail|post|route|shift|carrier|delivery)\b/i;
    for (const id of ['mabou', 'judique', 'porthood', 'glencoe', 'westbay', 'pointtupper', 'cansocauseway']) {
      const label = areaMapLabel(id);
      assert.ok(label.length > 0, `map label for ${id}`);
      assert.doesNotMatch(label, mailWords, `map label for ${id} has no mail words`);
      const list = crossingsForArea(id);
      const conts = buildCrossingContinuations(list, null, [617135, 5081421], [612000, 5070564, 626000, 5086828]);
      assert.equal(conts.length, list.length, `${id} continuation count matches crossings`);
      assert.ok(conts.length > 0, `${id} has at least one continuation`);
      for (const c of conts) {
        assert.ok(['N', 'S', 'E', 'W'].includes(c.side), `valid side ${c.side}`);
        assert.equal(c.worldPts.length, 3);
        assert.equal(c.utmPts.length, 3);
        assert.ok(Math.abs(Math.hypot(c.ux, c.uz) - 1) < 1e-6, 'unit outward vector');
      }
    }
  }

  // 6. Arrival terrain readiness gate (Requirement B):
  //    Must hold while awaiting ground, while under-car or road-ahead is coarse/missing, and on desktop while wide shoulders are coarse.
  {
    const makeProbe = (opts) => ({
      low: opts.low ?? false,
      manifest: { village: [617135, 5081421] },
      expectedLevelAt: () => opts.expected ?? 8,
      drawnLevelAt: (x, z) => opts.drawnFn(x, z),
      levelAt: (x, z) => (opts.levelFn ? opts.levelFn(x, z) : opts.drawnFn(x, z) ?? 0),
      surfaceAt: (x, z) => {
        const lv = opts.surfaceLevel ?? opts.drawnFn(x, z);
        return lv === null ? null : { level: lv };
      },
    });

    // All fine -> ready.
    const allFine = makeProbe({ drawnFn: () => 8 });
    assert.equal(isArrivalTerrainReady(allFine, 0, 0, 0, false), true, 'ready when all tiles are L8');

    // Awaiting ground -> held.
    assert.equal(isArrivalTerrainReady(allFine, 0, 0, 0, true), false, 'held while vehicle.awaitingGround is true');

    // Under car is coarse L4 -> held.
    const coarseUnder = makeProbe({ drawnFn: (x, z) => (Math.hypot(x, z) < 5 ? 4 : 8) });
    assert.equal(isArrivalTerrainReady(coarseUnder, 0, 0, 0, false), false, 'held when tile under car is coarse L4');

    // Road ahead (85 m north, heading 0 => z = -85) is coarse L4 while wide shoulders are L8 -> held on both desktop and phone LOW!
    const coarseAheadDesktop = makeProbe({ low: false, drawnFn: (x, z) => (Math.abs(x) < 25 && z < -60 ? 4 : 8) });
    assert.equal(isArrivalTerrainReady(coarseAheadDesktop, 0, 0, 0, false), false, 'desktop held when road ahead is still coarse L4');
    const coarseAheadPhone = makeProbe({ low: true, drawnFn: (_x, z) => (z < -60 ? 4 : 8) });
    assert.equal(isArrivalTerrainReady(coarseAheadPhone, 0, 0, 0, false), false, 'phone LOW held when road ahead is still coarse L4');

    // Desktop wide shoulders (130 m ahead, ±55 m left/right) still at L7 while expected L8 -> held on desktop, ready on phone LOW!
    const shoulderL7 = makeProbe({
      low: false,
      drawnFn: () => 8,
      levelFn: (x, z) => (Math.abs(x) >= 40 && z <= -100 ? 7 : 8),
    });
    assert.equal(isArrivalTerrainReady(shoulderL7, 0, 0, 0, false), false, 'desktop holds when wide shoulders are still L7');
    const phoneShoulderL7 = makeProbe({
      low: true,
      drawnFn: () => 8,
      levelFn: (x, z) => (Math.abs(x) >= 40 && z <= -100 ? 7 : 8),
    });
    assert.equal(isArrivalTerrainReady(phoneShoulderL7, 0, 0, 0, false), true, 'phone LOW reveals without waiting for off-screen wide shoulders');

    // Sol P1 #2: timeout must NEVER reveal missing ground under car (open sea / floating car).
    const missingUnder = makeProbe({ drawnFn: () => null });
    assert.equal(isSafeFallbackGround(missingUnder, 0, 0, false), false, 'missing ground under car fails safe fallback');
    assert.equal(isSafeFallbackGround(allFine, 0, 0, true), false, 'awaitingGround fails safe fallback');
    assert.equal(isSafeFallbackGround(coarseUnder, 0, 0, false), false, 'coarse L4 under car fails safe fallback');
    const safeUnderCoarseFar = makeProbe({ drawnFn: (x, z) => (Math.hypot(x, z) < 10 ? 7 : 4) });
    assert.equal(isSafeFallbackGround(safeUnderCoarseFar, 0, 0, false), true, 'fine ground under car passes safe fallback after max wait');
    // Test CrossingCurtain directly with a minimal document stub: past CURTAIN_MAX_WAIT_MS with missing ground -> stays held & enters stalled recovery.
    const prevDoc = globalThis.document;
    const elements = new Map();
    const mkEl = (tag) => {
      const el = {
        tag, id: '', style: { cssText: '' }, textContent: '', type: '', children: [],
        setAttribute() {}, addEventListener() {},
        appendChild(ch) { this.children.push(ch); if (ch.id) elements.set(ch.id, ch); return ch; },
        append(...chs) { for (const ch of chs) this.appendChild(ch); },
        remove() { if (this.id) elements.delete(this.id); },
      };
      return el;
    };
    const fakeBody = mkEl('body');
    globalThis.document = {
      body: fakeBody,
      createElement: mkEl,
      getElementById: (id) => elements.get(id) ?? null,
    };
    try {
      const cc = new CrossingCurtain('porthood', 'Entering Port Hood', 'Highway 19', 1000);
      assert.equal(cc.readyToReveal(missingUnder, 0, 0, 0, false, 1000 + CURTAIN_MAX_WAIT_MS + 500), false, 'timeout with missing ground must NOT reveal');
      assert.equal(cc.stalled, true, 'timeout with missing ground enters visible recovery state');
      assert.ok(elements.get('crossingReloadButton'), 'recovery state mounts Reload button');
      assert.equal(cc.readyToReveal(safeUnderCoarseFar, 0, 0, 0, false, 1000 + CURTAIN_MAX_WAIT_MS + 600), true, 'once safe ground under car arrives after max wait, curtain reveals');
      cc.release();
      assert.equal(cc.active, false);
    } finally {
      globalThis.document = prevDoc;
    }
  }

  // 7. Crossing curtain storage round-trip, one-shot consume, area check, TTL expiry, and data:image/ guard.
  {
    const store = makeStorage(false);
    const now = 1_700_000_000_000;
    const jpeg = 'data:image/jpeg;base64,AAAA';
    saveCrossingFrame('porthood', 'Entering Port Hood', 'Highway 19', jpeg, store, now);
    const read1 = readCrossingFrame('porthood', store, now + 500);
    assert.ok(read1, 'valid frame reads back');
    assert.equal(read1.to, 'porthood');
    assert.equal(read1.img, jpeg);
    assert.equal(readCrossingFrame('porthood', store, now + 600), null, 'one-shot consume removes frame');

    // Wrong area rejected.
    saveCrossingFrame('porthood', 'Entering Port Hood', 'Highway 19', jpeg, store, now);
    assert.equal(readCrossingFrame('mabou', store, now + 500), null, 'wrong target area rejected');

    // Expired TTL rejected.
    saveCrossingFrame('porthood', 'Entering Port Hood', 'Highway 19', jpeg, store, now);
    assert.equal(readCrossingFrame('porthood', store, now + CROSSING_FRAME_TTL_MS + 1), null, 'expired frame rejected');

    // Unsafe non-data:image URL stripped.
    saveCrossingFrame('porthood', 'Entering Port Hood', 'Highway 19', 'https://evil.example/x.png', store, now);
    const safeRead = readCrossingFrame('porthood', store, now + 100);
    assert.ok(safeRead, 'record still parsed');
    assert.equal(safeRead.img, '', 'non-data:image/ URL stripped');

    // Blocked storage does not throw.
    const blocked = makeStorage(true);
    assert.doesNotThrow(() => saveCrossingFrame('porthood', 'T', 'S', jpeg, blocked, now));
    assert.equal(readCrossingFrame('porthood', blocked, now), null);
    assert.doesNotThrow(() => clearCrossingCurtain(blocked));
    assert.equal(CROSSING_FRAME_KEY, 'mmm.crossing.frame');
  }

  // 7b. Mail/Get Fired mode gating & slow-failure retry backoff in NeighbourTerrain.
  {
    const { NeighbourTerrain } = mod;
    const mabouH19 = crossingsForArea('mabou').find((c) => c.to === 'porthood' && c.road === 'Highway 19');
    assert.ok(mabouH19, 'Mabou -> Port Hood Highway 19 crossing exists');
    const fetched = [];
    let fakeNow = 1000;
    let resolveSlow = null;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (url) => {
      fetched.push(String(url));
      return new Promise((res) => { resolveSlow = () => res({ ok: false, text: async () => '' }); });
    };
    try {
      const fakeTerrain = {
        manifest: { origin: [591500, 5136100], size: 65536, village: [624271, 5103301], levels: {} },
        registerCrossingGates() {},
        registerNeighbourTiles() {},
      };
      const nt = new NeighbourTerrain(fakeTerrain, [mabouH19], { mailMode: true, now: () => fakeNow });
      // Car at Mabou Mail start (~119 m NE of gate), facing NE away from Port Hood (+x, -z)
      const startX = 616294 - 624271;
      const startZ = 5103301 - 5096574;
      nt.update(startX, startZ, 0.81, -0.58);
      assert.equal(fetched.length, 0, 'Mail/Fired mode facing away from border must not fetch neighbour manifest');
      // Turn camera to face SW toward Port Hood gate (-x, +z)
      nt.update(startX, startZ, -0.81, 0.58);
      assert.equal(fetched.length, 1, 'Mail/Fired mode facing toward border fetches neighbour manifest');
      assert.match(fetched[0], /areas\/porthood\/manifest\.json$/);
      // Simulate a 10 s slow timeout: backoff must be measured from failure time (11_000), not start time (1_000).
      fakeNow = 11_000;
      resolveSlow();
      await Promise.resolve();
      await Promise.resolve();
      fakeNow = 12_000;
      nt.update(startX, startZ, -0.81, 0.58);
      assert.equal(fetched.length, 1, 'must respect 3 s retry backoff after a 10 s slow failure');
      fakeNow = 14_100;
      nt.update(startX, startZ, -0.81, 0.58);
      assert.equal(fetched.length, 2, 'transient manifest failure retries once backoff elapses after failure time');
      resolveSlow?.();
    } finally {
      globalThis.fetch = origFetch;
    }
  }

  // 8. HTML boot-curtain script, page-state failure cleanup, terrain shared source resolver & main.ts wiring checks.
  {
    for (const htmlRel of ['web/index.html', 'artifact/page.html']) {
      const html = readSrc(htmlRel);
      assert.ok(html.includes('mmm.crossing.frame'), `${htmlRel} mounts inline crossing curtain`);
      assert.ok(html.includes('driveAt='), `${htmlRel} checks driveAt= before mounting boot curtain`);
      assert.ok(html.includes('data:image/'), `${htmlRel} checks data:image/ scheme before setting img.src`);
      assert.ok(html.includes("b.style.display='none'"), `${htmlRel} hides #boot while crossing curtain holds`);
      assert.ok(html.includes("pointer-events:auto"), `${htmlRel} blocks clicks behind frozen curtain`);
      assert.ok(html.includes("window.addEventListener('error'"), `${htmlRel} cleans up curtain on pre-boot startup failure`);
    }
    const pageStateTs = readSrc('web/src/page-state.ts');
    assert.ok(pageStateTs.includes("document.getElementById('crossingCurtain')?.remove()"), 'page-state.ts removes crossingCurtain on startup failure');
    assert.ok(pageStateTs.includes("boot.style.display = ''"), 'page-state.ts un-hides #boot on startup failure');

    const terrainTs = readSrc('web/src/terrain.ts');
    assert.ok(terrainTs.includes('private resolveTileSource('), 'terrain.ts shares resolveTileSource across all PNG readers');
    assert.ok((terrainTs.match(/this\.resolveTileSource\(/g) ?? []).length >= 4, 'terrain.ts uses resolveTileSource in preload, load, surveyHeightsAt and bareGroundRays');
    assert.ok(terrainTs.includes('const rank = under ? 0 :'), 'terrain.ts preserves car-rank-camera-only mutation anchor');
    assert.ok(terrainTs.includes('if (this.pending === 0) this.bursting = false;'), 'terrain.ts preserves burst-never-ends mutation anchor');

    const mainTs = readSrc('web/src/main.ts');
    assert.ok(mainTs.includes('if (crossingArrival && !params.has(\'at\') && params.has(\'driveAt\'))'), 'main.ts only preloads arrival tiles for real crossing arrivals');
    assert.ok(mainTs.includes('terrain.preloadArrivalTiles('), 'main.ts preloads arrival tiles before first frame');
    assert.ok(mainTs.includes('new NeighbourTerrain('), 'main.ts constructs NeighbourTerrain');
    assert.ok(mainTs.includes('  mailMode,\n'), 'main.ts passes mailMode (Mail + Get Fired) to NeighbourTerrain');
    assert.ok(mainTs.includes('!crossingCurtain?.active'), 'main.ts blocks pause while crossingCurtain is active');
    assert.ok(mainTs.includes('miniMap?.setNeighbourRoads('), 'main.ts passes neighbour roads to MiniMap');
    assert.ok(mainTs.includes('bigMap?.setNeighbourRoads('), 'main.ts passes neighbour roads to BigMap');
    assert.ok(mainTs.includes('new CrossingCurtain('), 'main.ts constructs CrossingCurtain on crossing arrival');
    assert.ok(mainTs.includes('captureCanvasSnapshot('), 'main.ts captures live driving frame for crossing curtain');
    const crossTs = readSrc('web/src/area-crossings.ts');
    assert.ok(crossTs.includes('saveCrossingFrame('), 'area-crossings.ts saves crossing frame before navigation');
    assert.ok(crossTs.includes('The road goes on into '), 'area-crossings.ts Mail prompt notes the road goes on');
  }
}

const baseMod = await bundleModules();
await verifySuite(baseMod);
console.log('PASS area-line-continuity (9 groups)');

if (process.argv.includes('--mutations')) {
  const nbrSrc = readFileSync(resolve(SRC, 'neighbour-terrain.ts'), 'utf8');
  const curtainSrc = readFileSync(resolve(SRC, 'crossing-curtain.ts'), 'utf8');
  const mapSrc = readFileSync(resolve(SRC, 'map-crossings.ts'), 'utf8');
  const indexHtml = readFileSync(resolve(ROOT, 'web/index.html'), 'utf8');
  const artifactHtml = readFileSync(resolve(ROOT, 'artifact/page.html'), 'utf8');
  const mainTs = readFileSync(resolve(SRC, 'main.ts'), 'utf8');
  const pageStateTs = readFileSync(resolve(SRC, 'page-state.ts'), 'utf8');

  const mutants = [
    {
      name: 'old-code-A: empty neighbour strip',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('return { entries: [...selected.values()], roots: [...rootMap.values()] };', 'return { entries: [], roots: [] };') },
    },
    {
      name: 'old-code-A: drop extraRoots on cross-origin south edge',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('return { entries: [...selected.values()], roots: [...rootMap.values()] };', 'return { entries: [...selected.values()], roots: [] };') },
    },
    {
      name: 'wrong cross-origin row offset sign',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('const offJ = (curManifest.origin[1] - nbrManifest.origin[1]) / tileSize;', 'const offJ = (nbrManifest.origin[1] - curManifest.origin[1]) / tileSize;') },
    },
    {
      name: 'overwrite local current-area tiles with neighbour tiles',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('if (curExists.has(key)) return { ci, cj };', '// mutant: overwrite local tiles') },
    },
    {
      name: 'drop boundary connector point in extractNeighbourMapRoads',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('if (outM || prevOut || nextOut) {', 'if (outM) {') },
    },
    {
      name: 'old-code-B: isArrivalTerrainReady skips road-ahead check',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace('if (drawn < want) return false;', 'if (false && drawn < want) return false;') },
    },
    {
      name: 'old-code-B: desktop ignores wide shoulder L7 check',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace('if (!terrain.low && terrain.levelAt) {', 'if (false && !terrain.low && terrain.levelAt) {') },
    },
    {
      name: 'accept stale crossing frame past TTL',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace('if (now - parsed.ts > CROSSING_FRAME_TTL_MS || parsed.ts > now + 5_000) return null;', 'if (false) return null;') },
    },
    {
      name: 'accept wrong-area crossing frame',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace('if (parsed.to !== expectedArea) return null;', 'if (false) return null;') },
    },
    {
      name: 'allow arbitrary https URL in crossing curtain img',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace("const img = typeof parsed.img === 'string' && parsed.img.startsWith('data:image/') ? parsed.img : '';", "const img = typeof parsed.img === 'string' ? parsed.img : '';") },
    },
    {
      name: 'drop inline boot curtain script from web/index.html',
      fileOverrides: { 'web/index.html': indexHtml.replaceAll('mmm.crossing.frame', 'mmm.disabled.frame') },
    },
    {
      name: 'drop inline boot curtain script from artifact/page.html',
      fileOverrides: { 'artifact/page.html': artifactHtml.replace("b.style.display='none'", "b.style.display='block'") },
    },
    {
      name: 'drop arrival tile preload from main.ts',
      fileOverrides: { 'web/src/main.ts': mainTs.replace('terrain.preloadArrivalTiles(', 'void (') },
    },
    {
      name: 'timeout reveals missing ground without safe fallback check',
      srcOverrides: { 'crossing-curtain.ts': curtainSrc.replace('if (isSafeFallbackGround(terrain, x, z, awaitingGround)) return true;', 'return true;') },
    },
    {
      name: 'page-state.ts leaves crossingCurtain mounted on startup failure',
      fileOverrides: { 'web/src/page-state.ts': pageStateTs.replace("document.getElementById('crossingCurtain')?.remove();", '// mutant: leave curtain') },
    },
    {
      name: 'neighbour-terrain.ts permanently disables retries after one failure',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace("|| (n.manifestStatus === 'failed' && n.manifestAttempts <= RETRY_DELAYS_MS.length && now >= n.manifestRetryAt)", '') },
    },
    {
      name: 'mailMode fetches neighbour even when facing away from border',
      srcOverrides: { 'neighbour-terrain.ts': nbrSrc.replace('let facingCrossing = !mailMode;', 'let facingCrossing = true;') },
    },
    {
      name: 'corrupt map area label with mail word',
      srcOverrides: { 'map-crossings.ts': mapSrc.replace("porthood: 'Port Hood',", "porthood: 'Port Hood Mail Route',") },
    },
  ];

  for (const m of mutants) {
    if (m.srcOverrides) {
      for (const [k, v] of Object.entries(m.srcOverrides)) {
        const orig = k === 'neighbour-terrain.ts' ? nbrSrc : k === 'crossing-curtain.ts' ? curtainSrc : mapSrc;
        assert.notEqual(v, orig, `mutant ${m.name} failed to alter ${k}`);
      }
    }
    if (m.fileOverrides) {
      for (const [k, v] of Object.entries(m.fileOverrides)) {
        const orig = readFileSync(resolve(ROOT, k), 'utf8');
        assert.notEqual(v, orig, `mutant ${m.name} failed to alter ${k}`);
      }
    }
    let killed = false;
    try {
      const mod = m.srcOverrides ? await bundleModules(m.srcOverrides) : baseMod;
      await verifySuite(mod, m.fileOverrides ?? {});
    } catch {
      killed = true;
    }
    assert.equal(killed, true, `mutant survived: ${m.name}`);
  }
  console.log(`PASS area-line-continuity --mutations (${mutants.length}/${mutants.length} killed)`);
}
