import { civicStop, searchCivics, type CivicIndex } from '../civics';
import { curbsNear, locate, type CabNetwork } from './route';

/** The game pauses for the picker. Walk the graph once per opening, before limiting suggestions.
 * The driver still checks the speed, turn room and live obstructions when asked for a trip. */
export function cabAddressSearch(index: CivicIndex, net: CabNetwork,
  at: { x: number; z: number; heading: number }, half: number) {
  const here = locate(net, at.x, at.z, at.heading);
  const pending = here ? [here.edge, net.graph.edges[here.edge].twin] : [];
  const edges = new Set(pending), roads = new Set<number>();
  for (let i = 0; i < pending.length; i++) {
    const id = pending[i];
    roads.add(net.graph.edges[id].roadId);
    for (const { to } of net.links[id]) if (!edges.has(to)) { edges.add(to); pending.push(to); }
  }
  return (query: string) => searchCivics([index], query, index.area, p =>
    roads.has(net.joinedIds?.get(p.roadId) ?? p.roadId) && curbsNear(net, civicStop(p), half).some(c => edges.has(c.edge)));
}
