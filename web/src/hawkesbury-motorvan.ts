import type { Building } from './buildings';
import type { Road } from './roads';
import type { Solid } from './parked';
import type { Kit } from './port-hawkesbury';
import { frameToMap, type Frame, v } from './site-kit';
import { openSite } from './hawkesbury-court-roads';
import { clearStall } from './hawkesbury-trades';

export interface PartsDisplay { van:Frame; sign?:Frame }

// The shop van sits beside the white car. The small
// two-post board stands between the parking and the last light.
export function partsDisplay(shop:Frame,roads:readonly Road[],buildings:readonly Building[],
    village:readonly [number,number],walls:Solid[]){
  const [e,n]=frameToMap(shop,23.19,11.755);
  const az=shop.az-Math.atan2(4.91,2.42)*180/Math.PI,heading=az*Math.PI/180;
  if(!clearStall(buildings,e,n,heading) || !openSite(roads,buildings,e,n,heading,3.01,1.24))return;
  const display:PartsDisplay={van:{e,n,az}};
  walls.push({x:e-village[0],z:village[1]-n,heading,half:2.881,halfWidth:1.056});
  const [a,b]=frameToMap(shop,32.85,16.78);
  const angle=shop.az-6.69;
  if(openSite(roads,buildings,a,b,angle*Math.PI/180,1.35,.264)){
    const sign={e:a,n:b,az:angle};
    display.sign=sign;
    // The panel is lower than a car roof. Block the centre
    // as well as the separate concrete feet.
    walls.push({x:a-village[0],z:village[1]-b,heading:angle*Math.PI/180,half:1.125,halfWidth:.069});
    for(const dir of [-1,1]){
      const [x,y]=frameToMap(sign,dir*1.178,0);
      walls.push({x:x-village[0],z:village[1]-y,heading:angle*Math.PI/180,half:.132,halfWidth:.132});
    }
  }
  return display;
}

export function drawPartsDisplay(k:Kit,display:PartsDisplay,exag:number,sea:number,board:Kit=k){
  const high=(level:number)=>sea+(level-sea)*exag;
  const white=0xe1e4e3,blue=0x213a81,tyre=0x242529,steel=0x878b8e,glass=0x304153;
  if(display.sign){
    board.atFloor(display.sign,high(42.67));
    for(const x of [-1.178,1.178]){
      board.box(.26,.66,.26,x,.114,0,0x67635b);
      board.box(.121,2.11,.121,x,1.45,0,blue);
    }
    board.box(2.25,1.02,.138,0,1.913,0,0xe5e0d3);
    for(const s of [-1,1]){
      const mark=(x:number,y:number,w:number,h:number,c:number)=>{
        const a=s*x-w/2,b=s*x+w/2,z=.082*s;
        const p=[v(a,y,z),v(b,y,z),v(b,y+h,z),v(a,y+h,z)];
        board.facet(s>0?p:p.reverse(),c);
      };
      mark(0,2.309,2.219,.105,blue);
      mark(-.696,1.603,.414,.445,0xaba33d);
      mark(.32,1.915,1.284,.097,blue);
      mark(.09,1.742,.812,.073,0x7d7774);
    }
  }
  // High roof, sliding cargo door, short nose and vertical tail lamps.
  k.atFloor(display.van,high(42.991));
  const rz=Math.atan(-.0128*exag);
  const box=(w:number,h:number,d:number,x:number,y:number,z:number,c:number)=>
    k.box(w,h,d,x,y-.0128*exag*x,z,c,{rz});
  const point=(x:number,y:number,z:number)=>v(x,y-.0128*exag*x,z);
  box(4.289,2.18,2.045,-.6775,1.538,0,white);
  box(4.124,.134,1.876,-.743,2.643,0,white);
  box(5.515,.729,1.976,-.044,.862,0,white);
  box(5.564,.194,2.086,-.04,.447,0,0x414347);
  box(.18,.628,1.92,2.754,.871,0,0x33353b);
  k.facet([point(2.78,1.18,.991),point(2.78,1.18,-.991),
    point(2.071,1.497,-.989),point(2.071,1.497,.989)],white);
  k.facet([point(2.068,1.489,.974),point(2.068,1.489,-.974),
    point(1.445,2.565,-.974),point(1.445,2.565,.974)],glass);
  box(.161,.115,2,1.42,2.552,0,white);
  const rear=(z:number,width:number,y:number,h:number,c:number)=>{
    const x=-2.846;
    k.facet([point(x,y,z-width/2),point(x,y,z+width/2),
      point(x,y+h,z+width/2),point(x,y+h,z-width/2)],c);
  };
  rear(0,.033,.534,2.045,0x747a7c);
  rear(-.41,.352,.741,.132,steel);
  rear(0,2.01,.349,.153,0x3c3f43);
  for(const side of [-1,1]){
    const z=side*.997;
    k.box(.084,1.255,.088,1.766,1.987-.0128*exag*1.766,side*.983,white,{rz:.515+rz});
    const panel=(corners:number[][],colour:number)=>{
      const p=corners.map(([x,y])=>point(x,y,z));
      k.facet(side>0?p:p.reverse(),colour);
    };
    panel([[1.405,.9],[2.719,.93],[2.743,1.201],[2.067,1.511],[1.417,1.511]],white);
    panel([[1.417,1.511],[2.067,1.511],[1.465,2.484],[1.414,2.484]],glass);
    box(1.09,1,.032,.918,1.987,side*1.026,glass);
    const band=(x:number,w:number,y:number,h:number,d:number,c:number)=>{
      const points=[point(x,y,side*d),point(x+w,y,side*d),point(x+w,y+h,side*d),point(x,y+h,side*d)];
      k.facet(side>0?points:points.reverse(),c);
    };
    band(-2.67,2.82,1.536,.682,1.036,blue);
    band(-1.586,.621,1.658,.416,1.054,0xddaa35);
    if(!k.low)band(-2.43,2.293,.729,.114,1.048,blue);
    box(.132,.86,.096,-2.809,1.196,side*1.004,0xb13c37);
    box(.09,.216,.404,2.836,1.124,side*.68,0xf2efe2);
    if(!k.low){
      box(.056,1.75,.029,.111,1.529,side*1.038,0x9b9da1);
      box(.229,.061,.024,.488,1.376,side*1.04,0x45484d);
      box(.166,.246,.124,1.405,1.534,side*1.016,0x444747);
    }
    for(const [x,left,right] of [[-1.8,43.035,42.993],[1.84,42.990,42.945]]){
      const y=.366+((side<0?left:right)-42.991)*exag;
      k.cylinder(.375,.375,.282,x,y-.141,.907*side,tyre,12,{rx:Math.PI/2});
      if(!k.low)k.cylinder(.189,.189,.034,x,y-.017,1.047*side,steel,10,{rx:Math.PI/2});
    }
  }
}
