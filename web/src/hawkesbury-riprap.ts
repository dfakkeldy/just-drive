import type { Building } from './buildings';
import type { PaintShape } from './road-paint-rules';
import type { Solid } from './parked';
import type { Road } from './roads';
import type { Point } from './hawkesbury-survey';
import { frameToMap } from './site-kit';
import { siteChecks } from './hawkesbury-court-roads';
type Colour=NonNullable<PaintShape['tint']>;
type Projection=(s:number,right:number)=>Point;
const grain:Colour=[.194,.147,.094],dark:Colour=[.064,.054,.044];
const stone:Colour[]=[[.306,.245,.193],[.343,.327,.29],[.444,.376,.31],
  [.184,.162,.145],[.315,.266,.239],[.24,.232,.228]];
const shaded=([r,g,b]:Colour,k:number):Colour=>[r*k,g*k,b*k];

function upright(a:Point,b:Point,lo:number,hi:number,tint:Colour,station:number,
    paint:PaintShape[],levelAt?:Point){
  const points=[a,b,b,a],heights=[lo,lo,hi,hi];
  paint.push({street:'Water Street edging',station,baseEnd:324.45,colour:'white',tint,points,heights,levelAt});
}

// The thick timber around the seaward edge rests on short sleepers.
// Follow the same cut at each terrain triangle as the visible top.
export function skirt(points:Point[],edge:Point[],station:number,paint:PaintShape[]){
  const along=(p:Point,a:Point,b:Point)=>
    Math.abs((p[0]-a[0])*(b[1]-a[1])-(p[1]-a[1])*(b[0]-a[0]))<1e-6;
  for(let i=0;i<points.length;i++){
    const a=points[i],b=points[(i+1)%points.length];
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<.002)continue;
    for(const j of [0,2])if(along(a,edge[j],edge[j+1])&&along(b,edge[j],edge[j+1])){
      upright(a,b,.116,.303,j===2?grain:dark,station,paint);
    }
  }
}

export function armour(point:Projection,start:number,end:number,right:(s:number)=>number,
    paint:PaintShape[],low:boolean){
  // A fixed sequence keeps the nearer stones in the same positions on
  // both settings. The second row follows the slope towards the water.
  const stride=.89;
  for(let i=Math.max(1,Math.ceil(start/stride));i*stride<end;i++){
    const s=i*stride,r=right(s);
    if(i%3===0){
      const a=point(s-.126,r),b=point(s+.126,r),c=point(s+.126,r+.24),d=point(s-.126,r+.24);
      for(const [x,y] of [[b,a],[d,c],[c,b],[a,d]])upright(x,y,-.11,.154,dark,s,paint);
    }
    function rock(m:number,d:number,k:number){
      const centre=point(m,d);
      const radius=.483+.183*Math.sin(1.613*k);
      const turn=k*.815,y=.283+.172*Math.cos(k*.408);
      const colour=stone[(k*7)%stone.length];
      const edge:Point[]=[],cap:Point[]=[],h:number[]=[];
      const count=low?4:5;
      for(let j=0;j<count;j++){
        const a=turn+j*2*Math.PI/count,scale=radius*(1+.154*Math.sin(6.13*k+j*2.42));
        const dx=scale*Math.cos(a),dn=scale*Math.sin(a);
        edge.push([centre[0]+dx,centre[1]+dn]);
        cap.push([centre[0]+dx*.503,centre[1]+dn*.503]);
        h.push(y+.095*Math.sin(j*3.04+k));
      }
      for(let j=0;j<count;j++){
        const z=(j+1)%count;
        paint.push({street:'Water Street stone',station:s,baseEnd:324.45,colour:'white',
          tint:shaded(colour,.62+.167*Math.sin(j*1.217+k)),points:[edge[j],edge[z],cap[z],cap[j]],
          heights:[-.193,-.193,h[z],h[j]]});
      }
      paint.push({street:'Water Street stone',station:s,baseEnd:324.45,colour:'white',tint:colour,points:cap,heights:h});
    }
    rock(s,r+.932+.104*Math.sin(i),i);
    if(!low)rock(s-.375,r+1.777+.193*Math.cos(i),i+63);
  }
}

const arrangements=[
  [627561.33,5052407.59,145.4,159.68],[627573.31,5052389.54,145.16,181.32],
  [627599.11,5052352.38,135.52,225.51],[627637.61,5052326.03,124.13,270.94],
  [627655.97,5052312,128.91,294.42],[627532.32,5052451.59,160.26,108.68]
];
export function planters(roads:readonly Road[],buildings:readonly Building[],village:readonly number[],
    paint:PaintShape[],walls:Solid[],low:boolean){
  const available=siteChecks(roads);
  for(const [e,n,az,station] of arrangements){
    const heading=az*Math.PI/180,marker=station===108.68;
    const half=marker ? .11 : .676,halfWidth=marker ? .524 : .348;
    if(!available(buildings,e,n,heading,half,halfWidth))continue;
    const root:Point=[e,n],at=(u:number,v:number)=>frameToMap({e,n,az},u,v);
    walls.push({x:e-village[0],z:village[1]-n,heading,half,halfWidth});
    const body=(u:number,v:number,w:number,d:number,lo:number,hi:number,c:Colour)=>{
      const points=[at(u-w,v+d),at(u+w,v+d),at(u+w,v-d),at(u-w,v-d)];
      paint.push({street:'Water Street edging',colour:'white',points,tint:c,levelAt:root,
        heights:points.map(()=>hi),station,baseEnd:324.45});
      for(let i=0;i<4;i++)upright(points[i],points[(i+1)%4],lo,hi,shaded(c,.854),station,paint,root);
    };
    if(marker){
      body(0,0,.201,.655,-.313,.164,stone[1]);
      body(0,0,half,halfWidth,.143,2.128,[.271,.119,.059]);
      body(-.124,0,.026,.48,.509,1.977,dark);
      upright(at(-.16,-.398),at(-.16,.39),.793,1.415,stone[2],station,paint,root);
      continue;
    }
    body(0,0,half,halfWidth,-.173,.412,[.348,.244,.154]);
    body(0,0,half+.03,halfWidth+.029,.41,.475,dark);
    body(0,0,half-.049,halfWidth-.041,.47,.52,[.074,.152,.038]);
    if(!low)for(let i=0;i<7;i++)body((i-3)*.167,.119*Math.cos(i*2.237),.084,.077,.51,
      .59+.06*Math.sin(i*4.12),i%3===0?[.833,.732,.388]:[.559,.067,.098]);
  }
}
