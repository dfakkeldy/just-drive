import { AREAS } from './area';
import type { AreaCrossing } from './area-crossings-rules';
import type { Manifest, NeighbourTileSource, Terrain } from './terrain';

export interface BorrowedTileEntry {
  readonly level: number;
  readonly i: number;
  readonly j: number;
  readonly source: NeighbourTileSource;
}

export interface ExtraRootCoord {
  readonly level: number;
  readonly i: number;
  readonly j: number;
}

export interface NeighbourRoadPolyline {
  readonly to: string;
  readonly kind: number;
  readonly pts: readonly (readonly [number, number])[];
}

export interface SelectedNeighbourStrip {
  readonly entries: readonly BorrowedTileEntry[];
  readonly roots: readonly ExtraRootCoord[];
}

const DEG_TO_RAD = Math.PI / 180;
const MANIFEST_TRIGGER_DIST = 1500;
const PENDING_WAIT_DIST = 1200;
const ROADS_PREFETCH_DIST = 850;
const ARRIVAL_PREFETCH_DIST = 650;
const FETCH_TIMEOUT_MS = 10_000;
const RETRY_DELAYS_MS = [3_000, 8_000, 20_000] as const;

async function fetchTextWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<string | null> {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return null;
    const body = await res.text();
    return body.trimStart().startsWith('<') ? null : body;
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function pointToBoxDist(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
  const dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0;
  return Math.hypot(dx, dy);
}

/**
 * Select the strip of fine tiles (L5..L8, plus L4 extra roots when outside the current 0/0_0 box)
 * from `nbrManifest` that continue the land and roads past `curManifest`'s mid edge around `crossings`.
 * Never overwrites any tile key already present in `curManifest.levels`.
 */
export function selectNeighbourStripTiles(
  curManifest: Pick<Manifest, 'origin' | 'size' | 'levels' | 'mid'>,
  nbrManifest: Pick<Manifest, 'origin' | 'size' | 'levels' | 'roads' | 'height' | 'canopy'>,
  nbrBase: string,
  crossings: readonly AreaCrossing[],
): SelectedNeighbourStrip {
  if (!crossings.length || curManifest.size !== nbrManifest.size) {
    return { entries: [], roots: [] };
  }
  const curExists = new Set<string>();
  for (const [lv, names] of Object.entries(curManifest.levels)) {
    for (const n of names) curExists.add(`${lv}/${n}`);
  }
  const nbrExists = new Map<number, Set<string>>();
  for (const [lvStr, names] of Object.entries(nbrManifest.levels)) {
    const lv = Number(lvStr);
    if (Number.isInteger(lv)) nbrExists.set(lv, new Set(names));
  }
  const nbrRoads = new Map<number, Set<string>>();
  for (const [lvStr, names] of Object.entries(nbrManifest.roads?.levels ?? {})) {
    const lv = Number(lvStr);
    if (Number.isInteger(lv)) nbrRoads.set(lv, new Set(names));
  }

  const heightScale = nbrManifest.height.scale;
  const heightOffset = nbrManifest.height.offset;
  const canopyScale = nbrManifest.canopy.scale;
  const roadDistanceScale = nbrManifest.roads?.encoding.distance ?? 0.1;
  const roadHalfWidthScale = nbrManifest.roads?.encoding.halfWidth ?? 0.05;
  const roadZero = nbrManifest.roads?.encoding.signed ? (nbrManifest.roads.encoding.zero ?? 128) : 0;

  const anchors = crossings.map((c) => {
    const h = c.gateHeading * DEG_TO_RAD;
    const ux = Math.sin(h), un = Math.cos(h);
    return {
      gE: c.gateE, gN: c.gateN,
      a1E: c.gateE + ux * 350, a1N: c.gateN + un * 350,
      a2E: c.gateE + ux * 750, a2N: c.gateN + un * 750,
    };
  });

  const selected = new Map<string, BorrowedTileEntry>();
  const addFromNeighbour = (lv: number, ni: number, nj: number): { ci: number; cj: number } | null => {
    const tileSize = curManifest.size / (2 ** lv);
    const offI = (nbrManifest.origin[0] - curManifest.origin[0]) / tileSize;
    const offJ = (curManifest.origin[1] - nbrManifest.origin[1]) / tileSize;
    if (Math.abs(offI - Math.round(offI)) > 1e-6 || Math.abs(offJ - Math.round(offJ)) > 1e-6) return null;
    const ci = ni + Math.round(offI);
    const cj = nj + Math.round(offJ);
    const key = `${lv}/${ci}_${cj}`;
    if (curExists.has(key)) return { ci, cj };
    if (selected.has(key)) return { ci, cj };
    const nKey = `${ni}_${nj}`;
    if (!nbrExists.get(lv)?.has(nKey)) return null;
    selected.set(key, {
      level: lv,
      i: ci,
      j: cj,
      source: {
        base: nbrBase,
        level: lv,
        i: ni,
        j: nj,
        hasRoad: !!nbrRoads.get(lv)?.has(nKey),
        heightScale,
        heightOffset,
        canopyScale,
        roadDistanceScale,
        roadHalfWidthScale,
        roadZero,
      },
    });
    return { ci, cj };
  };

  const radii: Record<number, { g: number; a1: number; a2: number }> = {
    8: { g: 680, a1: 520, a2: 0 },
    7: { g: 1050, a1: 850, a2: 650 },
    6: { g: 1650, a1: 1450, a2: 1200 },
    5: { g: 2200, a1: 2000, a2: 1800 },
  };

  for (const lv of [8, 7, 6, 5]) {
    const names = nbrManifest.levels[String(lv)];
    if (!names?.length) continue;
    const tileSize = curManifest.size / (2 ** lv);
    const r = radii[lv];
    for (const nKey of names) {
      const sep = nKey.indexOf('_');
      const ni = Number(nKey.slice(0, sep));
      const nj = Number(nKey.slice(sep + 1));
      const e0 = nbrManifest.origin[0] + ni * tileSize;
      const n1 = nbrManifest.origin[1] - nj * tileSize;
      const e1 = e0 + tileSize;
      const n0 = n1 - tileSize;
      let near = false;
      for (const a of anchors) {
        if (
          pointToBoxDist(a.gE, a.gN, e0, n0, e1, n1) <= r.g
          || pointToBoxDist(a.a1E, a.a1N, e0, n0, e1, n1) <= r.a1
          || (r.a2 > 0 && pointToBoxDist(a.a2E, a.a2N, e0, n0, e1, n1) <= r.a2)
        ) {
          near = true;
          break;
        }
      }
      if (!near) continue;
      addFromNeighbour(lv, ni, nj);
    }
  }

  // Ancestor closure: every borrowed tile at L8..L6 must have its L7..L5 parent present so visit() reaches it.
  for (const lv of [8, 7, 6]) {
    const tileSize = curManifest.size / (2 ** (lv - 1));
    const offI = Math.round((nbrManifest.origin[0] - curManifest.origin[0]) / tileSize);
    const offJ = Math.round((curManifest.origin[1] - nbrManifest.origin[1]) / tileSize);
    for (const entry of [...selected.values()]) {
      if (entry.level !== lv) continue;
      const pi = Math.floor(entry.i / 2);
      const pj = Math.floor(entry.j / 2);
      const pKey = `${lv - 1}/${pi}_${pj}`;
      if (curExists.has(pKey) || selected.has(pKey)) continue;
      addFromNeighbour(lv - 1, pi - offI, pj - offJ);
    }
  }

  // Extra roots for tiles falling outside the current area's 0/0_0 root (for example Judique's south edge N < 5070564).
  const rootMap = new Map<string, ExtraRootCoord>();
  const l4Size = curManifest.size / 16;
  const off4I = Math.round((nbrManifest.origin[0] - curManifest.origin[0]) / l4Size);
  const off4J = Math.round((curManifest.origin[1] - nbrManifest.origin[1]) / l4Size);
  for (const entry of [...selected.values()]) {
    if (entry.level !== 5) continue;
    if (entry.i >= 0 && entry.i < 32 && entry.j >= 0 && entry.j < 32) continue;
    const p4i = Math.floor(entry.i / 2);
    const p4j = Math.floor(entry.j / 2);
    const added = addFromNeighbour(4, p4i - off4I, p4j - off4J);
    if (added) {
      rootMap.set(`4/${p4i}_${p4j}`, { level: 4, i: p4i, j: p4j });
    } else {
      rootMap.set(`5/${entry.i}_${entry.j}`, { level: 5, i: entry.i, j: entry.j });
    }
  }
  // If any crossing exits the 0/0_0 root, include adjacent neighbour L4 horizon tiles within 3 km so distant hills continue.
  if (rootMap.size > 0) {
    const l4Names = nbrManifest.levels['4'] ?? [];
    for (const nKey of l4Names) {
      const sep = nKey.indexOf('_');
      const ni = Number(nKey.slice(0, sep));
      const nj = Number(nKey.slice(sep + 1));
      const ci = ni + off4I;
      const cj = nj + off4J;
      if (ci >= 0 && ci < 16 && cj >= 0 && cj < 16) continue;
      const e0 = nbrManifest.origin[0] + ni * l4Size;
      const n1 = nbrManifest.origin[1] - nj * l4Size;
      const e1 = e0 + l4Size;
      const n0 = n1 - l4Size;
      if (anchors.some((a) => pointToBoxDist(a.gE, a.gN, e0, n0, e1, n1) <= 3200)) {
        const added = addFromNeighbour(4, ni, nj);
        if (added) rootMap.set(`4/${ci}_${cj}`, { level: 4, i: ci, j: cj });
      }
    }
  }

  return { entries: [...selected.values()], roots: [...rootMap.values()] };
}

/** Extract neighbour road segments near crossings that continue outside the current area's mid box. */
export function extractNeighbourMapRoads(
  to: string,
  roads: readonly { kind: number; pts: readonly (readonly [number, number])[] }[],
  curMid: readonly [number, number, number, number] | undefined,
  village: readonly [number, number],
  crossings: readonly AreaCrossing[],
  maxDist = 2400,
): NeighbourRoadPolyline[] {
  if (!crossings.length) return [];
  const [ve, vn] = village;
  const out: NeighbourRoadPolyline[] = [];
  const nearAny = (e: number, n: number) => {
    for (const c of crossings) {
      if (Math.hypot(e - c.gateE, n - c.gateN) <= maxDist) return true;
    }
    return false;
  };
  const outsideMid = (e: number, n: number) => !curMid
    || e < curMid[0] - 5 || e > curMid[2] + 5 || n < curMid[1] - 5 || n > curMid[3] + 5;

  for (const r of roads) {
    if (r.kind !== 1 && r.kind !== 2 && r.kind !== 3 && r.kind !== 5) continue;
    if (!Array.isArray(r.pts) || r.pts.length < 2) continue;
    let run: [number, number][] = [];
    let runHasOutside = false;
    const flush = () => {
      if (run.length >= 2 && runHasOutside) out.push({ to, kind: r.kind, pts: run });
      run = [];
      runHasOutside = false;
    };
    for (let i = 0; i < r.pts.length; i++) {
      const [e, n] = r.pts[i];
      if (!nearAny(e, n)) { flush(); continue; }
      const outM = outsideMid(e, n);
      if (outM) runHasOutside = true;
      // Keep points outside mid plus 1 connecting point just inside mid so the road line has zero gap.
      const prevOut = i > 0 && outsideMid(r.pts[i - 1][0], r.pts[i - 1][1]);
      const nextOut = i + 1 < r.pts.length && outsideMid(r.pts[i + 1][0], r.pts[i + 1][1]);
      if (outM || prevOut || nextOut) {
        run.push([e - ve, vn - n]);
      } else {
        flush();
      }
    }
    flush();
  }
  return out;
}

interface NeighbourState {
  readonly id: string;
  readonly base: string;
  readonly crossings: readonly AreaCrossing[];
  manifestStatus: 'idle' | 'loading' | 'ready' | 'failed';
  manifestAttempts: number;
  manifestRetryAt: number;
  manifest: Manifest | null;
  roadsStatus: 'idle' | 'loading' | 'ready' | 'failed';
  roadsAttempts: number;
  roadsRetryAt: number;
  prefetchedArrival: boolean;
}

export interface NeighbourTerrainCallbacks {
  readonly onRoads?: (to: string, roads: readonly NeighbourRoadPolyline[]) => void;
  /** In Mail mode, skip speculative arrival prefetch and load neighbour terrain only when looking toward a border. */
  readonly mailMode?: boolean;
  /** Optional clock source (ms) for deterministic retry-backoff testing. */
  readonly now?: () => number;
}

/**
 * Lazily loads neighbour-area manifests and registers a strip of fine tiles (with road fields)
 * past every crossing boundary as the player approaches within 1.5 km. Also warms the browser
 * HTTP cache with the next area's manifest, roads, cover and coarse ancestors ahead of the line.
 */
export class NeighbourTerrain {
  private readonly neighbours: NeighbourState[] = [];
  private readonly byId = new Map<string, NeighbourState>();
  private readonly prefix: string;
  private nearLoading = false;

  constructor(
    private readonly terrain: Terrain,
    crossings: readonly AreaCrossing[],
    private readonly callbacks: NeighbourTerrainCallbacks = {},
  ) {
    const root = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    this.prefix = root.endsWith('/') ? root : root + '/';

    const [ve, vn] = terrain.manifest.village;
    terrain.registerCrossingGates(crossings.map((c) => ({ x: c.gateE - ve, z: vn - c.gateN })));

    const grouped = new Map<string, AreaCrossing[]>();
    for (const c of crossings) {
      let list = grouped.get(c.to);
      if (!list) { list = []; grouped.set(c.to, list); }
      list.push(c);
    }
    for (const [id, list] of grouped) {
      const area = AREAS.find((a) => a.id === id);
      const base = area ? area.base : (id === 'mabou' ? 'terrain' : `areas/${id}`);
      const st: NeighbourState = {
        id,
        base: `${this.prefix}${base}`,
        crossings: list,
        manifestStatus: 'idle',
        manifestAttempts: 0,
        manifestRetryAt: 0,
        manifest: null,
        roadsStatus: 'idle',
        roadsAttempts: 0,
        roadsRetryAt: 0,
        prefetchedArrival: false,
      };
      this.neighbours.push(st);
      this.byId.set(id, st);
    }
  }

  /** True only while a neighbour manifest for a crossing within 1.2 km is still loading. */
  get pending(): boolean { return this.nearLoading; }

  /** Cached mid bounds for a neighbour if already fetched, or null. */
  manifestMid(areaId: string): readonly [number, number, number, number] | null {
    const mid = this.byId.get(areaId)?.manifest?.mid;
    return Array.isArray(mid) && mid.length === 4 ? mid : null;
  }

  private clock(): number {
    return this.callbacks.now ? this.callbacks.now() : performance.now();
  }

  /** Call once per frame with camera world position and horizontal forward unit vector (camDirX, camDirZ). */
  update(camX: number, camZ: number, camDirX = 0, camDirZ = 0, now = this.clock()): void {
    const [ve, vn] = this.terrain.manifest.village;
    const mailMode = Boolean(this.callbacks.mailMode);
    const hasDir = Math.hypot(camDirX, camDirZ) > 1e-3;
    let loadingNear = false;
    for (const n of this.neighbours) {
      let minDist = Infinity;
      let nearestCrossing: AreaCrossing | null = null;
      let facingCrossing = !mailMode;
      for (const c of n.crossings) {
        const gx = c.gateE - ve, gz = vn - c.gateN;
        const dx = gx - camX, dz = gz - camZ;
        const d = Math.hypot(dx, dz);
        if (d < minDist) { minDist = d; nearestCrossing = c; }
        if (mailMode && d <= MANIFEST_TRIGGER_DIST) {
          if (!hasDir || ((dx * camDirX + dz * camDirZ) / Math.max(1, d)) > (d < 60 ? -0.35 : 0.1)) {
            facingCrossing = true;
          }
        }
      }
      const canRetryManifest = n.manifestStatus === 'idle'
        || (n.manifestStatus === 'failed' && n.manifestAttempts <= RETRY_DELAYS_MS.length && now >= n.manifestRetryAt);
      if (minDist <= MANIFEST_TRIGGER_DIST && facingCrossing && canRetryManifest) {
        void this.loadManifest(n);
      }
      if (minDist <= PENDING_WAIT_DIST && facingCrossing && n.manifestStatus === 'loading') {
        loadingNear = true;
      }
      const canRetryRoads = n.roadsStatus === 'idle'
        || (n.roadsStatus === 'failed' && n.roadsAttempts <= RETRY_DELAYS_MS.length && now >= n.roadsRetryAt);
      if (minDist <= ROADS_PREFETCH_DIST && facingCrossing && n.manifestStatus === 'ready' && canRetryRoads) {
        void this.loadRoads(n);
      }
      if (!mailMode && minDist <= ARRIVAL_PREFETCH_DIST && n.manifestStatus === 'ready' && !n.prefetchedArrival && nearestCrossing) {
        n.prefetchedArrival = true;
        this.prefetchArrivalAssets(n, nearestCrossing);
      }
    }
    this.nearLoading = loadingNear;
  }

  private async loadManifest(n: NeighbourState): Promise<void> {
    if (n.manifestStatus === 'loading' || n.manifestStatus === 'ready' || typeof fetch !== 'function') return;
    n.manifestStatus = 'loading';
    n.manifestAttempts++;
    const markFailed = () => {
      n.manifestStatus = 'failed';
      const delay = RETRY_DELAYS_MS[n.manifestAttempts - 1];
      n.manifestRetryAt = delay !== undefined ? this.clock() + delay : Infinity;
    };
    try {
      const body = await fetchTextWithTimeout(`${n.base}/manifest.json`);
      if (!body) { markFailed(); return; }
      const doc = JSON.parse(body) as Manifest;
      if (!doc || !Array.isArray(doc.origin) || !doc.levels) { markFailed(); return; }
      n.manifest = doc;
      const strip = selectNeighbourStripTiles(this.terrain.manifest, doc, n.base, n.crossings);
      if (strip.entries.length || strip.roots.length) {
        this.terrain.registerNeighbourTiles(strip.entries, strip.roots);
      }
      n.manifestStatus = 'ready';
    } catch {
      markFailed();
    }
  }

  private async loadRoads(n: NeighbourState): Promise<void> {
    const file = n.manifest?.roads?.file;
    if (!file || n.roadsStatus === 'loading' || n.roadsStatus === 'ready' || typeof fetch !== 'function') return;
    n.roadsStatus = 'loading';
    n.roadsAttempts++;
    const markFailed = () => {
      n.roadsStatus = 'failed';
      const delay = RETRY_DELAYS_MS[n.roadsAttempts - 1];
      n.roadsRetryAt = delay !== undefined ? this.clock() + delay : Infinity;
    };
    try {
      const body = await fetchTextWithTimeout(`${n.base}/${file}`);
      if (!body) { markFailed(); return; }
      const doc = JSON.parse(body) as { roads?: { kind: number; pts: [number, number][] }[] };
      n.roadsStatus = 'ready';
      if (Array.isArray(doc.roads) && this.callbacks.onRoads) {
        const segs = extractNeighbourMapRoads(
          n.id,
          doc.roads,
          this.terrain.manifest.mid,
          this.terrain.manifest.village,
          n.crossings,
        );
        if (segs.length) this.callbacks.onRoads(n.id, segs);
      }
    } catch {
      markFailed();
    }
  }

  /** Warm browser HTTP cache for the destination area's cover, core JSONs and L0..L4 ancestor tiles before crossing. */
  private prefetchArrivalAssets(n: NeighbourState, crossing: AreaCrossing): void {
    const m = n.manifest;
    if (!m || typeof fetch !== 'function') return;
    const warm = (url: string) => { void fetch(url).then((r) => r.arrayBuffer()).catch(() => {}); };
    if (m.cover?.file) warm(`${n.base}/${m.cover.file}`);
    if (m.cover?.ground?.file) warm(`${n.base}/${m.cover.ground.file}`);
    if (m.buildings?.file) warm(`${n.base}/${m.buildings.file}`);
    if (m.buildingStyles?.file) warm(`${n.base}/${m.buildingStyles.file}`);
    if (m.streams?.file) warm(`${n.base}/${m.streams.file}`);
    if (m.props?.file) warm(`${n.base}/${m.props.file}`);
    const h = crossing.arriveHeading * DEG_TO_RAD;
    const pts: [number, number][] = [
      [crossing.arriveE, crossing.arriveN],
      [crossing.arriveE + Math.sin(h) * 200, crossing.arriveN + Math.cos(h) * 200],
    ];
    const warmed = new Set<string>();
    for (const [pe, pn] of pts) {
      const e = pe - m.origin[0];
      const s = m.origin[1] - pn;
      for (let lv = 0; lv <= 4; lv++) {
        const size = m.size / (2 ** lv);
        const i = Math.floor(e / size), j = Math.floor(s / size);
        const key = `${lv}/${i}_${j}`;
        if (!warmed.has(key) && m.levels[String(lv)]?.includes(`${i}_${j}`)) {
          warmed.add(key);
          warm(`${n.base}/${key}.png`);
        }
      }
    }
  }
}
