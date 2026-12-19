// Pure rules for stunt scoring: airtime, jump length, clean landings and near misses. No DOM, no three.js.
// Game code feeds each 120 Hz driving sample into StuntTracker and forwards emitted events into ScoreStream.
// score-rules.ts turns those facts into Get Fired points; stunt-feedback.ts shows a short on-screen line.

import { hardLanding } from './ground-motion';
import type { ScoreEvent } from './score-events';

/** A finished jump, as the score stream hears it. */
export interface JumpFacts {
  /** Seconds spent off the ground. */
  readonly seconds: number;
  /** Horizontal ground distance from takeoff to touchdown, in metres. */
  readonly length: number;
  /** Peak height above the ground under the vehicle during the flight, in metres. */
  readonly peak: number;
  /** Horizontal speed at takeoff, m/s. */
  readonly speed: number;
  /** True when all wheels touched down with small roll and pitch and no crash. */
  readonly clean: boolean;
  /** True when every wheel had ground within WHEEL_GAP of the body plane on landing. */
  readonly wheelsDown: boolean;
  /** Peak absolute landing roll relative to the ground slope, in degrees. */
  readonly roll: number;
  /** Peak absolute landing pitch relative to the ground slope, in degrees. */
  readonly pitch: number;
  /** Where the jump left the ground and touched down (world x, z). */
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** A finished near miss past traffic or a parked car without contact. */
export interface NearMissFacts {
  /** Smallest edge-to-edge gap between the vehicles, in metres. */
  readonly clearance: number;
  /** Player horizontal speed during the pass, m/s. */
  readonly speed: number;
  /** Peak relative closing speed during the pass, m/s. */
  readonly closing: number;
  /** What was passed: moving road traffic or a parked vehicle. */
  readonly target: 'traffic' | 'parked';
  /** Where the close pass happened (world x, z). */
  readonly x: number;
  readonly z: number;
}

/** Vehicle circle envelope (matches VehicleSpec.envelope). */
export interface EnvelopeLike {
  readonly radius: number;
  readonly circles: readonly number[];
  readonly circleSides?: readonly number[];
}

/** One traffic or parked vehicle that may be passed closely. */
export interface NearTarget {
  readonly id: string;
  readonly kind: 'traffic' | 'parked';
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly heading: number;
  readonly half: number;
  readonly halfWidth: number;
  readonly speed: number;
}

/** One 120 Hz observation of the driven ride. */
export interface StuntRideSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  readonly heading: number;
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly airborne: boolean;
  /** Ground height directly under (x, z), or y when unavailable. */
  readonly groundY: number;
  /** True when all wheels have ground within WHEEL_GAP of the body plane. */
  readonly wheelsDown: boolean;
  /** Local landing surface pitch and roll in radians (nose up positive, right side up positive). */
  readonly slopePitch: number;
  readonly slopeRoll: number;
  /** True when in water or off loaded land. */
  readonly sunk: boolean;
  /** True when clamped against the map edge wall. */
  readonly atEdge: boolean;
  /** True when the ride is in a crash state (e.g. dirt-bike crash tumble). */
  readonly crashed: boolean;
  /** True when the car is tipping or lying on its side or roof (rollover-rules.ts). */
  readonly rolled?: boolean;
  /** Increments on any teleport, restart, respawn or vehicle switch. */
  readonly placement: number;
  /** True when the player is actively driving (not title card, demo, fly view, indoors or horse). */
  readonly eligible: boolean;
  /** 'route' or a protected place ('church', 'cemetery', 'busStop'). */
  readonly place: string;
  /** 'animal' or 'person' when one is close enough to forbid scoring, else undefined. */
  readonly subject?: string;
}

// ---- Jump thresholds (stop washboard bumps and kerb drops from farming) ----
/** Least airtime for a jump to count (seconds). Washboard hops stay well below this. */
export const JUMP_MIN_SECONDS = 0.45;
/** Least horizontal travel from takeoff to landing (metres). */
export const JUMP_MIN_LENGTH = 6.0;
/** Least peak clearance above the ground under the car (metres). */
export const JUMP_MIN_PEAK = 0.30;
/** Live AIR readout waits until the jump is clearly off the ground, so bumps never flicker the HUD. */
export const JUMP_SHOW_SECONDS = 0.25;
export const JUMP_SHOW_PEAK = 0.20;
/** Grounded settle window after touchdown to confirm no immediate crash or tip-over (seconds). */
export const LAND_SETTLE = 0.30;
/** Max vertical gap between a wheel's body-plane height and the ground under it for all-wheels-down (metres). */
export const WHEEL_GAP = 0.35;
/** Max landing pitch and roll for a clean landing (radians): relative to ground slope and absolute caps. */
export const CLEAN_MAX_PITCH = 0.30;
export const CLEAN_MAX_ABS_PITCH = 0.42;
export const CLEAN_MAX_ROLL = 0.26;
export const CLEAN_MAX_ABS_ROLL = 0.35;
/** Max sideways velocity at touchdown for a clean landing (m/s). */
export const CLEAN_MAX_SIDEWAYS = 4.5;
/** Downward touchdown speed that counts as a heavy crash landing (m/s). */
export const CRASH_LAND_VY = 14.0;

