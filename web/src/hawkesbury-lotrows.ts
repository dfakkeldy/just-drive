import type { Building } from './buildings';
import type { LotPaint } from './paved';
import { frameToMap } from './site-kit';
import { lettering } from './hawkesbury-letters';
import { plazaBlock } from './hawkesbury-arcade';
import type { Cell, LotLayout, P2 } from './port-hawkesbury-site';

type Space=(w0:number,w1:number,u0:number,u1:number)=>boolean;

// Start at the long wall. w goes out towards Reeves and x runs
// from the market to the pharmacy. The lot's second coordinate is -x.
export function plazaParking(ok:Space,arches:readonly P2[],width:number,depth:number) {
  const cells:Cell[]=[],lines:LotLayout['lines']=[],hatch:LotLayout['hatch']=[];
  const bases:P2[]=[[44.84,37.7],[44.84,-10.9],[45.16,-60.71],
    [81.5,37.7],[81.5,-10.9],[81.5,-60.71],[117.7,32.3],[117.29,-10.9]];
  const poles=bases.filter(([w,u])=>ok(w-.79,w+.79,u-.79,u+.79));
  const blocked=new Set<Cell>();
  const edge=new Set<string>();
  const line=(w0:number,u0:number,w1:number,u1:number)=>{
    const k=[w0,u0,w1,u1].map(a=>Math.round(a*100)).join('/');
    if(!edge.has(k)){edge.add(k);lines.push([w0,u0,w1,u1]);}
  };
  function row(band:number,back:number,start:number,count:number,access:number[]=[]) {
    const other=back+(band%2 ? depth : -depth);
    const w0=Math.min(other,back),w1=Math.max(other,back);
    for(let j=0;j<count;j++){
      const x=start+j*width,u0=-x-width/2,u1=-x+width/2;
      if(!ok(w0,w1,u0,u1))continue;
      const shelter=arches.some(([w,u])=>Math.abs(w-back)<.1 && Math.abs(u+x)<.1);
      const paired=shelter && ok(back-depth,back,u0,u1) && ok(back,back+depth,u0,u1);
      line(w0,u0,w1,u0);line(w0,u1,w1,u1);
      if(!paired)line(back,u0,back,u1);
      if(paired && band%2)continue;
      const c:Cell={band,j,w0,w1:paired ? back+depth : w1,u0,u1,
        kind:paired ? 'arched' : access.includes(j) ? 'accessible' : 'stall'};
      cells.push(c);
      // Keep the two half-bays at each light clear of long pickups.
      if(poles.some(([w,u])=>w>w0-.8 && w<w1+.8 && u>u0-.67 && u<u1+.67))blocked.add(c);
    }
  }
  row(1,26.46,-40.4,31,[0,30]);
  for(const [band,w] of [[2,44.84],[4,63.26],[6,81.5],[8,99.58]]){
    const access=band===4 || band===8 ? [0] : [];
    row(band,w,-40.4,30,access);row(band+1,w,-40.4,30,access);
  }
  row(10,117.7,-32.3,10);row(11,117.7,-32.3,10);
  // A second set of short rows ends at the pharmacy crossing.
  row(13,31.97,60.71,11,[0,6]);
  row(14,49.9,60.71,12);row(15,49.9,60.71,12);
  row(17,81.7,60.71,8);
  // The narrow yellow loops are paint on the asphalt.
  for(const [x,back] of [[41.17,44.84],[41.17,63.26],[41.17,81.5],[41.17,99.58],
    [58.7,49.9],[58.7,81.5]]){
    const a=back-depth+.3,b=back+depth-.3;
    if(!ok(a,b,-x-.56,-x+.56))continue;
    for(const sign of [-1,1]){
      const u=-x+.5*sign;
      line(a+.5,u,b-.5,u);
      for(const end of [a+.5,b-.5]){
        const dir=end<back ? -1 : 1;
        line(end,u,end+dir*.363,u-.137*sign);
        line(end+dir*.363,u-.137*sign,end+dir*.5,-x);
      }
    }
  }
  // Loading stripes on the short east row. Keep both the long aisle
  // and the lane along the filling station free of parked cars.
  if(ok(79.47,81.5,-80.97,-62.31)){
    for(let i=0;i<8;i++){
      const u=-62.31-2.34*i;
      hatch.push([79.47,u,81.5,u-2.26]);
    }
    line(79.47,-80.97,79.47,-62.31);
  }
  for(let w=31.3;w<98.49;w+=2.4){
    if(ok(w,w+2.4,-50.43,-49.75))line(w,-50.09,w+2.4,-50.09);
  }
  return {cells,poles,lines,hatch,blocked};
}

