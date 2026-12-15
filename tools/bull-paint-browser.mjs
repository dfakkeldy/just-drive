// Only run through tools/yard-shots.sh, which owns tools/browser.sh and its shared slot.
// Verifies the Highland bull painting side quest (#1676) on desktop (1280x800) and phone (390x844),
// with and without the seasonal Santa hat: prompt, half-done canvas, leave & resume, mail shift clock
// ticking while painting, gravel dust on wet paint, finished framed painting, local-storage gallery,
// 1884 isolation and Just Drive wording.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const MAIL_WORDS = /\b(mail|post|route|shift|carrier|delivery|flyers?)\b/i;

const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const errors = [];
const requestedUrls = [];
const c = await cdp(tab.webSocketDebuggerUrl, {
  deadline: 360000,
  onEvent: e => {
    if (e.method === 'Runtime.exceptionThrown') errors.push(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text);
    if (e.method === 'Network.requestWillBeSent' && e.params?.request?.url) requestedUrls.push(e.params.request.url);
  },
});
await c.send('Network.enable');
const STUDIO_URL = /\/bull-paint(?:\.ts|-[A-Za-z0-9_-]+\.js)(?:\?|$)/;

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

async function pressSelector(phone, selector) {
  const b = await read(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();
    const cx=Math.max(1,Math.min(innerWidth-1,r.left+r.width/2)),cy=Math.max(1,Math.min(innerHeight-1,r.top+r.height/2));
    const hit=document.elementFromPoint(cx,cy);
    return {cx,cy,width:r.width,height:r.height,inside:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,uncovered:!!hit&&(hit===e||e.contains(hit))};})()`);
  assert.ok(b, `found ${selector}`);
  assert.equal(b.inside, true, `${selector} inside viewport`);
  assert.equal(b.uncovered, true, `${selector} uncovered`);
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

async function dragOnCanvas(phone, normPoints) {
  const rect = await read(`(()=>{const r=document.getElementById('bullPaintCanvas').getBoundingClientRect();return {left:r.left,top:r.top,width:r.width,height:r.height};})()`);
  const pts = normPoints.map(([u, v]) => ({ x: Math.round(rect.left + rect.width * u), y: Math.round(rect.top + rect.height * v) }));
  if (phone) {
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
    for (let i = 1; i < pts.length; i++) {
      await sleep(16);
      await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pts[i]] });
    }
    await sleep(20);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0].x, y: pts[0].y, button: 'left', clickCount: 1 });
    for (let i = 1; i < pts.length; i++) {
      await sleep(16);
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[i].x, y: pts[i].y, button: 'left', buttons: 1 });
    }
    await sleep(20);
    await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, button: 'left', clickCount: 1 });
  }
}

async function pressKey(key, code) {
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
  await sleep(30);
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
}

async function open(phone, query) {
  requestedUrls.length = 0;
  await c.send('Emulation.setDeviceMetricsOverride', {
    width: phone ? 390 : 1280,
    height: phone ? 844 : 800,
    deviceScaleFactor: 1,
    mobile: phone,
  });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 0 });
  const url = `${new URL(first).origin}/?${query}`;
  await c.send('Page.navigate', { url });
  await until(`settled (${query})`, `document.title === 'settled' || document.documentElement.dataset.mmmReady === '1'`, 120);
  await sleep(500);
}

const BULL_AT = 'at=618986.79,5109247.36,335';

async function runFlow({ label, phone, hat, mailMode }) {
  const modeQ = mailMode ? 'mode=mail' : 'mode=explore';
  const hatQ = hat ? 'christmas=1&date=2026-12-20&hour=14' : 'christmas=0&date=2026-10-14&hour=14';
  const phoneQ = phone ? '&touch=1&q=low' : '';
  await open(phone, `${modeQ}&${BULL_AT}&${hatQ}&weather=clear&day=3&radio=0&run=1${phoneQ}`);
  await read(`localStorage.removeItem('mmm.bullPaint.mail.v1'); localStorage.removeItem('mmm.bullPaint.explore.v1')`);

  // Wait for Blender bull + prompt
  await until(`${label}: bull loaded & prompt`, `!!window.mmm?.bullPaint?.promptVisible && !!window.mmm?.animals?.bullPosition?.loaded`, 40);
  if (hat) {
    await until(`${label}: Santa hat attached`, `!!window.mmm?.christmas?.bull?.attached`, 15);
  }
  await sleep(400);

  // Lazy load proof: neither studio instance nor bull-paint studio module requested before opening easel!
  const beforeStudioNull = await read(`window.mmm.bullPaint.activeStudio === null`);
  assert.equal(beforeStudioNull, true, `${label}: paint studio not instantiated before opening easel`);
  assert.equal(requestedUrls.some(u => STUDIO_URL.test(u)), false, `${label}: paint studio module not requested before opening easel`);

  const prompt = await boxInfo('bullPaintPrompt');
  assert.ok(prompt?.shown && prompt.inside && !prompt.overflow, `${label}: prompt visible and inside viewport`);
  if (!mailMode) assert.doesNotMatch(prompt.text, MAIL_WORDS, `${label}: explore prompt free of mail words`);
  await shot(`${label}-prompt`);

  // Open the easel via real tap/click and confirm studio module actually loaded lazily
  await pressSelector(phone, '#bullPaintOpenBtn');
  await until(`${label}: easel modal open`, `!!window.mmm?.bullPaint?.busy && !document.getElementById('bullPaintModal')?.hidden`, 15);
  assert.equal(requestedUrls.some(u => STUDIO_URL.test(u)), true, `${label}: paint studio module loaded on open (saw: ${requestedUrls.filter(u => u.includes('bull-paint')).join(', ')})`);
  await sleep(700); // allow live WebGL capture + charcoal under-sketch
  // Sample shift clock STRICTLY inside the open easel session
  const clockInEaselBefore = mailMode ? await read(`window.mmm.shift.elapsed`) : 0;

  // Verify P / I / L / M / O shortcuts do NOT open Pause, Replay, Places, BigMap, or road screenshot behind the easel
  if (!phone) {
    await pressKey('p', 'KeyP');
    await pressKey('i', 'KeyI');
    await pressKey('l', 'KeyL');
    await pressKey('m', 'KeyM');
    await pressKey('o', 'KeyO');
    await sleep(100);
    const leaked = await read(`({ pause: !document.getElementById('pauseScreen')?.hidden, replay: !document.getElementById('replayPanel')?.hidden, places: !!window.mmm.places?.busy, map: !!window.mmm.bigMap?.busy, stillOpen: !!window.mmm.bullPaint?.busy })`);
    assert.deepEqual(leaked, { pause: false, replay: false, places: false, map: false, stillOpen: true }, `${label}: P/I/L/M/O blocked while painting`);
  }

  const modal = await boxInfo('bullPaintModal');
  assert.ok(modal?.shown && !modal.overflow, `${label}: easel modal fits cleanly`);

  // Paint half the canvas using real mouse/touch drags (bull, horns, hat, sea & sky)
  await pressSelector(phone, '[data-swatch="ochre"]');
  await pressSelector(phone, '.bpBrush[data-brush="2"]');
  await dragOnCanvas(phone, [[0.30, 0.46], [0.50, 0.46], [0.66, 0.48], [0.64, 0.55], [0.34, 0.55], [0.34, 0.62], [0.62, 0.62]]);
  await pressSelector(phone, '[data-swatch="sea"]');
  await dragOnCanvas(phone, [[0.08, 0.34], [0.28, 0.35], [0.52, 0.34], [0.78, 0.36]]);
  await pressSelector(phone, '[data-swatch="sky"]');
  await dragOnCanvas(phone, [[0.14, 0.16], [0.38, 0.14], [0.62, 0.18]]);
  if (hat) {
    await pressSelector(phone, '[data-swatch="red"]');
    await pressSelector(phone, '.bpBrush[data-brush="1"]');
    await dragOnCanvas(phone, [[0.36, 0.28], [0.48, 0.28], [0.56, 0.34], [0.44, 0.38]]);
  }
  await sleep(300);

  const halfState = await read(`({strokes: window.mmm.bullPaint.state.strokes, cov: window.mmm.bullPaint.state.coverage, finishDisabled: document.getElementById('bullPaintFinishBtn').disabled})`);
  assert.ok(halfState.strokes >= 3 && halfState.cov > 0.12 && !halfState.finishDisabled, `${label}: half-done strokes recorded (${JSON.stringify(halfState)})`);
  await shot(`${label}-half`);

  // Test leave via Esc (desktop) or Leave button (phone), then resume!
  if (phone) await pressSelector(phone, '#bullPaintLeave');
  else await pressKey('Escape', 'Escape');
  await until(`${label}: returned to road`, `!window.mmm.bullPaint.busy && window.mmm.bullPaint.promptVisible`, 10);
  const resumeText = await read(`document.getElementById('bullPaintOpenBtn').textContent`);
  assert.match(resumeText, /RESUME PAINTING/i, `${label}: prompt offers resume after mid-painting exit`);

  // Reopen and finish painting the rest of the canvas
  await pressSelector(phone, '#bullPaintOpenBtn');
  await until(`${label}: easel resumed`, `!!window.mmm.bullPaint.busy`, 10);
  await sleep(300);

  await pressSelector(phone, '[data-swatch="sky"]');
  await pressSelector(phone, '.bpBrush[data-brush="2"]');
  await dragOnCanvas(phone, [[0.06, 0.08], [0.50, 0.08], [0.94, 0.08], [0.94, 0.22], [0.06, 0.22]]);
  await pressSelector(phone, '[data-swatch="sea"]');
  await dragOnCanvas(phone, [[0.06, 0.32], [0.94, 0.32], [0.94, 0.44], [0.06, 0.44]]);
  await pressSelector(phone, '[data-swatch="ochre"]');
  await dragOnCanvas(phone, [[0.14, 0.48], [0.86, 0.48], [0.86, 0.55], [0.14, 0.55], [0.14, 0.62], [0.86, 0.62]]);
  await pressSelector(phone, '[data-swatch="steel"]');
  await dragOnCanvas(phone, [[0.06, 0.68], [0.94, 0.68], [0.94, 0.78], [0.06, 0.78]]);
  await pressSelector(phone, '[data-swatch="grass"]');
  await dragOnCanvas(phone, [[0.06, 0.84], [0.94, 0.84], [0.94, 0.94], [0.06, 0.94]]);
  if (hat) {
    await pressSelector(phone, '[data-swatch="red"]');
    await pressSelector(phone, '.bpBrush[data-brush="1"]');
    await dragOnCanvas(phone, [[0.34, 0.26], [0.58, 0.26], [0.56, 0.38], [0.36, 0.38]]);
  }
  await sleep(300);

  if (mailMode) {
    const clockInEaselAfter = await read(`window.mmm.shift.elapsed`);
    assert.ok(clockInEaselAfter > clockInEaselBefore + 0.5, `${label}: mail shift clock kept running while easel stayed open (${clockInEaselBefore.toFixed(1)} -> ${clockInEaselAfter.toFixed(1)})`);
    const clockPill = await boxInfo('bullPaintClock');
    assert.ok(clockPill?.shown, `${label}: mail shift clock pill visible while painting`);
  }

  // Sign & finish
  await pressSelector(phone, '#bullPaintFinishBtn');
  await until(`${label}: finish panel visible`, `!document.getElementById('bullPaintFinishPanel').hidden`, 10);
  await sleep(350);

  const storageKey = mailMode ? 'mmm.bullPaint.mail.v1' : 'mmm.bullPaint.explore.v1';
  // Verify opening finish panel does NOT save prematurely before signing
  const preSignSaved = await read(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)}) || '[]').length`);
  assert.equal(preSignSaved, 0, `${label}: finish panel does not prematurely save before signing`);

  const finishData = await read(`({
    title: document.getElementById('bullPaintTitleInput').value,
    comment: document.getElementById('bullPaintComment').textContent,
    previewOk: document.getElementById('bullPaintPreview').src.startsWith('data:image/png'),
    overflow: document.documentElement.scrollWidth > innerWidth + 1,
  })`);
  assert.ok(finishData.title.length >= 4 && finishData.previewOk && !finishData.overflow, `${label}: finish panel valid (${JSON.stringify(finishData)})`);
  if (!mailMode) {
    assert.doesNotMatch(`${finishData.title} ${finishData.comment}`, MAIL_WORDS, `${label}: finish view free of mail words in Just Drive`);
  }
  await shot(`${label}-finished`);

  // Real title edit + Keep Painting preserves edited title + Sign & back to road saves ONE entry!
  const customTitle = hat ? 'Winter Bull Above the Sea' : 'Mabou Mines Afternoon';
  await pressSelector(phone, '#bullPaintShuffleTitle');
  await pressSelector(phone, '#bullPaintTitleInput');
  await read(`(()=>{const i=document.getElementById('bullPaintTitleInput');i.focus();i.select();})()`);
  await c.send('Input.insertText', { text: customTitle });
  await sleep(120);
  // Keep painting -> Sign & Finish must preserve the player's edited title
  await pressSelector(phone, '#bullPaintKeepPainting');
  await until(`${label}: back on paint stage`, `!document.getElementById('bullPaintStage').hidden`, 10);
  await pressSelector(phone, '#bullPaintFinishBtn');
  await until(`${label}: finish panel reopened`, `!document.getElementById('bullPaintFinishPanel').hidden`, 10);
  const keptTitle = await read(`document.getElementById('bullPaintTitleInput').value`);
  assert.equal(keptTitle, customTitle, `${label}: Keep painting preserves player-edited title`);
  await pressSelector(phone, '#bullPaintDoneRoad');
  await until(`${label}: back on road after finish`, `!window.mmm.bullPaint.busy`, 10);

  const savedRows = await read(`JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)}) || '[]')`);
  assert.equal(savedRows.length, 1, `${label}: exactly one signed painting saved (no duplicates)`);
  assert.equal(savedRows[0].title, customTitle, `${label}: signed title matches player edit`);
  // Cross-mode gallery isolation: opposite mode key must stay empty
  const otherKey = mailMode ? 'mmm.bullPaint.explore.v1' : 'mmm.bullPaint.mail.v1';
  const otherRows = await read(`JSON.parse(localStorage.getItem(${JSON.stringify(otherKey)}) || '[]')`);
  assert.equal(otherRows.length, 0, `${label}: opposite mode gallery untouched`);
}

