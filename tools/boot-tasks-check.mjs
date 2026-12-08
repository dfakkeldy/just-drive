import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EarlyRead, early } from '../web/src/boot-tasks.ts';

const value = {};
const task = new EarlyRead(Promise.resolve(value));
let settled = false;
const result = task.take().then(value => {
  settled = true;
  return value;
});
assert.throws(() => task.take(), /taken more than once/);
// Node drains the microtask queue of this module before running the next-tick callback.
const settledInSameTask = await new Promise(resolve => process.nextTick(() => resolve(settled)));
assert.equal(settledInSameTask, false, 'even an already-resolved read waits for a new task');
assert.equal(await result, value);

// Evaluate the boot wiring with a fake fetch so this check exercises the real reader conditions.
const main = readFileSync(new URL('../web/src/main.ts', import.meta.url), 'utf8');
const wiring = main.match(/^const streamsRead = [\s\S]+?\nconst roadsRead =/m);
assert.ok(wiring, 'stream boot wiring is present');
const readStreams = new Function('streamEntry', 'wantBrooks', 'historyLand', 'getJson', 'early',
  wiring[0].slice(0, -'const roadsRead ='.length) + 'return streamsRead;');
const entry = { file: 'streams.json' };

for (const [streamEntry, brooks, history1884] of [
  [null, true, true], [entry, false, false], [entry, true, false], [entry, false, true], [entry, true, true],
]) {
  const requests = [];
  const readers = readStreams(streamEntry, brooks, history1884, async file => {
    requests.push(file);
    return value;
  }, early);
  const wanted = streamEntry && (brooks || history1884);
  assert.deepEqual(requests, wanted ? [entry.file] : []);
  if (!wanted) {
    assert.equal(readers, null);
    continue;
  }
  for (const [name, enabled] of Object.entries({ brooks, history1884 })) {
    if (enabled) {
      assert.equal(await readers[name].take(), value, name);
      assert.throws(() => readers[name].take(), /taken more than once/, name);
    } else {
      assert.equal(readers[name], null, name);
    }
  }
  assert.deepEqual(requests, [entry.file]);
}

const failure = new Error('stream request failed');
let requests = 0;
const readers = readStreams(entry, true, true, async () => {
  requests++;
  throw failure;
}, early);
await Promise.all(Object.values(readers).map(reader => assert.rejects(reader.take(), error => error === failure)));
assert.equal(requests, 1);
console.log('PASS EarlyRead task break and single take, and one shared stream read for all reader combinations');
