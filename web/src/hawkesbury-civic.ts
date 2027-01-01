import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import type { StreetField } from './hawkesbury-road-field';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Parked, Solid } from './parked';
import type { Lamp } from './street-lanterns';
import { lettering } from './hawkesbury-letters';

const start:Point=[628149.20,5052754.71], link:Point=[628162.31,5052771.84], end:Point=[628234.91,5052848.24];
const angle=43.4*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
const map=(x:number,z:number):Point=>[start[0]+x*s+z*c,start[1]+x*c-z*s];
const white=[.84,.81,.74] as const, yellow=[.85,.6,.094] as const;
const concrete=[.46,.43,.37] as const, iron=[.07,.076,.08] as const;
type Tint = NonNullable<PaintShape['tint']>;

function matches(roads: readonly Road[], a:Point, b:Point) {
  const near=(p:Point,q:Point)=>Math.hypot(p[0]-q[0],p[1]-q[1])<.18;
  const dx=b[0]-a[0], dy=b[1]-a[1], len2=dx*dx+dy*dy;
  const list = roads.filter(r=>r.kind===4 && !r.bridge && !r.name && r.pts.length>1 &&
    near(r.pts[0],a) && near(r.pts.at(-1)!,b) && r.pts.every(([x,y],i)=>{
      const d=((x-a[0])*dx+(y-a[1])*dy)/len2;
      if (i>0 && (x-r.pts[i-1][0])*dx+(y-r.pts[i-1][1])*dy<=0) return false;
      return Math.hypot(x-a[0]-d*dx,y-a[1]-d*dy)<1.28;
    }));
  return list.length===1 ? list[0] : undefined;
}

