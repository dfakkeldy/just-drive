import * as THREE from 'three';
import { vehicleShape, pushOut, PARKED_COLOURS, type Solid } from './parked';
import { Mesher } from './yard-kit';
import { artTag } from './art-tags';
import { laneAt, turnHeading } from './through-lanes';
import { SceneRoad } from './road-scene-rules';
import { signalGap, type SignalHook } from './traffic-signal-rules';
import type { Road, Roads } from './roads';
import type { Terrain } from './terrain';
import { TrafficFlow, parkingGap, type SignedRoads, type TrafficTrip } from './traffic-flow';
import { TrafficFleet, DRAW, type Model } from './traffic-fleet';
import type { PlacedRoadSign } from './road-signs';
import type { Vehicle } from './vehicle';

type Pt = readonly [number, number];
export type TrafficCar = {
  slot: number; model: Model; pace: number; exitIndex: number; stopAt: number; stopped: number; merging: boolean;
  mesh: THREE.Mesh; path: SceneRoad; along: number; speed: number; active: boolean; solid: Solid; solids: Solid[];
  /** Metres right of the centre line (LANE in the lane); less while easing past a stopped player. */
  side: number; held: number; passing: boolean; waited: number; passAt: number;
  /** Ground height and place on the path when the car was last stood on the ground (a far car out of view is not). */
  y: number; placedAt: number;
};
/** A side road that meets the highway: where on the path, the meeting point, and the side road's direction away from it. */
type Car = TrafficCar;
export interface CrashResponse {
  resolve(body: Parameters<typeof pushOut>[0], other: Car): boolean;
  move(other: Car, dt: number): boolean;
  settled(other: Car): boolean;
  recycle(other: Car): void;
}
type Junction = { along: number; x: number; z: number; sx: number; sz: number };

const LANE = 1.65, CRUISE = 12, JOIN = 5, PATIENCE = 6, QUEUE = 40;
const parkingSide = (width:number, c:Car) => Math.max(LANE,width-c.solid.halfWidth-.2);
// Passing a stopped player: a car closer than CLEAR (centre to centre, across the road) is blocked. After HOLD seconds
// stopped behind a stopped player, with no oncoming car within ONCOMING (a pass takes about 6 s), it eases to EASE metres
// from the player (toward the centre line, at most to the oncoming lane's centre), creeping at CREEP, and passes at
// PASS_SPEED. An oncoming car, a player who moves toward the centre line, or a player who rolls on (faster than ROLLING
// along the road: slow traffic to follow, not a stop to pass) ends the pass: the car brakes, drops back behind the
// player, holding its line while it is beside them, and returns to its lane. It finishes the pass instead (on its
// line, never steering toward the player, at most EDGE metres left of the centre line, inside the paved edge of a 3 m
// half-width road) only when it cannot drop back and will be past soon: it cannot stop 2 m short of the player's tail
// (TAIL: half its length plus half the player's) at the closing speed, it is clear of the player across the road
// (APART) or beside them, and, unless the player is still (a car cannot drop back from a still player), it will be
// 8 m past within FINISH seconds at the closing speed. A stopped oncoming car more than ZONE metres beyond the player
// is not in the way of the pass and its return.
const CLEAR = 2.4, EASE = 2.6, HOLD = 3, ONCOMING = 150, PASS_SPEED = 6, SIDE_RATE = 1.5, CREEP = 1, TAIL = 4.75, EDGE = 2.1, APART = 1.9, ZONE = 40, ROLLING = 1, FINISH = 3;
// The camera test of a car that has not been stood on the ground for a while widens by this much per metre driven since
// (a highway grade is under 15%), so a car out of sight that climbed or fell is still seen when the camera turns to it.
const DRIFT = .15, DRIFT_MAX = 60;
// Cars further than NEAR and out of the camera read no ground, so they keep no far land tile in memory.
const NEAR = 150;
const NO_JUNCTIONS: Junction[] = [];
const NO_DECKS: readonly number[] = [];
// A car stands on a bridge deck only on its own chain's bridges (its bridge pieces, and the modern spans that carry one
// of its pieces, which include decks recovered where the map has no bridge piece), widened by DECK_PAD metres at each
// end (a deck can run past its mapped piece). Anywhere else it stands on the land, never on a deck overhead (an overpass).
const DECK_PAD = 20;
// The map gives no travel direction, and these pieces are one-way carriageways or ramps: two-way cars would drive the wrong way.
const ONE_WAY = /\b(NB|SB|EB|WB)\b|Ramp|Rotary/;
// One body colour per pool slot (blue, red, silver, black), from the parked-car palette. LOW uses the first two.
const BODIES = [PARKED_COLOURS[8], PARKED_COLOURS[9], PARKED_COLOURS[2], PARKED_COLOURS[6]];

/**
 * Highway pieces joined end to end into continuous roads. The map splits a highway at every bridge, so a car that kept
 * to one piece stopped before each bridge. Where three pieces meet, the straightest one under 45 degrees continues.
 */
export function highwayChains(roads: readonly Road[]): { pts: Pt[]; pieces: Set<Road>; halfWidth: number }[] {
  const pieces = roads.filter(r => r.kind === 1 && r.halfWidth >= 3 && r.pts.length > 1 && !ONE_WAY.test(r.name ?? ''));
  return chainsFor(pieces);
}

