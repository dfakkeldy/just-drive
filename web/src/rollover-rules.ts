// Pure rules for car rollovers: bad landings, hard sideways trips, tumble/slide kinematics,
// visual ground-clearance lift and single-event scoring facts. No DOM, no three.js.
// vehicle.ts calls these for the car (CAR_SPEC) only; ordinary driving, drifting, kerbs,
// low-speed ditches and washboard never trigger a rollover.

const G = 9.81;

/** Score stream kind for a car rollover (score-rules.ts, board-rules.ts). */
export const ROLLOVER_KIND = 'rollover';
/** Base Get Fired points for rolling onto the side. */
export const ROLLOVER_BASE = 110;
/** Extra size multiplier for going all the way onto the roof (vs resting on a side). */
export const ROLLOVER_ROOF_BONUS = 1.25;
/** Least play seconds between two scored rollovers (also enforced on Today's board). */
export const ROLLOVER_COOLDOWN = 2.0;

// ---- Bad-landing thresholds ----
/** Least downward speed at touchdown (m/s) for a landing to roll the car. Washboard hops stay well below this. */
export const LAND_MIN_VY = 2.8;
/** Roll mismatch against the landing ground (rad, ~26°) that tips the car on touchdown. */
export const LAND_ROLL_REL = 0.45;
/** Steep landing cross-slope (rad, ~30°): one side hits a steep bank/ramp edge first at speed. */
export const LAND_SLOPE_ROLL = 0.52;
/** Single-axle wheel height difference (m) across the track on touchdown (catching one side on a ledge/ramp). */
export const LAND_ONE_SIDE_DROP = 0.68;
/** Pitch mismatch against the landing ground (rad, ~32°) on a steep nose-dive/endo. */
export const LAND_PITCH_REL = 0.56;
/** Sideways speed at touchdown (m/s) for a sideways-landing rollover. */
export const LAND_SIDEWAYS_SPEED = 8.0;
/** Least horizontal speed (m/s) for moderate roll/slope bad landings. */
export const LAND_MIN_SPEED = 7.0;
/** Roll threshold above which airborne roll holds instead of self-righting (never hit in ordinary straight jumps). */
export const AIR_HOLD_ROLL = 0.26;
/** Pitch threshold above which airborne pitch holds instead of self-righting. */
export const AIR_HOLD_PITCH = 0.40;

// ---- Hard sideways-trip thresholds ----
/** Least sideways velocity (m/s, ~31 km/h) for a grounded sideways trip. */
export const TRIP_MIN_LATERAL = 8.5;
/** Least total horizontal speed (m/s, ~43 km/h) for a grounded sideways trip. */
export const TRIP_MIN_SPEED = 12.0;
/** Cross-slope against the slide (rad, ~24°, ~0.70 m across track) off-road that trips a fast sideways slide. */
export const TRIP_SLOPE_OFFROAD = 0.42;
/** Cross-slope against the slide on a road (rad, ~32°): kerbs (~0.10 rad) and road crowns (~0.04 rad) stay far below. */
export const TRIP_SLOPE_ONROAD = 0.56;
/** Cross-slope that trips immediately on a single step (rad, ~33°). */
export const TRIP_INSTANT_SLOPE = 0.58;
/** Sustained dig-in time (s) required below TRIP_INSTANT_SLOPE so single-frame noise never trips. */
export const TRIP_HOLD_SECONDS = 0.05;

// ---- Rollover kinematics ----
/** Energy threshold dividing a side tip from a full roof rollover. */
export const ROOF_ENERGY = 1.45;
/** Roll angle past ground slope (rad, ~72°) at which the rollover commits its one score event. */
export const ROLLOVER_SCORE_ANGLE = 1.25;
/** Scraping deceleration (m/s²) while sliding on the side or roof. */
export const SLIDE_DECEL = 6.8;
/** Brief grace period (s) after flipping upright so the car settles cleanly. */
export const FLIP_GRACE = 0.5;

export type RolloverPose = 'side' | 'roof';
export type RolloverCause = 'landing' | 'trip';
export type RolloverPhase = 'upright' | 'rolling' | 'settled';

/** Facts emitted once per rollover for the score stream and feedback UI. */
export interface RolloverFacts {
  readonly pose: RolloverPose;
  readonly cause: RolloverCause;
  readonly speed: number;
  readonly x: number;
  readonly z: number;
}

