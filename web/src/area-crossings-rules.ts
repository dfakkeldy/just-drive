import {
  AREA_CROSSINGS,
  AREA_CROSSINGS_SHORE_AFTER,
  PORTHOOD_SHORE_AFTER_MID_Y,
  type AreaCrossing,
} from './area-crossings-data';
import { insidePlayable, nearestBounds, type Bounds } from './playable-bounds';
import type { Site } from './site';
import type { MultiplayerChoice, StoredMultiplayerChoice } from './mp/switch';

export type { AreaCrossing } from './area-crossings-data';
export { AREA_CROSSINGS, AREA_CROSSINGS_SHORE_AFTER, PORTHOOD_SHORE_AFTER_MID_Y } from './area-crossings-data';

export interface AreaSignLabel {
  readonly displayName: string;
  readonly signLines: readonly string[];
}

/** Real public place names for each baked area (plain text; no business names). */
export const AREA_SIGN_LABELS: Readonly<Record<string, AreaSignLabel>> = Object.freeze({
  mabou: { displayName: 'Mabou', signLines: ['MABOU'] },
  judique: { displayName: 'Judique', signLines: ['JUDIQUE'] },
  porthood: { displayName: 'Port Hood', signLines: ['PORT HOOD'] },
  glencoe: { displayName: 'Glencoe', signLines: ['GLENCOE'] },
  westbay: { displayName: 'West Bay', signLines: ['WEST BAY'] },
  pointtupper: { displayName: 'Point Tupper and Port Hawkesbury', signLines: ['PORT HAWKESBURY', 'POINT TUPPER'] },
  cansocauseway: { displayName: 'Canso Causeway and Troy', signLines: ['CANSO CAUSEWAY', 'TROY'] },
});

export function areaSignLabel(areaId: string): AreaSignLabel {
  return AREA_SIGN_LABELS[areaId] ?? { displayName: areaId, signLines: [areaId.toUpperCase()] };
}

/** Full crossing table once Port Hood extends south to N=5082852. */
export function mergeShoreAfterCrossings(
  base: readonly AreaCrossing[] = AREA_CROSSINGS,
  after: readonly AreaCrossing[] = AREA_CROSSINGS_SHORE_AFTER,
): readonly AreaCrossing[] {
  const isShorePair = (c: AreaCrossing) =>
    (c.from === 'judique' && c.to === 'porthood') || (c.from === 'porthood' && c.to === 'judique');
  const merged = [...base.filter((c) => !isShorePair(c)), ...after];
  merged.sort((a, b) =>
    a.from.localeCompare(b.from)
    || a.to.localeCompare(b.to)
    || a.road.localeCompare(b.road)
    || a.gateE - b.gateE
    || a.gateN - b.gateN,
  );
  return merged;
}

/** Upgrade a Judique -> Port Hood seam crossing to its overlap arrival when Port Hood serves the Shore Road extension. */
export function shoreAfterCrossingFor(
  crossing: AreaCrossing,
  portHoodMid?: readonly number[] | null,
): AreaCrossing {
  if (
    crossing.from !== 'judique'
    || crossing.to !== 'porthood'
    || !Array.isArray(portHoodMid)
    || portHoodMid.length < 2
    || !Number.isFinite(portHoodMid[1])
    || portHoodMid[1] > PORTHOOD_SHORE_AFTER_MID_Y
  ) {
    return crossing;
  }
  return AREA_CROSSINGS_SHORE_AFTER.find((c) =>
    c.from === crossing.from
    && c.to === crossing.to
    && c.road === crossing.road
    && Math.hypot(c.gateE - crossing.gateE, c.gateN - crossing.gateN) <= 1.0,
  ) ?? crossing;
}

