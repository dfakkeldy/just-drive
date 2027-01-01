// What stunt scoring looks like on screen and how it reads the world: a light pill matching drift-feedback.ts
// (#stuntMeter), written only when its rounded text changes, with zero 3D draws and zero per-step allocations.

import { parkedSlots } from './parked';
import { setHud } from './hud-text';
import { ScoreStream, type ScoreEvent } from './score-events';
import { scores } from './score-rules';
import {
  StuntTracker, evaluateWheelContacts, formatAirLive, formatJumpResult, formatNearMiss,
  type EnvelopeLike, type NearTarget, type StuntRideSample, type StuntTrackerSnapshot, type WheelContacts,
} from './stunt-score-rules';

/** Narrow structural view of Vehicle or BikeRide. */
export interface StuntRide {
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
  readonly sunk?: number;
  readonly atEdge?: boolean;
  readonly crashTime?: number;
  readonly flipped?: boolean;
  readonly wheelie?: number;
  readonly spec: {
    readonly wheelbase: number;
    readonly track: number;
    readonly rearTrack?: number;
    readonly locomotion?: string;
    readonly envelope: EnvelopeLike;
  };
  onSolidImpact?(speed: number): void;
}

/** Mutable target slot reused across 120 Hz steps (no per-step heap objects). */
export interface MutableNearTarget {
  id: string;
  kind: 'traffic' | 'parked';
  x: number;
  y: number;
  z: number;
  heading: number;
  half: number;
  halfWidth: number;
  speed: number;
}

export interface StuntTargetSink {
  push(id: string, kind: 'traffic' | 'parked', x: number, y: number, z: number, heading: number, half: number, halfWidth: number, speed: number): void;
}

export interface StuntWorld {
  /** Shared score stream (Shift.score in Mail/Get Fired; omitted in Just Drive so StuntScore owns one). */
  readonly score?: ScoreStream;
  groundAt(x: number, z: number, referenceY: number): number | null;
  placeAt(x: number, z: number): string;
  subjectAt(x: number, z: number): string | undefined;
  witness?(x: number, z: number): boolean;
  /** Play seconds on the shift clock, or null in Just Drive (StuntScore keeps its own play-seconds clock). */
  time?(): number | null;
  collectTargets(x: number, z: number, sink: StuntTargetSink): void;
}

const CSS = `
#stuntMeter{position:fixed;z-index:3;left:50%;top:26vh;transform:translateX(-50%);
 display:flex;align-items:center;gap:7px;max-width:calc(100vw - 24px);box-sizing:border-box;
 padding:4px 9px;border-radius:6px;background:var(--panel,rgba(8,14,20,.72));
 border-bottom:2px solid var(--maple,#d0632e);font:700 12px/1.3 var(--mono,ui-monospace,Menlo,Consolas,monospace);
 letter-spacing:.06em;color:var(--ink,#eef2f6);pointer-events:none;white-space:nowrap;
 overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
#stuntMeter[hidden]{display:none}
#stuntMeter.shifted{top:calc(26vh + 34px)}
#stuntMeter.shifted2{top:calc(26vh + 68px)}
#stuntMeter.clean{border-bottom-color:#4fb87a}
#stuntMeter.near{border-bottom-color:#e8a93b}
body.tcOn #stuntMeter{font-size:11px;gap:5px;padding:4px 7px;max-width:calc(100vw - 16px)}
body.tcOn #stuntMeter.shifted{top:calc(26vh + 30px)}
body.tcOn #stuntMeter.shifted2{top:calc(35vh + 30px)}
@media(orientation:portrait){
 body.tcOn #stuntMeter{--st-l:calc(14px + var(--test-safe-left,env(safe-area-inset-left,0px)) + min(190px,22vw,calc(25vw - 12px - var(--test-safe-left,env(safe-area-inset-left,0px)))));
  --st-r:calc(8px + var(--test-safe-right,env(safe-area-inset-right,0px)));
  left:var(--st-l);right:var(--st-r);transform:none;width:fit-content;
  max-width:calc(100vw - var(--st-l) - var(--st-r));margin-inline:auto;
  flex-wrap:wrap;justify-content:center;row-gap:1px;white-space:normal;text-align:center;overflow:visible;text-overflow:clip}
 body.tcOn.phoneReadoutsMenu #stuntMeter{--st-l:calc(8px + var(--test-safe-left,env(safe-area-inset-left,0px)))}
 body.tcOn #stuntMeter.shifted2{top:calc(26vh + 76px)}
}
@media(orientation:portrait) and (max-width:343px),(orientation:portrait) and (max-height:507px){
 body.tcOn #stuntMeter{--st-r:calc(70px + var(--test-safe-right,env(safe-area-inset-right,0px)));top:23vh;line-height:1.2}
 body.tcOn #stuntMeter.shifted{top:calc(26vh + 30px)}
 body.tcOn #stuntMeter.shifted2{top:calc(23vh + 98px)}
}
@media(orientation:portrait) and (max-height:720px){
 body.tcOn.exploreMode #stuntMeter{--st-r:calc(70px + var(--test-safe-right,env(safe-area-inset-right,0px)))}
}
body.indoorOn #stuntMeter,body.bullPaintOn #stuntMeter,body:not(.gameStarted) #stuntMeter{display:none}
`;

