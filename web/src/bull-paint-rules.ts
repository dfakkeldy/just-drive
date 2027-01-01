import { HIGHLAND_BULL_POSITION } from './animals';
import { RAIL } from './guardrail-rules';
import { PAINTER, painterDust } from './painter-rules';
import { readSite } from './site';
import type { Road } from './roads';

export const BULL_PAINT = Object.freeze({
  bullEast: HIGHLAND_BULL_POSITION.east,
  bullNorth: HIGHLAND_BULL_POSITION.north,
  /** Same view stop as the `highland-bull` entry in places.ts (14.1 m south of the bull, facing 335 deg). */
  placeSpawn: Object.freeze({ e: 618986.79, n: 5109247.36, heading: 335 * Math.PI / 180 }),
  /** Metres from the bull within which a stopped player sees the easel prompt. */
  startRange: 28,
  /** Drive past this range to re-arm the prompt after pressing "Not now". */
  dismissClearRange: 34,
  /** Maximum player speed (m/s) to show the stopped easel prompt (~5.4 km/h). */
  maxSpeed: 1.5,
  /** Easel stance along Mabou Mines Road relative to the bull's road projection (south of the bull). */
  easelAlongOffset: -5.2,
  /** Easel stance across the road from the bull (uphill east bank, 2.0 m clear of the 2.6 m road edge). */
  easelSideOffset: 4.6,
  /** Minimum clearance outside the road edge so the easel is never on the travel surface. */
  minRoadClearance: 1.5,
  /** Standing eye height above ground at the easel (metres). */
  easelEyeHeight: 1.52,
  /** Minimum strokes or canvas coverage to enable signing (low pressure, no failure). */
  minStrokesToFinish: 2,
  minCoverageToFinish: 0.04,
  /** Local-storage gallery cap on this device. */
  maxSavedGallery: 3,
  maxThumbnailChars: 120_000,
  storageKeyMail: 'mmm.bullPaint.mail.v1',
  storageKeyExplore: 'mmm.bullPaint.explore.v1',
  tripId: 'paint-bull',
  /** Gravel road dust thresholds reused from painter-rules.ts. */
  dustSpeed: PAINTER.speed,
  dustRange: PAINTER.range,
});

/** Separate local-storage gallery keys so mail-mode comments never appear in Just Drive. */
export function galleryStorageKey(mailMode: boolean): string {
  return mailMode ? BULL_PAINT.storageKeyMail : BULL_PAINT.storageKeyExplore;
}

export interface BullPaintAvailability {
  areaId: string;
  era: string;
  bare: boolean;
  drone: boolean;
  tour: boolean;
  multiplayer: boolean;
}

/** Available every day in modern Mabou (both mail and drive-around modes). Out of scope: 1884, multiplayer, other areas. */
export function bullPaintAvailable(info: BullPaintAvailability): boolean {
  return info.areaId === 'mabou' && info.era === 'today' && !info.bare && !info.drone && !info.tour && !info.multiplayer;
}

/** True when the URL requests starting at the Highland bull easel (`?trip=paint-bull`). */
export function isBullPaintTrip(params: Pick<URLSearchParams, 'get'>): boolean {
  return params.get('trip')?.trim().toLowerCase() === BULL_PAINT.tripId;
}

const EXPLICIT_CAR_RIDES = new Set(['car', 'truck', 'horse', 'bike', 'drone', 'sxs', 'sxs-utility', 'sxs-crew', 'sxs-cabin']);
const PAINT_VEHICLES = new Set(['car', 'gt', 'ev', 'cab', 'truck', 'bike', 'sxs', 'sxs-utility', 'sxs-crew', 'sxs-cabin']);

/**
 * Expand a Highland bull painting trip query (`?trip=paint-bull`).
 * Explicit contradictory area, 1884 era, or non-painting ride (`drone`, `horse`) cancels the trip.
 * Otherwise picks `vehicle=car` when no explicit ride is given, so a saved standalone drone never blocks
 * the easel and is never overwritten in localStorage.
 */
export function bullPaintParams(params: URLSearchParams, siteEra?: string | null): URLSearchParams {
  if (!isBullPaintTrip(params)) return params;
  const result = new URLSearchParams(params);
  const area = params.get('area');
  const era = siteEra ?? params.get('era') ?? null;
  const rawVehicle = params.get('vehicle');
  const rawCar = params.get('car');
  const explicitRide = rawVehicle ?? (rawCar && EXPLICIT_CAR_RIDES.has(rawCar) ? rawCar : null);
  if ((area && area !== 'mabou') || era === '1884' || (explicitRide && !PAINT_VEHICLES.has(explicitRide))) {
    result.delete('trip');
    return result;
  }
  if (!explicitRide) result.set('vehicle', 'car');
  for (const key of ['start', 'road', 'f', 'dir']) result.delete(key);
  return result;
}

