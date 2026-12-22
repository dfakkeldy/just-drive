// Byte-range responses (RFC 9110 sections 13 and 14) for static /video/*.mp4 assets.
// Cloudflare Workers static assets answer Range requests with 200 and the whole file,
// which breaks <video> playback on iOS Safari. This module evaluates conditional
// preconditions and slices the asset stream into a 206 Partial Content response
// without buffering the whole file in memory.

export type ByteRangeResult =
  | { kind: 'ignore' }
  | { kind: 'unsatisfiable' }
  | { kind: 'range'; start: number; end: number };

type ParsedSpec =
  | { kind: 'closed'; start: number; end: number }
  | { kind: 'open'; start: number }
  | { kind: 'suffix'; length: number };

const CONDITIONAL_AND_RANGE_HEADERS = [
  'Range',
  'If-Range',
  'If-Match',
  'If-None-Match',
  'If-Modified-Since',
  'If-Unmodified-Since',
] as const;

const MANIFEST_PATHS = ['/video/videos.json', '/video/videos-just.json'] as const;
const MAX_KNOWN_SIZES = 32;
const knownSizes = new Map<string, number>();

function sizeCacheKey(pathname: string, etag: string | null): string | null {
  const tag = etag?.trim();
  if (!tag || tag.startsWith('W/')) return null;
  return `${pathname}\0${tag}`;
}

function rememberSize(key: string | null, total: number): void {
  if (!key) return;
  if (knownSizes.size >= MAX_KNOWN_SIZES && !knownSizes.has(key)) {
    const oldest = knownSizes.keys().next().value;
    if (oldest !== undefined) knownSizes.delete(oldest);
  }
  knownSizes.set(key, total);
}

function parseSpec(header: string): ParsedSpec | null {
  const trimmed = header.trim();
  if (!/^bytes=/i.test(trimmed)) return null;
  const spec = trimmed.slice(6);
  // Multi-range requests (comma-separated) are ignored so the client gets the full 200 response.
  if (!spec || spec.includes(',')) return null;
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;
  if (!startStr) return { kind: 'suffix', length: Number(endStr) };
  const start = Number(startStr);
  if (!endStr) return { kind: 'open', start };
  return { kind: 'closed', start, end: Number(endStr) };
}

function resolveSpec(spec: ParsedSpec, total: number): ByteRangeResult {
  if (spec.kind === 'suffix') {
    if (spec.length === 0) return { kind: 'unsatisfiable' };
    // RFC 9110 §§14.1.2-14.2: a nonzero suffix on an empty representation has no valid 206 byte range,
    // so ignore Range and return an empty 200 response.
    if (total <= 0) return { kind: 'ignore' };
    return { kind: 'range', start: Math.max(0, total - spec.length), end: total - 1 };
  }
  if (spec.kind === 'open') {
    if (spec.start >= total) return { kind: 'unsatisfiable' };
    return { kind: 'range', start: spec.start, end: total - 1 };
  }
  if (spec.start > spec.end || spec.start >= total) return { kind: 'unsatisfiable' };
  return { kind: 'range', start: spec.start, end: Math.min(spec.end, total - 1) };
}

export function parseByteRange(header: string, total: number): ByteRangeResult {
  const spec = parseSpec(header);
  return spec ? resolveSpec(spec, total) : { kind: 'ignore' };
}

function parseETagList(header: string): '*' | string[] {
  const trimmed = header.trim();
  if (trimmed === '*') return '*';
  const tags: string[] = [];
  const re = /(?:W\/)?"[^"]*"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(trimmed)) !== null) tags.push(m[0]);
  return tags;
}

function etagListMatches(header: string, assetEtag: string | null, strong: boolean): boolean {
  const parsed = parseETagList(header);
  if (parsed === '*') return true;
  if (!assetEtag) return false;
  if (strong) {
    if (assetEtag.startsWith('W/')) return false;
    return parsed.some((tag) => !tag.startsWith('W/') && tag === assetEtag);
  }
  const assetOpaque = assetEtag.startsWith('W/') ? assetEtag.slice(2) : assetEtag;
  return parsed.some((tag) => (tag.startsWith('W/') ? tag.slice(2) : tag) === assetOpaque);
}

