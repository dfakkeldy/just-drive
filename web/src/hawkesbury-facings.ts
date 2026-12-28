import type { Building } from './buildings';
import type { Kit } from './port-hawkesbury';

/** Bound each building's contribution to its cluster's plain colour mesh.
 * Keep the source building ID since the walls on two wings can break separately. */
export function measureFronts(kit: Kit, draw: (mark: (building: Building) => void) => void) {
  const starts: { id: number; part: number }[] = [];
  draw(b => starts.push({ id:b.id, part:kit.parts.get(null)?.length ?? 0 }));
  const pieces = kit.parts.get(null) ?? [];
  const offset = [0];
  for (const piece of pieces) offset.push(offset.at(-1)! + piece.attributes.position.count);
  return starts.map(({ id, part }, i) => ({
    id, first: offset[part], end: offset[starts[i+1]?.part ?? pieces.length],
  })).filter(r => r.end > r.first);
}
