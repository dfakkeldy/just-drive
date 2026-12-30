import type { Building } from './buildings';
import type { Road } from './roads';
import type { LotPaint } from './paved';
import type { PlantedTree } from './trees';
import { estateDetails } from './hawkesbury-verges';
import type { Parked,Solid } from './parked';
import type { Lamp } from './street-lanterns';
import type { Point } from './hawkesbury-survey';
import type { PaintShape } from './road-paint-rules';
import { frameToMap } from './site-kit';
import { drape } from './hawkesbury-quayside';
import { siteChecks } from './hawkesbury-court-roads';
import { lettering } from './hawkesbury-letters';
import { entranceFor,provincial } from './hawkesbury-provincial';
import { clearStall } from './hawkesbury-trades';

type Tint=NonNullable<PaintShape['tint']>;
const white:Tint=[.73,.71,.64],yellow:Tint=[.88,.69,.198];
const colours=[0x35373a,0xddddd6,0x686868,0xbcc0c5,0x3a4e65,0x772328,0x474546,0x9b9690];

// Opposite the Provincial Building, three double rows run out from
// the crossings. The entrance drive separates them from the lawn.
export function officeParking(roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],origin:readonly number[],low:boolean,
    lots:LotPaint[],paint:PaintShape[],bays:Parked[][],lamps:Lamp[],plants:PlantedTree[],walls:Solid[],mow:(e:number,n:number)=>void){
  const halls=buildings.filter(provincial);
  if(halls.length!==1)return;
  const [hall]=halls,parts=buildings.filter(b=>b.buildingId===hall.id);
  if(parts.length!==1 || entranceFor(parts[0])!==hall)return;
  const frame={e:hall.x,n:hall.y,az:hall.axisDeg},angle=hall.axisDeg*Math.PI/180;
  const at=(u:number,v:number):Point=>frameToMap(frame,u,v);
  const available=siteChecks(roads);
  const rest=buildings.filter(b=>b!==hall && b!==parts[0]);
  // The two walks and their signs reach beyond the edge of the pavement.
  if(!available(rest,...at(-29.09,59.97),angle,39.04,32.11))return;
  const boundary:Point[]=[[-68.12,30.94],[3.34,31.07],[5.2,31.52],[7.62,32.43],[9.32,34.89],
    [9.94,37.49],[9.76,86.38],[6.57,86.57],[4.18,87.88],[3.62,92.01],[-68.06,92.01]];
  lots.push({surface:1,ring:boundary.map(([u,v])=>at(u,v))});
  for(let u=-67;u<=9;u++)for(let v=28;v<=90;v++)mow(...at(u,v));

  function draw(name:string,ring:Point[],tint:Tint,lift=.036){
    const [x,y]=ring[0];
    if(ring.reduce((area,[e,n],i)=>{
      const [a,b]=ring[(i+1)%ring.length];
      return area+(e-x)*(b-y)-(n-y)*(a-x);
    },0)<0)ring.reverse();
    for(const points of drape(ring,origin))paint.push({street:name,colour:'white',station:120.2,
      baseEnd:204.13,tint,lift,points});
  }
  function strip(u:number,v:number,x:number,y:number,width:number,tint:Tint,name:string){
    const k=width*.5/Math.hypot(x-u,y-v),a=(y-v)*k,b=(u-x)*k;
    draw(name,[at(u-a,v-b),at(x-a,y-b),at(x+a,y+b),at(u+a,v+b)],tint);
  }
  const line=(u:number,v:number,x:number,y:number)=>strip(u,v,x,y,.116,yellow,'Office stalls');

  // The central walk swings across the grass before crossing the
  // parking aisle. The outer one has a short asphalt connection.
  function link(left:Point[],right:Point[],tint:Tint){
    for(let i=1;i<left.length;i++)draw('Office connector',
      [at(...left[i-1]),at(...left[i]),at(...right[i]),at(...right[i-1])],tint,.061);
  }
  link([[-7.78,27.97],[-7.84,29.64],[-8.14,30.42],[-9.07,30.96],[-16.21,31.11],[-16.43,31.6],[-16.43,31.84]],
    [[-9.22,27.97],[-9.38,29.27],[-9.59,29.45],[-9.97,29.52],[-16.87,29.74],[-17.86,30.38],[-18.04,31.84]],
    [.56,.536,.499]);
  link([[-33.03,27.93],[-35.98,31.88]],[[-34.65,27.93],[-37.66,31.88]],[.184,.188,.185]);
  for(const u of [-17.24,-36.82]){
    const bar=(a:number,b:number,c:number,d:number)=>
      strip(a,b,c,d,.143,white,'Office crossing');
    for(const x of [u-.91,u+.91])bar(x,31.84,x,40.39);
    for(let i=0;i<=9;i++)bar(u-.87,31.89+i*.932,u+.87,31.89+i*.932);
  }
  if(!low)for(const u of [-8.5,-28.93]){
    for(const [word,v] of [['NO',32.47],['PARKING',33.23]] as const)
      lettering(word,word==='NO' ? .81 : 3.22,.553,.088,ps=>{
        draw('Office lane',ps.map(([x,z])=>at(u+x,v-z)),white,.051);
      });
  }

  // Leave the service lane and the two pairs of wider spaces clear.
  // The two outside rows back onto grass.
  const lights=[
    [9.93,63.53,11.69,323],[-30.56,56.94,11.61,143],[-70.19,50.11,11.62,143],
    [-30.72,100.27,11.57,143],[-70.14,98.62,11.46,143],
  ];
  for(const [u,v,height,road] of lights) {
    const [east,north]=at(u,v);
    if(!available(rest,east,north,angle,.42,.42))continue;
    lamps.push({east,north,height,road,kind:u>-60 && u<0 ? 'twin' : 'straight'});
    mow(east,north);
  }
  // The tree line follows the bank above MacSween Street.
  for(const [u,v,h,r] of [[-70.99,34.04,8.45,4.17],[-71.55,53.26,6.21,2.72],
    [-70.93,65.17,6.58,2.84],[-70.73,94.38,8.11,3.62]]){
    const [e,n]=at(u,v);
    plants.push({x:e-village[0],z:village[1]-n,height:h,radius:r,kind:1,
      colour:h<8 ? 0x657f46 : 0x4c7135,seed:Math.round(31*v)%256,yard:true});
    mow(e,n);
  }
  estateDetails('Provincial parking',at,village,paint,walls,low,lamps);
  function row(u:number,side:-1|1,start:number,count:number,filled:number[]){
    const station=(i:number)=>start+i*2.77;
    const front=u+side*5.33;
    const cars:Parked[]=[];
    for(let i=0;i<=count;i++)line(u,station(i),front,station(i));
    for(const i of filled){
      const depth=station(i+.5),offset=u+side*2.71;
      const [e,n]=at(offset,depth);
      const reverse=(i+filled.length)%3===0;
      const heading=angle+((reverse ? -side : side)<0 ? Math.PI : 0);
      if(!clearStall(buildings,e,n,heading) || !available([],e,n,heading,2.75,1.18))continue;
      if(lights.some(([x,y])=>Math.abs(x-offset)<2.96 && Math.abs(y-depth)<1.46))continue;
      const seed=i*13+Math.abs(Math.round(u*10))+(side+1)*2;
      cars.push({x:e-village[0],z:village[1]-n,heading,colour:colours[seed%colours.length],type:seed%4===1 ? 1 : 0});
    }
    if(cars.length)bays.push(cars);
  }
  row(8.62,-1,37.35,17,[0,1,2,3,4,5,7,9,12,15]);
  row(-66.55,1,34.11,20,[0,1,2,3,6,7,13]);
  for(const u of [-11.33,-29.58,-48.27])line(u,40.44,u,90.24);
  row(-11.33,1,40.44,18,[2,3,4,6,7,12,15]);
  row(-11.33,-1,40.44,18,[2,3,4,6,14]);
  row(-29.58,1,40.44,18,[2,3,8,9,14]);
  row(-29.58,-1,40.44,18,[2,3,9,10,13,14]);
  row(-48.27,1,40.44,18,[1,2,4,6,8,13]);
  row(-48.27,-1,40.44,18,[1,2,5,11]);
  for(let i=0;i<11;i++)line(-53.13+i*.906,40.54,-52.48+i*.906,43.12);

  // Eight reserved spaces at the ends nearest the two walks.
  for(const row of [-11.33,-29.58])for(const side of [-1,1])for(const depth of [41.825,44.595]){
    const u=row+side*2.66;
    const spot=(x:number,y:number)=>at(u-side*y,depth-side*x);
    draw('Office access',[spot(-.89,-.85),spot(.89,-.85),spot(.89,.85),spot(-.89,.85)],[.12,.34,.47],.048);
    const ink=(x:number,y:number,a:number,b:number,width=.094)=>{
      const amount=.5*width/Math.hypot(a-x,b-y),s=(b-y)*amount,k=(x-a)*amount;
      draw('Access stencil',[spot(x-s,y-k),spot(a-s,b-k),spot(a+s,b+k),spot(x+s,y+k)],white,.064);
    };
    const circle=(t:number):Point=>[-.18+.452*Math.cos(t),-.213+.452*Math.sin(t)];
    const cuts=low ? 8 : 14;
    for(let i=0;i<cuts;i++)ink(...circle(1.92+i*4.15/cuts),...circle(1.92+(i+1)*4.15/cuts));
    for(let i=0;i<8;i++){
      const p=(j:number)=>spot(-.21+.118*Math.cos(j*Math.PI/4),.593+.118*Math.sin(j*Math.PI/4));
      draw('Access stencil',[p(i),p(i+1),spot(-.21,.593)],white,.064);
    }
    ink(-.21,.427,-.147,-.084,.121);
    ink(-.191,.211,.254,.211);
    ink(-.19,-.041,.369,-.041,.119);
    ink(.326,-.027,.544,-.473,.117);
    ink(.513,-.448,.701,-.374,.112);
  }
}
