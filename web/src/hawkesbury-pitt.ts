import { lettering } from './hawkesbury-letters';
import type { Building } from './buildings';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import { strips } from './site-solids';
import type { Parked, Solid } from './parked';
import type { Lamp } from './street-lanterns';
import type { Point } from './hawkesbury-survey';

// Ordinary local vehicles in the marked stalls. Leave the striped aisles,
// through lane and space in front of the step-free entrances clear.
function cars(map:(x:number,z:number)=>Point, bearing:number, village:readonly [number,number],
    slots:[x:number,z:number,turn:number,type:0|1|2,colour:number][]):Parked[] {
  return slots.map(([u,v,turn,type,colour])=>{
    const [e,n]=map(u,v);
    return {x:e-village[0],z:village[1]-n,heading:bearing+turn*Math.PI/180,type,colour};
  });
}

// The drive-through starts on Pitt below the main entrance. It curves
// behind the building and returns along the side facing Reeves.
export function pittLots(buildings: readonly Building[], lots: LotPaint[], paint: PaintShape[],
    walls: Solid[], lamps: Lamp[], village: readonly [number,number], bays: Parked[][]) {
  const restaurants = buildings.filter(b=>!b.shape && b.buildingId===undefined &&
    Math.hypot(b.x-628152.08,b.y-5052701.47)<.2 && Math.abs(b.length-24.86)<.08 &&
    Math.abs(b.width-11.29)<.08 && Math.abs(b.axisDeg-25)<.1);
  if (restaurants.length!==1 || buildings.some(b=>Math.hypot(b.x-628130.3,b.y-5052693.33)<1)) return;
  const bearing=205*Math.PI/180, s=Math.sin(bearing), c=Math.cos(bearing);
  const map=(x:number,z:number):Point=>[628152.08+s*x+c*z,5052701.47+c*x-s*z];
  const area=(ring:Point[])=>lots.push({surface:1,ring:ring.map(([x,z])=>map(x,z))});
  area([[30.34,45.78],[21.66,42.78],[23.26,26.46],[16.88,25.46],[15.78,28.7],
    [4.52,29.41],[-9.01,25.26],[-25.66,20.75],[-26.24,13.41],[-25.37,-13.48],
    [8.68,-11.63],[21.86,-13.11],[30.69,-9.28],[33.31,-3.91],[31,6.49],[32.44,32.75]]);
  const yellow=[.8,.57,.115] as const, white=[.83,.82,.77] as const, iron=[.084,.078,.073] as const;
  const box=(a:number,b:number,u:number,v:number)=>[map(a,u),map(a,v),map(b,v),map(b,u)];
  const panel=(points:Point[],tint:PaintShape['tint'],heights?:number[])=>{
    paint.push({street:'Pitt Street',baseEnd:579,station:536,points,tint,heights,colour:'white'});
  };
  bays.push(cars(map,bearing,village,[
    [-3.12,10.38,-90,0,0xb7b9b9],[2.44,10.4,90,1,0x343e48],[5.05,10.32,-90,0,0xd4d4ce],
    [-18.16,.48,180,0,0x903729],[-18.12,6.26,0,1,0x596270],
    [3.34,24.16,90,1,0x8d2923],[6.13,24.23,90,0,0xb6b5b3],[11.7,24.08,-90,2,0x2f393f],
  ]));
  // Front stalls, two striped access aisles and the end row by the windows.
  for(let i=0;i<10;i++) {
    const x=-12.3+i*2.68;
    panel(box(x-.057,x+.057,7.56,13.16),yellow);
  }
  for(const x of [-12.3,9.14]) for(let i=0;i<6;i++) {
    const z=7.73+i*.79;
    panel([map(x,z),map(x,z+.15),map(x+2.67,z+1),map(x+2.67,z+.85)],yellow);
  }
  for(let i=0;i<7;i++) {
    const z=-5.2+i*2.87;
    panel(box(-21.1,-15.1,z-.059,z+.059),yellow);
  }
  for (let i=0;i<6;i++) {
    const x=1.93+i*2.79;
    panel(box(x-.052,x+.052,21.09,27.18),yellow);
  }
  for (let i=0;i<9;i++) {
    const z=1.21+i*4.18;
    panel(box(26.63,26.74,z,z+4.18),yellow);
    panel(box(28.44,28.54,z,z+4.18),yellow);
    for (let j=0;j<4;j++) {
      const a=z+j*1.045;
      panel([map(26.71,a),map(26.71,a+.16),map(28.47,a+1.02),map(28.47,a+.86)],yellow);
    }
  }
  function raised(x:number,z:number,w:number,d:number,a:number,b:number,tint:PaintShape['tint']) {
    const q=box(x-w/2,x+w/2,z-d/2,z+d/2);
    for(let i=0;i<4;i++) {
      const left=q[i],right=q[(i+1)%4];
      panel([left,right,right,left],tint,[a,a,b,b]);
    }
    panel(q,tint,[b,b,b,b]);
  }
  function solid(x:number,z:number,w:number,d:number) {
    const [e,n]=map(x,z);
    walls.push(...strips({x:e-village[0],z:village[1]-n,heading:bearing,half:w/2,halfWidth:d/2}));
  }
  const red = [.49,.043,.035] as const;
  // The two illuminated oval signs have dark rims. The lower red
  // panel marks the turn into the lane behind the coffee shop.
  const [u,v]=[-30.45,18.4];
  raised(u,v,.31,.31,-.32,7.53,[.64,.41,.056]);
  solid(u,v,.32,.32);
  function oval(y:number, w:number, h:number, z:number, tint:PaintShape['tint']) {
    for(let j=0;j<12;j++){
      const phi=j*Math.PI/12, theta=(j+1)*Math.PI/12;
      const a=map(u+w*Math.cos(phi),z), b=map(u+w*Math.cos(theta),z);
      const dh=h*Math.sin(phi), k=h*Math.sin(theta);
      panel(z>v?[b,a,a,b]:[a,b,b,a],tint,z>v?[y-k,y-dh,y+dh,y+k]:[y-dh,y-k,y+k,y+dh]);
    }
  }
  for(const [y,tint] of [[5.55,yellow],[6.95,white]] as const) {
    raised(u,v,3.43,.3,y-.39,y+.39,iron);
    for (const side of [-1,1]) {
      oval(y,2.24,.73,v+side*.156,iron);
      oval(y,2.08,.62,v+side*.19,tint);
      const upper=y>6;
      lettering(upper?'TIM HORTONS':'ALWAYS FRESH',3.08,.396,.051,points=>{
        panel(points.map(([x])=>map(u+x*side,v+side*.227)),upper?red:iron,points.map(([,t])=>y+t-.2));
      });
    }
  }
  raised(u,v,2.83,.37,3.76,4.43,red);
  raised(u,v,1.67,.26,1.1,3.11,iron);
  for(const side of [-1,1]) {
    lettering('DRIVE THRU',2.52,.375,.047,points=>{
      panel(points.map(([x])=>map(u+x*side,v+side*.21)),white,points.map(([,h])=>3.91+h));
    });
  }
  for (const [x,z] of [[-17.06,21.37],[14.22,28.04],[-24.37,-5.31]]) {
    const [east,north]=map(x,z);
    lamps.push({east,north,road:x<0?205:25,height:7.68,kind:'straight'});
  }
  // The low island separates the visitor stalls from the exit to Pitt.
  raised(-.09,24.18,.88,5.52,-.08,.11,[.42,.4,.36]);
  raised(-.09,24.15,.57,5.12,.1,.125,[.177,.174,.15]);
  solid(-.09,24.18,.88,5.52);
  // The bench sits on its own concrete pull-off behind the sidewalk.
  panel(box(-21.97,-18.8,22.1,24.12),[.51,.48,.42]);
  raised(-20.41,22.87,2.35,.58,.38,.5,iron);
  raised(-20.41,22.6,2.35,.1,.5,.93,iron);
  for (const x of [-21.36,-19.46]) raised(x,22.86,.084,.44,-.12,.38,iron);
  solid(-20.41,22.87,2.35,.58);
}

