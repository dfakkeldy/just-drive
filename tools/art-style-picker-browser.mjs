// The "Art style" list in the settings panel, in a real page on a desktop (1280 by 800) and a phone (390 by 844, touch, Low detail):
// the list in the drive-around mode, Toy village saved and drawn after the reload, kept on a plain reload, Today clears it,
// Poster, Tide, Vivid village, Play-Doh and Topographic chosen and drawn too,
// and the mail game shows no list and draws today's look even with a style saved. No shader may fail on any page.
// The style is seen in the shaders the page sends to WebGL: every styled shader has artLum(). Topographic and the looks with the clay light have artHousePart,
// only Poster has artWinter, only Tide's etched sky has its "wind streaks", only Vivid village has its own blue overhead, only Play-Doh has artTub(), and only Topographic has
// artContours().
// Pictures of the open panel go to $MMM_CHECK_OUT/evidence/art-style-picker-browser/, or data/work/art-styles/picker/ without it.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep, exitCheck } from './cdp.mjs';
const port = process.env.CDP_PORT, base = new URL(process.argv[3]).origin;
const out = process.env.MMM_CHECK_OUT ? join(process.env.MMM_CHECK_OUT, 'evidence', 'art-style-picker-browser')
  : new URL('../data/work/art-styles/picker/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });

// A screen colour as art-style.ts writes it into a shader: linear light, five decimals.
const glsl = hex => `vec3(${[16, 8, 0].map(s => (hex >> s & 255) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(5)).join(', ')})`;
const VIVID_SKY = glsl(0x205ee2);   // art-styles.ts: vivid.air.day.top

// Runs before the page's own code on every document, reloads too: it counts the shader sources, the link checks and failed shaders.
const PROBE = `(() => {
  const probe = window.__artProbe = { sources: 0, styled: 0, clay: 0, print: 0, tide: 0, vivid: 0, dough: 0, map: 0, linked: 0, failed: [] };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const source = C.prototype.shaderSource, shaderState = C.prototype.getShaderParameter, programState = C.prototype.getProgramParameter;
    C.prototype.shaderSource = function (shader, text) {
      probe.sources++;
      if (text.includes('artLum(')) probe.styled++;
      if (text.includes('artHousePart')) probe.clay++;
      if (text.includes('artWinter')) probe.print++;
      if (text.includes('wind streaks')) probe.tide++;
      if (text.includes('${VIVID_SKY}')) probe.vivid++;
      if (text.includes('artTub(')) probe.dough++;
      if (text.includes('artContours(')) probe.map++;
      return source.call(this, shader, text);
    };
    C.prototype.getShaderParameter = function (shader, name) {
      const value = shaderState.call(this, shader, name);
      if (name === this.COMPILE_STATUS && value === false) probe.failed.push('compile: ' + String(this.getShaderInfoLog(shader)).slice(0, 300));
      return value;
    };
    C.prototype.getProgramParameter = function (program, name) {
      const value = programState.call(this, program, name);
      if (name === this.LINK_STATUS) probe.linked++;
      if (name === this.LINK_STATUS && value === false) probe.failed.push('link: ' + String(this.getProgramInfoLog(program)).slice(0, 300));
      return value;
    };
  }
})();`;

// In the page, with the panel open: the list, its place on screen and what the page draws.
const measure = () => {
  const panel = document.getElementById('settings'), group = document.getElementById('artStyle');
  const page = { panel: !!panel && getComputedStyle(panel).display !== 'none', controls: panel ? panel.querySelectorAll('input,select,button').length : 0,
    mode: window.mmm?.gameMode, explore: document.body.classList.contains('exploreMode'), probe: window.__artProbe,
    saved: localStorage.getItem('mmm.style'), search: location.search };
  if (!group) return { ...page, list: false };
  const list = group.querySelector('select'), note = group.querySelector('small'), faults = [];
  const touch = new URLSearchParams(location.search).get('touch') === '1';
  group.scrollIntoView({ block: 'center' });
  const p = panel.getBoundingClientRect();
  for (const [name, e] of [['list', list], ['label', group.querySelector('label')], ['note', note]]) {
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) faults.push(`${name} outside the view: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    if (r.left < p.left - 0.5 || r.right > p.right + 0.5) faults.push(`${name} wider than the panel`);
    const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (!top || !e.contains(top) && !(name === 'label' && group.contains(top))) faults.push(`${name} covered by ${top?.id || top?.tagName}`);
  }
  const r = list.getBoundingClientRect();
  if (touch && r.height < 44 - 0.5) faults.push(`small touch target: ${Math.round(r.height)} px`);
  // The longest name must fit in the closed list beside its arrow.
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = getComputedStyle(list).font;
  const widest = Math.max(...[...list.options].map(o => pen.measureText(o.textContent).width));
  if (widest > list.clientWidth - 20) faults.push(`names cut off: ${Math.round(widest)} px text in a ${list.clientWidth} px list`);
  return { ...page, list: true, faults, value: list.value, disabled: list.disabled, height: Math.round(r.height),
    options: [...list.options].map(o => [o.value, o.textContent]) };
};

const OFFERED = [['', 'Today'], ['poster', 'Poster'], ['tide', 'Tide'], ['village', 'Toy village'], ['vivid', 'Vivid village'], ['playdoh', 'Play-Doh'], ['topo', 'Topographic']];
for (const [name, width, height, touch] of [['desktop', 1280, 800, false], ['phone', 390, 844, true]]) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 180000 });
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  const settle = async (what, wanted = 'true') => {
    for (let i = 0; i < 360; i++) {
      await sleep(500);
      try { if (await read(`document.title.startsWith('settled') && document.readyState === 'complete' && (${wanted})`)) { c.assertHealthy(); return; } } catch { c.assertHealthy(); /* between two pages; a crashed page fails at once */ }
    }
    assert.fail(`${name}: ${what} did not settle`);
  };
  const open = async what => {
    await read(`(()=>{const p=document.getElementById('settings');if(getComputedStyle(p).display==='none')document.getElementById('gear').click();})()`);
    await sleep(300);
    const seen = await read(`(${measure})()`);
    assert.ok(seen.panel, `${name} ${what}: the settings panel did not open`);
    assert.ok(seen.probe?.sources > 0 && seen.probe.linked > 0, `${name} ${what}: the shader probe saw no shaders or no link checks ${JSON.stringify(seen.probe)}`);
    assert.deepEqual(seen.probe.failed, [], `${name} ${what}: shader failures`);
    const shaderLogs = c.logs.filter(line => /Shader Error|WebGLProgram|shader/i.test(line) && /error|fail/i.test(line));
    assert.deepEqual(shaderLogs, [], `${name} ${what}: shader errors in the console`);
    if (seen.list) assert.deepEqual(seen.faults, [], `${name} ${what}: ${seen.faults.join('; ')}`);
    return seen;
  };
  // Choose a value in the list. The page loads again (a reload or a new address), so wait for a new document.
  const choose = async (value, what) => {
    await read(`(()=>{window.__oldPage=true;const l=document.querySelector('#artStyle select');l.value=${JSON.stringify(value)};l.dispatchEvent(new Event('change'));})()`);
    await settle(what, '!window.__oldPage');
  };
  // Go to an address and wait for that new document, not the old one that is still settled.
  const visit = async (search, what) => {
    await read('window.__oldPage = true');
    await c.send('Page.navigate', { url: `${base}/?${search}` });
    await settle(what, `!window.__oldPage && location.search === ${JSON.stringify('?' + search)}`);
  };
  const shot = async file => { await sleep(300); const s = await c.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(out, `${name}-${file}.png`), Buffer.from(s.result.data, 'base64')); };
  try {
    await c.send('Page.enable');
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
    if (touch) await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // Nothing saved from an earlier device or run: no style and no mode.
    await c.send('Storage.clearDataForOrigin', { origin: base, storageTypes: 'local_storage' });
    const device = `hud=1&radio=0${touch ? '&q=low&touch=1' : ''}`;

    // a. The drive-around mode offers the five looks and starts on Today.
    await visit(`mode=explore&${device}`, 'drive-around page');
    const first = await open('drive-around page');
    assert.ok(first.list, `${name}: no #artStyle in the drive-around mode`);
    assert.deepEqual(first.options, OFFERED, `${name}: the looks offered`);
    assert.deepEqual([first.value, first.saved, first.mode], ['', null, 'explore'], `${name}: a new player starts on Today`);
    assert.equal(first.probe.styled, 0, `${name}: today's look has no style shaders`);
    if (touch) assert.ok(first.height >= 44, `${name}: list height ${first.height}`);
    await shot('panel');

    // b. Toy village is saved, the page loads again and draws it.
    await choose('village', 'Toy village page');
    const village = await open('Toy village page');
    assert.equal(village.saved, 'village', `${name}: Toy village is saved`);
    assert.ok(!new URLSearchParams(village.search).has('style'), `${name}: the saved choice needs no style= in the address`);
    assert.deepEqual([village.list, village.value, village.mode], [true, 'village', 'explore'], `${name}: the list shows Toy village`);
    assert.ok(village.probe.styled > 0 && village.probe.clay > 0 && village.probe.vivid === 0 && village.probe.dough === 0 && village.probe.map === 0, `${name}: Toy village shaders ${JSON.stringify(village.probe)}`);
    await shot('village');

    // c. A plain reload keeps Toy village.
    await read('window.__oldPage = true');
    await c.send('Page.reload');
    await settle('reloaded page', '!window.__oldPage');
    const kept = await open('reloaded page');
    assert.deepEqual([kept.saved, kept.value], ['village', 'village'], `${name}: the reload keeps Toy village`);
    assert.ok(kept.probe.styled > 0 && kept.probe.clay > 0, `${name}: reloaded Toy village shaders ${JSON.stringify(kept.probe)}`);

    // e. The mail game (no mode=explore) has no list and today's look, with Toy village still saved.
    await visit(`${device}`, 'mail game page');
    const mail = await open('mail game page');
    assert.deepEqual([mail.mode, mail.explore, mail.saved], ['mail', false, 'village'], `${name}: the mail game, with Toy village saved`);
    assert.ok(mail.controls > 2, `${name}: the mail game's panel has its other settings`);
    assert.equal(mail.list, false, `${name}: the mail game shows no #artStyle`);
    assert.equal(mail.probe.styled, 0, `${name}: the mail game draws today's look ${JSON.stringify(mail.probe)}`);
    // Today's run (?daily=1) is the mail game too, whatever the mode says.
    await visit(`mode=explore&daily=1&${device}`, "Today's run page");
    const daily = await open("Today's run page");
    assert.deepEqual([daily.list, daily.probe.styled, daily.saved, daily.mode], [false, 0, 'village', 'fired'], `${name}: Today's run shows no list and today's look`);
    // A place with no mail route drives around in the mail game too, but its address does not say so: the saved style does
    // not apply there, so the list must not offer it either (it would say Today while Toy village is saved).
    await visit(`area=westbay&${device}`, 'no-route place page');
    const route = await open('no-route place page');
    assert.deepEqual([route.list, route.probe.styled, route.saved, route.mode], [false, 0, 'village', 'explore'], `${name}: a no-route place in the mail game shows no list and today's look`);

    // d. Today clears the choice; the next page is today's look again.
    await visit(`mode=explore&${device}`, 'drive-around page with Toy village');
    const again = await open('drive-around page with Toy village');
    assert.deepEqual([again.value, again.probe.clay > 0], ['village', true], `${name}: back in Toy village`);
    await choose('', 'Today page');
    const today = await open('Today page');
    assert.deepEqual([today.saved, today.value, today.list, today.probe.styled], [null, '', true, 0], `${name}: Today clears the choice ${JSON.stringify(today.probe)}`);

    // f. The other looks are chosen from the list and drawn, each with only its own shaders (Vivid village and Play-Doh share
    // Toy village's clay light). Then Today again.
    const drawn = [];
    for (const [value, label, own] of [['poster', 'Poster', 'print'], ['tide', 'Tide', 'tide'], ['vivid', 'Vivid village', 'vivid'], ['playdoh', 'Play-Doh', 'dough'], ['topo', 'Topographic', 'map']]) {
      await choose(value, `${label} page`);
      const look = await open(`${label} page`);
      assert.deepEqual([look.saved, look.value, look.list], [value, value, true], `${name}: ${label} is saved and shown`);
      const { styled, clay, print, tide, vivid, dough, map } = look.probe, other = { clay, print, tide, vivid, dough, map };
      delete other[own];
      if (own === 'vivid' || own === 'dough' || own === 'map') { assert.ok(clay > 0, `${name}: ${label} knows the parts of a house`); delete other.clay; }
      assert.ok(styled > 0 && look.probe[own] > 0, `${name}: ${label} shaders ${JSON.stringify(look.probe)}`);
      assert.ok(Object.values(other).every(n => n === 0), `${name}: ${label} draws no other look ${JSON.stringify(look.probe)}`);
      drawn.push(`${label} ${styled}`);
      await shot(value);
    }
    await choose('', 'Today page again');
    const plain = await open('Today page again');
    assert.deepEqual([plain.saved, plain.probe.styled], [null, 0], `${name}: back to today's look`);
    console.log(`${name} ${width}x${height}: list offered (${first.height} px), Toy village saved and drawn (${village.probe.clay} clay shaders), kept on reload, `
      + `not in the mail game, Today's run or a no-route place, Today clears it; ${drawn.join(', ')} styled shaders; no shader errors PASS`);
  } finally { c.close(); await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`); }
}
exitCheck(0);
