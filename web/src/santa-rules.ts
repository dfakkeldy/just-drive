/**
 * Pure rules for Santa in Get Fired: Christmas season dates (1 Dec to 6 Jan),
 * mode gating (Get Fired only, never plain mail play, Today's run or Just Drive),
 * runoff detection (running Santa off the road vs merely touching him), and dry-humour steward/boss lines.
 * No DOM, no three.js.
 */

export const SANTA_OFFENCE_KIND = 'santaOffRoad';
export const SANTA_OFFENCE_LABEL = 'Ran Santa off the road';
export const SANTA_POINTS = 300;

/** Metres beyond the road half-width before Santa counts as off the road. */
export const OFF_ROAD_MARGIN = 1.2;
/** Metres beyond the road half-width that confirms an immediate ditching. */
export const OFF_ROAD_DEEP = 2.0;
/** Seconds past OFF_ROAD_MARGIN required to confirm a runoff. */
export const OFF_ROAD_HOLD = 0.25;
/** Seconds after player contact or crowding that a runoff counts as player-caused. */
export const CAUSE_WINDOW = 5.0;
/** Minimum player speed (m/s) for crowding Santa off the road without direct contact. */
export const CROWD_SPEED = 4.0;
/** Seconds Santa stays visibly ditched before becoming eligible to recycle out of sight. */
export const DITCH_SHOW = 6.0;

/** Christmas season: 1 December through 6 January inclusive, from a 'YYYY-MM-DD' date string. */
export function isChristmasSeason(date: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const month = Number(m[2]), day = Number(m[3]);
  if (month === 12) return day >= 1 && day <= 31;
  if (month === 1) return day >= 1 && day <= 6;
  return false;
}

/**
 * Resolve which date governs the Christmas season check:
 * - If the player explicitly chose `playerDate` in the address bar, always honour it.
 * - On a test visit without an explicit `playerDate`, keep the page's fixed date so tests stay calendar-stable.
 * - On a player visit without `playerDate` (including time-only URLs like `?playerTime=16:00`), use the live Atlantic date.
 */
export function santaSeasonDate(
  weatherDate: string,
  params: URLSearchParams,
  testVisit: boolean,
  liveAtlanticDate: string,
): string {
  const askedDate = params.get('playerDate') ?? '';
  const hasExplicitDate = askedDate !== '' && weatherDate === askedDate;
  if (hasExplicitDate || testVisit) return weatherDate;
  return liveAtlanticDate;
}

export interface RoadSurfaceSample {
  readonly dist: number;
  readonly halfWidth: number;
}

/**
 * Pick the road surface that best contains Santa: minimum signed clearance outside the road edge (`dist - halfWidth`).
 * Prevents a closer narrow road centreline from marking Santa off-road while he is still on wider pavement.
 */
export function bestRoadSurface(samples: readonly RoadSurfaceSample[]): { onRoad: boolean; roadDist: number; roadHalfWidth: number } {
  let bestOutside = Infinity;
  let best: RoadSurfaceSample | null = null;
  for (const s of samples) {
    const outside = s.dist - s.halfWidth;
    if (!best || outside < bestOutside || (outside === bestOutside && s.dist < best.dist)) {
      bestOutside = outside;
      best = s;
    }
  }
  return best ? { onRoad: true, roadDist: best.dist, roadHalfWidth: best.halfWidth } : { onRoad: false, roadDist: Infinity, roadHalfWidth: 0 };
}

/**
 * Whether Santa is built on this page.
 * Get Fired mode only, modern roads only, never in Today's run (keeps daily-rules.ts deterministic),
 * never in plain mail play, Explore or Just Drive. ?santa=1 forces on (in Get Fired); ?santa=0 forces off.
 */
export function santaEnabled(
  firedMode: boolean,
  modern: boolean,
  params: URLSearchParams,
  seasonDate: string,
  daily = false,
): boolean {
  if (!firedMode || daily || !modern) return false;
  const flag = params.get('santa');
  if (flag === '0') return false;
  if (flag === '1') return true;
  return isChristmasSeason(seasonDate);
}

/** Single-player only, matching the Boss. */
export function santaLive(multiplayer: boolean): boolean {
  return !multiplayer;
}

