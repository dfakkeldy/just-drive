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
