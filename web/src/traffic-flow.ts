import type { Road } from './roads';
import type { PlacedRoadSign } from './road-signs';
import type { SceneRoad } from './road-scene-rules';
import type { TrafficCar, TrafficOther } from './ambient-traffic';
import { createTrafficDemand, type TrafficDemand } from './traffic-demand';
import { carriageways, directed } from './cab/approaches';
import { cabLanes } from './cab/lanes';
import { laneAt } from './through-lanes';
import type { TourGraph } from './tour-rules';
import type { Model } from './traffic-fleet';

// RoadSigns supplies this graph on land with signed speed profiles.
export type SignedRoads = {
  graph: TourGraph;
  profiles: readonly (readonly { at: number; kmh: number }[])[];
  entryAt?: ReadonlyMap<number, number>;
};
type Piece = { road: Road; start: number; end: number; dir: 1 | -1 };
type Station = { path: SceneRoad; at: number; x: number; z: number };
type Exit = { waitAt?: number; from: number; path: SceneRoad; across?: SceneRoad; at: number; x: number; z: number; turn: number };
type Player = {x:number;z:number;speed:number;heading:number;spec?:{halfLength:number;halfWidth?:number}};
type Limit = { at: number; speed: number };
type Route = {
  parkingWidth?: number;
  directed?: boolean;
  loop?: boolean;
  crossing?: {at:number; path:SceneRoad; other:number};
  narrow?: boolean;
  lastIn?: SceneRoad;
  junction?: Set<SceneRoad>;
  pieces: Piece[]; limits: Limit[]; stops: number[]; exits: Exit[]; length: number;
  due: number; initial: number; seed: number; mix: number; last: number; near: number; distance: number;
};
export interface TrafficTrip {
  path: SceneRoad; along: number; speed: number; model: Model; paint: number; exitIndex: number;
}
// Keep the nose just inside the end of a local street.
export const parkingGap = (c:TrafficCar) => c.solid.half+.25;
const CELL = 320, STATION = 48, QUEUE_LIMIT = 40;
const YIELD_AT = 12;
const cell = (x: number, z: number) => x + 65536*z;
const length = (p: SceneRoad) => p.cumulative[p.cumulative.length-1];
const pose = () => ({x:0, z:0, heading:0});
const random = (r: Route) => ((r.seed = (Math.imul(1664525, r.seed) + 1013904223) >>> 0) / 4294967296);
const station = (piece: Piece, m: number) => piece.dir > 0 ? m-piece.start : piece.end-m;
function pieceAt(r: Route, m: number) {
  let lo=0, hi=r.pieces.length-1;
  while (lo<hi) {
    const mid=(lo+hi)>>>1;
    if (r.pieces[mid].end<m) lo=mid+1;
    else hi=mid;
  }
  return r.pieces[lo];
}

// A chain can contain reversed pieces, including two-point bridge lines.
// The chain builder keeps every vertex except the common end at each join.
function locate(path: SceneRoad, roads: Set<Road>) {
  const index = new Map(path.points.map((p,i) => [p,i]));
  const pieces: Piece[] = [];
  for (const road of roads) {
    const pts=road.pts;
    const k=pts.findIndex(p=>index.has(p));
    if (k<0) continue;
    const i=index.get(pts[k])!, step=k ? -1 : 1, other=pts[k+step];
    const gap=(j:number)=>path.points[j] ? Math.hypot(path.points[j][0]-other[0],path.points[j][1]-other[1]) : Infinity;
    const dir=step*(gap(i-1)<gap(i+1) ? -1 : 1) as 1|-1;
    const a=i-dir*k, b=a+dir*(pts.length-1);
    pieces.push({road, start:path.cumulative[Math.min(a,b)], end:path.cumulative[Math.max(a,b)], dir});
  }
  return pieces.sort((a,b)=>a.start-b.start);
}

// A signed street can continue through a junction without a turn.
// Recheck the gap after a queue or red light delays the start.
function crossingLimit(c:TrafficCar, player:Player, straight:number) {
  const {x,z,heading,half,halfWidth}=c.solid;
  const angle=player.heading-heading, sin=Math.sin(angle), skew=Math.abs(sin);
  if (skew<.38) return Infinity;
  const dx=player.x-x, dz=player.z-z, fx=Math.sin(heading), fz=-Math.cos(heading);
  const cos=Math.cos(angle), other=(dx*fz-dz*fx)/sin, here=dx*fx+dz*fz+other*cos;
  // Only the crossing just past the sign. A turn has its own gap check.
  if (here<=0 || here>straight || c.along+here>c.stopAt+25) return Infinity;

  // Project both widths onto the crossing paths. Once committed, clear
  // the lane instead of stopping across it.
  const width=player.spec?.halfWidth ?? 1;
  const margin=half+(width+halfWidth*Math.abs(cos))/skew;
  const room=here-margin;
  if (room<=0 || c.speed>.5 && room<c.speed*c.speed/16) return Infinity;
  const reach=(player.spec?.halfLength ?? 3)+(halfWidth+width*Math.abs(cos))/skew;
  // At 2 m/s², travel = speed*t + t². Allow one extra second to clear.
  const time=Math.sqrt(here+margin+c.speed*c.speed/4)-c.speed/2+1;
  if (Math.abs(other)>reach && (other*player.speed<=0 || Math.abs(other)-reach>Math.abs(player.speed)*time))
    return Infinity;
  if (c.along+half<=c.stopAt+.6) return 0;
  return Math.sqrt(6*Math.max(0,room-2));
}

