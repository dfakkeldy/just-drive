/**
 * One cab shift in Port Hawkesbury: calls, passengers, stops and money. The same shift runs when the player drives and
 * when the cab drives itself. Only `auto` changes, also in the middle of a fare. No DOM and no three.js.
 *
 *              | to the pickup            | getting in, getting out     | riding
 * -------------|--------------------------|-----------------------------|-----------------------------------------
 * cab arrives  | getting in               | -                           | getting out
 * player stops | getting in, when at rest beside the passenger on the     | getting out, by the same rule
 *              | right side of the street |                             |
 * drives past  | nothing                  | the pedals are locked       | nothing
 * takes over   | the player has the wheel; the same call goes on         | the same fare goes on
 * pause        | the cab pulls over       | it finishes, then waits     | the cab pulls over
 * reset nearby | nothing is lost          | in: back to the curb; out: still a passenger | the passenger stays
 * jump away    | nothing is lost          | the same                    | the fare ends with no pay
 * no way there | another cab takes it     | -                           | the cab goes to another stop near by
 * end          | no fare, nobody is left in the cab or at the curb. A fare is paid once, after the passenger is out.
 */
import type { CabDriver, CabMotion, TripResult } from '../driver';
import { planRoute, type CabNetwork, type NoRoute } from '../route';
import { CallDesk, type Call, type DayPart } from './calls';
import { RANK, STOPS, STOP_REACH, type Stop } from './stops';

export type Phase = 'off' | 'call' | 'pickup' | 'boarding' | 'riding' | 'alighting' | 'over';
export interface Point { readonly x: number; readonly z: number }
/** What the passenger walks: along the edge of the street, and between there and the door. */
export interface Walk {
  readonly pts: readonly Point[]; readonly length: number;
  /** After getting out: where the passenger goes, away from the street. */
  readonly away: Point;
}
export interface Paid {
  readonly id: number; readonly name: string; readonly from: string; readonly to: string;
  readonly fare: number; readonly tip: number; /** Why there is a tip, or what cost it. */ readonly notes: readonly string[];
  readonly metres: number; readonly self: boolean;
}
export interface JobWorld {
  /** The cab. */
  readonly vehicle: CabMotion & { readonly vx: number; readonly vz: number };
  readonly driver: CabDriver; readonly net: CabNetwork; readonly village: readonly [number, number]; readonly seed: number;
  /** Other stops, for a check on made-up streets. The first one is the rank. */
  readonly stops?: readonly Stop[];
  part(): DayPart;
  /** Put the cab at the curb where a shift starts. Only `start` uses this, when no street leads from here to the town. */
  place(x: number, z: number, heading: number): boolean;
}

export const WALK_SPEED = 1.35, DOOR_TIME = .9, STEP_TIME = .8;
/** The radio is quiet for this long before the next call, seconds. */
export const QUIET_TIME = 1.5;
/** The cab takes a call by itself after this long, seconds. */
export const RING_TIME = 2.5;
/** The player's stop: at rest this long, seconds, and this near the passenger along the street, metres. */
export const STILL_TIME = 1, STOP_ALONG = 6;
/** A ride this much shorter than the straight line between the stops was not a drive: the cab was put there. */
const DRIVEN = .7;
/** A reset puts the cab on the nearest street. Further than this is a jump to another place, metres. */
export const RESET_REACH = 120;
/** Blocked for this long, seconds: another cab takes the call, or this one goes to another stop near by. */
export const PASS_ON = 45;
/** How far the other stop may be from the one that the passenger asked for, metres. */
const ELSEWHERE = 900;
/** The most of the fare that a tip adds for a good way, and for a smooth ride. */
const ROUTE_TIP = .12, SMOOTH_TIP = .13;
/** What a passenger feels as rough, m/s². A careful driver stays under 4 in a bend. */
const ROUGH = 4;

const sum = (pts: readonly Point[]) => { let m = 0; for (let i = 1; i < pts.length; i++) m += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return m; };
/** A point and a direction along a walk, `m` metres from its start. */
export function along(pts: readonly Point[], m: number): { x: number; z: number; heading: number } {
  let i = 1;
  for (; i < pts.length - 1; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); if (m <= d) break; m -= d; }
  const a = pts[i - 1], b = pts[i] ?? a, d = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = Math.max(0, Math.min(1, m / d));
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: Math.atan2(b.x - a.x, a.z - b.z) };
}

