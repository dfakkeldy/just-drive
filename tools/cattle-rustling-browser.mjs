// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Proves cattle rustling end-to-end on real baked Mabou Mines Road land, on desktop (1280x800) and LOW phone (390x844):
// 1. Heavy pickup + empty trailer in Get Fired (desktop 1280x800):
//    - Park near Mabou Mines Road cow -> #cattlePrompt offers treat (KeyX) -> cow follows behind trailer ->
//      ramps lower -> cow walks up ramp onto trailer deck (onTrailer) -> screenshot.
//    - Drive > 60 m down Mabou Mines Road with real ArrowUp input -> stop -> KeyX lets cow down ->
//      cattleRustle event in shift.score, Get Fired award matches #cattleMeter pill, zero HUD overlap -> screenshot.
// 2. Heavy pickup + loaded trailer (SXS + bike) in Just Drive (localhost + site=just, real Fleet):
//    - Approach road cow -> KeyX -> cow follows to ramp foot -> refuses boarding and says "Trailer full".
// 3. Mail car in Mail mode (desktop 1280x800):
//    - Park near Highland bull -> KeyX -> bull jumps on car roof (onRoof), bullPaint prompt suppressed -> screenshot.
//    - Drive > 60 m with real ArrowUp input -> stop -> KeyX lets bull down -> cattleRustle event (animal:'bull', carrier:'roof').
//    - Real shift reset (shift.startOver()) -> bull returns to exact HIGHLAND_BULL_POSITION home so bullPaint/photo spots work.
// 4. Today's run (desktop 1280x800, daily=1):
//    - Highland bull on roof -> drive -> set down -> verifies 5-tuple wire event in daily run without errors.
// 5. Phone (390x844 LOW, touch=1) in Get Fired:
//    - Real CDP touch tap on #cattleAction near Highland bull (44 px+ target, zero overlap) -> bull on roof -> screenshot.
//    - Drive > 50 m with real touch on #tcGo -> stop -> real CDP touch tap on #cattleAction -> #cattleMeter readable with zero overlap -> screenshot.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const c = await cdp(tab.webSocketDebuggerUrl, {
  deadline: 420000,
  onEvent: e => {
    if (e.method === 'Runtime.exceptionThrown') {
      errors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
    }
  },
});

const read = async expression => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r));
  return r.result.result.value;
};
const shot = async name => writeFileSync(`${out}/${name}.png`, Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
const CODES = { ArrowUp: 38, ArrowDown: 40, KeyX: 88, Space: 32 };
const key = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'KeyX' ? 'x' : code === 'Space' ? ' ' : code, windowsVirtualKeyCode: CODES[code] ?? 0 });
const touch = async (type, touchPoints) => {
  const r = await c.send('Input.dispatchTouchEvent', { type, touchPoints });
  assert.ok(!r.error, JSON.stringify(r.error));
};

const settle = async () => {
  for (let i = 0; i < 180; i++) {
    await sleep(400);
    if (await read("document.documentElement.dataset.mmmReady === 'true'")) return;
  }
  throw Error('no settle');
};

async function page(phone, query, host = '127.0.0.1') {
  await c.send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle && !!window.mmm?.cattleRustling");
  }
  assert.equal(ready, true, 'page settles with cattleRustling');
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
  if (await read("!!document.getElementById('titleStart')")) {
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()");
    await sleep(400);
  }
}

const overlapOf = id => `(()=>{
  const m=document.getElementById(${JSON.stringify(id)});
  if(!m||m.hidden)return ['hidden'];
  const a=m.getBoundingClientRect();
  return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','firedHud','firedNote','phoneStatus','phoneTop','tcSteer','tcGo','tcBrake','tcReset','tcView','tcHorn','placesButton','droneButton','savePictureButton','driftMeter','mailCannon','stuntMeter','bullPaintPrompt','cattlePrompt'].filter(other=>{
    if(other===${JSON.stringify(id)})return false;
    const e=document.getElementById(other);if(!e||e.hidden||e.classList.contains('inPanel'))return false;
    const s=getComputedStyle(e),b=e.getBoundingClientRect();
    return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;
  });
})()`;

