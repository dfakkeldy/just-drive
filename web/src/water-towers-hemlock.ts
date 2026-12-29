import type { Building } from './buildings';
import type { WaterTowerSpec } from './water-towers-data';
import { lettering } from './hawkesbury-letters';

// The low-confidence house footprint at the end of the service track
// covers part of a standpipe. The surface model puts the roof at 88 m
// above datum. The street views give the shell edges and access ladder.
export const hemlock:WaterTowerSpec={
  id:'ph-hemlock',areas:['pointtupper'],kind:'standpipe',e:629486.01,n:5052831.08,g:54.79,
  diameter:14.6,shellHeight:31.52,roofHeight:1.75,color:0xb47661,roofColor:0xe4dfd4,
  trimColor:0xece7dc,ladderDeg:101,source:'NRCan HRDEM 1 m and OSM footprint',
};

export function hemlockSite(buildings:readonly Building[]) {
  const matches=buildings.filter(b=>!b.site && !b.shape && b.buildingId===undefined &&
    b.source==='osm' && b.kind==='house' && b.roof==='gable' && b.confidence===.25 &&
    Math.hypot(b.x-629491.04,b.y-5052831.8)<.07 && Math.abs(b.ground-54.77)<.08 &&
    Math.abs(b.length-12.83)<.04 && Math.abs(b.width-12.77)<.04 &&
    Math.abs(b.axisDeg-3)<.04 && b.eave===3 && b.ridge===5);
  if(matches.length!==1)return;
  const [old]=matches;
  if(buildings.some(b=>b!==old && (b.id===old.id || b.buildingId===old.id ||
      Math.hypot(b.x-hemlock.e,b.y-hemlock.n)<hemlock.diameter/2+3+Math.hypot(b.length,b.width)/2)))return;
  return old;
}

// Draw the two lines and the access ladder on the actual faces of the
// cylinder. Each letter is made from narrow painted quadrilaterals.
export function standpipeDetail(segments:number,low:boolean,
    quad:(a:number[],b:number[],c:number[],d:number[],colour:number)=>void) {
  const r=hemlock.diameter/2,step=2*Math.PI/segments;
  function wrap(facing:number,y:number,lift:number,x:number,h:number) {
    const a=(facing-90)*Math.PI/180-x/r;
    const mid=(Math.floor(a/step)+.5)*step;
    const reach=r*Math.cos(step/2)/Math.cos(a-mid)+lift;
    return [reach*Math.cos(a),y+h,reach*Math.sin(a)];
  }
  for(const [title,width,y] of [['PORT',5.98,22.79],['HAWKESBURY',14.62,20.84]] as const) {
    lettering(title,width,1.42,.236,points=>{
      // A stroke chord can cross an edge between two shell panels.
      // The wider facets on LOW need more room at the middle of the chord.
      const [a,b,c,d]=points.map(([x,h])=>wrap(111,y,low?.14:.096,x,h));
      quad(a,b,c,d,0x492f2d);
    });
  }
  const strip=(x:number,y:number,w:number,h:number,lift:number,colour:number)=>{
    const at=(u:number,v:number)=>wrap(hemlock.ladderDeg!,y,lift,x+u,v);
    quad(at(-w/2,0),at(w/2,0),at(w/2,h),at(-w/2,h),colour);
  };
  for(const side of [-1,1])strip(side*.31,1.56,.092,30.65,.28,0x6c4939);
  if(!low)for(let h=1.72;h<31.8;h+=.367)strip(0,h,.62,.055,.25,0x745344);
  strip(0,31.36,1.38,.18,.39,0x513e37);
  strip(0,32.18,1.38,.093,.39,0x92877a);
}
