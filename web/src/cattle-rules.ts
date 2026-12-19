/**
 * Pure rules for cattle rustling: offering a treat to a cow or the Highland bull, leading a cow at a cow's pace
 * (stopping when too fast, too far, or blocked by houses, water or guardrails, and giving up calmly), walking a cow
 * up the trailer ramp when the deck is free, the Highland bull jumping onto the car or pickup roof, straight-line
 * distance scoring with anti-farming and no-harm rules, and returning home on shift reset or leaving the area.
 *
 * No DOM, no three.js. Game code reports plain facts onto the shared score stream (score-events.ts);
 * score-rules.ts, board-rules.ts, cattle-feedback.ts and cattle-rustling.ts read these rules.
 */
import type { ScoreEvent } from './score-events';

export const CATTLE_KIND = 'cattleRustle';
/** Base points for moving cattle a reference straight-line distance (score-rules.ts POINTS row). */
export const CATTLE_BASE = 45;
/** Straight-line metres required before moving an animal scores anything (stops circles and micro-hops). */
export const CATTLE_MIN_DISTANCE = 25;
/** Upper sanity bound on straight-line metres in one run for Today's board wire validation. */
export const CATTLE_MAX_DISTANCE = 10000;
/** At most this many distinct cattle live in Mabou (1 road cow + 4 pasture cows + 1 Highland bull). */
export const CATTLE_MAX_PER_RUN = 6;
/** Minimum play seconds between two cattle-move scores on Today's board. */
export const CATTLE_MIN_GAP_SECONDS = 5;

export const CATTLE_MARKS = Object.freeze({
  /** Reference straight-line distance moved, metres. */
  distance: 120,
  /** Distance multiplier floor and ceiling (25 m -> 0.5x, 120 m -> 1x, 300+ m -> 2.5x). */
  minDistance: 0.5,
  maxDistance: 2.5,
  /** Carrier bonuses: led on foot, hauled on the trailer deck, or the Highland bull on the roof. */
  walk: 1.0,
  trailer: 1.25,
  roof: 1.5,
});

/** Highest possible eventSize() multiplier for one cattle move (used by board-rules.ts ceiling). */
export const CATTLE_MAX_SIZE = CATTLE_MARKS.maxDistance * CATTLE_MARKS.roof;

export const CATTLE = Object.freeze({
  offerRange: 14,
  offerMaxSpeed: 2.5,
  dropMaxSpeed: 2.0,
  cowWalkSpeed: 1.65,
  returnWalkSpeed: 0.9,
  followGap: 3.8,
  stopGap: 2.6,
  maxFollowSpeed: 5.5,
  maxFollowDist: 22,
  giveUpSeconds: 12,
  maxFollowSeconds: 90,
  trailerBoardDist: 5.6,
  trailerBoardSpeed: 1.5,
  boardDuration: 2.6,
  alightDuration: 2.2,
  bullJumpDuration: 0.65,
  hitRange: 2.3,
  startleRange: 11,
  startleSpeed: 10,
  cowRadius: 0.95,
  leaveAreaDistance: 260,
  settleRestSeconds: 8,
  maxRoll: 1.05,
  noticeCooldown: 4.5,
});

/** Local roof stand point (in car.body / truck.body space, metres) where the Highland bull rides. */
export const CATTLE_ROOF = Object.freeze({
  car: Object.freeze({ y: 1.64, z: 0.45 }),
  truck: Object.freeze({ y: 2.02, z: -0.05 }),
});

/** Local trailer deck and ramp coordinates (in trailer.root space, metres; forward is -Z). */
export const CATTLE_TRAILER = Object.freeze({
  deckY: 0.62,
  standZ: -0.8,
  rampTopZ: 3.0,
  rampFootZ: 4.35,
  rampAngle: 2.075,
});

export type CattleAnimalKind = 'cow' | 'bull';
export type CattleCarrier = 'walk' | 'trailer' | 'roof';
export type CattleState =
  | 'idle'
  | 'following'
  | 'boarding'
  | 'onTrailer'
  | 'jumpingOn'
  | 'onRoof'
  | 'alighting'
  | 'returning';
export type CattleStopReason = '' | 'tooFast' | 'tooFar' | 'blocked';
export type CattleTaintReason = '' | 'hit' | 'startled';

