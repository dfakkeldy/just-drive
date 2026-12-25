// The worker that reads height and road tiles (web/src/terrain-png.ts). Every tile must arrive with the same bytes as
// on the page, or fail with the same error, whatever happens to the worker.
// The stand-in for the browser's Worker runs the real worker program in a real thread. No land is needed.
// node tools/terrain-worker-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import { fileURLToPath } from 'node:url';
import { Worker as Thread } from 'node:worker_threads';
import { crc32, deflateSync } from 'node:zlib';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { png } from './quarry-height-read.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), SIDE = 257, ROW = SIDE * 3 + 1;
const source = readFileSync(root + 'web/src/terrain-png.ts', 'utf8');

// ---- tiles ----
/** An RGB tile of noise. `filter` gives each row's PNG filter; the zlib stream is cut into `parts` IDAT chunks. */
function tile(filter, parts = 1, change = () => {}) {
  const raw = Buffer.alloc(ROW * SIDE);
  for (let y = 0; y < SIDE; y++) {
    raw[y * ROW] = filter(y);
    for (let x = 1; x < ROW; x++) raw[y * ROW + x] = (x * 137 + y * 11 + x * y * (filter(y) + 1)) & 255;
  }
  change(raw);
  const chunk = (type, data) => {
    const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4); return b;
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(SIDE); header.writeUInt32BE(SIDE, 4); header[8] = 8; header[9] = 2;
  const packed = deflateSync(raw), size = Math.ceil(packed.length / parts);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    ...Array.from({ length: parts }, (_, i) => chunk('IDAT', packed.subarray(i * size, (i + 1) * size))), chunk('IEND', Buffer.alloc(0))]);
}
const GOOD = [0, 1, 2, 3, 4].map(f => tile(() => f, f + 1)).concat(tile(y => y % 5, 2), tile(y => (y * 7 + 3) % 5, 9));
const zlibFault = tile(y => y % 5); zlibFault[zlibFault.length - 12 - 5] ^= 1;   // the last byte of the zlib checksum
const BAD = [GOOD[5].subarray(0, -2), tile(() => 0, 1, raw => { raw[ROW] = 5; }), zlibFault, Buffer.from('not a picture, and long enough to hold a header')];

// ---- the stand-in ----
const NativeStream = globalThis.DecompressionStream, nativeInterval = globalThis.setInterval, nativeRevoke = URL.revokeObjectURL;
let made, pageReads, revoked, tick, now = 0;
/** `plan` breaks the worker: refuse, error, mute, blind (no DecompressionStream), diesAfter, stopsAfter, faultAfter, short, garbled, unsendable, hold. */
function standIn(plan) {
  return class {
    constructor(url, options) {
      assert.equal(options?.type, undefined, 'the program is a classic script');
      made.push(this); this.asked = 0; this.detached = []; this.prevented = 0; this.held = [];
      if (plan.refuse) throw new DOMException('refused', 'SecurityError');
      if (plan.error) { setTimeout(() => this.fail()); return; }
      if (plan.mute) return;
      this.thread = resolveObjectURL(url).text().then(program => {
        // The thread's own world: only what a browser worker also has. `spent` tells whether an answer was moved, not copied.
        const thread = new Thread(`const { parentPort } = require('node:worker_threads'), post = m => parentPort.postMessage(m);
          globalThis.self = globalThis; self.close = () => { post({ closed: true }); parentPort.close(); };
          ${plan.blind ? 'delete self.DecompressionStream;' : ''}
          self.postMessage = (data, transfer) => { parentPort.postMessage({ data }, transfer); if (data.pixels) post({ spent: data.pixels.byteLength === 0 }); };
          parentPort.on('message', data => self.onmessage({ data }));\n${program}`, { eval: true });
        thread.on('message', m => {
          if (m.closed) this.closed = true;
          else if ('spent' in m) this.detached.push(m.spent);
          else if (!this.ended) this.answer(m.data);
        });
        thread.unref();
        return thread;
      });
    }
    answer(data) {
      if (data !== 'ready') {
        this.answers = (this.answers ?? 0) + 1;
        if (this.answers > plan.stopsAfter) return;
        if (this.answers > plan.diesAfter) { this.fail(); return; }
        if (this.answers > plan.faultAfter) data = plan.short ? { id: data.id, pixels: data.pixels.slice(4) } : { id: data.id };
        if (plan.garbled) { this.onmessageerror?.(new Event('messageerror')); return; }
        if (plan.hold) { this.held.push(data); return; }
      }
      this.onmessage?.({ data });
      if (data === 'ready') this.ready = true;
    }
    fail() { if (!this.ended) this.onerror?.({ message: 'the worker died', preventDefault: () => { this.prevented++; } }); this.failed = true; }
    postMessage(data, transfer) {
      if (plan.unsendable) throw new DOMException('not sent', 'DataCloneError');
      this.asked++;
      this.thread?.then(thread => { if (!this.ended) thread.postMessage(data, transfer); });
    }
    terminate() { this.ended = true; this.thread?.then(thread => thread.terminate()); }
  };
}

