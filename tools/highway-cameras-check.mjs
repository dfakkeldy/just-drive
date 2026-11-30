// Highway cameras config, road-condition classifier, and offline panel build check (+ --mutations).
// Runs cleanly in Node with no data/ required.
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

/** Synthesize a deterministic 320x265 RGBA scene matching the Mabou Hwy 19 S layout. */
function synthMabouFrame({
  width = 320,
  height = 265,
  barColor = [8, 8, 8],
  skyColor = [150, 185, 235],
  hillColor = [70, 82, 74],
  roadColor = [80, 82, 85],
  vergeColor = [85, 130, 62],
  mottleAmp = 0,
  roadStripe = 0,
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
          const track = roadStripe && Math.abs(x - cx) < hw * 0.45 ? -roadStripe : roadStripe;
          put(x, y, roadColor[0] + track, roadColor[1] + track, roadColor[2] + track);
        } else {
          put(x, y, vergeColor[0], vergeColor[1], vergeColor[2]);
        }
      }
    }
  }
  return rgba;
}

/** Lightweight DOM stand-in for testing mountHighwayCamerasPanel offline/online lifecycle in Node. */
function installFakeDom() {
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  const prevLoc = globalThis.location;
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
      this.textContent = '';
      this._innerHTML = '';
    }
    set innerHTML(v) {
      this._innerHTML = String(v);
      // Expose #hcRoadBadge when summary markup is assigned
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
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    dispatch(type) { for (const fn of this.listeners.get(type) ?? []) fn({ target: this }); }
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
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  globalThis.location = new URL('https://mmm.fakkeldy.ca/');
  return {
    FakeEl,
    restore() {
      globalThis.document = prevDoc;
      if (prevNav === undefined) delete globalThis.navigator;
      else Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
      if (prevLoc === undefined) delete globalThis.location;
      else globalThis.location = prevLoc;
    },
  };
}

