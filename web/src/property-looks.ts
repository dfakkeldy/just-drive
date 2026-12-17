import { buildingAnchorSeed, type Building, type BuildingStyle } from './buildings';
import { inPortHawkesbury } from './port-hawkesbury-mail';
import { AREA_VILLAGE_CENTRES, canonicalBuildingKind, isSharedBuildingPosition } from './shared-buildings';
import cansocausewayLooks from './property-looks/cansocauseway.json';
import glencoeLooks from './property-looks/glencoe.json';
import judiqueLooks from './property-looks/judique.json';
import mabouLooks from './property-looks/mabou.json';
import pointtupperLooks from './property-looks/pointtupper.json';
import porthoodLooks from './property-looks/porthood.json';
import westbayLooks from './property-looks/westbay.json';

/**
 * Per-building look overrides observed from dash-cam passes, keyed by surveyed building ID
 * and anchored by map position (EPSG:2961) so a rebake cannot attach an override to the wrong house.
 * Public data only: road names, game building IDs and map coordinates; no civic numbers or personal names.
 */
export interface PropertyLookOverride extends Partial<BuildingStyle> {
  /** Road group name (e.g. 'mabou-village'). */
  group: string;
  /** Public road name for coverage reporting. */
  road: string;
  /** Surveyed property centre [east, north] in EPSG:2961 metres. */
  at: [number, number];
  /** Optional envelope classification fix when LiDAR guessed the wrong kind. */
  kind?: Building['kind'];
  /** Optional eave height correction (metres above ground) when LiDAR misread storeys. */
  eave?: number;
  /** Optional ridge height correction (metres above ground). */
  ridge?: number;
  /** True when the surveyed building no longer exists on the ground and leaves nothing behind. */
  gone?: true;
}

export interface AreaPropertyLooks {
  version: 1;
  area: string;
  groups: Record<string, { label: string; roads: string[] }>;
  overrides: Record<string, PropertyLookOverride>;
}

export type PropertyLookRoofBox = Pick<Building, 'x' | 'y' | 'ground' | 'axisDeg' | 'length' | 'width' | 'eave' | 'ridge' | 'shape'>;

const AREA_LOOKS: Partial<Record<string, AreaPropertyLooks>> = {
  cansocauseway: cansocausewayLooks as unknown as AreaPropertyLooks,
  glencoe: glencoeLooks as unknown as AreaPropertyLooks,
  judique: judiqueLooks as unknown as AreaPropertyLooks,
  mabou: mabouLooks as unknown as AreaPropertyLooks,
  pointtupper: pointtupperLooks as unknown as AreaPropertyLooks,
  porthood: porthoodLooks as unknown as AreaPropertyLooks,
  westbay: westbayLooks as unknown as AreaPropertyLooks,
};

const DEFAULT_STYLE: BuildingStyle = {
  wall: '#d9d6cc',
  roof: '#474a4d',
  trim: '#eceae2',
  roofMaterial: 'shingle',
  entrance: 'none',
  chimney: false,
  dormer: false,
  shutters: false,
  satelliteDish: false,
  skirting: false,
  silo: false,
};

const MATCH_RADIUS_M = 4;

export function areaPropertyLooks(areaId: string): AreaPropertyLooks | null {
  return AREA_LOOKS[areaId] ?? null;
}

export interface PropertyLookResult {
  buildings: Building[];
  styles: Record<string, BuildingStyle>;
  roofBoxes: PropertyLookRoofBox[];
  goneIds: ReadonlySet<number>;
  /** Matched non-gone, non-block building identities whose look explicitly supplies a `kind`. */
  kindOverrideIds: ReadonlySet<number>;
}

/**
 * Apply dash-cam look overrides to an area's drawn buildings and styles.
 * Verifies each override against its anchored survey position so a rebake never paints the wrong building.
 * Never alters property IDs, footprints, positions, or un-overridden buildings.
 */
export function applyPropertyLooks(
  areaId: string,
  list: Building[],
  baseStyles?: Record<string, BuildingStyle>,
): PropertyLookResult | null {
  const pack = AREA_LOOKS[areaId];
  if (!pack) return null;
  return applyPropertyLookPack(pack, list, baseStyles);
}

/** Return matched gone building IDs for an area regardless of ?looks=0, so gone buildings are never solid. */
export function goneBuildingIds(areaId: string, list: Building[]): ReadonlySet<number> {
  return applyPropertyLooks(areaId, list)?.goneIds ?? new Set<number>();
}