export function crossingsForArea(areaId: string, loadedMid?: readonly number[] | null): readonly AreaCrossing[] {
  const useShoreAfter = areaId === 'porthood'
    && Array.isArray(loadedMid)
    && loadedMid.length >= 2
    && Number.isFinite(loadedMid[1])
    && loadedMid[1] <= PORTHOOD_SHORE_AFTER_MID_Y;
  const table = useShoreAfter ? mergeShoreAfterCrossings() : AREA_CROSSINGS;
  return table.filter((c) => c.from === areaId);
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TRIGGER_ALONG = -2.5;

export function wrapAngleDiffRad(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

export function angleDiffDeg(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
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
  readonly prevX: number;
  readonly prevZ: number;
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly heading: number;
  readonly speed: number;
}

export type CrossingPromptReason = 'mail' | 'fleet' | 'room-event';
export type CrossingPolicy = 'auto' | CrossingPromptReason;

export type CrossingEvent =
  | { readonly kind: 'cross'; readonly crossing: AreaCrossing }
  | { readonly kind: 'prompt'; readonly reason: CrossingPromptReason; readonly crossing: AreaCrossing };

export type RoadCorridorCheck = (x: number, z: number, crossing: AreaCrossing) => boolean;

/**
 * Evaluate whether the driven vehicle crossed an area gate plane (or the actual playable boundary
 * along a shallow-angle crossing road) outward on the road corridor (`policy === 'auto'`), or is
 * approaching a crossing that requires explicit confirmation (Mail mode, active Fleet, or active
 * multiplayer race/game).
 */
export function evaluateCrossing(
  vehicle: CrossingVehicleState,
  village: readonly [number, number],
  crossings: readonly AreaCrossing[],
  policy: CrossingPolicy,
  bounds: Bounds | null = null,
  boundsExtension: Bounds | null = null,
  onRoadCorridor: RoadCorridorCheck | null = null,
): CrossingEvent | null {
  const [ve, vn] = village;
  let best: CrossingEvent | null = null;
  let bestScore = Infinity;

  // Detect whether the pre-clamp substep crossed the actual playable boundary (handles shallow-angle lanes
  // that hit the bounds wall metres before the perpendicular gate plane).
  let wallHitX = 0, wallHitZ = 0, wallNx = 0, wallNz = 0;
  let crossedWall = false;
  if (policy === 'auto' && bounds && !insidePlayable(vehicle.x, vehicle.z, bounds, boundsExtension, 0)) {
    const b = boundsExtension ? nearestBounds(vehicle.x, vehicle.z, bounds, boundsExtension) : bounds;
    let bestT = Infinity;
    const dStepX = vehicle.x - vehicle.prevX;
    const dStepZ = vehicle.z - vehicle.prevZ;
    const tryFace = (out: boolean, nx: number, nz: number, coord: number, prev: number, delta: number) => {
      if (!out) return;
      const t = Math.abs(delta) > 1e-6 ? Math.max(0, Math.min(1, (coord - prev) / delta)) : 1;
      if (t < bestT) {
        bestT = t;
        wallNx = nx;
        wallNz = nz;
        wallHitX = vehicle.prevX + dStepX * t;
        wallHitZ = vehicle.prevZ + dStepZ * t;
        crossedWall = true;
      }
    };
    tryFace(vehicle.x < b[0], -1, 0, b[0], vehicle.prevX, dStepX);
    tryFace(vehicle.x > b[2], 1, 0, b[2], vehicle.prevX, dStepX);
    tryFace(vehicle.z < b[1], 0, -1, b[1], vehicle.prevZ, dStepZ);
    tryFace(vehicle.z > b[3], 0, 1, b[3], vehicle.prevZ, dStepZ);
  }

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
    const curAlong = dx * ux + dz * uz;
    const curLat = Math.abs(dx * rx + dz * rz);
    const headingCos = Math.cos(vehicle.heading - h);

    if (policy !== 'auto') {
      if (curLat <= c.halfWidth + 4.5 && curAlong >= -30 && curAlong <= 8 && headingCos > 0.2) {
        const score = Math.abs(curAlong) + curLat;
        if (score < bestScore) {
          bestScore = score;
          best = { kind: 'prompt', reason: policy, crossing: c };
        }
      }
      continue;
    }

    // Auto crossing requires genuine outward motion on the road corridor across the gate plane or bounds wall.
    const prevDx = vehicle.prevX - wx;
    const prevDz = vehicle.prevZ - wz;
    const prevAlong = prevDx * ux + prevDz * uz;
    const outwardVel = vehicle.vx * ux + vehicle.vz * uz;

    if (outwardVel <= 0.5 || vehicle.speed <= 0.5) continue;
    if (curAlong <= prevAlong + 1e-4) continue;
    if (headingCos <= 0.35) continue;

    // 1. Direct perpendicular plane crossing (-2.5 m trigger or 0.0 m gate wall).
    let hitX = 0, hitZ = 0, matched = false;
    const span = curAlong - prevAlong;
    if (prevAlong < TRIGGER_ALONG && curAlong >= TRIGGER_ALONG) {
      const frac = Math.max(0, Math.min(1, (TRIGGER_ALONG - prevAlong) / span));
      hitX = vehicle.prevX + (vehicle.x - vehicle.prevX) * frac;
      hitZ = vehicle.prevZ + (vehicle.z - vehicle.prevZ) * frac;
      matched = true;
    } else if (prevAlong >= TRIGGER_ALONG && prevAlong <= 0.05 && curAlong > 0) {
      const plane = Math.max(0, prevAlong);
      const frac = Math.max(0, Math.min(1, (plane - prevAlong) / span));
      hitX = vehicle.prevX + (vehicle.x - vehicle.prevX) * frac;
      hitZ = vehicle.prevZ + (vehicle.z - vehicle.prevZ) * frac;
      matched = true;
    } else if (crossedWall) {
      // 2. Shallow-angle playable-wall crossing: right/left lane hits the bounds wall before the perpendicular plane.
      // Verify against the actual curved road geometry when available so a straight gate tangent cannot match off-road hits.
      const wallDot = ux * wallNx + uz * wallNz;
      const sameWallDist = Math.abs((wallHitX - wx) * wallNx + (wallHitZ - wz) * wallNz);
      const wallAlong = (wallHitX - wx) * ux + (wallHitZ - wz) * uz;
      const maxWallSpan = wallDot > 0.01 ? Math.min(80, (c.halfWidth + 1.5) / wallDot + 3.0) : 0;
      if (
        wallDot > 0.01
        && sameWallDist <= 2.5
        && Math.abs(wallAlong) <= maxWallSpan
      ) {
        hitX = wallHitX;
        hitZ = wallHitZ;
        matched = true;
      }
    }
    if (!matched) continue;

    const hitLat = Math.abs((hitX - wx) * rx + (hitZ - wz) * rz);

    // Strictly inside the road corridor (road half-width + modest paved shoulder margin)
    // and verified against the actual curved road geometry when available.
    if (hitLat > c.halfWidth + 1.2) continue;
    if (onRoadCorridor && !onRoadCorridor(hitX, hitZ, c)) continue;

    const score = hitLat + Math.abs((hitX - wx) * ux + (hitZ - wz) * uz) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = { kind: 'cross', crossing: c };
    }
  }
  return best;
}

