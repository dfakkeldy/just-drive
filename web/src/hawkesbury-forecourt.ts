import type { Building } from './buildings';
import type { Road } from './roads';
import type { Lamp } from './street-lanterns';
import type { PaintShape } from './road-paint-rules';
import type { PlantedTree } from './trees';
import type { Point } from './hawkesbury-survey';
import { frameToMap } from './site-kit';
import { drape } from './hawkesbury-quayside';
import { provincial, entranceFor } from './hawkesbury-provincial';
import { openSite } from './hawkesbury-court-roads';

const concrete=[.52,.50,.46] as const;
const joint=[.31,.30,.28] as const;

// Four paths meet the two end doors and the concrete ramp. Two of
// the paths continue across the drive to the parking area.
export function provincialWalks(roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],origin:readonly number[],low:boolean,
    lawn:(east:number,north:number)=>void,paint:PaintShape[],lamps:Lamp[],garden:PlantedTree[]){
  const matched=buildings.filter(provincial);
  if(matched.length!==1)return;
  const [hall]=matched;
  const frame={e:hall.x,n:hall.y,az:hall.axisDeg};
  const at=(u:number,v:number):Point=>frameToMap(frame,u,v);
  const [liftE,liftN]=at(-1.78,-hall.width/2-1.405);
  const shaft=buildings.filter(b=>b.buildingId===hall.id);
  const others=buildings.filter(b=>b!==hall);
  const clear=(u:number,v:number,w:number,d:number)=>openSite(roads,others,...at(u,v),hall.axisDeg*Math.PI/180,w,d);
  if(shaft.length!==1 || entranceFor(shaft[0])!==hall || Math.hypot(shaft[0].x-liftE,shaft[0].y-liftN)>.025 ||
      !clear(-1.65,14.05,35.64,7.14) || !clear(35.65,8.71,2.85,1.77))return;

  // The grass goes right to the footpaths. Mow the lawn without
  // extending the two-metre asphalt mask onto either side of a slab.
  for(let i=-37;i<=37;i++)for(let j=7;j<=(i>33 ? 10 : 21);j++)lawn(...at(i,j));

  function path(x:number,z:number,u:number,v:number,half:number,across=false,slope=0){
    const distance=Math.hypot(x-u,z-v),count=Math.ceil(distance/1.78);
    const ring=(a:number,b:number,h:number)=>{
      const p=(t:number,d:number)=>at(x+(u-x)*t+(across ? -d*slope*(1-t) : d),z+(v-z)*t+(across ? -d : 0));
      return [p(a,-h),p(b,-h),p(b,h),p(a,h)];
    };
    const slab=(a:number,b:number,tint:PaintShape['tint'],lift:number)=>{
      for(const points of drape(ring(a,b,half),origin)){
        if(tint===concrete)for(const p of points)lawn(...p);
        paint.push({street:'Provincial walk',station:120.2-x,baseEnd:204.13,points,colour:'white',tint,lift});
      }
    };
    slab(0,1,concrete,.052);
    if(!low)for(let i=1;i<count;i++)slab(i/count,i/count+.032/distance,joint,.061);
  }
  // The return across the top of the lawn is flush with the bottom
  // tread and with the low end of the switchback.
  path(-10.196,10.99,-10.196,12.58,.78);
  path(-10.976,13.36,5.89,13.36,.78,true);
  path(-9.28,14.14,-8.49,21.12,.78);
  path(5.11,14.14,5.58,21.14,.78);
  path(-34.65,7.02,-33.83,21.02,.748);
  path(30.88,7.02,30.14,21.17,.73);
  const slope=(30.14-30.88)/(21.17-7.02);
  path(30.88+.73+(9.76-7.02)*slope,9.76,38.41,9.76,.64,true,slope);

  for(const [x,z] of [[-36.14,17.52],[-12.76,17.03],[7.49,17.57],[32.46,18.2]]){
    const centre=at(x,z);
    lamps.push({east:centre[0],north:centre[1],height:4.84,kind:'plain-lantern',road:0});
    const count=low?8:14;
    const round=(r:number,i:number)=>at(x+r*Math.cos(i*2*Math.PI/count),z+r*Math.sin(i*2*Math.PI/count));
    for(let j=0;j<count;j++){
      const a=round(.732,j),b=round(.732,j+1),c=round(.604,j+1),d=round(.604,j);
      const bed=(points:Point[],heights:number[],tint:PaintShape['tint'])=>
        paint.push({street:'Lamp bed',station:120.2-x,baseEnd:204.13,points,colour:'white',levelAt:centre,heights,tint});
      bed([a,b,b,a],[-.18,-.18,.21,.21],j%2?[.248,.187,.135]:[.314,.255,.192]);
      bed([a,b,c,d],[.21,.21,.21,.21],[.44,.367,.301]);
      bed([d,c,centre],[.21,.21,.264],[.087,.126,.054]);
      if(!low){
        const r=.409+.063*Math.sin(j*4.104);
        const a=round(r,j+.12),b=round(r,j+.81),tip=round(r-.119,j+.42);
        bed([a,b,tip],[.279,.26,.351],j%3?[.351,.085,.249]:[.794,.677,.651]);
      }
    }
  }

  for(const [u,v,height,radius] of [
    [-22.56,13.96,9.46,4.27],[18.61,14.41,10.13,5.29],[-37.03,13.23,4.12,1.54],
    [-30.11,8.95,1.84,.817],[-27.39,8.78,1.27,.824],[-24.23,8.68,1.14,.751],
    [-17.37,8.85,1.48,.835],[5.79,8.97,2.17,.826],[9.38,8.97,1.48,.97],
    [23.1,8.83,1.41,.82],[26.61,8.85,1.02,.76],[33.74,8.51,1.17,.692],[36.68,8.43,1.16,.72],
  ]){
    const [e,n]=at(u,v);
    garden.push({x:e-village[0],z:village[1]-n,height,radius,kind:1,colour:height>2.8?0x54723d:0x355834,
      seed:Math.round(Math.abs(u)*88)%256,yard:true});
  }
}
