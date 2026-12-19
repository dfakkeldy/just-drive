// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Mail Cannon scoring in a real browser: throws at a known due mailbox at speed on desktop (1280x800) and phone
// (390x844 LOW with the live radio box visible, plus portrait 320x568/360x640/390x844/430x932 and landscape 844x390
// rectangle checks alongside long stunt labels), checks the score-stream event, the light HUD pill, HUD clearance,
// hit-and-fall-out vs clean bonus, pure miss complaint retention, Judique mail mode, and Just Drive / Port Hood isolation.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2), port = process.env.CDP_PORT;
const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const c = await cdp(tab.webSocketDebuggerUrl, {
  deadline: 300000,
  onEvent: e => {
    if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
  },
});
const read = async expression => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r));
  return r.result.result.value;
};
const shot = async name => writeFileSync(`${out}/${name}.png`, Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
const CODES = { ArrowUp: 38, KeyM: 77 };
const keyState = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'ArrowUp' ? 'ArrowUp' : code.slice(3).toLowerCase(), windowsVirtualKeyCode: CODES[code] ?? 0 });
const key = async code => {
  await keyState('keyDown', code);
  await sleep(90);
  await keyState('keyUp', code);
};
const tapEl = async id => {
  const pt = await read(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...pt }] });
  await sleep(220);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};

