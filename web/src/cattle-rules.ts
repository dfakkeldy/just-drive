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
/** At most this many distinct cattle live in Mabou (slots 0..4 cows, slot 5 Highland bull). */
export const CATTLE_MAX_PER_RUN = 6;
/** Wire slot reserved for the single Highland bull; cows use slots 0..4. */
export const CATTLE_BULL_SLOT = 5;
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
  bullOfferRange: 20,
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
  trailerBoardDist: 3.4,
  trailerBoardSpeed: 0.8,
  trailerDriftTol: 0.35,
  boardDuration: 7.2,
  alightDuration: 6.5,
  bullJumpDuration: 0.65,
  bullRailHopDuration: 0.75,
  bullApproachSpeed: 5.5,
  bullJumpRange: 4.5,
  bullDirectJumpRange: 6.5,
  bullRailClearance: 0.7,
  hitRange: 2.3,
  startleRange: 11,
  startleSpeed: 10,
  cowRadius: 0.95,
  leaveAreaDistance: 260,
  settleRestSeconds: 8,
  maxRoll: 1.05,
  noticeCooldown: 4.5,
});

/** Normalized progress phases for trailer boarding; every walking segment stays at or under CATTLE.cowWalkSpeed. */
export const CATTLE_BOARD_PHASES = Object.freeze({
  rampDownEnd: 0.11,
  approachEnd: 0.41,
  rampUpEnd: 0.56,
  deckEnd: 0.90,
});

/** Normalized progress phases for trailer unloading; every walking segment stays at or under CATTLE.cowWalkSpeed. */
export const CATTLE_ALIGHT_PHASES = Object.freeze({
  rampDownEnd: 0.11,
  deckEnd: 0.49,
  rampDownWalkEnd: 0.66,
  groundEnd: 0.90,
});

/** Local roof stand point (in car.body / truck.body space, metres) where the Highland bull rides. */
export const CATTLE_ROOF = Object.freeze({
  car: Object.freeze({ y: 1.64, z: 0.45 }),
  gt: Object.freeze({ y: 1.32, z: 0.3 }),
  ev: Object.freeze({ y: 1.24, z: 0.1 }),
  cab: Object.freeze({ y: 1.84, z: 0.7 }),
  truck: Object.freeze({ y: 2.02, z: -0.05 }),
});
export const cattleRoof = (rideKind: string): { readonly y: number; readonly z: number } =>
  rideKind === 'truck' ? CATTLE_ROOF.truck : rideKind === 'gt' ? CATTLE_ROOF.gt : rideKind === 'ev' ? CATTLE_ROOF.ev : rideKind === 'cab' ? CATTLE_ROOF.cab : CATTLE_ROOF.car;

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
export type CattleJumpPhase = 'toRoof' | 'hopRail' | 'approach' | 'hopReturn';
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
  /** Stable per-animal slot (0..4 cows, 5 Highland bull) so Today's board enforces once per animal. */
  readonly slot?: number;
}

export interface CattleSlot {
  readonly id: string;
  readonly wireSlot: number;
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
  /** Play timestamp of this animal's last scoring drop-off (-Infinity when unscored). */
  scoredAt: number;
  moving: boolean;
  /** Origin, frozen ramp foot, and target for boarding/jumping/alighting interpolation. */
  fromX: number;
  fromY: number;
  fromZ: number;
  footX: number;
  footZ: number;
  toX: number;
  toY: number;
  toZ: number;
  jumpPhase: CattleJumpPhase;
  jumpLift: number;
  railLandX: number;
  railLandY: number;
  railLandZ: number;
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
  readonly multiplayer?: boolean;
  readonly trailerAttached: boolean;
  /** True when the trailer holds the side-by-side or bike (strapped or moving) or Fleet is mid-manoeuvre. */
  readonly trailerFull: boolean;
  /** True when Fleet is running a trailer/ramp transition or has ramps lowered. */
  readonly fleetBusy?: boolean;
  readonly trailerX: number;
  readonly trailerY: number;
  readonly trailerZ: number;
  readonly trailerHeading: number;
  readonly trailerRoll?: number;
}

export interface CattleRailCrossing {
  /** World Y of the guardrail top edge or post top at the crossing point. */
  readonly topY: number;
  /** Worst-case normalized position along the direct segment (0..1) where the bull's body crosses the guardrail. */
  readonly crossT: number;
  /** Worst-case normalized position along the rail-hop segment `(from -> land)` where the bull's body crosses the guardrail. */
  readonly hopT?: number;
  /** Clear ground point on the road side of the guardrail for a two-stage hop. */
  readonly landX: number;
  readonly landY: number;
  readonly landZ: number;
}

export interface CattleHazards {
  /** True when `(x, z)` is dry, level enough, and clear of houses, water and guardrails for a cow of `radius`. */
  clearAt(x: number, z: number, radius: number): boolean;
  /** Ground height at `(x, z)`, or null when not loaded. */
  groundAt(x: number, z: number): number | null;
  /** Guardrail crossing between `(x0, z0)` and `(x1, z1)`, or null when the line crosses no guardrail. */
  railCrossing?(x0: number, z0: number, x1: number, z1: number): CattleRailCrossing | null;
}