/** Canonicalise a `?trip=paint-bull` link on boot before area and vehicle settings read location. */
export function bootBullPaintParams(params: URLSearchParams): URLSearchParams {
  if (!isBullPaintTrip(params)) return params;
  const site = typeof location !== 'undefined'
    ? readSite(location.hostname, location.pathname, params)
    : { brand: 'mail' as const, area: null, era: null };
  const next = bullPaintParams(params, site.era);
  if (typeof location === 'undefined' || typeof history === 'undefined') return next;
  const path = site.brand === 'just' && isBullPaintTrip(next) ? '/mabou' : location.pathname;
  const query = next.toString();
  const target = query ? `${path}?${query}${location.hash}` : `${path}${location.hash}`;
  const current = `${location.pathname}${location.search}${location.hash}`;
  if (target !== current) {
    history.replaceState(history.state, '', target);
  }
  return next;
}

/** Mail mode joke: painting never freezes or holds the shift clock. */
export function shouldHoldShiftClock(): boolean {
  return false;
}

export interface EaselStance {
  x: number;
  z: number;
  roadX: number;
  roadZ: number;
  along: number;
  side: number;
  roadDist: number;
  bullSide: number;
  distToBull: number;
  headingToBull: number;
  roadId: number;
  halfWidth: number;
  kind: number;
}

/** Project a point onto a road polyline and return along-distance, signed right-hand side and nearest road point. */
function projectOnRoad(road: Pick<Road, 'pts'>, x: number, z: number): {
  along: number; side: number; rx: number; rz: number; heading: number; dist: number; total: number;
} {
  let acc = 0;
  let best = { along: 0, side: 0, rx: road.pts[0][0], rz: road.pts[0][1], heading: 0, dist: Infinity };
  for (let i = 0; i < road.pts.length - 1; i++) {
    const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const t = len > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))) : 0;
    const rx = ax + dx * t, rz = az + dz * t, dist = Math.hypot(x - rx, z - rz);
    if (dist < best.dist) {
      const heading = Math.atan2(dx, -dz);
      const side = (x - rx) * Math.cos(heading) + (z - rz) * Math.sin(heading);
      best = { along: acc + len * t, side, rx, rz, heading, dist };
    }
    acc += len;
  }
  return { ...best, total: acc };
}

function pointAtAlong(road: Pick<Road, 'pts'>, targetAlong: number, side: number): {
  x: number; z: number; rx: number; rz: number; heading: number;
} {
  let acc = 0;
  for (let i = 0; i < road.pts.length - 1; i++) {
    const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (acc + len >= targetAlong || i === road.pts.length - 2) {
      const t = len > 0 ? Math.max(0, Math.min(1, (targetAlong - acc) / len)) : 0;
      const rx = ax + dx * t, rz = az + dz * t;
      const heading = Math.atan2(dx, -dz);
      return { x: rx + Math.cos(heading) * side, z: rz + Math.sin(heading) * side, rx, rz, heading };
    }
    acc += len;
  }
  const [fx, fz] = road.pts[0];
  return { x: fx, z: fz, rx: fx, rz: fz, heading: 0 };
}

/**
 * Place the player's easel safely on the uphill bank opposite the bull and guardrail:
 * never on the travel surface, never through the seaward guardrail, and looking straight across at the bull and sea.
 */
export function computeEaselStance(
  road: Pick<Road, 'id' | 'pts' | 'halfWidth' | 'kind'>,
  bullWorld: { x: number; z: number },
): EaselStance {
  const bullProj = projectOnRoad(road, bullWorld.x, bullWorld.z);
  const bullSideSign = Math.sign(bullProj.side) || -1;
  const easelSideSign = -bullSideSign;
  const side = easelSideSign * Math.max(BULL_PAINT.easelSideOffset, road.halfWidth + BULL_PAINT.minRoadClearance);
  const along = Math.max(0, Math.min(bullProj.total, bullProj.along + BULL_PAINT.easelAlongOffset));
  const pt = pointAtAlong(road, along, side);
  const verify = projectOnRoad(road, pt.x, pt.z);
  const distToBull = Math.hypot(bullWorld.x - pt.x, bullWorld.z - pt.z);
  const headingToBull = Math.atan2(bullWorld.x - pt.x, -(bullWorld.z - pt.z));
  return {
    x: pt.x,
    z: pt.z,
    roadX: pt.rx,
    roadZ: pt.rz,
    along,
    side: verify.side,
    roadDist: verify.dist,
    bullSide: bullProj.side,
    distToBull,
    headingToBull,
    roadId: road.id,
    halfWidth: road.halfWidth,
    kind: road.kind,
  };
}

