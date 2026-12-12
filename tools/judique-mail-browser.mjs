// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Verifies Judique Mail Madness title card, the Judique General Store door prompt on Highway 19,
// the post office counter complaint interior (draw budget, layout, touch targets, full 3-visitor flow,
// zero indoor penalty on exit), and the shift-report store counter button on desktop (1280x800) and phone (390x844).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const FORBIDDEN_MARKS = /\b(canada\s*post|postes\s*canada|royal\s*mail|usps|purolator|fedex|ups)\b/i;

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
      width:r.width,height:r.height,
      inside:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
      uncovered:!!hit&&(hit===b||b.contains(hit)),
    };
  });
})()`);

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

  // 2. Pull up outside the Judique General Store on Highway 19 -> store door prompt appears
  // Store centre is E 617107.2, N 5081472.6 (az 79°). Placing the car on the road apron at E 617124.0, N 5081475.8 facing 259° looks at the store front without touching roadside boxes.
  await open(phone, 'mode=mail&area=judique&at=617124.0,5081475.8,259&day=2&run=1');
  await until(`${tag}: store door prompt shown`, "!document.getElementById('doorPrompt')?.hidden", 15);
  await sleep(600);
  const prompt = await boxInfo('doorPrompt');
  assert.equal(prompt?.shown, true, `${tag}: door prompt visible`);
  assert.equal(prompt?.inside, true, `${tag}: door prompt fits viewport`);
  assert.equal(prompt?.overflow, false, `${tag}: no overflow at store door`);
  assert.match(prompt?.text ?? '', /Judique General Store/);
  assert.doesNotMatch(prompt?.text ?? '', FORBIDDEN_MARKS);
  const doorBtns = await buttonsCheck('#doorPrompt button');
  assert.equal(doorBtns.length, 1);
  assert.ok(doorBtns[0].height >= 44, `${tag}: GO IN button height >= 44 (${doorBtns[0].height})`);
  assert.equal(doorBtns[0].uncovered, true, `${tag}: GO IN button uncovered`);
  await shot(`jmm-store-door-${tag}`);

  // 3. Enter the Judique General Store post office counter via the door prompt
  await read("document.querySelector('#doorPrompt button').click()");
  await until(`${tag}: inside judique-counter`, "mmm.interiors.busy && mmm.interiors.doorId==='judique-counter' && !!document.getElementById('counterNext')", 10);
  await sleep(500);

  // Open counter -> wait for visitor 1 to walk up to the counter and present their complaint
  await read("document.getElementById('counterNext').click()");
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

  // 4. Step through all 3 walk-in visitors to summary and step back outside cleanly
  for (let step = 0; step < 24; step++) {
    const busy = await read('mmm.interiors.busy');
    if (!busy) break;
    const phase = await read('mmm.interiors.game?.session?.phase ?? null');
    if (phase === 'complaint') {
      await read("document.querySelector('#counterPanel .cntActions button')?.click()");
    } else if (phase === 'reaction' || phase === 'summary' || phase === 'intro' || phase === 'entering' || phase === 'leaving') {
      await read("document.getElementById('counterNext')?.click()");
    }
    await sleep(220);
  }
  await until(`${tag}: exited counter back to Highway 19`, '!mmm.interiors.busy', 10);
  const afterExit = await read('({calls: mmm.shift.complaints.all.length, indoor: mmm.shift.indoorParcels})');
  assert.equal(afterExit.calls, 0, `${tag}: stepping out of counter files zero complaints`);
  assert.equal(afterExit.indoor, 0, `${tag}: counter does not count as an indoor parcel`);

  // 5. Desktop: end shift with a real Judique complaint -> #storeCounterButton opens counter with that real complaint
  if (!phone) {
    await read(`(()=>{const v=mmm.vehicle;mmm.shift.complaints.add({kind:'lawnDamage',target:1,at:120,x:v.x,z:v.z,road:1,customer:'A regular on Hillsdale Road',line:'Left two muddy ruts right beside my spruce hedge.',seen:false});mmm.shift.end();})()`);
    await until('shift report visible', "!document.getElementById('shiftReport')?.hidden", 10);
    await sleep(250);
    const reportBtn = await boxInfo('storeCounterButton');
    assert.equal(reportBtn?.shown, true, 'shift report shows Judique store counter button');
    assert.equal(reportBtn?.inside, true, 'storeCounterButton fits viewport');
    assert.ok(reportBtn.height >= 44, `storeCounterButton height >= 44 (${reportBtn.height})`);
    await read("document.getElementById('storeCounterButton').click()");
    await until('counter opened from shift report', "mmm.interiors.busy && mmm.interiors.doorId==='judique-counter' && !!document.getElementById('counterNext')", 10);
    await read("document.getElementById('counterNext').click()");
    await until('real shift complaint heard at counter', "document.querySelector('#counterPanel .cntQuote p')?.textContent?.includes('muddy ruts right beside my spruce hedge')", 10);
    await read("document.querySelector('#interiorHud button').click()");
    await until('exited counter back to shift report', "!mmm.interiors.busy && !document.getElementById('shiftReport')?.hidden", 10);
  }

  console.log(`PASS ${tag}: Judique Mail Madness title, store door, counter scene (${drawCalls} calls), 3-visitor flow and zero-penalty exit`);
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