export interface CattleOffer {
  readonly kind: 'treat' | 'drop' | 'blocked';
  readonly slot: CattleSlot;
  readonly label: string;
  readonly reason?: 'tainted' | 'noRoof' | 'multiplayer' | 'trailerFull' | 'tooFast';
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

/** Map an animal id to its stable wire slot (0 = road cow, 1..4 = pasture cows, 5 = Highland bull). */
export function wireSlotForId(id: string, kind: CattleAnimalKind): number {
  if (kind === 'bull') return CATTLE_BULL_SLOT;
  const m = /^cow:herd:(\d+)$/.exec(id);
  if (m) return clamp(1 + Number(m[1]), 1, CATTLE_BULL_SLOT - 1);
  return 0;
}

export function createCattleSlot(
  id: string,
  kind: CattleAnimalKind,
  homeX: number,
  homeZ: number,
  homeHeading = 0,
  homeY = 0,
): CattleSlot {
  return {
    id, wireSlot: wireSlotForId(id, kind), kind, homeX, homeZ, homeHeading,
    x: homeX, y: homeY, z: homeZ, heading: homeHeading,
    state: 'idle',
    followTimer: 0, patienceTimer: 0, restTimer: 0, boardProgress: 0,
    stopReason: '', tainted: false, taintReason: '',
    scoredShiftKey: null, scoredAt: -Infinity, moving: false,
    fromX: homeX, fromY: homeY, fromZ: homeZ,
    footX: homeX, footZ: homeZ,
    toX: homeX, toY: homeY, toZ: homeZ,
    jumpPhase: 'toRoof', jumpLift: 0.7,
    railLandX: homeX, railLandY: homeY, railLandZ: homeZ,
    alightCarrier: 'walk', trailerFullWarnAt: -Infinity, needsRestoreHome: false,
  };
}

/** Treat offer reach in metres: the Highland bull stands behind the guardrail so he needs wider reach than a roadside cow. */
export function offerRangeFor(kind: CattleAnimalKind): number {
  return kind === 'bull' ? CATTLE.bullOfferRange : CATTLE.offerRange;
}

export function canCarryBullOnRoof(rideKind: string): boolean {
  return rideKind === 'car' || rideKind === 'gt' || rideKind === 'ev' || rideKind === 'truck';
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

/** True when any cow is using the trailer deck or ramps (reserves the trailer against Fleet loading). */
export function isTrailerOccupiedByCattle(slots: readonly CattleSlot[]): boolean {
  return slots.some(s =>
    s.state === 'boarding'
    || s.state === 'onTrailer'
    || (s.state === 'alighting' && s.alightCarrier === 'trailer'));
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

/** True when a trailer cow has already stepped off the ramp onto the ground during alighting. */
export function isAlightingOnGround(s: Pick<CattleSlot, 'state' | 'alightCarrier' | 'boardProgress'>): boolean {
  return s.state === 'alighting' && s.alightCarrier === 'trailer' && s.boardProgress >= CATTLE_ALIGHT_PHASES.rampDownWalkEnd;
}

/** Mark an animal as hit or startled: it stops following calmly, heads home, and never scores on this shift. */
export function taintCattle(slot: CattleSlot, reason: 'hit' | 'startled'): boolean {
  if (isCattleAboard(slot.state) && !isAlightingOnGround(slot)) return false;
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

export function trailerBoardRampPose(p: number): { ly: number; lz: number; pitch: number } {
  const { approachEnd, rampUpEnd, deckEnd } = CATTLE_BOARD_PHASES;
  if (p <= approachEnd) return { ly: 0, lz: CATTLE_TRAILER.rampFootZ, pitch: 0.42 };
  if (p < rampUpEnd) {
    const k = (p - approachEnd) / (rampUpEnd - approachEnd);
    return {
      ly: CATTLE_TRAILER.deckY * k,
      lz: CATTLE_TRAILER.rampFootZ + (CATTLE_TRAILER.rampTopZ - CATTLE_TRAILER.rampFootZ) * k,
      pitch: 0.42,
    };
  }
  if (p < deckEnd) {
    const k = (p - rampUpEnd) / (deckEnd - rampUpEnd);
    return {
      ly: CATTLE_TRAILER.deckY,
      lz: CATTLE_TRAILER.rampTopZ + (CATTLE_TRAILER.standZ - CATTLE_TRAILER.rampTopZ) * k,
      pitch: 0,
    };
  }
  return { ly: CATTLE_TRAILER.deckY, lz: CATTLE_TRAILER.standZ, pitch: 0 };
}

export function trailerAlightRampPose(p: number): { ly: number; lz: number; pitch: number } {
  const { rampDownEnd, deckEnd, rampDownWalkEnd } = CATTLE_ALIGHT_PHASES;
  if (p <= rampDownEnd) return { ly: CATTLE_TRAILER.deckY, lz: CATTLE_TRAILER.standZ, pitch: 0 };
  if (p < deckEnd) {
    const k = (p - rampDownEnd) / (deckEnd - rampDownEnd);
    return {
      ly: CATTLE_TRAILER.deckY,
      lz: CATTLE_TRAILER.standZ + (CATTLE_TRAILER.rampTopZ - CATTLE_TRAILER.standZ) * k,
      pitch: 0,
    };
  }
  if (p < rampDownWalkEnd) {
    const k = (p - deckEnd) / (rampDownWalkEnd - deckEnd);
    return {
      ly: CATTLE_TRAILER.deckY * (1 - k),
      lz: CATTLE_TRAILER.rampTopZ + (CATTLE_TRAILER.rampFootZ - CATTLE_TRAILER.rampTopZ) * k,
      pitch: -0.42,
    };
  }
  return { ly: 0, lz: CATTLE_TRAILER.rampFootZ, pitch: 0 };
}

/** Seconds left before another cattle move can score on this shift, matching Today's board CATTLE_MIN_GAP_SECONDS. */
export function cattleScoreCooldownLeft(slots: readonly CattleSlot[], shiftKey: string, time: number): number {
  let last = -Infinity;
  for (const s of slots) if (s.scoredShiftKey === shiftKey && s.scoredAt > last) last = s.scoredAt;
  return Math.max(0, CATTLE_MIN_GAP_SECONDS - (time - last));
}

function wouldScoreDrop(slot: CattleSlot, shiftKey: string, x: number, z: number): boolean {
  return !slot.tainted && slot.scoredShiftKey !== shiftKey && straightLineDistance(slot.homeX, slot.homeZ, x, z) >= CATTLE_MIN_DISTANCE;
}

function syncTrailerLocalToWorld(s: CattleSlot, v: CattleVehicleSample, ly: number, lz: number, yawOffset = 0): void {
  s.x = v.trailerX - Math.sin(v.trailerHeading) * lz;
  s.z = v.trailerZ + Math.cos(v.trailerHeading) * lz;
  s.y = v.trailerY + ly;
  s.heading = v.trailerHeading + yawOffset;
}

/** Reset every slot back to its exact home pose for a new shift or area reset. */
export function resetAllCattle(slots: readonly CattleSlot[]): void {
  for (const s of slots) {
    s.x = s.homeX; s.z = s.homeZ; s.heading = s.homeHeading;
    s.state = 'idle'; s.followTimer = 0; s.patienceTimer = 0; s.restTimer = 0; s.boardProgress = 0;
    s.jumpPhase = 'toRoof'; s.jumpLift = 0.7;
    s.stopReason = ''; s.tainted = false; s.taintReason = '';
    s.scoredShiftKey = null; s.scoredAt = -Infinity; s.moving = false;
    s.trailerFullWarnAt = -Infinity; s.needsRestoreHome = true;
  }
}

/** Return any controlled animal home when multiplayer turns on, keeping per-shift scoring limits and taint intact. */
export function parkControlledCattle(slots: readonly CattleSlot[], hazards: CattleHazards): void {
  for (const s of slots) {
    if (s.state === 'idle') continue;
    sendStraightHome(s, hazards);
  }
}

/** Send one animal straight back to its home pose (used when no dry bank is available on an emergency dismount). */
function sendStraightHome(s: CattleSlot, hazards: CattleHazards): void {
  s.x = s.homeX; s.z = s.homeZ; s.heading = s.homeHeading;
  const g = hazards.groundAt(s.homeX, s.homeZ); if (g !== null) s.y = g;
  s.state = 'idle'; s.restTimer = 0; s.followTimer = 0; s.patienceTimer = 0; s.boardProgress = 0;
  s.jumpPhase = 'toRoof'; s.jumpLift = 0.7;
  s.stopReason = ''; s.moving = false; s.needsRestoreHome = true;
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

/** True when point `(x, z)` keeps clear of the vehicle (and hitched trailer) body so a walking cow never pushes it. */
export function clearOfVehicle(x: number, z: number, v: CattleVehicleSample): boolean {
  const fx = Math.sin(v.heading), fz = -Math.cos(v.heading);
  const rx = Math.cos(v.heading), rz = Math.sin(v.heading);
  const dx = x - v.x, dz = z - v.z;
  const fwd = dx * fx + dz * fz, side = dx * rx + dz * rz;
  // Matches Animals.protectPoint footprint (width 1.05 + 1.2 = 2.25, end 4.6 + 1.2 = 5.8) with a small margin.
  const halfW = (v.rideKind === 'truck' ? 2.55 : 2.35);
  const halfL = (v.rideKind === 'truck' ? 6.0 : 5.9);
  if (Math.abs(side) < halfW && Math.abs(fwd) < halfL) return false;
  if (v.trailerAttached) {
    const tfx = Math.sin(v.trailerHeading), tfz = -Math.cos(v.trailerHeading);
    const trx = Math.cos(v.trailerHeading), trz = Math.sin(v.trailerHeading);
    const tcx = v.trailerX + tfx * 1.3, tcz = v.trailerZ + tfz * 1.3;
    const tdx = x - tcx, tdz = z - tcz;
    const tfwd = tdx * tfx + tdz * tfz, tside = tdx * trx + tdz * trz;
    // Leave the rear ramp approach open behind local z = +3.3 (which is tfwd < -4.6 from body centre).
    if (Math.abs(tside) < 2.2 && tfwd > -4.4 && tfwd < 5.2) return false;
  }
  return true;
}

/** True when every 0.6 m sample along the straight line `(x0, z0) -> (x1, z1)` is clear of houses, water and guardrails. */
export function segmentClear(
  x0: number, z0: number, x1: number, z1: number, hazards: CattleHazards, skipStart = 0,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  if (dist < 1e-6) return hazards.clearAt(x1, z1, CATTLE.cowRadius);
  const steps = Math.max(1, Math.ceil(dist / 0.6));
  for (let i = 0; i <= steps; i++) {
    const d = (dist * i) / steps;
    if (d < skipStart) continue;
    const t = i / steps;
    if (!hazards.clearAt(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, CATTLE.cowRadius)) return false;
  }
  return true;
}

/** True when any cow is already boarding or standing on the trailer deck. */
export function trailerHasCow(slots: readonly CattleSlot[], except?: CattleSlot): boolean {
  return slots.some(s => s !== except && (s.state === 'boarding' || s.state === 'onTrailer'));
}

/** Current contextual prompt offer (one key or one tap; null when nothing is offered). */
export function evaluateOffer(slots: readonly CattleSlot[], v: CattleVehicleSample, touch: boolean): CattleOffer | null {
  if (v.fleetBusy) return null;
  const keyPrefix = touch ? '' : 'X · ';
  // Active carry or follow takes priority so the player can always set the animal down (never in multiplayer).
  if (!v.multiplayer) {
    const active = slots.find(s => s.state === 'onTrailer' || s.state === 'onRoof' || s.state === 'following');
    if (active) {
      const maxSpeed = active.state === 'onTrailer' ? CATTLE.trailerBoardSpeed : CATTLE.dropMaxSpeed;
      if (Math.abs(v.speed) > maxSpeed) return null;
      if (active.state === 'onTrailer') return { kind: 'drop', slot: active, label: `${keyPrefix}Let cow down` };
      if (active.state === 'onRoof') return { kind: 'drop', slot: active, label: `${keyPrefix}Let bull down` };
      return { kind: 'drop', slot: active, label: `${keyPrefix}Leave cow here` };
    }
    if (slots.some(s => s.state === 'boarding' || s.state === 'jumpingOn' || s.state === 'alighting')) return null;
  }
  if (Math.abs(v.speed) > CATTLE.offerMaxSpeed) return null;

  let nearest: CattleSlot | null = null;
  let bestDist = Infinity;
  for (const s of slots) {
    if (s.state !== 'idle' && s.state !== 'returning') continue;
    const d = Math.hypot(s.x - v.x, s.z - v.z);
    if (d <= offerRangeFor(s.kind) && d < bestDist) { bestDist = d; nearest = s; }
  }
  if (!nearest) return null;
  if (v.multiplayer) {
    return { kind: 'blocked', slot: nearest, reason: 'multiplayer', label: 'Treats off in multiplayer' };
  }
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

/** Try to find a clear ground point (and clear path to it) for setting an animal down beside the vehicle or behind the trailer. */
export function findDropSpot(
  v: CattleVehicleSample,
  carrier: CattleCarrier,
  hazards: CattleHazards,
): { x: number; y: number; z: number } | null {
  const candidates: Array<{ x: number; z: number }> = [];
  const foot = carrier === 'trailer' && v.trailerAttached ? trailerRearPoint(v) : null;
  if (foot) {
    if (!hazards.clearAt(foot.x, foot.z, CATTLE.cowRadius)) return null;
    const sin = Math.sin(v.trailerHeading), cos = Math.cos(v.trailerHeading);
    for (const [side, back] of [[0, 4.9], [1.4, 4.9], [-1.4, 4.9], [2.4, 3.6], [-2.4, 3.6]] as const) {
      candidates.push({
        x: v.trailerX + cos * side - sin * back,
        z: v.trailerZ + sin * side + cos * back,
      });
    }
  } else {
    const sin = Math.sin(v.heading), cos = Math.cos(v.heading);
    const sideOff = v.rideKind === 'truck' ? 3.0 : 2.6;
    for (const [side, back] of [[sideOff, 0], [-sideOff, 0], [sideOff, 2.2], [-sideOff, 2.2], [0, 6.4]] as const) {
      candidates.push({
        x: v.x + cos * side - sin * back,
        z: v.z + sin * side + cos * back,
      });
    }
  }
  for (const c of candidates) {
    if (!hazards.clearAt(c.x, c.z, CATTLE.cowRadius)) continue;
    if (!clearOfVehicle(c.x, c.z, v)) continue;
    if (foot && !segmentClear(foot.x, foot.z, c.x, c.z, hazards)) continue;
    if (!foot && !segmentClear(v.x, v.z, c.x, c.z, hazards, 1.5)) continue;
    const y = hazards.groundAt(c.x, c.z);
    if (y !== null && Number.isFinite(y)) return { x: c.x, y, z: c.z };
  }
  return null;
}

/** Try stepping toward `(tx, tz)` without entering houses, water, guardrails or the player vehicle. */
export function findClearStep(
  x: number, z: number, tx: number, tz: number, step: number, hazards: CattleHazards,
  avoidVehicle?: CattleVehicleSample,
): { x: number; z: number; heading: number } | null {
  if (step <= 1e-6) return null;
  const base = Math.atan2(tx - x, -(tz - z));
  for (const offset of [0, 0.52, -0.52, 1.05, -1.05, 1.57, -1.57, 2.09, -2.09]) {
    const heading = base + offset;
    const nx = x + Math.sin(heading) * step;
    const nz = z - Math.cos(heading) * step;
    if (!hazards.clearAt(nx, nz, CATTLE.cowRadius)) continue;
    if (avoidVehicle && !clearOfVehicle(nx, nz, avoidVehicle)) continue;
    return { x: nx, z: nz, heading };
  }
  return null;
}

/** Waypoint that guides a cow around the side of a vehicle when she starts ahead of its nose. */
function followWaypoint(s: CattleSlot, v: CattleVehicleSample): { x: number; z: number } {
  const target = followTargetPoint(v);
  const fx = Math.sin(v.heading), fz = -Math.cos(v.heading);
  const rx = Math.cos(v.heading), rz = Math.sin(v.heading);
  const dx = s.x - v.x, dz = s.z - v.z;
  const fwd = dx * fx + dz * fz, side = dx * rx + dz * rz;
  const clearanceSide = v.rideKind === 'truck' ? 3.2 : 3.0;
  // Ahead of or beside the vehicle body: steer wide around the nearer side before heading behind it.
  if (fwd > -2.5 && Math.abs(side) < clearanceSide) {
    const dir = side >= 0 ? 1 : -1;
    return {
      x: v.x + rx * dir * (clearanceSide + 0.6) - fx * 3.5,
      z: v.z + rz * dir * (clearanceSide + 0.6) - fz * 3.5,
    };
  }
  return target;
}

function settleDrop(
  slots: readonly CattleSlot[],
  slot: CattleSlot,
  carrier: CattleCarrier,
  shiftKey: string,
  time: number,
  placeAt: (x: number, z: number) => string,
): { event: ScoreEvent | null; notice: CattleNotice | null } {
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
  if (cattleScoreCooldownLeft(slots, shiftKey, time) > 0) {
    return {
      event: null,
      notice: {
        text: 'Too soon after the last drop-off. Give the tally a few seconds.',
        tone: 'info',
      },
    };
  }
  const rounded = Math.round(dist * 10) / 10;
  const facts: CattleFacts = { distance: rounded, animal: slot.kind, carrier, slot: slot.wireSlot };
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
  if (place !== 'route') {
    return {
      event,
      notice: { text: 'Quiet ground here. No points on church or cemetery land.', tone: 'info' },
    };
  }
  slot.scoredAt = time;
  // On ordinary ground, CattleFeedback hears the emitted ScoreEvent directly so Get Fired multipliers stay exact.
  return { event, notice: null };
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
  if (v.fleetBusy) return { handled: false, event: null, notice: null };
  if (v.multiplayer) {
    const blocked = evaluateOffer(slots, v, false);
    if (blocked?.kind === 'blocked' && blocked.reason === 'multiplayer') {
      return { handled: true, event: null, notice: { text: 'Cattle treats are off in multiplayer.', tone: 'warn' } };
    }
    return { handled: false, event: null, notice: null };
  }
  const active = slots.find(s => s.state === 'onTrailer' || s.state === 'onRoof' || s.state === 'following');
  if (active) {
    const maxSpeed = active.state === 'onTrailer' ? CATTLE.trailerBoardSpeed : CATTLE.dropMaxSpeed;
    if (Math.abs(v.speed) > maxSpeed) {
      return {
        handled: true,
        event: null,
        notice: {
          text: active.state === 'onTrailer'
            ? 'Come to a full stop before lowering the ramps.'
            : 'Slow down first to set the animal down.',
          tone: 'warn',
        },
      };
    }
    if (active.state === 'following') {
      if (wouldScoreDrop(active, shiftKey, active.x, active.z) && cattleScoreCooldownLeft(slots, shiftKey, time) > 0) {
        return {
          handled: true,
          event: null,
          notice: { text: 'Give the tally a moment before setting another down.', tone: 'info' },
        };
      }
      const settled = settleDrop(slots, active, 'walk', shiftKey, time, placeAt);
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
    const settleDelay = carrier === 'roof' ? CATTLE.bullJumpDuration : CATTLE.alightDuration;
    if (wouldScoreDrop(active, shiftKey, spot.x, spot.z) && cattleScoreCooldownLeft(slots, shiftKey, time + settleDelay) > 0) {
      return {
        handled: true,
        event: null,
        notice: {
          text: carrier === 'roof'
            ? 'Give the tally a moment before letting him down.'
            : 'Give the tally a moment before lowering the ramps.',
          tone: 'info',
        },
      };
    }
    active.state = 'alighting';
    active.boardProgress = 0;
    active.alightCarrier = carrier;
    active.fromX = active.x; active.fromY = active.y; active.fromZ = active.z;
    if (carrier === 'trailer' && v.trailerAttached) {
      const foot = trailerRearPoint(v);
      active.footX = foot.x; active.footZ = foot.z;
    } else {
      active.footX = active.x; active.footZ = active.z;
    }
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
    slot.followTimer = 0;
    slot.fromX = slot.x; slot.fromY = slot.y; slot.fromZ = slot.z;
    const dist = Math.hypot(v.x - slot.x, v.z - slot.z);
    const rail = hazards.railCrossing?.(slot.x, slot.z, v.x, v.z) ?? null;
    if (rail && dist > CATTLE.bullDirectJumpRange) {
      slot.jumpPhase = 'hopRail';
      slot.railLandX = rail.landX; slot.railLandY = rail.landY; slot.railLandZ = rail.landZ;
      const ht = clamp(rail.hopT ?? 0.33, 0.10, 0.90);
      const baseY = slot.fromY + (rail.landY - slot.fromY) * ht;
      const needed = (rail.topY + CATTLE.bullRailClearance - baseY) / Math.max(0.20, Math.sin(ht * Math.PI));
      slot.jumpLift = clamp(Math.max(1.0, needed), 1.0, 4.5);
    } else if (rail) {
      slot.jumpPhase = 'toRoof';
      const roof = cattleRoof(v.rideKind);
      const roofY = v.y + roof.y;
      const crossT = clamp(rail.crossT, 0.12, 0.88);
      const baseY = slot.fromY + (roofY - slot.fromY) * crossT;
      const needed = (rail.topY + CATTLE.bullRailClearance - baseY) / Math.max(0.20, Math.sin(crossT * Math.PI));
      slot.jumpLift = clamp(Math.max(0.7, needed), 0.7, 4.5);
    } else if (dist > CATTLE.bullDirectJumpRange) {
      slot.jumpPhase = 'approach';
      slot.jumpLift = 0.7;
    } else {
      slot.jumpPhase = 'toRoof';
      slot.jumpLift = 0.7;
    }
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
        ? 'Trailer full — unload the side-by-side and bike to haul her.'
        : v.trailerAttached
          ? 'She took the treat. Pull slow and she will walk up the ramp.'
          : 'She took the treat. Drive slow and she will follow.',
      tone: v.trailerAttached && v.trailerFull ? 'warn' : 'info',
    },
  };
}

function emergencyDismount(
  s: CattleSlot,
  v: CattleVehicleSample,
  carrier: CattleCarrier,
  hazards: CattleHazards,
  notices: CattleNotice[],
  clearText: string,
): void {
  const spot = findDropSpot(v, carrier, hazards);
  if (spot) {
    s.x = spot.x; s.y = spot.y; s.z = spot.z;
    s.state = 'returning'; s.restTimer = 2; s.boardProgress = 0; s.jumpPhase = 'toRoof'; s.moving = false;
    notices.push({ text: clearText, tone: 'info' });
  } else {
    sendStraightHome(s, hazards);
    notices.push({ text: 'No dry bank nearby — headed straight home unhurt.', tone: 'info' });
  }
}

/** Advance all cattle rustling state by `dt` seconds. Pure math, frame-rate independent. */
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
  const trailerRoll = Math.abs(v.trailerRoll ?? 0);

  for (const s of slots) {
    s.moving = false;
    const distToCar = Math.hypot(s.x - v.x, s.z - v.z);
    const distToTrailer = v.trailerAttached ? Math.hypot(s.x - v.trailerX, s.z - v.trailerZ) : Infinity;
    const nearestBody = Math.min(distToCar, distToTrailer);

    // Hit or fast pass while on the ground (including the ground exit stage of unloading) taints the animal: never scores.
    if (!isCattleAboard(s.state) || isAlightingOnGround(s)) {
      if ((nearestBody < CATTLE.hitRange || (isAlightingOnGround(s) && !clearOfVehicle(s.x, s.z, v))) && absSpeed > 0.4) {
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
      // Check trailer boarding when a cow walks close to the hitched trailer's rear ramps on a clear approach.
      if (s.kind === 'cow' && v.trailerAttached && !v.fleetBusy) {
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
          } else if (hazards.clearAt(foot.x, foot.z, CATTLE.cowRadius) && segmentClear(s.x, s.z, foot.x, foot.z, hazards)) {
            s.state = 'boarding';
            s.boardProgress = 0;
            s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z;
            s.footX = foot.x; s.footZ = foot.z;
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
        const waypoint = followWaypoint(s, v);
        const distWay = Math.hypot(waypoint.x - s.x, waypoint.z - s.z);
        const step = Math.min(Math.max(0, distWay - 0.1), CATTLE.cowWalkSpeed * dt);
        const next = findClearStep(s.x, s.z, waypoint.x, waypoint.z, step, hazards, v);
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
      const unstable = !v.trailerAttached || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll || trailerRoll > CATTLE.maxRoll;
      if (unstable) {
        rampFraction = 0;
        emergencyDismount(s, v, 'walk', hazards, notices, 'Cow stepped off the trailer safely.');
        continue;
      }
      const foot = trailerRearPoint(v);
      const drifted = Math.hypot(foot.x - s.footX, foot.z - s.footZ) > CATTLE.trailerDriftTol;
      const busyOrMoving = v.fleetBusy || v.trailerFull || absSpeed > CATTLE.trailerBoardSpeed || drifted;
      if (busyOrMoving) {
        if (!v.fleetBusy && !v.trailerFull && s.boardProgress >= CATTLE_BOARD_PHASES.rampUpEnd) {
          // Already up on the deck: keep her safely aboard instead of dropping her through the deck.
          s.state = 'onTrailer'; s.boardProgress = 1; s.moving = false; rampFraction = 0;
          syncTrailerLocalToWorld(s, v, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ);
          notices.push({ text: 'Cow made it onto the trailer. Drive smooth.', tone: 'info' });
          continue;
        }
        const wasOnGround = s.boardProgress < CATTLE_BOARD_PHASES.approachEnd;
        s.boardProgress = 0; s.moving = false; rampFraction = 0;
        const nextState: CattleState = (v.fleetBusy || v.trailerFull) ? 'returning' : 'following';
        if (wasOnGround && hazards.clearAt(s.x, s.z, CATTLE.cowRadius) && clearOfVehicle(s.x, s.z, v)) {
          s.state = nextState;
        } else {
          const exitSpot = findDropSpot(v, 'trailer', hazards);
          if (exitSpot) {
            s.x = exitSpot.x; s.y = exitSpot.y; s.z = exitSpot.z;
            s.state = nextState;
          } else {
            sendStraightHome(s, hazards);
          }
        }
        if (absSpeed > CATTLE.trailerBoardSpeed || drifted) {
          notices.push({ text: 'Keep stopped so she can walk up the ramp.', tone: 'warn' });
        }
        continue;
      }
      s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.boardDuration);
      const { rampDownEnd, approachEnd, deckEnd } = CATTLE_BOARD_PHASES;
      s.moving = s.boardProgress >= rampDownEnd && s.boardProgress <= deckEnd;
      rampFraction = s.boardProgress < rampDownEnd
        ? s.boardProgress / rampDownEnd
        : s.boardProgress < deckEnd ? 1 : (1 - s.boardProgress) / (1 - deckEnd);
      if (s.boardProgress < rampDownEnd) {
        s.x = s.fromX; s.y = s.fromY; s.z = s.fromZ;
      } else if (s.boardProgress < approachEnd) {
        const u = (s.boardProgress - rampDownEnd) / (approachEnd - rampDownEnd);
        s.x = s.fromX + (s.footX - s.fromX) * u;
        s.z = s.fromZ + (s.footZ - s.fromZ) * u;
        const g = hazards.groundAt(s.x, s.z); if (g !== null) s.y = g;
        if (Math.hypot(s.footX - s.fromX, s.footZ - s.fromZ) > 0.05) {
          s.heading = Math.atan2(s.footX - s.fromX, -(s.footZ - s.fromZ));
        }
      } else {
        const pose = trailerBoardRampPose(s.boardProgress);
        syncTrailerLocalToWorld(s, v, pose.ly, pose.lz);
      }
      if (s.boardProgress >= 1) {
        s.state = 'onTrailer';
        s.boardProgress = 1;
        s.moving = false;
        rampFraction = 0;
        syncTrailerLocalToWorld(s, v, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ);
        notices.push({ text: 'Cow aboard the trailer. Drive anywhere and tap X to set her down.', tone: 'info' });
      }
      continue;
    }

    if (s.state === 'onTrailer') {
      if (!v.trailerAttached || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll || trailerRoll > CATTLE.maxRoll) {
        emergencyDismount(s, v, 'walk', hazards, notices, 'Cow stepped off the trailer safely.');
        continue;
      }
      // Track trailer deck world coordinates (cattle-rustling.ts syncs full 3D pitch/roll from trailer matrix).
      syncTrailerLocalToWorld(s, v, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ);
      continue;
    }

    if (s.state === 'jumpingOn') {
      if (!canCarryBullOnRoof(v.rideKind) || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll) {
        emergencyDismount(s, v, 'roof', hazards, notices, 'Highland bull stayed on the bank.');
        continue;
      }
      if (s.jumpPhase === 'hopRail') {
        s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.bullRailHopDuration);
        const t = s.boardProgress;
        s.x = s.fromX + (s.railLandX - s.fromX) * t;
        s.z = s.fromZ + (s.railLandZ - s.fromZ) * t;
        s.y = s.fromY + (s.railLandY - s.fromY) * t + Math.sin(t * Math.PI) * s.jumpLift;
        if (Math.hypot(s.railLandX - s.fromX, s.railLandZ - s.fromZ) > 0.05) {
          s.heading = Math.atan2(s.railLandX - s.fromX, -(s.railLandZ - s.fromZ));
        }
        if (s.boardProgress >= 1) {
          s.x = s.railLandX; s.y = s.railLandY; s.z = s.railLandZ;
          const rem = Math.hypot(v.x - s.x, v.z - s.z);
          s.boardProgress = 0;
          s.followTimer = 0;
          if (rem <= CATTLE.bullJumpRange) {
            s.jumpPhase = 'toRoof';
            s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z;
            s.jumpLift = 0.7;
          } else {
            s.jumpPhase = 'approach';
          }
        }
        continue;
      }
      if (s.jumpPhase === 'approach') {
        s.followTimer += dt;
        if (absSpeed > CATTLE.maxFollowSpeed || distToCar > CATTLE.bullOfferRange + 10 || s.followTimer > 12) {
          s.state = 'returning'; s.restTimer = 0; s.followTimer = 0; s.boardProgress = 0; s.moving = false;
          notices.push({ text: 'Too fast — the Highland bull headed back to the bank.', tone: 'info' });
          continue;
        }
        if (distToCar <= CATTLE.bullJumpRange) {
          s.jumpPhase = 'toRoof'; s.boardProgress = 0; s.followTimer = 0;
          s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z; s.jumpLift = 0.7;
          continue;
        }
        const step = Math.min(Math.max(0, distToCar - CATTLE.bullJumpRange * 0.75), CATTLE.bullApproachSpeed * dt);
        const next = findClearStep(s.x, s.z, v.x, v.z, step, hazards);
        if (next) {
          s.x = next.x; s.z = next.z; s.heading = next.heading; s.moving = true;
          const g = hazards.groundAt(s.x, s.z); if (g !== null) s.y = g;
          if (Math.hypot(v.x - s.x, v.z - s.z) <= CATTLE.bullJumpRange) {
            s.jumpPhase = 'toRoof'; s.boardProgress = 0; s.followTimer = 0; s.moving = false;
            s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z; s.jumpLift = 0.7;
          }
        } else if (distToCar <= CATTLE.bullDirectJumpRange) {
          s.jumpPhase = 'toRoof'; s.boardProgress = 0; s.followTimer = 0;
          s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z; s.jumpLift = 0.7;
        }
        continue;
      }
      s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.bullJumpDuration);
      const roof = cattleRoof(v.rideKind);
      const targetX = v.x - Math.sin(v.heading) * roof.z;
      const targetZ = v.z + Math.cos(v.heading) * roof.z;
      const targetY = v.y + roof.y;
      const t = s.boardProgress;
      s.x = s.fromX + (targetX - s.fromX) * t;
      s.z = s.fromZ + (targetZ - s.fromZ) * t;
      s.y = s.fromY + (targetY - s.fromY) * t + Math.sin(t * Math.PI) * s.jumpLift;
      s.heading = v.heading;
      if (s.boardProgress >= 1) s.state = 'onRoof';
      continue;
    }

    if (s.state === 'onRoof') {
      if (!canCarryBullOnRoof(v.rideKind) || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll) {
        emergencyDismount(s, v, 'roof', hazards, notices, 'He had enough of that and hopped down unhurt.');
        continue;
      }
      const roof = cattleRoof(v.rideKind);
      s.x = v.x - Math.sin(v.heading) * roof.z;
      s.z = v.z + Math.cos(v.heading) * roof.z;
      s.y = v.y + roof.y;
      s.heading = v.heading;
      continue;
    }

    if (s.state === 'alighting') {
      if (s.alightCarrier === 'trailer') {
        const { rampDownEnd, rampDownWalkEnd, groundEnd } = CATTLE_ALIGHT_PHASES;
        const onTrailerStill = s.boardProgress < rampDownWalkEnd;
        const unstable = !v.trailerAttached || v.sunk || Math.abs(v.roll) > CATTLE.maxRoll || trailerRoll > CATTLE.maxRoll;
        const foot = v.trailerAttached ? trailerRearPoint(v) : null;
        const drifted = !foot || Math.hypot(foot.x - s.footX, foot.z - s.footZ) > CATTLE.trailerDriftTol;
        if (onTrailerStill) {
          if (unstable) {
            rampFraction = 0;
            emergencyDismount(s, v, 'walk', hazards, notices, 'Cow stepped off safely.');
            continue;
          }
          if (absSpeed > CATTLE.trailerBoardSpeed || drifted) {
            // Driver moved before the cow reached the ground: stay safely aboard and fold the ramps.
            s.state = 'onTrailer'; s.boardProgress = 0; s.moving = false; rampFraction = 0;
            syncTrailerLocalToWorld(s, v, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ);
            notices.push({ text: 'Keep stopped while the cow walks down the ramp.', tone: 'warn' });
            continue;
          }
        }
        s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.alightDuration);
        if (s.boardProgress < rampDownWalkEnd) {
          s.moving = s.boardProgress >= rampDownEnd;
          rampFraction = s.boardProgress < rampDownEnd ? s.boardProgress / rampDownEnd : 1;
          const pose = trailerAlightRampPose(s.boardProgress);
          syncTrailerLocalToWorld(s, v, pose.ly, pose.lz, Math.PI);
        } else {
          // Cow is on the ground and detached from the trailer: interpolate strictly from the frozen ramp foot.
          s.moving = s.boardProgress <= groundEnd;
          const trailerMoved = unstable || absSpeed > CATTLE.trailerBoardSpeed || drifted;
          rampFraction = trailerMoved
            ? 0
            : s.boardProgress < groundEnd ? 1 : (1 - s.boardProgress) / (1 - groundEnd);
          const u = clamp((s.boardProgress - rampDownWalkEnd) / (groundEnd - rampDownWalkEnd), 0, 1);
          const nx = s.footX + (s.toX - s.footX) * u;
          const nz = s.footZ + (s.toZ - s.footZ) * u;
          if (!hazards.clearAt(nx, nz, CATTLE.cowRadius) || !clearOfVehicle(nx, nz, v)) {
            // Moving trailer or obstacle encroached on the ground exit path: taint on vehicle bump and settle safely without dragging.
            if (!clearOfVehicle(nx, nz, v) && absSpeed > 0.4) taintCattle(s, 'hit');
            rampFraction = 0; s.moving = false;
            if (hazards.clearAt(s.x, s.z, CATTLE.cowRadius) && clearOfVehicle(s.x, s.z, v)) {
              const settled = settleDrop(slots, s, s.alightCarrier, shiftKey, time, placeAt);
              if (settled.event) events.push(settled.event);
              if (settled.notice) notices.push(settled.notice);
            } else {
              const safe = findDropSpot(v, 'walk', hazards);
              if (safe) {
                s.x = safe.x; s.y = safe.y; s.z = safe.z;
                const settled = settleDrop(slots, s, s.alightCarrier, shiftKey, time, placeAt);
                if (settled.event) events.push(settled.event);
                if (settled.notice) notices.push(settled.notice);
              } else {
                sendStraightHome(s, hazards);
                notices.push({ text: 'No clear bank beside the trailer — headed straight home unhurt.', tone: 'info' });
              }
            }
            continue;
          }
          s.x = nx; s.z = nz;
          const g = hazards.groundAt(nx, nz); s.y = g ?? s.toY;
          if (Math.hypot(s.toX - s.footX, s.toZ - s.footZ) > 0.05) {
            s.heading = Math.atan2(s.toX - s.footX, -(s.toZ - s.footZ));
          }
        }
        if (s.boardProgress >= 1) {
          s.x = s.toX; s.y = s.toY; s.z = s.toZ; s.moving = false;
          rampFraction = 0;
          const settled = settleDrop(slots, s, s.alightCarrier, shiftKey, time, placeAt);
          if (settled.event) events.push(settled.event);
          if (settled.notice) notices.push(settled.notice);
        }
        continue;
      }

      if (v.sunk || Math.abs(v.roll) > CATTLE.maxRoll) {
        emergencyDismount(s, v, 'roof', hazards, notices, 'He hopped down unhurt.');
        continue;
      }
      if (absSpeed > CATTLE.dropMaxSpeed && s.boardProgress < 0.35) {
        s.state = 'onRoof'; s.boardProgress = 0;
        notices.push({ text: 'Stop to let the bull hop down.', tone: 'warn' });
        continue;
      }
      s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.bullJumpDuration);
      const moveT = s.boardProgress;
      s.x = s.fromX + (s.toX - s.fromX) * moveT;
      s.z = s.fromZ + (s.toZ - s.fromZ) * moveT;
      s.y = s.fromY + (s.toY - s.fromY) * moveT + Math.sin(moveT * Math.PI) * 0.55;
      if (s.boardProgress >= 1) {
        s.x = s.toX; s.y = s.toY; s.z = s.toZ; s.moving = false;
        const settled = settleDrop(slots, s, s.alightCarrier, shiftKey, time, placeAt);
        if (settled.event) events.push(settled.event);
        if (settled.notice) notices.push(settled.notice);
      }
      continue;
    }

    if (s.state === 'returning') {
      if (s.jumpPhase === 'hopReturn') {
        s.boardProgress = Math.min(1, s.boardProgress + dt / CATTLE.bullRailHopDuration);
        const t = s.boardProgress;
        s.x = s.fromX + (s.railLandX - s.fromX) * t;
        s.z = s.fromZ + (s.railLandZ - s.fromZ) * t;
        s.y = s.fromY + (s.railLandY - s.fromY) * t + Math.sin(t * Math.PI) * s.jumpLift;
        s.moving = true;
        if (s.boardProgress >= 1) {
          s.x = s.railLandX; s.y = s.railLandY; s.z = s.railLandZ;
          s.jumpPhase = 'toRoof'; s.boardProgress = 0; s.moving = false;
          if (Math.hypot(s.homeX - s.x, s.homeZ - s.z) <= 0.6) {
            sendStraightHome(s, hazards);
          }
        }
        continue;
      }
      const distHome = Math.hypot(s.homeX - s.x, s.homeZ - s.z);
      const carToHome = Math.hypot(s.homeX - v.x, s.homeZ - v.z);
      if (distToCar > CATTLE.leaveAreaDistance && carToHome > CATTLE.leaveAreaDistance) {
        sendStraightHome(s, hazards);
        continue;
      }
      if (s.restTimer > 0) {
        s.restTimer = Math.max(0, s.restTimer - dt);
        continue;
      }
      if (distHome <= 0.5) {
        sendStraightHome(s, hazards);
        continue;
      }
      const startReturnRailHop = (rail: CattleRailCrossing): void => {
        const homeY = hazards.groundAt(s.homeX, s.homeZ) ?? s.y;
        const crossT = clamp(rail.crossT, 0.15, 0.85);
        const baseY = s.y + (homeY - s.y) * crossT;
        const needed = (rail.topY + CATTLE.bullRailClearance - baseY) / Math.max(0.20, Math.sin(crossT * Math.PI));
        s.jumpPhase = 'hopReturn';
        s.boardProgress = 0;
        s.fromX = s.x; s.fromY = s.y; s.fromZ = s.z;
        s.railLandX = s.homeX; s.railLandY = homeY; s.railLandZ = s.homeZ;
        s.jumpLift = clamp(Math.max(1.0, needed), 1.0, 4.5);
        s.heading = Math.atan2(s.homeX - s.x, -(s.homeZ - s.z));
        s.moving = true;
      };
      if (s.kind === 'bull' && distHome <= 6.5) {
        const rail = hazards.railCrossing?.(s.x, s.z, s.homeX, s.homeZ) ?? null;
        if (rail) {
          startReturnRailHop(rail);
          continue;
        }
      }
      const step = Math.min(distHome, CATTLE.returnWalkSpeed * dt);
      let next = findClearStep(s.x, s.z, s.homeX, s.homeZ, step, hazards, v);
      if (next && distHome - Math.hypot(s.homeX - next.x, s.homeZ - next.z) < step * 0.15) {
        next = null;
      }
      if (!next && s.kind === 'bull' && distHome <= 14) {
        const rail = hazards.railCrossing?.(s.x, s.z, s.homeX, s.homeZ) ?? null;
        if (rail) {
          startReturnRailHop(rail);
          continue;
        }
        next = findClearStep(s.x, s.z, s.homeX, s.homeZ, step, hazards);
      }
      if (next) {
        s.x = next.x; s.z = next.z; s.heading = next.heading; s.moving = true;
        const g = hazards.groundAt(s.x, s.z); if (g !== null) s.y = g;
      } else {
        s.moving = false;
      }
    }
  }

  return { events, notices, rampFraction, trailerFull };
}