// Paint the measured aisle in the same frame as the arcade.
export function plazaApproach(walls:readonly Building[],lots:LotPaint[]){
  const b=plazaBlock(walls);
  if(!b)return;
  const frame={e:b.x,n:b.y,az:b.axisDeg};
  const map=(x:number,z:number)=>frameToMap(frame,x,z);
  // The 2 m paving mask ends short of the walk and the pharmacy return.
  lots.push({surface:1,ring:[map(-64.5,13.25),map(99.88,13.25),map(99.88,24.6),map(-64.5,24.6)]});
}

// Like the bay lines, these marks belong to loaded asphalt. Keep
// whole words together if even one of the underlying tiles is missing.
export function plazaMarkings(walls:readonly Building[],paved:(point:P2)=>boolean,low:boolean,
  draw:(points:P2[],yellow:boolean)=>void){
  const b=plazaBlock(walls);
  if(!b)return;
  const frame={e:b.x,n:b.y,az:b.axisDeg};
  const map=(x:number,z:number)=>frameToMap(frame,x,z);
  // Each tile has 2 m cells. A diagonal crossing stripe can span a
  // missing cell without a corner in it. Test the whole bounding box.
  const supported=(points:P2[])=>{
    const east=points.map(p=>Math.floor(p[0]/2)),north=points.map(p=>Math.floor(p[1]/2));
    for(let e=Math.min(...east);e<=Math.max(...east);e++){
      for(let n=Math.min(...north);n<=Math.max(...north);n++)if(!paved([2*e+1,2*n+1]))return false;
    }
    return points.every(paved);
  };
  const put=(...marks:P2[][])=>{
    if(marks.every(supported))for(const points of marks)draw(points,false);
  };
  if(!low){
    for(const [x,fire] of [[-43.5,0],[-29.9,1],[-15,0],[-3.55,1],[13.32,0],[24.64,1],[40.12,0],[51.42,1]]){
      const strokes:P2[][]=[];
      lettering(fire ? 'FIRE LANE' : 'NO PARKING',fire ? 3.25 : 3.84,.589,.073,ps=>{
        strokes.push(ps.map(([u,v])=>map(x+u,16.95-v)));
      });
      if(strokes.every(supported))for(const p of strokes)draw(p,true);
    }
  }
  const arrow=(x:number,z:number,lateral:number,forward:number)=>{
    const p=(u:number,v:number)=>map(x+u*forward+v*lateral,z-u*lateral+v*forward);
    put([p(-.096,-1.13),p(.096,-1.13),p(.096,.49),p(-.096,.49)],
      [p(-.381,.46),p(.381,.46),p(.023,1.24),p(-.023,1.24)]);
  };
  for(const z of [31.6,44.86,63.34,81.68]){
    arrow(47.02,z,0,1);
    arrow(52.67,z+2.32,0,-1);
  }
  for(const x of [64.87,75.72,86.51,96.91]){
    arrow(x,67.97,-1,0);
    arrow(x,73.4,1,0);
  }
  for(const [x,z] of [[-47.41,35.9],[-47.66,53.21],[-47.57,71.49],[-47.56,90.28],[50.86,25.83]]){
    const arms=[-1,1].map(sign=>{
      const p=(u:number,v:number)=>map(x+(v-u)*.7071,z+sign*(v+u)*.7071);
      return [p(-.065,-1),p(.065,-1),p(.065,1),p(-.065,1)];
    });
    put(...arms);
  }
  for(let i=0;i<10;i++){
    const z=21.47+i*.95;
    put([map(74.16,z-.77),map(77.3,z+.57),map(77.3,z+.768),map(74.16,z-.572)]);
  }
}
