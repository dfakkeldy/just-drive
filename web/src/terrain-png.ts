// Height and road tiles store numbers, not colours. A one-step change in red
// during canvas readback moves a vertex by 2.56 m before vertical exaggeration.
// Read the bake's non-interlaced, 8-bit RGB samples directly.
const SIDE = 257;

function paeth(left: number, up: number, corner: number): number {
  const a = Math.abs(up - corner), b = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

async function decode(blob: Blob): Promise<Uint8ClampedArray> {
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

let context: OffscreenCanvasRenderingContext2D | null = null;
export async function terrainPixels(blob: Blob): Promise<Uint8ClampedArray> {
  if (typeof window !== 'undefined' && window.DecompressionStream) return decode(blob);

  // Keep the bitmap reader for older browsers and non-browser image adapters.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = context ??= new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect?.(0, 0, SIDE, SIDE);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, SIDE, SIDE).data;
}
