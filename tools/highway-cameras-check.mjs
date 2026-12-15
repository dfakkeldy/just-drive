// Highway cameras config, burned-in timestamp reader, road-condition classifier (#255 integration),
// offline panel build, and mutation controls. Runs cleanly in Node with no data/ required.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';

process.on('uncaughtException', e => { console.error(e.name + ': ' + e.message); process.exit(1); });

const camSource = readFileSync('web/src/highway-cameras.ts', 'utf8');
const clfSource = readFileSync('web/src/highway-camera-classifier.ts', 'utf8');
const panelSource = readFileSync('web/src/highway-cameras-panel.ts', 'utf8');

async function loadModules(overrides = {}) {
  const plugins = [];
  if (Object.keys(overrides).length) {
    plugins.push({
      name: 'highway-cameras-mutant',
      setup(b) {
        for (const [name, contents] of Object.entries(overrides)) {
          b.onLoad({ filter: new RegExp(`[/\\\\]${name.replace('.', '\\.')}$`) }, () => ({ contents, loader: 'ts' }));
        }
      },
    });
  }
  const entry = `
    export * from './highway-cameras';
    export * from './highway-camera-classifier';
    export * from './highway-cameras-panel';
    export { AREA_BOXES, latLonToUtm20 } from './start-here';
    export { resolveRoadCondition, weatherInputFromFallback } from './road-conditions';
    export { LIVE_WEATHER_CACHE_KEY, LIVE_WEATHER_TTL_MS, liveWeatherCacheKey } from './live-weather';
  `;
  const r = await build({
    stdin: { contents: entry, resolveDir: process.cwd() + '/web/src', loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins,
  });
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}

/** Paint a fixed-font burned-in timestamp (`YYYY-MM-DD HH:MM:SS AST/ADT`) into a synthetic 320x265 RGBA frame's top black bar. */
function paintHeaderTimestamp(rgba, width, glyphs, { year, month, day, hour, minute, second, tz = 'AST' }) {
  const putWhite = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= 24) return;
    const i = (y * width + x) * 4;
    rgba[i] = 240; rgba[i + 1] = 240; rgba[i + 2] = 240; rgba[i + 3] = 255;
  };
  const y0 = 6;
  const digitXs = [119, 126, 133, 140, 150, 157, 167, 174, 184, 191, 201, 208, 218, 225];
  const pad2 = n => String(n).padStart(2, '0');
  const digits = `${year}${pad2(month)}${pad2(day)}${pad2(hour)}${pad2(minute)}${pad2(second)}`;
  const drawGlyph = (ch, xLeft) => {
    const rows = glyphs[ch];
    for (let ry = 0; ry < rows.length; ry++) {
      for (let rx = 0; rx < 6; rx++) {
        if ((rows[ry] >> (5 - rx)) & 1) putWhite(xLeft + rx, y0 + ry);
      }
    }
  };
  for (let idx = 0; idx < 14; idx++) drawGlyph(digits[idx], digitXs[idx]);
  // Two colons at x=199 and x=216 (dc = 17 px), matching real 511 Mabou header.
  for (const cx of [199, 216]) {
    putWhite(cx, y0 + 2);
    putWhite(cx, y0 + 6);
  }
  // Hyphens at x=147..149 and x=164..166.
  for (const hx of [147, 148, 164, 165]) putWhite(hx, y0 + 4);
  // TZ second letter ('S' or 'D') at x=243.
  drawGlyph(tz === 'ADT' ? 'D' : 'S', 243);
}

/** Synthesize a deterministic 320x265 RGBA scene matching the Mabou Hwy 19 S layout. */
function synthMabouFrame(glyphs, {
  width = 320,
  height = 265,
  barColor = [8, 8, 8],
  skyColor = [150, 185, 235],
  hillColor = [70, 82, 74],
  roadColor = [80, 82, 85],
  vergeColor = [85, 130, 62],
  mottleAmp = 0,
  timestamp = { year: 2026, month: 11, day: 29, hour: 12, minute: 0, second: 0, tz: 'AST' },
} = {}) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const put = (x, y, r, g, b) => {
    const i = (y * width + x) * 4;
    rgba[i] = Math.max(0, Math.min(255, Math.round(r)));
    rgba[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    rgba[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
    rgba[i + 3] = 255;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (y < 24 || y >= 240) {
        put(x, y, barColor[0], barColor[1], barColor[2]);
        continue;
      }
      if (y < 108) {
        const m = mottleAmp ? (((Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0) ? mottleAmp : -mottleAmp) : 0;
        put(x, y, skyColor[0] + m, skyColor[1] + m, skyColor[2] + m);
      } else if (y < 136) {
        put(x, y, hillColor[0], hillColor[1], hillColor[2]);
      } else {
        const cx = 92 + (y - 130) * 1.238;
        const hw = 5 + (y - 130) * 0.16;
        if (x >= cx - hw && x <= cx + hw) {
          put(x, y, roadColor[0], roadColor[1], roadColor[2]);
        } else {
          put(x, y, vergeColor[0], vergeColor[1], vergeColor[2]);
        }
      }
    }
  }
  if (timestamp && glyphs) paintHeaderTimestamp(rgba, width, glyphs, timestamp);
  return rgba;
}

/** Lightweight DOM stand-in for testing mountHighwayCamerasPanel offline/online/area/CORS/teardown lifecycle in Node. */
function installFakeDom(options = {}) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;
  const prevLoc = globalThis.location;
  const prevStorage = globalThis.localStorage;
  const prevImg = globalThis.Image;
  const prevRic = globalThis.requestIdleCallback;
  const store = new Map();
  const winListeners = new Map();
  const idleQueue = [];
  const createdImages = [];
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.parentElement = null;
      this.attrs = new Map();
      this.dataset = {};
      this.style = {};
      this.listeners = new Map();
      this.id = '';
      this.className = '';
      this.hidden = false;
      this.open = false;
      this._src = '';
      this.crossOrigin = null;
      this.complete = true;
      this.naturalWidth = 320;
      this.naturalHeight = 265;
      this.textContent = '';
      this._innerHTML = '';
      this.onload = null;
      this.onerror = null;
    }
    set innerHTML(v) {
      this._innerHTML = String(v);
      if (this._innerHTML.includes('id="hcRoadBadge"') && !this._badge) {
        this._badge = new FakeEl('span');
        this._badge.id = 'hcRoadBadge';
        this.children.push(this._badge);
      }
    }
    get innerHTML() { return this._innerHTML; }
    set src(v) { this._src = String(v); this.attrs.set('src', this._src); }
    get src() { return this._src; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'crossorigin') this.crossOrigin = String(v); }
    removeAttribute(k) { this.attrs.delete(k); if (k === 'crossorigin') this.crossOrigin = null; }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    getContext() {
      return {
        drawImage: img => { this._drawn = img; },
        getImageData: () => {
          const pixels = options.pixelsForImg?.(this._drawn);
          if (!pixels) throw new Error('Tainted canvas');
          return { data: pixels };
        },
      };
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type) {
      for (const fn of this.listeners.get(type) ?? []) fn({ target: this });
      const prop = this['on' + type];
      if (typeof prop === 'function') prop({ target: this });
    }
    appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
    append(...nodes) { for (const n of nodes) this.appendChild(n); }
    before(node) {
      if (!this.parentElement) return;
      const arr = this.parentElement.children;
      const idx = arr.indexOf(this);
      node.parentElement = this.parentElement;
      if (idx >= 0) arr.splice(idx, 0, node);
      else arr.push(node);
    }
    remove() {
      if (!this.parentElement) return;
      const arr = this.parentElement.children;
      const idx = arr.indexOf(this);
      if (idx >= 0) arr.splice(idx, 1);
      this.parentElement = null;
    }
    querySelectorAll(sel) {
      const out = [];
      const match = el => {
        if (sel.startsWith('#')) return el.id === sel.slice(1);
        if (sel.startsWith('.')) return el.className.split(/\s+/).includes(sel.slice(1));
        return el.tagName === sel.toUpperCase();
      };
      const walk = el => {
        for (const c of el.children) {
          if (match(c)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  }
  const head = new FakeEl('head');
  const body = new FakeEl('body');
  globalThis.document = {
    head,
    body,
    createElement: tag => new FakeEl(tag),
    getElementById: id => head.querySelector('#' + id) ?? body.querySelector('#' + id),
  };
  const navObj = { onLine: true };
  Object.defineProperty(globalThis, 'navigator', { value: navObj, configurable: true });
  globalThis.window = {
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch(type, event = {}) {
      const ev = { type, ...event };
      for (const fn of [...(winListeners.get(type) ?? [])]) fn(ev);
      return ev;
    },
  };
  globalThis.Image = class FakeImage extends FakeEl {
    constructor() { super('img'); createdImages.push(this); }
  };
  globalThis.requestIdleCallback = fn => { idleQueue.push(fn); return idleQueue.length; };
  globalThis.location = new URL(options.href ?? 'https://mmm.fakkeldy.ca/');
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); },
  };
  return {
    store,
    navigator: navObj,
    window: globalThis.window,
    idleQueue,
    createdImages,
    restore() {
      globalThis.document = prevDoc;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
      if (prevNav === undefined) delete globalThis.navigator;
      else Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
      if (prevLoc === undefined) delete globalThis.location;
      else globalThis.location = prevLoc;
      if (prevStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevStorage;
      if (prevImg === undefined) delete globalThis.Image;
      else globalThis.Image = prevImg;
      if (prevRic === undefined) delete globalThis.requestIdleCallback;
      else globalThis.requestIdleCallback = prevRic;
    },
  };
}

