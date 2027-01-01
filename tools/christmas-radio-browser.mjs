#!/usr/bin/env node
// Browser check for Christmas radio (105.3 POSTMARK NORTH + seasonal calls on The Party Line).
// Verifies off-season default (Oct 10), in-season (?christmas=1 and ?playerDate=2026-12-20), ?christmas=0 override,
// saved 105.3 fallback off-season, real audio playback on 105.3, and Settings toggle.
// Optionally captures seat & chase pictures in day & dusk when SHOTS_OUT is set.
// Usage: RUN=christmas-radio-browser.mjs VIEWS="xmas|demo=1" tools/yard-shots.sh 1280 720
import { mkdirSync, writeFileSync } from 'node:fs';
import { cdp, cdpFetch, exitCheck } from './cdp.mjs';
import { CATALOGUE, OFF_SEASON_CATALOGUE, filterSeason } from './radio-expectations.mjs';

const [outDir, url] = process.argv.slice(2);
const PORT = process.env.CDP_PORT ?? '9333';
const SHOTS_OUT = process.env.SHOTS_OUT || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const origin = new URL(url).origin;
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

async function runPage(query, fn, initScript = '') {
  const tab = await (await cdpFetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const logs = [];
  const { ws, send } = await cdp(tab.webSocketDebuggerUrl, {
    onEvent: (d) => {
      if (d.method === 'Runtime.exceptionThrown') logs.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    },
  });
  const read = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
  const until = async (expr, what, ms = 30000) => {
    for (const end = Date.now() + ms; Date.now() < end;) { if (await read(expr)) return true; await sleep(150); }
    check(false, `timeout: ${what}`); return false;
  };
  const key = async (code, text) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: text, text, windowsVirtualKeyCode: text.toUpperCase().charCodeAt(0) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: text, windowsVirtualKeyCode: text.toUpperCase().charCodeAt(0) });
  };
  const shot = async (dir, name) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${name}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
  };
  try {
    await send('Runtime.enable'); await send('Page.enable'); await send('Page.bringToFront');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear();${initScript}` });
    await send('Page.navigate', { url: `${origin}/?${query}` });
    for (let t = 0; t < 160; t++) { await sleep(1000); if (String(await read('document.title')).startsWith('settled')) break; }
    await until(`!!window.mmm?.radio && document.getElementById('radio') && !document.getElementById('radio').hidden`, `radio ready (${query})`);
    await fn({ read, until, key, shot });
    check(logs.length === 0, `no runtime errors (${query})${logs.length ? ': ' + logs.join(' | ') : ''}`);
  } finally {
    await cdpFetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`).catch(() => {});
    ws.close();
  }
}

const inSeasonExpected = filterSeason(CATALOGUE.stations, true);

// 1. Default date (Oct 10, off-season): 105.3 absent, saved 105.3 falls back cleanly to 103.5.
await runPage('demo=1&hud=1', async ({ read }) => {
  const stations = await read('window.mmm.radio.stations');
  check(!stations.some((s) => s.dial === '105.3'), 'off-season (Oct 10): 105.3 is absent');
  check(stations.length === OFF_SEASON_CATALOGUE.length, `off-season station count (${stations.length})`);
  const s103 = stations.find((s) => s.dial === '103.5');
  const exp103 = OFF_SEASON_CATALOGUE.find((s) => s.dial === '103.5');
  check(s103?.tracks.length === exp103?.tracks.length, `off-season 103.5 has ${s103?.tracks.length} tracks (no seasonal tracks)`);
  const s94 = stations.find((s) => s.dial === '94.9');
  const exp94 = OFF_SEASON_CATALOGUE.find((s) => s.dial === '94.9');
  const s94Files = s94?.tracks.map((t) => t.file) ?? [];
  const exp94Files = exp94?.tracks.map((t) => `${t.source}.mp3`) ?? [];
  check(JSON.stringify(s94Files) === JSON.stringify(exp94Files), `off-season 94.9 matches all ${exp94Files.length} year-round tracks in order`);
  check(await read('window.mmm.radio.tunedDial') === '103.5', 'off-season saved 105.3 falls back to 103.5');
  check(await read(`localStorage.getItem('mmm.radio')`) === '105.3', 'off-season fallback preserves saved dial in localStorage');
}, `localStorage.setItem('mmm.radio', '105.3');`);

