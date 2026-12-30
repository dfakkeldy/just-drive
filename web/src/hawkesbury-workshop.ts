import type { Building, Facade } from './buildings';
import { clearBuildingsForRoads } from './building-solids';
import { openSite } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';
import { lettering } from './hawkesbury-letters';
import { frameToMap } from './site-kit';
import type { Road } from './roads';

const shops=new WeakMap<Building,Building>();
export const shopFor=(store:Building)=>shops.get(store);

// The blue shop's public entrance is on the short gable facing Paint.
// The long steel side facing the access lane has no window row.
function matches(b:Building,kind:Building['kind']){
  return b.kind===kind && b.buildingId===undefined && !b.shape && !b.site &&
    b.roof==='gable' && Math.hypot(b.x-629251.81,b.y-5052353.3)<.025 &&
    Math.abs(b.axisDeg-41)<.023 && Math.abs(b.length-32.5)<.027 &&
    Math.abs(b.width-17.14)<.023 && Math.abs(b.ground-43.15)<.031 &&
    Math.abs((b.floorGround??b.ground)-43.59)<.027 &&
    Math.abs(b.ridge-4.93)<.025 && Math.abs(b.eave-2.86)<.025;
}

// A corrugated store stands clear of the shop's eave. Use a separate
// box so it has its own roof and collision without becoming an address.
export function partsShop(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const current=list.filter(b=>matches(b,'large')),original=survey.filter(b=>matches(b,'barn'));
  if(current.length!==1 || original.length!==1 || !roads.length)return;
  const [shop]=current;
  if(original[0].id!==shop.id)return;
  const nearby=list.filter(b=>b!==shop).concat(survey.filter(b=>b!==original[0]));
  if(nearby.some(b=>b.id===shop.id || b.buildingId===shop.id))return;
  const id=nearby.reduce((n,b)=>Math.max(n,b.id,b.buildingId??0),shop.id)+1;
  const length=12.19,width=2.44,axisDeg=shop.axisDeg;
  const [x,y]=frameToMap({e:shop.x,n:shop.y,az:axisDeg},9.02,10.93);
  const az=axisDeg*Math.PI/180;
  if(!Number.isSafeInteger(id) || !openSite(roads,nearby,x,y,az,length/2,width/2) ||
     !openSite(roads,nearby,shop.x,shop.y,az,shop.length/2,shop.width/2))return;
  const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
    frameToMap({e:x,n:y,az:axisDeg},u*length/2,v*width/2));
  const store:Building={x,y,id,buildingId:shop.id,kind:'shed',roof:'flat',shape:'block',length,width,
    axisDeg,ground:43.21,eave:2.77,ridge:2.86,footprint,confidence:1};
  const [a,b]=clearBuildingsForRoads([shop,store],[shop.x,shop.y],roads);
  if(a!==shop || b!==store)return;
  shops.set(store,shop);
  return {shop,store};
}

const white='#edf0ec',blue='#437bd8',sheet='#a3afbc',gold='#ecb542',dark='#404853';
export function partsFronts(list:readonly Building[],parts:ReturnType<typeof partsShop>,
    fronts:Map<Building,Facade>,low:boolean,exag:number){
  if(!parts || !list.includes(parts.shop) || !list.includes(parts.store))return [];
  const {shop,store}=parts;
  const front=houseElevation(shop,1,true,low,exag);
  const {f,panel,box}=front;
  f.wall=blue;
  f.roof='#454959';
  // The service door and two display windows sit toward the left.
  const sill=-.423*exag+.04;
  panel(0,shop.width,-1.38*exag,2.44,'#dadbd9',.042);
  panel(-4.76,6.07,sill-.072,2.42,white,.073);
  for(const x of [-6.59,-3.13]){
    panel(x,2.05,.874,2.32,dark,.108);
    panel(x,1.913,.954,2.26,null,.141);
    if(!low)panel(x,.065,.954,2.26,white,.173);
  }
  panel(-4.86,1.17,sill,2.347,dark,.119);
  panel(-4.86,1.045,sill+.075,2.263,null,.154);
  if(!low)panel(-4.86,1.045,sill+.858,sill+.947,white,.19);
  for(const x of [-3.86,3.86]){
    box(x,.189,.03,.28,2.39,2.47,dark);
    box(x,.167,.084,.265,2.344,2.39,white);
  }
  panel(-3.71,2.17,2.811,3.728,gold,.106);
  panel(-3.71,2.02,2.905,3.626,white,.136);
  lettering('NAPA',1.71,.444,.067,ps=>{
    f.strokes.push([true,1,ps.map(([x,y])=>[3.71-x,3.053+y]),'#22488a',.174]);
  });
  panel(-.287,4.49,3.011,3.632,blue,.078);
  lettering('AUTO PARTS',4.196,.419,.067,ps=>{
    f.strokes.push([true,1,ps.map(([x,y])=>[.287-x,3.107+y]),gold,.148]);
  });
  for(const s of [-1,1] as const){
    const h=houseElevation(shop,s,false,low,exag);
    h.box(0,shop.length+.54,.247,.34,2.68,2.808,white);
    if(!low)for(let i=-39;i<=39;i++)h.panel(.409*i,.036,h.foot,2.723,'#274887',.039);
    f.blocks!.push(...h.f.blocks!);
    f.panels.push(...h.f.panels);
    const z=s*(shop.width/2+.25);
    const a=shop.length/2+.317;
    f.sheets!.push([[[a,z,2.673],[a,z,2.821],[a,0,4.951],[a,0,4.803]],white]);
  }
  fronts.set(shop,f);

  const side=houseElevation(store,1,false,low,exag);
  const metal=side.f;
  metal.wall=sheet;
  metal.roof='#758391';
  const half=store.length/2;
  for(const h of [.115,2.704])side.box(0,store.length,.009,.083,h-.074,h+.072,'#818e9b');
  for(const x of [half-.063,-half+.063])side.box(x,.123,.008,.094,.016,2.824,'#987b61');
  const n=low?19:39;
  for(let i=1;i<n;i++)side.panel((i/n-.5)*store.length,.059,.181,2.632,'#778491',.045);
  if(!low){
    lettering('SEACO',1.645,.272,.058,ps=>{
      metal.strokes.push([false,1,ps.map(([u,v])=>[-4.31+u,2.183+v]),white,.086]);
    });
    side.panel(-5.465,.347,2.189,2.448,'#aa5241',.097);
  }
  const doors=houseElevation(store,1,true,low,exag);
  for(const s of [-1,1]){
    doors.panel(.565*s,1.087,.121,2.724,'#8698a6',.036);
    for(const x of [.277,.84])doors.box(x*s,.043,.032,.111,.18,2.682,'#667078');
  }
  metal.panels.push(...doors.f.panels);
  metal.blocks!.push(...doors.f.blocks!);
  fronts.set(store,metal);
  return [store];
}
