/**
 * The cab's trips. The regular cab uses the pedals and wheel.
 * Crazy Cab guides each physics step along the same lanes.
 *
 * The calls for a taxi job are `request`, `stop`, `resume`, `cancel`, `state` and `onResult` (see cab/README.md).
 */
import { type TourEdge, projectOnEdge, sampleEdge, tourLaneOffset } from '../tour-rules';
import { CAB_SPEC } from './spec';
import { Overtake } from './passing';
import { canPass, driveLine, driveLines, joinLine, limits, passLine, type CabBody, type DriveLine } from './line';
import { CURB_REACH, PULL_OVER, besideEntrance, curbAt, stoppedCurb, locate, planRoute, type CabNetwork, type Curb, type NoRoute, type Route, type StopRequest } from './route';
import type { Guide } from '../vehicle';
import { CrazyLine, CRAZY_SPEED, connector, continuous } from './crazy';

export interface CabMotion { readonly pitch?: number; readonly x: number; readonly z: number; readonly heading: number; readonly speed: number; readonly surfaceName: string }
export interface CabSpec extends CabBody { readonly gripLock: number; readonly cornering: number }
export interface Pedals { guide?: Guide; throttle: number; steer: number; handbrake: boolean }
/** Another vehicle, a person's car or anything solid on the road. */
export interface RoadBody { readonly x: number; readonly z: number; readonly heading: number; readonly vx: number; readonly vz: number; readonly halfLength: number; readonly halfWidth: number }
export interface Surroundings {
  readonly bodies: readonly RoadBody[];
  /** Metres from the middle of the cab to a red or amber stop line ahead, or Infinity. */
  readonly signal: number;
  /** The game holds the car: an animal on the road, or a screen that takes the pedals. */
  readonly held: false | 'animal' | 'screen';
  /** True at a junction with traffic lights: nobody gives way there by the other rules. */
  signalled(x: number, z: number): boolean;
}

export type TripState =
  /** No trip. */
  | 'idle'
  | 'driving'
  /** Pulling over because somebody pressed Stop. */
  | 'stopping'
  /** At rest on a Stop, with the destination kept. */
  | 'stopped'
  /** The player drives. The destination is kept. */
  | 'manual'
  /** Nothing gets past, and there is no other way. The cab waits at rest. */
  | 'blocked'
  | 'arrived';
export type TripEnd = 'arrived' | 'cancelled' | 'replaced' | 'moved';
export interface Trip { readonly crazy?: boolean; readonly id: number; readonly label: string; readonly want: StopRequest; readonly curb: Curb }
export interface TripResult {
  readonly id: number; readonly label: string; readonly end: TripEnd;
  /** Where the cab stood. */
  readonly x: number; readonly z: number; readonly heading: number;
  /** Metres from the middle of the stopped cab to the requested point, and to the planned curb. */
  readonly distance: number; readonly curbError: number;
  readonly sameSide: boolean; readonly street: string | null;
  readonly metres: number; readonly seconds: number;
  readonly turnsRound: number; readonly reroutes: number; readonly recoveries: number; readonly takeovers: number;
}
export type TripAnswer = { readonly ok: true; readonly trip: Trip; readonly metres: number; readonly seconds: number }
  | { readonly ok: false; readonly reason: NoRoute; readonly text: string };

/** The player's words for a refusal. */
export const REFUSAL: Record<NoRoute, string> = {
  'off-road': 'The cab is not on a street. Drive onto a street, then ask again.',
  'no-street': 'No street goes near there. Choose a place beside a street.',
  'not-connected': 'The cab cannot get there. No street that it may use connects.',
  blocked: 'The way there is blocked. Try again in a moment.',
  'not-ready': 'The cab is not ready. Stop on a street, then ask again.',
};

/** The cab counts as stopped after this long at rest, seconds. */
export const REST_TIME = 1;
const REST_SPEED = .12;
/** Gaps, metres from bumper to bumper. */
const KEEP = 3.5, LOOK = 60;
/** Behind something that stands in the road and is not in a queue at a light: room to swing out past it. */
const KEEP_BACK = 9.5, SWING = 7.5, BESIDE = 2;
/** Seconds behind something at rest before the cab goes past it, looks for another way, and gives up. */
export const PASS_AFTER = 6, REROUTE_AFTER = 14, GIVE_UP_AFTER = 50;
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

type Round = { s: number; edge: number; heading: number; x: number; z: number; way: number; right: number; left: number; slack: number; room: number; back: boolean; time: number; still: number; moves: number; wait: number; since: number;
  /** Metres to back up straight first: the end of the street is too near for the turn. */
  backUp: number;
  /** Forward travel since pulling out, in metres. */
  pulled: number };

export class CabDriver {
  state: TripState = 'idle';
  trip: Trip | null = null;
  result: TripResult | null = null;
  /** One short line for the screen: what the cab is doing now. */
  doing = '';
  route: Route | null = null;
  line: DriveLine | null = null;
  /** Metres driven along `line`. */
  along = 0;
  private lines: DriveLine[] = [];
  private express?: CrazyLine;
  crossing = false;
  get crossed() { return this.crossing && this.express?.done; }
  /** Smooth out the one-metre samples and start looking into the turn. */
  cameraHeading(at: CabMotion): number | undefined {
    if (!this.express || this.state !== 'driving' || this.express.done) return;
    return this.express.ahead(at);
  }
  private index = 0;
  private round: Round | null = null;
  /** Only the short approach to a relocated turn. Never pass on it. */
  private approach?: DriveLine;
  private returnPass?: { line: DriveLine; until: number };
  private next = 1;
  private rest = 0;
  private held = 0;
  private pass?: Overtake;
  private mergeWait = 0;
  private stalled = 0;
  /** Backing up: metres still to go, and seconds left for it. */
  private reverse = 0;
  private reverseTime = 0;
  /** Times that something solid stopped the cab on this line. */
  private scrapes = 0;
  private gaveWay = new Set<number>();
  private waited = 0;
  private opposing: { x: number; z: number; speed: number }[] = [];
  private lost = 0;
  private last: { x: number; z: number } | null = null;
  private avoid = new Map<number, number>();
  private clock = 0;
  private count = { metres: 0, seconds: 0, rounds: 0, reroutes: 0, recoveries: 0, takeovers: 0 };
  private readonly out: Pedals = { throttle: 0, steer: 0, handbrake: false };
  private readonly listeners: ((result: TripResult) => void)[] = [];
  /** Results that nobody has heard yet: a listener may ask for the next trip, so it hears only after the change is complete. */
  private news: TripResult[] = [];
  /** The cab stands at the requested curb already. */
  private there = false;
  constructor(readonly net: CabNetwork, readonly spec: CabSpec,
    private readonly openGround?: (x: number, z: number) => number | null) {}

  /** A pending map lookup must not replace a newer trip or a reset. */
  get revision(): number { return this.next; }
  progress() { return { ...this.count }; }
  continueRide(progress: typeof this.count, control: 'manual' | 'stopped' | 'driving'): void {
    this.count = { ...progress };
    if (control !== 'driving') this.clear(control);
  }

  /** True while the cab holds the wheel. */
  get engaged(): boolean { return this.state === 'driving' || this.state === 'stopping' || this.state === 'stopped' || this.state === 'blocked' || this.state === 'arrived'; }
  /** Metres still to go on the whole trip. */
  get left(): number {
    if (!this.line) return 0;
    let sum = Math.max(0, this.line.end - this.along);
    for (let i = this.index + 1; i < this.lines.length; i++) sum += this.lines[i].end;
    return sum;
  }
  onResult(listener: (result: TripResult) => void): () => void {
    this.listeners.push(listener);
    return () => { const i = this.listeners.indexOf(listener); if (i >= 0) this.listeners.splice(i, 1); };
  }

  private tell(): void {
    while (this.news.length) { const r = this.news.shift()!; for (const hear of [...this.listeners]) hear(r); }
  }