/** Plain facts of one cattle move, carried on ScoreEvent.cattle. */
export interface CattleFacts {
  /** Straight-line metres moved from the animal's home spot. */
  readonly distance: number;
  readonly animal: CattleAnimalKind;
  readonly carrier: CattleCarrier;
}

export interface CattleSlot {
  readonly id: string;
  readonly kind: CattleAnimalKind;
  readonly homeX: number;
  readonly homeZ: number;
  readonly homeHeading: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  state: CattleState;
  followTimer: number;
  patienceTimer: number;
  restTimer: number;
  boardProgress: number;
  stopReason: CattleStopReason;
  tainted: boolean;
  taintReason: CattleTaintReason;
  scoredShiftKey: string | null;
  moving: boolean;
  /** Origin for boarding/jumping/alighting interpolation. */
  fromX: number;
  fromY: number;
  fromZ: number;
  toX: number;
  toY: number;
  toZ: number;
  alightCarrier: CattleCarrier;
  trailerFullWarnAt: number;
  needsRestoreHome: boolean;
}

export interface CattleVehicleSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  readonly roll: number;
  readonly sunk: boolean;
  readonly rideKind: string;
  readonly trailerAttached: boolean;
  /** True when the trailer already holds the side-by-side or the dirt bike. */
  readonly trailerFull: boolean;
  readonly trailerX: number;
  readonly trailerY: number;
  readonly trailerZ: number;
  readonly trailerHeading: number;
}

export interface CattleHazards {
  /** True when `(x, z)` is dry, level enough, and clear of houses, water and guardrails for a cow of `radius`. */
  clearAt(x: number, z: number, radius: number): boolean;
  /** Ground height at `(x, z)`, or null when not loaded. */
  groundAt(x: number, z: number): number | null;
}

export interface CattleOffer {
  readonly kind: 'treat' | 'drop' | 'blocked';
  readonly slot: CattleSlot;
  readonly label: string;
  readonly reason?: 'tainted' | 'noRoof' | 'trailerFull' | 'tooFast';
}

export interface CattleNotice {
  readonly text: string;
  readonly tone: 'info' | 'score' | 'warn';
}

