import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';
import type { Point } from './hawkesbury-survey';

// Two rows in front of the building-supply store. The centre remains
// open to traffic both from Paint Street and from the yard on its east.
export function supplyCourt(lots: LotPaint[], paint: PaintShape[], solids: Solid[], village: readonly [number,number]) {
  const bearing=304.02*Math.PI/180, c=Math.cos(bearing), s=Math.sin(bearing);
  const map = (x:number,z:number):Point => [629402.26+x*s+z*c,5052237.94+x*c-z*s];
  function area(left:number,right:number,back:number,front:number) {
    return [map(left,back),map(left,front),map(right,front),map(right,back)];
  }
  lots.push({surface:1,ring:area(-47,37,21.8,43.42)},
    {surface:1,ring:area(-47,-33,32,53)}, {surface:1,ring:area(33,41,28,54.1)});
  const yellow=[.73,.51,.08] as const, blue=[.045,.21,.45] as const;
  function shape(points:Point[],tint:PaintShape['tint'],heights?:number[]) {
    paint.push({street:'Paint Street',baseEnd:1506,station:284,points,tint,heights,colour:'white'});
  }
  for(let i=-11;i<=11;i++){
    const x=i*2.85;
    shape(area(x-.06,x+.06,37.7,43.25),yellow);
    shape(area(x-.06,x+.06,23.25,29.69),yellow);
  }
  shape(area(-20.14,-5.61,29.57,29.7),yellow);
  for(const x of [-18.53,-15.68,-9.97,-7.12]){
    shape(area(x-1.23,x+1.23,24,26.64),blue);
  }
  for(let i=0;i<7;i++){
    const z=23.4+i*.77;
    shape([map(-14.18,z),map(-14.18,z+.14),map(-11.45,z+1.01),map(-11.45,z+.87)],yellow);
  }
  for (const x of [-39.7,-33.4]) shape(area(x-.06,x+.06,23.7,37.2),yellow);
  for (let z=23.7;z<37.3;z+=1.5) shape(area(-39.7,-33.4,z-.06,z+.06),yellow);
  // Concrete blocks along the grass strip and the freestanding green sign.
  function block(x:number,z:number,length:number,depth:number,from:number,to:number,tint:PaintShape['tint']){
    const corners=area(x-length/2,x+length/2,z-depth/2,z+depth/2);
    for(let i=0;i<4;i++){
      const a=corners[i], b=corners[(i+1)%4];
      shape([a,b,b,a],tint,[from,from,to,to]);
    }
    shape(corners,tint,[to,to,to,to]);
  }
  function solid(x:number,z:number,half:number,width:number){
    const [e,n]=map(x,z);
    solids.push({x:e-village[0],z:village[1]-n,heading:bearing,half,halfWidth:width});
  }
  for (let i=0;i<13;i++){
    const x=-25+i*4.48;
    block(x,43.56,2.95,.54,-.36,.78,[.48,.46,.411]);solid(x,43.56,1.48,.29);
  }
  for(const x of [-32.38,-29.27]){
    block(x,44.33,.21,.21,-.55,5.77,[.06,.06,.054]);solid(x,44.33,.14,.14);
  }
  block(-30.82,44.33,3.66,.33,2.48,3.56,[.065,.066,.072]);
  block(-30.82,44.33,3.94,.35,3.64,5.82,[.053,.178,.114]);
}
