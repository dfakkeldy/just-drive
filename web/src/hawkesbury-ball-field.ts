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
    roads:readonly Road[],buildings:readonly Building[],clear:(e:number,n:number)=>void): Site {
  const paths=roads.slice();
  for(const r of roads)if(r.tourRoute)paths.push({...r,...r.tourRoute});
  for (const [east, north, height] of lights) {
    if(!openSite(paths,buildings,east,north,0,.31,.31))continue;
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
  return {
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
}