export interface CattleStepResult {
  readonly events: ScoreEvent[];
  readonly notices: CattleNotice[];
  /** Target ramp fold fraction (0 folded, 1 lowered), or null when cattle does not need the ramps. */
  readonly rampFraction: number | null;
  readonly trailerFull: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function createCattleSlot(
  id: string,
  kind: CattleAnimalKind,
  homeX: number,
  homeZ: number,
  homeHeading = 0,
  homeY = 0,
): CattleSlot {
  return {
    id, kind, homeX, homeZ, homeHeading,
    x: homeX, y: homeY, z: homeZ, heading: homeHeading,
    state: 'idle',
    followTimer: 0, patienceTimer: 0, restTimer: 0, boardProgress: 0,
    stopReason: '', tainted: false, taintReason: '',
    scoredShiftKey: null, moving: false,
    fromX: homeX, fromY: homeY, fromZ: homeZ,
    toX: homeX, toY: homeY, toZ: homeZ,
    alightCarrier: 'walk', trailerFullWarnAt: -Infinity, needsRestoreHome: false,
  };
}

export function canCarryBullOnRoof(rideKind: string): boolean {
  return rideKind === 'car' || rideKind === 'truck';
}

export function straightLineDistance(x0: number, z0: number, x1: number, z1: number): number {
  return Math.hypot(x1 - x0, z1 - z0);
}

/** True when the animal is physically aboard the vehicle/trailer or in the middle of getting on/off. */
export function isCattleAboard(state: CattleState): boolean {
  return state === 'boarding' || state === 'onTrailer' || state === 'jumpingOn' || state === 'onRoof' || state === 'alighting';
}

/** True when cattle-rustling owns this animal's motion rather than Animals' default roadside loop. */
export function isCattleControlled(state: CattleState): boolean {
  return state !== 'idle';
}

/** Size multiplier for score-rules.ts eventSize(): 0 below CATTLE_MIN_DISTANCE, scaled by straight-line distance and carrier. */
export function cattleSize(f: CattleFacts): number {
  if (!Number.isFinite(f.distance) || f.distance < CATTLE_MIN_DISTANCE) return 0;
  const m = CATTLE_MARKS;
  const distFactor = clamp(f.distance / m.distance, m.minDistance, m.maxDistance);
  const carrierFactor = f.carrier === 'roof' ? m.roof : f.carrier === 'trailer' ? m.trailer : m.walk;
  return distFactor * carrierFactor;
}

/** Standalone points for one cattle move (0 when below minimum distance). */
export function cattlePoints(f: CattleFacts): number {
  return Math.round(CATTLE_BASE * cattleSize(f));
}

/** Compact wire code for board-rules.ts: 0 cow led, 1 cow on trailer, 2 bull on roof. */
export function cattleModeCode(f: Pick<CattleFacts, 'animal' | 'carrier'>): 0 | 1 | 2 {
  if (f.animal === 'bull' || f.carrier === 'roof') return 2;
  return f.carrier === 'trailer' ? 1 : 0;
}

export function cattleModeFromCode(code: number): Pick<CattleFacts, 'animal' | 'carrier'> {
  if (code === 2) return { animal: 'bull', carrier: 'roof' };
  if (code === 1) return { animal: 'cow', carrier: 'trailer' };
  return { animal: 'cow', carrier: 'walk' };
}

/** Short uppercase tag for the light HUD pill. */
export function cattleTag(carrier: CattleCarrier): string {
  return carrier === 'roof' ? 'ROOF' : carrier === 'trailer' ? 'TRAILER' : 'LED';
}

/** Compact readout line for #cattleMeter (readable on desktop and 390x844 phone). */
export function cattleReadout(f: CattleFacts, points = cattlePoints(f)): string {
  if (points <= 0) return '';
  const dist = Math.max(1, Math.round(Number.isFinite(f.distance) ? f.distance : 0));
  const who = f.animal === 'bull' ? 'BULL' : 'COW';
  return `+${points} · ${dist} m · ${who} (${cattleTag(f.carrier)})`;
}

/** Suffix for Get Fired's last-offence line (fired.ts), matching mailCannonFiredTag. */
export function cattleFiredTag(f: CattleFacts): string {
  return f.carrier === 'roof' ? ' · bull on roof' : f.carrier === 'trailer' ? ' · trailer' : ' · led';
}

/** Mark an animal as hit or startled: it stops following calmly, heads home, and never scores on this shift. */
export function taintCattle(slot: CattleSlot, reason: 'hit' | 'startled'): boolean {
  if (isCattleAboard(slot.state)) return false;
  const fresh = !slot.tainted;
  slot.tainted = true;
  if (!slot.taintReason || reason === 'hit') slot.taintReason = reason;
  if (slot.state === 'following') {
    slot.state = 'returning';
    slot.restTimer = 0;
    slot.followTimer = 0;
    slot.patienceTimer = 0;
    slot.stopReason = '';
  }
  return fresh;
}

/** Reset every slot back to its exact home pose for a new shift or area reset. */
export function resetAllCattle(slots: readonly CattleSlot[]): void {
  for (const s of slots) {
    s.x = s.homeX; s.z = s.homeZ; s.heading = s.homeHeading;
    s.state = 'idle'; s.followTimer = 0; s.patienceTimer = 0; s.restTimer = 0; s.boardProgress = 0;
    s.stopReason = ''; s.tainted = false; s.taintReason = '';
    s.scoredShiftKey = null; s.moving = false;
    s.trailerFullWarnAt = -Infinity; s.needsRestoreHome = true;
  }
}

/** World point of the trailer's rear ramp foot (or behind the vehicle when no trailer is hitched). */
export function trailerRearPoint(v: CattleVehicleSample, localZ: number = CATTLE_TRAILER.rampFootZ): { x: number; z: number } {
  // Forward is (sin(h), -cos(h)), so rear (+Z) is (-sin(h), cos(h)).
  return {
    x: v.trailerX - Math.sin(v.trailerHeading) * localZ,
    z: v.trailerZ + Math.cos(v.trailerHeading) * localZ,
  };
}

/** World point behind the vehicle (or behind the hitched trailer) that a following cow aims for. */
export function followTargetPoint(v: CattleVehicleSample): { x: number; z: number } {
  if (v.trailerAttached) return trailerRearPoint(v, CATTLE_TRAILER.rampFootZ + 0.6);
  const back = (v.rideKind === 'truck' ? 3.5 : 2.5) + CATTLE.followGap;
  return {
    x: v.x - Math.sin(v.heading) * back,
    z: v.z + Math.cos(v.heading) * back,
  };
}

/** True when any cow is already boarding or standing on the trailer deck. */
export function trailerHasCow(slots: readonly CattleSlot[], except?: CattleSlot): boolean {
  return slots.some(s => s !== except && (s.state === 'boarding' || s.state === 'onTrailer'));
}

/** Current contextual prompt offer (one key or one tap; null when nothing is offered). */
export function evaluateOffer(slots: readonly CattleSlot[], v: CattleVehicleSample, touch: boolean): CattleOffer | null {
  const keyPrefix = touch ? '' : 'X · ';
  // Active carry or follow takes priority so the player can always set the animal down.
  const active = slots.find(s => s.state === 'onTrailer' || s.state === 'onRoof' || s.state === 'following');
  if (active) {
    if (Math.abs(v.speed) > CATTLE.dropMaxSpeed) return null;
    if (active.state === 'onTrailer') return { kind: 'drop', slot: active, label: `${keyPrefix}Let cow down` };
    if (active.state === 'onRoof') return { kind: 'drop', slot: active, label: `${keyPrefix}Let bull down` };
    return { kind: 'drop', slot: active, label: `${keyPrefix}Leave cow here` };
  }
  if (slots.some(s => s.state === 'boarding' || s.state === 'jumpingOn' || s.state === 'alighting')) return null;
  if (Math.abs(v.speed) > CATTLE.offerMaxSpeed) return null;

  let nearest: CattleSlot | null = null;
  let bestDist: number = CATTLE.offerRange;
  for (const s of slots) {
    if (s.state !== 'idle' && s.state !== 'returning') continue;
    const d = Math.hypot(s.x - v.x, s.z - v.z);
    if (d <= bestDist) { bestDist = d; nearest = s; }
  }
  if (!nearest) return null;
  if (nearest.tainted) {
    return { kind: 'blocked', slot: nearest, reason: 'tainted', label: nearest.kind === 'bull' ? 'Bull is wary today' : 'Cow is wary today' };
  }
  if (nearest.kind === 'bull' && !canCarryBullOnRoof(v.rideKind)) {
    return { kind: 'blocked', slot: nearest, reason: 'noRoof', label: 'Needs a car or pickup roof' };
  }
  return {
    kind: 'treat',
    slot: nearest,
    label: nearest.kind === 'bull' ? `${keyPrefix}Offer bull a treat` : `${keyPrefix}Offer cow a treat`,
  };
}

/** Try to find a clear ground point for setting an animal down beside the vehicle or behind the trailer. */
export function findDropSpot(
  v: CattleVehicleSample,
  carrier: CattleCarrier,
  hazards: CattleHazards,
): { x: number; y: number; z: number } | null {
  const candidates: Array<{ x: number; z: number }> = [];
  if (carrier === 'trailer' && v.trailerAttached) {
    const sin = Math.sin(v.trailerHeading), cos = Math.cos(v.trailerHeading);
    for (const [side, back] of [[0, 4.9], [1.4, 4.9], [-1.4, 4.9], [2.4, 2.5], [-2.4, 2.5]] as const) {
      candidates.push({
        x: v.trailerX + cos * side - sin * back,
        z: v.trailerZ + sin * side + cos * back,
      });
    }
  } else {
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    const sideOff = v.rideKind === 'truck' ? 3.0 : 2.6;
    for (const [side, back] of [[sideOff, 0], [-sideOff, 0], [sideOff, 2.2], [-sideOff, 2.2], [0, 4.4]] as const) {
      candidates.push({
        x: v.x + cos * side - sin * back,
        z: v.z + sin * side + cos * back,
      });
    }
  }
  for (const c of candidates) {
    if (!hazards.clearAt(c.x, c.z, CATTLE.cowRadius)) continue;
    const y = hazards.groundAt(c.x, c.z);
    if (y !== null && Number.isFinite(y)) return { x: c.x, y, z: c.z };
  }
  return null;
}

/** Try stepping toward `(tx, tz)` without entering houses, water or guardrails. */
export function findClearStep(
  x: number, z: number, tx: number, tz: number, step: number, hazards: CattleHazards,
): { x: number; z: number; heading: number } | null {
  const base = Math.atan2(tx - x, -(tz - z));
  for (const offset of [0, 0.52, -0.52, 1.05, -1.05, 1.57, -1.57]) {
    const heading = base + offset;
    const nx = x + Math.sin(heading) * step;
    const nz = z - Math.cos(heading) * step;
    if (hazards.clearAt(nx, nz, CATTLE.cowRadius)) return { x: nx, z: nz, heading };
  }
  return null;
}

function settleDrop(
  slot: CattleSlot,
  carrier: CattleCarrier,
  shiftKey: string,
  time: number,
  placeAt: (x: number, z: number) => string,
): { event: ScoreEvent | null; notice: CattleNotice } {
  const dist = straightLineDistance(slot.homeX, slot.homeZ, slot.x, slot.z);
  slot.state = 'returning';
  slot.restTimer = CATTLE.settleRestSeconds;
  slot.followTimer = 0;
  slot.patienceTimer = 0;
  slot.stopReason = '';

  if (slot.tainted) {
    return {
      event: null,
      notice: {
        text: slot.taintReason === 'hit'
          ? 'No points after a bump. She heads home unhurt.'
          : 'Startled by a fast pass earlier. No points today.',
        tone: 'warn',
      },
    };
  }
  if (slot.scoredShiftKey === shiftKey) {
    return {
      event: null,
      notice: {
        text: slot.kind === 'bull'
          ? 'He already rode with you today. No extra points.'
          : 'She knows that treat trick already today. No extra points.',
        tone: 'info',
      },
    };
  }
  if (dist < CATTLE_MIN_DISTANCE) {
    return {
      event: null,
      notice: {
        text: 'Barely left the grass. Move farther in a straight line for points.',
        tone: 'info',
      },
    };
  }
  const rounded = Math.round(dist * 10) / 10;
  const facts: CattleFacts = { distance: rounded, animal: slot.kind, carrier };
  const place = placeAt(slot.x, slot.z);
  const event: ScoreEvent = {
    kind: CATTLE_KIND,
    place,
    speed: 0,
    time,
    cattle: facts,
    x: slot.x,
    z: slot.z,
  };
  slot.scoredShiftKey = shiftKey;
  const pts = cattlePoints(facts);
  if (place !== 'route') {
    return {
      event,
      notice: { text: 'Quiet ground here. No points on church or cemetery land.', tone: 'info' },
    };
  }
  const line = carrier === 'roof'
    ? `He enjoyed the view. ${cattleReadout(facts, pts)}`
    : carrier === 'trailer'
      ? `Safe off the deck. ${cattleReadout(facts, pts)}`
      : `Good walk. ${cattleReadout(facts, pts)}`;
  return { event, notice: { text: line, tone: 'score' } };
}

export interface CattleActionResult {
  readonly handled: boolean;
  readonly event: ScoreEvent | null;
  readonly notice: CattleNotice | null;
}

/** One key (X) or one tap: offer a treat when near a cow/bull, or set a carried/following animal down. */
export function triggerCattleAction(
  slots: readonly CattleSlot[],
  v: CattleVehicleSample,
  hazards: CattleHazards,
  shiftKey: string,
  time: number,
  placeAt: (x: number, z: number) => string,
): CattleActionResult {
  const active = slots.find(s => s.state === 'onTrailer' || s.state === 'onRoof' || s.state === 'following');
  if (active) {
    if (Math.abs(v.speed) > CATTLE.dropMaxSpeed) {
      return { handled: true, event: null, notice: { text: 'Slow down first to set the animal down.', tone: 'warn' } };
    }
    if (active.state === 'following') {
      const settled = settleDrop(active, 'walk', shiftKey, time, placeAt);
      return { handled: true, event: settled.event, notice: settled.notice };
    }
    const carrier: CattleCarrier = active.state === 'onRoof' ? 'roof' : 'trailer';
    const spot = findDropSpot(v, carrier, hazards);
    if (!spot) {
      return {
        handled: true,
        event: null,
        notice: {
          text: carrier === 'trailer'
            ? 'No clear dry ground behind the trailer.'
            : 'Pull onto clear ground to let him down.',
          tone: 'warn',
        },
      };
    }
    active.state = 'alighting';
    active.boardProgress = 0;
    active.alightCarrier = carrier;
    active.fromX = active.x; active.fromY = active.y; active.fromZ = active.z;
    active.toX = spot.x; active.toY = spot.y; active.toZ = spot.z;
    return {
      handled: true,
      event: null,
      notice: {
        text: carrier === 'roof' ? 'Highland bull hopping down.' : 'Lowering ramps for the cow.',
        tone: 'info',
      },
    };
  }

  if (slots.some(s => s.state === 'boarding' || s.state === 'jumpingOn' || s.state === 'alighting')) {
    return { handled: false, event: null, notice: null };
  }
  const offer = evaluateOffer(slots, v, false);
  if (!offer) return { handled: false, event: null, notice: null };
  if (offer.kind === 'blocked') {
    const text = offer.reason === 'tainted'
      ? 'Too fast near the cattle earlier. Not taking treats today.'
      : 'Not enough roof on this ride for a Highland bull.';
    return { handled: true, event: null, notice: { text, tone: 'warn' } };
  }
  const slot = offer.slot;
  if (slot.kind === 'bull') {
    slot.state = 'jumpingOn';
    slot.boardProgress = 0;
    slot.fromX = slot.x; slot.fromY = slot.y; slot.fromZ = slot.z;
    return {
      handled: true,
      event: null,
      notice: {
        text: v.trailerAttached
          ? 'Too proud for the trailer. He took the cab roof.'
          : 'Highland bull on the roof. Drive smooth.',
        tone: 'info',
      },
    };
  }
  slot.state = 'following';
  slot.followTimer = 0;
  slot.patienceTimer = 0;
  slot.restTimer = 0;
  slot.stopReason = '';
  return {
    handled: true,
    event: null,
    notice: {
      text: v.trailerAttached && v.trailerFull
        ? 'She took the treat. Trailer is full — unload the side-by-side and bike to haul her.'
        : v.trailerAttached
          ? 'She took the treat. Pull slow and she will walk up the ramp.'
          : 'She took the treat. Drive slow and she will follow.',
      tone: 'info',
    },
  };
}

/** Advance all cattle rustling state by `dt` seconds. Pure math, no allocations on idle frames. */
export function stepCattle(
  slots: readonly CattleSlot[],
  v: CattleVehicleSample,
  hazards: CattleHazards,
  dt: number,
  shiftKey: string,
  time: number,
  placeAt: (x: number, z: number) => string,
): CattleStepResult {
  const events: ScoreEvent[] = [];
  const notices: CattleNotice[] = [];
  let rampFraction: number | null = null;
  let trailerFull = false;
  if (dt <= 0) return { events, notices, rampFraction, trailerFull };
  const absSpeed = Math.abs(v.speed);

  for (const s of slots) {
    s.moving = false;
    const distToCar = Math.hypot(s.x - v.x, s.z - v.z);
    const distToTrailer = v.trailerAttached ? Math.hypot(s.x - v.trailerX, s.z - v.trailerZ) : Infinity;
    const nearestBody = Math.min(distToCar, distToTrailer);

    // Hit or fast pass while on the ground taints the animal: it never scores and heads home calmly.
    if (!isCattleAboard(s.state)) {
      if (nearestBody < CATTLE.hitRange && absSpeed > 0.4) {
        const wasActive = s.state === 'following';
        if (taintCattle(s, 'hit') && wasActive) {
          notices.push({ text: 'Bumped too close. She is fine and headed home — no points.', tone: 'warn' });
        }
      } else if (nearestBody < CATTLE.startleRange && absSpeed > CATTLE.startleSpeed) {
        const wasActive = s.state === 'following';
        if (taintCattle(s, 'startled') && wasActive) {
          notices.push({ text: 'Too fast near cattle. She startled and headed home — no points.', tone: 'warn' });
        }
      }
    }

    if (s.state === 'idle') continue;

    if (s.state === 'following') {
      s.followTimer += dt;
      // Check trailer boarding when a cow walks close to the hitched trailer's rear ramps.
      if (s.kind === 'cow' && v.trailerAttached) {
        const foot = trailerRearPoint(v);
        const footDist = Math.hypot(s.x - foot.x, s.z - foot.z);
        if (footDist <= CATTLE.trailerBoardDist && absSpeed <= CATTLE.trailerBoardSpeed) {
          if (v.trailerFull || trailerHasCow(slots, s)) {
            trailerFull = true;
            if (time - s.trailerFullWarnAt >= CATTLE.noticeCooldown) {
              s.trailerFullWarnAt = time;
              notices.push({
                text: trailerHasCow(slots, s) ? 'Trailer full. One cow at a time.' : 'Trailer full.',
                tone: 'warn',
              });
            }
          } else {
            s.state = 'boarding';
            s.boardProgress = 0;
            s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z;
            s.patienceTimer = 0; s.stopReason = '';
            continue;
          }
        }
      }

      const target = followTargetPoint(v);
      const distTarget = Math.hypot(target.x - s.x, target.z - s.z);
      const distRef = v.trailerAttached ? Math.min(distToCar, distToTrailer) : distToCar;
      if (absSpeed > CATTLE.maxFollowSpeed) {
        s.stopReason = 'tooFast';
        s.patienceTimer += dt;
      } else if (distRef > CATTLE.maxFollowDist) {
        s.stopReason = 'tooFar';
        s.patienceTimer += dt;
      } else if (distTarget <= CATTLE.stopGap) {
        s.stopReason = '';
        s.patienceTimer = Math.max(0, s.patienceTimer - dt);
        s.heading = Math.atan2(v.x - s.x, -(v.z - s.z));
      } else {
        const step = Math.min(distTarget - CATTLE.stopGap * 0.5, CATTLE.cowWalkSpeed * dt);
        const next = findClearStep(s.x, s.z, target.x, target.z, Math.max(0.05, step), hazards);
        if (next) {
          s.x = next.x; s.z = next.z; s.heading = next.heading; s.moving = true;
          const g = hazards.groundAt(s.x, s.z); if (g !== null) s.y = g;
          s.stopReason = '';
          s.patienceTimer = Math.max(0, s.patienceTimer - dt * 2);
        } else {
          s.stopReason = 'blocked';
          s.patienceTimer += dt;
        }
      }
      if (s.patienceTimer >= CATTLE.giveUpSeconds || s.followTimer >= CATTLE.maxFollowSeconds) {
        s.state = 'returning';
        s.restTimer = 0; s.followTimer = 0; s.patienceTimer = 0; s.stopReason = '';
        notices.push({ text: 'She lost interest and headed home calmly.', tone: 'info' });
      }
      continue;
    }

    if (s.state === 'boarding') {
      if (!v.trailerAttached || (absSpeed > 2.5 && s.boardProgress < 0.75)) {
        s.state = 'following'; s.boardProgress = 0; rampFraction = 0;
        continue;
      }
      s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.boardDuration);
      s.moving = s.boardProgress >= 0.2 && s.boardProgress <= 0.85;
      // Ramp lowers in [0, 0.25], stays down while climbing [0.25, 0.85], folds up in [0.85, 1].
      rampFraction = s.boardProgress < 0.25
        ? s.boardProgress / 0.25
        : s.boardProgress < 0.85 ? 1 : (1 - s.boardProgress) / 0.15;
      if (s.boardProgress >= 1) {
        s.state = 'onTrailer';
        s.boardProgress = 1;
        s.moving = false;
        rampFraction = 0;
        notices.push({ text: 'Cow aboard the trailer. Drive anywhere and tap X to set her down.', tone: 'info' });
      }
      continue;
    }

    if (s.state === 'onTrailer') {
      if (!v.trailerAttached || v.sunk) {
        const spot = findDropSpot(v, 'walk', hazards);
        if (spot) { s.x = spot.x; s.y = spot.y; s.z = spot.z; }
        s.state = 'returning'; s.restTimer = 2;
        notices.push({ text: 'Trailer unhitched. Cow wandered off safely.', tone: 'info' });
        continue;
      }
      // Track trailer deck world coordinates (cattle-rustling.ts syncs full 3D pitch/roll from trailer matrix).
      s.x = v.trailerX - Math.sin(v.trailerHeading) * CATTLE_TRAILER.standZ;
      s.z = v.trailerZ + Math.cos(v.trailerHeading) * CATTLE_TRAILER.standZ;
      s.y = v.trailerY + CATTLE_TRAILER.deckY;
      s.heading = v.trailerHeading;
      continue;
    }

    if (s.state === 'jumpingOn') {
      if (!canCarryBullOnRoof(v.rideKind) || v.sunk) {
        s.state = 'returning'; s.boardProgress = 0;
        continue;
      }
      s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.bullJumpDuration);
      const roof = v.rideKind === 'truck' ? CATTLE_ROOF.truck : CATTLE_ROOF.car;
      const targetX = v.x - Math.sin(v.heading) * roof.z;
      const targetZ = v.z + Math.cos(v.heading) * roof.z;
      const targetY = v.y + roof.y;
      const t = s.boardProgress;
      s.x = s.fromX + (targetX - s.fromX) * t;
      s.z = s.fromZ + (targetZ - s.fromZ) * t;
      s.y = s.fromY + (targetY - s.fromY) * t + Math.sin(t * Math.PI) * 0.7;
      s.heading = v.heading;
      if (s.boardProgress >= 1) s.state = 'onRoof';
      continue;
    }

