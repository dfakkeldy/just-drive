// Height and road tiles store numbers, not colours. A one-step change in red
// during canvas readback moves a vertex by 2.56 m before vertical exaggeration.
// Read the bake's non-interlaced, 8-bit RGB samples directly.
const SIDE = 257;

/** The page runs this, and the worker runs the same text (see startWorker). So it uses nothing from outside itself. */
async function decode(blob: Blob): Promise<Uint8ClampedArray> {
  const SIDE = 257;
  const paeth = (left: number, up: number, corner: number): number => {
    const a = Math.abs(up - corner), b = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner);
    return a <= b && a <= c ? left : b <= c ? up : corner;
  };
  const data = new DataView(await blob.arrayBuffer());
  if (data.byteLength < 33 || data.getUint32(0) !== 0x89504e47 || data.getUint32(4) !== 0x0d0a1a0a ||
      data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452 ||
      data.getUint32(16) !== SIDE || data.getUint32(20) !== SIDE ||
      data.getUint8(24) !== 8 || data.getUint8(25) !== 2 ||
      data.getUint16(26) !== 0 || data.getUint8(28) !== 0) throw Error('Unexpected terrain PNG format');

  // The IDAT chunks form a single zlib stream. The browser checks its checksum.
  const chunks: Uint8Array[] = [];
  let offset = 33;
  while (true) {
    if (offset + 12 > data.byteLength) throw Error('Truncated terrain PNG');
    const size = data.getUint32(offset), type = data.getUint32(offset + 4);
    if (offset + 12 + size > data.byteLength) throw Error('Truncated terrain PNG chunk');
    if (type === 0x49444154) chunks.push(new Uint8Array(data.buffer, offset + 8, size));
    if (type === 0x49454e44) break; // IEND
    offset += size + 12;
  }
  const stride = SIDE * 3;
  const raw = new Uint8Array((stride + 1) * SIDE);
  const reader = new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let count = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (count + value.length > raw.length) {
      await reader.cancel();
      throw Error('Oversized terrain PNG');
    }
    raw.set(value, count);
    count += value.length;
  }
  if (count !== raw.length) throw Error('Incomplete terrain PNG');

  // Undo the PNG row filters in place. Uint8Array addition wraps at 256.
  const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let row = 0, out = 0; row < raw.length; row += stride + 1) {
    const filter = raw[row];
    if (filter > 4) throw Error('Invalid terrain PNG filter');
    for (let i = row + 1; i <= row + stride; i++) {
      const left = i > row + 3 ? raw[i - 3] : 0;
      const up = row ? raw[i - stride - 1] : 0;
      if (filter === 1) raw[i] += left;
      if (filter === 2) raw[i] += up;
      if (filter === 3) raw[i] += (left + up) >> 1;
      if (filter === 4) raw[i] += paeth(left, up, row && i > row + 3 ? raw[i - stride - 4] : 0);
    }
    for (let i = row + 1; i <= row + stride; i += 3) {
      pixels[out++] = raw[i];
      pixels[out++] = raw[i + 1];
      pixels[out++] = raw[i + 2];
      pixels[out++] = 255;
    }
  }
  return pixels;
}

/** The worker's whole program. It says 'ready' only when it can unpack a tile. */
function tileWorker(read: typeof decode): void {
  const scope = self as unknown as { onmessage: (event: MessageEvent<{ id: number; blob: Blob }>) => void;
    postMessage: (message: unknown, transfer?: Transferable[]) => void; close: () => void };
  if (typeof DecompressionStream === 'undefined') return scope.close();
  scope.onmessage = async ({ data: { id, blob } }) => {
    let pixels: Uint8ClampedArray | undefined;
    try { pixels = await read(blob); } catch { /* No pixels: the page reads this tile itself and gets the error. */ }
    scope.postMessage({ id, pixels }, pixels ? [pixels.buffer as ArrayBuffer] : []);
  };
  scope.postMessage('ready');
}

// One worker for the life of the page. undefined: not started yet. null: there is none, and the page reads every tile.
let worker: Worker | null | undefined;
let program = '', ready = false, asked = 0, silent = 0, beat = 0, clock: ReturnType<typeof setInterval> | undefined;
// The tiles the worker has now. The page keeps each file until its answer, so no tile is lost with the worker.
const waiting = new Map<number, { blob: Blob; done: (pixels: Uint8ClampedArray | Promise<Uint8ClampedArray>) => void }>();

/** The worker failed. The page reads the tiles it still had, and every later one. */
function dropWorker(): void {
  worker?.terminate();
  worker = null; ready = false;
  URL.revokeObjectURL(program);
  clearInterval(clock); clock = undefined;
  const left = [...waiting.values()];
  waiting.clear();
  for (const { blob, done } of left) done(decode(blob));
}

/** Made from text, like the sidewalk worker: no file to download, to keep offline or to copy into a build. */
function startWorker(): void {
  try {
    program = URL.createObjectURL(new Blob([`(${tileWorker})(${decode})`], { type: 'text/javascript' }));
    worker = new Worker(program);
  } catch { dropWorker(); return; }
  worker.onmessage = ({ data }: MessageEvent<'ready' | { id: number; pixels?: Uint8ClampedArray }>) => {
    silent = 0;
    if (data === 'ready') { ready = true; URL.revokeObjectURL(program); return; }
    const tile = waiting.get(data.id);
    if (!tile) return;
    waiting.delete(data.id);
    if (data.pixels?.length === SIDE * SIDE * 4) tile.done(data.pixels);
    // A bad tile fails here too, with its own error. If the page can read it, the fault is the worker's.
    else tile.done(decode(tile.blob).then(pixels => { dropWorker(); return pixels; }));
  };
  // Unhandled, a worker's error goes on to the page, and page-state.ts would call it a failed start.
  worker.onerror = event => { event.preventDefault(); dropWorker(); };
  worker.onmessageerror = dropWorker;
}

function askWorker(blob: Blob): Promise<Uint8ClampedArray> {
  return new Promise(done => {
    const id = ++asked;
    waiting.set(id, { blob, done });
    // A worker can also stop without an error: give up after four seconds of silence with a tile waiting.
    // A late second hardly counts. The page itself was busy then, and Safari runs this clock before the answers that wait.
    if (clock === undefined) {
      beat = performance.now();
      clock = setInterval(() => {
        const late = performance.now() - beat > 1050;
        beat = performance.now();
        if (!waiting.size) { clearInterval(clock); clock = undefined; silent = 0; }
        else if ((silent += late ? 0.1 : 1) > 3) dropWorker();
      }, 1000);
    }
    try { worker!.postMessage({ id, blob }); } catch { dropWorker(); }
  });
}

let context: OffscreenCanvasRenderingContext2D | null = null;
export async function terrainPixels(blob: Blob): Promise<Uint8ClampedArray> {
  if (typeof window !== 'undefined' && window.DecompressionStream) {
    if (worker === undefined) startWorker();
    // Until the worker is ready the page reads the tiles, so a start never waits for a worker.
    return ready ? askWorker(blob) : decode(blob);
  }

  // Keep the bitmap reader for older browsers and non-browser image adapters.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = context ??= new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect?.(0, 0, SIDE, SIDE);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, SIDE, SIDE).data;
}
