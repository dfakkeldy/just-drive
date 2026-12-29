import type { Road } from './roads';
import { openSite } from './hawkesbury-court-roads';
import { centreBlocks, centreFrame } from './hawkesbury-building-centre';
import { frameToMap } from './site-kit';
import type { Building } from './buildings';
import type { Solid, Parked } from './parked';
import type { Lamp } from './street-lanterns';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Point } from './hawkesbury-survey';

const direction=centreFrame.az*Math.PI/180;
type Axle = readonly [left:number,right:number];
type Bundle = { kind:'trailer'|'shed'|'stack'|'pack'|'board'; x:number; z:number; floor:number;
  width:number; depth:number; height:number; tint:number; wheels?:readonly Axle[] };
export type Stockyard = readonly Bundle[];
const bundles: Bundle[]=[];
function bundle(kind:Bundle['kind'],x:number,z:number,floor:number,width:number,depth:number,height:number,tint:number,wheels?:readonly Axle[]) {
  bundles.push({kind,x,z,floor,width,depth,height,tint,wheels});
}
// The north edge of the yard, measured along the same wall as the store.
// Four parked trailers face the same way beside the row of sheds.
// Levels under each pair of wheels, from the inner edge to the verge.
const axles = [
  [[23.614,23.658],[23.611,23.670]],
  [[23.571,23.587],[23.563,23.596]],
  [[23.529,23.558],[23.550,23.558]],
  [[23.514,23.527],[23.519,23.540]],
] as const;
for(const [i,wheels] of axles.entries()){
  bundle('trailer',-116.26,64.57-i*3.31,(wheels[0][0]+wheels[0][1])/2,9.1,2.58,4.16,0xe4ce72,wheels);
  bundle('shed',-130.25,59.81-i*4.72,23.74-i*.049,3.09,3.99,2.4,0xc0ad94);
}
for(const [x,z,width,depth,height,floor] of [
  [135.59,64.5,3.12,3.68,3.32,23.86],[141.69,64.37,7.84,3.66,2.57,23.95],
  [151.86,63.67,8.23,3.63,2.49,24.09],[162.11,62.22,8.36,3.67,1.45,24.14],
  [171.9,61.53,6.77,3.53,2.26,24.33],[180.13,61.07,7.85,3.47,2.98,24.46],
  [190.61,60.9,8.13,3.6,1.72,24.53],[197.79,60.7,4.51,3.65,2.68,24.55],
  [169.1,49.36,5.28,4.8,1.41,23.99],[178.07,48.69,6.6,4.81,1.62,24.27],
  [192.29,48.34,8.42,4.6,1.88,24.42],[155.21,25.7,3.67,7.21,1.62,23.46],
  [162.47,25.7,3.67,7.18,1.03,23.56],[183.53,22.45,8.53,3.38,1.35,24.03],
  [130.03,22,2.87,9.47,1.48,23.41],[130,7.4,3.29,12.01,2.1,23.71],
])bundle('stack',-x,z,floor,width,depth,height,x>160?0xbfc8c9:0xe1e1da);
for(const [x,z,w,d,h,c] of [
  [61.62,1.31,2.65,1.89,1.32,0xc3a593],[65.61,1.37,4.77,1.9,1.71,0x965048],
  [69.91,1.27,2.24,1.91,1.97,0x57758d],[42.17,1.25,2.44,1.73,1.56,0xb8835b],
  [59.41,1.17,1.26,1.81,2.08,0x485a72],
])bundle('pack',-x,z,23.82,w,d,h,c);
bundle('board',-158.73,14.01,23.64,6.67,.37,5.31,0xe8c349);

export function stockyard(roads:readonly Road[], buildings:readonly Building[], village:readonly [number,number],
    lots:LotPaint[], paint:PaintShape[], lamps:Lamp[], walls:Solid[], bays:Parked[][],
    clear:(e:number,n:number)=>void): Stockyard|undefined {
  const shop=centreBlocks(buildings);
  if(!shop)return;
  const map=(x:number,z:number)=>frameToMap(centreFrame,x,z);
  const [e,n]=map(-73,34.7);
  const others=buildings.filter(b=>b!==shop.main && b!==shop.porch);
  if(!openSite(roads,others,e,n,direction,129,36))return;
  const ring:Point[]=[[-201,63.73],[-134.6,68.17],[-125,67.55],[-111,67.9],[-102,65.92],[-70,66.3],
    [-12,68.71],[48.11,70.1],[55.82,52.83],[46.69,16.8],[26.2,1.11],[1.2,-.6],[-201,-1.1]];
  lots.push({surface:1,ring:ring.map(([x,z])=>map(x,z))});
  for(let x=-201;x<49;x+=1.6)for(let z=1;z<66;z+=1.6)clear(...map(x,z));
  for(const [east,north,height,twin] of [
    [628995.43,5052075.75,7.86,0],[628998.1,5052064.68,13.08,0],
    [628999.58,5051985.66,13.06,0],[629014.15,5052022.73,12.85,1],
    [629064.58,5051999.62,12.63,1],[629113.84,5051975.8,12.82,1],
    [629163.11,5051952.33,12.4,1],[629213.04,5051927.87,12.16,0],
  ]) {
    // Three outliers stand beyond the open rectangle, including the
    // lamp at the street entrance. Check their actual bases as well.
    if(!openSite(roads,others,east,north,0,.4,.4))continue;
    lamps.push({east,north,road:east>629184?294.34:114.34,height,kind:twin?'twin':'straight'});
  }
  for(const {kind,x,z,width,depth} of bundles) {
    if(kind==='board'){
      for(const side of [-1,1]){
        const [e,n]=map(x+side*2.49,z);
        walls.push({x:e-village[0],z:village[1]-n,heading:direction,half:.073,halfWidth:.073});
      }
      continue;
    }
    const [e,n]=map(x,z);
    walls.push({x:e-village[0],z:village[1]-n,heading:direction,half:width/2,halfWidth:depth/2});
  }

  // Faded white separators in the outer bays. Keep both drive-in doors,
  // the lamp bases, and the aisle through to the stacks open.
  const cars:Parked[]=[];
  const palette=[0x475366,0xdbd8d1,0x303238,0x7f3137,0x878d90,0x284992];
  function row(x:number,z:number,n:number,parked:number[]) {
    const at=(j:number)=>x+j*3.05;
    for(let j=0;j<=n;j++)for(let i=0;i<3;i++) {
      const m=at(j),a=z-2.79+1.86*i;
      paint.push({colour:'white',street:'Building Centre',station:m,baseEnd:n*3.05,
        points:[map(m-.052,a),map(m-.052,a+1.86),map(m+.052,a+1.86),map(m+.052,a)],
        tint:[.57,.54,.48],lift:.027});
    }
    for(const j of parked) {
      const [e,north]=map(at(j+.5),z);
      const i=cars.length;
      cars.push({x:e-village[0],z:village[1]-north,heading:direction+(j%2?1:-1)*Math.PI/2,
        colour:palette[i%palette.length],type:i%5===3?2:i%2?1:0});
    }
  }
  row(-93.3,9.41,10,[1,2,4,6,7,8]);
  row(-93.3,24.4,10,[3,8]);
  row(-60,24.4,10,[1,4,7]);
  row(-59.71,40.47,9,[6]);
  row(-18.41,9.39,9,[3]);
  row(-74.93,57.86,14,[]);
  row(-20.71,59.56,14,[]);
  bays.push(cars);
  return bundles;
}
