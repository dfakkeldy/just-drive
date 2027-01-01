import { AREAS, validateAreaManifest } from './area';
import type { Road } from './roads';
import type { Manifest } from './terrain';

export type RoadData = { roads: Road[]; bridgeSpans?: Road[] };

export async function readMapRoads(id: string) {
  const area = AREAS.find(a => a.id === id && a.id !== 'fixture');
  if (!area) throw Error('Unknown area');
  const base = import.meta.env.BASE_URL + area.base;
  async function json(file: string) {
    const response = await fetch(base + '/' + file, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('Map unavailable');
    return response.json();
  }
  const m: Manifest = await json('manifest.json');
  validateAreaManifest(area, m);
  if (!m.roads) throw Error('Missing roads');
  const data: RoadData = await json(m.roads.file);
  return { m, data };
}
