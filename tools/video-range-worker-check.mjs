// Real HTTP integration assertions against local wrangler dev (workerd) for /video/*.mp4.
// Verifies FixedLengthStream Content-Length (non-chunked 206), cold full-span range,
// suffix/open/closed ranges, 416, empty-file suffix, unlisted-file fallback, HEAD,
// RFC 9110 §13.2.2 precondition precedence, downstream client abort, and asset-first manifests.
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';

const [base, site] = process.argv.slice(2);
assert.ok(base && site, 'Usage: node tools/video-range-worker-check.mjs <base-url> <site-dir>');

const sample = readFileSync(`${site}/video/sample.mp4`);
const unlisted = readFileSync(`${site}/video/unlisted.mp4`);
const manifest = readFileSync(`${site}/video/videos.json`);

function request(path, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(base + path, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

// 1. Cold full-span range (bytes=0-) on listed MP4: 206 with exact Content-Length (not chunked).
{
  const r = await request('/video/sample.mp4', { Range: 'bytes=0-' });
  assert.equal(r.status, 206, 'cold full-span status');
  assert.equal(r.headers['content-length'], String(sample.length), 'cold full-span Content-Length');
  assert.equal(r.headers['transfer-encoding'], undefined, '206 must not use chunked transfer-encoding');
  assert.equal(r.headers['content-range'], `bytes 0-${sample.length - 1}/${sample.length}`);
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.deepEqual(r.body, sample, 'cold full-span bytes');
}

// 2. Closed, open, suffix, and clamped ranges: 206 with non-chunked Content-Length and exact bytes.
const ranges = [
  ['bytes=0-1', 0, 1],
  ['bytes=0-1023', 0, 1023],
  ['bytes=65536-131071', 65536, 131071],
  [`bytes=${sample.length - 512}-`, sample.length - 512, sample.length - 1],
  ['bytes=-1024', sample.length - 1024, sample.length - 1],
  ['bytes=260000-9999999', 260000, sample.length - 1],
];
for (const [range, start, end] of ranges) {
  const r = await request('/video/sample.mp4', { Range: range });
  assert.equal(r.status, 206, `${range} status`);
  assert.equal(r.headers['content-length'], String(end - start + 1), `${range} Content-Length`);
  assert.equal(r.headers['transfer-encoding'], undefined, `${range} not chunked`);
  assert.equal(r.headers['content-range'], `bytes ${start}-${end}/${sample.length}`, `${range} Content-Range`);
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.deepEqual(r.body, sample.subarray(start, end + 1), `${range} bytes`);
}

// 3. Unsatisfiable ranges: 416 with Content-Range: bytes */<total> and Cache-Control preserved.
for (const range of [`bytes=${sample.length}-`, 'bytes=9999999-', 'bytes=500-100', 'bytes=-0']) {
  const r = await request('/video/sample.mp4', { Range: range });
  assert.equal(r.status, 416, `${range} status`);
  assert.equal(r.headers['content-range'], `bytes */${sample.length}`, `${range} Content-Range`);
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.equal(r.body.length, 0, `${range} empty body`);
}

// 4. HEAD (with and without Range) and full GET.
for (const headers of [{}, { Range: 'bytes=0-1023' }]) {
  const r = await request('/video/sample.mp4', headers, 'HEAD');
  assert.equal(r.status, 200, 'HEAD status');
  assert.equal(r.headers['content-length'], String(sample.length), 'HEAD Content-Length');
  assert.equal(r.headers['accept-ranges'], 'bytes');
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.equal(r.body.length, 0, 'HEAD empty body');
}
const full = await request('/video/sample.mp4');
assert.equal(full.status, 200, 'full GET status');
assert.equal(full.headers['content-length'], String(sample.length), 'full GET Content-Length');
assert.equal(full.headers['accept-ranges'], 'bytes');
assert.equal(full.headers['cache-control'], 'no-cache');
assert.deepEqual(full.body, sample, 'full GET bytes');
const etag = full.headers.etag;
assert.ok(etag, 'ETag present on workerd static asset');

// 5. RFC 9110 §13.2.2 conditional precedence and If-Range on real workerd.
{
  const r412 = await request('/video/sample.mp4', { 'If-Match': '"stale"', 'If-None-Match': etag, Range: 'bytes=0-9' });
  assert.equal(r412.status, 412, 'stale If-Match returns 412 before If-None-Match and Range');

  const rMatchStar = await request('/video/sample.mp4', { 'If-Match': '*', Range: 'bytes=0-9' });
  assert.equal(rMatchStar.status, 206, 'If-Match: * serves 206');

  for (const inm of [etag, '*', `"other", ${etag}`, `W/${etag}`]) {
    const r304 = await request('/video/sample.mp4', { 'If-None-Match': inm, Range: 'bytes=0-9' });
    assert.equal(r304.status, 304, `If-None-Match (${inm}) returns 304`);
    assert.equal(r304.headers['cache-control'], 'no-cache');
    assert.equal(r304.body.length, 0);
  }

  const rIfRangeOk = await request('/video/sample.mp4', { 'If-Range': etag, Range: 'bytes=0-9' });
  assert.equal(rIfRangeOk.status, 206, 'matching strong If-Range serves 206');
  assert.deepEqual(rIfRangeOk.body, sample.subarray(0, 10));

  for (const bad of ['"stale"', `W/${etag}`, 'Tue, 22 Dec 2026 10:00:00 GMT']) {
    const r200 = await request('/video/sample.mp4', { 'If-Range': bad, Range: 'bytes=0-9' });
    assert.equal(r200.status, 200, `If-Range (${bad}) falls back to full 200`);
    assert.equal(r200.headers['accept-ranges'], 'bytes');
    assert.deepEqual(r200.body, sample);
  }
}

// 6. Unlisted MP4 (absent from videos.json): cold full-span range and cold HEAD work via streaming count fallback.
{
  const r = await request('/video/unlisted.mp4', { Range: 'bytes=0-' });
  assert.equal(r.status, 206, 'unlisted cold full-span status');
  assert.equal(r.headers['content-length'], String(unlisted.length), 'unlisted Content-Length');
  assert.equal(r.headers['transfer-encoding'], undefined, 'unlisted 206 not chunked');
  assert.deepEqual(r.body, unlisted, 'unlisted bytes');

  const h = await request('/video/unlisted.mp4', {}, 'HEAD');
  assert.equal(h.status, 200);
  assert.equal(h.headers['content-length'], String(unlisted.length), 'unlisted HEAD Content-Length');
}

// 7. Empty MP4: bytes=-1 -> empty 200; bytes=0-0 -> 416 bytes */0.
{
  const r200 = await request('/video/empty.mp4', { Range: 'bytes=-1' });
  assert.equal(r200.status, 200, 'empty MP4 bytes=-1 returns 200');
  assert.equal(r200.headers['accept-ranges'], 'bytes');
  assert.equal(r200.body.length, 0);

  const r416 = await request('/video/empty.mp4', { Range: 'bytes=0-0' });
  assert.equal(r416.status, 416, 'empty MP4 bytes=0-0 returns 416');
  assert.equal(r416.headers['content-range'], 'bytes */0');
}

// 8. Downstream client cancellation: abort mid-stream and confirm the server stays healthy.
await new Promise((resolve, reject) => {
  const req = http.request(base + '/video/sample.mp4', { headers: { Range: 'bytes=0-' } }, (res) => {
    assert.equal(res.statusCode, 206);
    res.once('data', () => {
      req.destroy();
      resolve();
    });
  });
  req.on('error', (err) => {
    if (err.code === 'ECONNRESET') resolve();
    else reject(err);
  });
  req.end();
});
{
  const afterAbort = await request('/video/sample.mp4', { Range: 'bytes=0-15' });
  assert.equal(afterAbort.status, 206, 'server stays healthy after client abort');
  assert.deepEqual(afterAbort.body, sample.subarray(0, 16));
}

// 9. Video manifests stay asset-first (no Accept-Ranges added) and /mp/* stays unchanged.
for (const path of ['/video/videos.json', '/video/videos-just.json']) {
  const r = await request(path, { Range: 'bytes=0-9' });
  assert.equal(r.status, 200, `${path} status`);
  assert.equal(r.headers['accept-ranges'], undefined, `${path} remains asset-first`);
  assert.equal(r.headers['cache-control'], 'no-cache');
  assert.deepEqual(r.body, manifest);
}
const mp = await request('/mp/v1/mabou/world');
assert.equal(mp.status, 426, '/mp/* unchanged');

console.log('PASS workerd HTTP integration: non-chunked 206, cold full-span, suffix/open/closed, 416, empty, unlisted, HEAD, RFC 9110 preconditions, downstream abort and asset-first manifests');
