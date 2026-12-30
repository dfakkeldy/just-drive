import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { clearBuildingsForRoads } from './building-solids';
import { frameToMap } from './site-kit';
import { entranceBounds, entranceSteps } from './hawkesbury-access-steps';
import { houseElevation } from './hawkesbury-gables';
import { openSite } from './hawkesbury-court-roads';

const slate='#92949b',seam='#4d5259',base='#a39e95',roof='#545a62';
const windowFrame='#1c2028',sill='#b3b6b9',aluminium='#e6e5de';
const width=3.17,reach=2.81;
// The walk is only valid alongside the fitted ramp. A surveyed
// obstruction can remove the ramp even when the lift still fits.
const entries=new WeakMap<Building,Building>();
export const entranceFor=(shaft:Building)=>entries.get(shaft);

export function provincial(b:Building){
  return b.kind==='large' && !b.shape && b.buildingId===undefined && b.roof==='gable' &&
    Math.hypot(b.x-628257.97,b.y-5053010.49)<.024 && Math.abs(b.axisDeg-143)<.024 &&
    Math.abs(b.length-76.82)<.024 && Math.abs(b.width-13.9)<.024 &&
    Math.abs(b.eave-9.58)<.022 && Math.abs(b.ridge-13.85)<.022 && Math.abs(b.ground-33.26)<.025 &&
    Math.abs((b.floorGround??b.ground)-33.92)<.026;
}

// The pale shaft on the back stands out into the narrow strip
// beside the drive. Give it its own roof and contact surfaces.
export function provincialShaft(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const current=list.filter(provincial),original=survey.filter(provincial);
  if(current.length!==1 || original.length!==1 || current[0].id!==original[0].id || !roads.length)return;
  const [hall]=current;
  const nearby=list.filter(b=>b!==hall).concat(survey.filter(b=>b!==original[0]));
  if(nearby.some(b=>b.id===hall.id || b.buildingId===hall.id))return;
  const frame={e:hall.x,n:hall.y,az:hall.axisDeg};
  const [x,y]=frameToMap(frame,-1.78,-hall.width/2-reach/2);
  const [e,n]=frameToMap(frame,-.87,hall.width/2+.485);
  if(!openSite(roads,nearby,e,n,hall.axisDeg*Math.PI/180,4.64,.49))return;
  const id=1+nearby.reduce((h,b)=>Math.max(h,b.id,b.buildingId??0),hall.id);
  if(!Number.isSafeInteger(id) || !openSite(roads,nearby,x,y,hall.axisDeg*Math.PI/180,width/2,reach/2))return;
  const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
    frameToMap({e:x,n:y,az:hall.axisDeg},u*width/2,v*reach/2));
  const shaft:Building={id,buildingId:hall.id,x,y,axisDeg:hall.axisDeg,length:width,width:reach,
    ground:32.93,eave:12.19,ridge:12.37,roof:'flat',kind:'large',confidence:1,shape:'block',footprint};
  // Reject a road cut before either part can enter the drawn list.
  const [body,lift]=clearBuildingsForRoads([hall,shaft],[hall.x,hall.y],roads);
  if(body!==hall || lift!==shaft)return;
  const [frontE,frontN]=frameToMap(frame,-.87,hall.width/2+.408);
  const entry={x:frontE,y:frontN,axisDeg:hall.axisDeg,length:8.98,width:.816};
  const steps=entranceBounds(hall,roads,nearby);
  if(steps.length)entries.set(shaft,hall);
  return {hall,shaft,entry,steps};
}

