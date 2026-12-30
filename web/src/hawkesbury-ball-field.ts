import { railwayRoad } from './railway-road';
import { ParkFixtures } from './hawkesbury-park-fixtures';
import type { Road } from './roads';
import type { Building } from './buildings';
import { openSite } from './hawkesbury-court-roads';
import type { Lamp } from './street-lanterns';
import type { LotPaint } from './paved';
import type { Site } from './terrain';

type Point = [number, number];

// The playing surface beside Pine Ridge Drive. The surveyed outfield bends
// from the first-base line round to the gravel track behind third base.
const boundary: Point[] = [
  [628302.4, 5053245.5], [628318.4, 5053300.8], [628319.1, 5053315.8],
  [628310, 5053322.7], [628299.9, 5053325.5], [628268.9, 5053324.9],
  [628248.1, 5053316.5], [628229.5, 5053294.1], [628226.7, 5053282.1],
  [628228.1, 5053263.1], [628271.4, 5053248.9],
];
// The six narrow canopy peaks at the diamond are light standards.
// Use the side of the fence away from the access track. A pole on
// the old infield corner used to block the truck in both directions.
const lights: [east:number,north:number,height:number][] = [
  [628254.18,5053254.11,15.8],[628283.6,5053247.61,16.37],[628307.21,5053261.27,16.04],
  [628314.23,5053290.23,15.54],[628279.32,5053329.24,15.64],[628233.82,5053304.28,15.17],
];

export function pineRidgeField(village: readonly [number, number], lamps: Lamp[], lots: LotPaint[],
    roads:readonly Road[],buildings:readonly Building[],clear:(e:number,n:number)=>void,low:boolean,matched:boolean){
  const paths=roads.slice();
  for(const r of roads)if(r.tourRoute)paths.push({...r,...r.tourRoute});
  // Narrow the checks once for the whole park. Include a long segment
  // which crosses the field without starting or ending there.
  const local=paths.filter(r=>{
    const margin=2*(r.halfWidth||3)+2;
    for(let i=1;i<r.pts.length;i++){
      const [a,b]=r.pts[i-1],[x,y]=r.pts[i];
      if(Math.max(a,x)>=628225-margin && Math.min(a,x)<=628322+margin &&
          Math.max(b,y)>=5053245-margin && Math.min(b,y)<=5053332+margin)return true;
    }
    return false;
  });

  const nearby=buildings.filter(b=>{
    const span=b.length+b.width+2;
    return b.x>=628225-span && b.x<=628322+span && b.y>=5053245-span && b.y<=5053332+span;
  });
  for (const [east, north, height] of lights) {
    if(!openSite(local,nearby,east,north,0,.31,.31))continue;
    const road = Math.atan2(628275 - east, 5053288 - north) * 180 / Math.PI;
    lamps.push({kind:'diamond',east,north,height,road});
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++)clear(east+i,north+j);
  }
  // The entrance fans out into a gravel parking area beside the small building.
  lots.push({ surface: 2, ring: [
    [628151, 5053262], [628161, 5053280], [628184, 5053295], [628199, 5053297],
    [628220, 5053289], [628229, 5053263], [628222, 5053250], [628211, 5053251],
    [628211, 5053264], [628193, 5053264], [628192, 5053256], [628171, 5053263],
  ] });
  lots.push({ surface: 0, ring: boundary });
  const site:Site={
    box: [628224 - village[0], village[1] - 5053328, 628322 - village[0], village[1] - 5053243],
    height: (_x, _z, y) => y, roadField: 'painted', maxTexel: 2, roadPaint: true,
    surface(x, z) {
      const e = x + village[0], n = village[1] - z;
      let inside = false;
      for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
        const [x1, y1] = boundary[i], [x2, y2] = boundary[j];
        if ((y1 > n) !== (y2 > n) && e < x1 + (x2 - x1) * (n - y1) / (y2 - y1)) inside = !inside;
      }
      if (!inside) return null;
      const infield = (e - 628286.2) ** 2 + (n - 5053264.4) ** 2 <= 17.1 ** 2;
      return { kind: infield ? 10 : 12, half: 4, dist: 0 };
    },
  };
  const diamond=matched ? fieldFence(village,low,local,nearby,clear) : undefined;
  return {site,diamond};
}

