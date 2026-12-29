import { accessLanes } from './hawkesbury-access-lines';
import type { Building, Facade } from './buildings';
import type { Road } from './roads';
import { openSite } from './hawkesbury-court-roads';
import { frameToMap } from './site-kit';

const frame={e:626746.5,n:5054157.1,az:148};
type Style='terrace'|'galvanized'|'bay'|'high'|'brick'|'back'|'low'|'upper';
type Block=[style:Style, left:number,right:number,back:number,front:number,
    floor:number,eave:number,ridge:number,roof:Building['roof']];
const blocks:Block[]=[
  // The broad slab sits high on the northeast side and retains the bank
  // above the lower drive. Each wing uses its own floor on this slope.
  ['terrace', -45.36,4.81,-5.31,11.56,16.54,.36,.36,'flat'],
  ['galvanized', -40.37,-9.64,11.56,17.26,14.17,2.04,2.88,'shed'],
  ['bay', -9.64,4.81,11.56,16.64,16.41,3.25,4.14,'shed'],
  ['high', 4.81,16.97,4.65,11.73,16.64,5.88,6.25,'flat'],
  ['brick', 16.97,38.71,-2.26,6.91,16.68,5.17,5.42,'flat'],
  ['back', 16.97,31.47,6.91,11.73,16.68,4.62,4.92,'flat'],
  ['low', 4.81,31.47,11.73,16.19,16.68,3.12,3.87,'shed'],
  ['upper', -69.1,-57.72,-68.47,-55.21,21.04,3.76,5.76,'gable'],
];

function oldEnvelope(b:Building){
  return !b.site && !b.shape && b.buildingId===undefined && b.kind==='barn' && b.roof==='gable' &&
    Math.hypot(b.x-frame.e,b.y-frame.n)<.04 && Math.abs(b.length-92.61)<.04 &&
    Math.abs(b.width-23.57)<.04 && Math.abs(b.axisDeg-frame.az)<.04 &&
    Math.abs(b.ground-16.31)<.16 && b.eave===3 && b.ridge===5;
}

export function isTerrace(b:Building) {
  if(b.shape!=='block' || b.id!==b.buildingId || b.site?.id!==b.id || !oldEnvelope(b.site))return false;
  const [,a,c,d,f,floor]=blocks[0];
  const [e,n]=frameToMap(frame,(a+c)/2,(d+f)/2);
  return b.axisDeg===frame.az && b.ground===floor && Math.hypot(b.x-e,b.y-n)<.01 &&
    Math.abs(b.length-(c-a))<.01 && Math.abs(b.width-(f-d))<.01;
}

// Split only the old, unmodified rectangle. Keep the original address and
// collision group. The small upper building is across the access drive.
export function serviceTerrace(list:readonly Building[],roads:readonly Road[],survey:readonly Building[],id:number){
  const originals=survey.filter(oldEnvelope),drawn=list.filter(oldEnvelope);
  if(originals.length!==1 || drawn.length!==1 || originals[0].id!==drawn[0].id ||
      !Number.isSafeInteger(id+blocks.length))return;
  const [old]=drawn;
  const neighbours=[...list,...survey].filter(b=>b!==old && b!==originals[0]);
  if(neighbours.some(b=>b.id===old.id || b.buildingId===old.id))return;
  if(!accessLanes(roads,neighbours))return;
  const parts=new Map<Building,Style>();
  for(const [name,a,b,c,d,ground,eave,ridge,roof] of blocks){
    const [x,y]=frameToMap(frame,(a+b)/2,(c+d)/2);
    const length=b-a,width=d-c;
    if(!openSite(roads,neighbours,x,y,frame.az*Math.PI/180,length/2,width/2))return;
    const footprint=([[a,c],[b,c],[b,d],[a,d]] as const).map(([u,v])=>frameToMap(frame,u,v));
    const first=name==='terrace',upper=name==='upper';
    const block:Building={id:first ? old.id : ++id,x,y,
      axisDeg:upper ? 238 : roof==='shed' ? 328 : frame.az,length:upper ? width : length,width:upper ? length : width,
      eave,ridge,roof,ground,footprint,shape:'block',kind:'large',confidence:1,
      ...(upper ? {} : {buildingId:old.id}),...(first ? {site:old} : {})};
    parts.set(block,name);
  }
  const [x,y]=frameToMap(frame,-45.42,3.125);
  const railing={x,y,axisDeg:frame.az,length:.14,width:16.87,ground:16.54,eave:1.53,ridge:1.53};
  return {old,parts,railing};
}

