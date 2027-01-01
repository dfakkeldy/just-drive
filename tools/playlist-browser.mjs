// The built phone player, after listen-browser.mjs in tools/check-listen.sh.
// Use only the harness's own temporary profile. The private fixture is silence.
import assert from 'node:assert/strict';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const origin = process.env.LISTEN_ORIGIN, port = process.env.CDP_PORT;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const page = origin + '/listen/index.html?xmas=off';
const browser = `http://127.0.0.1:${port}/json`;
const tab = await (await cdpFetch(browser + '/new?about:blank', { method: 'PUT' })).json();
const requests = [];
const { send, close } = await cdp(tab.webSocketDebuggerUrl, { onEvent: ({ method, params }) => {
  if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) requests.push(params.request);
} });
const read = async expression => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result.value;
const until = async (expression, label) => {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    if (await read(expression)) return;
    await sleep(80);
  }
  assert.fail(label + ': ' + await read('document.body.innerText.slice(0, 600)'));
};
const ready = () => until("document.documentElement?.dataset.listen === 'ready'", 'Listen ready');
const reload = async () => {
  await read('delete document.documentElement.dataset.listen');
  await send('Page.reload');
  await ready();
};
const tap = async selector => {
  const point = await read(`(() => {
    const e = q(${JSON.stringify(selector)});
    if (!e || e.disabled) return null;
    e.scrollIntoView({ block: 'center' });
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    return e.contains(document.elementFromPoint(x, y)) && b.height >= 43.5 && b.width >= 43.5 ? { x, y } : null;
  })()`);
  assert.ok(point, 'reachable finger target: ' + selector);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const organize = async () => {
  await tap('#openPlaylists');
  await until("q('#playlistEditor')?.open", 'editor loaded');
};
const button = label => tap(`#playlistEditor button[aria-label=${JSON.stringify(label)}]`);
const enter = async () => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent',
    { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : '' });
};
const library = () => read('JSON.parse(localStorage.getItem("mmm.playlists"))');
const playing = title => until(`q('#title').textContent === ${JSON.stringify(title)} && q('#unit').dataset.state === 'sound'
  && player.src.startsWith('blob:') && !player.paused && player.currentTime > 0`, 'playing ' + title);
const fits = async () => assert.ok(await read(`q('#playlistEditor').open && [...document.querySelectorAll('#playlistEditor, #playlistEditor section, #playlistEditor .line, #playlistEditor nav')]
  .every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth + 1)`), 'editor fits without sideways scrolling');

