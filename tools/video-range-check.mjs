// Verify Worker byte-range handling for /video/*.mp4 with a fake ASSETS binding,
// including 206 (closed, open, suffix), 416, HEAD, Cache-Control, RFC 9110 §13.2.2
// preconditions, If-Range, FixedLengthStream, manifest size lookup, downstream cancel,
// non-MP4 pass-through and source mutations.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';

process.on('uncaughtException', (e) => { console.error(e.name + ': ' + e.message); process.exit(1); });

const indexSource = readFileSync('server/src/index.ts', 'utf8');
const rangeSource = readFileSync('server/src/video-range.ts', 'utf8');

async function loadWorker(indexText = indexSource, rangeText = rangeSource) {
  const result = await build({
    stdin: { contents: indexText, resolveDir: process.cwd() + '/server/src', loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins: [
      {
        name: 'local-worker-runtime',
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'runtime', namespace: 'local' }));
          b.onLoad({ filter: /.*/, namespace: 'local' }, () => ({ contents: 'export class DurableObject {}' }));
          b.onResolve({ filter: /^\.\/video-range$/ }, () => ({ path: 'video-range.ts', namespace: 'virtual-range' }));
          b.onLoad({ filter: /.*/, namespace: 'virtual-range' }, () => ({ contents: rangeText, loader: 'ts' }));
        },
      },
    ],
  });
  return (await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'))).default;
}

// Verify deployment config and headers rules.
const wrangler = readFileSync('deploy/wrangler.jsonc', 'utf8');
const runWorkerFirst = JSON.parse(wrangler.match(/"run_worker_first":\s*(\[[^\]]*\])/)[1]);
assert.ok(runWorkerFirst.includes('/video/*.mp4'), 'deploy/wrangler.jsonc routes /video/*.mp4 to the Worker first');
assert.ok(!runWorkerFirst.includes('/video/*'), 'video manifests remain asset-first');

const headersText = readFileSync('deploy/_headers', 'utf8');
assert.match(headersText, /^\/video\/\*\r?\n\s+Cache-Control:\s*no-cache\b/m, 'deploy/_headers sets Cache-Control: no-cache on /video/*');

const TOTAL = 2560;
const CHUNK = 300;
const VIDEO_BYTES = new Uint8Array(TOTAL);
for (let i = 0; i < TOTAL; i++) VIDEO_BYTES[i] = (i * 31 + 17) & 0xff;
const MANIFEST_JSON = JSON.stringify({ films: [{ id: 'word-is-bond', file: 'word-is-bond.mp4', bytes: TOTAL }] });
const ETAG = '"test-video-v1"';
const LAST_MOD = 'Tue, 22 Dec 2026 10:00:00 GMT';
const OLDER_DATE = 'Tue, 22 Dec 2026 09:59:59 GMT';
const NEWER_DATE = 'Tue, 22 Dec 2026 10:00:01 GMT';

// Lightweight stand-in for Cloudflare's FixedLengthStream to verify workerd framing in Node.
const fixedLengths = [];
class FakeFixedLengthStream extends TransformStream {
  constructor(expectedLength) {
    let written = 0;
    super({
      transform(chunk, controller) {
        written += chunk.byteLength;
        controller.enqueue(chunk);
      },
      flush() {
        assert.equal(written, expectedLength, `FixedLengthStream wrote ${written}, expected ${expectedLength}`);
      },
    });
    fixedLengths.push(expectedLength);
  }
}
globalThis.FixedLengthStream = FakeFixedLengthStream;

