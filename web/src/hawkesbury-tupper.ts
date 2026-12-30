import type { Road } from './roads';
import type { ObservedRoadSign } from './road-signs';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import { edgesAt, type Profile, type StreetField } from './hawkesbury-road-field';
import type { Point } from './hawkesbury-survey';
import type { PlantedTree } from './trees';
import { frameToMap } from './site-kit';

const street='Henry Paint Street';
const start:Point=[628405.11,5051553.34],last:Point=[627057.91,5051720.14];
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

// Metres from Industrial Park Road. Each row gives the yellow centre
// and the two pavement edges, measured right of the installed road.
// The line lies south of the map axis by the industrial road and
// reaches the other side of that axis as it curves toward Pulp Mill.
const sections:[number,number,number,number][]=[
  [5.6,-.9,-11.28,7.41],[8,-.95,-10.8,6.81],[13,-1.2,-8.67,4.12],[18,-1.53,-7.59,3.64],
  [26,-2.03,-7.2,3.09],[37,-2.43,-7.19,2.79],[49,-2.48,-7.46,2.47],
  [64,-2.43,-7.52,2.39],[76,-2.29,-7.4,2.46],[85,-2.12,-7.2,2.52],
  [99,-1.79,-7.06,2.83],[116,-1.61,-6.95,3.17],[131,-1.08,-6.42,3.54],
  [147,-.24,-5.72,4.21],[159,.53,-4.97,5.22],[170,1.09,-4.2,5.83],
  [179,1.56,-3.81,6.38],[188,2.11,-3.6,6.68],[198,2.49,-4.62,6.92],
  [208,2.52,-6.1,7.21],[222,1.81,-4.12,6.69],[232,.79,-3.56,5.52],
  [252,0,-3,3],
];
const profile:Profile={
  edges:sections.map(([m,,l,r])=>[m,l,r]),curbs:[],wear:[],refit:2,asphaltTone:.066,
};

