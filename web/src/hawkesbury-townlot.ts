import type { Building } from './buildings';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Lamp } from './street-lanterns';
import type { Parked } from './parked';
import { frameToMap } from './site-kit';
import { drape } from './hawkesbury-quayside';
import { openSite } from './hawkesbury-court-roads';
import { clearStall } from './hawkesbury-trades';

// The end of the arcade faces Sydney. The stalls by the street
// follow the curb, while the row under the sign follows the shops.
export function townCentreLot(roads:readonly Road[],sydneyId:number,buildings:readonly Building[],village:readonly [number,number],
    origin:readonly number[],lots:LotPaint[],paint:PaintShape[],bays:Parked[][],lamps:Lamp[],
    mow:(e:number,n:number)=>void,driveway:(lot:LotPaint)=>void){
  const blocks=buildings.filter(b=>Math.hypot(b.x-628706.53,b.y-5052416.54)<.05);
  if(blocks.length!==1 || !roads.length)return;
  const [mall]=blocks;
  if(mall.kind!=='large' || mall.site || mall.shape || mall.buildingId!==undefined || mall.roof!=='gable' ||
     Math.abs(mall.axisDeg-122)>.015 || Math.abs(mall.length-95.55)>.035 || Math.abs(mall.width-31.64)>.035 ||
     Math.abs(mall.eave-5.68)>.04 || Math.abs(mall.ridge-8.04)>.04)return;
  const [e,n]=frameToMap({e:mall.x,n:mall.y,az:mall.axisDeg},-mall.length/2,0);
  const frame={e,n,az:mall.axisDeg+90},angle=frame.az*Math.PI/180;
  const at=(u:number,v:number):Point=>frameToMap(frame,u,v);
  const rest=buildings.filter(b=>b!==mall);
  // Only the matching Sydney approach may meet the two curb cuts.
  // The rest of the lot must also stay clear of Sydney itself.
  const other=roads.filter(r=>r.id!==sydneyId);
  if(other.length!==roads.length-1 || rest.some(b=>b.id===mall.id || b.buildingId===mall.id) ||
     !openSite(other,rest,...at(-11.75,15.35),angle,30.6,17.2) ||
     !openSite(roads,rest,...at(-3.2,10.48),angle,21.91,9.53) ||
     !openSite(roads,rest,...at(-31.89,-21.1),angle,12.8,17.88))return;

  // Retain the large paved lot. Cut in just the two drives and the
  // thin grass wedges at the pavement edge and the wooden pole.
  const apron=(surface:0|1,ring:Point[])=>{
    const lot={surface,ring:ring.map(p=>at(...p))};
    if(surface)driveway(lot);
    else lots.push(lot);
  };
  apron(1,[[6.04,21.9],[16.74,22.08],[18.38,32.03],[6.77,29.19]]);
  apron(1,[[-28.61,19.5],[-19.72,15.75],[-15.94,23.39],[-25.44,21.97]]);
  apron(0,[[-16.38,22.93],[-17.74,19.19],[-17.31,17.65],[-16.81,17.5],[-15.2,18.12],
    [-14.25,21.43],[7.22,26.03],[7.07,28.82]]);
  apron(0,[[-36.92,19.22],[-41.57,-1.18],[-33.33,4.71],[-26.1,19.44],[-24.55,21.11]]);
  const line=(a:number,b:number,x:number,y:number,w=.116,curb=false)=>{
    const k=w*.5/Math.hypot(x-a,y-b),u=(y-b)*k,v=(a-x)*k;
    for(const points of drape([at(a-u,b-v),at(x-u,y-v),at(x+u,y+v),at(a+u,b+v)],origin)){
      paint.push({street:'Town Centre',station:612,baseEnd:656.18,colour:'white',
        tint:curb?[.76,.512,.092]:[.47,.407,.206],lift:curb ? .092 : .033,points});
    }
  };
  // Short stretches of painted curb flank the entrance under the blue awning.
  for(const start of [-14.69,-6.23,2.08,8.94])line(start,2.91,start+4.12,2.91,.163,true);
  function row(u:number,v:number,deg:number,total:number,pitch:number,depth:number,filled:[number,number,Parked['type'],number][]){
    const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const place=(i:number,z:number):Point=>[u+c*i*pitch-s*z,v+s*i*pitch+c*z];
    for(let i=0;i<=total;i++)line(...place(i,0),...place(i,depth));
    const vehicles:Parked[]=[];
    for(const [i,reverse,type,colour] of filled){
      const [x,y]=at(...place(i+.5,depth*.5));
      const heading=angle+a+(reverse?-.5:.5)*Math.PI;
      if(!clearStall(buildings,x,y,heading) || !openSite(roads,[],x,y,heading,2.76,1.23))continue;
      vehicles.push({x:x-village[0],z:village[1]-y,heading,colour,type});
    }
    if(vehicles.length)bays.push(vehicles);
  }
  // Leave the central aisle open in front of the glass doors.
  row(-14.87,3.39,0,4,2.87,5.26,[]);
  row(3.05,3.39,0,4,2.87,5.26,[[1,1,1,0xf0f1ec]]);
  row(-13.76,14.87,12.5,8,2.74,5.31,[[0,1,1,0x565b66],[6,1,1,0x676b71],[7,1,1,0x838c92]]);

  // Two banks of stalls lead round the corner towards the arched marker.
  row(-23.56,-32.73,91,7,2.83,5.17,[[1,0,0,0x874653],[3,0,1,0xcccac1],[4,0,0,0x4c5e71]]);
  row(-29.74,-32.82,91,7,2.83,5.15,[[2,1,1,0x7d7f82],[3,1,0,0x4d5156]]);
  row(-39.86,-29.53,81.6,6,2.81,5.28,[[2,0,0,0xe5e7e3]]);
  for(let x=-23;x<=18;x++)for(let v=1;v<20;v++)mow(...at(x,v));
  for(let x=-44;x<=-17;x++)for(let v=-34;v<=-1;v++)mow(...at(x,v));
  const [east,north]=at(21.7,5.61);
  if(openSite(roads,rest,east,north,0,.65,.65))lamps.push({east,north,height:9.54,kind:'timber',road:302});
}