// ---- running a case ----
let limit = 8000;   // ms
const within = (promise, what) => {
  let timer;
  return Promise.race([promise, new Promise((_, bad) => { timer = setTimeout(() => bad(new assert.AssertionError({ message: `${what} never arrived` })), limit); })]).finally(() => clearTimeout(timer));
};
const until = async (what, why) => { for (let n = 0; !what(); n += 10) { assert.ok(n < limit, why); await new Promise(ok => setTimeout(ok, 10)); } };
const same = (pixels, bytes, what) => {
  assert.ok(pixels instanceof Uint8ClampedArray, `${what}: the same type`);
  assert.equal(Buffer.compare(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength), Buffer.from(png(bytes).pixels)), 0, `${what}: the same bytes`);
};
const file = bytes => new Blob([bytes]);
const said = async promise => { try { await promise; return null; } catch (e) { return `${e.name}: ${e.message}`; } };

let copies = 0;
/** A fresh page: the module built by esbuild, minified unless the plan says `plain`, and one stand-in plan. */
async function page(text, plan) {
  const { code } = (await build({ stdin: { contents: text, loader: 'ts' }, write: false, minify: !plan.plain, target: 'es2022', format: 'esm', logLevel: 'silent' }).then(r => ({ code: r.outputFiles[0].text })));
  made = []; pageReads = 0; revoked = 0; tick = null;
  globalThis.DecompressionStream = class extends NativeStream { constructor(...a) { super(...a); pageReads++; } };
  globalThis.window = plan.noStream ? {} : { DecompressionStream: globalThis.DecompressionStream };
  URL.revokeObjectURL = url => { revoked++; nativeRevoke.call(URL, url); };
  if (plan.none) delete globalThis.Worker; else globalThis.Worker = standIn(plan);
  // The page's clock is turned by hand: tick() is one second in which nothing came, tick(ms) one that came late.
  performance.now = () => now;
  globalThis.setInterval = f => { assert.equal(tick, null, 'one clock at a time'); tick = (ms = 1000) => { now += ms; f(); }; return 1; };
  globalThis.clearInterval = () => { tick = null; };
  return (await import('data:text/javascript,' + encodeURIComponent(`${code}\n//${copies++}`))).terrainPixels;
}
/** Reads the first tile, which starts the worker, and waits for its first word. */
async function readyPage(text, plan = {}) {
  const read = await page(text, plan);
  same(await within(read(file(GOOD[5])), 'the first tile'), GOOD[5], 'the first tile');
  const worker = made[0];
  await until(() => worker.ready, 'the worker is ready');
  pageReads = 0;
  return { read, worker };
}
const all = async (read, tiles, what) => {
  const got = await within(Promise.all(tiles.map(bytes => read(file(bytes)))), what);
  got.forEach((pixels, i) => same(pixels, tiles[i], `${what}, tile ${i}`));
};

