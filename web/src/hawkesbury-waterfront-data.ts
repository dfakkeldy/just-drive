import type { Building } from './buildings';
import type { PhPlace } from './port-hawkesbury-site';

interface House extends PhPlace {
  style: 'bay' | 'gable' | 'store' | 'hill';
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
];

/** Match the block between two existing landmarks. Don't place a second
 * house on a newer survey that already supplies the missing roof. */
export function waterfrontHouses(walls: readonly Building[]) {
  const anchor = (x: number, y: number) => walls.some(b => Math.hypot(b.x - x, b.y - y) < .5);
  const pier = anchor(627432, 5052760.25) && anchor(627503.84, 5052678.83);
  const slope = anchor(627830.32, 5052301.33) && anchor(627891.31, 5052266.19);
  return infill.filter(h => {
    if (h.style === 'bay' || h.style === 'gable' ? !pier : !slope) return false;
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