function makeEnv({ omitContentLength = false, emptyVideo = false, etag = null, includeManifest = false, lastModified = LAST_MOD } = {}) {
  const calls = [];
  const bytes = emptyVideo ? new Uint8Array(0) : VIDEO_BYTES;
  const tag = etag ?? (emptyVideo ? '"test-video-empty"' : ETAG);
  const env = {
    ORIGINS: 'https://mmm.fakkeldy.ca',
    BOUNDS: '60000',
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        let resolveCancelled;
        const cancelledPromise = new Promise((resolve) => { resolveCancelled = resolve; });
        const record = {
          method: request.method,
          pathname: url.pathname,
          hasRange: request.headers.has('Range'),
          hasIfRange: request.headers.has('If-Range'),
          hasIfMatch: request.headers.has('If-Match'),
          hasIfNoneMatch: request.headers.has('If-None-Match'),
          chunksEmitted: 0,
          cancelled: false,
          cancelledPromise,
        };
        calls.push(record);
        if (url.pathname === '/video/missing.mp4') {
          return new Response('Not found', { status: 404 });
        }
        if (url.pathname === '/video/videos.json') {
          if (!includeManifest) return new Response('Not found', { status: 404 });
          return new Response(MANIFEST_JSON, {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' },
          });
        }
        if (url.pathname === '/video/videos-just.json') {
          return new Response('Not found', { status: 404 });
        }
        if (url.pathname !== '/video/word-is-bond.mp4') {
          return new Response('Not found', { status: 404 });
        }
        if (request.method === 'POST') {
          return new Response('Method not allowed', { status: 405 });
        }
        const headers = new Headers({
          'Content-Type': 'video/mp4',
          'Cache-Control': 'no-cache',
          ETag: tag,
          'Last-Modified': lastModified,
        });
        if (!omitContentLength) headers.set('Content-Length', String(bytes.byteLength));
        if (request.method === 'HEAD') {
          return new Response(null, { status: 200, headers });
        }
        let pos = 0;
        const stream = new ReadableStream({
          pull(controller) {
            if (pos >= bytes.byteLength) {
              controller.close();
              return;
            }
            const next = Math.min(pos + CHUNK, bytes.byteLength);
            record.chunksEmitted++;
            controller.enqueue(bytes.slice(pos, next));
            pos = next;
          },
          cancel() {
            record.cancelled = true;
            resolveCancelled();
          },
        });
        return new Response(stream, { status: 200, headers });
      },
    },
  };
  return { env, calls };
}