const DAYS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6,
};
const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};
const IMF_DATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d{2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/;
const RFC850_DATE = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/;
const ASCTIME_DATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (?: (\d)|(\d{2})) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/;

// Strict RFC 9110 §5.6.7 HTTP-date parser (IMF-fixdate, obsolete RFC 850, and asctime).
function parseHttpDateSeconds(value: string | null): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  let dayName: string, year: number, monthName: string, day: number, hour: number, min: number, sec: number;
  let rfc850 = false;
  let m = IMF_DATE.exec(trimmed);
  if (m) {
    dayName = m[1]; day = Number(m[2]); monthName = m[3]; year = Number(m[4]);
    hour = Number(m[5]); min = Number(m[6]); sec = Number(m[7]);
  } else if ((m = RFC850_DATE.exec(trimmed))) {
    rfc850 = true;
    dayName = m[1]; day = Number(m[2]); monthName = m[3]; year = Number(m[4]);
    hour = Number(m[5]); min = Number(m[6]); sec = Number(m[7]);
  } else if ((m = ASCTIME_DATE.exec(trimmed))) {
    dayName = m[1]; monthName = m[2]; day = Number(m[3] ?? m[4]);
    hour = Number(m[5]); min = Number(m[6]); sec = Number(m[7]); year = Number(m[8]);
  } else {
    return null;
  }
  const month = MONTHS[monthName];
  const expectedDay = DAYS[dayName];
  if (month === undefined || expectedDay === undefined || day < 1 || day > 31 || hour > 23 || min > 59 || sec > 60) {
    return null;
  }
  const clampedSec = sec === 60 ? 59 : sec;
  const leapOffset = sec === 60 ? 1 : 0;
  if (rfc850) {
    const now = new Date();
    const baseYear = Math.floor(now.getUTCFullYear() / 100) * 100 + year;
    const fiftyAhead = Date.UTC(
      now.getUTCFullYear() + 50,
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
    );
    const candidate = Date.UTC(baseYear, month, day, hour, min, clampedSec) + leapOffset * 1000;
    if (candidate > fiftyAhead) year = baseYear - 100;
    else if (Date.UTC(baseYear + 100, month, day, hour, min, clampedSec) + leapOffset * 1000 <= fiftyAhead) year = baseYear + 100;
    else year = baseYear;
  }
  const ms = Date.UTC(year, month, day, hour, min, clampedSec);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month ||
    check.getUTCDate() !== day ||
    check.getUTCDay() !== expectedDay
  ) {
    return null;
  }
  return Math.floor(ms / 1000) + leapOffset;
}

// RFC 9110 §13.2.2 precondition evaluation order for GET and HEAD.
function evaluatePreconditions(request: Request, asset: Response): 304 | 412 | null {
  const etag = asset.headers.get('ETag')?.trim() ?? null;
  const lastModified = parseHttpDateSeconds(asset.headers.get('Last-Modified'));

  const ifMatch = request.headers.get('If-Match');
  if (ifMatch !== null) {
    if (!etagListMatches(ifMatch, etag, true)) return 412;
  } else {
    const ius = parseHttpDateSeconds(request.headers.get('If-Unmodified-Since'));
    if (ius !== null && lastModified !== null && lastModified > ius) return 412;
  }

  const ifNoneMatch = request.headers.get('If-None-Match');
  if (ifNoneMatch !== null) {
    if (etagListMatches(ifNoneMatch, etag, false)) return 304;
  } else {
    const ims = parseHttpDateSeconds(request.headers.get('If-Modified-Since'));
    if (ims !== null && lastModified !== null && lastModified <= ims) return 304;
  }

  return null;
}