export class TrafficFlow {
  readonly demand: ReturnType<typeof createTrafficDemand>;
  readonly routes = new Map<SceneRoad, Route>();
  private readonly cells = new Map<number, Station[]>();
  private readonly nearby = new Set<SceneRoad>();
  private readonly probe = pose();
  private elapsed = 0;
  private movedX = Infinity;
  private movedZ = Infinity;
  private readonly waiting: TrafficTrip[] = [];
  constructor(area: string, roads: readonly Road[], private readonly hour: () => number) {
    this.demand = createTrafficDemand(area, roads);
  }
  // Keep the census on the original line, even when only the last
  // stretch after a fork is one-way. Uncounted ramps carry turning
  // traffic without generating another stream of arrivals.
  private readonly source=new Map<Road,{road:Road;offset:number}>();
  openRoads(roads:readonly Road[]) {
    const open:Road[]=[], links:Road[]=[];
    for (const road of roads) {
      if (road.halfWidth<2.3) continue;
      const counted=this.demand.breaks(road).length;
      const parts=carriageways(road);
      let offset=0;
      for (const part of parts) {
        const lane=directed(part);
        if (!counted && (lane===road || !lane.startDirection)) continue;
        if (lane!==road) this.source.set(lane,{road,offset});
        // Route order seeds the arrival streams. Append newly separated
        // links after the existing roads, including counted ones.
        const split=lane.startDirection && !road.startDirection && this.demand.at(road,0,-1,12).daily;
        (counted && !offset && !split ? open : links).push(lane);
        if (part!==parts[parts.length-1]) for (let i=1;i<part.pts.length;i++) {
          const [x,z]=part.pts[i-1];
          offset+=Math.hypot(x-part.pts[i][0],z-part.pts[i][1]);
        }
      }
    }
    return open.concat(links);
  }
  count(road:Road,m:number,dir:1|-1) {
    // The original two-way count must not reopen a reverse ramp.
    const ref=road.startDirection && road.startDirection!==dir ? undefined : this.source.get(road);
    return this.demand.at(ref?.road ?? road,m+(ref?.offset ?? 0),dir,this.hour());
  }
  add(path: SceneRoad, roads: Set<Road>) {
    const pieces=locate(path,roads), end=length(path);
    const seed=(Math.imul(pieces[0].road.id+173,2654435761) + this.routes.size*227)>>>0;
    const route: Route = { pieces, length:end, initial:seed, seed, due:0, mix:0, last:NaN, near:0, distance:Infinity,
      limits:[], stops:[], exits:[] };
    route.due=random(route);
    route.mix=random(route);
    const first=path.points[0],last=path.points[path.points.length-1];
    route.directed=pieces.length===1 && this.source.has(pieces[0].road) && pieces[0].road.startDirection===pieces[0].dir;
    route.loop=route.directed && first[0]===last[0] && first[1]===last[1];
    this.routes.set(path,route);
    const guides=pieces.map(p=>cabLanes(p.road).throughLanes);
    const original=path.laneShift;
    path.laneShift=m=>{
      const p=pieceAt(route,m), lanes=guides[pieces.indexOf(p)];
      if (lanes && lanes!==p.road.throughLanes) {
        const side=laneAt(lanes,station(p,m),p.dir<0);
        if (side!==undefined) return side-1.65;
      }
      const shift=original?.(m);
      if (shift!==undefined) return shift;
      if (p.road.startDirection) return -1.65;
      if (p.road.halfWidth < 3) return Math.max(1.18,p.road.halfWidth-1.12)-1.65;
    };
    for (let m=0;; m=Math.min(m+STATION,end)) {
      path.at(m,0,this.probe);
      const { x,z }=this.probe;
      const key=cell(Math.floor(x/CELL),Math.floor(z/CELL));
      if (!this.cells.has(key)) this.cells.set(key,[]);
      this.cells.get(key)!.push({ path,at:m,x,z });
      if (m===end) break;
    }
  }
  private visit(x:number,z:number,reach:number,fn:(s:Station,d:number)=>void) {
    for (let i=Math.floor((x-reach)/CELL);i<=Math.floor((x+reach)/CELL);i++)
      for (let j=Math.floor((z-reach)/CELL);j<=Math.floor((z+reach)/CELL);j++) {
        const bucket=this.cells.get(cell(i,j));
        if (bucket) for (const s of bucket) {
          const d=(s.x-x)**2+(s.z-z)**2;
          if (d<=reach*reach) fn(s,d);
        }
      }
  }
  finish(signs: readonly PlacedRoadSign[], partners: ReadonlyMap<SceneRoad,SceneRoad>, network?: SignedRoads) {
    const p=pose(), q=pose();
    const incoming=new Map<string,Set<SceneRoad>>();
    for (const [path,r] of this.routes) {
      if (r.loop) {
        // The circle has several departures along one continuous lane.
        // Keep one path so following distance also applies across entries.
        for (const [to,dest] of this.routes) {
          if (!dest.directed || dest.loop) continue;
          to.at(0,1.65,q);
          const from=path.alongAt(q.x,q.z) || r.length;
          path.at(from,1.65,p);
          if (Math.hypot(p.x-q.x,p.z-q.z)>3) continue;
          const turn=Math.atan2(Math.sin(q.heading-p.heading),Math.cos(q.heading-p.heading));
          r.exits.push({from,path:to,at:0,x:q.x,z:q.z,turn});
        }
        r.exits.sort((a,b)=>a.from-b.from);
      }
      path.at(r.length,1.65,p);
      const seen=new Set<SceneRoad>();
      this.visit(p.x,p.z,40,({path:to})=>{
        if (r.loop || to===path || seen.has(to)) return;
        seen.add(to);
        const dest=this.routes.get(to)!;
        let at=to.alongAt(p.x,p.z);
        if (!dest.directed && !this.at(to,at).daily) return;
        // Leave room to land before the next yield point.
        if (!dest.loop && dest.length-at<(dest.directed ? 9+YIELD_AT : 30)) return;
        // A turn that ends on the circle's seam continues at station zero.
        if (dest.loop && Math.abs(dest.length-at-9)<1) at=dest.length-9;
        to.at(at,1.65,q);
        const turn=Math.atan2(Math.sin(q.heading-p.heading),Math.cos(q.heading-p.heading));
        if (Math.abs(turn)>2.1 || Math.hypot(p.x-q.x,p.z-q.z)>7) return;
        r.exits.push({from:r.length,path:to, across:turn<0 ? partners.get(to) : undefined, at, x:q.x, z:q.z, turn});
      });
      if (!r.loop && r.exits.length) {
        const key=path.points[path.points.length-1].join(',');
        if (!incoming.has(key)) incoming.set(key,new Set());
        incoming.get(key)!.add(path);
      }
      if (!r.loop) r.exits.sort((a,b)=>Math.abs(a.turn)-Math.abs(b.turn));
      for (const s of signs) {
        const { kind, bearing, text }=s.entry;
        if (!['speed','stop','yield'].includes(kind) || !r.pieces.some(a=>a.road.id===s.roadId)) continue;
        const at=path.alongAt(s.cx,s.cz);
        path.at(at,0,q);
        if (Math.cos(q.heading-bearing*Math.PI/180)<.6) continue;
        if (kind!=='speed') r.stops.push(at);
        else if (Number(text)>0) r.limits.push({at,speed:Number(text)/3.6});
      }
      if (network) for (const edge of network.graph.edges) {
        if (edge.wrongWay || !r.pieces.some(a=>a.road.id===edge.roadId)) continue;
        const at=path.alongAt(...edge.pts[0]);
        const end=path.alongAt(...edge.pts[edge.pts.length-1]);
        if (end<=at || Math.abs(end-at-edge.length)>10) continue;
        // Only pull up to the curb at a real local dead end. A cut
        // highway or an unconnected turn still needs its stopping margin.
        if (!r.exits.length && !r.directed && edge.kind===2 && !edge.bridge && !edge.parallelLane &&
            !edge.throughLane && !edge.turnLane && edge.length>=25 && r.length-end<.5 &&
            network.graph.nodes[edge.to].outEdges.length===1) r.parkingWidth=edge.halfWidth;
        const entry=network.entryAt?.get(edge.id) ?? 0;
        for (const step of network.profiles[edge.id]) {
          r.limits.push({at:at+Math.max(entry,step.at),speed:step.kmh/3.6});
        }
      }
      r.stops.sort((a,b)=>a-b);
      r.limits.sort((a,b)=>a.at-b.at);
    }
    this.fitForks(partners);
    this.connectBranches();
    // A blocked last departure can carry on past the seam. Use the
    // same curve and landing checks as for any other connection.
    for (const [path,r] of this.routes) if (r.loop) {
      path.at(0,1.65,p);
      r.exits.push({from:r.length,path,at:0,x:p.x,z:p.z,turn:0});
    }
    // Distinct approaches that all end here must take turns. A
    // through lane that continues past the node keeps its priority.
    for (const group of incoming.values()) if (group.size>1)
      for (const path of group) {
        const r=this.routes.get(path)!;
        r.junction=group;
        if (!r.directed) continue;
        path.at(r.length-17,1.65,p);
        for (const side of group) if (side!==path) {
          side.at(length(side)-17,1.65,q);
          if (this.routes.get(side)!.directed && Math.hypot(p.x-q.x,p.z-q.z)<5) r.narrow=true;
        }
      }
    // At an oblique merge the waiting truck must fit outside the first
    // through lane. Measure the fitted paths once, including bends.
    for (const [path,r] of this.routes) if (!r.loop && !r.junction) for (const e of r.exits) {
      if (e.from!==r.length || e.at<=9 || Math.abs(e.turn)>=.55 || this.routes.get(e.path)!.loop) continue;
      const lane=e.across ?? e.path;
      for (let d=18;d<=Math.min(e.from-9,45);d++) {
        path.at(e.from-d,1.65,p);
        lane.at(lane.alongAt(p.x,p.z),1.65,q);
        const angle=p.heading-q.heading;
        // Two truck half-widths, the turning truck's front half
        // along this axis, and space for the last braking step.
        const width=1.16*(1+Math.abs(Math.cos(angle)))+4*Math.abs(Math.sin(angle));
        const offset=(p.x-q.x)*Math.cos(q.heading)+(p.z-q.z)*Math.sin(q.heading);
        if (offset>width+1.5) { e.waitAt=d; break; }
      }
    }
  }
  private fitForks(partners:ReadonlyMap<SceneRoad,SceneRoad>) {
    const p=pose(), q=pose();
    // A shallow fork needs the full lane separation until its two
    // lines are far enough apart for opposing trucks.
    for (const [path,r] of this.routes) {
      if (!r.directed || !r.exits.length) continue;
      for (const e of r.exits) {
        const back=partners.get(e.path);
        if (!back || e.at>3) continue;
        for (const branch of this.routes.get(back)!.exits) {
          const out=branch.path;
          if (!this.routes.get(out)!.directed || out===path) continue;
          path.at(r.length-12,1.65,p);
          out.at(12,1.65,q);
          if (Math.hypot(p.x-q.x,p.z-q.z)>3 || Math.cos(p.heading-q.heading)>-.95) continue;
          path.laneShift=m=>-1.65*Math.min(1,Math.max(0,(r.length-m-22)/20));
          out.laneShift=m=>-1.65*Math.min(1,Math.max(0,(m-22)/20));
        }
      }
    }
  }
  private connectBranches() {
    const p=pose(), q=pose();
    // A road can cross an exit from the circle before joining an
    // entrance. Wait outside the crossing until there is room beyond it.
    for (const ring of this.routes.values()) if (ring.loop) for (const {path:out} of ring.exits) {
      for (const [path,r] of this.routes) {
        if (path===out || !r.directed || !r.exits.length || r.loop) continue;
        // A slip road may leave the outbound lane before its end.
        path.at(0,1.65,p);
        const from=out.alongAt(p.x,p.z);
        out.at(from,1.65,q);
        const turn=Math.atan2(Math.sin(p.heading-q.heading),Math.cos(p.heading-q.heading));
        if (from>30 && length(out)-from>30 && Math.hypot(p.x-q.x,p.z-q.z)<3 && Math.abs(turn)<.55)
          this.routes.get(out)!.exits.push({from,path,at:0,x:p.x,z:p.z,turn});
        for (const [x,z] of path.points) {
          const other=out.alongAt(x,z);
          if (other<20 || other>length(out)-20) continue;
          out.at(other,1.65,q);
          if (Math.hypot(x-q.x,z-q.z)>1.5) continue;
          const at=path.alongAt(q.x,q.z);
          path.at(at,1.65,p);
          if (at>20 && at<r.length-20 && Math.abs(Math.sin(p.heading-q.heading))>.45)
            r.crossing={at,path:out,other};
        }
      }
    }
  }
  at(path:SceneRoad,m:number):TrafficDemand {
    const p=pieceAt(this.routes.get(path)!,m);
    return this.count(p.road,station(p,m),p.dir);
  }
  // A signed one-way centre is not a painted divider. Only pass on
  // plain pavement with room to get back before the next connector.
  passingWidth(c:TrafficCar,ahead:number) {
    const r=this.routes.get(c.path)!;
    const end=r.exits[c.exitIndex]?.from ?? r.length;
    const margin=r.junction && end===r.length ? 26 : 18;
    if (!r.directed || r.loop || c.merging && !c.passing || end-c.along<ahead+margin)
      return 0;
    const road=r.pieces[0].road;
    if (road.throughLanes || road.turnLanes || r.crossing && Math.abs(c.along+ahead-r.crossing.at)<15)
      return 0;
    return road.halfWidth;
  }
  speed(path:SceneRoad,m:number) {
    const r=this.routes.get(path)!, road=pieceAt(r,m).road;
    let speed=road.washboard ? 7 : road.kind===3 ? 10 : road.kind===2 || road.name==='Reeves Street' ? 13.89 : 19.44;
    for (const l of r.limits) {
      if (l.at<=m) speed=l.speed;
      else { speed=Math.min(speed,Math.sqrt(l.speed*l.speed+5*(l.at-m))); break; }
    }
    return Math.min(speed,road.kind===3 ? 10 : 27.78);
  }
  reset() {
    this.nearby.clear();
    this.waiting.length=0;
    this.movedX=Infinity;
    this.elapsed=0;
    for (const r of this.routes.values()) {
      r.lastIn=undefined;
      r.last=NaN;
      r.distance=Infinity;
      r.seed=r.initial;
      r.due=random(r);
      r.mix=random(r);
    }
  }
  match(x:number,z:number,heading:number,road?:string) {
    let best: { path:SceneRoad; along:number } | undefined;
    let reach=9;
    const seen=new Set<SceneRoad>();
    this.visit(x,z,40,({path})=>{
      if (seen.has(path)) return;
      seen.add(path);
      const along=path.alongAt(x,z);
      if (road && pieceAt(this.routes.get(path)!,along).road.name!==road) return;
      path.at(along,1.65,this.probe);
      const d=Math.hypot(this.probe.x-x,this.probe.z-z);
      if (d>=reach || Math.cos(this.probe.heading-heading)<.7 || !this.at(path,along).daily) return;
      best={path,along};
      reach=d;
    });
    return best;
  }
  relative(c:TrafficCar,player:{x:number;z:number;heading:number}) {
    const r=this.routes.get(c.path)!, at=c.path.alongAt(player.x,player.z);
    c.path.at(at,1.65,this.probe);
    const road=pieceAt(r,c.along).road.name;
    if (Math.hypot(this.probe.x-player.x,this.probe.z-player.z)>12) return {road};
    const same=Math.cos(this.probe.heading-player.heading)>0;
    return {road,same,offset:c.along-at};
  }
  // A seam can have hundreds of metres of unbaked land between gates.
  // Transfer the gap along the same named road when no world point fits.
  arrival(item:{road:string;same:boolean;offset:number},player:{x:number;z:number;heading:number}) {
    if (!item.road || typeof item.same!=='boolean' || !Number.isFinite(item.offset)) return;
    const base=this.match(player.x,player.z,player.heading+(item.same ? 0 : Math.PI),item.road);
    if (!base) return;
    const {path}=base, along=base.along+item.offset;
    if (along<10 || along>length(path)-15 || !this.at(path,along).daily ||
        pieceAt(this.routes.get(path)!,along).road.name!==item.road) return;
    return {path,along};
  }
  private focus(x:number,z:number) {
    for (const path of this.nearby) this.routes.get(path)!.distance=Infinity;
    this.nearby.clear();
    this.visit(x,z,460,(s,d)=>{
      const r=this.routes.get(s.path)!;
      if (d>=r.distance) return;
      r.distance=d;
      r.near=s.at;
      this.nearby.add(s.path);
    });
    this.movedX=x;
    this.movedZ=z;
  }
  // Integrate expected arrivals in simulation time, once per direction.
  // A moving observer sweeps out more road against the flow. Above cruise
  // speed it catches up with the same-way stream from its downstream end.
  advance(dt:number,x:number,z:number) {
    this.elapsed+=dt;
    if (this.elapsed<.2) return;
    const time=this.elapsed;
    this.elapsed=0;
    const moved=Math.hypot(x-this.movedX,z-this.movedZ)>8;
    if (moved) this.focus(x,z);
    const pending=this.waiting.length;
    for (const path of this.nearby) {
      const r=this.routes.get(path)!;
      path.at(r.near,0,this.probe);
      const a=Math.max(0,Math.min(r.length,r.near+(x-this.probe.x)*Math.sin(this.probe.heading)-(z-this.probe.z)*Math.cos(this.probe.heading)));
      const delta=Number.isFinite(r.last) && Math.abs(a-r.last)<30 ? a-r.last : 0;
      const fresh=!Number.isFinite(r.last);
      r.last=a;
      const demand=this.at(path,a), rate=demand.vehiclesPerHour/3600;
      if (!rate) continue;
      const v=this.speed(path,a)*.95;
      const relative=time-delta/v;
      const upstream=relative>=0;
      const extent=Math.sqrt(Math.max(0,495**2-r.distance));
      const start=Math.max(10,a-extent), end=Math.min(a+extent,r.length-Math.max(30,r.exits[0]?.waitAt ?? 0,r.exits[1]?.waitAt ?? 0));
      if (end<=start) continue;
      // Seed the length already inside the window on arrival. The camera
      // gate still applies. Preserve fractional demand on quiet roads.
      r.due-=rate*(Math.abs(relative)+(fresh ? (end-start)/v : 0));
      while (r.due<=0 && this.waiting.length-pending<QUEUE_LIMIT) {
        const along=fresh ? Math.min(end,start-r.due*v/rate) : upstream ? start : end;
        const next=this.at(path,along);
        if (next.daily) {
          r.mix=(r.mix+.61803398875)%1;
          const model=r.mix<demand.truckShare ? 'truck' : r.mix<demand.truckShare+demand.workShare ? 'pickup' : 'car';
          const exitIndex=r.exits.length>1 && r.exits[1].from===r.length && r.seed%4===0 ? 1 : 0;
          this.waiting.push({path,along,exitIndex,speed:this.speed(path,along)*(.89+.1*random(r)),model,paint:Math.floor(random(r)*6)});
        }
        r.due+=.48+1.04*random(r);
      }
      if (r.due<0) r.due=0;
    }
    // When the pool fills, distant streets can crowd out both directions
    // on the road in view. Give streets within one station interval
    // first choice. Keep arrival order within each group so quieter
    // side streets still get a turn when there is room.
    if (this.waiting.length && (moved || this.waiting.length>pending)) {
      const rank=(trip:TrafficTrip)=>{
        const r=this.routes.get(trip.path)!;
        if (r.distance===Infinity) return 3;
        if (r.distance<=STATION**2) return 0;
        // A visible junction may be the only way into the oncoming
        // lane. Give its feeders the next free slots before back streets.
        const exit=r.exits[trip.exitIndex];
        if (exit) {
          const to=this.routes.get(exit.path)!;
          if (to.distance<=STATION**2 && exit.at<to.last && to.last-exit.at<500) return 1;
        }
        return 2;
      };
      this.waiting.sort((a,b)=>rank(a)-rank(b));
      while (this.waiting.length && !this.nearby.has(this.waiting[this.waiting.length-1].path)) this.waiting.pop();
      if (this.waiting.length>QUEUE_LIMIT) this.waiting.length=QUEUE_LIMIT;
    }
  }
  take() { return this.waiting.shift(); }
  // Cars turning in upstream of the observer already contribute to the
  // measured flow on that street. Hold back one scheduled arrival.
  private join(path:SceneRoad, at:number) {
    const r=this.routes.get(path)!;
    if (this.nearby.has(path) && at<r.last && r.last-at<500) r.due+=1;
  }
  entrySpeed(trip:TrafficTrip) {
    const r=this.routes.get(trip.path)!;
    const stop=r.stops.find(s=>s>=trip.along) ?? Infinity;
    const margin=r.exits[trip.exitIndex]?.waitAt ?? 16;
    const room=Math.min(stop-trip.along-5,r.length-trip.along-margin);
    return Math.min(trip.speed,Math.sqrt(6*Math.max(0,room)));
  }
  private inLane(path:SceneRoad,o:Player,start:number,end:number) {
    const at=path.alongAt(o.x,o.z);
    if (at<start || at>end) return false;
    path.at(at,1.65,this.probe);
    return Math.hypot(o.x-this.probe.x,o.z-this.probe.z)<2.4;
  }
  // A rear corner can still occupy the circle when the driver's
  // centre is already on the exit. Project the whole body onto the
  // circulating lane before deciding whether it is safe to go past.
  private circleLimit(c:TrafficCar,r:Route,o:Player) {
    if (Math.abs(o.speed)>.5 || Math.hypot(o.x-c.solid.x,o.z-c.solid.z)>50) return Infinity;
    const at=c.path.alongAt(o.x,o.z);
    const gap=(at-c.along+r.length)%r.length;
    if (gap>50) return Infinity;
    c.path.at(at,1.65,this.probe);
    const angle=o.heading-this.probe.heading, half=o.spec?.halfLength ?? 3;
    const width=(o.spec?.halfWidth ?? 1)*Math.abs(Math.cos(angle))+half*Math.abs(Math.sin(angle));
    if (Math.hypot(o.x-this.probe.x,o.z-this.probe.z)>width+c.solid.halfWidth+.4) return Infinity;
    return Math.sqrt(6*Math.max(0,gap-c.solid.half-half-3));
  }
  approach(c:TrafficCar,target:number,dt:number,cars:readonly TrafficCar[],player:Player,
           others:readonly TrafficOther[],extra:readonly TrafficOther[],line:number) {
    const r=this.routes.get(c.path)!;
    let exit=r.exits[c.exitIndex];
    if (r.loop) {
      target=Math.min(target,this.circleLimit(c,r,player));
      for (const o of others) target=Math.min(target,this.circleLimit(c,r,o));
      for (const o of extra) target=Math.min(target,this.circleLimit(c,r,o));
      // A leader just beyond station zero is still ahead of this car.
      if (r.length-c.along<30) for (const o of cars) {
        if (!o.active || o.path!==c.path || o.along>=c.along) continue;
        const room=r.length-c.along+o.along-c.solid.half-o.solid.half-3;
        target=Math.min(target,Math.max(0,room*.68),Math.sqrt(Math.max(0,o.speed*o.speed+6*room)));
      }
    }
    // Pick a clear exit before committing. A driver stopped just
    // beyond the curve can close it before a queue even forms.
    if (exit && !c.merging && exit.from-c.along<35) {
      if (r.loop && exit.path!==c.path) {
        const parked=(o:Player)=>Math.abs(o.speed)<.2 && Math.hypot(o.x-exit.x,o.z-exit.z)<30 &&
          this.inLane(exit.path,o,0,25);
        if (parked(player) || others.some(parked) || extra.some(parked) ||
            cars.some(o=>o.active && o.path===exit.path && o.along<24 && o.speed<.2))
          exit=r.exits[++c.exitIndex];
      } else if (exit.from<r.length && Math.abs(player.speed)<.2 &&
                 this.inLane(c.path,player,exit.from-20,exit.from+3)) {
        // There is no room to pass and then take the fork.
        c.exitIndex=0;
        exit=r.exits[0];
      }
    }
    // Direct arrivals already leave a parked dead end alone. A car
    // entering from a side street can take the open arm of the same
    // junction instead. Choose before committing, then yield as usual.
    if (exit && !c.merging && !r.loop && r.exits.length>1 && exit.from===r.length && r.length-c.along<35) {
      const full=(e:Exit)=>{
        const dest=this.routes.get(e.path)!;
        return dest.parkingWidth && !dest.exits.length &&
          cars.some(o=>o.active && o.path===e.path && dest.length-o.along<parkingGap(o)+.5 && o.speed<.2);
      };
      if (full(exit)) {
        const next=r.exits.findIndex(e=>e.from===exit.from && !full(e));
        if (next>=0) {
          c.exitIndex=next;
          exit=r.exits[next];
        }
      }
    }
    const end=exit?.from ?? r.length, left=end-c.along;
    const junction=end===r.length ? r.junction : undefined;
    if (c.merging && left<=9) {
      // The player can close the landing too late to stop before the
      // curve. Keep braking on the connector until the lane is clear.
      exit.path.at(exit.at+9,1.65,this.to);
      // A close follower can enter the same area behind our tail.
      const ahead=(player.x-c.solid.x)*Math.sin(c.solid.heading)-(player.z-c.solid.z)*Math.cos(c.solid.heading);
      if (ahead>-c.solid.half && this.onLanding(c,player.x,player.z,player.heading,player.spec?.halfLength ?? 3)) return 0;
      return Math.min(target,6);
    }
    const sign=r.stops.find(m=>m>c.stopAt && m>c.along-1);
    // Leave room for a truck to swing past another at a shared junction.
    // At a shallow angle decide where the truck can still wait.
    const shallow=exit && exit.at>9 && Math.abs(exit.turn)<.55;
    const yieldAt=junction ? (r.narrow ? 22 : 17) : exit?.waitAt ?? YIELD_AT;
    if (r.crossing) {
      const {at,path,other}=r.crossing;
      const room=at-c.along-c.solid.half-7;
      if (room>=-.1 && room<100 && room+.1>=c.speed*c.speed/16) {
        const seconds=Math.sqrt(at-c.along+10+c.speed*c.speed/4)-c.speed/2+1;
        path.at(other,1.65,this.probe);
        const crosses=(o:Player)=>{
          const dx=this.probe.x-o.x, dz=this.probe.z-o.z;
          const h=Math.sin(o.heading), k=-Math.cos(o.heading);
          const gap=dx*h+dz*k;
          return Math.hypot(dx,dz)<9 || gap>0 && gap<10+o.speed*seconds &&
            Math.abs(dx*k-dz*h)<4+.18*gap && Math.cos(this.probe.heading-o.heading)>.8;
        };
        if (crosses(player) || others.some(crosses) || extra.some(crosses))
          target=Math.min(target,Math.sqrt(6*Math.max(0,room)));
        for (const o of cars) {
          if (!o.active || o===c) continue;
          const gap=other-o.along;
          if (o.path===path && gap>-10 && gap<10+o.speed*seconds+seconds**2 ||
              o.path===c.path && o.along>c.along && o.along<at+22) {
            target=Math.min(target,Math.sqrt(6*Math.max(0,room)));
            break;
          }
        }
      }
    }
    const stop=exit && (sign!==undefined || Math.abs(exit.turn)>.55)
      ? Math.min(sign ?? Infinity,end-(junction ? 15 : 9)) : sign;
    if (stop!==undefined && stop-c.along<120 && stop>c.stopAt) {
      const gap=stop-c.along-c.solid.half;
      if (gap<.6 && c.speed<.5) c.stopped+=dt;
      if (c.stopped>.85) { c.stopAt=stop; c.stopped=0; }
      else target=Math.min(target,Math.sqrt(6*Math.max(0,gap)));
    }
    if (c.stopAt>=0 && c.along<c.stopAt+25 && r.stops.includes(c.stopAt))
      target=Math.min(target,crossingLimit(c,player,left-9));
    if (!exit) {
      const margin=r.parkingWidth ? parkingGap(c) : 15;
      return Math.min(target,Math.max(0,(left-margin)*.5));
    }
    if (left>110) return target;
    // At a shallow merge into a through lane, the nose of a waiting
    // truck can already be in that lane twelve metres from the join.
    const hold=shallow ? Math.max(18,yieldAt) : yieldAt;
    target=Math.min(target,Math.sqrt(36+6*Math.max(0,left-hold)));
    // Release the turn only while we can stop at the waiting
    // point (allow 10 cm for the last step). Farther in, another
    // truck could catch our nose as it turns across this approach.
    const canRelease=left-c.speed*c.speed/16>=yieldAt-.1;
    // A red bar can be closer to the node than the yield point.
    // Wait outside and leave the junction free for the green phase.
    if (junction && line<=left && left>9) {
      if (canRelease) c.merging=false;
      return Math.min(target,Math.sqrt(6*Math.max(0,left-hold)));
    }
    // Yield to traffic reaching the merge during the next few seconds.
    // A vehicle already inside the turn finishes to clear the junction.
    if (left<Math.max(40,(exit.waitAt ?? 0)+22)) {
      // The connector lands nine metres beyond the node. Reserve its
      // full length and enough space to stop behind a waiting vehicle.
      exit.path.at(exit.at+9,1.65,this.to);
      const conflict=(x:number,z:number,h:number,v:number,half:number)=>{
        const dx=exit.x-x,dz=exit.z-z,d=Math.hypot(dx,dz);
        if (d<10 || this.onLanding(c,x,z,h,half)) return true;
        return d<14+Math.abs(v)*5 && (dx*Math.sin(h)-dz*Math.cos(h))*Math.sign(v)>.82*d;
      };
      // A follower behind the tail cannot block the landing ahead.
      const ahead=(player.x-c.solid.x)*Math.sin(c.solid.heading)-(player.z-c.solid.z)*Math.cos(c.solid.heading);
      const following=r.directed && ahead < -c.solid.half && Math.cos(player.heading-c.solid.heading)>.9 &&
        Math.abs((player.x-c.solid.x)*Math.cos(c.solid.heading)+(player.z-c.solid.z)*Math.sin(c.solid.heading))<2.4;
      let blocked=!following && conflict(player.x,player.z,player.heading,player.speed,player.spec?.halfLength ?? 3);
      for (const o of others) if (conflict(o.x,o.z,o.heading,o.speed,o.spec.halfLength)) blocked=true;
      for (const o of extra) if (conflict(o.x,o.z,o.heading,o.speed,o.spec.halfLength)) blocked=true;
      // Accept the gap at the yield point. Reconsidering an approaching
      // queue halfway to the curve can leave the nose across its lane,
      // with both drivers waiting. Keep checking the landing and the
      // player until the curve starts. Crossing brakes still apply.
      for (const o of cars) {
        if (!o.active || o===c) continue;
        if (o.path===c.path) {
          if (junction && o.along>c.along || exit.path===c.path && o.along<24) { blocked=true; break; }
          continue;
        }
        if (c.merging && (o.path!==exit.path || o.along<exit.at)) continue;
        // When both roads end at the same node, both drivers must
        // claim a connector. The first one ready at the yield point
        // goes. The other can brake there until the connector clears.
        const shared=junction?.has(o.path);
        if (o.merging) {
          const other=this.routes.get(o.path)!;
          const incoming=other.exits[o.exitIndex];
          if (shared && incoming.from===other.length) { blocked=true; break; }
          // A vehicle turning onto the same lane just upstream can
          // reach a slip road before the next driver finishes merging.
          if (incoming.path===exit.path && incoming.at<=exit.at && exit.at-incoming.at<55) {
            blocked=true;
            break;
          }
        }
        // Only one driver can claim the narrow fork. Alternate when
        // both lanes are waiting instead of favouring the lower slot.
        if (shared && r.narrow && this.routes.get(o.path)!.narrow) {
          if (r.lastIn===c.path && length(o.path)-o.along<=yieldAt+.1 && left>=yieldAt-.1 && !c.merging) {
            blocked=true;
            break;
          }
          continue;
        }
        // From rest it takes 3 s to reach 6 m/s over the first 9 m.
        // Clear the connector 9 m past the join, plus half a second
        // for the tail. The other driver can accelerate at 2 m/s².
        const seconds=exit.waitAt ? 3.5+exit.waitAt/6 : 5;
        const gap=o.path===exit.path ? exit.at-o.along :
          o.path===exit.across ? length(o.path)-exit.at-o.along : Infinity;
        if (!shared && gap>0 && gap<seconds*(o.speed+seconds) ||
            conflict(o.solid.x,o.solid.z,o.solid.heading,o.speed,o.solid.half)) {
          blocked=true;
          break;
        }
      }
      if (canRelease && (blocked || target===0)) c.merging=false;
      if (blocked) {
        // A vehicle cutting in just before the exit can clip the
        // nose of a long truck. Keep the whole body clear.
        const room=left-hold-(r.loop ? c.solid.half : 0);
        target=Math.min(target,Math.sqrt(6*Math.max(0,room)));
      }
      else if (left<=yieldAt && target>0 && (stop===undefined || stop<=c.stopAt)) c.merging=true;
    }
    return target;
  }
  private onLanding(c:TrafficCar,x:number,z:number,h:number,half:number) {
    const lx=x-this.to.x, lz=z-this.to.z;
    const across=lx*Math.cos(this.to.heading)+lz*Math.sin(this.to.heading);
    const width=c.solid.halfWidth+1.3+half*Math.abs(Math.sin(h-this.to.heading));
    return Math.abs(across)<width && Math.hypot(lx,lz)<c.solid.half+half+6;
  }
  private readonly from=pose();
  private readonly to=pose();
  turn(c:TrafficCar,travel:number,out:ReturnType<typeof pose>) {
    const r=this.routes.get(c.path)!, exit=r.exits[c.exitIndex];
    const m=c.along+travel-exit.from;
    // Finish returning from a pass without snapping to the lane centre.
    const side=r.directed ? c.side : 1.65;
    if (m<-9) { c.path.at(c.along+travel,side,out); return; }
    const a=this.from,b=this.to;
    c.path.at(exit.from-9,side,a);
    exit.path.at(exit.at+9,1.65,b);
    const t=Math.min(1,(m+9)/18), u=1-t;
    const x1=a.x+6*Math.sin(a.heading), z1=a.z-6*Math.cos(a.heading);
    const x2=b.x-6*Math.sin(b.heading), z2=b.z+6*Math.cos(b.heading);
    out.x=u**3*a.x+3*u*u*t*x1+3*u*t*t*x2+t**3*b.x;
    out.z=u**3*a.z+3*u*u*t*z1+3*u*t*t*z2+t**3*b.z;
    out.heading=Math.atan2(u*u*(x1-a.x)+2*u*t*(x2-x1)+t*t*(b.x-x2),
      u*u*(a.z-z1)+2*u*t*(z1-z2)+t*t*(z2-b.z));
  }
  completeTurn(c:TrafficCar,travel:number) {
    const r=this.routes.get(c.path)!, exit=r.exits[c.exitIndex];
    if (c.along+travel>=exit.from+9) {
      if (exit.from===r.length && r.narrow && r.junction) for (const path of r.junction) this.routes.get(path)!.lastIn=c.path;
      this.join(exit.path,exit.at+9);
      c.path=exit.path;
      c.exitIndex=0;
      c.along=exit.at+9-travel;
      const dest=this.routes.get(exit.path)!;
      // At a fork, share departures in proportion to the two counts.
      if (r.loop && !dest.loop && dest.exits.length>1) {
        const branch=dest.exits.findIndex(e=>e.from<dest.length);
        if (branch>=0) {
          const through=this.at(c.path,dest.length).daily, split=this.at(dest.exits[branch].path,0).daily;
          if (random(r)*(split+through)<split) c.exitIndex=branch;
        }
      }
      if (dest.loop) {
        const landing=exit.at+9;
        if (landing>=dest.length) c.along=landing-dest.length-travel;
        // Pick one of the next two departures with room for the bend.
        const next=dest.exits.findIndex(e=>e.from>=c.along+travel+9);
        if (next>=0) c.exitIndex=next+(next+2<dest.exits.length ? c.slot%2 : 0);
      }
      c.stopAt=c.passAt=-1;
      // The connector ends in the new lane. Do not carry a passing
      // offset from the old road into the next step.
      c.side=1.65;
      c.held=0;
      c.passing=c.merging=false;
    }
  }
}
