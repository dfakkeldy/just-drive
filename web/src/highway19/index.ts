import * as THREE from 'three';
import type { Roads } from '../roads';
import type { Terrain } from '../terrain';
import type { Trees } from '../trees';
import { corridor, lane, villageKilometre } from './stretch';
import { villageGrove } from './grove';
import { dressTraffic } from './traffic';
import type { AmbientTraffic } from '../ambient-traffic';
import { cockpit } from './cabin';
import { pave } from './pavement';

export function prepare(params: URLSearchParams, roads: Roads, terrain: Terrain, trees: Trees | null) {
  const kilometre = villageKilometre(roads.roads);
  if (!kilometre) return null;
  const inside = corridor(kilometre);
  const start = !['at', 'driveAt', 'start', 'road', 'cam', 'shot'].some(key => params.has(key));
  const reverse = params.get('astra') === 'highway19-back';
  if (start) {
    const p = lane(kilometre, reverse ? 1000 : 0, reverse);
    const [e, n] = terrain.manifest.village;
    params.set('driveAt', [e + p.x, n - p.z, THREE.MathUtils.radToDeg(p.heading)].join(','));
  }
  if (!params.has('view')) params.set('view', 'seat');
  if (trees) trees.grove = villageGrove(terrain.low, inside);
  pave(terrain, kilometre);
  return { inside, cockpit, traffic: (cars: AmbientTraffic) => dressTraffic(cars, kilometre, start, reverse) };
}