export function henryPaint(roads:readonly Road[],field:StreetField,paint:PaintShape[],lots:LotPaint[],
    signs:ObservedRoadSign[],moves:[number,Point,Point][],fixed:Map<string,Point>,
    clear:(e:number,n:number)=>void){
  const main=roads.filter(r=>r.name===street && r.pts.length &&
    Math.min(distance(start,r.pts[0]),distance(start,r.pts.at(-1)!))<1);
  const r=main[0];
  if(main.length!==1 || r.bridge || r.kind!==2 || r.halfWidth!==3 || r.taper || r.correction ||
      r.pavement || r.openRange || r.railway || r.tags?.railway || r.washboard || r.startDirection!==undefined ||
      r.throughLanes || r.turnLanes || r.sideJunctions || r.tourRoute!==undefined || r.deckSection ||
      r.railEdges || r.railOffset || r.pts.length!==375 || roads.some(o=>o!==r && o.id===r.id))return;
  const forward=distance(start,r.pts[0])<1;
  const pts=forward?r.pts:[...r.pts].reverse();
  const pins:Point[]=[start,[628358.18,5051563.35],[628287.8,5051578.37],[628248.69,5051586.69],
    [628229.08,5051590.58],[628209.43,5051594.27],[628185.82,5051598.52],last];
  if([0,12,30,40,45,50,56,374].some((i,j)=>!(distance(pts[i],pins[j])<.035)))return;
  const mill=roads.filter(o=>o.name==='Pulp Mill Road' && o.pts.length>1 &&
    Math.min(distance(o.pts[0],[628188.31,5051598.24]),distance(o.pts.at(-1)!,[628188.31,5051598.24]))<1);
  const arm=mill[0];
  if(mill.length!==1 || arm.bridge || arm.kind!==2 || arm.halfWidth!==3 || arm.railway ||
      arm.tags?.railway || arm.taper || arm.openRange || arm.correction || arm.pavement ||
      roads.some(o=>o!==arm && o.id===arm.id) ||
      !arm.pts.some(p=>distance(p,[628187.29,5051594.37])<.04))return;
  const along=[0];
  for(let i=1;i<pts.length;i++)along.push(along[i-1]+distance(pts[i-1],pts[i]));
  const length=along.at(-1)!;
  if(!(Math.abs(length-1494.62)<.04) || along.slice(1,65).some((m,i)=>Math.abs(m-along[i]-4)>.04))return;
  function at(m:number,offset:number):Point{
    let i=1;
    while(along[i]<m)i++;
    const a=pts[i-1],b=pts[i],u=b[0]-a[0],v=b[1]-a[1];
    const s=along[i]-along[i-1],t=(m-along[i-1])/s;
    return [a[0]+u*t+offset*v/s,a[1]+v*t-offset*u/s];
  }
  field.add(pts,along,profile,forward?1:-1);
  // Paved mouths at the hill and at Pulp Mill. The latter flares
  // across a shallow ditch beyond the solid white line.
  lots.unshift({surface:1,ring:[[6,-12.1],[16,-8.27],[26,-7.12],[26,3.09],
    [18,3.65],[10,6.85],[6,10]].map(([m,d])=>at(m,d))},
    {surface:1,ring:[[193,-3.68],[203,-7.35],[213,-11.53],[220,-11.04],
      [225,-6.28],[232,-3.4],[232,.6],[193,.6]].map(([m,d])=>at(m,d))});
  for(let m=10;m<=225;m+=1.5){
    const [l,r]=edgesAt(profile,m);
    for(let x=l;x<r;x+=1.5)clear(...at(m,x));
  }
  function stripe(rows:Point[],width:number,yellow=false){
    for(let j=1;j<rows.length;j++){
      const [a,p]=rows[j-1],[b,q]=rows[j];
      const count=Math.ceil((b-a)/1.9);
      const point=(k:number,d:number)=>at(a+(b-a)*k/count,p+(q-p)*k/count+d*width/2);
      for(let k=0;k<count;k++)paint.push({street,station:a+(b-a)*k/count,baseEnd:252,
        colour:yellow?'yellow':'white',worn:true,
        points:[point(k,1),point(k+1,1),point(k+1,-1),point(k,-1)]});
    }
  }
  for(const side of [-1,1])stripe(sections.filter(([m])=>m>=13&&m<=198)
    .map(([m,c])=>[m,c+side*(m<85?.133:.207)]),.124,true);
  stripe([[7.3,-12.91],[8.8,-10.49],[11.8,-8.24],[16,-7.01],[26,-6.88],
    [37,-6.86],[52,-6.88],[64,-6.89],[78,-6.74],[97,-6.42],[111,-6.18]],.137);
  stripe([[7.8,8.82],[9.16,5.79],[12,4.08],[18,3.13],[26,2.61],[37,2.25],
    [49,1.99],[64,1.95],[78,2.05],[99,2.37],[112,2.69]],.138);
  stripe([[191,-3.24],[197,-3.65],[202,-5.38],[207,-7.62]],.19);
  paint.push({street,station:12.5,baseEnd:252,colour:'white',worn:true,
    points:[at(12.26,-1.41),at(12.72,-1.41),at(12.72,-7.63),at(12.26,-7.63)]});

  fixed.set('628391.42,5051556.27',at(14.7,-10.24));
  fixed.set('628309.27,5051573.79',at(54.6,5.42));
  signs.push({road:street,kind:'street-name',exact:true,at:at(28.06,5.74),bearing:8,side:1,
      text:'Henry Paint St',size:[1.27,.31],bottom:2.12},
    {road:street,kind:'guide',exact:true,at:at(182.87,9.28),bearing:326,side:1,
      text:'Port Hawkesbury\n← Paper',plaque:'← STRAIT SUPPLIES',size:[1.08,.52],bottom:1.83},
    {road:street,kind:'regulatory',exact:true,at:at(96.35,5.07),bearing:282,side:1,
      text:'NO\nENGINE\nBRAKING',size:[.62,.91],bottom:1.75},
    {road:street,kind:'guide',exact:true,at:at(24.83,-15.08),bearing:204,side:-1,
      text:'Point Tupper\nHeavy Industrial Park',colour:'blue',size:[3.18,1.61],bottom:.82},
    {road:'Industrial Park Road',kind:'guide',exact:true,at:[628388.48,5051533.79],bearing:194,side:1,
      text:'↑  Scale House\n↑  NSPI Power Plant\n↑  EVERWIND Terminals\nPoint Tupper Village  →\nGeorgia Pacific Terminal  →\nCabot Gypsum Company  →\nPORT HAWKESBURY PAPER  →\nSTRAIT SUPPLIES  →',size:[3.34,2.49],bottom:1.26});
  // The old pegs on the south shoulder would stand inside the lane.
  for(const [x,y,m,d] of [[628384.248,5051551.45,16.18,-20.1],[628320.679,5051565.015,74.98,-18.07],
    [628257.124,5051578.572,136.44,-14.46],[628198.987,5051589.92,193.66,-10.24]]){
    moves.push([r.id,[x,y],at(m,d)]);
  }
  const track:[number,number,number][]=[[0,.8,3.05]];
  for(const [m,c] of sections){
    const side=m===252?1.44:1.93;
    track.push([m,c+side,side-c]);
  }
  const lanes=forward?track:track.reverse().map(([m,x,z]):[number,number,number]=>[length-m,z,x]);
  const edges:NonNullable<Road['railEdges']>={nameAtEdge:true,reach:11.28,at(m,side){
    const d=forward?m:length-m;
    if(d<5.6 || d>252)return side*r.halfWidth;
    const [l,h]=edgesAt(profile,d);
    return forward?(side===1?h:l):(side===1?-l:-h);
  }};
  return (road:Road):Road=>{
    if(road.id!==r.id || road.name!==street || road.pts!==r.pts || road.throughLanes ||
        road.tourRoute!==undefined || road.turnLanes || road.sideJunctions || road.railEdges)return road;
    const guardrailRuns=[...(road.guardrailRuns??[])];
    const side=forward?1:-1;
    // Retain the open verge between the end of the older rail and
    // the short section starting beside the green direction board.
    for(const [a,b] of [[15.2,50.1],[184.3,222.3]]){
      const start=forward?a:length-b,end=forward?b:length-a;
      if(!guardrailRuns.some(q=>q.side===side&&q.start<=start+.01&&q.end>=end-.01))
        guardrailRuns.push({side,start,end,posts:'timber'});
    }
    return {...road,throughLanes:lanes,guardrailRuns,railEdges:edges};
  };
}

