import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { bourinot } from './hawkesbury-bourinot';
import { matchedStreet } from './hawkesbury-match';
import { openSite } from './hawkesbury-court-roads';
import { houseElevation } from './hawkesbury-gables';
import { wayeCourt } from './hawkesbury-waye';
import { frameToMap } from './site-kit';

type Style = 'cream' | 'green' | 'brown' | 'shed';
type Site = [look:Style,e:number,n:number,az:number,length:number,width:number,
  floor:number,eave:number,ridge:number];

const row:Site[]=[
  ['cream',628916.32,5052433.14,39,12.12,9.37,35.37,5.38,7.58],
  ['green',628927.15,5052421.71,130,15.05,11.19,34.81,2.72,4.43],
  ['brown',628941.31,5052409.24,133,15.12,11.02,34.47,2.71,4.41],
];
const barn:Site=['shed',628799.72,5052585.22,70.93,4.25,2.67,38.56,1.81,2.91];
const fits=(b:Building,e:number,n:number,az:number,l:number,w:number,kind:Building['kind']='house')=>
  !b.shape && b.kind===kind && b.buildingId===undefined && Math.hypot(b.x-e,b.y-n)<.035 &&
  Math.abs(b.axisDeg-az)<.035 && Math.abs(b.length-l)<.025 && Math.abs(b.width-w)<.025;

// These roofs complete the drawn scene and the collision map, after
// choosing customers. Give way to an updated footprint or a new road.
export function unlistedHomes(list:readonly Building[],roads:readonly Road[],survey:readonly Building[]){
  const homes=new Map<Building,Style|'grey'>();
  const walls=[...list,...survey];
  let id=walls.reduce((n,b)=>Math.max(n,b.id,b.buildingId??0),0);
  if(!Number.isSafeInteger(id+row.length+1))return homes;
  function add([look,e,n,az,length,width,ground,eave,ridge]:Site,other:Building[]){
    const reach=look==='shed' ? .34 : look==='cream' ? 3.18 : 2.84;
    const deep=look==='cream'||look==='shed';
    const [cx,cy]=frameToMap({e,n,az},deep ? reach/2 : 0,deep ? 0 : -reach/2);
    if(!openSite(roads,other,cx,cy,az*Math.PI/180,(length+(deep?reach:0))/2,
        (width+(deep?0:reach))/2))return;
    const footprint=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>
      frameToMap({e,n,az},u*length/2,v*width/2));
    const b:Building={id:++id,x:e,y:n,axisDeg:az,length,width,ground,eave,ridge,footprint,
      roof:'gable',kind:look==='shed'?'shed':'house',confidence:1};
    homes.set(b,look);
  }
  const lane=matchedStreet(bourinot[0],roads)?.pieces[0];
  const anchors=list.filter(b=>fits(b,628963.54,5052391.35,133,20.36,12.21) && b.site?.id===b.id);
  if(lane && lane.kind===2 && lane.halfWidth===3 && !lane.washboard &&
      roads.filter(r=>r.id===lane.id).length===1 &&
      anchors.length===1){
    for(const place of row)add(place,walls);
    const [grey]=anchors;
    const raw=survey.filter(b=>b.id===grey.id);
    if(raw.length===1 && fits(raw[0],628964.25,5052392.25,135,22.21,11.61,'barn') &&
       grey.roof==='shed' && Math.abs(grey.eave-2.71)<.03 && Math.abs(grey.ridge-4.46)<.03 &&
       Math.abs((grey.floorGround??grey.ground)-33.65)<.03 &&
       openPorches(grey,roads,walls.filter(b=>b!==grey && b!==raw[0])))homes.set(grey,'grey');
  }

  // The old combined survey outline on Waye ran through the shed.
  // Only omit that outline when its replacement is actually drawn.
  const old=survey.filter(b=>fits(b,628790.48,5052578.27,72,20.02,10.92));
  const drawn=list.filter(b=>fits(b,628788.73,5052576.98,70.93,18.87,8.76));
  if(old.length===1 && drawn.length===1 && old[0].id===drawn[0].id && wayeCourt(roads,[barn[1],barn[2]]) &&
      drawn[0].site?.id===old[0].id && fits(drawn[0].site,628790.48,5052578.27,72,20.02,10.92)){
    add(barn,walls.filter(b=>b!==old[0] && b!==drawn[0]));
  }
  return homes;
}