// 1. Desktop (1280x800) with Santa hat (mail mode — verifies shift clock running + hat)
await runFlow({ label: 'desktop-hat', phone: false, hat: true, mailMode: true });
// 2. Desktop (1280x800) without Santa hat (Just Drive mode — verifies zero mail words + no hat)
await runFlow({ label: 'desktop-nohat', phone: false, hat: false, mailMode: false });
// 3. Phone (390x844) with Santa hat (mail mode)
await runFlow({ label: 'phone-hat', phone: true, hat: true, mailMode: true });
// 4. Phone (390x844) without Santa hat (Just Drive mode)
await runFlow({ label: 'phone-nohat', phone: true, hat: false, mailMode: false });

// 5. Pinned trip link (?trip=paint-bull) auto-opens at the easel & shift closing time closes cleanly keeping draft
await open(false, 'mode=mail&trip=paint-bull&christmas=0&weather=clear&day=3&radio=0&run=1');
await until('trip=paint-bull auto-opens easel', `!!window.mmm?.bullPaint?.busy`, 40);
await dragOnCanvas(false, [[0.35, 0.50], [0.60, 0.52]]);
await read(`window.mmm.shift.end()`);
await until('shift closing closes easel and keeps draft', `!window.mmm.bullPaint.busy && window.mmm.bullPaint.state.hasDraft && !document.getElementById('shiftReport').hidden`, 10);

