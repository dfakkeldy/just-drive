import { insidePlayable, nearestBounds, type Bounds } from './playable-bounds';
import {deckCounts} from './bridge-contact';
import {crestVelocity, GRAVITY as G, hardLanding, LEDGE_DROP} from './ground-motion';
import { safePlacement } from './placement-pose';
import { wideDemo } from './vehicle-demo';
import * as THREE from 'three';
import { CAR_SPEC, launchShare, regenBrake, type Rig, type VehicleSpec } from './vehicle-spec';
import { type Damage, steeringPull } from './damage-rules';
import { ROUGH_DEPTH, potholeDensity, potholeDepth, washboard } from './defects';
import { winterRoadGrip } from './weather-surfaces';
import { getTerrainRoadGrip } from './road-conditions';
import { puddleDip } from './rough-roads';
import type { Road, RoadHit, Roads } from './roads';
import { horseSpeedLimit } from './horse-motion';
import { DrivingHelp, forwardTangent } from './driving-help';
import { Drift, slideAngle, type DriftFacts } from './drift-rules';
import { AIR_HOLD_PITCH, AIR_HOLD_ROLL, Rollover, rolloverLift, type RolloverFacts } from './rollover-rules';
import type { Surface, Terrain } from './terrain';
import { SEA_SURFACE_MARGIN, WATER_COVER_CLASS, WATER_SINK_SECONDS, isDryGround, isSurfaceWet, localGroundSlope, safeClampMargin, unknownGroundHeight } from './water-bounds';

export interface VehiclePlacement { x: number; z: number; heading: number; y?:number }
/** The most the touch speed limit brakes beyond taking the engine away, in m/s². */
export const LIMIT_BRAKE = 1.2;
/** `held`: the game holds the car (an animal ahead): its handbrake is a brake and never starts a slide. */
export interface GuidedPose extends VehiclePlacement { y: number; speed: number; endFrame?: boolean }
export type Guide = (v: Vehicle, dt: number, ground: (x: number, z: number) => number | null) => GuidedPose;
export interface Input { throttle: number; steer: number; handbrake: boolean; touch?: boolean; held?: boolean; guide?: Guide }

/** Water drag per metre of wheel sunk in a puddle, per m/s: a lane-wide pond at 50 km/h slows the car about 0.4 g. */
export const PUDDLE_DRAG = 0.7;
/** Yaw per metre of water on one side more than the other, per m/s: the wet side holds the car back and turns it in. */
export const PUDDLE_PULL = 0.12;
/** Driven crawl cap through dense roadside woods (canopy > 1.6), in m/s (5 km/h; owner 4 Dec 2026: "Maybe we should make it 5km/hour"). */
export const BRUSH_CRAWL_SPEED = 5 / 3.6;
/** Steepest roadside bank grade (150%, ~56.3°) that brush crawl overcomes in forward and reverse (>99% of Mabou paved roadside woods at default Hill x1.5). */
export const BRUSH_CRAWL_MAX_GRADE = 1.5;
const BRUSH_CRAWL_MAX_SIN = BRUSH_CRAWL_MAX_GRADE / Math.hypot(1, BRUSH_CRAWL_MAX_GRADE);
const BRUSH_CRAWL_CLIFF_SIN = 2 / Math.hypot(1, 2);   // 200% grade: sheer cliff where brush crawl fades out
/**
 * Smash scenery turns the crawl into ploughing (owner, 31 Dec 2026). The engine keeps pulling through the brush and each
 * trunk takes its own share of speed (roadside-damage.ts). `roll` and `drag` are the brush alone, `coast` is added off
 * the pedal, and `climb` is the part of an uphill pull the low gears carry, so a wooded hill is slow but not a wall.
 */
export const PLOUGH = { roll: 0.06, drag: 0.04, coast: 0.1, climb: 0.5 };
const STEP = 1 / 120;
// Cornering grip, as a multiple of what real tyres give. At 1 the car was calm but could not take a bend at
// speed (the owner's second drive, 10 Nov 2026); this is a game, so the tyres hold harder than life.
// Washboard is looser and livelier than gravel, but still drivable at highway speed.

// Grip, rolling resistance and roughness for each surface.
const SURFACES = {
  concrete: { mu: 1.0, roll: 0.013, rough: 0.0, name: 'concrete' },
  paved: { mu: 1.0, roll: 0.013, rough: 0.0, name: 'pavement' },
  gravel: { mu: 0.72, roll: 0.03, rough: 0.012, name: 'gravel' },
  track: { mu: 0.62, roll: 0.05, rough: 0.03, name: 'dirt track' },
  trail: { mu: 0.8, roll: 0.02, rough: 0.004, name: 'rail trail' },   // fine crusher dust, graded: the best surface off the pavement
  washboard: { mu: 0.66, roll: 0.042, rough: 0.03, name: 'washboard' },
  // A rough stretch (rough-roads.ts): mud and loose stone in broken ruts. It sounds and throws dirt as a dirt track.
  rough: { mu: 0.55, roll: 0.075, rough: 0.05, name: 'dirt track' },
  grass: { mu: 0.5, roll: 0.09, rough: 0.04, name: 'grass' },
  brush: { mu: 0.42, roll: 0.5, rough: 0.07, name: 'brush' },
};

/**
 * Arcade driving on the terrain height field. The car is one body with a forward and a sideways speed;
 * tyres remove sideways speed up to the grip of the surface, so loose surfaces slide.
 * Heading: 0 = north, clockwise positive. World: +x east, -z north.
 */
/** How far from a bridge span's centre line a respawn road point still counts as on that span (half a wide deck). */
const DECK_REACH = 8;
/** Seconds a height-free placement on an unbuilt span waits for its deck; then the ordinary dry recovery runs. */
export const DECK_WAIT_SECONDS = 8;

// A road that is not a bridge piece can still be a deck: a span recovered from the map carries a highway that is not
// flagged as a bridge. Only where the hit lies on such a span (within DECK_REACH of its centre line) does the
// placement take that deck; anywhere else the road stands on land, so a deck overhead cannot take the car. A road id
// alone is not enough: a source road runs for kilometres past the few metres a span carries.
function onCarryingSpan(roads: { bridgeRuns?: Roads['bridgeRuns'] }, hit: Pick<RoadHit, 'x' | 'z' | 'road'>, px = hit.x, pz = hit.z, useWidth = false): boolean {
  for (const run of roads.bridgeRuns?.() ?? []) {
    if (!run.roads.has(hit.road.id)) continue;
    const reach = useWidth ? (run.halfWidth ?? (hit.road.halfWidth > 0 ? hit.road.halfWidth + .45 : DECK_REACH)) : DECK_REACH;
    const p = run.pts;
    for (let i = 1; i < p.length; i++) {
      const ax = p[i - 1][0], az = p[i - 1][1], dx = p[i][0] - ax, dz = p[i][1] - az, len2 = dx * dx + dz * dz;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
      const dist = Math.hypot(px - ax - dx * t, pz - az - dz * t);
      if (useWidth ? dist <= reach : dist <= DECK_REACH) return true;
    }
  }
  return false;
}
export function spanDeckReference(roads: Pick<Roads, 'deckHeight'> & { bridgeRuns?: Roads['bridgeRuns'] }, hit: Pick<RoadHit, 'x' | 'z' | 'road'>): number | undefined {
  return onCarryingSpan(roads, hit) ? roads.deckHeight(hit.x, hit.z) ?? undefined : undefined;
}
/** Height of a deck carried by `road` at (x, z), reading that span's own deck when available. */
export function carriedDeckHeight(
  roads: Pick<Roads, 'deckHeight'> & { bridgeRuns?: Roads['bridgeRuns']; roadDeckHeight?: Roads['roadDeckHeight'] },
  x: number, z: number, road: Road, referenceY?: number, maxRise?: number,
): number | undefined {
  if (roads.roadDeckHeight) return roads.roadDeckHeight(x, z, road.id) ?? undefined;
  const deck = road.bridge ? roads.deckHeight(x, z) ?? undefined : spanDeckReference(roads, { x, z, road });
  if (deck === undefined) return undefined;
  if (referenceY !== undefined && Number.isFinite(referenceY) && maxRise !== undefined && Math.abs(deck - referenceY) > maxRise) return undefined;
  return deck;
}
/** Nearest road at (x, z) on the same level as referenceY when a bridge deck is overhead or underfoot. */
export function levelMatchedRoad(
  roads: Pick<Roads, 'nearest' | 'deckHeight'> & { bridgeRuns?: Roads['bridgeRuns']; roadDeckHeight?: Roads['roadDeckHeight'] },
  x: number, z: number, reach: number, referenceY: number | undefined, cartRoads: boolean | undefined, heading?: number, onDeckHint?: boolean,
): RoadHit | null {
  const deckHere = referenceY === undefined || referenceY < 1e5 ? roads.deckHeight(x, z) : null;
  if (deckHere === null) return roads.nearest(x, z, reach);
  if (roads.roadDeckHeight) {
    const topmost = referenceY !== undefined && (!Number.isFinite(referenceY) || referenceY >= 1e5);
    const onOwn = onDeckHint === false ? null : roads.nearest(x, z, reach, r => {
      const d = roads.roadDeckHeight!(x, z, r.id);
      return d !== null && (topmost ? Math.abs(d - deckHere) < .02 : deckCounts(d, referenceY, cartRoads) && d >= referenceY! - 1);
    });
    if (onOwn) return onOwn;
    return roads.nearest(x, z, reach, r => roads.roadDeckHeight!(x, z, r.id) === null) ?? roads.nearest(x, z, reach);
  }
  const onDeck = onDeckHint ?? deckCounts(deckHere, referenceY, cartRoads);
  const byLevel = (r: Road) => (carriedDeckHeight(roads, x, z, r) !== undefined) === onDeck;
  if (heading !== undefined && onDeck) {
    const seen = new Set<number>();
    let best: RoadHit | null = null, bestAlign = -1;
    for (let i = 0; i < 4; i++) {
      const hit = roads.nearest(x, z, reach, r => byLevel(r) && !seen.has(r.id));
      if (!hit) break;
      seen.add(hit.road.id);
      const align = Math.abs(Math.cos(hit.heading - heading));
      if (align > bestAlign) { bestAlign = align; best = hit; }
    }
    if (best) return best;
  }
  return roads.nearest(x, z, reach, byLevel) ?? roads.nearest(x, z, reach);
}
/** True when (x, z) itself lies within the width of a modern bridge span carrying its nearest road. */
export function placementOnSpan(roads: Pick<Roads, 'nearest'> & { bridgeRuns?: Roads['bridgeRuns'] }, x: number, z: number): boolean {
  const hit = roads.nearest(x, z, DECK_REACH);
  return !!hit && onCarryingSpan(roads, hit, x, z, true);
}
/** Walk outward along a road from a wet hit (e.g. an unbuilt bridge span) to the nearest dry vertex on that road. */
export function nearestDryOnRoad(
  hit: Pick<RoadHit, 'road' | 'seg'>,
  accepts: (px: number, pz: number, heading: number) => boolean,
): VehiclePlacement | null {
  const pts = hit.road.pts, n = pts.length;
  if (n < 2) return null;
  for (let step = 0; step < n; step++) {
    for (const idx of step === 0 ? [hit.seg, hit.seg + 1] : [hit.seg - step, hit.seg + 1 + step]) {
      if (idx < 0 || idx >= n) continue;
      const px = pts[idx][0], pz = pts[idx][1];
      const a = idx + 1 < n ? pts[idx] : pts[idx - 1];
      const b = idx + 1 < n ? pts[idx + 1] : pts[idx];
      const heading = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      if (accepts(px, pz, heading)) return { x: px, z: pz, heading };
    }
  }
  return null;
}
/** A height-free placement's reference: the deck only where the point lies on a span carrying its nearest road. */
export function placementDeckReference(roads: Pick<Roads, 'deckHeight' | 'nearest'> & { bridgeRuns?: Roads['bridgeRuns'] }, x: number, z: number): number | undefined {
  const hit = roads.nearest(x, z, DECK_REACH);
  return hit ? spanDeckReference(roads, hit) : undefined;
}