const HOLD_JUMP = 2.6;
const HOLD_NEAR = 2.2;

/** On-screen stunt line matching #driftMeter. Shows live airtime, landed jumps and near misses. */
export class StuntFeedback {
  readonly meter: HTMLElement | null = null;
  private readonly badge: HTMLElement | null = null;
  private readonly text: HTMLElement | null = null;
  private hold = 0;
  private holdBadge = '';
  private holdText = '';
  private holdClass: '' | 'clean' | 'near' = '';
  private shown = false;
  private shiftSlot: 0 | 1 | 2 = 0;
  private activeClass: '' | 'clean' | 'near' = '';

  constructor(hud: boolean) {
    if (!hud || typeof document === 'undefined') return;
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
    this.meter = Object.assign(document.createElement('div'), { id: 'stuntMeter', hidden: true });
    this.meter.setAttribute('aria-label', 'Stunt');
    this.meter.setAttribute('role', 'status');
    this.badge = document.createElement('span');
    this.text = document.createElement('span');
    this.meter.append(this.badge, this.text);
    document.body.appendChild(this.meter);
  }

  /** Show a scored jump or near miss for a short hold window. */
  showEvent(e: ScoreEvent): void {
    if (!scores(e)) return;
    if (e.kind === 'airtime' && e.jump) {
      this.hold = HOLD_JUMP;
      this.holdBadge = 'AIR';
      this.holdText = formatJumpResult(e.jump);
      this.holdClass = e.jump.clean ? 'clean' : '';
    } else if (e.kind === 'nearMiss' && e.nearMiss) {
      this.hold = HOLD_NEAR;
      this.holdBadge = 'NEAR MISS';
      this.holdText = formatNearMiss(e.nearMiss);
      this.holdClass = 'near';
    }
  }