export class CabJob {
  phase: Phase = 'off';
  /** The cab drives. False: the player does. */
  auto = false;
  /** The cab waits at the side of the street. */
  paused = false;
  call: Call | null = null;
  /** Seconds in this phase. */
  clock = 0;
  walk: Walk | null = null;
  readonly fares: Paid[] = [];
  /** Calls and fares that came to nothing. */
  lost = 0;
  /** One line for the panel, and the seconds that it still shows. */
  note = '';
  private noteTime = 0;
  private trip = 0;
  private asked = 0;
  private tries = 0;
  private stuck = 0;
  private rest = 0;
  /** Destinations of this fare that the cab could not get to. */
  private readonly closed = new Set<string>();
  private last: Point | null = null;
  private readonly desk: CallDesk;
  private readonly off: () => void;
  // The ride, as the passenger feels it.
  private metres = 0; private byHand = 0; private rough = 0;
  private vx = 0; private vz = 0; private ax = 0; private az = 0;
  constructor(private readonly world: JobWorld) {
    this.desk = new CallDesk(world.net, world.village, world.driver.spec.halfWidth, world.seed, world.stops ?? STOPS);
    this.off = world.driver.onResult(r => this.hear(r));
  }
  dispose(): void { this.stopTrip(); this.phase = 'off'; this.call = null; this.off(); }

  get on(): boolean { return this.phase !== 'off' && this.phase !== 'over'; }
  /** Nobody drives while the doors are open. */
  get locked(): boolean { return this.phase === 'boarding' || this.phase === 'alighting'; }
  /** The cab works by itself and has no trip just now: it brakes, and waits. */
  get hold(): boolean { return this.on && this.auto && this.world.driver.state === 'idle'; }
  /** The stop that the cab goes to now. */
  get stop(): Stop | null { const c = this.call; return !c ? null : this.phase === 'pickup' || this.phase === 'boarding' || this.phase === 'call' ? c.from : c.to; }
  get target(): Point | null { return this.stop && this.phase !== 'call' ? this.desk.stand(this.stop) : null; }
  /** The curb at the stop. */
  get curb() { return this.target && this.desk.curb(this.stop!); }
  get total(): number { return this.fares.reduce((t, f) => t + f.fare + f.tip, 0); }
  /** 1 smooth, 0 rough. */
  get comfort(): number { return Math.max(0, 1 - this.rough); }
  /** 0 shut, 1 open. */
  get doors(): number {
    if (!this.walk || !this.locked) return 0;
    const t = this.clock, end = this.seconds;
    return Math.max(0, Math.min(1, t / DOOR_TIME, (end - t) / DOOR_TIME));
  }
  /** The length of this phase, seconds, while the doors are open. */
  get seconds(): number { const w = this.walk; return !w ? 0 : this.phase === 'boarding' ? Math.max(DOOR_TIME, w.length / WALK_SPEED) + STEP_TIME + DOOR_TIME : DOOR_TIME + STEP_TIME + DOOR_TIME; }
  /** The passenger is in the cab. */
  get aboard(): boolean {
    return this.phase === 'riding' || this.phase === 'boarding' && this.clock >= this.seconds - DOOR_TIME || this.phase === 'alighting' && this.clock < DOOR_TIME + STEP_TIME * .5;
  }

  /** Start the shift. False when the cab cannot get into the town at all. */
  start(auto: boolean): boolean {
    if (this.on) this.end();
    this.world.driver.cancel(this.world.vehicle);   // a trip of before the shift
    this.fares.length = 0; this.lost = 0; this.last = null; this.auto = auto; this.paused = false; this.call = null;
    this.next();
    if (!this.reaches()) {
      const rank = this.desk.curb(this.home);
      if (!rank || !this.world.place(rank.x, rank.z, rank.heading)) { this.phase = 'off'; return false; }
    }
    return true;
  }
  /** The cab rank: the curb by the cafe on Pitt Street, in the middle of the town. */
  private get home(): Stop { return this.world.stops?.[0] ?? RANK; }
  private reaches(): boolean {
    const way = planRoute(this.world.net, this.world.vehicle, { ...this.desk.stand(this.home), side: 'same', reach: STOP_REACH }, this.world.driver.spec.halfWidth);
    return typeof way === 'object' && way.metres < 9000;
  }
  private next(): void { this.closed.clear(); this.phase = 'call'; this.clock = 0; this.call = null; this.walk = null; this.trip = this.tries = this.stuck = this.rest = 0; this.asked = -9; }
  private say(text: string, seconds = 6): void { this.note = text; this.noteTime = seconds; }