// The charcoal cladding wraps all four walls. The original door
// openings, the entrance gable and dormers are still visible.
export function provincialFronts(list:readonly Building[],wing:ReturnType<typeof provincialShaft>,
  fronts:Map<Building,Facade>,low:boolean,exag:number){
  if(!wing || !list.includes(wing.hall) || !list.includes(wing.shaft))return [];
  const {hall:b,shaft}=wing;
  const face:Facade={panels:[],strokes:[],sheets:[],blocks:[],wall:slate,roof};
  const axis=-.87;
  function elevation(side:-1|1,end:boolean){
    const {f,span,panel,gable,box}=houseElevation(b,side,end,low,exag);
    const pane=(x:number,y:number,w:number,h:number,d=.108)=>{
      panel(x,w+.134,y-.068,y+h+.068,windowFrame,d);
      panel(x,w,y,y+h,null,d+.028);
      if(!low){
        if(h>1)panel(x,w,y+.47*h+.079,y+h,'#b0bac2',d+.048);
        panel(x,w,y+.47*h,y+.47*h+.08,windowFrame,d+.059);
        panel(x,w+.124,y-.087,y-.022,sill,d+.081);
      }
    };
    panel(0,2*span,-4.46,1.43,base,.038);
    if(!low){
      for(const y of [1.43,3.29,4.77,6.43,7.93])panel(0,2*span,y,y+.021,seam,.061);
      const n=end?7:37;
      for(let i=1;i<n;i++)panel((i/n-.5)*span*2,.021,-2.8,8.9,seam,.084);
    }
    if(end){
      pane(.08,-.32,.93,.68);
      for(const y of [2.384,5.645,8.9])pane(0,y,1.001,1.26);
    }else{
      // The sill is below the main eave. Bring the glazed faces
      // forward of the overhang and return both cheeks into the slope.
      const bay=(x:number,door=false)=>{
        if(door){
          const height=-(x<0 ? .58 : .45)*exag+.068;
          panel(x,1.53,height,height+2.34,seam,.108);
          panel(x,1.23,height+.05,height+2.22,sill,.139);
          panel(x,1.11,height+.19,height+2.14,null,.161);
          panel(x,1.13,height+.91,height+1.04,aluminium,.184);
          pane(x,2.49,.99,1.24);
        }else{
          pane(x,-.22,1.022,.61);
          pane(x,2.271,1.067,1.31);
        }
        pane(x,5.641,1.067,1.31);
        gable(x,1.93,.424,-3.103,8.664,10.52,11.15,slate,roof);
        pane(x,8.891,1.07,1.33,.48);
      };
      if(side>0){
        for(let i=0;i<9;i++){
          bay(axis-5.94-3.48*i,i===8);
          bay(axis+5.94+3.48*i+(i>=7 ? 1.45 : 0),i===7);
        }
        // The roof returns into the main ridge. Keep the wall shallow
        // so an opening at the door looks through into the building.
        gable(axis,8.98,.816,-6.89,9.58,9.59,13.63,slate,roof);
        box(axis,8.98,-.02,.816,-3.88,9.58,slate);
        for(const s of [-1,1]){
          box(axis+4.33*s,.223,.74,.921,-2.69,9.57,seam);
          pane(axis+2.46*s,2.22,.91,1.41,.866);
          pane(axis+2.46*s,5.66,.91,1.41,.866);
          pane(axis+2.46*s,8.9,.91,1.41,.866);
          for(const y of [5.66,8.9])pane(axis+.45*s,y,.76,1.41,.876);
        }
        panel(axis,2.45,1.21,3.715,seam,.868);
        for(const s of [-1,1]){
          panel(axis+.52*s,.996,1.235,3.593,sill,.895);
          panel(axis+.52*s,.872,1.41,3.51,null,.929);
          if(!low)panel(axis+.52*s,.88,2.179,2.264,aluminium,.945);
        }
      }else{
        for(let i=0;i<10;i++)bay(-35.35+i*3.44);
        for(let i=0;i<9;i++)bay(5.62+i*3.63);
        if(!low)for(const u of [-12.99,8.06,21.6])box(u,.106,.02,.139,-2.14,9.49,windowFrame);
      }
    }
    face.panels.push(...f.panels);
    face.blocks!.push(...f.blocks!);
    for(const [points,colour] of f.sheets!)face.sheets!.push([points,colour===slate?slate:roof]);
  }
  elevation(1,false);elevation(-1,false);
  elevation(1,true);elevation(-1,true);
  if(wing.steps.length)entranceSteps(face,low,exag);
  fronts.set(b,face);
  const side:Facade={panels:[],strokes:[],wall:aluminium,roof:'#969693'};
  if(!low)for(let i=-5;i<=5;i++){
    side.panels.push([false,-1,.26*i,.26*i+.039,-.41,12.15,'#dadad5',.038]);
    for(const s of [-1,1] as const)side.panels.push([true,s,.24*i,.24*i+.039,-.38,12.14,'#dededa',.038]);
  }
  fronts.set(shaft,side);
  return [shaft,...wing.steps];
}
