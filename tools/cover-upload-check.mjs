// The land cover reaches the graphics chip as a bitmap in browsers that decode one off the main thread and keep the same numbers.
// Safari and every browser on an iPhone or iPad keep the plain <img>. So does a browser that cannot promise the same numbers.
// Pure Node: the browser parts are stand-ins that record what Terrain asks for. No land data and no GPU.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { Terrain } from '../web/src/terrain.ts';

const W = 8, H = 200;   // four 64-row strips
const manifest = { origin: [0, 0], village: [0, 0], size: 8192, tile: 256, levels: { 0: ['0_0'] },
  height: { scale: 1, offset: -20 }, canopy: { scale: .1 }, seaFloor: -100,
  cover: { file: 'cover.png', xmin: 0, ymin: -8192, xmax: 8192, ymax: 0, res: 1 } };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
let log;
globalThis.Image = class {};
globalThis.ImageData = class { constructor(width, height) { Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) }); } };
globalThis.OffscreenCanvas = class {
  constructor(width, height) { Object.assign(this, { width, height }); }
  getContext() {
    return { drawImage(image) { assert.ok(!image.closed, 'a closed bitmap is never read'); log.drawn.push(image.kind); },
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(4) }) };
  }
};
URL.createObjectURL = () => { log.urls++; log.steps.push('address'); return 'blob:cover'; };
URL.revokeObjectURL = () => { log.urls--; };
const element = (from) => ({ kind: 'img', from, width: W, height: H, complete: true });
THREE.ImageLoader.prototype.loadAsync = async (url) => {
  log.steps.push('element');
  if (log.badPicture) { await log.pictureAfter; throw new Error('the <img> did not load'); }
  return element(url);
};
THREE.TextureLoader.prototype.load = (url, onLoad, _, onError) => {
  log.plain.push(url);
  setImmediate(() => log.offline ? onError(new Error('offline')) : onLoad(Object.assign(new THREE.Texture(), { image: element(url) })));
  return new THREE.Texture();
};
const bitmap = (width = W) => { const b = { kind: 'bitmap', width, height: H, closed: 0, close() { this.closed++; } }; log.bitmaps.push(b); return b; };
const browsers = {
  good: async (file, o) => { log.options = { colour: o.colorSpaceConversion, alpha: o.premultiplyAlpha }; return bitmap(); },
  noColour: async (file, o) => { void o.premultiplyAlpha; return bitmap(); },
  noAlpha: async (file, o) => { void o.colorSpaceConversion; return bitmap(); },
  noOptions: async () => bitmap(),
  smaller: async (file, o) => { void o.colorSpaceConversion; void o.premultiplyAlpha; return bitmap(W / 2); },
  refuses: async () => { throw new TypeError('options'); },
  throws: () => { throw new TypeError('options'); },
  notAPicture: async () => { throw new DOMException('The source image could not be decoded.', 'InvalidStateError'); },
  late: async (file, o) => { void o.colorSpaceConversion; void o.premultiplyAlpha; await log.bitmapAfter; return bitmap(); },
  none: undefined,
};
const CHROME = { vendor: 'Google Inc.' }, APPLE = { vendor: 'Apple Computer, Inc.' };
async function start(browser, extra = {}, ...visitor) {   // a rest argument, so that a missing navigator is not taken for the default
  log = { plain: [], bitmaps: [], drawn: [], urls: 0, fetched: [], steps: [], asked: 0, ...extra };
  Object.defineProperty(globalThis, 'navigator', { value: visitor.length ? visitor[0] : CHROME, configurable: true, writable: true });
  const decode = browsers[browser];
  globalThis.createImageBitmap = decode && ((...args) => { log.asked++; return decode(...args); });
  globalThis.fetch = async (url, init) => {
    log.fetched.push([url, init?.priority]);
    if (log.offline) throw new TypeError('Failed to fetch');
    return { ok: !log.missing, status: log.missing ? 404 : 200, blob: async () => ({}) };
  };
  const terrain = new Terrain(manifest, 'land', {}, 1, 0), cover = terrain.uniforms.tCover.value;
  log.plainAtOnce = log.plain.length;
  assert.equal(terrain.coverDecoding, null, 'nothing to wait for before the file arrives');
  assert.ok(!cover.image && cover.version === 0, 'the texture is empty until the picture is ready');
  await settle();
  if (terrain.coverDecoding) await terrain.coverDecoding;
  await settle();
  assert.equal(cover.flipY, false); assert.equal(cover.premultiplyAlpha, false); assert.equal(cover.generateMipmaps, false);
  assert.equal(cover.colorSpace, THREE.NoColorSpace); assert.equal(cover.minFilter, THREE.NearestFilter); assert.equal(cover.magFilter, THREE.NearestFilter);
  assert.equal(log.urls, 0, 'the blob address is given back');
  return { terrain, cover };
}