// 6. 1884 era completely excludes bull painting
await open(false, `mode=explore&era=1884&${BULL_AT}&weather=clear&radio=0&run=1`);
const era1884 = await read(`window.mmm?.bullPaint === null`);
assert.equal(era1884, true, '1884 era excludes bull painting');

// 7. Player link (?trip=paint-bull) with NO test keys: real title card, Press Start -> easel opens!
// Covers desktop & phone, mail mode (no depot loading takeover), saved drone in localStorage (kept intact),
// title-card mode/vehicle switching, and standalone drone seeing the Highland bull.
async function openPlain(phone, query, storage) {
  await c.send('Emulation.setDeviceMetricsOverride', {
    width: phone ? 390 : 1280,
    height: phone ? 844 : 800,
    deviceScaleFactor: 1,
    mobile: phone,
  });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: phone, maxTouchPoints: phone ? 5 : 0 });
  const origin = new URL(first).origin;
  await c.send('Page.navigate', { url: `${origin}/` });
  await sleep(250);
  await read(`(() => { localStorage.clear(); sessionStorage.clear(); const s = ${JSON.stringify(storage)}; for (const [k,v] of Object.entries(s)) localStorage.setItem(k, v); })()`);
  await c.send('Page.navigate', { url: `${origin}/?${query}` });
  await until(`title card (${query})`, `!!document.getElementById('titleStart') && document.getElementById('title')?.hidden === false`, 90);
  await sleep(300);
}

