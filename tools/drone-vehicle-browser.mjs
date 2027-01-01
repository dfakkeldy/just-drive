#!/usr/bin/env node
// Standalone drone vehicle in Just Drive (web/src/drone.ts, drone-rules.ts, garage.ts, vehicle-choice.ts, main.ts).
// Checks:
//   - "Drone" choice in Just Drive title card and Settings (desktop and phone); absent in mail play (UI, URL, storage).
//   - Standalone flight: no 2 km range limit, 120 m ceiling, distant building roof floor (>3 km from start), R / ROAD
//     returns to the nearest road, no car mesh or car physics, Places and Big Map work, no forbidden words on Just Drive.
//   - 5 km straight-line flight at full top speed (60 m/s), asserting the ground under the drone stays loaded and drawn
//     at finest detail the entire way, with real-browser loading speed telemetry.
// Usage: RUN=drone-vehicle-browser.mjs VIEWS="drone|mode=explore&radio=0" tools/yard-shots.sh 1280 720
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cdp, cdpFetch, exitCheck, sleep } from './cdp.mjs';

const [outDir, first] = process.argv.slice(2);
const PORT = process.env.CDP_PORT ?? '9333';
const WORK_SHOTS = process.env.DRONE_WORK_SHOTS === '1';
const root = resolve(import.meta.dirname, '..');
const failures = [];
const check = (ok, label) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); if (!ok) failures.push(label); };

// Pick two real Mabou buildings >3 km from village (0, 0) to test the distant roof floor. The game draws the survey with
// the corrections in web/src/property-looks/mabou.json, matched by place (some survey heights caught a tower or a tree).
//   - the tallest building as drawn;
//   - the building whose survey height is corrected down the most: the drone must meet the drawn roof, not the survey's.
const terrainDir = resolve(root, 'data/baked/terrain');
const manifest = JSON.parse(readFileSync(resolve(terrainDir, 'manifest.json'), 'utf8'));
const buildings = JSON.parse(readFileSync(resolve(terrainDir, manifest.buildings.file), 'utf8')).buildings;
const looks = Object.values(JSON.parse(readFileSync(resolve(root, 'web/src/property-looks/mabou.json'), 'utf8')).overrides);
const [VE, VN] = manifest.village;
// On a slope the game raises a building's floor above the survey's ground (applyBuildingFoundations in web/src/buildings.ts):
// 8-byte rows of ID delta, floor rise and foundation depth, both in centimetres.
const rows = Buffer.from(JSON.parse(readFileSync(resolve(terrainDir, 'building-foundations.json'), 'utf8')).rows, 'base64'), rise = new Map();
for (let at = 0, id = 0; at < rows.length; at += 8) rise.set(id += rows.readUInt32LE(at), rows.readUInt16LE(at + 4) / 100);
const distant = buildings
  .map(b => {
    const look = looks.find(o => Math.hypot(o.at[0] - b.x, o.at[1] - b.y) < 1) ?? {};
    return { ...b, floor: b.ground + (rise.get(b.id) ?? 0), gone: !!look.gone, wx: b.x - VE, wz: VN - b.y, dist: Math.hypot(b.x - VE, VN - b.y),
      surveyed: Math.max(b.ridge, b.eave), h: Math.max(look.ridge ?? b.ridge, look.eave ?? b.eave) };
  })
  .filter(b => !b.gone && b.dist > 3200 && b.dist < 6500 && b.h >= 7 && b.length >= 10 && b.width >= 8);
const tallest = [...distant].sort((a, b) => b.h - a.h)[0];
const corrected = [...distant].sort((a, b) => (b.surveyed - b.h) - (a.surveyed - a.h))[0];
assert.ok(tallest && tallest.h > 10, 'expected a tall real Mabou building >3.2 km from village centre');
const hasCorrected = corrected.surveyed - corrected.h > 5 && corrected.id !== tallest.id;
check(hasCorrected, 'the land still has a distant building with a corrected height (if a new bake fixed the survey, pick another case)');

