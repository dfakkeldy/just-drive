import type { Building } from './buildings';
import { clearForBlocks } from './hawkesbury-closures';
import { openSite } from './hawkesbury-court-roads';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import type { ObservedRoadSign } from './road-signs';
import type { Solid } from './parked';
import type { StreetField } from './hawkesbury-road-field';

const distance = (a: Point, b: Point) => Math.hypot(a[0]-b[0],a[1]-b[1]);
const fork: Point = [627367.86,5053305.25], branch: Point = [627390.46,5053326.21];
const pier: Point = [627458.2,5053364.67], west: Point = [627454.83,5053369.99];
const landing: Point = [627482.1,5053380.33], east: Point = [627478.37,5053385.71];
const turn: Point = [627498.19,5053395.24];
const island: Point = [627447.31,5053513.54];

// The two decks have separate contact surfaces. Follow a common line
// for route choice only, then drive on the proper side of the median.
const median: Point[] = [
  fork,[627373.2,5053310.14],[627378.1,5053313.44],[627382.09,5053316.39],
  [627386.99,5053319.73],[627395.14,5053325.42],[627406.71,5053333.3],
  [627422.4,5053344.01],[627433.12,5053351.36],[627446.32,5053360.41],
  [627456.24,5053367.21],[627463.79,5053372.18],[627472.15,5053377.66],
  [627479.65,5053382.58],[627486.82,5053387.21],[627493.28,5053391.41],turn,
];

function chain(points: Point[]) {
  const metres=[0];
  for(let i=1;i<points.length;i++)metres.push(metres[i-1]+distance(points[i],points[i-1]));
  function at(m: number, right: number): Point {
    let i=1;
    while (i<metres.length-1 && metres[i]<m) i++;
    const a=points[i-1], b=points[i], run=metres[i]-metres[i-1];
    const t=(m-metres[i-1])/run;
    const before=points[Math.max(0,i-2)], after=points[Math.min(i+1,points.length-1)];
    const dx=(1-t)*(b[0]-before[0])+t*(after[0]-a[0]);
    const dy=(1-t)*(b[1]-before[1])+t*(after[1]-a[1]);
    const scale=right/Math.hypot(dx,dy);
    return [a[0]+t*(b[0]-a[0])+scale*dy,a[1]+t*(b[1]-a[1])-scale*dx];
  }
  return {metres,at,end:metres.at(-1)!};
}

