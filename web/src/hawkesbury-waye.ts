import type { Road } from './roads';
import type { Point, Street } from './hawkesbury-survey';
import type { Site, SiteSurface } from './terrain';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import type { Lamp } from './street-lanterns';
import { matchedStreet } from './hawkesbury-match';
import { StreetField } from './hawkesbury-road-field';

const approach:Street={
  name: 'Waye Crt',
  ends: [[628853.41, 5052552.84], [628776.22, 5052595.02]],
  surveyedLength: 110.42,
  junctionTrace: [
    [0, 628853.41, 5052552.84], [1, 628851.78, 5052556.5], [2, 628850.15, 5052560.15],
    [3, 628848.51, 5052563.8], [4, 628846.88, 5052567.45], [5, 628845.25, 5052571.1],
    [6, 628843.62, 5052574.75], [7, 628841.99, 5052578.41], [8, 628840.35, 5052582.05],
    [9, 628838.7, 5052585.69], [10, 628837.0, 5052589.3], [11, 628835.18, 5052592.84],
    [12, 628833.17, 5052596.21], [13, 628830.86, 5052599.31], [14, 628828.17, 5052601.97],
    [15, 628825.08, 5052604.06], [16, 628821.63, 5052605.5], [17, 628817.93, 5052606.29],
    [18, 628814.09, 5052606.51], [19, 628810.19, 5052606.26], [20, 628806.29, 5052605.63],
    [21, 628802.43, 5052604.72], [22, 628798.62, 5052603.58], [23, 628794.85, 5052602.28],
    [24, 628791.1, 5052600.9], [25, 628787.37, 5052599.45], [26, 628783.66, 5052597.98],
    [27, 628779.94, 5052596.5], [28, 628776.22, 5052595.02],
  ],
  tangentDrives: true,
  followEdges: true,
  profile: {
    edges: [
      [0,-6.65,5.14], [6,-8.79,3.41], [11,-8.01,1.35], [17,-7.93,1.08],
      [25,-7.78,1.29], [34,-6.77,2.11], [42,-5.63,3.61], [50,-4.78,4.39],
      [56,-3.3,5.77], [61,-2.64,6.45], [66,-2.68,6.55], [72,-3.66,5.81],
      [79,-5.65,4.33], [87,-5.96,3.65], [99,-6.06,3.16], [110.42,-5.95,3.27],
    ],
    curbs:[[10.54,110.42]], wear:[[4,110.42]],
  },
  walks:[[-1,'curb',[10.62,110.41]],[1,'curb',[12.03,110.41]]],
  signs:[[13.15,1,'warning',4.92,undefined,'playground'],[13.64,-1,'stop',4.09]],
  bars:[[13.29,-1]],
  crossings:[], grates:[[14.19,-1],[96.68,1]],
  // The utility supply reaches the junction with Sydney. The
  // three low lights on the court have no overhead line between them.
  poles:[[628854.168,5052566.336,15.36,-9.17]],
  yards:[[9,110]],
  concreteDrives:[99.25],
  drives:[
    [22.92,-1,6.42,17.28,.26], [40.14,-1,3.55,15.94,-.31],
    [81.24,-1,4.38,18.25,.19], [99.25,-1,7.18,16.93,.41],
    [21.31,1,5.31,12.84,1.02], [45.07,1,4.23,24.1,-1.01],
    [61.04,1,3.79,20.51,-1.73], [73.36,1,4.21,23.9,-2.16],
    [101.62,1,4.18,14.46,-2.24],
  ],
  openings:[[9,109,-13,13],[12,18,-17,-13]],
  // The planting between the two drives is a clipped shrub.
  hedges:[[104.8,105.42,1,8.35,1.47],[68.2,69.7,1,8.07,.99],[76.99,77.62,1,9.08,1.16]],
  trees:[[16.36,-11.8,6.4,2.9],[15.98,5.67,9.9,3.86],[30.43,-10.05,9.21,2.62],
    [35.78,8.61,4.84,2.12],[51.82,8.46,7.43,3.32],[65.11,-8.04,4.13,1.72],
    [68.58,10.22,6.27,2.67],[78.22,8.82,7.3,2.96],
    [91.63,8.15,5.87,2.16],[96.17,8.59,7.17,2.98]],
};

const original:Point[]=[
  [628776.22, 5052595.02], [628773.56, 5052592.04], [628770.89, 5052589.06],
  [628768.18, 5052586.14], [628765.19, 5052583.73], [628762.03, 5052582.04],
  [628758.85, 5052581.07], [628755.83, 5052581.21], [628753.32, 5052582.52],
  [628751.71, 5052584.76], [628751.3, 5052587.49], [628752.17, 5052590.21],
  [628754.2, 5052592.45], [628757.12, 5052593.97], [628760.51, 5052594.92],
  [628764.29, 5052595.18], [628768.24, 5052594.87], [628772.23, 5052594.87],
  [628776.22, 5052595.02],
];

