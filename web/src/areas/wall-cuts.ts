import type { Solid } from '../parked';
import { cutWall, type Hit } from '../gameplay/contact';

/** Distances are relative to the original face, even after it splits into pieces. */
export interface WallCut {
  wall: Solid;
  from: number;
  to: number;
  bottom: number;
  top: number;
}

// The cutter reaches through siding, trim and window frames. If it opens a
// corner, clear at least that much of the return wall's collision shape too.
export const CUT_DEPTH = 1.05;
const MIN_POST = .3;

function add(cuts: WallCut[], wall: Solid, from: number, to: number, bottom: number, top: number) {
  // Do not leave a freestanding splinter between two neighbouring holes.
  for (let i = cuts.length - 1; i >= 0; i--) {
    const c = cuts[i];
    if (c.wall !== wall || c.from > to + MIN_POST || c.to < from - MIN_POST) continue;
    from = Math.min(from, c.from);
    to = Math.max(to, c.to);
    bottom = Math.min(bottom, c.bottom);
    top = Math.max(top, c.top);
    cuts.splice(i, 1);
  }
  if (from < -wall.half + MIN_POST) from = -wall.half;
  if (to > wall.half - MIN_POST) to = wall.half;
  const cut = {wall, from, to, bottom, top};
  cuts.push(cut);
  return cut;
}

const along = (wall: Solid, p: {x: number; z: number}) =>
  (p.x - wall.x) * Math.sin(wall.heading) - (p.z - wall.z) * Math.cos(wall.heading);

/** Break one continuous opening around a corner. Both the renderer and the
 * next physics tick see the same edges. The car pays for one impact. */
export function breakWall(faces: Solid[], cuts: WallCut[], piece: Solid, hit: Hit,
  radius: number, y: number, height: number): Solid[] {
  const i = faces.findIndex(w => w.heading === piece.heading);
  const wall = faces[i], at = along(wall, hit);
  const opening = add(cuts, wall, at - radius, at + radius, y, y + height);
  for (const end of [-1, 1]) {
    let cut = opening, reach = radius - (wall.half - end * at);
    // A narrow shed can lose a whole return wall. Follow the opening as
    // far as the next standing edge, at most once around the building.
    for (let step = 1; step < faces.length; step++) {
      if (end > 0 ? cut.to < cut.wall.half : cut.from > -cut.wall.half) break;
      const next = faces[(i - step * end + faces.length) % faces.length];
      const length = Math.max(CUT_DEPTH + cut.wall.halfWidth, reach);
      const start = -end * next.half, finish = start + end * length;
      cut = add(cuts, next, Math.min(start, finish), Math.max(start, finish), y, y + height);
      reach -= 2 * next.half;
    }
  }
  let remaining = faces;
  for (const c of cuts) {
    const centre = (c.from + c.to) / 2, half = (c.to - c.from) / 2;
    remaining = remaining.flatMap(s => {
      if (s.heading !== c.wall.heading) return [s];
      const offset = centre - along(c.wall, s);
      return Math.abs(offset) < s.half + half ? cutWall(s, offset, half) : [s];
    });
  }
  return remaining;
}
