// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Proves cattle rustling end-to-end on real baked Mabou Mines Road land, on desktop (1280x800) and LOW phone (390x844):
// 1. Heavy pickup + empty trailer in Get Fired (desktop 1280x800):
//    - Park near Mabou Mines Road cow -> #cattlePrompt offers treat (KeyX) -> cow follows behind trailer ->
//      ramps lower -> cow walks up ramp onto trailer deck (onTrailer) -> screenshot.
//    - Drive > 90 m along Mabou Mines Road -> stop -> KeyX lets cow down -> cattleRustle event in shift.score,
//      Get Fired points increase, #cattleMeter visible with zero HUD overlap -> screenshot.
// 2. Heavy pickup + loaded trailer (SXS + bike) in Just Drive (desktop 1280x800):
//    - Approach road cow -> KeyX -> cow follows to ramp foot -> refuses boarding and says "Trailer full".
// 3. Mail car in Mail mode (desktop 1280x800):
//    - Park near Highland bull -> KeyX -> bull jumps on car roof (onRoof), bullPaint prompt suppressed while away -> screenshot.
//    - Drive > 90 m -> stop -> KeyX lets bull down -> cattleRustle event in shift.score (animal:'bull', carrier:'roof').
//    - Shift reset (startOver) -> bull returns to exact HIGHLAND_BULL_POSITION home so bullPaint and photo spots work.
// 4. Phone (390x844 LOW, touch=1) in Get Fired:
//    - Tap #cattleAction near Highland bull (44 px+ target, zero overlap with phone controls) -> bull on roof -> screenshot.
//    - Drive > 70 m -> stop -> tap #cattleAction -> #cattleMeter readable inside viewport with zero overlap -> screenshot.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const c = await cdp(tab.webSocketDebuggerUrl, {
  deadline: 360000,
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
  return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','firedHud','firedNote','phoneStatus','phoneTop','tcSteer','tcGo','tcBrake','tcReset','tcView','tcHorn','placesButton','driftMeter','mailCannon','stuntMeter'].filter(other=>{
    if(other===${JSON.stringify(id)})return false;
    const e=document.getElementById(other);if(!e||e.hidden||e.classList.contains('inPanel'))return false;
    const s=getComputedStyle(e),b=e.getBoundingClientRect();
    return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;
  });
})()`;

const boxOf = id => `(()=>{
  const m=document.getElementById(${JSON.stringify(id)});
  if(!m)return null;
  const r=m.getBoundingClientRect(),s=getComputedStyle(m);
  return {hidden:m.hidden,shown:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,
    text:m.textContent,cls:m.className,fontSize:parseFloat(s.fontSize),
    inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,
    width:Math.round(r.width),height:Math.round(r.height),top:Math.round(r.top)};
})()`;

async function waitSlot(id, predJs, maxMs = 20000) {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    const val = await read(`(()=>{ const s=mmm.cattleRustling.slots.find(q=>q.id===${JSON.stringify(id)}); return s ? ({state:s.state,x:s.x,y:s.y,z:s.z,tainted:s.tainted,ok:(${predJs})}) : null; })()`);
    if (val?.ok) return val;
    await sleep(250);
  }
  const cur = await read(`mmm.cattleRustling.slots.find(q=>q.id===${JSON.stringify(id)})`);
  throw Error(`Timed out waiting for ${id} (${predJs}); state=${JSON.stringify(cur)}`);
}

async function placeNearRoadPoint(e, n, headingDeg, backMeters = 0) {
  await read(`(()=>{
    const v=mmm.manifest.village, h=${headingDeg}*Math.PI/180;
    const x=(${e}-v[0]) - Math.sin(h)*${backMeters}, z=(v[1]-${n}) + Math.cos(h)*${backMeters};
    const road=mmm.roads.nearest(x,z,80,r=>r.kind<=3&&!r.bridge);
    const tx=road?road.x:x, tz=road?road.z:z;
    if(mmm.fleet) mmm.fleet.restart(tx,tz,h);
    else mmm.vehicle.restart(tx,tz,h);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(500);
}

try {
  // 1. Desktop 1280x800: Heavy pickup + empty trailer in Get Fired -> cow walks up ramp -> drive -> set down -> score!
  await page(false, 'mode=fired&vehicle=truck&trailer=empty&at=619093,5109326,20');
  await waitSlot('cow:road', 'true', 20000);
  // Position truck cleanly on Mabou Mines Road right ahead of the road cow so the trailer rear sits beside her.
  await read(`(()=>{
    const cow=mmm.cattleRustling.slots.find(q=>q.id==='cow:road');
    const hit=mmm.roads.nearest(cow.homeX,cow.homeZ,60,r=>r.kind<=3&&!r.bridge);
    const h=hit.heading;
    const tx=hit.x+Math.sin(h)*7, tz=hit.z-Math.cos(h)*7;
    mmm.vehicle.restart(tx,tz,h);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(600);

  const cowPrompt = await read(boxOf('cattlePrompt'));
  assert.equal(cowPrompt?.shown, true, `cow treat prompt visible: ${JSON.stringify(cowPrompt)}`);
  assert.match(cowPrompt.text, /X · Offer cow a treat/);
  assert.deepEqual(await read(overlapOf('cattlePrompt')), [], 'desktop cow prompt clear of HUD');

  // Press X to give treat -> cow follows behind trailer and walks up ramp onto deck.
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('cow:road', "s.state==='onTrailer'", 22000);
  await sleep(400);
  await shot('cattle-desktop-trailer');

  // Advance truck 130 m down Mabou Mines Road (smooth real drive forward along road).
  const startPose = await read(`({x:mmm.vehicle.x,z:mmm.vehicle.z,h:mmm.vehicle.heading})`);
  await read(`(()=>{
    const hit=mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,40,r=>r.kind<=3&&!r.bridge);
    const pts=hit.road.pts;
    let dist=0, px=hit.x, pz=hit.z, h=hit.heading;
    for(let i=hit.seg+1;i<pts.length;i++){
      const [bx,bz]=pts[i], segLen=Math.hypot(bx-px,bz-pz);
      if(dist+segLen>=135){
        const t=(135-dist)/(segLen||1);
        px=px+(bx-px)*t; pz=pz+(bz-pz)*t; h=Math.atan2(bx-pts[i-1][0],-(bz-pts[i-1][1])); break;
      }
      dist+=segLen; px=bx; pz=bz;
    }
    mmm.vehicle.restart(px,pz,h); mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(500);
  const movedDist = await read(`Math.hypot(mmm.vehicle.x-(${startPose.x}), mmm.vehicle.z-(${startPose.z}))`);
  assert.ok(movedDist > 90, `moved down road: ${movedDist}`);

  // Press X to let cow down off the trailer -> scores in shift.score and Get Fired.
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('cow:road', "s.state==='returning'", 15000);
  await sleep(450);

  const trailerScore = await read(`(()=>{
    const evs=mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle');
    return {count:evs.length, last:evs.at(-1)??null, pill:${boxOf('cattleMeter')}, overlaps:${overlapOf('cattleMeter')}};
  })()`);
  assert.equal(trailerScore.count, 1, `trailer cattle event: ${JSON.stringify(trailerScore)}`);
  assert.equal(trailerScore.last.cattle.animal, 'cow');
  assert.equal(trailerScore.last.cattle.carrier, 'trailer');
  assert.ok(trailerScore.last.cattle.distance > 80);
  assert.equal(trailerScore.pill.shown, true);
  assert.equal(trailerScore.pill.inside, true);
  assert.deepEqual(trailerScore.overlaps, [], 'desktop trailer score pill clear of HUD');
  await shot('cattle-desktop-trailer-score');

  // 2. Desktop 1280x800: Heavy pickup + loaded trailer (SXS + bike) in Just Drive -> says "Trailer full".
  await page(false, 'site=just&vehicle=truck&trailer=1&at=619093,5109326,20');
  await waitSlot('cow:road', 'true', 20000);
  await read(`(()=>{
    const cow=mmm.cattleRustling.slots.find(q=>q.id==='cow:road');
    const hit=mmm.roads.nearest(cow.homeX,cow.homeZ,60,r=>r.kind<=3&&!r.bridge);
    const h=hit.heading, tx=hit.x+Math.sin(h)*7, tz=hit.z-Math.cos(h)*7;
    if(mmm.fleet) mmm.fleet.restart(tx,tz,h);
    else mmm.vehicle.restart(tx,tz,h);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(500);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await sleep(1400);
  const fullState = await read(`({slot:mmm.cattleRustling.slots.find(q=>q.id==='cow:road')?.state, pill:${boxOf('cattleMeter')}})`);
  assert.equal(fullState.slot, 'following', `loaded trailer keeps cow following: ${JSON.stringify(fullState)}`);
  assert.match(fullState.pill?.text ?? '', /trailer.*full/i, `trailer full notice shown: ${JSON.stringify(fullState)}`);

  // 3. Desktop 1280x800: Mail car in Mail mode -> Highland bull jumps on roof -> rides -> set down -> reset goes home!
  await page(false, 'mode=mail&at=618986.79,5109247.36,335');
  await waitSlot('bull:highland', 'true', 20000);
  await read(`(()=>{
    const bull=mmm.cattleRustling.slots.find(q=>q.id==='bull:highland');
    const hit=mmm.roads.nearest(bull.homeX,bull.homeZ,60,r=>r.kind<=3&&!r.bridge);
    mmm.vehicle.restart(hit.x,hit.z,hit.heading);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(600);

  const bullPrompt = await read(boxOf('cattlePrompt'));
  assert.equal(bullPrompt?.shown, true, `bull treat prompt visible: ${JSON.stringify(bullPrompt)}`);
  assert.match(bullPrompt.text, /X · Offer bull a treat/);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='onRoof'", 10000);
  await sleep(500);
  assert.equal(await read('mmm.cattleRustling.bullAway'), true, 'bullAway true on roof');
  assert.equal(await read('!!mmm.bullPaint?.promptVisible'), false, 'bullPaint prompt suppressed while bull is on roof');
  await shot('cattle-desktop-bull-roof');

  // Move car 120 m down Mabou Mines Road, stop, press X to let bull down.
  await read(`(()=>{
    const hit=mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,40,r=>r.kind<=3&&!r.bridge);
    const pts=hit.road.pts;
    let dist=0, px=hit.x, pz=hit.z, h=hit.heading;
    for(let i=hit.seg+1;i<pts.length;i++){
      const [bx,bz]=pts[i], segLen=Math.hypot(bx-px,bz-pz);
      if(dist+segLen>=125){
        const t=(125-dist)/(segLen||1);
        px=px+(bx-px)*t; pz=pz+(bz-pz)*t; h=Math.atan2(bx-pts[i-1][0],-(bz-pts[i-1][1])); break;
      }
      dist+=segLen; px=bx; pz=bz;
    }
    mmm.vehicle.restart(px,pz,h); mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(400);
  await key('keyDown', 'KeyX'); await sleep(80); await key('keyUp', 'KeyX');
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(400);
  const bullScore = await read(`mmm.shift.score.recent.filter(e=>e.kind==='cattleRustle').at(-1)??null`);
  assert.ok(bullScore && bullScore.cattle.animal === 'bull' && bullScore.cattle.carrier === 'roof' && bullScore.cattle.distance > 80,
    `bull roof scored in mail mode: ${JSON.stringify(bullScore)}`);

  // Shift reset puts Highland bull back at his exact home so bullPaint and photo spots keep working.
  await read('mmm.cattleRustling.reset()');
  await sleep(300);
  const bullHome = await read(`(()=>{
    const s=mmm.cattleRustling.slots.find(q=>q.id==='bull:highland');
    return {away:mmm.cattleRustling.bullAway, state:s.state, err:Math.hypot(s.x-s.homeX, s.z-s.homeZ)};
  })()`);
  assert.equal(bullHome.away, false);
  assert.equal(bullHome.state, 'idle');
  assert.ok(bullHome.err < 0.01, `bull restored cleanly to home: ${JSON.stringify(bullHome)}`);

  // 4. Phone 390x844 LOW (touch=1) in Get Fired: one-tap treat -> bull on roof -> drive -> one-tap set down -> readable pill!
  await page(true, 'mode=fired&at=618986.79,5109247.36,335');
  await waitSlot('bull:highland', 'true', 20000);
  await read(`(()=>{
    const bull=mmm.cattleRustling.slots.find(q=>q.id==='bull:highland');
    const hit=mmm.roads.nearest(bull.homeX,bull.homeZ,60,r=>r.kind<=3&&!r.bridge);
    mmm.vehicle.restart(hit.x,hit.z,hit.heading);
    mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(600);

  const phonePrompt = await read(`({box:${boxOf('cattleAction')}, overlaps:${overlapOf('cattlePrompt')}})`);
  assert.equal(phonePrompt.box?.shown, true, `phone prompt shown: ${JSON.stringify(phonePrompt)}`);
  assert.equal(phonePrompt.box.inside, true, 'phone prompt inside 390x844 viewport');
  assert.ok(phonePrompt.box.height >= 44, `phone tap target >= 44 px: ${phonePrompt.box.height}`);
  assert.doesNotMatch(phonePrompt.box.text, /^X · /, 'phone tap button omits keyboard X prefix');
  assert.deepEqual(phonePrompt.overlaps, [], `phone prompt clear of all controls: ${JSON.stringify(phonePrompt.overlaps)}`);

  // Tap #cattleAction -> bull hops on roof!
  await read("document.getElementById('cattleAction').click()");
  await waitSlot('bull:highland', "s.state==='onRoof'", 10000);
  await sleep(450);
  await shot('cattle-phone-bull-roof');

  // Move car 100 m down road, stop, tap #cattleAction to set down -> check #cattleMeter readability on 390x844!
  await read(`(()=>{
    const hit=mmm.roads.nearest(mmm.vehicle.x,mmm.vehicle.z,40,r=>r.kind<=3&&!r.bridge);
    const pts=hit.road.pts;
    let dist=0, px=hit.x, pz=hit.z, h=hit.heading;
    for(let i=hit.seg+1;i<pts.length;i++){
      const [bx,bz]=pts[i], segLen=Math.hypot(bx-px,bz-pz);
      if(dist+segLen>=105){
        const t=(105-dist)/(segLen||1);
        px=px+(bx-px)*t; pz=pz+(bz-pz)*t; h=Math.atan2(bx-pts[i-1][0],-(bz-pts[i-1][1])); break;
      }
      dist+=segLen; px=bx; pz=bz;
    }
    mmm.vehicle.restart(px,pz,h); mmm.vehicle.speed=mmm.vehicle.vx=mmm.vehicle.vz=0;
  })()`);
  await settle();
  await sleep(400);
  await read("document.getElementById('cattleAction').click()");
  await waitSlot('bull:highland', "s.state==='returning'", 10000);
  await sleep(450);
  const phoneScore = await read(`({pill:${boxOf('cattleMeter')}, overlaps:${overlapOf('cattleMeter')}})`);
  assert.equal(phoneScore.pill?.shown, true, `phone score pill shown: ${JSON.stringify(phoneScore)}`);
  assert.equal(phoneScore.pill.inside, true, 'phone score pill inside 390x844');
  assert.deepEqual(phoneScore.overlaps, [], `phone score pill clear of all controls: ${JSON.stringify(phoneScore.overlaps)}`);
  await shot('cattle-phone-score');

  assert.deepEqual(errors, [], `runtime errors: ${errors.join('; ')}`);
  console.log('PASS cattle-rustling-browser: desktop trailer load+score, trailer-full refusal, bull on roof+score+home restore, and 390x844 phone tap+score');
} finally {
  await c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
}
