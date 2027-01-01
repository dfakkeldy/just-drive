import { haulageYard } from './hawkesbury-haulage';
import { schoolParking } from './hawkesbury-dropoff';
import { busWalk,type SchoolLane } from './hawkesbury-buswalk';
import { officeParking } from './hawkesbury-civiclot';
import { schoolYard } from './hawkesbury-schoolyard';
import { shopGrounds, type ShopLane } from './hawkesbury-thicket';
import { paintPath } from './hawkesbury-paint-path';
import { provincialWalks } from './hawkesbury-forecourt';
import { fitLaneways } from './hawkesbury-laneways';
import { plazaApproach } from './hawkesbury-lotrows';
import { planters } from './hawkesbury-riprap';
import { lookouts } from './hawkesbury-boardwalk';
import { kioskFixtures } from './hawkesbury-kiosks';
import { bendGardens, endBay, crandall, crandallHeads, fitsCrandall, grants } from './hawkesbury-crandall';
import { courtGardens, fitsNova, nova } from './hawkesbury-nova';
import { fitsStraitview, hillGardens, straitview } from './hawkesbury-straitview';
import { harbourEdge, waterStreet, openVerge, promenadeCanopy } from './hawkesbury-quayside';
import { apronPanels } from './hawkesbury-concrete';
import { gardenTrees } from './hawkesbury-gardens';
import { wayeCourt, wayeDetails } from './hawkesbury-waye';
import { ridgeBrush } from './hawkesbury-understory';
import { trailEntrance } from './hawkesbury-trail';
import { pineRidge } from './hawkesbury-pine';
import { matchPieces, matchedStreet } from './hawkesbury-match';
import { garageSill } from './hawkesbury-hillside';
import { wilsonEntrances } from './hawkesbury-access';
import { vergeMail } from './hawkesbury-verge-mail';
import { shoreAprons, type ShoreRoofs } from './hawkesbury-aprons';
import { tradeYards } from './hawkesbury-trades';
import { trainingGate, unityLot, type UnityGate } from './hawkesbury-unity';
import { ParkFixtures } from './hawkesbury-park-fixtures';
import { stockyard, type Stockyard } from './hawkesbury-stockyard';
import { fitCourts, openSite } from './hawkesbury-court-roads';
import { courts } from './hawkesbury-courts';
import type { PlantedTree } from './trees';
import type { Road } from './roads';
import type { Building } from './buildings';
import observed from './observed-signals.json';
import { henryPaint, millBanks } from './hawkesbury-tupper';
import { industrialOverpasses } from './hawkesbury-overpasses';
import { ShoreBarriers } from './hawkesbury-closures';
import { granvilleLink } from './hawkesbury-inlet';
import { northMarkings, northLanes, northJunctions } from './hawkesbury-reeves-north';
import { reevesTurns, reevesApproach, reevesBanks } from './hawkesbury-turns';
import { reevesLights } from './hawkesbury-reeves-lights';
import { trunkFour, westernTrunk, westernLanes, oneOhFour, exitRamp, industrialApproach, throughLanes } from './hawkesbury-highway';
import { civicEntrance } from './hawkesbury-civic';
import { courthouseLots, pittLots } from './hawkesbury-pitt';
import type { ObservedRoadSign } from './road-signs';
import type { Site } from './terrain';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Lamp } from './street-lanterns';
import type { SignalLayout, StopBar } from './traffic-signal-rules';
import type { Parked, Solid } from './parked';
import { StreetField, edgesAt, pavementTone } from './hawkesbury-road-field';
import { addSupports, collectSpans, serviceLines, type Span } from './hawkesbury-poles';
import { recreationGrounds } from './hawkesbury-recreation';
import { pineRidgeField } from './hawkesbury-ball-field';
import { estateDetails, mowFrontages, stationMast, cornerBoards, roadsideWalls } from './hawkesbury-verges';
import { pierCrossing } from './hawkesbury-pier';
import { supplyCourt } from './hawkesbury-court';
import { sydneyStops } from './hawkesbury-harbour';
import { reevesBend, sydneyPaths, sydneyTrail, trailBrush } from './hawkesbury-reeves-bend';
import { townCentreLot } from './hawkesbury-townlot';
import { westSydney, southReynolds, westSydneyLanes, westSydneyCrossings, sydneyApron, westSydneyMatch } from './hawkesbury-sydneywest';
import { sydneyCorner, sydney } from './hawkesbury-sydney';
import { eastEntrance } from './hawkesbury-entrances';

import { sideStreets, fitsSideStreet, fitsPhilpottTurn } from './hawkesbury-side-streets';
import { streets, type Point, type Side, type Street } from './hawkesbury-survey';

// On residential streets the two kerbs can both lie well
// to one side of the mapped centre. Keep the original road and joins.
// Allow for the curb without following the flared corners into side roads.
function residentialLanes(street:Street,road:Road,length:number,forward:boolean,roads:readonly Road[]){
  const survey=street.laneSurvey;
  // Philpott has a short centre stripe on the approach to Reeves.
  const philpott=street.name==='Philpott Street';
  if(!survey || !street.profile || (street.centre && !philpott) || street.followEdges ||
      road.pts.length!==survey[0] || Math.abs(length-survey[1])>.025 ||
      road.kind!==2 || road.halfWidth!==3 || road.startDirection!==undefined ||
      road.railway || road.tags?.railway || road.deckSection || road.openRange || road.washboard ||
      road.tourRoute!==undefined || road.throughLanes || road.turnLanes || road.sideJunctions ||
      roads.filter(r=>r.id===road.id).length!==1)return;
  const edges=street.profile.edges;
  const lanes=edges.map(([m,l,r],i):[number,number,number]=>{
    // Follow the centre of each half of Philpott, from the narrow
    // railway crossing to the full width of the Reeves entrance.
    const middle=(l+r)/2,side=philpott ? (r-l)/4 : Math.min(2,(r-l)*.235);
    // Profile stations round to the nearest metre on older surveys.
    return [!i?0:i===edges.length-1?length:m,side+middle,side-middle];
  });
  return forward?lanes:lanes.reverse().map(([m,a,b]):[number,number,number]=>[length-m,b,a]);
}

type Planting = { east: number; north: number; height: number; radius: number; spruce?: boolean };
type PoleMove = { index: number; from?: readonly number[]; to: readonly number[] };

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const tones = {
  asphalt: [0.094, 0.099, 0.108], concrete: [0.52, 0.50, 0.46], curb: [0.64, 0.62, 0.56],
  brick: [0.27, 0.17, 0.125], median: [0.15, 0.21, 0.052], patch: [0.048, 0.047, 0.045],
  stone: [.21, .207, .185], paleStone: [.255, .24, .204], cap: [.31, .305, .27],
  access: [.082, .247, .43], yellow: [0.83, 0.61, 0.135], faded: [0.57, 0.44, 0.128],
  edge: [0.25, 0.24, 0.22], joint: [0.31, 0.30, 0.28], iron: [0.13, 0.11, 0.09],
  slot: [0.028, 0.027, 0.026], tactile: [0.60, 0.32, 0.092], white: [0.94, 0.91, 0.83],
} as const;

// Only the middle part of Pine Ridge is still classified as gravel on the old land.
// Keep the measured centre and width in the field that serves both wheels and shader.
function pavedSection(road: Road, village: readonly [number, number]): Site {
  const pts = road.pts.map(([e, n]): Point => [e - village[0], village[1] - n]);
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), half = road.halfWidth, pad = half + 2;
  return {
    box: [Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad],
    maxTexel: 2, roadPaint: true, roadField: false, height: (_x, _z, y) => y,
    surface(x, z) {
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = pts[i - 1], dx = pts[i][0] - a, dz = pts[i][1] - b;
        const t = ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz);
        if (t < -0.5 || t > 1.5 || (i === 1 && t < 0) || (i === pts.length - 1 && t > 1)) continue;
        const along = Math.max(0, Math.min(1, t));
        const d = Math.hypot(x - a - along * dx, z - b - along * dz);
        if (d <= half + 1.2) return { kind: 2, half, dist: d, paveGravel: true };
      }
      return null;
    },
  };
}

/** Add missed front-yard trees to the existing level-8 tile. The normal clearance,
 * season, distance and collision code then sees the same roots. */
function streetTrees(plants: Planting[], origin: readonly [number, number],
    clearedTiles: ReadonlySet<number>, cleared: (e:number,n:number)=>boolean) {
  const byTile = new Map<string, (Planting & { localX: number; localZ: number })[]>();
  for (const tree of plants) {
    const east = tree.east - origin[0], south = origin[1] - tree.north;
    const i = Math.floor(east / 256), j = Math.floor(south / 256), key = i + '_' + j;
    if (!byTile.has(key)) byTile.set(key, []);
    byTile.get(key)!.push({ ...tree, localX: east - i * 256, localZ: south - j * 256 });
  }
  return (key: string, data: DataView) => {
    const list = byTile.get(key);
    // First remove the old trees on confirmed open ground. Surveyed trees
    // and mature shore pines can then be planted back at their observed sites.
    const [i, j] = key.split('_').map(Number);
    const baseE = origin[0] + i * 256, baseN = origin[1] - j * 256;
    if (clearedTiles.has(i * 1024 + j)) {
      const bytes = new Uint8Array(data.byteLength);
      const src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      let used = 0;
      for (let k = 0; k < data.byteLength; k += 8) {
        const e = baseE + data.getUint16(k, true) / 256, n = baseN - data.getUint16(k + 2, true) / 256;
        if (cleared(e,n)) continue;
        bytes.set(src.subarray(k, k + 8), used); used += 8;
      }
      data = new DataView(bytes.buffer, 0, used);
    }
    if (!list) return data;
    const bytes = new Uint8Array(data.byteLength + list.length * 8);
    bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    const view = new DataView(bytes.buffer);
    let n = data.byteLength;
    for (const t of list) {
      const x = Math.floor(t.localX * 256), z = Math.floor(t.localZ * 256);
      let covered = false;
      for (let k = 0; k < n; k += 8) {
        const dx = view.getUint16(k, true) - x, dz = view.getUint16(k + 2, true) - z;
        if (dx * dx + dz * dz < (2.85 * 256) ** 2) { covered = true; break; }
      }
      if (covered) continue;
      view.setUint16(n, x, true); view.setUint16(n + 2, z, true);
      view.setUint8(n + 4, Math.round(t.height * 5));
      view.setUint8(n + 5, Math.round(t.radius * 10));
      view.setUint8(n + 6, t.spruce ? 0 : 1);
      view.setUint8(n + 7, (x * 73 + z * 31) & 255);
      n += 8;
    }
    return new DataView(bytes.buffer, 0, n);
  };
}

