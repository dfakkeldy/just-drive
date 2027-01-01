import { civicStop, searchCivics, type Civic, type CivicIndex } from '../civics';
import { findTrip, type CabMode, type MapLoader, type Path, type TripMap, type TripStop } from './trip';
import type { NoRoute } from './route';

export type Field = TripStop & { civic?: Civic };
export interface RidePreview { stops: TripStop[]; legs: Path[]; failure?: NoRoute }
type Start = { x: number; z: number; heading: number; speed?: number };

/** Try all copies of the same civic point. A good approach may be a dead end for
 * the following leg. Never substitute a different point with a similar name. */
export async function previewRide(map: TripMap, at: Start, half: number, load: MapLoader, fields: readonly Field[],
  indexes: readonly CivicIndex[], mode: CabMode, current: () => boolean): Promise<RidePreview> {
  const stops: TripStop[] = [], legs: Path[] = [];
  let best: RidePreview = { stops: [], legs: [], failure: 'not-connected' };
  const tried = new Set<string>();
  async function visit(start: TripMap, pose: Start): Promise<boolean> {
    const i = legs.length, field = fields[i];
    if (!field) return true;
    const key = [i, start.area, pose.x, pose.z, pose.heading].join('/');
    if (tried.has(key)) return false;
    tried.add(key);
    const copies = [field];
    if (field.civic) {
      const { number, id } = field.civic;
      for (const index of indexes) {
        if (index.area === field.area || !index.has(id)) continue;
        const [point] = searchCivics([index], number, undefined, p => p.id === id);
        if (point) copies.push({ ...civicStop(point), label: field.label });
      }
      copies.sort((a, b) => Number(b.area === start.area) - Number(a.area === start.area));
    }
    for (const stop of copies) {
      if (!current()) return false;
      const path = await findTrip(start, pose, stop, half, load, true).catch(() => 'not-ready' as const);
      if (typeof path === 'string') {
        if (i > best.legs.length || i === best.legs.length && best.failure !== 'not-ready')
          best = { stops: stops.slice(), legs: legs.slice(), failure: path };
        continue;
      }
      stops.push(stop); legs.push(path);
      if (await visit(await load(stop.area), path.curb)) return true;
      stops.pop(); legs.pop();
    }
    return false;
  }
  const pose = mode === 'crazy' ? { x: at.x, z: at.z, heading: at.heading } : at;
  return await visit(map, pose) ? { stops, legs } : best;
}