  /** Ask for a trip to the curb by a point. A trip that runs already ends as 'replaced', but only when this one is possible. */
  request(at: CabMotion, want: StopRequest, label: string, crazy = false): TripAnswer {
    const near = this.curbHere(at, want), route = near ?? planRoute(this.net, at, want, this.spec.halfWidth, { speed: crazy ? 0 : at.speed });
    if (typeof route === 'string') return { ok: false, reason: route, text: REFUSAL[route] };
    if (this.trip) this.finish('replaced', at);
    const trip = this.trip = { id: this.next++, label, want, curb: route.curb, crazy };
    this.count = { metres: 0, seconds: 0, rounds: 0, reroutes: 0, recoveries: 0, takeovers: 0 };
    this.avoid.clear(); this.last = null;
    if (near) { this.clear('driving'); this.there = true; } else this.follow(route, at);
    this.tell();
    return { ok: true, trip, metres: route.metres, seconds: crazy ? route.metres / CRAZY_SPEED : route.seconds };
  }
  /** At rest within a car's length of a good curb for the point: the cab is there. */
  private curbHere(at: CabMotion, want: StopRequest): Route | null {
    const curb = stoppedCurb(this.net, at, want, this.spec.halfWidth);
    return curb ? { legs: [], startRound: false, curb, metres: 0, seconds: REST_TIME } : null;
  }
  /** Pull over soon and wait. The destination stays. */
  stop(at: CabMotion): void {
    if (this.state !== 'driving' && this.state !== 'blocked') return;
    if (this.trip?.crazy) { this.state = 'stopped'; this.doing = 'Stopped'; return; }
    this.there = false;
    if (this.round || this.state === 'blocked' || Math.abs(at.speed) < .5 || !this.line) { this.state = 'stopping'; this.round = null; this.line = null; return; }
    this.state = 'stopping'; this.pullOver(at);
  }
  /** Go on to the kept destination, from wherever the cab is now. */
  resume(at: CabMotion): TripAnswer {
    if (!this.trip) return { ok: false, reason: 'not-ready', text: 'There is no trip to go on with.' };
    if (this.trip.crazy && this.state === 'stopped' && (this.express || this.there)) {
      this.state = 'driving';
      return { ok: true, trip: this.trip, metres: this.left, seconds: this.left / CRAZY_SPEED };
    }
    if (this.state === 'driving') return { ok: true, trip: this.trip, metres: this.left, seconds: 0 };
    this.avoid.clear();
    const near = this.curbHere(at, this.trip.want), route = near ?? planRoute(this.net, at, this.trip.want, this.spec.halfWidth, { speed: this.trip.crazy ? 0 : at.speed });
    if (typeof route === 'string') return { ok: false, reason: route, text: REFUSAL[route] };
    this.trip = { ...this.trip, curb: route.curb };
    if (near) { this.clear('driving'); this.there = true; } else this.follow(route, at);
    return { ok: true, trip: this.trip, metres: route.metres, seconds: this.trip.crazy ? route.metres / CRAZY_SPEED : route.seconds };
  }
  /** The player takes the wheel. */
  takeOver(): void {
    if (!this.engaged) return;
    if (this.state === 'arrived' || !this.trip) { this.clear('idle'); return; }
    this.count.takeovers++;
    this.clear('manual');
  }
  cancel(at: CabMotion): void { if (this.trip) this.finish('cancelled', at); this.clear('idle'); this.tell(); }
  /** Something else placed the car: a reset, a jump to a place, a tow from the water or a new map. The trip is over. */
  moved(at: CabMotion): void { if (this.trip) this.finish('moved', at); this.clear('idle'); this.tell(); }

