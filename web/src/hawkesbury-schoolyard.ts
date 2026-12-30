import type { Building } from './buildings';
import type { Lamp } from './street-lanterns';
import type { Parked,Solid } from './parked';
import type { Road } from './roads';
import type { LotPaint } from './paved';
import type { PaintShape } from './road-paint-rules';
import type { Point } from './hawkesbury-survey';
import { frameToMap } from './site-kit';
import { schoolEntry } from './hawkesbury-crosshall';
import { drape } from './hawkesbury-quayside';
import { clearStall } from './hawkesbury-trades';
import { openSite } from './hawkesbury-court-roads';
import { estateDetails } from './hawkesbury-verges';

type Spot=(u:number,v:number)=>Point;
const walk=[.62,.596,.53] as const;
const white=[.805,.798,.741] as const;

// The service lane faces the utility doors. The parking bays turn
// to follow the offices and the walk bends to the entrance.
export function schoolYard(roads:readonly Road[],buildings:readonly Building[],drive:number,
    village:readonly [number,number],origin:readonly number[],low:boolean,paint:PaintShape[],lots:LotPaint[],
    bays:Parked[][],solids:Solid[],lamps:Lamp[],clear:(e:number,n:number)=>void){
  const entry=schoolEntry(buildings);
  if(!entry)return;
  const {frame,all}=entry;
  const at:Spot=(u,v)=>frameToMap(frame,u,v);
  const lot={e:628295.52,n:5052973.19,az:118.5};
  const slot:Spot=(u,v)=>frameToMap(lot,u,v);
  const others=buildings.filter(b=>!all.includes(b));
  const adjacent=roads.filter(r=>r.id!==drive);
  if(!openSite(adjacent,others,...at(-34.47,-64.88),frame.az*Math.PI/180,15.25,14.77) ||
    !openSite(adjacent,others,...slot(11.94,9.58),lot.az*Math.PI/180,17.12,10.16))return;

  const coat=(point:Spot,ring:Point[],surface:0|1|2=1)=>{
    lots.push({surface,ring:ring.map(([u,v])=>point(u,v))});
  };
  coat(at,[[-49.11,-51.28],[-48.53,-64.83],[-42.43,-75.27],[-34.28,-75.12],[-33.4,-51.38]],2);
  coat(at,[[-42.97,-51.42],[-43.16,-66.36],[-43.02,-75.05],[-34.45,-74.72],[-34.12,-51.41]]);
  coat(at,[[-46.59,-80.46],[-41.8,-75.14],[-36.66,-74.88],[-28.36,-76.21],
    [-22.84,-81.22],[-12.98,-89.37],[-13.68,-93.65],[-32.63,-82.67],[-42.33,-81.02]]);
  coat(slot,[[-6.7,4.72],[.02,5.84],[.06,-.11],[24.76,-.17],[25.31,5.58],
    [27.97,6.8],[28.41,12.11],[19.61,12.72],[16.04,14.15],[15.48,19.62],
    [-.38,19.62],[-.63,13.83],[-2.14,12.45],[-9.34,12.66]]);
  // Clear the grass islands where the older yard polygon crosses
  // the teardrop curbs. Leave the gap in between open to cars.
  coat(slot,[[-2.61,-.33],[.04,-.23],[.34,4.88],[-.42,5.9],[-1.7,5.83],[-2.54,5.16]],0);
  coat(slot,[[-3.75,20.05],[-3.08,14.26],[-2,12.8],[-.73,13.09],[.18,14.98],[-.08,20]],0);
  for(let u=-47;u<=-19;u++)for(let v=-79;v<=-52;v++)clear(...at(u,v));
  for(let u=-4;u<=28;u++)for(let v=0;v<=20;v++)clear(...slot(u,v));

  const surf=(street:string,ring:Point[],tint:PaintShape['tint'],lift:number)=>{
    const [x,y]=ring[0];
    const area=ring.reduce((n,[e,f],i)=>{
      const [p,q]=ring[(i+1)%ring.length];
      return n+(e-x)*(q-y)-(f-y)*(p-x);
    },0);
    if(area<0)ring.reverse();
    for(const points of drape(ring,origin))paint.push({street,station:64,baseEnd:204.13,
      points,colour:'white',tint,lift});
  };
  // Join at the same bevel across the walk, even on the bank.
  const points:[Point,Point][]=[
    [[-25.31,-54.86],[-20.21,-54.86]],
    [[-25.31,-58.47],[-20.21,-59.51]],
    [[-33.44,-76.51],[-28.97,-78.51]],
  ];
  for(let k=1;k<points.length;k++){
    const [a,b]=points[k-1],[c,d]=points[k];
    surf('School walk',[at(...a),at(...b),at(...d),at(...c)],walk,.055);
    if(!low){
      const edge=(m:Point,n:Point,j:number):Point=>at(m[0]+(n[0]-m[0])*j,m[1]+(n[1]-m[1])*j);
      const count=k===1 ? 2 : 8;
      for(let i=1;i<count;i++){
        const t=i/count,z=t+.018/count;
        surf('School panels',[edge(a,c,t),edge(b,d,t),edge(b,d,z),edge(a,c,z)],[.345,.325,.27],.065);
      }
    }
  }
  function stripe(u:number,v:number,x:number,y:number,w=.113){
    const t=w/Math.hypot(x-u,y-v)*.5,a=(y-v)*t,b=(u-x)*t;
    surf(w>.2 ? 'School curbs' : 'School bays',[slot(u-a,v-b),slot(u+a,v+b),slot(x+a,y+b),slot(x-a,y-b)],white,.033);
  }
  const line=(p:Point[])=>{
    for(let i=0;i<p.length-1;i++)stripe(...p[i],...p[i+1],.216);
  };
  line([[-2.39,-.46],[-2.31,4.82],[-2.08,5.47],[-1.41,5.89],[-.67,5.98],
    [-.16,5.72],[.25,5.16],[.21,.2],[24.62,.24],[24.99,5.04],[25.62,5.74],[27.35,6.38]]);
  line([[-3.42,19.2],[-2.96,14.21],[-2.51,13.32],[-1.76,12.96],[-.9,13.12],
    [-.28,13.72],[.13,14.59],[.19,18.78],[15.12,18.78],[15.39,16.17],[16.07,14.69],
    [17.33,13.58],[18.66,12.89],[20.6,12.57],[27.98,12.06]]);

  // The white bands run down the kerb returns. The three wide
  // spaces on the opposite row have a shared hatched aisle.
  for(let i=1;i<=8;i++)stripe(.55+2.96*i,.55,.55+2.96*i,5.95);
  for(const x of [3.48,6.26,9.04,11.81,14.68])stripe(x,13.18,x,18.63,.153);
  for(let i=0;i<5;i++)stripe(9.12,13.32+i*.84,11.73,15.12+i*.84,.133);
  const cars:Parked[]=[];
  function park(point:Spot,u:number,v:number,degrees:number,colour:number,type:0|1){
    const [e,n]=point(u,v),heading=degrees*Math.PI/180;
    if(!clearStall(buildings,e,n,heading) || !openSite(roads,[],e,n,heading,2.77,1.15))return;
    cars.push({x:e-village[0],z:village[1]-n,heading,colour,type});
  }
  park(slot,4.81,15.96,28.5,0xe6e3db,0);
  park(slot,2.03,3.25,208.5,0x595959,1);
  park(slot,5.01,3.25,208.5,0x838387,0);
  park(slot,7.94,3.25,28.5,0xdad7d0,0);
  park(at,-37.6,-54.79,357.74,0xc0c7ce,1);
  if(cars.length)bays.push(cars);
  estateDetails('School service drive',at,village,paint,solids,low,lamps);
}