/** Apply an explicit property-looks pack; exported for unit tests. */
export function applyPropertyLookPack(
  pack: AreaPropertyLooks,
  list: Building[],
  baseStyles?: Record<string, BuildingStyle>,
): PropertyLookResult | null {
  const entries = Object.entries(pack.overrides);
  if (!entries.length) return null;

  // Index primary property records by identity ID so position verification works for plain, winged, and multi-block buildings.
  // Storage tanks are not buildings and never receive property look overrides.
  const primaryById = new Map<string, Building>();
  for (const b of list) {
    if (b.shape === 'tank') continue;
    const id = String(b.buildingId ?? b.id);
    if ((b.buildingId ?? b.id) === b.id) primaryById.set(id, b);
  }

  // Match each override unambiguously and order-independently by its anchored survey position.
  // A unique candidate within MATCH_RADIUS_M wins, or the strictly closest candidate (at least 1 m
  // closer than any runner-up). Claims are collected first and any contested building is skipped so
  // override order can never let a farther claim beat a closer one.
  const claimsByBuilding = new Map<string, PropertyLookOverride[]>();
  const CELL = 16;
  const cellKey = (cx: number, cy: number) => cx * 1048576 + cy;
  const buckets = new Map<number, [string, Building][]>();
  for (const entry of primaryById.entries()) {
    const site = entry[1].site ?? entry[1];
    const key = cellKey(Math.floor(site.x / CELL), Math.floor(site.y / CELL));
    const bucket = buckets.get(key);
    if (bucket) bucket.push(entry);
    else buckets.set(key, [entry]);
  }
  for (const [, ov] of entries) {
    const [oe, on] = ov.at;
    const nearby: { id: string; dist: number }[] = [];
    const c0 = Math.floor((oe - MATCH_RADIUS_M) / CELL);
    const c1 = Math.floor((oe + MATCH_RADIUS_M) / CELL);
    const r0 = Math.floor((on - MATCH_RADIUS_M) / CELL);
    const r1 = Math.floor((on + MATCH_RADIUS_M) / CELL);
    for (let cx = c0; cx <= c1; cx++) {
      for (let cy = r0; cy <= r1; cy++) {
        const bucket = buckets.get(cellKey(cx, cy));
        if (!bucket) continue;
        for (const [candId, cand] of bucket) {
          const site = cand.site ?? cand;
          const dist = Math.hypot(site.x - oe, site.y - on);
          if (dist <= MATCH_RADIUS_M) nearby.push({ id: candId, dist });
        }
      }
    }
    if (!nearby.length) continue;
    nearby.sort((a, b) => a.dist - b.dist || a.id.localeCompare(b.id));
    if (nearby.length > 1 && nearby[1].dist - nearby[0].dist <= 1) continue;
    const winner = nearby[0].id;
    const claims = claimsByBuilding.get(winner);
    if (claims) claims.push(ov);
    else claimsByBuilding.set(winner, [ov]);
  }
  const matched = new Map<string, PropertyLookOverride>();
  for (const [winner, claims] of claimsByBuilding) {
    if (claims.length === 1) matched.set(winner, claims[0]);
  }
  if (!matched.size) return null;

  const goneIds = new Set<number>();
  const kindOverrideIds = new Set<number>();
  for (const [id, ov] of matched) {
    if (ov.gone) goneIds.add(Number(id));
    else if (ov.kind !== undefined && primaryById.get(id)?.shape !== 'block') kindOverrideIds.add(Number(id));
  }

  let changedBuildings = false;
  const roofBoxes: PropertyLookRoofBox[] = [];
  const buildings: Building[] = [];
  for (const b of list) {
    const identity = b.buildingId ?? b.id;
    if (goneIds.has(identity)) {
      changedBuildings = true;
      continue;
    }
    const id = String(identity);
    const ov = matched.get(id);
    if (!ov || b.shape === 'block') {
      buildings.push(b);
      continue;
    }
    const isPrimary = identity === b.id;
    const nextKind = ov.kind ?? b.kind;
    const nextEave = isPrimary && ov.eave !== undefined ? ov.eave : b.eave;
    const nextRidge = isPrimary && ov.ridge !== undefined
      ? ov.ridge
      : isPrimary && ov.eave !== undefined ? Math.max(b.ridge, nextEave + 0.6) : b.ridge;
    const siteKindChanged = !!(b.site && b.site.kind !== nextKind);
    if (nextKind === b.kind && nextEave === b.eave && nextRidge === b.ridge && !siteKindChanged) {
      buildings.push(b);
      continue;
    }
    changedBuildings = true;
    const updated = b.site && siteKindChanged
      ? { ...b, kind: nextKind, eave: nextEave, ridge: nextRidge, site: { ...b.site, kind: nextKind } }
      : { ...b, kind: nextKind, eave: nextEave, ridge: nextRidge };
    if (nextRidge > b.ridge) {
      roofBoxes.push({
        x: updated.x, y: updated.y, ground: updated.floorGround ?? updated.ground,
        axisDeg: updated.axisDeg, length: updated.length, width: updated.width,
        eave: updated.eave, ridge: updated.ridge, shape: updated.shape,
      });
    }
    buildings.push(updated);
  }

  const styles: Record<string, BuildingStyle> = {};
  for (const [id, ov] of matched) {
    if (ov.gone) continue;
    const base = baseStyles?.[id] ?? DEFAULT_STYLE;
    const { group: _g, road: _r, at: _a, kind: _k, eave: _e, ridge: _ri, gone: _go, ...styleFields } = ov;
    styles[id] = { ...base, ...styleFields };
  }

  return { buildings: changedBuildings ? buildings : list, styles, roofBoxes, goneIds, kindOverrideIds };
}

/** Remove gone buildings and all of their split wings from any building list. */
export function filterGoneBuildings(list: Building[], goneIds?: ReadonlySet<number>): Building[] {
  if (!goneIds?.size) return list;
  return list.filter((b) => !goneIds.has(b.buildingId ?? b.id));
}

/** Remove service drops attached to gone buildings so no power wire ends in thin air. */
export function filterGoneServiceDrops<T extends { building: number }>(
  drops: readonly T[],
  goneIds?: ReadonlySet<number>,
): T[] {
  if (!goneIds?.size) return drops as T[];
  return drops.filter((d) => !goneIds.has(d.building));
}

interface MailboxRoad {
  readonly id: number;
  readonly kind: number;
  readonly name?: string | null;
  readonly halfWidth?: number;
  readonly bridge?: boolean;
  readonly pts: readonly (readonly [number, number])[];
}

export interface GeneratedMailbox {
  readonly x: number;
  readonly y: number;
  readonly heading: number;
  readonly style: number;
  readonly tilt: number;
  readonly group: null;
  readonly parcelBox: boolean;
}

interface RawMailboxPoint {
  readonly x: number;
  readonly y: number;
  readonly group: number | null;
  readonly style?: number;
  readonly tilt?: number;
  readonly parcelBox?: boolean;
}

const MABOU_MAILBOX_SEED = 29017;