  private clear(state: TripState): void {
    this.pass = undefined; this.mergeWait = 0;
    this.express = undefined; this.approach = undefined; this.returnPass = undefined; this.crossing = false;
    this.state = state; this.route = null; this.line = null; this.lines = []; this.index = 0; this.round = null; this.doing = ''; this.there = false;
    this.rest = this.held = this.stalled = this.heldBack = this.reverse = this.waited = this.lost = this.scrapes = 0; this.gaveWay.clear(); this.opposing = [];
  }
  private finish(end: TripEnd, at: CabMotion): void {
    const trip = this.trip!;
    const { curb } = trip, want = trip.want.civic ?? trip.want, c = this.count;
    this.result = {
      id: trip.id, label: trip.label, end, x: at.x, z: at.z, heading: at.heading,
      distance: Math.hypot(at.x - want.x, at.z - want.z), curbError: Math.hypot(at.x - curb.x, at.z - curb.z),
      sameSide: curb.sameSide, street: curb.street, metres: c.metres, seconds: c.seconds,
      turnsRound: c.rounds, reroutes: c.reroutes, recoveries: c.recoveries, takeovers: c.takeovers,
    };
    this.trip = null;
    this.news.push(this.result);
  }
  private follow(route: Route, at: CabMotion): void {
    this.clear('driving');
    this.last = null;   // the player may have driven since the last frame of the cab
    this.route = route; this.lines = driveLines(this.net, route, this.spec);
    if (this.trip?.crazy) {
      this.count.rounds += this.lines.length - 1 + Number(route.startRound);
      this.line = continuous(this.lines, at, route.startRound, route.curb);
      this.lines = [this.line];
      this.along = 0;
      this.express = new CrazyLine(this.line, 0);
    } else if (route.startRound) this.turnRound(at, this.lines[0], this.net.graph.edges[route.legs[0].edge].twin);
    else this.take(0, at);
  }
  private take(index: number, at: CabMotion): void {
    this.pass = undefined; this.mergeWait = 0;
    this.index = index; this.line = this.lines[index]; this.gaveWay.clear(); this.opposing = []; this.waited = 0; this.lost = 0;
    this.along = joinLine(this.line, at.x, at.z);
  }
  /** Turn the street's own way, then `line` begins. `edge` is the street as the cab faces it now. */
  private turnRound(at: CabMotion, line: DriveLine, edge: number): void {
    const e = this.net.graph.edges[edge], place = locate(this.net, at.x, at.z, at.heading), s = place && (place.edge === edge || place.edge === e.twin)
      ? place.edge === edge ? place.s : e.length - place.s : e.length * .5;
    // The street's line near the cab: a point on it and its direction.
    let i = 1, m = 0;
    while (i < e.pts.length - 1 && e.cum[i] < s) i++;
    m = (s - e.cum[i - 1]) / (e.cum[i] - e.cum[i - 1] || 1);
    const [ax, az] = e.pts[i - 1], [bx, bz] = e.pts[i], way = Math.atan2(bx - ax, az - bz);
    // Before a junction the turn also stays out of the other street.
    const end = this.net.links[edge].some(l => l.round), wide = Math.max(...this.net.graph.nodes[e.to].outEdges.map(id => id === e.twin ? 0 : this.net.graph.edges[id].halfWidth), 0);
    const room = Math.max(0, e.length - s - (end ? 0 : wide + .5));
    this.round = { s, edge, backUp: clamp(TURN_ROOM - room, 0, Math.max(0, s - 4)), heading: way + Math.PI, way, x: ax + (bx - ax) * m, z: az + (bz - az) * m, right: Math.max(e.halfWidth, curbAt(e, s, this.spec.halfWidth) + this.spec.halfWidth + .1),
      left: Math.max(e.halfWidth, curbAt(this.net.graph.edges[e.twin], e.length - s, this.spec.halfWidth) + this.spec.halfWidth + .1), slack: .2, room,
      back: false, pulled: 0, time: 0, still: 0, moves: 0, wait: 0, since: 0 };
    this.line = line;
  }
  /** Before the first swing, check the strip the cab will turn across.
   * A stopped car in that strip needs room for a pass on the way back. */
  private turnSpace(dt: number, at: CabMotion, around: Surroundings): Pedals | null {
    const r = this.round!, e = this.net.graph.edges[r.edge], back = this.net.graph.edges[e.twin];
    const { halfLength: L, halfWidth: w } = this.spec;
    const occupied = [];
    for (const b of around.bodies) {
      if (Math.hypot(b.x - at.x, b.z - at.z) > LOOK + b.halfLength) continue;
      const p = projectOnEdge(e, b.x, b.z, { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 });
      const sn = Math.abs(Math.sin(b.heading - p.heading)), cs = Math.abs(Math.cos(b.heading - p.heading));
      const wide = b.halfWidth * cs + b.halfLength * sn, long = b.halfLength * cs + b.halfWidth * sn;
      // Projection clamps at either endpoint. Keep the distance along
      // its tangent so a car beyond the junction stays beyond it.
      const s = p.s + (b.x - p.x) * Math.sin(p.heading) - (b.z - p.z) * Math.cos(p.heading);
      const stopped = Math.hypot(b.vx, b.vz) <= .1;
      const following = !stopped && s + long < r.s - L && p.side >= wide && Math.cos(b.heading - p.heading) > .7;
      if (!following && p.side - wide <= r.right && p.side + wide >= -r.left)
        occupied.push({ from: s - long, to: s + long, left: p.side - wide, right: p.side + wide, stopped });
    }
    // A vehicle parked nose to the end shortens the street by its
    // length. Leave the same turning room behind its rear bumper.
    if (this.net.links[e.id].some(l => l.round)) {
      for (const b of occupied) if (b.stopped && b.left >= 0 && b.from > r.s + L &&
          Math.abs(b.to - e.length) < 1 && b.from - r.s < r.room) {
        r.room = b.from - r.s;
        // A passing car can make us check again after backing up.
        const forward = (at.x - r.x) * Math.sin(r.way) - (at.z - r.z) * Math.cos(r.way);
        r.backUp = clamp(TURN_ROOM - r.room + forward, 0, Math.max(0, r.s + forward - 4));
      }
    }
    // Near a dead end include the initial reverse, but never extend
    // the sweep through the end of the road.
    const swing = Math.max(0, r.s - Math.max(0, TURN_ROOM - r.room));
    const block = occupied.find(b => b.left < 0 && b.to >= swing - .5 && b.from <= r.s + Math.min(r.room, TURN_ROOM));
    if (!block) { this.held = 0; return null; }

    // Let a moving car leave the swing or come to rest before deciding.
    if (!block.stopped) return this.waitForTurn(dt, at);

    // Only extend the booked edge and its twin. Leave the junctions,
    // fitted lane dividers, access spurs and every later leg alone.
    const [first, ...rest] = this.line!.legs;
    const to = block.to + L + KEEP_BACK + TURN_ROOM;
    const reach = to + TURN_ROOM, rejoin = block.from - L - BESIDE - PULL_OVER;
    const side = (at.x - r.x) * Math.cos(r.way) + (at.z - r.z) * Math.sin(r.way);
    if (this.index || !this.route?.startRound || first.edge !== back.id || e.wrongWay || back.wrongWay ||
        e.kind === 4 || e.bridge || e.halfWidth < 3 || e.parallelLane || e.turnLane || e.pocketSplit || e.approachLane ||
        side + w > e.halfWidth + .1 || Math.min(side, tourLaneOffset(e.halfWidth, w)) - w < block.right + .3 ||
        Math.abs(wrap(r.way - at.heading)) > .3 || Math.abs(at.speed) > .5 ||
        reach - r.s > Math.min(r.room, LOOK) || rejoin < e.length - first.to) return this.holdTurn(at);

    // A stopped follower may restart. Wait here until the entire
    // return pass is available, including the run back into our lane.
    if (around.signal < reach - r.s || occupied.some(b => b !== block && b.to >= rejoin && b.from <= reach))
      return this.waitForTurn(dt, at);
    this.held = 0;

    // Check both lanes through the pass, braking run and turn. Too much
    // bend would put a full-lock turn outside the straight strip it uses.
    const turn = sampleEdge(e, to, 0, { x: 0, z: 0, heading: 0 });
    // The wheels stay on the road but the nose and tail sweep beyond it.
    const width = e.halfWidth + L - this.spec.wheelbase / 2 + .5, half = Math.ceil(width);
    const p = { ...turn }, last: number[] = [];
    for (let s = Math.floor(rejoin); s <= Math.ceil(reach); s++) {
      sampleEdge(e, s, 0, p);
      if (around.signalled(p.x, p.z) || e.throughLane?.(s) !== undefined || back.throughLane?.(back.length - s) !== undefined ||
          Math.abs(wrap(p.heading - turn.heading)) > (s >= to - TURN_ROOM ? .15 : .55)) return this.holdTurn(at);
      if (!this.openGround) continue;
      for (let i = -half; i <= half; i++) {
        const side = i * width / half;
        const h = this.openGround(p.x + Math.cos(p.heading) * side, p.z + Math.sin(p.heading) * side);
        if (h === null || !Number.isFinite(h) ||
            last[i + half] !== undefined && Math.abs(h - last[i + half]) > .2 ||
            i > -half && Math.abs(h - last[i + half - 1]) > .2 * width / half) return this.holdTurn(at);
        last[i + half] = h;
      }
    }
    const leg = { edge: e.id, from: r.s, to, round: true };
    const approach = driveLine(this.net, [leg], this.spec, 'curb');
    const returning = [{ ...first, from: back.length - to }, ...rest];
    const line = driveLine(this.net, returning, this.spec, this.line!.finish, e.id);
    const pass = block.right + w + .6;
    if (pass + w > e.halfWidth - .1 || !canPass(line, to - block.to - L - BESIDE, to - block.from + L + BESIDE,
        line.pts[0].side + pass, this.spec)) return this.holdTurn(at);

    // Use the normal curb approach, but this stop only changes direction.
    this.approach = { ...approach, finish: 'round' };
    this.returnPass = { line, until: to - rejoin };
    this.lines.splice(0, 1, this.approach, line);
    this.round = null;
    this.state = 'driving';
    this.take(0, at);
    return this.hold(at);
  }
  private waitForTurn(dt: number, at: CabMotion): Pedals {
    this.doing = 'Waiting to turn round';
    this.held += dt;
    return this.state === 'blocked' || this.held > PASS_AFTER ? this.holdTurn(at) : this.hold(at);
  }
  /** Keep the exact lines and trip while the first swing is obstructed. */
  private holdTurn(at: CabMotion): Pedals {
    this.state = 'blocked';
    this.doing = 'The road is blocked';
    this.held = 0;
    return this.hold(at);
  }
  /** Draw a short line that ends at the curb ahead. */
  private pullOver(at: CabMotion): void {
    const line = this.line!, edges = this.net.graph.edges;
    const need = at.speed * at.speed / (2 * 1.5) + 14;
    // The stop keeps clear of the next junction when the street allows it.
    let stop = Math.min(line.end, this.along + need);
    const way = line.giveWays.find(g => g.at > this.along + 4 && (g.at < stop + 10 || g.bar < stop + this.spec.halfLength));
    if (way) {
      const before = Math.min(way.at - 9, way.bar - this.spec.halfLength);
      if (before > this.along + need * .6) stop = before;
    }
    const from = Math.max(this.along, stop - 18);
    for (let i = 0; i < line.pts.length; i++) {
      const m = line.along[i], p = line.pts[i];
      if (m < from) continue;
      const half = edges[p.edge].halfWidth, t = clamp((m - from) / Math.max(4, stop - 3 - from), 0, 1), by = (Math.max(half - this.spec.halfWidth - .3, p.side) - p.side) * t * t * (3 - 2 * t);
      p.x += Math.cos(p.heading) * by; p.z += Math.sin(p.heading) * by; p.side += by;
    }
    this.line = { ...line, end: stop, finish: 'curb', giveWays: line.giveWays.filter(g => g.bar - this.spec.halfLength < stop) };
    limits(this.line.pts, this.line.along, stop);
  }

  /** The gate detector supplies the destination map's exact entry position. */
  cross(at: CabMotion, to: { x: number; z: number; heading: number }): void {
    this.crossing = true;
    this.line = connector(this.line!, at, to);
    this.express = new CrazyLine(this.line, 0);
    this.along = 0;
  }