// ---- Near-miss thresholds (stop polite-lane passing and parking-lot farming) ----
/** Least player speed to earn a near miss (m/s, about 40 km/h). A parked player never earns one. */
export const NEAR_MISS_MIN_SPEED = 11.0;
/** Least player speed when clearing the target: braking to a stop beside a car is not a pass. */
export const NEAR_MISS_EXIT_SPEED = 6.0;
/** Least relative speed between player and target during a close pass (m/s). Cruising alongside traffic never counts. */
export const NEAR_MISS_MIN_RELATIVE = 6.0;
/** Least relative travel from entering the close zone to clearing the target (metres). Pulling sideways never counts. */
export const NEAR_MISS_MIN_TRAVEL = 4.0;
/** Widest edge-to-edge gap that counts as a near miss (metres). Polite opposite-lane passes are ~1.5 m. */
export const NEAR_MISS_MAX_GAP = 1.15;
/** Gaps at or below this count as contact, never a near miss (metres). */
export const NEAR_MISS_CONTACT_GAP = 0.02;
/** Edge-to-edge gap the player must clear to before the near miss scores (catches late impacts). */
export const NEAR_MISS_CLEAR_GAP = 2.2;
/** Max height above ground to count a horizontal near miss (metres). */
export const NEAR_MISS_MAX_AIR = 2.5;
/** Max vertical separation between player and target to count a near miss (metres; stops overpass passes). */
export const NEAR_MISS_MAX_VERTICAL = 2.5;
/** Same target cannot score again for this many play seconds. */
export const NEAR_MISS_TARGET_COOLDOWN = 12.0;
/** Any two near misses must be at least this many play seconds apart (stops lot-row spam). */
export const NEAR_MISS_GLOBAL_COOLDOWN = 1.5;
/** Seconds after any solid impact during which no new near-miss pass can begin. */
export const NEAR_MISS_IMPACT_LOCK = 0.25;

const RAD_TO_DEG = 180 / Math.PI;
const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Exact horizontal edge-to-edge gap between a vehicle circle envelope and an oriented solid rectangle (metres).
 * Returns <= 0 on overlap. Matches the circle-vs-OBB geometry of parked.ts pushOut.
 */
export function envelopeGap(
  px: number, pz: number, pHeading: number,
  envelope: EnvelopeLike,
  target: Pick<NearTarget, 'x' | 'z' | 'heading' | 'half' | 'halfWidth'>,
): number {
  const sinH = Math.sin(pHeading), cosH = Math.cos(pHeading);
  const ax = Math.sin(target.heading), az = -Math.cos(target.heading);
  const circles = envelope.circles, sides = envelope.circleSides;
  let best = Infinity;
  for (let i = 0; i < circles.length; i++) {
    const off = circles[i], side = sides ? sides[i] : 0;
    let cx = px + sinH * off - target.x;
    let cz = pz - cosH * off - target.z;
    if (side) { cx += cosH * side; cz += sinH * side; }
    const a = cx * ax + cz * az;
    const b = cx * -az + cz * ax;
    const qa = Math.max(-target.half, Math.min(target.half, a));
    const qb = Math.max(-target.halfWidth, Math.min(target.halfWidth, b));
    const da = a - qa, db = b - qb;
    const dist = Math.hypot(da, db);
    const gap = dist > 0 ? dist - envelope.radius
      : -Math.min(target.half - Math.abs(a), target.halfWidth - Math.abs(b)) - envelope.radius;
    if (gap < best) best = gap;
  }
  return best;
}

export interface WheelContacts {
  wheelsDown: boolean;
  slopePitch: number;
  slopeRoll: number;
}

/**
 * Check whether every wheel has loaded ground within WHEEL_GAP of the vehicle's body plane,
 * and derive the local ground pitch and roll from the wheel heights.
 * `wheelGrounds` has 4 heights [fl, fr, rl, rr] for four-wheel rides or 2 heights [front, rear] for bikes.
 * Pass an optional `out` object to reuse storage on the 120 Hz path.
 */