function chainsFor(pieces: readonly Road[], regional = false) {
  const used = new Set<Road>(), chains: { pts: Pt[]; pieces: Set<Road>; halfWidth: number }[] = [];
  const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < JOIN;
  const unit = (a: Pt, b: Pt) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const extend = (pts: Pt[], chain: Set<Road>) => {
    for (;;) {
      const end = pts[pts.length - 1], [fx, fz] = unit(pts[pts.length - 2], end);
      let best: { pts: Pt[]; road: Road; cos: number } | null = null, count = 0;
      for (const r of pieces) {
        if (used.has(r) || r.startDirection) continue;
        const start = near(r.pts[0], end), finish = near(r.pts[r.pts.length - 1], end);
        if (!start && !finish) continue;
        count++;
        const p = start ? r.pts : [...r.pts].reverse(), [gx, gz] = unit(p[0], p[1]), cos = fx * gx + fz * gz;
        if (regional && cos<.7) continue;
        if (!best || cos > best.cos) best = { pts: p, road: r, cos };
      }
      if (!best || count > 1 && best.cos < .7) return;
      used.add(best.road); chain.add(best.road); pts.push(...best.pts.slice(1));
    }
  };
  for (const r of pieces) {
    if (used.has(r)) continue;
    used.add(r);
    const chain = new Set([r]), pts: Pt[] = [...r.pts];
    if (!r.startDirection) { extend(pts, chain); pts.reverse(); extend(pts, chain); pts.reverse(); }
    chains.push({ pts, pieces: chain, halfWidth: Math.max(...[...chain].map(p => p.halfWidth)) });
  }
  return chains;
}

/**
 * Along-path ranges [start, end, ...] of a chain's bridge pieces. The chain shares its pieces' point arrays; an appended
 * piece's first point gave way to the previous piece's end (within JOIN metres), so that neighbour bounds the range.
 */
export function deckRanges(pts: readonly Pt[], cumulative: readonly number[], pieces: ReadonlySet<Road>): number[] {
  const index = new Map<Pt, number>(), out: number[] = [];
  pts.forEach((p, i) => index.set(p, i));
  const near = (a: Pt | undefined, b: Pt) => !!a && Math.hypot(a[0] - b[0], a[1] - b[1]) < JOIN;
  for (const r of pieces) {
    if (!r.bridge) continue;
    let lo = Infinity, hi = -Infinity;
    for (const p of r.pts) { const i = index.get(p); if (i !== undefined) { lo = Math.min(lo, i); hi = Math.max(hi, i); } }
    if (lo > hi) continue;
    for (const end of [r.pts[0], r.pts[r.pts.length - 1]]) {
      if (index.has(end)) continue;
      if (near(pts[lo - 1], end)) lo--; else if (near(pts[hi + 1], end)) hi++;
    }
    out.push(cumulative[lo] - DECK_PAD, cumulative[hi] + DECK_PAD);
  }
  return out;
}

// Chain construction can drop one common vertex where two roads
// meet. Match the remaining endpoint and its neighbour so a two-point
// highway and a reversed land line also get the correct travel direction.
function followLanes(path: SceneRoad, pieces: ReadonlySet<Road>) {
  const gap=(a: Pt,b: Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  for (const road of pieces) {
    const lanes=road.throughLanes, pts=road.pts, last=pts.length-1;
    if (!lanes || last<1) continue;
    const start=path.points.indexOf(pts[0]), finish=path.points.indexOf(pts[last]);
    if (start<0 && finish<0) continue;
    const anchor=start>=0 ? start : finish, direction=start>=0 ? 1 : -1;
    const other=start>=0 ? pts[1] : pts[last-1];
    const left=path.points[anchor-1], right=path.points[anchor+1];
    const step=left===other ? -1 : right===other ? 1 :
      !right || left && gap(left,other)<gap(right,other) ? -1 : 1;
    const reverse=step*direction<0;
    const first=start>=0 ? start : finish+(reverse ? last : -last);
    const final=first+(reverse ? -last : last);
    if (!path.points[first] || !path.points[final] || gap(path.points[first],pts[0])>=JOIN ||
        gap(path.points[final],pts[last])>=JOIN) continue;
    // The first and last source segments can change length when their
    // endpoint is replaced at a join. Keep every retained survey point
    // at its original station. Ease the discrepancy into the join only.
    const sign=reverse ? -1 : 1;
    const origin=path.cumulative[first], end=path.cumulative[final], prior=path.laneShift;
    const firstRun=sign*(path.cumulative[first+sign]-origin);
    const lastRun=sign*(end-path.cumulative[final-sign]);
    const head=start<0 ? gap(pts[0],pts[1])-firstRun : 0;
    const tail=finish<0 ? gap(pts[last],pts[last-1])-lastRun : 0;
    const blend=(metres:number,run:number)=>run>0 ? Math.min(1,metres/Math.min(6,run)) : 1;
    // A highway chain can turn at the junction where the tour continues
    // straight. Select the inside lane only for the turning connection.
    const turns = road.turnLanes;
    let turn: typeof turns;
    if (turns?.length) {
      // A reversed map line carries both the lane offsets and the
      // connection at its far end, even when the common vertex was lost.
      const k=turns[0][0]===0 ? first : final;
      if (k>0 && k<path.points.length-1) {
        const prev=path.points[k-1], p=path.points[k], next=path.points[k+1];
        const from=Math.atan2(p[0]-prev[0],prev[1]-p[1]), to=Math.atan2(next[0]-p[0],p[1]-next[1]);
        if (Math.cos(to-from)<.7) {
          turn=turns;
          const start=path.cumulative[k], fallback=path.laneHeading;
          path.laneHeading=m=>Math.abs(m-start)<6 ? turnHeading(from,to,m-start) : fallback?.(m);
        }
      }
    }
    path.laneShift = m => {
      const along=sign*(m-origin), left=sign*(end-m);
      if (along<0 || left<0) return prior?.(m);
      const station=along+head*blend(along,firstRun)+tail*(1-blend(left,lastRun));
      const side=(turn && laneAt(turn,station,reverse)) ?? laneAt(lanes,station,reverse);
      return side===undefined ? prior?.(m) : side-LANE;
    };
  }
}

/** Where other roads end on a chain's middle (side roads join a highway between its piece ends), sorted along it. */
function junctionsOn(path: SceneRoad, own: Set<Road>, roads: readonly Road[], reach: number): Junction[] {
  const pts = path.points, length = path.cumulative[path.cumulative.length - 1], out: Junction[] = [];
  // Segments in 64 m cells, so each road end tests only the few segments near it (a chain has thousands).
  const CELL = 64, cells = new Map<string, number[]>(), key = (cx: number, cz: number) => cx + ',' + cz;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    for (let cx = Math.floor((Math.min(a[0], b[0]) - reach) / CELL); cx <= Math.floor((Math.max(a[0], b[0]) + reach) / CELL); cx++)
      for (let cz = Math.floor((Math.min(a[1], b[1]) - reach) / CELL); cz <= Math.floor((Math.max(a[1], b[1]) + reach) / CELL); cz++) {
        const list = cells.get(key(cx, cz)); if (list) list.push(i); else cells.set(key(cx, cz), [i]);
      }
  }
  for (const r of roads) {
    if (own.has(r) || r.kind > 3 || !r.pts.length) continue;
    for (const [[x, z], [ix, iz]] of [[r.pts[0], r.pts[1] ?? r.pts[0]], [r.pts[r.pts.length - 1], r.pts[r.pts.length - 2] ?? r.pts[0]]]) {
      let best = reach, along = -1;
      for (const i of cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
        const a = pts[i], b = pts[i + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (d * d)));
        const gap = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
        if (gap < best) { best = gap; along = path.cumulative[i] + d * t; }
      }
      // A road end at the chain's own ends is the end of the road: cars stop there anyway. Two ends at one place on the
      // same side are one junction; the two sides of a crossroads are two.
      const l = Math.hypot(ix - x, iz - z) || 1, sx = (ix - x) / l, sz = (iz - z) / l;
      if (along < 20 || along > length - 20 || out.some(j => Math.abs(j.along - along) < 5 && j.sx * sx + j.sz * sz > 0)) continue;
      out.push({ along, x, z, sx, sz });
    }
  }
  return out.sort((a, b) => a.along - b.along);
}