export function granvilleLink(roads: readonly Road[], village: readonly [number,number],
    field: StreetField, paint: PaintShape[], signs: ObservedRoadSign[], walls: Solid[],
    poles: [Point,Point][], buildings: readonly Building[]) {
  // The town end has a U-shaped map line stopping at the edge of
  // Reeves. Retire this fit if the land acquires a real connection.
  function part(name: string, first: Point, last: Point, n: number, bridge=false) {
    const all=roads.filter(r=>r.name===name && r.pts.length>=2 &&
      (distance(first,r.pts[0])<.8 && distance(last,r.pts.at(-1)!)<.8 ||
       distance(last,r.pts[0])<.8 && distance(first,r.pts.at(-1)!)<.8));
    if(all.length!==1)return;
    const r=all[0], highway=name==='Reeves Street';
    if (r.kind!==(highway ? 1 : 2) || !!r.bridge!==bridge || r.pts.length!==n ||
      r.pavement || r.taper || r.correction || r.deckSection || r.openRange ||
      r.startDirection!==undefined || r.tourRoute!==undefined || Math.abs(r.halfWidth-(highway ? 3.6 : 3))>.01) return;
    const points=distance(first,r.pts[0])<.1 ? r.pts : [...r.pts].reverse();
    if (distance(first,points[0])>.035 || distance(last,points.at(-1)!)>.035) return;
    return {r,points};
  }
  const gran='Granville Street';
  const approach=part(gran,fork,[628763.91,5051781.04],599);
  const up=part(gran,pier,fork,28), down=part(gran,west,branch,20);
  const out=part(gran,landing,pier,8,true), into=part(gran,east,west,8,true);
  const u=part(gran,landing,east,10), join=part(gran,branch,fork,8);
  const highway=part('Reeves Street',[626490.4,5054423.96],[627514.01,5053372.14],385);
  if(!approach || !up || !down || !out || !into || !u || !join || !highway) return;
  if(distance(highway.points[377],turn)>.04 || distance(u.points[5],[627491.13,5053390.91])>.04 ||
     distance(approach.points[1],[627364.56,5053302.99])>.04) return;
  const shore=part('Embree Island Road',island,[627084.01,5053741.74],117);
  const ramp=part(gran,island,[627433.51,5053401.44],29);
  const small=part(gran,[627433.51,5053401.44],[627425.31,5053379.64],7,true);
  const returnLane=part(gran,[627425.31,5053379.64],branch,17);
  if (!shore || !ramp || !small || !returnLane ||
      distance(shore.points[2],[627439.33,5053512.88])>.04 ||
      distance(ramp.points[14],[627445.36,5053457.89])>.04 ||
      distance(returnLane.points[8],[627409.39,5053351.98])>.04) return;
  const measured=[approach,up,down,out,into,u,join,highway,shore,ramp,small,returnLane];
  const known=new Set(measured.map(({r})=>r));
  const rest=roads.filter(r=>!known.has(r));
  if (!clearForBlocks(rest,buildings)) return;
  // New roads may start at a single old abutment or run through a
  // blocked mouth without replacing one of the named segments.
  for (const [e,n,az,half,width] of [
    [627489,5053389,57,16,10],[627435,5053512,159,11,5],
    [627449,5053471,153,15,5],[627411,5053356,123,6,4],
  ]) if(!openSite(rest,buildings,e,n,az*Math.PI/180,half,width))return;
  for (const [p,e,n] of [
    [shore.points[5],627427.38,5053511.76],[ramp.points[11],627446.65,5053469.76],
    [returnLane.points[7],627411.64,5053355.29],[join.points[4],627378,5053315.47],
    [highway.points[342],627443.65,5053523.94],[highway.points[347],627450.65,5053505.2],
    [highway.points[353],627459.48,5053482.88],[highway.points[357],627465.31,5053467.97],
  ] as const) if(distance(p,[e,n])>.04)return;
  const link=chain(median);
  // Check both bridge centre lines and the long straight. A different
  // pair of decks or a shifted landing needs its own route.
  const inbound=[...into.points,...down.points.slice(1)], outbound=[...out.points,...up.points.slice(1)];
  for (const [side,points] of [[-1,inbound],[1,outbound]] as const) {
    const leg=chain(points);
    for(let i=0;i<points.length && leg.metres[i]<=105;i++) {
      if (distance(points[i],link.at(link.metres[10]+leg.metres[7]-leg.metres[i],side*3.2))>.66) return;
    }
  }
  const directions=new Map<number,-1|0|1>();
  for(const closed of [u,ramp,small,returnLane])directions.set(closed.r.id,0);
  for(const way of [up,out])directions.set(way.r.id,way.points===way.r.pts ? -1 : 1);
  for(const way of [into,down,join])directions.set(way.r.id,way.points===way.r.pts ? 1 : -1);
  const drivers=new Map<number, Road['tourRoute']>();
  for (const {r} of [join,out,into,down,u,ramp,small,returnLane]) drivers.set(r.id,false);
  drivers.set(up.r.id,{pts:median,throughLanes:[[0,.06,3.12],[7,2.18,2.21],[18,3.07,3.15],
    [32,3.24,3.24],[97,3.17,3.17],[136,3.24,3.24],[148,3.21,3.2],[link.end,3.1,3.1]]});
  // The painted centre is offset towards the water on the approach.
  drivers.set(approach.r.id,{pts:approach.points,
    throughLanes:[[0,3.12,.06],[95,3.18,.14],[172,3.15,.18],[210,1.92,1.92]]});

  const drawing = (points: Point[], station: number, tint: readonly [number,number,number], lift=.012) =>
    paint.push({street:gran,baseEnd:link.end,station,points,tint,lift,colour:'white'});
  const grey = [.56,.55,.51] as const, grass=[.141,.20,.062] as const;
  function strip(a:number,b:number,l:number,r:number,tint:readonly [number,number,number],h=.012) {
    const count=Math.ceil((b-a)/2);
    for(let i=0;i<count;i++){
      const m=a+(b-a)*i/count, n=a+(b-a)*(i+1)/count;
      drawing([link.at(m,r),link.at(n,r),link.at(n,l),link.at(m,l)],m,tint,h);
    }
  }
  strip(17.78,106.8,-.83,.83,grey,.085);
  strip(18.2,106.57,-.62,.62,grass,.105);
  strip(16.5,106.7,5.03,5.15,[.79,.76,.65]);
  // The landing itself is part of the bridge approach. The ground
  // under the stop line is lower than the visible deck.
  const bar:Point[]=[];
  for(let i=0;i<=12;i++) {
    const x=.65+i*.427;
    bar.push(link.at(139.21,x),link.at(139.76,x));
  }
  const yellow=[.84,.6,.13] as const;
  for(const side of [-1,1]) {
    for(let m=0;m<18;m++) {
      const near=(s:number)=>-1.56*Math.max(0,1-s/10)+side*(.13+.96*s/18);
      drawing([link.at(m,near(m)+.06),link.at(m+1,near(m+1)+.06),
        link.at(m+1,near(m+1)-.06),link.at(m,near(m)-.06)],m,yellow);
    }
  }
  // Keep the median strip separate from both decks and the asphalt
  // landing. The connector widens into the two turns at Reeves.
  const last=median.slice(13);
  field.add(last,chain(last).metres,{edges:[[0,-6.15,6.15],[5,-6.25,6.48],
    [11,-7.27,7.53],[14,-10.48,10.67],[17.55,-11.16,11.24]],curbs:[],wear:[]},1);
  for(const [m,x,bearing,kind] of [[18,0,56,'island-board'],[139.12,7.14,57,'stop'],
      [103.3,6.06,57,'hazard-right'],[137.5,-6.95,237,'hazard-right']] as const) {
    signs.push({road:gran,at:link.at(m,x),bearing,side:1,kind,exact:true});
  }
  // Thin base casting at the tip of the divider.
  strip(137.91,139.01,-.52,.52,grey,.56);
  for (const [a,b] of [[137.91,139.01],[139.01,137.91]]) {
    const side = a<b ? .52 : -.52;
    const p=link.at(a,side), q=link.at(b,side), t=link.at(a,-side);
    for(const [u,v] of [[p,q],[t,p]]) paint.push({street:gran,baseEnd:link.end,station:138.46,
      points:[u,v,v,u],tint:grey,colour:'white',heights:[-.25,-.25,.56,.56]});
  }
  const [e,n]=link.at(138.46,0);
  walls.push({x:e-village[0],z:village[1]-n,heading:57*Math.PI/180,half:.55,halfWidth:.52});
  poles.push([[627441.429,5053368.367],link.at(95,0)],[[627381.509,5053305.394],link.at(49,0)]);
  // The cul-de-sac is still reachable from the west. End the driving
  // line short of the blocks for local drivers and the tour. The full
  // surface and addresses keep their measured positions.
  const count=shore.points.length;
  const access: [number,number] = shore.points===shore.r.pts ? [5,count] : [0,count-5];
  return {drivers,directions,closed:shore.r.id,access,bar};
}