async function verifyAll(mod, overrides = {}) {
  // 1. Camera config: positions inside playable area boxes, directions, URLs, terms, stills, localhost brand preservation.
  assert.equal(mod.HIGHWAY_CAMERAS.length, 2);
  const ids = new Set(mod.HIGHWAY_CAMERAS.map(c => c.id));
  const siteIds = new Set(mod.HIGHWAY_CAMERAS.map(c => c.siteId));
  assert.equal(ids.size, 2);
  assert.equal(siteIds.size, 2);
  assert.ok(ids.has('mabou-hwy19') && ids.has('canso-causeway'));
  assert.match(mod.HIGHWAY_CAMERA_ATTRIBUTION, /Province of Nova Scotia.*511 Nova Scotia/);
  assert.match(mod.HIGHWAY_CAMERA_DISCLAIMER, /30–40 min/);
  assert.ok(mod.HIGHWAY_CAMERA_TERMS_URL.startsWith('https://511.novascotia.ca/'));

  for (const cam of mod.HIGHWAY_CAMERAS) {
    const box = mod.AREA_BOXES.find(a => a.id === cam.area)?.box;
    const projected = mod.latLonToUtm20(cam.lat, cam.lon);
    const report = mod.validateCameraConfig(cam, box, projected);
    assert.ok(report.ok, `${cam.id} config invalid: ${report.reasons.join('; ')}`);
    const stillFile = cam.stillPath.replace(/^\/about\/img\//, 'assets/about/');
    assert.ok(existsSync(stillFile) && statSync(stillFile).size > 20_000, `matched still exists: ${stillFile}`);
    const winterStillFile = cam.winterStillPath.replace(/^\/about\/img\//, 'assets/about/');
    assert.ok(existsSync(winterStillFile) && statSync(winterStillFile).size > 20_000, `matched winter still exists: ${winterStillFile}`);
    const justProdUrl = mod.cameraLiveUrl(cam, { brand: 'just' }, { pathMode: true });
    assert.ok(justProdUrl.startsWith(`/${cam.area}?cam=`) && justProdUrl.includes('weather=live'), justProdUrl);
    const justLocalUrl = mod.cameraLiveUrl(cam, { brand: 'just' }, { pathMode: false });
    assert.ok(justLocalUrl.includes('site=just') && justLocalUrl.includes(`area=${cam.area}`) && justLocalUrl.includes('weather=live'), `localhost just preserves site=just: ${justLocalUrl}`);
    const mailUrl = mod.cameraLiveUrl(cam, { brand: 'mail' }, { pathMode: false });
    assert.ok(mailUrl.startsWith(`/?area=${cam.area}&cam=`) && !mailUrl.includes('site=just'), mailUrl);
    const fixedUrl = mod.cameraLiveUrl(cam, { brand: 'mail' }, { pathMode: false, liveWeather: false, extra: new URLSearchParams({ hour: '12' }) });
    assert.ok(!fixedUrl.includes('weather=live') && fixedUrl.includes('hour=12'), fixedUrl);
  }
  assert.equal(mod.camerasForArea('cansocauseway')[0].id, 'canso-causeway');
  assert.equal(mod.camerasForArea('mabou')[0].id, 'mabou-hwy19');

  // 2. Burned-in header timestamp parser (AST & ADT exact epoch ms, unreadable header -> null).
  const astFrame = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: { year: 2026, month: 11, day: 29, hour: 9, minute: 38, second: 0, tz: 'AST' },
  });
  const parsedAst = mod.extractCameraCaptureTime(astFrame, 320, 265);
  assert.ok(parsedAst, 'AST burned-in timestamp parsed');
  assert.equal(parsedAst.observedAt, Date.UTC(2026, 10, 29, 13, 38, 0));
  assert.equal(parsedAst.clockLabel, '09:38 AST');

  const adtFrame = synthMabouFrame(mod.HEADER_GLYPHS, {
    timestamp: { year: 2026, month: 6, day: 15, hour: 8, minute: 15, second: 0, tz: 'ADT' },
  });
  const parsedAdt = mod.extractCameraCaptureTime(adtFrame, 320, 265);
  assert.ok(parsedAdt, 'ADT burned-in timestamp parsed');
  assert.equal(parsedAdt.observedAt, Date.UTC(2026, 5, 15, 11, 15, 0));
  assert.equal(parsedAdt.clockLabel, '08:15 ADT');

  // Frame with no timestamp in header -> captureTime null and roadInput null (unknown age never enters #255 weather).
  const noTimeSnow = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: null,
  });
  const noTimeRes = mod.classifyMabouCameraPixels(noTimeSnow, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  assert.equal(noTimeRes.state, 'snow');
  assert.equal(noTimeRes.captureTime, null);
  assert.equal(noTimeRes.roadInput, null, 'frame with unknown capture time must not emit CameraRoadInput');

  // Incomplete timestamp regression: erasing the '0' in '10:00 AST' must NEVER parse as '11:00 AST' and override dry weather.
  const tenAmSnow = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: { year: 2026, month: 11, day: 29, hour: 10, minute: 0, second: 0, tz: 'AST' },
  });
  const erasedZero = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y < 15; y++) {
    for (let x = 191; x < 197; x++) {
      const i = (y * 320 + x) * 4;
      erasedZero[i] = 8; erasedZero[i + 1] = 8; erasedZero[i + 2] = 8;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(erasedZero, 320, 265), null, 'erased digit must be rejected, never parsed as 1');
  // Mid-gray (100) blank slot sits inside [75, 145] hysteresis band and must still be rejected by IoU/ink/recall guards.
  const grayBlankZero = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y < 15; y++) {
    for (let x = 191; x < 197; x++) {
      const i = (y * 320 + x) * 4;
      grayBlankZero[i] = 100; grayBlankZero[i + 1] = 100; grayBlankZero[i + 2] = 100;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(grayBlankZero, 320, 265), null, 'mid-gray blank slot must be rejected by IoU/ink/recall');
  const erasedRes = mod.classifyMabouCameraPixels(erasedZero, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  assert.equal(erasedRes.roadInput, null);
  const dryAt1110 = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    erasedRes.roadInput,
    Date.UTC(2026, 10, 29, 15, 10, 0),
  );
  assert.equal(dryAt1110.source, 'weather');
  assert.equal(dryAt1110.baseCondition, 'dry');

  // Partially erased hour '0' (cols 193-196) must NEVER shift-match '1' as '11:00 AST'.
  const partialZero = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y < 15; y++) {
    for (let x = 193; x <= 196; x++) {
      const i = (y * 320 + x) * 4;
      partialZero[i] = 8; partialZero[i + 1] = 8; partialZero[i + 2] = 8;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(partialZero, 320, 265), null, 'partially erased 0 (cols 193-196) must not shift-match 1');
  // Mid-gray (100) damage on cols 200-202 rows 6-11 sits inside [75, 145] hysteresis band and must still be rejected by strict 0.80 IoU / 0.82 recall.
  const grayDamagedMin = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y <= 11; y++) {
    for (let x = 200; x <= 202; x++) {
      const i = (y * 320 + x) * 4;
      grayDamagedMin[i] = 100; grayDamagedMin[i + 1] = 100; grayDamagedMin[i + 2] = 100;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(grayDamagedMin, 320, 265), null, 'mid-gray partially damaged digit must be rejected by IoU/recall');
  const partialRes = mod.classifyMabouCameraPixels(partialZero, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  assert.equal(partialRes.roadInput, null);
  const dryAt1110Partial = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    partialRes.roadInput,
    Date.UTC(2026, 10, 29, 15, 10, 0),
  );
  assert.equal(dryAt1110Partial.source, 'weather');
  assert.equal(dryAt1110Partial.baseCondition, 'dry');

  // Round 4 regression A: erasing cols 200-202 in rows 6-11 of '10:00 AST' must NEVER misread as '10:30 AST' and pass freshness at 11:10 AST.
  const damagedMinuteZero = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y <= 11; y++) {
    for (let x = 200; x <= 202; x++) {
      const i = (y * 320 + x) * 4;
      damagedMinuteZero[i] = 8; damagedMinuteZero[i + 1] = 8; damagedMinuteZero[i + 2] = 8;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(damagedMinuteZero, 320, 265), null, 'damaged minute 0 (cols 200-202, rows 6-11) must be rejected, never read as 10:30 AST');
  const damagedMinRes = mod.classifyMabouCameraPixels(damagedMinuteZero, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  assert.equal(damagedMinRes.roadInput, null);
  const dryAt1110DamagedMin = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    damagedMinRes.roadInput,
    Date.UTC(2026, 10, 29, 15, 10, 0),
  );
  assert.equal(dryAt1110DamagedMin.source, 'weather');
  assert.equal(dryAt1110DamagedMin.baseCondition, 'dry');

  // Round 4 regression B: clean '2026-02-28 22:04 AST' stays fresh at 22:48 AST (44 min old); erasing cols 207-211 rows 6-11 must return null, NEVER '22:01 AST'.
  const lateFebSnow = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: { year: 2026, month: 2, day: 28, hour: 22, minute: 4, second: 0, tz: 'AST' },
  });
  const parsed2204 = mod.extractCameraCaptureTime(lateFebSnow, 320, 265);
  assert.ok(parsed2204 && parsed2204.clockLabel === '22:04 AST', JSON.stringify(parsed2204));
  const clean2204Res = mod.classifyMabouCameraPixels(lateFebSnow, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  const freshAt2248 = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    clean2204Res.roadInput,
    Date.UTC(2026, 2, 1, 2, 48, 0),
  );
  assert.equal(freshAt2248.source, 'weather+camera', '44-min-old 22:04 AST frame stays fresh at 22:48 AST');
  assert.equal(freshAt2248.baseCondition, 'snow');
  const damagedFour = new Uint8ClampedArray(lateFebSnow);
  for (let y = 6; y <= 11; y++) {
    for (let x = 207; x <= 211; x++) {
      const i = (y * 320 + x) * 4;
      damagedFour[i] = 8; damagedFour[i + 1] = 8; damagedFour[i + 2] = 8;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(damagedFour, 320, 265), null, 'damaged 4 (cols 207-211, rows 6-11) must be rejected, never misread as 22:01 AST');

  // Round 5 regression A: painting col 209 rows 7-12 white on '2026-02-28 10:33 AST' must NEVER pass as '10:38 AST' and make a 47-min frame appear 42 min old at 11:20 AST.
  const ten33Snow = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: { year: 2026, month: 2, day: 28, hour: 10, minute: 33, second: 0, tz: 'AST' },
  });
  const clean1033 = mod.classifyMabouCameraPixels(ten33Snow, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  const dryAt1120Clean = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    clean1033.roadInput,
    Date.UTC(2026, 1, 28, 15, 20, 0),
  );
  assert.equal(dryAt1120Clean.source, 'weather', '47-min-old 10:33 AST frame is stale at 11:20 AST');
  const paintedThreeToEight = new Uint8ClampedArray(ten33Snow);
  for (let y = 7; y <= 12; y++) {
    const i = (y * 320 + 209) * 4;
    paintedThreeToEight[i] = 240; paintedThreeToEight[i + 1] = 240; paintedThreeToEight[i + 2] = 240;
  }
  assert.equal(mod.extractCameraCaptureTime(paintedThreeToEight, 320, 265), null, 'damaged 3 (col 209 rows 7-12 painted) must be rejected, never read as 10:38 AST');
  const paintedRes = mod.classifyMabouCameraPixels(paintedThreeToEight, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  const dryAt1120Damaged = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    paintedRes.roadInput,
    Date.UTC(2026, 1, 28, 15, 20, 0),
  );
  assert.equal(dryAt1120Damaged.source, 'weather');
  assert.equal(dryAt1120Damaged.baseCondition, 'dry');

  // Round 6 regression: setting col 209 rows 8-14 to mid-gray RGB(111,111,111) lets both '3' and '8' fit with 0 hard contradictions;
  // unique zero-contradiction check MUST reject the ambiguous slot so 47-min-old 10:33 AST never passes as 42-min-old 10:38 AST.
  const grayStripeThree = new Uint8ClampedArray(ten33Snow);
  for (let y = 8; y <= 14; y++) {
    const i = (y * 320 + 209) * 4;
    grayStripeThree[i] = 111; grayStripeThree[i + 1] = 111; grayStripeThree[i + 2] = 111;
  }
  assert.equal(mod.extractCameraCaptureTime(grayStripeThree, 320, 265), null, 'mid-gray stripe (col 209 rows 8-14 = 111) must be rejected when multiple digits fit high-contrast pixels');
  const grayStripeRes = mod.classifyMabouCameraPixels(grayStripeThree, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  const dryAt1120GrayStripe = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    grayStripeRes.roadInput,
    Date.UTC(2026, 1, 28, 15, 20, 0),
  );
  assert.equal(dryAt1120GrayStripe.source, 'weather');
  assert.equal(dryAt1120GrayStripe.baseCondition, 'dry');

  // Round 5 regression B: erasing cols 208-209 rows 8-12 on '2026-02-28 10:08 AST' must return null, NEVER misread as '10:03 AST'.
  const ten08Snow = synthMabouFrame(mod.HEADER_GLYPHS, {
    skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222],
    timestamp: { year: 2026, month: 2, day: 28, hour: 10, minute: 8, second: 0, tz: 'AST' },
  });
  const clean1008 = mod.classifyMabouCameraPixels(ten08Snow, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  const freshAt1049Clean = mod.resolveRoadCondition(
    mod.weatherInputFromFallback('clear', 'steady', false, 11),
    clean1008.roadInput,
    Date.UTC(2026, 1, 28, 14, 49, 0),
  );
  assert.equal(freshAt1049Clean.source, 'weather+camera', '41-min-old 10:08 AST frame is fresh at 10:49 AST');
  const erasedEightToThree = new Uint8ClampedArray(ten08Snow);
  for (let y = 8; y <= 12; y++) {
    for (let x = 208; x <= 209; x++) {
      const i = (y * 320 + x) * 4;
      erasedEightToThree[i] = 8; erasedEightToThree[i + 1] = 8; erasedEightToThree[i + 2] = 8;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(erasedEightToThree, 320, 265), null, 'damaged 8 (cols 208-209 rows 8-12 erased) must be rejected, never read as 10:03 AST');

  // Ambiguous glyph (halfway between '0' and '8': middle pixel lit) and solid-white corrupted glyph must be rejected.
  const ambiguousZeroEight = new Uint8ClampedArray(tenAmSnow);
  for (const [rx, ry] of [[2, 4], [3, 4], [4, 4]]) {
    const i = ((6 + ry) * 320 + (191 + rx)) * 4;
    ambiguousZeroEight[i] = 240; ambiguousZeroEight[i + 1] = 240; ambiguousZeroEight[i + 2] = 240;
  }
  assert.equal(mod.extractCameraCaptureTime(ambiguousZeroEight, 320, 265), null, 'ambiguous 0/8 glyph must be rejected');

  const solidWhiteDigit = new Uint8ClampedArray(tenAmSnow);
  for (let y = 6; y < 15; y++) {
    for (let x = 191; x < 197; x++) {
      const i = (y * 320 + x) * 4;
      solidWhiteDigit[i] = 240; solidWhiteDigit[i + 1] = 240; solidWhiteDigit[i + 2] = 240;
    }
  }
  assert.equal(mod.extractCameraCaptureTime(solidWhiteDigit, 320, 265), null, 'solid-white corrupted glyph must be rejected');

  // 3. Classifier + real #255 resolveRoadCondition merge (fresh vs stale 60-min frame, offline, night, poor visibility, NaN precip).
  const offlineRes = mod.classifyMabouCameraPixels(synthMabouFrame(mod.HEADER_GLYPHS, { barColor: [180, 180, 180], timestamp: null }), 320, 265);
  assert.equal(offlineRes.state, 'offline');
  assert.equal(offlineRes.roadInput, null);

  const nightRes = mod.classifyMabouCameraPixels(
    synthMabouFrame(mod.HEADER_GLYPHS, { skyColor: [18, 18, 18], hillColor: [16, 16, 16], roadColor: [25, 25, 25], vergeColor: [14, 14, 14] }),
    320, 265,
  );
  assert.equal(nightRes.state, 'night');
  assert.equal(nightRes.roadInput, null);

  const fogRes = mod.classifyMabouCameraPixels(
    synthMabouFrame(mod.HEADER_GLYPHS, { skyColor: [185, 188, 192], hillColor: [184, 187, 191], roadColor: [170, 173, 178], vergeColor: [182, 185, 190] }),
    320, 265,
  );
  assert.equal(fogRes.state, 'poor-visibility');
  assert.equal(fogRes.roadInput?.road, 'poor-visibility');
  assert.equal(fogRes.roadInput?.visibility, 'poor');

  const lensDropRes = mod.classifyMabouCameraPixels(
    synthMabouFrame(mod.HEADER_GLYPHS, { skyColor: [160, 164, 170], hillColor: [148, 152, 158], roadColor: [100, 102, 105], vergeColor: [90, 100, 82], mottleAmp: 22 }),
    320, 265,
  );
  assert.equal(lensDropRes.state, 'poor-visibility');

  const bareRes = mod.classifyMabouCameraPixels(
    synthMabouFrame(mod.HEADER_GLYPHS, { skyColor: [110, 175, 245], hillColor: [65, 85, 62], roadColor: [88, 86, 84], vergeColor: [80, 138, 55] }),
    320, 265,
    { weather: { temperatureC: 14, rainMm: 0, snowfallCm: 0 } },
  );
  assert.equal(bareRes.state, 'bare');
  assert.equal(bareRes.mode, 'fused');

  const wetRes = mod.classifyMabouCameraPixels(
    synthMabouFrame(mod.HEADER_GLYPHS, { skyColor: [175, 178, 182], hillColor: [75, 82, 76], roadColor: [74, 76, 80], vergeColor: [75, 96, 62] }),
    320, 265,
    { weather: { temperatureC: 5, rainMm: 8, snowfallCm: 0 } },
  );
  assert.equal(wetRes.state, 'wet');

  // Non-finite precipitation must fall back cleanly to visual-only and never produce NaN confidence.
  const nanPrecipRes = mod.classifyMabouCameraPixels(astFrame, 320, 265, { weather: { temperatureC: -5, rainMm: Number.NaN, snowfallCm: 0 } });
  assert.equal(nanPrecipRes.mode, 'visual');
  assert.ok(Number.isFinite(nanPrecipRes.confidence) && nanPrecipRes.confidence > 0 && nanPrecipRes.confidence <= 1);

  const snowRes = mod.classifyMabouCameraPixels(astFrame, 320, 265, { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } });
  assert.equal(snowRes.state, 'snow');
  assert.equal(snowRes.roadInput?.observedAt, parsedAst.observedAt);

  // Exercise #255's real resolveRoadCondition merge: fresh (10 min later) overrides dry weather; stale (60 min later) is ignored!
  const dryWeather = mod.weatherInputFromFallback('clear', 'steady', false, 11);
  const freshMerge = mod.resolveRoadCondition(dryWeather, snowRes.roadInput, parsedAst.observedAt + 10 * 60_000);
  assert.equal(freshMerge.source, 'weather+camera');
  assert.equal(freshMerge.baseCondition, 'snow');
  const staleMerge = mod.resolveRoadCondition(dryWeather, snowRes.roadInput, parsedAst.observedAt + 60 * 60_000);
  assert.equal(staleMerge.source, 'weather', '60-min-old burned-in camera timestamp must be rejected by #255 resolveRoadCondition');
  assert.equal(staleMerge.baseCondition, 'dry');

  // 4. Shared weather cache TTL matches #255's 15-minute LIVE_WEATHER_TTL_MS and isolates per-area caches.
  const ttlDom = installFakeDom();
  try {
    const t0 = Date.UTC(2026, 10, 29, 14, 0, 0);
    localStorage.setItem(mod.LIVE_WEATHER_CACHE_KEY, JSON.stringify({
      source: 'open-meteo', fetchedAt: t0, observedAt: '2026-11-29T10:00', weatherCode: 71, mood: 'snow', rain: 'steady',
      snowfallIntensity: 'steady', precipAmount: 0.6, temperatureC: -4, windKmh: 20, windDirDeg: 300, cloudCover: 90,
      precipitationMm: 1, rainMm: 0, snowfallCm: 2, snowDepthCm: 10, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
    }));
    assert.ok(mod.readSharedLiveWeatherContext(t0 + 10 * 60_000), '10-min weather cache accepted');
    assert.equal(mod.readSharedLiveWeatherContext(t0 + 20 * 60_000), null, '20-min weather cache rejected (>15 min TTL)');
    assert.equal(mod.readSharedLiveWeatherContext(t0 + 10 * 60_000, 'cansocauseway'), null, 'Canso Causeway does not read Mabou weather cache');
    localStorage.setItem(mod.liveWeatherCacheKey('cansocauseway'), JSON.stringify({
      source: 'open-meteo', fetchedAt: t0, observedAt: '2026-11-29T10:00', weatherCode: 61, mood: 'rain', rain: 'steady',
      snowfallIntensity: 'none', precipAmount: 0.65, temperatureC: 7, windKmh: 15, windDirDeg: 200, cloudCover: 95,
      precipitationMm: 1.2, rainMm: 1.2, snowfallCm: 0, snowDepthCm: 0, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
    }));
    const causewayCtx = mod.readSharedLiveWeatherContext(t0 + 10 * 60_000, 'cansocauseway');
    assert.equal(causewayCtx?.temperatureC, 7, 'Canso Causeway reads its own cached temperature');
    const mabouCtx = mod.readSharedLiveWeatherContext(t0 + 10 * 60_000, 'mabou');
    assert.equal(mabouCtx?.temperatureC, -4, 'Mabou keeps its own cached temperature');
  } finally {
    ttlDom.restore();
  }

  // 5. Panel lifecycle: offline fallback, area scoping, CORS display-only retry clear, offline clear, disclosure-close & Start teardown, shared preview weather.
  const dom = installFakeDom({
    href: 'http://localhost:5173/mabou?site=just',
    pixelsForImg: img => (img?.crossOrigin === 'anonymous' ? astFrame : null),
  });
  try {
    // 5a. Offline panel starts collapsed, zero fetches, shows offline fallback + /offline/cameras/ stills.
    const card = document.createElement('div');
    const footer = document.createElement('p');
    footer.className = 'titleFooter';
    card.appendChild(footer);
    const offlineEvents = [];
    const handle = mod.mountHighwayCamerasPanel({
      card,
      areaId: 'mabou',
      site: { brand: 'just' },
      offline: true,
      autoClassify: false,
      getPreviewWeatherParams: () => new URLSearchParams({ playerDate: '2026-11-29', playerTime: '10:00', weather: 'snow', rain: 'steady', season: 'date' }),
      onRoadCondition: input => { offlineEvents.push(input); },
    });
    assert.equal(handle.element.open, false);
    assert.equal(handle.element.querySelectorAll('iframe').length, 0);
    const stills = handle.element.querySelectorAll('img').filter(i => !i.className.includes('hcLiveImg'));
    assert.ok(stills.every(s => s.src.startsWith('/offline/cameras/')), 'in-game panel uses offline-cached stills');
    assert.equal(stills[0].src, '/offline/cameras/cam-mabou.jpg', 'Mabou starts on autumn still without snow reading');
    handle.setAreaSnowOnGround('mabou', true);
    assert.equal(stills[0].src, '/offline/cameras/cam-mabou-winter.jpg', 'Mabou switches to winter still when snow is on the ground');
    assert.equal(stills[1].src, '/offline/cameras/cam-cansocauseway.jpg', 'Canso Causeway stays on autumn still');
    handle.setAreaSnowOnGround('mabou', false);
    assert.equal(stills[0].src, '/offline/cameras/cam-mabou.jpg', 'Mabou returns to autumn still when ground is bare');
    const liveImgs = handle.element.querySelectorAll('.hcLiveImg');
    assert.ok(liveImgs.every(i => i.src === ''));

    handle.element.open = true;
    handle.element.dispatch('toggle');
    assert.ok(liveImgs.every(i => i.hidden === true && i.src === ''));
    const fallbacks = handle.element.querySelectorAll('.hcFallback').filter(f => f.innerHTML.includes('511'));
    assert.equal(fallbacks.length, 2);
    assert.ok(fallbacks.every(f => f.hidden === false));
    assert.deepEqual(offlineEvents, [null], 'offline load emits null clear');

    // Full view preserves localhost site=just with weather=live; embedded preview shares parent weather (no weather=live).
    assert.ok(handle.element.innerHTML.includes('site=just') || handle.element.querySelectorAll('span').some(s => s.innerHTML.includes('site=just') && s.innerHTML.includes('weather=live')), 'localhost Full view preserves site=just & weather=live');
    const liveBtn = handle.element.querySelectorAll('.hcBtn').find(b => b.dataset.action === 'live-3d');
    liveBtn.dispatch('click');
    const iframe = handle.element.querySelectorAll('iframe')[0];
    assert.ok(iframe, 'Live 3D button mounts iframe');
    assert.ok(iframe.src.includes('site=just') && iframe.src.includes('playerDate=2026-11-29') && !iframe.src.includes('weather=live'), `embedded preview mirrors parent weather & site=just: ${iframe.src}`);

    // Closing disclosure tears down embedded iframe.
    handle.element.open = false;
    handle.element.dispatch('toggle');
    assert.equal(handle.element.querySelectorAll('iframe').length, 0, 'closing disclosure tears down preview iframe');

    // Re-open, mount iframe, Start teardown removes it.
    liveBtn.dispatch('click');
    assert.equal(handle.element.querySelectorAll('iframe').length, 1);
    handle.teardownLiveViews();
    assert.equal(handle.element.querySelectorAll('iframe').length, 0);

    // 5b. Non-Mabou area (Canso Causeway): displays Mabou card, NEVER emits Mabou road condition to gameplay callback!
    const causewayCard = document.createElement('div');
    let causewayCallbacks = 0;
    const hCause = mod.mountHighwayCamerasPanel({
      card: causewayCard,
      areaId: 'cansocauseway',
      site: { brand: 'just' },
      offline: false,
      autoClassify: false,
      onRoadCondition: () => { causewayCallbacks++; },
    });
    hCause.element.open = true;
    hCause.element.dispatch('toggle');
    const mabouImgOnCauseway = hCause.element.querySelectorAll('.hcLiveImg')[1];
    mabouImgOnCauseway.dispatch('load');
    assert.equal(causewayCallbacks, 0, 'Canso Causeway panel must never forward Mabou reading to active area');

    // 5c. Mabou load -> verified reading -> display-only CORS retry load clears prior reading & badge!
    const mabouCard = document.createElement('div');
    const mabouEvents = [];
    const hMabou = mod.mountHighwayCamerasPanel({
      card: mabouCard,
      areaId: 'mabou',
      site: { brand: 'mail' },
      offline: false,
      autoClassify: false,
      onRoadCondition: input => { mabouEvents.push(input); },
    });
    hMabou.element.open = true;
    hMabou.element.dispatch('toggle');
    const mImg = hMabou.element.querySelectorAll('.hcLiveImg')[0];
    mImg.dispatch('load');
    assert.equal(mabouEvents.length, 1);
    assert.equal(mabouEvents[0]?.road, 'snow');
    assert.equal(mabouEvents[0]?.observedAt, parsedAst.observedAt);
    assert.ok(hMabou.lastClassification() !== null);

    // Simulate CORS error -> retry without crossorigin -> display-only load -> MUST clear prior reading!
    mImg.dispatch('error');
    assert.equal(mImg.crossOrigin, null);
    mImg.dispatch('load');
    assert.equal(mabouEvents.length, 2);
    assert.equal(mabouEvents[1], null, 'display-only CORS retry load must clear stale classification');
    assert.equal(hMabou.lastClassification(), null);

    // 5d. Hidden media rule: .hcMedia img[hidden] must explicitly set display:none so hidden stills never cover the Live 3D iframe.
    const styleEl = document.getElementById('highwayCamsStyle');
    assert.ok(styleEl && styleEl.textContent.includes('#highwayCams .hcMedia img[hidden]') && styleEl.textContent.includes('display:none'), 'panel CSS must hide [hidden] media elements');

    // 5e. Late idle probe after offline refresh MUST NOT restore a cleared reading.
    dom.idleQueue.length = 0;
    dom.createdImages.length = 0;
    dom.navigator.onLine = true;
    const raceCard = document.createElement('div');
    const raceEvents = [];
    const hRace = mod.mountHighwayCamerasPanel({
      card: raceCard,
      areaId: 'mabou',
      site: { brand: 'mail' },
      offline: false,
      autoClassify: true,
      onRoadCondition: input => { raceEvents.push(input); },
    });
    assert.equal(dom.idleQueue.length, 1, 'idle probe scheduled');
    dom.idleQueue[0]();
    const idleProbe = dom.createdImages[0];
    assert.ok(idleProbe, 'idle probe Image created');
    // Go offline and refresh -> emits null clear.
    dom.navigator.onLine = false;
    hRace.loadLiveCameras(true);
    assert.deepEqual(raceEvents, [null], 'offline refresh emits null clear');
    // Late idle response arrives (even if online again) -> MUST be ignored!
    idleProbe.onload?.();
    dom.navigator.onLine = true;
    idleProbe.onload?.();
    assert.deepEqual(raceEvents, [null], 'late idle probe must never restore reading after offline refresh');
    assert.equal(hRace.lastClassification(), null);

    // 5f. Late panel image onload after offline refresh OR window offline transition MUST be ignored.
    dom.navigator.onLine = true;
    hRace.loadLiveCameras(true);
    const raceImg = hRace.element.querySelectorAll('.hcLiveImg')[0];
    const pendingPanelOnload = raceImg.onload;
    assert.equal(typeof pendingPanelOnload, 'function');
    dom.navigator.onLine = false;
    dom.window.dispatch('offline');
    assert.equal(raceEvents.length, 2);
    assert.equal(raceEvents[1], null, 'window offline transition clears pending panel load');
    dom.navigator.onLine = true;
    pendingPanelOnload();
    assert.equal(raceEvents.length, 2, 'stale panel image onload after offline transition must be ignored');
    assert.equal(hRace.lastClassification(), null);

    // 5g. Going offline AFTER an accepted idle probe or panel load (nothing currently loading) MUST clear active reading & badge.
    dom.idleQueue.length = 0;
    dom.createdImages.length = 0;
    dom.navigator.onLine = true;
    const settledCard = document.createElement('div');
    const settledEvents = [];
    const hSettled = mod.mountHighwayCamerasPanel({
      card: settledCard,
      areaId: 'mabou',
      site: { brand: 'mail' },
      offline: false,
      autoClassify: true,
      onRoadCondition: input => { settledEvents.push(input); },
    });
    dom.idleQueue[0]();
    dom.createdImages[0].onload?.();
    assert.equal(settledEvents.length, 1);
    assert.equal(settledEvents[0]?.road, 'snow');
    assert.ok(hSettled.lastClassification() !== null);
    dom.navigator.onLine = false;
    dom.window.dispatch('offline');
    assert.equal(settledEvents.length, 2, 'going offline after accepted idle probe emits null clear');
    assert.equal(settledEvents[1], null);
    assert.equal(hSettled.lastClassification(), null);
    assert.equal(hSettled.element.querySelector('#hcRoadBadge')?.textContent, 'Offline');

    // Same after an accepted panel load (nothing pending):
    dom.navigator.onLine = true;
    hSettled.loadLiveCameras(true);
    hSettled.element.querySelectorAll('.hcLiveImg')[0].dispatch('load');
    assert.equal(settledEvents.length, 3);
    assert.equal(settledEvents[2]?.road, 'snow');
    dom.navigator.onLine = false;
    dom.window.dispatch('offline');
    assert.equal(settledEvents.length, 4, 'going offline after accepted panel load emits null clear');
    assert.equal(settledEvents[3], null);
    assert.equal(hSettled.lastClassification(), null);

    // 5h. Late stillImg load or error while Live 3D preview is mounted must NEVER unhide still or fallback; closing restores correct state.
    const previewBtn = hSettled.element.querySelectorAll('.hcBtn').find(b => b.dataset.action === 'live-3d');
    const stillImg = hSettled.element.querySelectorAll('img').find(i => !i.className.includes('hcLiveImg'));
    const stillFallback = stillImg.parentElement.querySelector('.hcFallback');
    previewBtn.dispatch('click');
    assert.equal(stillImg.hidden, true);
    assert.equal(stillFallback.hidden, true);
    stillImg.dispatch('load');
    assert.equal(stillImg.hidden, true, 'late still load must not unhide still over active iframe');
    assert.equal(stillFallback.hidden, true);
    stillImg.dispatch('error');
    assert.equal(stillImg.hidden, true);
    assert.equal(stillFallback.hidden, true, 'late still error must not unhide fallback over active iframe');
    // Closing preview restores fallback because stillImg failed!
    previewBtn.dispatch('click');
    assert.equal(stillImg.hidden, true, 'closing preview after still error keeps broken still hidden');
    assert.equal(stillFallback.hidden, false, 'closing preview after still error shows still fallback');
    // Subsequent still load recovers still image.
    stillImg.dispatch('load');
    assert.equal(stillImg.hidden, false);
    assert.equal(stillFallback.hidden, true);
  } finally {
    dom.restore();
  }

  // 6. Full camera classifier + panel areaId call path on a non-Mabou classifiable camera (Canso Causeway cache only).
  const synthMod = await loadModules({
    ...overrides,
    'highway-cameras.ts': (overrides['highway-cameras.ts'] ?? camSource).replace('supportsClassifier: false', 'supportsClassifier: true'),
  });
  const synthDom = installFakeDom({
    href: 'http://localhost:5173/cansocauseway?site=just',
    pixelsForImg: img => (img?.crossOrigin === 'anonymous' ? astFrame : null),
  });
  try {
    const nowMs = Date.now();
    // Populate ONLY cansocauseway's cache (leave Mabou's cache empty) to prove areaId flows through classifier & panel.
    localStorage.setItem(synthMod.liveWeatherCacheKey('cansocauseway'), JSON.stringify({
      source: 'open-meteo', fetchedAt: nowMs, observedAt: '2026-11-29T10:00', weatherCode: 73, mood: 'snow', rain: 'steady',
      snowfallIntensity: 'steady', precipAmount: 0.7, temperatureC: -6, windKmh: 20, windDirDeg: 300, cloudCover: 95,
      precipitationMm: 1.5, rainMm: 0, snowfallCm: 3.0, snowDepthCm: 12, snowDepthModel: 'gem_hrdps_continental', freezingRain: false, storm: false,
    }));
    const directImg = new Image();
    directImg.crossOrigin = 'anonymous';
    const directRes = synthMod.classifyCameraImageElement(directImg, { source: 'canso-causeway', areaId: 'cansocauseway' });
    assert.equal(directRes?.mode, 'fused', 'classifyCameraImageElement must pass options.areaId to readSharedLiveWeatherContext');

    // Panel open load for Canso Causeway must fuse with cansocauseway cache.
    const synthCard = document.createElement('div');
    let panelClass = null;
    const hSynth = synthMod.mountHighwayCamerasPanel({
      card: synthCard,
      areaId: 'cansocauseway',
      site: { brand: 'just' },
      offline: false,
      autoClassify: false,
      onRoadCondition: (_input, cls) => { panelClass = cls; },
    });
    hSynth.element.open = true;
    hSynth.element.dispatch('toggle');
    hSynth.element.querySelectorAll('.hcLiveImg')[0].dispatch('load');
    assert.equal(panelClass?.mode, 'fused', 'panel live load must pass cam.area to classifyCameraImageElement');

    // Idle autoClassify probe for Canso Causeway must also fuse with cansocauseway cache.
    synthDom.idleQueue.length = 0;
    synthDom.createdImages.length = 0;
    let probeClass = null;
    synthMod.mountHighwayCamerasPanel({
      card: document.createElement('div'),
      areaId: 'cansocauseway',
      site: { brand: 'just' },
      offline: false,
      autoClassify: true,
      onRoadCondition: (_input, cls) => { probeClass = cls; },
    });
    assert.equal(synthDom.idleQueue.length, 1);
    synthDom.idleQueue[0]();
    synthDom.createdImages[0].onload?.();
    assert.equal(probeClass?.mode, 'fused', 'panel idle probe must pass cam.area to classifyCameraImageElement');
  } finally {
    synthDom.restore();
  }

  // 7. Full-view Back control gating, history vs. fallback URL, safe-area CSS, and desktop Escape.
  const cansoCam = mod.HIGHWAY_CAMERAS.find(c => c.id === 'canso-causeway');
  const mabouCam = mod.HIGHWAY_CAMERAS.find(c => c.id === 'mabou-hwy19');
  const fullParams = new URLSearchParams(mod.cameraQuery(cansoCam));
  assert.equal(mod.cameraForQuery(fullParams)?.id, 'canso-causeway');
  assert.equal(mod.shouldShowCameraBack(fullParams, false)?.id, 'canso-causeway', 'standalone full view shows Back control');
  const recoveredParams = new URLSearchParams(fullParams);
  recoveredParams.set('q', 'low');
  recoveredParams.set('detailRecovery', 'device');
  assert.equal(mod.shouldShowCameraBack(recoveredParams, false)?.id, 'canso-causeway', 'phone detail recovery (q=low&detailRecovery=device) keeps Back control');
  assert.equal(mod.shouldShowCameraBack(fullParams, true), null, 'embedded iframe must stay free of Back control');
  assert.equal(mod.shouldShowCameraBack(new URLSearchParams(mod.cameraQuery(cansoCam, { low: true, still: true })), false), null, 'embedded preview flags (low/still) stay free of Back control');
  assert.equal(mod.shouldShowCameraBack(new URLSearchParams(mod.cameraQuery(cansoCam, { still: true })), false), null, 'still=1 stays free of Back control');
  assert.equal(mod.shouldShowCameraBack(new URLSearchParams('cam=624000,5103000,12,0,-10,50&camground=1&hud=0'), false), null, 'arbitrary tool cam= stays free of Back control');
  const hudOnParams = new URLSearchParams(fullParams); hudOnParams.set('hud', '1');
  assert.equal(mod.shouldShowCameraBack(hudOnParams, false), null, 'non-bare hud=1 does not mount camera Back control');
  const noGroundParams = new URLSearchParams(fullParams); noGroundParams.delete('camground');
  assert.equal(mod.shouldShowCameraBack(noGroundParams, false), null, 'missing camground=1 does not mount camera Back control');

  assert.equal(mod.canUseCameraHistoryBack(2, 'https://justdrive.fakkeldy.ca/mabou', 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1'), true);
  assert.equal(mod.canUseCameraHistoryBack(1, 'https://justdrive.fakkeldy.ca/mabou', 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1'), false, 'history length 1 cannot go back');
  assert.equal(mod.canUseCameraHistoryBack(3, '', 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1'), false, 'empty referrer uses fallback URL');
  assert.equal(mod.canUseCameraHistoryBack(3, 'https://example.com/', 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1'), false, 'cross-origin referrer must not call history.back()');
  assert.equal(mod.canUseCameraHistoryBack(3, 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1', 'https://justdrive.fakkeldy.ca/cansocauseway?cam=1'), false, 'same-URL reload referrer must not loop');
  const origCamUrl = `https://justdrive.fakkeldy.ca${mod.cameraLiveUrl(cansoCam, { brand: 'just' }, { pathMode: true })}`;
  assert.equal(mod.canUseCameraHistoryBack(2, origCamUrl, `${origCamUrl}&q=low&detailRecovery=device`), false, 'post-recovery camera referrer must use same-area fallback rather than leaving site');

  assert.equal(mod.cameraBackUrl({ brand: 'just' }, 'cansocauseway', new URLSearchParams()), '/cansocauseway');
  assert.equal(mod.cameraBackUrl({ brand: 'just' }, 'cansocauseway', new URLSearchParams('site=just')), '/cansocauseway?site=just');
  assert.equal(mod.cameraBackUrl({ brand: 'mail' }, 'cansocauseway', new URLSearchParams()), '/?area=cansocauseway');
  assert.equal(mod.cameraBackUrl({ brand: 'mail' }, 'mabou', new URLSearchParams()), '/');

  const backDom = installFakeDom({ href: 'https://justdrive.fakkeldy.ca/cansocauseway?cam=623585.5' });
  try {
    // Default fallback navigation uses location.replace() so browser Back does not bounce back into the camera view.
    const replacedUrls = [];
    globalThis.location.replace = url => { replacedUrls.push(url); };
    const defaultFallbackHandle = mod.mountHighwayCameraBackControl({
      camera: cansoCam,
      site: { brand: 'just' },
      areaId: cansoCam.area,
      params: fullParams,
      getHistoryLength: () => 1,
      getReferrer: () => '',
      getCurrentHref: () => 'https://justdrive.fakkeldy.ca/cansocauseway?cam=623585.5',
    });
    defaultFallbackHandle.button.dispatch('click');
    assert.deepEqual(replacedUrls, ['/cansocauseway'], 'default fallback must use location.replace()');
    defaultFallbackHandle.dispose();

    let historyCalls = 0;
    const navCalls = [];
    let fakeHistLen = 2;
    let fakeRef = 'https://justdrive.fakkeldy.ca/mabou';
    let nextTimerId = 1;
    const pendingTimers = new Map();
    const handle = mod.mountHighwayCameraBackControl({
      camera: cansoCam,
      site: { brand: 'just' },
      areaId: cansoCam.area,
      params: fullParams,
      historyBack: () => { historyCalls++; },
      navigate: u => { navCalls.push(u); },
      getHistoryLength: () => fakeHistLen,
      getReferrer: () => fakeRef,
      getCurrentHref: () => 'https://justdrive.fakkeldy.ca/cansocauseway?cam=623585.5',
      scheduleRearm: fn => { const id = nextTimerId++; pendingTimers.set(id, fn); return id; },
      cancelRearm: id => { pendingTimers.delete(id); },
    });
    assert.equal(handle.button.id, 'cameraBackButton');
    assert.equal(handle.fallbackUrl, '/cansocauseway');
    const backStyle = document.getElementById('highwayCamBackStyle');
    assert.ok(
      backStyle &&
        backStyle.textContent.includes('var(--safe-top,') &&
        backStyle.textContent.includes('env(safe-area-inset-top,0px)') &&
        backStyle.textContent.includes('env(safe-area-inset-left,0px)') &&
        backStyle.textContent.includes('min-height:44px'),
      'Back control CSS must include Home Screen --safe-top clearance, safe-area insets and >=44px touch target',
    );
    // Same-site history -> history.back(), guarded against rapid double-tap; normal pagehide cancels rearm timer.
    handle.button.dispatch('click');
    handle.button.dispatch('click');
    assert.equal(historyCalls, 1);
    assert.equal(navCalls.length, 0);
    assert.equal(pendingTimers.size, 1);
    backDom.window.dispatch('pagehide');
    assert.equal(pendingTimers.size, 0, 'normal pagehide cancels rearm timer');

    // Same-document fragment pop (#view): popstate fires on same document -> falls back to start URL immediately.
    backDom.window.dispatch('pageshow');
    handle.button.dispatch('click');
    assert.equal(historyCalls, 2);
    assert.equal(pendingTimers.size, 1);
    backDom.window.dispatch('popstate');
    assert.equal(pendingTimers.size, 0);
    assert.deepEqual(navCalls, ['/cansocauseway'], 'same-document popstate falls back to start URL');

    // Slow cold history.back(): rearm timer does NOT interrupt the in-flight navigation on its own,
    // but arms a second tap to fall back to the start URL if the page is still active.
    backDom.window.dispatch('pageshow');
    handle.button.dispatch('click');
    assert.equal(historyCalls, 3);
    assert.equal(pendingTimers.size, 1);
    const [rearmFn] = [...pendingTimers.values()];
    rearmFn();
    assert.equal(navCalls.length, 1, 'rearm timer alone must never interrupt a slow history.back()');
    handle.button.dispatch('click');
    assert.deepEqual(navCalls, ['/cansocauseway', '/cansocauseway'], 'second tap after rearm falls back to start URL');

    // After pageshow, cross-origin referrer -> fallback start URL via Escape.
    backDom.window.dispatch('pageshow');
    fakeRef = 'https://other.example/';
    let prevented = false, stopped = false;
    backDom.window.dispatch('keydown', {
      code: 'Escape',
      repeat: true,
      preventDefault: () => { prevented = true; },
      stopImmediatePropagation: () => { stopped = true; },
    });
    assert.equal(navCalls.length, 2, 'repeat Escape is ignored');
    backDom.window.dispatch('keydown', {
      code: 'Escape',
      repeat: false,
      target: { closest: () => ({}) },
      preventDefault: () => { prevented = true; },
      stopImmediatePropagation: () => { stopped = true; },
    });
    assert.equal(navCalls.length, 2, 'Escape inside an input is ignored');
    backDom.window.dispatch('keydown', {
      code: 'Escape',
      repeat: false,
      preventDefault: () => { prevented = true; },
      stopImmediatePropagation: () => { stopped = true; },
    });
    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(navCalls.length, 3);

    handle.dispose();
    assert.equal(document.getElementById('cameraBackButton'), null);
    backDom.window.dispatch('pageshow');
    backDom.window.dispatch('keydown', { code: 'Escape', repeat: false, preventDefault: () => {}, stopImmediatePropagation: () => {} });
    assert.equal(navCalls.length, 3, 'disposed Back control removes Escape listener');
  } finally {
    backDom.restore();
  }

  // 7. Panel refreshes Open-Meteo snow depth for every displayed camera area (including non-active areas like /judique),
  // switching each camera still independently between winter and autumn, while fixed mode (liveWeather: false) makes zero fetches.
  const seasonDom = installFakeDom({
    href: 'http://localhost:5173/judique?site=just',
    pixelsForImg: () => null,
  });
  try {
    const t0 = Date.UTC(2026, 11, 14, 11, 25, 0);
    let nowMs = t0;
    const meteoUrls = [];
    let snowByArea = { mabou: 0.04, cansocauseway: 0 };
    const fakeWeatherFetch = async url => {
      const s = String(url);
      meteoUrls.push(s);
      const area = s.includes('latitude=46.08&longitude=-61.39') ? 'mabou' : 'cansocauseway';
      return {
        ok: true,
        json: async () => ({
          current: {
            time: '2026-12-14T07:25', temperature_2m: -1.5, precipitation: 0, rain: 0, snowfall: 0,
            snow_depth: 0, weather_code: 3, cloud_cover: 90, wind_speed_10m: 12, wind_direction_10m: 270,
          },
          hourly: {
            time: ['2026-12-14T07:00'],
            snow_depth_best_match: [0],
            snow_depth_gem_hrdps_continental: [snowByArea[area]],
            temperature_2m_best_match: [-1.5],
            snowfall_best_match: [0],
          },
        }),
      };
    };
    const judCard = document.createElement('div');
    const judHandle = mod.mountHighwayCamerasPanel({
      card: judCard,
      areaId: 'judique',
      site: { brand: 'just' },
      liveWeather: true,
      autoClassify: false,
      now: () => new Date(nowMs),
      fetchLiveWeatherImpl: fakeWeatherFetch,
    });
    const judStills = judHandle.element.querySelectorAll('img').filter(i => !i.className.includes('hcLiveImg'));
    assert.equal(meteoUrls.length, 0, 'collapsed panel makes zero Open-Meteo fetches on boot');
    assert.equal(judStills[0].src, '/offline/cameras/cam-mabou.jpg');
    assert.equal(judStills[1].src, '/offline/cameras/cam-cansocauseway.jpg');

    judHandle.element.open = true;
    judHandle.element.dispatch('toggle');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(meteoUrls.length, 2, 'opening panel on /judique fetches snow depth for both displayed camera areas');
    assert.equal(judStills[0].src, '/offline/cameras/cam-mabou-winter.jpg', 'Mabou switches to winter still from HRDPS 4 cm');
    assert.equal(judStills[1].src, '/offline/cameras/cam-cansocauseway.jpg', 'Canso Causeway stays autumn on HRDPS 0 cm');

    // Refresh updates both displayed areas when snow shifts from Mabou to Canso Causeway.
    snowByArea = { mabou: 0, cansocauseway: 0.03 };
    nowMs = t0 + 10_000;
    judHandle.loadLiveCameras(true);
    await new Promise(r => setTimeout(r, 20));
    assert.equal(meteoUrls.length, 4, 'forced refresh updates both displayed camera areas');
    assert.equal(judStills[0].src, '/offline/cameras/cam-mabou.jpg', 'Mabou returns to autumn still when HRDPS drops to 0 cm');
    assert.equal(judStills[1].src, '/offline/cameras/cam-cansocauseway-winter.jpg', 'Canso Causeway switches to winter still when HRDPS rises to 3 cm');

    // Fixed-weather mode (liveWeather: false) makes zero Open-Meteo fetches and keeps autumn stills.
    const fixedCard = document.createElement('div');
    const fixedHandle = mod.mountHighwayCamerasPanel({
      card: fixedCard,
      areaId: 'judique',
      site: { brand: 'just' },
      liveWeather: false,
      autoClassify: false,
      now: () => new Date(nowMs),
      fetchLiveWeatherImpl: fakeWeatherFetch,
    });
    fixedHandle.element.open = true;
    fixedHandle.element.dispatch('toggle');
    await new Promise(r => setTimeout(r, 20));
    assert.equal(meteoUrls.length, 4, 'fixed-weather panel makes zero Open-Meteo fetches');
    const fixedStills = fixedHandle.element.querySelectorAll('img').filter(i => !i.className.includes('hcLiveImg'));
    assert.equal(fixedStills[0].src, '/offline/cameras/cam-mabou.jpg');
    assert.equal(fixedStills[1].src, '/offline/cameras/cam-cansocauseway.jpg');
  } finally {
    seasonDom.restore();
  }
  assert.ok(mabouCam);
}

const baseline = await loadModules();
await verifyAll(baseline);
console.log('PASS highway-cameras: config/bounds, burned-in AST/ADT timestamp reader, two-stage classifier + #255 resolveRoadCondition merge, 15-min weather TTL, NaN precip guard, area scoping, CORS-retry/offline clear, and preview teardown');

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['pose-out-of-bounds', { 'highway-cameras.ts': camSource.replace('n: 5106859', 'n: 5126859') }],
    ['localhost-drops-site-just', { 'highway-cameras.ts': camSource.replace("const siteQuery = !pathArea && site.brand === 'just' ? 'just' : undefined;", 'const siteQuery = undefined;') }],
    ['unknown-age-emits-now', { 'highway-camera-classifier.ts': clfSource.replace('captureTime?.observedAt ?? null', 'captureTime?.observedAt ?? Date.now()') }],
    ['stale-weather-cache-ttl', { 'highway-camera-classifier.ts': clfSource.replace('readCachedLiveWeather(nowMs, undefined, LIVE_WEATHER_TTL_MS, areaId)', 'readCachedLiveWeather(nowMs, undefined, 90 * 60_000, areaId)') }],
    ['wrong-area-weather-cache', { 'highway-camera-classifier.ts': clfSource.replace('readCachedLiveWeather(nowMs, undefined, LIVE_WEATHER_TTL_MS, areaId)', 'readCachedLiveWeather(nowMs, undefined, LIVE_WEATHER_TTL_MS)') }],
    ['classifier-drops-area-id', { 'highway-camera-classifier.ts': clfSource.replace("readSharedLiveWeatherContext(Date.now(), options.areaId ?? 'mabou')", 'readSharedLiveWeatherContext()') }],
    ['panel-load-drops-area-id', { 'highway-cameras-panel.ts': panelSource.replace('{ source: b.cam.id, areaId: b.cam.area }', '{ source: b.cam.id }') }],
    ['panel-probe-drops-area-id', { 'highway-cameras-panel.ts': panelSource.replace('{ source: mabou.id, areaId: mabou.area }', '{ source: mabou.id }') }],
    ['visibility-gate-disabled', { 'highway-camera-classifier.ts': clfSource.replace('features.hillFine < VISIBILITY_HILL_FINE_MAX ||', 'false ||') }],
    ['night-emits-road-input', { 'highway-camera-classifier.ts': clfSource.replace("return { state: 'night', confidence: 1, mode: 'gate', features, captureTime, roadInput: null };", "return { state: 'night', confidence: 1, mode: 'gate', features, captureTime, roadInput: { road: 'bare' } };") }],
    ['non-mabou-forwards-condition', { 'highway-cameras-panel.ts': panelSource.replace('cam.supportsClassifier && cam.area === options.areaId', 'cam.supportsClassifier') }],
    ['cors-retry-keeps-stale-reading', { 'highway-cameras-panel.ts': panelSource.replace('if (isActiveMabou) clearClassification();', '') }],
    ['disclosure-close-leaks-iframe', { 'highway-cameras-panel.ts': panelSource.replace('else teardownLiveViews();', '') }],
    ['offline-fallback-hidden', { 'highway-cameras-panel.ts': panelSource.replaceAll('b.fallback.hidden = false;', 'b.fallback.hidden = true;') }],
    ['blank-digit-accepted-as-1', { 'highway-camera-classifier.ts': clfSource.replace('const HEADER_MAX_GLYPH_ERROR = 0.10;\nconst HEADER_MIN_GLYPH_IOU = 0.80;\nconst HEADER_MIN_GLYPH_RECALL = 0.82;\nconst HEADER_MIN_GLYPH_MARGIN = 0.08;\nconst HEADER_MIN_GLYPH_INK = 9;', 'const HEADER_MAX_GLYPH_ERROR = 0.50;\nconst HEADER_MIN_GLYPH_IOU = 0;\nconst HEADER_MIN_GLYPH_RECALL = 0;\nconst HEADER_MIN_GLYPH_MARGIN = 0;\nconst HEADER_MIN_GLYPH_INK = 0;') }],
    ['partial-digit-accepted', { 'highway-camera-classifier.ts': clfSource.replace('const HEADER_MAX_GLYPH_ERROR = 0.10;\nconst HEADER_MIN_GLYPH_IOU = 0.80;\nconst HEADER_MIN_GLYPH_RECALL = 0.82;\nconst HEADER_MIN_GLYPH_MARGIN = 0.08;\nconst HEADER_MIN_GLYPH_INK = 9;', 'const HEADER_MAX_GLYPH_ERROR = 0.30;\nconst HEADER_MIN_GLYPH_IOU = 0.55;\nconst HEADER_MIN_GLYPH_RECALL = 0.55;\nconst HEADER_MIN_GLYPH_MARGIN = 0.02;\nconst HEADER_MIN_GLYPH_INK = 6;') }],
    ['offline-keeps-accepted-reading', { 'highway-cameras-panel.ts': panelSource.replace("if (cameras.some(c => affectsActiveArea(c))) {\n        clearClassification('Offline');\n      }", '') }],
    ['late-still-covers-iframe', { 'highway-cameras-panel.ts': panelSource.replace('if (b.iframe) {\n        b.stillImg.hidden = true;\n        b.stillFallback.hidden = true;\n      } else {', 'if (false) {') }],
    ['late-idle-probe-restores-after-offline', { 'highway-cameras-panel.ts': panelSource.replace('if (probeGen !== classificationGen || loadedOnce || isOffline()) return;', '') }],
    ['hidden-still-covers-iframe', { 'highway-cameras-panel.ts': panelSource.replace('#highwayCams .hcMedia img[hidden],#highwayCams .hcMedia iframe[hidden],', '') }],
    ['contradiction-check-disabled', { 'highway-camera-classifier.ts': clfSource.replace('bestContradictions > 0 ||\n        zeroContradictionCount !== 1 ||', 'false ||') }],
    ['multi-fit-glyph-accepted', { 'highway-camera-classifier.ts': clfSource.replace('zeroContradictionCount !== 1 ||', 'false ||') }],
    ['embedded-shows-back', { 'highway-cameras.ts': camSource.replace('if (isEmbedded) return null;', '') }],
    ['still-shows-back', { 'highway-cameras.ts': camSource.replace("if (params.get('still') === '1') return null;", '') }],
    ['recovery-q-low-hides-back', { 'highway-cameras.ts': camSource.replace("if (params.get('still') === '1') return null;", "if (params.get('still') === '1' || params.get('q') === 'low') return null;") }],
    ['cross-origin-uses-history-back', { 'highway-cameras.ts': camSource.replace('if (ref.origin !== cur.origin || ref.href === cur.href) return false;', 'if (ref.href === cur.href) return false;') }],
    ['recovery-referrer-uses-history-back', { 'highway-cameras.ts': camSource.replace('if (cameraForQuery(ref.searchParams) !== null) return false;', '') }],
    ['back-fallback-drops-area', { 'highway-cameras.ts': camSource.replace("return safeArea === 'mabou' ? '/' : `/?area=${encodeURIComponent(safeArea)}`;", "return '/';") }],
    ['escape-drops-back', { 'highway-cameras-panel.ts': panelSource.replace("if (ev.code !== 'Escape' || ev.repeat) return;", 'return;') }],
    ['popstate-leaves-back-stuck', { 'highway-cameras-panel.ts': panelSource.replace("if (state === 'history-pending' || state === 'fallback-ready') fallbackNow();", '') }],
    ['fallback-uses-assign-instead-of-replace', { 'highway-cameras-panel.ts': panelSource.replace('location.replace(url)', 'location.assign(url)') }],
    ['back-css-drops-safe-area', { 'highway-cameras-panel.ts': panelSource.replace('env(safe-area-inset-top,0px)', '0px') }],
    ['back-css-drops-home-screen-clearance', { 'highway-cameras-panel.ts': panelSource.replace('var(--safe-top,var(--test-safe-top,env(safe-area-inset-top,0px)))', 'var(--test-safe-top,env(safe-area-inset-top,0px))') }],
    ['panel-skips-other-area-weather', { 'highway-cameras-panel.ts': panelSource.replace('if (!offlineNow) refreshStillWeather(force);', '') }],
  ];
  for (const [name, overrides] of mutants) {
    for (const [file, text] of Object.entries(overrides)) {
      const orig = file === 'highway-cameras.ts' ? camSource : file === 'highway-camera-classifier.ts' ? clfSource : panelSource;
      assert.notEqual(text, orig, `mutant anchor must change ${name}`);
    }
    const mutated = await loadModules(overrides);
    let killed = false;
    try { await verifyAll(mutated, overrides); } catch { killed = true; }
    assert.ok(killed, `mutant survived: ${name}`);
    console.log(`KILLED ${name}`);
  }
  console.log(`PASS ${mutants.length} highway-cameras mutants rejected`);
}
