import type { Building } from './buildings';
import type { Solid } from './parked';
import type { LotPaint } from './paved';
import type { Road } from './roads';
import type { PaintShape } from './road-paint-rules';
import { frameToMap } from './site-kit';
import { openSite } from './hawkesbury-court-roads';
import type { Point } from './hawkesbury-survey';

type Colour=NonNullable<PaintShape['tint']>;
type Vertex=[number,number,number];

// The marked path starts across from the ball field. Keep the verge open
// along the short visible reach, including the bend below the directory.
const path:[number,number,number][]=[
  [628138.82,5053335.91,1.53],[628134.18,5053335.76,1.46],
  [628131.06,5053335.35,1.91],[628128.21,5053334.34,1.63],
  [628124.23,5053332.9,1.44],[628120.47,5053331.53,1.44],
  [628117.17,5053330.82,1.44],[628113.56,5053330.44,1.44],
  [628109.41,5053329.81,1.44],[628105.32,5053329.76,1.44],
  [628101.01,5053330.19,1.44],[628097.32,5053331.33,1.44],
];
export function trailEntrance(roads:readonly Road[],buildings:readonly Building[],village:readonly number[],
    low:boolean,lots:LotPaint[],paint:PaintShape[],walls:Solid[],clear:(e:number,n:number)=>void){
  // A tour can follow a separate centre line around a junction.
  const extra:Road[]=[];
  for(const r of roads)if(r.tourRoute && r.tourRoute.pts!==r.pts)
    extra.push({...r,...r.tourRoute});
  const site=[628117,5053328,Math.PI/2,22.1,14.36] as const;
  if(!openSite(roads,buildings,...site) || (extra.length && !openSite(extra,[],...site)))return;
  // Keep the gravel right up to the base of the directory. This is a
  // footpath, so it adds neither a traffic lane nor a second driveway.
  lots.push({surface:2,ring:[[628131.96,5053334.75],[628132.26,5053338.08],
    [628127.89,5053340.01],[628125.12,5053338.82],[628122.69,5053332.71]]});
  for(let x=628123;x<628139;x++)for(let n=5053333;n<5053342;n++)clear(x,n);
  const rows=path.map(([e,n,radius],i)=>{
    const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
    // Keep a connected strip on the two-metre ground grid.
    const span=Math.hypot(b[0]-a[0],b[1]-a[1]);
    return (u:number):Point=>[e+u*radius*(b[1]-a[1])/span,n-u*radius*(b[0]-a[0])/span];
  });
  for(let i=1;i<path.length;i++){
    const a=rows[i-1],b=rows[i];
    const at=(v:number,d:number):Point=>{
      const [x,y]=a(d),[e,n]=b(d);
      return [x+(e-x)*v,y+(n-y)*v];
    };
    lots.push({surface:2,ring:[a(-1),a(1),b(1),b(-1)]});
    // Use the same clearing grid at both detail settings.
    for(let j=0;j<=12;j++)for(let d=-5;d<=5;d++)clear(...at(j/12,d/4));
  }
  const wood:Colour=[.242,.143,.084],iron:Colour=[.063,.063,.052];
  // The blue trail badge and the slatted bench below it are on the
  // stream side. Seat position is approximate under the tree canopy.
  function item(e:number,n:number,az:number,half:number,depth:number){
    const frame={e,n,az},levelAt:Point=[e,n];
    const at=(x:number,z:number)=>frameToMap(frame,x,z);
    const face=(vs:Vertex[],tint:Colour)=>{
      paint.push({street:'Hemlock Trail fixtures',baseEnd:42,station:24,colour:'white',levelAt,tint,
        points:vs.map(([u,v])=>at(u,v)),heights:vs.map(([,,h])=>h)});
    };
    walls.push({x:e-village[0],z:village[1]-n,heading:az*Math.PI/180,half,halfWidth:depth});
    // These fittings fit in a two-metre square, but their ends can
    // occupy a neighbouring cell on either side of the pivot.
    for(const u of [-half,0,half])for(const v of [-depth,0,depth])clear(...at(u,v));
    return (x:number,z:number,w:number,d:number,lo:number,hi:number,c:Colour)=>{
      const a=x-w/2,b=x+w/2,f=z-d/2,g=z+d/2;
      const ring:Point[]=[[a,g],[b,g],[b,f],[a,f]];
      face(ring.map(([u,v])=>[u,v,hi]),c);
      for(let j=0;j<4;j++){
        const [u,v]=ring[j],[r,s]=ring[(j+1)%4];
        face([[u,v,lo],[r,s,lo],[r,s,hi],[u,v,hi]],c);
      }
    };
  }
  const post=item(628114.28,5053327.47,-30,.223,.091);
  post(0,0,.103,.101,-.31,1.95,[.31,.274,.203]);
  post(0,.067,.446,.032,1.07,1.78,[.043,.088,.278]);
  if(!low){
    post(0,.087,.043,.007,1.15,1.52,[.78,.79,.77]);
    post(0,.087,.155,.007,1.53,1.66,[.78,.79,.77]);
  }
  const seat=item(628118.85,5053315.85,146,.96,.322);
  for(const side of [-.719,.719]){
    seat(side,0,.071,.45,-.31,.389,iron);
    seat(side,-.269,.064,.058,.24,.818,iron);
  }
  if(low)seat(0,0,1.92,.612,.384,.45,wood);
  else for(let i=-2;i<=2;i++)seat(0,.126*i,1.92,.111,.384,.45,wood);
  for(const h of [.554,.714])seat(0,-.22,1.92,.06,h,h+.132,wood);
  return true;
}
