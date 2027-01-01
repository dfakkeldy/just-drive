import { signedNetwork } from './speed-signs';
import { Tipping, type Tilt } from './areas/tipping';
import * as THREE from 'three';
import type { Props } from './props';
import { paintParkBoard, timberFrame, type ParkBoard } from './hawkesbury-park-boards';
import type { Road, Roads } from './roads';
import { artTag } from './art-tags';
import type { Terrain } from './terrain';

export type RoadSignKind =
  | 'no-entry' | 'no-left-turn'
  | 'crosswalk' | 'crosswalk-ahead'
  | 'school-zone' | 'school-end'
  | 'town-guide' | 'highway-guide'
  | 'bus-stop' | 'island-board'
  | 'stop'
  | 'yield'
  | 'speed'
  | 'warning'
  | 'regulatory'
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-both'
  | 'chevron-left'
  | 'chevron-right'
  | 'hazard-left'
  | 'hazard-right'
  | 'street-name'
  | 'guide'
  | 'route'
  | 'rail-crossbuck';

export type WarningSymbol =
  | 'pavement-ends'
  | 'fire-truck'
  | 'curve-left'
  | 'curve-right'
  | 'turn-left'
  | 'turn-right'
  | 'winding'
  | 'reverse-curve'
  | 'reverse-left'
  | 'hill'
  | 'bump'
  | 'uneven-road'
  | 'right-lane-ends'
  | 'narrow-road'
  | 'narrow-bridge'
  | 'one-lane-bridge'
  | 'stop-ahead'
  | 'yield-ahead'
  | 'clearance'
  | 'signal-ahead'
  | 'side-road-left'
  | 'side-road-right'
  | 'crossroad'
  | 't-junction'
  | 'merge'
  | 'dead-end'
  | 'share-road'
  | 'cycle-crossing'
  | 'trail-crossing'
  | 'deer'
  | 'moose'
  | 'school'
  | 'school-bus-ahead'
  | 'pedestrian'
  | 'playground'
  | 'truck'
  | 'slippery'
  | 'railway-ahead'
  | 'split'
  | 'checker';

/** Observed official road sign in EPSG:2961: road name, approximate road point, travel bearing (deg CW from N), side (+1 right / -1 left of bearing). */
export interface ObservedRoadSign {
  readonly road: string;
  /** An exact survey can identify a service lane without giving it a name. */
  readonly unnamedRoad?: number;
  /** Near a fork the same name can continue on a different arm. */
  readonly roadPart?: number;
  readonly at: readonly [number, number];
  readonly bearing: number;
  readonly side: -1 | 1;
  readonly kind: RoadSignKind;
  readonly text?: string;
  /** Supplementary plate sharing the main sign's post. */
  readonly plaque?: string;
  /** A stop at a corner can use the cross street's utility pole. */
  readonly poleRoad?: number;
  /** A panel fixed to a wood utility pole at the recorded point. */
  readonly onPole?: true;
  /** A cream No Exit board on the far side of the stop post. */
  readonly backNoExit?: true;
  /** Street names on the same pole, with bearings along the streets. */
  readonly streetBlades?: readonly [readonly [string, number]] |
    readonly [readonly [string, number], readonly [string, number]];
  /** Use the surveyed panel position and bearing instead of the road shoulder. */
  readonly exact?: true;
  readonly size?: readonly [number, number];
  /** Narrow directional blade with one centre post, even when wider than a standard street sign. */
  readonly singlePost?: true;
  readonly bottom?: number;
  readonly colour?: 'blue' | 'white' | 'yellow' | 'red' | 'orange';
  readonly symbol?: WarningSymbol;
  /** The arrow on the opposite face of a bend points the other way. */
  readonly reverseChevron?: true;
  readonly parkBoard?: ParkBoard;
}

import data from './observed-road-signs.json';

// Keep exact Point Tupper signs in the JSON. Its sidewalk bake reads only
// that file and pins its digest. Append the separate Judique approaches here.
export const OBSERVED_ROAD_SIGNS: readonly ObservedRoadSign[] = [
  ...data.signs as unknown as readonly ObservedRoadSign[],
  { road: 'Keltic Drive', at: [617113.6, 5081504.4], bearing: 79, side: 1, exact: true, kind: 'stop' },
  { road: 'Keltic Drive', at: [617141.3, 5081259.4], bearing: 79, side: 1, exact: true, kind: 'stop' },
  { road: 'Lauchlin Drive', at: [617113.6, 5081587.7], bearing: 255, side: 1, exact: true, kind: 'stop' },
  { road: 'Hillsdale Road', at: [617406.4, 5083248.5], bearing: 291, side: 1, exact: true, kind: 'stop' },
];

export interface PlacedRoadSign {
  readonly entry: ObservedRoadSign;
  readonly roadId: number;
  /** World coordinates (x = E - vE, z = vN - N). */
  readonly x: number;
  readonly z: number;
  /** Road centreline world coordinates. */
  readonly cx: number;
  readonly cz: number;
  /** Three.js Y rotation so local +Z faces approaching traffic. */
  readonly yaw: number;
  readonly width: number;
  readonly height: number;
  readonly bottomY: number;
  /** Height above the post foot when extra boards project above this panel. */
  readonly assembledHeight?: number;
  readonly frame?: ReturnType<typeof timberFrame>;
  readonly twoPost: boolean;
  /** Index in Props after excluded poles have been removed. */
  readonly poleIndex?: number;
}

const MATCH_TOL = 15;
const SIGN_SHOULDER = 1.45;
const HAZARD_SHOULDER = 0.85;
const DEDUPE_DIST = 4.5;
const CULL_HIGH = 280;
const CULL_LOW = 180;
const CELL_SIZE = 512;
const POST_FOOT = 0.45;
const POST_W = 0.065;
const POST_D = 0.055;
const BACK_THICK = 0.02;

/** Physical panel dimensions (metres) and mounting height above ground for each sign kind. */
export function signDimensions(entry: ObservedRoadSign): { width: number; height: number; bottomY: number; twoPost: boolean; assembledHeight?: number;
  frame?: ReturnType<typeof timberFrame> } {
  const defaults = defaultDimensions(entry);
  const [width, height] = entry.size ?? [defaults.width, defaults.height];
  // At the mill turn the narrow top board and wider lower one share a post.
  const twoPost = millTurn(entry) || entry.singlePost ? false : defaults.twoPost || (entry.size !== undefined && width >= 1.35);
  const bottomY=entry.bottom ?? defaults.bottomY;
  const dims={width,height,bottomY,twoPost};
  if(campusBoard(entry)){
    const post=width/2+.073,head=bottomY+height;
    return {...dims,assembledHeight:head,
      frame:{post,head,beam:0,foot:.08,half:.09,halfWidth:post+.08}};
  }
  if(entry.parkBoard){
    const frame=timberFrame(entry.parkBoard,width,bottomY,height);
    return {...dims,frame,assembledHeight:frame.head};
  }
  if(!entry.streetBlades)return dims;
  const assembledHeight=bottomY+height+BLADE_GAP+(entry.streetBlades.length-1)*BLADE_STEP+BLADE_HEIGHT;
  return {...dims,assembledHeight};
}

function defaultDimensions(entry: ObservedRoadSign) {
  switch (entry.kind) {
    case 'bus-stop':
      return { width: 0.42, height: 1.5, bottomY: 0.9, twoPost: false };
    case 'town-guide':
      return { width: 1.2, height: 1.05, bottomY: 1.3, twoPost: false };
    case 'highway-guide':
      return { width: 2.4, height: 2.2, bottomY: 1, twoPost: true };
    case 'school-zone':
      return { width: 0.75, height: 1.5, bottomY: 1, twoPost: false };
    case 'school-end':
      return { width: 0.75, height: 0.45, bottomY: 2.1, twoPost: false };
    case 'crosswalk-ahead':
      return { width: 0.6, height: 1.25, bottomY: 1.7, twoPost: false };
    case 'island-board':
      return { width: 0.85, height: 0.6, bottomY: 0.9, twoPost: false };
    case 'no-left-turn':
      return { width: 0.6, height: 0.9, bottomY: 1.7, twoPost: false };
    case 'no-entry':
    case 'crosswalk':
      return { width: 0.6, height: 0.75, bottomY: 1.5, twoPost: false };
    case 'stop':
      return { width: 0.78, height: 0.78, bottomY: 1.75, twoPost: false };
    case 'yield':
      return { width: 0.86, height: 0.76, bottomY: 1.75, twoPost: false };
    case 'speed':
    case 'regulatory':
      return { width: 0.62, height: 0.78, bottomY: 1.75, twoPost: false };
    case 'warning':
      return { width: 0.78, height: 0.78, bottomY: 1.75, twoPost: false };
    case 'arrow-left':
    case 'arrow-right':
    case 'arrow-both':
      return { width: 1.22, height: 0.62, bottomY: 1.65, twoPost: true };
    case 'chevron-left':
    case 'chevron-right':
      return { width: 0.48, height: 0.62, bottomY: 1.55, twoPost: false };
    case 'hazard-left':
    case 'hazard-right':
      return { width: 0.32, height: 0.92, bottomY: 0.58, twoPost: false };
    case 'street-name': {
      const len = (entry.text ?? entry.road).length;
      return { width: Math.max(0.85, Math.min(1.55, 0.35 + len * 0.065)), height: BLADE_HEIGHT, bottomY: 2.35, twoPost: false };
    }
    case 'guide': {
      const lines = (entry.text ?? '').split('\n');
      const maxChars = Math.max(6, ...lines.map(l => l.length));
      const w = Math.max(1.25, Math.min(2.3, 0.45 + maxChars * 0.11));
      const h = Math.max(0.55, Math.min(1.15, 0.22 + lines.length * 0.30));
      return { width: w, height: h, bottomY: 1.75, twoPost: w >= 1.35 };
    }
    case 'route':
      return { width: 0.62, height: 0.66, bottomY: 1.80, twoPost: false };
    case 'rail-crossbuck':
      return { width: 1.20, height: 1.20, bottomY: 1.85, twoPost: false };
  }
}

