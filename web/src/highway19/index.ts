import * as THREE from 'three';
import type { Roads } from '../roads';
import type { Terrain } from '../terrain';
import type { Trees } from '../trees';
import { corridor, lane, villageKilometre } from './stretch';
import { villageGrove } from './grove';
import { dressTraffic } from './traffic';
import type { AmbientTraffic } from '../ambient-traffic';
import { cockpit } from './cabin';
import { Sprint } from './sprint';
import { pave } from './pavement';

export function prepare(params: URLSearchParams, roads: Roads, terrain: Terrain, trees: Trees | null, poster: boolean, touch: boolean, hud: boolean, crash: boolean) {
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
  if (!poster && trees) trees.grove = villageGrove(terrain.low, inside);
  if (!poster) pave(terrain, kilometre);
  const gt = (crash || params.get('race') === '1') && params.get('vehicle') === 'car';
  const sprint = gt && !crash && start ? new Sprint(kilometre, reverse, touch, hud) : null;
  if (hud) {
    const panel = document.getElementById('settings');
    const button = document.createElement('button');
    button.type = 'button'; button.id = 'chooseSprint';
    button.style.cssText = 'display:block;width:100%;margin-top:12px;padding:10px 6px;min-height:48px;border:1px solid #dc9e63;background:var(--panel-solid);color:var(--ink);border-radius:6px;cursor:pointer;font:600 14px var(--text)';
    button.textContent = gt && !crash ? 'Return to the touring car' : 'Race the Mabou GT · 1 km';
    const launch = (race: boolean, back: boolean) => {
      const url = new URL(location.href);
      for (const k of ['at','driveAt','start','road','shot','cam','car','trailer','crash']) url.searchParams.delete(k);
      url.searchParams.set('vehicle', 'car');
      url.searchParams.set('astra', back ? 'highway19-back' : 'highway19');
      if (race) url.searchParams.set('race', '1'); else url.searchParams.delete('race');
      location.href = url.href;
    };
    button.addEventListener('click', () => launch(!gt || crash, reverse));
    const anchor = document.getElementById('startOver');
    panel?.insertBefore(button, anchor);
    if (gt && !crash) {
      const turn = button.cloneNode(false) as HTMLButtonElement;
      turn.id = 'reverseSprint';
      turn.textContent = 'Race the other direction';
      turn.addEventListener('click', () => launch(true, !reverse));
      panel?.insertBefore(turn, anchor);
    }
  }
  return { gt, sprint, inside, cockpit, traffic: (cars: AmbientTraffic) => dressTraffic(cars, kilometre, start, reverse) };
}
