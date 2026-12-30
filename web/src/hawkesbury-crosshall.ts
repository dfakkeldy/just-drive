import type { Building,Facade } from './buildings';
import type { Road } from './roads';
import { clearBuildingsForRoads } from './building-solids';
import { openSite } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';
import { frameToMap } from './site-kit';

// The two floors on the street side are uphill from the low red roof
// on the drive behind the school. Keep the original teaching wings.
const school=[
  [628312.08,5052883.21,177.74,90.08,42.58,36.28,38.38,8.65,9.85],
  [628268.09,5052905.74,87.74,43.57,41.58,37.09,38.41,8.70,9.90],
  [628335.34,5052908.89,177.74,44.55,5.94,34.38,34.61,8.95,9.07],
];
function group(list:readonly Building[]){
  const found:Building[]=[];
  for(const [x,y,a,l,w,g,f,e,r] of school){
    const pair=list.filter(b=>b.kind==='large' && b.shape==='block' && b.roof==='flat' &&
      Math.hypot(b.x-x,b.y-y)<.022 && Math.abs(b.axisDeg-a)<.02 &&
      Math.abs(b.length-l)<.021 && Math.abs(b.width-w)<.021 &&
      Math.abs(b.ground-g)<.021 && Math.abs((b.floorGround??b.ground)-f)<.025 &&
      Math.abs(b.eave-e)<.021 && Math.abs(b.ridge-r)<.021);
    if(pair.length!==1)return;
    found.push(pair[0]);
  }
  const ids=new Set(found.map(b=>b.id));
  if(ids.size!==3 || found.some(b=>b.buildingId!==found[0].id) ||
    list.some(b=>!found.includes(b) && (ids.has(b.id) || ids.has(b.buildingId??-1))))return;
  return found;
}

// Keep the street facade on its original wall while the lower roof
// steps down behind it. Only the two fitted blocks have these keys.
const streetSide=new WeakMap<Building,Building>();
const entries=new WeakMap<Building,{all:Building[];frame:{e:number;n:number;az:number}}>();
export function schoolEntry(list:readonly Building[]){
  const doors=list.filter(b=>entries.has(b));
  if(doors.length!==1)return;
  const q=entries.get(doors[0])!;
  if(q.all.every(b=>list.includes(b)))return q;
}
export const schoolFace=(b:Building)=>streetSide.get(b);

export function schoolRear(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const core=group(list),first=group(survey);
  if(!core || !first || !roads.length || core.some((b,i)=>b.id!==first[i].id))return;
  const [gym,wing]=core;
  const frame={e:gym.x,n:gym.y,az:wing.axisDeg};
  const nearby=list.filter(b=>!core.includes(b)).concat(survey.filter(b=>!first.includes(b)));
  let id=nearby.reduce((n,b)=>Math.max(n,b.id,b.buildingId??0),Math.max(...core.map(b=>b.id)));
  // End the high part at the inside corner. The roof to its north
  // drops to the level of the narrow east wing, except for one plant room.
  const [x,y]=frameToMap(frame,0,20.79);
  const front={...gym,x,y,length:48.5,eave:7.29,ridge:7.42,
    footprint:[[21.29,45.04],[21.29,-3.46],[-21.29,-3.46],[-21.29,45.04]].map(([u,v])=>frameToMap(frame,u,v))};
  const west={...wing,eave:7.25,ridge:7.37};
  const pieces:Building[]=[];
  // West service wall, header, single pitch roof, recessed entrance
  // and the small shed beside the service doors. North is negative.
  for(const [a,b,c,d,g,h,r] of [
    [-64.82,-25.72,-51.52,-44.99,34.39,11.16,11.39],
    [-25.72,27.18,-49.91,-44.98,34.38,8.76,9.03],
    [-19.91,13.29,-59.76,-49.91,34.36,4.47,7.82],
    [-25.72,-19.91,-55.03,-49.91,34.36,4.14,6.52],
    [-57.32,-49.14,-60.63,-55.43,34.54,2.52,3.16],
    [-21.29,21.29,-45.04,-26.21,34.37,8.81,9.01],
    [-4.43,21.29,-26.21,-3.46,34.37,8.81,9.01],
    [-21.29,-4.43,-26.21,-3.46,37.12,10.52,10.78],
  ]){
    const [x,y]=frameToMap(frame,(a+b)/2,(c+d)/2);
    const length=b-a,width=d-c;
    if(!Number.isSafeInteger(++id) ||
      !openSite(roads,nearby,x,y,frame.az*Math.PI/180,length/2,width/2))return;
    const footprint=[[a,c],[a,d],[b,d],[b,c]].map(([u,v])=>frameToMap(frame,u,v));
    pieces.push({id,buildingId:gym.id,x,y,axisDeg:frame.az,length,width,ground:g,eave:h,ridge:r,
      kind:'large',shape:'block',roof:'flat',confidence:1,footprint});
  }
  const all=[front,west,core[2],...pieces];
  const kept=clearBuildingsForRoads(all,[gym.x,gym.y],roads);
  if(kept.some((b,i)=>b!==all[i]))return;
  const buildings=list.map(b=>b===gym ? front : b===wing ? west : b).concat(pieces);
  entries.set(pieces[3],{all,frame});
  streetSide.set(front,gym);
  streetSide.set(west,wing);
  return {pieces,all,buildings,replaced:[gym,wing],front,west};
}

