// The start's early reads (web/src/boot-tasks.ts), their wiring in main.ts, and the start work that now waits for its
// first use: the junction index of the touch driving help. Run: node tools/run-node-check.mjs tools/boot-tasks-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from '../web/node_modules/esbuild/lib/main.js';
import { EarlyRead, early } from '../web/src/boot-tasks.ts';
import { DrivingHelp } from '../web/src/driving-help.ts';
import { Roads } from '../web/src/roads.ts';
import { Vehicle } from '../web/src/vehicle.ts';

const value = {};
const inTurn = check => new Promise(resolve => process.nextTick(() => resolve(check())));

// 1. A read is taken as often as its uses, and each wait ends the task even when the read has already arrived.
const task = new EarlyRead(Promise.resolve(value), 2);
for (let use = 1; use <= 2; use++) {
  let settled = false;
  const result = task.take().then(v => { settled = true; return v; });
  // Node runs all microtasks before a next-tick callback, so a wait without a new task would have settled here.
  assert.equal(await inTurn(() => settled), false, `use ${use}: a read that has arrived still waits for a new task`);
  assert.equal(await result, value);
}
assert.throws(() => task.take(), /more often than its uses/);
const once = early(Promise.resolve(value));
assert.equal(await once.take(), value);
assert.throws(() => once.take(), /more often than its uses/, 'one use by default');
let unhandled = 0;
process.on('unhandledRejection', () => { unhandled++; });
const failure = new Error('read failed'), failed = early(Promise.reject(failure));
await new Promise(resolve => setTimeout(resolve, 20));
assert.equal(unhandled, 0, 'a failed read is quiet until its line waits for it');
await assert.rejects(failed.take(), error => error === failure);

// 2. The real wiring of main.ts, run with controlled reads.
const main = readFileSync(new URL('../web/src/main.ts', import.meta.url), 'utf8');
const part = (source, from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `main.ts has ${from} before ${to}`);
  return source.slice(start, end);
};
const AsyncFunction = (async () => {}).constructor;
const compile = async (source, names, tail) => new AsyncFunction(...names,
  (await transform(source, { loader: 'ts', target: 'esnext' })).code + tail);

// The brook file: one download for zero, one or two readers.
async function streams(source) {
  const run = await compile(part(source, 'const streamUses =', 'const roadsRead ='), ['manifest', 'wantBrooks', 'historyLand', 'getJson', 'early'], '\nreturn streamsRead;');
  for (const file of [undefined, { file: 'streams.json' }]) for (const brooks of [false, true]) for (const history of [false, true]) {
    const requests = [], uses = file ? +brooks + +history : 0;
    const read = await run({ streams: file }, brooks, history, async name => { requests.push(name); return value; }, early);
    assert.deepEqual(requests, uses ? ['streams.json'] : [], `brooks ${brooks}, 1884 ${history}: downloads`);
    if (!uses) { assert.ok(!read); continue; }
    for (let use = 0; use < uses; use++) assert.equal(await read.take(), value);
    assert.throws(() => read.take(), /more often than its uses/, 'each reader has one use and none is left');
  }
}

