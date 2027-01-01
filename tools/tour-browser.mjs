/**
 * Browser verification for Self-Driving Tour Mode (?tour=lights).
 * Drives for 3 minutes (180 s) on real Mabou roads at night and asserts:
 *  - steady forward progress (distance covered, no permanent stall / stuck)
 *  - calm legal-looking speed
 *  - cinematic camera choreography (multiple shots)
 *  - zero HUD / prompts, no mail / Get Fired / traffic / AI / animal collisions
 *  - radio loaded with clear reception everywhere and tiny toast UI (main #radio hidden)
 *  - bounded GPU memory (geometries, textures, programs) and JS heap across the run
 *  - zero page/console errors and zero WebGL context loss
 * Also verifies live clock/weather default (?tour=lights with no date/time keys) and ?view=seat pin.
 * Set TOUR_SHOTS=1 to also save seat/chase day/dusk/night pictures into OUT.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const DRIVE_SECONDS = Math.max(20, Number(process.env.TOUR_SECONDS ?? '180'));
const TAKE_SHOTS = process.env.TOUR_SHOTS === '1';

async function openTab(query, width = 1280, height = 720) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: (DRIVE_SECONDS + 180) * 1000 });
  const errors = [];
  c.on?.('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception'));
  c.on?.('Runtime.consoleAPICalled', p => {
    if (p.type === 'error') errors.push((p.args ?? []).map(a => a.value ?? a.description).join(' '));
  });
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r.error ?? r.result.exceptionDetails));
    return r.result.result.value;
  };
  const shot = async filePath => {
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(filePath, Buffer.from(r.result.data, 'base64'));
  };
  const close = async () => { await c.send('Page.close').catch(() => {}); c.close?.(); };

  await c.send('Runtime.enable');
  await c.send('Page.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: new URL('/?' + new URLSearchParams(query), first).href });

  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("(document.documentElement.dataset.mmmReady === 'true' || (window.mmm?.tour?.stats?.elapsedSeconds ?? 0) >= 1.5) && !!window.mmm?.tour").catch(() => false);
  }
  assert.ok(ready, `${JSON.stringify(query)}: page failed to load and settle`);
  return { read, shot, errors, close, send: c.send };
}

// 1. Live clock & weather check (?tour=lights with no date/time or test keys)
{
  const p = await openTab({ tour: 'lights', exag: '1.5' });
  try {
    const state = await p.read(`({
      live: !!mmm.liveWeather?.live,
      gameMode: mmm.gameMode,
      traffic: mmm.ambientTraffic === null,
      ai: mmm.aiDriver === null,
      animals: mmm.animals === null,
      hasTour: !!mmm.tour,
    })`);
    assert.equal(state.live, true, 'plain ?tour=lights respects live clock and live weather (#1491)');
    assert.equal(state.gameMode, 'explore', 'tour runs in explore mode');
    assert.equal(state.traffic, true, 'tour disables ambient traffic');
    assert.equal(state.ai, true, 'tour disables AI driver');
    assert.equal(state.animals, true, 'tour disables road-blocking animals');
    assert.deepEqual(p.errors, [], 'live-clock tour has zero page errors');
  } finally {
    await p.close();
  }
}

// 2. Main 3-minute self-driving tour test (fixed winter night in Mabou)
const samples = [];
const shotsSeen = new Set();
const roadsSeen = new Set();
let maxSpeedKmh = 0;
let finalStats = null;
{
  const p = await openTab({
    tour: 'lights',
    playerDate: '2026-12-20',
    playerTime: '20:30',
    exag: '1.5',
    res: '1',
    shadows: '1',
  });
  try {
    // Wait briefly for async radio load if audio assets exist.
    await sleep(1500);
    const boot = await p.read(`(() => {
      const hiddenIds = ['hud', 'gear', 'pauseButton', 'shiftHud', 'mailButton', 'firedHud', 'miniMap', 'title', 'radio'];
      const visible = hiddenIds.filter(id => {
        const el = document.getElementById(id);
        return el && getComputedStyle(el).display !== 'none' && !el.hidden;
      });
      return {
        visibleHud: visible,
        radioLoaded: !!mmm.radio,
        reception: mmm.radio?.reception ?? null,
        stats: mmm.tour.stats,
      };
    })()`);
    assert.deepEqual(boot.visibleHud, [], `HUD/prompts/radio chip must be hidden in tour mode (visible: ${JSON.stringify(boot.visibleHud)})`);
    assert.equal(boot.stats.hasLoops, true, 'Mabou tour graph has forward-drivable loops');
    if (boot.radioLoaded) {
      assert.equal(boot.reception.signal, 1, 'tour radio has clear reception everywhere');
      assert.equal(boot.reception.band, 'clear', 'tour radio never drops to static');
      const saved = `(() => {
        const r = mmm.radio, file = r.currentSong, src = r.audio.src;
        const button = document.querySelector('#pauseScreen').hidden
          ? document.querySelector('#tourRadio .saveSong') : document.querySelector('#pauseScreen .saveSong');
        if (!file || !button || !button.offsetWidth || !button.offsetHeight) return false;
        button.click();
        return JSON.parse(localStorage.getItem('mmm.playlists'))?.inbox.join() === file && r.audio.src === src
          && document.querySelector('#pauseScreen .saveSong').textContent.includes('Saved');
      })()`;
      assert.ok(await p.read(saved), 'saving from the tour notice also updates Pause');
      await p.read("localStorage.removeItem('mmm.playlists')");
      for (let i = 0; i < 120 && await p.read("!!document.querySelector('#tourRadio.show')"); i++) await sleep(150);
      assert.ok(await p.read("!document.querySelector('#tourRadio.show')"), 'the notice has faded');
      for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, code: 'KeyP', key: 'p' });
      assert.ok(await p.read("!document.querySelector('#pauseScreen').hidden"), 'Pause is open');
      assert.ok(await p.read(saved), 'Pause alone saves the current song without retuning after the notice fades');
      await p.read("document.querySelector('#resumeGame').click()");
    }

    const startWall = Date.now();
    const intervalMs = 5000;
    const count = Math.ceil(DRIVE_SECONDS / 5);
    for (let i = 0; i < count; i++) {
      await sleep(intervalMs);
      const snap = await p.read(`(() => {
        const m = mmm;
        const r = m.renderer;
        const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / (1024 * 1024)) : null;
        return {
          t: Math.round(m.tour.stats.elapsedSeconds),
          dist: Math.round(m.tour.stats.distanceMetres),
          x: +m.vehicle.x.toFixed(1),
          z: +m.vehicle.z.toFixed(1),
          speedKmh: +(m.vehicle.speed * 3.6).toFixed(1),
          shot: m.tour.stats.cameraShot,
          road: m.tour.stats.roadName,
          recoveries: m.tour.stats.recoveries,
          turnarounds: m.tour.stats.turnarounds,
          roadDist: +(m.tour.stats.roadDist ?? 0).toFixed(2),
          roadHalfWidth: +(m.tour.stats.roadHalfWidth ?? 4).toFixed(2),
          geometries: r.info.memory.geometries,
          textures: r.info.memory.textures,
          programs: r.info.programs.length,
          contextLost: r.getContext().isContextLost(),
          heapMB: mem,
          fade: m.tour.stats.fadeAlpha,
        };
      })()`);
      assert.equal(snap.contextLost, false, `WebGL context lost at t=${snap.t}s`);
      assert.deepEqual(p.errors, [], `page errors at t=${snap.t}s`);
      samples.push(snap);
      shotsSeen.add(snap.shot);
      if (snap.road) roadsSeen.add(snap.road);
      if (snap.speedKmh > maxSpeedKmh) maxSpeedKmh = snap.speedKmh;
      if ((i + 1) % 6 === 0 || i === count - 1) {
        console.log(`[tour ${snap.t}s] dist=${snap.dist}m speed=${snap.speedKmh}km/h shot=${snap.shot} road=${snap.road ?? '-'} rec=${snap.recoveries} geo=${snap.geometries} tex=${snap.textures} heap=${snap.heapMB ?? 'n/a'}MB`);
      }
      if (Date.now() - startWall >= DRIVE_SECONDS * 1000) break;
    }

    if (TAKE_SHOTS) {
      await p.shot(`${out}/tour-night-lights.png`);
    }

    finalStats = await p.read('mmm.tour.stats');
    const minExpectedDist = Math.round((DRIVE_SECONDS / 180) * 900);
    assert.ok(finalStats.distanceMetres >= minExpectedDist, `covered ${finalStats.distanceMetres.toFixed(0)} m < expected ${minExpectedDist} m over ${DRIVE_SECONDS}s`);
    assert.equal(finalStats.recoveries, 0, `expected zero stuck recoveries in normal tour drive, got ${finalStats.recoveries} (last: ${finalStats.lastRecoveryReason})`);
    assert.ok(maxSpeedKmh <= 65, `calm speed limit exceeded: max ${maxSpeedKmh} km/h > 65 km/h`);

    // Verify lane keeping: every sample after warmup stays strictly on the road surface.
    for (const s of samples.slice(2)) {
      assert.ok(s.roadDist <= s.roadHalfWidth + 1.5, `car drifted off road at t=${s.t}s: roadDist=${s.roadDist}m > halfWidth=${s.roadHalfWidth}m + 1.5m`);
    }

    // Check every 30-second window (6 samples) after initial 10 s warmup shows continuous progress (no stall).
    for (let i = 8; i < samples.length; i++) {
      const gain = samples[i].dist - samples[i - 6].dist;
      assert.ok(gain >= 40, `stalled between t=${samples[i - 6].t}s and t=${samples[i].t}s (only +${gain} m)`);
    }

    // Camera choreography: over >= 60 s, must show chase plus at least one gentle alternate view.
    if (DRIVE_SECONDS >= 60) {
      assert.ok(shotsSeen.has('chase') && shotsSeen.size >= 2, `expected multiple camera shots, got ${JSON.stringify([...shotsSeen])}`);
    }

    // Memory / GPU stability: tour itself allocates zero Three.js meshes/geometries/textures;
    // terrain (SPARE_CAP=96) and trees (90 tiles) warm their bounded tile caches as the car travels.
    if (samples.length >= 12) {
      const mid = samples.slice(Math.floor(samples.length / 3), Math.floor((samples.length * 2) / 3));
      const end = samples.slice(Math.floor((samples.length * 2) / 3));
      const midMaxGeo = Math.max(...mid.map(s => s.geometries));
      const endMaxGeo = Math.max(...end.map(s => s.geometries));
      const midMaxTex = Math.max(...mid.map(s => s.textures));
      const endMaxTex = Math.max(...end.map(s => s.textures));
      const midMaxProg = Math.max(...mid.map(s => s.programs));
      const endMaxProg = Math.max(...end.map(s => s.programs));
      assert.ok(endMaxGeo <= 850 && endMaxGeo <= midMaxGeo + 300, `GPU geometries exceeded bounded tile-cache ceiling: mid=${midMaxGeo} end=${endMaxGeo}`);
      assert.ok(endMaxTex <= 850 && endMaxTex <= midMaxTex + 300, `GPU textures exceeded bounded tile-cache ceiling: mid=${midMaxTex} end=${endMaxTex}`);
      assert.ok(endMaxProg <= 75 && endMaxProg <= midMaxProg + 12, `GPU programs exceeded bounded ceiling: mid=${midMaxProg} end=${endMaxProg}`);
      const midHeaps = mid.map(s => s.heapMB).filter(v => v !== null);
      const endHeaps = end.map(s => s.heapMB).filter(v => v !== null);
      if (midHeaps.length && endHeaps.length) {
        const midHeap = Math.max(...midHeaps), endHeap = Math.max(...endHeaps);
        assert.ok(endHeap <= midHeap + 180, `JS heap grew unboundedly: mid=${midHeap}MB end=${endHeap}MB`);
      }
    }
  } finally {
    await p.close();
  }
}

// 3. Optional review pictures: seat and chase, day and dusk
if (TAKE_SHOTS) {
  const views = [
    ['tour-chase-day.png', { tour: 'lights', view: 'chase', hour: '14.5', exag: '1.5', res: '1', shadows: '1' }],
    ['tour-seat-day.png', { tour: 'lights', view: 'seat', hour: '14.5', exag: '1.5', res: '1', shadows: '1' }],
    ['tour-chase-dusk.png', { tour: 'lights', view: 'chase', playerDate: '2026-12-20', playerTime: '17:05', exag: '1.5', res: '1', shadows: '1' }],
    ['tour-seat-dusk.png', { tour: 'lights', view: 'seat', playerDate: '2026-12-20', playerTime: '17:05', exag: '1.5', res: '1', shadows: '1' }],
  ];
  for (const [file, q] of views) {
    const p = await openTab(q, 1400, 900);
    try {
      await sleep(7000);
      if (q.view === 'seat') {
        assert.equal(await p.read('mmm.tour.stats.cameraShot'), 'seat', `${file}: pinned seat view active`);
      }
      assert.deepEqual(p.errors, [], `${file}: zero errors`);
      await p.shot(`${out}/${file}`);
      console.log(`saved ${out}/${file}`);
    } finally {
      await p.close();
    }
  }
}

writeFileSync(`${out}/tour-browser-report.json`, JSON.stringify({
  driveSeconds: DRIVE_SECONDS,
  finalStats,
  maxSpeedKmh,
  shotsSeen: [...shotsSeen],
  roadsSeen: [...roadsSeen],
  samples,
}, null, 2));

console.log(`PASS tour browser (${DRIVE_SECONDS}s drive: ${Math.round(finalStats.distanceMetres)} m, max ${maxSpeedKmh} km/h, shots=${[...shotsSeen].join(',')}, recoveries=${finalStats.recoveries}, 0 errors)`);