    if (s.state === 'onRoof') {
      if (!canCarryBullOnRoof(v.rideKind) || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll) {
        const spot = findDropSpot(v, 'roof', hazards);
        if (spot) { s.x = spot.x; s.y = spot.y; s.z = spot.z; }
        s.state = 'returning'; s.restTimer = 2;
        notices.push({ text: 'He had enough of that and hopped down unhurt.', tone: 'info' });
        continue;
      }
      const roof = v.rideKind === 'truck' ? CATTLE_ROOF.truck : CATTLE_ROOF.car;
      s.x = v.x - Math.sin(v.heading) * roof.z;
      s.z = v.z + Math.cos(v.heading) * roof.z;
      s.y = v.y + roof.y;
      s.heading = v.heading;
      continue;
    }

    if (s.state === 'alighting') {
      const duration = s.alightCarrier === 'roof' ? CATTLE.bullJumpDuration : CATTLE.alightDuration;
      s.boardProgress = Math.min(1, s.boardProgress + dt / duration);
      if (s.alightCarrier === 'trailer') {
        s.moving = s.boardProgress >= 0.2 && s.boardProgress <= 0.85;
        rampFraction = s.boardProgress < 0.2
          ? s.boardProgress / 0.2
          : s.boardProgress < 0.85 ? 1 : (1 - s.boardProgress) / 0.15;
      }
      const moveT = s.alightCarrier === 'roof'
        ? s.boardProgress
        : clamp((s.boardProgress - 0.2) / 0.65, 0, 1);
      s.x = s.fromX + (s.toX - s.fromX) * moveT;
      s.z = s.fromZ + (s.toZ - s.fromZ) * moveT;
      s.y = s.fromY + (s.toY - s.fromY) * moveT + (s.alightCarrier === 'roof' ? Math.sin(moveT * Math.PI) * 0.55 : 0);
      if (s.boardProgress >= 1) {
        s.x = s.toX; s.y = s.toY; s.z = s.toZ; s.moving = false;
        if (s.alightCarrier === 'trailer') rampFraction = 0;
        const settled = settleDrop(s, s.alightCarrier, shiftKey, time, placeAt);
        if (settled.event) events.push(settled.event);
        notices.push(settled.notice);
      }
      continue;
    }

