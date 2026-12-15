// Highway camera pairs browser check & picture row:
// 1a. Live title visit (?title=1, intercepted Open-Meteo clear/dry + intercepted 511):
//     - Zero actual 511 requests on boot; panel starts collapsed with zero iframes.
//     - Opening #highwayCams fetches synthetic fresh-timestamp snow PNG and updates #255's liveWeather controller (`source: 'weather+camera'`, `baseCondition: 'snow'`).
//     - Refreshing offline clears the camera override back to `source: 'weather'`.
//     - Live 3D view iframe reaches mmmReady with non-zero canvas and triggers zero extra Open-Meteo requests; tears down on disclosure close and on Start.
// 1b. Fixed-light title screenshots (?title=1&hour=16.75, 511 offline):
//     - Verifies offline fallback, /offline/cameras/cam-*.jpg stills, attribution/disclaimer, 390x844 phone fit, and saves deterministic desktop & phone screenshots.
// 2. Matched in-game camera views for Mabou (#9) and Canso Causeway (#4) by day and dusk (pinned fixed hours).
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { cdp, cdpFetch, open, sleep } from './cdp.mjs';
import { HIGHWAY_CAMERAS, cameraQuery } from '../web/src/highway-cameras.ts';

const [, , out, firstUrl] = process.argv;
const base = new URL(firstUrl).origin;

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}
function encodeRgbaPng(rgba, width, height) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const GLYPHS = {
  '0': [14, 19, 17, 17, 17, 17, 17, 19, 14], '1': [12, 28, 4, 4, 4, 4, 4, 4, 4],
  '2': [14, 19, 17, 3, 2, 4, 8, 24, 31], '3': [14, 19, 1, 3, 14, 3, 1, 19, 30],
  '4': [2, 6, 6, 10, 26, 18, 63, 2, 2], '5': [15, 24, 16, 30, 1, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 19, 17, 17, 27, 14], '7': [63, 1, 3, 2, 6, 4, 4, 8, 8],
  '8': [14, 19, 17, 19, 14, 19, 17, 19, 14], '9': [14, 19, 17, 17, 19, 15, 3, 2, 12],
  'S': [15, 17, 16, 24, 14, 1, 1, 17, 15], 'D': [30, 17, 16, 16, 16, 16, 16, 17, 30],
};

function makeFreshSnowCameraPng(nowDate = new Date()) {
  const width = 320, height = 265;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, r, g, b) => {
    const i = (y * width + x) * 4;
    rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y < 24 || y >= 240) put(x, y, 8, 8, 8);
      else if (y < 108) put(x, y, 170, 185, 205);
      else if (y < 136) put(x, y, 90, 96, 108);
      else {
        const cx = 92 + (y - 130) * 1.238, hw = 5 + (y - 130) * 0.16;
        if (x >= cx - hw && x <= cx + hw) put(x, y, 176, 184, 198);
        else put(x, y, 200, 208, 222);
      }
    }
  }
  const ast = new Date(nowDate.getTime() - 2 * 60_000 - 4 * 3600_000);
  const pad2 = n => String(n).padStart(2, '0');
  const digits = `${ast.getUTCFullYear()}${pad2(ast.getUTCMonth() + 1)}${pad2(ast.getUTCDate())}${pad2(ast.getUTCHours())}${pad2(ast.getUTCMinutes())}${pad2(ast.getUTCSeconds())}`;
  const digitXs = [119, 126, 133, 140, 150, 157, 167, 174, 184, 191, 201, 208, 218, 225];
  const y0 = 6;
  const draw = (ch, xLeft) => {
    for (let ry = 0; ry < GLYPHS[ch].length; ry++) for (let rx = 0; rx < 6; rx++) if ((GLYPHS[ch][ry] >> (5 - rx)) & 1) put(xLeft + rx, y0 + ry, 240, 240, 240);
  };
  for (let i = 0; i < 14; i++) draw(digits[i], digitXs[i]);
  for (const cx of [199, 216]) { put(cx, y0 + 2, 240, 240, 240); put(cx, y0 + 6, 240, 240, 240); }
  for (const hx of [147, 148, 164, 165]) put(hx, y0 + 4, 240, 240, 240);
  draw('S', 243);
  return encodeRgbaPng(rgba, width, height);
}

