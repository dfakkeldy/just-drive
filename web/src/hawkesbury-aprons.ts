import type { Building, BuildingStyle } from './buildings';
import type { Site } from './terrain';
import type { LotPaint } from './paved';
import { frameToMap, type Frame } from './site-kit';
import type { waterfrontHouses } from './hawkesbury-waterfront-data';

export type ShoreRoofs = {
  styles: Readonly<Record<string,BuildingStyle>>;
  houses: ReturnType<typeof waterfrontHouses>;
};

// At these entrances the site survey includes the high back corner.
// Raise the last part of the drive to the same floor, with a gradual
// return to grade before the street. Keep the road field unchanged.
export function shoreAprons(roads: ReadonlySet<string>, buildings: readonly Building[],
  roofs: ShoreRoofs, village: readonly [number,number], lots: LotPaint[], sites: Site[]) {
  if (!buildings.length) return;
  function ramp(frame: Frame, width: number, floor: number, material: 1|2) {
    const a = frame.az * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    const x0 = frame.e-village[0], z0 = village[1]-frame.n;
    const half = width/2+.76;
    const p = (u:number,v:number) => frameToMap(frame,u,v);
    // Cover cell centres under the threshold as well. The class map
    // samples every two metres, including on a diagonal.
    lots.push({surface:material,ring:[p(-half,-1.32),p(half,-1.32),p(half,5.68),p(-half,5.68)]});
    function blend(x:number,z:number) {
      const u = (x-x0)*s-(z-z0)*c;
      const v = (x-x0)*c+(z-z0)*s;
      const t = Math.min(1,Math.max(0,(Math.abs(u)-half-1.72)/3.65,
        (v-2.15)/6.53,(-v-1.83)/3.88));
      return 1-t*t*(3-2*t);
    }
    sites.push({
      box:[x0-14,z0-14,x0+14,z0+14], roadField:false, roadPaint:true, preserveRoads:true,
      height:(x,z,y)=>y+(floor-y)*blend(x,z),
      surface:()=>null, contactMesh:blend,
    });
  }
  // These drives and their buildings have been checked together.
  // Match the actual wall, then use its live door layout and floor.
  function approach(road:string,x:number,y:number,l:number,w:number,bearing:number,material:1|2) {
    if(!roads.has(road))return;
    const found=buildings.filter(b=>b.buildingId===undefined && !b.shape &&
      b.kind==='house' && Math.hypot(b.x-x,b.y-y)<.1 && Math.abs(b.length-l)<.05 &&
      Math.abs(b.width-w)<.05 && Math.abs(b.axisDeg-bearing)<.1);
    if(found.length!==1)return;
    const b=found[0],g=roofs.styles[b.id]?.attachedGarage,floor=b.floorGround ?? b.ground;
    if(!g || g.offset===undefined || g.width===undefined || !Number.isFinite(floor))return;
    const frame={e:b.x,n:b.y,az:b.axisDeg};
    const [e,n]=g.end ? frameToMap(frame,g.side*b.length/2,g.offset) : frameToMap(frame,g.offset,g.side*b.width/2);
    const az=b.axisDeg+(g.end ? -90*g.side : g.side===1 ? 0 : 180);
    ramp({e,n,az},g.doors===2 ? 2*g.width+.32 : g.width,floor,material);
  }
  approach('Macmaster Road',627485.66,5053603.76,13.71,9.07,146,2);
  approach('Embree Island Road',627186.22,5053580.89,21.41,17.34,39,1);
  approach('Tupper Crt',627285.46,5053641.46,24.93,21.67,168,1);
  approach('Tupper Crt',627256.5,5053659.36,17.97,13.06,107,1);
  approach('Tupper Crt',627261.38,5053615.03,20.78,8.95,31,1);
  approach('Hillcrest Drive',626957.86,5053903.12,23.44,11.05,161,1);
  approach('Hilltop Drive',626638.61,5054744.61,16.87,10.9,45,1);
  approach('Hilltop Drive',626767.54,5054811.4,13.57,12.23,96,2);
  approach('Hilltop Drive',626930.14,5054856.52,10.56,9.62,99,1);
  approach('MacKenzie Crt',626871.5,5054803.5,17.97,16.97,135,1);
  approach('MacKenzie Crt',626674.19,5054620.59,17.39,14.8,82,1);
  approach('MacKenzie Crt',626641.19,5054633.94,23.6,9.13,135,1);
  approach('Davis Drive',626535.88,5054653.28,16.61,9.86,165.52,1);
  approach('Davis Drive',626552.06,5054621.07,16.64,11.44,161.07,2);
  approach('MacKenzie Crt',626627.22,5054668.57,25.56,12.55,14,1);
  const crescent='J D Maclean Cres';
  approach(crescent,627606.35,5053596.47,15.7,15.7,172,2);
  approach(crescent,627659.56,5053585.89,16.27,12.59,91,1);
  approach(crescent,627705.64,5053580.64,16.98,12.56,103,1);
  approach(crescent,627773.98,5053564.02,19.45,16.56,135,1);
  approach(crescent,627786.5,5053541.5,17,13,90,1);
  const home=roofs.houses.find(h=>h.style==='maclean');
  if(home && roads.has(crescent)) {
    const [e,n]=frameToMap(home,-3.72,7.21);
    ramp({e,n,az:home.az},6.48,home.floor,2);
  }
  const garage=roofs.houses.find(h=>h.style==='doubleGarage');
  if(garage && roads.has(crescent)) {
    const [e,n]=frameToMap(garage,0,4.55);
    ramp({e,n,az:garage.az},6.67,garage.floor,1);
  }
}