export function evaluateWheelContacts(
  y: number, pitch: number, roll: number,
  wheelbase: number, track: number, rearTrack: number | undefined,
  wheelGrounds: readonly (number | null)[],
  out?: WheelContacts,
): WheelContacts {
  const res = out ?? { wheelsDown: false, slopePitch: 0, slopeRoll: 0 };
  const hl = wheelbase / 2;
  if (wheelGrounds.length === 2) {
    const [fg, rg] = wheelGrounds;
    if (fg === null || rg === null) { res.wheelsDown = false; res.slopePitch = 0; res.slopeRoll = 0; return res; }
    const fPlane = y + Math.sin(pitch) * hl, rPlane = y - Math.sin(pitch) * hl;
    res.wheelsDown = Math.abs(fPlane - fg) <= WHEEL_GAP && Math.abs(rPlane - rg) <= WHEEL_GAP;
    res.slopePitch = Math.atan2(fg - rg, wheelbase);
    res.slopeRoll = 0;
    return res;
  }
  if (wheelGrounds.length < 4) { res.wheelsDown = false; res.slopePitch = 0; res.slopeRoll = 0; return res; }
  const [fl, fr, rl, rr] = wheelGrounds;
  if (fl === null || fr === null || rl === null || rr === null) { res.wheelsDown = false; res.slopePitch = 0; res.slopeRoll = 0; return res; }
  const hw = track / 2, rhw = (rearTrack ?? track) / 2;
  const sinP = Math.sin(pitch), sinR = Math.sin(roll);
  res.wheelsDown =
    Math.abs(y + sinP * hl - sinR * hw - fl) <= WHEEL_GAP &&
    Math.abs(y + sinP * hl + sinR * hw - fr) <= WHEEL_GAP &&
    Math.abs(y - sinP * hl - sinR * rhw - rl) <= WHEEL_GAP &&
    Math.abs(y - sinP * hl + sinR * rhw - rr) <= WHEEL_GAP;
  const avgTrack = rearTrack === undefined ? track : (track + rearTrack) / 2;
  res.slopePitch = Math.atan2((fl + fr) / 2 - (rl + rr) / 2, wheelbase);
  res.slopeRoll = Math.atan2((fr + rr) / 2 - (fl + rl) / 2, avgTrack);
  return res;
}

export interface LandingCheck {
  readonly wheelsDown: boolean;
  readonly pitchRel: number;
  readonly absPitch: number;
  readonly rollRel: number;
  readonly absRoll: number;
  readonly sideways: number;
  readonly touchdownVy: number;
  readonly hardLanded: boolean;
  readonly impacted: boolean;
  readonly sunk: boolean;
  readonly crashed: boolean;
  readonly rolled?: boolean;
  readonly atEdge: boolean;
}

/** Pure clean-landing verdict: all wheels down, small roll and pitch, straight enough, no hard-landing damage, crash or rollover. */
export function isCleanLanding(c: LandingCheck): boolean {
  return c.wheelsDown
    && !c.hardLanded && !c.impacted && !c.sunk && !c.crashed && !c.atEdge
    && !c.rolled
    && Math.abs(c.pitchRel) <= CLEAN_MAX_PITCH
    && Math.abs(c.absPitch) <= CLEAN_MAX_ABS_PITCH
    && Math.abs(c.rollRel) <= CLEAN_MAX_ROLL
    && Math.abs(c.absRoll) <= CLEAN_MAX_ABS_ROLL
    && Math.abs(c.sideways) <= CLEAN_MAX_SIDEWAYS
    && c.touchdownVy < CRASH_LAND_VY;
}

/** Short on-screen text for live airtime, landed jumps and near misses (fits comfortably at 390 px wide). */
export const formatAirLive = (seconds: number, length: number): string =>
  `${seconds.toFixed(1)} s · ${Math.round(length)} m`;
export const formatJumpResult = (j: Pick<JumpFacts, 'seconds' | 'length' | 'clean'>): string =>
  `${j.seconds.toFixed(1)} s · ${Math.round(j.length)} m${j.clean ? ' · CLEAN' : ''}`;
export const formatNearMiss = (n: Pick<NearMissFacts, 'clearance' | 'speed'>): string =>
  `${n.clearance.toFixed(1)} m · ${Math.round(n.speed * 3.6)} km/h`;

interface ActivePass {
  id: string;
  kind: 'traffic' | 'parked';
  dirX: number;
  dirZ: number;
  entryProj: number;
  minClearance: number;
  peakSpeed: number;
  peakClosing: number;
  contacted: boolean;
  place: string;
  subject: string | undefined;
  x: number;
  z: number;
}

interface PendingLanding {
  seconds: number;
  length: number;
  peak: number;
  speed: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  wheelsDown: boolean;
  maxPitchRel: number;
  maxAbsPitch: number;
  maxRollRel: number;
  maxAbsRoll: number;
  maxSideways: number;
  touchdownVy: number;
  hardLanded: boolean;
  impacted: boolean;
  sunk: boolean;
  crashed: boolean;
  rolled: boolean;
  atEdge: boolean;
  place: string;
  subject: string | undefined;
  settle: number;
}

export interface StuntTrackerSnapshot {
  lastPlacement: number;
  lastX: number;
  lastZ: number;
  lastTime: number;
  prevVy: number;
  prevY: number;
  prevPitch: number;
  prevRoll: number;
  flying: boolean;
  airSeconds: number;
  airPeak: number;
  flightPeakY: number;
  startX: number;
  startZ: number;
  takeoffSpeed: number;
  flightPlace: string;
  flightSubject: string | undefined;
  flightImpacted: boolean;
  flightSunk: boolean;
  flightCrashed: boolean;
  flightRolled: boolean;
  flightEdge: boolean;
  landing: PendingLanding | null;
  activePasses: [string, ActivePass][];
  targetCooldown: [string, number][];
  lastGlobalNearMiss: number;
  lastImpactTime: number;
  stepImpacted: boolean;
  out: ScoreEvent[];
  outCooldownIds: (string | null)[];
  liveAir: { active: boolean; seconds: number; length: number };
}

