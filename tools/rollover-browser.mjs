// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Drives a real half-on works-yard slipway launch on real baked Mabou terrain:
// 1. Desktop (1280x800, Get Fired):
//    - Car launches tilted off the edge of SLIP_RAMP and rolls onto its side/roof.
//    - Engine does nothing while flipped; stays over with no forced reset after waiting > 3 s.
//    - Emits exactly one rollover score event, never a clean jump landing, and awards Get Fired points.
//    - #rolloverPrompt is visible, readable and clear of all HUD pieces; captures desktop flipped picture.
//    - Pressing R flips the car upright on the same spot, hides prompt, and restores normal driving; captures desktop upright picture.
// 2. Phone (390x844, LOW, touch=1, Get Fired):
//    - Launches via touch GO pedal, rolls over, shows readable #rolloverPrompt with >= 56 px FLIP ME button
//      and swaps #tcReset to FLIP, with zero overlap against phone HUD/controls; captures phone flipped picture.
//    - Tapping #rolloverFlip puts the car upright on the same spot, restores RESET, and restores driving; captures phone upright picture.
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
const CODES = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, Space: 32, KeyR: 82 };
const key = (type, code) => c.send('Input.dispatchKeyEvent', {
  type,
  code,
  key: code === 'KeyR' ? 'r' : code === 'Space' ? ' ' : code,
  windowsVirtualKeyCode: CODES[code] ?? 0,
});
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

async function page(phone, query) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&scene=0&day=1&run=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = '127.0.0.1';
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle && !!window.mmm?.yard && !!window.mmm?.stuntScore && !!window.mmm?.rolloverFeedback");
  }
  assert.equal(ready, true, 'page settles');
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
  if (await read("!!document.getElementById('titleStart')")) {
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()");
    await sleep(400);
  }
}

const promptBoxExpr = `(()=>{
  const p=document.getElementById('rolloverPrompt'), b=document.getElementById('rolloverFlip');
  if(!p||!b)return null;
  const pr=p.getBoundingClientRect(), br=b.getBoundingClientRect(), ps=getComputedStyle(p), bs=getComputedStyle(b);
  return {
    hidden:p.hidden,
    shown:ps.display!=='none'&&ps.visibility!=='hidden'&&pr.width>0&&pr.height>0,
    text:p.textContent,
    buttonText:b.textContent,
    buttonHeight:Math.round(br.height),
    buttonWidth:Math.round(br.width),
    buttonCenter:{x:br.x+br.width/2,y:br.y+br.height/2},
    fontSize:parseFloat(bs.fontSize),
    inside:pr.left>=0&&pr.top>=0&&pr.right<=innerWidth+.5&&pr.bottom<=innerHeight+.5,
    rect:{left:Math.round(pr.left),top:Math.round(pr.top),right:Math.round(pr.right),bottom:Math.round(pr.bottom)},
  };
})()`;

const overlapExpr = `(()=>{
  const p=document.getElementById('rolloverPrompt');
  if(!p||p.hidden)return ['hidden'];
  const a=p.getBoundingClientRect();
  return ['hud','shiftHud','stopHint','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','firedHud','firedNote','phoneStatus','phoneTop','tcSteer','tcGo','tcBrake','tcReset','tcView','tcHorn','placesButton','driftMeter','mailCannon','stuntMeter'].filter(id=>{
    const e=document.getElementById(id);if(!e||e.hidden||e.classList.contains('inPanel'))return false;
    const s=getComputedStyle(e),b=e.getBoundingClientRect();
    return s.display!=='none'&&s.visibility!=='hidden'&&b.width>0&&b.height>0&&a.top<b.bottom&&b.top<a.bottom&&a.left<b.right&&b.left<a.right;
  });
})()`;

async function stageBadJump(phone) {
  await read(`(async()=>{
    const {SLIP_RAMP:r}=await import('/src/yard-site.ts');
    // Clean works-yard concrete slipway run-up: +0.6 m left of centre so the car clears the lip sideways without clipping the timber fender.
    const s=mmm.yard.site, p=s.world(-18, r.v + 0.6), h=s.heading(-1, 0);
    window.rollLaunch={x:p.x,z:p.z,heading:h};
    mmm.vehicle.restart(p.x,p.z,h);
  })()`);
  let built = false;
  for (let i = 0; i < 160 && !built; i++) {
    await sleep(300);
    built = await read("document.documentElement.dataset.mmmReady === 'true' && mmm.yard.triangles > 0");
  }
  assert.equal(built, true, 'works yard loaded and built');
  await read(`mmm.yard.tidy();mmm.vehicle.restart(rollLaunch.x,rollLaunch.z,rollLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.vehicle.touchSpeedLimit=false;mmm.stuntScore.reset();mmm.rolloverFeedback.reset();mmm.shift?.damage?.reset?.();`);
  await settle();
  await read(`mmm.vehicle.restart(rollLaunch.x,rollLaunch.z,rollLaunch.heading);mmm.vehicle.assist=0;mmm.vehicle.steerAngle=0;mmm.vehicle.touchSpeedLimit=false;`);
  await sleep(250);
}

