import type { Building,Facade } from './buildings';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { clearBuildingsForRoads } from './building-solids';
import { openSite } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';

// The classroom wings meet at an angle. The low entrance under
// the metal canopy faces the parking area, not the long bus loop.
const measured=[
  [629320.2,5053417.34,33.79,51.88,45.9,53.19,8.67,8.86,53.34],
  [629276.94,5053448.69,123.79,40.92,21.95,53.07,8.76,8.91,53.29],
  [629362.07,5053416.42,100.33,20.95,17.95,53.08,8.76,8.84,53.08],
  [629254.55,5053463.67,33.79,21.95,12.97,53.04,4.47,4.78,53.04],
  [629298.64,5053435.37,33.79,23.95,9.98,53.23,8.64,8.73,53.23],
  [629287.27,5053418.37,33.79,16.96,9.98,53.18,4.88,5.51,53.18],
  [629291.81,5053400.93,123.79,16.96,6.98,53.14,8.76,8.85,53.14],
  [629308.35,5053449.88,33.79,10.98,9.98,53.29,4.24,4.6,53.29],
  [629280.61,5053408.42,123.79,9.98,6.98,53.12,4.91,5.45,53.12],
];
function wings(list:readonly Building[]){
  const pieces:Building[]=[];
  for(const [x,y,a,l,w,g,e,r,f] of measured){
    const matches=list.filter(b=>b.shape==='block' && b.kind==='large' && b.roof==='flat' &&
      Math.hypot(b.x-x,b.y-y)<.023 && Math.abs(b.axisDeg-a)<.021 &&
      Math.abs(b.length-l)<.023 && Math.abs(b.width-w)<.023 &&
      Math.abs(b.ground-g)<.023 && Math.abs((b.floorGround??b.ground)-f)<.024 &&
      Math.abs(b.eave-e)<.023 && Math.abs(b.ridge-r)<.024);
    if(matches.length!==1)return;
    pieces.push(matches[0]);
  }
  const ids=new Set(pieces.map(b=>b.id));
  if(ids.size!==measured.length || pieces.some(b=>b.buildingId!==pieces[0].id) ||
    list.some(b=>!pieces.includes(b) && (ids.has(b.id)||ids.has(b.buildingId??-1))))return;
  return pieces;
}

const drives=new WeakMap<Building,Building[]>();
export function schoolDrive(list:readonly Building[]){
  const doors=list.filter(p=>drives.has(p));
  if(doors.length!==1)return;
  const all=drives.get(doors[0])!;
  return all.every(b=>list.includes(b) && list.filter(p=>p.id===b.id).length===1) ? all : undefined;
}

export function tamaracSchool(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const base=wings(list),source=wings(survey);
  if(!roads.length || !source || !base || source.some((b,i)=>b.id!==base[i].id))return;
  const nearby=list.filter(b=>!base.includes(b)).concat(survey.filter(b=>!source.includes(b)));
  let id=[...base,...nearby].reduce((i,b)=>Math.max(i,b.id,b.buildingId??0),0);
  const added:Building[]=[];
  // Fit the two wings to their own bearings. The inner ends run
  // back into the original angled wall. Keep one school identity
  // across these joins for damage and recovery.
  for(const [index,u0,u1,v0,v1,g,e,r,turn] of [
    [2,-28.04,.52,-14.82,-8.04,53.04,8.57,8.76,0],
    [2,-40.12,-26.59,-23.87,-14.62,53.12,4.36,4.68,0],
    [2,-52.25,-40.12,-28.31,-20.77,53.16,4.01,4.27,180],
    [7,5.45,10.54,-4.93,4.93,53.13,4.14,4.47,0],
    [1,-40.01,-33.36,.15,10.93,53.12,4.14,4.39,0],
  ]){
    const b=base[index];
    const f={e:b.x,n:b.y,az:b.axisDeg},axisDeg=f.az+turn;
    const at=(u:number,v:number)=>frameToMap(f,u,v);
    const [x,y]=at((u0+u1)/2,(v0+v1)/2),length=u1-u0,width=v1-v0;
    if(!Number.isSafeInteger(++id) ||
      !openSite(roads,nearby,x,y,axisDeg*Math.PI/180,length/2,width/2))return;
    const footprint=[at(u0,v0),at(u0,v1),at(u1,v1),at(u1,v0)];
    added.push({id,x,y,ground:g,axisDeg,kind:'large',shape:'block',buildingId:base[0].id,roof:'flat',
      length,width,eave:e,ridge:r,confidence:1,footprint});
  }
  const all=base.concat(added);
  const kept=clearBuildingsForRoads(all,[base[0].x,base[0].y],roads);
  if(kept.length!==all.length || kept.some((v,i)=>v!==all[i]))return;
  drives.set(added[2],all);
  return {base,added,all};
}