  /** Once a frame: tick the hold timer and paint the pill when needed. */
  update(dt: number, liveAir: { readonly active: boolean; readonly seconds: number; readonly length: number }, driving: boolean): void {
    if (dt > 0 && this.hold > 0) this.hold = Math.max(0, this.hold - dt);
    const meter = this.meter;
    if (!meter || !this.badge || !this.text) return;
    const showLive = driving && liveAir.active;
    const showHold = driving && !showLive && this.hold > 0;
    const visible = showLive || showHold;
    if (this.shown !== visible) { this.shown = visible; meter.hidden = !visible; }
    if (!visible) return;

    const driftEl = document.getElementById('driftMeter');
    const cannonEl = document.getElementById('mailCannon');
    const driftOn = !!driftEl && !driftEl.hidden;
    const cannonOn = !!cannonEl && !cannonEl.hidden;
    const slot: 0 | 1 | 2 = driftOn ? (cannonOn ? 2 : 1) : 0;
    if (this.shiftSlot !== slot) {
      this.shiftSlot = slot;
      meter.classList.toggle('shifted', slot === 1);
      meter.classList.toggle('shifted2', slot === 2);
    }

    if (showLive) {
      this.setTone('');
      setHud(this.badge, 'AIR');
      setHud(this.text, formatAirLive(liveAir.seconds, liveAir.length));
    } else {
      this.setTone(this.holdClass);
      setHud(this.badge, this.holdBadge);
      setHud(this.text, this.holdText);
    }
  }

  private setTone(tone: '' | 'clean' | 'near'): void {
    if (this.activeClass === tone) return;
    this.activeClass = tone;
    this.meter?.classList.toggle('clean', tone === 'clean');
    this.meter?.classList.toggle('near', tone === 'near');
  }

  reset(): void {
    this.hold = 0;
    this.holdBadge = this.holdText = '';
    this.holdClass = '';
    if (this.meter && this.shown) { this.shown = false; this.meter.hidden = true; }
    this.setTone('');
  }
}

/** Coordinates the pure StuntTracker, ScoreStream reporting and StuntFeedback across Mail mode and Just Drive. */
export class StuntScore {
  readonly score: ScoreStream;
  readonly tracker = new StuntTracker();
  readonly feedback: StuntFeedback;
  private readonly ownsScore: boolean;
  private playTime = 0;
  private wasAirborne = false;

