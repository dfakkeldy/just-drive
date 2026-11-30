// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Browser proof and game pictures for Storm Days (choice, stay-home carryover & reload persistence, drive now)
// and Santa in Get Fired (day/dusk, seat/chase, touch-on-road vs run-off-road, steward/boss line, absent in mail/Just Drive/daily).
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [outArg, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const out = process.env.MMM_CHECK_OUT ? join(process.env.MMM_CHECK_OUT, 'evidence', 'storm-santa-browser') : outArg;
mkdirSync(out, { recursive: true });

const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const c = await cdp(tab.webSocketDebuggerUrl, {
  deadline: 300000,
  onEvent: e => {
    if (e.method === 'Runtime.exceptionThrown') {
      errors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
    }
  },
});

const read = async expression => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r.error ?? r.result.exceptionDetails));
  return r.result.result.value;
};

const shot = async name => {
  await sleep(250);
  const png = Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
  writeFileSync(join(out, `${name}.png`), png);
};

async function open(phone, query, host = '127.0.0.1') {
  await c.send('Emulation.setDeviceMetricsOverride', {
    width: phone ? 390 : 1280,
    height: phone ? 844 : 800,
    deviceScaleFactor: 1,
    mobile: phone,
  });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone });
  const url = new URL(`/?hud=1&radio=0&res=1&scene=0&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.shift").catch(() => false);
  }
  assert.equal(ready, true, `Mabou settles (${query})`);
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false, 'no vite error overlay');
}

// Place Santa ahead of the player car on the road (oncoming in the left lane by default so his red sleigh prow,
// glowing red nose, reindeer antlers, bearded driver and gift sack are framed clearly in both seat and chase views).
const placeSantaAhead = (dist = 13, lateral = -1.7, yawOffset = Math.PI - 0.18, speed = 0) => read(`(() => {
  const { vehicle: v, santa, roads } = mmm;
  if (!santa) return null;
  const hit = roads.nearest(v.x, v.z, 30, r => r.kind <= 3);
  const h = v.heading;
  const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
  const x = v.x + fx * ${dist} + rx * ${lateral}, z = v.z + fz * ${dist} + rz * ${lateral};
  const ok = santa.placeOnRoad(x, z, h + ${yawOffset}, ${speed});
  return { ok, x: santa.vehicle.x, z: santa.vehicle.z, heading: h + ${yawOffset}, road: hit?.road.name ?? '' };
})()`);

try {
  await c.send('Runtime.enable');
  await c.send('Page.enable');

  // --- 1. STORM DAYS: choice modal, Stay Home carryover, reload persistence (desktop, snowy day) ---
  await open(false, 'mode=mail&storm=1&title=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  await read("localStorage.removeItem('mmm.shift.v1')");
  await open(false, 'mode=mail&storm=1&title=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  const day1 = await read('({ day: mmm.shift.career.day, stops: mmm.shift.stops, pieces: mmm.shift.remaining.reduce((a,b)=>a+b,0) })');
  assert.equal(day1.day, 1);
  assert.ok(day1.stops > 0 && day1.pieces > 0, `day 1 load: ${JSON.stringify(day1)}`);

  await read("document.getElementById('titleStart').click(); document.activeElement?.blur()");
  await sleep(400);
  const modal = await read(`(() => {
    const f = document.getElementById('endingFrame'), card = document.getElementById('endingCard');
    const r = card?.getBoundingClientRect();
    return {
      hidden: f?.hidden,
      tag: card?.querySelector('.endingTag')?.textContent,
      title: document.getElementById('endingTitle')?.textContent,
      buttons: [...(f?.querySelectorAll('#endingChoices button') ?? [])].map(b => b.textContent),
      fits: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    };
  })()`);
  assert.equal(modal.hidden, false, 'storm choice dialog opens after Start');
  assert.match(modal.tag, /Storm warning · Day 1/);
  assert.equal(modal.title, 'Unsafe roads today');
  assert.deepEqual(modal.buttons, ['Drive now in the storm', 'Stay home · carry mail']);
  assert.equal(modal.fits, true, 'storm choice dialog fits viewport');
  await shot('storm-choice-day-chase');

  // Click "Stay home · carry mail" -> Day 2 with two days of stops & pieces, 20:30 closing time, persisted in localStorage.
  await read("document.querySelectorAll('#endingChoices button')[1].click()");
  await sleep(500);
  const day2 = await read(`({
    busy: mmm.endings.busy,
    day: mmm.shift.career.day,
    stormCarried: mmm.shift.career.stormCarried,
    stops: mmm.shift.stops,
    pieces: mmm.shift.remaining.reduce((a,b)=>a+b,0),
    hud: document.getElementById('shiftHud').textContent,
    saved: localStorage.getItem('mmm.shift.v1'),
  })`);
  assert.equal(day2.busy, false, 'dialog closed after staying home');
  assert.equal(day2.day, 2);
  assert.equal(day2.stormCarried, true);
  assert.ok(day2.stops > day1.stops, `Day 2 carried stops (${day2.stops}) > Day 1 (${day1.stops})`);
  assert.ok(day2.pieces > day1.pieces, `Day 2 carried pieces (${day2.pieces}) > Day 1 (${day1.pieces})`);
  assert.match(day2.hud, /ENDS 20:30/);
  assert.match(day2.hud, /STORM CARRY · 2 DAYS/);
  assert.ok(day2.saved && JSON.parse(day2.saved).stormCarried === true, 'carried storm shift persisted in localStorage');
  await shot('storm-carried-day-chase');

  // Reload the page: Day 2 carried mail survives localStorage reload and does not re-prompt stay home.
  await open(false, 'mode=mail&storm=1&title=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  await read("document.getElementById('titleStart').click(); document.activeElement?.blur()");
  await sleep(400);
  const reloaded = await read(`({
    busy: mmm.endings.busy,
    day: mmm.shift.career.day,
    stormCarried: mmm.shift.career.stormCarried,
    stops: mmm.shift.stops,
    pieces: mmm.shift.remaining.reduce((a,b)=>a+b,0),
    hud: document.getElementById('shiftHud').textContent,
  })`);
  assert.equal(reloaded.busy, false, 'carried day does not re-open stay-home modal');
  assert.equal(reloaded.day, 2);
  assert.equal(reloaded.stormCarried, true);
  assert.equal(reloaded.stops, day2.stops, 'two-day stops persisted across reload');
  assert.equal(reloaded.pieces, day2.pieces, 'two-day pieces persisted across reload');
  assert.match(reloaded.hud, /ENDS 20:30/);
  console.log('PASS Storm Days stay-home carryover & reload persistence:', day1.stops, '->', day2.stops, 'stops,', day1.pieces, '->', day2.pieces, 'pieces');

  // --- 2. STORM DAYS: Drive now in the storm (dusk, seat view) ---
  await read("localStorage.removeItem('mmm.shift.v1')");
  await open(false, 'mode=mail&storm=1&title=1&view=seat&playerDate=2026-12-20&playerTime=16:20&weather=snow');
  await read("document.getElementById('titleStart').click(); document.activeElement?.blur()");
  await sleep(300);
  await read("document.querySelectorAll('#endingChoices button')[0].click()");
  await sleep(400);
  const driven = await read(`({ stormDriven: mmm.shift.stormDriven, day: mmm.shift.career.day, hud: document.getElementById('shiftHud').textContent })`);
  assert.equal(driven.stormDriven, true);
  assert.equal(driven.day, 1);
  assert.match(driven.hud, /STORM SHIFT/);
  assert.match(driven.hud, /ENDS 18:00/);
  await shot('storm-drive-dusk-seat');
  console.log('PASS Storm Days drive-now choice (dusk seat)');

  // --- 2b. STORM DAYS: Direct ?storm=1 visit (no title=1) holds play at 0 elapsed until settled & opens modal ---
  await read("localStorage.removeItem('mmm.shift.v1')");
  await open(false, 'mode=mail&storm=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  await sleep(400);
  const direct = await read(`({
    hidden: document.getElementById('endingFrame')?.hidden,
    title: document.getElementById('endingTitle')?.textContent,
    elapsed: mmm.shift.elapsed,
  })`);
  assert.equal(direct.hidden, false, 'direct ?storm=1 opens choice modal automatically after settle');
  assert.equal(direct.title, 'Unsafe roads today');
  assert.equal(direct.elapsed, 0, 'direct ?storm=1 holds shift clock at 0 until player chooses');
  console.log('PASS Storm Days direct ?storm=1 holds play until choice');

  // --- 2c. STORM DAYS: Live weather snowstorm (plain player visit, no ?storm=1, no ?test=1) triggers modal ---
  const liveMock = await c.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      localStorage.removeItem('mmm.shift.v1');
      localStorage.removeItem('mmm.liveWeather.v1');
      const _origFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const u = typeof input === 'string' ? input : input.url;
        if (u.includes('open-meteo.com')) {
          return Promise.resolve(new Response(JSON.stringify({
            current: {
              time: '2026-12-15T14:30',
              temperature_2m: -4.2,
              precipitation: 2.1,
              rain: 0,
              snowfall: 2.1,
              weather_code: 75,
              cloud_cover: 100,
              wind_speed_10m: 38,
              wind_direction_10m: 315,
            },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        }
        return _origFetch(input, init);
      };
    `,
  });
  try {
    const liveUrl = new URL('/?radio=0&q=low', first);
    await c.send('Page.navigate', { url: liveUrl.href });
    let liveReady = false;
    for (let i = 0; i < 360 && !liveReady; i++) {
      await sleep(500);
      liveReady = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.liveWeather?.reading").catch(() => false);
    }
    assert.equal(liveReady, true, 'plain live snowstorm visit settles with live reading');
    await read("document.getElementById('titleStart').click(); document.activeElement?.blur()");
    await sleep(400);
    const liveModal = await read(`({
      hidden: document.getElementById('endingFrame')?.hidden,
      title: document.getElementById('endingTitle')?.textContent,
      storm: mmm.liveWeather?.reading?.storm,
    })`);
    assert.equal(liveModal.storm, true, 'live Open-Meteo snowstorm reading active');
    assert.equal(liveModal.hidden, false, 'live snowstorm opens Storm Days choice on plain mail visit');
    assert.equal(liveModal.title, 'Unsafe roads today');
    console.log('PASS Storm Days triggered automatically from live Open-Meteo snowstorm');
  } finally {
    await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: liveMock.result.identifier }).catch(() => {});
  }

  // --- 3. SANTA IN GET FIRED: Day (chase & seat), touch-on-road vs run-off-road, Dusk (chase & seat) ---
  await open(false, 'mode=fired&santa=1&boss=0&day=1&run=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  assert.equal(await read('mmm.gameMode'), 'fired');
  assert.equal(await read('!!mmm.santa'), true, 'Santa built in Get Fired with ?santa=1');
  const placedDay = await placeSantaAhead(13, -1.7, Math.PI - 0.18, 0);
  assert.equal(placedDay?.ok, true, 'Santa placed ahead on road (day chase)');
  await shot('santa-day-chase');

  // Seat view (day)
  await open(false, 'mode=fired&santa=1&boss=0&day=1&run=1&view=seat&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  const placedDaySeat = await placeSantaAhead(11, -1.4, Math.PI - 0.22, 0);
  assert.equal(placedDaySeat?.ok, true, 'Santa placed ahead on road (day seat)');
  await shot('santa-day-seat');

  // Live physics check: touching Santa ON the road scores NOTHING; running him OFF the road scores santaOffRoad + dry-humour line!
  await open(false, 'mode=fired&santa=1&boss=0&day=1&run=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  const touchCheck = await read(`(() => {
    const { vehicle: v, santa, fired, roads } = mmm;
    const hit = roads.nearest(v.x, v.z, 30, r => r.kind <= 3);
    const h = v.heading, fx = Math.sin(h), fz = -Math.cos(h);
    santa.placeOnRoad(v.x + fx * 4.5, v.z + fz * 4.5, h, 4);
    v.speed = 6; v.vx = fx * 6; v.vz = fz * 6;
    // Simulate a gentle bump while Santa stays well inside the road half-width.
    for (let i = 0; i < 6; i++) {
      santa.resolve(v);
      santa.step(0.05, v);
      // Keep Santa on pavement for this touch-only test
      const on = roads.nearest(santa.vehicle.x, santa.vehicle.z, 20, r => r.kind <= 3);
      if (on && on.dist > on.road.halfWidth * 0.5) {
        santa.vehicle.place(on.x, on.z, h);
      }
    }
    return { ditched: santa.runoff.state, scored: fired.book.kinds.has('santaOffRoad'), total: fired.book.total, road: hit?.road.name };
  })()`);
  assert.equal(touchCheck.ditched, 'driving');
  assert.equal(touchCheck.scored, false, 'touching Santa on the road must NOT score');

  // Now genuinely run Santa off the road shoulder into the snowbank!
  const runoffCheck = await read(`(() => {
    const { vehicle: v, santa, fired, roads } = mmm;
    const hit = roads.nearest(v.x, v.z, 30, r => r.kind <= 3);
    const h = v.heading, fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h);
    // Start Santa on the road 8 m ahead, player alongside/behind pushing hard toward the right shoulder.
    santa.placeOnRoad(v.x + fx * 7 + rx * 1.0, v.z + fz * 7 + rz * 1.0, h, 6);
    v.place(santa.vehicle.x - rx * 1.95, santa.vehicle.z - rz * 1.95, h + 0.35);
    v.speed = 14; v.vx = Math.sin(h + 0.35) * 14; v.vz = -Math.cos(h + 0.35) * 14;
    for (let i = 0; i < 45 && santa.runoff.state !== 'ditched'; i++) {
      santa.resolve(v);
      santa.step(0.05, v);
      // Keep player nudging beside Santa if he hasn't cleared the shoulder yet
      if (i < 12) {
        v.x += rx * 0.22; v.z += rz * 0.22;
        v.vx = rx * 9 + fx * 6; v.vz = rz * 9 + fz * 6;
      }
    }
    const after = roads.nearest(santa.vehicle.x, santa.vehicle.z, 25, r => r.kind <= 3);
    return {
      state: santa.runoff.state,
      ditchedCount: santa.runoff.ditchedCount,
      roadDist: after?.dist ?? 99,
      halfWidth: after?.road.halfWidth ?? 0,
      scored: fired.book.kinds.has('santaOffRoad'),
      total: fired.book.total,
      noteHidden: document.getElementById('firedNote')?.hidden,
      noteText: document.getElementById('firedNote')?.textContent ?? '',
    };
  })()`);
  console.log('Santa runoff check:', JSON.stringify(runoffCheck));
  assert.equal(runoffCheck.state, 'ditched', 'Santa was run off the road into the ditch');
  assert.equal(runoffCheck.scored, true, 'running Santa off the road scored santaOffRoad');
  assert.ok(runoffCheck.total >= 600, `scored >= 600 pts, got ${runoffCheck.total}`);
  assert.equal(runoffCheck.noteHidden, false, 'steward/boss note visible');
  assert.match(runoffCheck.noteText, /Santa in the ditch/);
  // Reposition camera behind player looking at ditched Santa for screenshot
  await read('mmm.vehicle.speed=0;mmm.vehicle.vx=0;mmm.vehicle.vz=0');
  await shot('santa-ditched-day-chase');
  console.log('PASS Santa touch-on-road (0 pts) vs run-off-road (+600 pts + steward/boss line)');

  // Dusk shots (chase & seat) — glowing red nose, headlights, tail lamps in December twilight
  await open(false, 'mode=fired&santa=1&boss=0&day=1&run=1&playerDate=2026-12-20&playerTime=16:25&weather=snow');
  assert.equal((await placeSantaAhead(14, -2.0, Math.PI - 0.2, 0))?.ok, true, 'Santa placed (dusk chase)');
  await shot('santa-dusk-chase');

  await open(false, 'mode=fired&santa=1&boss=0&day=1&run=1&view=seat&playerDate=2026-12-20&playerTime=16:25&weather=snow');
  assert.equal((await placeSantaAhead(12, -1.6, Math.PI - 0.22, 0))?.ok, true, 'Santa placed (dusk seat)');
  await shot('santa-dusk-seat');

  // --- 4. ABSENCE CHECKS: Santa NEVER appears in plain mail play, Just Drive or Today's run ---
  await open(false, 'mode=mail&santa=1&storm=0&playerDate=2026-12-25&test=1');
  assert.equal(await read('mmm.gameMode'), 'mail');
  assert.equal(await read('mmm.santa'), null, 'Santa must NOT appear in plain mail play');

  await open(false, 'site=just&mode=fired&santa=1&playerDate=2026-12-25&test=1', 'localhost');
  assert.equal(await read('mmm.gameMode'), 'explore');
  assert.equal(await read('mmm.santa'), null, 'Santa must NOT appear in Just Drive');

  await open(false, 'daily=1&santa=1&playerDate=2026-12-25&test=1');
  assert.equal(await read('mmm.santa'), null, 'Santa must NOT appear in Today run');
  console.log('PASS Santa absent in plain mail play, Just Drive and Today run');

  // --- 5. PHONE FIT & LOW DRAW BUDGET (390x844, touch=1, q=low) ---
  await read("localStorage.removeItem('mmm.shift.v1')");
  await open(true, 'mode=mail&storm=1&title=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  await read("document.getElementById('titleStart').click(); document.activeElement?.blur()");
  await sleep(400);
  const phoneModal = await read(`(() => {
    const r = document.getElementById('endingCard')?.getBoundingClientRect();
    const btns = [...document.querySelectorAll('#endingChoices button')].map(b => b.getBoundingClientRect().height);
    return { fits: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5, btns };
  })()`);
  assert.equal(phoneModal.fits, true, 'storm modal fits phone viewport');
  assert.ok(phoneModal.btns.length === 2 && phoneModal.btns.every(h => h >= 55), `touch-sized phone buttons: ${JSON.stringify(phoneModal.btns)}`);
  await shot('storm-choice-phone');

  await open(true, 'mode=fired&santa=1&boss=0&day=1&run=1&playerDate=2026-12-20&playerTime=13:30&weather=snow');
  const lowSanta = await read(`(() => {
    let meshes = 0;
    mmm.santa?.group.traverse(o => { if (o.isMesh) meshes++; });
    return { present: !!mmm.santa, meshes };
  })()`);
  assert.equal(lowSanta.present, true);
  assert.ok(lowSanta.meshes <= 2, `LOW phone Santa must stay <= 2 meshes, got ${lowSanta.meshes}`);
  console.log('PASS phone storm modal fit & LOW Santa draw count:', lowSanta.meshes, 'meshes');

  assert.deepEqual(errors, [], `runtime exceptions: ${errors.join('; ')}`);
  console.log('PASS storm-santa-browser: all desktop & phone checks and game pictures complete.');
} finally {
  await c.send('Page.close').catch(() => {});
  c.close?.();
}
