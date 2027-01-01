import { AREAS, readServedAreaBoxes, validateAreaManifest } from '../area';
import { TroyTrailheadSite } from '../troy-trailhead';
import type { Road } from '../roads';
import type { Manifest } from '../terrain';
import { areaPlaces, churchPlaces, homePlaces, placesFor, westBayPlaces, placePosition, type Place } from '../places';
import { resolveObservedSigns, type ObservedRoadSign } from '../road-signs';
import { signedNetwork } from '../speed-signs';
import { siteEntrances } from './approaches';
import { CURB_REACH } from './route';
import type { TripMap } from './trip';
import type { Destination } from './ui';

export const cabAreas = AREAS.filter(a => a.id !== 'fixture');
type RoadData = { roads: Road[]; bridgeSpans?: Road[] };
type Entries = readonly ObservedRoadSign[] | undefined;
type Fit = (area: string, manifest: Manifest, roads: Road[]) => Entries | Promise<Entries>;

// No scene, terrain or vehicles from the other map. Rebuild the live leg
// against the game's own roads when the map actually opens.
export function remoteMap(area: string, m: Manifest, data: RoadData, entries?: Entries): TripMap {
  const { village, mid } = m, [e, n] = village;
  if (!mid || ![...mid, e, n].every(Number.isFinite)) throw Error('Missing map bounds');
  const local = ([a, b]: [number, number]): [number, number] => [a - e, n - b];
  const site = TroyTrailheadSite.forArea(area, village, mid);
  const roads = site ? data.roads.concat(site.added.filter(a => !data.roads.some(r => r.id === a.id))) : data.roads;
  const lines = roads.map(r => ({ ...r, pts: (r.openRange ? r.pts.slice(...r.openRange) : r.pts).map(local),
    tourRoute: r.tourRoute && { ...r.tourRoute, pts: r.tourRoute.pts.map(local) } }));
  const spans = [...roads.filter(r => r.bridge), ...data.bridgeSpans ?? []];
  // A remote trip has no terrain or render grid. Only test roads whose
  // bounding boxes touch the proposed sign. The verge test itself is shared.
  const boxes = lines.map(road => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const [x,z] of road.pts) {
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,z); bottom = Math.max(bottom,z);
    }
    return { road, left, right, top, bottom };
  });
  const net = signedNetwork({
    roads: lines, bridgeRuns: () => spans.map(r => ({ ...r, pts: r.pts.map(local) })),
    forEachNearbySegment(x, z, reach, visit) {
      for (const {road, left, right, top, bottom} of boxes) {
        const r = reach + road.halfWidth;
        if (x+r < left || x-r > right || z+r < top || z-r > bottom) continue;
        for (let i=1; i<road.pts.length; i++) visit(road, i-1);
      }
    },
  }, m, resolveObservedSigns(lines, village, true, entries));
  return { area, village, mid, net };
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
    const data: RoadData = await json(m.roads.file);
    const entries = await fit(id, m, data.roads);
    return remoteMap(id, m, data, entries);
  }
  const load = (id: string) => {
    let pending = cache.get(id);
    if (!pending) {
      pending = read(id).catch(error => { cache.delete(id); throw error; });
      cache.set(id, pending);
    }
    return pending;
  };
  // An empty pin should cost at most the small manifests before we know
  // which other road packs cover it. Reuse maps already in memory.
  const boxes = async () => {
    const served = cache.size < cabAreas.length ? await readServedAreaBoxes(current.area, current.mid) : [];
    const result = new Map<string, readonly number[]>(served.map(a => [a.id, a.box]));
    for (const [id, pending] of cache) {
      const map = await pending.catch(() => null);
      if (map) result.set(id, map.mid);
    }
    return result;
  };
  return Object.assign(load, { boxes });
}

export function mapPlaces({ area, village }: TripMap): Place[] {
  if (area === 'mabou') return placesFor(village);
  if (area === 'westbay') return westBayPlaces();
  return [...(area === 'judique' ? [...homePlaces(), ...churchPlaces()] : []), ...areaPlaces(area)];
}

export function menuStop(d: Destination, area: string, label = d.entrance ? d.name : d.name + (d.detail ?? '')) {
  const site = d.entrance && siteEntrances.find(a => a.area === area && a.street === d.street);
  return { area, label, east: site?.east, north: site?.north, x: d.x, z: d.z, reach: d.reach, junction: d.junction,
    street: d.kind === 'street' ? d.name : d.street, entrance: d.entrance };
}

export function destinations(map: TripMap, places: readonly Place[]): Destination[] {
  const out: Destination[] = [], { graph } = map.net;
  for (const p of places) {
    if (p.trip || p.mission) continue;
    const at = p.spawn ?? p, q = placePosition(at, map.village);
    const access = siteEntrances.find(a => a.area === map.area && a.id === p.id && a.east === at.e && a.north === at.n);
    const entrance = access && placePosition(access, map.village);
    const detail = access && ' · entrance on ' + access.street + ' · about ' + Math.round(Math.hypot(at.e - access.e, at.n - access.n)) + ' m straight to site';
    out.push({ kind: 'place', name: p.name, ...q, street: access?.street, entrance, detail, reach: access?.reach ?? Math.max(CURB_REACH, (p.radius ?? 0) + 40) });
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
  for (const [name, s] of [...streets].sort((a, b) => a[0].localeCompare(b[0]))) {
    // West Bay includes two distant roads with this name. Keep both choices.
    const west = map.area === 'westbay' && name === 'Cameron Mountain Road' &&
      graph.edges.find(e => e.roadName === name && !e.wrongWay && !e.bridge &&
        graph.nodes[e.from].outEdges.some(i => graph.edges[i].roadName === 'Highway 105'));
    const split = west && Math.hypot(s.x - west.pts[0][0], s.z - west.pts[0][1]) > 10000;
    if (split) {
      const [x, z] = west.pts[west.pts.length >> 1];
      out.push({ kind: 'street', name, x, z, detail: ' · near Highway 105' });
    }
    out.push({ kind: 'street', name, x: s.x, z: s.z, detail: split ? ' · eastern section' : undefined });
  }
  for (const n of graph.nodes) {
    const names = [...new Set(n.outEdges.filter(id => graph.edges[id].kind !== 4).map(id => graph.edges[id].roadName).filter((q): q is string => !!q))].sort();
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) out.push({ kind: 'corner', junction: [names[i], names[j]], name: `${names[i]} at ${names[j]}`, x: n.x, z: n.z });
  }
  return out;
}