const dark='#35414e', sash='#dfdfd7', concrete='#c5c2b7';
export function terraceFront(b:Building,style:Style,low:boolean){
  const slab=style==='terrace', grey=style==='galvanized' || style==='bay', upper=style==='upper';
  const f:Facade={wall:slab ? concrete : grey ? '#abb9c9' : upper ? '#a59b86' : '#9e634b',
    roof:slab ? '#aeaea4' : grey ? '#818b98' : '#747677',profile:b.roof,panels:[],strokes:[]};
  const panel=(end:boolean,side:1|-1,x:number,y:number,w:number,h:number,ink:string|null,d=.038)=>
    f.panels.push([end,side,x-w/2,x+w/2,y,y+h,ink,d]);

  if(slab) {
    for(const side of [-1,1] as const){
      panel(false,side,0,.12,b.length,.17,'#c3c0b4');
    }
    panel(true,-1,0,.12,b.width,.17,'#c3c0b4');
    // The open rail at the exposed edge of the concrete terrace.
    const aluminum='#81888a';
    for(const y of [.74,1.47])panel(true,-1,0,y,b.width,.056,aluminum,.057);
    for(let u=-8.34;u<8.39;u+=2.78)panel(true,-1,u,.33,.064,1.17,aluminum,.068);
    if(!low)for(let u=-6.62;u<8;u+=3.5)panel(true,-1,u,-4,.053,4.25,'#827e74',.049);
  } else if(grey) {
    if(!low && style==='galvanized')for(let u=-14;u<15;u+=3.25)panel(false,-1,u,-1.42,.031,b.eave+1.39,'#677483');
    if(style==='galvanized'){
      // Round vent and cruciform bars in the end of the blue sheet metal.
      const count=low?5:8;
      for(let i=0;i<count;i++){
        const p=(a:number)=>[.68*Math.cos(a),1.13+.68*Math.sin(a)] as [number,number];
        const a=2*Math.PI*i/count,c=2*Math.PI*(i+1)/count;
        f.strokes.push([true,1,[p(a),p((a+c)/2),p(c),[0,1.13]],dark,.071]);
      }
      panel(true,1,0,.43,.061,1.4,sash,.09);
      panel(true,1,0,1.1,1.4,.061,sash,.093);
      for(const u of [-12,-7,-2,3,8,13])panel(false,-1,u,.23,1.07,.95,null,.057);
    }
  } else if(upper) {
    // Gable end at the top of the climb.
    f.profile='gable';
    for(const u of [-3.86,3.86]){
      panel(true,1,u,.98,1.46,1.57,sash);
      panel(true,1,u,1.07,1.27,1.39,null,.071);
    }
    panel(true,1,0,.03,2.61,2.67,sash);
    panel(true,1,0,.05,2.39,2.56,dark,.067);
    panel(true,1,0,.97,2.1,1.43,null,.091);
    panel(true,1,0,.03,.088,2.53,sash,.109);
  } else if(style==='brick') {
    // The upper court sees the long wall and a short return.
    panel(false,-1,0,b.eave-.33,b.length,.29,'#a9adb0');
    for(const x of [-7,1,5,9])panel(false,-1,x,1.42,1.23,1.17,null,.064);
    panel(false,-1,-3,0,2.45,3,'#abb2b9');
  } else if(style==='high') {
    panel(true,-1,0,.02,2.54,2.59,dark);
    panel(true,-1,0,.16,2.34,2.39,'#abb2b9',.067);
  }
  return f;
}