for (const [label, phone, query, storage] of [
  ['plain-desktop-mail', false, 'trip=paint-bull', {}],
  ['plain-phone-mail', true, 'trip=paint-bull&touch=1&q=low', {}],
  ['plain-desktop-saved-drone', false, 'trip=paint-bull', { 'mmm.mode': 'explore', 'mmm.vehicle': 'drone' }],
  ['plain-phone-saved-drone', true, 'trip=paint-bull&touch=1&q=low', { 'mmm.mode': 'explore', 'mmm.vehicle': 'drone' }],
  ['plain-mail-stale-driveAt', false, 'trip=paint-bull&mode=mail&driveAt=618986.79,5109247.36,335', {}],
  ['plain-explore-bad-driveAt', false, 'trip=paint-bull&mode=explore&driveAt=not-a-pose', {}],
]) {
  await openPlain(phone, query, storage);
  const pre = await read(`({ vehicleId: window.mmm?.vehicleId, savedVehicle: localStorage.getItem('mmm.vehicle'), startText: document.getElementById('titleStart')?.textContent?.trim() })`);
  assert.equal(pre.vehicleId, 'car', `${label}: bull trip starts in car even if drone is saved`);
  assert.equal(pre.savedVehicle, storage['mmm.vehicle'] ?? null, `${label}: saved vehicle not overwritten before start`);
  await pressSelector(phone, '#titleStart');
  await until(`${label}: easel opens after pressing Start`, `!!window.mmm?.bullPaint?.busy && !document.getElementById('bullPaintModal')?.hidden`, 40);
  const post = await read(`({ indoorOn: document.body.classList.contains('indoorOn'), savedVehicle: localStorage.getItem('mmm.vehicle') })`);
  assert.equal(post.indoorOn, false, `${label}: depot loading bay does not hijack bull trip`);
  assert.equal(post.savedVehicle, storage['mmm.vehicle'] ?? null, `${label}: saved vehicle untouched after start`);
}

