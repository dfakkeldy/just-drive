import type { Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';

// Use the same flared apron that controls ground, planting and parked
// objects. Small panels can follow a pitched lawn at either tile level.
export function apronPanels(ring:Point[],side:number,name:string,station:number,
    baseEnd:number,low:boolean,paint:PaintShape[]){
  const [a,b,c,d]=ring;
  const mix=([x,y]:Point,[u,v]:Point,s:number):Point=>[x+(u-x)*s,y+(v-y)*s];
  const dist=([x,y]:Point,[u,v]:Point)=>Math.hypot(x-u,y-v);
  const length=Math.max(dist(a,d),dist(b,c));
  if(!(length>1.6 && length<35))return;
  const cols=Math.ceil(dist(c,d)/(low ? 2 : 1.22));
  const count=Math.ceil(length/(low ? 2.3 : 1.22));
  const at=(u:number,t:number)=>{
    // Leave a narrow granular shoulder at the mouth. Beyond the
    // flare the slab reaches both sides of the measured driveway.
    const x=.052+.896*u;
    return mix(mix(a,b,x),mix(d,c,u),(.24+(length-.29)*t)/length);
  };
  const fill=(from:number,to:number,seam:boolean)=>{
    for(let j=0;j<cols;j++){
      const l=j/cols,r=(j+1)/cols;
      const points=[at(l,from),at(r,from),at(r,to),at(l,to)];
      if(side>0)points.reverse();
      paint.push({street:name+' concrete',station,baseEnd,points,colour:'white',
        lift:.008,tint:seam?[.379,.362,.342]:[.453,.434,.398]});
    }
  };
  for(let i=0;i<count;i++){
    const first=i/count,last=(i+1)/count;
    if(!low && i && i%2===0){
      const cut=first+.044/length;
      fill(first,cut,true);
      fill(cut,last,false);
    }else fill(first,last,false);
  }
}