function ifRangeMatches(ifRange: string, asset: Response): boolean {
  const value = ifRange.trim();
  if (!value) return true;
  // RFC 9110 §13.1.5: strong entity-tag comparison only. Date validators are treated as
  // non-matching because static asset responses do not establish strong Last-Modified dates.
  if (!value.startsWith('"')) return false;
  const etag = asset.headers.get('ETag')?.trim();
  return !!etag && !etag.startsWith('W/') && value === etag;
}

function sliceStream(body: ReadableStream<Uint8Array>, start: number, end: number): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let offset = 0;
  let closed = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (offset <= end && !closed) {
        const { done, value } = await reader.read();
        if (closed) return;
        if (done) {
          closed = true;
          controller.close();
          return;
        }
        if (value.byteLength === 0) continue;
        const chunkStart = offset;
        const chunkEnd = offset + value.byteLength - 1;
        offset += value.byteLength;
        if (chunkEnd < start) continue;
        const from = Math.max(0, start - chunkStart);
        const to = Math.min(value.byteLength, end - chunkStart + 1);
        controller.enqueue(from === 0 && to === value.byteLength ? value : value.subarray(from, to));
        if (offset > end) {
          closed = true;
          controller.close();
          await reader.cancel().catch(() => {});
        }
        return;
      }
      if (!closed) {
        closed = true;
        controller.close();
        await reader.cancel().catch(() => {});
      }
    },
    async cancel(reason) {
      closed = true;
      await reader.cancel(reason).catch(() => {});
    },
  });
}

function toFixedLengthBody(stream: ReadableStream<Uint8Array>, length: number): ReadableStream<Uint8Array> {
  // workerd ignores a manual Content-Length header on a plain ReadableStream and switches to chunked encoding.
  if (typeof FixedLengthStream !== 'function') return stream;
  const { readable, writable } = new FixedLengthStream(length);
  stream.pipeTo(writable).catch(() => {});
  return readable;
}

async function countStream(body: ReadableStream<Uint8Array> | null): Promise<number> {
  if (!body) return 0;
  const reader = body.getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  return total;
}

// Look up the build's verified MP4 byte size from /video/videos*.json when ASSETS omits Content-Length,
// so cold range probes and HEAD requests never scan or buffer a 21 MB video body.
async function manifestSize(assets: Fetcher, requestUrl: string, pathname: string): Promise<number | undefined> {
  const file = pathname.slice('/video/'.length);
  for (const manifestPath of MANIFEST_PATHS) {
    let res: Response;
    try {
      res = await assets.fetch(new Request(new URL(manifestPath, requestUrl)));
    } catch {
      continue;
    }
    if (res.status !== 200) {
      await res.body?.cancel().catch(() => {});
      continue;
    }
    try {
      const parsed = JSON.parse(await res.text()) as { films?: Array<{ file?: unknown; bytes?: unknown }> };
      if (!Array.isArray(parsed.films)) continue;
      for (const film of parsed.films) {
        if (film?.file === file && typeof film.bytes === 'number' && Number.isInteger(film.bytes) && film.bytes >= 0) {
          return film.bytes;
        }
      }
    } catch {
      continue;
    }
  }
  return undefined;
}

