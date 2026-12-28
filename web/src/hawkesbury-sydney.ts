import type { Road } from './roads';
import type { Point, Street } from './hawkesbury-survey';
import type { Site } from './terrain';

// The old centre line sweeps west across the hillside. The current approach
// meets Granville beside the garage, at the vertex shared by both routes.
const start: Point = [628175.98, 5052130.08];
const approach: Point[] = [
  start, [628177.54,5052133.7], [628179.27,5052137.22], [628181.08,5052140.69],
  [628182.95,5052144.24], [628184.82,5052147.77], [628186.7,5052151.31],
  [628188.57,5052154.83], [628190.43,5052158.33], [628192.28,5052161.87],
  [628194.08,5052165.44], [628195.81,5052169.05], [628197.45,5052172.7],
  [628198.98,5052176.39], [628200.42,5052180.13], [628201.8,5052183.92], [628203.19,5052187.55],
];
const near = (a: Point, b: Point) => Math.hypot(a[0]-b[0],a[1]-b[1]) < .15;
const farEnd: Point = [628673.664, 5052500.134];

export const sydney: Street = {
  name: 'Sydney Road',
  ends: [start, farEnd],
  profile: {
    edges: [[3,-6.3,6.8],[9,-4.8,4.6],[15,-4.47,4.1],[40,-4.6,4.03],[66,-4.25,4.16],[83,-4.76,4.5]],
    curbs: [[5,83]], wear: [],
  },
  walks: [[1,'concrete',[6.5,14.4]], [1,'curb',[32,45]], [-1,'concrete',[5,82]]],
  drives: [[26,1,20,16,0],[54,1,14,15,0]],
  grates: [[18,-1],[35,-1],[66,-1]],
  // Parallel bars across Sydney, then the single approach stop line.
  crossings: [], bars: [[12.2,-1]], signs: [[11.1,-1,'stop',3.38]],
  centre: [[12.6, 51, -.2, -.22],[51,82,-.22,-.07]],
  poleMargin: 1.65,
};

export function sydneyCorner(roads: readonly Road[], village: readonly [number,number]) {
  const eligible = roads.filter(r => r.kind===2 && !r.bridge && !r.correction && !r.taper && !r.pavement);
  const from = eligible.filter(r => r.name==='Sydney Road' && r.pts.length>25 &&
    near(r.pts[0],[628128.21,5052137.24]) && near(r.pts[15],[628182.99,5052157.08]) &&
    near(r.pts[25],[628204.39,5052190.12]) && near(r.pts.at(-1)!,farEnd));
  const through = eligible.filter(r => r.name==='Granville Street' &&
    near(r.pts[0],[627367.86,5053305.25]) && near(r.pts.at(-1)!,[628763.91,5051781.04]) &&
    r.pts.some(v=>near(v,start)));
  if (from.length!==1 || through.length!==1) return;
  const road = from[0], old = road.pts.slice(0,26);
  const join = through[0].pts.find(v=>near(v,start))!;
  const updated: Road = { ...road, pts:[join,...approach.slice(1),...road.pts.slice(25)] };
  const [e,n] = village;
  // Clear only the old paved bend. The two correct roads paint over this
  // first pass. Leave the good through road intact at the western seam.
  const clearing: Site = {
    box:[628122-e,n-5052196,628211-e,n-5052129], maxTexel:2,
    roadPaint:true,roadField:false,height:(_x,_z,y)=>y,
    surface(x,z) {
      const east=x+e, north=n-z;
      if (north<5052129 || north>5052196 || east<628122 || east>628211) return null;
      for(let i=1;i<old.length;i++) {
        const [a,b]=old[i-1], dx=old[i][0]-a, dy=old[i][1]-b, u=east-a, v=north-b;
        const t=Math.min(1,Math.max(0,(dx*u+dy*v)/(dx*dx+dy*dy)));
        if ((u-t*dx)**2+(v-t*dy)**2 > 5.15**2) continue;
        return { kind:0,dist:0,half:0,replaceRoad:true };
      }
      return null;
    },
  };
  return { road, updated, clearing };
}
