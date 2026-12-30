import type { Building } from './buildings';
import type { Road } from './roads';
import type { Point, Street } from './hawkesbury-survey';

export type Court = Street & {
  original: [Point, Point, Point];
  originalLength: number;
  centreline: Point[];
};

const near = (a:Point, b:Point) => Math.hypot(a[0]-b[0], a[1]-b[1]) < .12;

/** Queen Street Extension and Trainor join both ends of the small loops.
 * Replace the old track alignments together so the junctions stay joined.
 * Keep each road's ID and direction for signs, mail and service connections. */
export function fitCourts(source: readonly Road[], streets: readonly Court[]) {
  const selected = new Map<number, Road>();
  for (const {name,original:[start,middle,end],originalLength,centreline} of streets) {
    const same = source.filter(r=>r.name===name);
    if (same.length!==1) return;
    const [r] = same;
    if (r.bridge || r.kind!==4 || r.halfWidth!==1.5 || r.correction || r.taper || r.pavement ||
        r.pts.length<3 || selected.has(r.id) || source.some(q=>q!==r && q.id===r.id)) return;
    const first=r.pts[0], last=r.pts.at(-1)!;
    const forward=near(first,start) && near(last,end);
    if (!forward && !(near(first,end) && near(last,start))) return;
    const mid=Math.floor(r.pts.length/2);
    if (!near(r.pts[forward ? mid : r.pts.length-1-mid],middle)) return;
    let length=0;
    for (let i=1;i<r.pts.length;i++) length+=Math.hypot(r.pts[i][0]-r.pts[i-1][0],r.pts[i][1]-r.pts[i-1][1]);
    if (!(Math.abs(length-originalLength)<.1)) return;
    selected.set(r.id,{...r,kind:2,pts:forward ? centreline : [...centreline].reverse()});
  }
  return selected;
}

const clearance=(road:Road)=>(road.halfWidth||3)+.65;

/** Survey a batch of placements against the same road lines. Measure
 * each line once per layout, including interior bends. This skips only
 * roads whose whole box is outside the normal segment search window.
 * Keep the lookup local to the pass that received these points. */
export function siteChecks(roads:readonly Road[]){
  const lines=roads.map(road=>{
    let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
    for(const p of road.pts){
      west=Math.min(west,p[0]);east=Math.max(east,p[0]);
      south=Math.min(south,p[1]);north=Math.max(north,p[1]);
    }
    return {road,west,east,south,north};
  });
  return (walls:readonly Building[],e:number,n:number,bearing:number,half:number,depth:number)=>{
    const radius=Math.hypot(half,depth),near:Road[]=[];
    for(const line of lines){
      const reach=radius+clearance(line.road);
      if(line.east<e-reach || line.west>e+reach || line.north<n-reach || line.south>n+reach)continue;
      near.push(line.road);
    }
    return openSite(near,walls,e,n,bearing,half,depth);
  };
}

/** Omit the decorations when a later survey puts a building or a road
 * across an open site. Only sample segments close to the site. */
export function openSite(roads:readonly Road[], walls:readonly Building[], e:number, n:number,
    bearing:number, half:number, depth:number) {
  const s=Math.sin(bearing), c=Math.cos(bearing);
  const inside=(x:number,y:number,margin:number)=>
    Math.abs((x-e)*s+(y-n)*c)<=half+margin && Math.abs((x-e)*c-(y-n)*s)<=depth+margin;
  // Both world axes fit inside the sum of the two rotated extents.
  // Include the wall diameter and both 30 cm margins in that bound.
  const span=half+depth+1;
  for(const b of walls) {
    const reach=span+b.length+b.width;
    if(Math.abs(b.x-e)>reach || Math.abs(b.y-n)>reach)continue;
    if(inside(b.x,b.y,Math.hypot(b.length,b.width)/2+.3))return false;
  }
  const r=Math.hypot(half,depth);
  for(const road of roads) {
    const margin=clearance(road), reach=r+margin;
    const west=e-reach,east=e+reach,south=n-reach,north=n+reach;
    for(let i=1;i<road.pts.length;i++){
      const a=road.pts[i-1],b=road.pts[i];
      if((a[0]<west && b[0]<west) || (a[0]>east && b[0]>east) ||
         (a[1]<south && b[1]<south) || (a[1]>north && b[1]>north))continue;
      const [x,y]=a,[u,v]=b;
      const steps=Math.max(1,Math.ceil(Math.hypot(u-x,v-y)));
      for(let j=0;j<=steps;j++)if(inside(x+(u-x)*j/steps,y+(v-y)*j/steps,margin))return false;
    }
  }
  return true;
}
