// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Drives a real known launch (the works-yard slipway ramp) and a real parked-car near miss on the real
// frame loop through real keyboard and touch controls:
// 1. Get Fired on desktop (1280x800): launch -> airtime, jump length, clean landing in ScoreStream + Get Fired points + pill.
// 2. Get Fired on desktop (1280x800): near miss past a standing parked car without contact -> nearMiss in ScoreStream + points + pill.
// 3. Get Fired on LOW phone (390x844): touch GO pedal launch -> readable pill inside viewport with zero overlap.
// 4. Mail mode (mode=mail) and Just Drive (site=just): launch emits events to ScoreStream and shows the pill.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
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
  if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r));
  return r.result.result.value;
};
const shot = async name => writeFileSync(`${out}/${name}.png`, Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
const CODES = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Space: 32 };
const key = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'Space' ? ' ' : code, windowsVirtualKeyCode: CODES[code] ?? 0 });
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
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle && !!window.mmm?.stuntScore && !!window.mmm?.yard");
  }
  assert.equal(ready, true, 'page settles');
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
  if (await read("!!document.getElementById('titleStart')")) {
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()");
    await sleep(400);
  }
}

const overlapExpr = `(()=>{
  const m=document.getElementById('stuntMeter');
  if(!m||m.hidden)return ['hidden'];
  const a=m.getBoundingClientRect();
  return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','firedHud','firedNote','phoneStatus','phoneTop','tcSteer','tcGo','tcBrake','tcReset','tcView','tcHorn','placesButton','driftMeter'].filter(id=>{
    const e=document.getElementById(id);if(!e||e.hidden||e.classList.contains('inPanel'))return false;
    const s=getComputedStyle(e),b=e.getBoundingClientRect();
    return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;
  });
})()`;

const pillBoxExpr = `(()=>{
  const m=document.getElementById('stuntMeter');
  if(!m)return null;
  const r=m.getBoundingClientRect(),s=getComputedStyle(m);
  return {hidden:m.hidden,shown:s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0,
    text:m.textContent,cls:m.className,fontSize:parseFloat(s.fontSize),
    inside:r.left>=0&&r.top>=0&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5,
    width:Math.round(r.width),height:Math.round(r.height),top:Math.round(r.top)};
})()`;

async function stageAtSlipway() {
  await read(`(async()=>{
    const {SLIP_RAMP:r}=await import('/src/yard-site.ts');
    const s=mmm.yard.site,p=s.world(-20,r.v),h=s.heading(-1,0);
    window.stuntLaunch={x:p.x,z:p.z,heading:h};
    mmm.vehicle.restart(p.x,p.z,h);
  })()`);
  let built = false;
  for (let i = 0; i < 160 && !built; i++) {
    await sleep(300);
    built = await read("document.documentElement.dataset.mmmReady === 'true' && mmm.yard.triangles > 0");
  }
  assert.equal(built, true, 'works yard loaded and built');
  await read(`mmm.yard.tidy();mmm.vehicle.restart(stuntLaunch.x,stuntLaunch.z,stuntLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.stuntScore.reset();`);
  await settle();
  await read(`mmm.vehicle.restart(stuntLaunch.x,stuntLaunch.z,stuntLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;`);
  await sleep(250);
}

