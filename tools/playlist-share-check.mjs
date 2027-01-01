// CPU-only check for playlist links (web/src/playlist-share.ts): what goes in a link, and what a bad link does.
// Usage: node tools/run-node-check.mjs tools/playlist-share-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAX_SHARE_LENGTH, readShare, shareHash } from '../web/src/playlist-share.ts';

const root = process.env.MMM_ROOT ?? process.cwd();
const musicOf = (...files) => new Map(files.map((file) => [file, { file, title: `Title of ${file}`, seconds: 100 }]));
const music = musicOf('red-door.mp3', 'north-wind-2.mp3', 'waltz.mp3');
const IMPORTED = 'local:01234567-89ab-4cde-8f01-23456789abcd';

// The exact format, in order, with a repeated song kept. Old links depend on it: a change needs a new version number.
assert.equal(shareHash(['waltz.mp3', 'red-door.mp3', 'waltz.mp3'], music), '#playlist=1.waltz.red-door.waltz');
assert.deepEqual(readShare('#playlist=1.waltz.red-door.waltz', music), { files: ['waltz.mp3', 'red-door.mp3', 'waltz.mp3'], missing: 0 });

// Only public game music leaves the browser.
assert.equal(shareHash([IMPORTED, 'north-wind-2.mp3', 'talk-ident.mp3', 'retired.mp3', 'waltz'], music), '#playlist=1.north-wind-2');
assert.equal(shareHash([], music), '');
assert.equal(shareHash([IMPORTED, 'retired.mp3'], music), '');
assert.equal(shareHash(['waltz.mp3'], new Map()), '');
// Even a wrong `music` list cannot put these in a link.
const odd = [IMPORTED, `${IMPORTED}.mp3`, 'https://example.com/a.mp3', '../a.mp3', 'My Song.mp3', 'a.b.mp3', '.mp3', 'a.ogg', 'a%41.mp3', 'a&b.mp3'];
assert.equal(shareHash(odd, musicOf(...odd)), '');

// Songs this game does not have are counted, not dropped in silence. Names on Object.prototype are not songs.
assert.deepEqual(readShare('#playlist=1.gone.waltz.gone-too', music), { files: ['waltz.mp3'], missing: 2 });
assert.deepEqual(readShare('#playlist=1.gone', music), { files: [], missing: 1 });
assert.deepEqual(readShare('#playlist=1.constructor.tostring', music), { files: [], missing: 2 });

// Anything malformed is refused whole, even beside a good song and even when `music` has the odd name.
const everything = new Map([...music, ...musicOf(...odd)]);
for (const hash of [
  '', '#', '#map', 'playlist=1.waltz', '?playlist=1.waltz', '#Playlist=1.waltz', '#x&playlist=1.waltz',
  '#playlist=', '#playlist=1', '#playlist=1.', '#playlist=.waltz', '#playlist=waltz',
  '#playlist=2.waltz', '#playlist=01.waltz', '#playlist=1 .waltz', '#playlist=%31.waltz',
  '#playlist=1.waltz.', '#playlist=1..waltz', '#playlist=1.waltz.mp3.', '#playlist=1.waltz&name=x', '#playlist=1.waltz#x',
  '#playlist=1.waltz\n', '#playlist=1.waltz ', '#playlist=1.Waltz', '#playlist=1.-waltz', '#playlist=1.waltz-', '#playlist=1.red--door',
  '#playlist=1.waltz.../a', '#playlist=1.waltz.%2e%2e%2fa', '#playlist=1.waltz.%', '#playlist=1.a%41', '#playlist=1.w\u0430ltz',
  `#playlist=1.waltz.${IMPORTED}`, '#playlist=1.waltz.https://example.com/a', '#playlist=1.waltz.<img src=x>', '#playlist=1.waltz.a_b',
]) assert.equal(readShare(hash, everything), null, `must refuse ${JSON.stringify(hash)}`);
for (const hash of [undefined, null, 1, {}, ['#playlist=1.waltz']]) assert.equal(readShare(hash, music), null);

// The size limit: exactly full works both ways, one more character is refused, and a long playlist is never cut short.
const room = MAX_SHARE_LENGTH - '#playlist=1.'.length;
const full = 'a'.repeat(room), over = full + 'a', big = musicOf(`${full}.mp3`, `${over}.mp3`);
assert.deepEqual(readShare(shareHash([`${full}.mp3`], big), big), { files: [`${full}.mp3`], missing: 0 });
assert.throws(() => shareHash([`${over}.mp3`], big), RangeError);
assert.throws(() => shareHash(Array(5000).fill('waltz.mp3'), music), RangeError);
assert.equal(readShare(`#playlist=1.${over}`, big), null);
assert.equal(readShare('#playlist=1' + '.waltz'.repeat(1e6), music), null);

// Every song in the real catalogue can be shared, all in one link. A new song with an odd file name fails here.
const { stations } = JSON.parse(readFileSync(resolve(root, 'tools/radio_stations.json'), 'utf8'));
const files = [...new Set(stations.flatMap((station) => station.tracks.map((track) => `${track.source}.mp3`)))];
assert.ok(files.length > 100, 'the catalogue must have songs');
const catalogue = musicOf(...files), link = shareHash(files, catalogue);
assert.deepEqual(readShare(link, catalogue), { files, missing: 0 });
assert.ok(link.length * 2 < MAX_SHARE_LENGTH, 'the limit must leave room for the catalogue to double');
// A browser keeps the fragment as it is, so the link survives the address bar.
assert.equal(new URL(link, 'https://example.com/').hash, link);

console.log(`PASS playlist links: format, privacy, missing songs, bad links, size limit, ${files.length} catalogue files in ${link.length} characters`);