export interface LandingRollInput {
  readonly roll: number;
  readonly pitch: number;
  readonly slopeR: number;
  readonly slopeF: number;
  /** Max single-axle left-right height difference, metres: max(|fr - fl|, |rr - rl|). */
  readonly wheelDiff: number;
  readonly track: number;
  /** Positive downward velocity at touchdown (-vy), m/s. */
  readonly touchdownVy: number;
  readonly forwardSpeed: number;
  readonly sidewaysSpeed: number;
  readonly hardLanded: boolean;
}

export interface TripRollInput {
  readonly dt: number;
  readonly forwardSpeed: number;
  readonly sidewaysSpeed: number;
  readonly slopeR: number;
  readonly onRoad: boolean;
  readonly drifting: boolean;
  readonly surface: string;
}

export interface RolloverTrigger {
  readonly dir: -1 | 1;
  readonly pose: RolloverPose;
  readonly cause: RolloverCause;
  readonly energy: number;
}

export interface RolloverSlideStep {
  vx: number;
  vz: number;
  heading: number;
  pitch: number;
  roll: number;
}

export interface RolloverSnapshot {
  phase: RolloverPhase;
  targetPose: RolloverPose;
  cause: RolloverCause | '';
  rollDir: -1 | 1;
  rollAngle: number;
  rollRate: number;
  pitchAngle: number;
  yawSpin: number;
  overSeconds: number;
  tripTime: number;
  grace: number;
  entrySpeed: number;
  emitted: boolean;
  pending: RolloverFacts | null;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Size multiplier for score-rules.ts and board-rules.ts. */
export function rolloverSize(pose: RolloverPose): number {
  return pose === 'roof' ? ROLLOVER_ROOF_BONUS : 1;
}

// Convex hull support points of the mail car in local coordinates (x right, y up, z back)
// so rolloverLift() keeps the side, roof rails and bumpers resting on the ground at every angle.
const CAR_HULL: readonly (readonly [number, number, number])[] = Object.freeze([
  [-0.88, 0.0, -1.31], [0.88, 0.0, -1.31], [-0.88, 0.0, 1.31], [0.88, 0.0, 1.31],
  [-0.91, 0.55, -1.60], [0.91, 0.55, -1.60], [-0.91, 0.55, 1.60], [0.91, 0.55, 1.60],
  [-0.91, 1.08, -1.20], [0.91, 1.08, -1.20], [-0.91, 1.08, 1.20], [0.91, 1.08, 1.20],
  [-0.75, 1.64, -0.50], [0.75, 1.64, -0.50], [-0.75, 1.64, 1.80], [0.75, 1.64, 1.80],
  [-0.80, 0.95, -2.20], [0.80, 0.95, -2.20], [-0.80, 1.05, 2.15], [0.80, 1.05, 2.15],
]);

/**
 * Vertical lift (metres) added to car.root.position.y while rolled so the body rests flush ON the ground
 * plane (flat or sloped by slopeF, slopeR) rather than sinking into or floating above a bank.
 * Matches Three.js Euler('YXZ') rotation.set(pitch, -heading, roll).
 * Returns 0 when every hull point is at or above the ground plane.
 */
export function rolloverLift(roll: number, pitch: number, slopeF = 0, slopeR = 0): number {
  const sr = Math.sin(roll), cr = Math.cos(roll);
  const sp = Math.sin(pitch), cp = Math.cos(pitch);
  const tanF = Math.tan(clamp(slopeF, -1.2, 1.2));
  const tanR = Math.tan(clamp(slopeR, -1.2, 1.2));
  let minClear = Infinity;
  for (let i = 0; i < CAR_HULL.length; i++) {
    const p = CAR_HULL[i];
    const x1 = p[0] * cr - p[1] * sr;
    const y1 = p[0] * sr + p[1] * cr;
    const yh = y1 * cp - p[2] * sp;
    const zh = y1 * sp + p[2] * cp;
    const clear = yh - (x1 * tanR - zh * tanF);
    if (clear < minClear) minClear = clear;
  }
  return minClear < 0 ? -minClear : 0;
}

/**
 * Decide whether a touchdown after flight tips the car onto its side or roof.
 * Clean landings, straight flat ramp landings and small bumps always return null.
 */
export function evaluateLandingRollover(c: LandingRollInput): RolloverTrigger | null {
  if (c.touchdownVy < LAND_MIN_VY) return null;
  const horiz = Math.hypot(c.forwardSpeed, c.sidewaysSpeed);
  const rollRel = c.roll - c.slopeR;
  const pitchRel = c.pitch - c.slopeF;
  const absRollRel = Math.abs(rollRel);
  const absSlopeR = Math.abs(c.slopeR);
  const absPitchRel = Math.abs(pitchRel);
  const absSide = Math.abs(c.sidewaysSpeed);

  const badRoll = absRollRel >= LAND_ROLL_REL && (horiz >= LAND_MIN_SPEED || c.touchdownVy >= 4.5 || c.hardLanded);
  const badSlope = absSlopeR >= LAND_SLOPE_ROLL && (horiz >= LAND_MIN_SPEED || c.hardLanded);
  const oneSideHit = c.wheelDiff >= LAND_ONE_SIDE_DROP && horiz >= 8.0;
  const badPitch = absPitchRel >= LAND_PITCH_REL && c.touchdownVy >= 3.5 && (horiz >= 10.0 || c.hardLanded);
  const badSideways = absSide >= LAND_SIDEWAYS_SPEED && c.touchdownVy >= 3.2
    && (absRollRel >= 0.24 || absSlopeR >= 0.24 || c.touchdownVy >= 5.5 || c.hardLanded);

  if (!badRoll && !badSlope && !oneSideHit && !badPitch && !badSideways) return null;

  // Choose natural roll direction: sideways trip throws the roof along sideways travel (-sign(vl));
  // tilted landings continue their tilt or roll downhill away from the high side that hit first.
  let dir: -1 | 1;
  if (badSideways && !badRoll && !badSlope) {
    dir = c.sidewaysSpeed > 0 ? -1 : 1;
  } else if (Math.abs(c.roll) >= absSlopeR && Math.abs(c.roll) > 0.1) {
    dir = c.roll < 0 ? -1 : 1;
  } else if (absSlopeR > 0.1) {
    dir = c.slopeR < 0 ? -1 : 1;
  } else {
    dir = c.sidewaysSpeed !== 0 ? (c.sidewaysSpeed > 0 ? -1 : 1) : (c.roll < 0 ? -1 : 1);
  }

  const sideRatio = c.track > 0 ? c.wheelDiff / c.track : 0;
  const energy = c.touchdownVy * 0.12 + horiz * 0.045
    + Math.max(absRollRel, absSlopeR, sideRatio) * 0.8
    + absPitchRel * 0.5
    + (badSideways ? absSide * 0.04 : 0);
  const pose: RolloverPose = energy >= ROOF_ENERGY ? 'roof' : 'side';
  return { dir, pose, cause: 'landing', energy };
}

/**
 * Pure per-car rollover state machine. Owned privately by Vehicle (car only).
 * While active, engine input is ignored, the body tumbles onto its side or roof and slides to rest,
 * and stays there until the player flips it upright or resets. No forced reset ever runs.
 */
export class Rollover {
  phase: RolloverPhase = 'upright';
  targetPose: RolloverPose = 'roof';
  cause: RolloverCause | '' = '';
  rollDir: -1 | 1 = 1;
  rollAngle = 0;
  rollRate = 0;
  pitchAngle = 0;
  yawSpin = 0;
  /** Roll angle past ground slope (radians, ~±π/2 on side, ~±π on roof), for multiplayer ghost rendering. */
  rollOffset = 0;
  /** Seconds the car has been rolled over. Never triggers an automatic reset. */
  overSeconds = 0;
  private tripTime = 0;
  private grace = 0;
  private entrySpeed = 0;
  private emitted = false;
  private pending: RolloverFacts | null = null;
  private readonly slideOut: RolloverSlideStep = { vx: 0, vz: 0, heading: 0, pitch: 0, roll: 0 };

