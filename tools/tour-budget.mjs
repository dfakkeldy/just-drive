/**
 * Tour Mode frame-budget check (desktop HIGH and phone LOW).
 * Runs through tools/yard-shots.sh (real game loop, real WebGL).
 * Verifies that ?tour=lights stays strictly inside existing desktop frame-budget ceilings
 * and PHONE_CAP (tools/frame-budget-policy.mjs) on phone LOW, with zero HUD clutter and zero page errors.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { cdp, cdpFetch, sleep } from './cdp.mjs';
import { PHONE_CAP } from './frame-budget-policy.mjs';
import { effective, farLand } from './frame-budget-far.mjs';

const [out, first] = process.argv.slice(2);
const port = process.env.CDP_PORT;
const FAR_STATE = farLand();
const baseline = effective(JSON.parse(readFileSync(new URL('./baseline/frame-budget.json', import.meta.url), 'utf8')), FAR_STATE);

// Use the loosest Mabou desktop ceiling from frame-budget.json (adjusted for installed far pack) as the desktop cap.
const mabouDesktopKeys = Object.keys(baseline).filter(k =>
  (k.startsWith('new-player-start/') || k.startsWith('village-start/') || k.startsWith('highway19-far-land/'))
  && k.includes('/desktop-'),
);
const desktopCap = Object.fromEntries(['calls', 'triangles'].map(metric => {
  const maxVal = Math.max(...mabouDesktopKeys.map(k => baseline[k][metric]));
  return [metric, maxVal];
}));

async function measureTour({ label, low, extraQuery }) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 240000 });
  const errors = [];
  c.on?.('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception'));
  c.on?.('Runtime.consoleAPICalled', p => {
    if (p.type === 'error') errors.push((p.args ?? []).map(a => a.value ?? a.description).join(' '));
  });
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.error || r.result?.exceptionDetails) throw Error(JSON.stringify(r.error ?? r.result.exceptionDetails));
    return r.result.result.value;
  };
  const close = async () => { await c.send('Page.close').catch(() => {}); c.close?.(); };

  const params = new URLSearchParams({
    tour: 'lights',
    radio: '0',
    exag: '1.5',
    shadows: '1',
    res: '1',
    q: low ? 'low' : 'high',
    ...extraQuery,
  });
  if (low) params.set('touch', '1');
  const width = low ? 390 : 1400;
  const height = low ? 844 : 950;

  try {
    await c.send('Runtime.enable');
    await c.send('Page.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: low });
    await c.send('Emulation.setTouchEmulationEnabled', { enabled: low });
    await c.send('Page.navigate', { url: new URL('/?' + params, first).href });

    let ready = false;
    for (let i = 0; i < 360 && !ready; i++) {
      await sleep(500);
      ready = await read("(document.documentElement.dataset.mmmReady === 'true' || (window.mmm?.tour?.stats?.elapsedSeconds ?? 0) >= 1.5) && !!window.mmm?.renderer && !!window.mmm?.tour").catch(() => false);
    }
    assert.ok(ready, `${label}: tour page loaded and settled`);
    assert.deepEqual(
      await read('[innerWidth, innerHeight, mmm.renderer.domElement.width, mmm.renderer.domElement.height]'),
      [width, height, width, height],
      `${label}: exact viewport and drawing buffer`,
    );
    assert.equal(await read('mmm.low'), low, `${label}: quality matches`);
    assert.equal(await read('mmm.gameMode'), 'explore', `${label}: explore mode (no mail / Get Fired)`);
    assert.equal(await read('mmm.ambientTraffic'), null, `${label}: no ambient traffic collisions`);
    assert.equal(await read('mmm.aiDriver'), null, `${label}: no AI driver collisions`);
    assert.equal(await read('mmm.animals'), null, `${label}: no road-blocking animals`);

    // Verify zero HUD/prompt clutter is visible.
    const visibleHud = await read(`(() => {
      const ids = ['hud', 'gear', 'pauseButton', 'shiftHud', 'mailButton', 'firedHud', 'miniMap', 'title'];
      return ids.filter(id => {
        const el = document.getElementById(id);
        return el && getComputedStyle(el).display !== 'none' && !el.hidden;
      });
    })()`);
    assert.deepEqual(visibleHud, [], `${label}: HUD and prompts must stay hidden`);

    // Wait briefly for far views on desktop if installed.
    if (FAR_STATE === 'after' && !low) {
      for (let i = 0; i < 120 && !await read('!!(mmm.farVisibility && mmm.farLand && mmm.tall && mmm.farTurbines)'); i++) await sleep(500);
    }

    // Instrument full-frame WebGL counters (main + mirror + shadow passes) while driving calmly.
    await read(`(() => {
      const r = mmm.renderer;
      const b = window.__tourBudget = { rows: [] };
      r.info.autoReset = false;
      r.info.reset();
      const tick = () => {
        b.rows.push({
          calls: r.info.render.calls,
          triangles: r.info.render.triangles,
          geometries: r.info.memory.geometries,
          textures: r.info.memory.textures,
          programs: r.info.programs.length,
          pending: mmm.terrain.pending + (mmm.grass?.pending ?? 0) + (mmm.trees?.pending ?? 0),
        });
        r.info.reset();
        if (b.rows.length > 300) b.rows.splice(0, 150);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })()`);

    // Let initial terrain/tree/grass streaming finish around the tour car, then sample 60 live driving frames.
    await sleep(3000);
    await read('window.__tourBudget.rows.length = 0');
    let sample = null;
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      await sleep(500);
      const rows = await read('window.__tourBudget.rows.filter(r => r.calls > 0)');
      if (rows.length < 60) continue;
      const win = rows.slice(-60);
      sample = {
        calls: Math.max(...win.map(r => r.calls)),
        triangles: Math.max(...win.map(r => r.triangles)),
        geometries: Math.max(...win.map(r => r.geometries)),
        textures: Math.max(...win.map(r => r.textures)),
        programs: Math.max(...win.map(r => r.programs)),
      };
      break;
    }
    assert.ok(sample, `${label}: collected 60 live driving frames`);
    assert.equal(await read('mmm.renderer.getContext().isContextLost()'), false, `${label}: WebGL context stayed live`);
    assert.deepEqual(errors, [], `${label}: zero page errors`);

    const cap = low ? PHONE_CAP : desktopCap;
    console.log(`${label}: calls=${sample.calls}/${cap.calls}, triangles=${sample.triangles}/${cap.triangles}, geometries=${sample.geometries}, textures=${sample.textures}, programs=${sample.programs}`);
    assert.ok(sample.calls <= cap.calls, `${label}: calls ${sample.calls} <= cap ${cap.calls}`);
    assert.ok(sample.triangles <= cap.triangles, `${label}: triangles ${sample.triangles} <= cap ${cap.triangles}`);
    return { label, low, sample, cap };
  } finally {
    await close();
  }
}

const results = [];
results.push(await measureTour({ label: 'tour-phone-day', low: true, extraQuery: { hour: '16.75', view: 'chase' } }));
results.push(await measureTour({ label: 'tour-phone-night', low: true, extraQuery: { playerDate: '2026-12-20', playerTime: '20:30', view: 'chase' } }));
results.push(await measureTour({ label: 'tour-desktop-day', low: false, extraQuery: { hour: '16.75', view: 'chase' } }));
results.push(await measureTour({ label: 'tour-desktop-night', low: false, extraQuery: { playerDate: '2026-12-20', playerTime: '20:30', view: 'chase' } }));

writeFileSync(`${out}/tour-budget.json`, JSON.stringify({ farState: FAR_STATE, phoneCap: PHONE_CAP, desktopCap, results }, null, 2));
console.log('PASS tour frame budget (desktop HIGH and phone LOW, day and night, inside existing caps)');