const sameMultiplayerChoice = (a: MultiplayerChoice | null, b: MultiplayerChoice | null): boolean =>
  a === b || (!!a && !!b && a.on === b.on && a.room === b.room);

/**
 * Resolve which multiplayer choice to restore on arrival after an explicit crossing.
 * An explicit Off on the source page (e.g. ?mp=0, Settings Off, or unconsented invite) must NEVER
 * be turned back On by an older saved localStorage value. An older saved choice must also never
 * replace a private room with public Open road. Conversely, a newer choice saved in storage
 * during navigation (especially Off) still wins.
 */
export function resolveCrossingMultiplayer(
  handoff: MultiplayerChoice | null,
  stored: MultiplayerChoice | null,
  departedStored?: StoredMultiplayerChoice | null,
  arrivedStored?: StoredMultiplayerChoice | null,
): MultiplayerChoice | null {
  if (!handoff || !handoff.on) return null;
  if (arrivedStored !== undefined) {
    if (!arrivedStored) {
      if (departedStored === null) return handoff;
      if (!handoff.room) return { on: false, room: null };
      return handoff;
    }
    if (!arrivedStored.choice) {
      if (departedStored && departedStored.choice === null && departedStored.at === arrivedStored.at) return handoff;
      if (!handoff.room || departedStored?.choice) return { on: false, room: null };
      return handoff;
    }
    // Stored Off on arrival always wins over a carried On, public or private.
    if (!arrivedStored.choice.on) return arrivedStored.choice;
    // A carried public Open road never overrides a stored private room on arrival.
    if (!handoff.room && arrivedStored.choice.room) return arrivedStored.choice;
    if (departedStored) {
      if (sameMultiplayerChoice(departedStored.choice, arrivedStored.choice) && departedStored.at === arrivedStored.at) {
        return handoff;
      }
      return arrivedStored.choice;
    }
    if (handoff.room && !arrivedStored.choice.room) return handoff;
    return arrivedStored.choice;
  }
  if (!stored) return handoff.room ? handoff : { on: false, room: null };
  if (!stored.on) return stored;
  if (!handoff.room && stored.room) return stored;
  if (handoff.room && !stored.room) return handoff;
  return stored;
}

