// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Drives real known launches, a real parked-car near miss and real Mabou Mines Road washboard on the real
// frame loop through real keyboard and touch controls:
// 1. Get Fired on desktop (1280x800):
//    - Kicker Field slip-small launch -> clean landing (clean: true, zero suspension damage) + green pill + Get Fired points.
//    - Works-yard slipway launch -> hard landing (clean: false, no CLEAN contradiction with shock damage) + pill.
//    - Parked-car near miss -> nearMiss in ScoreStream + Get Fired points + amber pill.
//    - Real baked Mabou Mines Road washboard drive -> 0 jump events.
// 2. Get Fired on LOW phone (390x844): touch GO pedal launch on slip-small -> readable clean pill inside viewport with zero overlap.
// 3. Mail mode (mode=mail): launch + parked-car near miss emit events to shift.score without Get Fired HUD.
// 4. Just Drive (site=just): launch + parked-car near miss emit events to stuntScore.score + show pill.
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
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&park=test&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle && !!window.mmm?.stuntScore && !!window.mmm?.yard && !!window.mmm?.stuntPark");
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
  return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','firedHud','firedNote','phoneStatus','phoneTop','tcSteer','tcGo','tcBrake','tcReset','tcView','tcHorn','placesButton','driftMeter','mailCannon'].filter(id=>{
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

async function stageAtCleanJump() {
  await read(`(async()=>{
    const p=mmm.stuntPark.pieces.find(q=>q.placement.piece.id==='gap-4');
    const start=p.world(-15,0);
    window.stuntLaunch={x:start.x,z:start.z,heading:p.placement.heading};
    mmm.vehicle.restart(start.x,start.z,p.placement.heading);
  })()`);
  await settle();
  await read(`mmm.vehicle.restart(stuntLaunch.x,stuntLaunch.z,stuntLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.vehicle.touchSpeedLimit=false;mmm.stuntScore.reset();mmm.shift?.damage?.reset?.();`);
  await sleep(250);
}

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
  await read(`mmm.yard.tidy();mmm.vehicle.restart(stuntLaunch.x,stuntLaunch.z,stuntLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.stuntScore.reset();mmm.shift?.damage?.reset?.();`);
  await settle();
  await read(`mmm.vehicle.restart(stuntLaunch.x,stuntLaunch.z,stuntLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;`);
  await sleep(250);
}