async function page(width, height, touch) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const { send } = await cdp(tab.webSocketDebuggerUrl, { deadline: 300000 });
  const read = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result?.result?.value;
  };
  const until = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await read(expr)) return true; await sleep(80); } return !!(await read(expr)); };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const codes = { Space: ' ', ArrowUp: '', ArrowDown: '', ArrowLeft: '', ArrowRight: '', ShiftLeft: '', Escape: 'Escape' };
  const vk = { Space: 32, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, ShiftLeft: 16, Escape: 27 };
  const key = async (code, down) => {
    const k = code in codes ? (code.startsWith('Arrow') || code === 'Escape' ? code : code === 'Space' ? ' ' : 'Shift') : code.slice(3).toLowerCase();
    await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: k, windowsVirtualKeyCode: vk[code] ?? k.toUpperCase().charCodeAt(0) });
  };
  const hold = async (code, ms) => { await key(code, true); await sleep(ms); await key(code, false); };
  const tap = (code) => hold(code, 40);
  const shot = async (name) => {
    const data = (await send('Page.captureScreenshot', { format: 'png' })).result.data;
    const file = `${outDir}/${name}.png`;
    writeFileSync(file, Buffer.from(data, 'base64'));
    return file;
  };
  const touchAt = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  const centre = async (id) => JSON.parse(await read(`JSON.stringify((r=>({x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}))(document.getElementById('${id}').getBoundingClientRect()))`));
  const open = async (extra, start = true) => {
    const url = new URL(first);
    if (extra.site === 'just') url.hostname = 'localhost';
    url.search = '';
    url.searchParams.set('hud', '1');
    url.searchParams.set('radio', '0');
    for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
    await send('Page.navigate', { url: url.href });
    await until(`typeof window.mmm === 'object'`, 240000);
    await read('window.addEventListener("error",e=>{(window.qaErrors??=[]).push(String(e.message))})');
    if (extra.title === '1') {
      assert.ok(await until(`!!document.getElementById('titleStart')`, 240000), 'title card');
      if (start) {
        await read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
        assert.ok(await until(`document.documentElement.dataset.mmmReady === 'true' || String(document.title).startsWith('settled')`, 300000), 'settled after start');
      }
    } else {
      assert.ok(await until(`document.documentElement.dataset.mmmReady === 'true' || String(document.title).startsWith('settled')`, 300000), 'settled');
    }
    await sleep(500);
  };
  const close = async () => { await cdpFetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`); };
  return { send, read, until, key, hold, tap, shot, touchAt, centre, open, close };
}

// Helper injected into page to inspect finest tile level and drawnFine status at (x, z).
const PROBE_EXPR = `(x, z) => {
  const t = mmm.terrain, m = t.manifest;
  if (!window.__finestExists) {
    window.__finestExists = new Set();
    window.__maxLevel = 0;
    for (const [lv, names] of Object.entries(m.levels)) {
      const l = +lv; if (l > window.__maxLevel) window.__maxLevel = l;
      for (const n of names) window.__finestExists.add(l + '/' + n);
    }
  }
  const e = x + m.village[0] - m.origin[0], s = z - (m.village[1] - m.origin[1]);
  let finest = -1, finestCoord = '';
  for (let l = window.__maxLevel; l >= 0; l--) {
    const size = m.size / (2 ** l), coord = Math.floor(e / size) + '_' + Math.floor(s / size);
    if (window.__finestExists.has(l + '/' + coord)) { finest = l; finestCoord = coord; break; }
  }
  const surface = t.surfaceAt(x, z);
  const level = t.levelAt(x, z);
  const drawnFine = finest === 8 ? t.drawnFine.has(finestCoord) : true;
  return { x, z, hasSurface: !!surface, ground: surface?.ground ?? null, level, finest, drawnFine,
    speed: Math.hypot(mmm.drone.state.vx, mmm.drone.state.vz), maxSpeed: mmm.drone.maxSpeed,
    loading: mmm.drone.loading, pending: t.pending, treesVisible: !!mmm.trees?.group.visible };
}`;

// ---- 1. Desktop Just Drive: vehicle choice, controls, distant roof, ceiling, R road, 5 km flight ----
{
  const p = await page(1280, 720, false);
  await p.open({ mode: 'explore', title: '1', q: 'high' }, false);
  const picker = await p.read(`({
    labels: [...document.querySelectorAll('#vehicleChoice button')].map(b => b.textContent),
    kinds: [...document.querySelectorAll('#vehicleChoice button')].map(b => b.dataset.vehicle),
    hasDrone: !!document.querySelector('#vehicleChoice [data-vehicle="drone"]'),
    room: !!document.querySelector('#titleCard .mpControl'),
  })`);
  check(JSON.stringify(picker.kinds) === JSON.stringify(['car', 'gt', 'ev', 'cab', 'sxs', 'bike', 'drone']) && JSON.stringify(picker.labels) === JSON.stringify(['Car', 'Racing car', 'Electric sports car', 'Self-driving cab', 'Side by side', 'Dirt bike', 'Drone']),
    'desktop Just Drive title card offers Car, Racing car, Electric sports car, Self-driving cab, Side by side, Dirt bike, Drone: ' + JSON.stringify(picker.labels));

  // Click Drone on the title card -> saves, reloads, opens in standalone drone mode.
  await p.read(`document.querySelector('#vehicleChoice [data-vehicle="drone"]').click()`);
  await p.until(`new URLSearchParams(location.search).get('vehicle') === 'drone'`, 30000);
  await p.until(`!!document.getElementById('titleStart') && typeof window.mmm === 'object'`, 240000);
  await sleep(600);
  const titleState = await p.read(`({
    vehicleId: mmm.vehicleId,
    stored: localStorage.getItem('mmm.vehicle'),
    pressed: document.querySelector('#vehicleChoice [data-vehicle="drone"]')?.getAttribute('aria-pressed'),
    startLabel: document.getElementById('titleStart')?.textContent,
    keysText: document.getElementById('titleControls')?.textContent ?? '',
    room: !!document.querySelector('#titleCard .mpControl'),
    active: mmm.drone.active,
    free: mmm.drone.free,
    carInScene: mmm.scene.children.includes(mmm.vehicle.car.root),
    engineSound: mmm.engineSound,
    noOverlap: (() => {
      const card = document.getElementById('titleCard');
      const rect = s => card.querySelector(s)?.getBoundingClientRect();
      const c = rect('#vehicleChoice'), dl = rect('dl'), st = rect('#titleStart');
      const clear = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
      return !!c && !!dl && !!st && clear(c, dl) && clear(dl, st) && clear(c, st);
    })(),
  })`);
  check(titleState.vehicleId === 'drone' && titleState.stored === 'drone' && titleState.pressed === 'true',
    'selecting Drone switches to standalone drone vehicle: ' + JSON.stringify({ vehicleId: titleState.vehicleId, stored: titleState.stored, pressed: titleState.pressed }));
  check(titleState.startLabel === 'Start flying' && titleState.keysText.includes('WASD') && titleState.keysText.includes('nearest road') && titleState.noOverlap,
    'title card shows drone controls and Start flying without overlap');
  check(picker.room && !titleState.room, 'the car title card offers a room, the standalone drone title card does not: ' + JSON.stringify({ car: picker.room, drone: titleState.room }));
  check(titleState.active && titleState.free && !titleState.carInScene && titleState.engineSound === null,
    'standalone drone starts active and free, with no car mesh or engine sound');

  // Start flying.
  await p.read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
  assert.ok(await p.until(`String(document.title).startsWith('settled')`, 300000), 'settled after starting drone');
  await sleep(500);

  // Verify HUD text & no car physics (driveVehicle never called during normal flight).
  // Wrap the player's own car physics step on the instance: main.ts calls vehicle.update directly, so wrapping an exposed
  // function would not catch it.
  await p.read(`(() => { const v = mmm.vehicle, orig = v.update.bind(v); window.__driveCalls = 0; v.update = (...a) => { window.__driveCalls++; return orig(...a); }; })()`);
  await p.hold('Space', 1000);
  await p.hold('KeyW', 1200);
  await sleep(600);
  const flightHud = await p.read(`({
    hud: document.getElementById('hud').textContent,
    hints: document.getElementById('droneHints')?.hidden ? '' : document.getElementById('droneHints')?.textContent ?? '',
    driveCalls: window.__driveCalls,
    settingsPressed: document.querySelector('#settingsVehicleChoice [data-vehicle="drone"]')?.getAttribute('aria-pressed'),
    miniMapVisible: document.getElementById('miniMap')?.getClientRects().length > 0,
  })`);
  check(flightHud.driveCalls === 0, 'no car physics ran during drone flight (driveCalls=' + flightHud.driveCalls + ')');
  check(/^DRONE · Height \d+ m · Speed \d+ m\/s/.test(flightHud.hud) && !flightHud.hud.includes('From the car') && flightHud.hints.includes('Nearest road') && flightHud.hints.includes('Places / map') && !flightHud.hints.includes('Land') && !flightHud.hints.includes('Fly back'),
    'standalone drone HUD shows height and speed with no car distance, and the key panel shows road/places/map: ' + flightHud.hud.replace(/\n/g, ' | ') + ' / ' + flightHud.hints);
  check(flightHud.settingsPressed === 'true' && flightHud.miniMapVisible, 'Settings highlights Drone and desktop minimap stays visible');

  // Capture desktop screenshot over Mabou village!
  await p.hold('ArrowDown', 350);
  await sleep(400);
  const desktopShot = await p.shot('01-drone-vehicle-desktop');
  if (WORK_SHOTS) {
    mkdirSync(resolve(root, 'data/work'), { recursive: true });
    copyFileSync(desktopShot, resolve(root, 'data/work/drone-vehicle-desktop.png'));
  }

  // F in standalone drone mode stays in drone mode.
  await p.tap('KeyF');
  await sleep(250);
  check(await p.read(`mmm.drone.active && mmm.drone.free`), 'F stays in standalone drone mode');

  // M opens Big Map, Esc closes; L opens Places, Esc closes.
  await p.tap('KeyM');
  await sleep(250);
  const mapOpen = await p.read(`!!mmm.bigMap?.busy`);
  await p.tap('Escape');
  await sleep(200);
  await p.tap('KeyL');
  await sleep(250);
  const placesOpen = await p.read(`!!mmm.places?.busy`);
  await p.tap('Escape');
  await sleep(200);
  check(mapOpen && placesOpen, `M opens Big Map (${mapOpen}) and L opens Places (${placesOpen})`);

  // 120 m ceiling check: start near 105 m above ground, hold Space, assert held <= 121 m.
  await p.read(`(() => { const g = mmm.terrain.heightAt(mmm.drone.state.x, mmm.drone.state.z) ?? 0; mmm.drone.state.y = g + 108; })()`);
  await p.hold('Space', 4500);
  await sleep(400);
  const ceilState = await p.read(`({ height: mmm.drone.height, hud: document.getElementById('hud').textContent })`);
  check(ceilState.height !== null && ceilState.height >= 117 && ceilState.height <= 121.5 && ceilState.hud.includes('at height limit'),
    `120 m ceiling enforced (${ceilState.height?.toFixed(1)} m)`);

  // Distant roof floor: move the drone over a real building >3.2 km from start, settle, descend with ShiftLeft, verify the
  // floor. The drawn walls and roof are measured too, so that the floor and the picture must both agree with the height.
  for (const [what, b] of [['tallest', tallest], ['corrected', corrected]].slice(0, hasCorrected ? 2 : 1)) {
    await p.read(`(() => { mmm.drone.place(${b.wx}, ${(b.floor * 1.5 + b.surveyed + 20).toFixed(2)}, ${b.wz}, 0); })()`);
    await p.until(`String(document.title).startsWith('settled')`, 60000);
    await sleep(400);
    // Hold down until the drone stops sinking (it rests on the floor), not for a fixed time: a busy machine descends slower.
    await p.key('ShiftLeft', true);
    for (let i = 0, last = Infinity, still = 0; i < 70 && still < 3; i++) {
      await sleep(300);
      const y = await p.read('mmm.drone.state.y');
      still = Math.abs(y - last) < 0.05 ? still + 1 : 0; last = y;
    }
    await p.key('ShiftLeft', false);
    await sleep(500);
    const roof = await p.read(`(() => {
      const mesh = mmm.buildings.mesh, pos = mesh.geometry.attributes.position, a = ${b.axisDeg} * Math.PI / 180;
      let drawn = -Infinity, foot = Infinity, low = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) + mesh.position.x - (${b.wx}), dz = pos.getZ(i) + mesh.position.z - (${b.wz});
        const u = dx * Math.sin(a) - dz * Math.cos(a), v = dx * Math.cos(a) + dz * Math.sin(a);
        if (Math.abs(u) <= ${b.length / 2} && Math.abs(v) <= ${b.width / 2}) { const y = pos.getY(i) + mesh.position.y; drawn = Math.max(drawn, y); foot = Math.min(foot, y); }
      }
      // The lowest drawn ground along the walls: the building must reach into it, also on a slope.
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
        const u = (i / 4 - 1) * ${b.length / 2}, v = (j / 4 - 1) * ${b.width / 2};
        low = Math.min(low, mmm.terrain.meshHeightAt(${b.wx} + u * Math.sin(a) + v * Math.cos(a), ${b.wz} - u * Math.cos(a) + v * Math.sin(a), true) ?? Infinity);
      }
      return { y: mmm.drone.state.y, drawn, foot, low, ground: mmm.terrain.surfaceAt(${b.wx}, ${b.wz})?.ground ?? null };
    })()`);
    const top = -0.2 + (b.floor - (-0.2)) * 1.5 + b.h, floor = top + 2;
    const label = `${(b.dist / 1000).toFixed(2)} km from village, roof +${b.h.toFixed(1)} m, survey +${b.surveyed.toFixed(1)} m`;
    check(roof.y >= floor - 1.6 && roof.y <= floor + 3 && roof.y > (roof.ground ?? 0) + 5,
      `distant roof floor, ${what} (${label}): y=${roof.y.toFixed(1)} within floor ${(floor - 1.6).toFixed(1)}..${(floor + 3).toFixed(1)}, ground=${roof.ground?.toFixed(1)}`);
    check(Math.abs(roof.drawn - top) < 1 && roof.y > roof.drawn + 0.4,
      `distant roof drawn, ${what}: top=${roof.drawn.toFixed(1)} for ${top.toFixed(1)}, the drone above it at ${roof.y.toFixed(1)}`);
    check(Number.isFinite(roof.low) && roof.foot <= roof.low,
      `distant building stands in the ground, ${what}: walls reach ${roof.foot.toFixed(1)}, lowest ground at the walls ${roof.low.toFixed(1)}`);
  }

  // R puts the drone back on the nearest road.
  await p.read(`(() => { const s = mmm.drone.state; const hit = mmm.roads.nearest(s.x, s.z, 500); if (hit) { s.x = hit.x + 90; s.z = hit.z + 90; s.vx = 10; } })()`);
  await sleep(150);
  await p.tap('KeyR');
  await sleep(300);
  const afterR = await p.read(`(() => { const s = mmm.drone.state, hit = mmm.roads.nearest(s.x, s.z, 20); return { dist: hit?.dist ?? 999, speed: Math.hypot(s.vx, s.vz), active: mmm.drone.active }; })()`);
  check(afterR.active && afterR.dist < 0.5 && afterR.speed < 0.2,
    `R puts drone back on nearest road (dist=${afterR.dist.toFixed(2)} m, speed=${afterR.speed.toFixed(2)} m/s)`);

  // 5 km straight-line flight at full top speed (60 m/s): start at (0, 2600), fly due north (yaw = 0 -> -z) to z <= -2500 (5.1 km).
  await p.read(`(() => { const g = mmm.terrain.heightAt(0, 2600) ?? 30; mmm.drone.place(0, g + 35, 2600, 0); mmm.drone.maxSpeed = 60; })()`);
  await p.until(`String(document.title).startsWith('settled')`, 60000);
  await sleep(500);
  const start5k = await p.read(`({ x: mmm.drone.state.x, z: mmm.drone.state.z, maxSpeed: mmm.drone.maxSpeed })`);
  const samples = [];
  const t0 = Date.now();
  await p.key('KeyW', true);
  let travelled = 0;
  const maxMs = 240000;
  while (travelled < 5050 && Date.now() - t0 < maxMs) {
    const sample = await p.read(`(${PROBE_EXPR})(mmm.drone.state.x, mmm.drone.state.z)`);
    travelled = Math.hypot(sample.x - start5k.x, sample.z - start5k.z);
    samples.push({ t: (Date.now() - t0) / 1000, travelled, ...sample });
    await sleep(120);
  }
  await p.key('KeyW', false);
  const elapsed = (Date.now() - t0) / 1000;
  const badSurface = samples.filter(s => !s.hasSurface);
  const badLevel = samples.filter(s => s.finest >= 0 && s.level < s.finest);
  const badDrawn = samples.filter(s => s.finest === 8 && !s.drawnFine);
  const speeds = samples.map(s => s.speed);
  const slowedCount = samples.filter(s => s.loading).length;
  const avgSpeed = travelled / Math.max(elapsed, 0.001);
  const peakSpeed = Math.max(...speeds);
  const minSpeedMid = Math.min(...speeds.slice(Math.min(10, speeds.length - 1)));
  console.log('5KM_DESKTOP', JSON.stringify({
    travelled: +travelled.toFixed(1), elapsed: +elapsed.toFixed(1), avgSpeed: +avgSpeed.toFixed(1),
    peakSpeed: +peakSpeed.toFixed(1), minSpeedMid: +minSpeedMid.toFixed(1),
    samples: samples.length, slowedCount, badSurface: badSurface.length, badLevel: badLevel.length, badDrawn: badDrawn.length,
    firstBadLevel: badLevel[0] ?? null, firstBadDrawn: badDrawn[0] ?? null,
  }));
  writeFileSync(`${outDir}/desktop-5km.json`, JSON.stringify({ travelled, elapsed, avgSpeed, peakSpeed, slowedCount, badSurface: badSurface.length, badLevel: badLevel.length, badDrawn: badDrawn.length, samples }, null, 2));
  check(travelled >= 5000, `desktop 5 km straight flight completed: ${travelled.toFixed(0)} m in ${elapsed.toFixed(1)} s (avg ${avgSpeed.toFixed(1)} m/s, peak ${peakSpeed.toFixed(1)} m/s, slowed ${slowedCount}/${samples.length})`);
  check(badSurface.length === 0 && badLevel.length === 0 && badDrawn.length === 0,
    `desktop 5 km ground stayed loaded and drawn at finest level the whole way (badSurface=${badSurface.length}, badLevel=${badLevel.length}, badDrawn=${badDrawn.length})`);
  check(samples.every(s => s.treesVisible), 'trees stayed loaded/visible along the 5 km desktop flight');

  // Throttled network proof (4G: 150 ms latency, 3 Mbps down) flying east 1.2 km into fresh tiles at 60 m/s:
  // the ground under the drone must stay loaded. The slowed count is printed; on the MacBook the cap has not had to act.
  await p.send('Network.enable');
  await p.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 375000, uploadThroughput: 150000 });
  await p.read(`(() => { const g = mmm.terrain.heightAt(0, -2500) ?? 30; mmm.drone.place(0, g + 35, -2500, -Math.PI / 2); mmm.drone.maxSpeed = 60; })()`);
  await sleep(600);
  const tStart = await p.read(`({ x: mmm.drone.state.x, z: mmm.drone.state.z })`);
  const tSamples = [];
  const tt0 = Date.now();
  await p.key('KeyW', true);
  let tDist = 0;
  while (tDist < 1200 && Date.now() - tt0 < 90000) {
    const sample = await p.read(`(${PROBE_EXPR})(mmm.drone.state.x, mmm.drone.state.z)`);
    tDist = Math.hypot(sample.x - tStart.x, sample.z - tStart.z);
    tSamples.push(sample);
    await sleep(120);
  }
  await p.key('KeyW', false);
  await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const tElapsed = (Date.now() - tt0) / 1000;
  const tBadSurface = tSamples.filter(s => !s.hasSurface).length;
  const tBadLevel = tSamples.filter(s => s.finest >= 0 && s.level < s.finest).length;
  const tBadDrawn = tSamples.filter(s => s.finest === 8 && !s.drawnFine).length;
  const tSlowed = tSamples.filter(s => s.loading).length;
  console.log('THROTTLED_DESKTOP', JSON.stringify({
    travelled: +tDist.toFixed(1), elapsed: +tElapsed.toFixed(1), avgSpeed: +(tDist / Math.max(tElapsed, 0.001)).toFixed(1),
    peakSpeed: +Math.max(...tSamples.map(s => s.speed)).toFixed(1),
    samples: tSamples.length, slowedCount: tSlowed, badSurface: tBadSurface, badLevel: tBadLevel, badDrawn: tBadDrawn,
  }));
  check(tDist >= 1150 && tBadSurface === 0 && tBadLevel === 0 && tBadDrawn === 0,
    `throttled 1.2 km flight stayed loaded the whole way (dist=${tDist.toFixed(0)} m, slowed=${tSlowed}/${tSamples.length}, badSurface=${tBadSurface}, badLevel=${tBadLevel}, badDrawn=${tBadDrawn})`);

  const errors = await p.read('window.qaErrors ?? []');
  check(errors.length === 0, 'desktop drone vehicle had zero page errors: ' + JSON.stringify(errors));
  await p.close();
}

// ---- 2. Mail play: Drone NEVER appears in UI and ?vehicle=drone / saved storage stays on car ----
{
  const p = await page(1280, 720, false);
  await p.open({ mode: 'mail', vehicle: 'drone', title: '1', q: 'low' }, false);
  const mailState = await p.read(`({
    vehicleId: mmm.vehicleId,
    active: mmm.drone.active,
    free: mmm.drone.free,
    picker: !!document.getElementById('vehicleChoice'),
    settingsPicker: !!document.getElementById('settingsVehicleChoice'),
    stops: mmm.shift.stops,
  })`);
  check(mailState.vehicleId === 'car' && !mailState.active && !mailState.free && !mailState.picker && !mailState.settingsPicker && mailState.stops > 0,
    'mail play rejects ?vehicle=drone and shows no Drone picker: ' + JSON.stringify(mailState));
  await p.read(`localStorage.setItem('mmm.vehicle', 'drone')`);
  await p.open({ mode: 'mail', title: '1', q: 'low' }, false);
  const savedMail = await p.read(`({ vehicleId: mmm.vehicleId, active: mmm.drone.active, free: mmm.drone.free })`);
  check(savedMail.vehicleId === 'car' && !savedMail.active && !savedMail.free,
    'mail play ignores saved mmm.vehicle=drone: ' + JSON.stringify(savedMail));
  // The control for the "no car physics" check: the same counter on the car does count while it drives.
  await p.read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
  assert.ok(await p.until(`String(document.title).startsWith('settled')`, 300000), 'mail play settled');
  await p.read(`(() => { const v = mmm.vehicle, orig = v.update.bind(v); window.__driveCalls = 0; v.update = (...a) => { window.__driveCalls++; return orig(...a); }; })()`);
  await sleep(1500);
  const carCalls = await p.read('window.__driveCalls');
  check(carCalls > 10, 'the car physics counter counts in mail play (control for the drone check): ' + carCalls);
  await p.close();
}

// ---- 2b. A drone link opened by a player whose saved ride is the dirt bike still flies the drone ----
{
  const p = await page(1280, 720, false);
  await p.open({ mode: 'explore', q: 'low' }, false);
  await p.read(`localStorage.setItem('mmm.vehicle', 'bike')`);
  await p.open({ mode: 'explore', vehicle: 'drone', title: '1', q: 'low' });
  const linked = await p.read(`({ vehicleId: mmm.vehicleId, active: mmm.drone.active, free: mmm.drone.free, errors: window.qaErrors ?? [] })`);
  check(linked.vehicleId === 'drone' && linked.active && linked.free && linked.errors.length === 0,
    'a drone link with a saved dirt bike starts the standalone drone without errors: ' + JSON.stringify(linked));
  await p.close();
}

// ---- 3. Phone Just Drive: 360-430 px portrait & landscape, sticks, touchcancel/lost-pointer, no ROAD, no overlap, 2+ km flight ----
for (const [w, h, name, fullFlight] of [[390, 844, 'portrait', true], [844, 390, 'landscape', false], [360, 740, 'portrait-360', false], [430, 932, 'portrait-430', false], [740, 360, 'landscape-360', false], [932, 430, 'landscape-430', false]]) {
  const p = await page(w, h, true);
  await p.open({ mode: 'explore', vehicle: 'drone', touch: '1', title: '1', q: 'low' }, false);
  if (fullFlight || name === 'landscape') {
    const titleCheck = await p.read(`({
      kinds: [...document.querySelectorAll('#vehicleChoice button')].map(b => b.dataset.vehicle),
      pressed: document.querySelector('#vehicleChoice [data-vehicle="drone"]')?.getAttribute('aria-pressed'),
      startLabel: document.getElementById('titleStart')?.textContent,
      scroll: document.getElementById('titleCard').scrollHeight - document.getElementById('titleCard').clientHeight,
    })`);
    check(JSON.stringify(titleCheck.kinds) === JSON.stringify(['car', 'gt', 'ev', 'cab', 'sxs', 'bike', 'drone']) && titleCheck.pressed === 'true' && titleCheck.startLabel === 'Start flying',
      `phone ${name}: title card shows Drone choice and Start flying`);
  }

  await p.read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
  assert.ok(await p.until(`String(document.title).startsWith('settled')`, 300000), `phone ${name}: settled`);
  await sleep(600);

  const uiCheck = await p.read(`(() => {
    const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');
    const required = ['droneLeft', 'droneRight', 'gear', 'pauseButton', 'placesButton', 'savePictureButton', 'hud', 'miniMap'];
    const allNodes = new Map();
    for (const id of [...required, 'droneReturn', 'bigMapButton', 'placeArrival']) {
      const el = document.getElementById(id);
      if (visible(el)) allNodes.set(id, el);
    }
    for (const btn of document.querySelectorAll('button')) {
      if (visible(btn) && !btn.closest('#settings,#pauseScreen,#placesPanel,#bigMap,#title,#miniMap')) {
        const key = btn.id || btn.textContent?.trim() || 'button';
        if (!allNodes.has(key)) allNodes.set(key, btn);
      }
    }
    for (const span of document.querySelectorAll('.droneStick span')) {
      if (visible(span)) allNodes.set(span.parentElement.id + ':label', span);
    }
    const rects = [...allNodes.entries()].map(([id, el]) => {
      const r = el.getBoundingClientRect();
      return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }];
    });
    const faults = [];
    for (const id of required) if (!allNodes.has(id)) faults.push(id + ' hidden');
    for (const [id, r] of rects) {
      if (r.l < -0.5 || r.t < -0.5 || r.r > innerWidth + 0.5 || r.b > innerHeight + 0.5) faults.push(id + ' offscreen');
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const [a, ra] = rects[i], [b, rb] = rects[j];
      if (ra.l < rb.r - 1 && ra.r > rb.l + 1 && ra.t < rb.b - 1 && ra.b > rb.t + 1) faults.push(a + '/' + b);
    }
    for (const id of ['gear', 'pauseButton', 'placesButton', 'savePictureButton']) {
      const el = document.getElementById(id);
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!(at === el || el.contains(at))) faults.push(id + ' covered');
    }
    return {
      faults,
      hasReturn: visible(document.getElementById('droneReturn')),
      hasArrival: visible(document.getElementById('placeArrival')),
      hasBigMap: visible(document.getElementById('bigMapButton')),
      hasDroneBtn: !!document.getElementById('droneButton'),
      hasDrivingHelp: !!document.getElementById('drivingHelp'),
      tcOn: document.body.classList.contains('tcOn'),
      hud: document.getElementById('hud')?.textContent,
    };
  })()`);
  check(uiCheck.faults.length === 0 && !uiCheck.hasReturn && !uiCheck.hasArrival && !uiCheck.hasBigMap && !uiCheck.hasDroneBtn && !uiCheck.hasDrivingHelp && !uiCheck.tcOn,
    `phone ${name}: sticks, PLACES, Save picture, Pause, gear, map and HUD clear with no ROAD button, no arrival card and no overlaps (${JSON.stringify(uiCheck.faults)})`);
  check(/^DRONE · Height \d+ m\nSpeed \d+ m\/s/.test(uiCheck.hud) && !uiCheck.hud.includes('From the car'), `phone ${name}: standalone phone HUD has no car distance (${JSON.stringify(uiCheck.hud)})`);

  if (fullFlight || name === 'landscape') {
    // Stuck-stick regression: touchStart -> touchMove -> touchCancel on left stick must zero input and centre the knob.
    const left = await p.centre('droneLeft');
    await p.touchAt('touchStart', [left]);
    await p.touchAt('touchMove', [{ x: left.x - left.w * 0.4, y: left.y - left.h * 0.4 }]);
    await sleep(200);
    const heldStick = await p.read(`({ held: document.getElementById('droneLeft').classList.contains('held'), transform: document.querySelector('#droneLeft b').style.transform })`);
    check(heldStick.held && !!heldStick.transform, `phone ${name}: left stick deflects while held (${heldStick.transform})`);
    await p.touchAt('touchCancel', []);
    const immediateCancel = await p.read(`({ held: document.getElementById('droneLeft').classList.contains('held'), transform: document.querySelector('#droneLeft b').style.transform })`);
    await sleep(1600);
    const afterCancel = await p.read(`({ held: document.getElementById('droneLeft').classList.contains('held'), transform: document.querySelector('#droneLeft b').style.transform, vy: mmm.drone.state.vy, yawRate: mmm.drone.state.yawRate })`);
    check(!immediateCancel.held && immediateCancel.transform === '' && !afterCancel.held && afterCancel.transform === '' && Math.abs(afterCancel.vy) < 0.15 && Math.abs(afterCancel.yawRate) < 0.05,
      `phone ${name}: touchcancel resets left stick knob immediately and stops climb/turn (${JSON.stringify({ immediateCancel, afterCancel })})`);

    // Lost-pointer case: pointerdown + pointermove then lostpointercapture (without pointerup/pointercancel) resets knob and input.
    const lostPtr = await p.read(`(() => {
      const el = document.getElementById('droneLeft'), knob = el.querySelector('b'), r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, pointerType: 'touch', clientX: r.left + 10, clientY: r.top + 10, bubbles: true, cancelable: true }));
      el.dispatchEvent(new PointerEvent('pointermove', { pointerId: 91, pointerType: 'touch', clientX: r.left + 6, clientY: r.top + 6, bubbles: true, cancelable: true }));
      const moved = knob.style.transform;
      el.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 91, pointerType: 'touch', bubbles: true }));
      return { moved, afterTransform: knob.style.transform, held: el.classList.contains('held') };
    })()`);
    check(!!lostPtr.moved && lostPtr.afterTransform === '' && !lostPtr.held,
      `phone ${name}: lostpointercapture resets left stick knob and held state (${JSON.stringify(lostPtr)})`);

    // Touch right stick forward, verify flight, take portrait screenshot, use Settings -> Back to nearest road.
    const right = await p.centre('droneRight');
    const before = await p.read(`({ x: mmm.drone.state.x, z: mmm.drone.state.z })`);
    await p.touchAt('touchStart', [right]);
    for (let t = 0; t < 2000; t += 100) { await p.touchAt('touchMove', [{ x: right.x, y: right.y - right.h * 0.4 }]); await sleep(100); }
    await p.touchAt('touchEnd', []);
    await sleep(400);
    const moved = await p.read(`Math.hypot(mmm.drone.state.x - (${before.x}), mmm.drone.state.z - (${before.z}))`);
    check(moved > 10, `phone ${name}: right stick flies forward (${moved.toFixed(1)} m)`);

    if (fullFlight) {
      const phoneShot = await p.shot('02-drone-vehicle-phone-portrait');
      if (WORK_SHOTS) {
        mkdirSync(resolve(root, 'data/work'), { recursive: true });
        copyFileSync(phoneShot, resolve(root, 'data/work/drone-vehicle-phone.png'));
      }
      // Phone 2.5 km fast flight at full speed (60 m/s) to measure LOW-detail phone loading!
      await p.read(`(() => { const g = mmm.terrain.heightAt(0, 2000) ?? 30; mmm.drone.place(0, g + 35, 2000, 0); mmm.drone.maxSpeed = 60; })()`);
      await p.until(`String(document.title).startsWith('settled')`, 60000);
      await sleep(400);
      const pStart = await p.read(`({ x: mmm.drone.state.x, z: mmm.drone.state.z })`);
      const pSamples = [];
      const pt0 = Date.now();
      await p.touchAt('touchStart', [right]);
      let pDist = 0;
      while (pDist < 2550 && Date.now() - pt0 < 180000) {
        await p.touchAt('touchMove', [{ x: right.x, y: right.y - right.h * 0.42 }]);
        const sample = await p.read(`(${PROBE_EXPR})(mmm.drone.state.x, mmm.drone.state.z)`);
        pDist = Math.hypot(sample.x - pStart.x, sample.z - pStart.z);
        pSamples.push({ t: (Date.now() - pt0) / 1000, pDist, ...sample });
        await sleep(120);
      }
      await p.touchAt('touchEnd', []);
      const pElapsed = (Date.now() - pt0) / 1000;
      const pBadSurface = pSamples.filter(s => !s.hasSurface).length;
      const pBadLevel = pSamples.filter(s => s.finest >= 0 && s.level < s.finest).length;
      const pBadDrawn = pSamples.filter(s => s.finest === 8 && !s.drawnFine).length;
      const pSlowed = pSamples.filter(s => s.loading).length;
      console.log('2.5KM_PHONE', JSON.stringify({
        travelled: +pDist.toFixed(1), elapsed: +pElapsed.toFixed(1), avgSpeed: +(pDist / Math.max(pElapsed, 0.001)).toFixed(1),
        peakSpeed: +Math.max(...pSamples.map(s => s.speed)).toFixed(1),
        samples: pSamples.length, slowedCount: pSlowed, badSurface: pBadSurface, badLevel: pBadLevel, badDrawn: pBadDrawn,
      }));
      check(pDist >= 2500 && pBadSurface === 0 && pBadLevel === 0 && pBadDrawn === 0,
        `phone portrait 2.5 km full-speed flight stayed loaded (dist=${pDist.toFixed(0)} m, badSurface=${pBadSurface}, badLevel=${pBadLevel}, badDrawn=${pBadDrawn})`);
    }

    // Settings -> Back to nearest road via real touch (open gear, scroll button into view, verify hit-test, tap).
    await p.read(`(() => { const s = mmm.drone.state; const hit = mmm.roads.nearest(s.x, s.z, 500); if (hit) { s.x = hit.x + 80; s.z = hit.z + 80; } })()`);
    const gearBtn = await p.centre('gear');
    await p.touchAt('touchStart', [gearBtn]); await p.touchAt('touchEnd', []);
    assert.ok(await p.until(`document.getElementById('settings').classList.contains('open')`, 5000), `phone ${name}: touch opens Settings`);
    await p.read(`document.getElementById('droneNearestRoad').scrollIntoView({ block: 'center' })`);
    await sleep(100);
    const roadTouch = await p.read(`(() => {
      const btn = document.getElementById('droneNearestRoad'), r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2, at = document.elementFromPoint(x, y);
      return { x, y, hittable: at === btn || btn.contains(at) };
    })()`);
    check(roadTouch.hittable, `phone ${name}: Settings nearest-road button is reachable and tappable`);
    await p.touchAt('touchStart', [{ x: roadTouch.x, y: roadTouch.y }]); await p.touchAt('touchEnd', []);
    await sleep(300);
    const roadState = await p.read(`({ open: document.getElementById('settings').classList.contains('open'), dist: mmm.roads.nearest(mmm.drone.state.x, mmm.drone.state.z, 20)?.dist ?? 999 })`);
    check(!roadState.open && roadState.dist < 0.5, `phone ${name}: tapping Settings nearest-road closes Settings and returns drone to nearest road (${JSON.stringify(roadState)})`);

    // Big Map stays reachable through PLACES on phones even with direct MAP button hidden.
    const placesBtn = await p.centre('placesButton');
    await p.touchAt('touchStart', [placesBtn]); await p.touchAt('touchEnd', []);
    assert.ok(await p.until(`!!mmm.places?.busy`, 5000), `phone ${name}: touch opens PLACES`);
    const placesMapBtn = await p.centre('placesMap');
    await p.touchAt('touchStart', [placesMapBtn]); await p.touchAt('touchEnd', []);
    assert.ok(await p.until(`!!mmm.bigMap?.busy`, 5000), `phone ${name}: PLACES opens Big Map`);
    const mapCloseBtn = await p.centre('mapClose');
    await p.touchAt('touchStart', [mapCloseBtn]); await p.touchAt('touchEnd', []);
    assert.ok(await p.until(`!mmm.bigMap?.busy`, 5000), `phone ${name}: touch closes Big Map`);
  }

  const errors = await p.read('window.qaErrors ?? []');
  check(errors.length === 0, `phone ${name}: zero page errors ` + JSON.stringify(errors));
  await p.close();
}

// ---- 4. Port Hood phone standalone drone: active arrival card hidden under sticks + 420/421 short-landscape safe-area boundary ----
{
  const p = await page(390, 844, true);
  await p.open({ area: 'porthood', mode: 'explore', vehicle: 'drone', touch: '1', title: '1', q: 'low' });
  const phState = await p.read(`(() => {
    const arr = document.getElementById('placeArrival');
    return {
      arrivalDomActive: !!arr && !arr.hidden && (arr.textContent ?? '').includes('Port Hood village'),
      arrivalDisplay: arr ? getComputedStyle(arr).display : '',
      arrivalRects: arr ? arr.getClientRects().length : 0,
      hasReturn: !!document.getElementById('droneReturn'),
    };
  })()`);
  check(phState.arrivalDomActive && phState.arrivalDisplay === 'none' && phState.arrivalRects === 0 && !phState.hasReturn,
    `Port Hood phone portrait: active Port Hood village arrival card is hidden while sticks show, no ROAD button (${JSON.stringify(phState)})`);

  // Check both sides of the 420/421 px short-landscape boundary, shorter height (250 px), side safe insets, and a fixed-viewport left->right safe-area swap.
  let prevW = 390, prevH = 844;
  for (const [sw, sh, left, right, bottom] of [[390, 250, 0, 0, 21], [390, 280, 0, 0, 21], [420, 280, 0, 0, 21], [421, 280, 0, 0, 21], [421, 280, 47, 47, 21], [421, 320, 47, 0, 0], [421, 320, 0, 47, 0]]) {
    if (sw !== prevW || sh !== prevH) {
      await p.send('Emulation.setDeviceMetricsOverride', { width: sw, height: sh, deviceScaleFactor: 1, mobile: true });
      prevW = sw; prevH = sh;
    }
    const inset = await p.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right, bottom, left } });
    if (inset.error) await p.read(`Object.entries({'--test-safe-left':'${left}px','--test-safe-right':'${right}px','--test-safe-bottom':'${bottom}px'}).forEach(([k,v])=>document.documentElement.style.setProperty(k,v))`);
    await sleep(200);
    const shortCheck = await p.read(`(() => {
      const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');
      const nodes = new Map();
      for (const id of ['hud', 'miniMap', 'gear', 'pauseButton', 'placesButton', 'savePictureButton', 'droneLeft', 'droneRight', 'droneReturn', 'bigMapButton', 'placeArrival']) {
        const el = document.getElementById(id);
        if (visible(el)) nodes.set(id, el);
      }
      for (const span of document.querySelectorAll('.droneStick span')) if (visible(span)) nodes.set(span.parentElement.id + ':label', span);
      const rects = [...nodes.entries()].map(([id, el]) => {
        const r = el.getBoundingClientRect();
        return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom }];
      });
      const faults = [];
      for (const id of ['gear', 'pauseButton', 'placesButton', 'savePictureButton', 'droneLeft', 'droneRight']) if (!nodes.has(id)) faults.push(id + ' hidden');
      for (const [id, r] of rects) {
        if (r.l < ${left} - 0.5 || r.t < -0.5 || r.r > innerWidth - ${right} + 0.5 || r.b > innerHeight - ${bottom} + 0.5) faults.push(id + ' outside safe viewport');
      }
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const [a, ra] = rects[i], [b, rb] = rects[j];
        if (ra.l < rb.r - 1 && ra.r > rb.l + 1 && ra.t < rb.b - 1 && ra.b > rb.t + 1) faults.push(a + '/' + b);
      }
      for (const id of ['gear', 'pauseButton', 'placesButton', 'savePictureButton']) {
        const el = document.getElementById(id);
        if (!visible(el)) continue;
        const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!(at === el || el.contains(at))) faults.push(id + ' covered');
      }
      return faults;
    })()`);
    check(shortCheck.length === 0, `Port Hood standalone ${sw}x${sh} safe(${left},${right},${bottom}): all buttons and sticks clear (${JSON.stringify(shortCheck)})`);
  }
  const errors = await p.read('window.qaErrors ?? []');
  check(errors.length === 0, 'Port Hood standalone phone checks had zero page errors: ' + JSON.stringify(errors));
  await p.close();
}

// ---- 5. Standalone drone radio: desktop 1280x720, Christmas season, phone portrait 390x844 & landscape 844x390 + cramped safe areas ----
if (!existsSync(resolve(root, 'data/audio/out/radio.json')) || !existsSync(resolve(root, 'data/audio/out/radio-just.json'))) {
  console.log('SKIP Section 5: data/audio/out/radio*.json not built');
} else {
  const radioShotsDir = process.env.DRONE_RADIO_SHOTS || '';
  const saveRadioShot = async (p, name) => {
    const file = await p.shot(name);
    if (radioShotsDir) {
      mkdirSync(radioShotsDir, { recursive: true });
      copyFileSync(file, resolve(radioShotsDir, `${name}.png`));
    }
  };
  // 5a. Desktop Just Drive standalone drone with radio ON (and real playback, T tuning, pause, Settings, all stations clear).
  {
    const p = await page(1280, 720, false);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.removeItem('mmm.radio.just');` });
    await p.open({ site: 'just', vehicle: 'drone', title: '1', radio: '1', q: 'high' }, false);
    assert.ok(await p.until(`!!window.mmm?.radio && document.querySelector('#titleControls')?.textContent?.includes('Next radio station')`, 30000),
      'desktop Just Drive standalone drone title loads radio and shows T control via title.setRadio');
    const titleRadio = await p.read(`({
      storageKey: mmm.radio.storageKey,
      stations: mmm.radio.stations.length,
      chipHiddenBeforeStart: document.getElementById('radio')?.hidden,
      pausedBeforeStart: mmm.radio.audio.paused,
      titleHasT: [...document.querySelectorAll('#titleControls kbd')].some(e => e.textContent === 'T'),
    })`);
    check(titleRadio.storageKey === 'mmm.radio.just' && titleRadio.stations >= 2 && titleRadio.chipHiddenBeforeStart === true && titleRadio.pausedBeforeStart === true && titleRadio.titleHasT,
      'desktop standalone drone uses Just Drive radio, stays silent/hidden behind title card, and lists T in controls: ' + JSON.stringify(titleRadio));

    await p.read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
    assert.ok(await p.until(`document.documentElement.dataset.mmmReady === 'true'`, 300000), 'desktop drone radio settled');
    await p.until(`!document.getElementById('radio')?.hidden`, 10000);
    await sleep(400);

    // Tune with T and confirm real audio playback advances.
    const dialBefore = await p.read(`mmm.radio.tunedDial`);
    await p.tap('KeyT');
    assert.ok(await p.until(`mmm.radio.tunedDial !== ${JSON.stringify(dialBefore)}`, 5000), 'T moves the dial in standalone drone mode');
    assert.ok(await p.until(`mmm.radio.audio.readyState >= 3 && !mmm.radio.audio.paused && mmm.radio.audio.currentTime > 0 && document.getElementById('radio').classList.contains('live')`, 25000),
      'standalone drone radio plays real audio from memory and turns live');
    const t0 = await p.read('mmm.radio.audio.currentTime');
    await sleep(1600);
    const t1 = await p.read('mmm.radio.audio.currentTime');
    check(t1 > t0 + 0.4, `standalone drone radio audio advances (${t0.toFixed(2)} -> ${t1.toFixed(2)})`);

    const desktopLayout = await p.read(`(() => {
      const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
      const ids = ['radio', 'hud', 'miniMap', 'droneHints', 'gear', 'pauseButton', 'placesButton', 'bigMapButton'];
      const rects = ids.map(id => [id, document.getElementById(id)]).filter(([, el]) => visible(el)).map(([id, el]) => {
        const r = el.getBoundingClientRect();
        return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }];
      });
      const radioEntry = rects.find(([id]) => id === 'radio');
      const faults = [];
      if (!radioEntry) faults.push('radio hidden');
      else {
        const rr = radioEntry[1];
        if (rr.l < -0.5 || rr.t < -0.5 || rr.r > innerWidth + 0.5 || rr.b > innerHeight + 0.5) faults.push('radio offscreen');
        for (const [id, r] of rects) {
          if (id === 'radio') continue;
          if (rr.l < r.r - 1 && rr.r > r.l + 1 && rr.t < r.b - 1 && rr.b > r.t + 1) faults.push('radio/' + id);
        }
      }
      return {
        faults,
        hintsHasT: (document.getElementById('droneHints')?.textContent ?? '').includes('Radio'),
        hasVolume: !!document.querySelector('#radioVolume input'),
        hasChristmas: !!document.getElementById('christmasSet'),
        radioText: document.getElementById('radio')?.textContent ?? '',
      };
    })()`);
    check(desktopLayout.faults.length === 0 && desktopLayout.hintsHasT && desktopLayout.hasVolume && desktopLayout.hasChristmas,
      `desktop 1280x720 standalone drone radio clears HUD/map/hints/buttons and wires hints/Settings (${JSON.stringify(desktopLayout)})`);
    await saveRadioShot(p, 'drone-radio-desktop');

    // Pause screen shows the tuned station and T is ignored while paused.
    const dialAtPause = await p.read('mmm.radio.tunedDial');
    await p.read(`document.getElementById('pauseButton').click();document.querySelector('#pauseKeys summary').click()`);
    await sleep(150);
    await p.tap('KeyT');
    await sleep(150);
    const pauseInfo = await p.read(`({
      pauseRadio: document.getElementById('pauseRadio')?.textContent ?? '',
      pauseKeys: document.querySelector('#pauseKeys dl')?.textContent ?? '',
      dialAfterT: mmm.radio.tunedDial,
    })`);
    check(pauseInfo.pauseRadio.startsWith('On the radio: ') && pauseInfo.pauseKeys.includes('TRadio') && pauseInfo.dialAfterT === dialAtPause,
      'desktop pause screen shows tuned station, lists T Radio, and ignores T while paused: ' + JSON.stringify(pauseInfo));
    await p.read(`document.getElementById('resumeGame').click()`);
    await sleep(150);

    // Places and Big Map hide the radio chip while open and restore it on close.
    await p.tap('KeyL');
    await sleep(200);
    const hiddenInPlaces = await p.read(`!!mmm.places?.busy && document.getElementById('radio')?.hidden === true`);
    await p.tap('Escape');
    await sleep(200);
    const shownAfterPlaces = await p.read(`!mmm.places?.busy && document.getElementById('radio')?.hidden === false`);
    check(hiddenInPlaces && shownAfterPlaces, `Places hides radio card (${hiddenInPlaces}) and restores it on close (${shownAfterPlaces})`);

    // Full dial walk from OFF: every station reachable (explore mode has no reception), then OFF (silent).
    const total = await p.read('mmm.radio.stations.length');
    for (let i = 0; i < total + 2 && !(await p.read(`document.getElementById('radio').classList.contains('off')`)); i++) {
      await p.tap('KeyT');
      await sleep(140);
    }
    const seen = new Set();
    let turnedOff = false;
    for (let i = 0; i < total + 2; i++) {
      await p.tap('KeyT');
      await sleep(160);
      const st = await p.read(`({ dial: mmm.radio.tunedDial, off: document.getElementById('radio').classList.contains('off'), paused: mmm.radio.audio.paused })`);
      if (st.off) { turnedOff = st.paused === true; break; }
      if (st.dial) seen.add(st.dial);
    }
    check(turnedOff && seen.size === total, `desktop standalone drone reaches all ${total} stations then OFF/silent (seen=${seen.size}, off=${turnedOff})`);

    // Christmas season on Just Drive (?site=just&christmas=1): 105.3 POSTMARK NORTH is present on standalone drone dial.
    await p.open({ site: 'just', vehicle: 'drone', radio: '1', christmas: '1', q: 'low' });
    await p.until(`!!window.mmm?.radio`, 15000);
    const hasXmas = await p.read(`mmm.radio.storageKey === 'mmm.radio.just' && mmm.radio.stations.some(s => s.dial === '105.3' && s.name === 'POSTMARK NORTH')`);
    check(hasXmas, 'Just Drive standalone drone follows Christmas radio season rules (105.3 POSTMARK NORTH with ?christmas=1)');

    // Car-launched drone with radio loaded stays unchanged: radio chip hides in flight, T does not tune, chip returns on land.
    await p.open({ site: 'just', vehicle: 'car', radio: '1', q: 'low' });
    await p.until(`!!window.mmm?.radio && !document.getElementById('radio')?.hidden`, 15000);
    const carDial = await p.read('mmm.radio.tunedDial');
    await p.tap('KeyF');
    await p.until('mmm.drone.active && !mmm.drone.free', 5000);
    await sleep(200);
    await p.tap('KeyT');
    await sleep(150);
    const carDroneRadio = await p.read(`({ hidden: document.getElementById('radio')?.hidden, dial: mmm.radio.tunedDial })`);
    await p.tap('KeyF');
    await p.until('!mmm.drone.active', 5000);
    await sleep(200);
    const carRadioBack = await p.read(`document.getElementById('radio')?.hidden === false`);
    check(carDroneRadio.hidden === true && carDroneRadio.dial === carDial && carRadioBack,
      'car-launched drone hides radio chip, ignores T, and restores chip on landing: ' + JSON.stringify({ carDial, carDroneRadio, carRadioBack }));

    const errors = await p.read('window.qaErrors ?? []');
    check(errors.length === 0, 'desktop standalone drone radio had zero page errors: ' + JSON.stringify(errors));
    await p.close();
  }

  // 5b. Phone standalone drone with radio ON: 390x844 portrait, 844x390 landscape, tap to tune, Settings hides chip, and cramped safe-area matrix.
  for (const [w, h, name] of [[390, 844, 'phone-portrait'], [844, 390, 'phone-landscape']]) {
    const p = await page(w, h, true);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.removeItem('mmm.radio.just');` });
    await p.open({ site: 'just', vehicle: 'drone', touch: '1', title: '1', radio: '1', q: 'low' }, false);
    assert.ok(await p.until(`!!window.mmm?.radio && document.querySelector('#titleControls')?.textContent?.includes('RADIO')`, 30000),
      `${name}: standalone drone title loads radio and shows RADIO control`);
    await p.read(`document.getElementById('titleStart').click();document.activeElement?.blur()`);
    assert.ok(await p.until(`document.documentElement.dataset.mmmReady === 'true'`, 300000), `${name}: drone radio settled`);
    assert.ok(await p.until(`!document.getElementById('radio')?.hidden && document.getElementById('radio').parentElement === document.body`, 10000),
      `${name}: radio chip lifted out of hidden #phoneHud onto document.body`);
    await sleep(400);

    const layout = await p.read(`(() => {
      const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');
      const nodes = new Map();
      for (const id of ['radio', 'hud', 'miniMap', 'gear', 'pauseButton', 'placesButton', 'savePictureButton', 'droneLeft', 'droneRight']) {
        const el = document.getElementById(id);
        if (visible(el)) nodes.set(id, el);
      }
      for (const span of document.querySelectorAll('.droneStick span')) if (visible(span)) nodes.set(span.parentElement.id + ':label', span);
      const rects = [...nodes.entries()].map(([id, el]) => {
        const r = el.getBoundingClientRect();
        return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }];
      });
      const faults = [];
      if (!nodes.has('radio')) faults.push('radio hidden');
      for (const [id, r] of rects) {
        if (r.l < -0.5 || r.t < -0.5 || r.r > innerWidth + 0.5 || r.b > innerHeight + 0.5) faults.push(id + ' offscreen');
      }
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const [a, ra] = rects[i], [b, rb] = rects[j];
        if (ra.l < rb.r - 1 && ra.r > rb.l + 1 && ra.t < rb.b - 1 && ra.b > rb.t + 1) faults.push(a + '/' + b);
      }
      const radioEl = document.getElementById('radio'), rr = radioEl?.getBoundingClientRect();
      const hit = rr ? document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height / 2) : null;
      if (!(hit === radioEl || radioEl?.contains(hit))) faults.push('radio covered');
      return { faults, rect: rr ? [rr.left, rr.top, rr.right, rr.bottom].map(Math.round) : null, text: radioEl?.textContent ?? '' };
    })()`);
    check(layout.faults.length === 0, `${name}: standalone drone radio card clears HUD, map, buttons and sticks (${JSON.stringify(layout)})`);

    // Tap radio chip -> tunes to next station.
    const beforeTap = await p.read('mmm.radio.tunedDial');
    const radioCenter = await p.centre('radio');
    await p.touchAt('touchStart', [radioCenter]); await p.touchAt('touchEnd', []);
    await p.until(`mmm.radio.tunedDial !== ${JSON.stringify(beforeTap)}`, 5000);
    await p.until(`document.getElementById('radio').classList.contains('live')`, 20000);
    await sleep(300);
    const afterTap = await p.read('mmm.radio.tunedDial');
    check(afterTap !== beforeTap, `${name}: tapping radio card tunes station (${beforeTap} -> ${afterTap})`);
    await saveRadioShot(p, `drone-radio-${name}`);

    // Opening Settings hides radio card so it does not poke behind Settings.
    const gearBtn = await p.centre('gear');
    await p.touchAt('touchStart', [gearBtn]); await p.touchAt('touchEnd', []);
    await p.until(`document.getElementById('settings').classList.contains('open')`, 5000);
    check(await p.read(`getComputedStyle(document.getElementById('radio')).visibility === 'hidden'`), `${name}: Settings hides radio card cleanly`);
    await p.read(`document.getElementById('settingsClose').click()`);
    await sleep(150);

    // Enlarging the minimap hides the radio card cleanly and restoring the map brings it back.
    if (name === 'phone-portrait') {
      await p.read(`document.getElementById('miniMapLarge').click()`);
      await sleep(150);
      const enlargedHidden = await p.read(`document.getElementById('miniMap').classList.contains('enlarged') && getComputedStyle(document.getElementById('radio')).visibility === 'hidden'`);
      await p.read(`document.getElementById('miniMapLarge').click()`);
      await sleep(150);
      const restoredVisible = await p.read(`!document.getElementById('miniMap').classList.contains('enlarged') && getComputedStyle(document.getElementById('radio')).visibility === 'visible'`);
      check(enlargedHidden && restoredVisible, `${name}: enlarged minimap hides radio (${enlargedHidden}) and shrinking restores it (${restoredVisible})`);
    }

    // Cramped short-landscape safe-area matrix + 320x460 narrow portrait with radio ON (from portrait tab).
    if (name === 'phone-portrait') {
      let prevW = w, prevH = h;
      for (const [sw, sh, left, right, bottom, allowHide] of [
        [320, 460, 0, 0, 0, false],
        [390, 250, 0, 0, 21, false],
        [420, 280, 0, 0, 21, false],
        [420, 320, 47, 47, 21, true],
        [421, 280, 47, 47, 21, false],
        [421, 320, 47, 0, 0, false],
        [421, 320, 0, 47, 0, false],
      ]) {
        if (sw !== prevW || sh !== prevH) {
          await p.send('Emulation.setDeviceMetricsOverride', { width: sw, height: sh, deviceScaleFactor: 1, mobile: true });
          prevW = sw; prevH = sh;
        }
        const inset = await p.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, right, bottom, left } });
        if (inset.error) await p.read(`Object.entries({'--test-safe-left':'${left}px','--test-safe-right':'${right}px','--test-safe-bottom':'${bottom}px'}).forEach(([k,v])=>document.documentElement.style.setProperty(k,v))`);
        await sleep(250);
        const cramped = await p.read(`(() => {
          const visible = el => !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');
          const nodes = new Map();
          for (const id of ['radio', 'hud', 'miniMap', 'gear', 'pauseButton', 'placesButton', 'savePictureButton', 'droneLeft', 'droneRight']) {
            const el = document.getElementById(id);
            if (visible(el)) nodes.set(id, el);
          }
          for (const span of document.querySelectorAll('.droneStick span')) if (visible(span)) nodes.set(span.parentElement.id + ':label', span);
          const rects = [...nodes.entries()].map(([id, el]) => {
            const r = el.getBoundingClientRect();
            return [id, { l: r.left, t: r.top, r: r.right, b: r.bottom }];
          });
          const faults = [];
          const hiddenOk = ${allowHide} && document.getElementById('radio')?.classList.contains('droneRadioHide');
          if (!nodes.has('radio') && !hiddenOk) faults.push('radio hidden');
          for (const [id, r] of rects) {
            if (r.l < ${left} - 0.5 || r.t < -0.5 || r.r > innerWidth - ${right} + 0.5 || r.b > innerHeight - ${bottom} + 0.5) faults.push(id + ' outside safe viewport');
          }
          for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
            const [a, ra] = rects[i], [b, rb] = rects[j];
            if (ra.l < rb.r - 1 && ra.r > rb.l + 1 && ra.t < rb.b - 1 && ra.b > rb.t + 1) faults.push(a + '/' + b);
          }
          const radioEl = document.getElementById('radio');
          if (nodes.has('radio') && radioEl) {
            const rr = radioEl.getBoundingClientRect();
            const hit = document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height / 2);
            if (!(hit === radioEl || radioEl.contains(hit))) faults.push('radio covered');
          }
          return { faults, shown: nodes.has('radio') };
        })()`);
        check(cramped.faults.length === 0, `phone radio cramped ${sw}x${sh} safe(${left},${right},${bottom}): ${cramped.shown ? 'visible, clear and tappable' : 'cleanly hidden'} (${JSON.stringify(cramped.faults)})`);
      }
    }

    const errors = await p.read('window.qaErrors ?? []');
    check(errors.length === 0, `${name}: standalone drone radio had zero page errors: ` + JSON.stringify(errors));
    await p.close();
  }
}

console.log(failures.length ? `DRONE_VEHICLE_BROWSER FAIL ${failures.length}: ${failures.join('; ')}` : 'DRONE_VEHICLE_BROWSER PASS');
exitCheck(failures.length ? 1 : 0);