/**
 * Pure state machine tracking jumps (airtime, length, clean landing) and near misses.
 * Feed each 120 Hz physics step to `step()`, notify solid impacts with `noteImpact()`, and drain emitted events.
 */
export class StuntTracker {
  private lastPlacement = -1;
  private lastX = NaN;
  private lastZ = NaN;
  private lastTime = 0;
  private prevVy = 0;
  private prevY = NaN;
  private prevPitch = 0;
  private prevRoll = 0;

  // Active flight state
  private flying = false;
  private airSeconds = 0;
  private airPeak = 0;
  private flightPeakY = -Infinity;
  private startX = 0;
  private startZ = 0;
  private takeoffSpeed = 0;
  private flightPlace = 'route';
  private flightSubject: string | undefined = undefined;
  private flightImpacted = false;
  private flightSunk = false;
  private flightCrashed = false;
  private flightRolled = false;
  private flightEdge = false;

  // Post-touchdown settle state
  private landing: PendingLanding | null = null;

  // Near-miss state
  private readonly activePasses = new Map<string, ActivePass>();
  private readonly seenIds = new Set<string>();
  private readonly targetCooldown = new Map<string, number>();
  private lastGlobalNearMiss = -Infinity;
  private lastImpactTime = -Infinity;
  private stepImpacted = false;

  // Emitted events waiting for the caller to forward to ScoreStream (parallel cooldown target ID for qualifying nearMisses)
  private readonly out: ScoreEvent[] = [];
  private readonly outCooldownIds: (string | null)[] = [];

  /** Live airborne readout while a jump is clearly off the ground (never flickers on bumps or protected places). */
  readonly liveAir = { active: false, seconds: 0, length: 0 };
  /** True while a qualifying touchdown is in its short post-landing settle window. */
  get isSettling(): boolean { return this.landing !== null; }
  /** True while at least one close pass is being tracked (until it clears or cancels). */
  get hasActivePasses(): boolean { return this.activePasses.size > 0; }
  /** Number of per-target cooldown entries currently held (for bounded-memory checks). */
  get cooldownCount(): number { return this.targetCooldown.size; }

  /** Capture a full rollback snapshot (used when Fleet.drive rejects a proposed move). Reuses `into` when supplied. */
  checkpoint(into?: StuntTrackerSnapshot): StuntTrackerSnapshot {
    const snap: StuntTrackerSnapshot = into ?? {
      lastPlacement: -1, lastX: NaN, lastZ: NaN, lastTime: 0, prevVy: 0, prevY: NaN, prevPitch: 0, prevRoll: 0,
      flying: false, airSeconds: 0, airPeak: 0, flightPeakY: -Infinity, startX: 0, startZ: 0, takeoffSpeed: 0,
      flightPlace: 'route', flightSubject: undefined, flightImpacted: false, flightSunk: false, flightCrashed: false, flightRolled: false, flightEdge: false,
      landing: null, activePasses: [], targetCooldown: [], lastGlobalNearMiss: -Infinity, lastImpactTime: -Infinity,
      stepImpacted: false, out: [], outCooldownIds: [], liveAir: { active: false, seconds: 0, length: 0 },
    };
    snap.lastPlacement = this.lastPlacement; snap.lastX = this.lastX; snap.lastZ = this.lastZ;
    snap.lastTime = this.lastTime; snap.prevVy = this.prevVy; snap.prevY = this.prevY;
    snap.prevPitch = this.prevPitch; snap.prevRoll = this.prevRoll;
    snap.flying = this.flying; snap.airSeconds = this.airSeconds; snap.airPeak = this.airPeak; snap.flightPeakY = this.flightPeakY;
    snap.startX = this.startX; snap.startZ = this.startZ; snap.takeoffSpeed = this.takeoffSpeed;
    snap.flightPlace = this.flightPlace; snap.flightSubject = this.flightSubject;
    snap.flightImpacted = this.flightImpacted; snap.flightSunk = this.flightSunk;
    snap.flightCrashed = this.flightCrashed; snap.flightRolled = this.flightRolled; snap.flightEdge = this.flightEdge;
    if (this.landing) {
      if (snap.landing) Object.assign(snap.landing, this.landing);
      else snap.landing = { ...this.landing };
    } else snap.landing = null;
    snap.activePasses.length = 0;
    for (const [k, v] of this.activePasses) snap.activePasses.push([k, { ...v }]);
    snap.targetCooldown.length = 0;
    for (const [k, v] of this.targetCooldown) snap.targetCooldown.push([k, v]);
    snap.lastGlobalNearMiss = this.lastGlobalNearMiss;
    snap.lastImpactTime = this.lastImpactTime;
    snap.stepImpacted = this.stepImpacted;
    snap.out.length = 0;
    for (let i = 0; i < this.out.length; i++) snap.out.push(this.out[i]);
    snap.outCooldownIds.length = 0;
    for (let i = 0; i < this.outCooldownIds.length; i++) snap.outCooldownIds.push(this.outCooldownIds[i]);
    snap.liveAir.active = this.liveAir.active;
    snap.liveAir.seconds = this.liveAir.seconds;
    snap.liveAir.length = this.liveAir.length;
    return snap;
  }

