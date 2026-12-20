/**
 * Restores the pre-priority nearest-centreline road field at mixed-class junctions
 * when loading baked .r.png tiles in the 1884 era. Modern mode never calls this.
 *
 * Keeps Mabou 1884 and Judique 1884 road fields and contact surfaces byte-identical
 * after the road-junction field delta (#1705) is installed, including where a rail
 * trail (removed in 1884) or wider modern highway claims pixels from a track.
 */

export interface EraRawRoad {
  readonly kind: number;
  readonly halfWidth: number;
  readonly bridge: boolean;
  readonly washboard?: boolean;
  readonly pavement?: string;
  readonly sources?: readonly unknown[];
  readonly pts: readonly (readonly [number, number])[];
}

export interface EraRoadSource {
  readonly roads: readonly EraRawRoad[];
  readonly bridgeSpans?: readonly EraRawRoad[];
}

export type EraRoadRestore = (
  road: Uint8ClampedArray,
  e0: number,
  n0: number,
  size: number,
  dScale: number,
  wScale: number,
  zero: number,
) => void;

const CLASS_RANK = [0, 5, 4, 3, 1, 2];
const CLAIM_MARGIN = 0.75;
const REACH = 12.7;
const REACH2 = REACH * REACH;
const BIN_SIZE = 128;
const TILE_SAMPLES = 257;
const PAVEMENT_FLAGS: Readonly<Record<string, number>> = {
  'double-yellow': 64,
  worn: 128,
  gravel: 64,
  'lane-paint': 64,
};

/** IEEE-754 round-to-nearest-even, matching numpy.rint in pipeline/25_bake_road_fields.py. */
function rint(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return (f & 1) === 0 ? f : f + 1;
}