type School=ReturnType<typeof tamaracSchool>;
export function campusWalls(list:readonly Building[],plan:School){
  return plan && plan.all.every(b=>list.includes(b)) ? plan.all : [];
}

const brick='#bb9778',accent='#946346',trim='#dbd8ca',sill='#c4b8a2',bronze='#443e38';
const teal='#3a7875',band='#245556',green='#94e1c0';

export function classroomFronts(list:readonly Building[],plan:School,faces:Map<Building,Facade>,low:boolean,exag:number){
  if(!plan||!campusWalls(list,plan).length)return [];
  const [main,west,east,end,joint,,,lowEnd]=plan.base;
  const [upper,lower,door,turn,side]=plan.added;
  const wall=(b:Building,sign:-1|1=-1,short=false)=>{
    const q=houseElevation(b,sign,short,low,exag);
    q.f.wall=brick;
    q.f.roof='#727578';
    faces.set(b,q.f);
    return q;
  };
  function lights(q:ReturnType<typeof houseElevation>,x:number,y:number,w:number){
    q.panel(x,w+.18,y-.074,y+1.93,bronze,.041);
    q.panel(x,w+.095,y-.026,y+1.881,trim,.056);
    q.panel(x,w-.048,y+.072,y+1.797,null,.091);
    q.panel(x,.088,y+.065,y+1.807,trim,.127);
    if(!low){
      q.panel(x,w-.052,y+.095,y+.531,'#667981',.106);
      q.panel(x,w+.021,y+.53,y+.591,trim,.141);
      q.panel(x,w+.187,y-.121,y-.025,sill,.148);
    }
  }
  function windows(b:Building,q:ReturnType<typeof houseElevation>,xs:number[],tiers:'lower'|'upper'|'both',clad=false){
    q.panel(0,q.span*2,-.43*exag,.41,accent,.041);
    q.panel(0,q.span*2,b.eave-.13,b.ridge-.02,band,.04);
    if(clad)q.panel(0,q.span*2,4.42,b.eave-.17,teal,.026);
    for(const x of xs){
      if(tiers!=='upper')lights(q,x,1.01,1.81);
      if(tiers!=='lower')lights(q,x,5.47,1.81);
    }
    if(!low)for(let x=-q.span+.32;x<q.span;x+=8.3)q.panel(x,.043,.48,Math.min(4.41,b.eave-.18),'#744b39',.03);
  }
  windows(west,wall(west),[-17.03,-14.52,-12.01,-8.66,-6.15,-3.64,.42,2.93,5.44,9.56,12.07,14.58,17.09],'both');
  windows(end,wall(end,1,true),[-4.58,-1.51,1.55,4.59],'lower');
  windows(east,wall(east),[-8.11,-5.19,-2.27],'both');
  windows(upper,wall(upper),[-11.91,-9.28,-6.65,-3.39,-.76,1.87,4.96,7.59,10.22],'both',true);
  windows(main,wall(main,1,true),[-2.13,.69,3.51,6.33,10.49,13.31,16.13,18.95,21.61],'upper',true);
  windows(joint,wall(joint,1,true),[-3.09,.07,3.22],'upper',true);
  windows(turn,wall(turn,1,true),[-2.83,-.03,2.77],'lower');
  windows(side,wall(side,-1,true),[-2.77,0,2.77],'lower');
  const entry=wall(lower);
  windows(lower,entry,[-4.82,-2.35,.12,3.09,5.56],'lower');
  const link=wall(lowEnd,1,true);
  link.panel(0,lowEnd.width,3.47,4.56,teal,.048);

  // A shallow glazed recess under the green metal awning.
  const porch=wall(door,1);
  const width=door.length/2;
  const inset=1.86;
  // The return cuts into the right jamb. Carry the end wall back
  // to it without shifting the glazed entrance into the corner.
  const right=width-1.12;
  porch.f.arcade={left:-width+.28,right,depth:inset,height:3.24};
  porch.panel(0,door.length,3.25,4.01,teal,.051);
  porch.box(0,door.length+.12,.044,.156,3.32,3.51,band);
  porch.box(0,door.length,.021,.135,3.55,4.02,green);
  for(const centre of [-4.32,-2.88,-1.44,0,1.44,2.88,4.32]){
    const x=centre-.42;
    porch.panel(x,1.44,.008,3.17,band,.043-inset);
    for(const [a,b] of [[.26,.96],[1.11,2.39],[2.54,3.09]]){
      porch.panel(x,1.295,a,b,null,.081-inset);
      if(!low)porch.panel(x,1.279,b-.21,b-.04,'#839394',.11-inset);
    }
    if(!low)porch.panel(x,1.11,1.002,1.071,trim,.13-inset);
  }
  for(const x of [-width+.14,right+.14])porch.box(x,.235,-.24,.074,-.25*exag,3.3,band);
  return plan.added;
}
