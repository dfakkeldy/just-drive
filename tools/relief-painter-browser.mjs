// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Proves roadside relief witness rules on real baked Mabou land in Get Fired (mode=fired) on desktop (1280x800) and phone (390x844):
// 1. Desktop mode=fired on painter day (day=1) right beside the roadside painter on Mabou Mines Road:
//    stepping out (KeyB) reads SEEN with a painter line, files one painter complaint (-71), counts once, and pays exact first-of-kind Get Fired points (300).
// 2. Desktop mode=fired beside another live person (Finlay Point wharf deckhand, target -73) in the same run:
//    reads SEEN with a deckhand line, counts once (no double counting even if a house also sees), and pays exact repeat Get Fired points (141 -> total 441).
// 3. Desktop mode=fired house-seen baseline (no people nearby): pays the exact same first-of-kind points (300) as a person-seen break.
// 4. Phone 390x844 LOW (touch=1) mode=fired beside the painter AND beside the Finlay Point deckhand:
//    real CDP touch tap on #relief reads SEEN, card fits cleanly inside 390x844, counts once each, pays 300 then 141 (total 441).
// 5. Desktop mode=fired on non-painter day (scene=0) at the exact same painter spot: hidden/absent painter never counts -> ALL CLEAR, 0 calls, 0 points.
// 6. Desktop mode=fired on painter day far away (Mabou Rivers Trail): ALL CLEAR, 0 calls, 0 points.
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
const key = (type, code) => c.send('Input.dispatchKeyEvent', { type, code, key: code === 'KeyB' ? 'b' : code, windowsVirtualKeyCode: code === 'KeyB' ? 66 : 0 });
const touch = async (type, touchPoints) => {
  const r = await c.send('Input.dispatchTouchEvent', { type, touchPoints });
  assert.ok(!r.error, JSON.stringify(r.error));
};

async function openPage(phone, query) {
  await c.send('Emulation.setDeviceMetricsOverride', { width: phone ? 390 : 1280, height: phone ? 844 : 800, deviceScaleFactor: 1, mobile: phone });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: 5 });
  const url = new URL(`/?x=1&title=1&hud=1&radio=0&res=1&${phone ? 'touch=1&q=low&' : ''}${query}`, first);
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

async function stepOutAndReadCard(useTouch = false) {
  const before = await read('mmm.relief.breaks');
  if (useTouch) {
    // Wait briefly for #relief to show as ready before tapping.
    let box = null;
    for (let i = 0; i < 20; i++) {
      box = await read(`(()=>{
        const el = document.getElementById('relief');
        if (!el || el.hidden) return null;
        const r = el.getBoundingClientRect();
        return { ready: el.classList.contains('ready'), cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
      })()`);
      if (box?.ready && box.w > 0 && box.h > 0) break;
      await sleep(200);
    }
    assert.ok(box?.ready, `phone #relief button ready before tap: ${JSON.stringify(box)}`);
    await touch('touchStart', [{ x: Math.round(box.cx), y: Math.round(box.cy), id: 1 }]);
    await sleep(60);
    await touch('touchEnd', []);
  } else {
    await key('keyDown', 'KeyB'); await sleep(80); await key('keyUp', 'KeyB');
  }
  let finished = false;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    if (await read(`mmm.relief.breaks > ${before}`)) { finished = true; break; }
  }
  assert.equal(finished, true, 'relief break finished');
  return await read(`(()=>{
    const card = document.getElementById('reliefCard');
    const r = card?.getBoundingClientRect();
    const note = document.getElementById('firedNote');
    const nr = note && !note.hidden ? note.getBoundingClientRect() : null;
    const overlapsFiredNote = !!(r && nr && nr.width > 0 && nr.height > 0 && r.top < nr.bottom && nr.top < r.bottom && r.left < nr.right && nr.left < r.right);
    const head = card?.querySelector('strong')?.textContent ?? '';
    const text = card?.querySelector('div')?.textContent ?? '';
    const calls = mmm.shift.complaints.all.filter(c => c.kind === 'relief').map(c => ({ target: c.target, customer: c.customer, line: c.line }));
    const evs = mmm.shift.score.recent.filter(e => e.kind === 'relief');
    const lastEv = evs.at(-1) ?? null;
    return {
      hidden: !!card?.hidden,
      inside: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
      overlapsFiredNote,
      head, text,
      breaks: mmm.relief.breaks,
      calls,
      reliefEvents: evs.length,
      firedTotal: mmm.fired ? mmm.fired.book.total : null,
      firedReliefCount: mmm.fired ? (mmm.fired.book.kinds.get('relief')?.count ?? 0) : null,
      awardOfLast: mmm.fired && lastEv ? mmm.fired.awardOf(lastEv) : null,
    };
  })()`);
}