// Give the actual file control 12 seconds of silent WAV and a disguised remote playlist.
function upload() {
  const n = 8000 * 12, bytes = new Uint8Array(44 + n), view = new DataView(bytes.buffer);
  const text = (at, word) => bytes.set(new TextEncoder().encode(word), at);
  text(0, 'RIFF'); view.setUint32(4, 36 + n, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, n, true); bytes.fill(128, 44);
  const files = new DataTransfer(), input = document.querySelector('#playlistEditor input[type=file]');
  files.items.add(new File([bytes], 'PrivateCanary.wav', { type: 'audio/wav' }));
  files.items.add(new File(['#EXTM3U\nhttps://example.invalid/unsafe.mp3'], 'Remote.mp3', { type: 'audio/mpeg' }));
  input.files = files.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

try {
  await send('Page.enable');
  await send('Network.enable');
  await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 568, mobile: true, deviceScaleFactor: 2 });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (!sessionStorage.playlistCheck) {
      for (const key of ['mmm.playlists','mmm.radio.listen','mmm.radio.listen.vol']) localStorage.removeItem(key);
      sessionStorage.playlistCheck = '1';
    }
    window.q = selector => document.querySelector(selector);
    const RealAudio = window.Audio;
    window.Audio = function (...args) { const a = new RealAudio(...args); window.player ??= a; return a; };
    window.Audio.prototype = RealAudio.prototype;
  ` });
  const guard = await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const savedOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = () => { window.triedLocal = true; return {}; };
    window.allowLocal = () => { IDBFactory.prototype.open = savedOpen; };
  ` });
  await send('Page.navigate', { url: page });
  await until("document.documentElement?.dataset.listen === 'ready'", 'public radio starts without waiting on IndexedDB');
  assert.equal(await read('!!window.triedLocal'), false);
  await read('allowLocal()');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: guard.result.identifier });
  const { stations, start } = await read("fetch('/audio/radio.json').then(r => r.json())");
  const [first, second, third] = stations.find(s => s.dial === start).tracks.filter(t => !t.season);
  const dials = () => read("[...document.querySelectorAll('#presets .preset b')].map(b => b.textContent)");
  const original = await dials();
  assert.ok(!original.includes('105.3'), 'seasonal station starts off');
  await tap('details.card summary');
  await tap('#programme li:first-child button:not(.saveSong)');
  await playing(first.title);
  await read('window.originalSong = player.src; window.originalTime = player.currentTime');
  await tap('#unit .saveSong');
  await read("q('#unit .saveSong').focus()");
  await enter();
  assert.deepEqual((await library()).inbox, [first.file], 'duplicate saves leave one song');
  await organize();
  await fits();
  await tap('#playlistName');
  await send('Input.insertText', { text: 'StationCanary' });
  // A second real tab uses the same Save control as the game. Keep the editor open.
  const other = await (await cdpFetch(browser + '/new?' + encodeURIComponent(page), { method: 'PUT' })).json();
  const peer = await cdp(other.webSocketDebuggerUrl);
  const saveElsewhere = async index => {
    await peer.send('Runtime.evaluate', { expression: `(async () => {
      for (let i = 0; i < 100 && !document.querySelector('#programme button'); i++) await new Promise(r => setTimeout(r, 50));
      document.querySelectorAll('#programme button')[${index}].click();
      document.querySelector('#unit .saveSong').click();
    })()`, awaitPromise: true });
    await send('Page.bringToFront');
  };
  await saveElsewhere(2);
  await until("q('#playlistEditor section').textContent.includes('Saved songs · 2')", 'open inbox updates from the other tab');
  assert.equal(await read("q('#playlistName').value"), 'StationCanary', 'outside saves preserve the draft');
  assert.ok((await library()).inbox.includes(third.file));
  await read("q('#playlistName').focus()");
  await enter();
  await button('Add songs');
  await button('Add ' + first.title);
  await read(`(${upload})()`);
  await until(`q('#playlistEditor [role=status]').textContent.includes('failed') && !!q('[aria-label="Add PrivateCanary"]')`, 'one file accepted and one rejected');
  await button('Add PrivateCanary');
  await saveElsewhere(1);
  await until("q('#playlistEditor section').textContent.includes('Saved songs · 3')", 'open playlist picks up the new song');
  peer.close();
  await cdpFetch(browser + '/close/' + other.id);
  await button('Add ' + second.title);
  assert.equal((await library()).playlists[0].files.at(-1), second.file, 'Add works immediately after a cross-tab save');
  await button('Open');
  await button('Move PrivateCanary up');
  await button('Move ' + second.title + ' up');
  await fits();
  const mix = (await library()).playlists[0];
  assert.match(mix.files[0], /^local:/);
  assert.deepEqual(mix.files.slice(1), [second.file, first.file]);
  assert.ok(await read('!player.paused && player.src === originalSong && player.currentTime > originalTime'), 'saving and editing left the song playing');
  console.log('ok  phone save, keyboard, import, editing and continuous playback');

  await button('Share');
  const link = await read(`q('input[aria-label="Playlist link"]').value`);
  const hash = '#playlist=1.' + [second, first].map(t => t.file.slice(0, -4)).join('.');
  assert.equal(link, origin + '/listen/' + hash, 'only public song ids in order');
  await button('Playlists');
  await button('Play StationCanary');
  await playing('PrivateCanary');
  assert.equal(await read('player.duration'), 12);
  assert.doesNotMatch(await read("JSON.stringify([document.title, navigator.mediaSession.metadata?.title, navigator.mediaSession.metadata?.artist])"), /canary/i);
  assert.equal(await read("localStorage.getItem('mmm.radio.listen')"), mix.id);
  await reload();
  assert.deepEqual((await library()).playlists[0], mix);
  assert.equal(await read("q('#name').textContent"), mix.name);
  await tap('#play');
  await playing('PrivateCanary');
  await read(`{
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function () {
      IDBFactory.prototype.open = open;
      window.denied = true;
      throw new DOMException('Denied', 'SecurityError');
    };
    window.localPlaying = player.src;
  }`);
  await organize();
  await until("window.denied === true", 'failed local refresh');
  await button('Done');
  assert.ok(await read('player.src === localPlaying && !player.paused && q("#title").textContent === "PrivateCanary"'),
    'a temporary read failure must not remove the playing import');
  await read(`Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange')); player.currentTime = player.duration - 0.6`);
  await playing(second.title);
  assert.ok(await read('player.duration > 12 && player.currentTime < 8'), 'background transition from local audio to the next game song');
  await read("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))");
  await read('window.playingSource = player.src');
  await tap('#presets .preset[aria-pressed=true]');
  assert.ok(await read('player.src === playingSource && !player.paused && q("#title").textContent === ' + JSON.stringify(second.title)), 'tapping the active playlist keeps its position');
  await organize();
  await button('Open');
  await button('Remove ' + second.title + ' from playlist');
  await button('Done');
  await playing(first.title);
  console.log('ok  mixed playback before and after reload, background transition and share privacy');

  const preview = async fragment => {
    await read('location.hash = ' + JSON.stringify(fragment));
    await until(`!location.hash && q('#playlistEditor')?.open && q('#playlistEditor h2').textContent === 'Shared playlist'`, 'share preview');
  };
  await preview(hash);
  assert.deepEqual(await read("[...document.querySelectorAll('#playlistEditor ol li')].map(e => e.textContent)"), [second.title, first.title]);
  assert.equal((await library()).playlists.length, 1, 'preview needs consent before saving');
  await tap('#playlistEditor form button');
  assert.deepEqual((await library()).playlists[1].files, [second.file, first.file]);
  await button('Done');
  await preview(hash + '.missing-song-xyz');
  assert.match(await read("q('#playlistEditor section').innerText"), /1 unavailable/);
  await button('Done');
  for (const bad of [mix.files[0], 'https://example.invalid/unsafe.mp3']) {
    await preview(hash + '.' + bad);
    assert.equal(await read("q('#playlistEditor form')"), null, 'no way to save malformed share');
    await button('Done');
  }
  assert.equal((await library()).playlists.length, 2);
  await organize();
  await button('Stations');
  await fits();
  await button('Move ' + stations[0].name + ' down');
  assert.deepEqual((await dials()).slice(0, 2), [original[1], original[0]]);
  await read(`for (let i = 0; i < 50; i++) {
    const hide = q('#playlistEditor button[aria-label^="Hide "]');
    if (!hide) break;
    hide.click();
  }`);
  assert.deepEqual(await dials(), [], 'every preset can be hidden');
  assert.ok(await read('player.paused'));
  await button('Done');
  await reload();
  assert.deepEqual(await dials(), []);
  assert.ok(await read("q('#play').disabled && !q('#sourceType').textContent && !q('#openPlaylists').disabled"), 'all off leaves the organizer available without an FM label');
  await organize();
  await button('Stations');
  await button('Restore defaults');
  assert.deepEqual((await dials()).slice(0, original.length), original, 'all original stations in seasonal order');
  await button('Playlists');
  await button('Play New Year’s Day 2027');
  const pinned = stations.flatMap(s => s.tracks).find(t => t.file === 'shes-a-boat-now.mp3');
  await playing(pinned.title);
  assert.equal(await read("document.querySelectorAll('#programme li').length"), 39, 'featured programme length');
  assert.ok(requests.every(r => r.method === 'GET' && r.url.startsWith(origin + '/') &&
    !/canary|local:|local%3a|unsafe/i.test(r.url) && !r.url.includes(mix.id.slice(3)) && !r.url.includes(mix.files[0].slice(6))), 'no private data or remote audio requests');
  // Keep the imported audio, but start with no playlists. Hold the first audio
  // read until both a library edit and a storage event have been processed.
  await read("localStorage.removeItem('mmm.playlists')");
  await reload();
  await read(`{
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      IDBFactory.prototype.open = open;
      const request = open.apply(this, args);
      request.addEventListener('success', event => {
        event.stopImmediatePropagation();
        window.finishRead = () => request.onsuccess(event);
      });
      return request;
    };
  }`);
  await organize();
  await until("typeof window.finishRead === 'function'", 'delayed database read');
  await read(`q('#playlistName').value = 'Road trip'; q('#playlistEditor form').requestSubmit()`);
  await button('Add songs');
  await read(`{
    const data = JSON.parse(localStorage.getItem('mmm.playlists'));
    data.inbox.push('${second.file}');
    localStorage.setItem('mmm.playlists', JSON.stringify(data));
    // A click can happen after another tab's write but before its event.
    q('#playlistEditor button[aria-label^="Add "]').click();
    window.dispatchEvent(new StorageEvent('storage', { key: 'mmm.playlists' }));
    finishRead();
  }`);
  await until(`!!q('[aria-label="Add PrivateCanary"]')`, 'an edit cannot cancel the first import inventory');
  assert.match(await read("q('#playlistEditor [role=status]').textContent"), /changed in another tab/, 'queued refresh keeps the conflict warning');
  assert.deepEqual((await library()).playlists[0].files, [], 'stale action did not overwrite the newer save');
  await button('Add ' + second.title);
  assert.deepEqual((await library()).playlists[0].files, [second.file], 'the updated list remains editable');
  await send('Network.setBlockedURLs', { urls: ['*/audio/radio.json'] });
  await send('Page.reload');
  await until("document.querySelector('#state')?.textContent === 'NO SIGNAL'", 'missing catalogue');
  assert.ok(await read("q('#openPlaylists').disabled"), 'no dead Playlists action on a missing catalogue');
  await send('Network.setBlockedURLs', { urls: [] });
  await tap('#retry');
  await ready();
  assert.ok(await read("!q('#play').disabled && !q('#openPlaylists').disabled && q('#retry').hidden && q('summary').offsetHeight >= 44"), 'retry restores the player');
  console.log('PASS playlist browser: previews, malformed and missing songs, station order, all-hidden recovery and New Year’s Day.');
} finally {
  close();
  await cdpFetch(browser + '/close/' + tab.id);
}
