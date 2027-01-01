import {ModernBridges} from './modern-bridges';
import type {BakedBridgeDecks} from './bridge-decks';
import { Guardrails } from './guardrails';
import {HistoryContacts} from './eras/history-contacts';
import * as THREE from 'three';
import type { Terrain } from './terrain';
import { eraRoadHalf } from './era';
import { timberBridge, periodBridgePlane, prepareTimberPlans, timberPlan, timberGroundPoints } from './eras/timber-bridge';

/** Paint distances follow the deck, beginning at the first abutment.
 * A negative station or a station beyond the deck lies on its ramp. */
export type DeckLine = [start:number, end:number, offset:number, endOffset:number, width:number, yellow:boolean];
export type DeckSection = {
  /** Original map endpoints and surveyed abutment-to-abutment alignment in EPSG:2961. */
  first:[number,number]; last:[number,number]; axis:[number,number][]; approachLimits:[number,number];
  halfWidth:number; lines:DeckLine[];
  /** Calibrated diffuse brightness, shared by the deck and its two paved approaches. */
  asphaltTone?: number;
  /** Adjoining roads carried by an extended deck, separate from bake identity. */
  extensions?: readonly number[];
  sources?: readonly string[];
};
export interface Road {
  deckSection?: DeckSection;
  id: number;
  name: string | null;
  railway?: string | boolean;
  tags?: { railway?: string | boolean };
  kind: number;          // 1 highway, 2 paved, 3 gravel, 4 track, 5 rail trail
  /** Start in the mapped direction (1), the reverse (-1), or skip a closed or ambiguous piece (0). */
  startDirection?: -1 | 0 | 1;
  /** Range of road vertices still open to driving after a partial closure. */
  openRange?: readonly [start: number, end: number];
  /** Optional route for two carriageways with separate decks. Keep the physical surfaces. */
  tourRoute?: false | { pts: [number, number][]; throughLanes?: import('./through-lanes').ThroughLanes };
  throughLanes?: import('./through-lanes').ThroughLanes;
  turnLanes?: import('./through-lanes').ThroughLanes;
  sideJunctions?: readonly import('./through-lanes').SideJunction[];
  /** Metres from the centre for a barrier outside a walk, by side of the surveyed line. */
  railOffset?: Partial<Record<-1 | 1, number>>;
  /** Pavement edges on a road whose width changes within the same map line. */
  railEdges?: { nameAtEdge?: boolean; reach: number; at: (metres: number, side: number) => number };
  /** The same surveyed carriageway can continue under a new name. */
  railContinuation?: { id: number; start: boolean; side: number; heading: number };
  guardrailRuns?: { start: number; end: number; side: number; posts?: 'metal' | 'timber' }[];
  ponyTruss?: boolean;
  halfWidth: number;
  bridge: boolean;
  washboard?: boolean;
  modernOnly?: boolean;
  taper?: [number, number];
  /** Distance of each white stripe from a double-yellow deck's centre, including its approaches. */
  bridgeEdge?: number;
  /** Pale timber posts with fixed hazard panels, a steel beam and an unmarked deck. */
  plankRail?: boolean;
  pavement?: 'lane-paint' | 'double-yellow' | 'worn' | 'gravel';
  correction?: string;   // set by the land tools, for example 'width:Reeves Street' on a street with its surveyed width
  pts: [number, number][];   // world x, z (converted on load)
}

export interface RoadHit { road: Road; dist: number; x: number; z: number; heading: number; seg: number; t: number }

const CELL = 64;
const bridgeRoad = (road: Road) => road.bridge;
const namedRoad = (road: Road) => Boolean(road.name);

interface Deck { road: Road; y0: number; y1: number; len: number; cum: number[]; mesh: THREE.Mesh; level: number; startApproach: Float64Array | null; endApproach: Float64Array | null }

