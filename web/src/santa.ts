/**
 * Generic Santa driving the roads in Get Fired (Christmas season or ?santa=1).
 * Uses a real Vehicle with the procedural sleigh-car rig (santa-car.ts) and pure runoff rules (santa-rules.ts).
 * Unlike PointTupperDriver, Santa can be shoved or crowded off the road into the ditch; merely touching him
 * on the pavement does not score.
 */
import * as THREE from 'three';
import { CAR_SPEC } from './vehicle-spec';
import { Vehicle, autopilot } from './vehicle';
import { SceneRoad } from './road-scene-rules';
import { bodyGap, pushOutBodies } from './parked';
import { deckCounts } from './bridge-contact';
import { buildSantaCar, type SantaCarRig } from './santa-car';
import {
  CROWD_SPEED, SANTA_OFFENCE_KIND, SantaRunoff, bestRoadSurface, santaLive, santaSummary,
  type RoadSurfaceSample, type SantaTickInput,
} from './santa-rules';
import type { Road, Roads } from './roads';
import type { Terrain } from './terrain';
import type { AreaContacts } from './world-contacts';
import type { Shift } from './shift';
import type { FiredRun } from './fired';

export { santaEnabled, santaSeasonDate } from './santa-rules';

const CRUISE_SPEED = 10.5;
const SPAWN_NEAR = 75;
const SPAWN_FAR = 280;
const DESPAWN_FAR = 420;
const SHOVE_HOLD = 0.65;

export class SantaDriver {
  readonly group = new THREE.Group();
  readonly rig: SantaCarRig;
  readonly vehicle: Vehicle;
  readonly runoff = new SantaRunoff();
  active = false;
  /** The Santa vehicle while active on the road, for ambient traffic avoidance. */
  readonly onRoad: Vehicle[] = [];
  /** Minimap marker while Santa is active nearby. */
  mapSpot: { x: number; z: number } | null = null;

