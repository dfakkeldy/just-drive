// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Proves roadside relief witness rules on real baked Mabou land:
// 1. Painter day (day=1) right beside the roadside painter on Mabou Mines Road:
//    stepping out (KeyB) reads SEEN with a painter line and files a painter office complaint (never a house-window line).
// 2. Non-painter day (scene=0) at the exact same spot: hidden/absent painter never counts -> ALL CLEAR, 0 relief calls.
// 3. Painter day far away (Mabou Rivers Trail): stepping out reads ALL CLEAR, 0 relief calls.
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
const key = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'KeyB' ? 'b' : code, windowsVirtualKeyCode: code === 'KeyB' ? 66 : 0 });

async function openPage(query) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&${query}`, first);
  await c.send('Page.navigate', { url: url.href });
  let ready = false;
  for (let i = 0; i < 360 && !ready; i++) {
    await sleep(500);
    ready = await read("document.documentElement.dataset.mmmReady === 'true' && !!window.mmm?.vehicle && !!window.mmm?.relief && !!window.mmm?.shift");
  }
  assert.equal(ready, true, `page settles for ${query}`);
  assert.equal(await read("!!document.querySelector('vite-error-overlay')"), false);
  if (await read("!!document.getElementById('titleStart')")) {
    await read("document.getElementById('titleStart').click();document.activeElement?.blur()");
    await sleep(400);
  }
}

async function stepOutAndReadCard() {
  const before = await read('mmm.relief.breaks');
  await key('keyDown', 'KeyB'); await sleep(80); await key('keyUp', 'KeyB');
  let finished = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (await read(`mmm.relief.breaks > ${before}`)) { finished = true; break; }
  }
  assert.equal(finished, true, 'relief break finished after KeyB');
  return await read(`(()=>{
    const card = document.getElementById('reliefCard');
    const head = card?.querySelector('strong')?.textContent ?? '';
    const text = card?.querySelector('div')?.textContent ?? '';
    const calls = mmm.shift.complaints.all.filter(c => c.kind === 'relief').map(c => ({ target: c.target, customer: c.customer, line: c.line }));
    return { hidden: !!card?.hidden, head, text, breaks: mmm.relief.breaks, calls };
  })()`);
}

try {
  await c.send('Page.enable');
  await c.send('Runtime.enable');

  // 1. Painter day (day=1): park directly beside the roadside painter and step out.
  await openPage('day=1&relief=0.9&at=618982.72,5109266.90,350');
  await read(`(()=>{
    const s = mmm.roadScene;
    const p = { x: 0, z: 0, heading: 0 };
    s.road.at(38, 0, p);
    mmm.vehicle.restart(p.x, p.z, p.heading);
    mmm.vehicle.speed = mmm.vehicle.vx = mmm.vehicle.vz = 0;
  })()`);
  await sleep(1200);
  const painterReady = await read(`(()=>{
    const p = mmm.roadScene?.painter;
    const v = mmm.vehicle;
    return {
      enabled: !!p?.enabled,
      visible: !!p?.group.visible,
      dist: p ? Math.hypot(v.x - p.pose.x, v.z - p.pose.z) : Infinity,
    };
  })()`);
  assert.equal(painterReady.enabled, true, `painter enabled on day=1: ${JSON.stringify(painterReady)}`);
  assert.equal(painterReady.visible, true, `painter visible in scene: ${JSON.stringify(painterReady)}`);
  assert.ok(painterReady.dist < 20, `parked right beside painter: ${painterReady.dist.toFixed(1)} m`);

  const seenResult = await stepOutAndReadCard();
  await shot('relief-painter-seen');
  assert.equal(seenResult.hidden, false, `relief card visible: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.head, 'SEEN', `card heading SEEN beside painter: ${JSON.stringify(seenResult)}`);
  assert.match(seenResult.text, /painter/i, `card line mentions painter: ${JSON.stringify(seenResult)}`);
  assert.doesNotMatch(seenResult.text, /\b(window|curtain|screen door|hedge)\b/i, `no house text on card: ${seenResult.text}`);
  assert.equal(seenResult.calls.length, 1, `one relief complaint filed: ${JSON.stringify(seenResult.calls)}`);
  assert.equal(seenResult.calls[0].target, -71, `painter target -71: ${JSON.stringify(seenResult.calls[0])}`);
  assert.equal(seenResult.calls[0].customer, 'the painter on Mabou Mines Road');
  assert.doesNotMatch(seenResult.calls[0].line, /\b(window|curtain|hedge|end of my lane|home delivery)\b/i,
    `painter office call uses painter text, not house text: ${seenResult.calls[0].line}`);

  // 2. Non-painter day (scene=0) at the EXACT same spot: hidden/absent painter never counts.
  await openPage('day=1&scene=0&relief=0.9&at=618982.72,5109266.90,350');
  await read(`(()=>{
    const s = mmm.roadScene;
    const p = { x: 0, z: 0, heading: 0 };
    s.road.at(38, 0, p);
    mmm.vehicle.restart(p.x, p.z, p.heading);
    mmm.vehicle.speed = mmm.vehicle.vx = mmm.vehicle.vz = 0;
  })()`);
  await sleep(1000);
  assert.equal(await read('!!mmm.roadScene?.painter.enabled'), false, 'painter disabled on scene=0');
  assert.equal(await read('!!mmm.roadScene?.painter.group.visible'), false, 'painter hidden on scene=0');

  const absentResult = await stepOutAndReadCard();
  assert.equal(absentResult.head, 'ALL CLEAR', `same spot without painter reads ALL CLEAR: ${JSON.stringify(absentResult)}`);
  assert.equal(absentResult.calls.length, 0, `no relief call without painter: ${JSON.stringify(absentResult.calls)}`);

  // 3. Painter day far away (Mabou Rivers Trail): stepping out reads ALL CLEAR.
  await openPage(`day=1&relief=0.9&road=${encodeURIComponent('Mabou Rivers Trail')}&f=0.4`);
  await sleep(1000);
  const farResult = await stepOutAndReadCard();
  await shot('relief-painter-far-clear');
  assert.equal(farResult.head, 'ALL CLEAR', `far away on painter day reads ALL CLEAR: ${JSON.stringify(farResult)}`);
  assert.equal(farResult.calls.length, 0, `no relief call far away: ${JSON.stringify(farResult.calls)}`);

  assert.deepEqual(errors, [], `runtime errors: ${errors.join('; ')}`);
  console.log('PASS relief-painter-browser: painter day beside painter -> SEEN + painter call; scene=0 same spot -> ALL CLEAR; far away on painter day -> ALL CLEAR');
} finally {
  await c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
}
