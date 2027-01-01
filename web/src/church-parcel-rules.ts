import { CHURCH_FEATURES, CHURCH_GEOM, CHURCH_ORIGIN, CHURCH_SCALE } from './church-site';
import { isSideBySideId } from './mountain-hint-rules';
import { readSite } from './site';
import type { Place } from './places';
import type { Road } from './roads';
import type { Device } from './gamepad-rules';

/**
 * Pure rules for the River Denys Mountain church side-by-side parcel mission.
 * No DOM, no three.js: rendering never changes these rules.
 *
 * Every player-visible string stays free of mail-brand words (mail, post, route, shift, carrier, delivery)
 * so the mission works cleanly on both Just Drive: Judique and Judique mail mode.
 */

export type ChurchParcelTripId = 'church-parcel' | 'church-parcel-climb';
export type ParcelStartKind = 'store' | 'climb';
export type ParcelPhase = 'idle' | 'active' | 'delivered' | 'drowned';
export type ParcelTier = 'snug' | 'rattled' | 'crooked';

export interface ParcelPoint { x: number; z: number }
export interface ParcelPose { x: number; z: number; heading: number }

/** Hand-built Judique store pickup apron on Highway 19 (EPSG:2961). */
export const STORE_PICKUP_POS = { e: 617121.5, n: 5081475.0 } as const;
/** On-road spawn right outside the Judique store facing south toward River Denys Road (64 m ahead). */
export const STORE_START = {
  e: 617127.24,
  n: 5081475.06,
  heading: 2.9972, // ~171.7 deg CW from north (southbound on Highway 19)
} as const;
/** Short climb start on River Denys Road just before the rough mountain track (~4.2 km before the church). */
export const CLIMB_START = {
  e: 627698.7,
  n: 5080191.29,
  heading: 1.128422, // ~64.7 deg CW from north (eastbound up River Denys Road)
} as const;

export const STORE_PICKUP_RADIUS = 18;
export const STORE_REARM_RADIUS = 35;
export const PICKUP_MAX_SPEED = 1.4; // ~5 km/h
export const CHURCH_DROPOFF_RADIUS = 18;
export const DROPOFF_MAX_SPEED = 1.5; // ~5.4 km/h
export const DROPOFF_HOLD_SECONDS = 0.25;

/** Rattle thresholds: purely humorous flavour for the shortbread tin, never a failure condition. */
export const RATTLE_MID = 18;
export const RATTLE_HIGH = 42;

export const CHURCH_PARCEL_STORAGE_KEY = 'mmm.churchParcel.v1';

/** Legacy ?car= values that select an explicit ride (as in garage.ts); car=blender/code only picks the car mesh. */
const EXPLICIT_CAR_RIDES = new Set(['car', 'truck', 'horse', 'bike', 'drone', 'sxs', 'sxs-utility', 'sxs-crew', 'sxs-cabin']);

/** Rear cargo bed/rack mount positions in each side-by-side body's local coordinates (metres). */
export const PARCEL_MOUNTS: Readonly<Record<string, { x: number; y: number; z: number }>> = Object.freeze({
  sxs: { x: 0, y: 1.10, z: 1.10 },
  'sxs-utility': { x: 0, y: 1.05, z: 1.10 },
  'sxs-crew': { x: 0, y: 1.07, z: 1.66 },
  'sxs-cabin': { x: 0, y: 1.96, z: 0.95 },
});
export const DEFAULT_PARCEL_MOUNT = Object.freeze({ x: 0, y: 1.08, z: 1.15 });

export function parcelMountFor(rideId: string): { x: number; y: number; z: number } {
  return PARCEL_MOUNTS[rideId] ?? DEFAULT_PARCEL_MOUNT;
}

export function startKindForTrip(trip: ChurchParcelTripId): ParcelStartKind {
  return trip === 'church-parcel-climb' ? 'climb' : 'store';
}

export function tripIdForStartKind(kind: ParcelStartKind): ChurchParcelTripId {
  return kind === 'climb' ? 'church-parcel-climb' : 'church-parcel';
}

