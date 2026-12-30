import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { frameToMap } from './site-kit';
import { openSite } from './hawkesbury-court-roads';

type Point=[number,number,number];
const cement='#c8c4bb',riser='#afafa9',rail='#a26359';
const left=-14.1,turn=-12.41,lower=-9.38,corner=-3.95;
const edge=-2.27,right=.53,back=7.925,upper=9.4,middle=10.99,end=12.59;
const threshold=1.207;

// Three sloping runs share two flat turning pads. Use the same outside
// corners to keep normal traffic, trailers and the drone off the rails.
export function entranceBounds(hall:Building,roads:readonly Road[],others:readonly Building[]){
  const area=(a:number,b:number,c:number,d:number,ridge:number)=>{
    const [x,y]=frameToMap({e:hall.x,n:hall.y,az:hall.axisDeg},(a+b)/2,(c+d)/2);
    return {x,y,axisDeg:hall.axisDeg,length:b-a,width:d-c,ground:hall.floorGround??hall.ground,eave:ridge,ridge};
  };
  const runs=[area(left,edge,back,middle,2.22),area(lower,edge,middle,end,1.44),
    area(edge,right,back,end,2.22),area(right,3.65,back,11.94,1.11)];
  return runs.every(p=>openSite(roads,others,p.x,p.y,p.axisDeg*Math.PI/180,p.length/2,p.width/2)) ? runs : [];
}

export function entranceSteps(front:Facade,low:boolean,scale:number){
  const base=-1.12*scale, toe=-.34*scale+.06;
  const first=.633, second=.413;
  const box=(a:number,b:number,c:number,d:number,lo:number,hi:number,paint:string)=>{
    front.blocks!.push([a,b,c,d,lo,hi,paint]);
  };
  const sheet=(a:Point,b:Point,c:Point,d:Point,colour:string)=>front.sheets!.push([[a,b,c,d],colour]);
  function slope(a:number,b:number,c:number,d:number,h:number,j:number){
    sheet([a,c,h],[a,d,h],[b,d,j],[b,c,j],cement);
    for(const v of [c,d])sheet([a,v,base],[a,v,h],[b,v,j],[b,v,base],riser);
  }
  slope(turn,edge,back,upper,first,threshold);
  box(left,turn,back,middle,base,first,cement);
  slope(turn,corner,upper,middle,first,second);
  box(corner,edge,upper,end,base,second,cement);
  slope(lower,corner,middle,end,toe,second);
  box(lower-.036,lower,middle,end,base,toe,riser);
  // The breakable sill reaches the door. Start the fixed landing
  // outside the wall cutter, including at the widest supported hall.
  box(edge,right,7.713,back,base,threshold,cement);
  box(edge,right,back,upper,base,threshold,cement);

  // Concrete planter alongside the right stair rail.
  box(right,3.65,back,11.94,base,.385,riser);
  box(right,3.65,back,11.94,.385,.492,cement);
  box(right+.093,3.55,back+.121,11.833,.492,.516,'#57473a');
  for(let i=0;i<4;i++){
    const u=right+.493+.70*i,v=11.31+(i%2)*.06;
    const sides=low ? 6 : 8, h=.858+.045*(i%3);
    const leaf=(j:number,k:number):Point=>{
      const a=2*Math.PI*j/sides+.79*i;
      const r=(k===0 ? .241 : k===1 ? .387 : .152)+.031*Math.sin(3*a);
      return [u+r*Math.cos(a),v+r*Math.sin(a),k===0 ? .504 : h-(k===1 ? .172 : 0)+.039*Math.cos(4*a)];
    };
    for(let j=0;j<sides;j++){
      sheet(leaf(j,0),leaf(j+1,0),leaf(j+1,1),leaf(j,1),'#556a42');
      sheet(leaf(j,1),leaf(j+1,1),leaf(j+1,2),leaf(j,2),j%3 ? '#78864d' : '#6f7a40');
    }
    for(let k=1;k+2<sides;k+=2)sheet(leaf(0,2),leaf(k,2),leaf(k+1,2),leaf(k+2,2),'#829658');
  }

  const step=-.211*scale+.057, count=11;
  const depth=(end-upper)/count, rise=(threshold-step)/count;
  for(let i=0;i<count;i++){
    const v=upper+i*depth,y=threshold-rise*(i+1);
    box(edge,right,v,v+depth,base,y,cement);
    if(!low)box(edge+.012,right-.012,v+depth-.033,v+depth+.007,y-.046,y+.006,riser);
  }

  function handrail(a:number,b:number,c:number,d:number,h:number,j:number){
    const x=c-a,v=d-b,length=Math.hypot(x,v);
    const m=.034*v/length,n=-.034*x/length;
    const posts=Math.ceil(length/(low ? 1.74 : 1.12));
    for(let i=0;i<=posts;i++){
      const f=(i+.026)/(posts+.052),u=a+f*x,w=b+f*v,y=h+(j-h)*f;
      box(u-.028,u+.028,w-.028,w+.028,y-.17,y+.945,rail);
    }
    for(const y of low ? [.94] : [.46,.94]){
      const l=h+y,r=j+y;
      for(const s of [-1,1]){
        const u=s*m,w=s*n;
        sheet([a+u,b+w,l],[c+u,d+w,r],[c+u,d+w,r+.065],[a+u,b+w,l+.065],rail);
      }
      sheet([a-m,b-n,l+.065],[a+m,b+n,l+.065],[c+m,d+n,r+.065],[c-m,d-n,r+.065],rail);
    }
  }
  for(const depth of [back+.074,upper-.06])handrail(turn,depth,edge,depth,first,threshold);
  handrail(left+.051,back+.074,turn,back+.074,first,first);
  handrail(left+.051,back+.074,left+.051,middle-.056,first,first);
  handrail(left+.051,middle-.056,turn,middle-.056,first,first);
  for(const depth of [upper+.049,middle-.056])handrail(turn,depth,corner,depth,first,second);
  for(const depth of [middle+.052,end-.05])handrail(lower,depth,corner,depth,toe,second);
  handrail(corner,end-.05,edge,end-.05,second,second);
  handrail(right-.041,back+.074,right-.041,upper,threshold,threshold);
  for(const u of [edge+.058,(edge+right)/2,right-.041])handrail(u,upper,u,end,threshold,step);
}