// The neighbouring shed is close enough that its bounding circle
// overlaps a porch. Project both wall axes to test the actual outline.
function openPorches(b:Building,roads:readonly Road[],other:readonly Building[]){
  const az=b.axisDeg*Math.PI/180,s=Math.sin(az),c=Math.cos(az);
  return [-6.75,6.75].every(offset=>{
    const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},offset,-b.width/2-1.55);
    if(!openSite(roads,[],x,y,az,3.46,1.58))return false;
    return other.every(w=>{
      const dx=w.x-x,dy=w.y-y,a=w.axisDeg*Math.PI/180-az;
      const t=Math.abs(Math.sin(a)),r=Math.abs(Math.cos(a));
      return Math.abs(dx*s+dy*c)>3.76+(w.length*r+w.width*t)/2 ||
        Math.abs(dx*c-dy*s)>1.88+(w.length*t+w.width*r)/2;
    });
  });
}

// Keep drone floors at the projecting roofs too. These bounds never
// enter the building, customer or vehicle lists.
export function porchRoofs(homes:ReadonlyMap<Building,Style|'grey'>) {
  const extra:Pick<Building,'x'|'y'|'axisDeg'|'length'|'width'|'ground'|'ridge'|'eave'>[]=[];
  for(const [b,kind] of homes) {
    if(kind==='shed')continue;
    const emit=(u:number,v:number,length:number,width:number,ridge:number)=>{
      const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},u,v);
      extra.push({x,y,axisDeg:b.axisDeg,length,width,ground:b.floorGround??b.ground,eave:ridge,ridge});
    };
    if(kind==='cream'){
      emit(b.length/2+.62,1.89,1.24,4.14,6.42);
      emit(b.length/2+.73,-2.01,1.46,4.05,2.77);
    } else {
      const grey=kind==='grey';
      for(const sign of [-1,1])emit(sign*(grey?6.75:4.61),-b.width/2-1.04,
        grey?6.89:6.13,2.08,grey?3.84:3.78);
    }
  }
  return extra;
}

const white='#f4f1e6', dark='#403f41';
function tall(b:Building, low:boolean, exag:number){
  const {f,foot,at,box,glass,gable,entry,roofEdge}=houseElevation(b,1,true,low,exag);
  f.wall='#e2ddcc';
  f.roof='#4d4e51';
  gable(-1.89,3.82,1.08,-.68,foot,5.18,6.34,'#dbd7c6');
  for(const y of [.78,3.42])glass(-1.89,2.07,y,1.43,3,1.128);
  for(const x of [-3.69,-.09])box(x,.125,1.069,1.132,0,5.21,white);
  entry(1.97,.25,white);
  box(1.97,1.89,-.05,1.422,foot,.258,'#a19b91');
  const drop=.258+.022*exag,steps=Math.ceil(drop/.168);
  for(let j=1;j<steps;j++)box(1.97,1.89,1.422+(j-1)*.262,1.422+j*.262,
    foot,.258-drop*j/steps,'#a19b91');
  // A short concrete walk turns across the yard from the last
  // riser onto the driveway under the bay. The bank slopes west.
  const toe=1.422+(steps-1)*.262;
  const path=[[-2.46,-.194],[-.49,-.138],[1.025,-.058],[2.4,.015]];
  for(let i=1;i<path.length;i++){
    const [l,lowEnd]=path[i-1],[r,highEnd]=path[i];
    const a=lowEnd*exag+.021,c=highEnd*exag+.021;
    const d=i===3?toe:1.97;
    f.sheets!.push([[at(l,d,a),at(r,d,c),at(r,3.076,c),at(l,3.076,a)],'#b8b3a5'],
      [[at(l,3.076,c-.39*exag),at(r,3.076,c-.39*exag),at(r,3.076,c),at(l,3.076,a)],'#a49e93']);
  }
  glass(2.19,1.32,3.39,1.41,2);
  roofEdge(2.01,4.05,2.57,1.46);
  for(const x of [.22,3.88])box(x,.142,1.19,1.34,foot,2.5,white);
  for(const dir of [-1,1] as const){
    for(const u of [-3.69,.1,3.27])for(const y of [.82,3.53]){
      f.panels.push([false,dir,u-.68,u+.68,y,y+1.36,white,.052],
        [false,dir,u-.56,u+.56,y+.09,y+1.27,null,.076]);
    }
    if(!low)for(const y of [1,3.71])
      f.panels.push([true,-1,dir*1.94-.52,dir*1.94+.52,y,y+1.15,null,.05]);
  }
  // Small oval opening above the projecting bay.
  const count=low?12:24;
  const edge=(i:number,r:number)=>at(.14+.374*r*Math.cos(i*2*Math.PI/count),.047,
    6.593+.489*r*Math.sin(i*2*Math.PI/count));
  for(let i=0;i<count;i++){
    f.sheets!.push([[edge(i,1),edge(i+1,1),edge(i+1,.714),edge(i,.714)],white],
      [[edge(i,.714),edge(i+1,.714),edge(i+1,.006),edge(i,.006)],'#596068']);
  }
  return f;
}