/** Exact MT19937 draw matching Python's `random.Random(seed)` in pipeline/29_bake_props.py. */
export function mailboxBakeSignatureFromSeed(seed: number, grouped: boolean): { style: number; tilt: number; parcelBox: boolean } {
  const N = 624, M = 397;
  const mt = new Uint32Array(N);
  mt[0] = 19650218;
  for (let i = 1; i < N; i++) mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0;
  const key = [seed >>> 0];
  let i = 1, j = 0;
  for (let k = Math.max(N, key.length); k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0;
    i++; j++;
    if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    if (j >= key.length) j = 0;
  }
  for (let k = N - 1; k > 0; k--) {
    mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
    i++;
    if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
  }
  mt[0] = 0x80000000;
  let idx = N;
  const next32 = (): number => {
    if (idx >= N) {
      for (let kk = 0; kk < N; kk++) {
        const yw = (mt[kk] & 0x80000000) | (mt[(kk + 1) % N] & 0x7fffffff);
        mt[kk] = (mt[(kk + M) % N] ^ (yw >>> 1) ^ (yw & 1 ? 0x9908b0df : 0)) >>> 0;
      }
      idx = 0;
    }
    let yw = mt[idx++];
    yw ^= yw >>> 11;
    yw ^= (yw << 7) & 0x9d2c5680;
    yw ^= (yw << 15) & 0xefc60000;
    yw ^= yw >>> 18;
    return yw >>> 0;
  };
  const random = (): number => {
    const a = next32() >>> 5, b = next32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  };
  const randbelow = (n: number): number => {
    const bits = 32 - Math.clz32(n);
    for (;;) {
      const r = next32() >>> (32 - bits);
      if (r < n) return r;
    }
  };
  let style = randbelow(6);
  const tilt = Math.round((-4 + 8 * random()) * 100) / 100;
  const parcelBox = randbelow(6) === 0;
  const character = random();
  if (!grouped && character < 0.03) style = character < 0.015 ? 6 : 7;
  return { style, tilt, parcelBox };
}

/** Exact UTM-seeded mailbox signature matching pipeline/29_bake_props.py (`utm_seed=True`). */
export function mailboxBakeSignature(x: number, y: number, grouped: boolean): { style: number; tilt: number; parcelBox: boolean } {
  return mailboxBakeSignatureFromSeed(buildingAnchorSeed(x, y, 29), grouped);
}

function matchesBakeSignature(mb: RawMailboxPoint, sig: { style: number; tilt: number; parcelBox: boolean }): boolean {
  return mb.style !== undefined && mb.tilt !== undefined && mb.parcelBox !== undefined
    && mb.style === sig.style
    && mb.parcelBox === sig.parcelBox
    && Math.abs(mb.tilt - sig.tilt) <= 0.011;
}

function nearestOnPolyline(
  x: number,
  y: number,
  pts: readonly (readonly [number, number])[],
): { dist: number; s: number; px: number; py: number } {
  let bestD2 = Infinity;
  let bestS = 0;
  let px = pts[0]?.[0] ?? x;
  let py = pts[0]?.[1] ?? y;
  let cum = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0], ay = pts[i][1];
    const bx = pts[i + 1][0], by = pts[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const len = Math.sqrt(l2);
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    const cx = ax + t * dx, cy = ay + t * dy;
    const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestS = cum + t * len;
      px = cx;
      py = cy;
    }
    cum += len;
  }
  return { dist: Math.sqrt(bestD2), s: bestS, px, py };
}

/**
 * Identify baked rural mailbox indices in props.json that belong to gone buildings, using the same
 * public-road / driveway-mouth siting rule as pipeline/29_bake_props.py.
 * Returns indices into the raw mailboxes array without shifting any other mailbox's index.
 */