// The road runs along a cut. Low alders reach the wires on the inland
// side. The other side opens to the strait before the birch and spruce.
export function millBanks(grove:PlantedTree[],village:readonly [number,number]){
  const frame={e:start[0],n:start[1],az:282};
  let seed=85736;
  const random=()=>(seed=seed*16807%2147483647)/2147483647;
  const first=grove.length;
  const poles:Point[]=[[16.2,-20.1],[75,-18],[136.4,-14.4],[193.4,-10.7],[215.8,-13.4]];
  const boards:Point[]=[[12.2,-22.6],[24.8,-15.1],[14.7,-10.2],[28,5.8],[54.6,5.48],
    [96.4,5.21],[183.1,9]];
  function put(m:number,d:number,height:number,radius:number,kind:number){
    const [e,n]=frameToMap(frame,m,d);
    const x=e-village[0],z=village[1]-n;
    for(let i=first;i<grove.length;i++){
      const t=grove[i],space=kind===4||t.kind===4?1.26:2.08;
      if((t.x-x)**2+(t.z-z)**2<space**2)return;
    }
    if(poles.some(([u,v])=>Math.hypot(u-m,v-d)<radius+.51))return;
    if(boards.some(([u,v])=>Math.hypot(u-m,v-d)<radius+1.55))return;
    // Keep the sight line from the signal to the blue board.
    if(m<26 && d<0 && d> -17.7)return;
    // The service to the mill crosses the upper bank diagonally.
    if(m>203 && d< -17)return;
    if(m>47 && d< -10) {
      if(kind===4)height=Math.min(height,m<137 ? 4.18 : 3.44);
      if(kind===1 && m<90)height=Math.min(height,m<75 ? 5.7 : 4.57);
    }
    const shades=kind===0?[0x697962,0x738163,0x657861]:kind===4?
      (d< -16 || d>13 ? [0x828b73,0x868e6b,0x8d906b] : [0x9ea481,0xa7a57e,0xabb386]):[0x879361,0x8e9667,0x8b945f];
    grove.push({x,z,radius,height,kind,colour:shades[Math.floor(random()*3)],
      seed:Math.floor(256*random()),yard:true});
  }
  // Measured front edge, in metres along and right of the cutting.
  const bank=(line:Point[],side:number)=>{
    for(let i=1;i<line.length;i++){
      const [a,b]=line[i-1],[c,d]=line[i];
      const count=Math.ceil((c-a)/2.2);
      for(let j=0;j<count;j++){
        const t=(j+.14+.67*random())/count;
        const m=a+(c-a)*t,h=b+(d-b)*t;
        const edge=h+side*random();
        if(side<0){
          put(m,edge,2.44+random()*1.75,1.65+random()*.62,4);
          put(m+.61,h-2.77-random()*1.26,3.72+random()*1.79,1.9+random()*.74,4);
          if(j%2===0){
            const back=m<79 ? 6.48 : m<151 ? 10.24 : 8.77;
            put(m,h-back-random()*1.31,4.84+random()*1.76,2.48+random()*.78,1);
          }
          if(j%2===1){
            const fir=random()<.53;
            put(m,h-(m<79 ? 11.77 : 14.29)-random()*2.31,8.76+random()*4.41,fir?2.53:3.56,fir?0:1);
          }
        }else{
          put(m,edge,2.57+random()*2.14,1.59+random()*.62,4);
          if(j%2===0){
            const pine=m>132 && random()<.81;
            const high=m<60?5.74:m<141?10.55:9.17;
            put(m-.6,h+3.51+random()*2.12,high+random()*2.46,pine?2.56:3.27,
              pine?0:m>112?2:1);
          }
        }
      }
    }
  };
  bank([[28,-13.2],[40,-11.64],[86,-11.22],[124,-10.94],[151,-9.7],
    [181,-8.04],[193,-7.62],[200,-10.82],[211,-16.71]],-1);
  bank([[16.04,9.84],[26,8.43],[39,8.61],[49.37,10.13]],1);
  bank([[107,11.94],[126,10.69],[153,9.93],[170,10.54],[184,13.52],
    [201,11.64],[215,12.6]],1);
  for(const [m,d,h]of [[102,15,8.27],[109,14.38,11.23],[142,16.82,13.43],[149,16.62,12.59],
    [161,15.78,11.53],[171,15.4,10.09],[178,17.3,11.68],[190,17.84,10.87]])
    put(m,d,h,2.43,0);
  // A broken second line of alder on the steep upper cut. Leave a
  // strip under the pole line and a lower margin around the mill turn.
  for(let m=24;m<203;m+=2.37){
    const d=m<104 ? -23.06 : m<143 ? -21.06 : -18.24;
    put(m+random()*.72,d+random()*.83,4.38+random()*2.06,2.45+random()*.55,4);
    if(m>89 && m<192)put(m-.11,d-3.83-random()*1.8,5.32+random()*3.21,2.76,1);
  }
  for(let m=19;m<42;m+=2.38)put(m,-18.91-random(),4.4,1.89,4);
  for(let m=142;m<207;m+=3.84)put(m,17.68+random(),7.82+random()*2.18,2.18,0);
  for(const [m,d,h] of [[33,13,4.1],[45,12,4.3],[110,14,6.8],[121,15,7.1],[157,14,6.91],
    [169,14.25,6.8],[180,15.52,7],[196,17.77,7],[205,16.5,6.89]])
    put(m,d,h,2.57,4);
}