async function runSlipwayJump(name, phone, pictures) {
  await stageAtSlipway();
  const beforeCount = await read('mmm.stuntScore.score.recent.filter(e=>e.kind==="airtime").length');
  let goPoint = null;
  if (phone) {
    goPoint = await read(`(()=>{const r=document.getElementById('tcGo').getBoundingClientRect();return {id:1,x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await touch('touchStart', [goPoint]);
  } else {
    await key('keyDown', 'ArrowUp');
  }

  let sawAirPill = null;
  let airShotTaken = false;
  let landedEvent = null;
  const deadline = Date.now() + 25000;
  try {
    while (Date.now() < deadline) {
      await sleep(80);
      const state = await read(`({
        air:mmm.vehicle.airborne,
        speed:mmm.vehicle.speed,
        pill:${pillBoxExpr},
        events:mmm.stuntScore.score.recent.filter(e=>e.kind==='airtime')
      })`);
      if (state.air && state.pill?.shown && /^AIR/.test(state.pill.text)) {
        sawAirPill = state.pill;
        if (pictures && !airShotTaken) {
          await shot(`stunt-${name}-air`);
          assert.deepEqual(await read(overlapExpr), [], `${name}: live AIR pill overlaps no HUD piece`);
          airShotTaken = true;
        }
      }
      if (state.events.length > beforeCount) {
        landedEvent = state.events.at(-1);
        break;
      }
    }
  } finally {
    if (phone) await touch('touchEnd', []);
    else await key('keyUp', 'ArrowUp');
  }

  assert.ok(landedEvent, `${name}: slipway launch emitted airtime event`);
  assert.ok(landedEvent.jump.seconds >= 0.45, `${name}: airtime ${landedEvent.jump.seconds}`);
  assert.ok(landedEvent.jump.length >= 6, `${name}: jump length ${landedEvent.jump.length}`);
  assert.equal(landedEvent.jump.clean, true, `${name}: clean landing ${JSON.stringify(landedEvent.jump)}`);
  assert.equal(landedEvent.jump.wheelsDown, true, `${name}: all wheels down`);

  const landPill = await read(pillBoxExpr);
  assert.ok(landPill?.shown, `${name}: landed stunt pill visible`);
  assert.match(landPill.text, /^AIR\d+\.\d s · \d+ m · CLEAN$/, `${name}: pill text "${landPill.text}"`);
  assert.equal(landPill.inside, true, `${name}: pill inside viewport`);
  assert.ok(landPill.fontSize >= 11, `${name}: readable font size ${landPill.fontSize}`);
  assert.deepEqual(await read(overlapExpr), [], `${name}: landed pill overlaps no HUD piece`);
  if (pictures) await shot(`stunt-${name}-land`);
  console.log(name, 'jump', JSON.stringify({ sawAirPill: sawAirPill?.text ?? null, landPill: landPill.text, jump: landedEvent.jump }));
  return landedEvent;
}

async function runNearMiss(name, pictures) {
  // Find a standing parked car with a clear 45 m straight lane beside it (gap ~0.55 m edge-to-edge) on ordinary ground.
  const setup = await read(`(()=>{
    const {yard,vehicle:v,stuntScore:ss,terrain,roads}=mmm;
    const solids=yard.parkedSolids;
    const r=v.spec.envelope.radius;
    const clearOfOthers=(x,z,skip)=>{
      for(let i=0;i<solids.length;i++){
        if(i===skip)continue;
        if(Math.hypot(solids[i].x-x,solids[i].z-z)<6.5)return false;
      }
      return true;
    };
    for(let i=0;i<solids.length;i++){
      const s=solids[i];
      for(const dir of [0,Math.PI]){
        const h=s.heading+dir,fx=Math.sin(h),fz=-Math.cos(h),rx=Math.cos(h),rz=Math.sin(h);
        for(const side of [-1,1]){
          const lat=side*(s.halfWidth+r+0.55);
          let ok=true;
          for(let d=-26;d<=14;d+=4){
            const px=s.x+fx*d+rx*lat,pz=s.z+fz*d+rz*lat;
            const surf=terrain.surfaceAt(px,pz);
            if(!surf||!clearOfOthers(px,pz,i)){ok=false;break;}
          }
          if(!ok)continue;
          const x0=s.x-fx*26+rx*lat,z0=s.z-fz*26+rz*lat;
          // Ensure car is not blocked by yard buildings/stocks along the path
          const p0={x:x0,z:z0,heading:h,y:terrain.heightAt(x0,z0)??0,spec:v.spec};
          const p1={x:s.x+fx*12+rx*lat,z:s.z+fz*12+rz*lat,heading:h,y:terrain.heightAt(s.x+fx*12+rx*lat,s.z+fz*12+rx*0+rz*lat)??0,spec:v.spec};
          if(!yard.allowsBody(p0,v.spec,p0.y)||!yard.allowsBody(p1,v.spec,p1.y))continue;
          window.nearMissQA={x:x0,z:z0,heading:h,target:{x:s.x,z:s.z}};
          return window.nearMissQA;
        }
      }
    }
    return null;
  })()`);
  assert.ok(setup, `${name}: found a parked car with a clear pass lane`);
  await read(`mmm.vehicle.restart(nearMissQA.x,nearMissQA.z,nearMissQA.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;`);
  await settle();
  await read(`mmm.vehicle.restart(nearMissQA.x,nearMissQA.z,nearMissQA.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.vehicle.vx=16*Math.sin(nearMissQA.heading);mmm.vehicle.vz=-16*Math.cos(nearMissQA.heading);mmm.vehicle.speed=16;`);
  const beforeCount = await read('mmm.stuntScore.score.recent.filter(e=>e.kind==="nearMiss").length');

  await key('keyDown', 'ArrowUp');
  let ev = null;
  const deadline = Date.now() + 8000;
  try {
    while (Date.now() < deadline) {
      await sleep(50);
      const list = await read('mmm.stuntScore.score.recent.filter(e=>e.kind==="nearMiss")');
      if (list.length > beforeCount) { ev = list.at(-1); break; }
    }
  } finally {
    await key('keyUp', 'ArrowUp');
  }
  assert.ok(ev, `${name}: close pass emitted nearMiss event`);
  assert.equal(ev.nearMiss.target, 'parked');
  assert.ok(ev.nearMiss.clearance > 0.02 && ev.nearMiss.clearance <= 1.15, `${name}: clearance ${ev.nearMiss.clearance}`);
  const pill = await read(pillBoxExpr);
  assert.ok(pill?.shown, `${name}: near-miss pill visible`);
  assert.match(pill.text, /^NEAR MISS\d+\.\d m · \d+ km\/h$/, `${name}: near-miss pill "${pill.text}"`);
  assert.equal(pill.inside, true);
  assert.deepEqual(await read(overlapExpr), [], `${name}: near-miss pill overlaps no HUD piece`);
  if (pictures) await shot(`stunt-${name}-nearmiss`);
  console.log(name, 'nearMiss', JSON.stringify({ pill: pill.text, nearMiss: ev.nearMiss }));
  return ev;
}

try {
  await c.send('Runtime.enable');
  await c.send('Page.enable');

  // 1. Desktop Get Fired: jump + clean landing + near miss
  await page(false, 'mode=fired');
  await runSlipwayJump('desktop', false, true);
  const firedJump = await read(`({
    streamCount:mmm.shift.score.recent.filter(e=>e.kind==='airtime').length,
    points:mmm.fired.book.kinds.get('airtime')?.points??0,
    hud:document.getElementById('firedHud').textContent
  })`);
  assert.ok(firedJump.streamCount >= 1 && firedJump.points > 0, `desktop Get Fired scored jump: ${JSON.stringify(firedJump)}`);
  assert.match(firedJump.hud, /Off the ground · clean/, `Get Fired HUD names clean jump: ${firedJump.hud}`);

  await runNearMiss('desktop', true);
  const firedNear = await read(`({
    streamCount:mmm.shift.score.recent.filter(e=>e.kind==='nearMiss').length,
    points:mmm.fired.book.kinds.get('nearMiss')?.points??0,
    total:mmm.fired.book.total
  })`);
  assert.ok(firedNear.streamCount >= 1 && firedNear.points > 0, `desktop Get Fired scored near miss: ${JSON.stringify(firedNear)}`);

  // 2. LOW Phone (390x844) Get Fired: touch launch + readable pill
  await page(true, 'mode=fired');
  await runSlipwayJump('phone', true, true);
  const phonePts = await read("mmm.fired.book.kinds.get('airtime')?.points??0");
  assert.ok(phonePts > 0, `phone Get Fired scored jump: ${phonePts}`);

  // 3. Mail mode: works and records into shift.score without Get Fired HUD
  await page(false, 'mode=mail');
  await runSlipwayJump('mail', false, false);
  assert.equal(await read('mmm.fired'), null);
  assert.ok(await read("mmm.shift.score.recent.filter(e=>e.kind==='airtime').length >= 1"), 'mail mode records airtime in shift.score');

  // 4. Just Drive: works and records into stuntScore.score + shows pill
  await page(false, 'site=just', 'localhost');
  assert.equal(await read('mmm.gameMode'), 'explore');
  await runSlipwayJump('justdrive', false, true);
  assert.ok(await read("mmm.stuntScore.score.recent.filter(e=>e.kind==='airtime').length >= 1"), 'Just Drive records airtime in ScoreStream');

  assert.deepEqual(errors, [], `runtime exceptions: ${errors.join('\n')}`);
  console.log('PASS stunt-score: desktop and 390x844 phone launches, clean landing, parked-car near miss, Get Fired, Mail mode and Just Drive');
} finally {
  c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
}
