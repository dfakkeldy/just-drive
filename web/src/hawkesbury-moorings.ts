import { workboats } from './hawkesbury-workboats';
import * as THREE from 'three';
import { Mesher, type RGB } from './yard-kit';
import type { WharfSource } from './wharf-source';
import type { Building } from './buildings';
import type { Road } from './roads';
import type { Site } from './terrain';
import { insideWharf } from './wharf-plan';
import { boundaryDistance } from './cemetery-rules';

type Point=[number,number];
type Corner=[number,number,number];
type Rect=[number,number,number,number];
const sand:RGB=[.454,.403,.317],timber:RGB=[.242,.163,.103],rubber:RGB=[.026,.031,.032];
const grey:RGB=[.24,.265,.25],ochre:RGB=[.786,.463,.034],tar:RGB=[.088,.086,.073];
const distance=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

// The end of MacSween runs out onto the solid breakwater. The heights
// beneath the rest of the wharf are readings from the water below.
// Use the surveyed outline and the level of the intact landing.
export function harbourDeck(sources:readonly WharfSource[],village:readonly number[],
    sea:number,exag:number,low:boolean,roads:readonly Road[],buildings:readonly Building[]){
  const arm=sources.filter(s=>s.area==='pointtupper' && s.id==='row-m54w-hjqu~3s76');
  const floats=sources.filter(s=>s.area==='pointtupper' && s.id==='row-bbyd.cpc3.p3fg');
  if(arm.length!==1 || floats.length!==1)return;
  const quay=arm[0].outline,dock=floats[0].outline;
  if(quay.length!==14 || dock.length!==84 || quay[2][0]!==627346.26 || quay[2][1]!==5052461.77 ||
     dock[0][0]!==627488.72 || dock[0][1]!==5052464.63)return;
  // These measured heights and floating fingers fit the rounded
  // outlines in this edition. Leave a new survey to the ordinary kit.
  function intact(ring:WharfSource['outline'],area:number,perimeter:number){
    const [a,b]=ring[0];
    let twice=0,len=0;
    for(let i=1;i<ring.length;i++){
      const [x,y]=ring[i-1],[u,v]=ring[i];
      twice+=(x-a)*(v-b)-(u-a)*(y-b);len+=Math.hypot(x-u,y-v);
    }
    return a===ring.at(-1)![0] && b===ring.at(-1)![1] &&
      Math.abs(Math.abs(twice)/2-area)<.0001 && Math.abs(len-perimeter)<.0001;
  }
  if(!intact(quay,2109.3552,378.327944) || !intact(dock,1073.0623,697.509272))return;
  const approach:Point=[627470.61,5052536.94];
  if(roads.filter(r=>r.name==='MacSween Street' && !r.bridge && !r.washboard && r.kind===2 && r.halfWidth===3 &&
    r.pts.length>1 && (distance(approach,r.pts[0])<.025 || distance(approach,r.pts.at(-1)!)<.025)).length!==1)return;
  const land:Point[]=[...quay.slice(0,4).map(([e,n]):Point=>[e,n]),[627462.31,5052538.01],
    ...quay.slice(9).map(([e,n]):Point=>[e,n])];
  const landing:Point=[627495.04,5052464.88],outer:Point=[627435.69,5052420.41],
    turn:Point=[627454.54,5052394.8],end:Point=[627496.6,5052425.84];
  const walk:Point[]=[landing,outer,turn,end];
  const wet:Rect=[627451,5052397,627489,5052452];
  const near=(e:number,n:number,margin:number)=>{
    if(e<627340-margin || e>627510+margin || n<5052375-margin || n>5052547+margin)return false;
    if(e>=wet[0]-margin && e<=wet[2]+margin && n>=wet[1]-margin && n<=wet[3]+margin)return true;
    return insideWharf(land,e,n) || boundaryDistance([e,n],land)<margin ||
      boundaryDistance([e,n],walk)<margin+10.61;
  };
  // Do not put a new road or a replacement building under the wharf.
  for(const b of buildings)if(near(b.x,b.y,Math.hypot(b.length,b.width)/2+.55))return;
  for(const r of roads)for(let i=1;i<r.pts.length;i++){
    const [x,y]=r.pts[i-1],[u,v]=r.pts[i],pad=r.halfWidth+.86;
    if(Math.min(x,u)>627510+pad || Math.max(x,u)<627340-pad ||
      Math.min(y,v)>5052547+pad || Math.max(y,v)<5052375-pad)continue;
    const steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)));
    for(let j=0;j<=steps;j++)if(near(x+(u-x)*j/steps,y+(v-y)*j/steps,pad))return;
  }

  const [east,north]=village,deck=sea+(1.499-sea)*exag,seaWalk=sea+1.079;
  const mesh=new Mesher(),local=([e,n]:Point,h:number):Corner=>[e-east,h,north-n];
  const tops=land.slice(0,-1).map(p=>local(p,deck));
  const triangles=THREE.ShapeUtils.triangulateShape(tops.map(([x,,z])=>new THREE.Vector2(x,z)),[]);
  for(const [a,b,c] of triangles)mesh.tri(...tops[a],...tops[c],...tops[b],sand);
  for(let i=1;i<land.length;i++){
    const p=land[i-1],q=land[i];
    mesh.quad([local(p,deck),local(q,deck),local(q,sea-.52),local(p,sea-.52)],grey);
    const len=distance(p,q),yaw=Math.atan2(q[1]-p[1],q[0]-p[0]);
    const run=mesh.at(p[0]-east,deck,north-p[1],yaw);
    if(i!==5){
      run.box(len/2,.04,.16,len,.19,.224,timber,false);
      const count=Math.floor(len/8);
      for(let j=0;j<count;j++){
        const u=(j+.5)*len/count;
        run.box(u,.168,.51,.21,.36,.206,tar);
        run.box(u,.362,.51,.42,.071,.22,ochre);
        if(!low)run.box(u,-.644,-.078,.338,1.284,.277,rubber,false);
      }
    }
    mesh.at(0,0,0);
  }

  // The two surveyed piers are already in the desktop infrastructure.
  // Cap their sloping timbers, continue the gangway to the paved lot
  // and give each finger its own landing. Leave the slips open.
  const decks:{p:Point;u:number;v:number;span:number;half:number;h:number;slope:number}[]=[];
  const strip=(p:Point,q:Point,width:number,start:number,finish:number,lip:boolean)=>{
    const span=distance(p,q),u=(q[0]-p[0])/span,v=(q[1]-p[1])/span,half=width/2,slope=(finish-start)/span;
    const point=(s:number,t:number):Point=>[p[0]+u*s+v*t,p[1]+v*s-u*t];
    decks.push({p,u,v,span,half,h:start,slope});
    const h=Math.hypot(span,finish-start),yaw=Math.atan2(v,u);
    mesh.at(p[0]-east,start,north-p[1],yaw,0,Math.atan(slope));
    mesh.box(h/2,-.139,0,h,.278,width,timber,false);
    if(lip)for(const side of [-1,1])mesh.box(h/2,.025,side*(half-.072),h,.079,.123,sand);
    // Each plank joint is one upward face at the surface.
    if(!low)for(let i=1;i<span-.5;i+=1.2){
      const w=half-.13;
      mesh.quad([[i,.012,w],[i+.032,.012,w],[i+.032,.012,-w],[i,.012,-w]],tar);
    }
    const count=Math.max(1,Math.round(span/4.8));
    for(let j=0;j<count;j++){
      // Keep each float below the downhill corner of the plank.
      const s=(j+.5)*span/count,[e,n]=point(s,0),length=span/count-.29;
      const upper=start+s*slope-.127-Math.abs(slope)*length/2;
      mesh.at(e-east,sea,north-n,yaw).box(0,(upper-sea-.28)/2,0,length,upper-sea+.28,width-.137,rubber,false);
    }
    return point;
  };
  const top=sea+1.341;
  const len=distance(landing,outer),a=(outer[0]-landing[0])/len,b=(outer[1]-landing[1])/len;
  const first=(s:number,t:number):Point=>[landing[0]+a*s+b*t,landing[1]+b*s-a*t];
  const hinge=first(10.32,0);
  strip(landing,hinge,2.24,sea+(1.022-sea)*exag+.039,top,true);
  strip(hinge,outer,2.24,top,top,true);
  strip(outer,turn,2.41,top+.021,seaWalk+.019,true);
  strip(turn,[627460.4,5052386.58],2.17,seaWalk-.022,seaWalk-.022,true);
  const south=strip(turn,end,2.222,seaWalk,seaWalk,true);
  for(const u of [10.6,19.32,28.16,37,45.84,54.68,63.52]){
    strip(first(u,-1.088),first(u,-8.52),1.375,top-.041,seaWalk-.027,false);
  }
  for(const u of [9.76,18.6,27.44,36.28,45.12]){
    strip(south(u,-6.04),south(u,-1.073),1.255,seaWalk-.026,seaWalk-.026,false);
    strip(south(u,1.073),south(u,9.58),1.255,seaWalk-.026,seaWalk-.026,false);
  }

  const box:Rect=[627338-east,north-5052547,627510-east,north-5052375];
  // Low returns from moored boats and floats make a grass bank
  // beneath the north slips. Both views show open water in this gap.
  const west=wet[0]-east,eastEdge=wet[2]-east,southEdge=north-wet[1],northEdge=north-wet[3];
  // The tile under a slip can be classified as water. Wheel probes
  // and placement probes must agree on the same dry deck.
  const floorAt=(x:number,z:number)=>{
    const e=east+x,n=north-z;
    if(n>5052429 && e<627473 && insideWharf(land,e,n))return deck;
    if(e<627429 || n>5052469)return null;
    let floor:number|null=null;
    for(const {p,u,v,span,half,h,slope} of decks){
      const a=e-p[0],b=n-p[1],s=a*u+b*v;
      if(s>=0 && s<=span && Math.abs(a*v-b*u)<=half)
        floor=Math.max(floor??-Infinity,h+s*slope);
    }
    return floor;
  };
  const site:Site={box,roadField:false,
    sitingBoxes:[[627345-east,north-5052539,627468-east,north-5052429],
      [627428-east,north-5052467,627505-east,north-5052380]],
    affectsTile:(x,z,size)=>x+size>=west && x<=eastEdge && z+size>=northEdge && z<=southEdge,
    height:(x,z,h)=>x>=west && x<=eastEdge && z>=northEdge && z<=southEdge && h<.69 ? Math.min(h,sea-.36) : h,
    surface:()=>null,
    groundHeight:floorAt,deckHeight:floorAt,deckDriving:{kind:9,halfWidth:1},
  };
  const roofs=workboats(mesh,village,sea,low,roads,buildings);
  const geometry=mesh.geometry();
  geometry.computeBoundingBox();
  return {geometry,site,roofs};
}