const pageOnly = await page(source, { none: true });
const errors = []; for (const bytes of BAD) errors.push(await said(pageOnly(file(bytes))));
assert.deepEqual(errors.slice(0, 2), ['Error: Truncated terrain PNG', 'Error: Invalid terrain PNG filter']);
assert.match(errors[2], /^TypeError: /, 'the unpacker finds a wrong checksum');
assert.equal(errors[3], 'Error: Unexpected terrain PNG format');

const CASES = {
  async 'the worker reads every filter and split IDAT'(text) {
    const { read, worker } = await readyPage(text);
    await all(read, GOOD, 'a tile from the worker');
    assert.equal(worker.asked, GOOD.length, 'the worker was asked for each tile');
    assert.equal(pageReads, 0, 'the page unpacked nothing');
    await until(() => worker.detached.length === GOOD.length, 'the worker reports each answer');
    assert.ok(worker.detached.every(Boolean), 'the pixels are moved to the page, not copied');
    tick(); assert.equal(tick, null, 'no clock runs when no tile is waiting');
    assert.equal(made.length, 1, 'one worker');
    assert.equal(revoked, 1, 'the address of the program is given back');
  },
  // The published build (Vite) does not put constants in place as esbuild's minifier does, so the text must also work as written.
  async 'the worker reads tiles when the text is not minified'(text) {
    const { read } = await readyPage(text, { plain: true });
    await all(read, GOOD, 'a tile from the worker');
    assert.equal(pageReads, 0, 'the page unpacked nothing');
  },
  async 'no Worker on this page'(text) {
    await all(await page(text, { none: true }), GOOD, 'a tile without Worker');
  },
  async 'the program cannot get an address'(text) {
    const read = await page(text, {}), native = URL.createObjectURL;
    URL.createObjectURL = () => { throw new TypeError('no address'); };
    try { await all(read, GOOD, 'a tile without an address'); } finally { URL.createObjectURL = native; }
    assert.equal(made.length, 0, 'no worker is made');
  },
  async 'the worker cannot be made'(text) {
    const read = await page(text, { refuse: true });
    await all(read, GOOD, 'a tile after a refused worker'); await all(read, GOOD, 'a later tile');
    assert.equal(made.length, 1, 'a refused worker is not asked for again');
  },
  async 'the worker fails to load'(text) {
    const read = await page(text, { error: true });
    await all(read, GOOD, 'a tile while the worker fails');
    await until(() => made[0].failed, 'the worker failed');
    assert.equal(made[0].prevented, 1, 'the error does not go on to the page, where it would end the start');
    await all(read, GOOD, 'a tile after it failed');
    assert.equal(made.length, 1, 'one worker');
  },
  async 'the worker never says that it is ready'(text) {
    const read = await page(text, { mute: true });
    await all(read, GOOD, 'a tile beside a mute worker');
    assert.equal(made[0].asked, 0, 'a worker that is not ready gets no tile');
    assert.equal(made.length, 1, 'one worker');
  },
  async 'no DecompressionStream in the worker'(text) {
    const read = await page(text, { blind: true });
    await all(read, GOOD, 'a tile beside a blind worker');
    await until(() => made[0].closed, 'a worker that cannot unpack closes itself');
    await all(read, GOOD, 'a later tile');
    assert.equal(made[0].asked, 0, 'it gets no tile');
  },
  async 'no DecompressionStream on the page'(text) {
    const read = await page(text, { noStream: true }), data = new Uint8ClampedArray(SIDE * SIDE * 4).fill(7);
    globalThis.createImageBitmap = async (_, options) => { assert.equal(options.colorSpaceConversion, 'none'); return { close() {} }; };
    globalThis.OffscreenCanvas = class { getContext() { return { drawImage() {}, getImageData: () => ({ data }) }; } };
    try { assert.ok(await read(file(GOOD[0])) === data, 'the canvas reads the tile'); }
    finally { delete globalThis.createImageBitmap; delete globalThis.OffscreenCanvas; }
    assert.equal(made.length, 0, 'and no worker is made');
  },
  async 'the worker dies after two tiles'(text) {
    const { read, worker } = await readyPage(text, { diesAfter: 2 });
    await all(read, GOOD, 'a tile the dead worker had');
    assert.equal(worker.prevented, 1, 'the error does not go on to the page');
    assert.ok(worker.ended, 'the worker is ended');
    assert.equal(tick, null, 'the clock is stopped');
    await all(read, GOOD, 'a tile after its death');
    assert.equal(made.length, 1, 'no new worker for each tile');
    assert.ok(pageReads >= 2 * GOOD.length - 2, 'the page read the rest');
  },
  async 'the worker stops after two tiles, without an error'(text) {
    const { read, worker } = await readyPage(text, { stopsAfter: 2 });
    const rest = all(read, GOOD, 'a tile the silent worker had');
    rest.catch(() => {});
    await until(() => worker.answers === GOOD.length, 'the worker has read them all, and told nobody');
    for (let n = 0; n < 3; n++) tick();
    assert.equal(worker.ended, undefined, 'three silent seconds are not enough');
    tick(); assert.ok(worker.ended, 'four silent seconds are');
    await rest;
    await all(read, GOOD, 'a later tile');
    assert.equal(made.length, 1, 'one worker');
  },
  async 'the worker stops after an idle time'(text) {
    const { read, worker } = await readyPage(text, { stopsAfter: GOOD.length });
    await all(read, GOOD, 'a tile before the idle time');
    tick(); assert.equal(tick, null, 'the clock rests');
    const rest = all(read, GOOD, 'a tile the silent worker had');
    rest.catch(() => {});
    await until(() => worker.answers === 2 * GOOD.length, 'the worker has read them all, and told nobody');
    assert.ok(tick, 'the clock runs again');
    for (let n = 0; n < 4; n++) tick();
    assert.ok(worker.ended, 'the silent worker is ended');
    await rest;
  },
  async 'a busy page does not end its worker'(text) {
    const { read, worker } = await readyPage(text, { hold: true });
    const slow = all(read, GOOD, 'a tile that waited for the page');
    slow.catch(() => {});
    await until(() => worker.held.length === GOOD.length, 'the worker has read them all');
    for (let n = 0; n < 12 && tick; n++) tick(1100);
    assert.equal(worker.ended, undefined, 'twelve late seconds are the fault of the page');
    for (const data of worker.held) worker.onmessage({ data });
    await slow;
    assert.equal(pageReads, 0, 'the page unpacked nothing');
  },
  async 'a page that is always busy still ends a silent worker'(text) {
    const { read, worker } = await readyPage(text, { stopsAfter: 0 });
    const rest = all(read, GOOD, 'a tile the silent worker had');
    rest.catch(() => {});
    await until(() => worker.answers === GOOD.length, 'the worker has read them all, and told nobody');
    for (let n = 0; n < 40 && tick; n++) tick(1500);
    assert.ok(worker.ended, 'late seconds count a little');
    await rest;
  },
  async 'a slow worker keeps its tiles'(text) {
    const { read, worker } = await readyPage(text, { hold: true });
    const slow = all(read, GOOD, 'a tile from a slow worker');
    slow.catch(() => {});
    await until(() => worker.held.length === GOOD.length, 'the worker has read them all');
    for (const data of worker.held.reverse()) {   // last asked, first answered
      for (let n = 0; n < 3; n++) { assert.equal(worker.ended, undefined, 'each answer starts the count again'); tick(); }
      worker.onmessage({ data });
    }
    await slow;
    assert.equal(pageReads, 0, 'the page unpacked nothing');
  },
  async 'bad tiles among good ones'(text) {
    const { read, worker } = await readyPage(text), good = [], bad = [];
    BAD.forEach((bytes, i) => { bad.push(said(read(file(bytes)))); good.push(read(file(GOOD[i])).then(p => same(p, GOOD[i], `good tile ${i} beside a bad one`))); });
    assert.deepEqual(await within(Promise.all(bad), 'the errors'), errors, 'the same errors as on the page');
    await within(Promise.all(good), 'the good tiles');
    pageReads = 0; await all(read, GOOD, 'a tile after the bad ones');
    assert.equal(pageReads, 0, 'a bad tile does not end the worker');
    assert.equal(worker.ended, undefined);
  },
  async 'the worker cannot read good tiles'(text) {
    const { read, worker } = await readyPage(text, { faultAfter: 1 });
    await all(read, GOOD, 'a tile the worker could not read');
    assert.ok(worker.ended, 'the fault is the worker\'s: it is ended');
  },
  async 'the worker answers with too few pixels'(text) {
    const { read, worker } = await readyPage(text, { faultAfter: 1, short: true });
    await all(read, GOOD, 'a tile with a short answer');
    assert.ok(worker.ended, 'the worker is ended');
  },
  async 'an answer cannot be read'(text) {
    const { read, worker } = await readyPage(text, { garbled: true });
    await all(read, GOOD, 'a tile with a garbled answer');
    assert.ok(worker.ended, 'the worker is ended');
  },
  async 'a tile cannot be sent'(text) {
    const { read, worker } = await readyPage(text, { unsendable: true });
    await all(read, GOOD, 'a tile that could not be sent');
    assert.ok(worker.ended, 'the worker is ended');
  },
};
async function run(name, text) {
  try { await CASES[name](text); }
  finally { for (const w of made) w.terminate(); globalThis.setInterval = nativeInterval; URL.revokeObjectURL = nativeRevoke; }
}