/** Linearly interpolate a cached 1D approach profile [s0, y0, s1, y1, ...] with zero allocations. */
function sampleApproach(profile: Float64Array, s: number): number | null {
  const last = profile.length - 2;
  if (last < 0) return null;
  if (s <= profile[0]) return Number.isNaN(profile[1]) ? null : profile[1];
  if (s >= profile[last]) return Number.isNaN(profile[last + 1]) ? null : profile[last + 1];
  for (let i = 0; i < last; i += 2) {
    const s0 = profile[i], s1 = profile[i + 2];
    if (s <= s1) {
      const y0 = profile[i + 1], y1 = profile[i + 3];
      if (Number.isNaN(y0) || Number.isNaN(y1)) return null;
      return y0 + (y1 - y0) * ((s - s0) / (s1 - s0 || 1));
    }
  }
  return null;
}

/** The road network: name lookup, a place to put the car back, and bridge decks (the LiDAR ground has no bridges). */
const NO_SEGMENTS: [number, number][] = [];   // one shared empty bucket: a query over empty cells makes no arrays
export class Roads {
  readonly group = new THREE.Group();
  readonly roads: Road[] = [];
  /** Modern bridge walks reserve space inside the parapet, before any deck is built. */
  readonly bridgeWalks = new Map<number, { side:number; width:number }>();
  private rails: Guardrails | null = null;
  get guardrails(): Guardrails | null {
    if (this.terrain.cartRoads || !this.roads.length) return null;
    if (!this.rails) { this.rails = new Guardrails(this, this.terrain); }
    return this.rails;
  }
  private cells = new Map<number, [number, number][]>();   // cell -> [road index, segment index]
  private bridgeCells = new Map<number, [number, number][]>();
  private minCX = Infinity; private minCZ = Infinity;
  private maxCX = -Infinity; private maxCZ = -Infinity;
  private columns = 0;
  private maxHalfWidth = 0;
  private nameReach = 0;
  private readonly flares = new Map<Road, Float64Array>();
  private eraDecks = new Map<number, Deck>();
  private modern:ModernBridges|null=null;
  /** The bridge decks' material, for the night light of a town (night.ts). */
  get deckMaterials():readonly THREE.MeshLambertMaterial[] {return this.modern?.groundMaterials??[];}

  readonly audit={heightCandidatesMax:0,connectivityBuilds:0};
  // Per-span contacts and stamps belong to the shared bridge grid, not a second spatial index.
  private bridgeRecords=new Map<number,{road:Road;cum:number[];len:number;revision:number;dirty:boolean;notify:()=>void;startExtra:number;endExtra:number;apronStart:boolean;apronEnd:boolean;seen:Float64Array}>();
  private bridgeContacts:HistoryContacts|null=null;private bridgeDirty=true;
  private updateRevision=-1;private updateX=Infinity;private updateZ=Infinity;
  private periodMat: THREE.MeshLambertMaterial | null = null;

  private eraBridgeHit:RoadHit|null=null;private bridgeQuery=0;