function verifyAll(mod) {
  // 1. Camera config: positions inside playable area boxes, directions, URLs, terms, stills.
  assert.equal(mod.HIGHWAY_CAMERAS.length, 2, 'two provincial cameras (Mabou + Canso Causeway)');
  const ids = new Set(mod.HIGHWAY_CAMERAS.map(c => c.id));
  const siteIds = new Set(mod.HIGHWAY_CAMERAS.map(c => c.siteId));
  assert.equal(ids.size, 2, 'unique camera IDs');
  assert.equal(siteIds.size, 2, 'unique 511 site IDs');
  assert.ok(ids.has('mabou-hwy19') && ids.has('canso-causeway'), 'Mabou and Canso Causeway present');
  assert.match(mod.HIGHWAY_CAMERA_ATTRIBUTION, /Province of Nova Scotia.*511 Nova Scotia/);
  assert.match(mod.HIGHWAY_CAMERA_DISCLAIMER, /30–40 min/);
  assert.ok(mod.HIGHWAY_CAMERA_TERMS_URL.startsWith('https://511.novascotia.ca/'));

  for (const cam of mod.HIGHWAY_CAMERAS) {
    const box = mod.AREA_BOXES.find(a => a.id === cam.area)?.box;
    const projected = mod.latLonToUtm20(cam.lat, cam.lon);
    const report = mod.validateCameraConfig(cam, box, projected);
    assert.ok(report.ok, `${cam.id} config invalid: ${report.reasons.join('; ')}`);
    const stillFile = cam.stillPath.replace(/^\/about\/img\//, 'assets/about/');
    assert.ok(existsSync(stillFile), `matched game still exists: ${stillFile}`);
    assert.ok(statSync(stillFile).size > 20_000, `matched game still non-trivial JPEG: ${stillFile}`);
    const justUrl = mod.cameraLiveUrl(cam, { brand: 'just' }, { pathMode: true });
    assert.ok(justUrl.startsWith(`/${cam.area}?cam=`), `just URL ${justUrl}`);
    assert.ok(justUrl.includes('weather=live'), `just URL enables live weather: ${justUrl}`);
    const fixedUrl = mod.cameraLiveUrl(cam, { brand: 'mail' }, { pathMode: false, extra: new URLSearchParams({ hour: '12' }) });
    assert.ok(!fixedUrl.includes('weather=live') && fixedUrl.includes('hour=12'), `explicit hour skips live weather: ${fixedUrl}`);
    const mailUrl = mod.cameraLiveUrl(cam, { brand: 'mail' }, { pathMode: false });
    assert.ok(mailUrl.startsWith(`/?area=${cam.area}&cam=`), `mail URL ${mailUrl}`);
  }
  assert.equal(mod.camerasForArea('cansocauseway')[0].id, 'canso-causeway', 'current area ordered first');
  assert.equal(mod.camerasForArea('mabou')[0].id, 'mabou-hwy19', 'mabou ordered first');

  // 2. Road-condition classifier: offline, night, poor visibility (fog & lens drops), bare, wet, snow, and road grip.
  const offlineRes = mod.classifyMabouCameraPixels(synthMabouFrame({ barColor: [180, 180, 180] }), 320, 265);
  assert.equal(offlineRes.state, 'offline');
  assert.equal(offlineRes.roadInput, null);

  const wrongSize = mod.classifyMabouCameraPixels(new Uint8ClampedArray(200 * 150 * 4), 200, 150);
  assert.equal(wrongSize.state, 'offline');
  assert.equal(wrongSize.roadInput, null);

  const nightRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [18, 18, 18], hillColor: [16, 16, 16], roadColor: [25, 25, 25], vergeColor: [14, 14, 14] }),
    320, 265,
  );
  assert.equal(nightRes.state, 'night');
  assert.equal(nightRes.roadInput, null);

  const fogRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [185, 188, 192], hillColor: [184, 187, 191], roadColor: [170, 173, 178], vergeColor: [182, 185, 190] }),
    320, 265,
  );
  assert.equal(fogRes.state, 'poor-visibility');
  assert.equal(fogRes.roadInput?.road, 'poor-visibility');
  assert.equal(fogRes.roadInput?.visibility, 'poor');

  const lensDropRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [160, 164, 170], hillColor: [148, 152, 158], roadColor: [100, 102, 105], vergeColor: [90, 100, 82], mottleAmp: 22 }),
    320, 265,
  );
  assert.equal(lensDropRes.state, 'poor-visibility');

  const bareRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [110, 175, 245], hillColor: [65, 85, 62], roadColor: [88, 86, 84], vergeColor: [80, 138, 55] }),
    320, 265,
    { weather: { temperatureC: 14, rainMm: 0, snowfallCm: 0 } },
  );
  assert.equal(bareRes.state, 'bare');
  assert.equal(bareRes.mode, 'fused');
  assert.equal(bareRes.roadInput?.road, 'bare');

  const wetRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [175, 178, 182], hillColor: [75, 82, 76], roadColor: [74, 76, 80], vergeColor: [75, 96, 62] }),
    320, 265,
    { weather: { temperatureC: 5, rainMm: 8, snowfallCm: 0 } },
  );
  assert.equal(wetRes.state, 'wet');
  assert.equal(wetRes.roadInput?.road, 'wet');

  const snowRes = mod.classifyMabouCameraPixels(
    synthMabouFrame({ skyColor: [170, 185, 205], hillColor: [90, 96, 108], roadColor: [176, 184, 198], vergeColor: [200, 208, 222] }),
    320, 265,
    { weather: { temperatureC: -7, rainMm: 0, snowfallCm: 4 } },
  );
  assert.equal(snowRes.state, 'snow');
  assert.equal(snowRes.roadInput?.road, 'snow');

  const nowMs = 1_764_500_000_000;
  assert.ok(mod.cameraRoadGrip({ road: 'snow', confidence: 0.9, observedAt: nowMs }, true, false, nowMs) < 0.85);
  assert.ok(
    mod.cameraRoadGrip({ road: 'snow', confidence: 0.9, observedAt: nowMs }, true, true, nowMs) >=
    mod.cameraRoadGrip({ road: 'snow', confidence: 0.9, observedAt: nowMs }, true, false, nowMs),
    'phone touch grip stays at least as forgiving as desktop',
  );
  assert.equal(mod.cameraRoadGrip({ road: 'snow', confidence: 0.9, observedAt: nowMs - 46 * 60_000 }, true, false, nowMs), 1, 'stale camera reading ignored');
  assert.equal(mod.cameraRoadGrip({ road: 'snow', confidence: 0.2, observedAt: nowMs }, true, false, nowMs), 1, 'low-confidence camera reading ignored');

  // 3. Offline panel build + lazy-load + live 3D toggle & Start teardown.
  const dom = installFakeDom();
  try {
    const card = document.createElement('div');
    const footer = document.createElement('p');
    footer.className = 'titleFooter';
    card.appendChild(footer);
    let callbackCount = 0;
    const handle = mod.mountHighwayCamerasPanel({
      card,
      areaId: 'mabou',
      site: { brand: 'mail' },
      offline: true,
      autoClassify: false,
      onRoadCondition: () => { callbackCount++; },
      now: () => new Date('2026-11-30T02:30:00Z'),
    });
    assert.equal(handle.element.id, 'highwayCams');
    assert.equal(handle.element.open, false, 'panel starts collapsed so boot stays fast');
    assert.equal(handle.element.querySelectorAll('iframe').length, 0, 'zero iframes on boot');
    const liveImgsBefore = handle.element.querySelectorAll('.hcLiveImg');
    assert.equal(liveImgsBefore.length, 2, 'two live camera image slots');
    assert.ok(liveImgsBefore.every(img => img.src === ''), 'no live camera URL fetched before panel opens');

    // Open panel offline: fallback stays visible, images remain hidden, no network URL requested.
    handle.element.open = true;
    handle.element.dispatch('toggle');
    assert.ok(liveImgsBefore.every(img => img.hidden === true && img.src === ''), 'offline keeps live imgs hidden without network');
    const fallbacks = handle.element.querySelectorAll('.hcFallback').filter(f => f.innerHTML.includes('511'));
    assert.equal(fallbacks.length, 2, 'both cameras have offline 511 fallback panels');
    assert.ok(fallbacks.every(f => f.hidden === false), 'offline fallbacks visible');

    // Toggle Live 3D view button on first card, then tear down on Start.
    const liveButtons = handle.element.querySelectorAll('.hcBtn').filter(b => b.textContent === 'Live 3D view');
    assert.equal(liveButtons.length, 2, 'both cameras have Live 3D view toggle');
    liveButtons[0].dispatch('click');
    const iframes = handle.element.querySelectorAll('iframe');
    assert.equal(iframes.length, 1, 'clicking Live 3D view mounts one lazy iframe');
    assert.ok(iframes[0].src.includes('cam=627011%2C5106859') || iframes[0].src.includes('cam=627011,5106859'), 'iframe uses Mabou camera pose');
    assert.ok(iframes[0].src.includes('q=low'), 'iframe uses low quality for light preview');
    handle.teardownLiveViews();
    assert.equal(handle.element.querySelectorAll('iframe').length, 0, 'Start teardown removes live preview iframe');

    // Test online image-error fallback (CORS retry -> second error -> shows fallback and notifies null).
    const card2 = document.createElement('div');
    let lastCb = 'unset';
    const h2 = mod.mountHighwayCamerasPanel({
      card: card2,
      areaId: 'mabou',
      site: { brand: 'mail' },
      offline: false,
      autoClassify: false,
      onRoadCondition: input => { lastCb = input; },
    });
    h2.element.open = true;
    h2.element.dispatch('toggle');
    const mabouImg = h2.element.querySelectorAll('.hcLiveImg')[0];
    assert.equal(mabouImg.crossOrigin, 'anonymous');
    mabouImg.dispatch('error');
    assert.equal(mabouImg.crossOrigin, null, 'retries once without crossorigin on CORS error');
    mabouImg.dispatch('error');
    assert.equal(mabouImg.hidden, true, 'hides broken image on persistent error');
    assert.equal(lastCb, null, 'emits null road condition when live camera fails');
    assert.equal(callbackCount, 0);
  } finally {
    dom.restore();
  }
}