/** Reconcile arrival URL query parameters with the restored multiplayer choice so a later reload keeps it. */
export function reconcileCrossingMultiplayerUrl(href: string, choice: MultiplayerChoice): string {
  const url = new URL(href);
  url.searchParams.delete('room');
  url.searchParams.delete('mp');
  if (!choice.on) url.searchParams.set('mp', '0');
  else if (choice.room) url.searchParams.set('room', choice.room);
  return url.pathname + url.search + url.hash;
}

export interface RoomEventNetLike {
  readonly race?: { readonly startAt: number; readonly racers: readonly { readonly out: boolean; readonly time: number | null }[] } | null;
  readonly game?: { readonly kind: number; readonly phase: number } | null;
}

/** True when a multiplayer room race or room game (countdown or play) is currently active. */
export function hasActiveRoomEvent(net: RoomEventNetLike | null | undefined): boolean {
  if (!net) return false;
  const race = net.race;
  if (race && race.startAt > 0) {
    for (let i = 0; i < race.racers.length; i++) {
      const r = race.racers[i];
      if (!r.out && r.time === null) return true;
    }
  }
  const game = net.game;
  if (game && game.kind > 0 && (game.phase === 1 || game.phase === 2)) return true;
  return false;
}

/** Confirm the vehicle settled at the requested crossing arrival pose (not a fallback start or respawn). */
export function matchesArrivalPose(
  vehicle: { readonly x: number; readonly z: number; readonly heading: number },
  village: readonly [number, number],
  arrival: Pick<CrossingHandoff, 'arriveE' | 'arriveN' | 'arriveHeading'> | null,
): boolean {
  if (!arrival) return false;
  const e = vehicle.x + village[0];
  const n = village[1] - vehicle.z;
  if (Math.hypot(e - arrival.arriveE, n - arrival.arriveN) > 3.5) return false;
  return angleDiffDeg(headingToDeg(vehicle.heading), arrival.arriveHeading) <= 20;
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
  'demo', 'shot', 'cam', 'camground', 'daily', 'title', 'house',
] as const;

export interface CrossingRuntimeState {
  readonly vehicleId: string;
  readonly trailerAttached?: boolean;
  /** 'drop' removes any trailer; 'empty' avoids turning a Mail loaded trailer into an Explore Fleet. */
  readonly trailerPolicy?: 'keep' | 'empty' | 'drop';
  readonly view?: 'chase' | 'seat';
  readonly multiplayer?: MultiplayerChoice | null;
  readonly multiplayerStored?: StoredMultiplayerChoice | null;
  /** Effective boot-time choices (e.g. Daily mood/weather, ?xmas=gallery winter night clock) that may exist in memory rather than location.search. */
  readonly effectiveWeather?: string;
  readonly effectivePlayerDate?: string;
  readonly effectivePlayerTime?: string;
}

const formatCoord = (value: number) => String(Math.round(value * 100) / 100);
const formatHeading = (deg: number) => String(Math.round(((deg % 360) + 360) % 360 * 10) / 10);

/**
 * Build the destination address for crossing into `crossing.to`.
 * Preserves live vehicle (including `car` so saved Explore rides/drone never hijack),
 * weather/time, radio, multiplayer preference and settings while updating `driveAt`.
 */