async function openPage(phone, query, host = '127.0.0.1', { radio = false } = {}) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
  const url = new URL(`/?x=1&hud=1&radio=${radio ? '1' : '0'}&res=1&scene=0&day=1&run=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  url.hostname = host;
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle");
  }
  assert.equal(ready, true, `page settled (${query})`);
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
  if (await read("!!document.getElementById('titleStart') && !document.getElementById('title').hidden")) {
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()");
    await sleep(400);
  }
  if (radio) {
    let radioUp = false;
    for (let i = 0; i < 80 && !radioUp; i++) {
      radioUp = await read(`(()=>{const e=document.getElementById('radio');if(!e||e.hidden)return false;const r=e.getBoundingClientRect();return r.width>20&&r.height>20;})()`);
      if (!radioUp) await sleep(250);
    }
    assert.equal(radioUp, true, `radio box visible (${query})`);
  }
}

// Find a loaded due upright mailbox on ordinary 'route' ground and compute a moving throw-now pose at ~40 km/h.
const findMovingPose = `(()=>{
  const {props,terrain,vehicle:v,shift}=mmm, mail=shift.mail;
  const ranked=props.mail.map((p,i)=>({i,d:Math.hypot(p.x-v.x,p.z-v.z)})).sort((a,b)=>a.d-b.d);
  const speed=40/3.6;
  for(const {i} of ranked){
    const p=props.mail[i];
    if(p.motion.down||props.retiredMail.has(i))continue;
    if(terrain.heightAt(p.x,p.z)===null)continue;
    if(mail.service.condition(i)!=='ready')continue;
    if(shift.placeAt(p.x,p.z)!=='route')continue;
    if(shift.remaining[i]<2)continue;
    const h=(p.heading-270)*Math.PI/180, rx=Math.cos(h), rz=Math.sin(h), fx=Math.sin(h), fz=-Math.cos(h);
    mail.thrown=0; mail.throwHelp=true;
    for(const side of [2.9,3.1,3.4,3.8])for(let ahead=12;ahead>=3;ahead-=0.5){
      const x=p.x-rx*side-fx*ahead, z=p.z-rz*side-fz*ahead;
      if(terrain.heightAt(x,z)===null)continue;
      v.place(x,z,h); v.vx=fx*speed; v.vz=fz*speed; v.speed=speed;
      mail.prepareThrow(v,0);
      if(mail.cue&&mail.cueIndex===i){
        // Verify the cue stays lit 150 ms further along the approach so real key/touch latency lands cleanly inside the window.
        const x2=x+fx*speed*0.15, z2=z+fz*speed*0.15;
        v.place(x2,z2,h); v.vx=fx*speed; v.vz=fz*speed; v.speed=speed;
        mail.prepareThrow(v,0);
        if(!mail.cue||mail.cueIndex!==i)continue;
        window.mcTarget={index:i,x,z,h,side,ahead,speed,bx:p.x,bz:p.z};
        return window.mcTarget;
      }
    }
  }
  return null;
})()`;

const auditEl = targetId => `(()=>{
  const a=document.getElementById(${JSON.stringify(targetId)});
  if(!a)return {present:false};
  const s=getComputedStyle(a), r=a.getBoundingClientRect();
  const visible=!a.hidden&&s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0;
  const inside=r.left>=0&&r.top>=0&&r.right<=innerWidth+0.5&&r.bottom<=innerHeight+0.5;
  const clipped=a.scrollWidth>a.clientWidth+1||a.scrollHeight>a.clientHeight+1||Array.from(a.children).some(ch=>ch.scrollWidth>ch.clientWidth+1);
  const checkIds=['hud','shiftHud','stopHint','roadCondition','phoneLine','miniMap','relief','radio','photoTag','mailScore','endShift','pauseButton','gear','credit','mailButton','cameraButton','droneButton','savePictureButton','firedHud','firedNote','phoneStatus','phoneTop','phoneReadouts','tcSteer','tcTrack','tcGo','tcBrake','tcPull','tcReset','tcView','tcHorn','placesButton','driftMeter','mailCannon','stuntMeter'];
  const overlap=checkIds.filter(id=>{
    if(id===${JSON.stringify(targetId)})return false;
    const e=document.getElementById(id);if(!e||e.hidden||e.classList.contains('inPanel')||e.closest('#settings:not(.open)'))return false;
    const es=getComputedStyle(e),b=e.getBoundingClientRect();
    return es.display!=='none'&&es.visibility!=='hidden'&&b.width>0&&b.height>0&&r.top<b.bottom&&b.top<r.bottom&&r.left<b.right&&b.left<r.right;
  });
  const radioEl=document.getElementById('radio');
  const radioRect=radioEl?radioEl.getBoundingClientRect():null;
  const radioVisible=!!radioEl&&!radioEl.hidden&&!radioEl.closest('#settings:not(.open)')&&getComputedStyle(radioEl).display!=='none'&&radioRect.width>20&&radioRect.height>20;
  return {present:true,visible,inside,clipped,overlap,radioVisible,radioRect:radioRect?{left:Math.round(radioRect.left),top:Math.round(radioRect.top),right:Math.round(radioRect.right),bottom:Math.round(radioRect.bottom)}:null,text:a.textContent,hit:a.getAttribute('data-hit'),fontSize:parseFloat(s.fontSize),rect:{left:Math.round(r.left),top:Math.round(r.top),right:Math.round(r.right),bottom:Math.round(r.bottom),width:Math.round(r.width),height:Math.round(r.height)},overflow:document.documentElement.scrollWidth>innerWidth};
})()`;
const pillAudit = auditEl('mailCannon');
const stuntAudit = auditEl('stuntMeter');

const lastCannon = "mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').at(-1)??null";
const waitCannon = async (prevCount, maxMs = 2500) => {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const n = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
    if (n > prevCount) return read(lastCannon);
    await sleep(60);
  }
  return null;
};

try {
  await c.send('Runtime.enable');
  await c.send('Page.enable');

  // 1. Desktop 1280x800 Mabou Mail mode: clean moving hit, fallout bounce, and pure miss.
  await openPage(false, 'mode=mail');
  assert.equal(await read('!!mmm.mailCannonFeedback'), true, 'desktop Mail mode builds MailCannonFeedback');
  const pose = await read(findMovingPose);
  assert.ok(pose, 'desktop: found a known due mailbox with a 40 km/h throw-now pose');
  // Re-apply the exact launch pose and speed with throttle held right before pressing M.
  await keyState('keyDown', 'ArrowUp');
  await read(`(()=>{const {vehicle:v,shift}=mmm,t=window.mcTarget;shift.mail.thrown=0;shift.mail.throwHelp=true;v.place(t.x,t.z,t.h);v.vx=Math.sin(t.h)*t.speed;v.vz=-Math.cos(t.h)*t.speed;v.speed=t.speed;})()`);
  const beforeClean = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
  await key('KeyM');
  await keyState('keyUp', 'ArrowUp');
  const cleanEv = await waitCannon(beforeClean);
  if (!cleanEv) console.error('desktop debug', await read("({thrown:mmm.shift.mail.thrown,delivered:mmm.shift.mail.delivered,lawn:mmm.shift.mail.lawn,ditch:mmm.shift.mail.ditch,cue:mmm.shift.mail.cue,speed:mmm.vehicle.speed,recent:mmm.shift.score.recent})"));
  assert.ok(cleanEv, 'desktop: clean throw emits a mailCannon event on the score stream');
  assert.equal(cleanEv.mailCannon.hit, 'clean');
  assert.ok(cleanEv.mailCannon.distance >= 4, `desktop clean distance ${cleanEv.mailCannon.distance}`);
  assert.ok(cleanEv.mailCannon.speed >= 5, `desktop clean speed ${cleanEv.mailCannon.speed}`);
  await sleep(120);
  const desktopAudit = await read(pillAudit);
  assert.equal(desktopAudit.visible, true, 'desktop pill visible after clean hit');
  assert.equal(desktopAudit.inside, true, 'desktop pill inside viewport');
  assert.deepEqual(desktopAudit.overlap, [], `desktop pill overlaps nothing: ${JSON.stringify(desktopAudit.overlap)}`);
  assert.equal(desktopAudit.hit, 'clean');
  assert.match(desktopAudit.text, /^MAIL CANNON\+\d+ · \d+ m · \d+ km\/h · CLEAN$/, desktopAudit.text);
  assert.equal(desktopAudit.overflow, false, 'desktop no viewport overflow');
  await shot('mail-cannon-desktop-clean');
  const cleanPts = await read('mmm.mailCannonFeedback.last.points');

  // Fallout: mark the same box stuffed, throw into its opening from the same moving pose -> bounces out, scores less, keeps complaint.
  const beforeFall = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
  const complaintsBeforeFall = await read('mmm.shift.complaints.all.length');
  await read(`(()=>{const {vehicle:v,shift}=mmm,t=window.mcTarget;
    shift.mail.thrown=0; shift.mail.throwHelp=true;
    v.place(t.x,t.z,t.h); v.vx=Math.sin(t.h)*t.speed; v.vz=-Math.cos(t.h)*t.speed; v.speed=t.speed;
    shift.mail.prepareThrow(v,0);
    // Launch first while help aims at the opening, then flip stuffed right after launch so the piece hits the box and bounces out.
    shift.mail.update(1/60,v,true);
    shift.today.stuffed[t.index]=true;
  })()`);
  const fallEv = await waitCannon(beforeFall, 4000);
  assert.ok(fallEv, 'desktop: stuffed box bounce emits a mailCannon fallout event');
  assert.equal(fallEv.mailCannon.hit, 'fallout');
  await sleep(120);
  const fallAudit = await read(pillAudit);
  assert.equal(fallAudit.visible, true);
  assert.equal(fallAudit.hit, 'fallout');
  assert.match(fallAudit.text, /FELL OUT$/, fallAudit.text);
  const fallPts = await read('mmm.mailCannonFeedback.last.points');
  assert.ok(fallPts > 0 && fallPts < cleanPts, `fallout (${fallPts}) scores less than clean (${cleanPts})`);
  assert.ok(await read('mmm.shift.complaints.all.length') > complaintsBeforeFall, 'fallout keeps ground complaint');
  await shot('mail-cannon-desktop-fallout');

  // Pure miss: face opposite way from the box, throw into open ground -> no mailCannon event, customer complaint fires.
  const beforeMiss = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
  const groundBeforeMiss = await read('mmm.shift.mail.lawn + mmm.shift.mail.ditch');
  const complaintsBeforeMiss = await read('mmm.shift.complaints.all.length');
  await read(`(()=>{const {vehicle:v,shift,props}=mmm,t=window.mcTarget;
    // Pick a different box than mcTarget so its lawnMail/ditchMail complaint is fresh for this shift.
    const other=props.mail.findIndex((p,i)=>i!==t.index&&!props.retiredMail.has(i)&&Math.hypot(p.x-t.bx,p.z-t.bz)>30&&mmm.terrain.heightAt(p.x,p.z)!==null);
    const b=other>=0?props.mail[other]:{x:t.x,z:t.z};
    shift.mail.thrown=0;shift.mail.throwHelp=false;
    v.place(b.x,b.z,t.h+Math.PI);v.vx=0;v.vz=0;v.speed=0;})()`);
  await key('KeyM');
  await sleep(1800);
  assert.equal(await read('mmm.shift.mail.lawn + mmm.shift.mail.ditch'), groundBeforeMiss + 1, 'miss lands on ground');
  assert.equal(await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length"), beforeMiss, 'miss emits no mailCannon event');
  const missComplaint = await read(`mmm.shift.complaints.all.slice(${complaintsBeforeMiss}).find(c=>c.kind==='lawnMail'||c.kind==='ditchMail')??null`);
  assert.ok(missComplaint, 'pure miss still files a lawnMail/ditchMail customer complaint');
  console.log('desktop', JSON.stringify({ cleanEv: cleanEv.mailCannon, cleanPts, fallEv: fallEv.mailCannon, fallPts, desktopAudit }));

  // 2. Phone 390x844 LOW Mabou Mail mode with live #radio: clean moving hit via touch #mailButton, readable pill, zero overlap.
  await openPage(true, 'mode=mail', '127.0.0.1', { radio: true });
  const phonePose = await read(findMovingPose);
  assert.ok(phonePose, 'phone: found a known due mailbox with a 40 km/h throw-now pose');
  await keyState('keyDown', 'ArrowUp');
  await read(`(()=>{const {vehicle:v,shift}=mmm,t=window.mcTarget;shift.mail.thrown=0;shift.mail.throwHelp=true;v.place(t.x,t.z,t.h);v.vx=Math.sin(t.h)*t.speed;v.vz=-Math.cos(t.h)*t.speed;v.speed=t.speed;})()`);
  const beforePhone = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
  await tapEl('mailButton');
  await keyState('keyUp', 'ArrowUp');
  const phoneEv = await waitCannon(beforePhone);
  assert.ok(phoneEv && phoneEv.mailCannon.hit === 'clean', 'phone touch throw emits clean mailCannon event');
  await sleep(120);
  await shot('mail-cannon-phone-clean');
  const phoneAudit = await read(pillAudit);
  console.log('phone', JSON.stringify({ phoneEv: phoneEv.mailCannon, phoneAudit }));
  assert.equal(phoneAudit.radioVisible, true, 'phone radio box is visible during Mail Cannon check');
  assert.equal(phoneAudit.visible, true, 'phone pill visible');
  assert.equal(phoneAudit.inside, true, 'phone pill inside 390x844 viewport');
  assert.equal(phoneAudit.clipped, false, 'phone pill text not clipped');
  assert.deepEqual(phoneAudit.overlap, [], `phone pill overlaps nothing: ${JSON.stringify(phoneAudit.overlap)} rect=${JSON.stringify(phoneAudit.rect)} radio=${JSON.stringify(phoneAudit.radioRect)}`);
  assert.ok(phoneAudit.fontSize >= 11, `phone pill font readable (${phoneAudit.fontSize}px)`);
  assert.equal(phoneAudit.overflow, false, 'phone no horizontal overflow');
  assert.match(phoneAudit.text, /^MAIL CANNON\+\d+ · \d+ m · \d+ km\/h · CLEAN$/, phoneAudit.text);

  // 2b. Phone rectangle matrix with live #radio and simultaneous long #mailCannon + #stuntMeter pills across portrait & landscape sizes.
  const PHONE_SIZES = [
    [320, 568],
    [360, 640],
    [390, 844],
    [430, 932],
    [844, 390],
  ];
  for (const [width, height] of PHONE_SIZES) {
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
    await sleep(180);
    // Max bottom edge: never lower than the previous single-line 35vh placement (keeps car & road ahead just as clear).
    const maxCannonBottom = Math.ceil(height * 0.35 + 28);
    // Case A: long clean Mail Cannon (+158 · 27 m · 79 km/h · CLEAN) + long NEAR MISS stunt shown at the same time.
    await read(`(()=>{
      const t=(mmm.shift.elapsed/60)+0.5;
      mmm.mailCannonFeedback.reset();
      mmm.stuntScore.reset();
      mmm.shift.score.report({ kind:'mailCannon', place:'route', speed:79/3.6, time:t, mailCannon:{ distance:27, speed:79/3.6, hit:'clean', target:0 } });
      mmm.stuntScore.feedback.showEvent({ kind:'nearMiss', place:'route', speed:110/3.6, time:t, nearMiss:{ clearance:0.3, speed:110/3.6, closing:30, target:'traffic', x:0, z:0 } });
      mmm.frame(performance.now()+16);
    })()`);
    await sleep(60);
    await shot(`mail-cannon-phone-${width}x${height}`);
    const mcClean = await read(pillAudit);
    const stNear = await read(stuntAudit);
    console.log(`phone-${width}x${height}-clean`, JSON.stringify({ mcClean, stNear }));
    assert.equal(mcClean.radioVisible, true, `${width}x${height}: #radio visible`);
    assert.equal(mcClean.visible, true, `${width}x${height}: #mailCannon visible`);
    assert.equal(mcClean.inside, true, `${width}x${height}: #mailCannon inside viewport (${JSON.stringify(mcClean.rect)})`);
    assert.equal(mcClean.clipped, false, `${width}x${height}: #mailCannon fully readable without clipping`);
    assert.ok(mcClean.fontSize >= 11, `${width}x${height}: #mailCannon font readable (${mcClean.fontSize}px)`);
    assert.equal(mcClean.overflow, false, `${width}x${height}: no horizontal overflow`);
    assert.deepEqual(mcClean.overlap, [], `${width}x${height}: #mailCannon overlaps nothing (${JSON.stringify(mcClean.overlap)} rect=${JSON.stringify(mcClean.rect)} radio=${JSON.stringify(mcClean.radioRect)})`);
    assert.ok(mcClean.rect.bottom <= maxCannonBottom, `${width}x${height}: #mailCannon bottom (${mcClean.rect.bottom}) stays at or above ${maxCannonBottom}`);
    assert.equal(stNear.visible, true, `${width}x${height}: #stuntMeter visible`);
    assert.equal(stNear.inside, true, `${width}x${height}: #stuntMeter inside viewport (${JSON.stringify(stNear.rect)})`);
    assert.equal(stNear.clipped, false, `${width}x${height}: #stuntMeter fully readable without clipping`);
    assert.ok(stNear.fontSize >= 11, `${width}x${height}: #stuntMeter font readable (${stNear.fontSize}px)`);
    assert.deepEqual(stNear.overlap, [], `${width}x${height}: #stuntMeter overlaps nothing (${JSON.stringify(stNear.overlap)} rect=${JSON.stringify(stNear.rect)} radio=${JSON.stringify(stNear.radioRect)})`);

    // Case B: long FELL OUT Mail Cannon + long AIR CLEAN stunt shown at the same time.
    await read(`(()=>{
      const t=(mmm.shift.elapsed/60)+1.0;
      mmm.mailCannonFeedback.reset();
      mmm.stuntScore.reset();
      mmm.shift.score.report({ kind:'mailCannon', place:'route', speed:120/3.6, time:t, mailCannon:{ distance:30, speed:120/3.6, hit:'fallout', target:0 } });
      mmm.stuntScore.feedback.showEvent({ kind:'airtime', place:'route', speed:120/3.6, time:t, jump:{ seconds:2.4, length:125, peak:3.2, speed:120/3.6, clean:true, wheelsDown:true, roll:1, pitch:2, x0:0, z0:0, x1:125, z1:0 } });
      mmm.frame(performance.now()+16);
    })()`);
    await sleep(60);
    const mcFall = await read(pillAudit);
    const stAir = await read(stuntAudit);
    console.log(`phone-${width}x${height}-fallout`, JSON.stringify({ mcFall, stAir }));
    assert.equal(mcFall.visible, true, `${width}x${height}: #mailCannon fallout visible`);
    assert.equal(mcFall.inside, true, `${width}x${height}: #mailCannon fallout inside viewport`);
    assert.equal(mcFall.clipped, false, `${width}x${height}: #mailCannon fallout not clipped`);
    assert.deepEqual(mcFall.overlap, [], `${width}x${height}: #mailCannon fallout overlaps nothing (${JSON.stringify(mcFall.overlap)})`);
    assert.ok(mcFall.rect.bottom <= maxCannonBottom, `${width}x${height}: #mailCannon fallout bottom (${mcFall.rect.bottom}) stays at or above ${maxCannonBottom}`);
    assert.equal(stAir.visible, true, `${width}x${height}: #stuntMeter air visible`);
    assert.equal(stAir.inside, true, `${width}x${height}: #stuntMeter air inside viewport`);
    assert.equal(stAir.clipped, false, `${width}x${height}: #stuntMeter air not clipped`);
    assert.deepEqual(stAir.overlap, [], `${width}x${height}: #stuntMeter air overlaps nothing (${JSON.stringify(stAir.overlap)})`);
  }
  await read('mmm.mailCannonFeedback.reset();mmm.stuntScore.reset();');

  // 3. Judique Mail mode: Mail Cannon is on here too.
  await openPage(false, 'area=judique&mode=mail');
  assert.equal(await read('!!mmm.mailCannonFeedback'), true, 'Judique Mail mode enables MailCannonFeedback');
  const judiquePose = await read(findMovingPose);
  assert.ok(judiquePose, 'Judique: found a due mailbox pose');
  await keyState('keyDown', 'ArrowUp');
  await read(`(()=>{const {vehicle:v,shift}=mmm,t=window.mcTarget;shift.mail.thrown=0;shift.mail.throwHelp=true;v.place(t.x,t.z,t.h);v.vx=Math.sin(t.h)*t.speed;v.vz=-Math.cos(t.h)*t.speed;v.speed=t.speed;})()`);
  const beforeJudique = await read("mmm.shift.score.recent.filter(e=>e.kind==='mailCannon').length");
  await key('KeyM');
  await keyState('keyUp', 'ArrowUp');
  const judiqueEv = await waitCannon(beforeJudique);
  assert.ok(judiqueEv && judiqueEv.mailCannon.hit === 'clean', 'Judique clean throw emits mailCannon event');
  console.log('judique', JSON.stringify({ judiqueEv: judiqueEv.mailCannon }));

  // 4. Isolation: Just Drive and Port Hood keep mail (and Mail Cannon) off.
  await openPage(false, 'site=just', 'localhost');
  assert.equal(await read('mmm.mailCannonFeedback'), null, 'Just Drive has no MailCannonFeedback');
  assert.equal(await read("!!document.getElementById('mailCannon')"), false, 'Just Drive has no #mailCannon element');
  await openPage(false, 'area=porthood&mode=mail');
  assert.equal(await read('mmm.mailCannonFeedback'), null, 'Port Hood has no MailCannonFeedback');

  assert.deepEqual(errors, [], `runtime exceptions: ${errors.join('; ')}`);
  console.log('PASS mail-cannon-browser: desktop clean/fallout/miss, phone 390x844 touch + HUD clearance, Judique mail, Just Drive & Port Hood isolation');
} finally {
  c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
}
