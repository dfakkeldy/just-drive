// Usage: node tools/run-node-check.mjs tools/playlist-stations-check.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LIBRARY_KEY, newPlaylist, readLibrary, writeLibrary } from '../web/src/playlist-library.ts';
import { featured, musicOf, stationPlan } from '../web/src/playlist-stations.ts';
import { RadioPlayer, clockAt, readRadio } from '../web/src/radio-player.ts';

// Use the public catalogue with invented durations so a clean checkout needs no audio.
const { stations } = JSON.parse(readFileSync('tools/radio_stations.json', 'utf8'));
const catalogue = { stations: stations.map(s => ({
  ...s, tracks: s.tracks.filter(t => t.public).map(t => ({ ...t, seconds: 120, file: t.source + '.mp3' })),
})) };
const summer = readRadio(catalogue, false), winter = readRadio(catalogue, true);
const start = stations.find(s => s.start).dial;
const files = station => station.tracks.map(t => t.file);
const dials = stations => stations.map(s => s.dial);
const release = featured(musicOf(summer));
assert.equal(release.name, 'New Year’s Day 2027');
assert.equal(release.dial, 'new-year-2027');
assert.equal(release.playlist, true);
assert.equal(new Set(files(release)).size, 39);
// SHA-256 of the 39 original stems in release order, separated by LF without a final LF.
const stems = files(release).map(f => f.slice(0, -4)).join('\n');
assert.equal(createHash('sha256').update(stems).digest('hex'), 'fb24796596ebbbb053c2e3424cb43f0e7fc2dc177d8d308f4a99d4abf21ee5bc');
assert.deepEqual(featured(musicOf(winter)), release);
const [first, second, third] = files(release);
const partial = musicOf(summer);
partial.delete(second);
assert.deepEqual(files(featured(partial)), files(release).filter(f => f !== second));

const saved = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value),
}, configurable: true });
globalThis.Audio = class extends EventTarget {
  paused = true;
  readyState = 1;
  currentTime = 0;
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  emit(name) { this.dispatchEvent(new Event(name)); }
};
globalThis.document = { hidden: false };
const requests = [];
globalThis.fetch = async url => {
  requests.push(url);
  return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const local = 'local:' + crypto.randomUUID();
const personal = new Map([[local, { file: local, title: 'Private recording', seconds: 90 }]]);
const plan = (active = summer) => stationPlan(active, personal);
const player = (key = 'mmm.radio') => new RadioPlayer(plan(), '/audio', start, key);
const tuned = radio => radio.stations[radio.station]?.dial;
assert.deepEqual(dials(plan()), dials(summer), 'original station cycle on upgrade');
assert.equal(tuned(player()), start);
const holiday = winter.find(s => s.dial === '105.3');
assert.equal(holiday.tracks.length, 20);
assert.equal(summer.some(s => s.dial === holiday.dial), false);
const talk = files(summer.find(s => s.dial === '94.9'))[0];
const mix = newPlaylist('Mixed', [first, local, second, first, files(holiday)[0], talk, 'retired.mp3']);
const broken = newPlaylist('Unavailable', ['retired.mp3', 'local:' + crypto.randomUUID()]);
mix.files.push('../private.mp3', 'https://example.org/song.mp3', 'blob:any', 'data:audio/mpeg,evil', { file: first });
saved.set(LIBRARY_KEY, JSON.stringify({ version: 1, inbox: [], playlists: [mix, broken],
  order: [mix.id, '105.7', release.dial, '105.3'], hidden: ['88.3'] }));
const current = plan();
assert.deepEqual(dials(current).slice(0, 3), [mix.id, '105.7', release.dial]);
assert.ok(!dials(current).includes(broken.id) && !dials(current).includes('88.3'));
assert.deepEqual(files(current[0]), [first, local, second, first]);
assert.deepEqual(files(plan(winter)[0]), [first, local, second, first, files(holiday)[0]]);
assert.deepEqual(files(stationPlan(summer, new Map())[0]), [first, second, first]);
for (const [i, s] of current.entries()) {
  if (!s.playlist) assert.deepEqual(clockAt(current, i, 123456), clockAt(summer, dials(summer).indexOf(s.dial), 123456));
}
assert.equal(tuned(player()), start, 'moving a station does not change the starting station');
saved.set('mmm.radio', 'off');
saved.set('mmm.radio.just', mix.id);
saved.set('mmm.radio.listen', '105.7');
saved.set('mmm.radio.just.vol', '0.4');
assert.equal(player().station, -1);
assert.equal(tuned(player('mmm.radio.listen')), '105.7');
const radio = player('mmm.radio.just');
assert.equal(tuned(radio), mix.id);
assert.equal(radio.audio.volume, 0.4);

// No IndexedDB in this harness. A local song with missing bytes must skip to the next song without a network request.
radio.background = true;
radio.live = () => ({ track: 3, at: 45 });
radio.start();
await settle();
radio.audio.emit('loadedmetadata');
assert.deepEqual(radio.heard(), { file: first, at: 0 });
document.hidden = true;
radio.audio.emit('playing');
await settle();
assert.deepEqual(requests, ['/audio/' + first], 'background preload keeps local IDs off the network');
radio.audio.emit('ended');
await settle();
radio.audio.emit('loadedmetadata');
assert.deepEqual(radio.heard(), { file: second, at: 0 });
assert.deepEqual(requests, ['/audio/' + first, '/audio/' + second]);
document.hidden = false;
radio.audio.currentTime = 21;
const before = radio.audio.src;
const library = readLibrary();
library.order.reverse();
library.playlists[0].files.unshift(third);
writeLibrary(library);
radio.revise(plan(), start);
assert.equal(tuned(radio), mix.id);
assert.equal(radio.track, 3);
assert.equal(radio.audio.src, before);
assert.deepEqual(radio.heard(), { file: second, at: 21 });
radio.setHeld(true);
assert.equal(radio.heard(), null);
radio.setHeld(false);
await settle();
radio.audio.emit('loadedmetadata');
assert.deepEqual(radio.heard(), { file: second, at: 21 }, 'a temporary hold resumes the playlist');

library.hidden = [...dials(winter), release.dial, mix.id];
writeLibrary(library);
assert.deepEqual(plan(), []);
radio.revise(plan(), start);
assert.equal(radio.station, -1);
assert.equal(radio.audio.paused, true);
assert.equal(player('mmm.radio.just').station, -1);
assert.equal(saved.get('mmm.radio.just'), mix.id, 'hiding everything does not change the saved dial');
library.hidden = [];
writeLibrary(library);
assert.equal(tuned(player('mmm.radio.just')), mix.id);
assert.equal(player().station, -1);

// The selected file moves to a new row while its download is still pending.
const pending = player('mmm.radio.just');
pending.start();
library.playlists[0].files.unshift(second);
writeLibrary(library);
pending.revise(plan(), start);
await settle();
pending.audio.emit('loadedmetadata');
assert.deepEqual(pending.heard(), { file: third, at: 0 }, 'the pending download still owns the same file');
pending.turnTo(-1);
assert.equal(saved.get('mmm.radio.just'), 'off');
assert.equal(saved.get('mmm.radio.listen'), '105.7');
assert.deepEqual(requests, [first, second, third].map(file => '/audio/' + file));
console.log('PASS featured release, seasonal and local songs, dial clocks, saved choices and playlist playback');