/** Where a car on the same bend would stand across the start tangent: a point on a circular arc at chord length d,
 * with the tangent turned by `turn`, lies d·sin(turn/2) to the right. So a bend neither hides a car in the lane nor
 * brings in one in the other lane, as a straight line from the heading would. */
export function bendOffset(dx: number, dz: number, heading: number, otherHeading: number): number {
  const turn = Math.atan2(Math.sin(otherHeading - heading), Math.cos(otherHeading - heading));
  return (dx * Math.cos(heading) + dz * Math.sin(heading)) - Math.hypot(dx, dz) * Math.sin(turn / 2);
}
/** Another driver or canal stand-in that ambient traffic keeps clear of. */
export interface TrafficOther {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  readonly spec: { readonly halfLength: number };
  readonly queue?: boolean;
}
/** The Highway 19 study keeps its scripted starts. Normal play uses regional demand. */
export class AmbientTraffic {
  crashes?: CrashResponse;
  signals: SignalHook | null = null;
  readonly group = new THREE.Group();
  /** Forward then reverse of each chain, in pairs. */
  readonly paths: SceneRoad[] = [];
  readonly cars: Car[] = [];
  private readonly junctions = new Map<SceneRoad, Junction[]>();
  /** Each path's own bridge ranges (see deckRanges), in its own along-road metres. */
  private readonly decks = new Map<SceneRoad, readonly number[]>();
  /** Construction only: each forward path's road ids. */
  private readonly pieceIds = new Map<SceneRoad, Set<number>>();
  /** Each path's opposite carriageway: the same chain driven the other way. */
  private readonly partner = new Map<SceneRoad, SceneRoad>();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 5);
  private readonly probe = { x: 0, z: 0, heading: 0 };
  private cursor = 0;
  private live = true;
  /** Other drivers on the road (the Point Tupper AI or the Canso canal stand-ins). Going the car's way (within 60°): it keeps its distance behind
   * one in its line, measured round the bend. Crossing (a junction): it stops for one across its path within 20 m.
   * Coming the other way within ONCOMING, near its line: it ends or forbids a pass, as an oncoming traffic car does.
   * A spawn keeps 35 m from one. main.ts passes a fixed array, so reading it adds no allocation. One marked `queue`
   * (the Canso canal barrier and its waiting cars) also forbids a pass round a player stopped within QUEUE metres of it. */
  others: readonly TrafficOther[] = [];
  /** Second fixed array of other drivers when two sources share an area (for example Point Tupper AI alongside the Canso canal). */
  extraOthers: readonly TrafficOther[] = [];
  /** A place where no car may spawn now (the closed canal span). */
  keepOut: ((x: number, z: number) => boolean) | null = null;
  /** The player's place at the last step, for its speed along the road (any vehicle, any heading). */
  private lastX = NaN; private lastZ = NaN;
  flow?: TrafficFlow;
  private fleet?: TrafficFleet;
  private elapsed = 0;
  private first = true;
  constructor(private readonly roads: Roads, private readonly terrain: Terrain, private readonly low: boolean) {
    this.build(highwayChains(roads.roads));
    if (!this.paths.length) return;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    artTag(material, 'traffic');
    for (let i = 0; i < (low ? 2 : 4); i++) {
      const m = new Mesher(), body = new THREE.Color(BODIES[i]);
      vehicleShape(m, 0, null, [body.r, body.g, body.b]);
      this.slot(new THREE.Mesh(m.geometry(), material));
    }
  }
  private slot(mesh: THREE.Mesh) {
    mesh.visible = false;
    this.group.add(mesh);
    const solid = { x: 0, z: 0, heading: 0, half: 2.25, halfWidth: .9 };
    this.cars.push({ mesh, slot:this.cars.length, model:'car', pace:1, exitIndex:0, stopAt:-1, stopped:0, merging:false,
      path: this.paths[0], along: 0, speed: 0, active: false, solid, solids: [solid],
      side: LANE, held: 0, passing: false, waited: 0, passAt: -1, y: 0, placedAt: 0 });
  }
  regional(area: string, hour: () => number, signs: readonly PlacedRoadSign[] = [], network?: SignedRoads) {
    const flow=this.flow=new TrafficFlow(area,this.roads.roads,hour);
    const open=flow.openRoads(this.roads.roads);
    this.paths.length=0;
    this.partner.clear(); this.junctions.clear(); this.decks.clear();
    const divided=new Set(open.filter(r=>r.startDirection || !flow.count(r,0,1).daily || !flow.count(r,0,-1).daily));
    // Split carriageways only link through their legal exits. Never let
    // a two-way chain run backwards along one half of a divided road.
    this.build([1,2,3].flatMap(kind=>chainsFor(open.filter(r=>r.kind===kind && !divided.has(r)),true))
      .concat([...divided].map(r=>({pts:r.pts,pieces:new Set([r]),halfWidth:r.halfWidth}))));
    if (!this.paths.length) { this.cars.length=0; this.group.clear(); return; }
    flow.finish(signs,this.partner,network);
    const material=new THREE.MeshLambertMaterial({vertexColors:true});
    artTag(material,'traffic');
    while (this.cars.length<(this.low ? 20 : 36)) this.slot(new THREE.Mesh(undefined,material));
    this.group.clear();
    this.fleet=new TrafficFleet(this.cars,this.low,material);
    this.group.add(this.fleet);
  }
  reset() {
    this.flow?.reset();
    this.lastX=this.lastZ=NaN;
    this.elapsed=0;
    this.first=true;
    for (const c of this.cars) {
      this.crashes?.recycle(c);
      c.active=c.mesh.visible=false;
    }
  }
  private build(chains: ReturnType<typeof highwayChains>) {
    const roads=this.roads;
    for (const chain of chains) {
      const forward = new SceneRoad(chain.pts, 0, 1);
      const length = forward.cumulative[forward.cumulative.length - 1];
      if (length <= (this.flow ? 12 : 100)) continue;
      const reverse = new SceneRoad([...chain.pts].reverse(), 0, 1);
      followLanes(forward,chain.pieces);
      followLanes(reverse,chain.pieces);
      this.paths.push(forward, reverse);
      this.flow?.add(forward,chain.pieces); this.flow?.add(reverse,chain.pieces);
      this.partner.set(forward, reverse); this.partner.set(reverse, forward);
      // Drivers already on a one-way loop keep priority over waiting
      // side roads. The normal lane and exit checks still apply.
      const ahead = this.flow?.routes.get(forward)?.loop ? [] : junctionsOn(forward, chain.pieces, roads.roads, chain.halfWidth + 4);
      this.junctions.set(forward, ahead);
      this.junctions.set(reverse, ahead.map(j => ({ ...j, along: length - j.along })).reverse());
      const decks = deckRanges(chain.pts, forward.cumulative, chain.pieces);
      if (decks.length) this.decks.set(forward, decks);
      this.pieceIds.set(forward, new Set([...chain.pieces].map(r => r.id)));
    }
    if (!this.paths.length) return;
    // Spans carrying a chain's road ids add their own ranges, projected onto the forward path.
    const runs = roads.bridgeRuns?.() ?? [];
    for (let i = 0; i < this.paths.length; i += 2) {
      const forward = this.paths[i], reverse = this.paths[i + 1], length = forward.cumulative[forward.cumulative.length - 1];
      const decks = [...(this.decks.get(forward) ?? NO_DECKS)], ids = this.pieceIds.get(forward)!;
      for (const run of runs) {
        let carried = false; for (const id of run.roads) if (ids.has(id)) { carried = true; break; }
        if (!carried) continue;
        const a = forward.alongAt(run.pts[0][0], run.pts[0][1]), b = forward.alongAt(run.pts[run.pts.length - 1][0], run.pts[run.pts.length - 1][1]);
        decks.push(Math.min(a, b) - DECK_PAD, Math.max(a, b) + DECK_PAD);
      }
      if (decks.length) { this.decks.set(forward, decks); this.decks.set(reverse, decks.map(s => length - s).reverse()); }
    }
    this.pieceIds.clear();
  }
  // The crossing curtain replaces the whole page. Carry only moving cars
  // that still have a legal lane in the overlap on the destination map.
  saveCrossing(area:string,village:readonly number[],player:Vehicle) {
    if (!this.flow || !this.live) return;
    const cars=this.cars.filter(c=>c.active && c.speed>0 && !c.merging && !c.passing).map(c=>({
      e:c.solid.x+village[0], n:village[1]-c.solid.z, heading:c.solid.heading,
      ...this.flow!.relative(c,player),
      speed:c.speed, model:c.model, paint:this.fleet!.paintOf(c)
    }));
    try { sessionStorage.setItem('drive.traffic',JSON.stringify({area,ts:Date.now(),cars})); } catch { /* private browsing */ }
  }
  resumeCrossing(from:string,village:readonly number[],player:Vehicle) {
    if (!this.flow) return;
    try {
      const raw=sessionStorage.getItem('drive.traffic');
      sessionStorage.removeItem('drive.traffic');
      if (!raw) return;
      const {area,ts,cars}=JSON.parse(raw);
      if (area!==from || Math.abs(Date.now()-ts)>90000 || !Array.isArray(cars)) return;
      for (const item of cars.slice(0,this.cars.length)) {
        const {e,n,heading,speed,model,paint}=item;
        if (![e,n,heading,speed,paint].every(Number.isFinite) || speed<=0 || speed>30 ||
            !['car','pickup','truck'].includes(model) || !Number.isInteger(paint) || paint<0 || paint>=6) continue;
        // A gate can skip a stretch that is still present on both maps.
        // Preserve the order of cars on this road across that gap.
        const match=this.flow.arrival(item,player) ??
          this.flow.match(e-village[0],village[1]-n,heading,item.road);
        const c=this.cars.find(o=>!o.active);
        if (!match || !c) continue;
        this.spawn(c,{...match,speed,model,paint,exitIndex:0},player,null);
      }
    } catch { /* A missing or unreadable handoff starts a fresh stream. */ }
  }
  private spawn(c: Car, trip: TrafficTrip, player: Vehicle, camera: THREE.Camera | null) {
    const {path,along,model,paint,speed}=trip, p=this.pose;
    path.at(along,LANE,p);
    const d=Math.hypot(p.x-player.x,p.z-player.z);
    if (camera ? d<105 || d>610 : d<18 || d>500) return;
    if (this.keepOut?.(p.x,p.z) || this.facesPass(path,along)) return;
    // A visible dead end can hold one arrival. Do not fill the whole
    // street behind a parked car while the camera stays on it.
    const route=this.flow!.routes.get(path)!;
    if (camera && !route.exits.length) {
      // Test where the lead car will park. Beyond draw range or
      // behind the camera it can leave unseen before it parks.
      for (const o of this.cars) {
        if (!o.active || o.path!==path || o.along<along || route.length-o.along>=650) continue;
        const end=this.probe;
        if (route.parkingWidth) path.at(route.length-parkingGap(o),parkingSide(route.parkingWidth,o),end);
        else path.at(route.length-15,LANE,end);
        if (Math.hypot(end.x-player.x,end.z-player.z)<=60 ||
            Math.hypot(end.x-camera.position.x,end.z-camera.position.z)<=DRAW+10 &&
            this.inView(end.x,player.y ?? 0,end.z,DRIFT_MAX)) return;
      }
    }
    // A car already taking a turn accepted the gap before this spawn.
    // Leave the same room around it as around other drivers.
    for (const o of this.cars) if (o.active && (o.merging || o.path!==this.partner.get(path)) &&
        Math.hypot(o.solid.x-p.x,o.solid.z-p.z)<(o.merging ? 35 : o.path===path ? 24 : 10)) return;
    for (const list of [this.others,this.extraOthers]) for (const o of list)
      if (Math.hypot(o.x-p.x,o.z-p.z)<35) return;
    // Only the crossing curtain can restore a vehicle inside the view.
    const far=camera && Math.hypot(p.x-camera.position.x,p.z-camera.position.z)>DRAW+10;
    const y=far || !camera ? player.y ?? 0 : this.ground(p.x,p.z,this.onDeck(path,along));
    if (y===null || camera && !far && this.inView(p.x,y,p.z)) return;
    this.crashes?.recycle(c);
    this.fleet!.dress(c,model,paint);
    const limit=this.flow!.speed(path,along);
    let initial=Math.min(limit,this.flow!.entrySpeed(trip));
    if (!camera) {
      const gap=(player.x-p.x)*Math.sin(p.heading)-(player.z-p.z)*Math.cos(p.heading);
      if (gap>0) initial=Math.min(initial,Math.sqrt(6*Math.max(0,gap-12)));
    }
    for (const o of this.cars) if (o.active && o.path===path) {
      const gap=o.along-along;
      if (gap>0) initial=Math.min(initial,Math.sqrt(Math.max(0,o.speed**2+6*(gap-12))));
      else if (-gap<12+o.speed**2/12) return;
    }
    const fx=Math.sin(p.heading), fz=-Math.cos(p.heading);
    for (const list of [this.others,this.extraOthers]) for (const o of list) {
      const gap=(o.x-p.x)*fx+(o.z-p.z)*fz;
      if (gap>0 && gap<150 && Math.abs((o.x-p.x)*fz-(o.z-p.z)*fx)<6)
        initial=Math.min(initial,Math.sqrt(6*Math.max(0,gap-12)));
    }
    const line=this.signals?.stopDistance(p.x,p.z,fx,fz) ?? Infinity;
    initial=Math.min(initial,Math.sqrt(6*Math.max(0,line-c.solid.half-1)));
    Object.assign(c,{path,along,speed:initial,pace:camera ? speed/limit : .95,y,placedAt:along,
      active:true,exitIndex:trip.exitIndex,side:LANE,held:0,passing:false,waited:0,passAt:-1,stopAt:-1,stopped:0,merging:false});
    Object.assign(c.solid,p);
    c.mesh.visible=false;
    if (!far) this.place(c);
  }
  private readonly pose = { x: 0, z: 0, heading: 0 };
  private readonly next = { x: 0, z: 0, heading: 0 };
  private inView(x: number, y: number, z: number, slack = 0): boolean {
    this.sphere.center.set(x, y + 1, z); this.sphere.radius = 5 + slack;
    return this.frustum.intersectsSphere(this.sphere);
  }
  /** Once a frame: recycle and spawn out of sight, and stand the cars on the ground. `live` false (a multiplayer room) clears the road. */
  update(camera: THREE.Camera, player: Vehicle, live = true): void {
    if (this.flow && !live && this.live) this.reset();
    this.live = live;
    if (!live) { for (const c of this.cars) c.active = c.mesh.visible = false; return; }
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.matrix);
    if (this.flow && this.fleet) {
      this.fleet.eye=camera.position;
      this.flow.advance(this.first ? .2 : this.elapsed,player.x,player.z);
      this.first=false;
      this.elapsed=0;
      let tried=false;
      for (const c of this.cars) {
        if (c.active) {
          const d=Math.hypot(c.solid.x-player.x,c.solid.z-player.z);
          const seen=Math.hypot(c.solid.x-camera.position.x,c.solid.z-camera.position.z)<DRAW+10 &&
            this.inView(c.solid.x,c.y,c.solid.z,DRIFT_MAX);
          const r=this.flow.routes.get(c.path)!;
          if (!seen && (d>650 || d>45 && this.crashes?.settled(c) || !r.exits.length && c.along>r.length-24 && d>60)) {
            this.crashes?.recycle(c);
            c.active=c.mesh.visible=false;
          } else {
            if (seen || d<NEAR) this.place(c);
            else c.mesh.visible=false;
            continue;
          }
        }
        if (!tried) {
          const trip=this.flow.take();
          if (trip) this.spawn(c,trip,player,camera);
          tried=true;
        }
      }
      return;
    }
    for (const c of this.cars) {
      if (c.active) {
        // The car's own place, at its last known ground height, widened by how far it has driven since it was placed.
        const far = Math.hypot(c.solid.x - player.x, c.solid.z - player.z);
        const seen = this.inView(c.solid.x, c.y, c.solid.z, Math.min(DRIFT_MAX, DRIFT * Math.abs(c.along - c.placedAt)));
        // Out of the camera, a car at its road's end (where it waits) or far away goes back to the pool.
        if (!seen && (c.along > c.path.cumulative[c.path.cumulative.length - 1] - 25 || (far > 45 && this.crashes?.settled(c)) || far > 650)) { c.active = c.mesh.visible = false; }
        // A far car out of view is not stood on the ground (no far tile read), so it is hidden: never a still copy left behind.
        else { if (seen || far < NEAR) this.place(c); else c.mesh.visible = false; continue; }
      }
      this.crashes?.recycle(c);
      // One bounded attempt per frame and slot, independent of road network size.
      const n = this.cursor++, path = this.paths[n % this.paths.length], pose = this.pose;
      const along = 20 + ((n * 97) % Math.max(1, path.cumulative[path.cumulative.length - 1] - 60));
      path.at(along, LANE, pose);
      // Spawn 100–600 m away and out of the camera. Distance first: a far try reads no ground, so it touches no far tile.
      const far = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (far > 600 || far <= 100 || this.crowded(pose.x, pose.z) || this.facesPass(path, along) || this.keepOut?.(pose.x, pose.z)) continue;
      const y = this.ground(pose.x, pose.z, this.onDeck(path, along));
      if (y === null || this.inView(pose.x, y, pose.z)) continue;
      c.path = path; c.along = along; c.speed = 0; c.active = true; c.side = LANE; c.held = 0; c.passing = false; c.waited = 0; c.passAt = -1;
      c.y = y; c.placedAt = along;
      c.solid.x = pose.x; c.solid.z = pose.z; c.solid.heading = pose.heading; this.place(c);
    }
  }
  private crowded(x: number, z: number): boolean {
    for (const o of this.cars) if (o.active && Math.hypot(o.solid.x - x, o.solid.z - z) < 35) return true;
    for (let g = 0; g < 2; g++) {
      const list = g === 0 ? this.others : this.extraOthers;
      for (const o of list) if (Math.hypot(o.x - x, o.z - z) < 35) return true;
    }
    return false;
  }
  /**
   * True when no car on the opposite carriageway comes toward c within ONCOMING metres ahead, measured along the road.
   * One that has gone by does not count, nor a stopped one beyond `zone` (it is not in the way of the pass).
   */
  private oncomingClear(c: Car, zone: number): boolean {
    const back = this.partner.get(c.path), length = c.path.cumulative[c.path.cumulative.length - 1];
    for (const o of this.cars) {
      if (!o.active || o.path !== back) continue;
      const gap = length - o.along - c.along;   // o's place on c's path, ahead of c
      if (gap > -5 && gap < ONCOMING && (o.speed > .5 || gap < zone)) return false;
    }
    const fx = Math.sin(c.solid.heading), fz = -Math.cos(c.solid.heading);
    for (let g = 0; g < 2; g++) {
      const list = g === 0 ? this.others : this.extraOthers;
      for (const o of list) {
        const dx = o.x - c.solid.x, dz = o.z - c.solid.z, gap = dx * fx + dz * fz;
        // Near the car's line (round the bend): not a driver on another road off to the side.
        if (Math.cos(o.heading - c.solid.heading) < -.5 && gap > -5 && gap < ONCOMING && Math.abs(bendOffset(dx, dz, c.solid.heading, o.heading + Math.PI)) < 8
          && (Math.abs(o.speed) > .5 || gap < zone)) return false;
      }
    }
    return true;
  }
  /** True when a stopped queue (a barrier or the cars waiting at it) stands in the car's lane within QUEUE metres ahead. */
  private queued(c: Car): boolean {
    const fx = Math.sin(c.solid.heading), fz = -Math.cos(c.solid.heading);
    if (this.signals && this.signals.stopDistance(c.solid.x, c.solid.z, fx, fz) < QUEUE) return true;
    for (let g = 0; g < 2; g++) {
      const list = g === 0 ? this.others : this.extraOthers;
      for (const o of list) {
        if (!o.queue) continue;
        const dx = o.x - c.solid.x, dz = o.z - c.solid.z, gap = dx * fx + dz * fz;
        // The bend offset also rules out one facing across or back: it lands far off the car's lane.
        if (gap > 0 && gap < QUEUE && Math.abs(bendOffset(dx, dz, c.solid.heading, o.heading) - (LANE - c.side)) < CLEAR) return true;
      }
    }
    return false;
  }
  /** True when a spawn at `along` on `path` would come toward a passing car within ONCOMING metres. */
  private facesPass(path: SceneRoad, along: number): boolean {
    const length = path.cumulative[path.cumulative.length - 1];
    for (const p of this.cars) {
      if (!p.active || !p.passing || this.partner.get(p.path) !== path) continue;
      const gap = length - along - p.along;
      if (gap > -5 && gap < ONCOMING) return true;
    }
    return false;
  }
  private onDeck(path: SceneRoad, along: number): boolean {
    const r = this.decks.get(path) ?? NO_DECKS;
    for (let i = 0; i < r.length; i += 2) if (along >= r[i] && along <= r[i + 1]) return true;
    return false;
  }
  /** Land (with bridge approaches) without a reference height; the topmost deck only on the car's own bridge. */
  private ground(x: number, z: number, deck: boolean): number | null {
    const y = this.terrain.heightAt(x, z);
    if (y === null || !deck) return y;
    const top = this.roads.deckHeight(x, z);
    return top === null ? y : Math.max(y, top);
  }
  /** Stand a car on the ground, nose up or down with the slope like a parked car. */
  place(c: Car): void {
    const axle=c.model==='truck' ? 2.915 : c.model==='pickup' ? 1.8 : 1.4;
    const { x, z, heading } = c.solid, fx = Math.sin(heading) * axle, fz = -Math.cos(heading) * axle;
    const deck = this.onDeck(c.path, c.along);
    const y = this.ground(x, z, deck), nose = this.ground(x + fx, z + fz, deck), tail = this.ground(x - fx, z - fz, deck);
    c.mesh.visible = y !== null;
    if (y === null) return;
    c.y = y; c.placedAt = c.along;
    c.mesh.position.set(x, y + .03, z);
    c.mesh.rotation.set(0, Math.PI / 2 - heading, nose === null || tail === null ? 0 : Math.atan2(nose - tail, 2*axle), 'YXZ');
  }
  resolve(body: Parameters<typeof pushOut>[0]): void {
    for (const c of this.cars) if (c.active && c.mesh.visible && !this.crashes?.resolve(body,c)) pushOut(body, c.solids);
  }
  step(dt: number, player: Vehicle): void {
    if (!this.live) return;
    if (this.flow) this.elapsed+=dt;
    const still = Math.abs(player.speed ?? 0) < .5;
    const moveX = Number.isFinite(this.lastX) ? (player.x - this.lastX) / dt : 0, moveZ = Number.isFinite(this.lastZ) ? (player.z - this.lastZ) / dt : 0;
    this.lastX = player.x; this.lastZ = player.z;
    for (const c of this.cars) {
      if (!c.active) continue;
      // A wreck keeps its body but no longer owns a turn.
      if (this.crashes?.move(c,dt)) { c.merging=false; continue; }
      const fx = Math.sin(c.solid.heading), fz = -Math.cos(c.solid.heading);
      let target = this.flow ? this.flow.speed(c.path,c.along)*c.pace : CRUISE, side = LANE;
      const sight=Math.max(32,c.speed*c.speed/6+16);
      // The player ahead: measured across the road from the centre line at the player, so a curve neither hides a
      // player in the lane nor brings in one in the other lane.
      const ahead = (player.x - c.solid.x) * fx + (player.z - c.solid.z) * fz;
      // The player's speed along this car's road (a teleport is not a speed), and how fast the car closes on them.
      const away = Math.max(-40, Math.min(40, moveX * fx + moveZ * fz)), closing = c.speed - away, rolling = away > ROLLING;
      if (ahead > -8 && ahead < sight) {
        const p = this.probe; c.path.at(c.along + Math.max(0, ahead), 0, p);
        const across = (player.x - p.x) * Math.cos(p.heading) + (player.z - p.z) * Math.sin(p.heading);   // right of the centre line
        // A car turning across us can reach the lane before its centre
        // does. Brake for its nose as it swings in at walking speed.
        // Keep circulating priority and the normal parked-car pass.
        const route=this.flow?.routes.get(c.path);
        if (route && !route.loop && !c.passing && ahead>0 && ahead<20 && player.spec &&
            Math.abs(player.speed)>.1 && Math.abs(player.speed)<4 &&
            c.along+ahead < (route.exits[c.exitIndex]?.from ?? Infinity)) {
          const angle=player.heading-p.heading, sin=Math.sin(angle);
          const width=player.spec.halfLength*Math.abs(sin)+player.spec.halfWidth*Math.abs(Math.cos(angle));
          const off=across-c.side, toward=player.speed*sin;
          if (Math.abs(sin)>.4 && Math.abs(off)<width+c.solid.halfWidth+.5+(toward*off<0 ? Math.abs(toward) : 0))
            target=Math.min(target,Math.sqrt(6*Math.max(0,ahead-12)));
        }
        // On an undivided street the pass borrows the opposite lane.
        // On a one-way approach keep the whole car inside the pavement.
        const width=this.flow?.passingWidth(c,ahead) ?? 0;
        const room=width-c.solid.halfWidth;
        const passSide = Math.min(LANE, across - EASE), clear = this.oncomingClear(c, ahead + ZONE);
        const passingLine = width ? Math.max(LANE-room,passSide) : passSide;
        const canPass = width ? across-passingLine>=Math.max(CLEAR,c.solid.halfWidth+(player.spec?.halfWidth ?? 1)+.2) &&
          Math.cos(player.heading-c.solid.heading)>.9 :
          passingLine >= -LANE && c.path.laneShift?.(c.along) === undefined && c.path.laneShift?.(c.along+ZONE) === undefined;
        // Finish the pass only if the car cannot drop back: unable to stop (8 m/s², at the closing speed) 2 m short of the
        // player's tail, clear across or beside, and (unless the player is still) 8 m past within FINISH seconds.
        const unstoppable = ahead < TAIL || closing > .5 && Math.abs(across - c.side) >= APART && ahead - TAIL - 2 < closing * closing / 16;
        const finish = unstoppable && (!rolling || closing > 0 && ahead + 8 < closing * FINISH);
        if (c.passing && !finish && (!canPass || !clear || rolling)) { c.passing = false; c.held = 0; }
        if (c.passing && width && ahead<0) side=Math.min(c.side,passingLine);
        else if (c.passing) side = finish ? Math.max(-EDGE, passingLine) : passingLine;
        // A car that ended a pass beside the player holds its line (never toward them) until it has dropped back.
        else if (ahead < TAIL + 1 && c.side < LANE - .05) side = Math.min(LANE, c.side);
        // In the car's line, or (not passing) in its lane: a car that ended a pass brakes behind the player.
        if (ahead > -4 && (Math.abs(across - c.side) < CLEAR || !c.passing && Math.abs(across - LANE) < CLEAR)) {
          // 3 m/s² to a stop 12 m behind. A car easing out to pass creeps while it is well behind; past the point of no
          // return it creeps on by (stopped there, it would stand in the oncoming lane).
          target = Math.min(target, c.passing && (ahead > 8 || finish) ? CREEP : Math.sqrt(6 * Math.max(0, ahead - 12)));
          if (still && canPass && c.speed < .5 && clear && !this.queued(c)) { if ((c.held += dt) > HOLD) c.passing = true; }
          else if (!c.passing) c.held = 0;
        }
        if (c.passing) target = Math.min(target, PASS_SPEED);
      } else { c.passing = false; c.held = 0; }
      // Keep a gap behind the next car in the same lane.
      for (const o of this.cars) {
        if (!o.active || c===o) continue;
        if (this.flow && o.path!==c.path && o.path!==this.partner.get(c.path)) {
          const dx=o.solid.x-c.solid.x, dz=o.solid.z-c.solid.z;
          const gap=dx*fx+dz*fz, across=dz*fx-dx*fz;
          if (gap>-12 && gap<sight+30 && Math.abs(across)<145) {
            const angle=o.solid.heading-c.solid.heading;
            const sin=Math.sin(angle), cos=Math.cos(angle);
            if (Math.abs(sin)>.38) {
              // Intersection of the two forward rays. Yield before the
              // crossing, including when both cars leave stop signs at once.
              const other=-across/sin, here=gap+other*cos;
              if (here>0 && here<sight && other>-o.solid.half-2 && other<Math.max(15,5*o.speed)) {
                const mine=here/Math.max(2,c.speed), theirs=other/Math.max(2,o.speed);
                const busy=other<o.solid.half+2 || (Math.abs(mine-theirs)<2.8 &&
                  (theirs<mine-.35 || Math.abs(mine-theirs)<=.35 && o.slot<c.slot));
                if (busy && (here>c.solid.half+2 || other<o.solid.half+2 && o.slot<c.slot))
                  target=Math.min(target,Math.sqrt(8*Math.max(0,here-c.solid.half-o.solid.halfWidth-3)));
              }
            } else if (cos>0 && gap>0 && gap<sight && Math.abs(across)<CLEAR) {
              target=Math.min(target,Math.sqrt(8*Math.max(0,gap-c.solid.half-o.solid.half-2)));
            }
          }
        }
        if (this.crashes?.settled(o)) {
          const dx=o.solid.x-c.solid.x, dz=o.solid.z-c.solid.z;
          const gap=dx*fx+dz*fz;
          if (gap>0 && gap<32 && Math.abs(dz*fx-dx*fz)<CLEAR) target=Math.min(target,Math.max(0,(gap-8)*.5));
          continue;
        }
        const gap = o.along - c.along;
        if (o.path===c.path && gap>0 && gap<Math.max(65,sight)) {
          const room=gap-c.solid.half-o.solid.half-3;
          target=Math.min(target,Math.max(0,room*.68),Math.sqrt(Math.max(0,o.speed*o.speed+6*room)));
        }
      }
      for (let g = 0; g < 2; g++) {
        const list = g === 0 ? this.others : this.extraOthers;
        for (const o of list) {
          const dx = o.x - c.solid.x, dz = o.z - c.solid.z, gap = dx * fx + dz * fz, along = Math.cos(o.heading - c.solid.heading);
          // Coming the other way is oncomingClear's business: near ±180° the bend offset would wrap either way.
          if (this.flow && gap>=32 && gap<sight && along>.5 && Math.abs(bendOffset(dx,dz,c.solid.heading,o.heading))<CLEAR)
            target=Math.min(target,Math.sqrt(Math.max(0,6*(gap-12))));
          if (gap <= 0 || gap >= 32 || along < -.5) continue;
          // Within 60° but turning onto the highway from a side road (not yet on the car's bend): the straight test too.
          const across = gap < 20 && Math.abs(dx * Math.cos(c.solid.heading) + dz * Math.sin(c.solid.heading)) < .9 + o.spec.halfLength + .3;
          if (along > .5 ? Math.abs(bendOffset(dx, dz, c.solid.heading, o.heading) - (LANE - c.side)) < CLEAR || along < .95 && across : across)
            target = Math.min(target, Math.max(0, (gap - 12) * .5));
        }
      }
      // Give way while the player waits in a side road's mouth (on that road, off the highway), for at most PATIENCE
      // seconds stopped. A car that cannot stop 10 m short (even braking at 8 m/s²) carries on. Cars never cross lanes.
      let giving: Junction | null = null;
      for (const j of this.junctions.get(c.path) ?? NO_JUNCTIONS) {
        const a = j.along - c.along;
        if (a < 0 || j.along <= c.passAt) continue;
        if (a > 35) break;
        if (a - 10 < c.speed * c.speed / 16 && c.speed > 1 || a < 8) continue;
        const px = player.x - j.x, pz = player.z - j.z, out = px * j.sx + pz * j.sz;
        if (out > 3 && out < 20 && Math.abs(px * j.sz - pz * j.sx) < 5) { target = Math.min(target, Math.sqrt(6 * Math.max(0, a - 10))); giving = j; }   // 3 m/s² to a stop 10 m short
      }
      if (!giving) c.waited = 0;
      else if (c.speed < .5 && (c.waited += dt) > PATIENCE) { c.passAt = giving.along; c.waited = 0; }
      // Leave room for the nose of this car when it waits at the bar.
      const line = signalGap(this.signals, c.solid.x, c.solid.z, c.solid.heading, c.speed);
      if (line < Infinity) target = Math.min(target, Math.sqrt(6 * Math.max(0, line - c.solid.half - .75)));
      // Stop before the path end. It recycles there once out of the camera.
      if (this.flow) {
        target=this.flow.approach(c,target,dt,this.cars,player,this.others,this.extraOthers,line);
        // Ease to the curb over the last few car lengths. Leave the
        // centre clear for a car turning back out of the street.
        const r=this.flow.routes.get(c.path)!;
        if (r.parkingWidth && !r.exits.length && !c.passing && side===LANE) {
          const pull=Math.max(0,Math.min(1,(c.along-r.length+23)/16));
          side+=(parkingSide(r.parkingWidth,c)-LANE)*pull;
        }
      } else target = Math.min(target, Math.max(0, (c.path.cumulative[c.path.cumulative.length - 1] - 15 - c.along) * .5));
      c.speed += Math.max(-8 * dt, Math.min(2 * dt, target - c.speed));
      c.side += Math.max(-SIDE_RATE * dt, Math.min(SIDE_RATE * dt, side - c.side));
      const next = this.next;
      const travel=c.speed*dt;
      if (this.flow && c.merging) this.flow.turn(c,travel,next);
      else c.path.at(c.along+travel,c.side,next);
      // Near the player, do not drive onto land that has not loaded. Far away, read no ground (no far tile kept).
      if (Math.hypot(next.x - player.x, next.z - player.z) < NEAR && this.terrain.heightAt(next.x, next.z) === null) continue;
      if (this.flow && c.merging) this.flow.completeTurn(c,travel);
      c.along += c.speed * dt; c.solid.x = next.x; c.solid.z = next.z; c.solid.heading = next.heading;
    }
  }
}
