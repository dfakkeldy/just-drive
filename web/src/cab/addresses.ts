import { crossingsForArea, shoreAfterCrossingFor } from '../area-crossings-rules';
import { civicStop, exactAddress, searchCivics, type Civic, type CivicIndex } from '../civics';
import { cabAreas } from './maps';
import { serves } from './approaches';
import { curbsNear, locate, planRoute, type CabNetwork } from './route';
import { approach, arrival, gateKey, localStop, type MapLoader, type TripMap } from './trip';

type Pose = { x: number; z: number; heading: number };

/** One directed component can be reached from several crossings. Only expand new edges.
 * A destination-only access lane must never open a shortcut to another crossing. */
class Reach {
  readonly edges = new Set<number>();
  private readonly entries: Pose[] = [];
  private readonly spurs = new Set<string>();
  constructor(private net: CabNetwork, private half: number) {}

  visit(at: Pose) {
    const { net, edges } = this, here = locate(net, at.x, at.z, at.heading);
    if (!here) return false;
    const size = edges.size, pending: number[] = [], origin = net.graph.edges[here.edge];
    const add = (id: number) => {
      const edge = net.graph.edges[id];
      if (edges.has(id) || edge.wrongWay) return;
      if (edge.kind === 4) {
        const street = serves(edge.roadName);
        if (street) this.spurs.add(street);
        if (origin.roadName !== edge.roadName && origin.roadName !== street) return;
      }
      edges.add(id); pending.push(id);
    };
    add(here.edge);
    if (origin.kind !== 4) add(origin.twin);
    for (const id of pending) for (const link of net.links[id]) add(link.to);
    if (edges.size === size) return false;
    this.entries.push(at);
    return true;
  }

  accepts(p: Civic) {
    const stop = civicStop(p);
    if (curbsNear(this.net, stop, this.half).some(c => this.edges.has(c.edge))) return true;
    return this.spurs.has(p.access?.street ?? p.street) && this.entries.some(at => typeof planRoute(this.net, at, stop, this.half) === 'object');
  }
}

export function cabAddressSearch(index: CivicIndex, net: CabNetwork, at: Pose, half: number) {
  const reach = new Reach(net, half);
  reach.visit(at);
  return (query: string) => searchCivics([index], query, index.area, p => reach.accepts(p));
}

/** Expand only when a search needs another map. A failed map cannot authorize any stops. */
export async function connectedCivics(start: TripMap, at: Pose, half: number, load: MapLoader) {
  const missing = new Set<string>();
  const reached = new Map<string, { map: TripMap; reach: Reach }>();
  const pending = [{ map: start, pose: at }], used = new Set<string>();
  for (const { map, pose } of pending) {
    const roads = reached.get(map.area) ?? { map, reach: new Reach(map.net, half) };
    reached.set(map.area, roads);
    if (!roads.reach.visit(pose)) continue;
    for (const gate of crossingsForArea(map.area, map.mid)) {
      const key = gateKey(gate);
      if (missing.has(gate.to) || used.has(key) || !curbsNear(map.net, approach(map, gate), half).some(c => roads.reach.edges.has(c.edge))) continue;
      used.add(key);
      const next = await load(gate.to).catch(() => null);
      if (!next) { missing.add(gate.to); continue; }
      const entry = arrival(next, shoreAfterCrossingFor(gate, next.mid));
      if (entry) pending.push({ map: next, pose: entry });
    }
  }
  const accepted = new Map<Civic, boolean>();
  const canReach = (p: Civic) => {
    const roads = reached.get(p.area);
    if (!roads) return false;
    const cached = accepted.get(p);
    if (cached !== undefined) return cached;
    const stop = civicStop(p);
    const ok = localStop(roads.map, stop) && roads.reach.accepts(p);
    accepted.set(p, ok);
    return ok;
  };
  return Object.assign(canReach, { incomplete: missing.size > 0 });
}

export interface AddressResults {
  matches: Civic[];
  unavailable: Civic[];
  incomplete: boolean;
}

/** Keep unmatched exact points visible without offering a ride to a different number. */
export function addressResults(query: string, raw: Civic[], matches: Civic[], incomplete = false): AddressResults {
  const unavailable = raw.filter(p => exactAddress(query, p) && !matches.some(m => m.id === p.id));
  return { matches: unavailable.length ? matches.filter(p => exactAddress(query, p)) : matches, unavailable, incomplete };
}

/** Search the selected map first. On overlaps a different copy of the same point may be the reachable one. */
export function addressPicker(start: TripMap, at: Pose, half: number, load: MapLoader | undefined,
  indexes: () => Promise<CivicIndex[]>) {
  let connected: ReturnType<typeof connectedCivics> | undefined;
  let packs: Promise<CivicIndex[]> | undefined;
  return (index: CivicIndex) => {
    const local = index.area === start.area ? cabAddressSearch(index, start.net, at, half) : null;
    return (query: string) => {
      const raw = searchCivics([index], query);
      const direct = local?.(query) ?? [];
      if (!load || !raw.length || local && raw.every(p => direct.includes(p) || p.access === null && !exactAddress(query, p))) return addressResults(query, raw, direct);
      connected ??= connectedCivics(start, at, half, load);
      packs ??= indexes();
      return Promise.all([connected, packs]).then(([canReach, all]) => {
        const matches = searchCivics([index, ...all.filter(i => i.area !== index.area)], query, undefined,
          p => index.has(p.id) && canReach(p));
        const incomplete = canReach.incomplete || cabAreas.some(area => !all.some(i => i.area === area.id));
        return addressResults(query, raw, matches, incomplete);
      });
    };
  };
}
