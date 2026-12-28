import type { Road } from './roads';
import type { PaintShape } from './road-paint-rules';
import type { LotPaint } from './paved';
import type { Point } from './hawkesbury-survey';

const near = (a: Point, b: Point) => Math.hypot(a[0]-b[0], a[1]-b[1]) < .45;

// This straight track follows the shore. Leave the crossing alone on any
// map with a moved alignment, a missing track or a new bridge.
const north: Point = [627390.74,5052721.79], south: Point = [627528.01,5052520.04];
const crossing: Point = [627501.844,5052558.503];
export function pierCrossing(roads: readonly Road[], paint: PaintShape[], lots: LotPaint[], low: boolean) {
  const tracks = roads.filter(r => r.name==='Railroad' && !r.bridge && r.pts.length>1 &&
    (near(r.pts[0],south)||near(r.pts.at(-1)!,south)) && r.pts.some(p=>near(p,north)) &&
    r.pts.some(p=>near(p,[627503.26,5052556.42])));
  if (tracks.length!==1) return;
  const dx = south[0]-north[0], dy = south[1]-north[1], length = Math.hypot(dx,dy);
  const s = dx/length, c = dy/length;
  const point = (m: number, x: number): Point => [north[0]+m*s+x*c,north[1]+m*c-x*s];
  const centre = Math.hypot(crossing[0]-north[0],crossing[1]-north[1]);
  const iron = [.17,.16,.14] as const, steel = [.46,.45,.43] as const;
  const plank = [.18,.145,.113] as const, tie = [.099,.079,.056] as const;
  function strip(a: number, b: number, left: number, right: number, tint: PaintShape['tint'], lift: number) {
    paint.push({street:'Railroad', baseEnd:length, station:(a+b)/2, colour:'white', tint, lift,
      points:[point(a,right),point(b,right),point(b,left),point(a,left)]});
  }
  for (let m=0; m<length; m+=.63) {
    if (Math.abs(m-centre)>5.1) strip(m,Math.min(length,m+.23),-1.31,1.31,tie,.009);
  }
  // The rail heads sit just above the crossing timbers. Short segments
  // follow the change in slope across the crown of the street.
  for (let i=-15; i<15; i++) {
    const a=centre+i*.34;
    strip(a,a+.329,-1.23,1.23,i%3 ? plank : tie,.024);
  }
  for (const side of [-1,1]) {
    const x = side*.752;
    for (let m=0; m<length;) {
      const end = Math.min(length,m+(Math.abs(m-centre)<8 ? .5 : low ? 2 : 1));
      if (!low) strip(m,end,x-.088,x+.088,iron,.038);
      strip(m,end,x-.035,x+.035,steel,.056);
      m=end;
    }
  }
  // Gravel boat storage, the landing apron and the backing area at the warehouse.
  lots.push({surface:2,ring:[[627457.7,5052558.1],[627475.25,5052588.42],[627487.8,5052571.83],
    [627481.7,5052560.59],[627471.03,5052553.36],[627468.12,5052543.47]]},
    {surface:1,ring:[[627457.1,5052530.26],[627462.32,5052552.17],[627484.02,5052558.2],
      [627496.7,5052551.9],[627483.44,5052525.98],[627469.8,5052529.01]]},
    {surface:1,ring:[[627500.7,5052561.22],[627486.42,5052584.46],[627502.2,5052598.53],
      [627525.6,5052587.09],[627513.5,5052563.4]]},
    {surface:1,ring:[[627510.97,5052559.3],[627529.2,5052580.6],[627543.2,5052564.1],[627524.1,5052549.26]]});
}
