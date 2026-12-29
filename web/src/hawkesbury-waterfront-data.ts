import type { Building } from './buildings';
import type { Site } from './terrain';
import type { PhPlace } from './port-hawkesbury-site';

interface House extends PhPlace {
  style: 'bay' | 'gable' | 'store' | 'hill' | 'pier' | 'utility' | 'birch' | 'tower' | 'flats' | 'office' | 'spruce' | 'aspen' | 'garden';
  /** The high corner of the site and the lowest point at the back of the foundation. */
  floor: number; bottom: number;
}
const infill: House[] = [
  { style: 'bay', e: 627451.34, n: 5052739.68, az: 322, floor: 10.55, bottom: 8.45,
    rects: [[-4.2, 4.2, -4.75, 4.75], [-4, 4, 4.75, 6.55]], replaces: [] },
  { style: 'gable', e: 627461.37, n: 5052726.22, az: 322, floor: 11.13, bottom: 9.15,
    rects: [[-4.5, 4.5, -5.45, 5.45], [-10.3, -4.5, -3.15, 4.7], [-4.5, 4.5, 5.45, 7.15]], replaces: [] },
  { style: 'store', e: 627852.17, n: 5052283.94, az: 122, floor: 10.68, bottom: 9.84,
    rects: [[-5.14, 5.14, -6.68, 5.6], [-5, 5, 5.6, 7.18]], replaces: [] },
  { style: 'hill', e: 627869.37, n: 5052272.19, az: 121, floor: 12.96, bottom: 11.65,
    rects: [[-4.12, 4.12, -4.56, 3.11], [-4, 4, 3.11, 4.74]], replaces: [] },
  { style: 'birch', e: 627601.78, n: 5052623.37, az: 235, floor: 18.11, bottom: 17.08,
    rects: [[-3.47,3.47,-2.26,6.1],[-3.47,1.21,-6.1,-2.26]], replaces: [] },
  { style: 'tower', e: 627907.21, n: 5052465.17, az: 134, floor: 25.92, bottom: 25.17,
    rects: [[-1.31,-.34,-1.16,1.16],[.34,1.31,-1.16,1.16]], replaces: [] },
  { style: 'flats', e:628437.18, n:5052939.35, az:290, floor:37.54, bottom:35.85,
    rects: [[-9.45,9.45,-21.5,0],[-9.45,-6.21,0,1.72],[6.21,9.45,0,1.72]], replaces: [] },
  { style: 'office', e:628844.07, n:5052526.04, az:250, floor:37.16, bottom:35.93,
    rects: [[-12.52,12.52,-7.67,7.67],[-2.35,2.35,7.67,9.12]], replaces: [] },
  { style:'spruce', e:628588.43, n:5053751.66, az:300, floor:50.59, bottom:48.69,
    rects:[[-7.58,7.58,-4.65,4.65],[-3.65,3.67,4.65,6.41],[-1.65,1.65,6.41,7.68]], replaces:[] },
  { style:'aspen', e:628739.04, n:5053731.19, az:211.4, floor:53.14, bottom:51.98,
    rects:[[-11.92,11.92,-6.04,6.04],[-11.92,-6.51,6.04,7.28]], replaces:[] },
  { style:'garden', e:628761.01, n:5053737.04, az:211.4, floor:52.95, bottom:52.36,
    rects:[[-4.22,4.22,-2.62,2.62]], replaces:[] },
  { style: 'pier', e: 627487.65, n: 5052560.94, az: 323, floor: 2.63, bottom: 2.15,
    rects: [[-2, 2, -1.45, 1.45]], replaces: [] },
  { style: 'utility', e: 627520.3, n: 5052561.57, az: 145, floor: 3.41, bottom: 3.02,
    rects: [[-2.12, 2.12, -1.92, 1.92]], replaces: [] },
];

/** Match the block between two existing landmarks. Don't place a second
 * house on a newer survey that already supplies the missing roof. */
export function waterfrontHouses(walls: readonly Building[]) {
  const anchor = (x: number, y: number) => walls.some(b => Math.hypot(b.x - x, b.y - y) < .5);
  const spruce = anchor(628565.24,5053836.47) && anchor(628651.08,5053775.39);
  const aspen = anchor(628690.08,5053754.73) && anchor(628693.68,5053687.59);
  const pier = anchor(627432, 5052760.25) && anchor(627503.84, 5052678.83);
  const slope = anchor(627830.32, 5052301.33) && anchor(627891.31, 5052266.19);
  const crossing = anchor(627513.81,5052615.76) && anchor(627480.34,5052537.01);
  const corner = anchor(627607.2,5052604.3) && anchor(627513.81,5052615.76);
  const church = anchor(627937.16,5052470.16) && anchor(627893.92,5052448.25);
  const office = anchor(628821.04,5052487.48) && anchor(628823.89,5052571.22);
  const flats = anchor(628257.97,5053010.49) && anchor(628497.1,5052893.73);
  return infill.filter(h => {
    const block = h.style==='spruce' ? spruce : h.style==='aspen' || h.style==='garden' ? aspen :
      h.style === 'office' ? office : h.style === 'flats' ? flats : h.style === 'tower' ? church : h.style === 'birch' ? corner : h.style === 'pier' || h.style === 'utility' ? crossing
      : h.style === 'bay' || h.style === 'gable' ? pier : slope;
    if (!block) return false;
    const a = h.az * Math.PI / 180, s = Math.sin(a), c = Math.cos(a);
    return !walls.some(b => {
      const e = b.x - h.e, n = b.y - h.n;
      if (Math.abs(e) > 60 || Math.abs(n) > 60) return false;
      const x = s * e + c * n, z = c * e - s * n;
      const angle = b.axisDeg * Math.PI / 180 - a;
      const u = Math.abs(Math.cos(angle)), w = Math.abs(Math.sin(angle));
      const dx = .5 * (u * b.length + w * b.width), dz = .5 * (w * b.length + u * b.width);
      return h.rects.some(([left, right, back, front]) => x + dx > left && x - dx < right && z + dz > back && z - dz < front);
    });
  });
}

/** The base terrain here predates the parking court. Grade the pad only
 * if the new building is present. Leave the street and the paths alone. */
export function apartmentCourt(houses: readonly House[], village: readonly [number,number]): Site | undefined {
  const h = houses.find(p=>p.style === 'flats');
  if (!h) return;
  const a = h.az*Math.PI/180, s = Math.sin(a), c = Math.cos(a);
  const x0 = h.e-village[0], z0 = village[1]-h.n;
  function edge(x:number,z:number) {
    const u = (x-x0)*s-(z-z0)*c;
    const v = (x-x0)*c+(z-z0)*s;
    return Math.max(Math.abs(u)-10, v-2.22, -22-v);
  }
  function blend(x:number,z:number) {
    const t = Math.max(0, Math.min(1, edge(x,z)/4.15));
    return 1 - t*t*(3-2*t);
  }
  return {
    box:[x0-29,z0-29,x0+29,z0+29], preserveRoads:true, roadField:'painted',
    height:(x,z,y) => y + (h.floor-.053-y)*blend(x,z),
    surface:(x,z) => edge(x,z)<2.38 ? {kind:8,half:3,dist:0} : null,
    clearCanopy:(x,z)=>edge(x,z)<2.39,
    contactMesh:blend,
  };
}