  /** True whenever the car is tipping or resting on its side/roof. */
  get active(): boolean { return this.phase !== 'upright'; }
  /** True once the car has settled on its side/roof at rest. */
  get settled(): boolean { return this.phase === 'settled'; }
  /** True while recently righted, preventing an immediate re-trigger. */
  get inGrace(): boolean { return this.grace > 0; }

  /** Tick upright grace timer. Call once per grounded/airborne step while upright. */
  tickUpright(dt: number): void {
    if (this.grace > 0) this.grace = Math.max(0, this.grace - dt);
  }

  /** Check whether a landing starts a rollover. Returns true if it triggered. */
  checkLanding(c: LandingRollInput, x: number, z: number): boolean {
    if (this.active || this.grace > 0) return false;
    const hit = evaluateLandingRollover(c);
    if (!hit) return false;
    this.begin(hit, c.roll, c.pitch, Math.hypot(c.forwardSpeed, c.sidewaysSpeed), x, z);
    return true;
  }

  /**
   * Check whether a grounded sideways slide into a steep bank trips the car.
   * Never triggers from ordinary turns, road drifting, kerbs, low-speed ditches or Mabou Mines washboard.
   */
  checkTrip(c: TripRollInput, roll: number, pitch: number, x: number, z: number): boolean {
    if (this.active || this.grace > 0) { this.tripTime = 0; return false; }
    // Washboard roads and active road drifts stay upright.
    if (c.onRoad && (c.surface === 'washboard' || c.drifting)) { this.tripTime = 0; return false; }
    const horiz = Math.hypot(c.forwardSpeed, c.sidewaysSpeed);
    const absSide = Math.abs(c.sidewaysSpeed);
    const absSlope = Math.abs(c.slopeR);
    // Sliding INTO a rising bank on the leading side (vl * slopeR > 0), or extreme off-road bank.
    const intoBank = c.sidewaysSpeed * c.slopeR > 0;
    const minSlope = c.onRoad ? TRIP_SLOPE_ONROAD : (c.drifting ? 0.48 : TRIP_SLOPE_OFFROAD);
    const extremeBank = !c.onRoad && absSlope >= 0.72 && absSide >= 9.5;
    if (horiz < TRIP_MIN_SPEED || absSide < TRIP_MIN_LATERAL || (!intoBank && !extremeBank) || absSlope < minSlope) {
      this.tripTime = Math.max(0, this.tripTime - c.dt * 2);
      return false;
    }
    this.tripTime += c.dt;
    if (absSlope < TRIP_INSTANT_SLOPE && this.tripTime < TRIP_HOLD_SECONDS) return false;
    this.tripTime = 0;
    const dir: -1 | 1 = c.sidewaysSpeed > 0 ? -1 : 1;
    const energy = absSide * 0.11 + absSlope * 1.1;
    const pose: RolloverPose = energy >= ROOF_ENERGY ? 'roof' : 'side';
    this.begin({ dir, pose, cause: 'trip', energy }, roll, pitch, horiz, x, z);
    return true;
  }