  /** The player takes the call. */
  take(): void { if (this.phase === 'call' && this.call) { this.phase = 'pickup'; this.clock = 0; this.note = ''; } }
  /** The player leaves it to another cab. */
  skip(): void { if (this.phase === 'call' && this.call) { this.call = null; this.clock = 0; } }
  /** The cab pulls over and waits. */
  pause(): void { if (!this.on || this.paused) return; this.paused = true; if (this.auto && !this.locked) this.world.driver.stop(this.world.vehicle); }
  /** The cab drives, from here on. */
  letDrive(): void {
    if (!this.on) return;
    const d = this.world.driver;
    this.auto = true; this.paused = false; this.asked = -9; this.tries = 0; this.stuck = 0;
    if (d.trip && d.trip.id !== this.trip) d.cancel(this.world.vehicle);
    if (this.trip && d.trip?.id === this.trip && d.state !== 'driving' && !d.resume(this.world.vehicle).ok) this.stopTrip();
  }
  /** The player drives, from here on. */
  takeWheel(): void { if (!this.on || !this.auto) return; this.auto = false; this.paused = false; this.world.driver.takeOver(); }
  /** The shift is over, at any moment. */
  end(): void {
    if (!this.on) return;
    // A passenger who is out already has paid.
    if (this.phase === 'alighting' && !this.aboard) this.pay();
    else if (this.phase !== 'call') this.lost++;
    this.phase = 'over'; this.stopTrip(); this.call = null; this.walk = null; this.clock = 0; this.note = '';
  }
  /** After the summary. */
  close(): void { if (this.phase === 'over') this.phase = 'off'; }

  /** End the cab's own trip for this shift. Its result is not for us any more. */
  private stopTrip(): void {
    const d = this.world.driver, mine = !!this.trip && d.trip?.id === this.trip;
    this.trip = 0;
    if (mine) d.cancel(this.world.vehicle);
  }
  private hear(r: TripResult): void {
    if (!this.trip || r.id !== this.trip) return;
    this.trip = 0;
    if (r.end === 'arrived' && this.on) this.arrive(r);
    else if (r.end === 'cancelled') this.auto = false;
    // 'moved': step() sees the same jump and decides what it means.
  }
  private arrive(at: { readonly x: number; readonly z: number; readonly heading: number }): void {
    if (this.phase === 'pickup') this.open('boarding', at);
    else if (this.phase === 'riding') this.open('alighting', at);
  }
  private open(phase: 'boarding' | 'alighting', at: { readonly x: number; readonly z: number; readonly heading: number }): void {
    const stop = this.stop!, reach = this.world.driver.spec.halfWidth + .1;
    const stand: Point = this.target!, way = this.desk.curb(stop)?.heading ?? at.heading;
    const door: Point = { x: at.x + Math.cos(at.heading) * reach, z: at.z + Math.sin(at.heading) * reach };
    const s = Math.sin(way), c = Math.cos(way), ahead = (door.x - stand.x) * s - (door.z - stand.z) * c;
    // First along the edge of the street, then straight to the door: nobody walks in the lane.
    const pts = Math.abs(ahead) < .4 ? [stand, door] : [stand, { x: stand.x + s * ahead, z: stand.z - c * ahead }, door];
    if (phase === 'alighting') pts.reverse();
    this.phase = phase; this.clock = 0; this.rest = 0; this.walk = { pts, length: sum(pts), away: { x: stand.x + c * stop.walk, z: stand.z + s * stop.walk } };
    if (phase === 'boarding') { this.metres = this.byHand = this.rough = 0; this.ax = this.az = 0; }
  }