  /** Restore a rollback snapshot taken before a rejected Fleet move. */
  restore(snap: StuntTrackerSnapshot): void {
    this.lastPlacement = snap.lastPlacement; this.lastX = snap.lastX; this.lastZ = snap.lastZ;
    this.lastTime = snap.lastTime; this.prevVy = snap.prevVy; this.prevY = snap.prevY;
    this.prevPitch = snap.prevPitch; this.prevRoll = snap.prevRoll;
    this.flying = snap.flying; this.airSeconds = snap.airSeconds; this.airPeak = snap.airPeak; this.flightPeakY = snap.flightPeakY;
    this.startX = snap.startX; this.startZ = snap.startZ; this.takeoffSpeed = snap.takeoffSpeed;
    this.flightPlace = snap.flightPlace; this.flightSubject = snap.flightSubject;
    this.flightImpacted = snap.flightImpacted; this.flightSunk = snap.flightSunk;
    this.flightCrashed = snap.flightCrashed; this.flightRolled = snap.flightRolled; this.flightEdge = snap.flightEdge;
    this.landing = snap.landing ? { ...snap.landing } : null;
    this.activePasses.clear();
    for (const [k, v] of snap.activePasses) this.activePasses.set(k, { ...v });
    this.targetCooldown.clear();
    for (const [k, v] of snap.targetCooldown) this.targetCooldown.set(k, v);
    this.lastGlobalNearMiss = snap.lastGlobalNearMiss;
    this.lastImpactTime = snap.lastImpactTime;
    this.stepImpacted = snap.stepImpacted;
    this.out.length = 0;
    for (let i = 0; i < snap.out.length; i++) this.out.push(snap.out[i]);
    this.outCooldownIds.length = 0;
    for (let i = 0; i < snap.outCooldownIds.length; i++) this.outCooldownIds.push(snap.outCooldownIds[i]);
    this.liveAir.active = snap.liveAir.active;
    this.liveAir.seconds = snap.liveAir.seconds;
    this.liveAir.length = snap.liveAir.length;
  }

  reset(): void {
    this.lastPlacement = -1;
    this.lastX = this.lastZ = NaN;
    this.prevVy = 0;
    this.prevY = NaN;
    this.prevPitch = 0;
    this.prevRoll = 0;
    this.clearFlight();
    this.landing = null;
    this.activePasses.clear();
    this.seenIds.clear();
    this.targetCooldown.clear();
    this.lastGlobalNearMiss = -Infinity;
    this.lastImpactTime = -Infinity;
    this.stepImpacted = false;
    this.out.length = 0;
    this.outCooldownIds.length = 0;
    this.liveAir.active = false;
    this.liveAir.seconds = 0;
    this.liveAir.length = 0;
  }

  private clearFlight(): void {
    this.flying = false;
    this.airSeconds = 0;
    this.airPeak = 0;
    this.flightPeakY = -Infinity;
    this.takeoffSpeed = 0;
    this.flightPlace = 'route';
    this.flightSubject = undefined;
    this.flightImpacted = false;
    this.flightSunk = false;
    this.flightCrashed = false;
    this.flightRolled = false;
    this.flightEdge = false;
    this.liveAir.active = false;
    this.liveAir.seconds = 0;
    this.liveAir.length = 0;
  }

  /** Record any solid collision (building, tree, vehicle, rail, mailbox, wall). Cancels clean landing, active passes and same-frame unflushed events. */
  noteImpact(speed = 1): void {
    if (!(speed > 0)) return;
    this.lastImpactTime = this.lastTime;
    this.stepImpacted = true;
    if (this.flying) this.flightImpacted = true;
    if (this.landing) this.landing.impacted = true;
    for (const pass of this.activePasses.values()) pass.contacted = true;
    for (let i = this.out.length - 1; i >= 0; i--) {
      const e = this.out[i];
      if (e.kind === 'nearMiss') {
        this.out.splice(i, 1);
        this.outCooldownIds.splice(i, 1);
      } else if (e.kind === 'airtime' && e.jump?.clean) {
        this.out[i] = { ...e, jump: { ...e.jump, clean: false } };
      }
    }
  }

  private commitCooldown(id: string | null, time: number): void {
    if (id === null) return;
    if (this.targetCooldown.size >= 32) {
      for (const [k, stamped] of this.targetCooldown) {
        if (time - stamped >= NEAR_MISS_TARGET_COOLDOWN) this.targetCooldown.delete(k);
      }
    }
    this.targetCooldown.set(id, time);
    this.lastGlobalNearMiss = time;
  }