/** Recognise the church parcel trip link values. Unknown or quarry trips return null. */
export function churchParcelTripId(params: URLSearchParams): ChurchParcelTripId | null {
  const value = params.get('trip');
  return value === 'church-parcel' || value === 'church-parcel-climb' ? value : null;
}

/**
 * Expand a church parcel trip query. Explicit contradictory area, 1884 era, or non-SxS vehicle (`?vehicle=` or `?car=`)
 * wins and cancels the trip. Any side-by-side variant (`sxs`, `sxs-utility`, `sxs-crew`, `sxs-cabin`) keeps the trip.
 * Preserves `driveAt` so settings reloads (e.g. Weather Apply) keep the player's place.
 */
export function churchParcelParams(params: URLSearchParams, siteEra?: string | null): URLSearchParams {
  if (!churchParcelTripId(params)) return params;
  const result = new URLSearchParams(params);
  const area = params.get('area');
  const era = siteEra ?? params.get('era') ?? null;
  const rawVehicle = params.get('vehicle');
  const rawCar = params.get('car');
  const explicitRide = rawVehicle ?? (rawCar && EXPLICIT_CAR_RIDES.has(rawCar) ? rawCar : null);
  if ((area && area !== 'judique') || era === '1884' || (explicitRide && !isSideBySideId(explicitRide))) {
    result.delete('trip');
    return result;
  }
  result.set('area', 'judique');
  if (!explicitRide) result.set('vehicle', 'sxs');
  for (const key of ['start', 'road', 'f', 'dir']) result.delete(key);
  return result;
}