export type SantaState = 'driving' | 'ditched';

export interface SantaTickInput {
  /** Whether a public road lies within search range of Santa. */
  readonly onRoad: boolean;
  /** Perpendicular distance from the nearest public road centreline (m). */
  readonly roadDist: number;
  /** Half-width of that nearest public road (m). */
  readonly roadHalfWidth: number;
  /** True this step when the player vehicle made physical contact with Santa. */
  readonly contacted: boolean;
  /** True this step when the player crowded Santa toward the shoulder at speed. */
  readonly crowded: boolean;
  /** Player vehicle speed (m/s). */
  readonly playerSpeed: number;
}

/**
 * Pure runoff detector for Santa.
 * Touching or bumping Santa while he remains on the road NEVER triggers an offence.
 * Only pushing or crowding him past the road edge (+ OFF_ROAD_MARGIN) within CAUSE_WINDOW
 * of player influence triggers 'offRoad', once per ditching until Santa recovers.
 */
export class SantaRunoff {
  state: SantaState = 'driving';
  ditchedCount = 0;
  ditchTimer = 0;
  impactSpeed = 0;
  private time = 0;
  private lastInfluence = -Infinity;
  private offRoadTime = 0;

  get canRecycle(): boolean {
    return this.state === 'ditched' && this.ditchTimer <= 0;
  }

  reset(): void {
    this.state = 'driving';
    this.ditchedCount = 0;
    this.ditchTimer = 0;
    this.impactSpeed = 0;
    this.time = 0;
    this.lastInfluence = -Infinity;
    this.offRoadTime = 0;
  }

  /** Called when Santa respawns back onto a hidden road after a ditching. */
  recover(): void {
    this.state = 'driving';
    this.ditchTimer = 0;
    this.offRoadTime = 0;
    this.lastInfluence = -Infinity;
    this.impactSpeed = 0;
  }

  tick(dt: number, input: SantaTickInput): 'offRoad' | null {
    if (dt < 0 || !Number.isFinite(dt)) return null;
    this.time += dt;
    if (this.state === 'ditched') {
      this.ditchTimer = Math.max(0, this.ditchTimer - dt);
      return null;
    }
    if (input.contacted || (input.crowded && input.playerSpeed >= CROWD_SPEED)) {
      this.lastInfluence = this.time;
      this.impactSpeed = Math.max(this.impactSpeed, Math.abs(input.playerSpeed));
    }
    const offEdge = !input.onRoad || input.roadDist > input.roadHalfWidth + OFF_ROAD_MARGIN;
    if (!offEdge) {
      this.offRoadTime = 0;
      return null;
    }
    if (this.time - this.lastInfluence > CAUSE_WINDOW) {
      this.offRoadTime = 0;
      return null;
    }
    this.offRoadTime += dt;
    const deep = !input.onRoad || input.roadDist >= input.roadHalfWidth + OFF_ROAD_DEEP;
    if (this.offRoadTime >= OFF_ROAD_HOLD || deep) {
      this.state = 'ditched';
      this.ditchedCount++;
      this.ditchTimer = DITCH_SHOW;
      this.offRoadTime = 0;
      return 'offRoad';
    }
    return null;
  }
}

/** Dry-humour steward and Boss lines when Santa is run off the road. Generic, invented, short. */
export const SANTA_LINES: readonly string[] = Object.freeze([
  'The Boss called from the depot: "He had right of way. And antlers." The steward notes he had no winter plates.',
  'The steward checked the contract: seasonal sleighs are not in the agreement. You still have a hearing.',
  'The Boss wants to know how you missed a glowing red nose in daylight. The union blames glare.',
  'Dispatch logged a sleigh in the ditch. The steward argues he was outside his delivery zone anyway.',
]);

export function santaOffenceLine(count = 1): string {
  return SANTA_LINES[Math.max(0, count - 1) % SANTA_LINES.length];
}

export function santaSummary(ditchedCount: number): string {
  if (ditchedCount <= 0) return '';
  const times = ditchedCount === 1 ? 'once' : ditchedCount === 2 ? 'twice' : `${ditchedCount} times`;
  return `Ran Santa into the ditch ${times}.`;
}