/** Match one observed sign onto a single road polyline (in world coords, with village origin) independent of vertex direction. */
export function matchObservedSign(
  road: Road,
  entry: ObservedRoadSign,
  village: readonly [number, number],
): PlacedRoadSign | null {
  if (road.bridge || (!entry.exact && road.kind > 3) || road.pts.length < 2) return null;
  if (entry.roadPart !== undefined && (!entry.exact || road.id !== entry.roadPart)) return null;
  if (entry.unnamedRoad!==undefined) {
    if (!entry.exact || entry.road!=='' || road.name!==null || road.id!==entry.unnamedRoad) return null;
  } else if (road.name !== entry.road) return null;
  const ex = entry.at[0] - village[0];
  const ez = village[1] - entry.at[1];

  // Bearing is compass degrees CW from North; in world (x = East, z = -North), travel vector is (sin(b), -cos(b)).
  const rad = (entry.bearing * Math.PI) / 180;
  const ux = Math.sin(rad), uz = -Math.cos(rad);

  let bestD = Infinity, bestAbsDot = -1, bestMx = Infinity, bestMz = Infinity;
  let bestCx = 0, bestCz = 0, bestTx = 1, bestTz = 0;
  for (let i = 0; i < road.pts.length - 1; i++) {
    const [ax, az] = road.pts[i], [bx, bz] = road.pts[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((ex - ax) * dx + (ez - az) * dz) / l2));
    const cx = ax + dx * t, cz = az + dz * t;
    const d = Math.hypot(ex - cx, ez - cz);
    const len = Math.sqrt(l2);
    const tx = dx / len, tz = dz / len;
    const absDot = Math.abs(tx * ux + tz * uz);
    const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
    // Direction-invariant tie break at shared vertices: prefer closer distance, then closer bearing alignment, then canonical segment midpoint.
    const better =
      d < bestD - 1e-5 ||
      (Math.abs(d - bestD) <= 1e-5 && (
        absDot > bestAbsDot + 1e-5 ||
        (Math.abs(absDot - bestAbsDot) <= 1e-5 && (mx < bestMx - 1e-5 || (Math.abs(mx - bestMx) <= 1e-5 && mz < bestMz)))
      ));
    if (better) {
      bestD = d;
      bestAbsDot = absDot;
      bestMx = mx;
      bestMz = mz;
      bestCx = cx;
      bestCz = cz;
      bestTx = tx;
      bestTz = tz;
    }
  }
  if (entry.exact) {
    if (bestD > 40) return null;
    return { entry, roadId: road.id, x: ex, z: ez, cx: bestCx, cz: bestCz, yaw: -rad, ...signDimensions(entry) };
  }
  if (bestD > MATCH_TOL) return null;

  const dot = bestTx * ux + bestTz * uz;
  if (Math.abs(dot) < 0.35) return null;

  const dir = dot >= 0 ? 1 : -1;
  const fx = bestTx * dir, fz = bestTz * dir;
  // Right of forward (fx, fz) in world coords is (-fz, fx), matching railPoint().
  const rx = -fz, rz = fx;
  const isHazard = entry.kind === 'hazard-left' || entry.kind === 'hazard-right';
  const shoulder = isHazard ? HAZARD_SHOULDER : SIGN_SHOULDER;
  const offset = entry.side * (road.halfWidth + shoulder);
  const x = bestCx + rx * offset;
  const z = bestCz + rz * offset;
  // Local +Z faces approaching traffic: (-fx, -fz).
  const yaw = Math.atan2(-fx, -fz);
  const dims = signDimensions(entry);
  return { entry, roadId: road.id, x, z, cx: bestCx, cz: bestCz, yaw, ...dims };
}

/** Resolve all observed signs matching roads in the loaded area, deduplicating close matches. */
export function resolveObservedSigns(
  roads: readonly Road[],
  village: readonly [number, number],
  modern: boolean,
  entries: readonly ObservedRoadSign[] = OBSERVED_ROAD_SIGNS,
): PlacedRoadSign[] {
  if (!modern || !entries.length) return [];
  const byName = new Map<string, Road[]>();
  for (const r of roads) {
    if (r.bridge || !r.name) continue;
    let list = byName.get(r.name);
    if (!list) byName.set(r.name, list = []);
    list.push(r);
  }
  const placed: PlacedRoadSign[] = [];
  for (const entry of entries) {
    const candidates = entry.unnamedRoad===undefined ? byName.get(entry.road) :
      roads.filter(r=>r.id===entry.unnamedRoad);
    if(entry.unnamedRoad!==undefined && candidates?.length!==1)continue;
    if (!candidates) continue;
    let best: PlacedRoadSign | null = null;
    let bestDist = Infinity;
    const ex = entry.at[0] - village[0], ez = village[1] - entry.at[1];
    for (const r of candidates) {
      const m = matchObservedSign(r, entry, village);
      if (!m) continue;
      const d = Math.hypot(m.cx - ex, m.cz - ez);
      if (d < bestDist) { bestDist = d; best = m; }
    }
    if (!best) continue;
    // Allow paired left/right signs at the same station (e.g., bridge hazard markers) while deduplicating same-side repeats.
    if (placed.some(p => p.entry.kind === best!.entry.kind
      && p.entry.side === best!.entry.side
      && Math.hypot(p.x - best!.x, p.z - best!.z) < DEDUPE_DIST)) continue;
    placed.push(best);
  }
  return placed;
}

// --- Procedural Canvas2D atlas painter for official Nova Scotia / Canadian road signs ---

const TILE_PX = 160;

// These painters fill the whole tile, whatever the size of the panel, so one tile serves every size.
const ONE_SHAPE = new Set(['stop', 'yield', 'speed', 'warning']);

function millTurn(e:ObservedRoadSign):boolean {
  return e.kind==='guide' && e.plaque==='← STRAIT SUPPLIES';
}

function lowerPlate(sign:PlacedRoadSign):PlacedRoadSign {
  if(sign.entry.kind==='stop' && (sign.entry.plaque==='4-WAY' || sign.entry.plaque==='4 WAY' || sign.entry.plaque==='2-WAY')){
    const width=sign.entry.plaque==='4 WAY' ? .54 : .39;
    const height=width*.55;
    return {...sign,width,height,bottomY:sign.bottomY-height-.022,
      entry:{road:sign.entry.road,at:sign.entry.at,bearing:sign.entry.bearing,side:sign.entry.side,
        kind:'regulatory',size:[width,height],text:sign.entry.plaque,colour:'red'}};
  }
  if ((sign.entry.symbol === 'reverse-left' && sign.entry.plaque === '45 km/h') ||
      (sign.entry.symbol === 'turn-right' && sign.entry.plaque === '50 km/h' && sign.entry.road === 'Gussieville Road')) {
    return {...sign, width:.46, height:.51, bottomY:sign.bottomY-.55,
      entry:{...sign.entry, kind:'regulatory', size:[.46,.51], text:sign.entry.plaque, symbol:undefined, plaque:undefined}};
  }
  if(millTurn(sign.entry)){
    const width=1.59,height=.39;
    return {...sign,width,height,bottomY:sign.bottomY-height-.045,entry:{...sign.entry,
      size:[width,height],text:sign.entry.plaque,plaque:undefined}};
  }
  // The reminder has a square plate below the end-of-pavement
  // diamond and a wider one below the cream No Exit sign.
  const end=sign.entry.symbol==='pavement-ends' && sign.entry.plaque==='DRIVE\nSLOWLY\nWE LOVE OUR\nCHILDREN';
  if (end || sign.entry.text==='NO\nEXIT') {
    const width=end ? .56 : .77, height=end ? .56 : .59;
    return {...sign,width,height,bottomY:sign.bottomY-height-.06,entry:{...sign.entry,kind:'guide',
      size:[width,height],colour:undefined,symbol:undefined,text:sign.entry.plaque,plaque:undefined}};
  }
  const height=.34, bottomY=sign.bottomY-height-.075;
  return {...sign,width:.63,height,bottomY,entry:{...sign.entry,kind:'regulatory',size:[.63,height],
    symbol:undefined,text:sign.entry.plaque,plaque:undefined}};
}
// Street names sit across the post above the stop. Give each blade a
// face in both directions. All four faces share the stop's ground and tilt.
const BLADE_STEP=.266, BLADE_HEIGHT=.24, BLADE_GAP=.04;
function campusBoard(e:ObservedRoadSign) {
  return e.kind==='guide' && e.colour==='blue' && e.text==='NSCC\nStrait Area Campus\nNautical Institute';
}
function twoSided(entry:ObservedRoadSign) {
  return entry.parkBoard==='baseball' || campusBoard(entry) || !!entry.reverseChevron;
}
function panelsOnPost(sign:PlacedRoadSign) {
  if (sign.entry.reverseChevron) {
    const entry: ObservedRoadSign = { ...sign.entry, kind: 'chevron-left', bearing: (sign.entry.bearing + 180) % 360 };
    const depth = POST_D + 2 * BACK_THICK;
    return [sign, { ...sign, entry, yaw: sign.yaw + Math.PI,
      x: sign.x - depth * Math.sin(sign.yaw), z: sign.z - depth * Math.cos(sign.yaw) }];
  }
  if(twoSided(sign.entry))return [sign,{...sign,yaw:sign.yaw+Math.PI}];
  const panels=sign.entry.plaque ? [sign,lowerPlate(sign)] : [sign];
  const names=sign.entry.streetBlades;
  if(!names && !sign.entry.backNoExit)return panels;
  const pole=POST_D*.5+BACK_THICK;
  const x=sign.x-pole*Math.sin(sign.yaw), z=sign.z-pole*Math.cos(sign.yaw);
  if(sign.entry.backNoExit){
    const bearing=(sign.entry.bearing+180)%360, yaw=sign.yaw+Math.PI;
    const entry:ObservedRoadSign={road:sign.entry.road,at:sign.entry.at,bearing,
      side:1,exact:true,kind:'regulatory',text:'NO\nEXIT'};
    panels.push({...sign,entry,...signDimensions(entry),yaw,
      x:x+pole*Math.sin(yaw),z:z+pole*Math.cos(yaw)});
  }
  if(!names)return panels;
  for(const [i,[text,axis]] of names.entries())for(const face of [-90,90]){
    const bearing=(axis+face+360)%360, yaw=-bearing*Math.PI/180;
    const entry:ObservedRoadSign={road:sign.entry.road,at:sign.entry.at,bearing,
      side:1,exact:true,kind:'street-name',text,colour:'blue'};
    const bottomY=sign.bottomY+sign.height+BLADE_GAP+i*BLADE_STEP;
    panels.push({...sign,entry,...signDimensions(entry),bottomY,yaw,
      x:x+.048*Math.sin(yaw),z:z+.048*Math.cos(yaw)});
  }
  return panels;
}

function signKey(e: ObservedRoadSign): string {
  if(e.parkBoard)return 'park|'+e.parkBoard+'|'+e.text;
  const size = ONE_SHAPE.has(e.kind) ? '' : e.size ?? '';
  return `${e.kind}|${e.symbol ?? ''}|${e.text ?? ''}|${size}|${e.colour ?? ''}`;
}

/** How far the top edge of a town guide dips, at t from 0 to 1 across it, as a share of its height. */
const WAVE = [0.05, -0.06, 0.13, 0.03] as const;

/** Top edge of a shaped back plate, left to right, from the middle of the sign. Null for a plain top. */
function shapedTop(kind: ObservedRoadSign['kind'], x: number, y: number): [number, number][] | null {
  const steps = 8;
  if (kind === 'bus-stop') return Array.from({ length: steps + 1 }, (_, i) => {
    const a = Math.PI * (1 - i / steps);
    return [x * Math.cos(a), y - x + x * Math.sin(a)];
  });
  if (kind === 'town-guide') return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, s = 1 - t;
    const dip = WAVE[0] * s ** 3 + 3 * WAVE[1] * s * s * t + 3 * WAVE[2] * s * t * t + WAVE[3] * t ** 3;
    return [x * (2 * (1.05 * s * s * t + 1.95 * s * t * t + t ** 3) - 1), y * (1 - 2 * dip)];
  });
  return null;
}

