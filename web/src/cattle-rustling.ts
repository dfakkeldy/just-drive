/**
 * World coordinator for cattle rustling: connects Animals, Towing/Fleet, Vehicle, Terrain, Roads, AreaContacts,
 * ScoreStream and CattleFeedback using the pure state machine in cattle-rules.ts.
 *
 * Uses the existing cow and Highland bull rigs owned by Animals (zero extra 3D meshes, zero extra draw calls).
 */
import * as THREE from 'three';
import type { Animals, RustleAnimalHandle } from './animals';
import type { Terrain } from './terrain';
import type { Roads } from './roads';
import type { Vehicle } from './vehicle';
import type { Towing } from './towing';
import type { Fleet } from './fleet';
import type { WorldContacts } from './world-contacts';
import { CAR_SPEC, type Rig, type VehicleSpec } from './vehicle-spec';
import type { ContactBody } from './parked';
import { DEFAULT_SEA_LEVEL, WATER_COVER_CLASS, isDryGround, localGroundSlope } from './water-bounds';
import { LOOK as RAIL_LOOK } from './guardrail-look';
import { ScoreStream, type ScoreEvent } from './score-events';
import {
  CATTLE, CATTLE_ALIGHT_PHASES, CATTLE_BOARD_PHASES, CATTLE_ROOF, CATTLE_TRAILER,
  createCattleSlot, evaluateOffer, isCattleAboard, isCattleControlled, isTrailerOccupiedByCattle,
  parkControlledCattle, resetAllCattle, stepCattle, taintCattle, trailerAlightRampPose, trailerBoardRampPose, triggerCattleAction,
  type CattleHazards, type CattleOffer, type CattleRailCrossing, type CattleSlot, type CattleVehicleSample,
} from './cattle-rules';
import { CattleFeedback } from './cattle-feedback';

export interface CattleWorld {
  readonly animals: Animals;
  readonly terrain: Terrain;
  readonly roads: Roads;
  readonly contacts?: WorldContacts;
  readonly score?: ScoreStream;
  readonly seaLevel?: number;
  readonly placeAt: (x: number, z: number) => string;
  readonly witness?: (x: number, z: number) => boolean;
  readonly time?: () => number | null;
  readonly shiftKey?: () => string;
  readonly award?: (e: ScoreEvent) => number;
  readonly rideKind: () => string;
  readonly vehicle: () => Vehicle;
  readonly rig: () => Rig;
  readonly towing: () => Towing | null;
  readonly fleet: () => Fleet | null;
  readonly multiplayer?: () => boolean;
  readonly touch: boolean;
}

const COW_PROBE_SPEC: VehicleSpec = {
  ...CAR_SPEC,
  halfLength: 0.9,
  halfWidth: 0.8,
  height: 1.8,
  envelope: {
    ...CAR_SPEC.envelope,
    circles: [0],
    radius: CATTLE.cowRadius,
    reach: CATTLE.cowRadius + 0.15,
    sweepHalfWidth: 0.8,
    sweepHalfLength: 0.9,
  },
};

const clamp = THREE.MathUtils.clamp;

export class CattleRustling {
  readonly score: ScoreStream;
  readonly feedback: CattleFeedback;
  readonly slots: CattleSlot[] = [];
  private readonly handles = new Map<string, RustleAnimalHandle>();
  private readonly slotById = new Map<string, CattleSlot>();
  private readonly ownsScore: boolean;
  private playTime = 0;
  private animTime = 0;
  private offer: CattleOffer | null = null;
  private ourRampsActive = false;

