/**
 * The self-driving cab in the game: it reads the world for the driver (driver.ts), gives the vehicle the driver's
 * pedals, and shows the trip. The chunk loads only when the player chooses the cab.
 *
 * Another mode (a taxi job) uses `cab.driver` for its trips. See README.md in this folder.
 */
import { addressPicker } from './addresses';
import { civicStop, type CivicIndex } from '../civics';
import type { Input, Vehicle } from '../vehicle';
import type { Roads } from '../roads';
import type { Bounds } from '../playable-bounds';
import type * as THREE from 'three';
import type { Place } from '../places';
import { AREA_CROSSINGS_SHORE_AFTER, PORTHOOD_SHORE_AFTER_MID_Y, type AreaCrossing, type CrossingHandoff } from '../area-crossings-rules';
import { cabAreas, destinations, mapLoader, mapPlaces, onDeck } from './maps';
import { findTrip, gateKey, nextLeg, readTransfer, validStop, type CabMode, type Itinerary, type Path, type Transfer, type TripMap, type TripStop } from './trip';
import { signalGap, type SignalHook } from '../traffic-signal-rules';
import type { Solid } from '../parked';
import { CRAZY_SPEED } from './crazy';
import { CabDriver, REFUSAL, type RoadBody, type TripAnswer } from './driver';
import { cabNetwork, type CabNetwork, type StopRequest } from './route';
import type { CabRig } from './model';
import { drawScreen } from './screen';
import { CabUI, type Destination } from './ui';
export { buildCab, CAB_SPEC, CAB_ENGINE, type CabRig } from './model';

type MovingCar = { readonly active: boolean; readonly speed: number; readonly solid: Solid };
export interface CabWorld {
  civics(id: string): Promise<CivicIndex[]>;
  readonly area: string; readonly mid: readonly number[];
  readonly connected?: { arrival: CrossingHandoff | null; fit: Parameters<typeof mapLoader>[1] };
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
  get selectedMode(): CabMode { return this.ui.mode; }
  private gate?: AreaCrossing;
  private afterCrossing?: 'manual' | 'cancel';
  get crossingDone() { return this.driver.crossed ? this.gate : undefined; }