  // Reused scratch storage so 120 Hz steps allocate nothing.
  private readonly targetPool: MutableNearTarget[] = [];
  private readonly targets: NearTarget[] = [];
  private targetCount = 0;
  private readonly wheelGrounds4: (number | null)[] = [0, 0, 0, 0];
  private readonly wheelGrounds2: (number | null)[] = [0, 0];
  private readonly wheelOut: WheelContacts = { wheelsDown: true, slopePitch: 0, slopeRoll: 0 };
  private fleetSnap: { playTime: number; wasAirborne: boolean; tracker: StuntTrackerSnapshot } | null = null;
  private readonly sample: {
    x: number; y: number; z: number; vx: number; vy: number; vz: number;
    heading: number; pitch: number; roll: number; speed: number; airborne: boolean;
    groundY: number; wheelsDown: boolean; slopePitch: number; slopeRoll: number;
    sunk: boolean; atEdge: boolean; crashed: boolean; rolled: boolean; placement: number;
    eligible: boolean; place: string; subject: string | undefined;
  } = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, roll: 0, speed: 0,
    airborne: false, groundY: 0, wheelsDown: true, slopePitch: 0, slopeRoll: 0,
    sunk: false, atEdge: false, crashed: false, rolled: false, placement: 0, eligible: false,
    place: 'route', subject: undefined,
  };

  private readonly sink: StuntTargetSink = {
    push: (id, kind, x, y, z, heading, half, halfWidth, speed) => {
      let slot = this.targetPool[this.targetCount];
      if (!slot) {
        slot = { id, kind, x, y, z, heading, half, halfWidth, speed };
        this.targetPool.push(slot);
      } else {
        slot.id = id; slot.kind = kind; slot.x = x; slot.y = y; slot.z = z;
        slot.heading = heading; slot.half = half; slot.halfWidth = halfWidth; slot.speed = speed;
      }
      this.targets[this.targetCount++] = slot;
    },
  };

  private wrappedRide: StuntRide | null = null;
  private wrappedPrev: ((speed: number) => void) | undefined = undefined;
  private readonly onWatchedImpact = (speed: number) => {
    this.tracker.noteImpact(speed);
    this.wrappedPrev?.call(this.wrappedRide, speed);
  };

  private readonly emitEvent = (e: ScoreEvent) => {
    const witnessed = e.x !== undefined && e.z !== undefined && this.host.witness ? this.host.witness(e.x, e.z) : false;
    const out: ScoreEvent = witnessed ? { ...e, witnessed: true } : e;
    this.score.report(out);
    this.feedback.showEvent(out);
  };

  constructor(private readonly host: StuntWorld, hud: boolean) {
    this.ownsScore = !host.score;
    this.score = host.score ?? new ScoreStream();
    this.feedback = new StuntFeedback(hud);
  }

  /** Watch solid impacts on `ride` while `fn` runs, restoring its exact previous callback afterward.
   *  When `wasRolledBack` is supplied (Fleet moves), reuses a pre-allocated snapshot to revert stunt state if the move rolls back. */
  withImpactWatch(ride: StuntRide, fn: () => void, wasRolledBack?: () => boolean): void {
    let snap: { playTime: number; wasAirborne: boolean; tracker: StuntTrackerSnapshot } | null = null;
    if (wasRolledBack) {
      if (!this.fleetSnap) {
        this.fleetSnap = { playTime: this.playTime, wasAirborne: this.wasAirborne, tracker: this.tracker.checkpoint() };
      } else {
        this.fleetSnap.playTime = this.playTime;
        this.fleetSnap.wasAirborne = this.wasAirborne;
        this.tracker.checkpoint(this.fleetSnap.tracker);
      }
      snap = this.fleetSnap;
    }
    const prev = ride.onSolidImpact;
    const hadOwn = prev !== undefined && Object.prototype.hasOwnProperty.call(ride, 'onSolidImpact');
    const oldRide = this.wrappedRide, oldPrev = this.wrappedPrev;
    this.wrappedRide = ride;
    this.wrappedPrev = prev;
    ride.onSolidImpact = this.onWatchedImpact;
    try {
      fn();
    } finally {
      if (hadOwn) ride.onSolidImpact = prev;
      else delete ride.onSolidImpact;
      this.wrappedRide = oldRide;
      this.wrappedPrev = oldPrev;
      if (snap && wasRolledBack!()) {
        this.playTime = snap.playTime;
        this.wasAirborne = snap.wasAirborne;
        this.tracker.restore(snap.tracker);
      }
    }
  }

  /** Notify an external solid hit (for example a mailbox knock in main.ts). */
  noteImpact(speed: number): void {
    this.tracker.noteImpact(speed);
  }

  /** Publish events completed during this frame after all frame contact checks (such as mailbox hits) have finished. */
  flush(): void {
    this.tracker.drain(this.emitEvent);
  }

  /** Called at each 120 Hz physics step after contacts resolve. */
  step(dt: number, ride: StuntRide, eligible: boolean, placement: number): void {
    if (dt > 0 && eligible) this.playTime += dt;
    const shiftTime = this.host.time?.();
    const time = shiftTime !== null && shiftTime !== undefined ? shiftTime : this.playTime;
    const motorized = ride.spec.locomotion !== 'horse';
    const active = eligible && motorized;

    const s = this.sample;
    s.x = ride.x; s.y = ride.y; s.z = ride.z;
    s.vx = ride.vx; s.vy = ride.vy; s.vz = ride.vz;
    s.heading = ride.heading; s.pitch = ride.pitch; s.roll = ride.roll;
    s.speed = ride.speed; s.airborne = ride.airborne;
    s.sunk = (ride.sunk ?? 0) > 0;
    s.atEdge = !!ride.atEdge;
    s.crashed = (ride.crashTime ?? 0) > 0;
    s.rolled = !!ride.flipped;
    s.placement = placement;
    s.eligible = active;

    // Sample ground height only while airborne or transitioning out of a flight.
    const settling = this.tracker.isSettling;
    let groundY = ride.y;
    if (active && (ride.airborne || this.wasAirborne || settling)) {
      groundY = this.host.groundAt(ride.x, ride.z, ride.y) ?? ride.y;
    }
    s.groundY = groundY;

    // Sample wheel contacts only on touchdown and during the short landing settle window.
    let wheelsDown = !ride.airborne;
    let slopePitch = 0, slopeRoll = 0;
    if (active && !ride.airborne && (this.wasAirborne || settling)) {
      const fx = Math.sin(ride.heading), fz = -Math.cos(ride.heading);
      const rx = Math.cos(ride.heading), rz = Math.sin(ride.heading);
      const hl = ride.spec.wheelbase / 2;
      const isBike = ride.wheelie !== undefined;
      if (isBike) {
        this.wheelGrounds2[0] = this.host.groundAt(ride.x + fx * hl, ride.z + fz * hl, ride.y);
        this.wheelGrounds2[1] = this.host.groundAt(ride.x - fx * hl, ride.z - fz * hl, ride.y);
        const w = evaluateWheelContacts(ride.y, ride.pitch, ride.roll, ride.spec.wheelbase, ride.spec.track, ride.spec.rearTrack, this.wheelGrounds2, this.wheelOut);
        wheelsDown = w.wheelsDown && Math.abs(ride.wheelie ?? 0) <= 0.25 && !s.crashed;
        slopePitch = w.slopePitch; slopeRoll = w.slopeRoll;
      } else {
        const hw = ride.spec.track / 2, rhw = (ride.spec.rearTrack ?? ride.spec.track) / 2;
        this.wheelGrounds4[0] = this.host.groundAt(ride.x + fx * hl - rx * hw, ride.z + fz * hl - rz * hw, ride.y);
        this.wheelGrounds4[1] = this.host.groundAt(ride.x + fx * hl + rx * hw, ride.z + fz * hl + rz * hw, ride.y);
        this.wheelGrounds4[2] = this.host.groundAt(ride.x - fx * hl - rx * rhw, ride.z - fz * hl - rz * rhw, ride.y);
        this.wheelGrounds4[3] = this.host.groundAt(ride.x - fx * hl + rx * rhw, ride.z - fz * hl + rz * rhw, ride.y);
        const w = evaluateWheelContacts(ride.y, ride.pitch, ride.roll, ride.spec.wheelbase, ride.spec.track, ride.spec.rearTrack, this.wheelGrounds4, this.wheelOut);
        wheelsDown = w.wheelsDown; slopePitch = w.slopePitch; slopeRoll = w.slopeRoll;
      }
    }
    s.wheelsDown = wheelsDown;
    s.slopePitch = slopePitch;
    s.slopeRoll = slopeRoll;

    const horizSpeed = Math.hypot(ride.vx, ride.vz);
    const hasPass = this.tracker.hasActivePasses;
    this.targetCount = 0;
    if (active && (horizSpeed >= 4 || hasPass)) {
      this.host.collectTargets(ride.x, ride.z, this.sink);
    }
    this.targets.length = this.targetCount;

    const needContext = active && (ride.airborne || this.wasAirborne || settling || hasPass || this.targetCount > 0);
    s.place = needContext ? this.host.placeAt(ride.x, ride.z) : 'route';
    s.subject = needContext ? this.host.subjectAt(ride.x, ride.z) : undefined;

    this.tracker.step(dt, time, s as StuntRideSample, ride.spec.envelope, this.targets);
    this.wasAirborne = active && ride.airborne;
  }

  /** Once per rendered frame (after late-frame contact checks): publish finished stunts and update the on-screen pill. */
  update(dt: number, driving: boolean): void {
    this.flush();
    this.feedback.update(dt, this.tracker.liveAir, driving);
  }

  /** Shared place/subject/witness/clock adapter so rollover-feedback.ts reuses the same world context. */
  rolloverHost(): {
    readonly score: ScoreStream;
    placeAt: (x: number, z: number) => string;
    subjectAt: (x: number, z: number) => string | undefined;
    witness?: (x: number, z: number) => boolean;
    time: () => number;
  } {
    return {
      score: this.score,
      placeAt: (x, z) => this.host.placeAt(x, z),
      subjectAt: (x, z) => this.host.subjectAt(x, z),
      witness: this.host.witness ? (x, z) => this.host.witness!(x, z) : undefined,
      time: () => {
        const shiftTime = this.host.time?.();
        return shiftTime !== null && shiftTime !== undefined ? shiftTime : this.playTime;
      },
    };
  }

  /** Reset on a new shift, restart or start-over. */
  reset(): void {
    this.tracker.reset();
    this.feedback.reset();
    this.wasAirborne = false;
    if (this.ownsScore) {
      this.score.clear();
      this.playTime = 0;
    }
  }
}