  begin(trigger: RolloverTrigger, roll: number, pitch: number, speed: number, x: number, z: number): void {
    this.phase = 'rolling';
    this.targetPose = trigger.pose;
    this.cause = trigger.cause;
    this.rollDir = trigger.dir;
    this.rollAngle = roll;
    this.rollOffset = clamp(roll, -Math.PI, Math.PI);
    this.rollRate = trigger.dir * (trigger.pose === 'roof' ? 5.2 : 3.4);
    this.pitchAngle = pitch;
    this.yawSpin = trigger.dir * clamp(speed * 0.06, 0, 1.4);
    this.overSeconds = 0;
    this.tripTime = 0;
    this.entrySpeed = speed;
    this.emitted = false;
    this.pending = null;
    // Commit immediately only if already past the commit angle (e.g. direct test seam).
    if (Math.abs(this.rollAngle) >= ROLLOVER_SCORE_ANGLE) {
      this.emitted = true;
      this.pending = { pose: this.targetPose, cause: trigger.cause, speed: round1(speed), x, z };
    }
  }

  /**
   * Advance tumble and roof/side sliding by one fixed physics step.
   * Engine controls are ignored; the car slides to a stop and stays there indefinitely.
   */
  step(
    dt: number, vx: number, vz: number, heading: number,
    slopeF: number, slopeR: number, snowGrip: number,
    x: number, z: number, airborne: boolean,
  ): RolloverSlideStep {
    this.overSeconds += dt;
    const targetOffset = this.rollDir * (this.targetPose === 'roof' ? Math.PI : Math.PI / 2);
    const targetRoll = slopeR + targetOffset;

    // Damped spring settles the body onto its side or roof with one weighty bounce.
    const err = targetRoll - this.rollAngle;
    this.rollRate += (err * 28 - this.rollRate * 6.5) * dt;
    this.rollAngle += this.rollRate * dt;
    // Prevent rolling past the target into a second flip.
    if (this.rollDir > 0 && this.rollAngle > targetRoll + 0.32) {
      this.rollAngle = targetRoll + 0.32;
      if (this.rollRate > 0) this.rollRate *= -0.25;
    } else if (this.rollDir < 0 && this.rollAngle < targetRoll - 0.32) {
      this.rollAngle = targetRoll - 0.32;
      if (this.rollRate < 0) this.rollRate *= -0.25;
    }

    // Align pitch with ground slope so front/rear bumpers stay above ground.
    this.pitchAngle += (slopeF - this.pitchAngle) * Math.min(1, 8 * dt);
    this.rollOffset = clamp(this.rollAngle - slopeR, -Math.PI, Math.PI);

    // Emit the one rollover score event once the body crosses ROLLOVER_SCORE_ANGLE.
    if (!this.emitted && Math.abs(this.rollAngle - slopeR) >= ROLLOVER_SCORE_ANGLE) {
      this.emitted = true;
      this.pending = { pose: this.targetPose, cause: this.cause || 'landing', speed: round1(this.entrySpeed), x, z };
    }

    // Slide to a stop on the ground (airborne keeps horizontal momentum).
    let nvx = vx, nvz = vz, nheading = heading;
    if (!airborne) {
      const fx = Math.sin(heading), fz = -Math.cos(heading);
      const rx = Math.cos(heading), rz = Math.sin(heading);
      // Downhill gravity component in world XZ.
      const gx = (-fx * Math.sin(slopeF) - rx * Math.sin(slopeR)) * G;
      const gz = (-fz * Math.sin(slopeF) - rz * Math.sin(slopeR)) * G;
      const decel = SLIDE_DECEL * (snowGrip < 1 ? 0.75 + 0.25 * snowGrip : 1);
      nvx += gx * dt;
      nvz += gz * dt;
      const spd = Math.hypot(nvx, nvz);
      if (spd > 1e-6) {
        const drop = Math.min(spd, decel * dt);
        const scale = (spd - drop) / spd;
        nvx *= scale;
        nvz *= scale;
      }
      if (Math.hypot(nvx, nvz) < 0.12 && Math.hypot(gx, gz) <= decel) {
        nvx = 0; nvz = 0;
        this.yawSpin = 0;
      } else {
        nheading += this.yawSpin * dt;
        this.yawSpin *= Math.max(0, 1 - 3.5 * dt);
      }
    }

    if (!airborne && Math.abs(targetRoll - this.rollAngle) < 0.06 && Math.abs(this.rollRate) < 0.15 && Math.hypot(nvx, nvz) < 0.2) {
      this.phase = 'settled';
    }

    const out = this.slideOut;
    out.vx = nvx; out.vz = nvz; out.heading = nheading;
    out.pitch = this.pitchAngle; out.roll = this.rollAngle;
    return out;
  }