// 2. Forced on (?christmas=1): 105.3 POSTMARK NORTH present, 1 press of T from 103.5 tunes 105.3 and plays real audio.
await runPage('demo=1&hud=1&christmas=1', async ({ read, until, key, shot }) => {
  const stations = await read('window.mmm.radio.stations');
  check(stations.some((s) => s.dial === '105.3' && s.name === 'POSTMARK NORTH'), 'in-season (?christmas=1): 105.3 POSTMARK NORTH is present');
  check(stations.length === inSeasonExpected.length, `in-season station count (${stations.length})`);
  for (const exp of inSeasonExpected) {
    const got = stations.find((s) => s.dial === exp.dial);
    check(got?.tracks.length === exp.tracks.length, `in-season ${exp.dial} has ${got?.tracks.length}/${exp.tracks.length} tracks`);
  }
  const holiday = stations.find((s) => s.dial === '105.3');
  check(holiday?.tracks.length === 20, 'Postmark North has all 20 Christmas songs');
  const holidayFiles = new Set(holiday?.tracks.map((t) => t.file));
  check(holidayFiles.size === 20 && stations.filter((s) => s.dial !== '105.3').every((s) =>
    s.tracks.every((t) => !holidayFiles.has(t.file) && (s.dial === '94.9' || t.season !== 'christmas'))),
    'Christmas songs are unique to Postmark North');
  const s94On = stations.find((s) => s.dial === '94.9');
  const exp94On = inSeasonExpected.find((s) => s.dial === '94.9');
  const s94OnFiles = s94On?.tracks.map((t) => t.file) ?? [];
  const exp94OnFiles = exp94On?.tracks.map((t) => `${t.source}.mp3`) ?? [];
  check(JSON.stringify(s94OnFiles) === JSON.stringify(exp94OnFiles), `in-season 94.9 matches all ${exp94OnFiles.length} tracks in order`);
  check(await read('window.mmm.radio.tunedDial') === '103.5', 'starts on 103.5');
  await key('KeyT', 't');
  await until(`window.mmm.radio.tunedDial === '105.3'`, 'one press of T from 103.5 tunes straight to 105.3 POSTMARK NORTH');
  await until(`window.mmm.radio.audio.readyState >= 3 && !window.mmm.radio.audio.paused && window.mmm.radio.audio.currentTime > 0 && document.getElementById('radio').classList.contains('live')`, '105.3 plays real audio from memory');
  const chipText = await read(`document.getElementById('radio').textContent`);
  const t0 = await read('window.mmm.radio.audio.currentTime');
  await sleep(1800);
  const t1 = await read('window.mmm.radio.audio.currentTime');
  check(chipText.includes('105.3 POSTMARK NORTH'), `radio chip shows 105.3 POSTMARK NORTH (${chipText})`);
  check(t1 > t0 + 0.5, `105.3 audio time advances (${t0.toFixed(1)} -> ${t1.toFixed(1)})`);
  check(await read(`!!document.getElementById('christmasSet')`), 'Settings panel has #christmasSet toggle');
  await shot(outDir, 'christmas-radio-day-chase');
  if (SHOTS_OUT) {
    await shot(SHOTS_OUT, 'day-chase');
    await key('KeyV', 'v');
    await sleep(600);
    await shot(SHOTS_OUT, 'day-seat');
  }
});

// 3. Calendar December date (?playerDate=2026-12-20) activates automatically; dusk shots if requested.
await runPage('demo=1&hud=1&playerDate=2026-12-20&playerTime=16:15', async ({ read, until, key, shot }) => {
  const stations = await read('window.mmm.radio.stations');
  check(stations.some((s) => s.dial === '105.3'), 'Dec 20 game date turns 105.3 on automatically');
  if (SHOTS_OUT) {
    await key('KeyT', 't');
    await until(`window.mmm.radio.tunedDial === '105.3' && document.getElementById('radio').classList.contains('live')`, 'dusk 105.3 live');
    await sleep(400);
    await shot(SHOTS_OUT, 'dusk-chase');
    await key('KeyV', 'v');
    await sleep(600);
    await shot(SHOTS_OUT, 'dusk-seat');
  }
});

// 4. Calendar December date with ?christmas=0 turns it off.
await runPage('demo=1&hud=1&playerDate=2026-12-20&christmas=0', async ({ read }) => {
  const stations = await read('window.mmm.radio.stations');
  check(!stations.some((s) => s.dial === '105.3'), 'Dec 20 with ?christmas=0 turns 105.3 off');
});

console.log(fails.length ? `FAILED: ${fails.length}` : 'PASS christmas radio browser check');
exitCheck(fails.length ? 1 : 0);
