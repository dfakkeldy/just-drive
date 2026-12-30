import type { Road } from './roads';
import type { Building } from './buildings';
import type { PlantedTree } from './trees';
import type { LotPaint } from './paved';
import type { StreetField } from './hawkesbury-road-field';
import type { Point } from './hawkesbury-survey';
import { boundaryDistance, inside, nearestPoint } from './cemetery-rules';

// Some narrow grass strips are smaller than the clearance around
// the two-metre parking mask. Use the actual drive and house walls
// to check these measured trunks, like the planted garden hedges.
export function gardenTrees(places:readonly PlantedTree[],village:readonly [number,number],
    field:StreetField,roads:readonly Road[],lots:readonly LotPaint[],buildings:readonly Building[]) {
  if(!places.length)return [];
  // Measure each outline once. Only the nearest roads and lots
  // need a distance check for each of the town's planted trees.
  function bounds(points:readonly Point[]){
    let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
    for(const [x,y] of points){
      west=Math.min(west,x);east=Math.max(east,x);
      south=Math.min(south,y);north=Math.max(north,y);
    }
    return {west,east,south,north};
  }
  const lines=roads.map(r=>({pts:r.pts,limit:r.halfWidth+.72,box:bounds(r.pts)}));
  // Some turns use a separate path for the tour vehicle.
  for(const r of roads)if(r.tourRoute && r.tourRoute.pts!==r.pts){
    const {pts}=r.tourRoute;
    lines.push({pts,limit:r.halfWidth+.72,box:bounds(pts)});
  }
  const paving=lots.filter(l=>l.surface && l.ring.length).map(({ring})=>({ring,box:bounds(ring)}));
  return places.filter(tree=>{
    const east=tree.x+village[0],north=village[1]-tree.z;
    const p:Point=[east,north];
    const street=field.surface(tree.x,tree.z);
    if(street && street.dist<street.half+.84)return false;
    for(const {pts,limit,box} of lines){
      if(box.east+limit<east || box.west-limit>east || box.north+limit<north || box.south-limit>north)continue;
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i];
        if(Math.max(a[0],b[0])+limit<east || Math.min(a[0],b[0])-limit>east ||
            Math.max(a[1],b[1])+limit<north || Math.min(a[1],b[1])-limit>north)continue;
        const [e,n]=nearestPoint(p,a,b);
        if(Math.hypot(e-east,n-north)<limit)return false;
      }
    }
    for(const {ring,box} of paving){
      if(box.east<east-.52 || box.west>east+.52 || box.north<north-.52 || box.south>north+.52)continue;
      const edge=[...ring,ring[0]];
      if(inside(p,edge) || boundaryDistance(p,edge)<.52)return false;
    }
    const pad=Math.min(tree.radius,2.5)+.23;
    for(const b of buildings){
      const x=east-b.x,y=north-b.y;
      if(Math.abs(x)+Math.abs(y)>b.length+b.width+2*pad)continue;
      const az=b.axisDeg*Math.PI/180,s=Math.sin(az),c=Math.cos(az);
      if(Math.abs(x*s+y*c)<b.length/2+pad && Math.abs(x*c-y*s)<b.width/2+pad)return false;
    }
    return true;
  });
}