export function buildCrossingUrl(
  site: Site,
  crossing: AreaCrossing,
  pathname: string,
  currentParams: URLSearchParams,
  runtime: CrossingRuntimeState,
): string {
  const query = new URLSearchParams(currentParams);
  for (const key of STRIP_ON_CROSSING) query.delete(key);
  if (query.get('xmas')?.trim().toLowerCase() === 'gallery') {
    query.set('xmas', '1');
    if (runtime.effectivePlayerDate && !query.has('playerDate') && !query.has('date')) {
      query.set('playerDate', runtime.effectivePlayerDate);
    }
    if (runtime.effectivePlayerTime && !query.has('playerTime') && !query.has('time') && !query.has('hour')) {
      query.set('playerTime', runtime.effectivePlayerTime);
    }
  }

  // Always serialize the live vehicle ID (including 'car') so saved Explore storage ('sxs'/'drone') cannot override it.
  if (runtime.vehicleId && runtime.vehicleId !== 'drone') {
    query.delete('car');
    query.set('vehicle', runtime.vehicleId);
  }

  if (runtime.trailerPolicy === 'drop') {
    query.delete('trailer');
  } else if (runtime.vehicleId === 'truck' && runtime.trailerAttached) {
    if (runtime.trailerPolicy === 'empty' || !query.has('trailer')) query.set('trailer', 'empty');
  } else if (runtime.trailerAttached === false) {
    query.delete('trailer');
  }

  if (runtime.effectiveWeather) {
    query.set('weather', runtime.effectiveWeather);
  }

  if (runtime.view === 'seat') query.set('view', 'seat');
  else if (runtime.view === 'chase') query.delete('view');

  // Carry the live multiplayer choice using the same precedence as start-here.ts (stale ?room= / ?mp= cannot win).
  if (runtime.multiplayer !== undefined) {
    query.delete('room');
    query.delete('mp');
    if (runtime.multiplayer) {
      if (!runtime.multiplayer.on) query.set('mp', '0');
      else if (runtime.multiplayer.room) query.set('room', runtime.multiplayer.room);
    }
  }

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
export const WINDOW_NAME_PREFIX = '__mmm_crossing__:';
export const HANDOFF_TTL_MS = 120_000;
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
  readonly multiplayer: MultiplayerChoice | null;
  readonly multiplayerStored?: StoredMultiplayerChoice | null;
  readonly ts: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type WindowNameLike = { name: string };

function readWindowNameCarrier(win?: WindowNameLike | null): string | null {
  const target = win === undefined ? (typeof window !== 'undefined' ? window : null) : win;
  if (!target || typeof target.name !== 'string' || !target.name.startsWith(WINDOW_NAME_PREFIX)) return null;
  const raw = target.name.slice(WINDOW_NAME_PREFIX.length);
  try { target.name = ''; } catch { /* ignore */ }
  return raw;
}

function clearWindowNameCarrier(win?: WindowNameLike | null): void {
  const target = win === undefined ? (typeof window !== 'undefined' ? window : null) : win;
  if (!target || typeof target.name !== 'string' || !target.name.startsWith(WINDOW_NAME_PREFIX)) return;
  try { target.name = ''; } catch { /* ignore */ }
}

function writeWindowNameCarrier(raw: string, win?: WindowNameLike | null): void {
  const target = win === undefined ? (typeof window !== 'undefined' ? window : null) : win;
  if (!target) return;
  try { target.name = WINDOW_NAME_PREFIX + raw; } catch { /* ignore */ }
}

export function writeCrossingHandoff(
  crossing: AreaCrossing,
  speed: number,
  radioDial: string | null,
  storage?: StorageLike | null,
  now = Date.now(),
  multiplayer: MultiplayerChoice | null = null,
  win?: WindowNameLike | null,
  multiplayerStored?: StoredMultiplayerChoice | null,
): void {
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
    multiplayer,
    ...(multiplayerStored !== undefined ? { multiplayerStored } : {}),
    ts: now,
  };
  const serialized = JSON.stringify(payload);
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  let stored = false;
  if (store) {
    try {
      store.setItem(CROSSING_HANDOFF_KEY, serialized);
      stored = store.getItem(CROSSING_HANDOFF_KEY) === serialized;
    } catch { /* blocked storage: fall back to tab-local window.name */ }
  }
  if (stored) clearWindowNameCarrier(win);
  else writeWindowNameCarrier(serialized, win);
}

