import type { Building } from './buildings';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import { partsDisplay } from './hawkesbury-motorvan';
import type { Parked,Solid } from './parked';
import type { PlantedTree } from './trees';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import { frameToMap } from './site-kit';
import { drape } from './hawkesbury-quayside';
import { clearStall } from './hawkesbury-trades';
import { openSite } from './hawkesbury-court-roads';
import { shopFor } from './hawkesbury-workshop';

export type ShopLane=(station:number,right:number)=>Point;

// A belt of brush runs between the approach and the vehicle yard.
// The lamps are on the other side with a wide mown strip behind them.
export function shopGrounds(side:ShopLane,roads:readonly Road[],walls:readonly Building[],village:readonly [number,number],
  origin:readonly number[],lots:LotPaint[],paint:PaintShape[],rows:Parked[][],plants:PlantedTree[],
  clear:(e:number,n:number)=>void,solids:Solid[]){
  const patch=(m:number,x:number,h:number,r:number,kind:number,seed:number)=>{
    const [e,n]=side(m,x);
    const colour=kind===0 ? 0x466d46 : kind===4 ? seed%2 ? 0x789041 : 0x7b944e : 0x688547;
    plants.push({x:e-village[0],z:village[1]-n,height:h,radius:r,kind,colour,seed:seed%256,yard:true});
  };
  // Low alder along the road, taller growth behind, with openings
  // along the fence where the parked trucks are visible.
  for(let i=0;i<41;i++){
    const m=3.98+i*2.14+.263*Math.sin(i*4.61);
    const opening=m>54.14;
    patch(m,7.44+.47*Math.sin(i*5.71),opening ? 1.69+.35*Math.cos(i*2.03) : 3.07+.69*Math.cos(i*2.03),
      opening?1.68:2.048,4,19*i+12);
    if(i<25 || (i<39 && i%3!==2)){
      const fir=i>23 || i%6===1;
      // The taller evergreens stand on the road side of the
      // gravel edge. Leave the backs of the tankers visible.
      const offset=m>66 ? 8.67+.27*Math.cos(i) : 10.82+.818*Math.cos(i);
      patch(m+.46,offset,i<22 ? 6.12+2.01*Math.sin(i*3.63) : 5.15,
        fir ? 1.96 : 2.77,fir ? 0 : 1,i*41+19);
    }
    if(i<20){
      patch(m-.1,14.57+.673*Math.sin(i*3.22),10.77+1.88*Math.cos(i*2.22),
        3.18,i%3===0 ? 0 : 1,43*i+27);
    }
  }
  for(let i=0;i<23;i++){
    const m=11.94+1.91*i+.176*Math.cos(i*1.956);
    const fir=i<3 || i%5===2;
    patch(m,-11.05-.68*Math.sin(i*1.58),7.62+2.32*Math.cos(i*1.732),fir ? 2.34 : 3.14,fir ? 0 : 1,i*37+82);
    patch(m+.42,-8.12-.41*Math.cos(i*3.89),3.34+.74*Math.cos(i*2.08),2.03,4,i*13+141);
    if(i<21)patch(m+.65,-15.71-.92*Math.cos(i),10.42+.99*Math.sin(i*3.32),3.14,i%2,11*i+84);
  }

  const stores=walls.filter(b=>shopFor(b));
  if(stores.length!==1)return;
  const [store]=stores,shop=shopFor(store)!;
  if(!walls.includes(shop))return;
  const frame={e:shop.x,n:shop.y,az:shop.axisDeg};
  const at=(u:number,v:number):Point=>frameToMap(frame,u,v);
  const rest=walls.filter(b=>b!==shop && b!==store);
  if(!openSite(roads,rest,...at(26.96,1.99),shop.axisDeg*Math.PI/180,11.27,13.37))return;

  // Leave the road entrance open. The diagonal stalls occupy the
  // higher part of the lot, above the bank and the five lamp bases.
  // Cover the two-metre paving cells at the ends of the stripes.
  const lot=[at(15.70,-11.37),at(15.70,15.35),at(38.22,15.35),at(38.22,-11.37)];
  lots.push({surface:1,ring:lot});
  for(let u=16.5;u<38.24;u++)for(let v=-11.2;v<15.39;v++)clear(...at(u,v));
  for(let m=61;m<=108;m++)for(let x=-5;x>=-11;x--)clear(...side(m,x));

  const bays:Parked[]=[];
  const stripe=(u:number,v:number,x:number,y:number,w:number,colour:'yellow'|'white')=>{
    const k=w*.5/Math.hypot(x-u,y-v),a=(y-v)*k,b=(u-x)*k;
    const line=[at(u-a,v-b),at(x-a,y-b),at(x+a,y+b),at(u+a,v+b)];
    for(const points of drape(line,origin))paint.push({street:'Auto parts stalls',station:u,baseEnd:40,
      colour,points,lift:.034});
  };
  const angle=shop.axisDeg*Math.PI/180+Math.atan2(4.91,-2.42);
  for(let i=0;i<=6;i++){
    const u=17.57+i*2.94;
    stripe(u,14.21,u+2.42,9.3,.112,'white');
    if(i!==0)continue;
    const [e,n]=at(u+2.68,11.755);
    const heading=angle+Math.PI;
    if(!clearStall(walls,e,n,heading) || !openSite(roads,[],e,n,heading,3.05,1.28))continue;
    bays.push({x:e-village[0],z:village[1]-n,heading,colour:0xe8e8e5,type:0});
  }
  if(bays.length)rows.push(bays);
  for(let j=0;j<5;j++){
    const v=-6.55+3.04*j;
    stripe(16.86,v,16.86,v+1.91,.21,'yellow');
  }
  return partsDisplay(frame,roads,walls,village,solids);
}
