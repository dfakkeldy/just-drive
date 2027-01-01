// Run with RUN=personal-audio-check.mjs tools/yard-shots.sh 390 844.
// No land or recorded music. Use a fresh browser profile and synthetic silence.
import assert from 'node:assert/strict';
import { cdp, cdpFetch, sleep } from './cdp.mjs';

const origin = new URL(process.argv[3]).origin, port = process.env.CDP_PORT;
const tab = await (await cdpFetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const requests = [];
const { send, close } = await cdp(tab.webSocketDebuggerUrl, { onEvent: ({ method, params }) => {
  if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) requests.push(params.request.url);
} });
const read = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
const error = expression => read(`(${expression}).then(() => '', e => e.message)`);

// A WAV with 8-bit mono samples, no microphone or external assets.
function silence(seconds = 2) {
  const samples = 8000 * seconds, bytes = new Uint8Array(44 + samples), view = new DataView(bytes.buffer);
  const text = (offset, word) => bytes.set(new TextEncoder().encode(word), offset);
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true); view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); text(36, 'data'); view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return bytes;
}

async function load() {
  // Use a plain same-origin document so no game code can issue requests.
  await send('Page.navigate', { url: origin + '/package.json' });
  for (let n = 0; n < 100; n++) {
    if (await read(`location.origin === '${origin}' && document.readyState === 'complete' && !window.lib`)) break;
    await sleep(50);
  }
  assert.equal(await read('!!window.lib'), false, 'fresh page');
  await read(`(async () => {
    window.lib = await import('/src/personal-audio.ts');
    window.wav = (name, seconds) => new File([(${silence})(seconds)], name, { type: 'audio/wav' });
    window.urls = new Set();
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
    URL.createObjectURL = blob => { const url = create(blob); urls.add(url); return url; };
    URL.revokeObjectURL = url => { urls.delete(url); revoke(url); };
  })()`);
}

try {
  await send('Page.enable');
  await send('Network.enable');
  await load();
  assert.deepEqual(await read('lib.personalTracks()'), []);
  // A hidden tab can suspend metadata loading. Only visible time may time it out.
  await read(`{
    const realTimer = window.setTimeout;
    window.setTimeout = (fn, delay) => realTimer(fn, delay === 10000 ? 25 : delay);
    const create = document.createElement.bind(document);
    document.createElement = tag => {
      const node = create(tag);
      if (tag === 'video') Object.defineProperty(node, 'src', { set() {} });
      return node;
    };
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    window.probeResult = '';
    void lib.importAudio(wav('Waiting.wav')).catch(e => { probeResult = e.message; });
  }`);
  await sleep(150);
  assert.equal(await read('probeResult'), '', 'no format error while hidden');
  await read("delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))");
  await sleep(150);
  assert.match(await read('probeResult'), /timed out/i, 'a visible timeout offers a retry');
  assert.equal(await read('urls.size'), 0, 'timed-out probe released');
  await load();
  assert.match(await error('lib.importAudio("https://example.invalid/song.mp3")'), /audio file/i);
  assert.match(await error('lib.importAudio(wav("list.m3u8"))'), /audio file/i);
  assert.match(await error('lib.importAudio(new File(["#EXTM3U\\nhttps://example.invalid/song.mp3"], "list.mp3", {type:"audio/mpeg"}))'), /audio file/i);
  assert.match(await error('lib.importAudio(new File(["RIFF1234WAVEbroken"], "broken.wav"))'), /audio file/i);
  assert.match(await error('lib.importAudio(new File([], "empty.wav"))'), /audio file/i);
  assert.match(await error('lib.importAudio(new File([new Uint8Array(32 * 1024 * 1024 + 1)], "too-big.wav"))'), /32 MB/i);
  assert.equal(await read('urls.size'), 0, 'invalid media released');
  assert.deepEqual(await read('lib.personalTracks()'), []);

  const [first, second] = await read('Promise.all([lib.importAudio(wav("Morning.wav")), lib.importAudio(wav("Renamed.WAV"))])');
  assert.deepEqual(first, second, 'concurrent duplicate returned the stored song');
  assert.match(first.file, /^local:[0-9a-f-]{36}$/);
  assert.match(first.title, /^(Morning|Renamed)$/);
  assert.equal(first.seconds, 2);
  assert.equal(await read('urls.size'), 0, 'valid probe released');
  const id = JSON.stringify(first.file);
  await load();
  assert.deepEqual(await read('lib.personalTracks()'), [first], 'metadata only, even on reload');
  assert.deepEqual(await read(`lib.personalBlob(${id}).then(b => [b.size, b.type, b instanceof File])`), [16044, 'audio/wav', false]);
  assert.equal(await read(`lib.personalBlob(${id}).then(blob => new Promise(resolve => {
    const a = new Audio(), url = URL.createObjectURL(blob);
    a.muted = true;
    const finish = value => { a.pause(); URL.revokeObjectURL(url); resolve(value); };
    a.ontimeupdate = () => { if (a.currentTime > 0) finish(true); };
    a.src = url;
    a.play().catch(e => finish(e.name));
  }))`), true, 'the stored blob plays after reload');
  assert.deepEqual(await read('lib.importAudio(wav("Again.wav"))'), first, 'duplicate across reload');
  assert.match(await error('lib.personalBlob("https://example.invalid/")'), /no longer/i);
  assert.match(await error('lib.deleteAudio("public.mp3")'), /local/i);

  // A failed commit must not leave an orphan track or affect earlier imports.
  await send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1 });
  // Chromium keeps a space reservation briefly after the last transaction.
  await load();
  await sleep(3500);
  assert.match(await error('lib.importAudio(wav("No space.wav", 60))'), /not enough space/i);
  await send('Storage.overrideQuotaForOrigin', { origin });
  assert.deepEqual(await read('lib.personalTracks()'), [first]);
  await read(`lib.deleteAudio(${id})`);
  assert.deepEqual(await read('lib.personalTracks()'), []);
  assert.match(await error(`lib.personalBlob(${id})`), /no longer/i);
  await read(`{
    const timer = window.setTimeout;
    window.setTimeout = (cb, delay) => timer(cb, delay === 10000 ? 5 : delay);
    IDBFactory.prototype.open = () => ({});
  }`);
  assert.match(await error('lib.personalTracks()'), /site storage/i, 'stalled database open times out');
  await load();
  await read('IDBFactory.prototype.open = () => { throw new DOMException("Denied", "SecurityError"); }');
  assert.match(await error('lib.personalTracks()'), /site storage/i);
  assert.match(await error('lib.importAudio(wav("Denied.wav"))'), /site storage/i);
  assert.deepEqual(requests.filter(url => ![origin + '/package.json', origin + '/src/personal-audio.ts', origin + '/favicon.ico'].includes(url)), [], 'no audio or user data sent');
  console.log('PASS personal audio: format, limit, concurrent duplicates, reload, playback, quota rollback, timeout, deletion, unavailable storage and privacy.');
} finally {
  close();
}