// Title-card mode switch and vehicle switch keep ?trip=paint-bull and open the easel on Start
await openPlain(false, 'trip=paint-bull', {});
await pressSelector(false, '#modeExplore');
await sleep(800);
await until('title card after mode switch', `!!document.getElementById('titleStart') && document.getElementById('title')?.hidden === false && window.mmm?.gameMode === 'explore'`, 90);
assert.equal(await read(`new URLSearchParams(location.search).get('trip')`), 'paint-bull', 'mode switch on title card keeps trip=paint-bull');
await pressSelector(false, '#vehicleChoice [data-vehicle="sxs"]');
await sleep(800);
await until('title card after sxs switch', `!!document.getElementById('titleStart') && document.getElementById('title')?.hidden === false && window.mmm?.vehicleId === 'sxs'`, 90);
assert.equal(await read(`new URLSearchParams(location.search).get('trip')`), 'paint-bull', 'sxs switch on title card keeps trip=paint-bull');
await pressSelector(false, '#titleStart');
await until('easel opens after title-card mode + sxs switch', `!!window.mmm?.bullPaint?.busy && !document.getElementById('bullPaintModal')?.hidden`, 40);

// 8. Standalone drone (saved in localStorage) sees the Highland bull on Mabou Mines Road
await openPlain(true, `mode=explore&${BULL_AT}&touch=1&q=low&radio=0&title=1`, { 'mmm.mode': 'explore', 'mmm.vehicle': 'drone' });
const dronePre = await read(`({ vehicleId: window.mmm?.vehicleId, droneActive: !!window.mmm?.drone?.active, saved: localStorage.getItem('mmm.vehicle') })`);
assert.equal(dronePre.vehicleId, 'drone', 'standalone drone active from localStorage');
assert.equal(dronePre.droneActive, true, 'standalone drone launched');
await pressSelector(true, '#titleStart');
await until('standalone drone loads and shows Highland bull', `!!window.mmm?.animals?.bullPosition?.loaded`, 40);
await sleep(400);
await shot('drone-phone-bull');

assert.deepEqual(errors, [], `zero page errors: ${errors.join('; ')}`);
console.log('PASS bull-paint-browser: desktop & 390x844 phone (with and without Santa hat), plain player ?trip=paint-bull (mail + saved drone + title switches), standalone drone bull, prompt/half/finished, leave/resume, mail shift clock & 1884 isolation');
c.close();
process.exit(0);