// Kennedy Street rises from the visitor lot to the entrance from Bernard.
// Fit the stairs, flagpoles and upper parking row to the courthouse frame.
export function courthouseLots(buildings: readonly Building[], lots: LotPaint[], paint: PaintShape[],
    walls: Solid[], lamps: Lamp[], village: readonly [number,number], bays: Parked[][]) {
  const hall = buildings.filter(b=>!b.shape && b.buildingId===undefined &&
    Math.hypot(b.x-627957.68,b.y-5052319.89)<.2 && Math.abs(b.length-47.18)<.08 &&
    Math.abs(b.width-28.68)<.08 && Math.abs(b.axisDeg-40)<.1);
  if (hall.length!==1) return;
  const angle=40*Math.PI/180, s=Math.sin(angle), c=Math.cos(angle);
  const map=(x:number,z:number):Point=>[627957.68+s*x+c*z,5052319.89+c*x-s*z];
  const area=(ring:Point[])=>lots.push({surface:1,ring:ring.map(([x,z])=>map(x,z))});
  area([[-17.1,32.9],[-24.2,36.7],[-30.1,33],[-47,39.6],[-50.9,33.5],[-54.5,34.6],
    [-59.5,12.5],[-38.1,7.7],[-37.8,6.9],[-37.4,-15.5],[-32,-33.8],[-19.3,-30.4],
    [-16.4,-13.6],[-21.9,11.2],[-19.3,25.6]]);
  area([[36.9,15.8],[44.7,16.1],[60.2,14.9],[59.9,9],[67.8,9.7],[70.8,3.1],
    [68.6,-17.1],[63.6,-22.2],[41.8,-14.4],[34.7,-9.8]]);
  const white=[.81,.77,.72] as const, iron=[.24,.26,.27] as const;
  function plate(points:Point[],tint:PaintShape['tint'],heights?:number[]) {
    paint.push({street:'Kennedy Street',station:97,baseEnd:450,points,tint,heights,colour:'white'});
  }
  const box=(a:number,b:number,u:number,v:number)=>[map(a,u),map(a,v),map(b,v),map(b,u)];
  bays.push(cars(map,angle,village,[
    [-45.85,31.06,90,0,0x374958],[-43.16,31.14,90,1,0xd3d5d0],
    [-48.53,12.9,-90,0,0xc0c3c4],[48.75,-8.48,90,1,0x52535a],
    [54.12,-8.48,-90,0,0x6b7479],[65.3,-7.09,0,0,0x693428],
  ]));
  for (let i=0;i<6;i++) {
    const x=-52.55+2.68*i;
    plate(box(x-.052,x+.052,28.2,33.93),white);
    plate(box(x-.052,x+.052,10.02,15.54),white);
    plate(box(x+97.28,x+97.39,-11.3,-5.81),white);
    const z=-11.59+2.96*i;
    plate(box(62.6,68.1,z-.057,z+.057),white);
  }
  for(let i=0;i<5;i++){
    const z=1.44+i*2.9;
    plate(box(41.01,46.05,z-.057,z+.057),white);
  }
  // Short treads follow the grade. The handrails continue across each landing.
  function stair(a:number,b:number,x:number,z:number,width:number,count:number) {
    const dx=x-a, dz=z-b, length=Math.hypot(dx,dz);
    const at=(t:number,r:number)=>map(a+t*dx-r*dz/length,b+t*dz+r*dx/length);
    const w=width/2;
    for (let i=0;i<count;i++) {
      const t=i/count, u=(i+1)/count;
      const p=at(t,-w), q=at(t,w);
      plate([p,q,at(u,w),at(u,-w)],[.45,.414,.37],[.17,.17,.035,.035]);
      plate([q,p,p,q],[.235,.206,.174],[-.09,-.09,.17,.17]);
      if (i%4!==0) continue;
      for (const r of [-w,w]) {
        const c=at(t,r-.037), d=at(t,r+.037);
        plate([c,d,d,c],iron,[-.11,-.11,1,1]);
        const end=at(Math.min(1,t+4/count),r);
        plate([c,end,end,c],iron,[.94,.94,1.01,1.01]);
      }
    }
    const foot=at(0,0),top=at(1,0);
    const [e,n]=at(.5,0);
    walls.push({x:e-village[0],z:village[1]-n,half:length/2,halfWidth:w,
      heading:Math.atan2(top[0]-foot[0],top[1]-foot[1])});
  }
  stair(-16.63,26.16,-6.32,15.54,2.7,21);
  stair(17.7,25.1,16.3,20.32,1.86,8);
  for(const [x,z] of [[-31.56,27.3],[50.79,2.63]]) {
    const [east,north]=map(x,z);
    lamps.push({east,north,road:x<0?220:40,height:8.43,kind:'twin'});
  }
  for (const [x,z,side] of [[-6.22,22.02,-1],[-4.42,22.07,1]]) {
    const [e,n]=map(x,z);
    walls.push({x:e-village[0],z:village[1]-n,half:.09,halfWidth:.09,heading:angle});
    for (const [a,b] of [[map(x-.062,z),map(x+.062,z)],[map(x,z-.062),map(x,z+.062)]]) {
      plate([a,b,b,a],[.71,.72,.69],[-.1,-.1,10.61,10.61]);
    }
    const red=[.69,.036,.041] as const, blue=[.09,.181,.524] as const;
    // Painted on both sides. A slight droop keeps the two flags clear
    // of one another, with the white field following the fly edge.
    function stripe(a:number,b:number,lo:number,hi:number,topA:number,topB:number,
        tint:PaintShape['tint'], d=0) {
      for (const face of [1,-1]) {
        const p=map(x+side*a*1.86,z-a*.63+d*face), q=map(x+side*b*1.86,z-b*.63+d*face);
        const corners=[p,q,q,p], heights=[9+lo-.18*a,9+hi-.18*b,9+topB-.18*b,9+topA-.18*a];
        if ((b-a)*side*face<0) {
          corners.reverse();
          heights.reverse();
        }
        plate(corners,tint,heights);
      }
    }
    stripe(0,1,0,0,1,1,white);
    if(side<0) {
      stripe(0,.25,0,0,1,1,red,.021);
      stripe(.75,1,0,0,1,1,red,.021);
      stripe(.48,.52,.14,.14,.79,.79,red,.021);
      for(const q of [-1,1]){
        stripe(.5,.5+q*.177,.26,.53,.55,.62,red,.022);
        stripe(.5,.5+q*.106,.44,.68,.89,.74,red,.022);
      }
    } else {
      stripe(0,1,0,.84,.16,1,blue,.021);
      stripe(0,1,.84,0,1,.16,blue,.021);
      stripe(.445,.555,.37,.37,.63,.63,[.83,.56,.092],.039);
    }
  }
}