  private readonly paths: SceneRoad[];
  private readonly eligible = (r: Road) => r.kind <= 3 && r.halfWidth >= 2.6;
  private readonly contact: { readonly y: number };
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 4.5);
  private cursor = 0;
  private run = -1;
  private live = false;
  private held = false;
  private time = 0;
  private stuck = 0;
  private shoveTimer = 0;
  private shoveDir = 0;
  private contactedThisStep = false;
  private contactImpulseSpeed = 0;

  constructor(
    private readonly roads: Roads,
    private readonly terrain: Terrain,
    private readonly contacts: AreaContacts,
    sea: number,
    low: boolean,
    private readonly shift: Shift,
    fired: FiredRun,
    private readonly player: Vehicle,
  ) {
    this.rig = buildSantaCar(low);
    this.vehicle = new Vehicle(this.rig, terrain, roads, sea, CAR_SPEC);
    this.vehicle.canDrift = false;
    this.group.add(this.rig.root);
    this.group.visible = false;
    const self = this;
    this.contact = { get y() { return self.vehicle.y; } };
    this.paths = roads.roads
      .filter(r => !r.bridge && r.kind <= 3 && r.halfWidth >= 2.6)
      .flatMap(r => [new SceneRoad(r.pts, 0, 1), new SceneRoad([...r.pts].reverse(), 0, 1)])
      .filter(p => p.cumulative.at(-1)! > 120);
    this.run = shift.score.runs;
    fired.santa = this;
  }

  private sync(): void {
    if (this.shift.score.runs !== this.run) {
      this.run = this.shift.score.runs;
      this.reset();
    }
  }

  hide(): void {
    this.active = false;
    this.group.visible = false;
    this.onRoad.length = 0;
    this.mapSpot = null;
    this.stuck = 0;
    this.shoveTimer = 0;
    this.contactedThisStep = false;
  }

  reset(): void {
    this.runoff.reset();
    this.hide();
    this.rig.flashNose(false, 0);
  }

  /** Place Santa directly on a road (used by tests and picture scripts). */
  placeOnRoad(x: number, z: number, heading: number, speed = CRUISE_SPEED): boolean {
    if (!this.vehicle.place(x, z, heading)) return false;
    this.vehicle.speed = speed;
    this.vehicle.vx = Math.sin(heading) * speed;
    this.vehicle.vz = -Math.cos(heading) * speed;
    this.runoff.recover();
    this.active = true;
    this.group.visible = true;
    this.onRoad[0] = this.vehicle;
    this.stuck = 0;
    this.shoveTimer = 0;
    this.contactedThisStep = false;
    this.mapSpot = { x: this.vehicle.x, z: this.vehicle.z };
    return true;
  }

  /** Per-frame spawn, visibility, recycle and nose blink. */
  update(camera: THREE.Camera, dt: number, multiplayer: boolean, playing: boolean, held = false): void {
    this.sync();
    this.live = santaLive(multiplayer) && playing && !this.shift.ended;
    this.held = this.live && held;
    if (!this.live) {
      this.hide();
      return;
    }
    if (this.held) return;
    this.time += dt;
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);

    if (this.active) {
      const v = this.vehicle;
      this.sphere.center.set(v.x, v.y + 1.5, v.z);
      const seen = this.frustum.intersectsSphere(this.sphere);
      const away = Math.hypot(v.x - this.player.x, v.z - this.player.z);
      const shouldRecycle = away > DESPAWN_FAR || this.runoff.canRecycle || this.stuck > 12;
      if (shouldRecycle && !seen) {
        this.hide();
        this.runoff.recover();
        return;
      }
      this.rig.flashNose(this.runoff.state === 'ditched', this.time);
      this.mapSpot = away < 350 ? { x: v.x, z: v.z } : null;
      return;
    }

    if (!this.paths.length) return;
    for (let attempt = 0; attempt < 6 && !this.active; attempt++) {
      const n = this.cursor++;
      const path = this.paths[n % this.paths.length];
      const len = path.cumulative.at(-1)!;
      const pose = { x: 0, z: 0, heading: 0 };
      path.at(25 + (n * 89) % Math.max(1, len - 60), 1.5, pose);
      const y = this.terrain.heightAt(pose.x, pose.z);
      const dist = Math.hypot(pose.x - this.player.x, pose.z - this.player.z);
      if (y === null || dist < SPAWN_NEAR || dist > SPAWN_FAR || this.roads.deckHeight(pose.x, pose.z) !== null) continue;
      this.sphere.center.set(pose.x, y + 1.5, pose.z);
      if (this.frustum.intersectsSphere(this.sphere)) continue;
      if (!this.contacts.allows({ ...pose, y, spec: this.vehicle.spec })) continue;
      if (!this.vehicle.place(pose.x, pose.z, pose.heading)) continue;
      this.sphere.center.set(this.vehicle.x, this.vehicle.y + 1.5, this.vehicle.z);
      if (this.frustum.intersectsSphere(this.sphere)) continue;
      if (bodyGap(this.vehicle, this.player) < 30) continue;
      this.vehicle.speed = CRUISE_SPEED * 0.7;
      this.vehicle.vx = Math.sin(pose.heading) * this.vehicle.speed;
      this.vehicle.vz = -Math.cos(pose.heading) * this.vehicle.speed;
      this.runoff.recover();
      this.active = true;
      this.group.visible = true;
      this.onRoad[0] = this.vehicle;
      this.stuck = 0;
      this.shoveTimer = 0;
      this.contactedThisStep = false;
      this.mapSpot = { x: this.vehicle.x, z: this.vehicle.z };
    }
  }

  /** Called during player physics contact resolution: detect contact and transfer lateral shove to Santa. */
  resolve(body: Vehicle): void {
    if (!this.active || body === this.vehicle) return;
    const gap = bodyGap(body, this.vehicle);
    if (gap <= 0.15) {
      this.contactedThisStep = true;
      const v = this.vehicle;
      const dx = v.x - body.x, dz = v.z - body.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len, nz = dz / len;
      const relVx = body.vx - v.vx, relVz = body.vz - v.vz;
      const closing = Math.max(0, relVx * nx + relVz * nz);
      const playerSpeed = Math.hypot(body.vx, body.vz);
      this.contactImpulseSpeed = Math.max(this.contactImpulseSpeed, playerSpeed);
      // Only a firm push (closing > 1.8 m/s or player speed > 5 m/s) shoves Santa noticeably; a gentle touch barely nudges him.
      if (this.runoff.state === 'driving' && (closing > 1.8 || playerSpeed > 5)) {
        const push = Math.min(7.5, 1.4 + closing * 0.75 + playerSpeed * 0.18);
        v.vx += nx * push * 0.32;
        v.vz += nz * push * 0.32;
        const rx = Math.cos(v.heading), rz = Math.sin(v.heading);
        const sideSign = Math.sign(nx * rx + nz * rz) || 1;
        this.shoveDir = sideSign;
        this.shoveTimer = Math.max(this.shoveTimer, SHOVE_HOLD);
        v.heading += sideSign * Math.min(0.18, push * 0.018);
      }
    }
    const x = body.x, z = body.z;
    pushOutBodies(body, [this.vehicle]);
    if (body.x === x && body.z === z) return;
    const ground = this.terrain.heightAt(body.x, body.z, body.y);
    const deck = this.roads.deckHeight(body.x, body.z);
    if (ground === null) {
      body.x = x;
      body.z = z;
    } else {
      body.y = Math.max(body.y, ground, deckCounts(deck, body.y, this.terrain.cartRoads) ? deck : ground);
    }
  }

  /** Physics step for Santa, run alongside Boss.step inside driveVehicle. */
  step(dt: number, player: Vehicle): void {
    if (!this.active || !this.live || this.held) return;
    const v = this.vehicle;
    const hit = this.roads.nearest(v.x, v.z, 20, this.eligible);
    const fx = Math.sin(v.heading), fz = -Math.cos(v.heading);
    const rx = Math.cos(v.heading), rz = Math.sin(v.heading);

    // Check if the player is aggressively crowding Santa toward the edge of the road.
    const px = player.x - v.x, pz = player.z - v.z;
    const along = px * fx + pz * fz;
    const across = px * rx + pz * rz;
    const playerSpeed = Math.hypot(player.vx, player.vz);
    const closingSide = (player.vx - v.vx) * (-Math.sign(across || 1) * rx) + (player.vz - v.vz) * (-Math.sign(across || 1) * rz);
    const crowded = this.runoff.state === 'driving'
      && Math.abs(along) < 7.5
      && Math.abs(across) < 3.4
      && playerSpeed >= CROWD_SPEED
      && closingSide > 0.8;

    const contacted = this.contactedThisStep || bodyGap(player, v) <= 0.15;
    const stepImpactSpeed = Math.max(this.contactImpulseSpeed, playerSpeed);
    this.contactedThisStep = false;
    this.contactImpulseSpeed = 0;

    if (this.runoff.state === 'ditched') {
      const brake = { throttle: 0, steer: 0, handbrake: true };
      this.terrain.withGroundContact(this.contact, () => v.update(Math.min(dt, 0.05), brake, () => {
        this.contacts.resolve(v);
      }));
      this.runoff.tick(dt, {
        onRoad: !!hit,
        roadDist: hit?.dist ?? Infinity,
        roadHalfWidth: hit?.road.halfWidth ?? 0,
        contacted: false,
        crowded: false,
        playerSpeed: 0,
      });
      return;
    }

    this.shoveTimer = Math.max(0, this.shoveTimer - dt);
    const end = !hit || [hit.road.pts[0], hit.road.pts.at(-1)!].some(([ex, ez]) => {
      const ahead = (ex - v.x) * fx + (ez - v.z) * fz;
      return ahead > 0 && Math.hypot(ex - v.x, ez - v.z) < 22 && !this.roads.nearest(ex, ez, 8, r => r !== hit.road && this.eligible(r));
    });

    let input = autopilot(v, this.roads, end ? 0 : CRUISE_SPEED, this.eligible);
    if (end) {
      input.throttle = v.speed > 0.1 ? -1 : 0;
      input.handbrake = true;
    } else if (this.shoveTimer > 0) {
      // Shoved by the player: lose lane hold briefly and veer toward the shoulder.
      input = { throttle: 0.25, steer: this.shoveDir * 0.85, handbrake: false };
    } else if (crowded) {
      // Crowded by the player: swerve away from the player's side toward the shoulder.
      const awayDir = across <= 0 ? 1 : -1;
      input = { throttle: 0.5, steer: awayDir * 0.75, handbrake: false };
    }

    this.terrain.withGroundContact(this.contact, () => v.update(Math.min(dt, 0.05), input, () => {
      this.contacts.resolve(v);
    }));

    this.stuck = Math.abs(v.speed) < 0.25 ? this.stuck + dt : 0;

    const after = this.roadSurfaceAt(v.x, v.z);
    const tickInput: SantaTickInput = {
      onRoad: after.onRoad,
      roadDist: after.roadDist,
      roadHalfWidth: after.roadHalfWidth,
      contacted,
      crowded,
      playerSpeed: stepImpactSpeed,
    };
    const event = this.runoff.tick(dt, tickInput);
    if (event === 'offRoad') {
      this.shift.reportScore(SANTA_OFFENCE_KIND, v.x, v.z, Math.max(this.runoff.impactSpeed, stepImpactSpeed));
    }
  }

  /** Check every nearby public road surface (not just the single nearest centreline) so wide pavement always counts as on-road. */
  private roadSurfaceAt(x: number, z: number): { onRoad: boolean; roadDist: number; roadHalfWidth: number } {
    const samples: RoadSurfaceSample[] = [];
    this.roads.forEachNearbySegment(x, z, 20, (road, s) => {
      if (road.kind > 3) return;
      const [ax, az] = road.pts[s], [bx, bz] = road.pts[s + 1];
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      const dist = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (dist <= 20 + road.halfWidth) samples.push({ dist, halfWidth: road.halfWidth });
    });
    return bestRoadSurface(samples);
  }

  /** Get Fired end-card summary line (empty when Santa was never ditched). */
  summary(): string {
    return santaSummary(this.runoff.ditchedCount);
  }
}
