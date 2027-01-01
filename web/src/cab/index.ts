/**
 * The self-driving cab in the game: it reads the world for the driver (driver.ts), gives the vehicle the driver's
 * pedals, and shows the trip. The chunk loads only when the player chooses the cab.
 *
 * Another mode (a taxi job) uses `cab.driver` for its trips. See README.md in this folder.
 */
import { cabAddressSearch } from './addresses';
import { civicStop, type Civic, type CivicIndex } from '../civics';
import type { Input, Vehicle } from '../vehicle';
import type { Roads } from '../roads';
import type { Bounds } from '../playable-bounds';
import type * as THREE from 'three';
import type { Place } from '../places';
import { placePosition } from '../places';
import { signalGap, type SignalHook } from '../traffic-signal-rules';
import type { Solid } from '../parked';
import { CabDriver, type RoadBody, type TripAnswer } from './driver';
import { cabNetwork, CURB_REACH, type CabNetwork } from './route';
import type { CabRig } from './model';
import { drawScreen } from './screen';
import { CabUI, type Destination } from './ui';
export { buildCab, CAB_SPEC, CAB_ENGINE, type CabRig } from './model';

type MovingCar = { readonly active: boolean; readonly speed: number; readonly solid: Solid };
export interface CabWorld {
  readonly vehicle: Vehicle; readonly rig: CabRig; readonly roads: Roads;
  readonly bounds: Bounds | null; readonly extension: Bounds | null; readonly village: readonly [number, number];
  readonly houses: readonly { id: number; x: number; z: number; kind: 'house' | 'barn' | 'shed' | 'large' }[];
  places(): readonly Place[];
  readonly signals: (SignalHook & { readonly stops: readonly { readonly x: number; readonly z: number }[] }) | null;
  /** The highway traffic. */
  cars(): readonly MovingCar[];
  /** Every other driver: the game's own, a queue at the canal, and other players. */
  drivers(): Iterable<{ readonly x: number; readonly z: number; readonly heading: number; readonly speed: number; readonly spec: { readonly halfLength: number; readonly halfWidth?: number } }>;
  /** Why the cab may not drive itself now (a room race, a scored run), or null. */
  refuse(): string | null;
  /** Grows each time the game places the car: a reset, a jump or a new start. */
  placements(): number;
  /** The game holds the car: an animal on the road, or a screen that takes the pedals. */
  held(): false | 'animal' | 'screen';
  canOpen(): boolean;
  pause(paused: boolean): void;
  openMap?(): void;
  readonly touch: boolean;
  readonly civics: Promise<CivicIndex[]> | null;
  /** Port Hawkesbury, where the cab can work a shift (fares/). Null on the other maps. */
  readonly town: {
    readonly scene: THREE.Scene; readonly low: boolean;
    /** The chunk of the shift. main.ts names it, so the offline copy of the game holds it. */
    load(): Promise<typeof import('./fares')>;
    /** The hour of the game's clock, 0 to 24. */
    hour(): number;
    place(x: number, z: number, heading: number): boolean;
    ground(x: number, z: number): number | null;
    open(x: number, z: number): boolean;
    readonly dark: number;
    /** Start to build the shaders that no view has needed yet (fares/scene.ts). */
    prepare(): void;
  } | null;
}

/** A push of this much on a pedal, the wheel or the brake takes the car from the cab. */
const TAKE = .2;