/** Safety predicate: clear of the road surface, opposite the guardrail, and within portrait sightline of the bull. */
export function isSafeEaselStance(stance: EaselStance): boolean {
  const onOppositeSide = Math.sign(stance.side) !== 0 && Math.sign(stance.side) === -Math.sign(stance.bullSide);
  const clearOfRoad = stance.roadDist >= stance.halfWidth + BULL_PAINT.minRoadClearance - 1e-6;
  const clearOfGuardrail = Math.abs(stance.side - Math.sign(stance.bullSide) * (stance.halfWidth + RAIL.shoulder)) >= 4;
  const goodDistance = stance.distToBull >= 7 && stance.distToBull <= 20;
  return onOppositeSide && clearOfRoad && clearOfGuardrail && goodDistance;
}

/** Reuse painter-rules.ts gravel dust check for any passing vehicle while paint is wet. */
export function passingVehicleDustsPaint(args: {
  speed: number;
  distance: number;
  roadDistance: number;
  halfWidth: number;
  kind: number;
  wetWeather: boolean;
  strokes: number;
}): boolean {
  if (args.wetWeather || args.strokes <= 0) return false;
  return painterDust(args.speed, args.distance, args.roadDistance, args.halfWidth, args.kind);
}

/** Smooth periodic bull head turn (radians) while posing for a portrait. */
export function bullHeadTurnAt(elapsedSec: number): number {
  const cycle = 28;
  const t = ((elapsedSec % cycle) + cycle) % cycle;
  // Hold looking at the painter, glance south, return, glance seaward over the Gulf, return.
  const ease = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
  if (t < 6) return 0;
  if (t < 8) return 0.34 * ease((t - 6) / 2);
  if (t < 12) return 0.34;
  if (t < 14) return 0.34 * (1 - ease((t - 12) / 2));
  if (t < 19) return 0;
  if (t < 21) return -0.42 * ease((t - 19) / 2);
  if (t < 25) return -0.42;
  return -0.42 * (1 - ease((t - 25) / 3));
}

export interface PaletteSwatch {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly rgb: readonly [number, number, number];
}

export function bullPalette(hatOn: boolean): readonly PaletteSwatch[] {
  return [
    { id: 'ochre', name: 'Ochre Coat', hex: '#a65a2b', rgb: [166, 90, 43] },
    { id: 'sea', name: 'Cape Sea', hex: '#2c5d70', rgb: [44, 93, 112] },
    { id: 'sky', name: 'Sky Mist', hex: '#8fb2c4', rgb: [143, 178, 196] },
    { id: 'grass', name: 'Grass Bank', hex: '#4e6d39', rgb: [78, 109, 57] },
    { id: 'steel', name: 'Rail Steel', hex: '#7d858c', rgb: [125, 133, 140] },
    { id: 'cream', name: 'Warm Cream', hex: '#e6dcc4', rgb: [230, 220, 196] },
    { id: 'red', name: hatOn ? 'Hat Red' : 'Barn Red', hex: '#c5342b', rgb: [197, 52, 43] },
  ];
}

export interface PromptCopy {
  heading: string;
  text: string;
  action: string;
  dismiss: string;
}

/** Roadside prompt copy. Strictly free of mail-brand words when mailMode is false. */
export function bullPromptCopy(resuming: boolean, device: 'keyboard' | 'touch' | 'gamepad'): PromptCopy {
  const key = device === 'touch' ? '' : device === 'gamepad' ? ' · Y' : ' · G';
  return {
    heading: 'HIGHLAND BULL · EASEL',
    text: resuming
      ? 'Your half-finished painting is still waiting on the bank.'
      : 'Set up the easel on the bank and paint the bull above the sea.',
    action: `${resuming ? 'RESUME PAINTING' : 'SET UP EASEL'}${key}`,
    dismiss: 'NOT NOW',
  };
}