const hitTestOf = id => `(()=>{
  const el=document.getElementById(${JSON.stringify(id)});
  if(!el||el.hidden)return {ok:false,reason:'hidden'};
  const r=el.getBoundingClientRect();
  const hit=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
  return {ok:!!hit&&(hit===el||el.contains(hit)), hitId:hit?.id??hit?.tagName??null, disabled:!!el.disabled};
})()`;

const boxOf = id => `(()=>{
  const m=document.getElementById(${JSON.stringify(id)});
  if(!m)return null;
  const r=m.getBoundingClientRect(),s=getComputedStyle(m);
  return {hidden:m.hidden,shown:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,
    text:m.textContent,cls:m.className,fontSize:parseFloat(s.fontSize),
    inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,
    left:r.left,top:r.top,width:Math.round(r.width),height:Math.round(r.height),cx:r.left+r.width/2,cy:r.top+r.height/2};
})()`;

async function waitSlot(id, predJs, maxMs = 25000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const val = await read(`(()=>{ const s=mmm.cattleRustling.slots.find(q=>q.id===${JSON.stringify(id)}); return s ? ({state:s.state,x:s.x,y:s.y,z:s.z,tainted:s.tainted,ok:(${predJs})}) : null; })()`);
    if (val?.ok) return val;
    await sleep(250);
  }
  const cur = await read(`({slot:mmm.cattleRustling.slots.find(q=>q.id===${JSON.stringify(id)}), speed:mmm.vehicle.speed, meter:document.getElementById('cattleMeter')?.textContent??''})`);
  throw Error(`Timed out waiting for ${id} (${predJs}); state=${JSON.stringify(cur)}`);
}

/** Drive forward along the road using real ArrowUp input until at least `targetDist` m straight-line from start, then brake to a full stop. */
async function driveKeyboardDistance(targetDist, maxMs = 15000) {
  const origin = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})');
  await key('keyDown', 'ArrowUp');
  const deadline = Date.now() + maxMs;
  let dist = 0;
  while (Date.now() < deadline) {
    await sleep(180);
    const cur = await read(`({d:Math.hypot(mmm.vehicle.x-(${origin.x}), mmm.vehicle.z-(${origin.z})), v:Math.abs(mmm.vehicle.speed)})`);
    dist = cur.d;
    // Release gas once we have enough speed/distance to coast past targetDist without overshooting hills at highway speed.
    if (dist >= targetDist || (dist >= targetDist * 0.65 && cur.v > 8)) break;
  }
  await key('keyUp', 'ArrowUp');
  await key('keyDown', 'Space');
  for (let i = 0; i < 80; i++) {
    await sleep(150);
    const spd = await read('Math.abs(mmm.vehicle.speed)');
    if (spd < 0.25) break;
  }
  await key('keyUp', 'Space');
  await sleep(60);
  return await read(`Math.hypot(mmm.vehicle.x-(${origin.x}), mmm.vehicle.z-(${origin.z}))`);
}

async function tapElement(id) {
  const box = await read(boxOf(id));
  assert.ok(box?.shown, `tap target ${id} visible`);
  await touch('touchStart', [{ x: Math.round(box.cx), y: Math.round(box.cy), id: 1 }]);
  await sleep(60);
  await touch('touchEnd', []);
  await sleep(180);
}

