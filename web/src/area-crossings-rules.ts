import { AREA_CROSSINGS, type AreaCrossing } from './area-crossings-data';
import type { Site } from './site';

export type { AreaCrossing } from './area-crossings-data';
export { AREA_CROSSINGS } from './area-crossings-data';

export interface AreaSignLabel {
  readonly displayName: string;
  readonly signLines: readonly string[];
}

/** Real public place names for each baked area (plain text; no business names). */
export const AREA_SIGN_LABELS: Readonly<Record<string, AreaSignLabel>> = Object.freeze({
  mabou: { displayName: 'Mabou', signLines: ['MABOU'] },
  judique: { displayName: 'Judique', signLines: ['JUDIQUE'] },
  porthood: { displayName: 'Port Hood', signLines: ['PORT HOOD'] },
  westbay: { displayName: 'West Bay', signLines: ['WEST BAY'] },
  pointtupper: { displayName: 'Point Tupper and Port Hawkesbury', signLines: ['PORT HAWKESBURY', 'POINT TUPPER'] },
  cansocauseway: { displayName: 'Canso Causeway and Troy', signLines: ['CANSO CAUSEWAY', 'TROY'] },
});

export function areaSignLabel(areaId: string): AreaSignLabel {
  return AREA_SIGN_LABELS[areaId] ?? { displayName: areaId, signLines: [areaId.toUpperCase()] };
}