export interface SolidLike {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly half: number;
  readonly halfWidth: number;
}

export interface TrafficVehicleLike {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  readonly spec: { readonly halfLength: number; readonly halfWidth: number };
}

export interface StuntSources {
  readonly score?: ScoreStream;
  groundAt(x: number, z: number, referenceY: number): number | null;
  placeAt(x: number, z: number): string;
  witness?(x: number, z: number): boolean;
  time?(): number | null;
  readonly animals?: { near(x: number, z: number, r: number): boolean } | null;
  readonly roadAnimals?: { near(x: number, z: number, r: number): boolean } | null;
  readonly lotProps?: {
    nearVehicles(x: number, z: number, visit: (id: string, solid: SolidLike) => void): void;
    nearDog(x: number, z: number, r: number): boolean;
  } | null;
  readonly yardDog?: () => { readonly site: { readonly x: number; readonly z: number; world(along: number, across: number): { readonly x: number; readonly z: number } }; readonly rules: { readonly along: number; readonly across: number } } | null;
  readonly deckhand?: () => { readonly group: { readonly position: { readonly x: number; readonly z: number } } } | null;
  readonly roadScene?: {
    readonly rules: { readonly enabled: boolean };
    readonly centre: { readonly x: number; readonly z: number };
    readonly painter: { readonly enabled: boolean; readonly pose: { readonly x: number; readonly z: number } };
  } | null;
  readonly ambientTraffic?: {
    readonly cars: readonly { readonly active: boolean; readonly mesh: { readonly visible: boolean; readonly position?: { readonly y: number } }; readonly solid: SolidLike; readonly speed: number }[];
  } | null;
  readonly aiDriver?: () => readonly TrafficVehicleLike[] | undefined;
  readonly boss?: () => readonly TrafficVehicleLike[] | undefined;
  readonly parkedSets?: readonly { readonly id: string; readonly solids: () => readonly SolidLike[] | undefined }[];
}

