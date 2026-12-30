import type { Building } from './buildings';
import type { Road } from './roads';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { addSupports } from './hawkesbury-poles';
import type { Parked } from './parked';
import type { PlantedTree } from './trees';
import type { ObservedRoadSign } from './road-signs';
import type { Point } from './hawkesbury-survey';
import type { SchoolLane } from './hawkesbury-buswalk';
import { schoolDrive } from './hawkesbury-tamarac';
import { drape } from './hawkesbury-quayside';
import { openSite } from './hawkesbury-court-roads';
import { frameToMap } from './site-kit';
import { clearStall } from './hawkesbury-trades';

type Tone=NonNullable<PaintShape['tint']>;
const white:Tone=[.763,.751,.689],yellow:Tone=[.95,.694,.18],slab:Tone=[.54,.515,.467];

// The eastern lot has a separate entrance. A narrow island with
// angled spaces on one side separates its driveway from the bus lane.
export function schoolParking(entry:SchoolLane,bus:SchoolLane,roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],origin:readonly number[],low:boolean,lots:LotPaint[],paint:PaintShape[],
    bays:Parked[][],signs:ObservedRoadSign[],plants:PlantedTree[],clear:(e:number,n:number)=>void){
  const group=schoolDrive(buildings);
  if(!group)return;
  const east=group[2],frame={e:east.x,n:east.y,az:east.axisDeg};
  const at=(u:number,v:number):Point=>frameToMap(frame,u,v);
  const aside=roads.filter(r=>r.id!==entry.id && r.id!==bus.id),other=buildings.filter(b=>!group.includes(b));
  const available=(x:number,y:number,l:number,w:number)=>openSite(aside,other,...at(x,y),frame.az*Math.PI/180,l,w);
  if(!available(-23,-54.95,30.03,28.92) || !available(-27.46,-99.3,14.81,26.1))return;

  const lot=(ring:Point[],surface:0|1=1)=>lots.push({surface,ring:ring.map(p=>at(...p))});
  lot([[-34.75,-118.96],[-19.51,-124.3],[-19.63,-89.12],[-18.57,-83.58],
    [-15.59,-80.41],[-2.15,-80.53],[-1.86,-74.85],[4.21,-74.74],[6.52,-32.77],
    [-4.95,-32.46],[-5.05,-26.45],[-45.94,-26.58],[-46.53,-29.62],[-49.19,-30.71],
    [-49.01,-38.65],[-52.72,-44.46],[-42.94,-46.27],[-35.94,-43.47],[-30.47,-43.59],
    [-30.8,-49.3],[-31.43,-68.3],[-35.11,-67.04],[-41.94,-70.81],[-36.57,-76.37],
    [-34.51,-82.59],[-34.24,-90.7],[-35.08,-112.61]]);
  // Split the pavement around the grass. A single solid outline
  // would make the planted island impassable to tree roots.
  lot([[-52.72,-44.46],[-47.07,-54.14],[-41.94,-70.81],[-35.11,-67.04],[-37.63,-63.05],
    [-42.91,-49.28],[-42.94,-46.27]]);
  lot([[-45.18,-72.18],[-41.65,-73.54],[-36.59,-77.84],[-34.94,-86.14],
    [-35.07,-102.14],[-36.01,-115.32],[-34.87,-115.51],[-34.07,-89.12],
    [-34.23,-82.44],[-36.14,-75.23],[-42.04,-70.19]],0);
  lot([[-42.94,-46.27],[-42.91,-49.28],[-37.63,-63.05],[-35.11,-67.04],
    [-31.43,-68.3],[-30.8,-49.3],[-30.47,-43.59],[-35.94,-43.47]],0);
  lot([[-29.12,-32.97],[-25.58,-32.97],[-25.58,-27.74],[-29.12,-27.74]],0);
  for(let u=-43;u<=5;u++)for(let v=-80;v<=-28;v++)clear(...at(u,v));
  for(let u=-39;u<=-12;u++)for(let v=-114;v<-80;v++)clear(...at(u,v));

  function draw(name:string,ring:Point[],tint:Tone,lift=.034){
    const [x,y]=ring[0];
    if(ring.reduce((area,[e,n],i)=>{
      const [a,b]=ring[(i+1)%ring.length];
      return area+(e-x)*(b-y)-(n-y)*(a-x);
    },0)<0)ring.reverse();
    for(const points of drape(ring,origin))paint.push({street:name,colour:'white',station:88,
      baseEnd:175.38,tint,lift,points});
  }
  function line(u:number,v:number,x:number,y:number,width=.115,tint=white,name='Tamarac stalls',lift=.034){
    const t=width*.5/Math.hypot(x-u,y-v),a=(y-v)*t,b=(u-x)*t;
    draw(name,[at(u-a,v-b),at(x-a,y-b),at(x+a,y+b),at(u+a,v+b)],tint,lift);
  }
  for(let i=0;i<11;i++){
    const x=-33.85+i*.106,v=-111.86+i*2.73;
    line(x,v,x+5.21,v-1.64);
  }
  line(-29.67,-117.22,-21.84,-120.72,.31);
  signs.push({road:'',unnamedRoad:entry.id,kind:'stop',exact:true,at:at(-19.88,-120.84),bearing:6.3,side:1});

  // Two rows meet on a shared spine. The first space on either
  // side of it stops short of the cross aisle.
  for(let i=0;i<=10;i++){
    const x=-13.22+.101*i,v=-66.51+i*2.748;
    line(x-5.47,v+.17,x+5.55,v-.17);
  }
  line(-13.34,-69.21,-12.2,-39.09);
  line(-18.67,-66.34,-13.34,-69.21);
  line(-13.34,-69.21,-7.91,-66.68);
  for(let i=0;i<15;i++){
    const x=-1.43+i*.109,v=-71.75+i*2.741;
    line(x,v,x+4.83,v+.116);
  }
  for(let i=0;i<4;i++)line(-13.13+i*2.77,-79.16,-12.76+i*2.77,-74.07);
  for(let i=0;i<7;i++)line(-23.35+i*2.77,-32.55,-23.08+i*2.77,-27.46);
  for(let i=0;i<3;i++)line(-29.38,-49.1+i*2.66,-24.31,-49.19+i*2.66);

  // Painted hatching follows the foot of the island and the wider
  // crossing in front of the entrance. Keep the accessible bays clear.
  function hatch(u:number,v:number,w:number,h:number,dx:number){
    const p=(a:number,b:number):Point=>[u+a+b*dx/h,v+b];
    const stripe=(a:Point,b:Point)=>line(...a,...b,.132,yellow,'Tamarac hatching',.046);
    for(const x of [0,w])stripe(p(x,0),p(x,h));
    for(const y of [0,h])stripe(p(0,y),p(w,y));
    for(let y=1;y<h+w;y+=low ? 2 : 1){
      const l=Math.max(0,y-h),r=Math.min(w,y);
      if(r-l>.25)stripe(p(l,y-l),p(r,y-r));
    }
  }
  hatch(-30.27,-67.66,5.17,18.18,1.02);
  hatch(-34.11,-32.94,3.91,5.47,.07);
  for(let i=0;i<3;i++){
    const u=-43.71+i*3.88;
    if(i<2)line(u+1.97,-32.84,u+1.95,-30.27,.117);
    const bar=(a:number,b:number,x:number,y:number,width=.114)=>
      line(u+a,-32.6+b,u+x,-32.6+y,width,white,'Tamarac access',.048);
    bar(-.21,.02,-.1,.87,.142);bar(-.17,.53,.31,.53);
    bar(-.1,.87,.39,.87);bar(.39,.87,.63,1.53);
    bar(.63,1.53,.88,1.42);bar(-.23,-.16,-.217,-.044,.323);
    for(let j=0;j<10;j++){
      const a=(.07+.15*j)*Math.PI,b=a+.15*Math.PI;
      bar(-.12+.61*Math.cos(a),1+.61*Math.sin(a),-.12+.61*Math.cos(b),1+.61*Math.sin(b));
    }
  }
  // The pedestrian strip runs along the covered doors.
  draw('Tamarac walk',[at(-45.81,-30.05),at(-34.18,-30.05),at(-34.18,-28.13),at(-45.81,-28.13)],slab,.065);

  const cars:Parked[]=[];
  function car(u:number,v:number,deg:number,colour:number,type:0|1=0){
    const [e,n]=at(u,v),heading=(frame.az+deg)*Math.PI/180;
    if(clearStall(buildings,e,n,heading) && openSite(roads,[],e,n,heading,2.61,1.14))
      cars.push({x:e-village[0],z:village[1]-n,heading,colour,type});
  }
  car(-15.52,-62.29,178,0xb9bdc0);
  car(-15.34,-56.74,-2,0x1d2133,1);
  car(-10.15,-57.01,178,0x797a77);
  car(1.89,-53.89,182,0x923828);
  car(2.46,-40.17,2,0x384857,1);
  car(-8.72,-76.74,86,0xd8d6d1);
  if(cars.length)bays.push(cars);
  for(const [x,y,h,r] of [[-35.94,-81.24,4.55,2.02],[-36.63,-79.19,4.16,1.87],[-33.58,-65.64,5.05,2.02],
      [-38.18,-52.6,4.48,2.26],[-35.52,-48.44,4.88,2.24]]){
    const [e,n]=at(x,y);
    plants.push({x:e-village[0],z:village[1]-n,height:h,radius:r,kind:1,seed:Math.floor(177+x*2+y*.53),colour:0x50713b,yard:true});
  }

  // The supply enters from different directions. Keep the two
  // supports separate so no wire spans the school driveway.
  const supports=[
    {site:entry.point(131.08,-8.12),road:entry.id,heading:76.43,extension:.23,transformer:false},
    {site:at(-15.53,-100.95),road:bus.id,heading:5.38,extension:.81,transformer:true},
  ];
  return (poles:ReturnType<typeof addSupports>,moves:Parameters<typeof addSupports>[2],skip:Parameters<typeof addSupports>[3])=>{
    const added=supports.flatMap(({site:[x,y],...p})=>{
      const near=(e:number,n:number)=>Math.hypot(e-x,n-y)<2.2;
      if(skip(x,y,p.road) || poles.some(q=>q.road===p.road || near(q.x,q.y)) ||
          moves.some(q=>near(q.to[0],q.to[1])) || !openSite(roads,buildings,x,y,0,.25,.25))return [];
      // The original supply records reference whole-numbered posts.
      // Leave missing service connections unrelated to the new supports.
      return [{x,y,...p,n:.5,light:false}];
    });
    return added.length ? poles.concat(added) : poles;
  };
}