export class CabRide {
  readonly driver: CabDriver;
  readonly ui: CabUI;
  /** The reason of the last refusal, for the screen. */
  message = '';
  private messageTime = 0;
  private net: CabNetwork | undefined;
  private list: Destination[] | null = null;
  private readonly bodies: RoadBody[] = [];
  private readonly around: { bodies: RoadBody[]; signal: number; held: false | 'animal' | 'screen'; signalled(x: number, z: number): boolean };
  private placed: number;
  private shown = '';
  private clock = 0;
  private seen = '';
  private assist: number;
  /** The cab shift, from its first start (fares/). */
  fares: import('./fares').Fares | null = null;
  private drove = false;
  private asked = 0;
  constructor(private readonly world: CabWorld) {
    const { vehicle, signals } = world;
    // The graph takes about half a second. Build it now, behind the title card, and not at the first question.
    this.driver = new CabDriver(this.network, vehicle.spec);
    this.around = { bodies: this.bodies, signal: Infinity, held: false,
      signalled: (x, z) => !!signals?.stops.some(s => Math.hypot(s.x - x, s.z - z) < 32) };
    this.placed = world.placements(); this.assist = vehicle.assist;
    this.ui = new CabUI({
      touch: world.touch, canOpen: () => world.canOpen(), pause: p => world.pause(p),
      destinations: () => this.destinations(), here: () => vehicle,
      civicSearch: async () => {
        const [index] = await world.civics ?? [];
        return index ? cabAddressSearch(index, this.network, vehicle, vehicle.spec.halfWidth) : null;
      },
      ride: d => this.go(d.x, d.z, d.name, d.reach, d.civic),
      stop: () => this.driver.stop(vehicle), resume: () => this.resume(), cancel: () => this.driver.cancel(vehicle), openMap: world.openMap,
      ...(world.town ? { shift: { start: (auto: boolean) => { void this.work(auto); }, press: (id: Parameters<NonNullable<CabRide['fares']>['press']>[0]) => this.press(id), main: () => this.working && (this.fares!.main(), true), refuse: () => world.refuse() } } : {}),
    });
  }
  get network(): CabNetwork {
    // A span is known from the map before its deck is built.
    const runs = this.world.roads.bridgeRuns(), onSpan = (x: number, z: number) => runs.some(r => r.pts.some((b, i) => {
      if (!i) return false;
      const a = r.pts[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r.halfWidth + 1;
    }));
    return this.net ??= cabNetwork(this.world.roads.roads, this.world.bounds, this.world.extension, this.world.houses, onSpan);
  }
  /** The player changed to another vehicle on the road: the cab is gone, with its trip and its panel. */
  dispose(): void { this.asked++; this.fares?.dispose(); this.fares = null; this.driver.cancel(this.world.vehicle); this.world.vehicle.canDrift = true; this.ui.dispose(); }
  /** A cab shift is on. */
  get working(): boolean { return !!this.fares?.job.on; }
  /** Start a cab shift: `auto` lets the cab work by itself. */
  async work(auto: boolean): Promise<boolean> {
    const { town } = this.world, ask = ++this.asked;
    if (!town || this.world.refuse()) return false;
    // Already at work: the other choice only changes who drives, and keeps the fares and the passenger.
    if (this.working) { if (auto) this.fares!.job.letDrive(); else this.fares!.job.takeWheel(); return true; }
    try { const part = await town.load(); if (ask !== this.asked) return false; this.fares ??= part.createFares(this, { ...this.world, town }, Math.floor(Math.random() * 2 ** 31)); }
    catch (error) { console.warn('The cab shift did not load.', error); this.say('The cab shift did not load. Try again.'); return false; }
    const on = this.fares.start(auto);
    if (!on) this.say('The cab cannot reach the town from here.');
    return on;
  }
  private press(id: Parameters<NonNullable<CabRide['fares']>['press']>[0]): void { this.fares?.press(id); if (this.fares?.job.phase === 'over') this.finish(); }
  /** The shift is over. `card` false: a race or a game needs the road now, so one line in the panel has to do. */
  private finish(card = true): void { const f = this.fares!, sum = f.summary(); f.job.close(); this.clock = 0; if (card) this.ui.summary(sum); else this.say(`The shift ended. ${sum.title}.`); }
  /** The camera at a stop, while the cab works by itself. False: the ordinary camera. */
  aim(camera: THREE.PerspectiveCamera, dt: number): boolean { return !!this.fares?.scene.aim(camera, dt); }
  /** Ask the cab to drive to the curb by a world point. */
  go(x: number, z: number, label: string, reach?: number, civic?: Civic): TripAnswer {
    const no = this.world.refuse();
    const answer: TripAnswer = no ? { ok: false, reason: 'not-ready', text: no }
      : this.working ? { ok: false, reason: 'not-ready', text: 'The cab is on shift. End the shift first.' }
      : this.driver.request(this.world.vehicle, civic ? civicStop(civic) : { x, z, ...(reach ? { reach } : {}) }, label);
    this.say(answer.ok ? '' : answer.text);
    return answer;
  }
  resume(): TripAnswer {
    const no = this.world.refuse();
    const answer: TripAnswer = no ? { ok: false, reason: 'not-ready', text: no } : this.driver.resume(this.world.vehicle);
    this.say(answer.ok ? '' : answer.text);
    return answer;
  }
  private say(text: string): void { this.message = text; this.messageTime = text ? 7 : 0; }

  /** The pedals for this frame: the cab's while it drives, else the player's own. */
  input(dt: number, own: Input): Input {
    const { vehicle: v } = this.world, d = this.driver;
    const placed = this.world.placements();
    if (placed !== this.placed) { this.placed = placed; if (d.state !== 'idle') d.moved(v); }
    this.drove = true;
    const job = this.fares?.job;
    if (job?.on && this.world.refuse()) { this.fares!.end(); this.finish(false); }
    // Nobody drives while a door is open. The driver still holds its brake, and hears a jump.
    if (job?.on && job.locked) { if (dt > 0) d.drive(dt, v, this.around); return { throttle: 0, steer: 0, handbrake: true }; }
    if (job?.hold && !(Math.abs(own.throttle) > TAKE || Math.abs(own.steer) > TAKE || own.handbrake)) { if (dt > 0) d.drive(dt, v, this.around); return { throttle: v.speed > .5 ? -.4 : v.speed < -.5 ? .4 : 0, steer: 0, handbrake: Math.abs(v.speed) < .6 }; }
    const push = Math.abs(own.throttle) > TAKE || Math.abs(own.steer) > TAKE || own.handbrake;
    if (push && job?.on && job.auto) job.takeWheel();
    if (d.engaged && push) {
      // A parked cab simply belongs to the player again. On the way, the trip waits.
      d.takeOver();
    }
    if (d.engaged && d.state !== 'arrived') { const no = this.world.refuse(); if (no) { d.takeOver(); this.say(no); } }
    if (!d.engaged) { if (v.assist === 0) v.assist = this.assist; v.canDrift = true; if (dt > 0) d.drive(dt, v, this.around); return own; }
    if (v.assist !== 0) { this.assist = v.assist; v.assist = 0; }   // the cab keeps its own lane
    v.canDrift = false;
    this.look();
    const pedals = dt > 0 ? d.drive(dt, v, this.around) : null;
    return pedals ?? (dt > 0 ? own : { throttle: 0, steer: 0, handbrake: true });
  }
  private look(): void {
    const { vehicle: v } = this.world, out = this.bodies;
    out.length = 0;
    // Include opposing and fast following vehicles through both lane changes.
    const near = (x: number, z: number) => Math.abs(x - v.x) < 550 && Math.abs(z - v.z) < 550;
    for (const c of this.world.cars()) if (c.active && near(c.solid.x, c.solid.z))
      out.push({ x: c.solid.x, z: c.solid.z, heading: c.solid.heading, vx: Math.sin(c.solid.heading) * c.speed, vz: -Math.cos(c.solid.heading) * c.speed, halfLength: c.solid.half, halfWidth: c.solid.halfWidth });
    for (const o of this.world.drivers()) if (near(o.x, o.z))
      out.push({ x: o.x, z: o.z, heading: o.heading, vx: Math.sin(o.heading) * o.speed, vz: -Math.cos(o.heading) * o.speed, halfLength: o.spec.halfLength, halfWidth: o.spec.halfWidth ?? 1 });
    this.around.signal = signalGap(this.world.signals, v.x, v.z, v.heading, v.speed);
    this.around.held = this.world.held();
  }

  /** After the drive: the light line, the shelf screen and the panel. */
  update(dt: number, visible: boolean): void {
    const d = this.driver, v = this.world.vehicle, { fares } = this;
    if (fares) { fares.update(dt, this.drove); if (fares.job.phase === 'over') this.finish(); }
    this.drove = false;
    if (this.messageTime > 0 && (this.messageTime -= dt) <= 0) this.message = '';
    // Four times a second, and at once when the state changes.
    this.clock -= dt;
    const now = `${d.state}|${this.message}|${visible}|${fares?.stamp ?? ''}`;
    if (this.clock > 0 && now === this.seen) return;
    this.clock = .25; this.seen = now;
    const turn = this.turn(), shift = fares?.view() ?? null;
    this.world.rig.setLight(shift ? shift.light : d.state === 'arrived' || d.state === 'stopped' ? 'rest' : d.engaged ? 'self' : 'player');
    this.ui.update({ state: d.state, label: d.trip?.label ?? d.result?.label ?? '', doing: d.doing, left: d.left, message: this.message, result: d.result, refuse: this.world.refuse(), turn }, visible, shift);
    const title = shift ? shift.title : d.trip?.label ?? (d.state === 'arrived' ? d.result?.label ?? '' : 'Where to?');
    const note = shift ? shift.note : d.state === 'arrived' ? 'You have arrived' : d.trip ? d.doing || turn || 'On the way' : this.world.touch ? 'Press WHERE TO' : 'Press J to choose';
    const view = { title, note, left: d.left, speed: Math.abs(v.speed) * 3.6, self: d.engaged, route: this.ahead(), x: v.x, z: v.z, heading: v.heading };
    const key = `${title}|${note}|${Math.round(view.left / 10)}|${Math.round(view.speed)}|${view.self}|${view.route.length ? Math.round(v.x) + ',' + Math.round(v.z) + ',' + v.heading.toFixed(1) : ''}`;
    if (key !== this.shown) { this.shown = key; drawScreen(this.world.rig.screen, view); }
  }
  /** The line ahead, a point each ten metres. */
  private ahead(): [number, number][] {
    const d = this.driver, line = d.line, out: [number, number][] = [];
    if (!line) return out;
    for (let i = 0; i < line.pts.length && line.along[i] <= line.end; i += 10) if (line.along[i] >= d.along - 10 && line.along[i] < d.along + 420) out.push([line.pts[i].x, line.pts[i].z]);
    return out;
  }
  /** The next turn in words, when it is near. */
  private turn(): string {
    const d = this.driver, line = d.line;
    if (!line || d.state !== 'driving') return '';
    const { edges } = this.network.graph;
    for (let i = 0; i < line.pts.length; i++) {
      if (line.along[i] < d.along + 4 || i === 0) continue;
      if (line.along[i] > d.along + 260) break;
      const a = edges[line.pts[i - 1].edge], b = edges[line.pts[i].edge];
      if (a === b || a.roadName === b.roadName && a.roadName) continue;
      const turn = Math.atan2(Math.sin(b.startHeading - a.endHeading), Math.cos(b.startHeading - a.endHeading));
      if (Math.abs(turn) < .5) continue;
      return `${turn < 0 ? 'Left' : 'Right'}${b.roadName ? ` on ${b.roadName}` : ''} in ${Math.round((line.along[i] - d.along) / 10) * 10} m`;
    }
    return '';
  }

  /** The places of the map, each named street, and each named corner. */
  private destinations(): readonly Destination[] {
    if (this.list) return this.list;
    const out: Destination[] = [], { graph } = this.network;
    for (const p of this.world.places()) {
      if (p.trip || p.mission) continue;
      const at = p.spawn ?? p, q = placePosition(at, this.world.village);
      out.push({ kind: 'place', name: p.name, ...q, reach: Math.max(CURB_REACH, (p.radius ?? 0) + 40) });
    }
    const streets = new Map<string, { length: number; best: number; x: number; z: number }>();
    for (const e of graph.edges) {
      if (!e.roadName || e.id > e.twin || e.bridge || e.length < 24) continue;
      const row = streets.get(e.roadName) ?? { length: 0, best: -1, x: 0, z: 0 }, m = e.pts[e.pts.length >> 1];
      // The middle of the longest piece in the town, or anywhere when the street is not in the town.
      const value = e.length - Math.hypot(m[0], m[1]) * .2;
      if (row.best < 0 || value > row.length) { row.length = value; row.best = e.id; [row.x, row.z] = m; }
      streets.set(e.roadName, row);
    }
    for (const [name, s] of [...streets].sort((a, b) => a[0].localeCompare(b[0]))) out.push({ kind: 'street', name, x: s.x, z: s.z });
    for (const n of graph.nodes) {
      const names = [...new Set(n.outEdges.map(id => graph.edges[id].roadName).filter((q): q is string => !!q))].sort();
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) out.push({ kind: 'corner', name: `${names[i]} at ${names[j]}`, x: n.x, z: n.z });
    }
    return this.list = out;
  }
}
export function createCab(world: CabWorld): CabRide { return new CabRide(world); }