async function verify(worker) {
  fixedLengths.length = 0;

  // 1. Full GET without Range: 200, Accept-Ranges: bytes, Cache-Control preserved, exact bytes on both hosts.
  for (const host of ['mmm.fakkeldy.ca', 'justdrive.fakkeldy.ca']) {
    const { env, calls } = makeEnv();
    const res = await worker.fetch(new Request(`https://${host}/video/word-is-bond.mp4`), env);
    assert.equal(res.status, 200, `${host} full GET status`);
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes', `${host} full GET Accept-Ranges`);
    assert.equal(res.headers.get('Cache-Control'), 'no-cache', `${host} full GET Cache-Control`);
    assert.equal(res.headers.get('Content-Type'), 'video/mp4', `${host} full GET Content-Type`);
    assert.equal(res.headers.get('Content-Length'), String(TOTAL), `${host} full GET Content-Length`);
    assert.equal(res.headers.get('Content-Range'), null, `${host} full GET has no Content-Range`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), VIDEO_BYTES, `${host} full GET body`);
    assert.equal(calls.length, 1);
  }

  // 2. HEAD without Range and HEAD with Range: 200, Accept-Ranges: bytes, full Content-Length, empty body.
  for (const headers of [{}, { Range: 'bytes=0-1023' }]) {
    const { env, calls } = makeEnv();
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { method: 'HEAD', headers }), env);
    assert.equal(res.status, 200, 'HEAD status');
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes', 'HEAD Accept-Ranges');
    assert.equal(res.headers.get('Cache-Control'), 'no-cache', 'HEAD Cache-Control');
    assert.equal(res.headers.get('Content-Length'), String(TOTAL), 'HEAD Content-Length');
    assert.equal((await res.arrayBuffer()).byteLength, 0, 'HEAD body is empty');
    assert.equal(calls[0].method, 'HEAD');
    assert.equal(calls[0].hasRange, false, 'ASSETS does not receive Range');
  }

  // 3. Closed, open-ended, and suffix ranges: 206 Partial Content with FixedLengthStream framing and early cancel.
  const cases = [
    ['bytes=0-1', 0, 1, true],          // Safari initial 2-byte probe
    ['bytes=0-0', 0, 0, true],          // single first byte
    ['bytes=0-1023', 0, 1023, true],    // multi-chunk prefix
    ['bytes=300-599', 300, 599, true],  // exact chunk boundaries
    ['bytes=2559-2559', 2559, 2559, false],
    ['bytes=2000-99999', 2000, 2559, false], // end clamped to total - 1
    ['BYTES=10-29', 10, 29, true],      // case-insensitive unit
    ['bytes=0-', 0, 2559, false],       // open-ended from 0
    ['bytes=1000-', 1000, 2559, false], // open-ended from middle
    ['bytes=2559-', 2559, 2559, false], // open-ended last byte
    ['bytes=-1', 2559, 2559, false],    // suffix 1 byte
    ['bytes=-500', 2060, 2559, false],  // suffix 500 bytes
    ['bytes=-2560', 0, 2559, false],    // suffix exact length
    ['bytes=-99999', 0, 2559, false],   // suffix larger than file
  ];
  const totalChunks = Math.ceil(TOTAL / CHUNK);
  for (const [range, start, end, expectEarlyStop] of cases) {
    const { env, calls } = makeEnv();
    const beforeFixed = fixedLengths.length;
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { headers: { Range: range } }), env);
    assert.equal(res.status, 206, `${range} status`);
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes', `${range} Accept-Ranges`);
    assert.equal(res.headers.get('Content-Range'), `bytes ${start}-${end}/${TOTAL}`, `${range} Content-Range`);
    assert.equal(res.headers.get('Content-Length'), String(end - start + 1), `${range} Content-Length`);
    assert.equal(res.headers.get('Cache-Control'), 'no-cache', `${range} Cache-Control`);
    assert.equal(res.headers.get('Content-Type'), 'video/mp4', `${range} Content-Type`);
    assert.equal(res.headers.get('ETag'), ETAG, `${range} ETag`);
    assert.equal(fixedLengths.length, beforeFixed + 1, `${range} uses FixedLengthStream`);
    assert.equal(fixedLengths[fixedLengths.length - 1], end - start + 1, `${range} FixedLengthStream length`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), VIDEO_BYTES.subarray(start, end + 1), `${range} bytes`);
    assert.equal(calls[0].hasRange, false, `${range}: ASSETS request strips Range`);
    if (expectEarlyStop) {
      assert.ok(calls[0].chunksEmitted < totalChunks, `${range}: stopped reading upstream early (${calls[0].chunksEmitted}/${totalChunks})`);
      assert.equal(calls[0].cancelled, true, `${range}: upstream stream cancelled after range end`);
    }
  }

  // Downstream client abort cancels the upstream asset stream.
  {
    const { env, calls } = makeEnv();
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { Range: 'bytes=0-' },
    }), env);
    assert.equal(res.status, 206);
    const reader = res.body.getReader();
    const first = await reader.read();
    assert.equal(first.done, false);
    await reader.cancel('client aborted');
    let timedOut = false;
    await Promise.race([
      calls[0].cancelledPromise,
      new Promise((resolve) => setTimeout(() => { timedOut = true; resolve(); }, 1000)),
    ]);
    assert.equal(timedOut, false, 'downstream abort cancels upstream stream within 1 s');
    assert.equal(calls[0].cancelled, true, 'downstream abort cancels upstream stream');
    assert.ok(calls[0].chunksEmitted < totalChunks, 'downstream abort stops reading upstream early');
  }

  // 4. Unsatisfiable ranges: 416 with Content-Range: bytes */<total> and upstream body cancelled.
  for (const range of ['bytes=2560-2600', 'bytes=5000-', 'bytes=500-100', 'bytes=-0']) {
    const { env, calls } = makeEnv();
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { headers: { Range: range } }), env);
    assert.equal(res.status, 416, `${range} status`);
    assert.equal(res.headers.get('Content-Range'), `bytes */${TOTAL}`, `${range} Content-Range`);
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes', `${range} Accept-Ranges`);
    assert.equal(res.headers.get('Cache-Control'), 'no-cache', `${range} Cache-Control`);
    assert.equal((await res.arrayBuffer()).byteLength, 0, `${range} empty body`);
    assert.equal(calls[0].cancelled, true, `${range} cancels upstream body`);
  }

  // Empty file (total = 0): int-ranges and -0 are 416 bytes */0; nonzero suffix bytes=-1 falls back to empty 200 (RFC 9110 §§14.1.2-14.2).
  for (const range of ['bytes=0-0', 'bytes=0-', 'bytes=-0']) {
    const { env } = makeEnv({ emptyVideo: true });
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { headers: { Range: range } }), env);
    assert.equal(res.status, 416, `empty file ${range} status`);
    assert.equal(res.headers.get('Content-Range'), 'bytes */0', `empty file ${range} Content-Range`);
  }
  {
    const { env } = makeEnv({ emptyVideo: true });
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { headers: { Range: 'bytes=-1' } }), env);
    assert.equal(res.status, 200, 'empty file bytes=-1 status');
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes');
    assert.equal((await res.arrayBuffer()).byteLength, 0, 'empty file bytes=-1 body');
  }

  // 5. Unsupported / multi-range / malformed ranges fall back to 200 full body with Accept-Ranges: bytes.
  for (const range of ['items=0-10', 'bytes=0-10, 20-30', 'bytes=abc-def', 'bytes=-', 'bytes=']) {
    const { env } = makeEnv();
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { headers: { Range: range } }), env);
    assert.equal(res.status, 200, `ignored range "${range}" status`);
    assert.equal(res.headers.get('Accept-Ranges'), 'bytes', `ignored range "${range}" Accept-Ranges`);
    assert.deepEqual(new Uint8Array(await res.arrayBuffer()), VIDEO_BYTES, `ignored range "${range}" body`);
  }

  // 6. RFC 9110 §13.2.2 preconditions & If-Range.
  {
    // Stale If-Match -> 412, taking precedence over matching If-None-Match and Range.
    const { env, calls } = makeEnv();
    const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Match': '"stale"', 'If-None-Match': ETAG, Range: 'bytes=0-9' },
    }), env);
    assert.equal(res.status, 412, 'stale If-Match returns 412 before If-None-Match and Range');
    assert.equal(calls[0].cancelled, true);

    // Weak If-Match -> 412 (strong comparison required).
    const weak = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Match': `W/${ETAG}`, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(weak.status, 412, 'weak If-Match returns 412');

    // Wildcard and matching If-Match -> continues to 206.
    for (const ifMatch of ['*', ETAG, `"other", ${ETAG}`]) {
      const ok = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
        headers: { 'If-Match': ifMatch, Range: 'bytes=0-9' },
      }), makeEnv().env);
      assert.equal(ok.status, 206, `matching If-Match (${ifMatch}) serves 206`);
      assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), VIDEO_BYTES.subarray(0, 10));
    }

    // If-Unmodified-Since older than Last-Modified -> 412 (when If-Match absent); ignored when If-Match matches.
    const iusFail = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Unmodified-Since': OLDER_DATE, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(iusFail.status, 412, 'stale If-Unmodified-Since returns 412');

    const iusSkipped = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Match': ETAG, 'If-Unmodified-Since': OLDER_DATE, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(iusSkipped.status, 206, 'If-Match suppresses If-Unmodified-Since');

    // If-None-Match: exact, wildcard *, comma list, weak tag -> 304 before Range.
    for (const inm of [ETAG, '*', `"other", ${ETAG}`, `W/${ETAG}`]) {
      const { env: envInm, calls: inmCalls } = makeEnv();
      const res304 = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
        headers: { 'If-None-Match': inm, Range: 'bytes=0-9' },
      }), envInm);
      assert.equal(res304.status, 304, `If-None-Match (${inm}) returns 304`);
      assert.equal(res304.headers.get('ETag'), ETAG);
      assert.equal(res304.headers.get('Cache-Control'), 'no-cache');
      assert.equal(inmCalls[0].cancelled, true);
    }

    // If-Modified-Since >= Last-Modified -> 304 (when If-None-Match absent); ignored when If-None-Match mismatches.
    const ims304 = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Modified-Since': NEWER_DATE, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(ims304.status, 304, 'If-Modified-Since >= Last-Modified returns 304');

    const imsSkipped = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-None-Match': '"other"', 'If-Modified-Since': NEWER_DATE, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(imsSkipped.status, 206, 'If-None-Match suppresses If-Modified-Since');

    // Non-HTTP-date values (e.g. ISO 8601, bad weekday) must be ignored per RFC 9110 §§13.1.3-13.1.4.
    for (const [header, badDate] of [
      ['If-Modified-Since', '2099-01-01'],
      ['If-Modified-Since', 'Sun, 31 Feb 2099 10:00:00 GMT'],
      ['If-Modified-Since', 'Mon, 22 Dec 2026 10:00:01 GMT'],
      ['If-Unmodified-Since', '2020-01-01'],
      ['If-Unmodified-Since', 'Tue, 22 Dec 2020 10:00:00 UTC'],
    ]) {
      const ignored = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
        headers: { [header]: badDate, Range: 'bytes=0-9' },
      }), makeEnv().env);
      assert.equal(ignored.status, 206, `invalid HTTP-date ${header}: ${badDate} is ignored`);
      assert.deepEqual(new Uint8Array(await ignored.arrayBuffer()), VIDEO_BYTES.subarray(0, 10));
    }

    // Obsolete RFC 850 (including full-timestamp 50-year cutoff) and asctime formats work per RFC 9110 §5.6.7.
    const imsAsc = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Modified-Since': 'Tue Dec 22 10:00:01 2026', Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(imsAsc.status, 304, 'asctime If-Modified-Since works');
    const iusRfc850 = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Unmodified-Since': 'Tuesday, 22-Dec-26 09:59:59 GMT', Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(iusRfc850.status, 412, 'RFC 850 If-Unmodified-Since works');

    // RFC 850 50-year cutoff uses full timestamp: 50 years + 1 day ahead must roll back 100 years (into the past).
    const now = new Date();
    const pastTarget = new Date(Date.UTC(now.getUTCFullYear() - 50, now.getUTCMonth(), now.getUTCDate() + 2, 10, 0, 0));
    const longDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const rfc850Cutoff = `${longDays[pastTarget.getUTCDay()]}, ${String(pastTarget.getUTCDate()).padStart(2, '0')}-${shortMonths[pastTarget.getUTCMonth()]}-${String(pastTarget.getUTCFullYear() % 100).padStart(2, '0')} 10:00:00 GMT`;
    const imsCutoff = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Modified-Since': rfc850Cutoff, Range: 'bytes=0-9' },
    }), makeEnv().env);
    assert.equal(imsCutoff.status, 206, `RFC 850 >50y future (${rfc850Cutoff}) resolves to past, not 304`);

    // Leap second (23:59:60) is a valid HTTP-date per RFC 9110 §5.6.7.
    const leap = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { 'If-Modified-Since': 'Sat, 31 Dec 2016 23:59:60 GMT', Range: 'bytes=0-9' },
    }), makeEnv({ lastModified: 'Sat, 31 Dec 2016 23:59:59 GMT' }).env);
    assert.equal(leap.status, 304, 'valid leap second If-Modified-Since returns 304');

    // If-Range: matching strong ETag -> 206; mismatched ETag, weak ETag, or HTTP-date -> full 200.
    const ifRangeOk = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { Range: 'bytes=0-9', 'If-Range': ETAG },
    }), makeEnv().env);
    assert.equal(ifRangeOk.status, 206, 'matching strong If-Range serves 206');
    assert.deepEqual(new Uint8Array(await ifRangeOk.arrayBuffer()), VIDEO_BYTES.subarray(0, 10));

    for (const badIfRange of ['"stale-etag"', `W/${ETAG}`, LAST_MOD]) {
      const res200 = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
        headers: { Range: 'bytes=0-9', 'If-Range': badIfRange },
      }), makeEnv().env);
      assert.equal(res200.status, 200, `non-strong/mismatched If-Range (${badIfRange}) serves full 200`);
      assert.equal(res200.headers.get('Accept-Ranges'), 'bytes');
      assert.deepEqual(new Uint8Array(await res200.arrayBuffer()), VIDEO_BYTES);
    }
  }

  // 7. ASSETS omits Content-Length (as workerd does):
  // 7a. With /video/videos.json present: cold bytes=0-1, cold bytes=0-, and cold HEAD resolve without scanning the MP4.
  {
    const { env, calls } = makeEnv({ omitContentLength: true, includeManifest: true, etag: '"manifest-cold-probe"' });
    const probe = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { Range: 'bytes=0-1' },
    }), env);
    assert.equal(probe.status, 206, 'cold manifest probe status');
    assert.equal(probe.headers.get('Content-Range'), `bytes 0-1/${TOTAL}`);
    assert.deepEqual(new Uint8Array(await probe.arrayBuffer()), VIDEO_BYTES.subarray(0, 2));
    const mp4Call = calls.find((c) => c.pathname === '/video/word-is-bond.mp4');
    assert.ok(mp4Call.chunksEmitted < totalChunks, 'cold manifest probe cancels MP4 stream early without scanning');
    assert.equal(mp4Call.cancelled, true);

    const { env: envHead, calls: headCalls } = makeEnv({ omitContentLength: true, includeManifest: true, etag: '"manifest-cold-head"' });
    const head = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { method: 'HEAD' }), envHead);
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('Content-Length'), String(TOTAL), 'cold manifest HEAD Content-Length');
    assert.equal(headCalls.filter((c) => c.pathname === '/video/word-is-bond.mp4' && c.method === 'GET').length, 0, 'cold manifest HEAD never fetches MP4 GET');
  }

  // 7b. Without manifest AND without Content-Length: streaming count fallback (no whole-file buffer) works for all range shapes and HEAD.
  {
    for (const [label, range, start, end] of [
      ['cold-closed', 'bytes=10-19', 10, 19],
      ['cold-open', 'bytes=0-', 0, 2559],
      ['cold-suffix-1', 'bytes=-1', 2559, 2559],
      ['cold-suffix-500', 'bytes=-500', 2060, 2559],
      ['cold-suffix-big', 'bytes=-99999', 0, 2559],
    ]) {
      const { env } = makeEnv({ omitContentLength: true, includeManifest: false, etag: `"uncached-${label}"` });
      const res = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
        headers: { Range: range },
      }), env);
      assert.equal(res.status, 206, `${label} status`);
      assert.equal(res.headers.get('Content-Range'), `bytes ${start}-${end}/${TOTAL}`, `${label} Content-Range`);
      assert.equal(res.headers.get('Content-Length'), String(end - start + 1), `${label} Content-Length`);
      assert.deepEqual(new Uint8Array(await res.arrayBuffer()), VIDEO_BYTES.subarray(start, end + 1), `${label} bytes`);
    }
    // Cold 416 without Content-Length or manifest
    const { env: env416 } = makeEnv({ omitContentLength: true, includeManifest: false, etag: '"uncached-416"' });
    const res416 = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { Range: 'bytes=9999-' },
    }), env416);
    assert.equal(res416.status, 416, 'cold un-sized 416 status');
    assert.equal(res416.headers.get('Content-Range'), `bytes */${TOTAL}`, 'cold un-sized 416 Content-Range');

    // Cold HEAD without Content-Length or manifest counts stream and warms cache for early-cancel GET.
    const { env: envWarm, calls } = makeEnv({ omitContentLength: true, includeManifest: false, etag: '"uncached-warm"' });
    const head = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { method: 'HEAD' }), envWarm);
    assert.equal(head.status, 200, 'cold un-sized HEAD status');
    assert.equal(head.headers.get('Accept-Ranges'), 'bytes', 'cold un-sized HEAD Accept-Ranges');
    assert.equal(head.headers.get('Content-Length'), String(TOTAL), 'cold un-sized HEAD Content-Length');
    assert.equal((await head.arrayBuffer()).byteLength, 0, 'cold un-sized HEAD empty body');

    const warmRange = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', {
      headers: { Range: 'bytes=0-1' },
    }), envWarm);
    assert.equal(warmRange.status, 206, 'warm un-sized GET 206');
    assert.deepEqual(new Uint8Array(await warmRange.arrayBuffer()), VIDEO_BYTES.subarray(0, 2));
    const lastCall = calls[calls.length - 1];
    assert.ok(lastCall.chunksEmitted < totalChunks, 'warm un-sized GET stops upstream early');
    assert.equal(lastCall.cancelled, true, 'warm un-sized GET cancels upstream');
  }

  // 8. Missing video (404), non-MP4 in /video/ (videos.json), non-GET/HEAD, and /mp/* remain unchanged.
  {
    const { env } = makeEnv({ includeManifest: true });
    const missing = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/missing.mp4', { headers: { Range: 'bytes=0-9' } }), env);
    assert.equal(missing.status, 404, 'missing video passes 404 through');

    const manifest = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/videos.json', { headers: { Range: 'bytes=0-5' } }), env);
    assert.equal(manifest.status, 200, 'videos.json passes through');
    assert.equal(manifest.headers.get('Accept-Ranges'), null, 'videos.json untouched');
    assert.equal(await manifest.text(), MANIFEST_JSON);

    const post = await worker.fetch(new Request('https://mmm.fakkeldy.ca/video/word-is-bond.mp4', { method: 'POST' }), env);
    assert.equal(post.status, 405, 'POST passes through');

    const mp = await worker.fetch(new Request('https://mmm.fakkeldy.ca/mp/v1/mabou/world'), env);
    assert.equal(mp.status, 426, '/mp/* unchanged');
    assert.equal(await mp.text(), 'Expected a WebSocket');
  }
}

