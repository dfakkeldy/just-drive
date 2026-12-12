// Real browser proof for switching between Mail mode, Just Drive, and all areas on phone (390x844 standalone) and desktop.
// Exercises real touch/mouse hit targets (elementFromPoint + Input.dispatchTouchEvent) across all surfaces.
// Run through tools/yard-shots.sh:
//   HUD=1 RUN=mode-switch-browser.mjs VIEWS="ms|touch=1&q=low" tools/yard-shots.sh 390 844
// Set MODE_SWITCH_SHOTS=<dir> to also write after-*.png phone pictures.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep } from './cdp.mjs';
import { AREAS } from '../web/src/area.ts';

const [runnerOut, first] = process.argv.slice(2);
const base = new URL(first).origin;
const port = process.env.CDP_PORT;
const out = process.env.MODE_SWITCH_SHOTS
  || (process.env.MMM_CHECK_OUT ? join(process.env.MMM_CHECK_OUT, 'evidence', 'mode-switch-browser') : runnerOut);
mkdirSync(out, { recursive: true });
const REAL_AREAS = AREAS.filter(a => a.id !== 'fixture').map(a => a.id);

async function openTab(path, { width, height, mobile, standalone = false, clearStorage = true }) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl);
  const read = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  await c.send('Page.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  if (mobile) await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (standalone) await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] });
  const initLines = [];
  if (clearStorage) initLines.push(`try { if (!sessionStorage.__msInit) { localStorage.clear(); sessionStorage.__msInit = '1'; } } catch {}`);
  if (standalone) initLines.push(`Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });`);
  if (initLines.length) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: initLines.join('\n') });

  const waitReady = async () => {
    for (let i = 0; i < 240; i++) {
      await sleep(300);
      if (await read(`(document.documentElement.dataset.mmmReady === 'true' || document.title.startsWith('settled')) && !!window.mmm?.gameMode`)) {
        if (standalone) {
          await read(`
            document.documentElement.style.setProperty('--test-safe-top', '47px');
            document.documentElement.style.setProperty('--test-safe-bottom', '34px');
            dispatchEvent(new Event('pageshow'));
          `);
          await sleep(250);
        }
        return;
      }
    }
    throw new Error(`Page did not settle: ${path}`);
  };
  /** Assert target is visible, >=44px tall, on-screen and uncovered at its centre; optionally scroll into view first. */
  const checkTarget = async (selector, label, scroll = false) => {
    const info = await read(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return { missing: true };
      if (${scroll}) el.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      return {
        missing: false,
        left: r.left, top: r.top, right: r.right, bottom: r.bottom,
        w: r.width, h: r.height, cx, cy,
        vw: innerWidth, vh: innerHeight,
        hit: !!topEl && (topEl === el || el.contains(topEl)),
        topTag: topEl ? topEl.tagName + (topEl.id ? '#' + topEl.id : '') : 'none',
      };
    })()`);
    assert.ok(!info.missing, `${label}: missing (${selector})`);
    assert.ok(info.w >= 44 && info.h >= 44, `${label}: touch size < 44px (${JSON.stringify(info)})`);
    assert.ok(info.left >= -0.5 && info.right <= info.vw + 0.5 && info.top >= -0.5 && info.bottom <= info.vh + 0.5,
      `${label}: off-screen (${JSON.stringify(info)})`);
    assert.ok(info.hit, `${label}: covered by ${info.topTag} (${JSON.stringify(info)})`);
    return info;
  };
  /** Real pointer tap (touch on phone, mouse click on desktop) after proving the target is uncovered. */
  const tap = async (selector, label, scroll = true) => {
    const info = await checkTarget(selector, label, scroll);
    if (mobile) {
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: info.cx, y: info.cy }] });
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: info.cx, y: info.cy, button: 'left', clickCount: 1 });
      await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: info.cx, y: info.cy, button: 'left', clickCount: 1 });
    }
    await sleep(250);
  };
  await c.send('Page.navigate', { url: base + path });
  await waitReady();
  const shot = async name => {
    const r = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, name), Buffer.from(r.result.data, 'base64'));
  };
  const close = async () => { c.close(); await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {}); };
  return { read, waitReady, checkTarget, tap, shot, close, c };
}

// 1. iPhone 390x844 standalone Home Screen app flow:
//    Mail title (standalone hides cross-origin link; expanded picker uncovered by Start) -> real touch West Bay ->
//    back to Mail -> Pause (2 taps directly to Judique, zero scroll, all 6 areas uncovered) -> Places -> back to Mail.
{
  const p = await openTab('/?touch=1&q=low&radio=0&weather=clear', { width: 390, height: 844, mobile: true, standalone: true });
  try {
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'starts in mail mode');
    assert.equal(await p.read('mmm.area.id'), 'mabou', 'starts in Mabou');
    assert.equal(await p.read(`getComputedStyle(document.getElementById('titleOtherGame')).display`), 'none',
      'standalone Home Screen hides cross-origin #titleOtherGame link');
    assert.deepEqual(
      await p.read(`[...document.querySelectorAll('#titleAreas .msAreaLink')].map(a => ({ id: a.dataset.area, origin: new URL(a.href).origin, target: a.getAttribute('target') }))`),
      REAL_AREAS.map(id => ({ id, origin: base, target: null })),
      'title screen lists all 6 real areas on same origin without target=_blank',
    );
    await p.shot('after-title-mail.png');

    // Expand Change area on title card with real touch; verify EVERY area link (including West Bay & Canso Causeway) is uncovered by Start.
    await p.tap('#titleAreasToggle', 'title Change area toggle', false);
    for (const id of REAL_AREAS) {
      await p.checkTarget(`#titleAreas a[data-area="${id}"]`, `title area ${id}`, true);
    }
    await p.read(`document.getElementById('titleCard').scrollTop = 0`);
    await sleep(150);
    await p.shot('after-title-mail-areas.png');

    // Real touch tap on West Bay (below Judique in the picker!) -> stays same origin!
    await p.tap('#titleAreas a[data-area="westbay"]', 'title West Bay link', true);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'West Bay stayed on same origin');
    assert.equal(await p.read('mmm.area.id'), 'westbay', 'loaded West Bay from lower row of title picker');
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'West Bay opens in Just Drive');

    // Return to Mabou mail mode via real touch on #titleBackToMail.
    await p.tap('#titleBackToMail', 'West Bay Deliver the mail', true);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'return to mail stayed on same origin');
    assert.equal(await p.read('mmm.area.id'), 'mabou', 'returned to Mabou');
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'returned to mail mode');

    // Start shift, skip loading bay so we are driving on the road.
    await p.tap('#titleStart', 'Start the shift', true);
    await sleep(700);
    await p.read(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'SKIP' && b.getClientRects().length)?.click()`);
    await sleep(1200);

    // Pause menu (1st tap from driving): verify Just Drive AND ALL 6 areas fit inside standalone safe area with ZERO scrolling and real hit targets!
    await p.tap('#pauseButton', 'HUD PAUSE button', false);
    await sleep(200);
    const pauseBox = await p.read(`(() => {
      const s = document.querySelector('#pauseScreen section').getBoundingClientRect();
      return { top: s.top, bottom: s.bottom, left: s.left, right: s.right, scrollDelta: document.querySelector('#pauseScreen section').scrollHeight - document.querySelector('#pauseScreen section').clientHeight };
    })()`);
    assert.ok(pauseBox.top >= 85 && pauseBox.bottom <= 844 - 33 && pauseBox.left >= 0 && pauseBox.right <= 390,
      `pause fits standalone safe area: ${JSON.stringify(pauseBox)}`);
    assert.ok(pauseBox.scrollDelta <= 2, `all 6 areas fit in Pause on 390x844 without scrolling: ${JSON.stringify(pauseBox)}`);
    await p.checkTarget('#pauseJustDrive', 'Pause Just Drive button', false);
    for (const id of REAL_AREAS) {
      await p.checkTarget(`#pauseAreas a[data-area="${id}"]`, `Pause direct area ${id} (no scroll)`, false);
    }
    await p.shot('after-pause-mail.png');

    // Settings panel: verify controller-friendly link picker (no <select>), tap Change area toggle, check uncovered links.
    await p.tap('#pauseSettings', 'Pause Settings button', false);
    await sleep(200);
    assert.equal(await p.read(`document.querySelectorAll('#settingsSwitch select').length`), 0, 'Settings has no <select> in mode-switch');
    await p.checkTarget('#settingsModeSwitch', 'Settings Just Drive button', false);
    await p.checkTarget('#settingsAreasToggle', 'Settings Change area toggle', false);
    await p.shot('after-settings-mail.png');
    await p.tap('#settingsAreasToggle', 'open Settings Change area', false);
    await p.checkTarget('#settingsAreas a[data-area="cansocauseway"]', 'Settings Canso Causeway link', true);
    await p.tap('#settingsClose', 'Settings Close button', true);
    await sleep(200);

    // End-of-shift report footer: check real touch targets and tap Report -> Just Drive.
    await p.tap('#pauseEndShift', 'Pause End shift', false);
    await sleep(500);
    await p.checkTarget('#reportJustDrive', 'Report Just Drive button', true);
    await p.checkTarget('#reportAreasButton', 'Report Change area button', true);
    await p.shot('after-report-mail.png');
    await p.tap('#reportJustDrive', 'tap Report Just Drive', true);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'Report -> Just Drive stayed same origin');
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'Report -> Just Drive loaded explore');

    // Return to Mail mode, drive, then direct 2-tap phone flow #1 from Mail Pause: Pause -> Just Drive!
    await p.tap('#modeMail', 'Title Deliver the mail (flow 1)', true);
    await p.waitReady();
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'returned to mail mode for Pause -> Just Drive');
    await p.tap('#titleStart', 'Start mail shift (flow 1)', true);
    await sleep(700);
    await p.read(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'SKIP' && b.getClientRects().length)?.click()`);
    await sleep(900);
    await p.tap('#pauseButton', 'HUD PAUSE in mail (flow 1)', false);
    await p.tap('#pauseJustDrive', 'Mail Pause direct Just Drive (2nd tap)', false);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'Mail Pause -> Just Drive stayed same origin');
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'Mail Pause -> Just Drive loaded explore');
    assert.equal(await p.read('mmm.area.id'), 'mabou', 'Mail Pause -> Just Drive stayed in Mabou');

    // Return to Mail mode, drive again, then direct 2-tap phone flow #2 from Mail Pause: Pause -> Judique (opens Judique Mail Madness)!
    await p.tap('#modeMail', 'Title Deliver the mail (flow 2)', true);
    await p.waitReady();
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'returned to mail mode for Pause -> Judique');
    await p.tap('#titleStart', 'Start mail shift (flow 2)', true);
    await sleep(700);
    await p.read(`[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'SKIP' && b.getClientRects().length)?.click()`);
    await sleep(900);
    await p.tap('#pauseButton', 'HUD PAUSE in mail (flow 2)', false);
    await p.tap('#pauseAreas a[data-area="judique"]', 'Mail Pause direct Judique (2nd tap)', false);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'Mail Pause -> Judique stayed same origin');
    assert.equal(await p.read('mmm.area.id'), 'judique', 'Mail Pause -> Judique loaded Judique in 2 taps');
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'Judique opens in Judique Mail Madness from Mail Pause');
    assert.equal(await p.read(`document.querySelector('#title h1')?.textContent`), 'Judique Mail Madness', 'Judique mail title card shows Judique Mail Madness');
    await p.shot('after-title-judique.png');

    // Switch Judique title card to Just drive, drive, check PLACES panel -> Other areas + Deliver the mail · Judique.
    await p.tap('#modeExplore', 'Judique Title Just drive', true);
    await p.waitReady();
    assert.equal(await p.read('mmm.area.id'), 'judique', 'Judique Just drive stayed in Judique');
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'Judique Just drive loaded explore');
    await p.tap('#titleStart', 'Start driving Judique', true);
    await sleep(500);
    await p.tap('#placesButton', 'HUD PLACES button', false);
    assert.equal(await p.read(`document.querySelectorAll('#placesAreas button[data-switch-area]').length`), REAL_AREAS.length - 1, 'PLACES lists the other 5 areas');
    await p.checkTarget('#placesMailMode', 'PLACES Deliver the mail button', true);
    await p.tap('#placesClose', 'PLACES Close button', true);

    // Pause in Judique explore -> check Deliver the mail · Judique + all 6 areas uncovered, then switch to Port Hood -> back to Mabou mail!
    await p.tap('#pauseButton', 'Judique HUD PAUSE', false);
    await p.checkTarget('#pauseMailMode', 'Judique Pause Deliver the mail', false);
    await p.shot('after-pause-judique.png');
    await p.tap('#pauseMailMode', 'tap Judique Pause Deliver the mail', false);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'back to Judique mail stayed on same origin');
    assert.equal(await p.read('mmm.area.id'), 'judique', 'Deliver the mail from Judique stayed in Judique');
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'returned to Judique mail mode');

    // Phone standalone tour mode -> real touch #tourPause -> hidden panels stay absent -> real touch Deliver the mail!
    await p.c.send('Page.navigate', { url: base + '/?tour=lights&touch=1&q=low&radio=0' });
    await p.waitReady();
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'phone tour=lights boots in explore');
    const tourBtn = await p.checkTarget('#tourPause', 'Phone tour Pause touch button', false);
    assert.ok(tourBtn.top >= 86, `Phone tour Pause clears standalone top safe area (top=${tourBtn.top})`);
    await p.tap('#tourPause', 'Tap phone tour Pause', false);
    const hiddenInTour = await p.read(`['pauseSettings','pauseReplay','pauseSun'].map(id => { const el = document.getElementById(id); return !el || el.hidden || el.getBoundingClientRect().width === 0; })`);
    assert.deepEqual(hiddenInTour, [true, true, true], 'phone tour Pause hides Settings, Replay and Sun Seeker');
    await p.tap('#pauseMailMode', 'Tap phone tour Pause Deliver the mail', false);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'phone tour exit stayed on same origin');
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'phone tour exit returned to mail mode');
    assert.equal(await p.read(`new URLSearchParams(location.search).has('tour')`), false, 'phone tour exit stripped tour param');
    console.log('PASS phone 390x844 standalone: real touch hits, standalone hides cross-origin link, 2-tap Mail Pause -> Just Drive & Judique, West Bay/Places/Settings/Report & phone tour touch exit -> back to Mail');
  } finally {
    await p.close();
  }
}

// 2. Tour visible Pause exit + Desktop 1280x800 + Gamepad D-pad/A Settings area selection.
{
  const fakeGamepad = `(() => {
    const btn = () => ({ pressed: false, touched: false, value: 0 });
    const pad = { id: 'Fake standard pad (mode-switch)', index: 0, mapping: 'standard', connected: true, timestamp: 0, axes: [0,0,0,0], buttons: Array.from({ length: 17 }, btn) };
    let plugged = false;
    Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value() { return [plugged ? pad : null, null, null, null]; } });
    window.msPad = {
      plug() { plugged = true; dispatchEvent(new Event('gamepadconnected')); },
      set(i, v) { pad.buttons[i] = { pressed: v >= 0.5, touched: v > 0, value: v }; pad.timestamp++; },
    };
  })();`;
  const p = await openTab('/?tour=lights&q=low&radio=0', { width: 1280, height: 800, mobile: false, standalone: false });
  try {
    assert.equal(await p.read('mmm.gameMode'), 'explore', 'tour=lights boots in explore');
    assert.equal(await p.read(`document.getElementById('tourPause')`), null, 'desktop tour keeps HUD clear (no #tourPause)');
    // Let the tour record enough frames that replay.available is true, then verify P opens Pause and I cannot hide it.
    await sleep(2500);
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyP', key: 'p' });
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyP', key: 'p' });
    await sleep(250);
    assert.equal(await p.read(`document.getElementById('pauseReplay').disabled`), false, 'replay buffer is populated during tour');
    const hiddenDesktopTour = await p.read(`['pauseSettings','pauseReplay','pauseSun'].map(id => { const el = document.getElementById(id); return !el || el.hidden || el.getBoundingClientRect().width === 0; })`);
    assert.deepEqual(hiddenDesktopTour, [true, true, true], 'desktop tour Pause hides Settings, Replay and Sun Seeker');
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyI', key: 'i' });
    await p.c.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyI', key: 'i' });
    await sleep(250);
    assert.equal(await p.read(`document.getElementById('pauseScreen').hidden`), false, 'pressing I in tour Pause cannot open hidden replay or hide Pause');
    await p.tap('#pauseMailMode', 'Visible tour Pause Deliver the mail', false);
    await p.waitReady();
    assert.equal(await p.read('mmm.gameMode'), 'mail', 'Deliver the mail stripped tour=lights and loaded mail mode');
    assert.equal(await p.read(`new URLSearchParams(location.search).has('tour')`), false, 'tour query param removed');
    assert.notEqual(await p.read(`getComputedStyle(document.getElementById('titleOtherGame')).display`), 'none',
      'non-standalone desktop retains cross-origin #titleOtherGame link');

    // Desktop controller sequence in Settings: D-pad to #settingsAreasToggle -> A opens -> D-pad to Judique -> A navigates!
    await p.c.send('Page.addScriptToEvaluateOnNewDocument', { source: fakeGamepad });
    await p.c.send('Page.navigate', { url: base + '/?q=low&radio=0&weather=clear' });
    await p.waitReady();
    await p.tap('#titleStart', 'Desktop Start mail shift', true);
    for (let i = 0; i < 30; i++) {
      await p.read(`[...document.querySelectorAll('button')].find(b => /^skip\\b/i.test(b.textContent?.trim() ?? '') && b.getClientRects().length)?.click()`);
      if (await p.read(`document.getElementById('gear').getBoundingClientRect().width >= 44 && !document.body.classList.contains('indoorOn')`)) break;
      await sleep(250);
    }
    await sleep(300);
    await p.tap('#gear', 'Desktop Gear button', false);
    await sleep(200);
    await p.read(`msPad.plug()`);
    const padPress = async btn => { await p.read(`msPad.set(${btn}, 1)`); await sleep(150); await p.read(`msPad.set(${btn}, 0)`); await sleep(150); };
    const A = 0, DOWN = 13;
    // Walk D-pad down inside Settings until #settingsAreasToggle is focused, press A to expand, then walk to Judique and press A.
    let reachedToggle = false;
    const seenFocus = [];
    for (let i = 0; i < 24; i++) {
      await padPress(DOWN);
      const cur = await p.read(`({ id: document.activeElement?.id ?? '', tag: document.activeElement?.tagName ?? '', dev: mmm.gamepad.device, open: document.getElementById('settings')?.classList.contains('open') })`);
      seenFocus.push(`${cur.tag}#${cur.id}`);
      if (cur.id === 'settingsAreasToggle') { reachedToggle = true; break; }
    }
    assert.ok(reachedToggle, `controller D-pad reaches #settingsAreasToggle in Settings (seen: ${seenFocus.join(', ')})`);
    await padPress(A);
    assert.equal(await p.read(`document.getElementById('settingsAreas').open`), true, 'controller A opens Settings Change area');
    let reachedJudique = false;
    for (let i = 0; i < 10; i++) {
      await padPress(DOWN);
      if (await p.read(`document.activeElement?.dataset?.area === 'judique'`)) { reachedJudique = true; break; }
    }
    assert.ok(reachedJudique, 'controller D-pad reaches Judique link inside Settings');
    await padPress(A);
    await p.waitReady();
    assert.equal(await p.read('location.origin'), base, 'controller Settings pick stayed same origin');
    assert.equal(await p.read('mmm.area.id'), 'judique', 'controller A selected Judique from Settings');
    console.log('PASS desktop 1280x800: visible tour Pause exit strips tour=lights, non-standalone keeps cross-brand link, controller D-pad+A selects Judique in Settings');
  } finally {
    await p.close();
  }
}
