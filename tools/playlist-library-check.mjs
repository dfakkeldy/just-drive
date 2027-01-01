// Usage: node tools/run-node-check.mjs tools/playlist-library-check.mjs
import assert from 'node:assert/strict';
import { LIBRARY_KEY, newPlaylist, orderedStations, readLibrary, saveSong, writeLibrary } from '../web/src/playlist-library.ts';

const saved = new Map([['mmm.radio', 'off'], ['mmm.radio.just', '103.5'], ['mmm.radio.listen', '105.3']]);
const storage = {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, value),
};
const install = descriptor => Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor });
install({ value: storage });
const featured = 'new-year-2027';
const defaults = { inbox: [], playlists: [], order: [], hidden: [featured] };
assert.deepEqual(readLibrary(), defaults);
assert.equal(saved.has(LIBRARY_KEY), false, 'listening alone writes nothing');
assert.equal(saveSong('first.mp3'), true);
assert.equal(saveSong('first.mp3'), false);
const local = 'local:' + crypto.randomUUID();
assert.equal(saveSong(local), true);
const list = readLibrary();
assert.deepEqual(list.inbox, [local, 'first.mp3']);
const mix = newPlaylist('  Night drive  ', ['first.mp3', local, 'missing.mp3', 'first.mp3']);
assert.equal(mix.name, 'Night drive');
assert.notEqual(newPlaylist(mix.name).id, mix.id);
assert.throws(() => newPlaylist('  '));
assert.throws(() => newPlaylist('Bad', ['../evil.mp3']));
list.playlists.push(mix);
list.order = ['105.3', mix.id, featured, '103.5'];
list.hidden = ['103.5'];
writeLibrary(list);
assert.deepEqual(readLibrary(), list, 'preserve mixed order and unavailable songs on reload');
mix.name = 'Afternoon';
writeLibrary(list);
assert.equal(readLibrary().playlists[0].id, mix.id, 'renaming keeps the dial');
assert.deepEqual([...saved].filter(([key]) => key.startsWith('mmm.radio')), [
  ['mmm.radio', 'off'], ['mmm.radio.just', '103.5'], ['mmm.radio.listen', '105.3'],
]);

const stations = Object.freeze(['88.3', '103.5', '105.7', featured, mix.id].map(dial => Object.freeze({ dial })));
assert.deepEqual(orderedStations(stations, defaults), stations);
const ordered = orderedStations(stations, list);
assert.deepEqual(ordered.map(s => s.dial), [mix.id, featured, '103.5', '88.3', '105.7']);
assert.equal(ordered[0], stations[4], 'preserve station objects');
assert.equal(list.order[0], '105.3', 'a seasonal station keeps its spot while away');
assert.equal(orderedStations([...stations, { dial: '105.3' }], list)[0].dial, '105.3');

const put = fields => saved.set(LIBRARY_KEY, JSON.stringify({ version: 1, ...fields }));
put({ inbox: ['first.mp3'] });
assert.deepEqual(readLibrary(), { ...defaults, inbox: ['first.mp3'] }, 'old installs keep the original cycle');
put({ hidden: [] });
assert.deepEqual(readLibrary().hidden, [], 'an explicit choice shows all');
const bad = [null, 3, {}, 'local:fake', '../a.mp3', 'https://example.org/a.mp3', 'a.mp3?x=1', 'blob:test', 'data:audio/mp3,bytes'];
put({
  inbox: [...bad, 'first.mp3', 'first.mp3', local],
  playlists: [null, { ...mix, id: '103.5' }, { ...mix, name: ' ' }, { ...mix, files: [...bad, 'ok.mp3'], url: 'bad' }, mix],
  order: [mix.id, 'off', 'pl:fake', '105.3', mix.id, ...bad], hidden: ['105.3', '105.3', ...bad],
});
assert.deepEqual(readLibrary(), {
  inbox: ['first.mp3', local], playlists: [{ ...mix, files: ['ok.mp3'] }],
  order: [mix.id, '105.3'], hidden: ['105.3'],
});
for (const id of bad) assert.throws(() => saveSong(id));
const stale = readLibrary();
saveSong('second.mp3');
assert.throws(() => writeLibrary(stale), /another tab/);
assert.equal(readLibrary().inbox[0], 'second.mp3');

for (const raw of ['{', 'null', '{"version":2,"playlists":[]}']) {
  saved.set(LIBRARY_KEY, raw);
  assert.deepEqual(readLibrary(), defaults);
  assert.throws(() => saveSong('first.mp3'));
  assert.equal(saved.get(LIBRARY_KEY), raw, 'leave unreadable or newer data intact');
}
put(list);
install({ value: { ...storage, setItem() { throw new Error('QuotaExceededError'); } } });
assert.equal(saveSong('first.mp3'), false, 'duplicates need no writes');
assert.throws(() => saveSong('third.mp3'), /QuotaExceededError/);
assert.deepEqual(readLibrary(), list);
install({ value: { ...storage, setItem() {} } });
assert.throws(() => saveSong('third.mp3'), /Could not save/);
install({ get() { throw new Error('SecurityError'); } });
assert.deepEqual(readLibrary(), defaults);
assert.throws(() => saveSong('third.mp3'), /SecurityError/);
console.log('PASS playlist storage, order, validation, upgrades, stale edits and failed writes');
