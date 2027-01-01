// The full-screen switch in both games, in a real browser. Row: fullscreen-browser.
// REAL: entry, exit, Escape, resize and the refusal all go through the browser's own Fullscreen API with trusted
// mouse, touch and key input; the refusal is a click without a player's gesture. The browser is headless, so nobody
// sees a display change. SIMULATED (named in its output line): a browser without the API.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep } from './cdp.mjs';
const port = process.env.CDP_PORT, base = new URL(process.argv[3] ?? `http://127.0.0.1:${process.env.WEB_PORT}/`);
const out = join(process.env.MMM_CHECK_OUT ?? process.argv[2] ?? process.env.OUT, 'evidence/fullscreen');
mkdirSync(out, { recursive: true });
const GAMES = [['mail', '127.0.0.1', 'start=mabou-harbour-road'], ['just', 'localhost', 'site=just&mode=explore&start=mabou-harbour-road']];
const SIZES = [['wide', 1400, 900, false], ['desktop', 1280, 800, false], ['laptop', 1200, 750, false], ['narrow', 1130, 700, false], ['small', 1000, 650, false], ['window', 800, 600, false], ['phone', 390, 844, true], ['phone-small', 360, 640, true], ['phone-wide', 844, 390, true]];
const IDS = ['titleFullscreen', 'pauseFullscreen', 'fullscreenButton'];

