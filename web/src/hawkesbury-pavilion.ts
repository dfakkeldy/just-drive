import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { lettering } from './hawkesbury-letters';
import { openSite } from './hawkesbury-court-roads';

// The survey envelope includes the deep eave over the shuttered
// counter. An open strip beside that long wall faces the diamond.
function sameFootprint(b:Building){
  const frame={e:b.x,n:b.y,az:b.axisDeg};
  return b.footprint.length===4 && [[1,-1],[-1,-1],[-1,1],[1,1]].every(([u,v])=>{
    const [e,n]=frameToMap(frame,b.length*u/2,b.width*v/2);
    return b.footprint.some(([x,y])=>Math.hypot(x-e,y-n)<.05);
  });
}
function roof(b:Building){
  return !b.site && b.buildingId===undefined && !b.shape && b.kind==='shed' && b.roof==='gable' &&
    Math.hypot(b.x-628201.75,b.y-5053257.25)<.06 && Math.abs(b.axisDeg-98)<.03 &&
    Math.abs(b.length-14.74)<.04 && Math.abs(b.width-11.04)<.04 &&
    Math.abs(b.eave-2.77)<.04 && Math.abs(b.ridge-4.4)<.04 && Math.abs(b.ground-15.22)<.05 &&
    (b.floorGround===undefined || Math.abs(b.floorGround-15.44)<.05) && sameFootprint(b);
}

export function fieldWalls(list:readonly Building[],survey:readonly Building[],roads:readonly Road[]){
  const rows=list.filter(roof),old=survey.filter(roof);
  if(rows.length!==1 || old.length!==1 || rows[0].id!==old[0].id ||
      !roads.some(r=>r.name==='Pine Ridge Drive'))return;
  const b=rows[0];
  if(list.some(q=>q!==b && (q.id===b.id || q.buildingId===b.id)) ||
      survey.some(q=>q!==old[0] && (q.id===b.id || q.buildingId===b.id)))return;
  const others=list.filter(x=>x!==b).concat(survey.filter(x=>x!==old[0]));
  const lines=roads.slice();
  for(const r of roads)if(r.tourRoute)lines.push({...r,...r.tourRoute});
  if(!openSite(lines,others,b.x,b.y,b.axisDeg*Math.PI/180,b.length/2,b.width/2))return;
  const [x,y]=frameToMap({e:b.x,n:b.y,az:b.axisDeg},.07,.51);
  const length=12.9,width=7.44;
  const footprint=[[1,-1],[-1,-1],[-1,1],[1,1]].map(([u,v])=>
    frameToMap({e:x,n:y,az:b.axisDeg},u*length/2,v*width/2));
  const walls:Building={...b,x,y,length,width,footprint,site:b};
  return {source:b,walls};
}

export function fieldFront(b:Building,low:boolean){
  const white='#fffcf2',trim='#f8f5df',roof='#8d9087';
  const f:Facade={wall:'#eddfb7',roof,profile:'flat',panels:[],strokes:[]};
  const [l,w]=[b.length/2,b.width/2],edge=b.eave-.12;
  // Both ends, the underside above the counter and the standing
  // seams stay inside the existing roof and its aerial clearance.
  const shell:NonNullable<Facade['lowerRoof']>={eave:edge-.028,ridge:edge,sheets:[]};
  f.lowerRoof=shell;
  const cap=b.ridge-.024,mid=-.85,span=5.04,end=l+.48;
  for(const sign of [-1,1]){
    const x=sign*end,v=mid+span*sign;
    shell.sheets!.push(
      [[[x,mid-span,edge],[x,mid+span,edge],[x,mid+.002,cap],[x,mid-.002,cap]],white],
      [[[-end,mid,cap],[end,mid,cap],[end,v,edge],[-end,v,edge]],roof],
      [[[-end,v,edge-.13],[end,v,edge-.13],[end,v,edge],[-end,v,edge]],trim],
      [[[-end,v,edge-.13],[end,v,edge-.13],[end,sign*(w-.05),edge-.13],[-end,sign*(w-.05),edge-.13]],trim]);
    for(const side of [-1,1]){
      const a=side*(end+.023);
      shell.sheets!.push([[[a,mid,cap],[a,v,edge],[a,v,edge-.114],[a,mid,cap-.114]],trim]);
    }
    if(!low)for(let i=0;i<21;i++){
      const u=-end+.24+i*.666;
      shell.sheets!.push([[[u,mid,cap+.018],[u+.026,mid,cap+.018],
        [u+.026,v,edge+.018],[u,v,edge+.018]],'#a3aba9']);
    }
  }
  // Frame coordinates along the west end increase towards the right.
  const panel=(front:boolean,x:number,width:number,y:number,top:number,ink:string,lift=.05)=>{
    f.panels.push([front,-1,x-width/2,x+width/2,y,top,ink,lift]);
  };
  const door=(front:boolean,x:number,colour:string)=>{
    panel(front,x,1.087,-.042,2.14,white);
    panel(front,x,.954,-.018,2.075,colour,.073);
    if(!low)panel(front,x+.38,.041,.89,1.01,'#444953',.087);
  };
  const blue=-2.78;
  door(true,blue,'#4c94e4');
  door(true,2.69,'#b6b59f');
  door(false,-2.54,'#b6b59f');
  panel(false,3.29,1.99,.93,2.14,white);
  panel(false,3.29,.026,.93,2.14,'#bfc1b6',.062);
  panel(true,blue,.644,1.025,1.93,white,.092);
  panel(true,blue,.571,1.066,1.887,'#308267',.112);
  panel(true,blue,.06,1.57,1.787,white,.13);
  for(const s of [-1,1]){
    f.strokes.push([true,-1,[[blue,1.816],[blue+s*.15,1.668],[blue+s*.116,1.635],[blue,1.739]],white,.132]);
  }
  if(!low){
    lettering('TRAILS',.466,.094,.016,p=>
      f.strokes.push([true,-1,p.map(([u,v])=>[blue+u,1.127+v]),white,.131]));
    for(let i=1;i<12;i++){
      const y=i*.211;
      panel(true,0,b.width,y,y+.013,'#ded3ad',.016);
      panel(false,0,b.length,y,y+.013,'#d3c89f',.016);
    }
  }
  return f;
}