export function townStreets(source: readonly Road[], village: readonly [number, number], low: boolean, origin: readonly [number, number], buildings: readonly Building[] = [], shore?: ShoreRoofs) {
  // Keep the actual asphalt and gravel polygons for yard placement.
  // Props use local metres with south positive, while Lots use northings.
  const driveways: Point[][]=[];
  function driveway(lot: LotPaint) {
    lots.push({...lot,driveway:true});
    driveways.push(lot.ring.map(([e,n])=>[e-village[0],village[1]-n]));
  }
  const lots: LotPaint[] = [], sites: Site[] = [], surfaces: PaintShape[] = [], signs: ObservedRoadSign[] = [];
  const hedges: PlantedTree[] = [];
  const garden: PlantedTree[] = [];
  const turningHeads: Site[] = [];
  const lamps: Lamp[] = [], trees: Planting[] = [], buriedServices = new Set<number>();
  const corner = sydneyCorner(source,village);
  const bend = reevesBend(source,village);
  let granville = false;
  const highwayPosts = new Map<string, Point>();
  const centres = new Map<number,Point[]>();
  const resurfaced = new Set<number>();
  const junctions = new Map<number, NonNullable<Road['sideJunctions']>>();
  const lanes = new Map<number, NonNullable<Road['throughLanes']>>();
  const turnLanes = new Map<number, NonNullable<Road['turnLanes']>>();
  const shoulders = new Map<number, NonNullable<Road['railEdges']>>();
  let westPole: ((e:number,n:number,road:number)=>boolean) | undefined;
  let highwayPole: ((e: number, n: number, road: number) => boolean) | undefined;
  const atPier = new Map<string, Point>();
  const refitted = new Map<string, Point>();
  const hasSydney = !!corner || !!matchPieces(sydney,source);
  const community = fitCourts(source, courts);
  const roads = corner || bend || community ? source.map(r => r === corner?.road ? corner.updated :
    r === bend?.road ? bend.updated : community?.get(r.id) ?? r) : source;
  if (bend) sites.push(bend.clearing);
  if (corner) sites.push(corner.clearing);
  const replacedWalks = new Set<number>();
  const walkOpenings: { road: number; centre: Point; radius: number }[] = [];
  const replacedApproaches = new Set<string>();
  const walls: Solid[] = [];
  const bays: Parked[][] = [];
  let stock: Stockyard|undefined;
  let play: ParkFixtures|undefined,diamond:ParkFixtures|undefined;
  let gate: UnityGate|undefined;
  const clearedTiles = new Set<number>();
  const field = new StreetField(village);
  if (roads.some(r => r.name === 'Reynolds Street' && r.pts.length > 1 &&
    dist(r.pts[0], [628400.01, 5052358.34]) < 1 && dist(r.pts.at(-1)!, [628604.91, 5052792.14]) < 1)) {
    eastEntrance(lots, surfaces, lamps, walls, village, low);
  }
  plazaApproach(buildings,lots);
  const widths = new Map<number, number>();
  const signals = new Map<string, SignalLayout>();
  const paintJunction: StopBar[] = [], trunkJunction: StopBar[] = [];
  const trunkPaint: PaintShape[] = [];
  let checkerPost: Point | undefined;
  const spans: Span[] = [];
  const sidePoles: [Point, Point][] = [];
  const anchoredMoves: [road:number,from:Point,to:Point][]=[];
  const polePlacement = new Map<number, (e: number, n: number) => Point | undefined>();
  // Grass and trees use the same two-metre grid. A mown lawn may
  // still have trees, so the two decisions need separate bits.
  const mown = 1, open = 2;
  const ground = new Map<number, Uint8Array>();
  function flags(e: number, n: number, add = 0) {
    const i = Math.floor(e / 128), j = Math.floor(n / 128), key = i * 65536 + j;
    let cell = ground.get(key);
    if (!cell && add) ground.set(key, cell = new Uint8Array(64 * 64));
    if (!cell) return 0;
    const k = Math.floor((e - 128 * i) / 2) + 64 * Math.floor((n - 128 * j) / 2);
    if (add) cell[k] |= add;
    return cell[k];
  }
  function lawnAt(e: number, n: number, add = false) {
    if (!add && field.walkClear?.(e,n)) return true;
    return (flags(e, n, add ? mown : 0) & mown) !== 0;
  }
  if (!low) mowFrontages(roads, (e,n) => lawnAt(e,n,true));
  function cleared(e: number, n: number) {
    return (flags(e, n) & open) !== 0;
  }
  function clearTree(e: number, n: number) {
    flags(e, n, open);
    const i = Math.floor((e - origin[0]) / 256), j = Math.floor((origin[1] - n) / 256);
    clearedTiles.add(i * 1024 + j);
  }
  const active: { street: Street; pieces: Road[]; pts: Point[]; along: number[]; end: number }[] = [];
  const profiles = community ? [...streets, ...courts] : streets;
  const pair=hasSydney ? westSydneyMatch(roads) : undefined;
  const townEnd=pair && sydneyApron(roads,village);
  if(pair)active.push(pair.match,pair.arm);
  if(townEnd)sites.push(townEnd);
  const bendAndCourt=fitsCrandall(roads,buildings);
  for (const street of hasSydney && !pair ? [...profiles, sydney] : profiles) {
    if(!bendAndCourt && (street===crandall || street===grants))continue;
    const match=matchedStreet(street,roads);
    if(match && (street.name==='Ryans Road' || street.name==='Bourinot Drive' || waterStreet.includes(street))){
      const [r]=match.pieces;
      if(r.kind!==2 || r.halfWidth!==3 || r.washboard || roads.filter(q=>q.id===r.id).length!==1)continue;
    }
    if(match && sideStreets.includes(street) && !fitsSideStreet(street,match.pieces,roads))continue;
    if(match && street===straitview && !fitsStraitview(roads,match.pieces[0],match.pts,buildings))continue;
    if(match && street===nova && !fitsNova(roads,match.pieces[0],buildings))continue;
    if(match)active.push(match);
  }
  const ridge=active.find(a=>a.street.name==='Pine Ridge Drive');
  const mac=active.find(a=>a.street.name==='MacQuarrie Drive');
  const pine=pineRidge(roads,ridge,mac);
  const replacedLines=new Set<string>();
  if(pine && ridge && mac){
    mac.street=pine.mac;
    ridge.street=pine.street;
    replacedLines.add(pine.street.name);
  }
  // The two halves share the same join. Draw both walks together,
  // preserving both native roads if the return moves.
  const harbour=active.filter(a=>waterStreet.includes(a.street));
  const seam=harbour.length===2 ? [harbour[0].pts.at(-1)!,harbour[1].pts[0],harbour[1].pts.at(-1)!] : [];
  if(!seam.length || seam.some(p=>seam.some(q=>dist(p,q)>.001))){
    for(const entry of harbour)active.splice(active.indexOf(entry),1);
    harbour.length=0;
  }
  const viewpoints=harbour.length===2 ? lookouts(roads,buildings,village,surfaces,walls,low) : null;
  const waye=wayeCourt(roads,village);
  if(waye){
    active.push(waye.entry);
    buriedServices.add(waye.loop.id);
    field.turningRing=waye.ring;
    const [west,top,east,bottom]=waye.ring.box;
    field.box[0]=Math.min(field.box[0],west);
    field.box[1]=Math.min(field.box[1],top);
    field.box[2]=Math.max(field.box[2],east);
    field.box[3]=Math.max(field.box[3],bottom);
    sites.push(waye.clearing);
    wayeDetails(lamps,surfaces,lots,driveway,(e,n)=>{clearTree(e,n);lawnAt(e,n,true);},
      (east,north,height,radius,spruce)=>trees.push({east,north,height,radius,spruce}));
  }
  const overpasses = industrialOverpasses(roads,active,field,surfaces,lots,clearTree,lawnAt,
    (east,north,height,radius,spruce)=>trees.push({east,north,height,radius,spruce}));
  const henry=overpasses && henryPaint(roads,field,surfaces,lots,signs,anchoredMoves,refitted,clearTree);
  if(henry)millBanks(garden,village);
  // Only upper Reynolds borders the recreation grounds.
  const recreation = recreationGrounds(active.filter(a=>a.street!==southReynolds), village, low, lots, surfaces, lamps);
  if (recreation) {
    sites.push(recreation.site);
    field.infield = recreation.infield;
    for (let e=628524; e<628912; e+=2) for(let n=5052814; n<5053032; n+=2) {
      if (recreation.clears(e,n)) { lawnAt(e,n,true); clearTree(e,n); }
    }
  }
  const reeves = roads.find(r => r.name==='Reeves Street' && r.correction==='width:Reeves Street' &&
    !r.bridge && r.pts.length && dist(r.pts[0],[628134.69,5052769.62])<1 &&
    dist(r.pts.at(-1)!,[628992.08,5052303.24])<1);
  // The name changes at the junction with Charles MacLean. The rail on
  // the water side carries straight through to Reeves. Link only the
  // two complete profiles and keep each side street's own access check.
  const joins = new Map<number, NonNullable<Road['railContinuation']>>();
  const west = active.find(s=>s.street.name==='Highway 4' && s.street.ends[0][0]===625010.71);
  const town = active.find(s=>s.street.name==='Reeves Street' && s.street.ends[0][0]===626490.4);
  if (west && town && dist(west.pts.at(-1)!,town.pts[0])<.0005 &&
      dist(town.pts[1],[626492.52,5054420.57])<.031) {
    const a=west.pieces[0].id,b=town.pieces[0].id;
    // Use one normal on both sides of the shared end post.
    const [p,q]=town.pts, bearing=Math.atan2(q[0]-p[0],q[1]-p[1]);
    const westBack=roads.find(r=>r.id===a) !== west.pieces[0];
    const townBack=roads.find(r=>r.id===b) !== town.pieces[0];
    joins.set(a,{id:b, start:westBack, side:westBack ? -1 : 1, heading:bearing+(westBack ? Math.PI : 0)});
    joins.set(b,{id:a, start:!townBack, side:townBack ? -1 : 1, heading:bearing+(townBack ? Math.PI : 0)});
  }
  let shopLane:ShopLane|undefined;
  let schoolDrive:number|undefined,campus:[SchoolLane,SchoolLane]|undefined;
  let surveyedLoop=false,serviceGap:Point|undefined;
  const laneways=fitLaneways(roads,field,lots,surfaces,signs,lamps,drive=>{
    schoolDrive=drive;
    provincialWalks(roads,buildings,village,origin,low,(e,n)=>{lawnAt(e,n,true);clearTree(e,n);},surfaces,lamps,garden);
  },point=>{shopLane=point;},(entry,bus)=>{campus=[entry,bus];},point=>{
    // The open bank to the west gives way to trees above the entrance.
    for(let m=11;m<535;m+=1.35){
      const left=m<94 ? -34 : -6.2,right=m<27 ? 8 : 6.4;
      for(let d=left;d<right;d+=1.35){
        const [e,n]=point(m,d);
        lawnAt(e,n,true);
        clearTree(e,n);
      }
    }
    for(let i=0;i<9;i++){
      const [e,n]=point(19.08+i*.75,-10.36+(i%3-1)*.17);
      hedges.push({x:e-village[0],z:village[1]-n,kind:4,seed:i*29,
        radius:.55+i%3*.045,height:.62+i%4*.09,colour:i%2 ? 0x5e7439 : 0x77783d});
    }
  },()=>{surveyedLoop=true;},centre=>{serviceGap=centre;});
  const entrances=town && wilsonEntrances(roads,village,field,signs,surfaces,walls,buildings,driveway,sidePoles,clearTree,hedges,
    (east,north,height,radius,spruce)=>trees.push({east,north,height,radius,spruce}));
  let sydneyAccess: Road['openRange'];
  let brush: PlantedTree[] = [];
  const rails = new Map<number, { start: number; end: number; side: Side; offset: number }[]>();
  const cornerStreet=active.find(a=>a.street.name==='Philpott Street');
  const mainRoad=active.find(a=>a.street.name==='Reeves Street' && a.street.ends[0][0]===627525.81);
  const cornerLanes=cornerStreet && cornerStreet.pieces.length===1
    ? residentialLanes(cornerStreet.street,cornerStreet.pieces[0],cornerStreet.end,
      roads.includes(cornerStreet.pieces[0]),roads) : undefined;
  const joint=mainRoad && cornerStreet && cornerLanes &&
    Math.abs(mainRoad.along[114]-456)<.01 && fitsPhilpottTurn(cornerStreet.pieces[0],mainRoad.pieces[0],roads);
  for (const {street, pieces, pts, along, end} of active) {
    const finish=end+(street.apronExtension??0);
    if (street.underground) for (const piece of pieces) buriedServices.add(piece.id);
    if (street.replacesWalks) for (const piece of pieces) replacedWalks.add(piece.id);
    if (street.throughTaper) replacedApproaches.add(street.name);
    // On the south side of Sydney, leave the bell of the Ryans
    // entrance paved across the join between the two road fields.
    let profile = street.profile;
    const tone=pavementTone(street.name,street.ends[0][0]);
    if(profile && tone)profile={...profile,asphaltTone:tone};
    if(profile && street.name==='Sydney Road' && street.ends[0][0]===628729.5 &&
        active.some(s=>s.street.name==='Ryans Road' && s.street.ends[0][0]===628853.41)){
      profile={...profile, edges:profile.edges.map(row=>row[0]===155 && row[2]===2.56
        ? [row[0],row[1],3.76] : row)};
    }
    const shift=street.name==='Paint Street' && profile && pieces.length===1
      ? paintPath(roads,pieces[0],along,profile) : undefined;
    if(shift)centres.set(pieces[0].id,shift);
    // The two curb returns open into Reeves. Only widen the surface here.
    // The through lanes still follow the narrow approach to the stop line.
    const philpottMouth=street===cornerStreet?.street && joint;
    const sealed=street.name==='Chiavari Close' || street===pine?.street || street.name==='Hillcrest Drive' || street.name==='Hilltop Drive' || street.name==='MacKenzie Crt';
    const western=street===west?.street;
    const north = street===town?.street;
    if (profile) {
      const forward = roads.find(r => r.id === pieces[0].id) === pieces[0];
      // The measured edge may lie inside the original six-metre road,
      // particularly around a grass island or an offset centre line.
      if (sealed) {
        // Keep the original kind and direction of each piece. Do not
        // reclassify the gravel first, or its narrower footprint could
        // survive on the new verge as an unrelated strip of asphalt.
        let first=0;
        for (const p of pieces) {
          const refit=p.kind===3 && p.halfWidth===2.6 ? 3 : p.kind===2 && p.halfWidth===3 ? 2 : undefined;
          field.add(p.pts,along.slice(first,first+p.pts.length),{...profile,refit},
            roads.find(r=>r.id===p.id)===p ? 1 : -1);
          first+=p.pts.length-1;
          if (p.kind===3) resurfaced.add(p.id);
        }
        if(finish>end)field.add([pts.at(-1)!,onLine(finish)],[end,finish],profile,forward?1:-1);
      } else {
        const refit = street.followEdges && pieces[0].kind === 2 && pieces[0].halfWidth === 3;
        const path = bend && pieces[0] === bend.updated &&
          active.some(a => a.street.name === 'Pinecrest Drive') &&
          active.some(a => a.street.name === 'Hemlock Drive')
          ? sydneyTrail(roads,bend.updated,along,profile) : undefined;
        if (path) {
          sydneyAccess = path.openRange;
          field.add(pts.slice(0,path.start+1),along.slice(0,path.start+1),profile,1);
          field.add(pts.slice(path.start),along.slice(path.start),path.profile,1);
        } else if(shift){
          // Replace the narrow original shoulder at the west mouth.
          // Preserve the highway and the farther side-street joins.
          const direction=forward ? 1 : -1;
          field.add(pts.slice(0,23),along.slice(0,23),{...profile,refit:2},direction);
          field.add(pts.slice(22),along.slice(22),profile,direction);
        }else if(philpottMouth){
          // Let the wider through road own the ground past its near curb.
          field.add(pts,along,{...profile,edges:[
            ...profile.edges.filter(row=>row[0]<632.74),[632.74,-5.71,2.82],[634,-5.87,2.93],
            [636,-6.59,3.46],[637,-7.45,4.12],[638,-9,5.48],[638.92,-10.86,8.18],
          ]},forward?1:-1);
        }else if(street!==waye?.entry.street){
          field.add(pts, along, refit ? { ...profile, refit: 2 } : profile, forward ? 1 : -1);
          if(finish>end)field.add([pts.at(-1)!,onLine(finish)],[end,finish],profile,forward ? 1 : -1);
        }
      }
      if (street.name === 'Granville Street') granville = true;
      let from = 0;
      for (const p of pieces) {
        const to = from + p.pts.slice(1).reduce((m, v, i) => m + dist(v, p.pts[i]), 0);
        // Keep the native width outside partial surveys.
        // West Sydney keeps the existing route width and junctions.
        // The offsets below guide both lanes along the measured line.
        if (street!==westSydney && street!==southReynolds && from >= profile.edges[0][0] - 8 && to <= profile.edges.at(-1)![0] + 8) {
          const widthsHere = profile.edges.filter(([m]) => m > from && m < to)
            .map(([, l, r]) => (r - l) / 2);
          for (const m of [from, to]) {
            const [l, r] = edgesAt(profile, m);
            widthsHere.push((r - l) / 2);
          }
          widths.set(p.id, Math.min(...widthsHere));
        }
        from = to;
      }
    }
    if (street.name === 'J D Maclean Cres' && pieces[1]?.kind === 3) {
      // The spur and the turning circle are paved up to the driveways.
      sites.push(pavedSection(pieces[1],village));
      resurfaced.add(pieces[1].id);
    }
    if (street.name === 'MacQuarrie Drive Extension' && pieces[1].kind === 3)
      sites.push(pavedSection(pieces[1],village));
    if (street.name === 'Pine Ridge Drive') {
      if (!pine && pieces[1].kind === 3) sites.push(pavedSection(pieces[1], village));
      // The overhead line ends at the upper subdivision. On the last
      // section, ground cabinets and stand-alone streetlights take over.
      buriedServices.add(pieces[2].id);
      const park=pineRidgeField(village,lamps,lots,roads,buildings,clearTree,low,!!pine);
      sites.push(park.site);
      diamond=park.diamond;
      field.ridgeStone=!!pine;
      if(pine)clearTree(628165,5053295);
      for (let x = 628158; x <= 628320; x += 2) for (let y = 5053244; y <= 5053326; y += 2) lawnAt(x, y, true);
    }
    function onLine(s: number): Point {
      const d = Math.max(0, Math.min(s, finish));
      let i = 1, hi = along.length - 1;
      while (i < hi) {
        const mid = (i + hi) >>> 1;
        if (along[mid] >= d) hi = mid; else i = mid + 1;
      }
      const t = (d - along[i - 1]) / (along[i] - along[i - 1]), a = pts[i - 1], b = pts[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    // Use one road tangent for all offsets in the same row.
    function crossSection(s: number) {
      const p = onLine(s), a = onLine(s - 2), b = onLine(s + 2);
      const length = Math.max(0.001, dist(a, b));
      return (right: number): Point => {
        const k = right / length;
        return [p[0] + k * (b[1] - a[1]), p[1] - k * (b[0] - a[0])];
      };
    }
    function point(s: number, right: number): Point {
      return crossSection(s)(right);
    }
    // The standard section extends three metres each way. Keep the curb, walk and
    // lights at their actual distance from the edge as the road widens.
    if(viewpoints && waterStreet.includes(street))
      harbourEdge(street,point,end,origin,surfaces,lots,lamps,viewpoints.has(street),low);
    function at(s: number, offset: number): Point {
      if (!profile) return point(s, offset);
      const [l, r] = edgesAt(profile, s);
      const right = offset >= 3 ? r + offset - 3 : offset <= -3 ? l + offset + 3
        : l + (r - l) * (offset + 3) / 6;
      return point(s, right);
    }
    if (street.followEdges && profile) {
      // Preserve both endpoints and the existing side road connections.
      // The mapped centre can run through grass between the two arms.
      const junctions = street===crandall ? [256.25]
        : street.name === 'Hemlock Drive' ? [306.5]
        : street.name === 'Embree Island Road' ? [247.92]
        : street.name === 'Macmaster Road' ? [56.7]
        : street.name === 'Hilltop Drive' ? [155,309.7,514.4]
        : street.name === 'MacKenzie Crt' ? [173.7]
        : street.name === 'Ryans Road' ? [109.5]
        : street.name === 'Charles MacLean Road' ? [205.1] : [];
      const points=pts.map((p,i):Point=>{
        const m=along[i];
        if(!i || i===pts.length-1 || m>profile.edges.at(-1)![0])return p;
        const [left,right]=edgesAt(profile,m);
        let tie=end;
        for(const j of junctions) tie=Math.min(tie,Math.max(0,Math.abs(m-j)-3));
        const scale=Math.min(1,m/10,(end-m)/10,tie/8);
        return point(m,scale*(left+right)/2);
      });
      // The last survey point on Grants is on the rim beside the
      // hydrant. End the driving line one station inside the pad.
      if(street===grants)points.pop();
      let start=0;
      for(const road of pieces) {
        const local=points.slice(start,start+road.pts.length);
        centres.set(road.id,roads.find(r=>r.id===road.id)===road ? local : local.reverse());
        start+=road.pts.length-1;
      }
    }
    if (street.name==='Philpott Street') refitted.set('627701.93,5052965.92',at(412.4,-3.93));
    if (street.name === 'MacSween Street') {
      if (pierCrossing(roads, onLine, surfaces, lots, low, village, walls)) {
        // Keep the crossbucks, stop and warning off the wider pavement.
        atPier.set('627495.76,5052553.28', at(31.5,3.88));
        atPier.set('627508.33,5052566.06', at(44.66,-3.94));
        atPier.set('627504.57,5052561.39', at(44.32,-3.94));
        atPier.set('627540.08,5052600.26', at(94.8,-3.95));
      }
      // The park entrance has a red crossing with white bars.
      for (let i=0; i<9; i++) {
        const m = 744.9 + i*1.13;
        band(m,m+.83,3.32,5.4,'brick');
        band(m+.83,m+1.13,3.32,5.4,'white');
      }
    }
    if (profile && street.poleMargin) {
      const margin = street.poleMargin;
      const place = (e: number, n: number): Point | undefined => {
        let d = Infinity, m = 0, offset = 0;
        for (let i = 1; i < pts.length; i++) {
          const x = e - pts[i - 1][0], y = n - pts[i - 1][1], len = along[i] - along[i - 1];
          const dx = (pts[i][0] - pts[i - 1][0]) / len, dy = (pts[i][1] - pts[i - 1][1]) / len;
          const t = Math.min(len, Math.max(0, x * dx + y * dy));
          const d2 = (x - t * dx) ** 2 + (y - t * dy) ** 2;
          if (d2 < d) { d = d2; m = along[i - 1] + t; offset = x * dy - y * dx; }
        }
        if (d > 18 ** 2 || m < profile.edges[0][0] || m > profile.edges.at(-1)![0]) return;
        const [l, r] = edgesAt(profile, m);
        if (offset <= l - margin || offset >= r + margin) return;
        return point(m, offset < 0 ? l - margin : r + margin);
      };
      for (const p of pieces) polePlacement.set(p.id, place);
    }
    function band(a: number, b: number, u: number, v: number, tone: keyof typeof tones, lift = 0, project = at) {
      a = Math.max(a, 0); b = Math.min(finish, b);
      if (a >= b) return;
      const left = Math.min(u, v), right = Math.max(u, v);
      // A long chord cuts the inside of the tight return on Elm.
      const step = low && !street.loopNext ? 4 : 2;
      const count = Math.ceil((b - a) / step);
      for (let i = 0; i < count; i++) {
        const from = a + (b - a) * i / count, to = a + (b - a) * (i + 1) / count;
        surfaces.push({ street: street.name, baseEnd: finish, station: (from + to) / 2,
          colour: 'white', tint: tones[tone], lift,
          points: [project(from, right), project(to, right), project(to, left), project(from, left)] });
      }
    }
    if (street.name==='Pinecrest Drive') {
      // A bicycle and two chevrons at opposing kerbs, one per direction.
      for(const dir of [-1,1]) {
        const m=dir>0 ? 85.37 : 82.4;
        const map=(x:number,y:number)=>at(m+dir*y,dir*(2.34+x*.71));
        const mark=(x:number,y:number,u:number,v:number,w:number)=>{
          const d=w/2/Math.hypot(u-x,v-y),i=(v-y)*d,j=(x-u)*d;
          surfaces.push({street:street.name,baseEnd:end,station:m,colour:'white',tint:tones.white,lift:.03,
            points:[map(x+i,y+j),map(u+i,v+j),map(u-i,v-j),map(x-i,y-j)]});
        };
        for(const y of [.54,1.02])for(const sign of [-1,1])mark(sign*.65,y,0,y+.46,.119);
        const count=low?8:14;
        for(const cx of [-.434,.434])for(let j=0;j<count;j++) {
          const a=j*Math.PI*2/count,b=(j+1)*Math.PI*2/count;
          mark(cx+Math.cos(a)*.31,-.76+Math.sin(a)*.43,cx+Math.cos(b)*.31,-.76+Math.sin(b)*.43,.062);
        }
        for(const [x,y,u,v] of [[-.434,-.76,-.28,-.13],[-.28,-.13,.28,-.13],[.28,-.13,0,-.76],
          [0,-.76,-.434,-.76],[0,-.76,-.31,.041],[.434,-.76,.22,.051],[.22,.051,.44,.051],[-.41,.041,-.19,.041]])
          mark(x,y,u,v,.069);
      }
    }
    if (street.name === 'MacQuarrie Drive Extension' && recreation) {
      // The park walk meets the stripes on one side. The six coloured
      // panels continue over the gravel shoulder into the parking bays.
      const colours = [[.48,.068,.07],[.64,.214,.051],[.79,.656,.094],
        [.158,.357,.074],[.052,.173,.476],[.246,.117,.364]] as const;
      const abutment = (u:number,v:number) => at(451.27+u,v);
      for (let j=0; j<colours.length; j++) {
        const l = 3.12+j*1.31, r = l+1.256;
        surfaces.push({street:street.name, station:451.27, baseEnd:end, colour:'white',
          tint:colours[j],lift:.026,points:[abutment(-1.36,r), abutment(1.36,r),
            abutment(1.36,l), abutment(-1.36,l)]});
      }
      // Painted parking stalls and the wider access aisle at the centre.
      for(const m of [137.8,140.42,143.12,145.85,148.73,150.01,153.82,156.83,159.53]) {
        band(m-.049,m+.049,6.02,12.66,m<145?'white':'yellow',.011,point);
      }
      for(let j=0;j<5;j++){
        const start=6.33+j*1.15;
        band(148.74,150.02,start,start+.083,'white',.019,(s,x)=>point(s,x+.63*(s-148.74)));
      }
      band(150.95,152.65,8.26,10.09,'access',.019,point);
      for(const m of [216.72,451.27]) {
        band(m-1.46,m+1.46,-5.06,-3.01,'concrete',.063);
        band(m-.88,m+.88,-4.13,-3.5,'tactile',.074);
      }
      for(const [m,n] of [[214,221],[446,456]]) {
        for(const t of [m,n])band(t-.056,t+.056,11.2,17.8,'yellow',.04,point);
      }
    }
    for (const [station, right, radius, ...entrances] of street.circles ?? []) {
      // Pave the part beyond the last point without adding a loop to the route.
      if (Math.abs(end - station) > radius) continue;
      // On J D Maclean the mapped centre stops short of the circular pad.
      const centre = point(Math.min(station,end), right);
      if (station > end) {
        const a = pts.at(-2)!, b = pts.at(-1)!;
        const t = (station-end)/dist(a,b);
        centre[0] += t*(b[0]-a[0]);
        centre[1] += t*(b[1]-a[1]);
      }
      const [e,n] = centre;
      const x = e - village[0], z = village[1] - n, extent = radius + 1.5;
      // Ground stops drawing road samples at 11.5 m from the centre.
      // Encode the distance from the rim so it stays in range on wide pads.
      const half = Math.min(9, radius);
      const follow = street.followEdges;
      (follow ? turningHeads : sites).push({
        box: [x - extent, z - extent, x + extent, z + extent], roadField: 'painted', roadPaint: true, maxTexel: 2,
        height: (_x, _z, y) => y,
        surface(u, v, y, level) {
          const d = Math.hypot(u - x, v - z);
          if (d > extent) return null;
          // Where the approach enters the circle, take the deeper
          // pavement sample so a narrow strip cannot cut the pad.
          if (follow) {
            const lane = field.surface(u,v,y,level);
            if (lane && lane.dist - lane.half <= d - radius) return null;
          }
          return { kind: 2, replaceRoad: true, dist: Math.max(0, d - radius + half), half, curb: field.drawCurbs, asphaltTone: profile?.asphaltTone ?? tone };
        },
      });
      for (let i = -radius; i <= radius; i++) for (let j = -radius; j <= radius; j++) {
        if (i * i + j * j <= radius * radius) {
          lawnAt(e + i, n + j, true);
          clearTree(e + i, n + j);
        }
      }
      for (const [bearing, width, reach] of entrances) {
        const a = bearing * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
        const corner = (u: number, v: number): Point => [e + u*s + v*c, n + u*c - v*s];
        const start = radius - 2, w = width / 2;
        driveway({ surface: 1, ring: [corner(start, w), corner(reach, w), corner(reach, -w), corner(start, -w)] });
      }
    }
    for (const [a, b, left, right] of street.openings ?? []) {
      for (let m = a; m <= b; m++) {
        const across = crossSection(m);
        for (let x = left; x <= right; x++) clearTree(...across(x));
      }
    }
    collectSpans(spans, street, point);
    for(const [e,n,m,x] of street.poles ?? []){
      if(street===crandall || street===nova || street===straitview || waterStreet.includes(street))anchoredMoves.push([pieces[0].id,[e,n],point(m,x)]);
      else sidePoles.push([[e,n],point(m,x)]);
    }
    // Keep a continuous hedge on the grade, with separate openings at
    // the drives. Use the game's low shrubs, including their winter shape.
    for(const [from,to,side,setback,height] of street.hedges ?? []) {
      if(from<0 || to>finish || to<=from)continue;
      const count=Math.ceil((to-from)/.92);
      for(let j=0;j<count;j++) {
        const m=from+(j+.5)*(to-from)/count;
        const seed=(Math.round(from*33)+j*73)%256;
        // Fill the base between adjacent crowns, especially on a bank.
        for(const lower of [false,true]){
          const [e,n]=point(m+(lower ? .31 : 0),side*(setback+seed/1600+(lower ? .16 : 0)));
          hedges.push({x:e-village[0],z:village[1]-n,kind:4,seed:lower?(seed+41)%256:seed,
            radius:.91+seed*.00061,height:lower ? height*.86 : height*1.27,
            colour:seed%3===0 ? 0x648148 : 0x51723c});
        }
      }
    }
    roadsideWalls(street, end, point, village, surfaces, walls, low);
    if(street===pine?.street || street===pine?.mac ||
        ['Hemlock Drive','Pinecrest Drive','Hillcrest Drive','Hilltop Drive','MacKenzie Crt','Davis Drive','Charles MacLean Road','Harold Street','Waye Crt','Ryans Road','Bourinot Drive','Straitview Street','Nova Crt','Crandall Drive','Grants Crt'].includes(street.name))
      estateDetails(street.name,point,village,surfaces,walls,low,lamps);
    if (street.name === 'Bernard Street' && dist(onLine(413.9), [628244.9,5052261.4]) < 1) {
      cornerBoards(village, surfaces, walls, low);
    }
    for (const [m, offset] of street.lanterns ?? []) {
      const [east, north] = at(m, offset);
      lamps.push({ east, north, kind: 'plain-lantern', height: 5.7, road: 0 });
    }
    for (const [a, b, l, r, single] of street.centre ?? []) {
      const project = (s: number, x: number) => point(s, l + (r - l) * (s - a) / (b - a) + x);
      for (const c of single ? [0] : [-.115, .115]) band(a, b, c - .06, c + .06, 'yellow', 0, project);
    }
    for (const [a, b] of street.yards ?? []) {
      for (let m = a; m < b; m++) {
        const across = crossSection(m);
        for (let off = -15; off <= 15; off++) lawnAt(...across(off), true);
      }
    }
    for (const [m, offset] of street.lights ?? []) {
      const [east, north] = at(m, offset), [x, y] = at(m, offset + (offset < 0 ? 1 : -1));
      lamps.push({ east, north, kind: offset ? 'straight' : 'twin', height: offset ? 8 : 10.2,
        road: Math.atan2(x - east, y - north) * 180 / Math.PI });
    }
    function post(m: number, offset: number, kind: 'crossing' | 'pennants') {
      const [east, north] = at(m, offset), [x, y] = at(m, 0);
      lamps.push({ east, north, kind, height: kind === 'crossing' ? 6.65 : 6.1,
        road: Math.atan2(x - east, y - north) * 180 / Math.PI });
    }
    for (const m of street.beacons ?? []) {
      post(m + 2, -3.69, 'crossing');
      post(m + 2, 3.69, 'crossing');
    }
    for (const [m, side] of street.banners ?? []) post(m, 4.25 * side, 'pennants');
    for(const [m,offset,height,radius,kind,colour] of street.yardTrees ?? []){
      const [e,n]=point(m,offset);
      garden.push({x:e-village[0],z:village[1]-n,height,radius,kind,colour,yard:true,seed:Math.round(m*139)%256});
    }
    for (const [m, offset, height, radius, spruce] of street.trees ?? []) {
      const [east, north] = point(m, offset);
      trees.push({ east, north, height, radius, spruce });
    }
    // Two irregular rows fill the observed wood edges. Keep paths, foundations,
    // drives and the existing forest clear through the ordinary tree filters.
    for (const [a, b, side, setback, scale] of street.woods ?? []) {
      let seed = Math.trunc(a * 499 + b * 101 + side);
      const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      for (let m = a; m < b; m += 3.9 + 2 * rand()) {
        for (const row of [0, 1]) {
          const [east, north] = point(m + row * 2, side * (setback + row * 4 + rand() * 1.35));
          const height = scale * (.58 + .59 * rand()), spruce = rand() < .62;
          const radius=Math.min(4.8,height*(spruce ? .25 : .44));
          // The bank stops at the mown strip above the ball field.
          if(pine && street===pine.street && east>628162 && east<628180 &&
              north>5053293 && north<5053314)continue;
          // The original row followed the old bend across the open
          // approach. Use the fitted brush up to the end of pavement.
          // Consume the same draws to keep the trees beyond it in place.
          if(pine && pieces[0].id===pine.crandallRoad &&
              (north<pine.pavementEnd[1] || dist([east,north],pine.pavementEnd)<radius+.4))continue;
          trees.push({ east, north, height, radius, spruce });
        }
      }
    }
    const approach = hasSydney && street.name === 'Granville Street' ? sydneyStops : undefined;
    const posts = pine?.crandallRoad===pieces[0].id ? [] : street.signs ?? [];
    for (const [m, travel, kind, offset, text, symbol, colour] of approach ? posts.concat(approach.signs) : posts) {
      const a = onLine(m - travel), b = onLine(m + travel);
      const bearing = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI + 360) % 360;
      const reminder=street.name==='Hillcrest Drive' && text==='NO\nEXIT';
      const plaque=waterStreet.includes(street) && symbol==='narrow-road' ? 'NO\nEXIT' : symbol==='school-bus-ahead' ? '100 m' : reminder ? 'DRIVE\nSLOWLY\nWE LOVE OUR\nCHILDREN' : symbol==='cycle-crossing' ? 'CROSSING' : symbol==='share-road' ? 'NEW' : street.name==='Spruce Street' && symbol==='turn-right' ? 'DO NOT\nLITTER' : undefined;
      signs.push({ road: street.name, at: at(m, travel * offset), bearing, side: 1, kind, exact: true,
        text, symbol, colour, ...(plaque ? {plaque} : {}), ...(reminder ? {size:[.62,.52] as const,bottom:2.04} : {}) });
    }
    let start = 0;
    for (const piece of pieces) {
      const length = piece.pts.slice(1).reduce((d, p, i) => d + dist(p, piece.pts[i]), 0);
      const forward = roads.find(r => r.id === piece.id) === piece;
      if(pieces.length===1 && street.laneSurvey){
        const traffic=street===cornerStreet?.street ? cornerLanes : residentialLanes(street,piece,length,forward,roads);
        if(traffic)lanes.set(piece.id,traffic);
        if(philpottMouth)junctions.set(piece.id,[{station:forward ? length : 0,roads:['Reeves Street']}]);
      }
      if (street===westSydney || street===southReynolds)lanes.set(piece.id,westSydneyLanes(street,length,forward));
      if (north) {
        lanes.set(piece.id, northLanes(length, forward));
        junctions.set(piece.id, northJunctions(length, forward));
      }
      for (const [a, b, side, offset] of street.rails ?? []) {
        const from = Math.max(0, a - start), to = Math.min(length, b - start);
        if (to <= from) continue;
        if (!rails.has(piece.id)) rails.set(piece.id, []);
        rails.get(piece.id)!.push(forward ? { start: from, end: to, side, offset }
          : { start: length - to, end: length - from, side: side === 1 ? -1 : 1, offset });
      }
      // A mapped highway can continue for kilometres beyond the survey.
      // Keep both guardrail heights and contacts on the changing shoulder.
      if (profile && (street.name === 'Highway 4' || street.name === 'Highway 104' || street.name === 'Industrial Park Road')) {
        const here = start, edges = profile.edges;
        const guide = western ? westernLanes(length,forward) : throughLanes(street.name,length,forward);
        if (guide) lanes.set(piece.id,guide);
        const turning = !western && throughLanes(street.name,length,forward,true);
        if (turning) turnLanes.set(piece.id,turning);
        shoulders.set(piece.id, {
          nameAtEdge: western,
          reach: Math.max(piece.halfWidth, ...edges.flatMap(([, l, r]) => [-l, r])),
          at(m, side) {
            const s = here + (forward ? m : length-m);
            if (s < edges[0][0] || s > edges.at(-1)![0]) return side * piece.halfWidth;
            const [l,r] = edgesAt(profile,s);
            return forward ? (side < 0 ? l : r) : (side < 0 ? -r : -l);
          },
        });
      }
      start += length;
    }
    if(philpottMouth){
      // Tie the curb and walk at the stop line to the ends of the
      // measured Reeves strips at 445 m and 464 m.
      const turn=(m:number,w:number):Point=>{
        const right=w>0,d=Math.abs(w)-3,t=(m-632.74)/6,u=1-t;
        const a=at(632.74,w);
        const b=point((right?638.75:637.29)-d,right?2.82+d:-5.71-d);
        const endX=right?627887.5884-.8042*d:627876.1762-.7784*d;
        const endY=right?5053085.8272-.5944*d:5053100.606-.6278*d;
        return [a[0]*u*u+2*b[0]*t*u+endX*t*t,a[1]*u*u+2*b[1]*t*u+endY*t*t];
      };
      const count=low?5:9;
      for(let i=0;i<count;i++){
        const a=632.74+i*6/count,b=632.74+(i+1)*6/count;
        band(a,b,3,3.28,'curb',.06,turn);
        band(a,b,-3.28,-3,'curb',.06,turn);
        band(a,b,3.28,4.88,'concrete',.05,turn);
        lots.push({surface:1,ring:[turn(a,3),turn(b,3),turn(b,4.88),turn(a,4.88)]});
      }
    }
    for (const [side, surface, ...runs] of street.walks) for (const [a, to] of runs) {
      const b=philpottMouth ? Math.min(to,632.74)
        : joint && street===mainRoad.street && side===1 && to===449 ? 445 : to;
      const edge = 3 * side, lip = 3.28 * side;
      band(a, b, edge, lip, 'curb', 0.06);
      if (!low) band(a, b, edge - 0.1 * side, edge, 'edge');
      if (surface === 'curb') continue;
      const material = surface === 'trail' ? 'asphalt' : surface === 'boulevard' ? 'concrete' : surface;
      const inside = surface === 'trail' ? 4.75 * side : surface === 'boulevard' ? (3.28 + (street.vergeWidth ?? 1.32)) * side : lip;
      const outside = inside + (street===pine?.street ? (material==='asphalt' ? 2.94 : 2.24)
        : material === 'asphalt' ? 2.17 : 1.6) * side;
      band(a, b, inside, outside, material, 0.05);
      if (!low && material === 'concrete') {
        for (let m = a + 1.8; m < b - 0.1; m += 1.8) band(m, m + 0.024, inside, outside, 'joint', 0.057);
      }
      if (!low && surface === 'brick') {
        band(a, b, lip + side * .16, lip + side * .23, 'edge', .061);
        band(a, b, outside - side * .21, outside - side * .14, 'edge', .061);
      }
      // The same path clears tall grass and the tree mask.
      for (let m = a; m < b; m += 8) {
        const n = Math.min(b, m + 8);
        const start = inside === lip ? edge : inside;
        lots.push({ surface: 1, ring: [at(m, start), at(n, start), at(n, outside), at(m, outside)] });
      }
    }
    for (const [s, side, width, depth, shift, gravel, tangent] of street.drives) {
      if(north && entrances && (s===249 || s===284))continue;
      // The first driveway on Crandall Road still meets its original
      // garage. Only its apron reaches across the old gravel alignment.
      const edge = pine?.crandallRoad===pieces[0].id && s===36.51 ? 2.16 : 2.85 * side;
      const far = depth * side, w = width / 2;
      if (tangent || 'centreline' in street || street.tangentDrives) {
        // A court can turn more sharply than the driveway is deep.
        // Use one tangent for the far edge so it cannot fold back
        // across itself. Depth stops short of the first fitted wall.
        const a=onLine(s-2), b=onLine(s+2), p=point(s,far), length=dist(a,b);
        if (length<.01) continue;
        const endPoint=(v:number):Point=>[p[0]+v*(b[0]-a[0])/length,p[1]+v*(b[1]-a[1])/length];
        const sill=street.name==='Charles MacLean Road' && s===112.71 ? garageSill(buildings) : undefined;
        const ring=[
          at(Math.max(0,s-w-1),edge),at(Math.min(finish,s+w+1),edge),sill?.[0]??endPoint(shift+w),sill?.[1]??endPoint(shift-w),
        ];
        driveway({surface:gravel ? 2 : 1,ring});
        if(!gravel && street.concreteDrives?.includes(s))
          apronPanels(ring,side,street.name,s,end,low,surfaces);
      } else {
        driveway({ surface: gravel ? 2 : 1, ring: [
          at(s - w - 1, edge), at(s + w + 1, edge), point(s + w + shift, far), point(s - w + shift, far),
        ] });
      }
    }
    if (street.name === 'Granville Street') {
      // The front bays run along the building. The access aisle joins
      // the side parking at an angle and keeps the entrance clear.
      for (const m of [1000,1003,1006,1009,1012,1015,1018,1021]) {
        band(m-.052,m+.052,6.08,11.55,'faded',0,(s,x)=>point(s-.27*(x-6),x));
      }
      for (let m=1001; m<1030; m+=2.94) band(m-.052,m+.052,15.98,21.45,'faded',0,point);
      for (const m of [1033.5,1036.13,1038.76,1041.39,1046.8,1049.51,1052.24,1055.07,1058]) {
        band(m-.052,m+.052,5.79,10.58,'faded',0,point);
      }
      for (let i=0; i<5; i++) band(1046.85,1049.46,5.96+i*.98,6.06+i*.98,'faded',0,point);
      for (const m of [1045.38,1050.94]) band(m-.61,m+.61,6.23,7.53,'access',0,point);
    }
    for (const m of street.crossings) {
      for (let i = 0; i < 7; i++) band(m - 1.45, m + 1.45, i * 0.84 - 2.74, i * 0.84 - 2.3, 'white');
      band(m - 0.88, m + 0.88, 3.38, 4.02, 'tactile', 0.07);
    }
    if (street.name==='Charles MacLean Road') {
      // The stop bar is skew to the centre line at the foot of the hill.
      band(18.02,18.58,-8.03,-4.16,'white',0,(s,x)=>point(s-.3*(x+4.16),x));
    }
    if(street===crandall) {
      bendGardens(garden,village);
      band(12.19,12.63,-5.89,-1.5,'white',.007,point);
      band(314.56,315.01,-1.79,3.11,'white',.007,(m,x)=>point(m+.15*x,x));
      signs.push({road:street.name,at:point(11.68,-7.85),side:1,exact:true,kind:'stop',bearing:140.4,
        streetBlades:[['MACSWEEN ST',53.72],['CRANDALL DR',320.4]]},
        {road:street.name,at:point(315.74,4.58),side:1,exact:true,kind:'stop',bearing:55,
          plaque:'4-WAY',streetBlades:[['CRANDALL DR',55]]},
        {road:street.name,at:point(13.17,7.03),side:1,exact:true,kind:'warning',bearing:321,symbol:'playground',colour:'yellow'},
        {road:street.name,at:point(172.8,-9.31),side:1,exact:true,kind:'warning',bearing:182.8,symbol:'playground',colour:'yellow'});
    }
    if(street===grants) {
      band(8.95,9.39,-5.64,-2.21,'white',.007,point);
      signs.push({road:street.name,at:point(8.25,-7.83),side:1,exact:true,kind:'stop',bearing:324.2,
        streetBlades:[['CRANDALL DR',54.9],['GRANTS CRT',144.2]]});
      const [east,north]=point(67.86,11.63);
      lamps.push({east,north,kind:'curved',height:8.08,road:54.2});
      const bay=endBay(buildings);
      if(bay){
        driveway({surface:1,ring:[point(86.36,9.02),point(85.51,12.89),...bay]});
        // Keep the sight line across the mown strip below the end house.
        clearTree(628071,5053100);
        for(let m=79;m<=94;m+=1.5)for(let x=-12;x<=14;x+=1.5)lawnAt(...point(m,x),true);
      }
      // These drives leave the circle at different angles. The narrow
      // entrance between the two garages continues up the slope.
      for(const corners of [
        [[55.38,-7.48],[60.45,-9.56],[63.99,-21.06],[57.6,-21.06]],
        [[65.09,-10.8],[69.12,-10.85],[72.12,-23.16],[68.22,-23.16]],
        [[75.27,4.76],[74.27,8.43],[85.51,12.89],[86.36,9.02]],
        [[73.5,7.29],[69.84,8.64],[76.3,17.44],[80.22,14.43]],
        [[59.29,5.05],[63.35,6.84],[64.72,19.34],[60.21,19.34]],
      ])driveway({surface:1,ring:corners.map(([m,x])=>point(m,x))});
    }
    if(street===nova){
      courtGardens(garden,village);
      // Keep the zebra on the parent road. The side street has a
      // single stop line on the way out and a short tactile ramp.
      band(10.06,10.49,-5.66,-.78,'white',.007,point);
      band(9.29,10.2,4.88,6.19,'tactile',.069,point);
      signs.push({road:street.name,at:point(10.73,-6.67),exact:true,side:1,kind:'stop',bearing:142.54,
        streetBlades:[['NOVA CRT',322.54]]});
      signs.push({road:'MacSween Street',at:[627738.42,5052748.83],side:1,kind:'warning',
        bearing:224,exact:true,onPole:true,text:'DANGEROUS\nINTERSECTION',size:[.63,.63],bottom:1.83});
      driveway({surface:2,ring:[point(91.21,-2.96),point(92.19,2.15),
        point(100.96,2.16),point(100.96,-5.06)]});
      band(20.64,21.76,5.87,14.13,'paleStone',.03,point);
    }
    if(street===straitview) {
      hillGardens(garden,village);
      // The short apron on Prince continues up the hill beside the
      // sidewalk, stopping at the hedge behind the white gable.
      driveway({surface:1,ring:[point(2.22,8.19),point(1.55,10.94),
        point(21.1,10.12),point(21.04,7.78)]});
      // The sidewalk on Prince crosses obliquely. The white stop line
      // covers only the descending lane.
      const cross=(m:number,x:number)=>point(m-.328*x,x);
      for(const m of [4.61,6.91])band(m-.081,m+.081,-4.12,5.04,'white',0,cross);
      for(const x of [-3.11,-1.77,-.42,.94,2.3,3.65])
        band(4.63,6.89,x-.077,x+.077,'white',0,cross);
      band(7.94,8.46,-4.04,.13,'white',0,cross);
      signs.push({road:street.name,at:point(6.85,-5.65),side:1,exact:true,kind:'stop',bearing:328.8,backNoExit:true,
        streetBlades:[['STRAITVIEW ST',148.8],['PRINCE ST',81.8]]});
    }
    const bars = street.bars ?? [];
    for (const [m, side] of approach ? bars.concat(approach.bars) : bars) band(m - .24, m + .24, 0, 2.94 * side, 'white');
    if (bend && pieces[0] === bend.updated) {
      if (sydneyAccess) brush = trailBrush(point,village);
      sydneyPaths(lots, surfaces);
      band(11.88,12.33,-6.13,-1.17,'white',0,point);
    }
    if(street===westSydney)westSydneyCrossings(point,band);
    if (street === sydney || street===westSydney) {
      for (const m of [7.1, 9.8]) band(m - .105, m + .105, -3, 3, 'white');
    }
    // On a skew junction the two ends of a painted line land at
    // different stations. Follow the curb at each end.
    for (const [m, gap, skew = 0] of street.pairs ?? []) {
      const across = (s: number, v: number) => at(s + skew * v / 6, v);
      for (const s of [m - gap / 2, m + gap / 2]) band(s - .105, s + .105, -3, 3, 'white', 0, across);
    }
    for (const m of [...street.ladders ?? [], ...street.hatched ?? []]) {
      for (const s of [m - 1.25, m + 1.25]) band(s - .09, s + .09, -3, 3, 'white');
      const [l, r] = profile ? edgesAt(profile, m) : [-3, 3];
      if (street.hatched?.includes(m)) {
        // Diagonal hatching between the two white lines. Keep the first
        // and last strokes within the actual edges of the crossing.
        const runs = Math.max(1, Math.round((r - l) / 2.15));
        const skew = (s: number, v: number) => at(s, v + .64 * (s-m));
        for (let i = 0; i < runs; i++) {
          const x = runs === 1 ? 0 : -2.1 + 4.2 * i / (runs - 1);
          band(m - 1.25, m + 1.25, x - .067, x + .067, 'white', 0, skew);
        }
        continue;
      }
      const count = Math.round((r - l) / .9);
      for (let i = 0; i < count; i++) {
        const x = (i + .5) * 6 / count - 3, w = .67 / count;
        band(m - 1.25, m + 1.25, x - w, x + w, 'white');
      }
    }
    for (const m of street.zebras ?? []) {
      const [l, r] = profile ? edgesAt(profile, m) : [-3, 3];
      const count = Math.max(2, Math.round((r - l) / 1.24));
      for (let i = 0; i < count; i++) {
        const x = l + (i + .5) * (r - l) / count;
        // The uphill crossing follows the oblique line of Queen.
        const shift = street.name === 'Industrial Park Road' ? .25*x :
          street.name === 'Pitt Street' && m === 328.29 ? -.28 * x : 0;
        band(m + shift - 1.44, m + shift + 1.44, x - .31, x + .31, 'white', 0, point);
      }
    }
    for (const [a, b] of street.medians ?? []) {
      band(a, b, -1.18, 1.18, 'curb', .085, point);
      band(a + .32, b - .32, -.95, .95, 'median', .1, point);
    }
    for (const [a, b, line] of street.lanes ?? []) {
      for (let m = a; m < b; m += 9) band(m, Math.min(m + 3, b), line - .06, line + .06, 'white', 0, point);
    }
    const arrow = (m: number, offset: number, travel: Side, turn: Side | 0, through = false) => {
      const patch = (vertices: Point[]) => surfaces.push({ street: street.name, station: m, baseEnd: end,
        colour: 'white' as const, tint: tones.white, points: vertices.map(([s, x]) => point(m + s * travel, offset + x * travel)) });
      const tip = turn && !through ? .04 : 1;
      patch([[-2.25, .14], [tip, .14], [tip, -.14], [-2.25, -.14]]);
      if (!turn || through) patch([[.81, .61], [2.22, 0], [.81, -.61]]);
      if (!turn) return;
      const bend = (vertices: Point[]) => patch(turn === 1 ? vertices : vertices.map(([s, x]): Point => [s, -x]).reverse());
      // Each bend is a strip of convex quads. The two edges must not
      // cross when the arrow is mirrored or joined to a straight shaft.
      const outer: Point = through ? [.5,.14] : [.43,.02];
      if (through) bend([[-.12,.14], [.28,.24], outer]);
      else bend([[.04,.14], [.28,.24], outer, [.04,-.14]]);
      bend([[.28,.24], [.49,.44], [.73,.3], outer]);
      bend([[.49,.44], [.56,.66], [.84,.66], [.73,.3]]);
      bend([[.19,.66], [.71,1.35], [1.23,.66]]);
    };
    for (const [m, offset, travel] of street.leftTurns ?? []) arrow(m, offset, travel, -1);
    if (street.name === 'Reeves Street' && street.throughTaper) {
      // The approach has grass islands between the asphalt entrances.
      for (const [a, b, near, far] of [[653, 689, 10.1, 25], [753, 768, 11.5, 22.8], [795, 817, 11.5, 23]]) {
        lots.push({ surface: 0, ring: [point(a, near), point(b, near), point(b, far), point(a, far)] });
      }
      // The centre shifts across the road at the two turn pockets. The hatched
      // separator changes direction just beyond the MacSween crossing.
      const stripe = (a: number, b: number, from: number, to: number, width = .12) => {
        const project = (s: number, off: number) => point(s, off + from + (s - a) / (b - a) * (to - from));
        band(a, b, -width / 2, width / 2, 'yellow', 0, project);
      };
      for (const offset of [-.125, .125]) {
        stripe(559, 609, offset, offset);
        stripe(609, 625, offset, offset - 2.32);
        stripe(625, 649, offset - 2.32, offset - 2.32);
        stripe(667, 713, offset + .48, offset + .48);
      }
      stripe(713, 731, .61, .61); stripe(713, 731, .35, -3.05);
      stripe(731, 773, .61, .61); stripe(731, 773, -3.05, -3.05);
      stripe(773, 826, .61, -1.02); stripe(773, 826, -3.05, -1.27);
      stripe(826, 865, -1.27, -1.27); stripe(826, 865, -1.02, -1.02);
      for (let m = 732; m < 803; m += 4.3) {
        const k = Math.min(1, Math.max(0, (m - 773) / 53));
        stripe(m, m + 1.5, -2.95 + 1.81 * k, .52 - 1.64 * k, .29);
      }
      band(733, 740, -2.98, .56, 'yellow', 0, point);
      band(779, 865, 1.26, 1.41, 'white', 0, point);
      band(800, 865, 4.49, 4.63, 'white', 0, point);
      for (const m of [797, 816, 837, 857]) {
        arrow(m, 2.94, 1, 0); arrow(m, 5.89, 1, 1);
      }
      band(864.4, 864.86, -1, 7.5, 'white', 0, point);
    }
    if (north) {
      northMarkings(point, band, arrow);
      // These lines belong to Granville. Their old end posts are in the
      // outside lanes once Reeves is restored to four lanes.
      sidePoles.push([[627497.178, 5053386.262], point(1518, 12.2)],
        [[627453.569, 5053510.665], point(1384, -11.45)]);
      // Retaining blocks hold back the slope on the water side of the bend.
      // Each segment has the same ends for the two visible faces and the solid.
      const height = (m: number) => Math.max(.3, Math.min(3.08, (m - 1168) * .155, (1229 - m) * .22 + .68));
      for (let station = 1168; station < 1229; station += 2) {
        const m = station, n = Math.min(1229, m + 2);
        const a = point(m, 10.65), b = point(n, 10.65), c = point(n, 11.02), d = point(m, 11.02);
        const h = height(m), k = height(n);
        const left = { road: point(m, 7.25), face: a, back: d, top: h };
        const right = { road: point(n, 7.25), face: b, back: c, top: k };
        const face = (points: Point[], heights: number[], tint: PaintShape['tint']) =>
          surfaces.push({ street: street.name, baseEnd: end, station, points, heights, tint, colour: 'white',
            foot: points.map(p => p === a || p === d ? left : right) });
        const courses = low ? 1 : 12;
        for (let row = 0; row < courses; row++) {
          const bottom = (top: number) => row === 0 ? -.45 : Math.min(top, row * .26);
          const upper = (top: number) => Math.min(top, (row + 1) * 3.12 / courses);
          if (bottom(h) === h && bottom(k) === k) break;
          face([a, a, b, b], [bottom(h), upper(h), upper(k), bottom(k)], row % 2 ? tones.paleStone : tones.stone);
        }
        face([d, c, c, d], [-.45, -.45, k, h], tones.stone);
        face([d, c, b, a], [h, k, k, h], tones.cap);
        const [e, north] = point((m + n) / 2, 10.835);
        walls.push({ x: e - village[0], z: village[1] - north, half: dist(a, b) / 2 + .025,
          halfWidth: .185, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) });
      }
    }
    if(pine && street===pine.street){
      // The return beside the uphill ramp is the lamp itself.
      clearTree(628365,5053630);
      pine.install(point,village,field,sites,centres,signs,band,anchoredMoves,spans,lots);
    } else if(pine && street===pine.mac){
      band(177.92,178.44,.79,6.15,'white',0,point);
      band(199.76,200.26,-4.59,.25,'white',0,point);
    } else if (street.name === 'Pine Ridge Drive') {
      for (const m of [562, 565.2]) band(m - .09, m + .09, -3, 3, 'white');
      for (const m of [555.2, 571.8]) band(m - .82, m + .82, 3.35, 4.01, 'tactile', .071);
    }
    function stopBar(m: number, travel: Side, left: number, right: number, bars = paintJunction) {
      // Paint and traffic share the cross section. The stopping band spans
      // the incoming lanes only, including the outer lane on Trunk 4.
      const first = surfaces.length;
      band(m - .24, m + .24, left, right, 'white', 0, point);
      // Wait for all three connected approaches before drawing the bars.
      if (bars === trunkJunction) trunkPaint.push(...surfaces.splice(first));
      const [east, north] = point(m, (left + right) / 2);
      const a = onLine(m + travel * 2), b = onLine(m - travel * 2), len = dist(a, b);
      bars.push({ road: street.name, east, north, dx: (b[0] - a[0]) / len,
        dz: (a[1] - b[1]) / len, halfWidth: (right - left) / 2 });
    }
    if (street.name==='MacIntosh Ave' || street.name==='MacInnis Road')
      tradeYards(street.name,roads,buildings,village,lots,surfaces,bays,walls,clearTree);
    if (street.name==='Unity Drive' && Math.abs(end-196.4)<.25 &&
        dist(onLine(169.24),[629613.03,5052163.29])<.25 &&
        openSite(roads.filter(r=>r.id!==pieces[0].id),buildings,629613.03,5052163.29,0,6,6)) {
      gate=trainingGate(point,village,low);
      unityLot(roads,buildings,point,village,lots,bays);
      for(const [m,x] of [[169.24,-4.84],[169.24,4.36],[165.82,-5.89]]) {
        const [e,n]=point(m,x);
        walls.push({x:e-village[0],z:village[1]-n,half:.081,halfWidth:.081,heading:0});
      }
    }
    if (street.name==='Queen Street Extension' && 'centreline' in street) {
      stock=stockyard(roads,buildings,village,lots,surfaces,lamps,walls,bays,clearTree);
    }
    if (street.name === 'Kennedy Street' && Math.abs(end-450.1)<1) {
      courthouseLots(buildings, lots, surfaces, walls, lamps, village, bays);
    }
    if (reeves && street.name === 'Pitt Street' && Math.abs(end-579.09)<1) {
      // Join the six-metre opening of the original walk to the wider
      // crossing. The two ramps end at the existing sidewalk joints.
      walkOpenings.push({road:reeves.id,centre:point(568.4,0),radius:6.6});
      // Carry the asphalt past the two old corners of the narrower
      // entrance and meet the surface of the through lanes.
      lots.push({surface:1,ring:[point(563,-6.39),point(569,-6.53),point(573,-9.13),
        point(574,10.75),point(568,6.48),point(563,6.11)]});
      for (const side of [-1,1]) {
        const tie: Point[] = side<0
          ? [[628133.93,5052756.15],[628132.84,5052755.12]]
          : [[628153.68,5052739.34],[628153,5052738.33]];
        const lip = side<0 ? -6.64 : 6.54;
        const pad = side<0 ? -9.53 : 9.32;
        const upper=point(569.61,lip), lower=point(567.14,lip);
        surfaces.push({street:street.name,station:568.4,baseEnd:end,colour:'white',tint:tones.concrete,
          points:side<0 ? [upper,tie[0],tie[1],lower] : [lower,tie[1],tie[0],upper],heights:[.02,.146,.146,.02]});
        band(564.9,568.19,lip,pad,'concrete',.059,point);
        band(567.62,569.11,lip+.19*side,lip+.78*side,'tactile',.082,point);
      }
      const bars: StopBar[] = [];
      for (let m=517; m<544; m+=9) band(m,m+3.6,1.34,1.50,'white',0,point);
      band(545,561.9,1.34,1.50,'white',0,point);
      for (const m of [545.06,558.91]) {
        arrow(m,-.44,1,0);
        arrow(m-.58,-.44,1,-1);
        arrow(m,3.62,1,1);
      }
      // The turn lane reaches further forward. Both bars belong to
      // the same signal phase and use the normals of the painted lines.
      stopBar(562.08,1,-2.06,1.42,bars);
      band(562.08,565.88,1.34,1.50,'white',0,point);
      stopBar(565.88,1,1.42,6.17,bars);
      for (const m of [566.96,569.45]) band(m-.095,m+.095,-3,3,'white');
      pittLots(buildings, lots, surfaces, walls, lamps, village, bays);
      const civic=civicEntrance(roads,field,village,lots,surfaces,walls,lamps,bays,lawnAt,clearTree,trees,surveyedLoop);
      if (civic) {
        walkOpenings.push({road:reeves.id,centre:civic.centre,radius:7.6});
        widths.set(civic.mouth,4.33);
        widths.set(civic.drive,3.91);
      }
      signals.set('reeves-pitt',{...observed.junctions['reeves-pitt'],stopBars:bars,
        exit:civic ? {...civic.bar,road:civic.mouth,phase:1} : undefined});
    }
    if (street.name==='Hiram Street') {
      stationMast(village,surfaces,walls);
      // Lines along the two edges of the truck apron run toward the
      // outside piers. Stop short of the drain and sidewalk.
      const apron = (m:number,x:number) => point(m,x+.022*(m-411));
      for (const m of [402.79,423.98]) band(m-.059,m+.059,5.74,20.8,'yellow',0,apron);
    }
    if (street.name === 'Industrial Park Road') {
      industrialApproach(point,band,arrow,!!overpasses);
      stopBar(664.34,1,1.04,9.27,trunkJunction);
      highwayPosts.set('629030.89,5052256.38',point(672.52,12.81));
      checkerPost = point(671.57,12.47);
    }
    if (street.name === 'Highway 104') {
      oneOhFour(point,band);
      // No distribution poles follow this section. The transmission lines
      // cross the road. Keep the other ends of this long road untouched.
      const id = pieces[0].id;
      highwayPole = (e,n,road) => road === id && n > 5052216 && n < 5053350 && e > 630045 && e < 630310;
    }
    if (street.name === 'Highway 104 EB Exit 43 On Ramp') exitRamp(point,band);
    if (western) {
      westernTrunk(point,band);
      // There is one power run between the trunk road and the
      // parallel street. The second row was standing in traffic.
      const trunk=pieces[0].id;
      westPole=(e,n,road)=>road===trunk && e>626352 && e<626503 && n>5054432 && n<5054650;
    } else if (street.name === 'Highway 4') {
      trunkFour(point,band,arrow);
      stopBar(11.21,-1,-2.42,1.35,trunkJunction);
      for (const m of [1070, 1073, 1096, 1099]) band(m - .09, m + .09, -3, 3, 'white');
      stopBar(1064, 1, -4.88, 6.53);
      stopBar(1103, -1, -9.12, -.87);
      highwayPosts.set('629106.44,5052339.92',at(105,4.7));
      highwayPosts.set('629917.59,5053341.37',at(1462,4.24));
      highwayPosts.set('629921.49,5053367.07',at(1488,-4.53));
      highwayPosts.set('629922.84,5053376.98',at(1498,-5.04));
    }
    if (street.name === 'Paint Street') {
      supplyCourt(lots, surfaces, walls, village);
      // The left turn uses the middle of the three lanes. The final white
      // divider is solid, with a combined through/right arrow on its far side.
      band(1383, 1489, -2.84, -2.69, 'yellow', 0, point);
      band(1463, 1489, .97, 1.11, 'white', 0, point);
      for (const m of [1458.6, 1482.3]) {
        arrow(m, -.77, 1, -1);
        arrow(m, 3.41, 1, 0);
        arrow(m - .52, 3.41, 1, 1);
      }
      stopBar(1489, 1, -2.76, 5.86);
      for (const m of [1492, 1495]) band(m - .1, m + .1, -3, 3, 'white');
    }
    if (street.name === 'Tamarac Drive') {
      stopBar(16, -1, -8.12, -1.24);
      // Phase zero follows Trunk 4. The other pair faces Paint and Tamarac.
      signals.set('paint-tamarac-trunk4', {
        stopBars: paintJunction,
        facing: { E: 21.1, W: 200.9, S: 109.8, N: 288.3 },
        poles: [
          { east: 629785.5, north: 5053000.7, height: 6.3, heads: [], pedestrians: ['S', 'W'], arm: { toward: 'W', length: 7.8, head: 'S' } },
          { east: 629807.9, north: 5052992.4, height: 6.3, heads: ['S'], pedestrians: ['N', 'W'], arm: { toward: 'N', length: 8.4, head: 'W' } },
          { east: 629804.4, north: 5052974, height: 6.3, heads: ['W'], pedestrians: ['N', 'E'], arm: { toward: 'E', length: 8.1, head: 'N' } },
          { east: 629779.8, north: 5052979.8, height: 6.3, heads: ['N'], pedestrians: ['S', 'E'], arm: { toward: 'S', length: 8, head: 'E' } },
        ],
      });
      signs.push({ road: street.name, at: point(24, -9.55), bearing: 109, kind: 'island-board', side: 1, exact: true });
      // The turn pocket faces Trunk 4. The north end of Oak has a painted
      // pedestrian corridor across Tamarac and bars on both approaches.
      for (const m of [10, 13, 442, 444.4]) band(m - .1, m + .1, -3, 3, 'white');
      band(17, 36, -4.77, -4.6, 'white', 0, point);
      for (let m = 40; m < 67; m += 7) band(m, m + 3.4, -4.77, -4.60, 'white', 0, point);
      for (const [a, b] of street.medians!) band(a, b, -1.47, -1.36, 'yellow', 0, point);
      band(987, 1157, -.06, .06, 'faded', 0, point);
      for (const m of [36, 56]) {
        const arrow = (pts: Point[]) => surfaces.push({ street: street.name, station: m,
          baseEnd: end, colour: 'white', points: pts.map(([d, v]) => point(m + d, v)) });
        band(m - 1.6, m + 1.3, -6.64, -6.36, 'white', 0, point);
        arrow([[-2.3, -6.5], [-1.25, -5.95], [-1.25, -7.05]]);
        band(m - .5, m + 1.3, -3.4, -3.12, 'white', 0, point);
        band(m - .6, m - .32, -3.26, -2.6, 'white', 0, point);
        arrow([[.13, -2.64], [-1.06, -2.64], [-.46, -1.85]]);
        band(m + .35, m + .58, -7.02, -6.4, 'white', 0, point);
        arrow([[-.04, -6.97], [.94, -6.97], [.45, -7.65]]);
      }
      if (!low) for (const s of [820, 824, 830, 838, 844, 853, 864, 870, 879, 883, 890, 901, 908, 921, 927, 941, 952]) {
        const u = s % 3 === 0 ? 1.58 : -1.83;
        band(s, s + 1.4 + (s % 4) / 2, u - .6, u + .45, 'patch', .006, point);
      }
    }
    if (!low) for (const [s, side] of street.grates) {
      band(s - 0.33, s + 0.33, 2.51 * side, 3 * side, 'iron', 0.015);
      for (let i = 0; i < 6; i++) band(s - 0.27 + i * 0.1, s - 0.22 + i * 0.1, 2.56 * side, 2.95 * side, 'slot', 0.021);
    }
  }
  if (community && active.some(({street})=>street.name==='Gillis Cres')) {
    const other=roads.filter(r=>!community.has(r.id));
    if (openSite(other,buildings,629093,5052190,0,12,11) &&
        openSite(other,buildings,629102,5052149,0,2,2)) {
      play=new ParkFixtures(village,low,'island');
      play.gillis();
      // Wood chips, the bench pad and gravel at the bin on Trainor.
      lots.push({surface:2,ring:[[629082.3,5052185.46],[629100.94,5052178.44],
        [629102.94,5052186.68],[629084.52,5052193.09]]});
      lots.push({surface:1,ring:[[629094.26,5052196.6],[629096.49,5052195.73],
        [629097.69,5052199.42],[629095.58,5052200.13]]});
      lots.push({surface:2,ring:[[629103.84,5052154.47],[629099.59,5052150.09],
        [629103.17,5052147.34],[629107.13,5052152.61]]});
    }
  }
  if (bend) walkOpenings.push({road:bend.reeves.id,centre:[628731.95,5052483.44],radius:7.3});
  if (reeves && serviceGap) walkOpenings.push({road:reeves.id,centre:serviceGap,radius:3});
  if (Number.isFinite(field.box[0])) sites.push(field, ...turningHeads);
  const surveyedRoads=new Set(active.map(({street})=>street.name));
  if (shore) {
    const aprons: LotPaint[]=[];
    shoreAprons(surveyedRoads,buildings,shore,village,aprons,sites);
    for (const apron of aprons) driveway(apron);
  }
  // The two approaches and deck must agree. Skip the change on another
  // bridge or a land release with a different crossing.
  const approachEnds: Point[] = [[627514.01, 5053372.14], [627525.81, 5053356.94]];
  const crossing = roads.filter(r => r.name === 'Reeves Street' && r.bridge && r.kind === 1
    && r.pts.length >= 2 && approachEnds.every(end => Math.min(dist(end, r.pts[0]), dist(end, r.pts.at(-1)!)) < 1));
  if (crossing.length === 1 && approachEnds.every(end => roads.some(r => widths.has(r.id)
    && (dist(end, r.pts[0]) < 1 || dist(end, r.pts.at(-1)!) < 1)))) {
    const deck = crossing[0];
    widths.set(deck.id, 7.55);
    const length = deck.pts.slice(1).reduce((d,p,i)=>d+dist(p,deck.pts[i]),0);
    lanes.set(deck.id, [[0,1.65,1.65],[length,1.65,1.65]]);
    junctions.set(deck.id, [{station:0,roads:['Reeves Street']},{station:length,roads:['Reeves Street']}]);
  }
  const link = granville && widths.has(crossing[0]?.id)
    ? granvilleLink(roads,village,field,surfaces,signs,walls,sidePoles,buildings) : undefined;
  const barriers = link ? new ShoreBarriers(village,low,walls,link.bar) : undefined;
  const trunkLights = reevesLights(roads,field,surfaces,lots,signs,trunkJunction);
  const turns = trunkLights && reevesTurns(roads,field,surfaces,signs,anchoredMoves);
  // Only the active survey supplies the matching rail and lane paint.
  // A second road in either direction invalidates that survey.
  const arrival = turns && reeves && active.some(s=>s.street.pavement==='lane-paint' &&
    s.pieces[0]===reeves) ? reevesApproach(roads,reeves,field,surfaces,lots,clearTree) : undefined;
  if (trunkLights) {
    surfaces.push(...trunkPaint);
    if(arrival)reevesBanks(garden,village);
    signals.set('reeves-trunk4',trunkLights);
    // Low grass on both splitter islands. Remove the procedural trees
    // growing in front of the lights and between the two crossing ramps.
    for (let e=629007; e<629047; e++) for (let n=5052247; n<5052289; n++) {
      if (Math.hypot(e-629035,n-5052275)<13 || Math.hypot(e-629022,n-5052257)<12) {
        clearTree(e,n);
        lawnAt(e,n,true);
      }
    }
  }
  if (paintJunction.length !== 4) signals.delete('paint-tamarac-trunk4');
  function movePoles(poles: readonly { x: number; y: number; road: number }[], prior: readonly PoleMove[] = []) {
    const moved = prior.filter(p => !replacedWalks.has(poles[p.index]?.road));
    const placed = new Set(moved.map(p => p.index));
    // Match the road as well as the original peg. Both loops and rail
    // lines can have a pole at a shared location or an old split.
    for(const [road,from,to] of anchoredMoves){
      const fits=(p:typeof poles[number])=>p.road===road && Math.hypot(p.x-from[0],p.y-from[1])<.021;
      const index=poles.findIndex(fits);
      if(index<0 || placed.has(index) || poles.some((p,i)=>i>index && fits(p)))continue;
      const {x,y}=poles[index];
      moved.push({index,from:[x,y],to});
      placed.add(index);
    }
    poles.forEach(({ x, y, road }, index) => {
      if (placed.has(index)) return;
      const to = overpasses?.pole(x,y) ?? sidePoles.find(([a]) => Math.abs(x - a[0]) < .25 && Math.abs(y - a[1]) < .25)?.[1]
        ?? polePlacement.get(road)?.(x, y);
      if (to) moved.push({ index, from: [x, y], to });
    });
    return moved;
  }
  function withRoadSigns(known: readonly ObservedRoadSign[]) {
    // The waterfront park does not have a stop in the through lane. Keep
    // the two signs on Prince. At wider intersections, place the posts on
    // the verge using the survey instead of the old three-metre offset.
    if (!granville && !atPier.size && !highwayPosts.size && !refitted.size && !overpasses) return [...known, ...signs];
    const adjusted: ObservedRoadSign[] = [];
    for (const entry of known) {
      const fitted=refitted.get(entry.at.join(','));
      if (fitted) { adjusted.push({...entry,at:fitted,exact:true}); continue; }
      if (overpasses && entry.road==='Industrial Park Road') {
        const replacement = overpasses.sign(entry);
        if (replacement) { adjusted.push(replacement); continue; }
      }
      if (entry.road === 'Highway 4' || entry.road === 'Industrial Park Road') {
        const at = highwayPosts.get(entry.at.join(','));
        // The guide and the lower checker share the old centre-line pin.
        // Both face drivers on Reeves. The checker is under the right edge.
        if (at && checkerPost && entry.road === 'Industrial Park Road' && entry.symbol === 'checker') {
          adjusted.push({...entry, at:checkerPost, bearing:131, exact:true, bottom:.88, size:[.77,.77]});
        } else if (at && entry.road === 'Industrial Park Road' && entry.kind === 'guide') {
          adjusted.push({...entry, at, bearing:131, exact:true, size:[2.51,1.86], bottom:1.95,
            text:"← St. Peter's\n← Sydney\nPoint Tupper →\nIndustrial Park Rd →"});
        } else adjusted.push(at ? { ...entry, at, exact: true } : entry);
        continue;
      }
      if (entry.road === 'MacSween Street') {
        const at = atPier.get(entry.at.join(','));
        const bottom = entry.kind === 'stop' ? .94 : entry.bottom;
        adjusted.push(at ? { ...entry, at, exact:true, bottom } : entry);
        continue;
      }
      if (!granville || entry.road !== 'Granville Street') { adjusted.push(entry); continue; }
      const [e,n] = entry.at;
      if (entry.kind === 'stop' && e === 627238.35 && n === 5053181.99) continue;
      const at: Point | undefined =
        e === 628119.58 && n === 5052138.57 ? (hasSydney ? [628161.38,5052128] : [628118.92,5052133.44]) :
        e === 627746.62 && n === 5052341.54 ? [627745.99,5052330.71] :
        e === 628632.19 && n === 5051904.35 ? [628641.87,5051889.15] :
        e === 628169.06 && n === 5052131.46 ? [628169.1,5052126.32] :
        e === 627716.61 && n === 5052379 ? [627711.24,5052374.86] :
        e === 628061.73 && n === 5052149.9 ? [628060.3,5052144.34] :
        e === 627431.85 && n === 5052785.54 ? [627427.02,5052782.32] :
        undefined;
      adjusted.push(at ? { ...entry, at, exact:true } : entry);
    }
    return [...adjusted, ...signs];
  }
  function applyToRoads(lines: Road[]) {
    for (let i = 0; i < lines.length; i++) {
      if (bend && lines[i].id === bend.road.id) lines[i] = {
        ...lines[i], pts:bend.updated.pts, ...(sydneyAccess ? {openRange:sydneyAccess} : {}),
      };
      if (corner && lines[i].id === corner.road.id) lines[i] = { ...lines[i], pts:corner.updated.pts };
      const service=laneways.get(lines[i].id);
      if(service && lines[i].name===null && lines[i].kind===4)
        lines[i]={...lines[i],pts:service.pts,halfWidth:service.half};
      if(entrances && lines[i].id===entrances.id)lines[i]={...lines[i],pts:entrances.pts,halfWidth:3.24};
      if(entrances && lines[i].id===entrances.hill)lines[i]={...lines[i],railEdges:entrances.edges};
      if(waye && lines[i].id===waye.loop.id && lines[i].name===waye.loop.name){
        lines[i]={...lines[i],pts:waye.points};
      }
      const lane = community?.get(lines[i].id);
      if (lane && lines[i].kind === 4 && lines[i].name === lane.name) {
        lines[i] = { ...lines[i], kind:lane.kind, pts:lane.pts };
      }
      if(resurfaced.has(lines[i].id))lines[i]={...lines[i],kind:2};
      const centre=centres.get(lines[i].id);
      if(centre)lines[i]={...lines[i],pts:centre};
      const width = widths.get(lines[i].id);
      if (width) lines[i] = { ...lines[i], halfWidth: width,
        ...(replacedWalks.has(lines[i].id) && lines[i].taper ? { taper: undefined } : {}) };
      const railEdges = shoulders.get(lines[i].id);
      if (railEdges) lines[i] = { ...lines[i], railEdges, throughLanes:lanes.get(lines[i].id), turnLanes:turnLanes.get(lines[i].id) };
      else if (lanes.has(lines[i].id)) lines[i] = { ...lines[i], throughLanes:lanes.get(lines[i].id),
        sideJunctions:junctions.get(lines[i].id) };
      if (overpasses) lines[i] = overpasses.fit(lines[i]);
      if(henry)lines[i]=henry(lines[i]);
      if (link && lines[i].id===link.closed) lines[i] = {...lines[i],openRange:link.access};
      const route = link?.drivers.get(lines[i].id);
      if (route!==undefined) lines[i] = { ...lines[i], tourRoute:route,
        startDirection:link?.directions.get(lines[i].id) };
      if (turns) lines[i] = turns(lines[i]);
      const continuation=joins.get(lines[i].id);
      if(continuation!==undefined)lines[i]={...lines[i],railContinuation:continuation};
      const road = lines[i], spans = rails.get(road.id);
      if (!spans) continue;
      const railOffset = { ...road.railOffset }, guardrailRuns = [...(road.guardrailRuns ?? [])];
      if (road.correction === 'width:Reeves Street') {
        railOffset[1] = 9.35;
        railOffset[-1] = 9.35;
      }
      for (const { start, end, side, offset } of spans) {
        if (!railEdges) railOffset[side] = offset;
        if (!guardrailRuns.some(r => r.start === start && r.end === end && r.side === side)) {
          guardrailRuns.push({ start, end, side, posts: 'metal' });
        }
      }
      if(arrival && arrival.id===road.id) {
        delete railOffset[1];
        lines[i]={...road,railOffset,guardrailRuns,railEdges:arrival.shoulder};
      }else lines[i] = { ...road, railOffset, guardrailRuns };
    }
  }
  const extend=addSupports.bind(null,spans);
  let schoolPoles:ReturnType<typeof schoolParking>;
  const addMeasured: typeof extend = (poles,moves,skip) => {
    const base=extend(poles,moves,skip);
    const road=active.find(s=>s.street===crandall);
    const result=road ? crandallHeads(road.pieces[0].id,base,moves,skip) : base;
    const all=overpasses ? overpasses.wire(result,moves,skip) : result;
    return schoolPoles ? schoolPoles(all,moves,skip) : all;
  };
  const moveMail=(boxes: Parameters<typeof vergeMail>[0], excludes?: (x:number,y:number)=>boolean)=>
    vergeMail(boxes,surveyedRoads,excludes);
  if(townEnd && pair)townCentreLot(roads,pair.match.pieces[0].id,buildings,village,origin,lots,surfaces,bays,lamps,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);},driveway);
  if(campus)busWalk(campus[0],campus[1],roads,buildings,village,origin,low,surfaces,garden,walls,lamps,
    (e,n,mow)=>{if(mow)lawnAt(e,n,true);clearTree(e,n);});
  if(campus)schoolPoles=schoolParking(campus[0],campus[1],roads,buildings,village,origin,low,lots,surfaces,bays,signs,garden,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);});
  if(schoolDrive!==undefined)officeParking(roads,buildings,village,origin,low,lots,surfaces,bays,lamps,garden,walls,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);});
  if(schoolDrive!==undefined)schoolYard(roads,buildings,schoolDrive,village,origin,low,surfaces,lots,bays,walls,lamps,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);});
  const fleet=shopLane && haulageYard(roads,buildings,village,lots,bays,walls,lamps,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);});
  const partsDisplay=shopLane && shopGrounds(shopLane,roads,buildings,village,origin,lots,surfaces,bays,garden,
    (e,n)=>{lawnAt(e,n,true);clearTree(e,n);},walls);
  if(harbour.length===2){
    kioskFixtures(buildings,roads,village,surfaces,walls,low);
    planters(roads,buildings,village,surfaces,walls,low);
  }
  if(pine && trailEntrance(roads,buildings,village,low,lots,surfaces,walls,(e,n)=>{
    clearTree(e,n);
    lawnAt(e,n,true);
  })){
    field.trail=[628121-village[0],village[1]-5053334];
    // A second layer places rows of street trees after the land
    // clearings. Leave the view of the directory open at the crossing.
    for(let i=trees.length-1;i>=0;i--){
      const {east:e,north:n}=trees[i];
      if(e>628122 && e<628139 && n>5053332 && n<5053342 && cleared(e,n))trees.splice(i,1);
    }
  }
  if(pine)ridgeBrush(garden,village);
  if (brush.length) hedges.push(...gardenTrees(brush,village,field,roads,lots,buildings));
  const planting=hedges.concat(gardenTrees(garden,village,field,roads,lots,buildings));
  const walkCanopy=harbour.length===2 ? promenadeCanopy(surfaces,origin) : null;
  return { walkCanopy, planting, barriers, gate, driveways, moveMail, stock, fleet, partsDisplay, play, diamond, recreation, hedges, serviceLines, addSupports:addMeasured, lots, sites, surfaces, signs, withRoadSigns, applyToRoads, lamps, addTrees: streetTrees(trees, origin, clearedTiles, cleared),
    streetFinish: Number.isFinite(field.box[0]) ? field : null, signals, movePoles, buriedServices,
    excludesPole: (e: number, n: number, road: number) => buriedServices.has(road) ||
      (harbour.length===2 && openVerge(e,n,road,harbour[0].pieces[0].id)) || !!waye?.retire(e,n,road) || !!highwayPole?.(e,n,road) || !!westPole?.(e,n,road),
    bays, replacedWalks, walkOpenings, replacedApproaches, replacedLines, replacedEnd:arrival?.paint, lawnAt, walls };
}