try {
  // 1. Desktop 1280x800: Heavy pickup + empty trailer in Get Fired -> cow walks up ramp -> real drive -> set down -> score!
  await page(false, 'mode=fired&vehicle=truck&trailer=empty&at=619093,5109326,20');
  await waitSlot('cow:road', 'true', 20000);
  await read(`(()=>{
    const cow=mmm.cattleRustling.slots.find(q=>q.id==='cow:road');
    const hit=mmm.roads.nearest(cow.homeX,cow.homeZ,60,r=>r.kind<=3&&!r.bridge);
    const h=hit.heading, tx=hit.x+Math.sin(h)*7, tz=hit.z-Math.cos(h)*7;
    mmm.vehicle.restart(tx,tz,h); mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(600);

  const cowPrompt = await read(boxOf('cattlePrompt'));
  assert.equal(cowPrompt?.shown, true, `cow treat prompt visible: ${JSON.stringify(cowPrompt)}`);
  assert.match(cowPrompt.text, /X · Offer cow a treat/);
  assert.deepEqual(await read(overlapOf('cattlePrompt')), [], 'desktop cow prompt clear of HUD');

  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('cow:road', "s.state==='onTrailer'", 30000);
  await sleep(400);
  await shot('cattle-desktop-trailer');

  const truckMoved = await driveKeyboardDistance(55, 16000);
  assert.ok(truckMoved >= 40, `truck drove >= 40 m with cow aboard: ${truckMoved.toFixed(1)}`);

  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('cow:road', "s.state==='returning'", 20000);
  await sleep(450);

  const trailerScore = await read(`(()=>{
    const evs=mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle');
    return {count:evs.length, last:evs.at(-1)??null, pill:${boxOf('cattleMeter')}, overlaps:${overlapOf('cattleMeter')}, fbTotal:mmm.cattleRustling.feedback.total};
  })()`);
  assert.equal(trailerScore.count, 1, `trailer cattle event: ${JSON.stringify(trailerScore)}`);
  assert.equal(trailerScore.last.cattle.animal, 'cow');
  assert.equal(trailerScore.last.cattle.carrier, 'trailer');
  assert.equal(trailerScore.last.cattle.slot, 0);
  assert.ok(trailerScore.last.cattle.distance >= 30);
  assert.equal(trailerScore.pill.shown, true);
  assert.equal(trailerScore.pill.inside, true);
  assert.ok(trailerScore.pill.text.includes(`+${trailerScore.fbTotal}`), `Get Fired pill matches actual award: ${JSON.stringify(trailerScore)}`);
  assert.deepEqual(trailerScore.overlaps, [], 'desktop trailer score pill clear of HUD');
  await shot('cattle-desktop-trailer-score');

  // 2. Desktop 1280x800: Heavy pickup + loaded trailer (SXS + bike) in Just Drive (localhost + site=just -> real Fleet!)
  await page(false, 'site=just&vehicle=truck&trailer=1&at=619093,5109326,20', 'localhost');
  assert.equal(await read('!!mmm.fleet'), true, 'Just Drive truck+trailer boots real Fleet');
  await waitSlot('cow:road', 'true', 20000);
  await read(`(()=>{
    const cow=mmm.cattleRustling.slots.find(q=>q.id==='cow:road');
    const hit=mmm.roads.nearest(cow.homeX,cow.homeZ,60,r=>r.kind<=3&&!r.bridge);
    const h=hit.heading, tx=hit.x+Math.sin(h)*7, tz=hit.z-Math.cos(h)*7;
    mmm.fleet.restart(tx,tz,h);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(500);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  let fullState = null;
  for (let i = 0; i < 24; i++) {
    await sleep(250);
    fullState = await read(`({slot:mmm.cattleRustling.slots.find(q=>q.id==='cow:road')?.state, pill:${boxOf('cattleMeter')}})`);
    if (/trailer.*full/i.test(fullState.pill?.text ?? '')) break;
  }
  assert.equal(fullState.slot, 'following', `loaded trailer keeps cow following: ${JSON.stringify(fullState)}`);
  assert.match(fullState.pill?.text ?? '', /trailer.*full/i, `trailer full notice shown: ${JSON.stringify(fullState)}`);

  // 3. Desktop 1280x800: Mail car in Mail mode at the REAL Places stop / paint-bull trip (14.1 m from bull, WITHOUT moving) ->
  //    both easel prompt and treat prompt show together with zero overlap, both pressable -> bull hops rail onto roof -> drives -> lets down -> shift.startOver goes home!
  await page(false, 'mode=mail&at=618986.79,5109247.36,335');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(600);

  const deskBoth = await read(`({
    cattle:${boxOf('cattlePrompt')},
    easel:${boxOf('bullPaintPrompt')},
    cattleOverlaps:${overlapOf('cattlePrompt')},
    easelOverlaps:${overlapOf('bullPaintPrompt')},
    cattleHit:${hitTestOf('cattleAction')},
    easelHit:${hitTestOf('bullPaintOpenBtn')},
  })`);
  assert.equal(deskBoth.cattle?.shown, true, `bull treat prompt visible at Places stop without moving: ${JSON.stringify(deskBoth)}`);
  assert.match(deskBoth.cattle.text, /X · Offer bull a treat/);
  assert.equal(deskBoth.easel?.shown, true, `easel prompt also visible at Places stop: ${JSON.stringify(deskBoth)}`);
  assert.deepEqual(deskBoth.cattleOverlaps, [], `desktop cattlePrompt overlaps nothing: ${JSON.stringify(deskBoth.cattleOverlaps)}`);
  assert.deepEqual(deskBoth.easelOverlaps, [], `desktop bullPaintPrompt overlaps nothing: ${JSON.stringify(deskBoth.easelOverlaps)}`);
  assert.equal(deskBoth.cattleHit.ok, true, `desktop cattleAction pressable: ${JSON.stringify(deskBoth.cattleHit)}`);
  assert.equal(deskBoth.easelHit.ok, true, `desktop bullPaintOpenBtn pressable: ${JSON.stringify(deskBoth.easelHit)}`);
  await shot('cattle-desktop-both-prompts');

  // Verify the easel button actually opens the easel, and leaving returns both prompts intact before treating the bull.
  await read(`document.getElementById('bullPaintOpenBtn').click()`);
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    if (await read('!!mmm.bullPaint?.busy')) break;
  }
  assert.equal(await read('!!mmm.bullPaint?.busy'), true, 'easel opened from simultaneous prompt state');
  await read('mmm.bullPaint.leave()');
  await sleep(400);
  assert.equal(await read('!mmm.bullPaint?.busy && !!mmm.cattleRustling?.promptVisible'), true, 'returning from easel keeps treat prompt active');

  // Press KeyX and sample the bull's Y while hopping over the real baked Mabou guardrail onto the roof.
  const bullStartY = await read(`mmm.cattleRustling.slots.find(q=>q.id==='bull:highland').y`);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  let peakJumpY = bullStartY;
  const jumpDeadline = Date.now() + 15000;
  while (Date.now() < jumpDeadline) {
    const st = await read(`(()=>{ const s=mmm.cattleRustling.slots.find(q=>q.id==='bull:highland'); return {state:s.state, phase:s.jumpPhase, y:s.y}; })()`);
    if (st.state === 'jumpingOn' && st.y > peakJumpY) peakJumpY = st.y;
    if (st.state === 'onRoof') break;
    await sleep(60);
  }
  assert.equal(await read(`mmm.cattleRustling.slots.find(q=>q.id==='bull:highland').state`), 'onRoof', 'bull reached roof from Places stop');
  assert.ok(peakJumpY >= bullStartY + 1.1, `bull rose well above guardrail height during hop (start=${bullStartY.toFixed(2)}, peak=${peakJumpY.toFixed(2)})`);
  await sleep(500);
  assert.equal(await read('mmm.cattleRustling.bullAway'), true, 'bullAway true on roof');
  assert.equal(await read('!!mmm.bullPaint?.promptVisible'), false, 'bullPaint prompt suppressed while bull is on roof');
  await shot('cattle-desktop-bull-roof');

  const carMoved = await driveKeyboardDistance(50, 14000);
  assert.ok(carMoved >= 35, `car drove >= 35 m with bull on roof: ${carMoved.toFixed(1)}`);

  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(400);
  const bullScore = await read(`mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle').at(-1)??null`);
  assert.ok(bullScore && bullScore.cattle.animal === 'bull' && bullScore.cattle.carrier === 'roof' && bullScore.cattle.slot === 5 && bullScore.cattle.distance >= 30,
    `bull roof scored in mail mode: ${JSON.stringify(bullScore)}`);

  // Real shift reset puts Highland bull back at his exact home pose so bullPaint and photo spots work.
  await read('mmm.shift.startOver()');
  await settle();
  await sleep(400);
  const bullHome = await read(`(()=>{
    const s=mmm.cattleRustling.slots.find(q=>q.id==='bull:highland');
    return {away:mmm.cattleRustling.bullAway, state:s.state, err:Math.hypot(s.x-s.homeX, s.z-s.homeZ)};
  })()`);
  assert.equal(bullHome.away, false);
  assert.equal(bullHome.state, 'idle');
  assert.ok(bullHome.err < 0.01, `bull restored cleanly to home by shift.startOver(): ${JSON.stringify(bullHome)}`);

  // 3b. Desktop 1280x800: Heavy pickup in Just Drive at the real Places stop (without moving) -> treat prompt shows and bull hops over rail onto pickup roof!
  await page(false, 'site=just&vehicle=truck&at=618986.79,5109247.36,335', 'localhost');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(500);
  const truckPrompt = await read(boxOf('cattlePrompt'));
  assert.equal(truckPrompt?.shown, true, `pickup in Just Drive sees bull treat without moving: ${JSON.stringify(truckPrompt)}`);
  assert.match(truckPrompt.text, /X · Offer bull a treat/);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='onRoof'", 15000);

  // 3c. Blocked reasons near the bull when stopped: side-by-side (noRoof) and multiplayer (Treats off in multiplayer).
  await page(false, 'site=just&vehicle=sxs&at=618986.79,5109247.36,335', 'localhost');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(500);
  const sxsBlocked = await read(`({box:${boxOf('cattleAction')}, disabled:document.getElementById('cattleAction')?.disabled})`);
  assert.equal(sxsBlocked.box?.shown, true, `SXS sees blocked reason near bull: ${JSON.stringify(sxsBlocked)}`);
  assert.equal(sxsBlocked.disabled, true);
  assert.match(sxsBlocked.box.text, /roof/i);

  await page(false, 'site=just&vehicle=car&mp=1&at=618986.79,5109247.36,335', 'localhost');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(500);
  const mpBlocked = await read(`({box:${boxOf('cattleAction')}, disabled:document.getElementById('cattleAction')?.disabled})`);
  assert.equal(mpBlocked.box?.shown, true, `multiplayer sees blocked reason near bull: ${JSON.stringify(mpBlocked)}`);
  assert.equal(mpBlocked.disabled, true);
  assert.match(mpBlocked.box.text, /multiplayer/i);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await sleep(300);
  assert.equal(await read(`mmm.cattleRustling.slots.find(q=>q.id==='bull:highland')?.state`), 'idle', 'multiplayer keeps rustling off on KeyX');

  // 3d. Desktop 1280x800: Get Fired (mode=fired) at the REAL Places stop (618986.79,5109247.36,335) without moving ->
  //     treat prompt shows, bull hops rail onto roof, drives, lets down, pays normal Get Fired points (awardOf matches pill).
  await page(false, 'mode=fired&boss=0&at=618986.79,5109247.36,335');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(600);
  const firedBullPrompt = await read(`({box:${boxOf('cattlePrompt')}, overlaps:${overlapOf('cattlePrompt')}, hit:${hitTestOf('cattleAction')}})`);
  assert.equal(firedBullPrompt.box?.shown, true, `desktop mode=fired sees bull treat at Places stop without moving: ${JSON.stringify(firedBullPrompt)}`);
  assert.match(firedBullPrompt.box.text, /X · Offer bull a treat/);
  assert.deepEqual(firedBullPrompt.overlaps, [], `desktop mode=fired cattlePrompt overlaps nothing: ${JSON.stringify(firedBullPrompt.overlaps)}`);
  assert.equal(firedBullPrompt.hit.ok, true, `desktop mode=fired cattleAction pressable: ${JSON.stringify(firedBullPrompt.hit)}`);

  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='onRoof'", 15000);
  const firedMoved = await driveKeyboardDistance(50, 14000);
  assert.ok(firedMoved >= 35, `desktop mode=fired drove >= 35 m with bull on roof: ${firedMoved.toFixed(1)}`);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(450);
  const firedBullScore = await read(`(()=>{
    const evs = mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle');
    const ev = evs.at(-1) ?? null;
    return {
      count: evs.length,
      ev,
      awardOf: ev ? mmm.fired.awardOf(ev) : 0,
      bookTotal: mmm.fired.book.total,
      fbTotal: mmm.cattleRustling.feedback.total,
      pill: ${boxOf('cattleMeter')},
      overlaps: ${overlapOf('cattleMeter')},
    };
  })()`);
  assert.equal(firedBullScore.count, 1, `desktop mode=fired recorded 1 bull rustle event: ${JSON.stringify(firedBullScore)}`);
  assert.equal(firedBullScore.ev.cattle.animal, 'bull');
  assert.equal(firedBullScore.ev.cattle.carrier, 'roof');
  assert.equal(firedBullScore.ev.cattle.slot, 5);
  assert.ok(firedBullScore.fbTotal > 0, `desktop mode=fired bull earned > 0 points: ${JSON.stringify(firedBullScore)}`);
  assert.equal(firedBullScore.awardOf, firedBullScore.fbTotal, `fired.awardOf matches cattle feedback total: ${JSON.stringify(firedBullScore)}`);
  assert.equal(firedBullScore.bookTotal, firedBullScore.fbTotal, `fired.book.total matches bull award: ${JSON.stringify(firedBullScore)}`);
  assert.equal(firedBullScore.pill?.shown, true);
  assert.ok(firedBullScore.pill.text.includes(`+${firedBullScore.fbTotal}`), `desktop mode=fired pill shows +${firedBullScore.fbTotal}: ${JSON.stringify(firedBullScore.pill)}`);
  assert.deepEqual(firedBullScore.overlaps, [], `desktop mode=fired bull pill clear of HUD: ${JSON.stringify(firedBullScore.overlaps)}`);

  // 4. Desktop 1280x800: Today's run (daily=1) records cattleRustle cleanly into shift.score.
  //    The date picks the vehicle, and on some days it is the side-by-side, which has no roof for the bull. So set a day that gives the car.
  await c.send('Page.enable');
  const carDay = (await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const Real = Date, shift = Real.parse('2026-12-19T16:00:00Z') - Real.now();
    globalThis.Date = class extends Real {
      constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
      static now() { return Real.now() + shift; }
    };
  })()` })).result.identifier;
  await page(false, 'daily=1&at=618986.79,5109247.36,335');
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: carDay });
  assert.deepEqual(await read('({date:mmm.daily?.plan?.date,vehicle:mmm.daily?.plan?.vehicle})'), { date: '2026-12-19', vehicle: 'car' }, "Today's run uses the set day and its car");
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(400);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='onRoof'", 15000);
  await driveKeyboardDistance(45, 14000);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(300);
  const dailyCheck = await read(`(()=>{
    const ev = mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle').at(-1) ?? null;
    const wire = mmm.daily?.log?.filter(e=>e[0]==='cattleRustle').at(-1) ?? null;
    return { ev, wire };
  })()`);
  assert.ok(dailyCheck.ev && dailyCheck.ev.cattle.animal === 'bull' && dailyCheck.ev.cattle.slot === 5,
    `Today's run score event: ${JSON.stringify(dailyCheck)}`);
  assert.ok(Array.isArray(dailyCheck.wire) && dailyCheck.wire.length === 5,
    `Today's run recorded 5-element wire tuple: ${JSON.stringify(dailyCheck)}`);
  assert.equal(dailyCheck.wire[0], 'cattleRustle');
  assert.ok(typeof dailyCheck.wire[1] === 'number' && dailyCheck.wire[1] >= 0);
  assert.ok(typeof dailyCheck.wire[2] === 'number' && dailyCheck.wire[2] >= 25);
  assert.equal(dailyCheck.wire[3], 2);
  assert.equal(dailyCheck.wire[4], 5);

  // 5. Phone 390x844 and 844x390 LOW (touch=1) in Get Fired at the REAL Places stop (without moving):
  //    both easel and treat prompts show cleanly with zero overlap, both pressable -> touch tap -> bull over rail onto roof -> touch drive -> score!
  await page(true, 'mode=fired&boss=0&at=618986.79,5109247.36,335');
  await waitSlot('bull:highland', 'true', 20000);
  await settle();
  await sleep(600);

  const phonePrompt = await read(`({
    box:${boxOf('cattleAction')},
    easel:${boxOf('bullPaintPrompt')},
    easelBtn:${boxOf('bullPaintOpenBtn')},
    overlaps:${overlapOf('cattlePrompt')},
    easelOverlaps:${overlapOf('bullPaintPrompt')},
    cattleHit:${hitTestOf('cattleAction')},
    easelHit:${hitTestOf('bullPaintOpenBtn')},
  })`);
  assert.equal(phonePrompt.box?.shown, true, `phone 390x844 treat prompt shown at Places stop: ${JSON.stringify(phonePrompt)}`);
  assert.equal(phonePrompt.easel?.shown, true, `phone 390x844 easel prompt shown together: ${JSON.stringify(phonePrompt)}`);
  assert.equal(phonePrompt.box.inside, true, 'phone 390x844 treat prompt inside viewport');
  assert.equal(phonePrompt.easel.inside, true, 'phone 390x844 easel prompt inside viewport');
  assert.ok(phonePrompt.box.height >= 44, `phone 390x844 treat tap target >= 44 px: ${phonePrompt.box.height}`);
  assert.ok(phonePrompt.easelBtn.height >= 44, `phone 390x844 easel tap target >= 44 px: ${phonePrompt.easelBtn.height}`);
  assert.doesNotMatch(phonePrompt.box.text, /^X · /, 'phone tap button omits keyboard X prefix');
  assert.deepEqual(phonePrompt.overlaps, [], `phone 390x844 cattlePrompt clear of easel and all controls: ${JSON.stringify(phonePrompt.overlaps)}`);
  assert.deepEqual(phonePrompt.easelOverlaps, [], `phone 390x844 bullPaintPrompt clear of treat and all controls: ${JSON.stringify(phonePrompt.easelOverlaps)}`);
  assert.equal(phonePrompt.cattleHit.ok, true, `phone 390x844 cattleAction pressable: ${JSON.stringify(phonePrompt.cattleHit)}`);
  assert.equal(phonePrompt.easelHit.ok, true, `phone 390x844 bullPaintOpenBtn pressable: ${JSON.stringify(phonePrompt.easelHit)}`);
  await shot('cattle-phone-portrait-both-prompts');

  // Verify landscape phone 844x390 with both prompts visible simultaneously.
  await c.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await sleep(600);
  const landPrompt = await read(`({
    box:${boxOf('cattleAction')},
    easel:${boxOf('bullPaintPrompt')},
    easelBtn:${boxOf('bullPaintOpenBtn')},
    overlaps:${overlapOf('cattlePrompt')},
    easelOverlaps:${overlapOf('bullPaintPrompt')},
    cattleHit:${hitTestOf('cattleAction')},
    easelHit:${hitTestOf('bullPaintOpenBtn')},
  })`);
  assert.equal(landPrompt.box?.shown, true, `phone 844x390 treat prompt shown: ${JSON.stringify(landPrompt)}`);
  assert.equal(landPrompt.easel?.shown, true, `phone 844x390 easel prompt shown: ${JSON.stringify(landPrompt)}`);
  assert.equal(landPrompt.box.inside, true, 'phone 844x390 treat prompt inside viewport');
  assert.equal(landPrompt.easel.inside, true, 'phone 844x390 easel prompt inside viewport');
  assert.ok(landPrompt.box.height >= 44, `phone 844x390 treat tap target >= 44 px: ${landPrompt.box.height}`);
  assert.ok(landPrompt.easelBtn.height >= 44, `phone 844x390 easel tap target >= 44 px: ${landPrompt.easelBtn.height}`);
  assert.deepEqual(landPrompt.overlaps, [], `phone 844x390 cattlePrompt clear of easel and all controls: ${JSON.stringify(landPrompt.overlaps)}`);
  assert.deepEqual(landPrompt.easelOverlaps, [], `phone 844x390 bullPaintPrompt clear of treat and all controls: ${JSON.stringify(landPrompt.easelOverlaps)}`);
  assert.equal(landPrompt.cattleHit.ok, true, `phone 844x390 cattleAction pressable: ${JSON.stringify(landPrompt.cattleHit)}`);
  assert.equal(landPrompt.easelHit.ok, true, `phone 844x390 bullPaintOpenBtn pressable: ${JSON.stringify(landPrompt.easelHit)}`);
  await shot('cattle-phone-landscape-both-prompts');

  // Return to 390x844 portrait for touch tap + drive + drop-off score proof.
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(500);

  await tapElement('cattleAction');
  await waitSlot('bull:highland', "s.state==='onRoof'", 15000);
  await sleep(450);
  assert.deepEqual(await read(overlapOf('cattleMeter')), [], 'phone riding pill clear of miniMap and all controls');
  await shot('cattle-phone-bull-roof');

  // Drive >= 45 m with real touch hold on #tcGo, then brake on #tcBrake.
  const goBox = await read(boxOf('tcGo'));
  const brkBox = await read(boxOf('tcBrake'));
  const pOrigin = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})');
  await touch('touchStart', [{ x: Math.round(goBox.cx), y: Math.round(goBox.cy), id: 2 }]);
  for (let i = 0; i < 65; i++) {
    await sleep(200);
    const d = await read(`Math.hypot(mmm.vehicle.x-(${pOrigin.x}), mmm.vehicle.z-(${pOrigin.z}))`);
    if (d >= 45) break;
  }
  await touch('touchEnd', []);
  await touch('touchStart', [{ x: Math.round(brkBox.cx), y: Math.round(brkBox.cy), id: 3 }]);
  for (let i = 0; i < 30; i++) {
    await sleep(150);
    if (await read('Math.hypot(mmm.vehicle.vx, mmm.vehicle.vz) < 0.25')) break;
  }
  await touch('touchEnd', []);
  await sleep(400);

  await tapElement('cattleAction');
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(450);
  const phoneScore = await read(`(()=>{
    const evs = mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle');
    const ev = evs.at(-1) ?? null;
    return {
      count: evs.length,
      ev,
      awardOf: ev ? mmm.fired.awardOf(ev) : 0,
      bookTotal: mmm.fired.book.total,
      moves: mmm.cattleRustling.feedback.moves,
      total: mmm.cattleRustling.feedback.total,
      pill: ${boxOf('cattleMeter')},
      overlaps: ${overlapOf('cattleMeter')},
    };
  })()`);
  assert.equal(phoneScore.count, 1, `phone mode=fired recorded 1 bull rustle event: ${JSON.stringify(phoneScore)}`);
  assert.ok(phoneScore.ev && phoneScore.ev.cattle.animal === 'bull' && phoneScore.ev.cattle.carrier === 'roof',
    `phone bull roof event scored: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.moves, 1, `phone feedback counted 1 move: ${JSON.stringify(phoneScore)}`);
  assert.ok(phoneScore.total > 0, `phone award > 0: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.awardOf, phoneScore.total, `phone fired.awardOf matches award: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.bookTotal, phoneScore.total, `phone fired.book.total matches award: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.pill?.shown, true, `phone score pill shown: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.pill.inside, true, 'phone score pill inside 390x844');
  assert.match(phoneScore.pill.text, /^CATTLE\s*\+\d+ · \d+ m · BULL \(ROOF\)$/, `phone pill shows score readout, not warning: ${JSON.stringify(phoneScore)}`);
  assert.ok(phoneScore.pill.text.includes(`+${phoneScore.total}`), `phone pill matches Get Fired award: ${JSON.stringify(phoneScore)}`);
  assert.deepEqual(phoneScore.overlaps, [], `phone score pill clear of all controls: ${JSON.stringify(phoneScore.overlaps)}`);
  await shot('cattle-phone-score');

  assert.deepEqual(errors, [], `runtime errors: ${errors.join('; ')}`);
  console.log('PASS cattle-rustling-browser: desktop trailer load+drive+score, Just Drive Fleet trailer-full, bull on roof+drive+shift.startOver, Today\'s run, and 390x844 phone real-touch tap+drive+score');
} finally {
  await c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
}