function drawPolygon(ctx: CanvasRenderingContext2D, pts: readonly [number, number][]): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWarningSymbol(ctx: CanvasRenderingContext2D, symbol: WarningSymbol | undefined, cx: number, cy: number, r: number): void {
  ctx.fillStyle = '#141515';
  ctx.strokeStyle = '#141515';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (symbol) {
    case 'split': {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(r / 50, r / 50);
      ctx.fill(new Path2D('M-12 -34 H12 V-23 Q12 -15 0 -10 Q-12 -15 -12 -23 Z'));
      ctx.lineWidth = 8;
      ctx.stroke(new Path2D('M0 34 V18 Q0 9 -22 0 M0 18 Q0 9 22 0'));
      ctx.fill(new Path2D('M-35 -6 L-12 -9 L-21 11 Z M35 -6 L12 -9 L21 11 Z'));
      ctx.restore();
      break;
    }
    case 'school-bus-ahead': {
      ctx.save();
      ctx.translate(cx,cy);
      ctx.scale(r/50,r/50);
      ctx.fill(new Path2D('M0 -39 L14 -22 H5 V-16 H-5 V-22 H-14 Z'));
      ctx.fillRect(-13,-9,26,26);
      ctx.fillRect(-13,16,5,6);
      ctx.fillRect(8,16,5,6);
      ctx.fillStyle='#eab308';
      ctx.fillRect(-10,-6,20,10);
      ctx.fillStyle='#141515';
      for (const side of [-1,1]) {
        ctx.beginPath();
        ctx.arc(side*21,-5,3,0,2*Math.PI);
        ctx.fill();
        ctx.fillRect(side*21-2,0,4,16);
        ctx.fillRect(side*21-5,1,10,3);
      }
      ctx.restore();
      break;
    }
    case 'pavement-ends': {
      ctx.fillRect(cx - r * 0.28, cy + r * 0.02, r * 0.20, r * 0.56);
      ctx.fillRect(cx + r * 0.08, cy + r * 0.02, r * 0.20, r * 0.56);
      const dots: [number, number, number][] = [
        [-0.22, -0.10, 0.055], [0.0, -0.14, 0.06], [0.22, -0.09, 0.055],
        [-0.14, -0.26, 0.05], [0.12, -0.25, 0.05], [0.0, -0.36, 0.055],
        [-0.26, -0.28, 0.04], [0.26, -0.27, 0.04], [-0.08, -0.04, 0.045], [0.10, -0.04, 0.045],
      ];
      for (const [dx, dy, rad] of dots) {
        ctx.beginPath();
        ctx.arc(cx + dx * r, cy + dy * r, rad * r, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'playground': {
      ctx.save();
      ctx.translate(cx,cy);
      ctx.scale(r/50,r/50);
      for(const [x,y] of [[-15,-12],[14,-9],[0,-20]]) {
        ctx.beginPath();
        ctx.arc(x,y,4,0,Math.PI*2);
        ctx.fill();
      }
      ctx.lineWidth=4.8;
      ctx.stroke(new Path2D('M-15 -5 L-18 5 L-27 12 M-17 4 L-8 13 M-24 0 L-15 -5 L-7 0 M13 -3 L15 6 L10 14 M15 5 L23 12 M7 -8 L13 -3 L23 -6'));
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.font='800 9px sans-serif';
      for(const side of [-1,1]) {
        ctx.save();
        ctx.translate(22*side,-25);
        ctx.rotate(side*Math.PI/4);
        ctx.fillText(side<0?'DRIVE':'SLOWLY',0,0,36);
        ctx.restore();
      }
      ctx.fillText('CHILDREN',0,25,45);
      ctx.fillText('PLAYING',0,35,31);
      ctx.restore();
      break;
    }
    case 'trail-crossing': {
      ctx.save();
      ctx.translate(cx, cy); ctx.scale(r / 50, r / 50);
      ctx.fillRect(-5, -34, 10, 68);
      ctx.fillStyle = '#fadd28';
      for (let y = -30; y < 31; y += 10) ctx.fillRect(-.8, y, 1.6, 5);
      ctx.fillStyle = '#141515';
      for (const x of [-31, -24, -17, -10, 10, 17, 24, 31]) ctx.fillRect(x - 1, -x * .13, 3, 3);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(15, -20, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.stroke(new Path2D('M15 -16 L15 -10 M10 -6 L15 -10 L20 -6 M10 -13 L15 -16 L20 -12'));
      for (const x of [-20, -10]) { ctx.beginPath(); ctx.arc(x, 16, 3, 0, Math.PI * 2); ctx.stroke(); }
      ctx.stroke(new Path2D('M-20 16 L-17 11 L-10 16 L-13 9 H-10 M-19 10 H-16'));
      ctx.restore();
      break;
    }
    case 'cycle-crossing': {
      ctx.save();
      ctx.translate(cx,cy);ctx.scale(r/50,r/50);
      ctx.beginPath();ctx.arc(-1,-31,4.5,0,Math.PI*2);ctx.fill();
      ctx.lineWidth=5.2;
      ctx.stroke(new Path2D('M-2 -23 L-4 -11 L-11 0 M-3 -13 L5 -5 L8 0 M-15 -17 L-4 -23 L2 -22 L10 -16'));
      ctx.lineWidth=2.5;
      for(const x of [-16,17]) {
        ctx.beginPath();ctx.arc(x,21,10,0,Math.PI*2);ctx.stroke();
      }
      ctx.stroke(new Path2D('M-16 21 L-8 10 H10 L1 21 H-16 M1 21 L-8 7 H-13 M17 21 L10 6 H15'));
      ctx.restore();
      break;
    }
    case 'share-road': {
      ctx.save();
      ctx.translate(cx,cy);ctx.scale(r/50,r/50);
      ctx.fill(new Path2D('M-35 18 L-33 -6 L-29 -14 H-4 L-1 -7 L2 18 Z'));
      ctx.fillRect(-34,15,5,7);ctx.fillRect(-5,15,5,7);
      ctx.fillRect(-41,21,82,1.7);
      ctx.fillStyle='#eab308';
      ctx.fill(new Path2D('M-31 -4 L-28 -11 H-6 L-3 -4 V2 H-31 Z'));
      ctx.fillStyle='#141515';
      ctx.beginPath();ctx.arc(23,-20,4.4,0,Math.PI*2);ctx.fill();
      ctx.fill(new Path2D('M17 -14 H29 L31 -1 L27 8 H20 L16 0 Z'));
      ctx.lineWidth=2.4;
      ctx.stroke(new Path2D('M17 -12 L12 -1 L15 2 M29 -12 L35 -1 L31 2 M18 0 L22 11 M29 2 L27 12'));
      ctx.fillRect(22,5,3,15);
      ctx.restore();
      break;
    }
    case 'fire-truck': {
      ctx.fillRect(cx - r * 0.42, cy - r * 0.14, r * 0.84, r * 0.30);
      ctx.fillRect(cx - r * 0.44, cy - r * 0.28, r * 0.28, r * 0.18);
      ctx.lineWidth = r * 0.07;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.10, cy - r * 0.20);
      ctx.lineTo(cx + r * 0.44, cy - r * 0.28);
      ctx.stroke();
      for (const wx of [-0.26, 0.24]) {
        ctx.beginPath();
        ctx.arc(cx + wx * r, cy + r * 0.20, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'curve-left':
    case 'curve-right':
    case 'turn-left':
    case 'turn-right': {
      const s = symbol.endsWith('right') ? 1 : -1;
      const sharp = symbol.startsWith('turn');
      ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx - s * r * 0.16, cy + r * 0.42);
      if (sharp) {
        ctx.lineTo(cx - s * r * 0.16, cy - r * 0.10);
        ctx.lineTo(cx + s * r * 0.26, cy - r * 0.10);
      } else {
        ctx.lineTo(cx - s * r * 0.16, cy + r * 0.08);
        ctx.quadraticCurveTo(cx - s * r * 0.16, cy - r * 0.22, cx + s * r * 0.24, cy - r * 0.24);
      }
      ctx.stroke();
      const ax = cx + s * r * 0.36, ay = sharp ? cy - r * 0.10 : cy - r * 0.24;
      drawPolygon(ctx, [
        [ax, ay],
        [ax - s * r * 0.24, ay - r * 0.16],
        [ax - s * r * 0.24, ay + r * 0.16],
      ]);
      ctx.fill();
      break;
    }
    case 'winding':
    case 'reverse-curve':
    case 'reverse-left': {
      if (symbol === 'reverse-left') {
        ctx.save();
        ctx.translate(2*cx, 0);
        ctx.scale(-1, 1);
      }
      ctx.lineWidth = r * 0.15;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.18, cy + r * 0.44);
      ctx.lineTo(cx - r * 0.18, cy + r * 0.16);
      ctx.lineTo(cx + r * 0.18, cy - r * 0.04);
      ctx.lineTo(cx + r * 0.18, cy - r * 0.28);
      ctx.stroke();
      drawPolygon(ctx, [
        [cx + r * 0.18, cy - r * 0.46],
        [cx + r * 0.02, cy - r * 0.22],
        [cx + r * 0.34, cy - r * 0.22],
      ]);
      ctx.fill();
      if (symbol === 'reverse-left') ctx.restore();
      break;
    }
    case 'right-lane-ends':
      ctx.lineWidth = r * .115;
      ctx.beginPath();
      ctx.moveTo(cx - r * .24, cy + r * .43);
      ctx.lineTo(cx - r * .24, cy - r * .43);
      ctx.moveTo(cx + r * .36, cy + r * .37);
      ctx.lineTo(cx + r * .36, cy + r * .11);
      ctx.lineTo(cx + r * .08, cy - r * .15);
      ctx.lineTo(cx + r * .08, cy - r * .43);
      ctx.stroke();
      break;
    case 'narrow-road':
      ctx.lineWidth = r * .125;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * r * .28, cy + r * .4);
        ctx.lineTo(cx + side * r * .28, cy + r * .16);
        ctx.lineTo(cx + side * r * .16, cy - r * .14);
        ctx.lineTo(cx + side * r * .16, cy - r * .41);
        ctx.stroke();
      }
      break;
    case 'narrow-bridge':
    case 'one-lane-bridge': {
      ctx.lineWidth = r * 0.11;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + s * r * 0.28, cy + r * 0.42);
        ctx.lineTo(cx + s * r * 0.14, cy + r * 0.16);
        ctx.lineTo(cx + s * r * 0.14, cy - r * 0.18);
        ctx.lineTo(cx + s * r * 0.28, cy - r * 0.42);
        ctx.stroke();
      }
      break;
    }
    case 'stop-ahead': {
      ctx.fillStyle = '#b91c1c';
      const k = r * 0.24;
      const o = k * 0.42;
      drawPolygon(ctx, [
        [cx - o, cy - k], [cx + o, cy - k], [cx + k, cy - o], [cx + k, cy + o],
        [cx + o, cy + k], [cx - o, cy + k], [cx - k, cy + o], [cx - k, cy - o],
      ]);
      ctx.fill();
      ctx.fillStyle = '#141515';
      drawPolygon(ctx, [[cx, cy - r * 0.56], [cx - r * 0.15, cy - r * 0.34], [cx + r * 0.15, cy - r * 0.34]]);
      ctx.fill();
      break;
    }
    case 'side-road-left':
    case 'side-road-right':
    case 'crossroad':
    case 't-junction': {
      ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      if (symbol === 't-junction') {
        ctx.moveTo(cx, cy + r * 0.42);
        ctx.lineTo(cx, cy - r * 0.12);
        ctx.moveTo(cx - r * 0.36, cy - r * 0.12);
        ctx.lineTo(cx + r * 0.36, cy - r * 0.12);
      } else {
        ctx.moveTo(cx, cy + r * 0.42);
        ctx.lineTo(cx, cy - r * 0.42);
        if (symbol !== 'side-road-right') { ctx.moveTo(cx, cy); ctx.lineTo(cx - r * 0.36, cy); }
        if (symbol !== 'side-road-left') { ctx.moveTo(cx, cy); ctx.lineTo(cx + r * 0.36, cy); }
      }
      ctx.stroke();
      break;
    }
    case 'uneven-road': {
      drawPolygon(ctx, [[cx-r*.6, cy+r*.09], [cx-r*.43, cy+r*.09], [cx-r*.24, cy-r*.13],
        [cx-r*.1, cy-r*.13], [cx+r*.04, cy], [cx+r*.2, cy-r*.2], [cx+r*.31, cy-r*.2],
        [cx+r*.49, cy+r*.09], [cx+r*.6, cy+r*.09], [cx+r*.6, cy+r*.19], [cx-r*.6, cy+r*.19]]);
      ctx.fill();
      break;
    }
    case 'bump': {
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.44, cy + r * 0.18);
      ctx.lineTo(cx - r * 0.22, cy + r * 0.18);
      ctx.quadraticCurveTo(cx, cy - r * 0.28, cx + r * 0.22, cy + r * 0.18);
      ctx.lineTo(cx + r * 0.44, cy + r * 0.18);
      ctx.stroke();
      break;
    }
    case 'hill': {
      drawPolygon(ctx, [[cx - r * 0.42, cy + r * 0.32], [cx + r * 0.42, cy + r * 0.32], [cx - r * 0.42, cy - r * 0.16]]);
      ctx.fill();
      break;
    }
    case 'railway-ahead': {
      ctx.lineWidth = r * 0.10;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.44); ctx.lineTo(cx, cy + r * 0.44);
      ctx.moveTo(cx - r * 0.42, cy); ctx.lineTo(cx + r * 0.42, cy);
      ctx.stroke();
      for (const dy of [-0.26, -0.10, 0.10, 0.26]) {
        ctx.fillRect(cx - r * 0.14, cy + dy * r - 2, r * 0.28, 4);
      }
      break;
    }
    case 'deer':
    case 'moose': {
      ctx.fillRect(cx - r * 0.24, cy - r * 0.04, r * 0.48, r * 0.18);
      ctx.fillRect(cx - r * 0.22, cy + r * 0.12, r * 0.08, r * 0.28);
      ctx.fillRect(cx + r * 0.14, cy + r * 0.12, r * 0.08, r * 0.28);
      ctx.fillRect(cx - r * 0.30, cy - r * 0.24, r * 0.14, r * 0.24);
      ctx.fillRect(cx - r * 0.40, cy - r * 0.26, r * 0.16, r * 0.10);
      break;
    }
    case 'checker': {
      const s = r * 0.32;
      ctx.fillRect(cx - s, cy - s, s, s);
      ctx.fillRect(cx, cy, s, s);
      break;
    }
    default: {
      ctx.fillRect(cx - r * 0.08, cy - r * 0.38, r * 0.16, r * 0.48);
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.28, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
}