export class Vehicle {
  crashDrive?: import('./gameplay/crash-drive').CrashDrive;
  /** Per-instance washboard/shake stream; the default retains the global draw order. */
  private random: () => number = () => Math.random();
  x = 0; z = 0; y = 0; heading = 0;
  vx = 0; vz = 0; vy = 0;
  pitch = 0; roll = 0;
  steerAngle = 0;
  speed = 0;                 // forward speed, m/s
  airborne = false;
  damage: Damage | null = null;
  damageActive = false;
  desktopPull = false;
  /** Optional coupled body. Null preserves the original arithmetic and input path. */
  towLoad: { mass: number; brakeShare: number; dragShare: number; driveMassShare: number; halfWidth?: number } | null = null;
  beforeStep: ((dt: number, input: Input) => Input) | null = null;
  onPlaced: (() => void) | null = null;
  /** Every teleport, restart and respawn passes here before changing ground contacts. */
  placementGuard: ((pose: VehiclePlacement) => boolean) | null = null;
  private readonly placementPose: VehiclePlacement = { x: 0, z: 0, heading: 0 };
  onSolidImpact(speed: number): void { this.drift.hit(this.x, this.z); this.crashDrive?.noteImpact(speed); if (this.spec.locomotion !== 'horse' && this.damageActive) this.damage?.hit('impact', speed); }
  /** The slide state (drift-rules.ts). A spec without `drift` never slides. */
  readonly drift = new Drift();
  /** False for a computer driver: only the player's ride slides. */
  canDrift = true;
  private readonly driftGround = { speed: 0, surface: '', mu: 0, towed: false, turn: 0 };
  private readonly slideSpeed = { forward: 0, right: 0 };
  /** The last finished drift, once (Shift reports it to the score stream). */
  takeDrift(): DriftFacts | null { return this.drift.take(); }
  #rollover = new Rollover();
  #rolloverEnabled = true;
  #lastSlopeF = 0;
  #lastSlopeR = 0;
  /** False for a computer driver: only the player's car rolls over. */
  get canRollover(): boolean { return this.#rolloverEnabled; }
  set canRollover(value: boolean) { this.#rolloverEnabled = value; }
  /** Rollover state machine (rollover-rules.ts). Active only for the car (CAR_SPEC). */
  get rollover(): Rollover { return this.#rollover; }
  /** True while the car is tipping or lying on its side or roof. */
  get flipped(): boolean { return this.#rollover.active; }
  /** The one rollover score fact for the current flip, once. */
  takeRollover(): RolloverFacts | null { return this.#rollover.take(); }
  private get rollEligible(): boolean { return this.#rolloverEnabled && this.canDrift && this.spec === CAR_SPEC; }
  surfaceName = '';
  /** Water under each wheel this step, metres (front left, front right, rear left, rear right): for the splash. */
  readonly wheelWater = new Float32Array(4);
  roadName: string | null = null;
  sunk = 0;                  // seconds spent in water
  private lean = new THREE.Vector2();
  private spin = 0;
  private lastGood: VehiclePlacement | null = null;
  /** The reference height of the last placement. A retry while land loads keeps it, never the height of the old place. */
  private placeReference: number | undefined;
  /** placeAt chose the height: a retry while land loads asks again, since an unbuilt deck gave no answer. */
  private placeInfer = false;
  private inferX = 0; private inferZ = 0;
  /** Only at the point placeAt used: a car moved since (a refused jump, driving) never asks for a deck again. */
  private inferring(x: number, z: number): boolean { return this.placeInfer && Math.abs(x - this.inferX) < .5 && Math.abs(z - this.inferZ) < .5; }
  /** Where the car has been on the road, one point every 8 m or so, newest last. */
  private trail: VehiclePlacement[] = [];
  /** The playable area in world units [x0, z0, x1, z1]: the fine map data ends just outside it. */
  bounds: Bounds | null = null;
  boundsExtension: Bounds | null = null;
  /** True while the car is pressed against the edge of the map. */
  atEdge = false;
  private prevGround = 0;
  private flightPeak: number | null = null;
  private eraPlacementPending=false;
  // Keep the positions actually sampled, so a new tile can be distinguished from car movement.
  private readonly groundContacts = Array.from({ length: 4 }, () => ({ x: 0, z: 0, y: 0, height: null as number | null }));
  private contactsReady = false;
  private readonly contactBody = { y: 0 };   // the body's height when the wheel contacts were last sampled
  private stuck = false;
  private acc = 0;
  /** Steering help, per second: how fast the car straightens along its road with hands off. 0 turns it off. */
  assist = 0.9;
  /** Strong is enabled only by the touch settings; keyboard input never enters it. */
  strongHelp = false;
  touchSpeedLimit = true;
  #heldTouchSpeedLimit = 0;
  // Safe points carry the height the car stood at, so a return picks the same deck or land (VehiclePlacement.y).
  #safeNow: VehiclePlacement = { x: 0, z: 0, heading: 0 };
  #safeBack: VehiclePlacement = { x: 0, z: 0, heading: 0 };
  #hasSafe = false;
  #waterStopped = false;
  #awaitingLoad = true;
  #recovering = false;
  #recovered = false;
  /** The car was waiting for its land when this update began: the parked hold then has no standing height to keep. */
  #waitedThisStep = false;
  /** Inside update's own retry while waiting: a placement there keeps #waitedThisStep; any other one clears it. */
  #retrying = false;
  /** Waiting on an unbuilt modern bridge span's deck (see place), and for how long. */
  #deckWaiting = false;
  #deckWait = 0;
  /** Dry pose held before a restart entered an unbuilt-span wait, used if timeout finds no dry road. */
  #waitFallback: VehiclePlacement | null = null;
  /** Only placeAt (fresh) or its retryPlace (continuing) may enter the unbuilt-span deck wait. */
  #freshDeckWait = false;
  #allowDeckWait = false;
  /** Preserve an active rollover across a retryPlace or obstacle nudge (never across a reset/respawn). */
  #keepRollover = false;
  /** Remember skipDeckWait across an unloaded placement's later retryPlace (so placeAtStart never waits when wet land loads late). */
  #noDeckWait = false;
  /** True while waiting for an unbuilt modern bridge span's deck (holds main.ts from bypassing update()). */
  get waitingForDeck(): boolean { return this.#deckWaiting; }
  /** True while the vehicle is still waiting on fine land or a bridge deck to settle its placement. */
  get awaitingGround(): boolean { return this.stuck || this.#deckWaiting; }
  /** Optional observer invoked with the pre-clamp substep motion before bounds clamping zeroes outward velocity. */
  beforeClamp: ((prevX: number, prevZ: number, x: number, z: number, vx: number, vz: number, heading: number, speed: number) => void) | null = null;
  /** Set transiently by exact-pose candidate searches (placeAtStart) so an unbuilt span fails immediately and tries the next candidate. */
  skipDeckWait = false;
  /** m/s while Strong touch help holds the throttle near its cap; zero otherwise. */
  get activeTouchSpeedLimit(): number { return this.#heldTouchSpeedLimit; }
  helpYaw = 0; // additional Strong yaw, radians/second, for fixed-step checks
  lightHelpYaw = 0;
  private touchRoad: number | null = null;
  private junctionClear = 0;
  /** Built on the first touch-help step (or by the warm-up in main.ts); keyboard play never needs it. */
  private drivingHelp?: DrivingHelp;
  private roadHeading: number | null = null;
  /** Set when prefers-reduced-motion is active: keeps physics identical while quieting visual body shake. */
  reducedMotion = false;
  private shake = 0;
  private jolt = 0;         // a pothole hit, fading        // how hard rough ground rattles the body, for the eye only
  private readonly placeContact = { y: 0 };

  constructor(readonly car: Rig, private terrain: Terrain, private roads: Roads, private seaLevel: number, readonly spec: VehicleSpec = CAR_SPEC) {
    car.root.rotation.order = 'YXZ';
  }

  /** The reference for a re-place at the current pose: the last place's reference while its land is still loading
   *  (this.y is then the old pose's height, which could pick a deck overhead), else the live body height. */
  get retryHeight(): number | undefined { return this.stuck ? (this.inferring(this.x, this.z) ? this.deckReference(this.x, this.z) ?? this.placeReference : this.placeReference) : this.y; }

  place(x: number, z: number, heading: number, referenceY?:number): boolean {
    const isSelf = this instanceof Vehicle;
    const freshWait = isSelf && this.#freshDeckWait, allowWait = isSelf && this.#allowDeckWait, keepRollover = isSelf && this.#keepRollover;
    if (isSelf) { this.#freshDeckWait = false; this.#allowDeckWait = false; this.#keepRollover = false; }
    if (!safePlacement(x, z, heading, this.bounds, this.boundsExtension) || referenceY!==undefined&&!Number.isFinite(referenceY)) return false;
    // Live driving calls place() at the current spot when tiles disappear under the ride; recover instead of freezing off-map.
    // The recovery stays at the car's own height (this.y), so a deck overhead cannot take it.
    if (this instanceof Vehicle && !this.#recovering && this.terrain?.surfaceAt && !this.terrain.surfaceAt(x, z, referenceY ?? this.y) && !this.#awaitingLoad && (this.#hasSafe || this.lastGood || this.trail.length > 0) && Math.hypot(x - this.x, z - this.z) <= 1) {
      this.#recovering = true;
      try {
        if (this.bounds) {
          const b = this.boundsExtension ? nearestBounds(this.x, this.z, this.bounds, this.boundsExtension) : this.bounds;
          const cx = THREE.MathUtils.clamp(this.x, b[0], b[2]);
          const cz = THREE.MathUtils.clamp(this.z, b[1], b[3]);
          const clampedG = this.groundAt(cx, cz, this.y);
          if (this.terrain.surfaceAt(cx, cz, this.y) && clampedG !== null && this.isDryPose(cx, cz, clampedG) && this.place(cx, cz, this.heading, this.y)) return true;
        }
        this.#recovered = false;
        this.respawn();
        return this.#recovered;
      } finally {
        this.#recovering = false;
      }
    }
    const pose = this.placementPose; pose.x = x; pose.z = z; pose.heading = heading; pose.y=referenceY;
    if (this.placementGuard && !this.placementGuard(pose)) return false;
    x = pose.x; z = pose.z; heading = pose.heading;
    if (!safePlacement(x, z, heading, this.bounds, this.boundsExtension) || pose.y!==undefined&&!Number.isFinite(pose.y)) return false;
    // The pose's own reference picks the deck or the land under it, never the old pose's height.
    // A coupled trailer rests on drawn triangles (Towing.ground); sample a towed truck on that same ground.
    const withTow = <T>(y: number, read: () => T): T => {
      if (!this.towLoad || !this.terrain?.withGroundContact) return read();
      const contact = this.placeContact ?? { y: 0 };
      contact.y = y;
      return this.terrain.withGroundContact(contact, read, true);
    };
    const expired = isSelf && this.#retrying && this.#deckWaiting && this.#deckWait >= DECK_WAIT_SECONDS;
    const sampled = withTow(pose.y ?? this.y, () => {
      const land = this.terrain.heightAt(x, z), g = land === null ? null : this.groundAt(x, z, pose.y ?? land);
      const supported = !(this instanceof Vehicle && this.#recovering) || (g !== null && !!this.terrain.surfaceAt(x, z, g) && this.allWheelsSupported(x, z, heading, g));
      const dry = (g === null && !expired) || (g !== null && this.isDryPose(x, z, g));
      return { g, supported, dry };
    });
    const { g, dry } = sampled;
    if (!sampled.supported) return false;
    // A height-free placement (placeAt, or its retry while waiting) on an unbuilt bridge span over water waits up to
    // DECK_WAIT_SECONDS for its deck as for land that is still loading: stuck, no physics, no safe points. Direct
    // place(), explicit heights and recoveries never take this path.
    const waitDeck = isSelf && !dry && !this.#recovering && !this.skipDeckWait && !(allowWait && this.#noDeckWait) && pose.y === undefined
      && (freshWait || (allowWait && this.#deckWait < DECK_WAIT_SECONDS))
      && this.roads.deckHeight(x, z) === null && placementOnSpan(this.roads, x, z);
    if (!dry && !waitDeck) return false;
    this.#heldTouchSpeedLimit = 0;
    this.drift.reset();
    if (!keepRollover) {
      if (this.#rollover.active) { this.roll = 0; this.pitch = 0; }
      this.#rollover.reset();
      this.#lastSlopeF = 0; this.#lastSlopeR = 0;
    }
    this.x = x; this.z = z; this.heading = heading; this.placeReference = pose.y; this.placeInfer = false;
    this.vx = this.vz = this.vy = 0; this.sunk = 0; this.airborne = false;
    this.flightPeak = null;
    if (this.spec.locomotion === 'horse') { this.speed = 0; this.car.resetPose?.(); }
    const keepWait = g === null && this.#retrying && this.#deckWaiting && this.#deckWait < DECK_WAIT_SECONDS;
    this.#deckWaiting = waitDeck || keepWait;
    this.#noDeckWait = freshWait ? this.skipDeckWait : allowWait ? this.#noDeckWait : false;
    if (freshWait || (g !== null && !waitDeck)) { this.#deckWait = 0; this.#waitFallback = null; }
    this.#waterStopped = false;
    if (g !== null && waitDeck) {
      this.y = this.prevGround = g; this.stuck = true; this.#awaitingLoad = true;
    } else if (g !== null) {
      this.y = this.prevGround = g; this.stuck = false;
      this.#awaitingLoad = false;
      this.#safeNow.x = this.#safeBack.x = x;
      this.#safeNow.z = this.#safeBack.z = z;
      this.#safeNow.heading = this.#safeBack.heading = heading;
      this.#safeNow.y = this.#safeBack.y = g;
      this.#hasSafe = true;
    } else { this.stuck = true; this.#awaitingLoad = true; }   // wait for the ground to load
    if (this.car.setTravel) { this.suspension.fill(0); this.landingCompression = 0; }
    withTow(this.y, () => this.captureGround());
    if (this.terrain.cartRoads && g !== null && !waitDeck) {
      this.eraPlacementPending=true;
      // Reset on the same four rough wheel contacts the first step measures, including clamped deck ends.
      const s=this.terrain.surfaceAt(x,z,this.y),along=s?.washboard?this.roads.nearest(x,z,14)?.heading??heading:0;
      const ax=Math.sin(along),az=-Math.cos(along);let sum=0,known=true;
      for(const p of this.groundContacts){
        if(p.height===null){known=false;break;}
        let h=p.height;const sw=this.terrain.surfaceAt(p.x,p.z,this.y);
        if(this.spec.locomotion !== 'horse'&&sw&&sw.kind>0&&sw.roadDist<=sw.halfWidth-.2){h-=potholeDepth(p.x,p.z,potholeDensity(sw.kind,sw.washboard,sw.gravel));if(sw.washboard)h-=washboard(p.x*ax+p.z*az);}
        sum+=h;
      }
      if(known){this.y=this.prevGround=sum/4;this.vy=0;withTow(this.y, () => this.captureGround());}
    }
    this.sync(0);
    this.onPlaced?.();
    if (this.#recovering) this.#recovered = true;
    if (!this.#retrying) this.#waitedThisStep = false;
    return true;
  }

  /** Resume a parked controller without placing or drawing it. Its existing pose is authoritative. */
  resumeAfterParking(travel?: readonly number[], spin?: number): boolean {
    if (this.towLoad && this.terrain.withGroundContact) {
      this.placeContact.y = this.y;
      this.terrain.withGroundContact(this.placeContact, () => this.captureGround(), true);
    } else {
      this.captureGround();
    }
    if (this.groundContacts.some(p => p.height === null)) return false;
    this.prevGround = this.groundContacts.reduce((sum, p) => sum + p.height!, 0) / this.groundContacts.length;
    this.flightPeak = this.airborne ? this.y : null;
    this.acc = 0; this.stuck = false; if (spin !== undefined) this.spin = spin;
    if (travel) for (let i = 0; i < this.suspension.length; i++) this.suspension[i] = travel[i] ?? 0;
    return true;
  }

  /** A new start (a new day): where the car went before no longer counts, so R cannot lead back to yesterday's road. */
  resetControlHistory(): void { this.touchRoad = null; this.junctionClear = 0; this.roadHeading = null; this.helpYaw = this.lightHelpYaw = 0; }
  resetVisit(): void { this.trail.length = 0; this.lastGood = null; this.#hasSafe = false; this.#waterStopped = false; this.#awaitingLoad = true; this.#deckWaiting = false; this.#deckWait = 0; this.#waitFallback = null; this.#noDeckWait = false; this.touchRoad = null; this.junctionClear = 0; this.helpYaw = this.lightHelpYaw = 0; this.sunk = 0; this.flightPeak = null; }

  restart(x: number, z: number, heading: number): boolean {
    const priorDry: VehiclePlacement | null = !this.stuck && !this.#awaitingLoad && !this.#waterStopped && this.sunk === 0
      ? { x: this.x, z: this.z, heading: this.heading, y: this.y } : null;
    const prevTrail = this.trail.slice(), prevGood = this.lastGood, prevSafe = this.#hasSafe;
    const prevStopped = this.#waterStopped, prevAwaiting = this.#awaitingLoad;
    const prevWaiting = this.#deckWaiting, prevWait = this.#deckWait, prevFallback = this.#waitFallback, prevNoWait = this.#noDeckWait;
    this.trail.length = 0; this.lastGood = null; this.#hasSafe = false; this.#waterStopped = false; this.#awaitingLoad = true; this.#deckWaiting = false; this.#deckWait = 0; this.#waitFallback = null; this.#noDeckWait = false;
    const placed = this.placeAt(x, z, heading);
    if (!placed) {
      this.trail.push(...prevTrail); this.lastGood = prevGood; this.#hasSafe = prevSafe;
      this.#waterStopped = prevStopped; this.#awaitingLoad = prevAwaiting;
      this.#deckWaiting = prevWaiting; this.#deckWait = prevWait; this.#waitFallback = prevFallback; this.#noDeckWait = prevNoWait;
      return false;
    }
    if (this.stuck) this.#waitFallback = priorDry ?? prevFallback;
    return true;
  }

  /** A placement that gives no height (a ?at= link, a visit start, a mailbox start, a restart). The car takes a deck
   *  only where the point lies on a span that carries its nearest road, the respawn rule; elsewhere it stands on land. */
  placeAt(x: number, z: number, heading: number): boolean {
    this.#freshDeckWait = true;
    const placed = this.place(x, z, heading, this.deckReference(x, z));
    if (placed && this.placeReference === undefined) { this.placeInfer = true; this.inferX = this.x; this.inferZ = this.z; }
    return placed;
  }
  /** Hold the car where it is while it waits for the first pedal. A placeAt placement keeps asking for its deck until
   *  one answers: coarse land arrives (and the car stands on it) before the banks' fine land builds the deck. */
  parkedPlace(x: number, z: number, heading: number, y: number): boolean {
    // A car that was still waiting for its land at the start of the step had no standing height: y is an old body
    // height that could take a deck overhead. That step's own retry placed it; there is nothing to hold.
    if (this.#waitedThisStep) return false;
    const infer = this.inferring(x, z), deck = infer ? this.deckReference(x, z) : undefined;
    const placed = this.place(x, z, heading, deck ?? y);
    this.placeInfer = infer && deck === undefined;
    return placed;
  }
  /** Place again where the car is, as while land loads, keeping how the height was chosen. */
  retryPlace(): boolean {
    const infer = this.inferring(this.x, this.z), deck = infer ? this.deckReference(this.x, this.z) : undefined;
    this.#allowDeckWait = infer;
    this.#keepRollover = this.#rollover.active;
    try {
      const placed = this.place(this.x, this.z, this.heading, deck ?? this.retryHeight);
      this.placeInfer = infer && deck === undefined;
      return placed;
    } finally {
      this.#keepRollover = false;
    }
  }
  /** Shift the ride clear of an animal or obstacle without uprighting a rolled-over car. */
  nudge(x: number, z: number, heading = this.heading, referenceY = this.y): boolean {
    this.#keepRollover = this.#rollover.active;
    try {
      return this.place(x, z, heading, referenceY);
    } finally {
      this.#keepRollover = false;
    }
  }
  private deckReference(x: number, z: number): number | undefined { return placementDeckReference(this.roads, x, z); }

  /** Hold a sunk ride at rest in water until an explicit reset returns it to dry land. */
  stopInWater(): void {
    this.vx = this.vz = this.vy = this.speed = 0;
    this.flightPeak = null;
    if (this.#rollover.active) { this.roll = 0; this.pitch = 0; }
    this.#rollover.reset();
    this.#waterStopped = true;
  }

  /** Put a rolled-over car back upright on its wheels at the same spot when dry, supported and allowed by placementGuard; returns false to fall back to respawn(). */
  flipUpright(): boolean {
    if (!this.#rollover.active) return false;
    if (!safePlacement(this.x, this.z, this.heading, this.bounds, this.boundsExtension)) return false;
    if (!this.terrain.surfaceAt(this.x, this.z, this.y)) return false;
    const land = this.terrain.heightAt(this.x, this.z);
    const g0 = land === null ? null : this.groundAt(this.x, this.z, this.y);
    if (g0 === null || !this.isDryPose(this.x, this.z, g0)) return false;
    let x = this.x, z = this.z, heading = this.heading, g = g0;
    if (this.placementGuard) {
      const pose: VehiclePlacement = { x, z, heading, y: g };
      if (!this.placementGuard(pose)) return false;
      if (Math.hypot(pose.x - this.x, pose.z - this.z) > 1.5) return false;
      x = pose.x; z = pose.z; heading = pose.heading;
      if (!safePlacement(x, z, heading, this.bounds, this.boundsExtension)) return false;
      if (!this.terrain.surfaceAt(x, z, pose.y ?? g)) return false;
      const guardedLand = this.terrain.heightAt(x, z);
      const guardedG = guardedLand === null ? null : this.groundAt(x, z, pose.y ?? guardedLand);
      if (guardedG === null || !this.isDryPose(x, z, guardedG)) return false;
      g = guardedG;
    }
    const fx = Math.sin(heading), fz = -Math.cos(heading), rx = Math.cos(heading), rz = Math.sin(heading);
    const hl = this.spec.wheelbase / 2, hw = this.spec.track / 2, rearHW = (this.spec.rearTrack ?? this.spec.track) / 2;
    const fl = this.groundAt(x + fx * hl - rx * hw, z + fz * hl - rz * hw, g);
    const fr = this.groundAt(x + fx * hl + rx * hw, z + fz * hl + rz * hw, g);
    const rl = this.groundAt(x - fx * hl - rx * rearHW, z - fz * hl - rz * rearHW, g);
    const rr = this.groundAt(x - fx * hl + rx * rearHW, z - fz * hl + rz * rearHW, g);
    if (fl === null || fr === null || rl === null || rr === null) return false;
    const ground = (fl + fr + rl + rr) / 4;
    const avgTrack = this.spec.rearTrack === undefined ? this.spec.track : (this.spec.track + this.spec.rearTrack) / 2;
    this.x = x; this.z = z; this.heading = heading;
    this.#rollover.flipUpright();
    if (this.drift.active) this.drift.reset();
    this.vx = this.vz = this.vy = this.speed = 0;
    this.steerAngle = 0;
    this.airborne = false;
    this.flightPeak = null;
    this.sunk = 0;
    this.y = this.prevGround = ground;
    this.pitch = this.#lastSlopeF = Math.atan2((fl + fr) / 2 - (rl + rr) / 2, this.spec.wheelbase);
    this.roll = this.#lastSlopeR = Math.atan2((fr + rr) / 2 - (fl + rl) / 2, avgTrack);
    this.lean.set(0, 0);
    this.bodyLean.set(0, 0);
    this.shake = 0;
    this.jolt = 0;
    this.captureGround();
    this.sync(0);
    return true;
  }

  /** Save and restore ES private recovery state so fleet rollbacks never leak trial poses. */
  checkpointHidden(): { save(): void; restore(): void } {
    let sx = 0, sz = 0, sh = 0, bx = 0, bz = 0, bh = 0, has = false, stopped = false, awaiting = true;
    let waiting = false, wait = 0, waited = false, fallback: VehiclePlacement | null = null, noWait = false;
    let sy: number | undefined, by: number | undefined;
    let rollSnap = this.#rollover.checkpoint(), savedSlopeF = 0, savedSlopeR = 0;
    return {
      save: () => {
        sx = this.#safeNow.x; sz = this.#safeNow.z; sh = this.#safeNow.heading; sy = this.#safeNow.y;
        bx = this.#safeBack.x; bz = this.#safeBack.z; bh = this.#safeBack.heading; by = this.#safeBack.y;
        has = this.#hasSafe; stopped = this.#waterStopped; awaiting = this.#awaitingLoad;
        waiting = this.#deckWaiting; wait = this.#deckWait; waited = this.#waitedThisStep; fallback = this.#waitFallback; noWait = this.#noDeckWait;
        rollSnap = this.#rollover.checkpoint(); savedSlopeF = this.#lastSlopeF; savedSlopeR = this.#lastSlopeR;
      },
      restore: () => {
        this.#safeNow.x = sx; this.#safeNow.z = sz; this.#safeNow.heading = sh; this.#safeNow.y = sy;
        this.#safeBack.x = bx; this.#safeBack.z = bz; this.#safeBack.heading = bh; this.#safeBack.y = by;
        this.#hasSafe = has; this.#waterStopped = stopped; this.#awaitingLoad = awaiting;
        this.#deckWaiting = waiting; this.#deckWait = wait; this.#waitedThisStep = waited; this.#waitFallback = fallback; this.#noDeckWait = noWait;
        this.#rollover.restore(rollSnap); this.#lastSlopeF = savedSlopeF; this.#lastSlopeR = savedSlopeR;
      },
    };
  }

  /** Dry ground for a pose standing at g. A deck counts only where it is the ground the pose stands on (g), so a
   *  deck overhead does not make the river under it dry. */
  private isDryPose(x: number, z: number, g: number | null): boolean {
    if (g === null) return false;
    const s = this.terrain.surfaceAt(x, z, g), deck = this.roads.deckHeight(x, z);
    const onDeck = s?.deck === true || (deck !== null && Math.abs(g - deck) < .02);
    const coverClass = this.terrain.coverAt?.(x, z) ?? 0;
    const slope = coverClass === WATER_COVER_CLASS ? localGroundSlope(x, z, (px, pz) => this.groundAt(px, pz, g)) : 0;
    return isDryGround({ ground: g, surface: s, onDeck, seaLevel: this.seaLevel, coverClass, slope });
  }

  private allWheelsSupported(x: number, z: number, heading: number, y: number): boolean {
    const fx = Math.sin(heading), fz = -Math.cos(heading), rx = Math.cos(heading), rz = Math.sin(heading);
    const probe = this.spec.contactPlane ? { y } : null;
    for (let i = 0; i < 4; i++) {
      const a = (i < 2 ? 1 : -1) * this.spec.wheelbase / 2;
      const b = (i % 2 ? 1 : -1) * (i < 2 ? this.spec.track : this.spec.rearTrack ?? this.spec.track) / 2;
      const wx = x + fx * a + rx * b, wz = z + fz * a + rz * b;
      const wh = probe ? this.terrain.withContactHeight(probe, () => this.groundAt(wx, wz, y)) : this.groundAt(wx, wz, y);
      if (wh === null) return false;
    }
    return true;
  }

  /** A recovery placement: only on loaded, dry ground, judged at the candidate's own reference height. */
  private tryDryPlace(x: number, z: number, heading: number, referenceY?: number): boolean {
    if (!safePlacement(x, z, heading, this.bounds, this.boundsExtension)) return false;
    if (!this.terrain.surfaceAt(x, z, referenceY)) return false;
    const land = this.terrain.heightAt(x, z), g = land === null ? null : this.groundAt(x, z, referenceY ?? land);
    if (!this.isDryPose(x, z, g)) return false;
    const wasRecovering = this.#recovering;
    this.#recovering = true;
    try { return this.place(x, z, heading, referenceY); }
    finally { this.#recovering = wasRecovering; }
  }

  /**
   * Put the car back on the road it came along, a good way back from where it went wrong. Each further call goes
   * further back, so one bad spot cannot trap the car. (The first version put the car on the nearest road point:
   * at the end of a road that was the end itself, and the car fell straight off again.)
   */
  respawn() {
    let back = 0;
    while (this.trail.length > 1 && back < 45) {
      const a = this.trail.pop()!, b = this.trail[this.trail.length - 1];
      back += Math.hypot(a.x - b.x, a.z - b.z);
    }
    while (this.trail.length > 0) {
      const crumb = this.trail[this.trail.length - 1];
      if (this.inside(crumb.x, crumb.z, 30) && this.tryDryPlace(crumb.x, crumb.z, this.inward(crumb.x, crumb.z, crumb.heading), crumb.y)) return;
      this.trail.pop();
    }
    // Recovery can turn the car around to point it back into the map.
    // Use an open two-way road when there is no recorded trail.
    const recoveryRoad = (r: Road) => r.kind <= 3 && !r.bridge && r.startDirection === undefined;
    const hit = this.roads.nearest(this.x, this.z, 900, recoveryRoad) ?? null;
    if (hit && this.inside(hit.x, hit.z, 60) && this.tryDryPlace(hit.x, hit.z, this.inward(hit.x, hit.z, hit.heading), this.fallbackReference(hit))) return;
    if (this.lastGood && this.tryDryPlace(this.lastGood.x, this.lastGood.z, this.inward(this.lastGood.x, this.lastGood.z, this.lastGood.heading), this.lastGood.y)) return;
    if (this.#hasSafe) {
      if (this.tryDryPlace(this.#safeBack.x, this.#safeBack.z, this.inward(this.#safeBack.x, this.#safeBack.z, this.#safeBack.heading), this.#safeBack.y)) return;
      if (this.tryDryPlace(this.#safeNow.x, this.#safeNow.z, this.inward(this.#safeNow.x, this.#safeNow.z, this.#safeNow.heading), this.#safeNow.y)) return;
    }
    if (this.bounds) {
      const b = this.boundsExtension ? nearestBounds(this.x, this.z, this.bounds, this.boundsExtension) : this.bounds;
      const mx = safeClampMargin(b[0], b[2], 300), mz = safeClampMargin(b[1], b[3], 300);
      const cx = THREE.MathUtils.clamp(this.x, b[0] + mx, b[2] - mx), cz = THREE.MathUtils.clamp(this.z, b[1] + mz, b[3] - mz);
      for (const radius of [2000, 8000]) {
        const near = this.roads.nearest(cx, cz, radius, recoveryRoad);
        if (near && this.tryDryPlace(near.x, near.z, this.inward(near.x, near.z, near.heading), this.fallbackReference(near))) return;
      }
    }
    const wide = this.roads.nearest(this.x, this.z, 8000, recoveryRoad)
      ?? this.roads.nearest(this.x, this.z, 8000, (r) => r.kind <= 5 && !r.bridge && r.startDirection === undefined);
    if (wide && this.tryDryPlace(wide.x, wide.z, this.inward(wide.x, wide.z, wide.heading), this.fallbackReference(wide))) return;
    if (wide) {
      const wideLand = this.terrain.heightAt(wide.x, wide.z);
      const wideG = wideLand === null ? null : this.groundAt(wide.x, wide.z, this.fallbackReference(wide) ?? wideLand);
      if (!this.isDryPose(wide.x, wide.z, wideG)
        && nearestDryOnRoad(wide, (px, pz, heading) => this.inside(px, pz, 2) && this.tryDryPlace(px, pz, this.inward(px, pz, heading)))) return;
    }
    // Nowhere dry to return to: stop the ride instead of rolling on water or void tiles.
    this.stopInWater();
  }

  private clampBounds(): void {
    this.atEdge = false;
    if (!this.bounds) return;
    const [x0, z0, x1, z1] = this.boundsExtension
      ? nearestBounds(this.x, this.z, this.bounds, this.boundsExtension) : this.bounds;
    let clamped = false;
    if (this.x < x0) { this.x = x0; clamped = true; this.atEdge = this.vx < 0; this.vx = Math.max(this.vx, 0); }
    if (this.x > x1) { this.x = x1; clamped = true; this.atEdge = this.atEdge || this.vx > 0; this.vx = Math.min(this.vx, 0); }
    if (this.z < z0) { this.z = z0; clamped = true; this.atEdge = this.atEdge || this.vz < 0; this.vz = Math.max(this.vz, 0); }
    if (this.z > z1) { this.z = z1; clamped = true; this.atEdge = this.atEdge || this.vz > 0; this.vz = Math.min(this.vz, 0); }
    // Hitting the wall stops the car, as a barricade would: it does not slide along it.
    if (this.atEdge) { this.drift.hit(this.x, this.z); this.vx *= 0.2; this.vz *= 0.2; }
    if (clamped) {
      const edgeG = this.groundAt(this.x, this.z);
      if (edgeG !== null && this.y < edgeG) { this.y = edgeG; if (this.vy < 0) this.vy = 0; }
    }
  }

  private fallbackReference(hit: RoadHit): number | undefined { return spanDeckReference(this.roads, hit); }

  private inside(x: number, z: number, margin: number): boolean {
    const b = this.bounds;
    if (this.boundsExtension) return insidePlayable(x, z, b, this.boundsExtension, margin);
    return !b || (x > b[0] + margin && x < b[2] - margin && z > b[1] + margin && z < b[3] - margin);
  }

  /** Near the edge of the map, face the car back toward the middle. */
  private inward(x: number, z: number, heading: number): number {
    const b = this.bounds;
    if (!b || this.inside(x, z, 350)) return heading;
    const toX = (b[0] + b[2]) / 2 - x, toZ = (b[1] + b[3]) / 2 - z;
    return Math.sin(heading) * toX - Math.cos(heading) * toZ < 0 ? heading + Math.PI : heading;
  }

  private readonly hoofGround = (x: number, z: number) => this.groundAt(x, z);
  private readonly launchGround = (x: number, z: number, y: number) => this.groundAt(x, z, y);

  private groundAt(x: number, z: number, referenceY=this.y): number | null {
    const deck = this.roads.deckHeight(x, z);
    // A narrow timber deck can sit below an unrelated coarse bank triangle.
    // Hooves follow the actual road deck, not that bank's interpolation.
    // Filled timber-side abutments meet drawn land, which may differ from the decoded coarse sample.
    const apron = this.terrain.bridgeApproaches?.apronHeight(x, z) ?? null;
    if (apron !== null && this.reach(apron,referenceY)) return this.reach(deck,referenceY) ? Math.max(deck,apron) : apron;
    if (this.spec.locomotion === 'horse' && this.reach(deck,referenceY)) return deck;
    const sampled = this.terrain.heightAt(x, z,referenceY);
    // Hooves stand on mesh triangles, not the decoded sample: a wheel can hide a small interpolation gap; a sole cannot.
    // The tile comes from the LOD selection (meshContactAt), never from what the camera happens to see, so turning
    // the view cannot change the ground under a hoof. Site decks and bridges keep their own height.
    const drawn = this.spec.locomotion === 'horse' && !this.terrain.surfaceAt(x, z,referenceY)?.deck ? this.horseMesh(x, z) : null;
    const g = drawn ?? sampled;
    if (g === null) return null;
    return this.reach(deck,referenceY) ? Math.max(deck, g) : g;
  }
  private reach(deck: number | null, referenceY: number): deck is number { return deckCounts(deck, referenceY, this.terrain.cartRoads); }

  private readonly meshProbe = { height: 0, source: 0, drawn: false };
  private horseMesh(x: number, z: number): number | null {
    if (this.terrain.meshContactAt) return this.terrain.meshContactAt(x, z, this.meshProbe) ? this.meshProbe.height : null;
    return this.terrain.meshHeightAt(x, z, true);
  }

  private captureGround(): void {
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading), rx = Math.cos(this.heading), rz = Math.sin(this.heading);
    this.groundContacts.forEach((p, i) => {
      const a = (i < 2 ? 1 : -1) * this.spec.wheelbase / 2, b = (i % 2 ? 1 : -1) * (i < 2 ? this.spec.track : this.spec.rearTrack ?? this.spec.track) / 2;
      p.x = this.x + fx * a + rx * b; p.z = this.z + fz * a + rz * b;
      // A long axle can be over 25 cm uphill from the centre even on the slip's shallow slope.
      // Judge a deck against the body plane at that axle, keeping the same 25 cm underside guard.
      p.y = this.spec.contactPlane ? this.y + this.spec.contactPlane * (Math.sin(this.pitch) * a + Math.sin(this.roll) * b) : this.y;
      p.height = this.spec.contactPlane ? this.terrain.withContactHeight(p, () => this.groundAt(p.x, p.z,p.y)) : this.groundAt(p.x, p.z,p.y);
    });
    this.contactBody.y = this.y;
    this.contactsReady = true;
    if(this.car.setTravel)this.cacheTravelPlane();
  }

  private correctGround(): void {
    if (this.contactsReady) {
      let correction = 0, known = true;
      // Asked again as the body stood when it sampled: a deck counts as ground only for a body near its height, so
      // the same spot reads differently once the car has risen or fallen. That is the car's motion, not new land.
      this.terrain.withContactHeight(this.contactBody, () => {
        for (const p of this.groundContacts) {
          const now = this.spec.contactPlane ? this.terrain.withContactHeight(p, () => this.groundAt(p.x, p.z,p.y)) : this.groundAt(p.x, p.z,p.y);
          if (now === null || p.height === null) known = false;
          else correction += (now - p.height) / 4;
        }
      });
      // Heights changed at the SAME world positions. This is new ground data, not velocity.
      // Rebase both the body and its previous contact height, preserving any real flight velocity.
      if (known && Math.abs(correction) > 1e-6) {
        this.y += correction; this.prevGround += correction;
        if (this.flightPeak !== null) this.flightPeak += correction;
      }
    }
    this.captureGround();
  }

  private readonly savedContacts = this.groundContacts.map(p => ({ ...p }));
  private savedReady = false; private savedY = 0; private savedPrevious = 0;
  private savedFlightPeak: number | null = null;
  private readonly restoreContacts = () => {
    for (let i = 0; i < 4; i++) Object.assign(this.groundContacts[i], this.savedContacts[i]);
    this.contactsReady = this.savedReady; this.contactBody.y = this.savedY; this.prevGround = this.savedPrevious;
    this.flightPeak = this.savedFlightPeak;
    this.correctGround();
  };
  /** Reusable contact checkpoint, requested only by an attached towing body. */
  checkpointGround(): () => void {
    for (let i = 0; i < 4; i++) Object.assign(this.savedContacts[i], this.groundContacts[i]);
    this.savedReady = this.contactsReady; this.savedY = this.contactBody.y; this.savedPrevious = this.prevGround;
    this.savedFlightPeak = this.flightPeak;
    return this.restoreContacts;
  }

  private updateDt = 0;
  private updateInput: Input | null = null;
  private updateAfter: (() => void) | undefined = undefined;
  private readonly runUpdate = () => { this.updateBody(this.updateDt, this.updateInput!, this.updateAfter); };

  update(dt: number, input: Input, afterStep?: () => void) {
    if (this.towLoad && this.terrain.withGroundContact) {
      this.updateDt = dt; this.updateInput = input; this.updateAfter = afterStep;
      try { this.terrain.withGroundContact(this, this.runUpdate, true); }
      finally { this.updateInput = null; this.updateAfter = undefined; }
      return;
    }
    this.updateBody(dt, input, afterStep);
  }

  private updateBody(dt: number, input: Input, afterStep?: () => void) {
    if (!input.touch || !this.strongHelp || !this.touchSpeedLimit || input.throttle <= 0 || this.airborne || this.stuck) this.#heldTouchSpeedLimit = 0;
    this.#waitedThisStep = this.stuck;
    if (this.stuck) {
      this.#retrying = true;
      try {
        // The retry's own height, not the old body height (which could take a deck overhead).
        const reference = this.retryHeight;
        if (this.#deckWaiting && Number.isFinite(dt) && dt > 0) this.#deckWait += Math.min(dt, 0.1);
        if (!this.retryPlace()) {
          const land = this.terrain.heightAt(this.x, this.z);
          if (land !== null || this.#deckWaiting) {
            const fallback = this.#waitFallback;
            this.stuck = false;
            this.#deckWaiting = false;
            this.#waitFallback = null;
            this.placeInfer = false;
            this.respawn();
            if (this.#waterStopped && fallback) {
              if (this.tryDryPlace(fallback.x, fallback.z, fallback.heading, fallback.y)) return;
              if (this.terrain.heightAt(fallback.x, fallback.z) === null && this.place(fallback.x, fallback.z, fallback.heading, fallback.y)) return;
            }
            if (this.#waterStopped) {
              // Stand at the ground the retry asked for: the old body height could take a deck overhead.
              const gNow = land !== null ? this.groundAt(this.x, this.z, reference ?? land) : null;
              if (gNow !== null) this.y = gNow;
              this.prevGround = this.y; this.airborne = false; this.#awaitingLoad = false;
              this.captureGround(); this.sync(0);
            }
          }
        }
      } finally { this.#retrying = false; }
      return;
    }
    // Advance physics by whole fixed steps.
    const here = this.roads.nearest(this.x, this.z, 9, (r) => r.kind <= 3);
    this.roadHeading = here && here.dist < here.road.halfWidth + 1 ? here.heading : null;
    if (input.touch && this.strongHelp && here && here.dist <= here.road.halfWidth) {
      this.touchRoad = forwardTangent(here.road, here.seg, here.t, this.heading, Math.max(3, Math.abs(this.speed) * 0.3));
      this.drivingHelp ??= DrivingHelp.for(this.roads);
      this.junctionClear = this.drivingHelp.clear(this.x, this.z);
    } else { this.touchRoad = null; this.junctionClear = 0; }
    if (input.guide) {
      this.acc += dt;
      while (this.acc >= STEP) {
        if (this.guidedStep(input.guide, afterStep)) { this.acc = 0; break; }
        this.acc -= STEP;
      }
      this.sync(dt);
      return;
    }
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) { this.step(STEP, this.beforeStep ? this.beforeStep(STEP, input) : input); afterStep?.(); this.acc -= STEP; }
    this.sync(dt);
  }

  private surfaceType(s: Surface, onRoad: boolean) {
    return this.terrain.cartRoads && onRoad ? (s.washboard ? SURFACES.washboard : s.kind === 4 ? SURFACES.track : SURFACES.gravel) : s.deck && s.kind===9 ? SURFACES.concrete : onRoad ? (s.kind <= 2 || s.kind === 9 || s.kind === 13 ? SURFACES.paved : s.washboard ? SURFACES.washboard : s.rough ? SURFACES.rough : s.kind === 12 ? SURFACES.grass : s.kind === 3 || s.kind >= 8 || s.gravel ? SURFACES.gravel : s.kind === 5 ? SURFACES.trail : SURFACES.track)
      : s.mineral ? SURFACES.gravel : s.lotAsphalt ? SURFACES.paved : s.lotGravel ? SURFACES.gravel : s.canopy > 1.6 ? SURFACES.brush : SURFACES.grass;
  }

  private rememberRoad(vf: number) {
    this.lastGood = { x: this.x, z: this.z, heading: this.heading, y:this.y };
    const tip = this.trail[this.trail.length - 1];
    if (!tip || Math.hypot(tip.x - this.x, tip.z - this.z) > 8) {
      this.trail.push({ x: this.x, z: this.z, heading: vf < 0 ? this.heading + Math.PI : this.heading, y:this.y });
      if (this.trail.length > 80) this.trail.shift();
    }
  }

  private rememberSafe() {
    if (!this.#hasSafe) {
      this.#safeNow.x = this.#safeBack.x = this.x;
      this.#safeNow.z = this.#safeBack.z = this.z;
      this.#safeNow.heading = this.#safeBack.heading = this.heading;
      this.#safeNow.y = this.#safeBack.y = this.y;
      this.#hasSafe = true;
    } else if (Math.hypot(this.x - this.#safeNow.x, this.z - this.#safeNow.z) >= 12) {
      this.#safeBack.x = this.#safeNow.x; this.#safeBack.z = this.#safeNow.z; this.#safeBack.heading = this.#safeNow.heading; this.#safeBack.y = this.#safeNow.y;
      this.#safeNow.x = this.x; this.#safeNow.z = this.z; this.#safeNow.heading = this.heading; this.#safeNow.y = this.y;
    }
  }

  /** A motor constrained to a path. Gate and contact handlers see every
   * substep and can move struck objects. Their impulses cannot push the
   * motor off its track. Manual input drops the constraint immediately. */
  private guidedStep(guide: Guide, afterStep?: () => void) {
    const { x, y, z, heading } = this;
    const p = guide(this, STEP, this.hoofGround);
    const distance = Math.hypot(p.x - x, p.y - y, p.z - z);
    const scale = distance > 0 ? p.speed / distance : 0;
    const vx = (p.x - x) * scale, vz = (p.z - z) * scale;
    this.airborne = false;
    this.vy = 0;
    this.prevGround = p.y;
    this.pitch += (Math.atan2(p.y - y, Math.hypot(p.x - x, p.z - z)) - this.pitch) * .1;
    this.roll *= .9;
    const turn = Math.atan2(Math.sin(p.heading - heading), Math.cos(p.heading - heading));
    this.steerAngle = THREE.MathUtils.clamp(Math.atan2(turn * this.spec.wheelbase, distance), -this.spec.maxSteer, this.spec.maxSteer);
    this.spin += distance / this.spec.wheelRadius;
    this.lean.set(0, turn * p.speed / STEP);
    this.shake = 0;
    this.x = p.x; this.y = p.y; this.z = p.z; this.heading = p.heading;
    this.vx = vx; this.vz = vz; this.speed = p.speed;
    this.beforeClamp?.(x, z, p.x, p.z, vx, vz, p.heading, p.speed);
    this.roads.guardrails?.block(this, STEP);
    afterStep?.();
    this.x = p.x; this.y = p.y; this.z = p.z; this.heading = p.heading;
    this.vx = vx; this.vz = vz; this.speed = p.speed;
    const surface = this.terrain.surfaceAt(this.x, this.z, this.y);
    if (surface && this.inside(this.x, this.z, 0)) {
      const onRoad = surface.deck || surface.kind > 0 && surface.roadDist <= surface.halfWidth + .4;
      this.surfaceName = this.surfaceType(surface, onRoad).name;
      if (onRoad && p.speed > 2 && this.isDryPose(this.x, this.z, this.y)) {
        this.rememberRoad(p.speed);
        if (this.y >= this.seaLevel + SEA_SURFACE_MARGIN) this.rememberSafe();
      }
    }
    return p.endFrame;
  }

  private step(dt: number, input: Input) {
    this.#heldTouchSpeedLimit = 0;
    this.helpYaw = this.lightHelpYaw = 0;
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading);   // forward
    const rx = Math.cos(this.heading), rz = Math.sin(this.heading);    // right
    let s: Surface | null = this.terrain.surfaceAt(this.x, this.z, this.y);
    if (!s) {
      if (this.bounds) {
        this.clampBounds();
        s = this.terrain.surfaceAt(this.x, this.z, this.y);
      }
      if (!s) {
        // Off known land: treat the void as deep sea so the ride sinks and returns to safe ground.
        const seaFloor = unknownGroundHeight(this.seaLevel);
        this.drift.hit(this.x, this.z);
        if (this.#waterStopped) {
          this.vx = this.vz = this.vy = this.speed = 0;
          const postG = this.groundAt(this.x, this.z);
          if (postG !== null && this.y < postG) this.y = postG;
          this.prevGround = this.y; this.airborne = false;
          return;
        }
        this.vx *= 1 - Math.min(1, 3 * dt); this.vz *= 1 - Math.min(1, 3 * dt);
        this.x += this.vx * dt; this.z += this.vz * dt;
        if (this.bounds) this.clampBounds();
        this.vy -= G * dt;
        this.y += this.vy * dt;
        if (this.y < seaFloor) { this.y = seaFloor; this.vy = 0; }
        const postG = this.groundAt(this.x, this.z);
        if (postG !== null && this.y < postG) { this.y = postG; if (this.vy < 0) this.vy = 0; }
        this.prevGround = postG ?? seaFloor;
        this.airborne = this.y > this.prevGround + 0.05;
        this.speed = this.vx * fx + this.vz * fz;
        this.sunk += dt;
        if (this.sunk > WATER_SINK_SECONDS) this.respawn();
        return;
      }
    }
    this.#awaitingLoad = false;
    const siteDeck=s.deck===true;
    // A wharf or slip ramp turns the road help off; a road bridge and its approaches keep it.
    const helpOff=siteDeck&&s.roadDeck!==true;
    const onDeck = siteDeck || this.reach(this.roads.deckHeight(this.x, this.z),this.y);
    this.correctGround();

    // Wheel contact heights give the attitude of the body.
    const hw = this.spec.track / 2, hl = this.spec.wheelbase / 2;
    // Each wheel sits in whatever the road has under it: a pothole, or the trough of a washboard ridge.
    const along = s.washboard ? this.roads.nearest(this.x, this.z, 14)?.heading ?? this.heading : 0;
    const ax = Math.sin(along), az = -Math.cos(along);
    let deepest = 0;
    let contact = 0;
    let missing = 0;
    let wet = 0, wetSide = 0;   // metres of water under the wheels, and right minus left
    this.wheelWater.fill(0);
    const h = (a: number, b: number) => {
      const wx = this.x + fx * a + rx * b, wz = this.z + fz * a + rz * b;
      const wheel = contact;
      const g = this.groundContacts[contact++].height;
      if (g === null) { missing++; return unknownGroundHeight(this.seaLevel); }
      if (this.spec.locomotion === 'horse') return g;
      const sw = this.terrain.surfaceAt(wx, wz,this.y);
      if (!sw || sw.kind === 0 || sw.roadDist > sw.halfWidth - 0.2) return g;
      let d = sw.rough ? potholeDepth(wx, wz, potholeDensity(sw.kind, sw.washboard, sw.gravel, true), ROUGH_DEPTH)
        : potholeDepth(wx, wz, potholeDensity(sw.kind, sw.washboard, sw.gravel));
      if (d > deepest) deepest = d;
      if (sw.washboard) d += washboard(wx * ax + wz * az);
      const water = puddleDip(wx, wz);
      if (water > 0) { d += water; wet += water; wetSide += b > 0 ? water : -water; this.wheelWater[wheel] = water; }
      return g - d;
    };
    const rearHW = (this.spec.rearTrack ?? this.spec.track) / 2;
    const fl = h(hl, -hw), fr = h(hl, hw), rl = h(-hl, -rearHW), rr = h(-hl, rearHW);
    const ground = (fl + fr + rl + rr) / 4;
    if(this.terrain.cartRoads&&this.eraPlacementPending){this.y=this.prevGround=ground;this.vy=0;this.airborne=false;this.eraPlacementPending=false;}
    const slopeF = Math.atan2((fl + fr) / 2 - (rl + rr) / 2, this.spec.wheelbase);   // nose up is positive
    const slopeR = Math.atan2((fr + rr) / 2 - (fl + rl) / 2, (this.spec.rearTrack === undefined ? this.spec.track : (this.spec.track + this.spec.rearTrack) / 2));       // right side up is positive
    this.#lastSlopeF = slopeF;
    this.#lastSlopeR = slopeR;

    const onRoad = onDeck || (s.kind > 0 && s.roadDist <= s.halfWidth + 0.4);
    if (this.#waterStopped) {
      const coverNow = this.terrain.coverAt?.(this.x, this.z) ?? 0;
      const slopeNow = coverNow === WATER_COVER_CLASS ? localGroundSlope(this.x, this.z, this.hoofGround) : 0;
      if ((!onDeck && missing >= 2) || isSurfaceWet({ onDeck, onRoad, ground: s.ground, canopy: s.canopy, water: s.water, waterLimit: s.waterLimit, mineral: s.mineral, y: this.y, seaLevel: this.seaLevel, coverClass: coverNow, slope: slopeNow })) {
        const centreG = this.groundAt(this.x, this.z);
        const holdY = centreG !== null ? Math.max(ground, centreG) : ground;
        this.vx = this.vz = this.vy = this.speed = 0;
        this.y = holdY; this.prevGround = holdY; this.airborne = false;
        return;
      }
      this.#waterStopped = false;
    }
    const surf = this.surfaceType(s, onRoad);
    this.surfaceName = surf.name;
    const roadGripFn = getTerrainRoadGrip(this.terrain);
    const onBridge = !!s.bridge || (onDeck && !helpOff);
    const roadKind = s.deckRoadKind ?? s.kind;
    const snowGrip = roadGripFn
      ? roadGripFn(onRoad, onBridge, slopeF, slopeR, fx, fz, rx, rz, input.touch, roadKind)
      : winterRoadGrip(this.terrain.uniforms?.winterCover, onRoad && !onDeck, input.touch);

    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz;
    const headingBefore = this.heading;
    let lateralGrip = 0;

    // Only a crest in the actual path can start a flight. Contact corrections just move the body.
    this.prevGround = ground;
    let launch: number | null = null;
    let centre: number | null = null;
    const ramp = helpOff || onRoad && !onDeck && s.kind >= 8 && s.kind <= 10;
    const acrossLedge = Math.max(fl, fr, rl, rr) - Math.min(fl, fr, rl, rr) >= LEDGE_DROP;
    const travelSpeed = Math.hypot(this.vx, this.vz);
    if (!this.airborne && missing === 0 && travelSpeed > .05 && (travelSpeed > 3 || acrossLedge) && this.spec.locomotion !== 'horse') {
      // On a built ramp, the leading axle loses support before the body reaches the lip.
      centre = this.groundAt(this.x, this.z);
      if (ramp) {
        const reach = hl / travelSpeed;
        const x = this.x + reach * this.vx, z = this.z + reach * this.vz;
        const grade = Math.sin(this.pitch) * vf / travelSpeed + Math.sin(this.roll) * vl / travelSpeed;
        const referenceY = Math.max(this.y, s.ground) + Math.max(0, grade * hl);
        launch = crestVelocity(this.launchGround, x, z, this.vx, this.vz, dt, this.groundAt(x, z, referenceY), referenceY, true, grade);
        // When sliding sideways off a built ramp, a leading front corner crosses the lip before the centre line;
        // launch from that corner before its wheel drop pulls the 4-wheel average beneath the deck contact band.
        if (launch === null && Math.abs(vl) > 1.5) {
          for (const side of [-1, 1]) {
            const wx = this.x + fx * hl + rx * (side * hw), wz = this.z + fz * hl + rz * (side * hw);
            launch ??= crestVelocity(this.launchGround, wx, wz, this.vx, this.vz, dt, this.groundAt(wx, wz, referenceY), referenceY, true, grade);
          }
        }
      }
      launch ??= crestVelocity(this.launchGround, this.x, this.z, this.vx, this.vz, dt, centre, this.y);
    }
    if (launch !== null) {
      this.y = Math.max(this.y, ground, centre ?? ground);
      this.vy = launch;
      this.flightPeak = this.y;
    }
    const free = this.y + this.vy * dt - 0.5 * G * dt * dt;
    if (this.car.setTravel) this.landingCompression *= Math.exp(-12 * dt);
    if (launch !== null || this.airborne && this.spec.locomotion !== 'horse' && free > ground + (this.vy > 0 ? 0 : .05)) {
      this.airborne = true;
      this.flightPeak = Math.max(this.flightPeak ?? this.y, this.y, free);
      this.y = free;
      this.vy -= G * dt;
    } else {
      if (this.airborne) {
        const downVy = -this.vy;
        const inVf = vf, inVl = vl;
        const wasHard = this.vy < -3 && hardLanding(this.flightPeak, ground);
        if (this.vy < -3) {
          if (this.car.setTravel) this.landingCompression = Math.min(.20, downVy * .022);
          if (wasHard) {
            if (this.damageActive) this.damage?.hit('landing', downVy);
            vf *= this.spec.landingForward; vl *= this.spec.landingSideways;
          }
        }
        if (this.rollEligible && !this.#rollover.active) {
          const wheelDiff = Math.max(Math.abs(fr - fl), Math.abs(rr - rl));
          if (this.#rollover.checkLanding({
            roll: this.roll, pitch: this.pitch, slopeR, slopeF,
            wheelDiff, track: this.spec.track, touchdownVy: downVy,
            forwardSpeed: inVf, sidewaysSpeed: inVl, hardLanded: wasHard,
          }, this.x, this.z)) {
            this.drift.hit(this.x, this.z);
            if (this.damageActive) this.damage?.hit('impact', Math.max(10, Math.hypot(inVf, inVl, downVy)));
          }
        }
      }
      this.airborne = false;
      this.y = ground;
      this.vy = 0;
      this.flightPeak = null;
    }

    if (this.rollEligible && !this.#rollover.active) {
      this.#rollover.tickUpright(dt);
      if (!this.airborne && this.#rollover.checkTrip({
        dt, forwardSpeed: vf, sidewaysSpeed: vl, slopeR, onRoad, drifting: this.drift.active, surface: surf.name,
      }, this.roll, this.pitch, this.x, this.z)) {
        this.drift.hit(this.x, this.z);
        if (this.damageActive) this.damage?.hit('impact', Math.max(10, Math.hypot(vf, vl)));
      }
    }

    if (this.#rollover.active) {
      // Rolled onto side or roof: engine and steering do nothing; slide to a stop and stay until flipped.
      const stepPrevX = this.x, stepPrevZ = this.z;
      const slide = this.#rollover.step(dt, this.vx, this.vz, this.heading, slopeF, slopeR, snowGrip, this.x, this.z, this.airborne);
      this.vx = slide.vx; this.vz = slide.vz; this.heading = slide.heading;
      this.pitch = slide.pitch; this.roll = slide.roll;
      this.steerAngle = 0; this.lean.set(0, 0); this.shake = 0; this.jolt = 0;
      const nfx = Math.sin(this.heading), nfz = -Math.cos(this.heading);
      vf = this.vx * nfx + this.vz * nfz;
      this.x += this.vx * dt; this.z += this.vz * dt;
      this.beforeClamp?.(stepPrevX, stepPrevZ, this.x, this.z, this.vx, this.vz, this.heading, vf);
      this.clampBounds();
      if (missing > 0) {
        const postG = this.groundAt(this.x, this.z);
        if (postG !== null && this.y < postG) { this.y = postG; if (this.vy < 0) this.vy = 0; }
      } else if (!this.airborne && ground < s.ground - .4) {
        const postG = this.groundAt(this.x, this.z);
        if (postG !== null) this.y = Math.max(this.y, postG - .4);
      }
      this.speed = vf;
      this.roads.guardrails?.block(this, dt);
      const coverClass = this.terrain.coverAt?.(this.x, this.z) ?? 0;
      const slope = coverClass === WATER_COVER_CLASS ? localGroundSlope(this.x, this.z, this.hoofGround) : 0;
      if ((!onDeck && missing >= 2) || isSurfaceWet({ onDeck, onRoad, ground: s.ground, canopy: s.canopy, water: s.water, waterLimit: s.waterLimit, mineral: s.mineral, y: this.y, seaLevel: this.seaLevel, coverClass, slope })) {
        this.sunk += dt;
        this.vx *= 1 - Math.min(1, 3 * dt); this.vz *= 1 - Math.min(1, 3 * dt);
        if (this.sunk > WATER_SINK_SECONDS) this.respawn();
      } else {
        this.sunk = 0;
      }
      return;
    }

    // The touch speed limit for this ground, m/s (0: none): the grip model and a slide both keep to it.
    // No limiter on works-yard surfaces (8/9/10): the slipway needs its full run-up.
    // A road bridge deck limits as the road it carries (its own kind 9 is the concrete works-yard surface).
    const kind = siteDeck && s.deckRoadKind !== undefined ? s.deckRoadKind : s.kind;
    const touchLimit = !(input.touch && this.strongHelp && this.touchSpeedLimit) || kind >= 8 && kind <= 10 ? 0 : !onRoad ? 50 / 3.6 : s.washboard ? 125 / 3.6 : s.rough ? 35 / 3.6 : kind === 1 ? 100 / 3.6 : kind === 2 ? 90 / 3.6 : kind === 13 ? 90 / 3.6 : kind === 3 ? 75 / 3.6 : kind === 5 ? 55 / 3.6 : 50 / 3.6;
    // A drift has its own step (driftStep); every other step is the ordinary grip model below, unchanged.
    let slid = false;
    if (this.airborne) { this.drift.airborne(this.x, this.z); this.drift.watch(input, dt); }   // the flick's clocks run in the air too
    else if (this.driftStep(dt, input, surf, slopeF, deepest, vf, vl, touchLimit, wet, snowGrip)) { slid = true; vf = this.slideSpeed.forward; vl = this.slideSpeed.right; }
    if (!this.airborne && !slid) {
      // On washboard the tyres skim the ridges at speed, easing grip lightly without choking the car.
      const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 6) / 40, 0.85, 1) : 1;
      const horse = this.spec.locomotion === 'horse';
      const mu = surf.mu * skip * snowGrip, t = input.throttle;
      const brushCrawl = !horse && surf === SURFACES.brush;
      const brushDrive = brushCrawl && t !== 0 && !input.handbrake;
      const plough = brushCrawl && !!this.crashDrive && Math.abs(vf) > BRUSH_CRAWL_SPEED;
      const vfBefore = vf;
      const hoofGrip = horse ? .9 : mu;
      let a = 0;
      if (t > 0 && vf > -0.5) a += t * Math.min(this.spec.engineAcceleration * launchShare(this.spec.electric, vf), this.spec.enginePower / (Math.abs(vf) + 1), hoofGrip * G * this.spec.tractionShare);       // power, then traction
      else if (t < 0 && vf < 0.5) a += t * (vf > -this.spec.reverseSpeed ? this.spec.reverseAcceleration : 0);                                      // reverse
      else if (t !== 0) a -= Math.sign(vf) * Math.abs(t) * this.spec.brake * hoofGrip;                                 // brake
      if (!horse && t < 0 && !input.handbrake && vf < 0.5 && vf > -3 && slopeF < -0.1) {
        // Low-range reverse crawl frees a motor vehicle stopped nose-down on a steep bank (up to ~60% grade) without altering flat or normal driving.
        const crawl = G * Math.min(-Math.sin(slopeF), 0.52) + surf.roll * G + 1.8 * Math.abs(t);
        if (-a < crawl) a = -crawl;
      }
      if (brushCrawl && ((input.handbrake && (Math.abs(vf) < 0.5 || t * vf >= 0)) || (!plough && (t > 0 && vf > BRUSH_CRAWL_SPEED || t < 0 && vf < -BRUSH_CRAWL_SPEED)))) a = 0;
      if (input.touch && this.strongHelp && this.touchSpeedLimit && t > 0 && vf > 0) {
        const limit = touchLimit;
        // Leave ALL engine power below the band, including on hills. Above it the limiter eases the engine off.
        // Far above it (the surface changed under the car, or the help was switched on at speed) it takes the
        // engine away and adds only a light brake: the car slows as if the driver had lifted, never as a hard stop.
        if (limit > 0 && vf >= limit - 1) this.#heldTouchSpeedLimit = limit;
        if (limit > 0) a -= Math.min(Math.max(0, vf - limit + 1) * 4, a + LIMIT_BRAKE);
      }
      if (input.handbrake) a -= Math.sign(vf) * Math.min(this.spec.handbrake * hoofGrip, Math.abs(vf) / dt);
      if (this.towLoad && this.spec.mass) {
        const load = this.towLoad, total = this.spec.mass + load.mass;
        const braking = t !== 0 && t * vf < 0 || input.handbrake;
        a *= braking ? (this.spec.mass + load.mass * load.brakeShare) / total : this.spec.mass / (this.spec.mass + load.mass * load.driveMassShare);
      }
      const absSlopeSin = Math.abs(Math.sin(slopeF));
      const brushSlopeFade = brushCrawl ? THREE.MathUtils.clamp((BRUSH_CRAWL_CLIFF_SIN - absSlopeSin) / (BRUSH_CRAWL_CLIFF_SIN - BRUSH_CRAWL_MAX_SIN), 0, 1) : 0;
      if (brushDrive && Math.abs(vf) <= BRUSH_CRAWL_SPEED && brushSlopeFade > 0) {
        const uphillSin = Math.sign(t) * Math.sin(slopeF);
        if (uphillSin > 0) {
          // Low-range crawl grip holds against gravity and rolling drag up to BRUSH_CRAWL_MAX_GRADE (150%),
          // scaling only the net climb margin with pedal input so partial throttle never rolls downhill.
          const climb = (G * Math.min(uphillSin, BRUSH_CRAWL_MAX_SIN) + 0.06 * G + 1.8 * Math.abs(t) * brushSlopeFade) * brushSlopeFade;
          if (Math.sign(t) * a < climb) a = Math.sign(t) * climb;
        }
      }
      // Hoof pacing on a deck counters its exaggerated grade; timber has no washboard ruts.
      // Off the deck, the original horse grade caps and effort still apply.
      a -= horse && onDeck ? 0 : G * Math.sin(slopeF);
      if (plough && brushDrive && t * vf > 0) a += Math.sign(vf) * PLOUGH.climb * G * Math.max(0, Math.sign(vf) * Math.sin(slopeF));
      const hard = Math.abs(input.steer);
      if (hard > 0.6 && Math.abs(vf) > 13) a -= Math.sign(vf) * this.spec.hardSteerDrag * ((hard - 0.6) / 0.4) * Math.min(1, (Math.abs(vf) - 13) / 10);
      const brushExcess = brushDrive && !plough ? Math.max(0, Math.abs(vf) - BRUSH_CRAWL_SPEED) : 0;
      const brushHoldRoll = plough ? PLOUGH.roll + PLOUGH.coast : brushCrawl && !brushDrive ? surf.roll + Math.min(BRUSH_CRAWL_MAX_SIN, absSlopeSin) * brushSlopeFade : surf.roll;
      const brushDownhillDrag = brushDrive && brushExcess > 0 ? Math.min(G * BRUSH_CRAWL_MAX_SIN, Math.max(0, -Math.sign(vf) * G * Math.sin(slopeF))) * brushSlopeFade : 0;
      // A lifted pedal in an electric car: the motors slow it, as far as the tyres hold.
      const regen = input.handbrake ? 0 : Math.min(regenBrake(this.spec.electric, vf, t), mu * G * .6);
      const drag = (horse ? .022 : brushDrive ? 0.06 : brushHoldRoll) * G + (this.towLoad && this.spec.mass ? this.spec.aeroDrag * vf * vf * (1 + this.towLoad.dragShare * this.towLoad.mass / this.spec.mass) : this.spec.aeroDrag * vf * vf)
        + (plough ? PLOUGH.drag * Math.abs(vf) : !horse && surf === SURFACES.brush ? (brushDrive ? (brushExcess > 0 ? Math.min(4.3, brushExcess * 40) + 0.9 * Math.abs(vf) + brushDownhillDrag : 0) : 0.9 * Math.abs(vf)) : 0)
        + deepest * 45 * Math.min(1, Math.abs(vf) / 3)   // a wheel in a pothole drags hard
        + wet * PUDDLE_DRAG * Math.abs(vf)               // and water holds the wheels back
        + regen;
      // Resistance cannot reverse the car: it only brings it to rest.
      if (Math.abs(vf) > 0.05 || Math.abs(a) > drag || brushCrawl || regen > 0) a -= Math.sign(vf || a) * Math.min(drag, Math.abs(vf) / dt + Math.abs(a));
      vf += a * dt;
      if (brushCrawl && !this.crashDrive && Math.abs(vf) > BRUSH_CRAWL_SPEED) {
        const cap = Math.max(BRUSH_CRAWL_SPEED, Math.abs(vfBefore));
        if (Math.abs(vf) > cap) vf = Math.sign(vf) * cap;
      }
      if (horse) vf = THREE.MathUtils.clamp(vf, -this.spec.reverseSpeed, horseSpeedLimit(onDeck ? 'gravel' : surf.name, onDeck ? 0 : slopeF));
      if (Math.abs(vf) < 0.03 && (t === 0 || (brushCrawl && input.handbrake)) && Math.abs(G * Math.sin(slopeF)) < brushHoldRoll * G + 0.6 + (this.spec.electric?.hold ?? 0)) vf = 0;   // parked
      // An electric car on a hill does not roll back against a light pedal: it stands until the pull is enough.
      if (this.spec.electric && !input.handbrake && t * vf < 0 && Math.abs(vf) < .05 && Math.abs(G * Math.sin(slopeF)) < surf.roll * G + .6 + this.spec.electric.hold) vf = 0;

      // Tyres take sideways speed away, up to their grip. A cross slope pulls the car downhill.
      vl -= G * Math.sin(slopeR) * dt * 0.35;
      const corner = surf === SURFACES.washboard ? this.spec.cornering * 0.9 : this.spec.cornering;
      const grip = corner * hoofGrip * G * dt * (input.handbrake ? 0.3 : 1);
      if (this.spec.lateralInertia === undefined) vl -= THREE.MathUtils.clamp(vl, -grip, grip);
      else lateralGrip = grip;
      this.lean.set(a, 0);

      // Steering: less lock at speed.
      // A key or a thumb asks for full lock at once. The front wheels turn only as far as the tyres can hold at
      // this speed (a little past it, so the car can still be made to slide), and they turn in more slowly the
      // faster the car goes. Before this limit, full lock at highway speed asked for several g of cornering:
      // the car swung from side to side and was "all over the road".
      const v = Math.abs(vf);
      const gripLock = Math.atan((this.spec.wheelbase * this.spec.gripLock * corner * mu * G) / Math.max(v * v, 4));
      const maxSteer = Math.min(this.spec.maxSteer, gripLock);
      const ask = THREE.MathUtils.clamp(input.steer, -1, 1);
      const pull = steeringPull(this.damageActive && !!this.damage?.pulls, v, this.desktopPull);
      const target = THREE.MathUtils.clamp(ask * maxSteer + pull, -maxSteer, maxSteer);
      const away = Math.abs(target) > Math.abs(this.steerAngle) && target * this.steerAngle >= 0;
      const rate = away ? this.spec.steerBaseRate + this.spec.steerSpeedRate / (1 + v / this.spec.steerSpeedScale) : this.spec.steerReturnRate;   // quick back to centre, gentle turn-in
      this.steerAngle += THREE.MathUtils.clamp(target - this.steerAngle, -rate * dt, rate * dt);
      this.steerAngle = THREE.MathUtils.clamp(this.steerAngle, -maxSteer, maxSteer);
      const yaw = (vf * Math.tan(this.steerAngle)) / this.spec.wheelbase;
      this.heading += yaw * dt;
      // The light help is continuous for a thumb, and EXACTLY the old equation
      // for keyboard asks -1, 0, 1 (including its operation order and 0.4 rad gate).
      const light = input.touch ? 1 - Math.abs(ask) : ask === 0 ? 1 : 0;
      if (!helpOff && this.assist > 0 && light > 0 && this.roadHeading !== null && v > 2) {
        let err = Math.atan2(Math.sin(this.roadHeading - this.heading), Math.cos(this.roadHeading - this.heading));
        if (Math.abs(err) > Math.PI / 2) err -= Math.sign(err) * Math.PI;
        if (Math.abs(err) < 0.4) {
          const change = err * this.assist * dt;
          this.lightHelpYaw = (ask === 0 ? change : change * light) / dt;
          this.heading += ask === 0 ? change : change * light;
        }
      }
      if (!helpOff && input.touch && this.strongHelp && this.touchRoad !== null && onRoad && vf > 5 && input.throttle > 0 && !input.handbrake) {
        let err = Math.atan2(Math.sin(this.touchRoad - this.heading), Math.cos(this.touchRoad - this.heading));
        if (Math.abs(err) > Math.PI / 2) err -= Math.sign(err) * Math.PI;
        const yieldToThumb = Math.max(0, 1 - Math.abs(ask) / 0.55);
        const aligned = Math.max(0, Math.min(1, (0.6 - Math.abs(err)) / 0.25));
        this.helpYaw = err * 7 * yieldToThumb * yieldToThumb * aligned * this.junctionClear * Math.min(1, (vf - 5) / 4);
        this.heading += this.helpYaw * dt;
      }
      if (surf === SURFACES.washboard) {
        // Light ridge chatter: strongest at mid speed, then eases as tyres skim the ridges at highway speed.
        const chatter = Math.min(Math.abs(vf), 11) / (1 + Math.max(0, Math.abs(vf) - 26) * 0.14);
        this.heading += (this.random() - 0.5) * this.spec.washboardYaw * chatter * (1.2 - skip) * dt * 1.15;
        vl += (this.random() - 0.5) * this.spec.washboardSideways * Math.min(Math.abs(vf), 10) * (1.1 - skip) * dt * 1.5;
      }
      // Water on one side holds that side back: the car turns toward it. A pure function of where the wheels are.
      if (wetSide !== 0) this.heading += wetSide * PUDDLE_PULL * vf * dt;
      if (deepest > 0.03 && Math.abs(vf) > 2) this.jolt = Math.max(this.jolt, deepest * 6);
      this.lean.y = vf * yaw;

      this.shake = surf.rough * Math.min(Math.abs(vf), 20) + this.jolt;
      this.jolt *= Math.max(0, 1 - 9 * dt);
    }

    if (this.spec.lateralInertia !== undefined && !slid) {
      // Change coordinates, not energy: carry the same momentum into the new heading, then dissipate slip.
      const angle = (this.heading - headingBefore) * this.spec.lateralInertia;
      const cos = Math.cos(angle), sin = Math.sin(angle), forward = vf;
      vf = forward * cos + vl * sin;
      vl = vl * cos - forward * sin;
      vl -= THREE.MathUtils.clamp(vl, -lateralGrip, lateralGrip);
    }
    // Rebuild the world velocity along the new heading.
    const stepPrevX = this.x, stepPrevZ = this.z;
    const nfx = Math.sin(this.heading), nfz = -Math.cos(this.heading), nrx = Math.cos(this.heading), nrz = Math.sin(this.heading);
    this.vx = nfx * vf + nrx * vl; this.vz = nfz * vf + nrz * vl;
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.beforeClamp?.(stepPrevX, stepPrevZ, this.x, this.z, this.vx, this.vz, this.heading, vf);
    // The edge of the map is a wall the car cannot pass: beyond it there is no road data to drive on.
    this.clampBounds();
    // A wide axle can straddle a bank while the chassis is still on its upper surface.
    if (missing > 0) {
      const postG = this.groundAt(this.x, this.z);
      if (postG !== null && this.y < postG) { this.y = postG; if (this.vy < 0) this.vy = 0; }
    } else if (!this.airborne && this.spec.locomotion !== 'horse' && ground < s.ground - .4) {
      const postG = this.groundAt(this.x, this.z);
      if (postG !== null) this.y = Math.max(this.y, postG - .4);
    }
    if (this.spec.locomotion !== 'horse' && this.damageActive && this.damage) {
      let depth = 0;
      if (!onDeck && !onRoad && s.level >= 7 && s.roadDist < s.halfWidth + 6) {
        const road = this.roads.nearest(this.x, this.z, 16, r => r.kind <= 3 && !r.bridge);
        if (road) depth = (this.groundAt(road.x, road.z) ?? ground) - ground;
      }
      this.damage.drive(dt, Math.abs(vf), surf.name, depth, this.airborne);
    }
    this.speed = vf;
    this.roads.guardrails?.block(this, dt);
    this.spin += (vf * dt) / this.spec.wheelRadius;

    const k = this.airborne ? 2 : 14;
    const kp = this.airborne && this.rollEligible && Math.abs(this.pitch) >= AIR_HOLD_PITCH ? 0.2 : k;
    const kr = this.airborne && this.rollEligible && Math.abs(this.roll) >= AIR_HOLD_ROLL ? 0.2 : k;
    this.pitch += (slopeF - this.pitch) * Math.min(1, kp * dt);
    this.roll += (slopeR - this.roll) * Math.min(1, kr * dt);


    // Water or off loaded land: the car is lost after a moment, then it comes back on safe dry ground.
    const coverClass = this.terrain.coverAt?.(this.x, this.z) ?? 0;
    const slope = coverClass === WATER_COVER_CLASS ? localGroundSlope(this.x, this.z, this.hoofGround) : 0;
    if ((!onDeck && missing >= 2) || isSurfaceWet({ onDeck, onRoad, ground: s.ground, canopy: s.canopy, water: s.water, waterLimit: s.waterLimit, mineral: s.mineral, y: this.y, seaLevel: this.seaLevel, coverClass, slope })) {
      this.sunk += dt;
      this.drift.hit(this.x, this.z);   // into the water: a slide ends here and is not clean
      this.vx *= 1 - Math.min(1, 3 * dt); this.vz *= 1 - Math.min(1, 3 * dt);
      if (this.sunk > WATER_SINK_SECONDS) this.respawn();
    } else {
      this.sunk = 0;
      if (!this.airborne && !this.atEdge && missing === 0 && ground >= this.seaLevel + SEA_SURFACE_MARGIN) {
        this.rememberSafe();
      }
      if (onRoad && (!onDeck || !this.airborne) && Math.abs(vf) > 2) {
        this.rememberRoad(vf);
      }
    }
  }

  /**
   * One grounded step of a slide (drift-rules.ts), or false when the body is not sliding and the grip model drives it.
   * The body keeps one speed along its path; the rules turn the path and set the slide angle between path and heading.
   * No driving help acts here: the light and the strong help would pull the nose back to the road and fight the slide.
   */
  private driftStep(dt: number, input: Input, surf: (typeof SURFACES)[keyof typeof SURFACES], slopeF: number, deepest: number, vf: number, vl: number, touchLimit: number, wet = 0, snowGrip = 1): boolean {
    const spec = this.spec.drift, d = this.drift;
    if (!spec || !this.canDrift || this.spec.locomotion === 'horse') return false;
    d.watch(input, dt);
    if (input.held) d.held(this.x, this.z);   // a stop for an animal ends a slide, never scores it
    const skip = surf === SURFACES.washboard ? THREE.MathUtils.clamp(1 - (Math.abs(vf) - 6) / 40, 0.85, 1) : 1;
    const g = this.driftGround;
    let v = Math.hypot(vf, vl);
    g.speed = vf > 0 ? v : 0; g.surface = surf.name; g.mu = surf.mu * skip * snowGrip; g.towed = !!this.towLoad;
    if (!d.active) {
      if (spec.rearDrive) g.turn = vf * Math.tan(this.steerAngle) / this.spec.wheelbase;
      const side = d.begins(spec, input, g);
      if (!side) return false;
      d.begin(side, input.handbrake ? 'handbrake' : 'lift', slideAngle(vf, vl), this.x, this.z, input.steer);
    }
    if (!(vf > 0)) { d.finish('lost', this.x, this.z); return false; }
    // The front wheels turn as the grip model turns them (its lock at this speed, its turn-in and return rates), and the yaw
    // they would give on grip is the least the path turns into the slide: a slide never runs wide of the wheel.
    const corner = surf === SURFACES.washboard ? this.spec.cornering * 0.9 : this.spec.cornering;
    const lock = Math.min(this.spec.maxSteer, Math.atan((this.spec.wheelbase * this.spec.gripLock * corner * g.mu * G) / Math.max(v * v, 4)));
    const ask = THREE.MathUtils.clamp(input.steer, -1, 1), wheel = ask * lock;
    const away = Math.abs(wheel) > Math.abs(this.steerAngle) && wheel * this.steerAngle >= 0;
    const steerRate = away ? this.spec.steerBaseRate + this.spec.steerSpeedRate / (1 + v / this.spec.steerSpeedScale) : this.spec.steerReturnRate;
    this.steerAngle = THREE.MathUtils.clamp(this.steerAngle + THREE.MathUtils.clamp(wheel - this.steerAngle, -steerRate * dt, steerRate * dt), -lock, lock);
    g.turn = vf * Math.tan(this.steerAngle) / this.spec.wheelbase;
    // Along the path: the engine and brakes as in the grip model, less what the slide scrubs off.
    const t = input.throttle, mu = g.mu;
    let a = 0;
    if (t > 0) a += t * Math.min(this.spec.engineAcceleration, this.spec.enginePower / (v + 1), mu * G * this.spec.tractionShare);
    else if (t < 0) a += t * this.spec.brake * mu;
    const plough = surf === SURFACES.brush && !!this.crashDrive;
    if (surf === SURFACES.brush && !plough && t > 0 && v > BRUSH_CRAWL_SPEED) a = 0;
    // The touch speed limit eases the engine off in a slide as on grip.
    if (touchLimit > 0 && t > 0) {
      if (v >= touchLimit - 1) this.#heldTouchSpeedLimit = touchLimit;
      a -= Math.min(Math.max(0, v - touchLimit + 1) * 4, a + LIMIT_BRAKE);
    }
    if (input.handbrake) a -= this.spec.handbrake * mu;
    if (this.towLoad && this.spec.mass) {
      const load = this.towLoad, total = this.spec.mass + load.mass;
      a *= t < 0 || input.handbrake ? (this.spec.mass + load.mass * load.brakeShare) / total : this.spec.mass / (this.spec.mass + load.mass * load.driveMassShare);
    }
    a -= G * Math.sin(slopeF);
    const measured = slideAngle(vf, vl), m = d.step(spec, input, g, measured, dt);
    const aero = this.towLoad && this.spec.mass ? this.spec.aeroDrag * (1 + this.towLoad.dragShare * this.towLoad.mass / this.spec.mass) : this.spec.aeroDrag;
    const drag = (plough ? PLOUGH.roll : surf.roll) * G + aero * v * v + (plough ? PLOUGH.drag * v : surf === SURFACES.brush ? .9 * v : 0) + deepest * 45 * Math.min(1, v / 3) + wet * PUDDLE_DRAG * v + m.scrub;
    const regen = input.handbrake ? 0 : Math.min(regenBrake(this.spec.electric, v, t), mu * G * .6);
    v = Math.max(0, v + (a - drag - regen) * dt);
    // The path turns; the nose leads it by the new slide angle.
    this.heading = this.heading - measured + m.pathRate * dt + m.angle;
    this.slideSpeed.forward = v * Math.cos(m.angle); this.slideSpeed.right = -v * Math.sin(m.angle);
    this.lean.set(a, v * m.pathRate);
    if (deepest > 0.03 && v > 2) this.jolt = Math.max(this.jolt, deepest * 6);
    this.shake = surf.rough * Math.min(v, 20) + this.jolt;
    this.jolt *= Math.max(0, 1 - 9 * dt);
    d.check(spec, v, this.x, this.z);
    return true;
  }

  private bodyLean = new THREE.Vector2();
  private suspension = [0, 0, 0, 0];
  private landingCompression = 0;

  private readonly travelPoint = new THREE.Vector3();
  private readonly travelUp = new THREE.Vector3();
  private travelX=0; private travelZ=0; private travelSin=0; private travelCos=1;
  private travelGround=0; private travelForward=0; private travelRight=0; private travelTwist=0;

  /** The four raw contact heights have already been read by captureGround. No further terrain query is needed. */
  private cacheTravelPlane():void {
    const fl=this.groundContacts[0].height??this.y,fr=this.groundContacts[1].height??this.y;
    const rl=this.groundContacts[2].height??this.y,rr=this.groundContacts[3].height??this.y;
    const front=(fr-fl)/this.spec.track,rear=(rr-rl)/(this.spec.rearTrack??this.spec.track);
    this.travelX=this.x;this.travelZ=this.z;this.travelSin=Math.sin(this.heading);this.travelCos=Math.cos(this.heading);
    this.travelGround=(fl+fr+rl+rr)/4;
    this.travelForward=(fl+fr-rl-rr)/(2*this.spec.wheelbase);
    this.travelRight=(front+rear)/2;this.travelTwist=(front-rear)/this.spec.wheelbase;
  }

  /** Cached bilinear contact patch, solved along root up. Hot path: no arrays, closures, objects or terrain calls. */
  private wheelTravel(x: number, z: number, steer: number): number {
    const radius=this.spec.wheelRadius,root=this.car.root.matrixWorld,up=this.travelUp.set(0,1,0).transformDirection(root);
    const cos=Math.cos(steer),sin=Math.sin(steer),shoulder=Math.max(.04,this.spec.halfWidth-Math.abs(x))*.65;
    const ua=up.x*this.travelSin-up.z*this.travelCos,ub=up.x*this.travelCos+up.z*this.travelSin;
    const point=this.travelPoint;let travel=0;
    for(let pass=0;pass<3;pass++){
      let gap=Infinity,derivative=1;
      for(let side=-1;side<=1;side+=2)for(let j=-3;j<=3;j++){
        const angle=j*Math.PI/6,across=side*shoulder,along=radius*Math.sin(angle);
        point.set(x+across*cos+along*sin,radius-radius*Math.cos(angle),z-across*sin+along*cos).applyMatrix4(root).addScaledVector(up,travel);
        const dx=point.x-this.travelX,dz=point.z-this.travelZ,a=dx*this.travelSin-dz*this.travelCos,b=dx*this.travelCos+dz*this.travelSin;
        const height=this.travelGround+this.travelForward*a+this.travelRight*b+this.travelTwist*a*b;
        const clearance=point.y-height;
        if(clearance<gap){gap=clearance;derivative=up.y-this.travelForward*ua-this.travelRight*ub-this.travelTwist*(ua*b+a*ub);}
      }
      if(Math.abs(gap)<.0001||derivative<=.1)break;
      travel=THREE.MathUtils.clamp(travel-gap/derivative,-.5,.5);
    }
    return travel;
  }

  private sync(dt: number) {
    const c = this.car;
    c.root.position.set(this.x, this.#rollover.active ? this.y + rolloverLift(this.roll, this.pitch, this.#lastSlopeF, this.#lastSlopeR) : this.y, this.z);
    c.root.rotation.set(this.pitch, -this.heading, this.roll);
    // The body leans on its springs: back under power, out of a corner.
    const k = Math.min(1, this.spec.leanRate * dt);
    this.bodyLean.x += (THREE.MathUtils.clamp(this.lean.x * this.spec.pitchGain, -this.spec.pitchLimit, this.spec.pitchLimit) - this.bodyLean.x) * k;
    this.bodyLean.y += (THREE.MathUtils.clamp(this.lean.y * this.spec.rollGain, -this.spec.rollLimit, this.spec.rollLimit) - this.bodyLean.y) * k;
    const shake = this.reducedMotion ? 0 : this.shake;
    c.body.rotation.set(this.bodyLean.x + (this.random() - 0.5) * shake * this.spec.shakePitch, 0, this.bodyLean.y + (this.random() - 0.5) * shake * this.spec.shakeRoll);
    c.body.position.y = (this.random() - 0.5) * shake * this.spec.shakeHeight;
    c.steer.fl.rotation.y = c.steer.fr.rotation.y = -this.steerAngle;
    c.wheels.fl.rotation.x=-this.spin;c.wheels.fr.rotation.x=-this.spin;
    c.wheels.rl.rotation.x=-this.spin;c.wheels.rr.rotation.x=-this.spin;
    if(c.extraWheels)for(let i=0;i<c.extraWheels.length;i++)c.extraWheels[i].rotation.x=-this.spin;
    if (c.setTravel) {
      // Frame-owned scratch and cached coefficients only; sync creates no arrays or closures and reads no land.
      c.root.updateMatrixWorld(true);
      c.body.position.y -= this.landingCompression;
      c.body.updateMatrix();
      for (let i = 0; i < 4; i++) {
        const a = (i < 2 ? 1 : -1) * this.spec.wheelbase / 2;
        const b = (i % 2 ? 1 : -1) * (i < 2 ? this.spec.track : this.spec.rearTrack ?? this.spec.track) / 2;
        const bodyOffset = this.travelPoint.set(b, 0, -a).applyMatrix4(c.body.matrix).y;
        this.suspension[i] = (this.airborne ? -.18 : this.wheelTravel(b, -a, i < 2 ? -this.steerAngle : 0)) - bodyOffset;
      }
      c.setTravel(this.suspension[0], this.suspension[1], this.suspension[2], this.suspension[3]);
    }
    c.animate?.(dt, this.speed, this.hoofGround, this.terrain.contactRevision);
    if (dt > 0) this.roadName = this.roads.nameAt?.(this.x, this.z, this.y) ?? null;
  }
}

/** Drives along the nearest road: used for demos and for screenshots of the car in motion. */
/** `toward`: a heading to choose the road's direction by (a turn at a junction); the car's own heading when omitted. */
export function autopilot(v: Vehicle, roads: Roads, cruise = 16, eligible?: (road: Road) => boolean, toward?: number): Input {
  const hit = roads.nearest(v.x, v.z, 40, (r) => r.kind <= 3 && (!eligible || eligible(r)));
  if (!hit) return { throttle: 0, steer: 0, handbrake: false };
  let want = hit.heading;
  // A road line has two directions; take the one closer to where the car points (or to `toward`).
  if (Math.cos(want - (toward ?? v.heading)) < 0) want += Math.PI;
  const err = Math.atan2(Math.sin(want - v.heading), Math.cos(want - v.heading));
  if (v.towLoad && v.spec.envelope !== CAR_SPEC.envelope) return wideDemo(v, hit, want, cruise);
  // Keep to the right-hand lane: aim a little right of the centre line.
  const rx = Math.cos(want), rz = Math.sin(want);
  const side = (v.x - hit.x) * rx + (v.z - hit.z) * rz - Math.min(hit.road.halfWidth * 0.5, 1.6);
  const steer = THREE.MathUtils.clamp(err * 1.6 - side * 0.12, -1, 1);
  const target = cruise * (1 - 0.6 * Math.min(1, Math.abs(err) * 2));
  return { throttle: THREE.MathUtils.clamp((target - v.speed) * 0.5, -1, 1), steer, handbrake: false };
}