function preconditionResponse(status: 304 | 412, asset: Response): Response {
  const headers = new Headers();
  const names = status === 304 ? ['ETag', 'Cache-Control', 'Last-Modified', 'Vary', 'Expires'] : ['Cache-Control'];
  for (const name of names) {
    const value = asset.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(null, { status, headers });
}

function unsatisfiable(total: number, asset: Response): Response {
  const headers = new Headers();
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes */${total}`);
  const cacheControl = asset.headers.get('Cache-Control');
  if (cacheControl) headers.set('Cache-Control', cacheControl);
  const etag = asset.headers.get('ETag');
  if (etag) headers.set('ETag', etag);
  return new Response(null, { status: 416, headers });
}

function fullResponse(asset: Response): Response {
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges', 'bytes');
  return new Response(asset.body, { status: 200, headers });
}

function stripRequest(request: Request): Request {
  const needsStrip = CONDITIONAL_AND_RANGE_HEADERS.some((name) => request.headers.has(name));
  if (!needsStrip) return request;
  const headers = new Headers(request.headers);
  for (const name of CONDITIONAL_AND_RANGE_HEADERS) headers.delete(name);
  return new Request(request.url, { method: request.method, headers });
}

export async function videoRange(request: Request, assets: Fetcher): Promise<Response> {
  const assetRequest = stripRequest(request);
  const asset = await assets.fetch(assetRequest);
  if (asset.status !== 200) return asset;

  const precondition = evaluatePreconditions(request, asset);
  if (precondition !== null) {
    await asset.body?.cancel().catch(() => {});
    return preconditionResponse(precondition, asset);
  }

  const pathname = new URL(request.url).pathname;
  const cacheKey = sizeCacheKey(pathname, asset.headers.get('ETag'));
  const contentLength = asset.headers.get('Content-Length')?.trim() ?? '';
  const hasLength = /^\d+$/.test(contentLength);

  if (request.method === 'HEAD') {
    const headers = new Headers(asset.headers);
    headers.set('Accept-Ranges', 'bytes');
    await asset.body?.cancel().catch(() => {});
    if (!hasLength) {
      let total = cacheKey ? knownSizes.get(cacheKey) : undefined;
      if (total === undefined) {
        total = await manifestSize(assets, request.url, pathname);
        if (total !== undefined) rememberSize(cacheKey, total);
      }
      if (total === undefined) {
        const full = await assets.fetch(new Request(assetRequest.url, { method: 'GET', headers: assetRequest.headers }));
        if (full.status === 200) {
          const fullLen = full.headers.get('Content-Length')?.trim() ?? '';
          if (/^\d+$/.test(fullLen)) {
            await full.body?.cancel().catch(() => {});
            total = Number(fullLen);
          } else {
            total = await countStream(full.body);
          }
          rememberSize(sizeCacheKey(pathname, full.headers.get('ETag')), total);
        } else {
          await full.body?.cancel().catch(() => {});
        }
      }
      if (total !== undefined) headers.set('Content-Length', String(total));
    }
    return new Response(null, { status: 200, headers });
  }

  const rangeHeader = request.headers.get('Range');
  if (!rangeHeader || asset.headers.has('Content-Encoding')) {
    return fullResponse(asset);
  }
  const ifRange = request.headers.get('If-Range');
  if (ifRange && !ifRangeMatches(ifRange, asset)) {
    return fullResponse(asset);
  }

  const spec = parseSpec(rangeHeader);
  if (!spec) return fullResponse(asset);

  let total = hasLength ? Number(contentLength) : (cacheKey ? knownSizes.get(cacheKey) : undefined);
  let source = asset;
  if (total === undefined) {
    total = await manifestSize(assets, request.url, pathname);
    if (total !== undefined) rememberSize(cacheKey, total);
  }
  if (total === undefined) {
    // Fallback when neither Content-Length nor a manifest provides the size: count bytes without buffering.
    total = await countStream(asset.body);
    rememberSize(cacheKey, total);
    const parsed = resolveSpec(spec, total);
    if (parsed.kind === 'unsatisfiable') return unsatisfiable(total, asset);
    if (parsed.kind === 'ignore') {
      const headers = new Headers(asset.headers);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Content-Length', String(total));
      return new Response(total === 0 ? null : (await assets.fetch(assetRequest)).body, { status: 200, headers });
    }
    source = await assets.fetch(assetRequest);
    if (source.status !== 200) return source;
  }

  const parsed = resolveSpec(spec, total);
  if (parsed.kind === 'unsatisfiable') {
    await source.body?.cancel().catch(() => {});
    return unsatisfiable(total, source);
  }
  if (parsed.kind === 'ignore') return fullResponse(source);
  const length = parsed.end - parsed.start + 1;
  const headers = new Headers(source.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${parsed.start}-${parsed.end}/${total}`);
  headers.set('Content-Length', String(length));
  const body = source.body ? toFixedLengthBody(sliceStream(source.body, parsed.start, parsed.end), length) : null;
  return new Response(body, { status: 206, headers });
}
