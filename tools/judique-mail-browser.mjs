// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Verifies Judique Mail Madness title card, the Wayne’s door prompt on Highway 19,
// the post office counter complaint interior (draw budget, layout, touch targets, full 3-visitor flow,
// zero indoor penalty on exit), and the shift-report store counter button on desktop (1280x800) and phone (390x844).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
// Encoded deny-list pattern so no literal real postal service brand names appear in test code.
const FORBIDDEN_MARKS = new RegExp(
  Buffer.from('XGIoY2FuYWRhXHMqcG9zdHxwb3N0ZXNccypjYW5hZGF8cm95YWxccyptYWlsfHVzcHN8cHVyb2xhdG9yfGZlZGV4fHVwcylcYg==', 'base64').toString('utf8'),
  'i',
);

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
const shot = async name =>
  writeFileSync(`${out}/${name}.png`, Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
const until = async (what, expression, seconds) => {
  for (let i = 0; i < seconds * 5; i++) {
    const v = await read(expression);
    if (v) return v;
    await sleep(200);
  }
  throw Error(`${what} not within ${seconds} s`);
};
const boxInfo = id => read(`(()=>{const e=document.getElementById('${id}');if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);
  return {shown:s.display!=='none'&&s.visibility!=='hidden'&&!e.hidden&&r.width>0&&r.height>0,
    left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height,
    inside:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
    overflow:document.documentElement.scrollWidth>innerWidth+1,text:e.textContent??''};})()`);

const buttonsCheck = selector => read(`(()=>{
  const list=[...document.querySelectorAll(${JSON.stringify(selector)})];
  return list.map(b=>{
    const r=b.getBoundingClientRect();
    const cx=Math.max(1,Math.min(innerWidth-1,r.left+r.width/2));
    const cy=Math.max(1,Math.min(innerHeight-1,r.top+r.height/2));
    const hit=document.elementFromPoint(cx,cy);
    return {
      text:b.textContent??'',
      cx,cy,
      width:r.width,height:r.height,
      inside:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
      uncovered:!!hit&&(hit===b||b.contains(hit)),
    };
  });
})()`);

async function pressSelector(phone, selector) {
  const list = await buttonsCheck(selector);
  assert.ok(list.length > 0, `pressSelector found ${selector}`);
  const b = list[0];
  assert.equal(b.uncovered, true, `pressSelector uncovered ${selector}`);
  if (phone) {
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(b.cx), y: Math.round(b.cy) }] });
    await sleep(40);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(b.cx), y: Math.round(b.cy), button: 'left', clickCount: 1 });
    await sleep(40);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(b.cx), y: Math.round(b.cy), button: 'left', clickCount: 1 });
  }
}

async function pressKey(key, code) {
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
  await sleep(30);
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
}