  private readonly guide: Guide = (v, dt, ground) => {
    const line = this.express;
    if (!line || line.done || this.state !== 'driving')
      return { x: v.x, y: v.y, z: v.z, heading: v.heading, speed: 0 };
    const p = line.step(v, dt, this.crossing ? () => null : ground);
    const metres = Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z);
    this.count.metres += metres;
    this.count.seconds += line.done ? metres / CRAZY_SPEED : dt;
    this.along = line.along;
    if (line.done) {
      if (this.crossing) { p.speed = CRAZY_SPEED; p.endFrame = true; }
      else if (this.line?.finish === 'exit') {
        this.state = 'blocked';
        this.doing = 'Could not cross here';
      } else {
        this.there = true;
        this.rest = 0;
      }
    }
    return p;
  };

  /** One frame. Null: the player drives. */
  drive(dt: number, at: CabMotion, around: Surroundings): Pedals | null {
    this.clock += dt;
    if (this.trip?.crazy && this.engaged) {
      this.last = null;
      if (this.state === 'driving' && this.there) {
        this.doing = 'Arriving';
        this.rest += dt;
        if (this.rest >= REST_TIME) {
          this.finish('arrived', at); this.clear('arrived'); this.doing = 'Arrived'; this.tell();
        }
      } else if (this.state === 'driving' && this.express) {
        if (!this.crossing) this.express.look(around.bodies);
        this.doing = this.crossing ? 'Crossing to the next map' : 'Crazy Cab';
      }
      const moving = this.state === 'driving' && !!this.express && !this.express.done;
      return { steer: 0, throttle: moving ? 1 : 0, handbrake: !moving, guide: this.guide };
    }
    // Also while the player drives: a tow from the water or a jump ends a trip that waits.
    if (this.trip && this.last) {
      const step = Math.hypot(at.x - this.last.x, at.z - this.last.z);
      // Nobody drives this far in one frame: the car was placed.
      if (step > 4 + Math.abs(at.speed) * dt * 3) { this.moved(at); return null; }
      this.count.metres += step; this.count.seconds += dt;
    }
    this.last = { x: at.x, z: at.z };
    if (!this.engaged) return null;
    this.rest = Math.abs(at.speed) < REST_SPEED ? this.rest + dt : 0;
    for (const [edge, until] of this.avoid) if (until < this.clock) this.avoid.delete(edge);
    if (this.state === 'stopped' || this.state === 'arrived') return this.hold(at);
    if (this.there) {
      this.doing = 'Arriving';
      if (this.rest > REST_TIME) { this.finish('arrived', at); this.clear('arrived'); this.doing = 'Arrived'; this.tell(); }
      return this.hold(at);
    }
    if (around.held) return this.wait(around.held === 'animal' ? dt : 0, at);
    if (this.state === 'blocked') return this.blocked(dt, at, around);
    if (this.round) return this.turn(dt, at, around);
    if (!this.line) { if (this.rest > REST_TIME) this.state = 'stopped'; this.doing = 'Stopped'; return this.hold(at); }
    return this.steerLine(dt, at, around);
  }
  /** The game holds the car. An animal that does not leave is a reason for another street. */
  private wait(dt: number, at: CabMotion): Pedals {
    this.doing = 'Waiting for the road to clear';
    const was = this.heldBack;
    this.heldBack += dt;
    if (was < REROUTE_AFTER && this.heldBack >= REROUTE_AFTER && this.line && Math.abs(at.speed) < .5) return this.reroute(at, this.line.pts[this.at(this.along)].edge) ?? this.hold(at);
    return this.hold(at);
  }
  private heldBack = 0;
  private hold(at: CabMotion): Pedals {
    this.out.steer = 0; this.out.handbrake = true;
    this.out.throttle = at.speed > .3 ? -.6 : at.speed < -.3 ? .5 : 0;
    return this.out;
  }

  private steerLine(dt: number, at: CabMotion, around: Surroundings): Pedals {
    const line = this.line!, { pts, along } = line, v = Math.max(0, at.speed), L = this.spec.halfLength;
    // The nearest point of the line, looking only a little way ahead, so that a street crossed twice is no shortcut.
    let i = this.at(this.along), best = Infinity, near = i;
    for (let k = Math.max(0, i - 4); k < pts.length && along[k] < this.along + 8 + v * .5; k++) {
      const d = (pts[k].x - at.x) ** 2 + (pts[k].z - at.z) ** 2;
      if (d < best) { best = d; near = k; }
    }
    const p = pts[near], ahead = (at.x - p.x) * Math.sin(p.heading) - (at.z - p.z) * Math.cos(p.heading);
    this.along = clamp(along[near] + clamp(ahead, -1.5, 1.5), 0, along[along.length - 1]);
    i = near;
    const remain = line.end - this.along;
    this.lost = Math.sqrt(best) > 3.2 || Math.cos(at.heading - p.heading) < .2 ? this.lost + dt : 0;
    if (this.lost > 1.2) return this.again(at, 'Finding the way again');

    // Look ahead for braking only. Do not accelerate on the approach to a higher limit.
    let target = Math.min(pts[Math.max(0, this.at(this.along) - 1)].speed, this.speedAt(this.along + v * (v > 10 ? .38 : .25))), why = '';
    // A stop line or a body is a place to stop: metres from the front bumper.
    const brakeTo = (gap: number, moving = 0) => { const s = Math.sqrt(moving * moving + 2 * EASY * Math.max(0, gap)); if (s < target) target = s; return s; };
    if (Number.isFinite(around.signal)) { brakeTo(around.signal - L - .8); if (around.signal < 60) why = 'Waiting for the light'; }
    // Yield before entering the shared lane. The adjacent lights control
    // the two left arrows. The separated slip has its own yield.
    for (const merge of line.merges) {
      const gap = merge.at - this.along - 20 - L;
      // A queue can stop the cab past the yield bar but still
      // outside the circulating lane. Check again on departure.
      const room = (merge.ring?.bar ?? merge.at) - this.along - L;
      if (merge.ring && room > 0 && v < .5) this.gaveWay.delete(merge.at);
      if (gap > 50 || this.gaveWay.has(merge.at)) continue;
      // Keep checking the ring until another stop would need more
      // than 7 m/s². Then clear the entry instead of braking across it.
      if (merge.ring ? this.circulating(merge.ring.edges, around.bodies) : !this.clearWay(merge, around, 10)) {
        // Slow early enough that drivers leaving the circle can see the gap.
        if (merge.ring) target = Math.min(target, Math.max(0, gap + 4) / 5);
        brakeTo(gap); why ||= 'Giving way';
      } else if (merge.ring) {
        // A stopped truck can restart as we release the brake. Take
        // another look before committing.
        if (room <= v * v / 14) this.gaveWay.add(merge.at);
      } else if (gap <= 0) this.gaveWay.add(merge.at);
    }
    const way = line.giveWays.find(g => g.at > this.along - 2 && g.bar < this.along + Math.max(45, v * v / (2 * EASY) + 18) && !this.gaveWay.has(g.at));
    if (way && !around.signalled(way.x, way.z)) {
      // After a long wait it takes a shorter gap, like any driver. It never goes without one.
      const gap = way.bar - this.along - L;
      // Keep looking during the first metre if a stopped vehicle faces
      // the crossing. It can pull away just as we release the brake.
      const watch = way.stop && v < 2 && gap > (this.opposing.length ? -1.5 : -1);
      const clear = this.clearWay(way, around, this.waited > 20 ? 3.4 : 5.5, way.left ? at.heading : undefined, watch ? at.heading : undefined);
      if (way.stop && (this.waited < .6 || this.state === 'stopping' && way.at >= line.end) || !clear) {
        brakeTo(gap); why ||= way.left && !way.stop ? 'Waiting to turn left' : 'Giving way';
        if (gap < 1.6 && v < .4) this.waited += dt;
        if (this.waited > 60) { this.waited = 30; const other = this.reroute(at, this.nextEdge(way.at)); if (other) return other; }
        // Straight over another street: slow enough to stop until the last look.
      } else if (!way.stop && gap > v * v / 7 + 1.5) { brakeTo(gap - 3, 6.5);
      } else if (clear === true && gap < 2 || !way.stop) { this.gaveWay.add(way.at); this.waited = 0; this.opposing = []; }
    }
    const look = Math.max(LOOK, v * v / (2 * EASY) + 20);
    let block = this.nearestBody(around.bodies, i, look);
    if (!this.pass && block && this.state === 'driving' && p.across) {
      this.pass = Overtake.begin(line, this.net.graph.edges[p.edge], i, this.along, at, block.body, block.gap, block.speed, around);
    }
    if (this.pass && this.state === 'driving') {
      const cap = this.pass.update(this.along, at, around);
      const outside = this.trip && this.pass.finishOutside(this.along, this.trip);
      if (outside && this.trip) {
        this.trip = { ...this.trip, curb: outside };
        this.pass = undefined;
      } else if (cap === null) this.pass = undefined;
      else {
        block = this.nearestBody(around.bodies, i, look);
        target = Math.min(target, cap);
        why ||= cap < 1 ? 'Waiting to merge' : 'Passing traffic';
        // A queue reaches the actual lane drop. Try another road when
        // there is no safe return, even if our own lane is still clear.
        this.mergeWait = cap < .5 && v < .5 ? this.mergeWait + dt : 0;
        if (this.mergeWait > REROUTE_AFTER) return this.reroute(at, p.edge) ?? this.giveUp(at);
      }
    }
    // A queue at a light, or a car that only now stops, keeps the short gap. The cab never backs up just for the long one.
    // A stop behind somebody at the curb is planned: go right up to it.
    const keep = block && remain < block.gap ? 1.5 : block && Math.abs(block.speed) < .4 && !Number.isFinite(around.signal) && block.gap > KEEP_BACK - 1 ? KEEP_BACK : KEEP;
    if (block) {
      brakeTo(block.gap - keep, Math.max(0, block.speed));
      if (block.gap < keep + 12 && Math.abs(block.speed) < .4 && !why) why = 'Waiting for the road to clear';
      else if (block.speed > 1 && block.gap < 30) why ||= 'Following traffic';
    }
    const standing = block && Math.abs(block.speed) < .4 && block.gap < (this.held > PASS_AFTER ? Math.max(keep + 4, SWING + 1) : keep + 4);
    this.held = standing && v < .6 && !Number.isFinite(around.signal) ? this.held + dt : standing ? this.held : 0;
    // A stop is a stop, also behind something that stands before the chosen place.
    if (this.state === 'stopping' && this.rest > REST_TIME) { this.line = null; this.state = 'stopped'; this.doing = 'Stopped'; return this.hold(at); }
    if (this.approach === line && this.held > PASS_AFTER) return this.giveUp(at);
    // A long vehicle parked at the end can cover the planned turn.
    // Start the same turn from rest behind it, keeping the return curb.
    if (this.held > 2 && block && line.finish === 'round' && this.rest > REST_TIME &&
        remain < KEEP_BACK + L && Math.hypot(block.body.vx, block.body.vz) < .1) {
      const last = line.legs[line.legs.length - 1], e = this.net.graph.edges[p.edge];
      const back = this.lines[this.index + 1].legs[0];
      if (last.edge === e.id && back.edge === e.twin && this.net.links[e.id].some(l => l.round) &&
          Math.abs(block.end - line.end - (e.length - last.to)) < 1.5 &&
          back.to - back.from > remain + TURN_ROOM) return this.arrive(at);
    }
    if (this.held > 2 && block && this.behindParked(line, block, L)) return this.hold(at);
    if (this.held > PASS_AFTER && block) {
      if (this.pass?.returningHome) this.pass = undefined;
      if (!this.pass) { const done = this.goPast(at, block, around); if (done) return done; }
    }

    if (remain < .3 || remain < .7 && v < .15) {
      if (this.rest > REST_TIME) return this.arrive(at);
      this.doing = 'Arriving';
      return this.hold(at);
    }
    // Pure pursuit: aim at a point on the line, further ahead at speed.
    // At speed: aim at a point ahead. That is smooth, but it cuts a tight bend.
    const reach = clamp(3 + v * .6, 3, 14), goal = this.point(this.along + reach);
    const dx = goal.x - at.x, dz = goal.z - at.z, err = wrap(Math.atan2(dx, -dz) - at.heading), d = Math.max(1.5, Math.hypot(dx, dz));
    // Far off the line the cab goes slowly until it is back.
    const lateral = Math.abs((at.x - p.x) * Math.cos(p.heading) + (at.z - p.z) * Math.sin(p.heading));
    if (lateral >= .5) target = Math.min(target, 1.8 + 16 / (1 + lateral * 2.4));
    const aim = Math.atan2(2 * this.spec.wheelbase * Math.sin(err), d), slow = clamp((8.5 - v) / 3, 0, 1);
    this.out.steer = this.wheel(slow ? aim + (this.trace(at, v) - aim) * slow : aim, at);
    this.pedal(target, at.speed, target < .25);
    // After yielding on a steep dirt ramp the comfort cap can leave
    // the cab rolling backwards. Use the remaining pedal only to pull away.
    if (this.out.throttle === .75 && v < 2 && (at.pitch ?? 0) > .16 && this.net.graph.edges[p.edge].kind === 4)
      this.out.throttle = 1;
    this.doing = why || (this.state === 'stopping' ? 'Pulling over' : remain < 40 && line.finish === 'curb' ? 'Pulling over' : '');

    // The pedal is down and the cab does not move: something holds it.
    this.stalled = target > 1 && v < .25 && !this.out.handbrake ? this.stalled + dt : 0;
    if (this.reverse > 0) {
      this.reverse -= Math.max(0, -at.speed) * dt; this.reverseTime -= dt;
      const behind = around.bodies.some(b => this.behind(at, b));
      this.out.throttle = at.speed > .2 ? -1 : at.speed > -1.6 ? -.5 : 0; this.out.handbrake = behind; this.out.steer = 0;
      this.doing = 'Backing up';
      if (this.reverse <= 0 || this.reverseTime <= 0 || behind) {
        this.reverse = 0;
        // The same line would touch the same thing. Take the next metres wider.
        const wider = Math.min(.7, this.roomLeft(line, this.along, this.along + 7));
        if (wider > .1) passLine(line, this.along, this.along + 7, wider, 4); else this.scrapes = 9;
      }
    } else if (this.stalled > 2.5) {
      this.stalled = 0; this.count.recoveries++;
      if (++this.scrapes < 4) { this.reverse = 3.2; this.reverseTime = 5; }
      else return this.reroute(at, pts[i].edge) ?? this.giveUp(at);
    }
    return this.out;
  }
  private at(m: number): number {
    const a = this.line!.along;
    let lo = 0, hi = a.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < m) lo = mid + 1; else hi = mid; }
    return lo;
  }
  private point(m: number): { x: number; z: number } {
    const { pts, along } = this.line!, i = Math.max(1, this.at(m)), t = clamp((m - along[i - 1]) / (along[i] - along[i - 1] || 1), 0, 1);
    return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t };
  }
  /** Slowly: the front-wheel angle of the line's own bend just ahead, with a correction back to the line. */
  private trace(at: CabMotion, v: number): number {
    // Headings of the line between its points. The wheels need about a seventh of a second to follow.
    // Before the first point and after the last one there is no direction, so stay between them.
    const { along } = this.line!, last = along[along.length - 1] - .5;
    const way = (q: number) => { const m = clamp(q, .5, last), a = this.point(m - .5), b = this.point(m + .5); return Math.atan2(b.x - a.x, a.z - b.z); };
    const soon = this.along + .1 + v * .15, bend = wrap(way(soon + .7) - way(soon - .7)) / 1.4, p = this.point(this.along), here = way(this.along + v * .05);
    const off = (at.x - p.x) * Math.cos(here) + (at.z - p.z) * Math.sin(here);
    return Math.atan(this.spec.wheelbase * bend) + wrap(here - at.heading) * 1.5 - Math.atan(off * 2.2 / (v + 1));
  }
  /** Speed on the line, between two points. Braking is even in the square of the speed. */
  private speedAt(m: number): number {
    const { pts, along } = this.line!, i = Math.max(1, this.at(m)), t = clamp((m - along[i - 1]) / (along[i] - along[i - 1] || 1), 0, 1);
    return Math.sqrt(pts[i - 1].speed ** 2 * (1 - t) + pts[i].speed ** 2 * t);
  }
  /** The wheel for a front-wheel angle, as a part of the lock that the tyres allow at this speed. */
  private wheel(angle: number, at: CabMotion): number {
    const s = this.spec, mu = at.surfaceName === 'washboard' ? .6 : at.surfaceName === 'gravel' ? .72 : at.surfaceName === 'pavement' || at.surfaceName === 'concrete' ? 1 : .55;
    const lock = Math.min(s.maxSteer, Math.atan(s.wheelbase * s.gripLock * s.cornering * mu * 9.81 / Math.max(at.speed * at.speed, 4)));
    return clamp(angle / Math.max(lock, .05), -1, 1);
  }
  private pedal(target: number, speed: number, rest: boolean): void {
    const gain = target - speed;
    // Balance rolling resistance and air drag at cruise. The motor is power-limited at speed.
    const cruise = (.013 * 9.81 + CAB_SPEC.aeroDrag * speed * speed)
      / Math.min(CAB_SPEC.engineAcceleration, CAB_SPEC.enginePower / (Math.abs(speed) + 1));
    this.out.throttle = clamp(gain > 0 ? (speed > 10 ? cruise + gain * .55 : .12 + gain * .4) : gain * .38, -.9, .75);
    this.out.handbrake = rest && Math.abs(speed) < .5;
    if (rest && Math.abs(speed) < .25) this.out.throttle = 0;
  }
  /** The street that the line enters at a junction. */
  private nextEdge(at: number): number { const line = this.line!; return line.pts[Math.min(line.pts.length - 1, this.at(at + 3))].edge; }
  // Look back along the circulating lane, including around bends.
  // A moving vehicle can gain 2 m/s each second as the cab pulls out.
  private circulating(ring: TourEdge[], bodies: readonly RoadBody[]): boolean {
    const p = { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 };
    const seconds = 4.5, [x, z] = ring[0].pts[0];
    for (const b of bodies) {
      const speed = Math.hypot(b.vx, b.vz);
      const reach = b.halfLength + (speed < .1 ? 0 : seconds * (speed + seconds));
      if (Math.hypot(x - b.x, z - b.z) > reach + 5) continue;
      let distance = 0;
      for (const edge of ring) {
        projectOnEdge(edge, b.x, b.z, p);
        if (p.dist <= edge.halfWidth + .5 && Math.cos(b.heading - p.heading) < -.7 && distance + p.s < reach) return true;
        distance += edge.length;
        if (distance >= reach) break;
      }
    }
    return false;
  }
  /** Nobody who moves reaches the junction before the cab is across. */
  private clearWay(way: { x: number; z: number }, around: Surroundings, seconds: number, leftFrom?: number, crossingFrom?: number): boolean | 'watch' {
    const last = this.opposing;
    let queue = false;
    const track = leftFrom !== undefined || crossingFrom !== undefined;
    if (track) this.opposing = [];
    let starting = false;
    for (const b of around.bodies) {
      const speed = Math.hypot(b.vx, b.vz);
      const dx = way.x - b.x, dz = way.z - b.z, d = Math.hypot(dx, dz);
      if (d > Math.max(90, speed * seconds)) continue;
      const across = crossingFrom !== undefined && d < b.halfLength + 12 && Math.abs(Math.cos(b.heading - crossingFrom)) < .96;
      if (speed < .1) {
        if (across && dx * Math.sin(b.heading) - dz * Math.cos(b.heading) > .8 * d) queue = true;
        continue;
      }
      const toward = (dx * b.vx + dz * b.vz) / (d * speed || 1);
      // A driver starting near us can cover 16 m in four seconds.
      // Track the acceleration near the stop so a slow, steady stream
      // still gets the usual gap, including after a long wait.
      const opposite = leftFrom !== undefined && Math.cos(b.heading - leftFrom) < -.8;
      if ((across || opposite) && toward > .8 && d < b.halfLength + 16 && speed < 4) {
        // Each frame supplies new bodies. Track both directions so a slow
        // car cannot hide a second vehicle pulling away behind it.
        const prior = last.find(p => Math.hypot(p.x - b.x, p.z - b.z) < 2);
        if (!prior || speed > prior.speed + .001) starting = true;
        this.opposing.push({ x: b.x, z: b.z, speed });
      }
      // A longer run to the turn needs the whole gap. An opposing car
      // moving away can release it earlier once its tail has cleared.
      const room = opposite && toward < -.8 ? Math.min(9, b.halfLength + 4) : 9;
      if (speed >= 1 && (toward > .6 && d / speed < seconds || d < room)) return false;
    }
    if (starting) return false;
    return queue ? 'watch' : true;
  }
  /** The first body that the cab's own width would touch along the line. */
  private nearestBody(bodies: readonly RoadBody[], from: number, look: number): { gap: number; speed: number; start: number; end: number; lean: number; body: RoadBody } | null {
    const { pts, along } = this.line!, w = this.spec.halfWidth, L = this.spec.halfLength;
    let best: { gap: number; speed: number; start: number; end: number; lean: number; body: RoadBody } | null = null;
    for (const b of bodies) {
      if (Math.hypot(b.x - pts[from].x, b.z - pts[from].z) > look + 12) continue;
      for (let i = from; i < pts.length && along[i] < this.along + look; i++) {
        const p = pts[i], dx = b.x - p.x, dz = b.z - p.z;
        if (dx * dx + dz * dz > 60) continue;
        const sin = Math.sin(p.heading), cos = Math.cos(p.heading), fore = dx * sin - dz * cos, side = dx * cos + dz * sin;
        if (Math.abs(fore) > .8) continue;
        const turn = b.heading - p.heading, c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
        const wide = b.halfWidth * c + b.halfLength * s, long = b.halfLength * c + b.halfWidth * s;
        if (Math.abs(side) > w + wide + .35) continue;
        const gap = along[i] - this.along - L - long;
        // A body beside or behind the cab is past.
        if (along[i] + long < this.along + L * .6) break;
        if (!best || gap < best.gap) best = { gap, speed: b.vx * sin - b.vz * cos, start: along[i] - long, end: along[i] + long, lean: w + wide + .6 - side, body: b };
        break;
      }
    }
    return best;
  }
  /** Somebody stands at the chosen curb: stop right behind them, if that is still near enough to the point. */
  private behindParked(line: DriveLine, block: { gap: number; end: number }, L: number): boolean {
    if (line.finish !== 'curb' || this.state !== 'driving' || !this.trip || block.end + L + 11 < line.end) return false;
    const stop = this.along + Math.max(.4, block.gap - 2.5), i = this.at(stop), p = line.pts[i], { want, curb } = this.trip;
    // On the street of the curb, and clear of the corner before it.
    let first = i;
    while (first > 0 && line.pts[first - 1].edge === p.edge) first--;
    if (p.edge !== curb.edge || first > 0 && stop - line.along[first] < 11) return false;
    const distance = Math.hypot(p.x - want.x, p.z - want.z);
    if (stop >= line.end || line.end - stop > 24 || distance > (want.reach ?? CURB_REACH) ||
        !besideEntrance(want, p.x, p.z)) return false;
    this.trip = { ...this.trip, curb: { ...curb, x: p.x, z: p.z, heading: p.heading, distance } };
    for (let k = i; k < line.pts.length; k++) line.pts[k].speed = 0;
    this.line = { ...line, end: stop };
    limits(this.line.pts, this.line.along, stop);
    this.held = 0;
    return true;
  }
  /** The follower at the old curb is now oncoming. It can still be
   * beside the obstruction even if it slowed to a crawl or stopped. */
  private passOccupied(at: CabMotion, around: Surroundings): boolean {
    const pass = this.returnPass;
    if (!pass || this.line !== pass.line || this.along >= pass.until) return false;
    const edge = this.net.graph.edges[pass.line.legs[0].edge];
    return around.bodies.some(b => {
      if (Math.hypot(b.x - at.x, b.z - at.z) > LOOK) return false;
      const p = projectOnEdge(edge, b.x, b.z, { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 });
      const along = p.s - pass.line.legs[0].from;
      return p.side < 0 && p.dist < edge.halfWidth + b.halfWidth &&
        along + b.halfLength >= this.along - this.spec.halfLength && along - b.halfLength <= pass.until;
    });
  }
  /** Something stands in the lane: go round it, or go another way, or wait. */
  private goPast(at: CabMotion, block: NonNullable<ReturnType<CabDriver['nearestBody']>>, around: Surroundings): Pedals | null {
    if (Number.isFinite(around.signal)) return null;
    if (this.passOccupied(at, around)) return this.held > GIVE_UP_AFTER ? this.holdTurn(at) : this.hold(at);
    const line = this.line!, L = this.spec.halfLength;
    const first = this.at(this.along), edge = this.net.graph.edges[line.pts[first].edge];
    // A marked lane has its own check for traffic along both lanes.
    // Only a swing into opposing traffic needs the all-directions check.
    const oncoming = !edge.parallelLane && around.bodies.some(b => {
      if (b === block.body || Math.hypot(b.vx, b.vz) < .5) return false;
      // Everybody who can be here before the cab is back in its own lane.
      const d = Math.hypot(b.x - at.x, b.z - at.z), toward = (at.x - b.x) * b.vx + (at.z - b.z) * b.vz, road = block.end - this.along + 16;
      return toward > 0 && d - road < Math.hypot(b.vx, b.vz) * (road / 4 + 2.5);
    });
    const by = edge.parallelLane ? Overtake.parked(line, edge, first, at, block.body, around, block.end + L) : block.lean;
    // At a close start the cab can still be joining its lane. Ease it
    // out over the full length of the car to keep the tail off yellow.
    const close = !!edge.parallelLane && by !== undefined && by < 0 && this.along < SWING;
    const from = block.start + (close ? L : edge.parallelLane ? this.spec.wheelbase / 2 : -L - BESIDE);
    const to = block.end + L + BESIDE;
    if (!oncoming && by !== undefined && canPass(line, from, to, by, this.spec)) {
      if (block.gap >= SWING) {
        passLine(line, from, to, by, Math.max(5, from - this.along), close);
        this.held = 0; this.count.recoveries++;
        return null;
      }
      if (!around.bodies.some(b => this.behind(at, b))) {
        // The gap is measured along the line. Extend the first leg
        // before reversing past its start or the gap stops growing.
        if (edge.parallelLane && this.along + block.gap < SWING) {
          const [leg, ...rest] = line.legs;
          const back = Math.min(leg.from, SWING);
          if (this.state === 'driving' && this.index === 0 && !this.route?.startRound && leg.edge === edge.id && back > 0 &&
              this.along + block.gap + back >= SWING) {
            const start = { ...leg, from: leg.from - back };
            this.lines[0] = driveLine(this.net, [start, ...rest], this.spec, line.finish);
            this.take(0, at);
            return this.hold(at);
          }
        } else {
          this.out.throttle = at.speed < -1.2 ? 0 : -.5; this.out.steer = 0; this.out.handbrake = false; this.doing = 'Backing up';
          return this.out;
        }
      }
    }
    if (this.held > REROUTE_AFTER && this.held < REROUTE_AFTER + .5) { this.held += .5; const other = this.reroute(at, line.pts[this.at(block.start)].edge); if (other) return other; }
    if (this.held > GIVE_UP_AFTER) return this.giveUp(at);
    return null;
  }
  /** Metres that the cab can move to the left on this part of its line and stay on the street. */
  private roomLeft(line: DriveLine, from: number, to: number): number {
    let room = 9;
    line.pts.forEach((p, i) => { if (line.along[i] >= from && line.along[i] <= to) room = Math.min(room, p.side + p.half - this.spec.halfWidth - .1); });
    return room;
  }
  /** A body close behind the cab, in its way when it backs up. */
  private behind(at: CabMotion, b: RoadBody): boolean {
    const dx = b.x - at.x, dz = b.z - at.z, fore = dx * Math.sin(at.heading) - dz * Math.cos(at.heading);
    // Somebody who comes up fast counts from further away.
    const closing = Math.max(0, b.vx * Math.sin(at.heading) - b.vz * Math.cos(at.heading));
    return fore < 0 && fore > -12 - closing * 4 && Math.abs(dx * Math.cos(at.heading) + dz * Math.sin(at.heading)) < 2;
  }
  /** Leave the blocked street out, and go another way if there is one. */
  private reroute(at: CabMotion, edge: number): Pedals | null {
    if (!this.trip || this.state === 'stopping') return null;
    this.avoid.set(edge, this.clock + 180);
    const route = planRoute(this.net, at, this.trip.want, this.spec.halfWidth, { avoid: new Set(this.avoid.keys()), speed: at.speed });
    if (typeof route === 'string') return null;
    this.trip = { ...this.trip, curb: route.curb };
    this.count.reroutes++;
    this.follow(route, at);
    this.doing = 'Going another way';
    return this.hold(at);
  }
  private giveUp(at: CabMotion): Pedals {
    if (this.state === 'stopping') { this.clear('stopped'); this.doing = 'Stopped'; return this.hold(at); }
    this.clear('blocked'); this.doing = 'The road is blocked';
    this.held = 0;
    return this.hold(at);
  }
  /** Blocked: look again every few seconds. The way may be open, or another car may have left. */
  private blocked(dt: number, at: CabMotion, around: Surroundings): Pedals {
    this.doing = 'The road is blocked';
    this.held += dt;
    if (this.held > 8 && this.trip) {
      this.held = 0;
      // Check both lanes again. A car opposite can stay in place
      // while the car that prevented the forward approach moves off.
      if (this.round) {
        if (!this.turnSpace(0, at, around)) this.state = 'driving';
        return this.hold(at);
      }
      if (this.returnPass && this.returnPass.line === this.line) {
        // Either lane can clear. When the original obstruction leaves
        // we no longer need the passing lane.
        const look = this.returnPass.until - this.along;
        if (!this.passOccupied(at, around) || !this.nearestBody(around.bodies, this.at(this.along), look))
          this.state = 'driving';
        return this.hold(at);
      }
      const near = around.bodies.some(b => Math.hypot(b.x - at.x, b.z - at.z) < 14 && (b.x - at.x) * Math.sin(at.heading) - (b.z - at.z) * Math.cos(at.heading) > 0);
      if (!near) this.resume(at);
    }
    return this.hold(at);
  }
  /** The cab left its line (a slide, a push): plan again from where it is. */
  private again(at: CabMotion, doing: string): Pedals {
    if (Math.abs(at.speed) > 1) { this.doing = doing; return this.hold(at); }
    if (this.state === 'stopping' || !this.trip) { this.line = null; return this.hold(at); }
    const route = planRoute(this.net, at, this.trip.want, this.spec.halfWidth, { avoid: new Set(this.avoid.keys()) });
    if (typeof route === 'string') return this.giveUp(at);
    this.count.reroutes++; this.trip = { ...this.trip, curb: route.curb };
    this.follow(route, at);
    return this.hold(at);
  }
  private arrive(at: CabMotion): Pedals {
    if (this.state === 'stopping') { this.line = null; this.state = 'stopped'; this.doing = 'Stopped'; return this.hold(at); }
    const line = this.line!;
    if (line.finish === 'round') {
      this.approach = undefined;
      const edge = line.legs[line.legs.length - 1].edge, next = this.lines[this.index + 1];
      this.index++;
      this.turnRound(at, next, edge);
      return this.hold(at);
    }
    if (line.finish === 'exit') { this.state = 'blocked'; return this.hold(at); }
    this.finish('arrived', at);
    this.clear('arrived'); this.doing = 'Arrived';
    this.tell();
    return this.hold(at);
  }

  /** Turn round in the width of the street: forward with full left lock, back with full right lock, until the cab faces the other way. */
  private turn(dt: number, at: CabMotion, around: Surroundings): Pedals {
    const r = this.round!, { halfWidth: w, halfLength: L, wheelbase } = this.spec;
    if (!r.moves && r.pulled < .5 && (!r.time || r.wait > 0)) {
      const pause = this.turnSpace(dt, at, around);
      if (pause) return pause;
    }
    // The wheels stay on the road. The body ahead of and behind them may pass over the edge.
    const axle = wheelbase / 2 + .2, tyre = w - .12;
    this.doing = 'Turning round';
    r.time += dt;
    const fx = Math.sin(at.heading), fz = -Math.cos(at.heading), rx = -fz, rz = fx;
    const off = wrap(at.heading - r.heading);
    if (Math.abs(off) < .3 && !r.back || Math.abs(off) < .12) {
      // Lined up. The next line starts from here.
      this.count.rounds++;
      const line = this.line!;
      this.round = null; this.lines[this.index] = line; this.take(this.index, at);
      return this.hold(at);
    }
    if (r.backUp > 0) {
      const line = wrap(r.way - at.heading), behind = around.bodies.some(b => this.behind(at, b));
      r.backUp -= Math.max(0, -at.speed) * dt;
      r.still = Math.abs(at.speed) < .15 && r.time > 1 ? r.still + dt : 0;
      if (behind || r.still > 1.5) { r.backUp = 0; r.still = 0; return this.hold(at); }
      this.out.steer = clamp(-line * 2, -1, 1); this.out.handbrake = false;
      this.out.throttle = at.speed > -1.7 ? -.5 : 0;
      return this.out;
    }
    if (r.time > 75) { this.round = null; return this.giveUp(at); }
    const go = r.back ? -1 : 1, v = at.speed * go;
    // Where each wheel goes before the cab can stop: inside the edges of the street, and at a dead end before its end.
    const ux = Math.cos(r.way), uz = Math.sin(r.way), lx = Math.sin(r.way), lz = -Math.cos(r.way);
    const step = (v * Math.abs(v)) / (2 * 3.2) + .3, yaw = -step * Math.tan(this.spec.maxSteer) / wheelbase;
    const h = at.heading + yaw, mid = at.heading + yaw / 2, px = at.x + Math.sin(mid) * step * go, pz = at.z - Math.cos(mid) * step * go;
    let out = 0;
    for (const a of [axle, -axle]) for (const b of [tyre, -tyre]) {
      const was = [at.x + fx * a + rx * b, at.z + fz * a + rz * b], will = [px + Math.sin(h) * a + Math.cos(h) * b, pz - Math.cos(h) * a + Math.sin(h) * b];
      const across = (q: number[]) => { const m = (q[0] - r.x) * ux + (q[1] - r.z) * uz; return Math.max(m - r.right, -m - r.left) - r.slack; }, along = (q: number[]) => (q[0] - r.x) * lx + (q[1] - r.z) * lz - r.room;
      // A corner that is outside already may come back in.
      for (const f of [across, along]) { const now = f(was), then = f(will); if (then > 0 && then > now + .01) out = Math.max(out, then); }
    }
    r.pulled += Math.max(0, at.speed) * dt;
    const inWay = around.bodies.some(b => {
      const dx = b.x - at.x, dz = b.z - at.z, d = Math.hypot(dx, dz), speed = Math.hypot(b.vx, b.vz);
      // Take a gap before pulling out. A distant approach is no reason
      // to stop broadside once the turn is under way.
      if (!r.moves && r.pulled < .5 && speed > .1 && dx * b.vx + dz * b.vz < 0) {
        // A driver restarting opposite a dead end can reach the swing
        // before the cab gets round, even at walking speed.
        if (speed <= 1.5 && b.vx * lx + b.vz * lz < -.8 * speed &&
            d < TURN_ROOM + L + b.halfLength + 2 && Math.abs(dx * b.vz - dz * b.vx) < TURN_ROOM * speed)
          return true;
        // Leave a full turn plus braking room for traffic in the return lane.
        const braking = b.vx * lx + b.vz * lz < 0 ? speed * speed / (2 * EASY) : 0;
        if (speed > 1.5 && d < speed * 6.5 + braking && (d < LOOK || Math.abs(dx * b.vz - dz * b.vx) < TURN_ROOM * speed)) return true;
      }
      const fore = (dx * fx + dz * fz) * go, side = Math.abs(dx * rx + dz * rz);
      return fore > 0 && fore < L + b.halfLength + 1.2 && side < w + b.halfWidth + .6;
    });
    if (inWay) r.wait += dt;
    if (inWay && (!r.moves || r.wait < 4)) {
      if (r.wait > GIVE_UP_AFTER) return this.giveUp(at);
      this.doing = 'Waiting to turn round';
      if (!r.moves) r.time -= dt;
      return this.hold(at);
    }
    r.still = Math.abs(at.speed) < .15 ? r.still + dt : 0;
    // A follower can start up as soon as we cross the centre. Shorten
    // the first reverse only. A later reverse may need to clear a blockage.
    let follower = false, blocked = false;
    if (r.moves === 1 || r.moves === 2) {
      const road = this.net.graph.edges[r.edge];
      for (const b of around.bodies) {
        const dx = b.x - at.x, dz = b.z - at.z;
        const ahead = -(dx * lx + dz * lz), across = dx * ux + dz * uz;
        if (ahead <= 0 || ahead >= LOOK || Math.abs(across) > LOOK) continue;
        // Check the lane beside the follower. On a bend the tangent
        // through the cab can cut across a truck in its own lane.
        const lane = projectOnEdge(road, b.x, b.z, { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 });
        const angle = b.heading - lane.heading;
        const width = b.halfWidth * Math.abs(Math.cos(angle)) + b.halfLength * Math.abs(Math.sin(angle));
        if (Math.cos(angle) > .7 && lane.side >= width && lane.dist < road.halfWidth + width) {
          follower = true;
        } else if (ahead < L + b.halfLength + 3 && (lane.dist < road.halfWidth + width || Math.abs(across) < w + width + .6)) {
          blocked = true;
          break;
        }
      }
    }
    // At full lock the remaining forward arc sweeps radius * (1 - cos(angle))
    // across the road. Leave room for the wheels to change lock.
    let pullAhead = false;
    if (follower && !blocked && r.back && r.moves === 1 && Math.abs(off) < Math.PI / 2) {
      const side = (at.x - r.x) * ux + (at.z - r.z) * uz;
      const sweep = wheelbase / Math.tan(this.spec.maxSteer) * (1 - Math.cos(off));
      const exit = this.line!.pts[this.at(TURN_ROOM)];
      pullAhead = sweep - side < r.left - w - .3 && Math.abs(wrap(exit.heading - r.heading)) < .3;
    }
    if (pullAhead || out > 0 || inWay || r.still > 1.6) {
      // No move at all between two changes: the street is too narrow here. Use a little of the shoulder.
      if (Math.abs(at.speed) < .2) { if (r.still > 1.6 || r.time - r.since < .5) r.slack = Math.min(1.2, r.slack + .2); r.since = r.time; r.back = !r.back; r.moves++; r.still = 0; r.wait = 0; }
      this.out.throttle = at.speed > .2 ? -.8 : at.speed < -.2 ? .8 : 0; this.out.handbrake = true;
      this.out.steer = r.back ? 1 : -1;
      return this.out;
    }
    // Pick up the same walking pace promptly before the queue catches up.
    const pace = 2.1;
    this.out.steer = r.back ? 1 : -1;
    this.out.handbrake = false;
    this.out.throttle = clamp((pace - v) * .55 + .12, -.5, follower && !blocked ? 1 : .7) * go;
    return this.out;
  }
}
const EASY = 2.1;
/** A turn in the width of a street needs this much of it ahead, metres. */
const TURN_ROOM = 8.5;