function parseCrossingHandoff(
  raw: string,
  areaId: string,
  params: URLSearchParams,
  now: number,
): CrossingHandoff | null {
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
    if (angleDiffDeg(driveAt[2], parsed.arriveHeading) > 5) return null;
    const speed = typeof parsed.speed === 'number' && Number.isFinite(parsed.speed) && parsed.speed > 0
      ? Math.min(parsed.speed, MAX_CARRY_SPEED) : 0;
    const radioDial = typeof parsed.radioDial === 'string' && parsed.radioDial.length > 0 ? parsed.radioDial : null;
    const mpRaw = parsed.multiplayer;
    const multiplayer: MultiplayerChoice | null = mpRaw && typeof mpRaw.on === 'boolean'
      && (mpRaw.room === null || (typeof mpRaw.room === 'string' && /^[a-z]{4}$/i.test(mpRaw.room)))
      ? { on: mpRaw.on, room: mpRaw.room ? mpRaw.room.toLowerCase() : null } : null;
    const parseStoredSnap = (rawSnap: unknown): StoredMultiplayerChoice | null | undefined => {
      if (rawSnap === undefined) return undefined;
      if (rawSnap === null) return null;
      if (!rawSnap || typeof rawSnap !== 'object') return undefined;
      const s = rawSnap as { choice?: unknown; at?: unknown };
      const at = s.at === null ? null : typeof s.at === 'string' ? s.at : undefined;
      if (at === undefined) return undefined;
      if (s.choice === null) return { choice: null, at };
      if (!s.choice || typeof s.choice !== 'object') return undefined;
      const c = s.choice as { on?: unknown; room?: unknown };
      if (typeof c.on !== 'boolean' || !(c.room === null || (typeof c.room === 'string' && /^[a-z]{4}$/i.test(c.room)))) return undefined;
      return { choice: { on: c.on, room: c.room ? c.room.toLowerCase() : null }, at };
    };
    const multiplayerStored = parseStoredSnap(parsed.multiplayerStored);
    return {
      from: parsed.from,
      to: parsed.to,
      road: typeof parsed.road === 'string' ? parsed.road : '',
      arriveE: parsed.arriveE,
      arriveN: parsed.arriveN,
      arriveHeading: parsed.arriveHeading,
      speed,
      radioDial,
      multiplayer,
      ...(multiplayerStored !== undefined ? { multiplayerStored } : {}),
      ts: parsed.ts,
    };
  } catch {
    return null;
  }
}

/**
 * Consume a fresh one-shot crossing handoff matching this area and its full `driveAt` pose
 * (easting, northing and heading). Validates both sessionStorage and tab-local `window.name`
 * carriers so a stale storage entry cannot mask a fresh fallback write.
 */
export function readCrossingHandoff(
  areaId: string,
  params: URLSearchParams,
  storage?: StorageLike | null,
  now = Date.now(),
  win?: WindowNameLike | null,
): CrossingHandoff | null {
  const store = storage === undefined ? (() => { try { return sessionStorage; } catch { return null; } })() : storage;
  let sessionRaw: string | null = null;
  if (store) {
    try {
      sessionRaw = store.getItem(CROSSING_HANDOFF_KEY);
      if (sessionRaw !== null) store.removeItem(CROSSING_HANDOFF_KEY);
    } catch {
      sessionRaw = null;
    }
  }
  const winRaw = readWindowNameCarrier(win);
  const fromSession = sessionRaw ? parseCrossingHandoff(sessionRaw, areaId, params, now) : null;
  const fromWindow = winRaw ? parseCrossingHandoff(winRaw, areaId, params, now) : null;
  if (fromSession && fromWindow) return fromWindow.ts >= fromSession.ts ? fromWindow : fromSession;
  return fromSession ?? fromWindow;
}

export function headingToDeg(rad: number): number {
  return ((rad * RAD_TO_DEG) % 360 + 360) % 360;
}