async function open(host, query, width, height, touch, before) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl);
  const read = async expression => (await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.result.value;
  const until = async (expression, label, tries = 60) => { for (let i = 0; i < tries; i++) { if (await read(expression)) return; await sleep(100); } assert.fail(`${label}: ${expression}`); };
  const size = (w, h) => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: touch });
  const press = async selector => {
    const r = await read(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,at=document.elementFromPoint(x,y);return {x,y,w:r.width,h:r.height,inside:r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:at===e||e.contains(at)}})()`);
    assert.ok(r.hit && r.inside && r.w >= 44 && r.h >= 44, `${selector} is a full, uncovered target: ${JSON.stringify(r)}`);
    const { x, y } = r;
    if (touch) { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    else for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const key = async (code, name, text, vk) => { const k = { code, key: name, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await c.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, ...(text ? { text } : {}) }); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); };
  const state = async (on, label) => {
    await until(`(document.fullscreenElement===document.documentElement)===${on}`, label);
    await until(`${JSON.stringify(IDS)}.map(i=>document.getElementById(i)).filter(Boolean).every(e=>e.getAttribute('aria-label')==='${on ? 'Exit full screen' : 'Full screen'}'&&e.textContent==='${on ? 'Exit full screen' : 'Full screen'}')`, `${label}: every label follows the browser`);
  };
  const shot = async name => writeFileSync(join(out, `${name}.png`), Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  await c.send('Page.enable'); await c.send('Runtime.enable');
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: touch });
  await size(width, height);
  if (before) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
  const url = new URL(base); url.hostname = host; url.search = `?q=low&radio=0&title=1&hud=1&${query}${touch ? '&touch=1' : ''}`;
  await c.send('Page.navigate', { url: url.href });
  await until(`!!document.getElementById('titleStart')&&!!window.mmm?.vehicle`, 'title card', 2400);
  await c.send('Page.bringToFront');   // the browser refuses full screen to a page without the focus
  return { c, read, until, size, press, key, state, shot, close: async () => { c.close(); await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); } };
}
/** Boxes of the visible chips and readouts that the desktop chip must not touch. */
const CLEAR = `(()=>{const b=id=>{const e=document.getElementById(id);if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return r.width&&r.height?r:null;};const a=b('fullscreenButton');
 return {road:!!b('roadCondition'),shown:!!a,hits:a?['hud','shiftHud','miniMap','bigMapButton','pauseButton','placesButton','gear','roadCondition','mpChip'].filter(id=>{const r=b(id);return r&&a.left<r.right&&a.right>r.left&&a.top<r.bottom&&a.bottom>r.top;}):[],gap:a?Math.min(...['bigMapButton','pauseButton'].map(b).filter(Boolean).map(r=>r.left))-a.right:0}})()`;

const LONGEST_ROAD_LABEL = 'Temperature dropping · slushy roads, icy bridges';
const ROAD = `(async()=>{const label=${JSON.stringify(LONGEST_ROAD_LABEL)};if(!window.__road&&!document.getElementById('roadCondition')){const {RoadConditionHud}=await import('/src/road-condition-hud.ts');window.__road=new RoadConditionHud();}
 if(window.__road)window.__road.show(label,'slush',true);const e=document.getElementById('roadCondition');e.textContent=label;e.dataset.condition='slush';e.hidden=false;})()`;
const MEASURE = `${ROAD}.then(()=>${CLEAR})`;

for (const [game, host, query] of GAMES) for (const [name, width, height, touch] of SIZES) {
  const label = `${game}-${name}`, p = await open(host, query, width, height, touch);
  try {
    assert.equal(await p.read('document.fullscreenEnabled'), true, 'this browser has the real API');
    await p.state(false, 'starts in the page');
    await p.shot(`${label}-title`);
    await p.press('#titleFullscreen'); await p.state(true, `${label}: title enters`); await p.shot(`${label}-title-on`);
    assert.ok(await p.read(`['c','title','pauseScreen','settings','gear'].every(id=>document.fullscreenElement.contains(document.getElementById(id)))`), 'the picture, controls and panels are all inside the full-screen element');
    await p.press('#titleFullscreen'); await p.state(false, `${label}: title leaves`);
    await p.press('#titleStart'); await p.until(`document.body.classList.contains('gameStarted')&&!document.body.classList.contains('indoorOn')`, 'driving');
    await p.shot(`${label}-hud`);
    // The longest road notice, centred in the same row, as phone-hud-browser.mjs shows it.
    const chip = await p.read(MEASURE);
    assert.ok(touch || chip.road, 'the road notice is there to be covered');
    const wide = !touch && width >= (game === 'mail' ? 1000 : 1130);
    assert.equal(chip.shown, wide, wide ? 'desktop shows the chip' : 'touch and narrow windows keep the driving screen clear');
    assert.deepEqual(chip.hits, [], `${label}: the chip covers nothing`);
    if (wide) {
      assert.equal(chip.gap, 8, 'the chip joins the eight-pixel row');
      await p.press('#fullscreenButton'); await p.state(true, `${label}: chip enters`);
      assert.notEqual(await p.read('document.activeElement.id'), 'fullscreenButton', 'a click gives Space back to the game');
      await p.read(ROAD); await p.shot(`${label}-hud-on`); assert.deepEqual((await p.read(MEASURE)).hits, [], 'the longer label covers nothing');
      await p.key('Escape', 'Escape', '', 27); await p.state(false, `${label}: Escape leaves and the label follows`);
      assert.ok(await p.read(`document.getElementById('pauseScreen').hidden`), 'the browser keeps that Escape: the game does not pause');
      await p.read(`document.getElementById('fullscreenButton').focus()`);
      await p.key('Enter', 'Enter', '\r', 13); await p.state(true, `${label}: Enter on the chip`);
      assert.notEqual(await p.read('document.activeElement.id'), 'fullscreenButton', 'Enter gives Space back to the game too');
      await p.read(`document.getElementById('fullscreenButton').focus()`);
      await p.key('Space', ' ', ' ', 32); await p.state(false, `${label}: Space on the chip`);
      assert.ok(await p.read(`document.getElementById('shiftReport').hidden`), 'the key did not reach the game');
    }
    await p.press('#pauseButton'); await p.until(`!document.getElementById('pauseScreen').hidden`, 'paused');
    const pair = await p.read(`(()=>{const r=id=>document.getElementById(id).getBoundingClientRect(),a=r('pauseReplay'),b=r('pauseFullscreen');return {top:a.top===b.top,height:a.height===b.height,gap:b.left-a.right}})()`);
    assert.deepEqual(pair, { top: true, height: true, gap: 8 }, 'Pause keeps its height: the switch stands beside the replay');
    await p.press('#pauseFullscreen'); await p.state(true, `${label}: Pause enters`); assert.equal(await p.read(`document.getElementById('resumeGame').textContent`), 'Resume · P', 'Escape is the browser’s now'); await p.shot(`${label}-pause-on`);
    assert.equal(await p.read(`document.getElementById('pauseScreen').hidden`), false, 'the game stays paused');
    // Turning the phone or changing the window while full screen: still on, and the picture fills the new size.
    await p.size(height, width); await p.until(`(()=>{const r=document.getElementById('c').getBoundingClientRect();return innerWidth===${height}&&Math.round(r.width)===innerWidth&&Math.round(r.height)===innerHeight})()`, 'picture follows the resize'); await p.state(true, 'resize keeps full screen');
    await p.size(width, height); await p.until(`innerWidth===${width}`, 'size back');
    // The browser or the system ends it, as a swipe or a window button does.
    await p.read('document.exitFullscreen()'); await p.state(false, `${label}: an outside exit is followed`);
    // A real refusal: a scripted click is no player's gesture, so the browser says no.
    await sleep(5200);
    await p.read(`document.getElementById('pauseFullscreen').click()`);
    await p.until(`document.getElementById('pauseFullscreenNote').textContent.startsWith('The browser did not allow full screen')`, 'a refusal is explained');
    await p.state(false, 'a refusal leaves the state alone'); await p.shot(`${label}-refused`);
    await p.press('#pauseFullscreen'); await p.state(true, 'the button still works after a refusal');
    assert.equal(await p.read(`document.getElementById('pauseFullscreenNote').textContent`), '', 'success clears the note');
    await p.press('#pauseFullscreen'); await p.state(false, 'Pause leaves');
    await p.press('#resumeGame'); await p.until(`document.getElementById('pauseScreen').hidden`, 'the game goes on');
    console.log(`PASS ${label} ${width}x${height}: real entry, exit, resize and refusal${wide ? ', Escape, Enter and Space' : touch ? ' by touch' : ''}`);
  } finally { await p.close(); }
}
for (const [game, host, query] of GAMES) {
  const p = await open(host, query, 390, 844, true, `Object.defineProperty(Document.prototype,'fullscreenEnabled',{get:()=>false})`);
  try {
    assert.equal(await p.read(`document.querySelectorAll('.fsButton,.fsNote,.pausePair').length`), 0, 'no dead button');
    await p.press('#titleStart'); await p.until(`document.getElementById('pauseButton').getClientRects().length>0`, 'driving');
    await p.press('#pauseButton'); await p.press('#resumeGame');
    console.log(`PASS ${game}: SIMULATED browser without the API shows no button and plays on`);
  } finally { await p.close(); }
}
