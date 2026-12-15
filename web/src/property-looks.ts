import { buildingAnchorSeed, type Building, type BuildingStyle } from './buildings';
import { canonicalBuildingKind } from './shared-buildings';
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
  const primaryList = [...primaryById.entries()];
  for (const [, ov] of entries) {
    const [oe, on] = ov.at;
    const nearby: { id: string; dist: number }[] = [];
    for (const [candId, cand] of primaryList) {
      const site = cand.site ?? cand;
      const dist = Math.hypot(site.x - oe, site.y - on);
      if (dist <= MATCH_RADIUS_M) nearby.push({ id: candId, dist });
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
  for (const [id, ov] of matched) {
    if (ov.gone) goneIds.add(Number(id));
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
    if (nextKind === b.kind && nextEave === b.eave && nextRidge === b.ridge) {
      buildings.push(b);
      continue;
    }
    changedBuildings = true;
    const updated = { ...b, kind: nextKind, eave: nextEave, ridge: nextRidge };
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

  return { buildings: changedBuildings ? buildings : list, styles, roofBoxes, goneIds };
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
  readonly bridge?: boolean;
  readonly pts: readonly (readonly [number, number])[];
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
      const sigGrouped = signatureFor(lt, true);
      let matched = false;
      for (const g of frameClaimants.keys()) {
        const members = groupMembers.get(g) ?? [];
        for (const idx of members) {
          const d = Math.hypot(mailboxes[idx].x - lt.px, mailboxes[idx].y - lt.py);
          if (d < MAX_SIG_DIST && matchesBakeSignature(mailboxes[idx], sigGrouped)) {
            addFrameClaimant(g, lt);
            matched = true;
            break;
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
      const claimantSlotCount = new Map<number, number>();
      for (const c of claimants) {
        const sig = signatureFor(c, true);
        let count = 0;
        for (const idx of members) if (matchesBakeSignature(mailboxes[idx], sig)) count++;
        claimantSlotCount.set(c.id, count);
      }
      for (const idx of members) {
        const mb = mailboxes[idx];
        const liveMatches = claimants.filter((c) => !c.isGone && matchesBakeSignature(mb, signatureFor(c, true)));
        const goneMatches = claimants.filter((c) => c.isGone && matchesBakeSignature(mb, signatureFor(c, true)));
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