await verify(await loadWorker());
console.log('PASS /video/*.mp4 byte-range responses: 206 (closed, open, suffix, FixedLengthStream, early cancel), 416, HEAD, Cache-Control, RFC 9110 preconditions, If-Range, manifest cold size and /mp/* unchanged');

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['bypass videoRange in index.ts', 'index', 'return videoRange(request, env.ASSETS);', 'return env.ASSETS.fetch(request);'],
    ['return 200 instead of 206', 'range', 'return new Response(body, { status: 206, headers });', 'return new Response(body, { status: 200, headers });'],
    ['skip FixedLengthStream framing', 'range', "if (typeof FixedLengthStream !== 'function') return stream;", 'return stream;'],
    ['skip 416 on out-of-bounds start', 'range', "if (spec.start > spec.end || spec.start >= total) return { kind: 'unsatisfiable' };", "if (spec.start > spec.end) return { kind: 'unsatisfiable' };"],
    ['break suffix range offset', 'range', 'start: Math.max(0, total - spec.length)', 'start: Math.max(0, total - spec.length - 1)'],
    ['treat empty suffix bytes=-1 as 416', 'range', "if (total <= 0) return { kind: 'ignore' };", "if (total <= 0) return { kind: 'unsatisfiable' };"],
    ['drop Accept-Ranges on full response', 'range', "headers.set('Accept-Ranges', 'bytes');\n  return new Response(asset.body, { status: 200, headers });", 'return new Response(asset.body, { status: 200, headers });'],
    ['drop Cache-Control on 416', 'range', "const cacheControl = asset.headers.get('Cache-Control');\n  if (cacheControl) headers.set('Cache-Control', cacheControl);", ''],
    ['skip early stream cancel', 'range', 'closed = true;\n          controller.close();\n          await reader.cancel().catch(() => {});', 'closed = true;\n          controller.close();'],
    ['skip If-Match 412 precondition', 'range', 'if (!etagListMatches(ifMatch, etag, true)) return 412;', ''],
    ['accept date-based If-Range', 'range', "if (!value.startsWith('\"')) return false;", "if (!value.startsWith('\"')) return true;"],
    ['accept non-HTTP-date via Date.parse', 'range', 'if (m) {', 'const raw = Date.parse(trimmed); if (Number.isFinite(raw)) return Math.floor(raw / 1000); if (m) {'],
    ['skip HTTP-date weekday validation', 'range', 'check.getUTCDay() !== expectedDay', 'false'],
    ['reject leap second 60', 'range', 'sec > 60', 'sec > 59'],
    ['skip manifest cold size lookup', 'range', 'total = await manifestSize(assets, request.url, pathname);', 'total = undefined;'],
  ];
  for (const [label, target, from, to] of mutants) {
    const src = target === 'index' ? indexSource : rangeSource;
    assert.ok(src.includes(from), `mutation anchor present: ${label}`);
    const mutated = src.replace(from, to);
    const worker = target === 'index' ? await loadWorker(mutated, rangeSource) : await loadWorker(indexSource, mutated);
    let failed = false;
    try {
      await verify(worker);
    } catch {
      failed = true;
    }
    assert.ok(failed, `mutant must fail check: ${label}`);
  }
  console.log(`PASS ${mutants.length} video-range source mutants rejected`);
}