// Draw in panel units (100 across). The mesh undoes the squeeze into a square tile.
function paintPanel(ctx: CanvasRenderingContext2D, entry: ObservedRoadSign, pad: number, span: number): void {
  const { width, height } = signDimensions(entry);
  const h = 100 * height / width;
  const black = '#141515', white = '#f5f6f2', red = '#c41e1e', lime = '#d4f338', blue = '#1b3350';
  const text = entry.text ?? '';
  ctx.translate(pad, pad);
  ctx.scale(span / 100, span / h);
  ctx.beginPath();
  ctx.rect(0, 0, 100, h);
  ctx.clip();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  function label(line: string, y: number, size: number, x = 50, max = 90) {
    ctx.font = `bold ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    ctx.fillText(line, x, y, max);
  }
  function circle(x: number, y: number, r: number) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  function panel(colour: string, edge?: string) {
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 100, h);
    if (edge) {
      drawRoundRect(ctx, 2, 2, 96, h - 4, 2);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = edge ?? black;
  }
  function walker(x: number, feet: number, size: number) {
    ctx.save();
    ctx.translate(x, feet);
    ctx.scale(size / 100, size / 100);
    circle(7, -90, 10);
    ctx.fill();
    ctx.fill(new Path2D('M-6 -77 L12 -77 L9 -48 L-1 -40 L-14 -48 Z'));
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = black;
    ctx.lineWidth = 10;
    ctx.stroke(new Path2D('M-2 -71 L-22 -61 L-25 -44 M8 -69 L16 -55 L29 -48'));
    ctx.lineWidth = 13;
    ctx.stroke(new Path2D('M-5 -46 L-11 -24 L-26 -7 M-3 -46 L15 -28 L21 -7'));
    ctx.restore();
  }
  function pair(feet: number) {
    walker(32, feet, 72);
    walker(74, feet, 53);
  }

  switch (entry.kind) {
    case 'no-entry':
    case 'no-left-turn':
      panel(white);
      ctx.translate(50, h / 2);
      if (entry.kind === 'no-entry') {
        ctx.fillStyle = red;
        circle(0, 0, 45);
        ctx.fill();
        ctx.fillStyle = white;
        ctx.fillRect(-34, -8, 68, 16);
      } else {
        ctx.fill(new Path2D('M6 28 V-1 Q6 -8 -2 -8 H-8 V2 L-28 -14 L-8 -30 V-20 H0 Q19 -20 19 -1 V28 Z'));
        ctx.strokeStyle = red;
        ctx.lineWidth = 9;
        circle(0, 0, 41);
        ctx.stroke();
        ctx.stroke(new Path2D('M-29 -29 L29 29'));
      }
      break;
    case 'crosswalk':
      panel(white, black);
      if (text === '2') pair(h * 0.81);
      else walker(50, h * 0.86, 92);
      ctx.fillRect(11, h * (text === '2' ? 0.81 : 0.86), 78, 2);
      break;
    case 'crosswalk-ahead':
      panel(white);
      label('PEDESTRIAN', h * 0.09, 16);
      label('X', h * 0.4, 119);
      ctx.fillRect(0, h * 0.6, 100, h * 0.4);
      ctx.fillStyle = white;
      ctx.translate(50, h * 0.8);
      ctx.fill(new Path2D('M0 -32 L30 -3 H9 V32 H-9 V-3 H-30 Z'));
      break;
    case 'school-zone':
      ctx.fillStyle = lime;
      drawPolygon(ctx, [[50, 0], [100, h * 0.18], [100, h / 2], [0, h / 2], [0, h * 0.18]]);
      ctx.fill();
      ctx.fillStyle = white;
      ctx.fillRect(0, h / 2, 100, h / 2);
      ctx.fillStyle = black;
      pair(h * 0.47);
      label(text, h * 0.7, 83);
      label('km/h', h * 0.92, 26);
      break;
    case 'school-end':
      panel(lime);
      label('END', h * 0.3, 30);
      label('SCHOOL AREA', h * 0.75, 20);
      break;
    case 'street-name':
      panel('#1d3f73', white);
      label(text, h * 0.54, 17);
      break;
    case 'guide': {
      if(campusBoard(entry)){
        const navy='#203e77';
        panel(navy);
        ctx.fillStyle=white;
        label('nscc',h*.115,18,25,39);
        label('Strait Area Campus',h*.244,7.8,44,81);
        ctx.fillRect(0,h*.33,100,h*.46);
        ctx.fillStyle='#202737';
        ctx.fillRect(10,h*.395,80,h*.33);
        // The centre display changes. Retain the two light rows and colour blocks.
        ctx.fillStyle='#924449';
        ctx.fillRect(14,h*.42,8,h*.275);
        ctx.fillStyle='#afc4d6';
        ctx.fillRect(19,h*.475,41,h*.05);
        ctx.fillRect(19,h*.564,35,h*.05);
        ctx.fillStyle=white;
        label('Nautical Institute',h*.895,8,50,86);
        break;
      }
      // The two-column industrial park board beside the turn.
      ctx.fillStyle = blue;
      ctx.fillRect(0,0,100,h);
      ctx.fillStyle = '#58bfcb';
      label('Point',h*.225,13,30,48);
      ctx.fillStyle = white;
      label('Tupper',h*.503,14,30,51);
      ctx.fillRect(57,h*.12,.46,h*.49);
      for(const [i,line] of ['Heavy','Industrial','Park'].entries())label(line,h*(.213+.155*i),6.6,78,34);
      label('RICHMOND COUNTY',h*.70,2.9,30,46);
      ctx.fillRect(0,h*.805,100,h*.195);
      ctx.fillStyle = blue;
      label('Land for Lease/Sale',h*.91,4.75,50,82);
      break;
    }
    case 'town-guide': {
      const wave = new Path2D(`M0 ${h * WAVE[0]} C35 ${h * WAVE[1]} 65 ${h * WAVE[2]} 100 ${h * WAVE[3]}`);
      ctx.fillStyle = blue;
      const body = new Path2D(wave);
      body.lineTo(100, h);
      body.lineTo(0, h);
      if (text === 'Welcome to Judique') {
        // A second welcome sign on Shore Road. Original lettering, fir trees and a gold ribbon.
        ctx.fillStyle = '#f2eddb';
        ctx.fill(body);
        ctx.fillStyle = '#224c39';
        for (const x of [35, 50, 65]) {
          ctx.beginPath(); ctx.moveTo(x, 11); ctx.lineTo(x - 7, 25); ctx.lineTo(x + 7, 25); ctx.fill();
          ctx.fillRect(x - 1, 24, 2, 4);
        }
        label('Welcome to', h * .31, 9);
        ctx.font = 'bold 25px Georgia, serif';
        ctx.fillText('Judique', 50, h * .475, 89);
        ctx.fillStyle = '#b08b42';
        ctx.fillRect(8, h * .62, 84, h * .105);
        ctx.fillStyle = '#224c39';
        label('CAPE BRETON', h * .672, 7);
        label('Home of Celtic music', h * .818, 7);
        break;
      }
      if (text === 'Judique') {
        // South entrance. A pale board, a round tree emblem and a separate blue welcome strip.
        ctx.fillStyle = '#f7f5e8';
        ctx.fill(body);
        ctx.fillStyle = '#bed7d8';
        ctx.fillRect(3, h * .69, 94, h * .1);
        circle(50, h * .19, 13);
        ctx.fill();
        ctx.fillStyle = '#306b69';
        ctx.fill(new Path2D('M50 10 L43 22 H46 L39 29 H48 V35 H52 V29 H61 L54 22 H57 Z'));
        ctx.fillStyle = '#254d76';
        ctx.font = 'bold 24px Georgia, serif';
        ctx.fillText('Judique', 50, h * .46, 88);
        label('EXPLORE OUR ROOTS', h * .625, 7);
        ctx.fillStyle = '#246892';
        ctx.fillRect(3, h * .82, 94, h * .16);
        ctx.fillStyle = white;
        label('FÀILTE', h * .91, 12);
        break;
      }
      ctx.fill(body);
      ctx.strokeStyle = '#52c3bf';
      ctx.lineWidth = 3;
      ctx.stroke(wave);
      ctx.fillStyle = ctx.strokeStyle = white;
      ctx.textAlign = 'left';
      const lines = text.split('\n');
      const step = Math.min(0.865 * h / lines.length, lines.some(l => !/^[←→]/.test(l)) ? 19 : 35);
      lines.forEach((line, i) => {
        const y = h * 0.535 + step * (i + 0.5 - lines.length / 2);
        if (/^[←→]/.test(line)) {
          ctx.save();
          ctx.translate(11, y);
          ctx.scale(line[0] === '←' ? -1 : 1, 1);
          circle(0, 0, 7);
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fill(new Path2D('M5 0 L0 -4 V-1 H-4 V1 H0 V4 Z'));
          ctx.restore();
        }
        label(line.replace(/^[←→] */, ''), y + 0.5, 13, 21, 76);
      });
      break;
    }
    case 'highway-guide': {
      // The board across Highway 105 pairs the route number and
      // direction above each name, on either side of a white rule.
      if (entry.exact && entry.road === 'Riverside Road' && text.startsWith('105 ')) {
        panel('#189c72', white);
        const rows = text.split('\n');
        ctx.fillRect(2, h/2 - .54, 96, 1.08);
        for (const i of [0,1]) {
          const y = i*h/2 + 4;
          ctx.lineWidth = .8;
          ctx.strokeStyle = white;
          for (const x of [41,72]) ctx.strokeRect(x,y+3,17,10);
          label('105',y+8.1,6.8,49.5,15);
          label(rows[i*3].slice(4),y+8.1,5.9,80.5,15);
          ctx.strokeRect(14,y,13,16);
          ctx.beginPath();
          ctx.moveTo(20.5,y+2);
          for (const [u,v] of [[22,6],[25,5],[24,8],[26,9],[22,12],[20.9,12],[20.9,14],
              [20.1,14],[20.1,12],[19,12],[15,9],[17,8],[16,5],[19,6]]) ctx.lineTo(u,y+v);
          ctx.fill();
          label(rows[i*3+1],y+22,8.7,50,92);
        }
        break;
      }
      // The two guide boards across Highway 19 have small white route
      // panels. The destinations and arrows differ on each approach.
      if (entry.exact && (entry.road === 'Shore Road' || entry.road === 'Hillsdale Road') &&
          text.startsWith('19 ')) {
        panel('#189c72', white);
        const rows = text.split('\n'), step = (h - 7) / (rows.length - .6);
        let y = 3.5;
        for (const row of rows) {
          if (row === '-') {
            ctx.fillRect(2, y + step * .2 - .6, 96, 1.2);
            y += step * .4;
            continue;
          }
          if (row.startsWith('19 ')) {
            ctx.fillRect(22, y, 12, step);
            ctx.fillRect(58, y, 23, step);
            ctx.fillStyle = black;
            label('19', y + step * .54, step * .85, 28, 11);
            label(row.slice(3), y + step * .54, step * .65, 69.5, 21);
            ctx.fillStyle = white;
          } else {
            label(row, y + step * .54, step * .81, 50, 92);
          }
          y += step;
        }
        break;
      }
      panel('#0d6840', white);
      const lines = text.split('\n');
      const step = (h - 10) / (lines.length - 0.65);
      let y = 5;
      let right = false;
      for (const [i, line] of lines.entries()) {
        if (line === '-') {
          ctx.fillRect(2, y + step * 0.175 - 0.65, 96, 1.3);
          y += step * 0.35;
          continue;
        }
        if (line.includes('→')) right = true;
        if (line.includes('←')) right = false;
        ctx.textAlign = right ? 'right' : 'left';
        label(line, y + step * 0.55, i === 0 ? 9 : 13, right ? 94 : 6, 88);
        y += step;
      }
      break;
    }
    case 'bus-stop':
      ctx.beginPath();
      ctx.arc(50, 50, 50, Math.PI, Math.PI * 2);
      ctx.lineTo(100, h);
      ctx.lineTo(0, h);
      ctx.clip();
      panel(lime);
      ctx.fill(new Path2D('M23 55 V31 Q23 19 34 19 H66 Q77 19 77 31 V55 H72 V62 H62 V55 H38 V62 H28 V55 Z'));
      ctx.fillStyle = lime;
      ctx.fillRect(29, 27, 42, 14);
      for (const x of [33, 67]) {
        circle(x, 48, 3);
        ctx.fill();
      }
      ctx.fillStyle = blue;
      ctx.fillRect(0, h * 0.2, 100, h * 0.8);
      break;
    case 'island-board':
      panel('#eab308');
      for (let y = -20; y < h; y += 28) {
        drawPolygon(ctx, [[0, y + 36], [50, y], [100, y + 36], [100, y + 50], [50, y + 14], [0, y + 50]]);
        ctx.fill();
      }
      break;
  }
}

function paintSignTile(ctx: CanvasRenderingContext2D, entry: ObservedRoadSign, ox: number, oy: number, sz: number): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.clearRect(0, 0, sz, sz);
  const pad = 4;
  const w = sz - pad * 2;
  const h = sz - pad * 2;
  const cx = sz * 0.5, cy = sz * 0.5;

  if(entry.parkBoard){
    paintParkBoard(ctx,entry.parkBoard,entry.text ?? '',sz);
    ctx.restore();
    return;
  }
  switch (entry.kind) {
    case 'no-entry': case 'no-left-turn':
    case 'crosswalk': case 'crosswalk-ahead':
    case 'school-zone': case 'school-end':
    case 'town-guide': case 'highway-guide':
    case 'bus-stop': case 'island-board':
      paintPanel(ctx, entry, pad, w);
      break;
    case 'stop': {
      const r = w * 0.49;
      const c = r * 0.414;
      const oct = (rad: number, cut: number): [number, number][] => [
        [cx - cut, cy - rad], [cx + cut, cy - rad], [cx + rad, cy - cut], [cx + rad, cy + cut],
        [cx + cut, cy + rad], [cx - cut, cy + rad], [cx - rad, cy + cut], [cx - rad, cy - cut],
      ];
      drawPolygon(ctx, oct(r, c));
      ctx.fillStyle = '#c41e1e';
      ctx.fill();
      drawPolygon(ctx, oct(r * 0.91, c * 0.91));
      ctx.strokeStyle = '#f5f6f2';
      ctx.lineWidth = Math.max(3, sz * 0.032);
      ctx.stroke();
      ctx.fillStyle = '#f5f6f2';
      ctx.font = `900 ${Math.round(sz * 0.29)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP', cx, cy + 2);
      break;
    }
    case 'yield': {
      const r = w * 0.48;
      drawPolygon(ctx, [[cx - r, cy - r * 0.82], [cx + r, cy - r * 0.82], [cx, cy + r * 0.88]]);
      ctx.fillStyle = '#c41e1e';
      ctx.fill();
      drawPolygon(ctx, [[cx - r * 0.68, cy - r * 0.60], [cx + r * 0.68, cy - r * 0.60], [cx, cy + r * 0.52]]);
      ctx.fillStyle = '#f5f6f2';
      ctx.fill();
      break;
    }
    case 'warning': {
      const r = w * 0.49;
      drawPolygon(ctx, [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]]);
      ctx.fillStyle = entry.colour === 'orange' ? '#f57430'
        : entry.symbol === 'playground' && entry.colour !== 'yellow' ? '#e2ed41' : '#eab308';
      ctx.fill();
      drawPolygon(ctx, [[cx, cy - r * 0.90], [cx + r * 0.90, cy], [cx, cy + r * 0.90], [cx - r * 0.90, cy]]);
      ctx.strokeStyle = '#141515';
      ctx.lineWidth = Math.max(3, sz * 0.03);
      ctx.stroke();
      if (entry.symbol === 'clearance' && entry.text) {
        ctx.fillStyle = '#141515';
        for (const sign of [-1, 1]) {
          const y = cy + sign*r*.32;
          drawPolygon(ctx, [[cx-r*.22,y],[cx,y+sign*r*.26],[cx+r*.22,y]]);
          ctx.fill();
        }
        ctx.font = 'bold ' + Math.round(r*.38) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(entry.text, cx, cy, r*1.23);
      } else if (!entry.symbol && entry.text==='DANGEROUS\nINTERSECTION') {
        ctx.fillStyle='#141515';
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        ctx.font='bold '+Math.round(r*.224)+'px sans-serif';
        for(const [i,line] of entry.text.split('\n').entries())
          ctx.fillText(line,cx,cy+(i-.5)*r*.242,r*1.19);
      } else if (!entry.symbol && entry.text==='WATCH FOR CHILDREN') {
        ctx.fillStyle='#141515';
        ctx.textAlign='center';
        ctx.textBaseline='middle';
        ctx.font='bold '+Math.round(r*.238)+'px sans-serif';
        for(const [i,line] of entry.text.split(' ').entries())
          ctx.fillText(line,cx,cy+(i-1)*r*.236,r*1.04);
      } else drawWarningSymbol(ctx, entry.symbol, cx, cy, r * 0.72);
      break;
    }
    case 'speed': {
      drawRoundRect(ctx, pad, pad, w, h, 8);
      ctx.fillStyle = '#f3f4ef';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#141515';
      drawRoundRect(ctx, pad + 5, pad + 5, w - 10, h - 10, 5);
      ctx.stroke();
      ctx.fillStyle = '#141515';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(sz * 0.145)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillText('MAXIMUM', cx, pad + h * 0.24);
      ctx.font = `900 ${Math.round(sz * 0.44)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillText(entry.text ?? '50', cx, pad + h * 0.64);
      break;
    }
    case 'regulatory': {
      drawRoundRect(ctx, pad, pad, w, h, 8);
      ctx.fillStyle = entry.colour==='yellow' ? '#eab308' : entry.text==='NO\nEXIT' ? '#f3e6c2' : '#f3f4ef';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#141515';
      drawRoundRect(ctx, pad + 5, pad + 5, w - 10, h - 10, 5);
      ctx.stroke();
      ctx.fillStyle = '#141515';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if(entry.colour==='red' && (entry.text==='4-WAY' || entry.text==='4 WAY' || entry.text==='2-WAY')){
        ctx.fillStyle='#b52522';
        drawRoundRect(ctx,pad+3,pad+3,w-6,h-6,6);
        ctx.fill();
        ctx.fillStyle='#f6f6ec';
        ctx.font='bold 80px Arial, sans-serif';
        ctx.fillText(entry.text,cx,cy+1,w-20);
        break;
      }
      if (entry.colour === 'yellow' && (entry.text === '45 km/h' ||
          (entry.text === '50 km/h' && entry.road === 'Gussieville Road'))) {
        ctx.font = 'bold 96px Arial, sans-serif';
        ctx.fillText(entry.text.slice(0,2), cx, h*.4, w-26);
        ctx.font = 'bold 32px Arial, sans-serif';
        ctx.fillText('km/h', cx, h*.8, w-28);
        break;
      }
      if(entry.text==='CROSSING' || entry.text==='100 m') {
        ctx.fillStyle='#eab844';
        drawRoundRect(ctx,pad+8,pad+8,w-16,h-16,5);
        ctx.fill();
        ctx.fillStyle='#151818';
      }
      if(entry.text==='MAXIMUM\n15\ntonnes' && entry.road==='Shore Road') {
        ctx.font='bold 27px Arial, sans-serif';
        ctx.fillText('MAXIMUM',cx,h*.18,w-28);
        ctx.fillText('tonnes',cx,h*.82,w-34);
        ctx.font='bold 64px Arial, sans-serif';
        ctx.fillText('15',cx,cy,w-26);
        break;
      }
      if(entry.text==='NO\nENGINE\nBRAKING') {
        ctx.fillRect(69,20,61,30);
        drawPolygon(ctx,[[29,49],[29,40],[47,39],[55,29],[66,29],[66,50]]);
        ctx.fill();
        for(const x of [48,111]){
          ctx.beginPath();
          ctx.arc(x,50,7,0,Math.PI*2);
          ctx.fill();
        }
        ctx.font='900 26px Arial, sans-serif';
        entry.text.split('\n').forEach((line,i)=>ctx.fillText(line,cx,74+i*26,w-22));
        break;
      }
      if(entry.text==='NEW') {
        ctx.save();
        ctx.translate(cx,cy);
        ctx.scale(w/100,h/100);
        for(let i=0;i<16;i++) {
          ctx.rotate(Math.PI/8);
          ctx.fillRect(-2.6,24,5.2,22);
        }
        ctx.fillStyle='#edbe38';
        ctx.fillRect(-35,-33,70,66);
        ctx.lineWidth=1.9;ctx.strokeRect(-35,-33,70,66);
        ctx.fillStyle='#141515';
        ctx.font='bold 43px Arial, sans-serif';
        ctx.fillText('NEW',0,2,61);
        ctx.restore();
        break;
      }
      const lines = (entry.text ?? 'REGULATORY').split('\n');
      const maxChars = Math.max(4, ...lines.map(l => l.length));
      const px = Math.max(12, Math.min(Math.round(sz * 0.19), Math.floor((w - 22) / (maxChars * 0.62))));
      ctx.font = `800 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      const step = Math.min(px * 1.35, (h - 28) / Math.max(1, lines.length));
      const y0 = cy - ((lines.length - 1) * step) * 0.5;
      lines.forEach((line, i) => ctx.fillText(line, cx, y0 + i * step));
      break;
    }
    case 'arrow-left':
    case 'arrow-right':
    case 'arrow-both': {
      drawRoundRect(ctx, pad, pad, w, h, 8);
      ctx.fillStyle = '#eab308';
      ctx.fill();
      drawRoundRect(ctx, pad + 5, pad + 5, w - 10, h - 10, 5);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#141515';
      ctx.stroke();
      ctx.fillStyle = '#141515';
      if (entry.kind === 'arrow-both') {
        ctx.fillRect(cx - w * 0.24, cy - h * 0.08, w * 0.48, h * 0.16);
        drawPolygon(ctx, [[cx - w * 0.40, cy], [cx - w * 0.18, cy - h * 0.24], [cx - w * 0.18, cy + h * 0.24]]);
        ctx.fill();
        drawPolygon(ctx, [[cx + w * 0.40, cy], [cx + w * 0.18, cy - h * 0.24], [cx + w * 0.18, cy + h * 0.24]]);
        ctx.fill();
      } else {
        const s = entry.kind === 'arrow-right' ? 1 : -1;
        ctx.fillRect(cx - s * w * 0.34 - (s < 0 ? w * 0.46 : 0), cy - h * 0.10, w * 0.46, h * 0.20);
        drawPolygon(ctx, [
          [cx + s * w * 0.38, cy],
          [cx + s * w * 0.08, cy - h * 0.30],
          [cx + s * w * 0.08, cy + h * 0.30],
        ]);
        ctx.fill();
      }
      break;
    }
    case 'chevron-left':
    case 'chevron-right': {
      drawRoundRect(ctx, pad, pad, w, h, 6);
      ctx.fillStyle = '#eab308';
      ctx.fill();
      ctx.fillStyle = '#141515';
      const s = entry.kind === 'chevron-right' ? 1 : -1;
      drawPolygon(ctx, [
        [cx - s * w * 0.28, pad + h * 0.10],
        [cx + s * w * 0.04, pad + h * 0.10],
        [cx + s * w * 0.36, cy],
        [cx + s * w * 0.04, pad + h * 0.90],
        [cx - s * w * 0.28, pad + h * 0.90],
        [cx + s * w * 0.04, cy],
      ]);
      ctx.fill();
      break;
    }
    case 'hazard-left':
    case 'hazard-right': {
      ctx.save();
      drawRoundRect(ctx, pad, pad, w, h, 4);
      ctx.clip();
      ctx.fillStyle = '#eab308';
      ctx.fillRect(pad, pad, w, h);
      ctx.fillStyle = '#141515';
      const slope = entry.kind === 'hazard-left' ? 1 : -1;
      const band = h * 0.16;
      for (let y = -h; y < h * 2; y += band * 2) {
        drawPolygon(ctx, [
          [pad - 10, pad + y],
          [pad + w + 10, pad + y + slope * w * 0.55],
          [pad + w + 10, pad + y + band + slope * w * 0.55],
          [pad - 10, pad + y + band],
        ]);
        ctx.fill();
      }
      ctx.restore();
      drawRoundRect(ctx, pad, pad, w, h, 4);
      ctx.strokeStyle = '#141515';
      ctx.lineWidth = 3;
      ctx.stroke();
      break;
    }
    case 'street-name':
      if (entry.colour === 'blue') {
        paintPanel(ctx, entry, pad, w);
        break;
      }
      // Green blades use the original guide layout.
    case 'guide': {
      if (entry.road === 'Highway 19' && entry.exact && entry.text === 'Celtic Shores\nCoastal Trail\nP →') {
        const [coast, trail, parking] = entry.text.split('\n');
        ctx.fillStyle = '#277b87';
        ctx.fillRect(pad, pad, w, h);
        ctx.fillStyle = '#f2efe5';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold ' + Math.round(h * .18) + 'px Arial, sans-serif';
        ctx.fillText(coast, cx, cy - h * .23, w - 12);
        ctx.fillText(trail, cx, cy + h * .02, w - 12);
        ctx.fillRect(pad, pad + h * .69, w, h * .31);
        ctx.fillStyle = '#245582';
        ctx.font = 'bold ' + Math.round(h * .23) + 'px Arial, sans-serif';
        ctx.fillText(parking, cx, cy + h * .35, w - 12);
        break;
      }
      if (entry.unnamedRoad === 815 && entry.text === "Christy's Look-Off\nCeilidh Coastal Trail") {
        const [title, trail] = entry.text.split('\n');
        ctx.fillStyle = '#f3f1e9';
        ctx.fillRect(pad, pad, w, h);
        ctx.strokeStyle = '#8a5749';
        ctx.lineWidth = 2;
        ctx.strokeRect(pad + 4, pad + 4, w - 8, h - 8);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#176e51';
        ctx.font = 'bold ' + Math.round(h * .52) + 'px Georgia, serif';
        ctx.fillText(title, cx, cy - h * .14, w - 20);
        ctx.fillRect(pad + 12, cy + h * .34, w - 24, h * .045);
        ctx.fillStyle = '#393837';
        ctx.font = 'bold ' + Math.round(h * .21) + 'px Arial, sans-serif';
        ctx.fillText(trail, cx, cy + h * .18, w - 38);
        break;
      }
      if(campusBoard(entry) || (entry.colour==='blue' && entry.text==='Point Tupper\nHeavy Industrial Park')){
        paintPanel(ctx,entry,pad,w);
        break;
      }
      drawRoundRect(ctx, pad, pad, w, h, 7);
      const ink = entry.colour === 'white' || entry.colour === 'yellow' ? '#141515' : '#f5f6f2';
      ctx.fillStyle = entry.colour === 'white' ? '#f5f6f2' : entry.colour === 'yellow' ? '#eab308' : entry.colour === 'red' ? '#b71e20'
        : entry.road === 'Judique Flyer Trail' && entry.colour === 'blue' ? '#195787' : '#0d6840';
      ctx.fill();
      drawRoundRect(ctx, pad + 5, pad + 5, w - 10, h - 10, 5);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = (entry.text ?? entry.road.toUpperCase()).split('\n');
      if (entry.exact && entry.road === 'Highway 105' && lines[0] === 'EXIT 2') {
        const height = h * .37;
        ctx.fillStyle = '#f2bd31';
        ctx.fillRect(pad, pad, w, height);
        ctx.strokeStyle = ctx.fillStyle = '#161714';
        ctx.strokeRect(pad + 4, pad + 4, w - 8, height - 8);
        ctx.font = 'bold ' + Math.round(height * .72) + 'px Arial, sans-serif';
        ctx.fillText(lines[0], cx, pad + height * .52, w * .74);
        ctx.fillStyle = ink;
        ctx.font = 'bold ' + Math.round(h * .228) + 'px Arial, sans-serif';
        for (let i = 1; i <= 2; i++) ctx.fillText(lines[i], cx, pad + h * (.222 + .297 * i), w - 21);
        break;
      }
      // The Judique distance and turn boards are wide. The square atlas
      // stretches to fit the board, so size the letters by row height here.
      if (entry.exact && entry.kind === 'guide' && (entry.road === 'Highway 19' || entry.road === 'Highway 105' || entry.singlePost)) {
        const step = (h - 18) / lines.length;
        ctx.font = 'bold ' + Math.round(step * .79) + 'px Arial, sans-serif';
        lines.forEach((line, i) => ctx.fillText(line, cx, cy + (i - (lines.length - 1) / 2) * step, w - 22));
        break;
      }
      if(entry.text==='Port Hawkesbury\n← Paper' || entry.text==='← STRAIT SUPPLIES'){
        // The atlas stretches a square tile to fit each wide panel.
        ctx.font='800 '+(lines.length===1?89:44)+'px Arial, sans-serif';
        lines.forEach((line,i)=>ctx.fillText(line,cx,cy+(i-(lines.length-1)*.5)*59,w-22));
        break;
      }
      const maxChars = Math.max(5, ...lines.map(l => l.length));
      const px = Math.max(12, Math.min(Math.round(sz * 0.24), Math.floor((w - 22) / (maxChars * 0.60))));
      ctx.font = `800 ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      const step = Math.min(px * 1.35, (h - 24) / Math.max(1, lines.length));
      const y0 = cy - ((lines.length - 1) * step) * 0.5;
      lines.forEach((line, i) => ctx.fillText(line, cx, y0 + i * step, w - 22));
      break;
    }
    case 'route': {
      drawRoundRect(ctx, pad, pad, w, h, 10);
      ctx.fillStyle = '#f3f4ef';
      ctx.fill();
      drawRoundRect(ctx, pad + 5, pad + 5, w - 10, h - 10, 7);
      ctx.strokeStyle = '#0d6840';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#0d6840';
      ctx.fillRect(pad + 6, pad + 6, w - 12, h * 0.26);
      ctx.fillStyle = '#f5f6f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(sz * 0.13)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillText('NS', cx, pad + h * 0.18);
      ctx.fillStyle = '#141515';
      ctx.font = `900 ${Math.round(sz * 0.40)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.fillText(entry.text ?? '19', cx, pad + h * 0.63);
      break;
    }
    case 'rail-crossbuck': {
      ctx.lineCap = 'butt';
      for (const [color, lw] of [['#c41e1e', sz * 0.18], ['#f5f6f2', sz * 0.12]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(pad + w * 0.12, pad + h * 0.12);
        ctx.lineTo(pad + w * 0.88, pad + h * 0.88);
        ctx.moveTo(pad + w * 0.88, pad + h * 0.12);
        ctx.lineTo(pad + w * 0.12, pad + h * 0.88);
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

interface SignRecord {
  tipping?: Tipping;
  readonly sign: PlacedRoadSign;
  readonly start: number;
  readonly end: number;
  baseY: number;
  grounded: boolean;
}

interface SignCell {
  readonly key: string;
  readonly signs: PlacedRoadSign[];
  readonly poleBoards: boolean;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  mesh: THREE.Mesh | null;
  records: SignRecord[];
  baseY: Float32Array | null;
  lastRevision: number;
  lastBridgeRevision: number;
}

/**
 * Runtime renderer for official roadside signs observed in dash-cam footage.
 * Spatially partitioned into 512 m cells with lazy GPU creation and full GPU disposal when out of range.
 */
export class RoadSigns {
  readonly group = new THREE.Group();
  readonly placed: readonly PlacedRoadSign[];
  readonly network?: ReturnType<typeof signedNetwork>;
  private readonly cullRange: number;
  private readonly cells: SignCell[] = [];
  private readonly fallen=new Map<PlacedRoadSign,Tilt>();
  tip(sign: PlacedRoadSign, tilt?: Tilt) {
    if(tilt)this.fallen.set(sign,tilt);else this.fallen.delete(sign);
    for(const cell of this.cells){
      if(!cell.mesh || sign.x<cell.minX || sign.x>cell.maxX || sign.z<cell.minZ || sign.z>cell.maxZ)continue;
      const rec=cell.records.find(r=>r.sign===sign);
      if(rec?.grounded)this.applyTilt(cell.mesh.geometry,rec,tilt);
    }
  }
  private applyTilt(geometry:THREE.BufferGeometry,rec:SignRecord,tilt?:Tilt){
    const bend=rec.tipping??=new Tipping(geometry,rec.start,rec.end,rec.sign.x,rec.baseY,rec.sign.z);
    bend.apply(rec.baseY,tilt);
    if(!tilt)rec.tipping=undefined;
  }
  private atlas: THREE.CanvasTexture | null = null;
  private material: THREE.MeshLambertMaterial | null = null;
  private keyIndex = new Map<string, number>();
  private atlasCols = 1;
  private atlasRows = 1;

  constructor(
    private readonly roads: Roads,
    private readonly terrain: Terrain,
    village: readonly [number, number],
    low: boolean,
    modern = true,
    entries: readonly ObservedRoadSign[] = OBSERVED_ROAD_SIGNS,
    private readonly props?: Pick<Props,'signPole'|'signGround'|'onPoleUpdate'> | null,
    private readonly darkness = 0,
  ) {
    this.group.name = 'Observed road signs';
    this.cullRange = low ? CULL_LOW : CULL_HIGH;
    const placed=resolveObservedSigns(roads.roads,village,modern && !terrain.cartRoads,entries);
    if (modern && !terrain.cartRoads && terrain.manifest?.mid) {
      this.network = signedNetwork(roads, terrain.manifest, placed);
      placed.push(...this.network.generated);
    }
    this.placed=placed.flatMap(sign=>{
      if(!sign.entry.onPole)return [sign];
      const post=props?.signPole(sign.entry.poleRoad??sign.roadId,sign.x,sign.z);
      if(!post)return sign.entry.kind==='stop' ? [sign] : [];
      return [{...sign,x:post.x,z:post.z,poleIndex:post.index}];
    });

    const byCell = new Map<string, PlacedRoadSign[]>();
    for (const s of this.placed) {
      const key = `${Math.floor(s.x / CELL_SIZE)},${Math.floor(s.z / CELL_SIZE)}`;
      let list = byCell.get(key);
      if (!list) byCell.set(key, list = []);
      list.push(s);
    }
    for (const [key, signs] of byCell) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const s of signs) {
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
        if (s.z < minZ) minZ = s.z;
        if (s.z > maxZ) maxZ = s.z;
      }
      this.cells.push({
        key, signs, minX, maxX, minZ, maxZ, poleBoards:signs.some(s=>s.poleIndex!==undefined),
        mesh: null, records: [], baseY: null,
        lastRevision: -1, lastBridgeRevision: -1,
      });
    }
    // Signs normally update first. A held frame can update only Props.
    const mounted=this.cells.filter(c=>c.poleBoards);
    if(mounted.length)this.detach=props!.onPoleUpdate(()=>{
      for(const cell of mounted)if(cell.mesh)
        this.groundCell(cell,cell.lastRevision,cell.lastBridgeRevision,true);
    });
  }
  private readonly detach?: ()=>void;

  private ensureSharedResources(): boolean {
    if (this.atlas && this.material) return true;
    if (!this.placed.length || typeof document === 'undefined') return false;

    const keyIndex = new Map<string, number>();
    const uniqueEntries: ObservedRoadSign[] = [];
    for (const sign of this.placed) for (const p of panelsOnPost(sign)) {
      const k = signKey(p.entry);
      if (!keyIndex.has(k)) {
        keyIndex.set(k, uniqueEntries.length);
        uniqueEntries.push(p.entry);
      }
    }
    const slots = uniqueEntries.length + 1;
    const cols = Math.ceil(Math.sqrt(slots));
    const rows = Math.ceil(slots / cols);
    const canvas = document.createElement('canvas');
    canvas.width = cols * TILE_PX;
    canvas.height = rows * TILE_PX;
    const inset = 32;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      uniqueEntries.forEach((entry, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        paintSignTile(ctx, entry, col * TILE_PX, row * TILE_PX, TILE_PX);
      });
      // Leave two clear texels around the white patch at mip 4.
      const span = TILE_PX - 2 * inset;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(canvas.width - TILE_PX + inset, canvas.height - TILE_PX + inset, span, span);
    }
    const atlas = new THREE.CanvasTexture(canvas);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = 4;
    atlas.needsUpdate = true;

    this.keyIndex = keyIndex;
    this.atlasCols = cols;
    this.atlasRows = rows;
    this.atlas = atlas;
    // Reflective white faces need some light even in LOW without headlamps.
    // A second UV channel samples the same GPU atlas. The post patch is white
    // and the clear margin beside it reads as black in the light map.
    const reflector = atlas.clone();
    reflector.channel = 1;
    const margin = inset / 2, step = TILE_PX / 2 - margin;
    reflector.offset.set(1 - margin / canvas.width, margin / canvas.height);
    reflector.repeat.set(-step / canvas.width, step / canvas.height);
    this.material = new THREE.MeshLambertMaterial({
      map: atlas, vertexColors: true, lightMap: reflector, lightMapIntensity: .55 + 1.5 * this.darkness,
      alphaTest: 0.5,
      side: THREE.FrontSide,
    });
    artTag(this.material, 'sign');
    return true;
  }

  private buildCell(cell: SignCell): void {
    if (cell.mesh || !this.ensureSharedResources()) return;
    const positions: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = [];
    const uv: number[] = [], reflective: number[] = [];
    const postU = 1 - 0.5 / this.atlasCols, postV = 0.5 / this.atlasRows;
    const records: SignRecord[] = [];

    const pushBox = (
      cx: number, cy: number, cz: number, yaw: number,
      lx: number, ly: number, lz: number,
      w: number, h: number, d: number,
      r: number, g: number, b: number,
    ) => {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
      const toW = (px: number, py: number, pz: number): [number, number, number] => [
        cx + px * cos + pz * sin,
        cy + py,
        cz - px * sin + pz * cos,
      ];
      const toN = (nx: number, ny: number, nz: number): [number, number, number] => [
        nx * cos + nz * sin,
        ny,
        -nx * sin + nz * cos,
      ];
      const faces: { n: [number, number, number]; v: [number, number, number][] }[] = [
        { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
        { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
        { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
        { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
        { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
      ];
      for (const f of faces) {
        const base = positions.length / 3;
        const [nx, ny, nz] = toN(f.n[0], f.n[1], f.n[2]);
        for (const [vx, vy, vz] of f.v) {
          const [wx, wy, wz] = toW(lx + vx, ly + vy, lz + vz);
          positions.push(wx, wy, wz);
          normals.push(nx, ny, nz);
          colors.push(r, g, b);
          uv.push(postU, postV);
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };

    // Push a shaped grey metallic backplate (facing local -Z) for non-rectangular signs so behind-views never mirror the front.
    const pushBackPoly = (
      cx: number, cy: number, cz: number, yaw: number,
      poly: readonly [number, number][],
      bz: number,
    ) => {
      if (poly.length < 3) return;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const nx = -sin, ny = 0, nz = -cos;
      const base = positions.length / 3;
      for (const [lx, ly] of poly) {
        positions.push(cx + lx * cos + bz * sin, cy + ly, cz - lx * sin + bz * cos);
        normals.push(nx, ny, nz);
        colors.push(0.48, 0.50, 0.51);
        uv.push(postU, postV);
      }
      // Polygons are wound clockwise in local XY, so (base, base + i, base + i + 1) faces outward along -Z.
      for (let i = 1; i < poly.length - 1; i++) {
        indices.push(base, base + i, base + i + 1);
      }
    };

    // A lower island board uses the post of the split warning above it.
    const splitPosts = new Set(cell.signs.filter(s => s.entry.symbol === 'split').map(s => `${s.x},${s.z}`));
    for (const post of cell.signs) for(const plate of panelsOnPost(post)) {
      // Keep the face just outside the timber. Its pivot stays on the pole axis.
      const sign=post.poleIndex===undefined ? plate : {...plate,
        x:plate.x+.136*Math.sin(plate.yaw),z:plate.z+.136*Math.cos(plate.yaw)};
      const start = positions.length / 3;
      const topY = sign.bottomY + sign.height;
      const top = shapedTop(sign.entry.kind, sign.width * 0.475, sign.height * 0.475);
      // The post stays below the plate where it stands, so it never shows above a shaped top.
      const lowTop = top ? sign.bottomY + sign.height * 0.5 + top[top.length >> 1][1] - 0.04 : topY;
      const supportTop = sign.assembledHeight!==undefined ? sign.assembledHeight - .044 : Math.min(topY - 0.08, lowTop);
      const postH = supportTop + POST_FOOT;
      const postMidY = -POST_FOOT + postH * 0.5;
      const shared = post.poleIndex!==undefined || post!==plate || sign.entry.kind === 'island-board' && splitPosts.has(`${sign.x},${sign.z}`);
      const frame=sign.frame;
      if(frame && !shared && campusBoard(sign.entry)){
        // Mount the panel between two steel uprights. Neither post crosses the back face.
        for(const x of [-frame.post,frame.post]){
          pushBox(sign.x,0,sign.z,sign.yaw,x,(frame.head-POST_FOOT)/2,0,
            frame.foot*2,frame.head+POST_FOOT,frame.half*2,.32,.36,.4);
        }
      }else if(frame && !shared){
        const timber=(x:number,y:number,w:number,h:number,d:number)=>
          pushBox(sign.x,0,sign.z,sign.yaw,x,y,0,w,h,d,.357,.269,.167);
        for(const x of [-frame.post,frame.post]){
          timber(x,(frame.head-POST_FOOT)/2,.15,frame.head+POST_FOOT,.15);
          if(sign.entry.parkBoard==='trail')
            pushBox(sign.x,0,sign.z,sign.yaw,x,.055,0,2*frame.foot,.73,2*frame.half,.494,.43,.335);
        }
        if(sign.entry.parkBoard==='trail')timber(0,frame.head-.12,frame.beam*2,.14,.123);
        else timber(0,topY+.025,frame.beam*2,.062,.09);
        timber(0,sign.bottomY-.026,sign.width,.068,.09);
      }
      const across105 = sign.entry.kind === 'highway-guide' && sign.entry.road === 'Riverside Road';
      const postXs = shared || frame ? [] : across105 ? [-sign.width*.41, 0, sign.width*.41]
        : sign.twoPost ? [-sign.width*.34, sign.width*.34] : [0];
      for (const px of postXs) {
        pushBox(sign.x, 0, sign.z, sign.yaw, px, postMidY, -POST_D * 0.5 - BACK_THICK, POST_W, postH, POST_D, 0.42, 0.44, 0.45);
      }

      const hw = sign.width * 0.5, hh = sign.height * 0.5;
      const fcy = sign.bottomY + hh;
      const bz = -0.004;
      if (sign.entry.kind === 'stop') {
        const rx = hw * 0.94, ry = hh * 0.94, cx = rx * 0.414, cy = ry * 0.414;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [
          [-cx, ry], [cx, ry], [rx, cy], [rx, -cy],
          [cx, -ry], [-cx, -ry], [-rx, -cy], [-rx, cy],
        ], bz);
      } else if (sign.entry.kind === 'yield') {
        const rx = hw * 0.92, ry = hh * 0.92;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[-rx, ry * 0.82], [rx, ry * 0.82], [0, -ry * 0.88]], bz);
      } else if (sign.entry.kind === 'warning') {
        const rx = hw * 0.94, ry = hh * 0.94;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[0, ry], [rx, 0], [0, -ry], [-rx, 0]], bz);
      } else if (sign.entry.kind === 'school-zone') {
        const x = hw * 0.95, y = hh * 0.95;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[0, y], [x, y * 0.62], [x, -y], [-x, -y], [-x, y * 0.62]], bz);
      } else if (top) {
        const x = hw * 0.95, y = hh * 0.95;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[-x, -y], ...top, [x, -y]], bz);
      } else if (sign.entry.size && sign.entry.kind !== 'rail-crossbuck') {
        // The two faces of the field board replace the metal back.
        const x = hw * 0.95, y = hh * 0.95;
        if(!twoSided(sign.entry))
          pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[-x, y], [x, y], [x, -y], [-x, -y]], bz);
      } else if (sign.entry.kind === 'rail-crossbuck') {
        const a = hw * 0.78, t = hw * 0.14;
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[-a - t, a - t], [-a + t, a + t], [a + t, -a + t], [a - t, -a - t]], bz);
        pushBackPoly(sign.x, fcy, sign.z, sign.yaw, [[a - t, a + t], [a + t, a - t], [-a + t, -a - t], [-a - t, -a + t]], bz);
      } else {
        pushBox(sign.x, 0, sign.z, sign.yaw, 0, fcy, -BACK_THICK * 0.5, sign.width, sign.height, BACK_THICK, 0.48, 0.50, 0.51);
      }

      const slot = this.keyIndex.get(signKey(sign.entry)) ?? 0;
      const col = slot % this.atlasCols, row = Math.floor(slot / this.atlasCols);
      const u0 = (col + 0.01) / this.atlasCols, u1 = (col + 0.99) / this.atlasCols;
      const v1 = 1 - (row + 0.01) / this.atlasRows, v0 = 1 - (row + 0.99) / this.atlasRows;
      const cos = Math.cos(sign.yaw), sin = Math.sin(sign.yaw);
      const fz = 0.008;
      const base = positions.length / 3;
      if (sign.entry.kind === 'speed') reflective.push(base);
      const nx = sin, nz = cos;
      const corners: [number, number, number, number][] = [
        [-hw, fcy - hh, u0, v0],
        [hw, fcy - hh, u1, v0],
        [hw, fcy + hh, u1, v1],
        [-hw, fcy + hh, u0, v1],
      ];
      for (const [lx, ly, u, v] of corners) {
        positions.push(sign.x + lx * cos + fz * sin, ly, sign.z - lx * sin + fz * cos);
        normals.push(nx, 0, nz);
        uv.push(u, v);
        colors.push(1, 1, 1);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      const end = positions.length / 3;

      // Adjacent panels on a shared post move and reground as one object.
      if (plate === post) records.push({ sign:post, start, end, baseY: 0, grounded: false });
      else records[records.length-1] = { ...records[records.length-1], end };
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const light = new Uint8Array(positions.length / 3 * 2);
    for (const base of reflective) light.fill(255, base * 2, (base + 4) * 2);
    geometry.setAttribute('uv1', new THREE.Uint8BufferAttribute(light, 2, true));
    geometry.setIndex(indices);
    cell.mesh = new THREE.Mesh(geometry, this.material!);
    cell.mesh.name = `road-signs-${cell.key}`;
    cell.baseY = new Float32Array(positions.length / 3);
    for (let i = 0; i < cell.baseY.length; i++) cell.baseY[i] = positions[i * 3 + 1];
    cell.records = records;
    cell.lastRevision = -1;
    cell.lastBridgeRevision = -1;
    this.group.add(cell.mesh);
  }

  private disposeCell(cell: SignCell): void {
    if (cell.mesh) {
      this.group.remove(cell.mesh);
      cell.mesh.geometry.dispose();
      cell.mesh = null;
    }
    cell.records = [];
    cell.baseY = null;
    cell.lastRevision = -1;
    cell.lastBridgeRevision = -1;
  }

  private releaseSharedResources(): void {
    if (this.material) { this.material.lightMap?.dispose(); this.material.dispose(); this.material = null; }
    if (this.atlas) { this.atlas.dispose(); this.atlas = null; }
  }

  private groundCell(cell: SignCell, rev: number, bRev: number, polesOnly=false): void {
    if (!cell.mesh || !cell.baseY) return;
    if (!polesOnly && rev === cell.lastRevision && bRev === cell.lastBridgeRevision) return;
    cell.lastRevision = rev;
    cell.lastBridgeRevision = bRev;

    const pAttr = cell.mesh.geometry.attributes.position as THREE.BufferAttribute;
    let dirty = false;
    for (const rec of cell.records) {
      const i=rec.sign.poleIndex;
      if(polesOnly && i===undefined)continue;
      const h=i===undefined ? this.terrain.heightAt(rec.sign.x,rec.sign.z) : this.props!.signGround(i);
      const y = h ?? -500;
      const ok = h !== null;
      if (rec.grounded === ok && Math.abs(y - rec.baseY) < 1e-3) continue;
      rec.baseY = y;
      rec.grounded = ok;
      for (let v = rec.start; v < rec.end; v++) pAttr.setY(v, cell.baseY[v] + y);
      const tilt=this.fallen.get(rec.sign);
      if(ok && (tilt || rec.tipping))this.applyTilt(cell.mesh.geometry,rec,tilt);
      dirty = true;
    }
    if (dirty) {
      pAttr.needsUpdate = true;
      cell.mesh.geometry.computeBoundingSphere();
    }
  }

  update(camera: THREE.Vector3): void {
    if (!this.cells.length) return;
    const r = this.cullRange;
    const r2 = r * r;
    const rev = this.terrain.dataRevision;
    const bRev = this.roads.bridgeRevision ?? 0;
    let activeCount = 0;

    for (const cell of this.cells) {
      const cx = Math.max(cell.minX, Math.min(camera.x, cell.maxX));
      const cz = Math.max(cell.minZ, Math.min(camera.z, cell.maxZ));
      const d2 = (camera.x - cx) ** 2 + (camera.z - cz) ** 2;
      if (d2 <= r2) {
        if (!cell.mesh) this.buildCell(cell);
        if (cell.mesh) {
          this.groundCell(cell, rev, bRev);
          activeCount++;
        }
      } else if (cell.mesh) {
        this.disposeCell(cell);
      }
    }

    if (activeCount === 0) {
      this.releaseSharedResources();
      this.group.visible = false;
    } else {
      this.group.visible = true;
    }
  }

  dispose(): void {
    this.detach?.();
    for (const cell of this.cells) this.disposeCell(cell);
    this.releaseSharedResources();
    this.group.clear();
  }
}