const baseline = await loadModules();
verifyAll(baseline);
console.log('PASS highway-cameras: 2 camera configs inside playable bounds, two-stage classifier (offline/night/poor-visibility/bare/wet/snow + grip), offline panel fallback, lazy-load and Start iframe teardown');

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['pose-out-of-bounds', { 'highway-cameras.ts': camSource.replace('n: 5106859', 'n: 5126859') }],
    ['invalid-heading', { 'highway-cameras.ts': camSource.replace('heading: 217', 'heading: 400') }],
    ['visibility-gate-disabled', { 'highway-camera-classifier.ts': clfSource.replace('features.hillFine < VISIBILITY_HILL_FINE_MAX ||', 'false ||') }],
    ['night-emits-road-input', { 'highway-camera-classifier.ts': clfSource.replace("return { state: 'night', confidence: 1, mode: 'gate', features, roadInput: null };", "return { state: 'night', confidence: 1, mode: 'gate', features, roadInput: { road: 'bare' } };") }],
    ['stale-grip-accepted', { 'highway-camera-classifier.ts': clfSource.replace('if (input.observedAt !== undefined && nowMs - input.observedAt > 45 * 60_000) return 1;', '') }],
    ['offline-fallback-hidden', { 'highway-cameras-panel.ts': panelSource.replace('b.fallback.hidden = false;', 'b.fallback.hidden = true;') }],
  ];
  for (const [name, overrides] of mutants) {
    for (const [file, text] of Object.entries(overrides)) {
      const orig = file === 'highway-cameras.ts' ? camSource : file === 'highway-camera-classifier.ts' ? clfSource : panelSource;
      assert.notEqual(text, orig, `mutant anchor must change ${name}`);
    }
    const mutated = await loadModules(overrides);
    let killed = false;
    try { verifyAll(mutated); } catch { killed = true; }
    assert.ok(killed, `mutant survived: ${name}`);
    console.log(`KILLED ${name}`);
  }
  console.log(`PASS ${mutants.length} highway-cameras mutants rejected`);
}
