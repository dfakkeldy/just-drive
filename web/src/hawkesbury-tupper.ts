import type { Road } from './roads';
import type { ObservedRoadSign } from './road-signs';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import { edgesAt, type Profile, type StreetField } from './hawkesbury-road-field';
import type { Point } from './hawkesbury-survey';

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
  edges:sections.map(([m,,l,r])=>[m,l,r]),curbs:[],wear:[],refit:2,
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