export interface PaintingContext {
  hatOn: boolean;
  dustHits: number;
  mailMode: boolean;
  painterPresent: boolean;
  coverage: number;
  seed: number;
}

const GENERAL_TITLES = [
  'Bull Behind the Guardrail',
  'Mabou Mines Study in Ochre',
  'Washboard Pastoral',
  'Above the Gulf, With Horns',
  'Quiet Afternoon on Mines Road',
] as const;

const HAT_TITLES = [
  'December Bull Above the Gulf',
  'Red Hat on Mabou Mines Road',
  'Winter Guardrail Portrait',
] as const;

const DUST_TITLES = [
  'Bull in Gravel Mist',
  'Wet Paint on Mabou Mines Road',
  'Study With Road Dust',
] as const;

const MAIL_TITLES = [
  'Running Behind on Mines Road',
  'Clock Ticking Above the Sea',
] as const;

export function titlePool(ctx: Pick<PaintingContext, 'hatOn' | 'dustHits' | 'mailMode'>): string[] {
  const pool: string[] = [];
  if (ctx.hatOn) pool.push(...HAT_TITLES);
  if (ctx.dustHits > 0) pool.push(...DUST_TITLES);
  if (ctx.mailMode) pool.push(...MAIL_TITLES);
  pool.push(...GENERAL_TITLES);
  return pool;
}

export function suggestTitle(ctx: Pick<PaintingContext, 'hatOn' | 'dustHits' | 'mailMode' | 'seed'>, index = 0): string {
  const pool = titlePool(ctx);
  const idx = Math.abs(Math.floor(ctx.seed) + index) % pool.length;
  return pool[idx];
}

/** One dry comment from the roadside painter. No real names; zero mail words outside mailMode. */
export function painterComment(ctx: PaintingContext): string {
  if (ctx.dustHits > 0) {
    return 'Ah. Gravel dust in the foreground. That is Mabou Mines Road for you.';
  }
  if (ctx.hatOn) {
    return 'He would not sit still for the hat last week. You caught him in a good mood.';
  }
  if (ctx.mailMode) {
    const mailLines = [
      'Nice brushwork. Somebody down the road is still waiting on their flyers.',
      'Good light on the horns. The afternoon clock did not wait for you.',
    ];
    return mailLines[Math.abs(ctx.seed) % mailLines.length];
  }
  if (ctx.coverage < 0.35) {
    return 'Lots of bare linen. Call it coastal fog and nobody will question it.';
  }
  if (ctx.painterPresent) {
    return 'You took the flat spot on the bank. Better than my Tuesday, anyway.';
  }
  const calmLines = [
    'Better than my Tuesday. You kept the road out of it.',
    'Good patience. He only turned his head twice.',
    'Solid coat. Should hold up to the wind off the Gulf.',
  ];
  return calmLines[Math.abs(ctx.seed) % calmLines.length];
}

/** Pure leave/resume/range state machine for the easel side quest. */
export class BullPaintSessionState {
  open = false;
  hasDraft = false;
  dismissed = false;
  strokes = 0;
  coverage = 0;
  dustHits = 0;
  completedCount = 0;
  shiftEndedClosed = false;

  shouldShowPrompt(input: {
    available: boolean;
    distToBull: number;
    speed: number;
    blocked: boolean;
    shiftEnded: boolean;
  }): boolean {
    if (!input.available || this.open || this.dismissed || input.blocked || input.shiftEnded) return false;
    return input.distToBull <= BULL_PAINT.startRange && Math.abs(input.speed) <= BULL_PAINT.maxSpeed;
  }

  updateDistance(distToBull: number): void {
    if (this.dismissed && distToBull > BULL_PAINT.dismissClearRange) this.dismissed = false;
  }

  dismiss(): void {
    this.dismissed = true;
  }

  clearDismissed(): void {
    this.dismissed = false;
  }

  openEasel(): void {
    this.open = true;
    this.dismissed = false;
    this.shiftEndedClosed = false;
  }

  recordStroke(coverage: number): void {
    this.strokes++;
    this.coverage = Math.max(0, Math.min(1, coverage));
  }

  setProgress(strokes: number, coverage: number): void {
    this.strokes = Math.max(0, Math.floor(strokes));
    this.coverage = Math.max(0, Math.min(1, coverage));
    if (this.strokes === 0) this.hasDraft = false;
  }

  recordDust(): void {
    this.dustHits++;
  }