export function goneMailboxIndices(
  rawProperties: readonly Building[],
  goneIds: ReadonlySet<number>,
  mailboxes: readonly RawMailboxPoint[],
  roads: readonly MailboxRoad[],
  areaId?: string,
): Set<number> {
  const retired = new Set<number>();
  if (!goneIds.size || !mailboxes.length || !roads.length) return retired;

  const utmSeed = areaId !== 'mabou';
  const signatureFor = (c: { id: number; x: number; y: number }, grouped: boolean) =>
    utmSeed ? mailboxBakeSignature(c.x, c.y, grouped) : mailboxBakeSignatureFromSeed(MABOU_MAILBOX_SEED + c.id, grouped);
  const compareBakeOrder = (a: ClaimTarget, b: ClaimTarget): number => {
    if (a.s !== b.s) return a.s - b.s;
    if (utmSeed) {
      return (Math.floor(a.x + 0.5) - Math.floor(b.x + 0.5))
        || (Math.floor(a.y + 0.5) - Math.floor(b.y + 0.5))
        || (a.id - b.id);
    }
    return a.id - b.id;
  };

  // Match pipeline/29_bake_props.py eligibility: houses, and standalone barns >= 60 m from any house.
  const effKinds = rawProperties.map((b) => (utmSeed ? canonicalBuildingKind(b) : b.kind));
  const houses = rawProperties.filter((_, i) => effKinds[i] === 'house');
  const eligible: Building[] = [];
  for (let i = 0; i < rawProperties.length; i++) {
    const b = rawProperties[i];
    const k = effKinds[i];
    if (k === 'house' || (k === 'barn' && houses.every((h) => Math.hypot(b.x - h.x, b.y - h.y) >= 60))) {
      eligible.push(b);
    }
  }
  const goneEligible = eligible.filter((b) => goneIds.has(b.buildingId ?? b.id));
  if (!goneEligible.length) return retired;

  // Precompute bounding boxes for public roads (kinds 1..3, non-bridge) for fast local queries.
  const pubRoads: { road: MailboxRoad; x0: number; y0: number; x1: number; y1: number }[] = [];
  const drives: { road: MailboxRoad; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (const r of roads) {
    if (r.pts.length < 2) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [px, py] of r.pts) {
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    if (r.kind >= 1 && r.kind <= 3 && !r.bridge) pubRoads.push({ road: r, x0, y0, x1, y1 });
    else if (r.kind === 4) drives.push({ road: r, x0, y0, x1, y1 });
  }

  const nearestPub = (x: number, y: number, maxDist: number) => {
    let best: { dist: number; road: MailboxRoad; s: number; px: number; py: number } | null = null;
    let limit = maxDist;
    for (const pr of pubRoads) {
      if (x < pr.x0 - limit || x > pr.x1 + limit || y < pr.y0 - limit || y > pr.y1 + limit) continue;
      const hit = nearestOnPolyline(x, y, pr.road.pts);
      if (hit.dist <= limit && (!best || hit.dist < best.dist)) {
        limit = hit.dist;
        best = { ...hit, road: pr.road };
      }
    }
    return best;
  };

  // Two buildings up to 250 m on opposite sides of a road + 60 m cluster span can sit <= 560 m apart; use 600 m.
  const NEIGHBOUR_PAD = 600;
  const nearAnyGone = (x: number, y: number, pad: number) =>
    goneEligible.some((g) => Math.abs(g.x - x) <= pad && Math.abs(g.y - y) <= pad);

  const mouths: { drive: MailboxRoad; endIndex: 0 | -1; roadId: number; s: number; px: number; py: number }[] = [];
  for (const dr of drives) {
    if (!goneEligible.some((g) => g.x >= dr.x0 - NEIGHBOUR_PAD && g.x <= dr.x1 + NEIGHBOUR_PAD && g.y >= dr.y0 - NEIGHBOUR_PAD && g.y <= dr.y1 + NEIGHBOUR_PAD)) continue;
    for (const endIndex of [0, -1] as const) {
      const p = endIndex === 0 ? dr.road.pts[0] : dr.road.pts[dr.road.pts.length - 1];
      const hit = nearestPub(p[0], p[1], 12);
      if (hit) mouths.push({ drive: dr.road, endIndex, roadId: hit.road.id, s: hit.s, px: hit.px, py: hit.py });
    }
  }

  const expectedPoint = (b: Building): { roadId: number; s: number; px: number; py: number } | null => {
    const hit = nearestPub(b.x, b.y, 250);
    if (!hit) return null;
    let bestMouthDist = Infinity;
    let s = hit.s, px = hit.px, py = hit.py;
    for (const m of mouths) {
      if (m.roadId !== hit.road.id || Math.abs(m.s - hit.s) > 40) continue;
      const pts = m.endIndex === 0 ? m.drive.pts : [...m.drive.pts].reverse();
      const lead = pts[Math.min(4, pts.length - 1)];
      const vx = lead[0] - pts[0][0], vy = lead[1] - pts[0][1];
      const tx = b.x - pts[0][0], ty = b.y - pts[0][1];
      if (vx * tx + vy * ty <= 0) continue;
      let minD = Infinity;
      for (const q of pts) {
        const d = Math.hypot(b.x - q[0], b.y - q[1]);
        if (d < minD) minD = d;
      }
      if (minD < Math.max(25, hit.dist * 0.65)) {
        const ds = Math.abs(m.s - hit.s);
        if (ds < bestMouthDist) {
          bestMouthDist = ds;
          s = m.s;
          px = m.px;
          py = m.py;
        }
      }
    }
    return { roadId: hit.road.id, s, px, py };
  };

  interface ClaimTarget {
    readonly id: number;
    readonly x: number;
    readonly y: number;
    readonly roadId: number;
    readonly s: number;
    readonly px: number;
    readonly py: number;
    readonly isGone: boolean;
  }

  // Compute expected road points for all gone eligible buildings and their nearby non-gone peers.
  const goneTargets: ClaimTarget[] = [];
  for (const g of goneEligible) {
    const pt = expectedPoint(g);
    if (pt) goneTargets.push({ id: g.buildingId ?? g.id, x: g.x, y: g.y, ...pt, isGone: true });
  }
  if (!goneTargets.length) return retired;

  const liveTargets: ClaimTarget[] = [];
  for (const b of eligible) {
    const id = b.buildingId ?? b.id;
    if (goneIds.has(id)) continue;
    if (!nearAnyGone(b.x, b.y, NEIGHBOUR_PAD)) continue;
    const pt = expectedPoint(b);
    if (pt) liveTargets.push({ id, x: b.x, y: b.y, ...pt, isGone: false });
  }

  // Group mailboxes by frame so shared wooden frames preserve exact bake owner-to-slot identity.
  const groupMembers = new Map<number, number[]>();
  for (let i = 0; i < mailboxes.length; i++) {
    const g = mailboxes[i].group;
    if (g !== null) {
      const list = groupMembers.get(g);
      if (list) list.push(i);
      else groupMembers.set(g, [i]);
    }
  }

  const MAX_SINGLE_DIST = 35;
  const MAX_FRAME_DIST = 65;
  const MAX_SIG_DIST = 85;
  const nearestMailboxIndex = (px: number, py: number, maxDist: number): { index: number; dist: number } => {
    let bestIdx = -1;
    let bestDist = maxDist;
    for (let i = 0; i < mailboxes.length; i++) {
      const d = Math.hypot(mailboxes[i].x - px, mailboxes[i].y - py);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return { index: bestIdx, dist: bestDist };
  };

  // Collect claimants per shared frame (both live and gone).
  const frameClaimants = new Map<number, ClaimTarget[]>();
  const addFrameClaimant = (g: number, t: ClaimTarget) => {
    const list = frameClaimants.get(g);
    if (list) {
      if (!list.some((x) => x.id === t.id)) list.push(t);
    } else {
      frameClaimants.set(g, [t]);
    }
  };
  const goneSingleTargets: ClaimTarget[] = [];
  const goneResolvedIds = new Set<number>();

  // Assign shared frames first: match every gone target that lands on a shared frame (by bake signature or proximity).
  goneTargets.sort((a, b) => a.id - b.id);
  for (const gt of goneTargets) {
    const sigGrouped = signatureFor(gt, true);
    let sigGroup: number | null = null;
    let sigDist = MAX_SIG_DIST;
    for (const [g, members] of groupMembers) {
      for (const idx of members) {
        const d = Math.hypot(mailboxes[idx].x - gt.px, mailboxes[idx].y - gt.py);
        if (d < sigDist && matchesBakeSignature(mailboxes[idx], sigGrouped)) {
          sigDist = d;
          sigGroup = g;
        }
      }
    }
    if (sigGroup !== null) {
      addFrameClaimant(sigGroup, gt);
      continue;
    }
    const hit = nearestMailboxIndex(gt.px, gt.py, MAX_FRAME_DIST);
    if (hit.index < 0) continue;
    const g = mailboxes[hit.index].group;
    if (g !== null) addFrameClaimant(g, gt);
    else goneSingleTargets.push(gt);
  }

  // Attach all live neighbours that belong to any shared frame touched by a gone building.
  if (frameClaimants.size > 0) {
    for (const lt of liveTargets) {
      let sigGrouped: ReturnType<typeof signatureFor> | undefined;
      let matched = false;
      for (const g of frameClaimants.keys()) {
        const members = groupMembers.get(g) ?? [];
        for (const idx of members) {
          const d = Math.hypot(mailboxes[idx].x - lt.px, mailboxes[idx].y - lt.py);
          if (d < MAX_SIG_DIST) {
            sigGrouped ??= signatureFor(lt, true);
            if (matchesBakeSignature(mailboxes[idx], sigGrouped)) {
              addFrameClaimant(g, lt);
              matched = true;
              break;
            }
          }
        }
        if (matched) break;
      }
      if (matched) continue;
      const hit = nearestMailboxIndex(lt.px, lt.py, MAX_FRAME_DIST);
      if (hit.index >= 0) {
        const g = mailboxes[hit.index].group;
        if (g !== null && frameClaimants.has(g)) addFrameClaimant(g, lt);
      }
    }

    // Resolve each touched shared frame preserving the bake's exact one-to-one owner-to-slot association.
    for (const [g, claimants] of frameClaimants) {
      const members = groupMembers.get(g) ?? [];
      if (!members.length) continue;
      const liveOwnedSlots = new Set<number>();
      const matchedSlots = new Set<number>();
      const matchedClaimants = new Set<number>();

      // Pass 1: strict one-to-one bake-seed fingerprint matching (a colliding signature falls through to Pass 2).
      const claimantSig = new Map<number, ReturnType<typeof signatureFor>>();
      const claimantSlotCount = new Map<number, number>();
      for (const c of claimants) {
        const sig = signatureFor(c, true);
        claimantSig.set(c.id, sig);
        let count = 0;
        for (const idx of members) if (matchesBakeSignature(mailboxes[idx], sig)) count++;
        claimantSlotCount.set(c.id, count);
      }
      for (const idx of members) {
        const mb = mailboxes[idx];
        const liveMatches = claimants.filter((c) => !c.isGone && matchesBakeSignature(mb, claimantSig.get(c.id)!));
        const goneMatches = claimants.filter((c) => c.isGone && matchesBakeSignature(mb, claimantSig.get(c.id)!));
        if (liveMatches.length === 1 && goneMatches.length === 0 && claimantSlotCount.get(liveMatches[0].id) === 1) {
          liveOwnedSlots.add(idx);
          matchedSlots.add(idx);
          matchedClaimants.add(liveMatches[0].id);
        } else if (goneMatches.length === 1 && liveMatches.length === 0 && claimantSlotCount.get(goneMatches[0].id) === 1) {
          retired.add(idx);
          matchedSlots.add(idx);
          matchedClaimants.add(goneMatches[0].id);
          goneResolvedIds.add(goneMatches[0].id);
        }
      }

      // Pass 2: fallback for colliding signatures or non-UTM/synthetic fixtures using the bake's exact cluster order.
      const remSlots = members.filter((idx) => !matchedSlots.has(idx) && !liveOwnedSlots.has(idx));
      const remClaimants = claimants
        .filter((c) => !matchedClaimants.has(c.id))
        .sort(compareBakeOrder);
      const remLiveCount = remClaimants.filter((c) => !c.isGone).length;
      if (remSlots.length > 0 && remClaimants.some((c) => c.isGone)) {
        if (remClaimants.length === remSlots.length) {
          for (let k = 0; k < remClaimants.length; k++) {
            if (remClaimants[k].isGone) {
              retired.add(remSlots[k]);
              goneResolvedIds.add(remClaimants[k].id);
            }
          }
        } else if (remSlots.length > remLiveCount) {
          let budget = remSlots.length - remLiveCount;
          for (let k = 0; k < remClaimants.length && budget > 0; k++) {
            if (!remClaimants[k].isGone) continue;
            const slotIdx = remSlots[Math.min(remSlots.length - 1, Math.round((k * (remSlots.length - 1)) / Math.max(1, remClaimants.length - 1)))];
            if (!retired.has(slotIdx) && !liveOwnedSlots.has(slotIdx)) {
              retired.add(slotIdx);
              goneResolvedIds.add(remClaimants[k].id);
              budget--;
            }
          }
        }
      }
    }
  }

  // Resolve single mailboxes (group === null): prefer exact bake-seed match, never steal a live-owned box.
  for (const gt of goneSingleTargets) {
    if (goneResolvedIds.has(gt.id)) continue;
    const sigSingle = signatureFor(gt, false);
    let sigIdx = -1;
    let sigDist = MAX_FRAME_DIST;
    for (let i = 0; i < mailboxes.length; i++) {
      if (retired.has(i) || mailboxes[i].group !== null) continue;
      const d = Math.hypot(mailboxes[i].x - gt.px, mailboxes[i].y - gt.py);
      if (d < sigDist && matchesBakeSignature(mailboxes[i], sigSingle)) {
        sigDist = d;
        sigIdx = i;
      }
    }
    if (sigIdx >= 0) {
      const liveSigClash = liveTargets.some((lt) =>
        Math.hypot(mailboxes[sigIdx].x - lt.px, mailboxes[sigIdx].y - lt.py) < MAX_FRAME_DIST
        && matchesBakeSignature(mailboxes[sigIdx], signatureFor(lt, false)));
      if (!liveSigClash) {
        retired.add(sigIdx);
        continue;
      }
    }
    let bestIdx = -1;
    let bestDist = MAX_SINGLE_DIST;
    for (let i = 0; i < mailboxes.length; i++) {
      if (retired.has(i) || mailboxes[i].group !== null) continue;
      const d = Math.hypot(mailboxes[i].x - gt.px, mailboxes[i].y - gt.py);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) continue;
    const mb = mailboxes[bestIdx];
    const ownedByLive = liveTargets.some((lt) =>
      Math.hypot(mb.x - lt.px, mb.y - lt.py) < MAX_FRAME_DIST
      && matchesBakeSignature(mb, signatureFor(lt, false)));
    if (ownedByLive) continue;
    const rivalDist = liveTargets.reduce(
      (min, lt) => Math.min(min, Math.hypot(mb.x - lt.px, mb.y - lt.py)),
      Infinity,
    );
    if (bestDist < rivalDist) retired.add(bestIdx);
  }
  return retired;
}

const VILLAGE_EXCLUSION_RADIUS = 550;
const COMMUNITY_BOX_EXCLUSION_M = 120;
const DEFAULT_ROAD_HALF_WIDTH = [0, 3.6, 3.0, 2.6, 1.5];
/** Hand-built site mailbox exclusion circles [east, north, radius], matching pipeline/areas.py. */
const NO_BOX_SITES: readonly (readonly [number, number, number])[] = Object.freeze([
  [618687.3, 5074423.9, 150],
]);
/** Public roads treated as kind-4 driveways during mailbox placement, matching pipeline/areas.py props_driveways. */
const PROPS_DRIVEWAY_POINTS: readonly (readonly [number, number])[] = Object.freeze([
  [618553.0, 5074368.5],
]);
const ALL_VILLAGE_CENTRES = Object.values(AREA_VILLAGE_CENTRES);

function mailboxEligibleIds(
  properties: readonly Building[],
  utmSeed: boolean,
  explicitKindIds?: ReadonlySet<number>,
): Set<number> {
  const effKinds = properties.map((b) => {
    const id = b.buildingId ?? b.id;
    if (explicitKindIds?.has(id)) return b.kind;
    return utmSeed ? canonicalBuildingKind(b) : b.kind;
  });
  const houses: Building[] = [];
  for (let i = 0; i < properties.length; i++) if (effKinds[i] === 'house') houses.push(properties[i]);
  const eligible = new Set<number>();
  for (let i = 0; i < properties.length; i++) {
    const b = properties[i];
    const k = effKinds[i];
    if (k === 'house' || (k === 'barn' && houses.every((h) => Math.hypot(b.x - h.x, b.y - h.y) >= 60))) {
      eligible.add(b.buildingId ?? b.id);
    }
  }
  return eligible;
}

/**
 * Building IDs whose baked mailbox must be retired: `gone` buildings plus any building that was
 * mailbox-eligible in the bake (`house` or standalone `barn`) and is no longer eligible after look
 * `kind` overrides (demoted to `shed`/`large`, or a barn now within 60 m of a look-confirmed house).
 */
export function retiredMailboxBuildingIds(
  rawProperties: readonly Building[],
  activeProperties: readonly Building[],
  goneIds: ReadonlySet<number>,
  kindOverrideIds?: ReadonlySet<number>,
  areaId?: string,
): Set<number> {
  const retired = new Set<number>(goneIds);
  if (!kindOverrideIds?.size) return retired;
  const utmSeed = areaId !== 'mabou';
  const bakedEligible = mailboxEligibleIds(rawProperties, utmSeed);
  const liveEligible = mailboxEligibleIds(activeProperties, utmSeed, kindOverrideIds);
  for (const id of bakedEligible) {
    if (!liveEligible.has(id)) retired.add(id);
  }
  return retired;
}

function polyLength(pts: readonly (readonly [number, number])[]): number {
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

function polyAt(pts: readonly (readonly [number, number])[], s: number): { x: number; y: number; ux: number; uy: number } {
  let cum = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0], ay = pts[i][1];
    const bx = pts[i + 1][0], by = pts[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    if (s <= cum + len || i === pts.length - 2) {
      const t = Math.max(0, Math.min(1, (s - cum) / len));
      return { x: ax + dx * t, y: ay + dy * t, ux: dx / len, uy: dy / len };
    }
    cum += len;
  }
  const last = pts[pts.length - 1] ?? [0, 0];
  return { x: last[0], y: last[1], ux: 1, uy: 0 };
}

function buildingClearanceHit(x: number, y: number, b: Building, pad: number): boolean {
  if (b.shape === 'tank') return Math.hypot(x - b.x, y - b.y) < b.length / 2 + pad;
  const rad = (b.axisDeg * Math.PI) / 180;
  const uE = Math.sin(rad), uN = Math.cos(rad);
  const vE = Math.cos(rad), vN = -Math.sin(rad);
  const dx = x - b.x, dy = y - b.y;
  const u = dx * uE + dy * uN;
  const v = dx * vE + dy * vN;
  const du = Math.max(0, Math.abs(u) - b.length / 2);
  const dv = Math.max(0, Math.abs(v) - b.width / 2);
  return du * du + dv * dv < pad * pad;
}

export interface AddedLookMailboxesInput {
  readonly areaId: string;
  readonly village: readonly [number, number];
  readonly rawProperties: readonly Building[];
  readonly activeProperties: readonly Building[];
  readonly allBuildings: readonly Building[];
  readonly kindOverrideIds: ReadonlySet<number>;
  readonly existingMailboxes: readonly RawMailboxPoint[];
  readonly retiredIndices?: ReadonlySet<number>;
  readonly communityBoxes: readonly { readonly x: number; readonly y: number }[];
  readonly roads: readonly MailboxRoad[];
  readonly bounds?: readonly [number, number, number, number];
  readonly groundAt?: (east: number, north: number) => number | null;
  readonly excludes?: (east: number, north: number) => boolean;
}

/**
 * Place invented rural mailboxes at runtime for buildings that became mailbox-eligible via a property
 * look `kind` override (for example, a baked `shed` whose look says `house`, or a `barn` whose nearby
 * house was demoted or marked `gone`). Uses the same public-road, driveway-mouth, exclusion and safety
 * rules as `pipeline/29_bake_props.py`, appending new standalone boxes after baked mailboxes so no
 * existing mailbox index shifts.
 */
export function addedLookMailboxes(input: AddedLookMailboxesInput): GeneratedMailbox[] {
  if (!input.roads.length) return [];
  if (!input.kindOverrideIds.size && input.rawProperties.length === input.activeProperties.length) return [];
  const utmSeed = input.areaId !== 'mabou';
  const bakedEligible = mailboxEligibleIds(input.rawProperties, utmSeed);
  const liveEligible = mailboxEligibleIds(input.activeProperties, utmSeed, input.kindOverrideIds);

  const candidates = input.activeProperties.filter((b) => {
    const id = b.buildingId ?? b.id;
    return liveEligible.has(id) && !bakedEligible.has(id);
  });
  if (!candidates.length) return [];

  // Deterministic UTM-coordinate placement order so shared-overlap buildings place in the same order across areas.
  candidates.sort((a, b) => {
    const aid = a.buildingId ?? a.id, bid = b.buildingId ?? b.id;
    return (Math.floor(a.x + 0.5) - Math.floor(b.x + 0.5))
      || (Math.floor(a.y + 0.5) - Math.floor(b.y + 0.5))
      || (aid - bid);
  });

  const skipRailroads = input.areaId === 'pointtupper' || input.areaId === 'cansocauseway';
  const roadBoxes: { readonly road: MailboxRoad; readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }[] = [];
  for (const r of input.roads) {
    if (r.pts.length < 2) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [px, py] of r.pts) {
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    roadBoxes.push({ road: r, x0, y0, x1, y1 });
  }
  const driveRoadIds = new Set<number>();
  if (utmSeed) {
    for (const [pe, pn] of PROPS_DRIVEWAY_POINTS) {
      let bestId = -1, bestDist = 5;
      for (const rb of roadBoxes) {
        if (pe < rb.x0 - bestDist || pe > rb.x1 + bestDist || pn < rb.y0 - bestDist || pn > rb.y1 + bestDist) continue;
        const hit = nearestOnPolyline(pe, pn, rb.road.pts);
        if (hit.dist <= bestDist) {
          bestDist = hit.dist;
          bestId = rb.road.id;
        }
      }
      if (bestId >= 0) driveRoadIds.add(bestId);
    }
  }

  interface IndexedRoad {
    readonly road: MailboxRoad;
    readonly kind: number;
    readonly halfWidth: number;
    readonly length: number;
    readonly x0: number;
    readonly y0: number;
    readonly x1: number;
    readonly y1: number;
  }

  const allPublic: IndexedRoad[] = [];
  const mailPublic: IndexedRoad[] = [];
  const drives: IndexedRoad[] = [];
  const bridgeEnds: [number, number][] = [];

  for (const { road: r, x0, y0, x1, y1 } of roadBoxes) {
    const effKind = driveRoadIds.has(r.id) ? 4 : r.kind;
    const halfWidth = driveRoadIds.has(r.id) ? 1.5 : (r.halfWidth ?? DEFAULT_ROAD_HALF_WIDTH[effKind] ?? 2.6);
    const entry: IndexedRoad = { road: r, kind: effKind, halfWidth, length: polyLength(r.pts), x0, y0, x1, y1 };
    if (r.bridge) {
      bridgeEnds.push([r.pts[0][0], r.pts[0][1]], [r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]]);
    }
    if (effKind >= 1 && effKind <= 3) {
      allPublic.push(entry);
      if (!r.bridge && !(skipRailroads && r.name === 'Railroad')) mailPublic.push(entry);
    } else if (effKind === 4) {
      drives.push(entry);
    }
  }
  if (!mailPublic.length) return [];

  const nearestIn = (list: readonly IndexedRoad[], x: number, y: number, maxDist: number) => {
    let best: { dist: number; s: number; px: number; py: number; entry: IndexedRoad } | null = null;
    let limit = maxDist;
    for (const entry of list) {
      if (x < entry.x0 - limit || x > entry.x1 + limit || y < entry.y0 - limit || y > entry.y1 + limit) continue;
      const hit = nearestOnPolyline(x, y, entry.road.pts);
      if (hit.dist <= limit && (!best || hit.dist < best.dist)) {
        limit = hit.dist;
        best = { ...hit, entry };
      }
    }
    return best;
  };

  // Precompute driveway mouths joining mail-eligible public roads near any candidate building.
  const mouths: { drive: IndexedRoad; endIndex: 0 | -1; roadId: number; s: number }[] = [];
  for (const dr of drives) {
    if (!candidates.some((c) => c.x >= dr.x0 - 300 && c.x <= dr.x1 + 300 && c.y >= dr.y0 - 300 && c.y <= dr.y1 + 300)) continue;
    for (const endIndex of [0, -1] as const) {
      const p = endIndex === 0 ? dr.road.pts[0] : dr.road.pts[dr.road.pts.length - 1];
      const hit = nearestIn(mailPublic, p[0], p[1], 12);
      if (hit) mouths.push({ drive: dr, endIndex, roadId: hit.entry.road.id, s: hit.s });
    }
  }

  // Index building envelopes (both wings and sites) for fast safety checks.
  const buildingPool: { b: Building; r: number }[] = [];
  for (const b of input.allBuildings) {
    buildingPool.push({ b, r: Math.hypot(b.length, b.width) / 2 + 2 });
    if (b.site && b.site !== b) buildingPool.push({ b: b.site, r: Math.hypot(b.site.length, b.site.width) / 2 + 2 });
  }

  const occupiedBoxes: { x: number; y: number }[] = [];
  for (let i = 0; i < input.existingMailboxes.length; i++) {
    if (!input.retiredIndices?.has(i)) occupiedBoxes.push(input.existingMailboxes[i]);
  }

  const villageCentres: readonly (readonly [number, number])[] = utmSeed
    ? [input.village, ...ALL_VILLAGE_CENTRES]
    : [input.village];

  const inExcludedSite = (x: number, y: number): boolean => {
    for (const [nx, ny, nr] of NO_BOX_SITES) {
      if (Math.hypot(x - nx, y - ny) < nr) return true;
    }
    return inPortHawkesbury(x, y);
  };

  const safePoint = (px: number, py: number): boolean => {
    if (input.bounds) {
      const [xmin, ymin, xmax, ymax] = input.bounds;
      if (px < xmin || px > xmax || py < ymin || py > ymax) return false;
    }
    if (input.groundAt) {
      const g = input.groundAt(px, py);
      if (g !== null && g <= -0.2) return false;
    }
    if (inExcludedSite(px, py)) return false;
    if (input.excludes?.(px, py)) return false;
    for (const [bx, by] of bridgeEnds) {
      if (Math.hypot(px - bx, py - by) < 12) return false;
    }
    for (const entry of allPublic) {
      const lim = entry.halfWidth + 1.0;
      if (px < entry.x0 - lim || px > entry.x1 + lim || py < entry.y0 - lim || py > entry.y1 + lim) continue;
      if (nearestOnPolyline(px, py, entry.road.pts).dist < lim) return false;
    }
    for (const { b, r } of buildingPool) {
      if (Math.abs(px - b.x) > r || Math.abs(py - b.y) > r) continue;
      if (buildingClearanceHit(px, py, b, 1.5)) return false;
    }
    for (const m of occupiedBoxes) {
      if (Math.hypot(px - m.x, py - m.y) < 1.5) return false;
    }
    for (const c of input.communityBoxes) {
      if (Math.hypot(px - c.x, py - c.y) < 3.0) return false;
    }
    return true;
  };

  const added: GeneratedMailbox[] = [];
  for (const b of candidates) {
    if (b.ground <= -0.2) continue;
    if (inExcludedSite(b.x, b.y)) continue;
    if (villageCentres.some(([vx, vy]) => Math.hypot(b.x - vx, b.y - vy) < VILLAGE_EXCLUSION_RADIUS)) continue;
    if (input.communityBoxes.some((c) => Math.hypot(b.x - c.x, b.y - c.y) < COMMUNITY_BOX_EXCLUSION_M)) continue;

    const hit = nearestIn(mailPublic, b.x, b.y, 250);
    if (!hit) continue;
    let s = hit.s;
    let bestMouthDist = Infinity;
    for (const m of mouths) {
      if (m.roadId !== hit.entry.road.id || Math.abs(m.s - hit.s) > 40) continue;
      const pts = m.endIndex === 0 ? m.drive.road.pts : [...m.drive.road.pts].reverse();
      const lead = pts[Math.min(4, pts.length - 1)];
      const vx = lead[0] - pts[0][0], vy = lead[1] - pts[0][1];
      const tx = b.x - pts[0][0], ty = b.y - pts[0][1];
      if (vx * tx + vy * ty <= 0) continue;
      let minD = Infinity;
      for (const q of pts) {
        const d = Math.hypot(b.x - q[0], b.y - q[1]);
        if (d < minD) minD = d;
      }
      if (minD < Math.max(25, hit.dist * 0.65)) {
        const ds = Math.abs(m.s - hit.s);
        if (ds < bestMouthDist) {
          bestMouthDist = ds;
          s = m.s;
        }
      }
    }

    const basePt = polyAt(hit.entry.road.pts, s);
    const side = basePt.ux * (b.y - basePt.y) - basePt.uy * (b.x - basePt.x) >= 0 ? 1 : -1;
    const baseS = s + 2.5;
    const roadLen = hit.entry.length;
    const minS = roadLen >= 2 ? 1 : roadLen / 2;
    const maxS = roadLen >= 2 ? roadLen - 1 : roadLen / 2;

    let placed: { x: number; y: number; heading: number } | null = null;
    for (const delta of [0, 5, -5, 10, -10, 20, -20]) {
      const tryS = Math.max(minS, Math.min(maxS, baseS + delta));
      const pt = polyAt(hit.entry.road.pts, tryS);
      const w = hit.entry.halfWidth + 1.6;
      const x = Math.round((pt.x - side * pt.uy * w) * 1000) / 1000;
      const y = Math.round((pt.y + side * pt.ux * w) * 1000) / 1000;
      if (!safePoint(x, y)) continue;
      const rawHeading = (Math.atan2(side * pt.uy, -side * pt.ux) * 180) / Math.PI;
      const heading = Math.round((((rawHeading % 360) + 360) % 360) * 100) / 100;
      placed = { x, y, heading };
      break;
    }
    if (!placed) continue;

    const id = b.buildingId ?? b.id;
    // Shared overlap buildings seed by UTM coordinates so neighbouring areas (including Mabou/Port Hood) agree on style, tilt and parcel box.
    const sig = (utmSeed || isSharedBuildingPosition(b.x, b.y))
      ? mailboxBakeSignature(b.x, b.y, false)
      : mailboxBakeSignatureFromSeed(MABOU_MAILBOX_SEED + id, false);
    const box: GeneratedMailbox = { ...placed, ...sig, group: null };
    added.push(box);
    occupiedBoxes.push(box);
  }
  return added;
}
