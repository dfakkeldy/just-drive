import type { Building } from './buildings';
import type { Road } from './roads';
import type { Solid } from './parked';
import type { PaintShape } from './road-paint-rules';
import { waterStreet } from './hawkesbury-quayside';
import type { Point, Street } from './hawkesbury-survey';
import { frameToMap } from './site-kit';
import { openSite } from './hawkesbury-court-roads';

type Colour=NonNullable<PaintShape['tint']>;
type Corner=[u:number,v:number,y:number];
const rust:Colour=[.314,.095,.042],dark:Colour=[.041,.043,.042],tan:Colour=[.458,.39,.29];
const chairs:Colour[]=[[.034,.187,.473],[.042,.066,.087],[.354,.563,.712]];
const pads=[
  {e:627597.76,n:5052348.26,az:135.42,station:227.4},
  {e:627693.97,n:5052251.85,az:133.84,station:41.46},
];

// The projection of the little viewing platforms over the rocks is
// level, including the timber seats. Anchor them at the path side.
export function lookouts(roads:readonly Road[],buildings:readonly Building[],village:readonly number[],
    paint:PaintShape[],walls:Solid[],low:boolean){
  const placed=new Set<Street>();
  for(const [i,pad] of pads.entries()){
    const {e,n,az,station}=pad,heading=az*Math.PI/180;
    const at=(u:number,v:number)=>frameToMap(pad,u,v);
    const [cx,cy]=at(0,1.3);
    if(!openSite(roads,buildings,cx,cy,heading,3.61,1.63))continue;
    placed.add(waterStreet[i]);
    const levelAt:Point=[e,n];
    const solid=(u:number,v:number,half:number,halfWidth:number)=>{
      const [x,y]=at(u,v);
      walls.push({x:x-village[0],z:village[1]-y,heading,half,halfWidth});
    };
    function face(corners:Corner[],tint:Colour){
      const points=corners.map(([u,v])=>at(u,v)),heights=corners.map(p=>p[2]);
      const [x,y]=points[0];
      const area=points.slice(1).reduce((a,[e,n],i)=>
        a+(points[i][0]-x)*(n-y)-(points[i][1]-y)*(e-x),0);
      const add=(flip:boolean)=>paint.push({street:'Water Street outlooks',station,baseEnd:324.45,
        colour:'white',tint,levelAt,points:flip?[...points].reverse():points,
        heights:flip?[...heights].reverse():heights});
      add(area<0);
    }
    const box=(x:number,w:number,z:number,d:number,lo:number,hi:number,c:Colour)=>{
      const a=x-w/2,b=x+w/2,f=z-d/2,g=z+d/2;
      face([[a,g,hi],[b,g,hi],[b,f,hi],[a,f,hi]],c);
      const shade:Colour=[c[0]*.78,c[1]*.79,c[2]*.84];
      for(const v of [f,g])face([[a,v,lo],[b,v,lo],[b,v,hi],[a,v,hi]],shade);
      for(const u of [a,b])face([[u,f,lo],[u,g,lo],[u,g,hi],[u,f,hi]],shade);
    };
    const deck=.114;
    // The loop curves away beneath the northwest corner.
    const toe=station===41.46 ? .182 : 0;
    box(0,5.42,1.31-toe/2,2.81+toe,-2.22,deck,[.436,.452,.448]);
    box(0,5.49,2.67,.187,deck,.395,tan);
    for(const x of [-2.643,2.643])box(x,.158,1.285,2.534,deck,.362,tan);
    for(const [i,c] of chairs.entries()){
      const x=(i-1)*1.563;
      solid(x,1.405,.437,.601);
      const seat=.571;
      box(x,.679,1.51,.628,seat-.068,seat,c);
      for(const sign of [-1,1]){
        const side=x+sign*.337;
        box(side,.091,1.731,.093,deck,.747,c);
        box(side,.098,1.23,.109,deck,.758,c);
        box(side,.173,1.424,.824,.733,.799,c);
      }
      // Five boards follow the backward rake and crown of the chair.
      const slats=low?3:5,pitch=.657/slats;
      for(let j=0;j<slats;j++){
        const u=x+(j-slats/2+.5)*pitch,top=1.322-1.14*(u-x)*(u-x);
        const l=u-pitch*.46,r=u+pitch*.46;
        const front:Corner[]=[[l,1.31,.545],[r,1.31,.545],[r,1.034,top],[l,1.034,top]];
        face(front,c);
      }
      box(x,.715,1.142,.064,.937,1.016,c);
    }
    // A narrow weathering-steel information panel at the southeast end.
    const end=3.161;
    box(end,.994,1.353,1.464,-2.01,.152,tan);
    box(end,.174,1.34,1.113,.145,2.857,rust);
    solid(end,1.34,.087,.557);
    for(const u of [end-.096,end+.096]){
      face([[u,.864,1.06],[u,1.815,1.06],[u,1.815,2.64],[u,.864,2.64]],dark);
      const v=u+(u>end ? .013 : -.013);
      for(const [j,c] of [[1.195,[.49,.46,.374]],[1.858,[.072,.171,.205]]] as const){
        face([[v,.932,j],[v,1.761,j],[v,1.761,j+.572],[v,.932,j+.572]],c);
      }
    }
  }
  return placed;
}