  /** Drain all newly emitted ScoreEvents since the previous call, committing cooldowns for surviving qualifying near misses. */
  drain(visit: (event: ScoreEvent) => void): void {
    for (let i = 0; i < this.out.length; i++) {
      const e = this.out[i];
      this.commitCooldown(this.outCooldownIds[i], e.time);
      visit(e);
    }
    this.out.length = 0;
    this.outCooldownIds.length = 0;
  }

  /** Return and clear all newly emitted ScoreEvents (convenient for tests), committing cooldowns for surviving qualifying near misses. */
  takeEvents(): ScoreEvent[] {
    if (!this.out.length) return [];
    const copy = this.out.slice();
    for (let i = 0; i < copy.length; i++) this.commitCooldown(this.outCooldownIds[i], copy[i].time);
    this.out.length = 0;
    this.outCooldownIds.length = 0;
    return copy;
  }

  step(
    dt: number,
    time: number,
    s: StuntRideSample,
    envelope: EnvelopeLike,
    targets: readonly NearTarget[],
  ): void {
    this.lastTime = time;
    if (!(dt > 0)) return;

    const jumped = Number.isFinite(this.lastX) && Math.hypot(s.x - this.lastX, s.z - this.lastZ) > 0.6 + dt * 60;
    const placed = this.lastPlacement !== -1 && s.placement !== this.lastPlacement;
    this.lastPlacement = s.placement;
    this.lastX = s.x;
    this.lastZ = s.z;

    if (!s.eligible || placed || jumped) {
      this.clearFlight();
      this.landing = null;
      this.activePasses.clear();
      this.stepImpacted = false;
      this.prevVy = s.vy;
      this.prevY = s.y;
      this.prevPitch = s.pitch;
      this.prevRoll = s.roll;
      return;
    }

    this.stepJump(dt, time, s);
    this.stepNearMisses(time, s, envelope, targets);
    this.stepImpacted = false;
    this.prevVy = s.vy;
    this.prevY = s.y;
    this.prevPitch = s.pitch;
    this.prevRoll = s.roll;
  }

  private stepJump(dt: number, time: number, s: StuntRideSample): void {
    const horizSpeed = Math.hypot(s.vx, s.vz);
    const rx = Math.cos(s.heading), rz = Math.sin(s.heading);
    const sideways = Math.abs(s.vx * rx + s.vz * rz);

    // 1. Settle window after a qualifying touchdown.
    if (this.landing) {
      const l = this.landing;
      if (s.place !== 'route' && l.place === 'route') l.place = s.place;
      if (s.subject && !l.subject) l.subject = s.subject;
      if (s.sunk) l.sunk = true;
      if (s.crashed) l.crashed = true;
      if (s.rolled) l.rolled = true;
      if (s.atEdge) l.atEdge = true;
      if (!s.wheelsDown) l.wheelsDown = false;
      l.maxPitchRel = Math.max(l.maxPitchRel, Math.abs(s.pitch - s.slopePitch));
      l.maxAbsPitch = Math.max(l.maxAbsPitch, Math.abs(s.pitch));
      l.maxRollRel = Math.max(l.maxRollRel, Math.abs(s.roll - s.slopeRoll));
      l.maxAbsRoll = Math.max(l.maxAbsRoll, Math.abs(s.roll));
      l.maxSideways = Math.max(l.maxSideways, sideways);
      if (s.airborne) {
        // Bounced back into the air before settling: finalize this landing as not clean, then track the new flight.
        l.wheelsDown = false;
        this.emitJump(l, time);
        this.landing = null;
      } else {
        l.settle += dt;
        if (l.settle >= LAND_SETTLE || l.crashed || l.rolled || l.sunk) {
          this.emitJump(l, time);
          this.landing = null;
        }
      }
    }

    // 2. Airborne flight tracking.
    if (s.airborne) {
      if (!this.flying) {
        this.flying = true;
        this.airSeconds = 0;
        this.airPeak = 0;
        this.flightPeakY = Number.isFinite(this.prevY) ? Math.max(this.prevY, s.y) : s.y;
        this.startX = s.x;
        this.startZ = s.z;
        this.takeoffSpeed = horizSpeed;
        this.flightPlace = s.place;
        this.flightSubject = s.subject;
        this.flightImpacted = this.stepImpacted;
        this.flightSunk = s.sunk;
        this.flightCrashed = s.crashed;
        this.flightRolled = !!s.rolled;
        this.flightEdge = s.atEdge;
      }
      this.airSeconds += dt;
      if (s.y > this.flightPeakY) this.flightPeakY = s.y;
      const clear = Math.max(0, s.y - s.groundY);
      if (clear > this.airPeak) this.airPeak = clear;
      if (s.place !== 'route' && this.flightPlace === 'route') this.flightPlace = s.place;
      if (s.subject && !this.flightSubject) this.flightSubject = s.subject;
      if (s.sunk) this.flightSunk = true;
      if (s.crashed) this.flightCrashed = true;
      if (s.rolled) this.flightRolled = true;
      if (s.atEdge) this.flightEdge = true;

      const length = Math.hypot(s.x - this.startX, s.z - this.startZ);
      const show = this.airSeconds >= JUMP_SHOW_SECONDS
        && this.airPeak >= JUMP_SHOW_PEAK
        && this.flightPlace === 'route'
        && !this.flightSubject
        && !this.flightSunk
        && !this.flightCrashed
        && !this.flightRolled;
      this.liveAir.active = show;
      this.liveAir.seconds = this.airSeconds;
      this.liveAir.length = length;
      return;
    }

    // 3. Touchdown transition.
    if (this.flying) {
      const seconds = this.airSeconds;
      const length = Math.hypot(s.x - this.startX, s.z - this.startZ);
      const peak = this.airPeak;
      const place = this.flightPlace !== 'route' ? this.flightPlace : s.place;
      const subject = this.flightSubject ?? s.subject;
      const touchdownVy = Math.max(0, -this.prevVy, -s.vy);
      const hardLanded = hardLanding(this.flightPeakY, s.y);
      // Include the last airborne step's pitch and roll so rides that snap pitch to the ground slope on touchdown (BikeRide) cannot hide a steep landing.
      const maxPitchRel = Math.max(Math.abs(s.pitch - s.slopePitch), Math.abs(this.prevPitch - s.slopePitch));
      const maxAbsPitch = Math.max(Math.abs(s.pitch), Math.abs(this.prevPitch));
      const maxRollRel = Math.max(Math.abs(s.roll - s.slopeRoll), Math.abs(this.prevRoll - s.slopeRoll));
      const maxAbsRoll = Math.max(Math.abs(s.roll), Math.abs(this.prevRoll));
      const landed: PendingLanding = {
        seconds,
        length,
        peak,
        speed: this.takeoffSpeed,
        x0: this.startX,
        z0: this.startZ,
        x1: s.x,
        z1: s.z,
        wheelsDown: s.wheelsDown,
        maxPitchRel,
        maxAbsPitch,
        maxRollRel,
        maxAbsRoll,
        maxSideways: sideways,
        touchdownVy,
        hardLanded,
        impacted: this.flightImpacted,
        sunk: this.flightSunk || s.sunk,
        crashed: this.flightCrashed || s.crashed,
        rolled: this.flightRolled || !!s.rolled,
        atEdge: this.flightEdge || s.atEdge,
        place,
        subject,
        settle: 0,
      };
      this.clearFlight();
      if (seconds >= JUMP_MIN_SECONDS && length >= JUMP_MIN_LENGTH && peak >= JUMP_MIN_PEAK) {
        if (landed.crashed || landed.rolled || landed.sunk) this.emitJump(landed, time);
        else this.landing = landed;
      }
    }
  }