// Each pair has two recessed entries, two open front gables and a
// shared ridge. The long grey building has a wider space between porches.
function pair(b:Building, look:'green'|'brown'|'grey', low:boolean, exag:number) {
  const {f,span,depth,at,box,glass,panel,foot}=houseElevation(b,-1,false,low,exag);
  const siding=look==='green'?'#687060':look==='brown'?'#87715e':'#bfc3c1';
  const colour=look==='green'?'#484742':look==='brown'?'#3c3733':'#99978a';
  f.profile='gable';
  f.wall=siding;
  f.roof=colour;
  const wide=look==='grey', offset=wide ? 6.75 : 4.61;
  const high=wide?3.84:3.78, y=2.49, w=wide?3.26:2.88;
  const start=-depth*(high+.19-b.eave)/(b.ridge-b.eave);
  const reach=2.08;
  for(const dir of [-1,1] as const){
    const x=dir*offset;
    const front=(a:number,h:number,d=reach)=>at(x+a,d,h);
    for(const s of [-1,1]){
      const edge=s*(w+.184),h=y-.184*(high-y)/w;
      f.sheets!.push([[front(0,high,start),front(edge,h,start),front(edge,h),front(0,high)],colour],
        [[front(0,high),front(edge,h),front(edge,h-.143),front(0,high-.143)],white],
        [[front(edge,h,start),front(edge,h),front(edge,h-.143),front(edge,h-.143,start)],white]);
      box(x+s*(w-.114),.156,1.706,1.874,foot,y,white);
    }
    f.sheets!.push([[front(-w,y,1.94),front(w,y,1.94),
      front(.002,high,1.94),front(-.002,high,1.94)],siding]);
    box(x,2*w,1.843,1.98,y-.183,y,white);
    box(x,2*w-.014,-.02,1.892,y-.099,y,white);
    box(x,.149,1.86,1.967,y-.093,high-.036,white);
    box(x,w*2,-.035,1.889,foot,.102,'#aea697');
    // Solid knee wall beside the steps, opposite the entrance.
    const rail=x+dir*1.295;
    box(rail,2.82,1.72,1.848,.097,.92,siding);
    box(rail,2.85,1.694,1.883,.907,.997,white);
    const door=x-dir*1.414;
    panel(door,1.24,.097,2.268,white,.074);
    panel(door,1,.114,2.146,look==='green'?dark:white,.093);
    panel(door,.59,1.037,1.939,null,.123);
    const grade=wide ? (dir<0 ? .267 : .144) : look==='brown' ? .183 : .089;
    const drop=.102+exag*grade, n=Math.ceil(drop/.174);
    for(let j=1;j<n;j++)box(door,1.34,1.889+(j-1)*.234,1.889+j*.234,foot,.102-drop*j/n,'#a09d91');
    glass(x+dir*1.02,wide?2.52:2.18,.828,1.246,3);
    glass(dir*(wide?2.126:.915),wide?1.96:1.185,.886,1.272,2);
    panel(dir*(span-.086),.16,.01,b.eave,white,.043);
    f.panels.push([true,dir,-.57,.57,1.49,2.094,white,.032],
      [true,dir,-.47,.47,1.568,2.01,null,.063]);
    if(!low)for(const u of [1.64,offset])f.panels.push([false,1,dir*u-.68,dir*u+.68,.889,2.08,null,.045]);
  }
  return f;
}
function toolShed(b:Building,low:boolean,exag:number){
  const {f,panel,box,span,foot}=houseElevation(b,1,true,low,exag);
  f.wall='#94483b'; f.roof='#48464b'; f.profile='gambrel';
  panel(0,1.628,.017,1.773,'#e7dbc1',.049);
  panel(0,1.484,.027,1.691,'#90483b',.067);
  for(const x of [-span+.05,0,span-.05])panel(x,.09,.021,1.81,'#e4d7bd',.089);
  for(const dir of [-1,1] as const){
    box(dir*(span-.051),.1,-b.length,.025,1.69,1.8,'#d6c9b0');
    if(!low)for(let i=1;i<14;i++){
      const u=(i/14-.5)*b.length;
      f.panels.push([false,dir,u-.023,u+.023,.06,1.67,'#773f36',.035]);
    }
  }
  box(0,1.89,-.02,.32,foot,.056,'#8f8775');
  return f;
}

export function bayFronts(list:readonly Building[],homes:ReadonlyMap<Building,Style|'grey'>,
    fronts:Map<Building,Facade>,low:boolean,exag:number) {
  for(const b of list){
    if(fronts.has(b))continue;
    const kind=homes.get(b);
    if(kind==='cream')fronts.set(b,tall(b,low,exag));
    else if(kind==='shed')fronts.set(b,toolShed(b,low,exag));
    else if(kind)fronts.set(b,pair(b,kind,low,exag));

  }
}