async function runLaunch(name, { phone, pictures, expectClean, checkDamage = false, stage }) {
  await stage();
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
      await sleep(70);
      const state = await read(`({
        air:mmm.vehicle.airborne,
        speed:mmm.vehicle.speed,
        pill:${pillBoxExpr},
        overlaps:${overlapExpr},
        events:mmm.stuntScore.score.recent.filter(e=>e.kind==='airtime')
      })`);
      if (state.air && state.pill?.shown && /^AIR/.test(state.pill.text)) {
        sawAirPill = state.pill;
        assert.deepEqual(state.overlaps, [], `${name}: live AIR pill overlaps no HUD piece`);
        if (pictures && !airShotTaken) {
          await shot(`stunt-${name}-air`);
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

  assert.ok(landedEvent, `${name}: launch emitted airtime event`);
  assert.ok(landedEvent.jump.seconds >= 0.45, `${name}: airtime ${landedEvent.jump.seconds}`);
  assert.ok(landedEvent.jump.length >= 6, `${name}: jump length ${landedEvent.jump.length}`);
  assert.equal(landedEvent.jump.clean, expectClean, `${name}: clean=${expectClean} ${JSON.stringify(landedEvent.jump)}`);
  if (expectClean) {
    assert.equal(landedEvent.jump.wheelsDown, true, `${name}: all wheels down`);
  }
  if (checkDamage) {
    const damageInfo = await read("({ hasItems: Array.isArray(mmm.shift?.damage?.items), items: mmm.shift?.damage?.items ?? [] })");
    assert.equal(damageInfo.hasItems, true, `${name}: shift.damage.items exists`);
    const hasShock = damageInfo.items.some(d => d.id === 'shock');
    if (expectClean) assert.equal(hasShock, false, `${name}: clean landing caused zero shock repair (${JSON.stringify(damageInfo.items)})`);
    else assert.equal(hasShock, true, `${name}: hard slipway landing incurred shock repair (${JSON.stringify(damageInfo.items)})`);
  }

  const landPill = await read(pillBoxExpr);
  assert.ok(landPill?.shown, `${name}: landed stunt pill visible`);
  if (expectClean) {
    assert.match(landPill.text, /^AIR\d+\.\d s · \d+ m · CLEAN$/, `${name}: clean pill text "${landPill.text}"`);
  } else {
    assert.match(landPill.text, /^AIR\d+\.\d s · \d+ m$/, `${name}: hard-landing pill text "${landPill.text}"`);
  }
  assert.equal(landPill.inside, true, `${name}: pill inside viewport`);
  assert.ok(landPill.fontSize >= 11, `${name}: readable font size ${landPill.fontSize}`);
  assert.deepEqual(await read(overlapExpr), [], `${name}: landed pill overlaps no HUD piece`);
  if (pictures) await shot(`stunt-${name}-land`);
  console.log(name, 'jump', JSON.stringify({ sawAirPill: sawAirPill?.text ?? null, landPill: landPill.text, jump: landedEvent.jump }));
  return landedEvent;
}

async function runNearMiss(name, pictures) {
  // Ensure works yard is loaded (parked vehicles live in the yard lot).
  await read(`(async()=>{
    const s=mmm.yard.site,p=s.world(0,-20),h=s.heading(1,0);
    mmm.vehicle.restart(p.x,p.z,h);
  })()`);
  let built = false;
  for (let i = 0; i < 160 && !built; i++) {
    await sleep(300);
    built = await read("document.documentElement.dataset.mmmReady === 'true' && mmm.yard.triangles > 0 && mmm.yard.parkedSolids.length > 0");
  }
  assert.equal(built, true, `${name}: works yard parked cars loaded`);

  const setup = await read(`(()=>{
    const {yard,vehicle:v,terrain}=mmm;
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
          const p0={x:x0,z:z0,heading:h,y:terrain.heightAt(x0,z0)??0,spec:v.spec};
          const p1={x:s.x+fx*12+rx*lat,z:s.z+fz*12+rz*lat,heading:h,y:terrain.heightAt(s.x+fx*12+rx*lat,s.z+fz*12+rz*lat)??0,spec:v.spec};
          if(!yard.allowsBody(p0,v.spec,p0.y)||!yard.allowsBody(p1,v.spec,p1.y))continue;
          window.nearMissQA={x:x0,z:z0,heading:h,target:{x:s.x,z:s.z}};
          return window.nearMissQA;
        }
      }
    }
    return null;
  })()`);
  assert.ok(setup, `${name}: found a parked car with a clear pass lane`);
  await read(`mmm.yard.tidy();mmm.vehicle.restart(nearMissQA.x,nearMissQA.z,nearMissQA.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;`);
  await settle();
  await read(`mmm.stuntScore.reset();mmm.vehicle.restart(nearMissQA.x,nearMissQA.z,nearMissQA.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.vehicle.vx=16*Math.sin(nearMissQA.heading);mmm.vehicle.vz=-16*Math.cos(nearMissQA.heading);mmm.vehicle.speed=16;`);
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

async function runRealWashboard(name) {
  // Place car on real baked Mabou Mines Road washboard and drive full throttle for 3.5 s: must score 0 jumps.
  const placed = await read(`(()=>{
    const r=mmm.roads.roads.find(r=>r.name==='Mabou Mines Road');
    if(!r||r.pts.length<6)return null;
    const i=Math.floor(r.pts.length*0.25);
    const [x0,z0]=r.pts[i],[x1,z1]=r.pts[i+1];
    const h=Math.atan2(x1-x0,-(z1-z0));
    mmm.vehicle.restart(x0,z0,h);
    return {x:x0,z:z0,h};
  })()`);
  assert.ok(placed, `${name}: found real baked Mabou Mines Road`);
  await settle();
  await read(`mmm.vehicle.restart(${placed.x},${placed.z},${placed.h});mmm.vehicle.assist=0.6;mmm.stuntScore.reset();`);
  const beforeCount = await read('mmm.stuntScore.score.recent.filter(e=>e.kind==="airtime").length');
  let sawWashboard = false;
  await key('keyDown', 'ArrowUp');
  try {
    for (let i = 0; i < 35; i++) {
      await sleep(100);
      const wb = await read(`!!mmm.terrain.surfaceAt(mmm.vehicle.x,mmm.vehicle.z)?.washboard`);
      if (wb) sawWashboard = true;
    }
  } finally {
    await key('keyUp', 'ArrowUp');
  }
  const afterCount = await read('mmm.stuntScore.score.recent.filter(e=>e.kind==="airtime").length');
  assert.equal(sawWashboard, true, `${name}: drove on real Mabou Mines Road washboard`);
  assert.equal(afterCount, beforeCount, `${name}: real washboard produced 0 jump events`);
  console.log(name, 'washboard', JSON.stringify({ sawWashboard, jumps: afterCount - beforeCount }));
}

async function checkThreePillStack(label, width, height, phone) {
  await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: phone });
  await sleep(120);
  const res = await read(`(()=>{
    const d=document.getElementById('driftMeter'), mc=document.getElementById('mailCannon'), st=document.getElementById('stuntMeter');
    if(!d||!mc||!st) return { missing: [!d&&'driftMeter',!mc&&'mailCannon',!st&&'stuntMeter'].filter(Boolean) };
    const prevD=d.hidden, origDriftUpdate=mmm.driftFeedback.update;
    // Keep #driftMeter visible (with its original bar/text children intact) while exercising one real production mmm.frame().
    const span=d.querySelector('span:last-child');
    const prevSpan=span?span.textContent:null;
    if(span&&!span.textContent) span.textContent='24° · 18 m';
    mmm.mailCannonFeedback.reset();
    mmm.driftFeedback.update=function(){ d.hidden=false; };
    try {
      const t=(mmm.shift.elapsed/60)+0.5;
      mmm.shift.score.report({ kind:'mailCannon', place:'route', speed:16, time:t, mailCannon:{ distance:18, speed:16, hit:'clean', target:0 } });
      mmm.stuntScore.feedback.showEvent({ kind:'airtime', place:'route', speed:16, time:t, jump:{ seconds:0.6, length:10, peak:1.0, speed:16, clean:true, wheelsDown:true, roll:1, pitch:2, x0:0, z0:0, x1:10, z1:0 } });
      // Production frame must reveal #mailCannon BEFORE #stuntMeter reads it, avoiding any first-frame overlap.
      mmm.frame(performance.now()+16);
      const box=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,w:r.width,h:r.height,hidden:el.hidden};};
      const boxes={ drift:box(d), cannon:box(mc), stunt:box(st) };
      const overlap=(a,b)=>a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;
      const pairs=[];
      if(overlap(boxes.drift,boxes.cannon)) pairs.push('drift-cannon');
      if(overlap(boxes.drift,boxes.stunt)) pairs.push('drift-stunt');
      if(overlap(boxes.cannon,boxes.stunt)) pairs.push('cannon-stunt');
      const ordered = boxes.drift.bottom <= boxes.cannon.top + 0.5 && boxes.cannon.bottom <= boxes.stunt.top + 0.5;
      return { boxes, pairs, ordered, inside: Object.values(boxes).every(b=>!b.hidden&&b.w>0&&b.h>0&&b.top>=0&&b.bottom<=innerHeight+.5&&b.left>=0&&b.right<=innerWidth+.5) };
    } finally {
      mmm.driftFeedback.update=origDriftUpdate;
      d.hidden=prevD;
      if(span&&prevSpan!==null) span.textContent=prevSpan;
      mmm.mailCannonFeedback.reset();
    }
  })()`);
  assert.ok(!res.missing, `${label}: all three pills exist (${JSON.stringify(res.missing)})`);
  assert.equal(res.inside, true, `${label}: all three pills visible inside viewport (${JSON.stringify(res.boxes)})`);
  assert.deepEqual(res.pairs, [], `${label}: zero pairwise overlap (${JSON.stringify(res.boxes)})`);
  assert.equal(res.ordered, true, `${label}: stack order drift -> cannon -> stunt (${JSON.stringify(res.boxes)})`);
  console.log(label, 'three-pill stack', JSON.stringify(res.boxes));
}

try {
  await c.send('Runtime.enable');
  await c.send('Page.enable');

  // 1. Desktop Get Fired: smooth clean jump (gap-4 landing ramp), hard landing (slipway), near miss, real Mabou Mines washboard
  await page(false, 'mode=fired');
  await runLaunch('desktop', { phone: false, pictures: true, expectClean: true, checkDamage: true, stage: stageAtCleanJump });
  const firedJump = await read(`({
    streamCount:mmm.shift.score.recent.filter(e=>e.kind==='airtime').length,
    points:mmm.fired.book.kinds.get('airtime')?.points??0,
    hud:document.getElementById('firedHud').textContent
  })`);
  assert.ok(firedJump.streamCount >= 1 && firedJump.points > 0, `desktop Get Fired scored clean jump: ${JSON.stringify(firedJump)}`);
  assert.match(firedJump.hud, /Off the ground · clean/, `Get Fired HUD names clean jump: ${firedJump.hud}`);

  await runLaunch('desktop-hard', { phone: false, pictures: false, expectClean: false, checkDamage: true, stage: stageAtSlipway });

  await runNearMiss('desktop', true);
  const firedNear = await read(`({
    streamCount:mmm.shift.score.recent.filter(e=>e.kind==='nearMiss').length,
    points:mmm.fired.book.kinds.get('nearMiss')?.points??0,
    total:mmm.fired.book.total
  })`);
  assert.ok(firedNear.streamCount >= 1 && firedNear.points > 0, `desktop Get Fired scored near miss: ${JSON.stringify(firedNear)}`);

  await runRealWashboard('desktop-mines');
  await checkThreePillStack('desktop-1280x800', 1280, 800, false);

  // 2. LOW Phone (390x844) Get Fired: touch launch on gap-4 -> clean landing + zero shock damage + readable pill
  await page(true, 'mode=fired');
  await runLaunch('phone', { phone: true, pictures: true, expectClean: true, checkDamage: true, stage: stageAtCleanJump });
  const phonePts = await read("mmm.fired.book.kinds.get('airtime')?.points??0");
  assert.ok(phonePts > 0, `phone Get Fired scored clean jump: ${phonePts}`);
  await checkThreePillStack('phone-390x844', 390, 844, true);
  await checkThreePillStack('phone-844x390', 844, 390, true);

  // 3. Mail mode: clean launch + parked-car near miss in shift.score without Get Fired HUD
  await page(false, 'mode=mail');
  await runLaunch('mail', { phone: false, pictures: false, expectClean: true, stage: stageAtCleanJump });
  assert.equal(await read('mmm.fired'), null);
  assert.ok(await read("mmm.shift.score.recent.filter(e=>e.kind==='airtime').length >= 1"), 'mail mode records airtime in shift.score');
  await runNearMiss('mail', false);
  assert.ok(await read("mmm.shift.score.recent.filter(e=>e.kind==='nearMiss').length >= 1"), 'mail mode records nearMiss in shift.score');

  // 4. Just Drive: clean launch + parked-car near miss in stuntScore.score + pill
  await page(false, 'site=just', 'localhost');
  assert.equal(await read('mmm.gameMode'), 'explore');
  await runLaunch('justdrive', { phone: false, pictures: true, expectClean: true, stage: stageAtCleanJump });
  assert.ok(await read("mmm.stuntScore.score.recent.filter(e=>e.kind==='airtime').length >= 1"), 'Just Drive records airtime in ScoreStream');
  await runNearMiss('justdrive', false);
  assert.ok(await read("mmm.stuntScore.score.recent.filter(e=>e.kind==='nearMiss').length >= 1"), 'Just Drive records nearMiss in ScoreStream');

  assert.deepEqual(errors, [], `runtime exceptions: ${errors.join('\n')}`);
  console.log('PASS stunt-score: clean and hard launches, parked-car near miss in Get Fired/Mail/Just Drive, real Mabou Mines Road washboard, desktop and 390x844 phone');
} finally {
  c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
}