// The pack index downloads beside the manifest, and no other read starts before both are here.
async function store(source) {
  const names = ['initStore', 'loadAreaManifest', 'getJson', 'early'];
  const consts = "const AREA={id:'mabou',landmarks:true},base='terrain',SITE={brand:'mail'},__PUBLIC_APP__=false,showAreaScreen=m=>{throw Error(m)};let resolveSidewalkMid,resolveReeves;";
  // The two parts are read on their own, so other early downloads may stand between them.
  assert.ok(source.indexOf('const storeRead =') < source.indexOf('const manifest = await '), 'the pack index starts before the manifest wait');
  const lines = part(source, 'const storeRead =', '\n') + '\n'
    + part(source, 'const manifest = await ', 'const buildingsRead =').replace(/^const getJson = .*$/m, '');
  const run = await compile(consts + lines, names, '\nreturn manifest;');
  const log = [], pending = {};
  const wait = name => { log.push(name); return new Promise((resolve, reject) => { pending[name] = { resolve, reject }; }); };
  const boot = () => { log.length = 0; return run(() => wait('packs'), () => wait('manifest'), name => { log.push(name); return Promise.resolve([]); }, early); };
  const settle = () => new Promise(resolve => setTimeout(resolve, 20));
  for (const first of ['packs', 'manifest']) {
    const start = boot(), land = { village: [0, 0] };
    await settle();
    assert.deepEqual(log, ['packs', 'manifest'], 'the pack index and the manifest download together');
    pending[first].resolve(first === 'manifest' ? land : undefined);
    await settle();
    assert.deepEqual(log, ['packs', 'manifest'], `the other reads wait when only ${first} is here`);
    pending[first === 'packs' ? 'manifest' : 'packs'].resolve(first === 'packs' ? land : undefined);
    assert.equal(await start, land);
    assert.deepEqual(log, ['packs', 'manifest', 'landmarks.json']);
  }
  const start = boot();
  pending.manifest.reject(Error('no land')); pending.packs.resolve();
  await assert.rejects(start, /no land/, 'a missing area still reports its own fault');
}
await streams(main); await store(main);
const mutant = (from, to) => { assert.equal(main.split(from).length, 2, `mutant anchor: ${from}`); return main.replace(from, to); };
await assert.rejects(streams(mutant('early(getJson(manifest.streams.file), streamUses)', 'early(getJson(manifest.streams.file))')), /more often/);
await assert.rejects(streams(mutant('const streamUses = +wantBrooks + +historyLand;', 'const streamUses = 2;')), /downloads|none is left/);
await assert.rejects(store(mutant('await storeRead.take();\n', 'void storeRead.take();\n')), /the other reads wait/);

// 3. The junction index: built on the first touch-help step, shared by every vehicle, and equal to a check of every pair.
const road = (id, pts, bridge = false) => ({ id, pts, bridge, halfWidth: 4, name: null, kind: 2 });
const land = { heightAt: () => 0, surfaceAt: () => null, withContactHeight: (_, read) => read() };
const data = { roads: [
  road(1, [[-300, -10], [-70, -10], [310, 12]]), road(2, [[-64, -200], [-64, 200]]), road(3, [[0, -90], [40, 120], [200, 130]]),
  road(4, [[128, -200], [128, 260]]), road(5, [[-200, 64], [250, 64]], true), road(6, [[-250, 100], [-128, 180], [-10, 90]]),
  road(7, [[100, -4], [100, -150]]),   // ends beside road 1, without a crossing
] };
const roads = new Roads(data, [0, 0], land);
let built = 0;
const nearest = roads.nearest.bind(roads);
roads.nearest = (...args) => { built++; return nearest(...args); };
const rig = () => ({ root: { rotation: { order: '' } } });
new Vehicle(rig(), land, roads, 0); new Vehicle(rig(), land, roads, 0);
assert.equal(built, 0, 'a new vehicle does not build the junction index');
const help = DrivingHelp.for(roads), work = built;
assert.ok(work > 0);
assert.equal(DrivingHelp.for(roads), help); assert.equal(built, work, 'one index for one road network');
assert.notEqual(DrivingHelp.for(new Roads(data, [0, 0], land)), help, 'another road network has its own');
const expected = new Set();
for (const r of roads.roads) for (const p of [r.pts[0], r.pts.at(-1)]) if (nearest(p[0], p[1], 8, o => o !== r)) expected.add(`${Math.round(p[0])},${Math.round(p[1])}`);
const open = roads.roads.filter(r => !r.bridge);
for (const one of open) for (const two of open) if (one.id < two.id) for (let i = 1; i < one.pts.length; i++) for (let j = 1; j < two.pts.length; j++) {
  const [a, b, c, d] = [one.pts[i - 1], one.pts[i], two.pts[j - 1], two.pts[j]];
  const dx = b[0] - a[0], dz = b[1] - a[1], ex = d[0] - c[0], ez = d[1] - c[1], cross = dx * ez - dz * ex;
  const qx = c[0] - a[0], qz = c[1] - a[1], t = (qx * ez - qz * ex) / cross, u = (qx * dz - qz * dx) / cross;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) expected.add(`${Math.round(a[0] + dx * t)},${Math.round(a[1] + dz * t)}`);
}
const found = help.junctions, got = new Set();
for (let i = 0; i < found.length; i += 2) got.add(`${Math.round(found[i])},${Math.round(found[i + 1])}`);
assert.deepEqual([...got].sort(), [...expected].sort(), 'every crossing, and only those');
assert.equal(expected.size, 6, 'five crossings and one road end');
console.log(`PASS early reads, one brook download, pack index beside the manifest (3 mutants rejected), one lazy junction index (${got.size} junctions)`);