  private emitJump(l: PendingLanding, time: number): void {
    const clean = isCleanLanding({
      wheelsDown: l.wheelsDown,
      pitchRel: l.maxPitchRel,
      absPitch: l.maxAbsPitch,
      rollRel: l.maxRollRel,
      absRoll: l.maxAbsRoll,
      sideways: l.maxSideways,
      touchdownVy: l.touchdownVy,
      hardLanded: l.hardLanded,
      impacted: l.impacted,
      sunk: l.sunk,
      crashed: l.crashed,
      rolled: l.rolled,
      atEdge: l.atEdge,
    });
    const jump: JumpFacts = {
      seconds: round2(l.seconds),
      length: round1(l.length),
      peak: round2(l.peak),
      speed: round1(l.speed),
      clean,
      wheelsDown: l.wheelsDown,
      roll: round1(l.maxRollRel * RAD_TO_DEG),
      pitch: round1(l.maxPitchRel * RAD_TO_DEG),
      x0: l.x0,
      z0: l.z0,
      x1: l.x1,
      z1: l.z1,
    };
    this.out.push({
      kind: 'airtime',
      place: l.place,
      speed: round1(l.speed),
      time,
      jump,
      ...(l.subject ? { subject: l.subject } : {}),
      x: l.x1,
      z: l.z1,
    });
    this.outCooldownIds.push(null);
  }

