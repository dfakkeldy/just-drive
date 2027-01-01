import { AREAS, validateAreaManifest } from '../area';
import { buildingSites, type Building } from '../buildings';
import { filterCanalLockBuildings } from '../canal-lock';
import { creignishHallReplaceBuildings } from '../creignish-hall-data';
import { applyPropertyLookPack, type AreaPropertyLooks } from '../property-looks-apply';
import { TroyTrailheadSite } from '../troy-trailhead';
import type { Road } from '../roads';
import type { Manifest } from '../terrain';
import { areaPlaces, churchPlaces, homePlaces, placesFor, westBayPlaces, placePosition, type Place } from '../places';
import { cabNetwork, CURB_REACH } from './route';
import type { TripMap } from './trip';
import type { Destination } from './ui';

export const cabAreas = AREAS.filter(a => a.id !== 'fixture');
type RoadData = { roads: Road[]; bridgeSpans?: Road[]; houses?: ReturnType<typeof cansoHouses> };
type Fit = (area: string, manifest: Manifest, roads: Road[]) => void | Promise<void>;

// The row of houses on Highway 19 affects the ETA from Judique. Count
// properties as the modern Canso scene does, including changes of use.
export function cansoHouses([e, n]: Manifest['village'], buildings: Building[], looks: AreaPropertyLooks) {
  const kept = creignishHallReplaceBuildings(filterCanalLockBuildings(buildings));
  return buildingSites(applyPropertyLookPack(looks, kept)?.buildings ?? kept)
    .map(b => ({ id: b.buildingId ?? b.id, x: b.x - e, z: n - b.y, kind: b.kind }));
}

// No scene, terrain or vehicles from the other map. Rebuild the live leg
// against the game's own roads when the map actually opens.
export function remoteMap(area: string, m: Manifest, data: RoadData): TripMap {
  const { village, mid, playableExtension: ext } = m, [e, n] = village;
  if (!mid || ![...mid, e, n].every(Number.isFinite)) throw Error('Missing map bounds');
  const local = ([a, b]: [number, number]): [number, number] => [a - e, n - b];
  const site = TroyTrailheadSite.forArea(area, village, mid);
  const roads = site ? data.roads.concat(site.added.filter(a => !data.roads.some(r => r.id === a.id))) : data.roads;
  const lines = roads.map(r => ({ ...r, pts: (r.openRange ? r.pts.slice(...r.openRange) : r.pts).map(local),
    tourRoute: r.tourRoute && { ...r.tourRoute, pts: r.tourRoute.pts.map(local) } }));
  const spans = [...roads.filter(r => r.bridge), ...data.bridgeSpans ?? []];
  const net = cabNetwork(lines, [mid[0] - e + 120, n - mid[3] + 120, mid[2] - e - 120, n - mid[1] - 120],
    ext ? [ext[0] - e, n - ext[3], ext[2] - e, n - ext[1]] : null, data.houses, onDeck(spans.map(r => ({ ...r, pts: r.pts.map(local) }))));
  return { area, village, mid, net };
}

export function onDeck(runs: readonly { pts: readonly (readonly [number, number])[]; halfWidth: number }[]) {
  return (x: number, z: number) => runs.some(r => r.pts.some((b, i) => {
    if (!i) return false;
    const a = r.pts[i - 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < r.halfWidth + 1;
  }));
}

export function mapLoader(current: TripMap, fit: Fit) {
  const cache = new Map([[current.area, Promise.resolve(current)]]);
  async function read(id: string) {
    const area = cabAreas.find(a => a.id === id);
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
    const looks = import.meta.glob<AreaPropertyLooks>('../property-looks/cansocauseway.json', { import: 'default' });
    const [data, houses] = await Promise.all([
      json(m.roads.file) as Promise<RoadData>,
      id === 'cansocauseway' && m.buildings
        ? Promise.all([json(m.buildings.file), looks['../property-looks/cansocauseway.json']()])
          .then(([survey, pack]) => cansoHouses(m.village, survey.buildings, pack))
        : undefined,
    ]);
    data.houses = houses;
    await fit(id, m, data.roads);
    return remoteMap(id, m, data);
  }
  return (id: string) => {
    let pending = cache.get(id);
    if (!pending) {
      pending = read(id).catch(error => { cache.delete(id); throw error; });
      cache.set(id, pending);
    }
    return pending;
  };
}

export function mapPlaces({ area, village }: TripMap): Place[] {
  if (area === 'mabou') return placesFor(village);
  if (area === 'westbay') return westBayPlaces();
  return [...(area === 'judique' ? [...homePlaces(), ...churchPlaces()] : []), ...areaPlaces(area)];
}

export function destinations(map: TripMap, places: readonly Place[]): Destination[] {
  const out: Destination[] = [], { graph } = map.net;
  for (const p of places) {
    if (p.trip || p.mission) continue;
    const at = p.spawn ?? p, q = placePosition(at, map.village);
    out.push({ kind: 'place', name: p.name, ...q, reach: Math.max(CURB_REACH, (p.radius ?? 0) + 40) });
  }
  const streets = new Map<string, { length: number; best: number; x: number; z: number }>();
  for (const e of graph.edges) {
    if (!e.roadName || e.kind === 4 || e.wrongWay || e.id > e.twin && !graph.edges[e.twin].wrongWay || e.bridge || e.length < 24) continue;
    const row = streets.get(e.roadName) ?? { length: 0, best: -1, x: 0, z: 0 }, m = e.pts[e.pts.length >> 1];
    // The middle of the longest piece in the town, or anywhere when the street is not in the town.
    const value = e.length - Math.hypot(m[0], m[1]) * .2;
    if (row.best < 0 || value > row.length) { row.length = value; row.best = e.id; [row.x, row.z] = m; }
    streets.set(e.roadName, row);
  }
  for (const [name, s] of [...streets].sort((a, b) => a[0].localeCompare(b[0]))) out.push({ kind: 'street', name, x: s.x, z: s.z });
  for (const n of graph.nodes) {
    const names = [...new Set(n.outEdges.filter(id => graph.edges[id].kind !== 4).map(id => graph.edges[id].roadName).filter((q): q is string => !!q))].sort();
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) out.push({ kind: 'corner', name: `${names[i]} at ${names[j]}`, x: n.x, z: n.z });
  }
  return out;
}
