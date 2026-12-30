import type { Building } from './buildings';
import type { Solid } from './parked';
import type { PlantedTree } from './trees';
import type { Road } from './roads';
import type { Lamp } from './street-lanterns';
import type { PaintShape } from './road-paint-rules';
import type { Point } from './hawkesbury-survey';
import { drape } from './hawkesbury-quayside';
import { openSite } from './hawkesbury-court-roads';
import { frameToMap } from './site-kit';
import { schoolDrive } from './hawkesbury-tamarac';
import { estateDetails } from './hawkesbury-verges';

export type SchoolLane={id:number;point:(station:number,right:number)=>Point;edge:(station:number)=>number};
type Pair=[Point,Point];
const light=[.551,.525,.478] as const;
const expansion=[.28,.269,.238] as const;

// The sidewalk follows the school side of the loop. At the crossing it
// turns towards Tamarac, broken only by the entrance to the lot.
export function busWalk(entry:SchoolLane,bus:SchoolLane,roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],origin:readonly number[],low:boolean,paint:PaintShape[],
    shrubs:PlantedTree[],walls:Solid[],lamps:Lamp[],clear:(e:number,n:number,mow:boolean)=>void){
  const group=schoolDrive(buildings);
  if(!group)return;
  const east=group[2],point=entry.point;
  const at=(u:number,v:number):Point=>frameToMap({e:east.x,n:east.y,az:east.axisDeg},u,v);
  // Trim the search for each slab to the school grounds. Test
  // segment bounds so a long crossing with both ends outside counts.
  const [e0,n0]=point(70,36),reach=129;
  const aside=roads.filter(r=>{
    if(r.id===entry.id || r.id===bus.id)return false;
    const pad=reach+2*(r.halfWidth||3);
    return r.pts.some(([x,y],i,pts)=>i>0 &&
      Math.min(x,pts[i-1][0])<=e0+pad && Math.max(x,pts[i-1][0])>=e0-pad &&
      Math.min(y,pts[i-1][1])<=n0+pad && Math.max(y,pts[i-1][1])>=n0-pad);
  });
  const other=buildings.filter(b=>!group.includes(b) &&
    Math.max(Math.abs(b.x-e0),Math.abs(b.y-n0))<=reach+Math.hypot(b.length,b.width));
  const walks:Pair[][]=[];
  const blend=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  // Use a common normal at each bend so the concrete joints agree
  // on both sides of a change in bearing.
  const cross=(lane:SchoolLane,m:number,width:number):Pair=>{
    const [x,y]=lane.point(m,0),[a,b]=lane.point(m-2.4,0),[u,v]=lane.point(m+2.4,0);
    const dx=u-a,dy=v-b,dist=Math.hypot(dx,dy);
    const offset=(d:number):Point=>[x+d*dy/dist,y-d*dx/dist];
    return [offset(lane.edge(m)-.07),offset(lane.edge(m)+width)];
  };
  const first:Pair[]=[];
  for(let m=8;m<=136;m+=2)first.push(cross(bus,m,2.63));
  first.push([at(-42.47,-112.46),at(-40.14,-111.71)],
    [at(-41.22,-114.12),at(-39.42,-112.31)]);
  for(const m of [75.43,77.66,79.87,81.62])first.push(cross(entry,m,2.15));
  walks.push(first);
  const second:Pair[]=[];
  for(let m=95.5;m<=167.5;m+=2)second.push(cross(entry,m,1.87));
  walks.push(second);

  const center=(p:Pair)=>blend(p[0],p[1],.5);
  for(const path of walks)for(const row of path){
    const [x,y]=center(row);
    if(!openSite(aside,other,x,y,0,1.63,1.63))return;
  }
  // Use the exact perimeter of each draped slab for its vertical
  // edges. Drop the curb at the zebra crossing and the driveway.
  const ends=[...walks.flatMap(path=>[path[0][0],path.at(-1)![0]]),point(77.82,5.82)];
  const height=([e,n]:Point)=>{
    let delta=3;
    for(const [x,y] of ends)delta=Math.min(delta,Math.hypot(x-e,y-n));
    return .039+.094*Math.min(1,Math.max(0,(delta-.97)/1.42));
  };
  function draw(edge:Point[],seam:boolean,from=false,to=false){
    const sides:Pair[]=[[edge[1],edge[2]],[edge[3],edge[0]]];
    if(from)sides.push([edge[0],edge[1]]);
    if(to)sides.push([edge[2],edge[3]]);
    for(const points of drape(edge,origin)){
      const heights=points.map(p=>height(p)+(seam ? .012 : 0));
      paint.push({street:seam ? 'Bus loop joint' : 'Bus loop walk',station:80,baseEnd:175.38,
        colour:'white',points,tint:seam ? expansion : light,heights});
      if(seam)continue;
      for(const p of points)clear(...p,true);
      for(let i=0;i<points.length;i++){
        const j=(i+1)%points.length,a=points[i],b=points[j];
        if(!sides.some(([u,v])=>{
          const dx=v[0]-u[0],dy=v[1]-u[1];
          const on=([x,y]:Point)=>Math.abs((x-u[0])*dy-(y-u[1])*dx)<1e-6;
          return on(a) && on(b);
        }))continue;
        paint.push({street:'Bus loop curb',station:80,baseEnd:175.38,colour:'white',
          points:[a,b,b,a],heights:[-.08,-.08,heights[j],heights[i]],tint:[.222,.197,.168]});
      }
    }
  }
  for(const path of walks)for(let i=1;i<path.length;i++){
    const [a,b]=path[i-1],[c,d]=path[i];
    draw([a,b,d,c],false,i===1,i===path.length-1);
    if(!low && i>1)draw([a,b,blend(b,d,.018),blend(a,c,.018)],true);
  }

  // Keep low grass in front of the school and a taller verge on
  // the opposite shoulder. Clear the fine returns from the walks.
  for(let m=3;m<169;m++){
    for(let d=-5;d<=5;d++)clear(...point(m,d),false);
    if(m>=78)for(let d=4;d<7;d++)clear(...point(m,d),true);
    if(m<=60)for(let d=6;d<17;d++)clear(...point(m,d),true);
  }
  for(let m=8;m<137;m++)for(let d=2;d<8;d++)clear(...bus.point(m,d),true);
  for(let m=14;m<66;m++)for(let d=13;d<28;d++)clear(...point(m,d),true);
  for(let m=96;m<=112;m++)for(let d=6;d<=38;d++)clear(...point(m,d),true);

  function plant(m:number,d:number,height:number,radius:number,kind:number,seed:number){
    const [e,n]=point(m,d);
    const colour=kind===0 ? 0x46634a : kind===4 ? seed%3 ? 0x728c43 : 0x688539 :
      kind===2 ? 0x839c52 : 0x5f803f;
    shrubs.push({x:e-village[0],z:village[1]-n,height,radius,colour,seed:seed%256,kind,yard:true});
  }
  // The wood edge steps towards the lane beyond the older parking row.
  // Leave open the short track through the trees and the highway sightline.
  for(let i=0;i<59;i++){
    const m=2.24+i*2.72+.212*Math.sin(3.83*i);
    if(Math.abs(m-34.24)<2.84)continue;
    const line=m<15 ? 11.1 : m<53 ? 15.64 : m<91 ? 12.52 : 8.75;
    const d=line-.68*Math.sin(1.53*i)+(Math.abs(m-131.08)<2.22 ? 2.6 : 0);
    plant(m,-d,3.66+.96*Math.sin(2.73*i),2.15,4,i*19+15);
    const fir=i%5<2;
    plant(m+.67,-d-3.35,7.72+1.83*Math.sin(1.73*i),fir ? 2.47 : 3.05,
      fir ? 0 : i%3===0 ? 2 : 1,i*43+16);
    if(i%3!==1 && m>80)plant(m-.97,-d-7.88,9.49+.98*Math.cos(i*3.31),2.89,i%2,i*13+7);
  }
  for(let i=0;i<13;i++){
    const m=127.84+2.56*i;
    plant(m,8.93+.38*Math.sin(i*1.96),3.62+.78*Math.sin(i*3.12+.4),2.04,4,i*17+2);
    const spruce=i%3===1;
    plant(m+.55,11.77+.63*Math.sin(i*4.25),7.93+1.74*Math.cos(1.83*i),spruce ? 2.4 : 3.1,spruce ? 0 : 1,i*23+112);
  }
  for(const [m,d,h,r]of [[8.6,25.26,4.57,1.98],[12.1,23.6,4.82,2.05],[16.04,21.47,4.06,1.97],
    [47.87,15.41,4.91,2.03],[51.9,16.53,4.33,1.92],[48.46,20.07,4.72,2.08]]){
    plant(m,d,h,r,1,Math.round(5.36*m));
  }

  const [x,y]=point(108,0),[u,v]=point(135,0),bearing=Math.atan2(u-x,v-y);
  if(openSite(aside,other,...point(118.84,11.84),bearing,10.15,.33) &&
      openSite(aside,other,...point(108.94,19.19),bearing,.33,7.59)){
    estateDetails('Tamarac fence',point,village,paint,walls,low,lamps);
  }
  const [e,n]=at(-56.88,-74.14);
  if(openSite(roads,buildings,e,n,0,.38,.38))lamps.push({east:e,north:n,road:12,height:6.82,kind:'straight'});
}