for (const name of Object.keys(CASES)) { await run(name, source); console.log('PASS ' + name); }

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['a row filter is wrong', '(left + up) >> 1', '(left + up + 1) >> 1', 'the worker reads every filter and split IDAT', /same bytes/],
    ['only the first IDAT chunk', 'if (type === 0x49444154) chunks', 'if (type === 0x49444154 && !chunks.length) chunks', 'the worker reads every filter and split IDAT', /TypeError|Incomplete|unexpected end/i],
    ['the decoder needs something from outside itself', 'raw.set(value, count);', 'copyInto(raw, value, count);', 'the worker reads every filter and split IDAT', /the page unpacked nothing|asked for each tile/,
      'function copyInto(a: Uint8Array, b: Uint8Array, at: number) { a.set(b, at); }\n'],
    ['the pixels are copied', 'pixels ? [pixels.buffer as ArrayBuffer] : []', '[]', 'the worker reads every filter and split IDAT', /moved to the page/],
    ['the clock never stops', '{ clearInterval(clock); clock = undefined; silent = 0; }', '{ silent = 0; }', 'the worker reads every filter and split IDAT', /no clock runs/],
    ['a refused worker ends the start', '} catch { dropWorker(); return; }', '} finally {}', 'the worker cannot be made', /SecurityError|refused/],
    ['no Worker ends the start', '} catch { dropWorker(); return; }', '} finally {}', 'no Worker on this page', /Worker is not defined/],
    ['a refused worker is asked for again', 'if (worker === undefined) startWorker();', 'if (!worker) startWorker();', 'the worker cannot be made', /not asked for again/],
    ['a load error reaches the page', 'event.preventDefault(); ', '', 'the worker fails to load', /does not go on to the page/],
    ['a new worker after a failed one', 'if (worker === undefined) startWorker();', 'if (!worker) startWorker();', 'the worker fails to load', /one worker/],
    ['tiles wait for the first word', 'return ready ? askWorker', 'return worker ? askWorker', 'the worker never says that it is ready', /never arrived/],
    ['the worker does not look for DecompressionStream', "if (typeof DecompressionStream === 'undefined') return scope.close();", '', 'no DecompressionStream in the worker', /closes itself/],
    ['the page does not look for DecompressionStream', "typeof window !== 'undefined' && window.DecompressionStream", "typeof window !== 'undefined'", 'no DecompressionStream on the page', /the canvas reads/],
    ['tiles are lost with the worker', 'for (const { blob, done } of left) done(decode(blob));', '', 'the worker dies after two tiles', /never arrived/],
    ['an error event is ignored', 'worker.onerror = event => { event.preventDefault(); dropWorker(); };', '', 'the worker dies after two tiles', /never arrived|does not go on/],
    ['a new worker for each tile', 'if (worker === undefined) startWorker();', 'if (!worker) startWorker();', 'the worker dies after two tiles', /no new worker/],
    ['nobody counts the silence', 'else if ((silent += late ? 0.1 : 1) > 3) dropWorker();', '', 'the worker stops after two tiles, without an error', /four silent seconds are/],
    ['three silent seconds end it', '0.1 : 1) > 3', '0.1 : 1) > 2', 'the worker stops after two tiles, without an error', /three silent seconds/],
    ['an answer does not start the count again', '    silent = 0;\n    if (data', '    if (data', 'a slow worker keeps its tiles', /starts the count again/],
    ['the answers are taken in order', 'const tile = waiting.get(data.id);', 'const tile = waiting.get([...waiting.keys()][0]);', 'a slow worker keeps its tiles', /same bytes|never arrived/],
    ['a bad tile gets another error', 'else tile.done(decode(tile.blob)', "else tile.done(Promise.reject(Error('worker'))", 'bad tiles among good ones', /same errors as on the page/],
    ['a bad tile ends the worker', 'else tile.done(decode(tile.blob)', 'else dropWorker(), tile.done(decode(tile.blob)', 'bad tiles among good ones', /does not end the worker/],
    ['a bad tile never settles', "else tile.done(decode(tile.blob).then(pixels => { dropWorker(); return pixels; }));", '', 'bad tiles among good ones', /never arrived/],
    ['a faulty worker is kept', '{ dropWorker(); return pixels; }', '{ return pixels; }', 'the worker cannot read good tiles', /it is ended/],
    ['a short answer is taken', 'data.pixels?.length === SIDE * SIDE * 4', 'data.pixels', 'the worker answers with too few pixels', /same bytes/],
    ['a garbled answer is ignored', 'worker.onmessageerror = dropWorker;', '', 'an answer cannot be read', /never arrived/],
    ['the address is kept', "{ ready = true; URL.revokeObjectURL(program); return; }", '{ ready = true; return; }', 'the worker reads every filter and split IDAT', /address of the program/],
    ['the decoder needs a constant of the page', '  const SIDE = 257;\n  const paeth', '  const paeth', 'the worker reads tiles when the text is not minified', /the page unpacked nothing/],
    ['a program without an address ends the start', '} catch { dropWorker(); return; }', '} finally {}', 'the program cannot get an address', /no address/],
    ['the clock never starts again', 'clearInterval(clock); clock = undefined; silent = 0;', 'clearInterval(clock); silent = 0;', 'the worker stops after an idle time', /runs again/],
    ['late seconds count in full', 'late ? 0.1 : 1', '1', 'a busy page does not end its worker', /fault of the page/],
    ['late seconds never count', 'late ? 0.1 : 1', 'late ? 0 : 1', 'a page that is always busy still ends a silent worker', /count a little/],
    ['a tile that cannot be sent is lost', 'try { worker!.postMessage({ id, blob }); } catch { dropWorker(); }', 'worker!.postMessage({ id, blob });', 'a tile cannot be sent', /not sent/],
  ];
  limit = 2500;   // some mutants wait for tiles that never come
  for (const [label, from, to, name, why, more = ''] of mutants) {
    assert.equal(source.split(from).length, 2, `mutant anchor, once: ${from}`);
    let caught;
    try { await run(name, more + source.replace(from, () => to)); } catch (e) { caught = e; }
    assert.ok(caught, `escaped: ${label}`);
    assert.match(`${caught.name}: ${caught.message}`, why, `${label}: caught for its own reason`);
    console.log('caught mutation:', label);
  }
  const untested = Object.keys(CASES).filter(name => !mutants.some(m => m[3] === name));
  assert.deepEqual(untested, [], 'each case catches at least one mutant');
}
process.exit(0);