// Start beside the pedestrian opening on the gravel lot and walk
// clockwise round the outfield. The break between the ends stays open.
// The far return is approximate behind the trees.
const rails:Point[]=[
  [628229.12,5053282.56],[628230.2,5053294.1],[628237.3,5053304.8],
  [628248.1,5053316.5],[628268.9,5053324.9],[628299.9,5053325.5],
  [628310,5053322.7],[628319.1,5053315.8],[628318.4,5053300.8],
  [628312.86,5053289.9],[628308.9,5053269.87],[628305.92,5053260.48],
  [628303.67,5053252.16],[628295.94,5053247.52],[628286.4,5053248.31],
  [628278.74,5053249.68],[628261.58,5053252.96],[628247.87,5053256.57],
  [628235.89,5053258.87],[628228.1,5053264.91],[628227.72,5053280],
];

function fieldFence(village:readonly [number,number],low:boolean,local:readonly Road[],
    buildings:readonly Building[],clear:(e:number,n:number)=>void){
  for(let i=1;i<rails.length;i++){
    const [x,y]=rails[i-1],[e,n]=rails[i];
    const heading=Math.atan2(e-x,n-y);
    if(!openSite(local,buildings,(x+e)/2,(y+n)/2,heading,Math.hypot(e-x,n-y)/2,.16))return;
  }
  const park=new ParkFixtures(village,low,'ridge');
  for(let i=1;i<rails.length;i++){
    const a=rails[i-1],b=rails[i];
    // Lower black top rail towards the approach. The three taller
    // screens are behind home and beside the first and third base lines.
    const backstop=i>=12 && i<=14;
    const height=backstop ? 4.33 : i===11 || i===15 || i===16 ? 3.13 : 1.1;
    park.fence(a,b,height,height>2?3.36:3.86,0x929791,height>2?0x6f7870:0x333e35);
  }
  entranceRails(park,local,buildings);
  // These canopy samples line up with the backstop in the survey.
  for(const [e,n]of [[301,250],[277,249],[292,248],[296,247]])clear(628000+e,5053000+n);
  return park;
}

// The two white gates are secured open along the shoulders of the
// driveable track. Keep both leaves within the field fixture batch.
function entranceRails(park:ParkFixtures,roads:readonly Road[],walls:readonly Building[]){
  const lane:Point[]=[[628231.9,5053256.8],[628235.57,5053255.22],
    [628239.29,5053253.79],[628243.07,5053252.49]];
  const found=roads.filter(r=>r.kind===4 && r.name===null && r.pts.length===121 &&
    [r.pts,[...r.pts].reverse()].some(pts=>lane.every(([e,n],i)=>
      Math.hypot(pts[22+i][0]-e,pts[22+i][1]-n)<.03)));
  if(found.length!==1)return;
  const [track]=found;
  if(track.halfWidth!==1.5 || track.bridge || track.deckSection || track.taper || track.pavement ||
      track.tourRoute!==undefined || track.openRange || track.washboard || track.correction ||
      railwayRoad(track) || roads.some(r=>r!==track && r.id===track.id))return;
  const leaves:[Point,Point][]=[
    [[628238.61,5053257.39],[628241.42,5053256.34]],
    [[628236.3,5053251.66],[628239.08,5053250.54]],
  ];
  for(const [[x,y],[e,n]] of leaves){
    if(!openSite(roads,walls,(x+e)/2,(y+n)/2,Math.atan2(e-x,n-y),1.61,.14))return;
  }
  for(const [a,b] of leaves)park.openGateLeaf(a,b);
}