// Waye Court returns around a grass island. The old road centre
// crossed its curb, with one of the utility poles in the turning lane.
const east=628756.04,north=5052586.02;
const radius=13.18,inner=4.13,mid=(inner+radius)/2;
const bearing=21.3*Math.PI/180, ux=Math.cos(bearing),uy=Math.sin(bearing);
const at=(s:number,d:number):Point=>[east+ux*s-uy*d,north+uy*s+ux*d];
const arc=(angle:number,r:number)=>at(r*Math.cos(angle),r*Math.sin(angle));
const close=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1])<.031;

export function wayeCourt(roads:readonly Road[],village:readonly [number,number]) {
  const pair=roads.filter(r=>r.name===approach.name);
  if(pair.length!==2 || pair.some(r=>r.kind!==2 || r.halfWidth!==3 || r.bridge || r.taper ||
    r.correction || r.washboard || r.pavement || roads.some(q=>q!==r && q.id===r.id)))return;
  const entry=matchedStreet(approach,pair);
  if(!entry)return;
  const loop=pair.find(r=>r.id!==entry.pieces[0].id);
  if(!loop || loop.pts.length!==original.length)return;
  const along=loop.pts.every((p,i)=>close(p,original[i]));
  if(!along && !loop.pts.every((p,i)=>close(p,original[original.length-1-i])))return;
  const start=entry.pts.at(-1)!;
  if(!close(start,loop.pts[0]) || !close(start,loop.pts.at(-1)!))return;
  // Leave an added branch and the land around it intact.
  for(const r of roads)if(!pair.includes(r))for(let i=1;i<r.pts.length;i++){
    const [a,b]=r.pts[i-1], [e,n]=r.pts[i];
    if(Math.max(a,e)<east-27 || Math.min(a,e)>east+27 ||
       Math.max(b,n)<north-27 || Math.min(b,n)>north+27)continue;
    const dx=e-a,dy=n-b;
    const t=Math.min(1,Math.max(0,((east-a)*dx+(north-b)*dy)/Math.max(.0001,dx*dx+dy*dy)));
    if(Math.hypot(a+t*dx-east,b+t*dy-north)<27)return;
  }

  const path:Point[]=[start,at(18,.7),at(14.46,.09),at(11.5,-.87),at(9.17,-2.67)];
  for(let i=0;i<=26;i++)path.push(arc((-35-i*290/26)*Math.PI/180,mid));
  path.push(at(9.17,2.81),at(11.5,1.79),at(14.46,1.27),at(18,1.04),start);
  const points=along ? path : [...path].reverse();
  const x=east-village[0], z=village[1]-north;
  const surface=(dx:number,dn:number,curb:boolean):SiteSurface|null=>{
    const d=Math.hypot(dx,dn);
    if(d>25)return null;
    const s=ux*dx+uy*dn;
    if(s>23.1)return null;
    const blend=Math.max(0,(s-15)/7);
    const across=Math.abs(ux*dn-uy*dx+.16*blend);
    // The approach flares into the circular lane. Round the two
    // returns with 4 m arcs tangent to both the rim and approach.
    const corner=8.56, lead=Math.sqrt((radius+4)**2-corner**2);
    const tangent=lead*radius/(radius+4);
    const half=(radius-inner)/2;
    const side=s>=lead ? 4.56 : s>=tangent ? corner-Math.sqrt(16-(s-lead)**2) : 0;
    const edge=s>=tangent ? Math.min(d-radius,across-side) : d-radius;
    const gap=Math.max(inner-d,edge);
    if(gap>2.9 && d>mid)return null;
    return {kind:2,half,dist:Math.max(0,half+gap),replaceRoad:true,wornAsphalt:true,curb};
  };
  // Suppress the installed six-metre strip before writing its actual
  // replacement, including the grass inside the raised inner rim.
  const clearing:Site={
    box:[x-27,z-27,x+27,z+27], maxTexel:2, roadField:false, roadPaint:true,
    height:(_x,_z,h)=>h,
    surface(u,v) {
      const dx=u-x,dn=z-v;
      const s=ux*dx+uy*dn;
      if(Math.hypot(dx,dn)>19.5 && !(s>=10 && s<=24.5 && Math.abs(ux*dn-uy*dx)<10.8))return null;
      return {kind:0,dist:0,half:0,replaceRoad:true};
    },
  };
  const retire=(e:number,n:number,road:number)=>road===entry.pieces[0].id &&
    Math.hypot(e-628785.126,n-5052605.23)<.03;
  const line=new StreetField(village);
  line.add(entry.pts,entry.along,{...approach.profile!,refit:2},pair.includes(entry.pieces[0]) ? 1 : -1);
  const box=[Math.min(x-27,line.box[0]),Math.min(z-27,line.box[1]),
    Math.max(x+27,line.box[2]),Math.max(z+27,line.box[3])] as const;
  const ring={
    box,
    surface(u:number,v:number,curb:boolean,level:number|undefined,through:SiteSurface|null):SiteSurface|null {
      line.drawCurbs=curb;
      const court=surface(u-x,z-v,curb) ?? line.surface(u,v,0,level);
      if(!court)return through;
      const gap=court.dist-court.half;
      if(through && through.dist-through.half<=gap)return through;
      // A circular road has no single left bank. Keep the sign of
      // Sydney's north shoulder throughout the turning lane. Leave
      // one clear sample before the old field on the other bank.
      if(level!==undefined && gap>(level===8 ? 1.52 : 2.88) && Math.hypot(u-x,v-z)>mid)return through ??
        {...court,kind:0,half:0,curb:false};
      // Where both streets contribute, encode the new edge using
      // the width of the through street. Neighbouring samples blend
      // distance, but select the nearest width.
      const half=through && !through.matchBakedOnly ? through.half : court.half;
      const dist=Math.max(0,half+gap);
      return {...court,half,dist,signedDist:-dist};
    },
  };
  return {entry,loop,points,clearing,retire,ring};
}

