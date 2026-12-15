// Browser check for live weather, live Atlantic clock, offline fallback, 15-min caching,
// changing road conditions during a shift, two-source camera input (#1495), and Settings Live/fixed round-trip.
// Run via: RUN=live-weather-browser.mjs HUD=1 VIEWS="live|x=1" tools/yard-shots.sh 1400 900
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const [outArg, first] = process.argv.slice(2);
const origin = new URL(first).origin;
const port = process.env.CDP_PORT;
const out = process.env.MMM_CHECK_OUT
  ? join(process.env.MMM_CHECK_OUT, 'evidence', 'live-weather-browser')
  : outArg;
mkdirSync(out, { recursive: true });

const SNOWSTORM_PAYLOAD = {
  current: {
    time: '2026-12-15T16:35',
    temperature_2m: -4.2,
    precipitation: 2.1,
    rain: 0,
    snowfall: 2.1,
    snow_depth: 0.14,
    weather_code: 75,
    cloud_cover: 100,
    wind_speed_10m: 38,
    wind_direction_10m: 315,
  },
};

async function withTab(width, height, touch, initScript, fn) {
  const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const c = await cdp(tab.webSocketDebuggerUrl, { deadline: 180000 });
  const errors = [];
  const meteoRequests = [];
  const read = async expression => {
    const r = await c.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  const settle = async (wanted = 'true') => {
    for (let i = 0; i < 240; i++) {
      await sleep(400);
      try {
        if (await read(`(document.title.startsWith('settled') || document.documentElement.dataset.mmmReady === 'true') && !!window.mmm?.terrain && (${wanted})`)) return;
      } catch { /* navigating */ }
    }
    throw Error('page did not settle: ' + wanted);
  };
  const shot = async name => {
    await sleep(400);
    const s = await c.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(s.result.data, 'base64'));
  };
  try {
    await c.send('Page.enable');
    await c.send('Runtime.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
    if (touch) await c.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (initScript) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    await fn({ c, read, settle, shot, errors, meteoRequests });
  } finally {
    c.close();
    await cdpFetch(`http://127.0.0.1:${port}/json/close/${tab.id}`).catch(() => {});
  }
}

// 1. Offline / error fallback on a plain live player visit: never blocks boot, zero page errors, Live selected in Settings.
await withTab(1280, 800, false, `
  localStorage.clear();
  window.__meteoCalls = 0;
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('open-meteo.com')) { window.__meteoCalls++; return Promise.reject(new Error('offline test')); }
    return origFetch(input, init);
  };
`, async ({ c, read, settle }) => {
  await c.send('Page.navigate', { url: `${origin}/?radio=0&q=low` });
  await settle('!!document.getElementById("weatherSet")');
  await sleep(300);
  const state = await read(`({
    live: mmm.liveWeather?.live ?? false,
    reading: mmm.liveWeather?.reading ?? null,
    calls: window.__meteoCalls,
    weatherVal: document.querySelector('#weatherSet [aria-label="Weather"]')?.value,
    liveNote: document.querySelector('#weatherSet .weatherLive')?.textContent,
    attributionHtml: document.querySelector('#weatherSet small')?.innerHTML,
    dateHidden: document.querySelector('#weatherSet [type=date]')?.closest('label')?.hidden,
    bootBanner: mmm.liveWeather?.banner ?? '',
  })`);
  assert.equal(state.live, true, 'plain player visit boots in Live mode');
  assert.equal(state.reading, null, 'offline fallback leaves reading null');
  assert.equal(state.calls, 1, 'attempted one Open-Meteo fetch');
  assert.equal(state.weatherVal, 'live', 'Settings defaults to Live');
  assert.equal(state.dateHidden, true, 'Date/Time hidden while Live is selected');
  assert.match(state.liveNote, /offline fallback/, 'Settings politely notes offline fallback');
  assert.match(state.attributionHtml, /open-meteo\.com\/en\/license.*CC BY 4\.0/i, 'Settings shows Open-Meteo CC BY 4.0 attribution link');
  assert.match(state.attributionHtml, /adapted/i, 'Settings notes weather readings are adapted into game conditions');
  assert.equal(state.bootBanner, '', 'no spurious boot HUD banner when road condition has not changed');
  assert.equal(c.logs.filter(l => /Uncaught|TypeError|ReferenceError/.test(l)).length, 0);
  console.log('PASS 1: offline live weather fallback never blocks boot, attribution link present, no boot banner');
});

// 2. Live snowstorm fetch -> caching -> wind precipitation -> shift weather evolution + HUD banner + #1495 camera merge.
await withTab(1280, 800, false, `
  if (!sessionStorage.getItem('__lwInit2')) { localStorage.clear(); sessionStorage.setItem('__lwInit2', '1'); }
  window.__meteoCalls = 0;
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('open-meteo.com')) {
      window.__meteoCalls++;
      return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(SNOWSTORM_PAYLOAD))}, {
        status: 200, headers: { 'Content-Type': 'application/json' },
      }));
    }
    return origFetch(input, init);
  };
`, async ({ c, read, settle }) => {
  await c.send('Page.navigate', { url: `${origin}/?test=1&hud=1&radio=0&q=low&weather=live` });
  await settle('!!mmm.liveWeather?.reading');
  const snow = await read(`({
    calls: window.__meteoCalls,
    mood: mmm.liveWeather.reading.mood,
    snow: mmm.liveWeather.reading.snowfallIntensity,
    storm: mmm.liveWeather.reading.storm,
    baseCondition: mmm.liveWeather.forecast.baseCondition,
    precipVisible: !!mmm.precipitationMesh?.visible,
    cached: !!localStorage.getItem('mmm.liveWeather.v3'),
    liveNote: document.querySelector('#weatherSet .weatherLive')?.textContent,
  })`);
  assert.equal(snow.calls, 1);
  assert.equal(snow.mood, 'snow');
  assert.equal(snow.snow, 'heavy');
  assert.equal(snow.storm, true);
  assert.equal(snow.baseCondition, 'snow');
  assert.equal(snow.precipVisible, true, 'snowstorm renders precipitation');
  assert.equal(snow.cached, true, 'live weather cached in localStorage');
  assert.match(snow.liveNote, /Heavy snow.*-4 °C.*about 14 cm of snow on the ground/, 'Settings shows live snow, temp and depth');

  // Reloading within 15 minutes reuses cache with ZERO new network fetch!
  await c.send('Page.navigate', { url: `${origin}/?test=1&hud=1&radio=0&q=low&weather=live` });
  await settle('!!mmm.liveWeather?.reading');
  assert.equal(await read('window.__meteoCalls'), 0, 'reload within 15 min uses cached weather');

  // Normal driving progression naturally advances shiftWeatherElapsed!
  const beforeDriveElapsed = await read('mmm.liveWeather.shiftElapsed');
  await sleep(600);
  const afterDriveElapsed = await read('mmm.liveWeather.shiftElapsed');
  assert.ok(afterDriveElapsed > beforeDriveElapsed + 0.15, `normal drive advances shift weather clock (${beforeDriveElapsed} -> ${afterDriveElapsed})`);

  // Shift weather progression triggers plough pass -> slush + visible HUD banner!
  const plan = await read('mmm.liveWeather.shiftPlan');
  assert.ok(plan.length >= 2, 'shift has scheduled weather/road changes');
  await read(`mmm.liveWeather.setShiftElapsed(${plan[0].atSeconds + 2})`);
  const afterEvent = await read(`({
    cond: mmm.liveWeather.forecast.baseCondition,
    banner: mmm.liveWeather.banner,
    hudText: document.getElementById('roadCondition')?.textContent,
    hudHidden: document.getElementById('roadCondition')?.hidden,
  })`);
  assert.equal(afterEvent.cond, 'slush', 'plough pass turns snow road to slush');
  assert.match(afterEvent.banner, /Plough pass/i);
  assert.equal(afterEvent.hudHidden, false, 'road condition HUD banner is visible on change');
  assert.equal(afterEvent.hudText, afterEvent.banner);

  // Two-source #1495 camera merge DURING an active shift event: fresh bare camera wins over simulated slush AND HUD agrees!
  await read(`mmm.liveWeather.setCameraInput({ road: 'bare', confidence: 0.9, observedAt: Date.now(), source: 'mabou-hwy19' });`);
  const camDuringEvent = await read(`({
    cond: mmm.liveWeather.forecast.baseCondition,
    ploughed: mmm.liveWeather.forecast.ploughed,
    source: mmm.liveWeather.forecast.source,
    banner: mmm.liveWeather.banner,
  })`);
  assert.equal(camDuringEvent.cond, 'dry', 'fresh bare camera overrides active plough-pass slush spell');
  assert.equal(camDuringEvent.ploughed, true);
  assert.equal(camDuringEvent.source, 'weather+camera');
  assert.equal(camDuringEvent.banner, 'Dry roads', 'HUD text matches dry road condition instead of stale plough-pass slush label');

  // Camera expiry during the drive loop automatically restores shift/weather condition without event change!
  await read(`mmm.liveWeather.setCameraInput({ road: 'bare', confidence: 0.9, observedAt: Date.now() - 44 * 60_000 - 59_500, source: 'mabou-hwy19' });`);
  await sleep(800);
  const afterCamExpiry = await read(`({
    cond: mmm.liveWeather.forecast.baseCondition,
    source: mmm.liveWeather.forecast.source,
  })`);
  assert.equal(afterCamExpiry.cond, 'slush', 'expired camera automatically falls back to active shift forecast in frame loop');
  assert.equal(afterCamExpiry.source, 'shift-event');

  // Clear camera and test real shift restart resets weather timer and suppresses spurious boot banner.
  await read(`mmm.liveWeather.setCameraInput(null);`);
  await read(`document.getElementById('gear').click(); document.getElementById('endShift').click();`);
  await sleep(300);
  await read(`document.getElementById('nextDay').click();`);
  await sleep(300);
  const afterRestart = await read(`({
    elapsed: mmm.liveWeather.shiftElapsed,
    cond: mmm.liveWeather.forecast.baseCondition,
    banner: mmm.liveWeather.banner,
  })`);
  assert.ok(afterRestart.elapsed < 5, `shift restart resets weather timer (got ${afterRestart.elapsed})`);
  assert.equal(afterRestart.cond, 'snow', 'shift restart returns to base live snow condition');
  assert.equal(afterRestart.banner, '', 'shift restart produces no spurious banner');
  console.log('PASS 2: live fetch, 15-min cache hit, normal drive clock, shift plough/slush HUD, #1495 camera precedence & expiry, and shift restart');
});

// 3. Fixed tool visit keeps exact 2026-10-10 16:45 clock and makes ZERO Open-Meteo requests.
await withTab(1280, 800, false, `
  localStorage.clear();
  window.__meteoCalls = 0;
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('open-meteo.com')) window.__meteoCalls++;
    return origFetch(input, init);
  };
`, async ({ c, read, settle }) => {
  await c.send('Page.navigate', { url: `${origin}/?test=1&hud=0&radio=0&q=low` });
  await settle();
  await sleep(400);
  const fixed = await read(`({
    calls: window.__meteoCalls,
    hasLive: 'liveWeather' in mmm,
    hasNight: 'night' in mmm,
    winter: !!mmm.terrain.uniforms.winterCover,
  })`);
  assert.deepEqual(fixed, { calls: 0, hasLive: false, hasNight: false, winter: false }, 'fixed tool visit stays completely deterministic');
  // Fixed Snow + Autumn (season=off) must keep zero winter ground cover and no winter grip override.
  await c.send('Page.navigate', { url: `${origin}/?test=1&hud=0&radio=0&q=low&weather=snow&season=off` });
  await settle();
  const snowAutumn = await read(`({ winter: !!mmm.terrain.uniforms.winterCover, precip: !!mmm.precipitationMesh?.visible })`);
  assert.deepEqual(snowAutumn, { winter: false, precip: true }, 'fixed Snow + Autumn shows falling snow without ground winterCover');
  console.log('PASS 3: fixed tool visit keeps 2026-10-10 16:45 light with zero Open-Meteo requests, and Snow+Autumn respects season=off');
});

// 4. Settings round-trip on phone: Live -> Fixed -> Live.
await withTab(393, 852, true, `
  localStorage.clear();
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('open-meteo.com')) {
      return Promise.resolve(new Response(${JSON.stringify(JSON.stringify(SNOWSTORM_PAYLOAD))}, {
        status: 200, headers: { 'Content-Type': 'application/json' },
      }));
    }
    return origFetch(input, init);
  };
`, async ({ c, read, settle }) => {
  await c.send('Page.navigate', { url: `${origin}/?test=1&hud=1&touch=1&q=low&radio=0&weather=live` });
  await settle('!!document.getElementById("weatherSet")');
  await read(`document.getElementById('gear').click()`);
  await read(`(() => {
    const s = document.getElementById('weatherSet');
    s.open = true;
    const sel = s.querySelector('[aria-label="Weather"]');
    sel.value = 'rain'; sel.dispatchEvent(new Event('change'));
    s.querySelector('[type=date]').value = '2026-10-10';
    s.querySelector('[type=time]').value = '14:00';
    s.querySelector('form').requestSubmit();
  })()`);
  await settle(`location.search.includes('weather=rain')`);
  assert.equal(await read(`new URLSearchParams(location.search).get('weather')`), 'rain');
  // Switch back to Live via Settings!
  await read(`document.getElementById('gear').click()`);
  await read(`(() => {
    const s = document.getElementById('weatherSet');
    const sel = s.querySelector('[aria-label="Weather"]');
    sel.value = 'live'; sel.dispatchEvent(new Event('change'));
    s.querySelector('form').requestSubmit();
  })()`);
  await settle(`location.search.includes('weather=live')`);
  assert.equal(await read(`mmm.liveWeather?.live`), true, 'Settings Apply switches back to Live');
  // Phone touch braking on snowy live road: accelerate via touch GO, then brake via touch BRAKE cleanly.
  const touchDrive = await read(`(async () => {
    const go = document.getElementById('tcGo'), br = document.getElementById('tcBrake');
    if (!go || !br) return { ok: false, reason: 'missing touch controls' };
    const fire = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'touch' }));
    fire(go, 'pointerdown');
    await new Promise(r => setTimeout(r, 900));
    const peak = mmm.vehicle.speed;
    fire(go, 'pointerup');
    fire(br, 'pointerdown');
    await new Promise(r => setTimeout(r, 1100));
    const afterBrake = mmm.vehicle.speed;
    fire(br, 'pointerup');
    return { ok: peak > 2.5 && afterBrake < peak - 1.5, peak, afterBrake };
  })()`);
  assert.equal(touchDrive.ok, true, `phone touch GO/BRAKE stays driveable on snowy road: ${JSON.stringify(touchDrive)}`);
  console.log('PASS 4: phone Settings Live -> Fixed -> Live round-trip and touch braking on snowy live road');
});

// 5. Per-area live weather: Port Hood uses its own coordinates, isolated cache key, menu label and panel summary;
//    area-crossing hook switches active area, coordinates, cache key, menu label and summary cleanly.
const CLEAR_WARM_PAYLOAD = {
  current: {
    time: '2026-12-15T16:35',
    temperature_2m: 9.2,
    precipitation: 0,
    rain: 0,
    snowfall: 0,
    weather_code: 0,
    cloud_cover: 10,
    wind_speed_10m: 12,
    wind_direction_10m: 225,
  },
};
const RAIN_JUDIQUE_PAYLOAD = {
  current: {
    time: '2026-12-15T16:35',
    temperature_2m: 5.4,
    precipitation: 2.0,
    rain: 2.0,
    snowfall: 0,
    weather_code: 63,
    cloud_cover: 95,
    wind_speed_10m: 24,
    wind_direction_10m: 180,
  },
};
await withTab(1280, 800, false, `
  localStorage.clear();
  // Seed a Mabou snowstorm cache to prove Port Hood never reads Mabou's cached weather.
  localStorage.setItem('mmm.liveWeather.v3', JSON.stringify({
    source: 'open-meteo', fetchedAt: Date.now(), observedAt: '2026-12-15T16:35',
    weatherCode: 75, mood: 'snow', rain: 'steady', snowfallIntensity: 'heavy', precipAmount: 1,
    temperatureC: -4.2, windKmh: 38, windDirDeg: 315, cloudCover: 100,
    precipitationMm: 2.1, rainMm: 0, snowfallCm: 2.1, snowDepthCm: 14, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: true,
  }));
  window.__meteoUrls = [];
  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.includes('open-meteo.com')) {
      window.__meteoUrls.push(u);
      const body = u.includes('latitude=45.88&longitude=-61.49')
        ? ${JSON.stringify(JSON.stringify(RAIN_JUDIQUE_PAYLOAD))}
        : ${JSON.stringify(JSON.stringify(CLEAR_WARM_PAYLOAD))};
      return Promise.resolve(new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return origFetch(input, init);
  };
`, async ({ c, read, settle }) => {
  await c.send('Page.navigate', { url: `${origin}/?area=porthood&test=1&hud=1&radio=0&q=low&weather=live` });
  await settle('!!mmm.liveWeather?.reading');
  const ph = await read(`({
    urls: window.__meteoUrls,
    areaId: mmm.liveWeather.areaId,
    areaName: mmm.liveWeather.areaName,
    mood: mmm.liveWeather.reading.mood,
    temp: Math.round(mmm.liveWeather.reading.temperatureC),
    optionText: document.querySelector('#weatherSet [aria-label="Weather"] option[value="live"]')?.textContent,
    liveNote: document.querySelector('#weatherSet .weatherLive')?.textContent,
    attribution: document.querySelector('#weatherSet small')?.textContent,
    phCached: !!localStorage.getItem('mmm.liveWeather.v3.porthood'),
    mabouCached: JSON.parse(localStorage.getItem('mmm.liveWeather.v3') || 'null')?.mood ?? null,
  })`);
  assert.equal(ph.urls.length, 1, 'Port Hood fetches its own live weather once');
  assert.match(ph.urls[0], /latitude=46\.01&longitude=-61\.52/, `Port Hood URL uses Port Hood point: ${ph.urls[0]}`);
  assert.equal(ph.areaId, 'porthood');
  assert.equal(ph.areaName, 'Port Hood');
  assert.equal(ph.mood, 'clear', 'Port Hood uses its own clear reading, not Mabou cached snow');
  assert.equal(ph.temp, 9);
  assert.equal(ph.optionText, 'Live (Port Hood now)');
  assert.match(ph.liveNote, /^Port Hood now · .*Clear · 9 °C/);
  assert.match(ph.attribution, /^Live Port Hood weather /);
  assert.equal(ph.phCached, true, 'Port Hood writes mmm.liveWeather.v3.porthood');
  assert.equal(ph.mabouCached, 'snow', 'Mabou cache stays isolated and intact');

  // Exercise the area-crossing hook (setArea -> Judique): switches coordinates, cache key, menu label and panel summary.
  await read(`mmm.liveWeather.setArea({ id: 'judique', name: 'Judique' })`);
  await settle(`mmm.liveWeather?.reading?.mood === 'rain' && mmm.liveWeather?.areaId === 'judique'`);
  const jud = await read(`({
    urls: window.__meteoUrls,
    areaId: mmm.liveWeather.areaId,
    mood: mmm.liveWeather.reading.mood,
    optionText: document.querySelector('#weatherSet [aria-label="Weather"] option[value="live"]')?.textContent,
    liveNote: document.querySelector('#weatherSet .weatherLive')?.textContent,
    attribution: document.querySelector('#weatherSet small')?.textContent,
    judCached: !!localStorage.getItem('mmm.liveWeather.v3.judique'),
  })`);
  assert.equal(jud.urls.length, 2);
  assert.match(jud.urls[1], /latitude=45\.88&longitude=-61\.49/, `Judique URL uses Judique point: ${jud.urls[1]}`);
  assert.equal(jud.areaId, 'judique');
  assert.equal(jud.mood, 'rain');
  assert.equal(jud.optionText, 'Live (Judique now)');
  assert.match(jud.liveNote, /^Judique now · .*Rain · 5 °C/);
  assert.match(jud.attribution, /^Live Judique weather /);
  assert.equal(jud.judCached, true, 'Judique writes mmm.liveWeather.v3.judique');

  // Late Mabou camera input arriving after switching to Judique must be ignored.
  await read(`mmm.liveWeather.setCameraInput({ road: 'bare', confidence: 0.95, observedAt: Date.now(), source: 'mabou-hwy19' })`);
  const afterWrongCam = await read(`({ source: mmm.liveWeather.forecast.source, cond: mmm.liveWeather.forecast.baseCondition })`);
  assert.equal(afterWrongCam.source, 'weather', 'Mabou camera must not override Judique road conditions');
  assert.equal(afterWrongCam.cond, 'wet', 'Judique wet rain condition stays intact after Mabou camera callback');

  // Rapid Mabou -> Judique -> Mabou switch with delayed first Mabou response: superseded request is aborted and never overwrites the newer Mabou cache.
  const raceResult = await read(`(async () => {
    localStorage.removeItem('mmm.liveWeather.v3');
    let mabouCall = 0;
    let firstAborted = false;
    let releaseFirst;
    const prevFetch = window.fetch;
    window.fetch = (input, init) => {
      const u = typeof input === 'string' ? input : input.url;
      if (u.includes('open-meteo.com') && u.includes('latitude=46.08&longitude=-61.39')) {
        mabouCall++;
        if (mabouCall === 1) {
          init?.signal?.addEventListener('abort', () => { firstAborted = true; });
          return new Promise(resolve => {
            releaseFirst = () => resolve(new Response(JSON.stringify({
              current: {
                time: '2026-12-15T16:35', temperature_2m: -4.0, precipitation: 2.0, rain: 0, snowfall: 2.0,
                weather_code: 75, cloud_cover: 100, wind_speed_10m: 35, wind_direction_10m: 315,
              },
            }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
          });
        }
        return Promise.resolve(new Response(JSON.stringify({
          current: {
            time: '2026-12-15T16:36', temperature_2m: 15.0, precipitation: 0, rain: 0, snowfall: 0,
            weather_code: 0, cloud_cover: 5, wind_speed_10m: 8, wind_direction_10m: 200,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return prevFetch(input, init);
    };
    try {
      mmm.liveWeather.setArea({ id: 'mabou', name: 'Mabou' });
      mmm.liveWeather.setArea({ id: 'judique', name: 'Judique' });
      mmm.liveWeather.setArea({ id: 'mabou', name: 'Mabou' });
      for (let i = 0; i < 40 && mmm.liveWeather.reading?.temperatureC !== 15; i++) {
        await new Promise(r => setTimeout(r, 25));
      }
      releaseFirst?.();
      await new Promise(r => setTimeout(r, 60));
      const cached = JSON.parse(localStorage.getItem('mmm.liveWeather.v3') || 'null');
      return {
        firstAborted,
        displayTemp: mmm.liveWeather.reading?.temperatureC ?? null,
        cachedTemp: cached?.temperatureC ?? null,
      };
    } finally {
      window.fetch = prevFetch;
    }
  })()`);
  assert.equal(raceResult.firstAborted, true, `superseded Mabou fetch aborted: ${JSON.stringify(raceResult)}`);
  assert.equal(raceResult.displayTemp, 15, `newer Mabou reading displayed: ${JSON.stringify(raceResult)}`);
  assert.equal(raceResult.cachedTemp, 15, `newer Mabou reading preserved in cache: ${JSON.stringify(raceResult)}`);
  console.log('PASS 5: per-area live weather (Port Hood point/cache/label, Judique area-crossing hook, wrong-area camera guard, and superseded-request race)');
});

// 6. Snow depth pictures at 0, 3, 10 and 40 cm on village, highway and gravel hill road (desktop + phone),
//    verifying calendar-independent December 0 cm bare ground, patchy/full/deep steps, and road-kind grip/look agreement.
{
  const DEPTHS = [0, 3, 10, 40];
  const PLACES = [
    ['village', '624200.22,5103160.92,2.6,42,-3,52', 1],
    ['highway', '625527.81,5103778.81,2.6,67,-3,52', 1],
    ['gravel-hill', '620072.75,5106820.43,2.6,311,-5,52', 3],
  ];
  const MODES = [
    { name: 'desktop', width: 1280, height: 800, low: false },
    { name: 'phone', width: 844, height: 390, low: true },
  ];
  // Freeze browser wall clock to 12 Dec 2026 12:30 AST (bright winter midday) so December calendar stays active and daylight is fixed.
  const FIXED_NOW_MS = Date.parse('2026-12-12T16:30:00.000Z');
  const INIT_FROZEN_CLOCK = `
    localStorage.clear();
    const __fixedNow = ${FIXED_NOW_MS};
    const __OrigDate = Date;
    class __MockDate extends __OrigDate {
      constructor(...args) { super(...(args.length ? args : [__fixedNow])); }
      static now() { return __fixedNow; }
    }
    window.Date = __MockDate;
    const __origFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const u = typeof input === 'string' ? input : input.url;
      if (u.includes('open-meteo.com')) {
        return Promise.resolve(new Response(JSON.stringify({
          current: {
            time: '2026-12-12T12:30',
            temperature_2m: -3.0,
            precipitation: 0,
            rain: 0,
            snowfall: 0,
            snow_depth: 0,
            weather_code: 0,
            cloud_cover: 15,
            wind_speed_10m: 10,
            wind_direction_10m: 290,
          },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return __origFetch(input, init);
    };
  `;
  const brake10 = {};
  for (const mode of MODES) {
    for (const [placeName, cam, expectedKind] of PLACES) {
      await withTab(mode.width, mode.height, mode.low, INIT_FROZEN_CLOCK, async ({ c, read, settle, shot }) => {
        const q = new URLSearchParams({
          site: 'just', mode: 'explore', cam, camground: '1', hud: '0', radio: '0', mp: '0',
          scene: '0', res: '1', exag: '1.5', weather: 'live',
          q: mode.low ? 'low' : 'high', ...(mode.low ? { touch: '1' } : {}),
        });
        await c.send('Page.navigate', { url: `${origin}/?${q}` });
        await settle('!!mmm.liveWeather?.reading && !mmm.terrain.pending && !mmm.trees?.pending');
        let prevTextures = null;
        for (const depthCm of DEPTHS) {
          const state = await read(`(async () => {
            const lw = mmm.liveWeather;
            lw.applyReading({
              source: 'open-meteo', fetchedAt: Date.now(), observedAt: '2026-12-12T12:30',
              weatherCode: 0, mood: 'clear', rain: 'steady', snowfallIntensity: 'none', precipAmount: 0,
              temperatureC: -3.0, windKmh: 10, windDirDeg: 290, cloudCover: 15,
              precipitationMm: 0, rainMm: 0, snowfallCm: 0, snowDepthCm: ${depthCm},
              freezingRain: false, storm: false,
            });
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const [e, n] = ${JSON.stringify(cam.split(',').slice(0, 2).map(Number))};
            const [ve, vn] = mmm.terrain.manifest.village;
            const s = mmm.terrain.surfaceAt(e - ve, vn - n);
            const u = mmm.terrain.uniforms;
            return {
              winterCover: u.winterCover?.value ?? -1,
              roadSnow: u.roadSnow?.value ? [u.roadSnow.value.x, u.roadSnow.value.y, u.roadSnow.value.z] : null,
              highwayCond: lw.forecast.roadConditions.highway,
              gravelCond: lw.forecast.roadConditions.gravel,
              surfaceKind: s?.kind ?? -1,
              textures: mmm.renderer.info.memory.textures,
            };
          })()`);
          if (depthCm === 0) {
            assert.equal(state.winterCover, 0, `${mode.name}/${placeName} 0 cm December stays brown`);
            assert.equal(state.highwayCond, 'dry');
            assert.equal(state.gravelCond, 'dry');
            assert.deepEqual(state.roadSnow, [0, 0, 0]);
          } else {
            assert.ok(state.winterCover > 0, `${mode.name}/${placeName} ${depthCm} cm has snow cover (${state.winterCover})`);
            assert.equal(state.highwayCond, 'dry', `${mode.name}/${placeName} ${depthCm} cm highway stays ploughed dry`);
            assert.equal(state.gravelCond, 'snow', `${mode.name}/${placeName} ${depthCm} cm gravel keeps packed snow`);
            assert.equal(state.roadSnow[0], 0, 'ploughed dry highway roadSnow.x === 0');
            assert.ok(state.roadSnow[2] >= 0.62, `packed-snow gravel roadSnow.z >= 0.62 (got ${state.roadSnow[2]})`);
          }
          if (prevTextures !== null) {
            assert.equal(state.textures, prevTextures, `${mode.name}/${placeName} ${depthCm} cm adds zero new textures`);
          }
          prevTextures = state.textures;
          if (expectedKind === 3) assert.equal(state.surfaceKind, 3, `${placeName} camera sits on gravel road (kind 3)`);
          await shot(`snow-depth-${mode.name}-${placeName}-${depthCm}cm`);
        }
        if (placeName === 'highway' || placeName === 'gravel-hill') {
          brake10[`${mode.name}:${placeName}`] = await read(`(() => {
            mmm.liveWeather.applyReading({
              source: 'open-meteo', fetchedAt: Date.now(), observedAt: '2026-12-12T12:30',
              weatherCode: 0, mood: 'clear', rain: 'steady', snowfallIntensity: 'none', precipAmount: 0,
              temperatureC: -3.0, windKmh: 10, windDirDeg: 290, cloudCover: 15,
              precipitationMm: 0, rainMm: 0, snowfallCm: 0, snowDepthCm: 10,
              freezingRain: false, storm: false,
            });
            const v = mmm.vehicle, t = mmm.terrain, [e, n, , az] = ${JSON.stringify(cam.split(',').map(Number))};
            const [ve, vn] = t.manifest.village, heading = az * Math.PI / 180;
            if (!v.place(e - ve, vn - n, heading)) throw Error('brake position refused for ${placeName}');
            v.assist = 0;
            v.vx = 13 * Math.sin(heading); v.vz = -13 * Math.cos(heading); v.speed = 13;
            // Mabou Mines Road (gravel-hill) is washboard, whose step perturbs yaw/lateral speed via Math.random().
            // Use the same deterministic stream for desktop and phone so the braking comparison isolates snow grip.
            const origRandom = Math.random;
            let seed = 0x12345678;
            Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
            try {
              for (let i = 0; i < 24; i++) v.update(1 / 120, { throttle: -1, steer: 0, handbrake: false, touch: ${mode.low} });
            } finally {
              Math.random = origRandom;
            }
            return { speed: v.speed, local: mmm.liveWeather.localCondition.condition, surface: v.surfaceName };
          })()`);
        }
        const glErrors = c.logs.filter(l => /Shader Error|VALIDATE_STATUS|GL_INVALID_OPERATION|Uncaught|TypeError|ReferenceError/.test(l));
        assert.deepEqual(glErrors, [], `${mode.name}/${placeName} zero WebGL/JS errors`);
      });
    }
  }
  assert.equal(brake10['desktop:highway'].local, 'dry', 'desktop 10 cm highway local condition is dry');
  assert.equal(brake10['desktop:gravel-hill'].local, 'snow', 'desktop 10 cm gravel hill local condition is snow');
  assert.ok(brake10['desktop:highway'].speed < brake10['desktop:gravel-hill'].speed,
    `ploughed highway brakes faster than snow-packed gravel (${brake10['desktop:highway'].speed.toFixed(3)} < ${brake10['desktop:gravel-hill'].speed.toFixed(3)})`);
  assert.ok(brake10['phone:gravel-hill'].speed < brake10['desktop:gravel-hill'].speed,
    `phone touch keeps easier braking grip on packed snow (${brake10['phone:gravel-hill'].speed.toFixed(3)} < ${brake10['desktop:gravel-hill'].speed.toFixed(3)})`);

  // Snowy-cache startup (20 cm cached in mmm.liveWeather.v3) -> bare 0 cm refresh restores desktop grass without reload.
  await withTab(1280, 800, false, `
    localStorage.clear();
    const __OrigDate = Date;
    const __fixedNow = ${FIXED_NOW_MS};
    window.Date = class extends __OrigDate { constructor(...a) { super(...(a.length ? a : [__fixedNow])); } static now() { return __fixedNow; } };
    localStorage.setItem('mmm.liveWeather.v3', JSON.stringify({
      source: 'open-meteo', fetchedAt: __fixedNow, observedAt: '2026-12-12T12:30',
      weatherCode: 0, mood: 'clear', rain: 'steady', snowfallIntensity: 'none', precipAmount: 0,
      temperatureC: -3.0, windKmh: 10, windDirDeg: 290, cloudCover: 15,
      precipitationMm: 0, rainMm: 0, snowfallCm: 0, snowDepthCm: 20, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
    }));
  `, async ({ c, read, settle }) => {
    const q = new URLSearchParams({
      site: 'just', mode: 'explore', cam: PLACES[0][1], camground: '1', hud: '0', radio: '0', mp: '0',
      scene: '0', res: '1', exag: '1.5', weather: 'live', q: 'high',
    });
    await c.send('Page.navigate', { url: `${origin}/?${q}` });
    await settle('!!mmm.liveWeather?.reading && !mmm.terrain.pending');
    const before = await read(`({
      cover: mmm.terrain.uniforms.winterCover?.value ?? -1,
      grassVisible: mmm.grass?.group.visible ?? null,
    })`);
    assert.equal(before.cover, 1, 'snowy cache boots with deep cover');
    assert.equal(before.grassVisible, false, 'desktop grass starts buried under 20 cm cached snow');
    const after = await read(`(async () => {
      mmm.liveWeather.applyReading({
        source: 'open-meteo', fetchedAt: Date.now(), observedAt: '2026-12-12T12:45',
        weatherCode: 0, mood: 'clear', rain: 'steady', snowfallIntensity: 'none', precipAmount: 0,
        temperatureC: 1.0, windKmh: 10, windDirDeg: 290, cloudCover: 15,
        precipitationMm: 0, rainMm: 0, snowfallCm: 0, snowDepthCm: 0, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
      });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      return {
        cover: mmm.terrain.uniforms.winterCover?.value ?? -1,
        grassVisible: mmm.grass?.group.visible ?? null,
      };
    })()`);
    assert.equal(after.cover, 0, 'bare refresh drops cover to 0');
    assert.equal(after.grassVisible, true, 'desktop grass returns cleanly after snowy-cache startup refreshes to bare');
  });
  console.log('PASS 6: 4-depth snow pictures (0, 3, 10, 40 cm) on village, highway and gravel hill road (desktop + phone), real braking grip, snowy-cache grass return, zero new textures');
}

console.log('PASS all live-weather-browser checks');