  /** One frame, after the cab moved. */
  step(dt: number): void {
    const at = this.world.vehicle;
    if (this.noteTime > 0 && (this.noteTime -= dt) <= 0) this.note = '';
    // A frame without time can follow a jump (a list over the road). Keep the old place, so the next frame sees the jump.
    if (!(dt > 0)) return;
    const was = this.last; this.last = { x: at.x, z: at.z };
    if (!this.on) return;
    const moved = was ? Math.hypot(at.x - was.x, at.z - was.z) : 0;
    if (moved > 4 + Math.abs(at.speed) * dt * 3) this.jumped(moved);
    else if (this.phase === 'riding') this.feel(dt, at, moved);
    this.clock += dt;
    const d = this.world.driver;
    // Steering takes the cab from itself (../index.ts). The shift follows.
    if (this.trip && d.trip?.id === this.trip && !this.locked) {
      if (this.auto && d.state === 'manual') { this.auto = false; this.paused = false; }
      else if (!this.auto && d.state === 'driving') { this.auto = true; this.paused = false; }
      else if (this.auto && d.state === 'stopped') this.paused = true;
    }

    if (this.phase === 'call') {
      if (!this.call) { if (this.clock > QUIET_TIME && (this.call = this.desk.ring(at, this.world.part()))) this.clock = 0; }
      else if (this.auto && !this.paused && this.clock > RING_TIME) this.take();
    } else if (this.phase === 'boarding') {
      if (this.clock >= this.seconds) { this.phase = 'riding'; this.clock = 0; this.walk = null; this.tries = 0; this.asked = -9; this.vx = at.vx; this.vz = at.vz; }
    } else if (this.phase === 'alighting') {
      if (this.clock >= this.seconds) { this.pay(); this.next(); }
    } else if (this.phase === 'pickup' || this.phase === 'riding') {
      if (this.auto) this.drive(dt); else this.byPlayer(dt);
    }
  }
  /** The cab drives: ask for the trip, and deal with a street that is closed. */
  private drive(dt: number): void {
    const d = this.world.driver, at = this.world.vehicle;
    if (this.trip && d.trip?.id !== this.trip) this.trip = 0;
    if (this.trip) {
      this.stuck = d.state === 'blocked' ? this.stuck + dt : d.state === 'driving' && Math.abs(at.speed) > 2 ? 0 : this.stuck;
      if (this.stuck > PASS_ON) { this.stuck = 0; if (this.phase === 'pickup') { this.stopTrip(); this.passOn(); } else this.further(); }
      return;
    }
    if (this.paused || this.clock - this.asked < 2) return;
    this.asked = this.clock;
    const no = this.ask(STOP_REACH);
    if (!no || ++this.tries < 4) return;
    this.tries = 0;
    // The cab itself is in a wrong place: no other call helps. The player has to drive it to a street.
    if (no === 'off-road' || no === 'not-connected' || no === 'not-ready') { this.auto = false; this.say('The cab needs you: drive it to a street in town.', 20); }
    else if (this.phase === 'pickup') this.passOn(); else this.further();
  }
  /** Ask the driver for the trip. Null: it goes. Else the reason why not. */
  private ask(reach: number): NoRoute | null {
    const answer = this.world.driver.request(this.world.vehicle, { ...this.target!, side: 'same', reach }, this.stop!.name);
    if (answer.ok) { this.trip = answer.trip.id; return null; }
    this.say(answer.text, 3);
    return answer.reason;
  }
  /** The street of the destination is closed. The passenger gets out at another stop near it: a place that is known to be safe. */
  private further(): void {
    const call = this.call!, aim = this.desk.stand(call.to);
    this.closed.add(call.to.id);
    const far = (s: Stop) => { const p = this.desk.stand(s); return Math.hypot(p.x - aim.x, p.z - aim.z); };
    const near = (this.world.stops ?? STOPS).filter(s => !this.closed.has(s.id) && s.id !== call.from.id && far(s) < ELSEWHERE).sort((a, b) => far(a) - far(b));
    for (const to of near.slice(0, 2)) {
      this.closed.add(to.id); this.call = { ...call, to };
      if (!this.ask(STOP_REACH)) { this.say(`The street is closed. ${call.who.name} gets out at ${to.name}.`, 12); return; }
      this.call = call;
    }
    this.say('No way through. Take the wheel, or wait here.', 20);
  }
  private passOn(): void { this.say(`Another cab picks up ${this.call!.who.name}.`); this.lost++; this.next(); }

