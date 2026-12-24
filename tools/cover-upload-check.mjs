// The land cover reaches the graphics chip as a bitmap, and every browser that cannot promise the same numbers keeps the <img>.
// Pure Node: the browser parts are stand-ins that record what Terrain asks for. No land data and no GPU.
import assert from 'node:assert/strict';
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
URL.createObjectURL = () => { log.urls++; return 'blob:cover'; };
URL.revokeObjectURL = () => { log.urls--; };
const element = (from) => ({ kind: 'img', from, width: W, height: H, complete: true });
THREE.ImageLoader.prototype.loadAsync = async (url) => { if (log.badPicture) throw new Error('not a picture'); return element(url); };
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
  none: undefined,
};
async function start(browser, extra = {}) {
  log = { plain: [], bitmaps: [], drawn: [], urls: 0, fetched: [], ...extra };
  globalThis.createImageBitmap = browsers[browser];
  globalThis.fetch = async (url, init) => {
    log.fetched.push([url, init?.priority]);
    if (log.offline) throw new TypeError('Failed to fetch');
    return { ok: !log.missing, status: log.missing ? 404 : 200, blob: async () => ({}) };
  };
  const terrain = new Terrain(manifest, 'land', {}, 1, 0), cover = terrain.uniforms.tCover.value;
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
for (const [name, browser, extra] of [['no createImageBitmap', 'none', {}], ['missing file', 'good', { missing: true }], ['not a picture', 'good', { badPicture: true }]]) {
  const { cover } = await start(browser, extra);
  assert.deepEqual(log.plain, ['land/cover.png'], name); assert.equal(cover.image.from, 'land/cover.png', name);
  if (browser === 'none') assert.deepEqual(log.fetched, [], name);
}
{
  const { terrain, cover } = await start('good', { offline: true });
  assert.equal(cover.version, 0); await assert.rejects(terrain.readCover(), /land cover did not load/);
}
console.log('PASS without bitmaps, or when the file fails, the cover loads the plain way and a failure is still reported');