type School=ReturnType<typeof schoolRear>;
export function schoolWalls(list:readonly Building[],plan:School){
  return plan && plan.all.every(b=>list.includes(b)) ? plan.all : [];
}

const masonry='#c4b7a5',metal='#bd3533',edge='#8d2f29',gasket='#523e3a',frame='#dbd9c9';
export function schoolFronts(list:readonly Building[],plan:School,fronts:Map<Building,Facade>,low:boolean,exag:number){
  if(!plan || !schoolWalls(list,plan).length)return [];
  const blocks=plan.pieces;
  const [high,header,roof,door,shed]=blocks;
  const face=(b:Building,paint=masonry,top='#85878a')=>{
    const side=houseElevation(b,-1,false,low,exag);
    side.f.wall=paint;
    side.f.roof=top;
    fronts.set(b,side.f);
    return side;
  };
  for(const wing of [plan.front,plan.west,...blocks.slice(5)])face(wing);
  const wall=face(high);
  // A tall louvred red panel above the utility doors.
  wall.panel(-7.11,3.04,2.44,11.32,edge,.064);
  for(const x of [-7.79,-6.43]){
    wall.panel(x,1.28,2.55,11.26,metal,.09);
    wall.panel(x,1.29,-.41*exag,2.45,'#6b6660',.057);
    if(!low)for(let i=1;i<20;i++)wall.panel(x,1.255,2.45+.438*i,2.501+.438*i,edge,.118);
  }
  wall.panel(-18.21,.92,.34,2.44,gasket,.074);
  if(!low)for(let j=1;j<13;j++)wall.panel(-19.47+j*3.12,.034,0,11.1,'#968a7e',.04);
  const band=face(header);
  band.panel(5.02,32.98,7.51,8.99,metal,.063);
  // The sloped glass between the two roof heights faces the drive.
  const x=-header.length/2;
  band.f.sheets!.push([[[x,-2.59,9],[x,-2.59,11.34],[x+5.79,-2.59,8.99],[x+5.79,-2.59,7.57]],'#557080']);
  band.f.sheets!.push([[[x,-2.59,11.34],[x,2.52,11.34],[x+5.79,2.52,8.99],[x+5.79,-2.59,8.99]],'#727679']);
  for(let j=0;j<6;j++){
    const u=x+.965*j;
    band.box(-u,.084,.117,.184,8.95-.234*j,11.36-.392*j,edge);
  }

  const wing=face(roof,'#bbac8e',metal);
  wing.f.profile='shed';
  wing.box(0,roof.length,.003,.107,4.07,4.51,edge);
  for(const x of [-13.81,-2.57,2.4,6.42,14.04]){
    const w=Math.abs(x)>10 ? 2.02 : .92,h=w>1 ? 1.84 : 1.14;
    wing.panel(x,w+.16,1.91-h/2,2.07+h/2,gasket,.068);
    wing.panel(x,w,1.99-h/2,1.99+h/2,null,.101);
    if(w>1){
      wing.panel(x,.076,1.05,2.94,frame,.146);
      wing.panel(x,w,2.37,2.444,frame,.146);
    }
  }
  wing.panel(-7.76,1.15,-.08*exag,2.38,gasket,.07);
  wing.panel(-7.76,1.01,-.06*exag,2.28,'#a0604c',.121);
  for(const u of [-16.43,-5.78,5.35,16.43])wing.box(u,.146,.012,.177,-.24*exag,4.16,edge);
  if(!low)for(let i=1;i<27;i++){
    const u=-roof.length/2+i*roof.length/27;
    const z=roof.width/2;
    wing.f.sheets!.push([[[u,-z,4.492],[u+.058,-z,4.492],[u+.058,z,7.842],[u,z,7.842]],'#cf5147']);
  }

  const porch=face(door,'#884137',metal);
  porch.f.profile='shed';
  porch.panel(0,5.62,.025,3.32,edge,.066);
  for(let i=0;i<4;i++){
    const u=-1.995+i*1.33;
    porch.panel(u,1.23,.16,2.39,'#8f2926',.105);
    for(const [a,b] of [[.36,1.07],[1.23,2.28],[2.49,3.17]]){
      porch.panel(u,1.117,a,b,null,.139);
      if(!low)porch.panel(u,1.09,b-.23,b-.038,'#839499',.174);
    }
    if(!low)porch.box(u+(i%2===0 ? .463 : -.463),.034,.155,.244,1,1.35,frame);
  }
  porch.box(0,5.79,.01,.52,3.21,4.17,metal);
  porch.box(0,5.8,.12,.55,3.16,3.26,edge);

  const store=face(shed,'#e5e5dc','#b3b19f');
  store.f.profile='gable';
  store.panel(-.94,1.19,-.55*exag,2.25,'#7a7773',.048);
  store.panel(-.94,1.04,-.55*exag,2.17,'#cbccc7',.093);
  const end=houseElevation(shed,1,true,low,exag);
  end.panel(0,2.58,-.58*exag,2.33,gasket,.044);
  end.panel(0,2.42,-.58*exag,2.21,'#bfc3c2',.087);
  store.f.panels.push(...end.f.panels);
  const [e,n]=frameToMap({e:header.x,n:header.y,az:header.axisDeg},x+2.90,0);
  return [...blocks,plan.front,plan.west,{x:e,y:n,axisDeg:header.axisDeg,length:5.8,width:5.22,
    ground:header.ground,eave:9.03,ridge:11.37}];
}