async function waitReady(page) {
  for (let i = 0; i < 120; i++) {
    if (await page.read("document.documentElement.dataset.mmmReady === 'true'")) return;
    await sleep(250);
  }
  throw Error('page did not reach mmmReady');
}

async function openRawTab() {
  const cdpPort = process.env.CDP_PORT ?? '9471';
  const tab = await (await cdpFetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' })).json();
  const conn = await cdp(tab.webSocketDebuggerUrl, { deadline: 180000 });
  return {
    ws: conn.ws,
    send: conn.send,
    read: async expr => {
      const r = await conn.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      assert.ok(!r.error && !r.result?.exceptionDetails, JSON.stringify(r.error ?? r.result?.exceptionDetails));
      return r.result?.result?.value;
    },
    shot: async file => {
      const m = await conn.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(m.result.data, 'base64'));
    },
    close: async () => {
      try { await cdpFetch(`http://127.0.0.1:${cdpPort}/json/close/${tab.id}`); } finally { conn.close(); }
    },
  };
}

// Part 1a: Live-weather title visit with intercepted Open-Meteo (clear/dry) and intercepted 511 (fresh snow PNG -> offline).
const livePage = await openRawTab();
let mode511 = 'synthetic';
const requests511 = [];
const requestsOpenMeteo = [];
const snowPngB64 = makeFreshSnowCameraPng().toString('base64');
const clearWeatherB64 = Buffer.from(JSON.stringify({
  current: {
    time: '2026-11-29T12:00',
    temperature_2m: 4.0,
    precipitation: 0,
    rain: 0,
    snowfall: 0,
    weather_code: 0,
    cloud_cover: 10,
    wind_speed_10m: 8,
    wind_direction_10m: 270,
  },
})).toString('base64');

