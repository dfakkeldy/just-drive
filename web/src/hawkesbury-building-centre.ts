import type { Building } from './buildings';
import { frameToMap } from './site-kit';

// The front wall runs southeast from the corner by the trees. In this
// frame x increases towards the trees and z points across the parking lot.
export const centreFrame = { e:629021.1, n:5051979.25, az:294.34 };
const length=113.38, width=60.43;
export const entry = { along:51.47, depth:4.32, width:14.04, eave:5.62, ridge:9.09 };

function rearBlock(b:Building) {
  return b.shape==='block' && b.kind==='large' && !b.site && b.buildingId===undefined &&
    b.roof==='flat' && Math.abs(b.axisDeg-114.34)<.06 && Math.abs(b.eave-5.74)<.06 &&
    Math.abs(b.ridge-5.99)<.06 && Math.hypot(b.x-629043.23,b.y-5051936.08)<.14 &&
    Math.abs(b.width-width)<.06 && Math.abs(b.length-75.91)<.06;
}

/** Retain the original property and give the entrance its own gabled
 * block. The walls, drone, damage, snow and tree clearances then use
 * exactly the same two pieces as the building mesh. */
export function fitBuildingCentre(list:Building[]): Building[] {
  const found=list.filter(rearBlock);
  if(found.length!==1)return list;
  const old=found[0];
  if (!Number.isFinite(old.floorGround??old.ground))return list;
  const piece=(at:number,out:number,l:number,w:number,az:number)=>{
    const [x,y]=frameToMap(centreFrame,-at,out);
    const footprint=[[1,-1],[-1,-1],[-1,1],[1,1]].map(([i,j])=>
      frameToMap({e:x,n:y,az},i*l/2,j*w/2));
    return {...old,x,y,axisDeg:az,length:l,width:w,footprint,buildingId:old.id};
  };
  const main={...piece(length/2,-width/2,length,width,114.34),site:old};
  const porch={...piece(entry.along,entry.depth/2,entry.depth,entry.width,24.34),
    roof:'gable' as const,eave:entry.eave,ridge:entry.ridge};
  // A later bake may contain the infill already. Use the real survey in
  // that case, even if a new wing has a different property number.
  let next=0;
  for(const b of list) {
    next=Math.max(next,b.id,b.buildingId??0);
    if (b===old)continue;
    if (b.buildingId===old.id || b.id===old.id ||
        Math.hypot(b.x-main.x,b.y-main.y)<Math.hypot(length,width)/2+Math.hypot(b.length,b.width)/2+1)return list;
  }
  if(!Number.isSafeInteger(next+1))return list;
  porch.id=next+1;
  return list.map(b=>b===old?main:b).concat(porch);
}

export function centreBlocks(list:readonly Building[]) {
  const blocks=list.filter(b=>b.site && rearBlock(b.site) && b.shape==='block' && b.buildingId===b.id &&
    b.length===length && b.width===width && b.axisDeg===114.34 && b.roof==='flat' &&
    b.eave===b.site.eave && b.ridge===b.site.ridge);
  if(blocks.length!==1)return;
  const main=blocks[0];
  const wings=list.filter(b=>b!==main && (b.id===main.id || b.buildingId===main.id));
  if(wings.length!==1)return;
  const porch=wings[0];
  if(porch.id===main.id || porch.shape!=='block' || porch.roof!=='gable' || porch.length!==entry.depth ||
     porch.width!==entry.width || porch.axisDeg!==24.34 || porch.eave!==entry.eave || porch.ridge!==entry.ridge ||
     (porch.floorGround??porch.ground)!==(main.floorGround??main.ground))return;
  const [mx,my]=frameToMap(centreFrame,-length/2,-width/2);
  const [px,py]=frameToMap(centreFrame,-entry.along,entry.depth/2);
  if(Math.hypot(main.x-mx,main.y-my,porch.x-px,porch.y-py)<.05)return {main,porch};
}