async function open(phone, query) {
  await c.send('Emulation.setDeviceMetricsOverride', {
    width: phone ? 390 : 1280,
    height: phone ? 844 : 800,
    deviceScaleFactor: 1,
    mobile: phone,
  });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone });
  const url = new URL(`/?x=1&hud=1&radio=0&res=1&scene=0&weather=clear&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.interiors").catch(() => false);
  }
  assert.equal(ready, true, `${phone ? 'phone' : 'desktop'}: page settles (${query})`);
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
}

async function runViewport(phone) {
  const tag = phone ? 'phone' : 'desktop';

  // 1. Judique Mail Madness title card
  await open(phone, 'mode=mail&area=judique&title=1');
  await until(`${tag}: title visible`, "!document.getElementById('title')?.hidden", 10);
  const titleInfo = await read(`({
    heading: document.querySelector('#title h1')?.textContent?.trim() ?? '',
    daily: !!document.getElementById('dailyChoice'),
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  })`);
  assert.equal(titleInfo.heading, 'Judique Mail Madness', `${tag}: Judique Mail Madness heading`);
  assert.equal(titleInfo.daily, false, `${tag}: no Today's run choice in Judique`);
  assert.equal(titleInfo.overflow, false, `${tag}: no overflow on title card`);

  // 2. Pull up outside Wayne’s on Highway 19 -> store door prompt appears first in mail mode (parcel prompt suppressed so they never clash)
  // Store centre is E 617107.2, N 5081472.6 (az 79°). Placing the car on the road apron at E 617124.0, N 5081475.8 facing 259° looks at the store front without touching roadside boxes.
  await open(phone, 'mode=mail&area=judique&at=617124.0,5081475.8,259&day=2&run=1');
  await until(`${tag}: store door prompt shown`, "!document.getElementById('doorPrompt')?.hidden", 15);
  await sleep(600);
  const prompt = await boxInfo('doorPrompt');
  const parcelAtDoor = await boxInfo('churchParcelPrompt');
  assert.equal(prompt?.shown, true, `${tag}: door prompt visible`);
  assert.equal(prompt?.inside, true, `${tag}: door prompt fits viewport`);
  assert.equal(prompt?.overflow, false, `${tag}: no overflow at store door`);
  assert.equal(parcelAtDoor?.shown ?? false, false, `${tag}: church parcel prompt suppressed while store counter prompt is shown in mail mode`);
  assert.match(prompt?.text ?? '', /Wayne’s · Mail Counter/);
  assert.doesNotMatch(prompt?.text ?? '', FORBIDDEN_MARKS);
  // Ensure #doorPrompt does not cover HUD, minimap, bladder or phone touch controls.
  const doorClear = await read(`(()=>{
    const p = document.getElementById('doorPrompt').getBoundingClientRect();
    const ids = ['mailScore','miniMap','relief','phoneStatus','tcReset','tcView','tcHorn','cameraButton','mailButton','tcTrack','tcBrake','tcGo'];
    const hits = [];
    for (const id of ids) {
      const e = document.getElementById(id);
      if (!e || e.hidden) continue;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      if (s.display === 'none' || s.visibility === 'hidden' || r.width <= 0 || r.height <= 0) continue;
      const ox = Math.min(p.right, r.right) - Math.max(p.left, r.left);
      const oy = Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top);
      if (ox > 1 && oy > 1) hits.push({ id, ox: Math.round(ox), oy: Math.round(oy) });
    }
    return hits;
  })()`);
  assert.deepEqual(doorClear, [], `${tag}: door prompt covers no HUD or phone buttons (${JSON.stringify(doorClear)})`);
  const doorBtns = await buttonsCheck('#doorPrompt button');
  assert.equal(doorBtns.length, 2, `${tag}: GO IN and NOT NOW buttons rendered`);
  for (const b of doorBtns) {
    assert.ok(b.height >= 44, `${tag}: door button height >= 44 (${b.height})`);
    assert.equal(b.uncovered, true, `${tag}: door button uncovered (${b.text})`);
  }
  await shot(`jmm-store-door-${tag}`);

  // 3. Enter the Wayne’s post office counter via real pointer/touch input on the door prompt
  await pressSelector(phone, '#doorPrompt button');
  await until(`${tag}: inside judique-counter`, "mmm.interiors.busy && mmm.interiors.doorId==='judique-counter' && !!document.getElementById('counterNext')", 10);
  await sleep(500);

  // Open counter -> wait for visitor 1 to walk up to the counter and present their complaint
  await pressSelector(phone, '#counterNext');
  await until(`${tag}: visitor 1 complaint shown`, "mmm.interiors.game?.session?.phase === 'complaint' && !document.querySelector('#counterPanel .cntQuote')?.hidden", 10);
  await sleep(500);

  const hud = await boxInfo('interiorHud');
  const panel = await boxInfo('counterPanel');
  assert.equal(hud?.shown, true, `${tag}: interior HUD shown`);
  assert.equal(hud?.inside, true, `${tag}: interior HUD inside viewport`);
  assert.equal(panel?.shown, true, `${tag}: counter panel shown`);
  assert.equal(panel?.inside, true, `${tag}: counter panel inside viewport`);
  assert.equal(panel?.overflow, false, `${tag}: no overflow in counter interior`);
  assert.ok(hud.bottom <= panel.top + 1, `${tag}: HUD (${hud.bottom}) and counter panel (${panel.top}) do not overlap`);
  assert.match(hud.text, /WAYNE’S · MAIL COUNTER/, `${tag}: interior HUD names Wayne’s`);
  assert.match(panel.text, /WAYNE’S/, `${tag}: counter panel tag names WAYNE’S`);
  assert.doesNotMatch(`${hud.text} ${panel.text}`, FORBIDDEN_MARKS, `${tag}: zero real postal marks in counter UI`);

  const replyBtns = await buttonsCheck('#counterPanel .cntActions button');
  assert.equal(replyBtns.length, 3, `${tag}: three clerk reply choices shown`);
  for (const b of replyBtns) {
    assert.ok(b.height >= 44, `${tag}: reply button height >= 44 (${b.height})`);
    assert.equal(b.inside, true, `${tag}: reply button inside viewport`);
    assert.equal(b.uncovered, true, `${tag}: reply button uncovered`);
  }

  const drawCalls = await read('mmm.renderer.info.render.calls');
  const meshCount = await read('(()=>{let n=0;mmm.interiors.game.scene.traverse(o=>{if(o.isMesh)n++;});return n;})()');
  assert.ok(drawCalls > 0 && drawCalls <= 80, `${tag}: counter interior draw calls within budget (${drawCalls})`);
  assert.ok(meshCount > 0 && meshCount <= 45, `${tag}: counter interior mesh count within budget (${meshCount})`);

  await shot(`jmm-counter-${tag}`);

  // 4. Step through all 3 walk-in visitors using real input (plus keyboard on desktop), waiting for stable phases so walk transitions never race button clicks.
  let reachedSummary = false;
  for (let step = 0; step < 60; step++) {
    const state = await read(`(()=>{
      const vis = el => {
        if (!el || el.hidden) return false;
        const s = getComputedStyle(el), r = el.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
      };
      const speechEl = document.querySelector('#counterPanel .cntSpeech');
      const readoutEl = document.getElementById('interiorReadout');
      return {
        busy: mmm.interiors.busy,
        phase: mmm.interiors.game?.session?.phase ?? null,
        handled: mmm.interiors.game?.session?.handled ?? 0,
        index: mmm.interiors.game?.session?.index ?? 0,
        speech: speechEl?.textContent ?? '',
        speechVisible: vis(document.getElementById('counterPanel')) && vis(speechEl),
        readout: readoutEl?.textContent ?? '',
        readoutVisible: vis(document.getElementById('interiorHud')) && vis(readoutEl),
      };
    })()`);
    if (!state.busy) break;
    if (state.phase === 'entering' || state.phase === 'leaving') {
      // Wait for walk animation to settle into a stable phase before sending input.
      await sleep(200);
      continue;
    }
    if (state.phase === 'summary') {
      assert.equal(state.speechVisible, true, `${tag}: summary speech element visible on screen`);
      assert.equal(state.readoutVisible, true, `${tag}: interior readout element visible on screen`);
      assert.equal(state.handled, 3, `${tag}: all 3 walk-in visitors handled (${state.handled})`);
      assert.match(state.speech, /3 walk-in complaints heard/, `${tag}: visible summary panel text shows 3 complaints heard`);
      assert.match(state.readout, /3 COMPLAINTS HEARD/, `${tag}: visible interior readout shows 3 complaints heard`);
      reachedSummary = true;
      await pressSelector(phone, '#counterNext');
      await sleep(250);
      continue;
    }
    if (state.phase === 'complaint') {
      // Exercise keyboard reply ('1') on desktop visitor 1, real pointer/touch click on all others
      if (!phone && state.index === 0) await pressKey('1', 'Digit1');
      else await pressSelector(phone, '#counterPanel .cntActions button');
      await sleep(220);
    } else if (state.phase === 'reaction' || state.phase === 'intro') {
      if (!phone && state.phase === 'reaction' && state.index === 0) await pressKey(' ', 'Space');
      else await pressSelector(phone, '#counterNext');
      await sleep(220);
    } else {
      await sleep(200);
    }
  }
  assert.equal(reachedSummary, true, `${tag}: reached visible counter summary tally`);
  await until(`${tag}: exited counter back to Highway 19`, '!mmm.interiors.busy', 10);
  const afterExit = await read('({calls: mmm.shift.complaints.all.length, indoor: mmm.shift.indoorParcels})');
  assert.equal(afterExit.calls, 0, `${tag}: stepping out of counter files zero complaints`);
  assert.equal(afterExit.indoor, 0, `${tag}: counter does not count as an indoor parcel`);

  // Verify repeatable re-entry (door.repeat = true) and clean Escape / STEP OUT exit without leaks
  await until(`${tag}: door prompt returns for re-entry`, "!document.getElementById('doorPrompt')?.hidden", 10);
  await pressSelector(phone, '#doorPrompt button');
  await until(`${tag}: re-entered judique-counter`, "mmm.interiors.busy && mmm.interiors.doorId==='judique-counter' && !document.getElementById('interiorHud')?.hidden && !!document.getElementById('counterNext')", 10);
  if (!phone) await pressKey('Escape', 'Escape');
  else await pressSelector(phone, '#interiorHud button');
  await until(`${tag}: exited re-entry cleanly`, '!mmm.interiors.busy', 10);
  const afterReentry = await read('({calls: mmm.shift.complaints.all.length, indoor: mmm.shift.indoorParcels})');
  assert.equal(afterReentry.calls, 0, `${tag}: re-entry exit files zero complaints`);
  assert.equal(afterReentry.indoor, 0, `${tag}: re-entry does not count as an indoor parcel`);

  // Verify dismissing the store counter prompt with NOT NOW cleanly reveals the Mountain Church Parcel card (one at a time).
  await until(`${tag}: door prompt returns before dismiss test`, "!document.getElementById('doorPrompt')?.hidden", 10);
  await pressSelector(phone, '#doorPrompt .doorDismiss');
  await until(`${tag}: parcel prompt appears after dismissing door prompt`, "document.getElementById('doorPrompt')?.hidden && !document.getElementById('churchParcelPrompt')?.hidden", 10);
  const parcelShown = await boxInfo('churchParcelPrompt');
  assert.equal(parcelShown?.shown, true, `${tag}: church parcel prompt shown once door prompt dismissed`);
  assert.equal(parcelShown?.inside, true, `${tag}: church parcel prompt inside viewport`);

  // 5. Desktop: end shift with a real Judique complaint -> #storeCounterButton opens counter with that real complaint
  if (!phone) {
    await read(`(()=>{const v=mmm.vehicle;mmm.shift.complaints.add({kind:'lawnDamage',target:1,at:120,x:v.x,z:v.z,road:1,customer:'A regular on Hillsdale Road',line:'Left two muddy ruts right beside my spruce hedge.',seen:false});mmm.shift.end();})()`);
    await until('shift report visible', "!document.getElementById('shiftReport')?.hidden", 10);
    await sleep(250);
    const reportBtn = await boxInfo('storeCounterButton');
    assert.equal(reportBtn?.shown, true, 'shift report shows Judique store counter button');
    assert.equal(reportBtn?.inside, true, 'storeCounterButton fits viewport');
    assert.ok(reportBtn.height >= 44, `storeCounterButton height >= 44 (${reportBtn.height})`);
    await pressSelector(false, '#storeCounterButton');
    await until('counter opened from shift report', "mmm.interiors.busy && mmm.interiors.doorId==='judique-counter' && !!document.getElementById('counterNext')", 10);
    await pressSelector(false, '#counterNext');
    await until('real shift complaint heard at counter', "document.querySelector('#counterPanel .cntQuote p')?.textContent?.includes('muddy ruts right beside my spruce hedge')", 10);
    await pressSelector(false, '#interiorHud button');
    await until('exited counter back to shift report', "!mmm.interiors.busy && !document.getElementById('shiftReport')?.hidden", 10);

    // 6. Look-kind house proof on Shore Road (building 129: baked shed, look house):
    // In Mail mode in Judique, driving onto building 129's real lawn leaves tyre ruts and a lawnDamage complaint
    // for 129, a real M throw onto that grass counts as lawn mail, and Shore Road Run 1 includes its invented stop.
    await open(false, 'mode=mail&area=judique&at=615292,5086790,340&day=1&run=1');
    const strip129 = await read(`(()=>{
      const [ve, vn] = mmm.terrain.manifest.village;
      const hx = 615266.87 - ve, hz = vn - 5086811.59;
      const isGrass = (x, z) => {
        const s = mmm.terrain.surfaceAt(x, z);
        if (!s || s.level < 8 || s.canopy >= 1.6 || s.deck || s.water || s.mineral || s.lotAsphalt || s.ground < 1) return false;
        if ((mmm.terrain.paved?.lotClassAt?.(x, z) ?? 0) !== 0) return false;
        return s.kind === 12 || s.roadDist > s.halfWidth + 1.2;
      };
      for (let radius = 12; radius <= 28; radius += 2) {
        for (let a = 0; a < 24; a++) {
          const ang = (a * Math.PI) / 12;
          const cx = hx + Math.cos(ang) * radius, cz = hz + Math.sin(ang) * radius;
          const fx = -Math.sin(ang), fz = Math.cos(ang);
          let ok = true;
          for (let step = -2; step <= 12; step += 1) {
            const px = cx + fx * step, pz = cz + fz * step;
            if (!isGrass(px, pz) || !isGrass(px + fz * 1.1, pz - fx * 1.1) || !isGrass(px - fz * 1.1, pz + fx * 1.1)) {
              ok = false; break;
            }
          }
          if (ok) {
            const hdg = Math.atan2(fx, -fz);
            const g = mmm.terrain.heightAt(cx, cz) ?? 6;
            mmm.vehicle.place(cx, cz, hdg, g);
            mmm.vehicle.speed = mmm.vehicle.steerAngle = 0;
            return { cx, cz, hdg, radius };
          }
        }
      }
      return null;
    })()`);
    assert.ok(strip129, 'found real L8 lawn strip beside Judique building 129 on Shore Road');
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp' });
    await until('Judique 129 lawn ruts recorded', 'mmm.shift.ruts.count > 0 && mmm.shift.ruts.lawns >= 1', 10);
    await pressKey('m', 'KeyM');
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp' });
    await until('Judique 129 lawn mail recorded', "mmm.shift.mail.lawn >= 1 && mmm.shift.complaints.all.some(c => c.kind === 'lawnMail')", 10);
    const lawn129 = await read(`(()=>{
      const ruts = mmm.shift.ruts;
      const [ve, vn] = mmm.terrain.manifest.village;
      const b129 = { x: 615266.87 - ve, z: vn - 5086811.59 };
      const stops = mmm.shift.route.forDay(1).stops;
      const stop129 = stops.find(s => s.hit.road.name === 'Shore Road' && s.index < mmm.props.mail.length
        && Math.hypot(mmm.props.mail[s.index].x - b129.x, mmm.props.mail[s.index].z - b129.z) < 45);
      return {
        ruts: ruts.count,
        lawns: ruts.lawns,
        mailLawn: mmm.shift.mail.lawn,
        complaint129: mmm.shift.complaints.all.some(c => c.kind === 'lawnDamage' && c.target === 129),
        lawnMailCall: mmm.shift.complaints.all.some(c => c.kind === 'lawnMail'),
        stop129: stop129 ? { index: stop129.index, road: stop129.hit.road.name } : null,
        retiredCount: mmm.props.retiredMail.size,
      };
    })()`);
    assert.ok(lawn129.ruts > 0 && lawn129.lawns >= 1, `Judique 129 gets lawn ruts (${JSON.stringify(lawn129)})`);
    assert.ok(lawn129.mailLawn >= 1 && lawn129.lawnMailCall, `Judique 129 gets lawn mail (${JSON.stringify(lawn129)})`);
    assert.equal(lawn129.complaint129, true, `Judique 129 files lawnDamage complaint (${JSON.stringify(lawn129)})`);
    assert.ok(lawn129.stop129 && lawn129.stop129.index >= 340, `Judique 129 gets invented Shore Road stop (${JSON.stringify(lawn129)})`);
    assert.ok(lawn129.retiredCount >= 18, `Judique retires gone and demoted mailboxes (${lawn129.retiredCount})`);
    await shot('jmm-shore-129-lawn');
    console.log(`PASS desktop: Judique building 129 on Shore Road gets lawn ruts (${lawn129.ruts}), lawn mail (${lawn129.mailLawn}), and Shore Road stop ${lawn129.stop129.index}`);
  }

  console.log(`PASS ${tag}: Judique Mail Madness title, store door, counter scene (${meshCount} meshes, ${drawCalls} calls), 3-visitor tally, re-entry and zero-penalty exit`);
}

try {
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  await runViewport(false);
  await runViewport(true);
  assert.deepEqual(errors, [], 'no runtime exceptions');
} finally {
  c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
}