/** Canonicalise a church parcel link on boot before siteArea() reads location. */
export function bootChurchParcelParams(params: URLSearchParams): URLSearchParams {
  const trip = churchParcelTripId(params);
  if (!trip) return params;
  const site = typeof location !== 'undefined'
    ? readSite(location.hostname, location.pathname, params)
    : { brand: 'mail' as const, area: null, era: null };
  const next = churchParcelParams(params, site.era);
  if (typeof location === 'undefined' || typeof history === 'undefined') return next;
  const path = site.brand === 'just' && churchParcelTripId(next)
    ? '/judique'
    : location.pathname;
  const query = next.toString();
  const target = query ? `${path}?${query}${location.hash}` : `${path}${location.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (target !== current) {
    history.replaceState(history.state, '', target);
  }
  return next;
}

/** Build the direct URL that starts the church parcel mission in the current brand, preserving mode on the mail host. */
export function churchParcelAddress(id: ChurchParcelTripId = 'church-parcel', forcedMode?: 'explore' | 'mail'): string {
  const raw = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const site = typeof location !== 'undefined'
    ? readSite(location.hostname, location.pathname, raw)
    : { brand: 'mail' as const, area: null, era: null };
  const base = new URLSearchParams({ trip: id });
  if (raw.get('site') === 'just' && site.brand === 'just') base.set('site', 'just');
  if (site.brand !== 'just') {
    const mode = forcedMode ?? (raw.get('mode') === 'mail' || raw.get('mode') === 'explore' ? raw.get('mode') : null);
    if (mode) base.set('mode', mode);
  }
  const q = churchParcelParams(base);
  const path = site.brand === 'just' ? '/judique' : (typeof location !== 'undefined' ? location.pathname : '/');
  return `${path}?${q}`;
}

/**
 * Sync query params with an active or ended church parcel mission so in-page reloads
 * (such as Settings -> Weather Apply) preserve an in-place mission and never restart a finished one.
 */
export function syncChurchParcelTripParams(
  params: URLSearchParams,
  trip: ChurchParcelTripId | null,
  rideKind?: string,
  clearDriveAt = false,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (trip) {
    next.set('trip', trip);
    const rawVehicle = next.get('vehicle');
    const rawCar = next.get('car');
    if (rawVehicle && !isSideBySideId(rawVehicle)) {
      next.set('vehicle', rideKind && isSideBySideId(rideKind) ? rideKind : 'sxs');
    } else if (!rawVehicle && rideKind && isSideBySideId(rideKind) && rideKind !== 'sxs') {
      next.set('vehicle', rideKind);
    }
    if (rawCar && EXPLICIT_CAR_RIDES.has(rawCar) && !isSideBySideId(rawCar)) {
      next.delete('car');
    }
    if (clearDriveAt) next.delete('driveAt');
  } else if (churchParcelTripId(next)) {
    next.delete('trip');
  }
  return next;
}

/** Update location.search via replaceState to match an active or ended mission without reloading. */
export function syncChurchParcelTripUrl(
  trip: ChurchParcelTripId | null,
  rideKind?: string,
  clearDriveAt = false,
): void {
  if (typeof location === 'undefined' || typeof history === 'undefined') return;
  const currentParams = new URLSearchParams(location.search);
  const next = syncChurchParcelTripParams(currentParams, trip, rideKind, clearDriveAt);
  const query = next.toString();
  const target = query ? `${location.pathname}?${query}${location.hash}` : `${location.pathname}${location.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (target !== current) {
    history.replaceState(history.state, '', target);
  }
}

/** Places menu entry for Judique (shown in Just Drive: Judique). */
export function churchParcelPlace(): Place {
  return {
    id: 'church-parcel',
    area: 'judique',
    name: 'Parcel to the mountain church',
    kind: 'site',
    e: STORE_START.e,
    n: STORE_START.n,
    note: 'Take the side-by-side from the Judique store up River Denys Road to River Denys Mountain church.',
    sources: ['src/church-parcel-rules.ts'],
    mission: 'church-parcel',
  };
}

export const PROMPT_TITLE = 'Mountain church parcel';
export const PROMPT_TEXT = 'A box of choir hymnals and a tin of shortbread needs to get up to River Denys Mountain church. River Denys Road is mostly ruts past the gravel — take the side-by-side.';
export const OFF_SXS_HUD_LINE = 'Switch back to the side-by-side for the parcel';

export function pickupButtonLabel(alreadySxs: boolean, device: Device): string {
  const base = alreadySxs ? 'Take the parcel' : 'Switch to side-by-side & take parcel';
  if (device === 'gamepad') return `${base} · Y / Triangle`;
  if (device === 'keyboard') return `${base} · Enter`;
  return base;
}

export function parcelTierOf(rattle: number): ParcelTier {
  if (rattle >= RATTLE_HIGH) return 'crooked';
  if (rattle >= RATTLE_MID) return 'rattled';
  return 'snug';
}

export function parcelTierLabel(tier: ParcelTier): string {
  if (tier === 'crooked') return 'Crooked';
  if (tier === 'rattled') return 'Rattled';
  return 'Snug';
}

export function formatMissionClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function formatDistance(metres: number): string {
  const m = Math.max(0, metres);
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
}

export interface MissionCardCopy {
  tag: string;
  title: string;
  lines: readonly string[];
  primary: string;
  secondary: string;
}

export function completionCardCopy(
  tier: ParcelTier,
  elapsed: number,
  best: number | null,
  isNewBest: boolean,
  recordable = true,
): MissionCardCopy {
  const story = tier === 'snug'
    ? [
        'Left by the tower steps, right side up. The hymnals are dry and the shortbread survived River Denys Road in one piece.',
        'The caretaker says nobody has brought a box up here without losing a hubcap since 2014.',
      ]
    : tier === 'rattled'
      ? [
          'Left by the tower steps. The hymnals are fine. The shortbread is now mostly shortbread crumbs, which the choir eats anyway.',
          'River Denys Road kept its usual score against suspension bolts.',
        ]
      : [
          'Left by the tower steps, slightly lopsided. The box looks like it came up the mountain on its own, which it nearly did.',
          'The caretaker put the kettle on anyway. Step inside the church for a quiet look whenever you like.',
        ];
  const bestTail = !recordable
    ? ''
    : isNewBest || best === null
      ? ' New best on this device.'
      : ` Best on this device: ${formatMissionClock(best)}.`;
  return {
    tag: PROMPT_TITLE,
    title: 'Parcel at the mountain church',
    lines: [
      ...story,
      `Trip: ${formatMissionClock(elapsed)} · Parcel: ${parcelTierLabel(tier)}.${bestTail}`,
    ],
    primary: 'Keep exploring',
    secondary: 'Run it again from the store',
  };
}

export function drownedCardCopy(): MissionCardCopy {
  return {
    tag: PROMPT_TITLE,
    title: 'The hymnals took a swim',
    lines: [
      'The side-by-side found water deeper than the floorboard. The choir box is floating back toward Judique on its own schedule.',
      'No harm done — there is a dry spare box back on the store counter.',
    ],
    primary: 'Try again from the store',
    secondary: 'Keep driving',
  };
}

/** Read and save the player's local best completion time separately per start kind ('store' vs 'climb'). */
type Store = Pick<Storage, 'getItem' | 'setItem'>;

function readBestMap(storage?: () => Store): Partial<Record<ParcelStartKind, number>> {
  try {
    const raw = (storage ? storage() : localStorage).getItem(CHURCH_PARCEL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Partial<Record<ParcelStartKind, number>> = {};
    for (const k of ['store', 'climb'] as const) {
      const v = parsed[k];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export function readChurchParcelBest(kind: ParcelStartKind = 'store', storage?: () => Store): number | null {
  return readBestMap(storage)[kind] ?? null;
}

export function recordChurchParcelBest(
  elapsed: number,
  kind: ParcelStartKind = 'store',
  storage?: () => Store,
): { best: number; isNewBest: boolean } {
  const clean = Math.max(1, Math.round(elapsed * 10) / 10);
  const map = readBestMap(storage);
  const prev = map[kind] ?? null;
  const isNewBest = prev === null || clean < prev;
  const best = isNewBest ? clean : prev;
  if (isNewBest) {
    try {
      (storage ? storage() : localStorage).setItem(CHURCH_PARCEL_STORAGE_KEY, JSON.stringify({ ...map, [kind]: best }));
    } catch { /* blocked storage */ }
  }
  return { best, isNewBest };
}

/** World coordinates of the church front tower steps and the drop-off parcel spot beside them. */
export function churchStepsWorld(village: readonly [number, number]): ParcelPoint {
  const heading = 297.65 * Math.PI / 180;
  const sin = Math.sin(heading), cos = Math.cos(heading);
  const lx = CHURCH_GEOM.tower.x1 + CHURCH_FEATURES.steps.run;
  const lz = CHURCH_FEATURES.steps.u;
  return {
    x: (CHURCH_ORIGIN[0] - village[0]) + CHURCH_SCALE * (lx * sin + lz * cos),
    z: (village[1] - CHURCH_ORIGIN[1]) + CHURCH_SCALE * (-lx * cos + lz * sin),
  };
}

export function churchParcelDropWorld(village: readonly [number, number]): ParcelPoint {
  const heading = 297.65 * Math.PI / 180;
  const sin = Math.sin(heading), cos = Math.cos(heading);
  // Just to the NNE side of the tower steps on open ground, clear of the doorway walkway and solids.
  const lx = CHURCH_GEOM.tower.x1 + CHURCH_FEATURES.steps.run + 0.55;
  const lz = CHURCH_FEATURES.steps.u + 1.05;
  return {
    x: (CHURCH_ORIGIN[0] - village[0]) + CHURCH_SCALE * (lx * sin + lz * cos),
    z: (village[1] - CHURCH_ORIGIN[1]) + CHURCH_SCALE * (-lx * cos + lz * sin),
  };
}

export function storePickupWorld(village: readonly [number, number]): ParcelPoint {
  return { x: STORE_PICKUP_POS.e - village[0], z: village[1] - STORE_PICKUP_POS.n };
}

export function storeStartPose(village: readonly [number, number]): ParcelPose {
  return { x: STORE_START.e - village[0], z: village[1] - STORE_START.n, heading: STORE_START.heading };
}

export function climbStartPose(village: readonly [number, number]): ParcelPose {
  return { x: CLIMB_START.e - village[0], z: village[1] - CLIMB_START.n, heading: CLIMB_START.heading };
}

/** Check whether a world point lies inside the church gravel lot (church-site.ts LOT = [4.0, 6.3, 26.5, 16.8]). */
export function inChurchLot(x: number, z: number, village: readonly [number, number]): boolean {
  const heading = 297.65 * Math.PI / 180;
  const sin = Math.sin(heading), cos = Math.cos(heading);
  const ox = CHURCH_ORIGIN[0] - village[0], oz = village[1] - CHURCH_ORIGIN[1];
  const dx = (x - ox) / CHURCH_SCALE, dz = (z - oz) / CHURCH_SCALE;
  const lx = dx * sin - dz * cos, lz = dx * cos + dz * sin;
  return lx >= 3.5 && lx <= 27.0 && lz >= 5.5 && lz <= 17.5;
}

export interface ChurchParcelRoute {
  readonly points: readonly ParcelPoint[];
  readonly cumulative: readonly number[];
  readonly length: number;
  readonly turnAt: number;
  readonly roughAt: number;
  readonly trackAt: number;
  readonly destination: ParcelPoint;
}

const nearPt = (ax: number, az: number, bx: number, bz: number, tol = 2.0) => Math.hypot(ax - bx, az - bz) <= tol;

/**
 * Build the store-to-church path from the real baked Judique road polylines:
 * Highway 19 south from the store -> River Denys Road (paved -> gravel/rough -> mountain track) -> church steps.
 * Falls back cleanly to a direct segment if road pieces are absent (e.g. minimal unit-test roads).
 */
export function buildChurchParcelRoute(
  roads: readonly Pick<Road, 'name' | 'kind' | 'bridge' | 'pts'>[],
  village: readonly [number, number],
): ChurchParcelRoute {
  const start = storeStartPose(village);
  const dest = churchStepsWorld(village);
  const raw: ParcelPoint[] = [{ x: start.x, z: start.z }];

  const rdrPieces = roads.filter(r => !r.bridge && r.name === 'River Denys Road' && r.pts.length >= 2);
  let turnAt = 0;
  let roughAt = 4800;
  let trackAt = 12000;

  if (rdrPieces.length > 0) {
    let first: typeof rdrPieces[number] | null = null;
    let firstReverse = false;
    let bestD = Infinity;
    for (const piece of rdrPieces) {
      const a = piece.pts[0], b = piece.pts[piece.pts.length - 1];
      const da = Math.hypot(a[0] - start.x, a[1] - start.z);
      const db = Math.hypot(b[0] - start.x, b[1] - start.z);
      if (da < bestD) { bestD = da; first = piece; firstReverse = false; }
      if (db < bestD) { bestD = db; first = piece; firstReverse = true; }
    }

    const used = new Set<typeof rdrPieces[number]>();
    let piece: typeof rdrPieces[number] | null = first;
    let reverse = firstReverse;
    let distSoFar = 0;

    if (piece) {
      const mouth = reverse ? piece.pts[piece.pts.length - 1] : piece.pts[0];
      turnAt = Math.hypot(mouth[0] - start.x, mouth[1] - start.z);
      distSoFar = turnAt;
      let trackMarked = false;
      while (piece && !used.has(piece)) {
        used.add(piece);
        if (!trackMarked && piece.kind >= 4) {
          trackAt = distSoFar;
          trackMarked = true;
        }
        const pts = reverse ? [...piece.pts].reverse() : piece.pts;
        let stopIdx = pts.length - 1;
        let nearChurch = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - dest.x, pts[i][1] - dest.z);
          if (d < nearChurch) { nearChurch = d; stopIdx = i; }
        }
        const reachesChurch = nearChurch < 60;
        const limit = reachesChurch ? stopIdx : pts.length - 1;
        for (let i = 0; i <= limit; i++) {
          const [px, pz] = pts[i];
          const prev = raw[raw.length - 1];
          const step = Math.hypot(px - prev.x, pz - prev.z);
          if (step > 0.1) {
            distSoFar += step;
            raw.push({ x: px, z: pz });
          }
        }
        if (reachesChurch) break;
        const tail = pts[pts.length - 1];
        let nextPiece: typeof rdrPieces[number] | null = null;
        let nextRev = false;
        for (const cand of rdrPieces) {
          if (used.has(cand)) continue;
          const ca = cand.pts[0], cb = cand.pts[cand.pts.length - 1];
          if (nearPt(ca[0], ca[1], tail[0], tail[1])) { nextPiece = cand; nextRev = false; break; }
          if (nearPt(cb[0], cb[1], tail[0], tail[1])) { nextPiece = cand; nextRev = true; break; }
        }
        piece = nextPiece;
        reverse = nextRev;
      }
      roughAt = turnAt + 4800;
    }
  }

  const last = raw[raw.length - 1];
  if (Math.hypot(dest.x - last.x, dest.z - last.z) > 0.5) raw.push(dest);

  const points: ParcelPoint[] = [raw[0]];
  for (let i = 1; i < raw.length - 1; i++) {
    const prev = points[points.length - 1];
    if (i === 1 || Math.hypot(raw[i].x - prev.x, raw[i].z - prev.z) >= 20) {
      points.push(raw[i]);
    }
  }
  if (raw.length > 1) points.push(raw[raw.length - 1]);

  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  const length = cumulative[cumulative.length - 1];
  return { points, cumulative, length, turnAt, roughAt: Math.min(roughAt, length), trackAt: Math.min(trackAt, length), destination: dest };
}

export interface RouteProgress {
  along: number;
  remaining: number;
  offRouteDist: number;
}

export function parcelRouteProgress(route: ChurchParcelRoute, x: number, z: number): RouteProgress {
  let bestDist2 = Infinity;
  let along = 0;
  const pts = route.points;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
    const px = a.x + dx * t, pz = a.z + dz * t;
    const d2 = (x - px) ** 2 + (z - pz) ** 2;
    if (d2 < bestDist2) {
      bestDist2 = d2;
      along = route.cumulative[i - 1] + (route.cumulative[i] - route.cumulative[i - 1]) * t;
    }
  }
  const offRouteDist = Math.sqrt(bestDist2);
  const direct = Math.hypot(route.destination.x - x, route.destination.z - z);
  const remaining = offRouteDist > 250 ? direct : Math.max(0, route.length - along);
  return { along, remaining, offRouteDist };
}

export function parcelHudLine(route: ChurchParcelRoute, progress: RouteProgress, elapsed: number, tier: ParcelTier): string {
  let cue: string;
  if (progress.remaining <= 220) cue = 'Pull up by the church steps';
  else if (progress.offRouteDist > 250) cue = 'Head up to River Denys Mountain church';
  else if (progress.along < route.turnAt + 12) cue = 'Left onto River Denys Road';
  else if (progress.along >= route.trackAt) cue = 'River Denys Road · mountain track';
  else if (progress.along >= route.roughAt) cue = 'River Denys Road · rough ruts';
  else cue = 'River Denys Road';
  return `${cue} · ${formatDistance(progress.remaining)} · ${parcelTierLabel(tier)} · ${formatMissionClock(elapsed)}`;
}

export interface ParcelStepInput {
  x: number;
  z: number;
  speed: number;
  vy: number;
  airborne: boolean;
  sunk: number;
  rideKind: string;
  active: boolean;
  surfaceName?: string;
}

export interface ParcelStepEvent {
  readonly kind: 'none' | 'delivered' | 'drowned';
}

/** Pure mission state machine for pickup prompt, active carry (SxS-only), rattle flavour, drop-off and water recovery. */
export class ChurchParcelState {
  phase: ParcelPhase = 'idle';
  startKind: ParcelStartKind = 'store';
  recordable = true;
  elapsed = 0;
  rattle = 0;
  pickupPrompt = false;
  private pickupDismissed = false;
  private dropoffHold = 0;
  private wasAirborne = false;
  private lastVy = 0;
  private smashTime = 0;

  constructor(
    private readonly village: readonly [number, number],
    readonly storeSpot: ParcelPoint = storePickupWorld(village),
    readonly churchSpot: ParcelPoint = churchStepsWorld(village),
  ) {}

  get tier(): ParcelTier { return parcelTierOf(this.rattle); }

  start(kind: ParcelStartKind = 'store', recordable = true): void {
    this.phase = 'active';
    this.startKind = kind;
    this.recordable = recordable;
    this.smashTime = 0;
    this.elapsed = 0;
    this.rattle = 0;
    this.pickupPrompt = false;
    this.pickupDismissed = true;
    this.dropoffHold = 0;
    this.wasAirborne = false;
    this.lastVy = 0;
  }

  cancel(): void {
    this.phase = 'idle';
    this.elapsed = 0;
    this.rattle = 0;
    this.pickupPrompt = false;
    this.pickupDismissed = true;
    this.dropoffHold = 0;
    this.wasAirborne = false;
    this.lastVy = 0;
  }

  dismissPickup(): void {
    this.pickupPrompt = false;
    this.pickupDismissed = true;
  }

  /** Called when an in-place jump (e.g. Start where I am) shortens a live run. */
  markUnrecordable(): void {
    this.recordable = false;
  }

  /** Invincible, or three seconds in all of ploughing through the woods, keeps a live run out of the best times. */
  watchSmash(dt: number, invincible: boolean, ploughing: boolean): void {
    if (this.phase !== 'active') return;
    if (ploughing) this.smashTime += dt;
    if (invincible || this.smashTime > 3) this.markUnrecordable();
  }

  inDropoffZone(x: number, z: number): boolean {
    return Math.hypot(x - this.churchSpot.x, z - this.churchSpot.z) <= CHURCH_DROPOFF_RADIUS
      || inChurchLot(x, z, this.village);
  }

  update(dt: number, probe: ParcelStepInput): ParcelStepEvent {
    const step = Math.max(0, Math.min(dt, 0.1));
    if (this.phase === 'idle') {
      const dStore = Math.hypot(probe.x - this.storeSpot.x, probe.z - this.storeSpot.z);
      if (dStore > STORE_REARM_RADIUS) this.pickupDismissed = false;
      const eligibleRide = !!probe.rideKind && probe.rideKind !== 'horse' && probe.rideKind !== 'bike' && probe.rideKind !== 'drone';
      this.pickupPrompt = probe.active && eligibleRide && !this.pickupDismissed && !probe.airborne && probe.sunk <= 0
        && dStore <= STORE_PICKUP_RADIUS && Math.abs(probe.speed) <= PICKUP_MAX_SPEED;
      return { kind: 'none' };
    }

    this.pickupPrompt = false;
    if (this.phase !== 'active' || !probe.active) return { kind: 'none' };

    this.elapsed += step;

    // The parcel stays strapped to the side-by-side: driving another fleet vehicle cannot deliver or drown it.
    if (!isSideBySideId(probe.rideKind)) {
      this.dropoffHold = 0;
      this.wasAirborne = false;
      this.lastVy = 0;
      return { kind: 'none' };
    }

    // Only sinking in water soft-fails the run; bumps and speed only add humorous shortbread rattle.
    if (probe.sunk > 0) {
      this.phase = 'drowned';
      return { kind: 'drowned' };
    }

    // Gentle rattle accumulation from hard landings or fast driving over rough gravel/mud.
    if (this.wasAirborne && !probe.airborne && this.lastVy < -3.2) {
      this.rattle = Math.min(100, this.rattle + Math.min(18, (-this.lastVy - 2.5) * 3.5));
    }
    const speedKmh = Math.abs(probe.speed) * 3.6;
    const roughSurface = probe.surfaceName === 'rough gravel' || probe.surfaceName === 'track' || probe.surfaceName === 'grass';
    if (roughSurface && speedKmh > 48) {
      this.rattle = Math.min(100, this.rattle + (speedKmh - 48) * 0.055 * step);
    }
    this.wasAirborne = probe.airborne;
    this.lastVy = probe.vy;

    // Drop-off at the church steps or gravel lot once slowed to a calm stop in the side-by-side.
    if (this.inDropoffZone(probe.x, probe.z) && !probe.airborne && Math.abs(probe.speed) <= DROPOFF_MAX_SPEED) {
      this.dropoffHold += step;
      if (this.dropoffHold >= DROPOFF_HOLD_SECONDS) {
        this.phase = 'delivered';
        return { kind: 'delivered' };
      }
    } else {
      this.dropoffHold = 0;
    }

    return { kind: 'none' };
  }
}