{
  const { terrain, cover } = await start('good');
  assert.equal(cover.image.kind, 'bitmap'); assert.equal(cover.version, 1);
  assert.deepEqual(log.options, { colour: 'none', alpha: 'none' }, 'both options keep the numbers as they are in the file');
  assert.deepEqual(log.fetched, [['land/cover.png', 'low']]); assert.deepEqual(log.plain, [], 'one download');
  const [b] = log.bitmaps;
  cover.onUpdate(); await settle();   // three calls this right after the upload
  assert.equal(cover.image.kind, 'img', 'the <img> serves everything after the upload, a lost context too');
  assert.equal(cover.version, 1, 'the swap does not upload again'); assert.equal(b.closed, 1, 'the bitmap memory is given back');
  cover.onUpdate(); await settle();
  assert.equal(b.closed, 1, 'a second upload closes nothing');
  await terrain.readCover();
  assert.ok(log.drawn.length && log.drawn.every((k) => k === 'img')); assert.equal(terrain.coverAt(10, 10), 4);
  console.log('PASS a good browser uploads the bitmap once, then keeps only the <img>');
}
{
  const { terrain, cover } = await start('good'), [b] = log.bitmaps, real = performance.now;
  let clock = 0;
  performance.now = () => clock += 7;   // every strip fills its slice, so the read stops for breath between strips
  try {
    const reading = terrain.readCover();
    await Promise.resolve(); await Promise.resolve();
    assert.ok(log.drawn.length > 0 && log.drawn.length < 4, 'the read is under way');
    cover.onUpdate(); await Promise.resolve();
    assert.equal(b.closed, 0, 'an upload during a read leaves the bitmap open');
    await reading; await settle();
  } finally { performance.now = real; }
  assert.deepEqual(log.drawn, ['bitmap', 'bitmap', 'bitmap', 'bitmap']); assert.equal(b.closed, 1);
  console.log('PASS a read under way finishes on the bitmap before it closes');
}
for (const browser of ['noColour', 'noAlpha', 'noOptions', 'smaller', 'refuses', 'throws']) {
  const { terrain, cover } = await start(browser);
  assert.equal(cover.image.kind, 'img', browser); assert.equal(cover.version, 1, browser);
  assert.deepEqual(log.plain, [], `${browser}: the file is not asked for twice`);
  assert.ok(log.bitmaps.every((b) => b.closed === 1), `${browser}: an unused bitmap is closed`);
  await terrain.readCover(); assert.equal(terrain.coverAt(10, 10), 4);
}
console.log('PASS a browser that skips an option, shrinks the picture or refuses keeps the <img>, ready for the first frame');
// Every row has a createImageBitmap that works. Only the vendor name keeps it from being used.
for (const [name, extra] of [['Safari or an iPhone', {}], ['the same, offline', { offline: true }]]) {
  const { terrain, cover } = await start('good', extra, APPLE);
  assert.deepEqual(log.fetched, [], `${name}: WebKit makes no fetch() for the cover`);
  assert.equal(log.asked, 0, `${name}: WebKit decodes no bitmap`); assert.deepEqual(log.steps, [], `${name}: no blob address and no second <img>`);
  assert.deepEqual(log.plain, ['land/cover.png'], `${name}: one plain load`); assert.equal(log.plainAtOnce, 1, `${name}: asked for at once, as an <img> always was`);
  assert.equal(terrain.coverDecoding, null, `${name}: main.ts has nothing to wait for`); assert.equal(cover.onUpdate, null, `${name}: no swap after the upload`);
  if (extra.offline) { assert.ok(!cover.image); assert.equal(cover.version, 0); await assert.rejects(terrain.readCover(), /land cover did not load/); continue; }
  assert.equal(cover.image.from, 'land/cover.png'); assert.ok(cover.image.complete); assert.equal(cover.version, 1);
  await terrain.readCover();
  assert.ok(log.drawn.length && log.drawn.every((k) => k === 'img')); assert.equal(terrain.coverAt(10, 10), 4);
}
console.log('PASS Safari and every browser on an iPhone or iPad load the cover the plain way: no fetch, no bitmap, nothing to wait for');
for (const [name, visitor] of [['no navigator', undefined], ['navigator is null', null], ['no vendor', {}], ['an empty vendor, as in Firefox', { vendor: '' }], ['Edge and Chrome', CHROME]]) {
  const { cover } = await start('good', {}, visitor);
  assert.equal(globalThis.navigator, visitor, `${name}: the stand-in is in place`);
  assert.equal(cover.image?.kind, 'bitmap', `${name}: the bitmap is used`); assert.equal(log.fetched.length, 1, name); assert.deepEqual(log.plain, [], name);
}
console.log('PASS only the Apple vendor name turns the bitmap off, and a missing navigator or vendor is safe');
for (const [name, browser, extra] of [['no createImageBitmap', 'none', {}], ['missing file', 'good', { missing: true }], ['not a picture', 'notAPicture', { badPicture: true }]]) {
  const { cover } = await start(browser, extra);
  assert.deepEqual(log.plain, ['land/cover.png'], name); assert.equal(cover.image.from, 'land/cover.png', name);
  assert.equal(log.bitmaps.length, 0, `${name}: no bitmap was made`);
  if (browser === 'none') assert.deepEqual(log.fetched, [], name);
}
// The <img> fails but the bitmap decodes. Nobody uses that bitmap, so it must close, whichever of the two comes first.
for (const [name, browser, waits] of [['both at once', 'good', 'nobody'], ['the bitmap comes first', 'good', 'pictureAfter'], ['the <img> fails first', 'late', 'bitmapAfter']]) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  setTimeout(() => release(), 20);
  const { cover } = await start(browser, { badPicture: true, [waits]: gate });
  await gate; await settle();
  assert.equal(log.bitmaps.length, 1, `${name}: one bitmap was made`);
  assert.equal(log.bitmaps[0].closed, 1, `${name}: a bitmap without its <img> is closed, once`);
  assert.deepEqual(log.plain, ['land/cover.png'], name); assert.equal(cover.image.from, 'land/cover.png', name);
}
{
  const { terrain, cover } = await start('good', { offline: true });
  assert.equal(cover.version, 0); await assert.rejects(terrain.readCover(), /land cover did not load/);
}
console.log('PASS without bitmaps, or when the file or its <img> fails, the cover loads the plain way, no bitmap is left open and a failure is still reported');
{
  // main.ts must wait for the bitmap while the loading screen is up. Without the wait, the first land can be drawn without its cover.
  // This reads the text, because main.ts cannot run in Node.
  const main = readFileSync(new URL('../web/src/main.ts', import.meta.url), 'utf8');
  const find = (pattern, what) => {
    const found = [...main.matchAll(pattern)];
    assert.equal(found.length, 1, `web/src/main.ts: looked for one line "${what}" at the top level and found ${found.length}. If the start moved, move this check with it.`);
    return found[0].index;
  };
  const wait = find(/^(?:if \(terrain\.coverDecoding\) )?await terrain\.coverDecoding;/gm, 'await terrain.coverDecoding;');
  const resize = find(/^resize\(\);/gm, 'resize();');
  const boot = find(/^document\.getElementById\('boot'\)\?\.remove\(\);/gm, "document.getElementById('boot')?.remove();");
  assert.ok(wait < resize, 'web/src/main.ts: "await terrain.coverDecoding" must stay above "resize();". The start waits for the land cover first, then puts the game on show.');
  assert.ok(wait < boot, 'web/src/main.ts: "await terrain.coverDecoding" must stay above the removal of #boot, or the loading screen goes away while the game still waits for the land cover.');
}
console.log('PASS main.ts waits for the bitmap before resize() and before it removes the loading screen');