  constructor(data: { roads: Road[]; bridgeSpans?: Road[] },
    village: [number, number], private terrain: Terrain, bakedDecks?: BakedBridgeDecks | null) {
    const approaches=new Set<number>();
    for (const r of data.roads) for (const id of r.deckSection?.extensions ?? []) approaches.add(id);
    for (const r of data.roads) {
      if (terrain.cartRoads && (r.kind === 5 || r.modernOnly)) continue;
      const road: Road = { ...r, halfWidth: terrain.cartRoads ? eraRoadHalf(r.kind, r.halfWidth) : r.halfWidth, pts: r.pts.map(([e, n]) => [e - village[0], village[1] - n]) };
      if (!terrain.cartRoads && r.openRange) road.pts = road.pts.slice(...r.openRange);
      if (r.tourRoute) road.tourRoute = { ...r.tourRoute, pts: r.tourRoute.pts.map(([e,n])=>[e-village[0],village[1]-n]) };
      this.roads.push(road);
      this.maxHalfWidth = Math.max(this.maxHalfWidth, road.halfWidth);
      // The old through road keeps its normal half width for most of
      // its length. Include the four-lane section and the flared bridge approaches.
      if (!terrain.cartRoads && !road.bridge && road.railEdges &&
          (road.railEdges.nameAtEdge || road.deckSection || approaches.has(road.id))) {
        const m = new Float64Array(road.pts.length);
        for (let i=1;i<road.pts.length;i++) {
          const a=road.pts[i-1], b=road.pts[i];
          m[i]=m[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]);
        }
        this.flares.set(road,m);
        this.nameReach = Math.max(this.nameReach,road.railEdges.reach);
      }
      for (const [x, z] of road.pts) {
        const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
        this.minCX = Math.min(this.minCX, cx); this.maxCX = Math.max(this.maxCX, cx);
        this.minCZ = Math.min(this.minCZ, cz); this.maxCZ = Math.max(this.maxCZ, cz);
      }
    }
    if (this.minCX !== Infinity) {
      this.columns = this.maxCX - this.minCX + 1;
      if (![this.minCX, this.maxCX, this.minCZ, this.maxCZ,
        this.columns * (this.maxCZ - this.minCZ + 1)].every(Number.isSafeInteger)) {
        throw new RangeError('Road grid exceeds exact numeric cell range');
      }
    }
    for (let ri = 0; ri < this.roads.length; ri++) {
      const road = this.roads[ri];
      for (let s = 0; s < road.pts.length - 1; s++) {
        const [ax, az] = road.pts[s], [bx, bz] = road.pts[s + 1];
        const x0 = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL);
        const z0 = Math.floor(Math.min(az, bz) / CELL), z1 = Math.floor(Math.max(az, bz) / CELL);
        for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
          const key = this.cellKey(cx, cz);
          let list = this.cells.get(key);
          if (!list) this.cells.set(key, list = []);
          const segment: [number, number] = [ri, s];
          list.push(segment);
          if (road.bridge) {
            let bridges = this.bridgeCells.get(key);
            if (!bridges) this.bridgeCells.set(key, bridges = []);
            bridges.push(segment);
          }
        }
      }
    }
    if(terrain.cartRoads){
      prepareTimberPlans(this.roads);this.audit.connectivityBuilds=1;this.bridgeContacts=new HistoryContacts(terrain);
      for(const road of this.roads)if(road.bridge){
        const plan=timberPlan(road,this.roads),startExtra=plan.before<.001?3:0,endExtra=plan.total-plan.before-plan.own<.001?3:0;
        const cum=[0];for(let i=1;i<road.pts.length;i++)cum.push(cum[i-1]+Math.hypot(road.pts[i][0]-road.pts[i-1][0],road.pts[i][1]-road.pts[i-1][1]));
        const record={road,cum,len:cum[cum.length-1]||1,revision:-1,dirty:true,notify:()=>{},startExtra,endExtra,apronStart:false,apronEnd:false,seen:new Float64Array(road.pts.length-1)};record.notify=()=>{record.dirty=true;this.bridgeDirty=true;};this.bridgeRecords.set(road.id,record);
        for(const p of timberGroundPoints(road,cum,record.len,startExtra,endExtra))this.bridgeContacts.watch(p.x,p.z,record.notify,p.land);
      }
      const first=this.roads[0];if(first)this.eraBridgeHit={road:first,dist:0,x:0,z:0,heading:0,seg:0,t:0};
    }else this.modern=new ModernBridges(this.roads,terrain,this.group,data.bridgeSpans,this.nearest.bind(this),this.bridgeWalks,bakedDecks);
  }

  // key = (cx - minCX) + columns * (cz - minCZ), in [0, columns * rows - 1].
  // The constructor checks columns * rows <= MAX_SAFE_INTEGER: each row has disjoint exact keys.
  // Bounds exclude outside cells before arithmetic (-1 is never stored), including negative/UTM cells.
  private cellKey(cx: number, cz: number): number {
    if (cx < this.minCX || cx > this.maxCX || cz < this.minCZ || cz > this.maxCZ) return -1;
    return (cx - this.minCX) + this.columns * (cz - this.minCZ);
  }

  /** Nearest road within `reach` metres, optionally only roads that pass `filter`. */
  nearest(x: number, z: number, reach = 60, filter?: (r: Road) => boolean): RoadHit | null {
    return this.query(this.cells, x, z, reach, filter);
  }

  private nameOutside(road:Road, seg:number, t:number, x:number, z:number, dist:number) {
    const m=this.flares.get(road);
    if (!m || !road.railEdges) return Math.max(0,dist-road.halfWidth);
    const a=road.pts[seg], b=road.pts[seg+1];
    const side=(b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]) >= 0 ? 1 : -1;
    const width=side*road.railEdges.at(m[seg]+t*(m[seg+1]-m[seg]),side);
    return Math.max(0,dist-width);
  }

  /** Name the road under the vehicle, with a metre of tolerance at the edge.
   * When `y` is given near a grade-separated modern bridge, the deck elevation decides upper vs lower road. */
  nameAt(x: number, z: number, y?: number): string | null {
    let skipOverhead = false;
    let deckName: string | null = null, deckOutside = Infinity;
    if (y !== undefined && this.modern) {
      const deck = this.modern.deckRoadAt(x, z, y);
      if (deck.name !== null) {
        if (deck.outside === 0) return deck.name;
        const ground = this.terrain.heightAt(x, z);
        if (ground === null || Math.abs(y - ground) > 1) return deck.name;
        deckName = deck.name;
        deckOutside = deck.outside;
      }
      skipOverhead = deck.hasOverhead;
    }
    const hit = this.query(this.cells, x, z, Math.max(this.nameReach,this.maxHalfWidth) + 1, namedRoad, 1, skipOverhead);
    if (deckName !== null) {
      const hitOutside = hit ? this.nameOutside(hit.road,hit.seg,hit.t,x,z,hit.dist) : Infinity;
      return hit && hitOutside < deckOutside ? hit.road.name : deckName;
    }
    return hit?.road.name ?? null;
  }

  /** Cold placement query: visit every nearby segment once, including tracks, trails and driveways.
   * Reach is measured from road edges, so wide roads in adjacent cells are included. */
  forEachNearbySegment(x: number, z: number, reach: number, visit: (road: Road, segment: number) => void, exclude?: Road): void {
    const radius = reach + this.maxHalfWidth, seen = new Set<number>();
    for (let cz = Math.floor((z - radius) / CELL); cz <= Math.floor((z + radius) / CELL); cz++)
      for (let cx = Math.floor((x - radius) / CELL); cx <= Math.floor((x + radius) / CELL); cx++)
        for (const [ri, segment] of this.cells.get(this.cellKey(cx, cz)) ?? NO_SEGMENTS) {
          const road = this.roads[ri], key = segment * this.roads.length + ri;
          if (road === exclude || seen.has(key)) continue;
          seen.add(key); visit(road, segment);
        }
  }

  private query(cells: Map<number, [number, number][]>, x: number, z: number, reach: number, filter?: (r: Road) => boolean, edgeTolerance?: number, skipOverhead = false): RoadHit | null {
    let best: RoadHit | null = null;
    const era=this.terrain.cartRoads&&cells===this.bridgeCells;
    const nearest = !this.terrain.cartRoads && edgeTolerance === undefined;
    // Leave room for rounding in the squared test. Only hypot decides ties and reach.
    const distanceSlack = 1 + 1e-9;
    // Avoid rejecting on squared distances close to underflow.
    const minLimit2 = 1e-300;
    let limit2 = Math.max(minLimit2, reach * reach * distanceSlack);
    let nearestRoad: Road | null = null;
    let nearestDist = reach, nearestX = 0, nearestZ = 0, nearestSeg = 0, nearestT = 0;
    let nearestDX = 0, nearestDZ = 0;
    let candidates=0,bestSquared=144,bestRI=Infinity,bestOutside=Infinity;
    if(era)this.bridgeQuery++;
    const span = Math.ceil(reach / CELL);
    const cx0 = Math.floor(x / CELL), cz0 = Math.floor(z / CELL);
    for (let cz = cz0 - span; cz <= cz0 + span; cz++) for (let cx = cx0 - span; cx <= cx0 + span; cx++) {
      for (const [ri, s] of cells.get(this.cellKey(cx, cz)) ?? NO_SEGMENTS) {
        const road = this.roads[ri];
        if (filter && !filter(road)) continue;
        if (skipOverhead && this.modern?.isOverheadRoad(road.id)) continue;
        // A segment may occupy several neighbouring cells; sample it once in an era query.
        const record=era?this.bridgeRecords.get(road.id):undefined;
        if(record){if(record.seen[s]===this.bridgeQuery)continue;record.seen[s]=this.bridgeQuery;candidates++;}
        const [ax, az] = road.pts[s], [bx, bz] = road.pts[s + 1];
        const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
        let t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1);
        if(record){
          const len=record.cum[s+1]-record.cum[s],raw=((x-ax)*dx+(z-az)*dz)/(len*len||1);
          if(s===0&&record.apronStart&&raw<0||s===road.pts.length-2&&record.apronEnd&&raw>1)continue;
          if(raw< -record.startExtra/len&&s===0&&record.startExtra>0||raw>1+record.endExtra/len&&s===road.pts.length-2&&record.endExtra>0)continue;
          t=Math.max(s===0?-record.startExtra/len:0,Math.min(s===road.pts.length-2?1+record.endExtra/len:1,raw));
        }
        const px = ax + dx * t, pz = az + dz * t;
        const ex = x - px, ez = z - pz;
        if (nearest && ex * ex + ez * ez > limit2) continue;
        const d = Math.hypot(ex, ez);
        if(era){
          // Reuse one hit and retain the era source-order tie, including extended timber approaches.
          const qx=x-ax-dx*t,qz=z-az-dz*t,squared=qx*qx+qz*qz;
          if(!(squared<144&&squared<=(road.halfWidth+1.2)**2)||best&&(squared>bestSquared||squared===bestSquared&&(ri>bestRI||ri===bestRI&&s>=best.seg)))continue;
          bestSquared=squared;bestRI=ri;best=this.eraBridgeHit!;
          best.road=road;best.dist=Math.sqrt(squared);best.x=px;best.z=pz;best.heading=Math.atan2(dx,-dz);best.seg=s;best.t=t;
        }else if (edgeTolerance !== undefined) {
          const outside = this.nameOutside(road,s,t,x,z,d);
          if (outside <= edgeTolerance && (!best || outside < bestOutside || (outside === bestOutside && d < best.dist))) {
            bestOutside = outside;
            best = { road, dist: d, x: px, z: pz, heading: Math.atan2(dx, -dz), seg: s, t };
          }
        } else if (nearest) {
          if (d <= reach && (!nearestRoad || d < nearestDist)) {
            nearestRoad = road;
            nearestDist = d;
            nearestX = px;
            nearestZ = pz;
            nearestSeg = s;
            nearestT = t;
            nearestDX = dx;
            nearestDZ = dz;
            limit2 = Math.max(minLimit2, d * d * distanceSlack);
          }
        } else if (d <= reach && (!best || d < best.dist)) best = { road, dist: d, x: px, z: pz, heading: Math.atan2(dx, -dz), seg: s, t };
      }
    }
    if(era)this.audit.heightCandidatesMax=Math.max(this.audit.heightCandidatesMax,candidates);
    if (nearestRoad) {
      return { road: nearestRoad, dist: nearestDist, x: nearestX, z: nearestZ,
        heading: Math.atan2(nearestDX, -nearestDZ), seg: nearestSeg, t: nearestT };
    }
    return best;
  }

  /** A constructed abutment supplies its own exact contact; omit the old three-metre extrapolation there. */
  trimTimberApproaches(id:number,start:boolean,end:boolean):void{const r=this.bridgeRecords.get(id);if(!r)return;if(start){r.startExtra=0;r.apronStart=true;}if(end){r.endExtra=0;r.apronEnd=true;}r.dirty=true;this.bridgeDirty=true;}

  /** Like deckHeight, but a modern span is never built for the call: null until Roads.update has built it. */
  builtDeckHeight(x: number, z: number): number | null {
    return this.modern ? this.modern.builtDeckHeightAt(x, z) : this.deckHeight(x, z);
  }

  /** Height of a bridge deck under a point, or null when the point is not on a bridge. */
  deckHeight(x: number, z: number): number | null {
    if(this.modern)return this.modern.deckHeightAt(x,z);
    // Empty bridge buckets skip all ordinary road segments and deck work.
    const hit = this.query(this.bridgeCells, x, z, 12, bridgeRoad);
    if (!hit) return null;
    const deck = this.eraDeck(hit.road);
    if (!deck) return null;
    const s = deck.cum[hit.seg] + (deck.cum[hit.seg+1]-deck.cum[hit.seg]) * hit.t;
    const plane=deck.y0+(deck.y1-deck.y0)*s/deck.len;
    if(s>=0&&s<=deck.len)return plane;
    const profile=s<0?deck.startApproach:deck.endApproach;
    if(profile&&this.terrain.levelAt&&this.terrain.levelAt(x,z)<deck.level)return sampleApproach(profile,s);
    const land=this.terrain.heightAt(x,z);if(land===null)return null;
    const u=Math.max(0,Math.min(1,(s<0?s+3:deck.len+3-s)/3)),blend=u*u*(3-2*u);
    return Math.max(land,land+(plane-land)*blend);
  }
  /** Height of a bridge deck carrying `roadId` at (x, z), or null if no deck carries it there. */
  roadDeckHeight(x: number, z: number, roadId: number): number | null {
    if (this.modern) return this.modern.deckHeightForRoad(x, z, roadId);
    const hit = this.query(this.bridgeCells, x, z, 12, r => r.bridge && r.id === roadId);
    return hit ? this.deckHeight(x, z) : null;
  }

  /** Modern bridge spans: centre line, carried road ids and deck half width. Empty in the era modes. */
  bridgeRuns():readonly {pts:readonly (readonly [number,number])[];roads:ReadonlySet<number>;halfWidth:number}[]{return this.modern?.runs??[];}
  get deckRails() { return this.modern?.deckRails; }
  get bridgeRevision():number{return this.modern?.audit.builds??0;}
  bridgeArea(x:number,z:number,pad=0):boolean{return this.modern?.overlaps(x,z,pad)??false;}
  /** Bridge deck footprint only (excluding the 16 m approach corridor), so observed rails can meet bridge parapets. */
  bridgeDeck(x:number,z:number,pad=0):boolean{return this.modern?.overlapsDeck(x,z,pad)??false;}
  /** Temporary canal clearance; the swing geometry awaits drawings. Modern decks are one merged mesh, so the deck of
   *  the span that carries this road leaves it; its approaches stay drawn over their road cuts. Drawing only. */
  showCanalDeck(id: number, visible: boolean) {
    this.modern?.setHidden(id, !visible);
  }

  /** Built deck elevation at fraction t along a bridge span, or null before the deck is built. */
  bridgeElevation(id: number, t: number): number | null {
    return this.modern?.bridgeElevation(id, t) ?? null;
  }

  /** Built terrain detail level of a bridge deck, or 0 before the deck is built. */
  bridgeDeckLevel(id: number): number {
    return this.modern?.bridgeDeckLevel(id) ?? 0;
  }

  /** Build serial of a bridge deck, or 0 before the deck is built. */
  bridgeDeckSerial(id: number): number {
    return this.modern?.bridgeDeckSerial(id) ?? 0;
  }

  /** Version counter incremented only when a pony-truss bridge deck is built or upgraded. */
  get bridgeDeckVersion(): number {
    return this.modern?.ponyDeckVersion ?? 0;
  }

  /** Read-only bridge bank elevations [y0, y1] and terrain detail level without building or mutating scene meshes. */
  bridgeBankElevations(id: number, out: [number, number]): number {
    return this.modern?.bridgeBankElevations(id, out) ?? 0;
  }

  /** Build decks for bridges near the camera, once the fine terrain at both ends has loaded. */
  update(cam: THREE.Vector3) {
    this.guardrails?.update(cam);
    if(this.modern){this.modern.update(cam);return;}
    if(this.terrain.cartRoads){
      this.terrain.bridgeApproaches?.update(cam);
      this.bridgeContacts!.update();
      const rev=this.terrain.dataRevision??0,x=Math.floor(cam.x/64),z=Math.floor(cam.z/64);
      if(rev===this.updateRevision&&x===this.updateX&&z===this.updateZ&&!this.bridgeDirty)return;
      this.updateRevision=rev;this.updateX=x;this.updateZ=z;this.bridgeDirty=false;
      for(const r of this.bridgeRecords.values())if(Math.hypot(r.road.pts[0][0]-cam.x,r.road.pts[0][1]-cam.z)<1500)this.eraDeck(r.road);
      return;
    }

  }

  private eraDeck(road:Road):Deck|null {
    this.bridgeContacts!.update();
    const r=this.bridgeRecords.get(road.id)!,have=this.eraDecks.get(road.id),revision=this.terrain.dataRevision??0;
    if(r.revision===revision&&!r.dirty)return have??null;const changedGround=r.dirty;r.revision=revision;r.dirty=false;
    const plane=periodBridgePlane(road,this.roads,this.terrain);if(!plane)return have??null;
    const samePlane=!!have&&Math.abs(plane.y0-have.y0)+Math.abs(plane.y1-have.y1)<.0001;
    if(have&&(plane.level<have.level?(samePlane||!changedGround):plane.level===have.level&&!changedGround&&samePlane))return have;
    if(have){this.group.remove(have.mesh);have.mesh.geometry.dispose();}
    const plan=timberPlan(road,this.roads);
    const startExtra=plan.before<.001&&!this.terrain.bridgeApproaches?.hasApron(road,'start')?3:0;
    const endExtra=plan.total-plan.before-plan.own<.001&&!this.terrain.bridgeApproaches?.hasApron(road,'end')?3:0;
    // Record the exact approach plank heights used to build this mesh so contact stays synced if bank tiles evict.
    const startKnots:[number,number][]=[],endKnots:[number,number][]=[];
    const record=(knots:[number,number][],along:number,y:number)=>{if(!knots.some(([k])=>Math.abs(k-along)<1e-9))knots.push([along,y]);};
    const geo=timberBridge(road,this.terrain,r.cum,r.len,plane.y0,plane.y1,(along,x,z)=>{
      const top=plane.y0+(plane.y1-plane.y0)*along/r.len;if(along>=0&&along<=r.len)return top;
      const raw=this.bridgeContacts!.read(x,z,true),land=raw??top,u=Math.max(0,Math.min(1,(along<0?along+3:r.len+3-along)/3));
      const y=Math.max(land,land+(top-land)*u*u*(3-2*u));
      record(along<0?startKnots:endKnots,along,raw===null?NaN:y);
      return y;
    },startExtra,endExtra,(x,z)=>this.bridgeContacts!.read(x,z));
    const pack=(knots:[number,number][],edgeS:number,edgeY:number):Float64Array|null=>{
      if(!knots.length||knots.every(([,y])=>Number.isNaN(y)))return null;
      record(knots,edgeS,edgeY);knots.sort((a,b)=>a[0]-b[0]);
      const out=new Float64Array(knots.length*2);for(let i=0;i<knots.length;i++){out[i*2]=knots[i][0];out[i*2+1]=knots[i][1];}return out;
    };
    const startApproach=startExtra?pack(startKnots,0,plane.y0):null;
    const endApproach=endExtra?pack(endKnots,r.len,plane.y1):null;
    this.periodMat??=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(geo,this.periodMat);mesh.name='timber-bridge-'+road.id;this.group.add(mesh);
    const deck={road,y0:plane.y0,y1:plane.y1,len:r.len,cum:r.cum,mesh,level:plane.level,startApproach,endApproach};this.eraDecks.set(road.id,deck);return deck;
  }
}