async function runCase(name, { phone }) {
  await page(phone, 'mode=fired&boss=0');
  await stageBadJump(phone);
  const touchPts = phone
    ? await read(`(()=>{
        const p=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width};};
        const st=p('tcTrack'), go=p('tcGo'), br=p('tcBrake');
        const range=Math.max(80, st.w*0.48);
        return {
          steerCenter:{id:1,x:st.x,y:st.y},
          steerRight:{id:1,x:st.x+range,y:st.y},
          steerLeft:{id:1,x:st.x-range,y:st.y},
          go:{id:2,x:go.x,y:go.y},
          brake:{id:3,x:br.x,y:br.y},
        };
      })()`)
    : null;
  const goPoint = touchPts?.go ?? null;

  if (phone) await touch('touchStart', [touchPts.steerCenter, touchPts.go]);
  else await key('keyDown', 'ArrowUp');

  let flippedState = null;
  let chordArmedAt = 0;
  let flickedAt = 0;
  let flicked = false;
  let countered = false;
  let released = false;
  let diag = { maxRoll: 0, maxPitch: 0, maxSpeed: 0, maxLat: 0, sawAir: false, flicked: false, driftSeen: false, last: null };
  const deadline = Date.now() + 25000;
  try {
    while (Date.now() < deadline) {
      await sleep(10);
      const st = await read(`(()=>{
        const uv=mmm.yard.site.local(mmm.vehicle.x,mmm.vehicle.z);
        const fx=Math.sin(mmm.vehicle.heading), fz=-Math.cos(mmm.vehicle.heading);
        const rx=Math.cos(mmm.vehicle.heading), rz=Math.sin(mmm.vehicle.heading);
        return {
          flipped:mmm.vehicle.flipped,
          settled:mmm.vehicle.rollover.settled,
          pose:mmm.vehicle.rollover.targetPose,
          roll:mmm.vehicle.roll,
          pitch:mmm.vehicle.pitch,
          air:mmm.vehicle.airborne,
          drift:mmm.vehicle.drift.active,
          y:mmm.vehicle.y,
          vy:mmm.vehicle.vy,
          rootY:mmm.vehicle.car.root.position.y,
          speed:Math.hypot(mmm.vehicle.vx,mmm.vehicle.vz),
          vl:mmm.vehicle.vx*rx+mmm.vehicle.vz*rz,
          vf:mmm.vehicle.vx*fx+mmm.vehicle.vz*fz,
          over:mmm.vehicle.rollover.overSeconds,
          rollEvents:mmm.stuntScore.score.recent.filter(e=>e.kind==='rollover'),
          airEvents:mmm.stuntScore.score.recent.filter(e=>e.kind==='airtime'),
          firedTotal:mmm.fired?.book?.total??0,
          uv,
          along:-67-uv.u,
        };
      })()`);
      // Kick into a right drift on the 17.2 m concrete slipway, then counter-steer left at a fixed ramp
      // position (immune to frame-rate jitter under load) so the car clears the lip sideways and rolls onto its roof.
      // On phone, arm the GO+BRAKE chord while steering straight at along=6.2 (gives >200 ms before along=10.2)
      // before sliding to steerRight at along=10.2, then lift brake and counter-steer left at along=12.8.
      if (phone && !chordArmedAt && st.along >= 6.2 && !st.air) {
        chordArmedAt = Date.now();
        await touch('touchStart', [touchPts.steerCenter, touchPts.go, touchPts.brake]);
      }
      const flickAlong = phone ? 10.2 : 10.8;
      const counterAlong = phone ? 12.8 : 13.6;
      if (!flicked && st.along >= flickAlong && (!phone || (chordArmedAt > 0 && Date.now() - chordArmedAt >= 165)) && !st.air) {
        flicked = true;
        flickedAt = Date.now();
        diag.flicked = true;
        if (phone) {
          await touch('touchMove', [touchPts.steerRight, touchPts.go, touchPts.brake]);
        } else {
          await key('keyDown', 'ArrowRight');
          await key('keyDown', 'Space');
        }
      }
      if (flicked && !countered && (st.along >= counterAlong || Date.now() - flickedAt >= 260) && !st.air) {
        countered = true;
        if (phone) {
          await Promise.all([
            touch('touchEnd', [touchPts.brake]),
            touch('touchMove', [touchPts.steerLeft, touchPts.go]),
          ]);
        } else {
          await key('keyUp', 'Space');
          await key('keyUp', 'ArrowRight');
          await key('keyDown', 'ArrowLeft');
        }
      }
      if (flicked && st.air && !released) {
        released = true;
        // Release controls in mid-air so we only coast to a bad landing.
        if (phone) await touch('touchEnd', []);
        else {
          await key('keyUp', 'Space');
          await key('keyUp', 'ArrowRight');
          await key('keyUp', 'ArrowLeft');
          await key('keyUp', 'ArrowUp');
        }
      }
      if (st.air) {
        diag.airMaxLat = Math.max(diag.airMaxLat ?? 0, Math.abs(st.vl));
        diag.airMinVy = Math.min(diag.airMinVy ?? 0, st.vy);
        if (st.airEvents.length === 0) {
          diag.jump1MaxLat = Math.max(diag.jump1MaxLat ?? 0, Math.abs(st.vl));
          diag.jump1MinVy = Math.min(diag.jump1MinVy ?? 0, st.vy);
        }
      }
      diag.maxRoll = Math.max(diag.maxRoll, Math.abs(st.roll));
      diag.maxPitch = Math.max(diag.maxPitch, Math.abs(st.pitch));
      diag.maxSpeed = Math.max(diag.maxSpeed, st.speed);
      diag.maxLat = Math.max(diag.maxLat, Math.abs(st.vl));
      if (st.air) diag.sawAir = true;
      if (st.drift) diag.driftSeen = true;
      diag.last = st;
      if (st.flipped && st.settled && st.rollEvents.length >= 1) {
        flippedState = st;
        break;
      }
    }
  } finally {
    if (phone) {
      if (!released) await touch('touchEnd', []);
    } else {
      await key('keyUp', 'Space');
      await key('keyUp', 'ArrowRight');
      await key('keyUp', 'ArrowLeft');
      await key('keyUp', 'ArrowUp');
    }
  }

  assert.ok(flippedState, `${name}: car rolled over and settled from half-ramp launch (diag=${JSON.stringify(diag)})`);
  assert.equal(flippedState.flipped, true);
  assert.equal(flippedState.rollEvents.length, 1, `${name}: exactly one rollover score event`);
  assert.ok(flippedState.firedTotal > 0, `${name}: Get Fired scored the rollover (${flippedState.firedTotal})`);
  assert.ok(flippedState.rootY > flippedState.y + 0.75, `${name}: rolled car lifted above ground (rootY=${flippedState.rootY}, y=${flippedState.y})`);
  for (const a of flippedState.airEvents) {
    assert.equal(a.jump.clean, false, `${name}: rolled jump is never a clean landing`);
  }

  // Engine does nothing while flipped: hold throttle for 700 ms and verify car stays still.
  const posWhileOver = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})');
  if (phone) await touch('touchStart', [goPoint]);
  else await key('keyDown', 'ArrowUp');
  await sleep(700);
  if (phone) await touch('touchEnd', []);
  else await key('keyUp', 'ArrowUp');
  const afterThrottle = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z,speed:Math.hypot(mmm.vehicle.vx,mmm.vehicle.vz),flipped:mmm.vehicle.flipped})');
  assert.equal(afterThrottle.flipped, true, `${name}: still flipped after holding throttle`);
  assert.ok(afterThrottle.speed < 0.25, `${name}: engine did nothing (speed=${afterThrottle.speed})`);
  assert.ok(Math.hypot(afterThrottle.x - posWhileOver.x, afterThrottle.z - posWhileOver.z) < 0.3, `${name}: car stayed put`);

  // No forced reset: do nothing for 3.2 s and verify car is still over and still only 1 rollover event.
  await sleep(3200);
  const afterWait = await read(`({
    flipped:mmm.vehicle.flipped,
    over:mmm.vehicle.rollover.overSeconds,
    rollCount:mmm.stuntScore.score.recent.filter(e=>e.kind==='rollover').length,
    prompt:${promptBoxExpr},
    overlaps:${overlapExpr},
    tcReset:document.getElementById('tcReset')?.textContent??null,
    tcResetFlip:document.getElementById('tcReset')?.classList.contains('flip')??false,
  })`);
  assert.equal(afterWait.flipped, true, `${name}: stayed flipped with no forced reset (over=${afterWait.over})`);
  assert.equal(afterWait.rollCount, 1, `${name}: lying on roof farmed zero extra score events`);
  assert.ok(afterWait.prompt?.shown, `${name}: #rolloverPrompt visible`);
  assert.equal(afterWait.prompt.inside, true, `${name}: #rolloverPrompt inside viewport`);
  assert.ok(afterWait.prompt.fontSize >= 11, `${name}: readable font size ${afterWait.prompt.fontSize}`);
  assert.deepEqual(afterWait.overlaps, [], `${name}: #rolloverPrompt overlaps no HUD piece`);
  if (phone) {
    assert.ok(afterWait.prompt.buttonHeight >= 56, `${name}: phone FLIP ME button >= 56px (${afterWait.prompt.buttonHeight})`);
    assert.equal(afterWait.tcReset, 'FLIP', `${name}: phone RESET button shows FLIP while over`);
    assert.equal(afterWait.tcResetFlip, true);
  }

  await shot(`rollover-${name}-flipped`);

  // Right the car: R key on desktop, tap FLIP ME button on phone.
  const beforeFlip = await read('({x:mmm.vehicle.x,z:mmm.vehicle.z})');
  if (phone) {
    const pt = { id: 2, x: afterWait.prompt.buttonCenter.x, y: afterWait.prompt.buttonCenter.y };
    await touch('touchStart', [pt]);
    await sleep(60);
    await touch('touchEnd', []);
  } else {
    await key('keyDown', 'KeyR');
    await sleep(60);
    await key('keyUp', 'KeyR');
  }
  await sleep(350);

  const afterFlip = await read(`({
    flipped:mmm.vehicle.flipped,
    x:mmm.vehicle.x,z:mmm.vehicle.z,
    roll:mmm.vehicle.roll,pitch:mmm.vehicle.pitch,
    promptHidden:document.getElementById('rolloverPrompt')?.hidden??true,
    tcReset:document.getElementById('tcReset')?.textContent??null,
    tcResetFlip:document.getElementById('tcReset')?.classList.contains('flip')??false,
  })`);
  assert.equal(afterFlip.flipped, false, `${name}: car is upright after flip`);
  assert.equal(afterFlip.promptHidden, true, `${name}: #rolloverPrompt hidden after flip`);
  assert.ok(Math.hypot(afterFlip.x - beforeFlip.x, afterFlip.z - beforeFlip.z) < 0.5, `${name}: flipped upright on the same spot`);
  assert.ok(Math.abs(afterFlip.roll) < 0.2 && Math.abs(afterFlip.pitch) < 0.2, `${name}: level after flip (roll=${afterFlip.roll}, pitch=${afterFlip.pitch})`);
  if (phone) {
    assert.equal(afterFlip.tcReset, 'RESET', `${name}: phone button restored to RESET`);
    assert.equal(afterFlip.tcResetFlip, false);
  }

  await shot(`rollover-${name}-upright`);

  // Verify normal driving works again right after flipping upright.
  if (phone) await touch('touchStart', [goPoint]);
  else await key('keyDown', 'ArrowUp');
  await sleep(900);
  if (phone) await touch('touchEnd', []);
  else await key('keyUp', 'ArrowUp');
  const afterDrive = await read('({speed:mmm.vehicle.speed,flipped:mmm.vehicle.flipped})');
  assert.equal(afterDrive.flipped, false, `${name}: stays upright when driving off`);
  assert.ok(afterDrive.speed > 2.0, `${name}: drives normally after flip (speed=${afterDrive.speed})`);

  console.log(`PASS rollover ${name}:`, JSON.stringify({
    pose: flippedState.pose, roll: Math.round(flippedState.roll * 100) / 100,
    firedTotal: flippedState.firedTotal, promptRect: afterWait.prompt.rect, afterDriveSpeed: Math.round(afterDrive.speed * 10) / 10,
  }));
}

try {
  await runCase('desktop', { phone: false });
  await runCase('phone', { phone: true });
  assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
  console.log('PASS rollover browser (desktop 1280x800 + phone 390x844 LOW)');
} finally {
  await c.close();
}