  private stepNearMisses(
    time: number,
    s: StuntRideSample,
    envelope: EnvelopeLike,
    targets: readonly NearTarget[],
  ): void {
    if (s.sunk || s.crashed || s.rolled || s.atEdge) {
      for (const pass of this.activePasses.values()) pass.contacted = true;
      return;
    }
    // Check place and animal/person exclusions on every sample of every active pass (including between 1.15 m and 2.2 m and while high in the air).
    for (const pass of this.activePasses.values()) {
      if (s.place !== 'route' && pass.place === 'route') pass.place = s.place;
      if (s.subject && !pass.subject) pass.subject = s.subject;
    }

    const playerSpeed = Math.hypot(s.vx, s.vz);
    const highAir = Math.max(0, s.y - s.groundY) > NEAR_MISS_MAX_AIR;
    const impactLocked = (time - this.lastImpactTime) < NEAR_MISS_IMPACT_LOCK;
    const seen = this.seenIds;
    seen.clear();

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      seen.add(t.id);
      const existing = this.activePasses.get(t.id);
      if (t.y !== undefined && Number.isFinite(t.y) && Math.abs(s.y - t.y) > NEAR_MISS_MAX_VERTICAL) {
        if (existing) this.activePasses.delete(t.id);
        continue;
      }
      const gap = envelopeGap(s.x, s.z, s.heading, envelope, t);

      if (gap <= NEAR_MISS_CONTACT_GAP) {
        if (existing) existing.contacted = true;
        else {
          // Record the contact so backing out of a scrape does not trigger a near miss.
          this.activePasses.set(t.id, {
            id: t.id, kind: t.kind, dirX: 0, dirZ: -1, entryProj: 0,
            minClearance: 0, peakSpeed: playerSpeed, peakClosing: 0,
            contacted: true, place: s.place, subject: s.subject, x: s.x, z: s.z,
          });
        }
        continue;
      }

      if (gap <= NEAR_MISS_MAX_GAP) {
        if (highAir) continue;
        const tvx = Math.sin(t.heading) * t.speed, tvz = -Math.cos(t.heading) * t.speed;
        const relVx = s.vx - tvx, relVz = s.vz - tvz;
        const closing = Math.hypot(relVx, relVz);
        if (existing) {
          if (gap < existing.minClearance) { existing.minClearance = gap; existing.x = s.x; existing.z = s.z; }
          if (playerSpeed > existing.peakSpeed) existing.peakSpeed = playerSpeed;
          if (closing > existing.peakClosing) existing.peakClosing = closing;
        } else if (playerSpeed >= NEAR_MISS_MIN_SPEED && !impactLocked) {
          const prev = this.targetCooldown.get(t.id);
          if (prev === undefined || time - prev >= NEAR_MISS_TARGET_COOLDOWN) {
            const dirX = closing > 0.1 ? relVx / closing : Math.sin(s.heading);
            const dirZ = closing > 0.1 ? relVz / closing : -Math.cos(s.heading);
            const entryProj = (s.x - t.x) * dirX + (s.z - t.z) * dirZ;
            this.activePasses.set(t.id, {
              id: t.id, kind: t.kind, dirX, dirZ, entryProj,
              minClearance: gap, peakSpeed: playerSpeed, peakClosing: closing,
              contacted: false, place: s.place, subject: s.subject, x: s.x, z: s.z,
            });
          }
        }
        continue;
      }

      if (existing && gap >= NEAR_MISS_CLEAR_GAP) {
        const exitProj = (s.x - t.x) * existing.dirX + (s.z - t.z) * existing.dirZ;
        const alongTravel = exitProj - existing.entryProj;
        this.activePasses.delete(t.id);
        this.finishNearMiss(existing, time, playerSpeed, exitProj, alongTravel);
      }
    }

    // A target that disappeared before an observed exit past NEAR_MISS_CLEAR_GAP (e.g. despawned alongside) is discarded without scoring.
    for (const id of this.activePasses.keys()) {
      if (!seen.has(id)) this.activePasses.delete(id);
    }
  }

  private finishNearMiss(pass: ActivePass, time: number, exitSpeed: number, exitProj: number, alongTravel: number): void {
    if (pass.contacted) return;
    const clearance = round2(pass.minClearance);
    const speed = round1(pass.peakSpeed);
    if (clearance <= NEAR_MISS_CONTACT_GAP || clearance > NEAR_MISS_MAX_GAP) return;
    if (speed < NEAR_MISS_MIN_SPEED || exitSpeed < NEAR_MISS_EXIT_SPEED) return;
    if (pass.peakClosing < NEAR_MISS_MIN_RELATIVE || pass.entryProj > 0 || exitProj <= 0 || alongTravel < NEAR_MISS_MIN_TRAVEL) return;
    if (time - this.lastGlobalNearMiss < NEAR_MISS_GLOBAL_COOLDOWN) return;
    const prev = this.targetCooldown.get(pass.id);
    if (prev !== undefined && time - prev < NEAR_MISS_TARGET_COOLDOWN) return;
    // Also honour cooldowns of qualifying near misses still buffered from earlier substeps in this frame.
    for (let i = 0; i < this.out.length; i++) {
      const bid = this.outCooldownIds[i];
      if (bid === null) continue;
      if (time - this.out[i].time < NEAR_MISS_GLOBAL_COOLDOWN) return;
      if (bid === pass.id && time - this.out[i].time < NEAR_MISS_TARGET_COOLDOWN) return;
    }

    const nearMiss: NearMissFacts = {
      clearance,
      speed,
      closing: round1(pass.peakClosing),
      target: pass.kind,
      x: pass.x,
      z: pass.z,
    };
    this.out.push({
      kind: 'nearMiss',
      place: pass.place,
      speed,
      time,
      nearMiss,
      ...(pass.subject ? { subject: pass.subject } : {}),
      x: pass.x,
      z: pass.z,
    });
    const qualifies = pass.place === 'route' && !pass.subject;
    this.outCooldownIds.push(qualifies ? pass.id : null);
  }
}