  /** The player drives: at rest beside the passenger, on their side of the street. */
  private byPlayer(dt: number): void {
    const at = this.world.vehicle, near = this.beside();
    this.rest = near === 'here' && Math.abs(at.speed) < .15 ? this.rest + dt : 0;
    if (near === 'side' && Math.abs(at.speed) < .5) this.say(this.phase === 'pickup' ? `Stop with ${this.call!.who.name} on your right.` : 'Stop on the other side of the street.', 2);
    if (this.rest < STILL_TIME) return;
    this.stopTrip();   // a trip of the cab that waited for the player
    this.arrive(at);
  }
  /** 'here': a good stop. 'side': near, but across the street, or too far from the curb. */
  beside(): 'here' | 'side' | null {
    const stand = this.target, at = this.world.vehicle;
    if (!stand) return null;
    const curb = this.desk.curb(this.stop!);
    if (!curb) return null;
    // Measured along the street and not along the cab: a cab that stands across the street is not at the curb.
    const s = Math.sin(curb.heading), c = Math.cos(curb.heading), dx = stand.x - at.x, dz = stand.z - at.z, ahead = Math.abs(dx * s - dz * c), right = dx * c + dz * s;
    if (ahead > STOP_ALONG || Math.abs(right) > 16) return null;
    const side = (stand.x - curb.x) * c + (stand.z - curb.z) * s;
    return Math.cos(at.heading - curb.heading) > .9 && right > this.world.driver.spec.halfWidth && right < side + 1.7 ? 'here' : 'side';
  }

  private jumped(metres: number): void {
    const inside = this.aboard;
    if (this.phase === 'boarding') { this.phase = inside ? 'riding' : 'pickup'; this.walk = null; this.clock = 0; this.asked = -9; }
    else if (this.phase === 'alighting' && inside) { this.phase = 'riding'; this.walk = null; this.clock = 0; this.asked = -9; }
    if (this.phase === 'alighting') { this.pay(); this.next(); return; }
    if (this.phase === 'riding' && metres > RESET_REACH) { this.lost++; this.stopTrip(); this.say(`${this.call!.who.name} got out before you left. No fare.`, 8); this.next(); }
    this.ax = this.az = 0; this.rest = 0;
  }
  /** Braking, bends and bumps. The short average leaves out the small steps of the physics. */
  private feel(dt: number, at: { readonly vx: number; readonly vz: number }, moved: number): void {
    this.metres += moved; if (!this.auto) this.byHand += moved;
    const k = Math.min(1, dt / .2), dx = at.vx - this.vx, dz = at.vz - this.vz;
    this.vx = at.vx; this.vz = at.vz;
    if (Math.hypot(dx, dz) > 2.5) { this.rough += .3; return; }   // it hit something
    this.ax += (dx / dt - this.ax) * k; this.az += (dz / dt - this.az) * k;
    this.rough += Math.max(0, Math.hypot(this.ax, this.az) - ROUGH) * .07 * dt;
  }
  private pay(): void {
    const c = this.call!, notes: string[] = [], a = this.desk.stand(c.from), b = this.desk.stand(c.to);
    if (this.metres < Math.hypot(a.x - b.x, a.z - b.z) * DRIVEN) { this.lost++; this.say(`${c.who.name} did not get a ride. No fare.`, 8); return; }
    let tip = 0;
    // A tip is for the player's own driving: most of the way by hand.
    if (this.byHand > this.metres * .5) {
      const direct = this.metres < c.metres * 1.2 + 60;
      if (direct) { tip += ROUTE_TIP; notes.push('Good route'); } else notes.push('The long way round');
      if (this.comfort > .5) { tip += SMOOTH_TIP * this.comfort; notes.push(this.comfort > .8 ? 'Smooth ride' : 'Fair ride'); } else notes.push('Rough ride');
    }
    tip = Math.round(c.fare * tip * 20) / 20;
    this.fares.push({ id: c.id, name: c.who.name, from: c.from.name, to: c.to.name, fare: c.fare, tip, notes, metres: this.metres, self: this.byHand <= this.metres * .5 });
  }
}