  // Reused scratch objects so frames allocate nothing.
  private readonly probe: ContactBody = { x: 0, z: 0, y: 0, heading: 0, spec: COW_PROBE_SPEC };
  private readonly vSample: {
    x: number; y: number; z: number; heading: number; speed: number; roll: number; sunk: boolean;
    rideKind: string; multiplayer: boolean; trailerAttached: boolean; trailerFull: boolean; fleetBusy: boolean;
    trailerX: number; trailerY: number; trailerZ: number; trailerHeading: number; trailerRoll: number;
  } = {
    x: 0, y: 0, z: 0, heading: 0, speed: 0, roll: 0, sunk: false,
    rideKind: 'car', multiplayer: false, trailerAttached: false, trailerFull: false, fleetBusy: false,
    trailerX: 0, trailerY: 0, trailerZ: 0, trailerHeading: 0, trailerRoll: 0,
  };
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpPos2 = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuat2 = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly hazards: CattleHazards;

  constructor(private readonly host: CattleWorld, hud: boolean) {
    this.ownsScore = !host.score;
    this.score = host.score ?? new ScoreStream();
    this.feedback = new CattleFeedback(this.score, hud, () => this.triggerAction(), host.award);
    const sea = host.seaLevel ?? (typeof host.terrain.seaLevel === 'number' ? host.terrain.seaLevel : DEFAULT_SEA_LEVEL);
    const groundAt = (x: number, z: number): number | null =>
      host.terrain.meshHeightAt?.(x, z, true) ?? host.terrain.heightAt(x, z);

    this.hazards = {
      groundAt,
      clearAt: (x: number, z: number, radius: number): boolean => {
        const g = groundAt(x, z);
        if (g === null || !Number.isFinite(g)) return false;
        const surface = host.terrain.surfaceAt(x, z, g);
        const coverClass = host.terrain.coverAt?.(x, z) ?? 0;
        const slope = coverClass === WATER_COVER_CLASS
          ? localGroundSlope(x, z, (px, pz) => groundAt(px, pz))
          : 0;
        if (!isDryGround({ ground: g, surface, onDeck: false, seaLevel: sea, coverClass, slope })) return false;
        if (host.terrain.waterAt?.(x, z, g, false)) return false;
        // Steep bank or cliff guard.
        for (const [dx, dz] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]] as const) {
          const edge = groundAt(x + dx, z + dz);
          if (edge === null || Math.abs(edge - g) > 0.65) return false;
        }
        // Guardrails.
        const rail = host.roads.guardrails?.animalPassage(x, z, radius);
        if (rail && rail !== 'clear') return false;
        // Surveyed building clear boxes (houses and barns).
        const clear = host.terrain.clear;
        for (let i = 0; i < clear.length; i++) {
          const b = clear[i];
          if (x + radius >= b[0] && x - radius <= b[2] && z + radius >= b[1] && z - radius <= b[3]) return false;
        }
        // Solid sites and buildings through shared AreaContacts (read-only).
        if (host.contacts) {
          this.probe.x = x; this.probe.z = z; this.probe.y = g; this.probe.heading = 0;
          if (!host.contacts.allows(this.probe)) return false;
        }
        return true;
      },
      railCrossing: (x0: number, z0: number, x1: number, z1: number): CattleRailCrossing | null => {
        const rails = host.roads.guardrails;
        if (!rails) return null;
        const dist = Math.hypot(x1 - x0, z1 - z0);
        if (dist < 1e-3) return null;
        const railTopAt = (rx: number, rz: number): number => {
          const gRail = groundAt(rx, rz);
          const nearRoad = host.roads.nearest(rx, rz, 12, r => r.kind <= 3 && !r.bridge);
          const gRoad = nearRoad ? groundAt(nearRoad.x, nearRoad.z) : null;
          const base = Math.max(gRail ?? -Infinity, gRoad ?? -Infinity);
          return (Number.isFinite(base) ? base : (groundAt(x0, z0) ?? 0)) + RAIL_LOOK.top + RAIL_LOOK.postProud;
        };
        const scanBand = (ax: number, az: number, bx: number, bz: number, bodyRadius: number) => {
          const segLen = Math.hypot(bx - ax, bz - az);
          const steps = Math.max(4, Math.ceil(segLen / 0.25));
          let worstT = -1, worstSin = Infinity, maxTopY = -Infinity, firstT = -1;
          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const x = ax + (bx - ax) * t;
            const z = az + (bz - az) * t;
            if (rails.animalPassage(x, z, bodyRadius) === 'blocked') {
              if (firstT < 0) firstT = t;
              const s = Math.sin(t * Math.PI);
              if (s < worstSin) { worstSin = s; worstT = t; }
              maxTopY = Math.max(maxTopY, railTopAt(x, z));
            }
          }
          return { hit: firstT >= 0, firstT, worstT, maxTopY };
        };

