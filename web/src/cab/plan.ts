import { civicStop, searchCivics, type Civic, type CivicIndex } from '../civics';
import { sampleEdge } from '../tour-rules';
import { cabAreas } from './maps';
import { findTrip, localStop, type CabMode, type MapLoader, type Path, type TripMap, type TripStop } from './trip';
import { CURB_REACH, curbsNear, type NoRoute } from './route';

export type Field = TripStop & { civic?: Civic };
export interface RidePreview { stops: TripStop[]; legs: Path[]; failure?: NoRoute }
type Start = { x: number; z: number; heading: number; speed?: number };

// Keep the centre line under the chosen curb. Names and graph IDs alone
// cannot distinguish parallel roads or two distant pieces of one street.
function anchored(map: TripMap, s: TripStop, half: number) {
  const east = map.village[0] + s.x, north = map.village[1] - s.z;
  if (s.junction || s.entrance) return { ...s, east, north };
  const curb = curbsNear(map.net, s, half)[0];
  if (!curb || curb.distance > (s.reach ?? CURB_REACH)) return { ...s, east, north };
  const { x, z } = sampleEdge(map.net.graph.edges[curb.edge], curb.s, 0, { x: 0, z: 0, heading: 0 });
  return { ...s, east, north, frontage: { x, z, street: curb.street } };
}

/** Resolve a whole ride before replacing the current one. Try other copies
 * lazily, including when a reachable stop leaves the next leg stranded. */
export async function previewRide(map: TripMap, at: Start, half: number, read: MapLoader, fields: readonly TripStop[],
  indexes: readonly CivicIndex[], mode: CabMode, current: () => boolean, preview = true): Promise<RidePreview> {
  const stops: TripStop[] = [], legs: Path[] = [];
  let best: RidePreview = { stops: [], legs: [], failure: 'not-connected' };
  const tried = new Set<string>(), maps = new Map<string, Promise<TripMap>>();
  const load = (id: string) => {
    if (!maps.has(id)) maps.set(id, read(id));
    return maps.get(id)!;
  };
  let budget = fields.length + 32;
  let boxes: Map<string, readonly number[]> | undefined;
  const inside = (east: number, north: number, [l, b, r, t]: readonly number[], margin = 120) =>
    east >= l + margin && east <= r - margin && north >= b + margin && north <= t - margin;
  async function* choices(field: TripStop, start: TripMap) {
    if (field.civic) {
      const copies = [field];
      const { number, id } = field.civic as Civic;
      for (const index of indexes) {
        if (index.area === field.area || !index.has(id)) continue;
        const [point] = searchCivics([index], number, undefined, p => p.id === id);
        if (point) copies.push({ ...civicStop(point), label: field.label });
      }
      yield* copies.sort((a, b) => Number(b.area === start.area) - Number(a.area === start.area));
      return;
    }
    const source = await load(field.area);
    if (field.accepted || !localStop(source, field)) { yield field; return; }
    const original = anchored(source, field, half);
    yield original;
    if (original.entrance || !current()) return;
    const { east, north, frontage } = original;
    if (!inside(east, north, source.mid, 0)) return;
    boxes ??= await read.boxes?.();
    let missing = false;
    for (const { id } of cabAreas) {
      if (id === source.area) continue;
      if (!current() || !budget) return;
      const bounds = boxes?.get(id);
      if (boxes && !bounds) { missing = true; continue; }
      if (bounds && !inside(east, north, bounds)) continue;
      const other = await load(id).catch(() => null);
      if (!other) { missing = true; continue; }
      if (!inside(east, north, other.mid)) continue;
      const dx = source.village[0] - other.village[0], dz = other.village[1] - source.village[1];
      const copy = { ...original, area: id, x: original.x + dx, z: original.z + dz,
        frontage: frontage && { ...frontage, x: frontage.x + dx, z: frontage.z + dz } };
      if (curbsNear(other.net, copy, half).length) yield copy;
    }
    if (missing && best.legs.length === legs.length) best.failure = 'not-ready';
  }
  async function visit(start: TripMap, pose: Start): Promise<boolean> {
    const i = legs.length, field = fields[i];
    if (!field) return true;
    const key = [i, start.area, pose.x, pose.z, pose.heading].join('/');
    if (tried.has(key) || !current()) return false;
    tried.add(key);
    for await (const stop of choices(field, start)) {
      if (!current() || !budget) return false;
      budget--;
      const path = await findTrip(start, pose, stop, half, load, { preview, mode }).catch(() => 'not-ready' as const);
      if (typeof path === 'string') {
        if (i > best.legs.length || i === best.legs.length && best.failure !== 'not-ready')
          best = { stops: stops.slice(), legs: legs.slice(), failure: path };
        if (path === 'off-road') return false;
        continue;
      }
      const { x, z, heading } = path.curb;
      stops.push(stop.civic ? stop : { ...stop, accepted: { x, z, heading } });
      legs.push(path);
      if (await visit(await load(stop.area), path.end)) return true;
      stops.pop(); legs.pop();
    }
    return false;
  }
  try {
    return await visit(map, at) ? { stops, legs } : best;
  } catch {
    return { stops, legs, failure: 'not-ready' };
  }
}