  canFinish(): boolean {
    return this.strokes >= BULL_PAINT.minStrokesToFinish || this.coverage >= BULL_PAINT.minCoverageToFinish;
  }

  leaveEasel(finished = false): void {
    this.open = false;
    if (finished) {
      this.hasDraft = false;
      this.strokes = 0;
      this.coverage = 0;
      this.dustHits = 0;
      this.completedCount++;
    } else {
      this.hasDraft = this.strokes > 0;
    }
  }

  closeForShiftEnd(): void {
    if (!this.open) return;
    this.open = false;
    this.hasDraft = this.strokes > 0;
    this.shiftEndedClosed = true;
  }

  /** Reset transient shift state while keeping an unfinished draft resumable on the next day. */
  resetForNewShift(): void {
    this.open = false;
    this.dismissed = false;
    this.dustHits = 0;
    this.shiftEndedClosed = false;
  }

  discardDraft(): void {
    this.hasDraft = false;
    this.strokes = 0;
    this.coverage = 0;
    this.dustHits = 0;
  }
}

export interface SavedPainting {
  id: string;
  title: string;
  date: string;
  comment: string;
  hat: boolean;
  dataUrl: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const ALLOWED_DATA_IMAGE = /^data:image\/(?:jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function isAllowedGalleryDataUrl(url: string): boolean {
  return url.length <= BULL_PAINT.maxThumbnailChars && ALLOWED_DATA_IMAGE.test(url);
}

export function sanitizeTitle(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
  return cleaned || fallback;
}

export function readGallery(
  storage: Pick<StorageLike, 'getItem'> | null,
  storageKey: string = BULL_PAINT.storageKeyExplore,
  fallback: readonly SavedPainting[] = [],
): SavedPainting[] {
  if (!storage) return [...fallback].slice(0, BULL_PAINT.maxSavedGallery);
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return [...fallback].slice(0, BULL_PAINT.maxSavedGallery);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...fallback].slice(0, BULL_PAINT.maxSavedGallery);
    const out: SavedPainting[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.date !== 'string'
        || typeof item.comment !== 'string' || typeof item.dataUrl !== 'string') continue;
      if (!isAllowedGalleryDataUrl(item.dataUrl)) continue;
      out.push({
        id: item.id,
        title: sanitizeTitle(item.title, 'Highland Bull Study'),
        date: item.date.slice(0, 32),
        comment: item.comment.slice(0, 180),
        hat: !!item.hat,
        dataUrl: item.dataUrl,
      });
      if (out.length >= BULL_PAINT.maxSavedGallery) break;
    }
    return out;
  } catch {
    return [...fallback].slice(0, BULL_PAINT.maxSavedGallery);
  }
}

export interface GalleryWriteResult {
  entries: SavedPainting[];
  persisted: boolean;
}

export function saveToGallery(
  storage: StorageLike | null,
  entry: SavedPainting,
  storageKey: string = BULL_PAINT.storageKeyExplore,
  fallback: readonly SavedPainting[] = [],
  preferFallback = false,
): GalleryWriteResult {
  const base = preferFallback ? [...fallback] : readGallery(storage, storageKey, fallback);
  const prev = base.filter(item => item.id !== entry.id);
  const valid = isAllowedGalleryDataUrl(entry.dataUrl);
  const next = valid ? [entry, ...prev].slice(0, BULL_PAINT.maxSavedGallery) : prev;
  if (!valid) return { entries: next, persisted: true };
  if (!storage) return { entries: next, persisted: false };
  try {
    storage.setItem(storageKey, JSON.stringify(next));
    return { entries: next, persisted: true };
  } catch {
    // Blocked or full storage: try storing just the newest entry, or keep in memory only.
    try {
      storage.setItem(storageKey, JSON.stringify([entry]));
      return { entries: [entry], persisted: true };
    } catch {
      return { entries: next, persisted: false };
    }
  }
}

export function removeFromGallery(
  storage: StorageLike | null,
  id: string,
  storageKey: string = BULL_PAINT.storageKeyExplore,
  fallback: readonly SavedPainting[] = [],
  preferFallback = false,
): GalleryWriteResult {
  const base = preferFallback ? [...fallback] : readGallery(storage, storageKey, fallback);
  const next = base.filter(item => item.id !== id);
  if (!storage) return { entries: next, persisted: false };
  try {
    storage.setItem(storageKey, JSON.stringify(next));
    return { entries: next, persisted: true };
  } catch {
    return { entries: next, persisted: false };
  }
}