        const direct = scanBand(x0, z0, x1, z1, 0.85);
        if (!direct.hit) return null;

        let landX = 0, landY = 0, landZ = 0, haveLand = false;
        const bullRoad = host.roads.nearest(x0, z0, 20, r => r.kind <= 3 && !r.bridge);
        if (bullRoad) {
          const fx = Math.sin(bullRoad.heading), fz = -Math.cos(bullRoad.heading);
          const alongSign = Math.sign((x1 - bullRoad.x) * fx + (z1 - bullRoad.z) * fz) || 1;
          for (const along of [1.5, 0, 3.0, -1.5]) {
            const lx = bullRoad.x + fx * alongSign * along;
            const lz = bullRoad.z + fz * alongSign * along;
            if (rails.animalPassage(lx, lz, CATTLE.cowRadius) !== 'clear') continue;
            const ly = groundAt(lx, lz);
            if (ly !== null && Number.isFinite(ly)) {
              landX = lx; landY = ly; landZ = lz; haveLand = true;
              break;
            }
          }
        }
        if (!haveLand) {
          const past = Math.min(1, direct.firstT + 2.8 / dist);
          landX = x0 + (x1 - x0) * past;
          landZ = z0 + (z1 - z0) * past;
          landY = groundAt(landX, landZ) ?? (groundAt(x0, z0) ?? 0);
        }