try {
  await livePage.send('Runtime.enable');
  await livePage.send('Page.enable');
  await livePage.send('Network.enable');
  await livePage.send('Fetch.enable', {
    patterns: [{ urlPattern: '*511.novascotia.ca/*' }, { urlPattern: '*api.open-meteo.com/*' }],
  });
  livePage.ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.requestWillBeSent') {
      const u = msg.params.request.url;
      if (u.includes('511.novascotia.ca')) requests511.push(u);
      if (u.includes('open-meteo.com')) requestsOpenMeteo.push(u);
    } else if (msg.method === 'Fetch.requestPaused') {
      const id = msg.params.requestId;
      const u = msg.params.request.url;
      if (u.includes('open-meteo.com')) {
        livePage.send('Fetch.fulfillRequest', {
          requestId: id,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: clearWeatherB64,
        }).catch(() => {});
      } else if (mode511 === 'synthetic') {
        livePage.send('Fetch.fulfillRequest', {
          requestId: id,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: 'image/png' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: snowPngB64,
        }).catch(() => {});
      } else {
        livePage.send('Fetch.failRequest', { requestId: id, errorReason: 'InternetDisconnected' }).catch(() => {});
      }
    }
  });

  // Seed a cached 'snow' reading so initialMood at boot is 'snow', then test expiry fallback to 'clear' before opening Live 3D view.
  await livePage.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      if (window.top !== window) return;
      try {
        localStorage.setItem('mmm.liveWeather.v3', JSON.stringify({
          source: 'open-meteo', fetchedAt: Date.now() - 10000, observedAt: '2026-11-29T10:00',
          weatherCode: 73, mood: 'snow', rain: 'steady', snowfallIntensity: 'steady', precipAmount: 0.65,
          temperatureC: -5, windKmh: 22, windDirDeg: 300, cloudCover: 95,
          precipitationMm: 1.5, rainMm: 0, snowfallCm: 3.0, snowDepthCm: 10, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
        }));
      } catch {}
    })();`,
  });
  await livePage.send('Page.navigate', { url: `${base}/?title=1` });
  await waitReady(livePage);
  await sleep(400);

  // Expire cached snow + failed refresh -> parent falls back to clear while initialMood stays 'snow' (date-independent across winter/summer).
  const afterExpiry = await livePage.read(`(() => {
    const lw = window.mmm?.liveWeather;
    const before = lw?.forecast?.mood ?? null;
    if (lw?.reading) {
      lw.applyReading({ ...lw.reading, fetchedAt: Date.now() - 20 * 60_000 });
      lw.applyReading(null);
    }
    return { before, after: lw?.forecast?.mood ?? null, readingCleared: lw?.reading === null, winterCover: lw?.forecast?.winterCover ?? -1 };
  })()`);
  assert.equal(afterExpiry.before, 'snow', JSON.stringify(afterExpiry));
  assert.equal(afterExpiry.after, 'clear', JSON.stringify(afterExpiry));
  assert.equal(afterExpiry.readingCleared, true, JSON.stringify(afterExpiry));

  const bootState = await livePage.read(`(() => {
    const details = document.getElementById('highwayCams');
    return {
      present: Boolean(details),
      open: Boolean(details?.open),
      iframes: details?.querySelectorAll('iframe').length ?? -1,
      startVisible: Boolean(document.getElementById('titleStart')?.getClientRects().length),
      liveWeatherActive: Boolean(window.mmm?.liveWeather?.live),
    };
  })()`);
  assert.deepEqual(bootState, { present: true, open: false, iframes: 0, startVisible: true, liveWeatherActive: true }, JSON.stringify(bootState));
  assert.equal(requests511.length, 0, 'zero actual 511 requests on boot: ' + JSON.stringify(requests511));

  // Open disclosure -> synthetic fresh snow frame flows into #255's liveWeather controller!
  await livePage.read(`document.querySelector('#highwayCams > summary').click()`);
  await sleep(1200);
  const liveFlow = await livePage.read(`(() => ({
    badge: document.getElementById('hcRoadBadge')?.textContent,
    forecast: window.mmm?.liveWeather?.forecast ?? null,
    status: document.querySelector('#highwayCams .hcStatus')?.textContent ?? '',
  }))()`);
  assert.ok(requests511.length >= 2, 'opening panel fetches both 511 cameras');
  assert.equal(liveFlow.forecast?.source, 'weather+camera', JSON.stringify(liveFlow));
  assert.equal(liveFlow.forecast?.baseCondition, 'snow', JSON.stringify(liveFlow));
  assert.match(liveFlow.status, /Snow-covered · cam \d{2}:\d{2} AST/, JSON.stringify(liveFlow));
  console.log('PASS end-to-end live camera frame -> #255 liveWeather controller:', liveFlow.status);

  // Switch 511 to offline disconnect and refresh -> clears previous camera override back to 'weather'!
  mode511 = 'offline';
  await livePage.read(`window.mmm.highwayCams.loadLiveCameras(true)`);
  await sleep(900);
  const clearedSource = await livePage.read(`window.mmm?.liveWeather?.forecast?.source ?? null`);
  assert.equal(clearedSource, 'weather', 'offline refresh clears prior camera override');

  // Toggle Live 3D view -> iframe actually settles without starting a second Open-Meteo fetch, and tears down on close & Start!
  const openMeteoBefore = requestsOpenMeteo.length;
  await livePage.read(`document.querySelector('#highwayCams .hcCard [data-action="live-3d"]').click()`);
  let frameReady = false;
  for (let i = 0; i < 80; i++) {
    frameReady = await livePage.read(`(() => {
      const f = document.querySelector('#highwayCams iframe');
      try {
        const doc = f?.contentDocument;
        const c = doc?.getElementById('c');
        return Boolean(doc?.documentElement?.dataset?.mmmReady === 'true' && c && c.width > 0 && c.height > 0);
      } catch { return false; }
    })()`);
    if (frameReady) break;
    await sleep(250);
  }
  const toggled = await livePage.read(`(() => {
    const card = document.querySelector('#highwayCams .hcCard');
    const frames = [...document.querySelectorAll('#highwayCams iframe')];
    const frame = frames[0];
    const media = frame?.parentElement;
    const stillImg = media?.querySelector('img');
    media?.scrollIntoView({ block: 'center', inline: 'center' });
    const mr = media?.getBoundingClientRect();
    const fr = frame?.getBoundingClientRect();
    const sr = stillImg?.getBoundingClientRect();
    const hit = mr ? document.elementFromPoint(mr.left + mr.width / 2, mr.top + mr.height / 2) : null;
    return {
      count: frames.length,
      src: frame?.getAttribute('src') ?? '',
      stillDisplay: stillImg ? getComputedStyle(stillImg).display : null,
      stillHeight: sr?.height ?? -1,
      mediaRect: mr ? { top: mr.top, left: mr.left, width: mr.width, height: mr.height } : null,
      frameRect: fr ? { top: fr.top, left: fr.left, width: fr.width, height: fr.height } : null,
      hitIsIframe: hit === frame,
    };
  })()`);
  assert.equal(toggled.count, 1);
  assert.ok(toggled.src.includes('cam=627011') && toggled.src.includes('q=low') && !toggled.src.includes('weather=live'), toggled.src);
  const expectedSeason = afterExpiry.winterCover >= 0.5 ? 'winter' : 'off';
  assert.ok(toggled.src.includes('weather=clear') && toggled.src.includes(`season=${expectedSeason}`), `preview opened after cached snow expiry must use active forecast (weather=clear, season=${expectedSeason}), not stale initialMood/date snow: ${toggled.src}`);
  assert.equal(toggled.stillDisplay, 'none', 'hidden still must have display:none');
  assert.equal(toggled.stillHeight, 0, 'hidden still must occupy 0px height');
  assert.ok(toggled.frameRect && toggled.mediaRect && toggled.frameRect.height >= 80 && toggled.frameRect.width >= 100, JSON.stringify(toggled));
  assert.ok(Math.abs(toggled.frameRect.top - toggled.mediaRect.top) <= 2 && Math.abs(toggled.frameRect.height - toggled.mediaRect.height) <= 2, JSON.stringify(toggled));
  assert.equal(toggled.hitIsIframe, true, 'Live 3D iframe must be visible and uncovered at the center of the media box: ' + JSON.stringify(toggled));
  assert.equal(frameReady, true, 'live 3D preview iframe settled with non-zero canvas');
  const iframeHasBack = await livePage.read(`(() => {
    const f = document.querySelector('#highwayCams iframe');
    return Boolean(f?.contentDocument?.getElementById('cameraBackButton'));
  })()`);
  assert.equal(iframeHasBack, false, 'embedded Live 3D preview iframe must stay free of the Back button');
  assert.equal(requestsOpenMeteo.length, openMeteoBefore, 'embedded preview iframe must not trigger Open-Meteo requests');

  // Closing disclosure tears down iframe.
  await livePage.read(`document.querySelector('#highwayCams > summary').click()`);
  await sleep(200);
  assert.equal(await livePage.read(`document.querySelectorAll('#highwayCams iframe').length`), 0, 'closing disclosure tears down iframe');

  // Reopen, mount iframe again, then Start tears it down cleanly.
  await livePage.read(`document.querySelector('#highwayCams > summary').click()`);
  await sleep(200);
  await livePage.read(`document.querySelector('#highwayCams .hcCard [data-action="live-3d"]').click()`);
  await sleep(300);
  assert.equal(await livePage.read(`document.querySelectorAll('#highwayCams iframe').length`), 1);
  await livePage.read(`document.getElementById('titleStart').click()`);
  await sleep(200);
  const afterStart = await livePage.read(`({ titleHidden: document.getElementById('title').hidden, iframes: document.querySelectorAll('#highwayCams iframe').length })`);
  assert.deepEqual(afterStart, { titleHidden: true, iframes: 0 });
  console.log('PASS live title card: 0 boot 511 requests, synthetic 511 -> #255 controller, offline clear, settled preview iframe with 0 extra Open-Meteo calls, close & Start teardown');
} finally {
  await livePage.close();
}

// Part 1b: Fixed-light title screenshots (?title=1&hour=16.75) with 511 blocked: offline fallback, /offline/cameras/ stills & 390x844 phone fit.
const shotPage = await openRawTab();
try {
  await shotPage.send('Runtime.enable');
  await shotPage.send('Page.enable');
  await shotPage.send('Network.enable');
  await shotPage.send('Network.setBlockedURLs', { urls: ['*511.novascotia.ca*', '*api.open-meteo.com*'] });
  await shotPage.send('Page.navigate', { url: `${base}/?title=1&hour=16.75` });
  await waitReady(shotPage);
  await shotPage.read(`document.querySelector('#highwayCams > summary').click()`);
  await sleep(900);
  const offlineState = await shotPage.read(`(() => {
    const details = document.getElementById('highwayCams');
    const cards = [...details.querySelectorAll('.hcCard')].map(c => ({
      id: c.dataset.cameraId,
      fallbackVisible: ![...c.querySelectorAll('.hcFallback')].find(f => f.textContent.includes('511'))?.hidden,
      liveHidden: c.querySelector('.hcLiveImg')?.hidden ?? false,
      stillSrc: [...c.querySelectorAll('img')].find(i => !i.classList.contains('hcLiveImg'))?.getAttribute('src') ?? '',
      stillLoaded: (() => {
        const s = [...c.querySelectorAll('img')].find(i => !i.classList.contains('hcLiveImg'));
        return Boolean(s && s.complete && s.naturalWidth > 100);
      })(),
      has511Link: Boolean(c.querySelector('a[href*="novascotia.ca"]')),
    }));
    const text = details.textContent || '';
    return {
      cards,
      hasAttribution: text.includes('Province of Nova Scotia') && text.includes('511 Nova Scotia'),
      hasDisclaimer: text.includes('30–40 min'),
    };
  })()`);
  assert.equal(offlineState.cards.length, 2);
  assert.equal(offlineState.hasAttribution, true);
  assert.equal(offlineState.hasDisclaimer, true);
  for (const c of offlineState.cards) {
    assert.ok(c.fallbackVisible && c.liveHidden && c.stillLoaded && c.stillSrc.startsWith('/offline/cameras/') && c.has511Link, JSON.stringify(c));
  }
  await shotPage.read(`document.getElementById('highwayCams').scrollIntoView({ block: 'nearest' })`);
  await sleep(200);
  await shotPage.shot(`${out}/title-cameras-offline-desktop.png`);

  await shotPage.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  await shotPage.read(`document.getElementById('highwayCams').scrollIntoView({ block: 'start' })`);
  await sleep(150);
  const phoneFit = await shotPage.read(`(() => {
    const card = document.getElementById('titleCard');
    const hc = document.getElementById('highwayCams');
    return {
      cardOverflow: card.scrollWidth - card.clientWidth,
      hcOverflow: hc.scrollWidth - hc.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  })()`);
  assert.ok(phoneFit.cardOverflow <= 2 && phoneFit.hcOverflow <= 2 && phoneFit.pageOverflow <= 2, 'phone overflow: ' + JSON.stringify(phoneFit));
  await shotPage.shot(`${out}/title-cameras-offline-phone.png`);
  console.log('PASS fixed-light offline desktop & phone title screenshots');

  // Phone embedded Live 3D preview stays inside the card with Show picture and no Back button.
  await shotPage.read(`(() => {
    const card = document.querySelector('#highwayCams .hcCard[data-camera-id="canso-causeway"]');
    card.scrollIntoView({ block: 'center' });
    card.querySelector('[data-action="live-3d"]').click();
  })()`);
  let phoneFrameReady = false;
  for (let i = 0; i < 120; i++) {
    phoneFrameReady = await shotPage.read(`(() => {
      const f = document.querySelector('#highwayCams .hcCard[data-camera-id="canso-causeway"] iframe');
      try {
        const doc = f?.contentDocument;
        const c = doc?.getElementById('c');
        return Boolean(doc?.documentElement?.dataset?.mmmReady === 'true' && c && c.width > 0 && c.height > 0);
      } catch { return false; }
    })()`);
    if (phoneFrameReady) break;
    await sleep(250);
  }
  assert.equal(phoneFrameReady, true, 'phone Live 3D preview iframe settled');
  const phoneIframeState = await shotPage.read(`(() => {
    const card = document.querySelector('#highwayCams .hcCard[data-camera-id="canso-causeway"]');
    const f = card?.querySelector('iframe');
    const btn = card?.querySelector('[data-action="live-3d"]');
    return {
      hasBackButton: Boolean(f?.contentDocument?.getElementById('cameraBackButton')),
      toggleText: btn?.textContent ?? '',
    };
  })()`);
  assert.deepEqual(phoneIframeState, { hasBackButton: false, toggleText: 'Show picture' }, JSON.stringify(phoneIframeState));
  await shotPage.read(`document.querySelector('#highwayCams .hcCard[data-camera-id="canso-causeway"] [data-action="live-3d"]').click()`);
  await sleep(150);

  // Full view from the title card on a 390x844 phone (simulates Home Screen web app with no browser bar):
  // enable coarse touch before opening Full view so the page boots the real touch path and >=48px touch button.
  await shotPage.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const startHref = await shotPage.read('location.href');
  await shotPage.read(`document.querySelector('#highwayCams .hcCard[data-camera-id="canso-causeway"] .hcCap a[href*="cam="]').click()`);
  let landedFullView = false;
  for (let i = 0; i < 120; i++) {
    landedFullView = await shotPage.read(`location.search.includes('cam=623585.5') && document.documentElement.dataset.mmmReady === 'true'`).catch(() => false);
    if (landedFullView) break;
    await sleep(250);
  }
  assert.equal(landedFullView, true, 'Full view link navigated to Canso Causeway camera view and settled');
  await sleep(800);

  const backCheck = await shotPage.read(`(() => {
    const btn = document.getElementById('cameraBackButton');
    if (!btn) return { present: false };
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    document.documentElement.style.setProperty('--test-safe-top', '59px');
    document.documentElement.style.setProperty('--test-safe-left', '20px');
    const rSafe = btn.getBoundingClientRect();
    document.documentElement.style.removeProperty('--test-safe-top');
    document.documentElement.style.removeProperty('--test-safe-left');
    return {
      present: true,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
      text: btn.textContent?.trim() ?? '',
      width: r.width,
      height: r.height,
      top: r.top,
      left: r.left,
      safeTop: rSafe.top,
      safeLeft: rSafe.left,
      hitOk: hit === btn || btn.contains(hit),
      inViewport: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
    };
  })()`);
  assert.ok(
    backCheck.present && backCheck.coarsePointer && backCheck.width >= 48 && backCheck.height >= 48 && backCheck.hitOk && backCheck.inViewport && backCheck.safeTop >= 67 && backCheck.safeLeft >= 28,
    'Full view on phone must boot coarse-pointer path and show a clear, thumb-sized, safe-area-aware Back control: ' + JSON.stringify(backCheck),
  );
  // Home Screen (standalone) must keep #cameraBackButton below the ~85 pt iOS status-bar blur band at 0 px and 59 px insets,
  // via display-mode: standalone (when supported by the browser) and via the iOS navigator.standalone fallback.
  await shotPage.send('Emulation.setEmulatedMedia', { features: [{ name: 'display-mode', value: 'standalone' }] });
  const nativeStandalone = await shotPage.read(`matchMedia('(display-mode: standalone)').matches`);
  if (!nativeStandalone) {
    await shotPage.read(`Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }); dispatchEvent(new Event('pageshow'));`);
  }
  const standaloneBack = await shotPage.read(`(() => {
    const btn = document.getElementById('cameraBackButton');
    const measure = inset => {
      document.documentElement.style.setProperty('--test-safe-top', inset + 'px');
      const r = btn.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { top: r.top, bottom: r.bottom, hitOk: hit === btn || btn.contains(hit), inViewport: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight };
    };
    const m0 = measure(0), m59 = measure(59);
    document.documentElement.style.removeProperty('--test-safe-top');
    return { m0, m59 };
  })()`);
  await shotPage.send('Emulation.setEmulatedMedia', { features: [] });
  const navStandaloneBack = await shotPage.read(`(() => {
    const btn = document.getElementById('cameraBackButton');
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    dispatchEvent(new Event('pageshow'));
    document.documentElement.style.setProperty('--test-safe-top', '0px');
    const r0 = btn.getBoundingClientRect();
    Object.defineProperty(navigator, 'standalone', { value: false, configurable: true });
    dispatchEvent(new Event('pageshow'));
    document.documentElement.style.removeProperty('--test-safe-top');
    const rBrowser = btn.getBoundingClientRect();
    return { homeScreenTop: r0.top, browserTop: rBrowser.top };
  })()`);
  assert.ok(
    standaloneBack.m0.top >= 97 && standaloneBack.m0.hitOk && standaloneBack.m0.inViewport &&
    standaloneBack.m59.top >= 97 && standaloneBack.m59.hitOk && standaloneBack.m59.inViewport &&
    navStandaloneBack.homeScreenTop >= 97 && Math.abs(navStandaloneBack.browserTop - backCheck.top) < 1,
    'Home Screen standalone Full view must clear the 85 pt iOS blur band for #cameraBackButton: ' + JSON.stringify({ nativeStandalone, standaloneBack, navStandaloneBack, browserTop: backCheck.top }),
  );
  await shotPage.shot(`${out}/canso-causeway-fullview-back-phone.png`);

  // Tap Back with real touch input at the measured button center -> returns to the title card we came from.
  const tapX = Math.round(backCheck.left + backCheck.width / 2);
  const tapY = Math.round(backCheck.top + backCheck.height / 2);
  await shotPage.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapX, y: tapY, id: 1 }] });
  await shotPage.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  let returnedTitle = false;
  for (let i = 0; i < 120; i++) {
    returnedTitle = await shotPage.read(`location.href === ${JSON.stringify(startHref)} && document.documentElement.dataset.mmmReady === 'true' && document.getElementById('title') && !document.getElementById('title').hidden && Boolean(document.getElementById('titleStart')?.getClientRects().length)`).catch(() => false);
    if (returnedTitle) break;
    await sleep(250);
  }
  assert.equal(returnedTitle, true, 'Touch tap on Back button from Full view must return to the title card');
  console.log('PASS phone Full view Back control & touch return to title card:', JSON.stringify(backCheck));
} finally {
  await shotPage.close();
}

// Part 1c: Direct Full view with no same-site history (fresh tab) + Desktop Escape returns to site start URL with the same area.
{
  const cansoCam = HIGHWAY_CAMERAS.find(c => c.id === 'canso-causeway');
  const directUrl = `${base}/?${cameraQuery(cansoCam, { includeArea: true, liveWeather: false, extra: new URLSearchParams({ hour: '12' }) })}`;
  const directPage = await openRawTab();
  try {
    await directPage.send('Runtime.enable');
    await directPage.send('Page.enable');
    await directPage.send('Network.enable');
    await directPage.send('Network.setBlockedURLs', { urls: ['*511.novascotia.ca*', '*api.open-meteo.com*'] });
    await directPage.send('Page.navigate', { url: directUrl });
    await waitReady(directPage);
    await sleep(400);
    const directState = await directPage.read(`(() => {
      const btn = document.getElementById('cameraBackButton');
      const r = btn?.getBoundingClientRect();
      return {
        present: Boolean(btn),
        referrer: document.referrer,
        historyLength: history.length,
        width: r?.width ?? 0,
        height: r?.height ?? 0,
      };
    })()`);
    assert.ok(directState.present && directState.width >= 44 && directState.height >= 44 && directState.referrer === '', JSON.stringify(directState));

    // Press Escape on desktop -> returns to the same area's start URL (title card) via location.replace(), never opens Pause.
    for (const type of ['keyDown', 'keyUp']) {
      await directPage.send('Input.dispatchKeyEvent', { type, code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
    }
    let fallbackLanded = false;
    for (let i = 0; i < 120; i++) {
      fallbackLanded = await directPage.read(`location.pathname === '/' && location.search === '?area=cansocauseway' && history.length === ${directState.historyLength} && document.documentElement.dataset.mmmReady === 'true' && document.getElementById('title') && !document.getElementById('title').hidden`).catch(() => false);
      if (fallbackLanded) break;
      await sleep(250);
    }
    assert.equal(fallbackLanded, true, 'Escape on direct camera view must replace into the same area title card (?area=cansocauseway)');
    console.log('PASS direct camera view fallback via Escape -> ?area=cansocauseway title card (replaced history)');
  } finally {
    await directPage.close();
  }
}

// Part 2: Matched in-game camera views (Mabou #9 and Canso Causeway #4) by day and dusk (fixed hours, clean still captures).
for (const cam of HIGHWAY_CAMERAS) {
  for (const [label, hour] of [['day', '12'], ['dusk', '16.75']]) {
    const extra = new URLSearchParams({ hour });
    const url = `${base}/?${cameraQuery(cam, { includeArea: true, still: true, liveWeather: false, extra })}`;
    const viewPage = await open(url);
    try {
      await waitReady(viewPage);
      await sleep(1500);
      const settled = await viewPage.read(`(() => {
        const c = document.getElementById('c');
        return {
          w: c?.width ?? 0,
          h: c?.height ?? 0,
          titleHidden: !document.getElementById('title') || document.getElementById('title').hidden,
          hasBackButton: Boolean(document.getElementById('cameraBackButton')),
        };
      })()`);
      assert.ok(settled.w > 0 && settled.h > 0 && settled.titleHidden && !settled.hasBackButton, `${cam.id} ${label}: ${JSON.stringify(settled)}`);
      await viewPage.shot(`${out}/${cam.id}-${label}.png`);
      console.log(`PASS picture ${cam.id}-${label}.png`);
    } finally {
      await viewPage.close();
    }
  }
}