  /** Put the car back upright on its wheels with a brief grace period. */
  flipUpright(): void {
    this.phase = 'upright';
    this.cause = '';
    this.rollAngle = 0;
    this.rollOffset = 0;
    this.rollRate = 0;
    this.pitchAngle = 0;
    this.yawSpin = 0;
    this.overSeconds = 0;
    this.tripTime = 0;
    this.grace = FLIP_GRACE;
    this.entrySpeed = 0;
    this.emitted = false;
    this.pending = null;
  }

  /** Hard reset on placement, restart or respawn (clears grace too). */
  reset(): void {
    this.flipUpright();
    this.grace = 0;
  }

  /** Drain the single pending rollover event once, or null. Lying on the roof never emits another. */
  take(): RolloverFacts | null {
    const p = this.pending;
    this.pending = null;
    return p;
  }

  /** Capture state for Fleet rollback checkpoints. */
  checkpoint(): RolloverSnapshot {
    return {
      phase: this.phase, targetPose: this.targetPose, cause: this.cause, rollDir: this.rollDir,
      rollAngle: this.rollAngle, rollRate: this.rollRate, pitchAngle: this.pitchAngle, yawSpin: this.yawSpin,
      overSeconds: this.overSeconds, tripTime: this.tripTime, grace: this.grace, entrySpeed: this.entrySpeed,
      emitted: this.emitted, pending: this.pending ? { ...this.pending } : null,
    };
  }

  /** Restore a checkpoint taken before a rejected move. */
  restore(s: RolloverSnapshot): void {
    this.phase = s.phase; this.targetPose = s.targetPose; this.cause = s.cause; this.rollDir = s.rollDir;
    this.rollAngle = s.rollAngle; this.rollRate = s.rollRate; this.pitchAngle = s.pitchAngle; this.yawSpin = s.yawSpin;
    this.overSeconds = s.overSeconds; this.tripTime = s.tripTime; this.grace = s.grace; this.entrySpeed = s.entrySpeed;
    this.emitted = s.emitted; this.pending = s.pending ? { ...s.pending } : null;
  }
}

/** Short on-screen label for the current rollover pose (fits 390 px phones). */
export function rolloverHeadline(pose: RolloverPose): string {
  return pose === 'roof' ? 'On its roof.' : 'On its side.';
}

/** Short on-screen instruction line for how to get back upright. */
export function rolloverActionHint(pose: RolloverPose, device: 'keyboard' | 'touch' | 'gamepad'): string {
  const state = rolloverHeadline(pose);
  if (device === 'touch') return `${state} Tap FLIP ME to get back on your wheels.`;
  if (device === 'gamepad') return `${state} Press Back to flip upright.`;
  return `${state} Press R to flip upright.`;
}