  /** A map seam can span hundreds of metres without playable terrain.
   * Drive that strip before the ordinary page handoff. */
  cross(c: AreaCrossing): boolean {
    const d = this.driver;
    if (d.crossing) return true;
    if (!d.trip?.crazy || d.state !== 'driving' || !d.line || this.itinerary?.gates[0] !== gateKey(c)) return false;
    // The terrain cache may still be loading. Use the map that proved
    // this itinerary, including when Judique is an intermediate leg.
    if (this.itinerary.portHoodOverlap && c.from === 'judique' && c.to === 'porthood')
      c = AREA_CROSSINGS_SHORE_AFTER.find(g => gateKey(g) === gateKey(c)) ?? c;
    this.gate = c;
    this.afterCrossing = undefined;
    const [e, n] = this.world.village;
    d.cross(this.world.vehicle, { x: c.arriveE - e, z: n - c.arriveN, heading: c.arriveHeading * Math.PI / 180 });
    return true;
  }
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
  private generation = 0;
  private readonly map: TripMap;
  private readonly load: ReturnType<typeof mapLoader>;
  itinerary: Itinerary | null = null;
  private retry: Transfer | null = null;
  constructor(private readonly world: CabWorld) {
    const { vehicle, signals } = world;
    // The graph takes about half a second. Build it now, behind the title card, and not at the first question.
    this.driver = new CabDriver(this.network, vehicle.spec);
    this.map = { area: world.area, village: world.village, mid: world.mid, net: this.network };
    this.load = mapLoader(this.map, world.connected?.fit ?? (() => {}));
    this.around = { bodies: this.bodies, signal: Infinity, held: false,
      signalled: (x, z) => !!signals?.stops.some(s => Math.hypot(s.x - x, s.z - z) < 32) };
    this.placed = world.placements(); this.assist = vehicle.assist;
    const indexes = new Map<string, Promise<CivicIndex[]>>();
    const read = (id: string) => {
      const result = indexes.get(id) ?? world.civics(id).then(items => {
        if (!items.length) indexes.delete(id);
        return items;
      });
      indexes.set(id, result);
      return result;
    };
    this.ui = new CabUI({
      planner: world.connected ? {
        map: this.map, load: this.load, at: vehicle, half: vehicle.spec.halfWidth, read,
        items: async id => {
          if (id === world.area) return this.destinations();
          const map = await this.load(id);
          return destinations(map, mapPlaces(map));
        },
        dismiss: () => { this.generation++; },
        start: (stops, mode) => this.startTrip(stops, mode),
      } : undefined,
      distance: p => Math.hypot(p.east - world.village[0] - vehicle.x, p.north - world.village[1] + vehicle.z),
      civicSearch: () => {
        const picker = addressPicker(this.map, vehicle, vehicle.spec.halfWidth, world.connected ? this.load : undefined,
          async () => (await Promise.all(cabAreas.map(a => read(a.id)))).flat());
        return async id => {
          const [index] = await read(id);
          return index ? picker(index) : null;
        };
      },
      touch: world.touch, canOpen: () => !this.driver.crossing && world.canOpen(), pause: p => world.pause(p),
      destinations: () => this.destinations(), here: () => vehicle,
      areas: world.connected ? cabAreas : [], area: world.area,
      browse: async id => {
        const map = await this.load(id);
        return { items: destinations(map, mapPlaces(map)), here: { x: vehicle.x + world.village[0] - map.village[0], z: vehicle.z - world.village[1] + map.village[1] } };
      },
      ride: (d, area) => {
        if (d.civic) {
          const stop = civicStop(d.civic);
          return world.connected ? this.startTrip([stop], this.selectedMode) : this.local(stop, stop.label);
        }
        const stop = { x: d.x, z: d.z, reach: d.reach, street: d.kind === 'street' ? d.name : undefined };
        return area === world.area ? this.toPoint(stop, d.name) : this.startTrip([{ ...stop, area, label: d.name }], this.selectedMode);
      },
      dismiss: () => { this.generation++; },
      stop: () => this.driver.stop(vehicle), resume: () => this.retry ? this.retryRide(this.retry) : this.resume(), cancel: () => {
        if (this.driver.crossing) {
          this.afterCrossing = 'cancel';
          this.driver.resume(vehicle);
          this.say('Ending the trip on the next road.');
        } else { this.forget(); this.driver.cancel(vehicle); }
      }, openMap: world.openMap,
      ...(world.town ? { shift: { start: (auto: boolean) => { void this.work(auto); }, press: (id: Parameters<NonNullable<CabRide['fares']>['press']>[0]) => this.press(id), main: () => this.working && (this.fares!.main(), true), refuse: () => world.refuse() } } : {}),
    });
    this.driver.onResult(result => {
      if (result.end !== 'arrived') this.generation++;
      const trip = this.itinerary;
      this.itinerary = null;
      if (result.end !== 'arrived' || !trip || trip.gates.length || !trip.onward.length || this.driver.trip) return;
      // The next map can take seconds to load. Keep the verified onward
      // gates with the ride so control never lapses between two stops.
      const [path, ...onward] = trip.onward;
      const next = { ...trip, index: trip.index + 1, gates: path.gates, stop: path.stop, onward };
      const want = nextLeg(this.map, next);
      const refused = world.refuse();
      if (!want || refused) {
        this.waitForRetry({ trip: next, progress: { metres: 0, seconds: 0, takeovers: 0, reroutes: 0, rounds: 0, recoveries: 0 }, control: 'stopped' },
          refused ?? 'The next stop is no longer available.');
        return;
      }
      const answer = this.driver.request(vehicle, want, next.stops[next.index].label, next.mode === 'crazy');
      if (!answer.ok) {
        this.waitForRetry({ trip: next, progress: { metres: 0, seconds: 0, takeovers: 0, reroutes: 0, rounds: 0, recoveries: 0 }, control: 'stopped' }, answer.text);
        return;
      }
      next.remaining = next.gates.length ? Math.max(0, path.metres - answer.metres) : 0;
      this.itinerary = next;
    });
    const arrival = world.connected?.arrival;
    if (arrival?.cab) this.restore(arrival);
    window.addEventListener('pageshow', this.returnToPage);
  }
  get network(): CabNetwork {
    // A span is known from the map before its deck is built.
    return this.net ??= cabNetwork(this.world.roads.roads, this.world.bounds, this.world.extension, this.world.houses, onDeck(this.world.roads.bridgeRuns()));
  }
  // History can revive the old map, including its pre-navigation driving line.
  private readonly returnToPage = (event: PageTransitionEvent) => {
    if (event.persisted && !this.working) {
      this.forget();
      this.driver.moved(this.world.vehicle);
    }
  };
  /** The player changed to another vehicle on the road: the cab is gone, with its trip and its panel. */
  dispose(): void { window.removeEventListener('pageshow', this.returnToPage); this.generation++; this.asked++; this.fares?.dispose(); this.fares = null; this.driver.cancel(this.world.vehicle); this.world.vehicle.canDrift = true; this.ui.dispose(); }
  /** A cab shift is on. */
  get working(): boolean { return !!this.fares?.job.on; }
  /** Start a cab shift: `auto` lets the cab work by itself. */
  async work(auto: boolean): Promise<boolean> {
    this.generation++;
    const { town } = this.world, ask = ++this.asked;
    if (!town || this.driver.crossing || this.world.refuse()) return false;
    // Already at work: the other choice only changes who drives, and keeps the fares and the passenger.
    if (this.working) { if (auto) this.fares!.job.letDrive(); else this.fares!.job.takeWheel(); return true; }
    try { const part = await town.load(); if (ask !== this.asked) return false; this.fares ??= part.createFares(this, { ...this.world, town }, Math.floor(Math.random() * 2 ** 31)); }
    catch (error) { console.warn('The cab shift did not load.', error); this.say('The cab shift did not load. Try again.'); return false; }
    this.forget();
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
  go(x: number, z: number, label: string, reach?: number): TripAnswer {
    return this.local({ x, z, reach }, label);
  }
  async toPoint(want: StopRequest, label: string, current?: () => boolean, area?: string): Promise<TripAnswer> {
    if (area && area !== this.map.area && this.world.connected) {
      const generation = ++this.generation, placed = this.world.placements(), revision = this.driver.revision;
      const east = this.map.village[0] + want.x, north = this.map.village[1] - want.z;
      let map: TripMap;
      try { map = await this.load(area); }
      catch { return { ok: false, reason: 'not-ready', text: 'The road map did not load. Try again.' }; }
      if (generation !== this.generation || revision !== this.driver.revision || placed !== this.world.placements() || current && !current())
        return { ok: false, reason: 'not-ready', text: 'The ride changed.' };
      return this.begin([{ ...want, area, label, east, north, x: east - map.village[0], z: map.village[1] - north }], 0, this.selectedMode, undefined, current);
    }
    const answer = this.local(want, label);
    // Some roads leave the current map and re-enter on a different component.
    if (answer.ok || answer.reason !== 'not-connected' || !this.world.connected) return answer;
    return this.begin([{ ...want, area: this.map.area, label }], 0, this.selectedMode, undefined, current);
  }
  private local(want: StopRequest, label: string): TripAnswer {
    this.generation++;
    const no = this.driver.crossing ? 'Wait for the next road.' : this.world.refuse();
    const answer: TripAnswer = no ? { ok: false, reason: 'not-ready', text: no }
      : this.working ? { ok: false, reason: 'not-ready', text: 'The cab is on shift. End the shift first.' }
      : this.driver.request(this.world.vehicle, want, label, this.selectedMode === 'crazy');
    if (answer.ok) {
      this.retry = null;
      const { curb } = answer.trip, [e, n] = this.map.village, point = want.civic ?? want;
      this.itinerary = { mode: this.selectedMode, onward: [], stops: [{ ...want, area: this.map.area, label }], index: 0, gates: [], remaining: 0,
        stop: { street: curb.street, east: e + curb.x, north: n - curb.z, distance: Math.hypot(curb.x - point.x, curb.z - point.z) } };
    }
    this.say(answer.ok ? '' : answer.text);
    return answer;
  }
  startTrip(stops: readonly TripStop[], mode: CabMode = 'regular'): Promise<TripAnswer> {
    return this.begin(stops, 0, mode);
  }

  private async begin(stops: readonly TripStop[], index: number, mode: CabMode, manual?: Transfer['progress'], current?: () => boolean): Promise<TripAnswer> {
    const { vehicle } = this.world, generation = ++this.generation, placed = this.world.placements(), revision = this.driver.revision;
    const refuse = (text: string): TripAnswer => {
      if (generation === this.generation) this.say(text);
      return { ok: false, reason: 'not-ready', text };
    };
    if (this.driver.crossing || !stops.length || !stops.every(validStop) || this.working || !this.world.connected) return refuse('A connected cab ride is unavailable here.');
    const target = stops[index];
    let portHoodOverlap = false;
    const load = async (area: string) => {
      const map = await this.load(area);
      if (area === 'porthood') portHoodOverlap = map.mid[1] <= PORTHOOD_SHORE_AFTER_MID_Y;
      return map;
    };
    try {
      const path = await findTrip(this.map, vehicle, target, vehicle.spec.halfWidth, load, { mode });
      // Check onward stops before replacing a ride. The driver will plan
      // again from the actual curb after each stop.
      const onward: Pick<Path, 'gates' | 'metres' | 'stop'>[] = [];
      let previous = path;
      for (let i = index + 1; i < stops.length && typeof previous !== 'string'; i++) {
        const map = await this.load(stops[i - 1].area);
        previous = await findTrip(map, previous.end, stops[i], vehicle.spec.halfWidth, load);
        if (typeof previous !== 'string') onward.push({ gates: previous.gates, metres: previous.metres, stop: previous.stop });
      }
      if (current && !current() || generation !== this.generation || revision !== this.driver.revision || placed !== this.world.placements()) return refuse('The ride changed.');
      if (this.working || this.world.refuse()) return refuse(this.world.refuse() ?? 'End the shift first.');
      if (typeof path === 'string' || typeof previous === 'string') {
        const reason = typeof previous === 'string' ? previous : 'not-connected';
        const text = reason === 'not-ready' ? 'A road map did not load. Try again.' : REFUSAL[reason];
        this.say(text);
        return { ok: false, reason, text };
      }
      const trip: Itinerary = { stops, index, mode, portHoodOverlap, onward, gates: path.gates, remaining: 0, stop: path.stop };
      const want = nextLeg(this.map, trip);
      if (!want) return refuse('The road map changed. Try again.');
      const answer = this.driver.request(vehicle, want, target.label, mode === 'crazy');
      if (!answer.ok) { this.say(answer.text); return answer; }
      trip.remaining = trip.gates.length ? Math.max(0, path.metres - answer.metres) : 0;
      this.retry = null;
      this.itinerary = trip;
      this.ui.mode = mode;
      if (manual) this.driver.continueRide(manual, 'manual');
      this.say('');
      return { ...answer, metres: path.metres, seconds: mode === 'crazy' ? path.metres / CRAZY_SPEED : path.seconds };
    } catch {
      return refuse('A road map did not load. Try again.');
    }
  }

  transfer(c: AreaCrossing): Transfer | undefined {
    const t = this.itinerary, d = this.driver;
    if (!t || this.working || this.placed !== this.world.placements()) return;
    if (this.retry) return { ...this.retry, control: 'manual', replan: true };
    if (!d.trip || d.crossing && this.afterCrossing === 'cancel') return;
    const control = d.crossing && this.afterCrossing === 'manual' || d.state === 'manual' ? 'manual' : d.state === 'stopped' || d.state === 'stopping' ? 'stopped' : 'driving';
    if (t.gates[0] !== gateKey(c))
      return { trip: t, progress: d.progress(), control: 'manual', replan: true };
    const seam = Math.hypot(c.gateE - c.arriveE, c.gateN - c.arriveN);
    return { trip: { ...t, gates: t.gates.slice(1), remaining: Math.max(0, t.remaining - seam) }, control, progress: d.progress() };
  }

  private forget(): void {
    this.generation++;
    this.itinerary = this.retry = null;
  }
  private waitForRetry(data: Transfer, text: string): void {
    this.retry = data;
    this.itinerary = data.trip;
    this.say(text);
  }
  private async retryRide({ trip, progress }: Transfer): Promise<void> {
    const answer = await this.begin(trip.stops, trip.index, trip.mode);
    if (answer.ok && answer.trip === this.driver.trip) this.driver.continueRide(progress, 'driving');
  }
  private restore(handoff: CrossingHandoff): void {
    const data = readTransfer(handoff.cab, this.map);
    if (!data) { this.say('The previous ride could not be restored.'); return; }
    const no = this.world.refuse();
    if (no) { this.waitForRetry(data, no); return; }
    const { trip, progress, control } = data;
    this.ui.mode = trip.mode;
    if (data.replan) {
      this.waitForRetry(data, 'Finding a route from this crossing…');
      void this.begin(trip.stops, trip.index, trip.mode, progress);
      return;
    }
    const want = nextLeg(this.map, trip)!;
    const at = this.world.vehicle;
    const answer = this.driver.request({ x: at.x, z: at.z, heading: at.heading, surfaceName: at.surfaceName, speed: handoff.speed }, want, trip.stops[trip.index].label, trip.mode === 'crazy');
    if (!answer.ok) { this.waitForRetry(data, answer.text); return; }
    trip.remaining = trip.gates.length ? Math.max(0, trip.remaining - answer.metres) : 0;
    this.itinerary = trip;
    this.driver.continueRide(progress, control);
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
    if (placed !== this.placed) { this.forget(); this.placed = placed; if (d.state !== 'idle') d.moved(v); }
    if (this.retry && d.trip) this.forget();
    this.drove = true;
    const job = this.fares?.job;
    if (job?.on && this.world.refuse()) { this.fares!.end(); this.finish(false); }
    // Nobody drives while a door is open. The driver still holds its brake, and hears a jump.
    if (job?.on && job.locked) { if (dt > 0) d.drive(dt, v, this.around); return { throttle: 0, steer: 0, handbrake: true }; }
    if (job?.hold && !(Math.abs(own.throttle) > TAKE || Math.abs(own.steer) > TAKE || own.handbrake)) { if (dt > 0) d.drive(dt, v, this.around); return { throttle: v.speed > .5 ? -.4 : v.speed < -.5 ? .4 : 0, steer: 0, handbrake: Math.abs(v.speed) < .6 }; }
    const push = Math.abs(own.throttle) > TAKE || Math.abs(own.steer) > TAKE || own.handbrake;
    if (push && (d.engaged || this.retry)) this.generation++;
    if (push && job?.on && job.auto) job.takeWheel();
    if (d.crossing && push) {
      this.afterCrossing ??= 'manual';
      this.say('Take the wheel on the next map.');
    } else if (d.engaged && push) {
      // A parked cab simply belongs to the player again. On the way, the trip waits.
      d.takeOver();
    }
    if (d.engaged && d.state !== 'arrived') {
      const no = this.world.refuse();
      if (no) {
        if (d.crossing) d.stop(v);
        else d.takeOver();
        this.say(no);
      }
    }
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
    this.ui.crossing(d.crossing && this.gate?.kind === 'seam' ? this.gate.road : undefined, d.along, d.line?.end ?? 0);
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
    const remaining = d.left + Math.max(0, (this.itinerary?.remaining ?? 0) - (d.crossing && this.gate
      ? Math.hypot(this.gate.gateE - this.gate.arriveE, this.gate.gateN - this.gate.arriveN) : 0));
    if (this.itinerary && !this.itinerary.gates.length && d.trip) {
      const { curb, want } = d.trip, point = want.civic ?? want;
      this.itinerary.stop = { street: curb.street, east: this.map.village[0] + curb.x, north: this.map.village[1] - curb.z,
        distance: Math.hypot(curb.x - point.x, curb.z - point.z) };
    }
    const stop = this.itinerary?.stop;
    const offset = stop && stop.distance > 5 ? [stop.street ?? 'Curb', Math.round(stop.distance) + ' m from pin'].join(' · ') : '';
    const ride = this.itinerary;
    const order = ride && ride.stops.length > 1 ? `Point ${ride.index + 1} of ${ride.stops.length}` : undefined;
    this.ui.update({ order, offset, state: this.retry ? 'manual' : d.state, label: this.retry?.trip.stops[this.retry.trip.index].label ?? d.trip?.label ?? d.result?.label ?? '', doing: d.doing, left: remaining, message: this.message, result: d.result, refuse: this.world.refuse(), turn }, visible, shift);
    const title = shift ? shift.title : d.trip?.label ?? (d.state === 'arrived' ? d.result?.label ?? '' : 'Where to?');
    const note = shift ? shift.note : d.state === 'arrived' ? 'You have arrived' : d.trip ? d.doing || turn || 'On the way' : this.world.touch ? 'Press WHERE TO' : 'Press J to choose';
    const view = { title, note, left: remaining, speed: Math.abs(v.speed) * 3.6, self: d.engaged, route: this.ahead(), x: v.x, z: v.z, heading: v.heading };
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
    return this.list = destinations(this.map, this.world.places());
  }
}
export function createCab(world: CabWorld): CabRide { return new CabRide(world); }