export function createEraRoadRestore(data: EraRoadSource): EraRoadRestore {
  const network: EraRawRoad[] = [...(data.bridgeSpans ?? []), ...data.roads];
  let count = 0;
  for (const road of network) {
    const pts = road.pts;
    for (let k = 0; k < pts.length - 1; k++) {
      if (pts[k][0] !== pts[k + 1][0] || pts[k][1] !== pts[k + 1][1]) count++;
    }
  }
  if (count === 0) return () => {};

  const ax = new Float64Array(count);
  const ay = new Float64Array(count);
  const bx = new Float64Array(count);
  const by = new Float64Array(count);
  const hw = new Float64Array(count);
  const claim2 = new Float64Array(count);
  const loX = new Float64Array(count);
  const loY = new Float64Array(count);
  const hiX = new Float64Array(count);
  const hiY = new Float64Array(count);
  const flags = new Uint8Array(count);
  const ranks = new Uint8Array(count);
  const bridges = new Uint8Array(count);
  const overlays = new Uint8Array(count);
  let hasOverlays = false;

  let idx = 0;
  for (const road of network) {
    let f = (road.kind & 15) | (road.bridge ? 16 : 0) | (road.washboard ? 32 : 0);
    if (road.pavement && Object.hasOwn(PAVEMENT_FLAGS, road.pavement)) f |= PAVEMENT_FLAGS[road.pavement];
    const isBridge = road.bridge ? 1 : 0;
    const isOverlay = road.sources && road.sources.length > 0 && road.bridge ? 1 : 0;
    if (isOverlay) hasOverlays = true;
    const rank = CLASS_RANK[f & 15] ?? 0;
    const c2 = (road.halfWidth + CLAIM_MARGIN) * (road.halfWidth + CLAIM_MARGIN);
    const pts = road.pts;
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = pts[k], p1 = pts[k + 1];
      if (p0[0] === p1[0] && p0[1] === p1[1]) continue;
      ax[idx] = p0[0]; ay[idx] = p0[1];
      bx[idx] = p1[0]; by[idx] = p1[1];
      hw[idx] = road.halfWidth;
      claim2[idx] = c2;
      loX[idx] = p0[0] < p1[0] ? p0[0] : p1[0];
      hiX[idx] = p0[0] > p1[0] ? p0[0] : p1[0];
      loY[idx] = p0[1] < p1[1] ? p0[1] : p1[1];
      hiY[idx] = p0[1] > p1[1] ? p0[1] : p1[1];
      flags[idx] = f;
      ranks[idx] = rank;
      bridges[idx] = isBridge;
      overlays[idx] = isOverlay;
      idx++;
    }
  }

  const bins = new Map<string, number[]>();
  for (let n = 0; n < count; n++) {
    const i0 = Math.floor(loX[n] / BIN_SIZE), i1 = Math.floor(hiX[n] / BIN_SIZE);
    const j0 = Math.floor(loY[n] / BIN_SIZE), j1 = Math.floor(hiY[n] / BIN_SIZE);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const key = `${i},${j}`;
        let list = bins.get(key);
        if (!list) { list = []; bins.set(key, list); }
        list.push(n);
      }
    }
  }

  const seen = new Uint32Array(count);
  let stamp = 0;
  function query(x0: number, y0: number, x1: number, y1: number, out: number[]): void {
    out.length = 0;
    stamp++;
    const i0 = Math.floor(x0 / BIN_SIZE), i1 = Math.floor(x1 / BIN_SIZE);
    const j0 = Math.floor(y0 / BIN_SIZE), j1 = Math.floor(y1 / BIN_SIZE);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const list = bins.get(`${i},${j}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const n = list[k];
          if (seen[n] === stamp) continue;
          seen[n] = stamp;
          if (hiX[n] >= x0 && loX[n] <= x1 && hiY[n] >= y0 && loY[n] <= y1) out.push(n);
        }
      }
    }
    if (out.length > 1) out.sort((u, v) => u - v);
  }

  // Only non-bridge higher-class segments near a lower-class segment can change pixels.
  const scratchIds: number[] = [];
  const boxList: number[] = [];
  for (let n = 0; n < count; n++) {
    if (bridges[n] || ranks[n] <= 1) continue;
    const cm = hw[n] + CLAIM_MARGIN;
    const pad = cm + REACH;
    query(loX[n] - pad, loY[n] - pad, hiX[n] + pad, hiY[n] + pad, scratchIds);
    let lowerNear = false;
    for (let k = 0; k < scratchIds.length; k++) {
      if (ranks[scratchIds[k]] < ranks[n]) { lowerNear = true; break; }
    }
    if (!lowerNear) continue;
    boxList.push(loX[n] - cm, loY[n] - cm, hiX[n] + cm, hiY[n] + cm);
  }
  const boxes = new Float64Array(boxList);
  if (boxes.length === 0) return () => {};

  function segD2(ex: number, ny: number, n: number): number {
    const dx = bx[n] - ax[n], dy = by[n] - ay[n];
    let t = ((ex - ax[n]) * dx + (ny - ay[n]) * dy) / (dx * dx + dy * dy);
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const rx = ex - ax[n] - t * dx, ry = ny - ay[n] - t * dy;
    return rx * rx + ry * ry;
  }

  const pixelIds: number[] = [];

  return function restoreTile(
    road: Uint8ClampedArray,
    e0: number,
    n0: number,
    size: number,
    dScale: number,
    wScale: number,
    zero: number,
  ): void {
    const e1 = e0 + size;
    const n1 = n0 - size;
    const mpp = size / (TILE_SAMPLES - 1);
    const invD = 1 / dScale;
    const invW = 1 / wScale;

    for (let bi = 0; bi < boxes.length; bi += 4) {
      const bx0 = boxes[bi], by0 = boxes[bi + 1], bx1 = boxes[bi + 2], by1 = boxes[bi + 3];
      if (bx1 < e0 || bx0 > e1 || by1 < n1 || by0 > n0) continue;
      const a0 = Math.max(0, Math.floor((bx0 - e0) / mpp));
      const a1 = Math.min(TILE_SAMPLES - 1, Math.ceil((bx1 - e0) / mpp));
      const b0 = Math.max(0, Math.floor((n0 - by1) / mpp));
      const b1 = Math.min(TILE_SAMPLES - 1, Math.ceil((n0 - by0) / mpp));
      if (a0 > a1 || b0 > b1) continue;

      query(
        e0 + a0 * mpp - REACH,
        n0 - b1 * mpp - REACH,
        e0 + a1 * mpp + REACH,
        n0 - b0 * mpp + REACH,
        pixelIds,
      );
      if (pixelIds.length < 2) continue;

      for (let b = b0; b <= b1; b++) {
        const ny = n0 - b * mpp;
        const row = b * TILE_SAMPLES;
        for (let a = a0; a <= a1; a++) {
          const k4 = (row + a) * 4;
          if ((road[k4 + 2] & 16) !== 0) continue;
          const ex = e0 + a * mpp;

          let best = REACH2;
          let winner = count;
          let maxRank = 0;
          let claimBest = REACH2;
          let claimWin = count;

          for (let k = 0; k < pixelIds.length; k++) {
            const n = pixelIds[k];
            const dx0 = loX[n] - ex, dx1 = ex - hiX[n];
            const dx = dx0 > 0 ? dx0 : dx1 > 0 ? dx1 : 0;
            const dy0 = loY[n] - ny, dy1 = ny - hiY[n];
            const dy = dy0 > 0 ? dy0 : dy1 > 0 ? dy1 : 0;
            const boxD2 = dx * dx + dy * dy;
            const rn = ranks[n];
            const mayWin = boxD2 <= best;
            const mayClaim = !bridges[n] && rn > 1 && boxD2 <= claim2[n] && maxRank <= rn;
            if (!mayWin && !mayClaim) continue;

            const d = segD2(ex, ny, n);
            if (mayWin) {
              let take = d < best || (d === best && n < winner);
              if (hasOverlays) {
                const close = Math.abs(Math.sqrt(d) - Math.sqrt(best)) <= 0.01;
                const was = winner < count && overlays[winner] === 1;
                const isOv = overlays[n] === 1;
                take = (take && !(close && was && !isOv)) || (close && isOv && !was);
              }
              if (take) { best = d; winner = n; }
            }
            if (mayClaim && d <= claim2[n]) {
              if (rn > maxRank || (rn === maxRank && (d < claimBest || (d === claimBest && n < claimWin)))) {
                maxRank = rn;
                claimBest = d;
                claimWin = n;
              }
            }
          }

          if (winner >= count || bridges[winner] || maxRank <= ranks[winner]) continue;

          // Match exact AFTER pixel triple before restoring exact PRIOR pixel triple.
          const ac = (bx[claimWin] - ax[claimWin]) * (ny - ay[claimWin]) - (by[claimWin] - ay[claimWin]) * (ex - ax[claimWin]);
          const asigned = Math.sqrt(claimBest) * (ac > 0 ? -1 : 1);
          const ar = Math.max(1, Math.min(255, rint(asigned * invD) + zero));
          const ag = Math.max(0, Math.min(255, rint(hw[claimWin] * invW)));
          const ab = flags[claimWin];
          if (road[k4] !== ar || road[k4 + 1] !== ag || road[k4 + 2] !== ab) continue;

          const pc = (bx[winner] - ax[winner]) * (ny - ay[winner]) - (by[winner] - ay[winner]) * (ex - ax[winner]);
          const psigned = Math.sqrt(best) * (pc > 0 ? -1 : 1);
          const pr = Math.max(1, Math.min(255, rint(psigned * invD) + zero));
          const pg = Math.max(0, Math.min(255, rint(hw[winner] * invW)));
          const pb = flags[winner];
          road[k4] = pr;
          road[k4 + 1] = pg;
          road[k4 + 2] = pb;
        }
      }
    }
  };
}