        const hop = scanBand(x0, z0, landX, landZ, 0.85);
        const topY = Math.max(direct.maxTopY, hop.hit ? hop.maxTopY : -Infinity);
        return {
          topY,
          crossT: direct.worstT,
          hopT: hop.hit ? hop.worstT : direct.worstT,
          landX,
          landY,
          landZ,
        };
      },
    };

    host.animals.onCattleContact = (id: string, speed: number) => {
      if (speed < 0.35) return;
      const slot = this.slotById.get(id);
      if (!slot) return;
      const wasActive = slot.state === 'following';
      if (taintCattle(slot, 'hit') && wasActive) {
        this.feedback.showNotice({ text: 'Bumped too close. She is fine and headed home — no points.', tone: 'warn' });
      }
    };
  }

  /** True while the Highland bull is away from his home spot (pauses bull-paint easel). */
  get bullAway(): boolean {
    const bull = this.slotById.get('bull:highland');
    return !!bull && (bull.state !== 'idle' || Math.hypot(bull.x - bull.homeX, bull.z - bull.homeZ) > 5);
  }

  /** True while a cow occupies the trailer deck or ramps (reserves the trailer against Fleet loading). */
  get trailerOccupied(): boolean {
    return isTrailerOccupiedByCattle(this.slots);
  }

  /** True while a cow is actively walking on the trailer ramps so hills do not roll the rig away when the driver lifts off brake. */
  get holdingRamp(): boolean {
    return this.slots.some(s =>
      s.state === 'boarding'
      || (s.state === 'alighting' && s.alightCarrier === 'trailer'));
  }

  /** True when a contextual treat or set-down action is currently offered. */
  get promptVisible(): boolean { return this.feedback.promptVisible; }

  /** Current active (following, boarding, riding, alighting) slot, if any. */
  get activeSlot(): CattleSlot | null {
    return this.slots.find(s => s.state !== 'idle' && s.state !== 'returning') ?? null;
  }

  private nowSeconds(): number {
    return this.host.time ? (this.host.time() ?? this.playTime) : this.playTime;
  }

  private currentShiftKey(): string {
    return this.host.shiftKey ? this.host.shiftKey() : 'free';
  }

  private syncHandles(): void {
    const list = this.host.animals.rustleAnimals();
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      this.handles.set(h.id, h);
      let slot = this.slotById.get(h.id);
      if (!slot) {
        const p = h.rig.root.position;
        slot = createCattleSlot(h.id, h.kind, h.homeX, h.homeZ, h.homeHeading, p.y);
        this.slotById.set(h.id, slot);
        this.slots.push(slot);
      } else if (slot.state === 'idle') {
        // Keep idle slot synced with Animals' live roadside position (e.g. cow stepping onto verge).
        const p = h.rig.root.position;
        slot.x = p.x; slot.y = p.y; slot.z = p.z; slot.heading = -h.rig.root.rotation.y;
      }
    }
  }

  private readVehicle(): CattleVehicleSample {
    const v = this.host.vehicle();
    const tow = this.host.towing();
    const fleet = this.host.fleet();
    const attached = !!tow?.attached;
    const fleetBusy = !!fleet && (fleet.busy || fleet.gates > 0);
    const trailerFull = attached
      ? (fleet
        ? fleetBusy || fleet.members.some(m => m.id !== 'truck' && (m.state === 'STRAPPED' || m.state === 'MOVING'))
        : !!(tow!.loaded && tow!.trailer.cargo))
      : false;
    const s = this.vSample;
    s.x = v.x; s.y = v.y; s.z = v.z; s.heading = v.heading;
    s.speed = Math.hypot(v.vx, v.vz);
    s.roll = v.roll;
    s.sunk = (v.sunk ?? 0) > 0;
    s.rideKind = this.host.rideKind();
    s.multiplayer = this.host.multiplayer?.() ?? false;
    s.trailerAttached = attached;
    s.trailerFull = trailerFull;
    s.fleetBusy = fleetBusy;
    s.trailerX = attached ? tow!.x : 0;
    s.trailerY = attached ? tow!.y : 0;
    s.trailerZ = attached ? tow!.z : 0;
    s.trailerHeading = attached ? tow!.heading : 0;
    s.trailerRoll = attached ? tow!.roll : 0;
    return s;
  }

  private emitEvent(e: ScoreEvent): void {
    const witnessed = e.x !== undefined && e.z !== undefined && this.host.witness ? this.host.witness(e.x, e.z) : false;
    this.score.report(witnessed ? { ...e, witnessed: true } : e);
  }

  /** Trigger the contextual treat or set-down action (keyboard X or one tap on #cattleAction). */
  triggerAction(): boolean {
    if (this.host.vehicle().flipped) return false;
    this.syncHandles();
    const v = this.readVehicle();
    const res = triggerCattleAction(
      this.slots, v, this.hazards, this.currentShiftKey(), this.nowSeconds(), this.host.placeAt,
    );
    if (res.event) this.emitEvent(res.event);
    if (res.notice) this.feedback.showNotice(res.notice);
    this.applyHandles(0);
    return res.handled;
  }

  /** Called once per frame after Animals.update() and vehicle motion. */
  update(dt: number, active: boolean): void {
    this.syncHandles();
    const mp = this.host.multiplayer?.() ?? false;
    if (mp) {
      if (this.slots.some(s => isCattleControlled(s.state))) {
        parkControlledCattle(this.slots, this.hazards);
        this.applyRamps(null);
        this.applyHandles(0);
      }
      const v = this.readVehicle();
      this.offer = active && !this.host.vehicle().flipped ? evaluateOffer(this.slots, v, this.host.touch) : null;
      this.feedback.update(dt, null, this.offer, active);
      return;
    }
    if (dt > 0 && active) {
      this.playTime += dt;
      this.animTime += dt;
    }
    const v = this.readVehicle();
    if (active && dt > 0) {
      const step = stepCattle(
        this.slots, v, this.hazards, dt, this.currentShiftKey(), this.nowSeconds(), this.host.placeAt,
      );
      for (const e of step.events) this.emitEvent(e);
      for (const n of step.notices) this.feedback.showNotice(n);
      this.applyRamps(step.rampFraction);
    }
    this.applyHandles(dt);
    this.offer = active && !this.host.vehicle().flipped ? evaluateOffer(this.slots, v, this.host.touch) : null;
    this.feedback.update(dt, this.activeSlot, this.offer, active);
  }

  private applyRamps(fraction: number | null): void {
    const tow = this.host.towing();
    const fleet = this.host.fleet();
    if (!tow?.attached) { this.ourRampsActive = false; return; }
    if (fleet && (fleet.busy || fleet.gates > 0)) return;
    if (fraction === null) {
      if (this.ourRampsActive) {
        for (const r of tow.trailer.ramps) r.rotation.x = 0;
        this.ourRampsActive = false;
      }
      return;
    }
    const angle = clamp(fraction, 0, 1) * CATTLE_TRAILER.rampAngle;
    for (const r of tow.trailer.ramps) r.rotation.x = angle;
    this.ourRampsActive = fraction > 0;
  }

  private applyHandles(dt: number): void {
    const tow = this.host.towing();
    const carRig = this.host.rig();
    const rideKind = this.host.rideKind();
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      const h = this.handles.get(s.id);
      if (!h) continue;
      if (s.needsRestoreHome) {
        s.needsRestoreHome = false;
        h.restoreHome();
        continue;
      }
      const controlled = isCattleControlled(s.state);
      const aboard = isCattleAboard(s.state);
      h.controlled = controlled;
      h.aboard = aboard;
      if (!controlled) continue;

      const rig = h.rig;
      rig.root.visible = true;

      if (s.state === 'onTrailer' && tow?.attached) {
        tow.trailer.root.updateMatrixWorld(true);
        this.placeInParent(rig, tow.trailer.root, 0, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ, 0);
        this.resetLegs(rig, false);
        this.animateCalm(rig, dt);
      } else if (s.state === 'boarding' && tow?.attached) {
        tow.trailer.root.updateMatrixWorld(true);
        const p = s.boardProgress;
        if (p < CATTLE_BOARD_PHASES.rampDownEnd) {
          this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
          this.resetLegs(rig, false);
        } else if (p < CATTLE_BOARD_PHASES.approachEnd) {
          this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
          this.animateWalk(rig);
        } else if (p < CATTLE_BOARD_PHASES.deckEnd) {
          const pose = trailerBoardRampPose(p);
          this.placeInParent(rig, tow.trailer.root, 0, pose.ly, pose.lz, pose.pitch);
          s.x = rig.root.position.x; s.y = rig.root.position.y; s.z = rig.root.position.z;
          this.animateWalk(rig);
        } else {
          this.placeInParent(rig, tow.trailer.root, 0, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ, 0);
          s.x = rig.root.position.x; s.y = rig.root.position.y; s.z = rig.root.position.z;
          this.resetLegs(rig, false);
        }
        this.animateCalm(rig, dt);
      } else if (s.state === 'alighting' && s.alightCarrier === 'trailer') {
        const p = s.boardProgress;
        if (p < CATTLE_ALIGHT_PHASES.rampDownEnd && tow?.attached) {
          tow.trailer.root.updateMatrixWorld(true);
          this.placeInParent(rig, tow.trailer.root, 0, CATTLE_TRAILER.deckY, CATTLE_TRAILER.standZ, 0);
          this.resetLegs(rig, false);
        } else if (p < CATTLE_ALIGHT_PHASES.rampDownWalkEnd && tow?.attached) {
          tow.trailer.root.updateMatrixWorld(true);
          const pose = trailerAlightRampPose(p);
          this.placeInParent(rig, tow.trailer.root, 0, pose.ly, pose.lz, pose.pitch, Math.PI);
          s.x = rig.root.position.x; s.y = rig.root.position.y; s.z = rig.root.position.z;
          this.animateWalk(rig);
        } else if (p < CATTLE_ALIGHT_PHASES.groundEnd) {
          // Detached from trailer on ground: render strictly at stepCattle's frozen-foot ground path.
          this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
          this.animateWalk(rig);
        } else {
          this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
          this.resetLegs(rig, false);
        }
        this.animateCalm(rig, dt);
      } else if (s.state === 'onRoof') {
        carRig.body.updateMatrixWorld(true);
        const roof = rideKind === 'truck' ? CATTLE_ROOF.truck : CATTLE_ROOF.car;
        this.placeInParent(rig, carRig.body, 0, roof.y, roof.z, 0);
        s.x = rig.root.position.x; s.y = rig.root.position.y; s.z = rig.root.position.z;
        this.resetLegs(rig, false);
        this.animateCalm(rig, dt);
      } else if (s.state === 'jumpingOn') {
        if (s.jumpPhase === 'hopRail') {
          const t = s.boardProgress;
          rig.root.position.set(s.x, s.y, s.z);
          rig.root.rotation.set(-Math.sin(t * Math.PI) * 0.28, -s.heading, 0);
          for (let l = 0; l < rig.legs.length; l++) rig.legs[l].rotation.x = Math.sin(t * Math.PI) * (l < 2 ? -0.55 : 0.45);
          this.animateCalm(rig, dt);
        } else if (s.jumpPhase === 'approach') {
          const g = this.hazards.groundAt(s.x, s.z);
          if (g !== null) s.y = g;
          this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
          if (s.moving) this.animateWalk(rig, 1.9);
          else this.resetLegs(rig, false);
          this.animateCalm(rig, dt);
        } else {
          carRig.body.updateMatrixWorld(true);
          const roof = rideKind === 'truck' ? CATTLE_ROOF.truck : CATTLE_ROOF.car;
          this.tmpPos.set(0, roof.y, roof.z).applyMatrix4(carRig.body.matrixWorld);
          const t = s.boardProgress;
          const x = s.fromX + (this.tmpPos.x - s.fromX) * t;
          const z = s.fromZ + (this.tmpPos.z - s.fromZ) * t;
          const y = s.fromY + (this.tmpPos.y - s.fromY) * t + Math.sin(t * Math.PI) * s.jumpLift;
          s.x = x; s.y = y; s.z = z;
          rig.root.position.set(x, y, z);
          rig.root.rotation.set(-Math.sin(t * Math.PI) * 0.25, -s.heading, 0);
          for (let l = 0; l < rig.legs.length; l++) rig.legs[l].rotation.x = Math.sin(t * Math.PI) * (l < 2 ? -0.55 : 0.45);
          this.animateCalm(rig, dt);
        }
      } else if (s.state === 'alighting' && s.alightCarrier === 'roof') {
        const t = s.boardProgress;
        const x = s.fromX + (s.toX - s.fromX) * t;
        const z = s.fromZ + (s.toZ - s.fromZ) * t;
        const y = s.fromY + (s.toY - s.fromY) * t + Math.sin(t * Math.PI) * 0.55;
        s.x = x; s.y = y; s.z = z;
        rig.root.position.set(x, y, z);
        rig.root.rotation.set(Math.sin(t * Math.PI) * 0.2, -s.heading, 0);
        for (let l = 0; l < rig.legs.length; l++) rig.legs[l].rotation.x = Math.sin(t * Math.PI) * (l < 2 ? 0.35 : -0.35);
        this.animateCalm(rig, dt);
      } else if (s.state === 'returning' && s.jumpPhase === 'hopReturn') {
        const t = s.boardProgress;
        rig.root.position.set(s.x, s.y, s.z);
        rig.root.rotation.set(-Math.sin(t * Math.PI) * 0.28, -s.heading, 0);
        for (let l = 0; l < rig.legs.length; l++) rig.legs[l].rotation.x = Math.sin(t * Math.PI) * (l < 2 ? -0.55 : 0.45);
        this.animateCalm(rig, dt);
      } else {
        // Following or returning on the ground.
        const g = this.hazards.groundAt(s.x, s.z);
        if (g !== null) s.y = g;
        this.placeOnGround(rig, s.x, s.y, s.z, s.heading);
        if (s.moving) this.animateWalk(rig);
        else this.resetLegs(rig, false);
        this.animateCalm(rig, dt);
      }
    }
  }

  private placeInParent(
    rig: RustleAnimalHandle['rig'],
    parent: THREE.Object3D,
    lx: number, ly: number, lz: number,
    pitchOffset = 0,
    yawOffset = 0,
  ): void {
    this.tmpPos2.set(lx, ly, lz).applyMatrix4(parent.matrixWorld);
    parent.matrixWorld.decompose(this.tmpPos, this.tmpQuat, this.tmpScale);
    rig.root.position.copy(this.tmpPos2);
    if (pitchOffset !== 0 || yawOffset !== 0) {
      this.tmpEuler.set(pitchOffset, yawOffset, 0, 'YXZ');
      this.tmpQuat2.setFromEuler(this.tmpEuler);
      rig.root.quaternion.copy(this.tmpQuat).multiply(this.tmpQuat2);
    } else {
      rig.root.quaternion.copy(this.tmpQuat);
    }
  }

  private placeOnGround(rig: RustleAnimalHandle['rig'], x: number, y: number, z: number, heading: number): void {
    rig.root.position.set(x, y, z);
    const fx = Math.sin(heading), fz = -Math.cos(heading), rx = Math.cos(heading), rz = Math.sin(heading);
    const reach = 0.72, width = rig.shoulder * 0.25;
    const front = this.hazards.groundAt(x + fx * reach, z + fz * reach) ?? y;
    const back = this.hazards.groundAt(x - fx * reach, z - fz * reach) ?? y;
    const right = this.hazards.groundAt(x + rx * width, z + rz * width) ?? y;
    const left = this.hazards.groundAt(x - rx * width, z - rz * width) ?? y;
    rig.root.rotation.set(
      clamp(Math.atan2(front - back, reach * 2), -0.55, 0.55),
      -heading,
      clamp(Math.atan2(right - left, width * 2), -0.55, 0.55),
    );
  }

  private resetLegs(rig: RustleAnimalHandle['rig'], keepPitch: boolean): void {
    for (let i = 0; i < rig.legs.length; i++) {
      rig.legs[i].position.y = rig.legRestY?.[i] ?? rig.shoulder * 0.63;
      if (!keepPitch) rig.legs[i].rotation.x = 0;
    }
  }

  private animateWalk(rig: RustleAnimalHandle['rig'], pace = 1): void {
    for (let i = 0; i < rig.legs.length; i++) {
      rig.legs[i].position.y = rig.legRestY?.[i] ?? rig.shoulder * 0.63;
      rig.legs[i].rotation.x = Math.sin(this.animTime * 4.2 * pace + (i % 3 ? Math.PI : 0)) * (pace > 1 ? 0.36 : 0.24);
    }
  }

  private animateCalm(rig: RustleAnimalHandle['rig'], dt: number): void {
    rig.tail.rotation.z = Math.sin(this.animTime * 1.1) * 0.14;
    if (rig.jaw) rig.jaw.rotation.z = Math.sin(this.animTime * 2.4) * 0.045;
    const wantHead = Math.sin(this.animTime * 0.5) * 0.18;
    rig.head.rotation.y += (wantHead - rig.head.rotation.y) * Math.min(1, dt * 2.5);
  }

  /** Reset for a new shift or area reset: return every animal cleanly to Animals' home pose. */
  reset(): void {
    resetAllCattle(this.slots);
    this.applyRamps(null);
    this.applyHandles(0);
    if (this.ownsScore) this.score.clear();
    this.feedback.reset();
    this.playTime = 0;
    this.offer = null;
  }
}