export function crossingsForArea(areaId: string): readonly AreaCrossing[] {
  return AREA_CROSSINGS.filter((c) => c.from === areaId);
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function wrapAngleDiffRad(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** Match an Edge gate (at the exact playable wall in world metres) to its baked area crossing. */
export function matchGateCrossing(
  wallX: number,
  wallZ: number,
  headingRad: number,
  village: readonly [number, number],
  crossings: readonly AreaCrossing[],
): AreaCrossing | null {
  const gateE = wallX + village[0];
  const gateN = village[1] - wallZ;
  let best: AreaCrossing | null = null;
  let bestDist = Infinity;
  for (const c of crossings) {
    const d = Math.hypot(c.gateE - gateE, c.gateN - gateN);
    if (d > 2.5) continue;
    if (wrapAngleDiffRad(headingRad, c.gateHeading * DEG_TO_RAD) > 25 * DEG_TO_RAD) continue;
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

export interface CrossingVehicleState {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
}

export type CrossingEvent =
  | { readonly kind: 'cross'; readonly crossing: AreaCrossing }
  | { readonly kind: 'mail-prompt'; readonly crossing: AreaCrossing };

/**
 * Evaluate whether the driven vehicle is crossing an area line (Just Drive)
 * or approaching a route-end crossing (Mail mode).
 */
export function evaluateCrossing(
  vehicle: CrossingVehicleState,
  village: readonly [number, number],
  crossings: readonly AreaCrossing[],
  mailMode: boolean,
): CrossingEvent | null {
  const [ve, vn] = village;
  let best: CrossingEvent | null = null;
  let bestScore = Infinity;

  for (const c of crossings) {
    const wx = c.gateE - ve;
    const wz = vn - c.gateN;
    const h = c.gateHeading * DEG_TO_RAD;
    // Outward unit vector in world space (+x east, -z north).
    const ux = Math.sin(h);
    const uz = -Math.cos(h);
    const rx = Math.cos(h);
    const rz = Math.sin(h);
    const dx = vehicle.x - wx;
    const dz = vehicle.z - wz;
    const along = dx * ux + dz * uz;
    const lateral = Math.abs(dx * rx + dz * rz);
    const headingCos = Math.cos(vehicle.heading - h);

    if (mailMode) {
      if (lateral <= c.halfWidth + 6.5 && along >= -30 && along <= 8 && headingCos > 0.2) {
        const score = Math.abs(along) + lateral;
        if (score < bestScore) {
          bestScore = score;
          best = { kind: 'mail-prompt', crossing: c };
        }
      }
      continue;
    }

    // Just Drive: trigger just before Vehicle.clampBounds() slows the car at along = 0.
    if (lateral > c.halfWidth + 4.5) continue;
    if (headingCos <= 0.35) continue;
    if (along < -3.5 || along > 12) continue;
    if (vehicle.speed < 0.35 && along < -1.8) continue;
    const score = Math.abs(along) + lateral;
    if (score < bestScore) {
      bestScore = score;
      best = { kind: 'cross', crossing: c };
    }
  }
  return best;
}

/** Distance from vehicle to a crossing gate in metres. */
export function distanceToCrossingGate(
  vehicle: Pick<CrossingVehicleState, 'x' | 'z'>,
  village: readonly [number, number],
  crossing: AreaCrossing,
): number {
  const wx = crossing.gateE - village[0];
  const wz = village[1] - crossing.gateN;
  return Math.hypot(vehicle.x - wx, vehicle.z - wz);
}

const STRIP_ON_CROSSING = [
  'at', 'road', 'f', 'dir', 'start', 'trip', 'poster',
  'demo', 'shot', 'cam', 'camground', 'daily', 'title',
] as const;

export interface CrossingRuntimeState {
  readonly vehicleId?: string;
  readonly trailerAttached?: boolean;
  readonly view?: 'chase' | 'seat';
}

const formatCoord = (value: number) => String(Math.round(value * 100) / 100);
const formatHeading = (deg: number) => String(Math.round(((deg % 360) + 360) % 360 * 10) / 10);

/**
 * Build the destination address for crossing into `crossing.to`.
 * Preserves car choice, time of day, weather, radio and settings while moving `driveAt`
 * to the neighbour's arrival spot and ensuring explore / Just Drive mode on arrival.
 */
export function buildCrossingUrl(
  site: Site,
  crossing: AreaCrossing,
  pathname: string,
  currentParams: URLSearchParams,
  runtime: CrossingRuntimeState = {},
): string {
  const query = new URLSearchParams(currentParams);
  for (const key of STRIP_ON_CROSSING) query.delete(key);

  if (runtime.vehicleId && runtime.vehicleId !== 'drone') {
    if (runtime.vehicleId !== 'car' || query.has('vehicle') || query.has('car')) {
      query.delete('car');
      query.set('vehicle', runtime.vehicleId);
    }
  }
  if (runtime.vehicleId === 'truck' && runtime.trailerAttached) {
    if (!query.has('trailer')) query.set('trailer', '1');
  } else if (runtime.trailerAttached === false) {
    query.delete('trailer');
  }
  if (runtime.view === 'seat') query.set('view', 'seat');
  else if (runtime.view === 'chase') query.delete('view');

  query.set(
    'driveAt',
    `${formatCoord(crossing.arriveE)},${formatCoord(crossing.arriveN)},${formatHeading(crossing.arriveHeading)}`,
  );

  if (site.brand === 'just') {
    query.delete('area');
    query.delete('mode');
    return `/${crossing.to}?${query}`;
  }
  // Mail host: always arrive in explore (Just Drive) so driveAt is honoured even when entering Mabou.
  query.set('area', crossing.to);
  query.set('mode', 'explore');
  return `${pathname}?${query}`;
}

export const CROSSING_HANDOFF_KEY = 'mmm.crossing.handoff';
export const HANDOFF_TTL_MS = 45_000;
export const MAX_CARRY_SPEED = 35;

export interface CrossingHandoff {
  readonly from: string;
  readonly to: string;
  readonly road: string;
  readonly arriveE: number;
  readonly arriveN: number;
  readonly arriveHeading: number;
  readonly speed: number;
  readonly radioDial: string | null;
  readonly ts: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function writeCrossingHandoff(
  crossing: AreaCrossing,
  speed: number,
  radioDial: string | null,
  storage?: StorageLike | null,
  now = Date.now(),
): void {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  if (!store) return;
  const clamped = Number.isFinite(speed) && speed > 0 ? Math.min(speed, MAX_CARRY_SPEED) : 0;
  const payload: CrossingHandoff = {
    from: crossing.from,
    to: crossing.to,
    road: crossing.road,
    arriveE: crossing.arriveE,
    arriveN: crossing.arriveN,
    arriveHeading: crossing.arriveHeading,
    speed: Math.round(clamped * 100) / 100,
    radioDial,
    ts: now,
  };
  try { store.setItem(CROSSING_HANDOFF_KEY, JSON.stringify(payload)); } catch { /* private mode */ }
}

/**
 * Consume a fresh one-shot crossing handoff matching this area and its `driveAt` pose.
 * Returns null for ordinary visits, reloads, stale entries or mismatched URLs.
 */
export function readCrossingHandoff(
  areaId: string,
  params: URLSearchParams,
  storage?: StorageLike | null,
  now = Date.now(),
): CrossingHandoff | null {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(CROSSING_HANDOFF_KEY);
    if (raw !== null) store.removeItem(CROSSING_HANDOFF_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CrossingHandoff>;
    if (parsed.to !== areaId || typeof parsed.from !== 'string') return null;
    if (typeof parsed.ts !== 'number' || !Number.isFinite(parsed.ts)) return null;
    if (now < parsed.ts - 5000 || now - parsed.ts > HANDOFF_TTL_MS) return null;
    if (typeof parsed.arriveE !== 'number' || typeof parsed.arriveN !== 'number' || typeof parsed.arriveHeading !== 'number') return null;
    if (!Number.isFinite(parsed.arriveE) || !Number.isFinite(parsed.arriveN) || !Number.isFinite(parsed.arriveHeading)) return null;
    const driveAt = params.get('driveAt')?.split(',').map(Number);
    if (!driveAt || driveAt.length !== 3 || !driveAt.every(Number.isFinite)) return null;
    if (Math.hypot(driveAt[0] - parsed.arriveE, driveAt[1] - parsed.arriveN) > 2.5) return null;
    const speed = typeof parsed.speed === 'number' && Number.isFinite(parsed.speed) && parsed.speed > 0
      ? Math.min(parsed.speed, MAX_CARRY_SPEED) : 0;
    const radioDial = typeof parsed.radioDial === 'string' && parsed.radioDial.length > 0 ? parsed.radioDial : null;
    return {
      from: parsed.from,
      to: parsed.to,
      road: typeof parsed.road === 'string' ? parsed.road : '',
      arriveE: parsed.arriveE,
      arriveN: parsed.arriveN,
      arriveHeading: parsed.arriveHeading,
      speed,
      radioDial,
      ts: parsed.ts,
    };
  } catch {
    return null;
  }
}

export function headingToDeg(rad: number): number {
  return ((rad * RAD_TO_DEG) % 360 + 360) % 360;
}