    if (s.state === 'returning') {
      const distHome = Math.hypot(s.homeX - s.x, s.homeZ - s.z);
      const carToHome = Math.hypot(s.homeX - v.x, s.homeZ - v.z);
      if (distToCar > CATTLE.leaveAreaDistance && carToHome > CATTLE.leaveAreaDistance) {
        s.x = s.homeX; s.z = s.homeZ; s.heading = s.homeHeading;
        const g = hazards.groundAt(s.homeX, s.homeZ); if (g !== null) s.y = g;
        s.state = 'idle'; s.restTimer = 0; s.needsRestoreHome = true;
        continue;
      }
      if (s.restTimer > 0) {
        s.restTimer = Math.max(0, s.restTimer - dt);
        continue;
      }
      if (distHome <= 0.5) {
        s.x = s.homeX; s.z = s.homeZ; s.heading = s.homeHeading;
        const g = hazards.groundAt(s.homeX, s.homeZ); if (g !== null) s.y = g;
        s.state = 'idle'; s.needsRestoreHome = true;
        continue;
      }
      const step = Math.min(distHome, CATTLE.returnWalkSpeed * dt);
      const next = findClearStep(s.x, s.z, s.homeX, s.homeZ, step, hazards);
      if (next) {
        s.x = next.x; s.z = next.z; s.heading = next.heading; s.moving = true;
        const g = hazards.groundAt(s.x, s.z); if (g !== null) s.y = g;
      }
    }
  }

  return { events, notices, rampFraction, trailerFull };
}