export function wayeDetails(lamps:Lamp[],paint:PaintShape[],lots:LotPaint[],
    drive:(p:LotPaint)=>void, clear:(e:number,n:number)=>void,
    plant:(e:number,n:number,h:number,r:number,spruce?:boolean)=>void) {
  for(const [e,n] of [[628756.63,5052586.77],[628831.77,5052610.31],[628795.57,5052609.51]]) {
    lamps.push({east:e,north:n,kind:'capped',height:3.82,road:0});
  }
  // A narrow concrete lip borders the turf on both sides of the ring.
  function kerb(a:Point,b:Point,c:Point,d:Point) {
    const points=[a,b,c,d];
    const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    paint.push({street:approach.name,station:0,baseEnd:1,points:area>0?points:points.reverse(),
      colour:'white',tint:[.45,.43,.39],lift:.074});
  }
  const limit=Math.asin(8.56/(radius+4));
  for(let i=0;i<48;i++){
    const a=2*Math.PI*i/48,b=2*Math.PI*(i+1)/48;
    kerb(arc(a,inner-.28),arc(a,inner+.07),arc(b,inner+.07),arc(b,inner-.28));
    const t=(2*Math.PI-2*limit)/48,u=limit+t*i;
    kerb(arc(u,radius-.08),arc(u,radius+.21),arc(u+t,radius+.21),arc(u+t,radius-.08));
  }
  const lead=Math.sqrt((radius+4)**2-8.56**2);
  for(const side of [-1,1]){
    const p=(i:number,r:number)=>{
      const t=(Math.PI/2-limit)*(1-i/10);
      return at(lead-r*Math.sin(t),side*(8.56-r*Math.cos(t)));
    };
    for(let i=0;i<10;i++)kerb(p(i,3.79),p(i,4.08),p(i+1,4.08),p(i+1,3.79));
    kerb(p(10,3.79),p(10,4.08),at(22.04,side*4.48),at(22.04,side*4.77));
  }
  lots.push({surface:0,ring:Array.from({length:24},(_,i)=>arc(Math.PI*i/12,inner-.1))});
  for(let i=-15;i<=15;i++)for(let j=-15;j<=15;j++)if(i*i+j*j<221)clear(east+i,north+j);
  drive({surface:1,ring:[[628744.58,5052579.68],[628743.23,5052584.67],[628735.39,5052580.29],[628738.05,5052576.16]]});
  drive({surface:1,ring:[[628744.27,5052591.54],[628747.07,5052595.78],[628734.08,5052598.24],[628733.41,5052594.43]]});
  drive({surface:1,ring:[[628749.35,5052596.85],[628756.81,5052598.79],[628747.88,5052611.52],[628745.24,5052609.54]]});
  drive({surface:1,ring:[[628753.49,5052598.39],[628760.58,5052598.12],[628762.77,5052613.64],[628756.26,5052611.82]]});
  // The brick approach next to the single garage serves the end
  // door of the two-storey home, before the turn into the circle.
  drive({surface:1,ring:[[628771.48,5052596.54],[628777.19,5052598.61],[628773.96,5052609.68],[628768.31,5052607.27]]});
  // The small return under the broad crown would suppress that tree.
  clear(628765,5052603);
  for(const [e,n,h,r,spruce] of [
    [628748.4,5052573.34,5.74,2.65],[628739.94,5052586.55,3.03,1.51],
    [628765.44,5052602.2,8.38,3.73],[628753.29,5052569.13,7.7,2.4,true],
    [628762.16,5052568.28,6.45,2.43,true],[628758.18,5052566.54,6.26,2.53,true],
    [628756.57,5052563.37,5.98,2.55,true],[628751.57,5052564.06,6.23,2.64,true],
  ] as const)plant(e,n,h,r,spruce);
}