const TARGET_SCAN_R2 = 36 * 36;
const cachedId = (cache: string[], prefix: string, i: number): string => {
  let id = cache[i];
  if (id === undefined) { id = `${prefix}${i}`; cache[i] = id; }
  return id;
};

/** Build a StuntScore wired to the live world's traffic, parked cars, animals, people and protected places. */
export function createStuntScore(src: StuntSources, hud: boolean): StuntScore {
  let activeSink: StuntTargetSink | null = null;
  let scanX = 0, scanZ = 0;
  const trafficIds: string[] = [];
  const aiIds: string[] = [];
  const bossIds: string[] = [];
  const siteCaches = (src.parkedSets ?? []).map(set => ({ prefix: `site:${set.id}:`, ids: [] as string[] }));
  const parkedY = (px: number, pz: number): number => src.groundAt(px, pz, -1e6) ?? NaN;
  const pushLotVehicle = (id: string, solid: SolidLike) => {
    const dx = solid.x - scanX, dz = solid.z - scanZ;
    if (dx * dx + dz * dz <= TARGET_SCAN_R2) {
      activeSink!.push(id, 'parked', solid.x, parkedY(solid.x, solid.z), solid.z, solid.heading, solid.half, solid.halfWidth, 0);
    }
  };
  return new StuntScore({
    score: src.score,
    groundAt: src.groundAt,
    placeAt: src.placeAt,
    witness: src.witness,
    time: src.time,
    subjectAt(x, z) {
      if (src.animals?.near(x, z, 8) || src.roadAnimals?.near(x, z, 8) || src.lotProps?.nearDog(x, z, 6)) return 'animal';
      const dog = src.yardDog?.();
      if (dog) {
        const dx = dog.site.x - x, dz = dog.site.z - z;
        if (dx * dx + dz * dz <= 40 * 40) {
          const dp = dog.site.world(dog.rules.along, dog.rules.across);
          if ((dp.x - x) ** 2 + (dp.z - z) ** 2 <= 6 * 6) return 'animal';
        }
      }
      const hand = src.deckhand?.();
      if (hand) {
        const p = hand.group.position;
        if ((p.x - x) ** 2 + (p.z - z) ** 2 <= 6 * 6) return 'person';
      }
      const rs = src.roadScene;
      if (rs?.rules.enabled && (rs.centre.x - x) ** 2 + (rs.centre.z - z) ** 2 <= 10 * 10) return 'person';
      if (rs?.painter.enabled && (rs.painter.pose.x - x) ** 2 + (rs.painter.pose.z - z) ** 2 <= 10 * 10) return 'person';
      return undefined;
    },
    collectTargets(x, z, sink) {
      activeSink = sink; scanX = x; scanZ = z;
      const cars = src.ambientTraffic?.cars;
      if (cars) {
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          if (!c.active || !c.mesh.visible) continue;
          const s = c.solid;
          if ((s.x - x) ** 2 + (s.z - z) ** 2 <= TARGET_SCAN_R2) {
            const ty = c.mesh.position ? c.mesh.position.y : parkedY(s.x, s.z);
            sink.push(cachedId(trafficIds, 'traffic:', i), 'traffic', s.x, ty, s.z, s.heading, s.half, s.halfWidth, c.speed);
          }
        }
      }
      const ai = src.aiDriver?.();
      if (ai) {
        for (let i = 0; i < ai.length; i++) {
          const v = ai[i];
          if ((v.x - x) ** 2 + (v.z - z) ** 2 <= TARGET_SCAN_R2) {
            const ty = v.y !== undefined ? v.y : parkedY(v.x, v.z);
            sink.push(cachedId(aiIds, 'ai:', i), 'traffic', v.x, ty, v.z, v.heading, v.spec.halfLength, v.spec.halfWidth, Math.abs(v.speed));
          }
        }
      }
      const bossCars = src.boss?.();
      if (bossCars) {
        for (let i = 0; i < bossCars.length; i++) {
          const v = bossCars[i];
          if ((v.x - x) ** 2 + (v.z - z) ** 2 <= TARGET_SCAN_R2) {
            const ty = v.y !== undefined ? v.y : parkedY(v.x, v.z);
            sink.push(cachedId(bossIds, 'boss:', i), 'traffic', v.x, ty, v.z, v.heading, v.spec.halfLength, v.spec.halfWidth, Math.abs(v.speed));
          }
        }
      }
      src.lotProps?.nearVehicles(x, z, pushLotVehicle);
      const sets = src.parkedSets;
      if (sets) {
        for (let s = 0; s < sets.length; s++) {
          const list = sets[s].solids();
          if (!list || !list.length) continue;
          const cache = siteCaches[s];
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if ((p.x - x) ** 2 + (p.z - z) ** 2 <= TARGET_SCAN_R2 && !parkedSlots.get(p)?.hidden) {
              sink.push(cachedId(cache.ids, cache.prefix, i), 'parked', p.x, parkedY(p.x, p.z), p.z, p.heading, p.half, p.halfWidth, 0);
            }
          }
        }
      }
      activeSink = null;
    },
  }, hud);
}