async function parkBesideDeckhand() {
  await read(`(()=>{
    const p = mmm.deckhand.group.position;
    const hit = mmm.roads.nearest(p.x, p.z, 80);
    const tx = hit ? hit.x : p.x + 8;
    const tz = hit ? hit.z : p.z;
    const h = hit ? hit.heading : 0;
    mmm.vehicle.restart(tx, tz, h);
    mmm.vehicle.speed = mmm.vehicle.vx = mmm.vehicle.vz = 0;
    mmm.relief.level = 0.9;
  })()`);
  let visible = false;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    const st = await read(`(()=>{
      const p = mmm.deckhand.group.position, v = mmm.vehicle;
      return { visible: !!mmm.deckhand.group.visible, dist: Math.hypot(v.x - p.x, v.z - p.z) };
    })()`);
    if (st.visible && st.dist < 40) { visible = true; break; }
  }
  assert.equal(visible, true, 'Finlay Point wharf deckhand loaded and visible within 40 m');
}

try {
  await c.send('Page.enable');
  await c.send('Runtime.enable');

  // 1. Desktop 1280x800 mode=fired on painter day (day=1): park beside roadside painter and step out.
  await openPage(false, 'mode=fired&boss=0&day=1&relief=0.9&at=618982.72,5109266.90,350');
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

  const seenResult = await stepOutAndReadCard(false);
  await shot('relief-painter-seen');
  assert.equal(seenResult.hidden, false, `relief card visible: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.overlapsFiredNote, false, `desktop reliefCard does not overlap firedNote: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.head, 'SEEN', `card heading SEEN beside painter: ${JSON.stringify(seenResult)}`);
  assert.match(seenResult.text, /painter/i, `card line mentions painter: ${JSON.stringify(seenResult)}`);
  assert.doesNotMatch(seenResult.text, /\b(window|curtain|screen door|hedge)\b/i, `no house text on card: ${seenResult.text}`);
  assert.equal(seenResult.calls.length, 1, `one relief complaint filed: ${JSON.stringify(seenResult.calls)}`);
  assert.equal(seenResult.calls[0].target, -71, `painter target -71: ${JSON.stringify(seenResult.calls[0])}`);
  assert.equal(seenResult.calls[0].customer, 'the painter on Mabou Mines Road');
  assert.doesNotMatch(seenResult.calls[0].line, /\b(window|curtain|hedge|end of my lane|home delivery)\b/i,
    `painter office call uses painter text, not house text: ${seenResult.calls[0].line}`);
  assert.equal(seenResult.reliefEvents, 1, `painter break counted once in shift.score: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.firedReliefCount, 1, `painter break counted once in fired.book: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.awardOfLast, 300, `desktop mode=fired painter awardOf === 300: ${JSON.stringify(seenResult)}`);
  assert.equal(seenResult.firedTotal, 300, `desktop mode=fired painter total === 300: ${JSON.stringify(seenResult)}`);

  // 2. Desktop 1280x800 mode=fired beside ANOTHER person (Finlay Point wharf deckhand) in the same run:
  //    counts once (zero double count even if a house is nearby) and pays exact repeat relief award (+150 -> 450).
  await parkBesideDeckhand();
  const deckhandResult = await stepOutAndReadCard(false);
  await shot('relief-deckhand-fired');
  assert.equal(deckhandResult.hidden, false);
  assert.equal(deckhandResult.head, 'SEEN', `card heading SEEN beside deckhand: ${JSON.stringify(deckhandResult)}`);
  assert.match(deckhandResult.text, /deckhand/i, `card line mentions deckhand: ${JSON.stringify(deckhandResult)}`);
  assert.doesNotMatch(deckhandResult.text, /\b(window|curtain|screen door|hedge)\b/i, `no house text on deckhand card: ${deckhandResult.text}`);
  assert.equal(deckhandResult.calls.length, 2, `second person adds exactly one complaint (no house double count): ${JSON.stringify(deckhandResult.calls)}`);
  assert.equal(deckhandResult.calls[1].target, -73, `deckhand target -73: ${JSON.stringify(deckhandResult.calls[1])}`);
  assert.equal(deckhandResult.reliefEvents, 2, `deckhand break counted once: ${JSON.stringify(deckhandResult)}`);
  assert.equal(deckhandResult.firedReliefCount, 2, `fired.book counted 2 relief breaks total: ${JSON.stringify(deckhandResult)}`);
  assert.equal(deckhandResult.awardOfLast, 141, `desktop mode=fired second relief awardOf === 141 (150 * 0.75 * 1.25): ${JSON.stringify(deckhandResult)}`);
  assert.equal(deckhandResult.firedTotal, 441, `desktop mode=fired total after painter + deckhand === 441: ${JSON.stringify(deckhandResult)}`);

  // 3. Desktop 1280x800 mode=fired house-seen baseline (no live people nearby): proves exact points parity (300) with painter-seen.
  await openPage(false, 'mode=fired&boss=0&day=1&scene=0&relief=0.9');
  await sleep(800);
  const houseResult = await stepOutAndReadCard(false);
  assert.equal(houseResult.head, 'SEEN', `village start sees a house: ${JSON.stringify(houseResult)}`);
  assert.equal(houseResult.calls.length, 1);
  assert.ok(houseResult.calls[0].target >= 0, `house baseline uses non-negative house index: ${JSON.stringify(houseResult.calls[0])}`);
  assert.equal(houseResult.awardOfLast, seenResult.awardOfLast, `painter award (${seenResult.awardOfLast}) matches house award (${houseResult.awardOfLast})`);
  assert.equal(houseResult.firedTotal, seenResult.firedTotal, `painter total (${seenResult.firedTotal}) matches house total (${houseResult.firedTotal})`);

  // 4. Phone 390x844 LOW (touch=1) mode=fired beside painter AND beside Finlay Point deckhand via real touch tap on #relief.
  await openPage(true, 'mode=fired&boss=0&day=1&relief=0.9&at=618982.72,5109266.90,350');
  await read(`(()=>{
    const s = mmm.roadScene;
    const p = { x: 0, z: 0, heading: 0 };
    s.road.at(38, 0, p);
    mmm.vehicle.restart(p.x, p.z, p.heading);
    mmm.vehicle.speed = mmm.vehicle.vx = mmm.vehicle.vz = 0;
  })()`);
  await sleep(1200);
  const phonePainter = await stepOutAndReadCard(true);
  await shot('relief-painter-fired-phone');
  assert.equal(phonePainter.hidden, false);
  assert.equal(phonePainter.inside, true, `phone relief card fits inside 390x844: ${JSON.stringify(phonePainter)}`);
  assert.equal(phonePainter.overlapsFiredNote, false, `phone reliefCard does not overlap firedNote: ${JSON.stringify(phonePainter)}`);
  assert.equal(phonePainter.head, 'SEEN');
  assert.match(phonePainter.text, /painter/i);
  assert.equal(phonePainter.calls.length, 1);
  assert.equal(phonePainter.calls[0].target, -71);
  assert.equal(phonePainter.reliefEvents, 1);
  assert.equal(phonePainter.awardOfLast, 300, `phone mode=fired painter awardOf === 300: ${JSON.stringify(phonePainter)}`);
  assert.equal(phonePainter.firedTotal, 300, `phone mode=fired painter total === 300: ${JSON.stringify(phonePainter)}`);

  await parkBesideDeckhand();
  const phoneDeckhand = await stepOutAndReadCard(true);
  assert.equal(phoneDeckhand.hidden, false);
  assert.equal(phoneDeckhand.inside, true, 'phone deckhand relief card fits inside 390x844');
  assert.equal(phoneDeckhand.head, 'SEEN');
  assert.match(phoneDeckhand.text, /deckhand/i);
  assert.equal(phoneDeckhand.calls.length, 2);
  assert.equal(phoneDeckhand.calls[1].target, -73);
  assert.equal(phoneDeckhand.reliefEvents, 2);
  assert.equal(phoneDeckhand.awardOfLast, 141, `phone mode=fired deckhand awardOf === 141: ${JSON.stringify(phoneDeckhand)}`);
  assert.equal(phoneDeckhand.firedTotal, 441, `phone mode=fired total === 441: ${JSON.stringify(phoneDeckhand)}`);

  // 5. Desktop mode=fired on non-painter day (scene=0) at the EXACT same spot: hidden/absent painter never counts.
  await openPage(false, 'mode=fired&boss=0&day=1&scene=0&relief=0.9&at=618982.72,5109266.90,350');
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

  const absentResult = await stepOutAndReadCard(false);
  assert.equal(absentResult.head, 'ALL CLEAR', `same spot without painter reads ALL CLEAR: ${JSON.stringify(absentResult)}`);
  assert.equal(absentResult.calls.length, 0, `no relief call without painter: ${JSON.stringify(absentResult.calls)}`);
  assert.equal(absentResult.reliefEvents, 0);
  assert.equal(absentResult.firedTotal, 0);

  // 6. Desktop mode=fired on painter day far away (Mabou Rivers Trail): stepping out reads ALL CLEAR.
  await openPage(false, `mode=fired&boss=0&day=1&relief=0.9&road=${encodeURIComponent('Mabou Rivers Trail')}&f=0.4`);
  await sleep(1000);
  const farResult = await stepOutAndReadCard(false);
  await shot('relief-painter-far-clear');
  assert.equal(farResult.head, 'ALL CLEAR', `far away on painter day reads ALL CLEAR: ${JSON.stringify(farResult)}`);
  assert.equal(farResult.calls.length, 0, `no relief call far away: ${JSON.stringify(farResult.calls)}`);
  assert.equal(farResult.reliefEvents, 0);
  assert.equal(farResult.firedTotal, 0);

  assert.deepEqual(errors, [], `runtime errors: ${errors.join('; ')}`);
  console.log('PASS relief-painter-browser: desktop + phone mode=fired painter & deckhand -> SEEN, counted once, exact parity with house (300/141); scene=0 & trail -> ALL CLEAR (0 pts)');
} finally {
  await c.close();
  await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`);
}