// The civic entrance on the far side of Reeves is the continuation of Pitt.
// The two cart tracks in the land files follow its old, narrower alignment.
// Keep the road keys for routing. Match both links before fitting the apron.
export function civicEntrance(roads:readonly Road[], field:StreetField, village:readonly [number,number],
    lots:LotPaint[], paint:PaintShape[], walls:Solid[], lamps:Lamp[], bays:Parked[][],
    lawn:(e:number,n:number,add:boolean)=>boolean, clear:(e:number,n:number)=>void,
    trees:{east:number; north:number; height:number; radius:number; spruce?:boolean}[], surveyedLoop=false) {
  const mouth=matches(roads,start,link), drive=matches(roads,link,end);
  if (!mouth || !drive) return;
  field.add([map(0,0),map(128,0)],[0,128],{
    edges:[[8,-6.49,6.1],[14,-6.13,4.43],[24,-5.78,3.81],[34,-4.85,3.76],
      [55,-4.68,3.62],[73,-5.1,3.05],[83,-6.5,1.76],[96,-9.95,1.26],[108,-7.8,1.44],
      [116,-6.3,2.61],[127,-5.45,3.8]],
    curbs:[[8,38],[76,119]], wear:[[26,115]],
  },1);
  function area(ring:Point[], surface:LotPaint['surface']=1) {
    lots.push({surface,ring:ring.map(([x,z])=>map(x,z))});
  }
  function face(points:Point[], tint:Tint, lift:number, heights?:number[]) {
    paint.push({street:'Civic Centre',station:52,baseEnd:127,points,tint,colour:'white',lift,heights});
  }
  function line(a:number,b:number,x:number,z:number,w:number,tint:Tint=white,lift=.018) {
    const dx=x-a, dz=z-b, len=Math.hypot(dx,dz), m=Math.ceil(len/2);
    const at=(i:number,side:number)=>map(a+dx*i/m-dz*w*side/(2*len),b+dz*i/m+dx*w*side/(2*len));
    for(let i=0;i<m;i++)face([at(i,1),at(i+1,1),at(i+1,-1),at(i,-1)],tint,lift);
  }
  function path(chain:Point[],width:number,tint:Tint,lift:number) {
    for (let i=1;i<chain.length;i++) line(...chain[i-1],...chain[i],width,tint,lift);
  }
  function areaOfGrass(a:number,b:number,l:number,r:number) {
    for(let x=a;x<b;x+=1.3) for(let z=l;z<r;z+=1.3) {
      const [e,n]=map(x,z);
      lawn(e,n,true);clear(e,n);
    }
  }
  areaOfGrass(8,122,-30,41);
  areaOfGrass(105,162,-36,27);
  area([[6,-23],[15,-17],[26,-6.84],[37,-4.6],[48,-4.8],[75,-5.6],[95,-10.9],
    [114,-8],[132,-6],[131,4],[100,1.7],[84,2.68],[35,4.2],[12,5],[6,10]]);
  area([[32,-17.82],[36,-29.51],[85.18,-29.32],[105,-22],[120,-40],[131,-31],
    [114,-12],[95,-9],[84,-17],[74,-13],[36,-13.2]]);
  area([[34,1.52],[38,15.8],[59,38],[75,46],[84,41],[90,12],[90,.16],[81,1.19],
    [83,12],[80.11,13],[74.9,7.5],[72,1.68]]);
  // Open the fan of parking on the right all the way back to its drive.
  area([[38,2],[45,19],[62,37],[77,44],[86,29],[84,20],[73,6],[69,1.3]]);
  area([[42.4,42],[59.6,36.6],[65,41.1],[52.45,46.5]],0);
  area([[36,6],[36,10],[35.3,16.17],[32,23],[24,26],[19,20],[18.6,6]],0);
  // The return loop and the grass-and-tree island at the school. The lanes
  // carry the pavement once their tracks match. Otherwise draw a plain ring.
  const loop=(r:number):Point[]=>Array.from({length:28},(_,i)=>{
    const t=i*Math.PI/14;
    return [146+21.8*r*Math.cos(t),9.8+20.3*r*Math.sin(t)];
  });
  if(!surveyedLoop){area(loop(1));area(loop(.61),0);}
  area([[100,-2],[109,-16],[114,-24],[129,-15],[139,-6],[128,1]]);
  if(surveyedLoop)area([[138.12,-3.54],[141.14,-5.93],[144.35,-7.13],[148.18,-7],[152.16,-4.65],
    [158.42,1.91],[164.34,8.31],[165.69,12.36],[164.78,16.78],[161.56,21.23],[157.26,23.8],
    [152.63,24.25],[148.11,22.83],[141.65,16.47],[135.54,9.97],[134.23,6.36],[134.5,2.18],[135.89,-.86]],0);
  area([[100,-12],[103,-16],[114,-30],[121,-25],[116,-12],[112,-8],[106,-9]],0);
  for (const [x,z,h,r] of [
    [33,-10.7,3.82,2.06],[45,-10.4,4.55,2.14],[63.9,-9.45,4.27,2.05],
    [87.9,-15.12,5.41,2.31],[109.25,-16.52,5.75,2.22],[144,8.26,6.3,2.45],
    [29.1,26.54,5.18,2.35],[31.34,33.2,5.78,2.15],[86.73,11.71,3.62,2.14],
    [89.4,27.2,5.31,2.42],[94.67,34.77,8.8,3.88],[105.3,37.51,7.07,3.33],
  ]) {
    const [east,north]=map(x,z);
    trees.push({east,north,height:h,radius:r});
  }
  // Curb returns and the cut-through in front of the signal pole.
  const island:Point[]=[[8.16,-16.4],[9.28,-16.16],[16.69,-8.04],[16.26,-6.82],
    [10.15,-6.08],[8.24,-7.62],[7.94,-11.22]];
  area(island,0);
  for(let i=0;i<island.length;i++) {
    const p=island[i], q=island[(i+1)%island.length];
    const ring:Point[]=[map(10.69,-10.31),map(...p),map(...q)];
    face(ring.reverse(),concrete,.097);
  }
  const islandRim=[...island,island[0]];
  path(islandRim,.23,white,.123);
  path([[6.19,-17.93],[9.53,-15.87],[17.62,-8.45],[20.11,-6.71],[25.32,-5.23],[34.42,-4.72]],.14,white,.038);
  path([[10.16,11.4],[11,7.7],[12.81,5.32],[15.8,4.44],[22.4,4.13],[37,4.02]],.29,concrete,.077);
  path([[10.84,11.5],[12.22,7.35],[14.34,5.89],[22.32,5.21],[37,5.09]],1.75,concrete,.061);
  path([[19.2,-18.9],[20.44,-14.96],[23.14,-10.38],[27.26,-7.73],[34,-6.11],
    [54.17,-5.96],[72,-6.24],[84,-7.89],[94,-11.7]],1.98,concrete,.066);
  path([[20.04,-16.2],[21.84,-12],[24.8,-8.73],[28.41,-6.12],[34,-4.96],
    [54,-4.82],[72,-5.25],[84,-6.91],[94,-10.56]],.24,concrete,.095);
  for(const x of [9.41,11.84]) line(x,-6.49,x+.53,4.65,.18);
  for(const x of [11.92,13.4]) line(x,-12.86,x+7.27,-19.55,.157);
  line(14.82,-5.89,14.82,-.45,.53);
  for(const [x,z] of [[9.84,-7.85],[12.61,-12.68],[15.54,-15.72],[11.39,6.12]]) {
    line(x-.46,z,x+.46,z,.82,[.43,.25,.12],.147);
  }
  // Lay out each side of the crossing separately, leaving the west
  // branch open. A short walk joins the school-side curb to the loop.
  path([[92.57,2.69],[101.36,2.32],[116.4,3.57],[122.12,5.43]],1.86,concrete,.084);
  path([[28.3,-5.37],[34,-4.75],[49.32,-4.67],[69.36,-5.11],[81,-6.07],[91.6,-8.5],[97,-11.76]],.21,concrete,.115);
  path([[66.51,3.64],[74.07,3.17],[83.56,1.98],[91.65,1.23]],1.52,concrete,.077);
  for (let i=1;i<=7;i++) line(55.34+i*2.81,-6.71,55.34+i*2.81,-5.15,.026,iron,.071);
  // Parking follows the curve of the front wall. The other side is
  // a straight double row joined to the walk by a narrow concrete path.
  for(let k=0;k<=14;k++) {
    const x=36.42+k*3.17;
    line(x,-29,x,-23.8,.093);
    if(k<12) line(x,-18.37,x,-13.48,.093);
  }
  line(62.25,-13.49,62.25,-6.7,1.58,concrete,.064);
  for(let k=0;k<=10;k++){
    const a=.12+k*.115, u=Math.sin(a),v=Math.cos(a);
    line(81.76-32.32*v,3.92+32.32*u,81.76-37.77*v,3.92+37.77*u,.11,yellow);
    line(81.76-26.87*v,3.92+26.87*u,81.76-32.32*v,3.92+32.32*u,.11,yellow);
  }
  for (let j=0;j<7;j++) line(50.1+j*1.16,4.33,51.42+j*1.16,6.68,.119,yellow);
  for (const x of [49.94,58.73]) line(x,4.38,x,6.71,.123,yellow);
  line(49.9,4.33,58.75,4.33,.128,yellow);
  line(49.9,6.72,58.75,6.72,.122,yellow);
  for (const x of [83.1,91.77]) line(x,2.11,x,4.51,.2);
  for(let j=0;j<5;j++) line(83.42+1.69*j,2.1,84.86+1.69*j,4.49,.166);
  for (const z of [2.18,4.45]) line(83.13,z,91.82,z,.17);
  // Rainbow crossing between the visitor parking and the school drive.
  const colours = [[.234,.135,.389],[.074,.19,.506],[.18,.405,.078],
    [.854,.678,.108],[.791,.289,.091],[.587,.062,.071]] as const;
  const cross=(z:number,offset:number):Point=>[96.91+.137*z+offset,z];
  for (const off of [-1.35,1.35]) line(...cross(-10.81,off),...cross(1.47,off),.184);
  for (const [i,colour] of colours.entries()){
    const z=-8.27+1.29*i;
    line(...cross(z,0),...cross(z+1.29,0),2.49,colour,.027);
  }
  // The paved parts share the usual placement, loading and contact
  // rules with the other two visitor lots.
  const parking: Parked[]=[];
  function car(x:number,z:number,turn:number,type:0|1|2,colour:number) {
    const [e,n]=map(x,z);
    parking.push({x:e-village[0],z:village[1]-n,heading:angle+turn,type,colour});
  }
  const palette=[0x38404a,0x575d66,0xd8dad5,0x785046,0xa4a7ab,0x233849];
  for (const i of [0,1,3,4,5,7,8,9]) {
    const a=.12+(i+.5)*.115;
    const radius=i%2===0 ? 29.64 : 34.97;
    car(81.76-radius*Math.cos(a),3.92+radius*Math.sin(a),-a+(i%3 ? Math.PI:0),
      i%2?1:0,palette[i%6]);
  }
  car(62.58,-26.4,-Math.PI/2,0,0x5a616a);
  car(66.53,-15.89,Math.PI/2,1,0xbfc1c3);
  bays.push(parking);
  const post=(x:number,z:number,w:number,depth:number,yaw=angle)=>{
    const [e,n]=map(x,z);
    walls.push({x:e-village[0],z:village[1]-n,half:w/2,halfWidth:depth/2,heading:yaw});
  };
  for(const [x,z] of [[33.18,-8.33],[52.73,-9.61],[70.12,-10.12],[86.93,-14.75],
    [36.41,5.87],[72.06,11.37],[100.32,3.64],[112.36,-15.28],
    surveyedLoop ? [137.6,8.9] : [133.51,13.78]]){
    const [east,north]=map(x,z);
    lamps.push({east,north,road:133.4,height:6.3,kind:'straight'});
  }
  // Freestanding red school board, with the dark message panel below.
  const board=(x:number,z:number,w:number,bottom:number,top:number,tint:Tint)=>{
    const a=map(x,z+w/2), b=map(x,z-w/2);
    face([a,b,b,a],tint,0,[bottom,bottom,top,top]);
    face([b,a,a,b],tint,0,[bottom,bottom,top,top]);
  };
  board(111.3,-10.18,2.94,2.17,5.86,[.432,.068,.048]);
  board(111.25,-10.18,2.65,3.51,4.37,iron);
  for(const z of [-11.31,-9.05]) {board(111.3,z,.153,-.12,2.21,iron);post(111.3,z,.18,.18);}
  lettering('SAERC',1.98,.426,.061,points=>{
    face(points.map(([x])=>map(111.19,-10.18+x)),white,0,points.map(([,y])=>5.11+y));
  });
  // The north side uses a separate stop on the same phase as Pitt.
  const [east,north]=map(14.82,-3.17);
  return { mouth:mouth.id, drive:drive.id, centre:map(9.55,-2.55),
    bar:{east,north,dx:s,dz:-c,halfWidth:2.72} };
}
