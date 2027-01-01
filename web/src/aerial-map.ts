import { Vector3, type PerspectiveCamera } from 'three';
import { MapCamera, type MapArea, type Pixel } from './map-camera';
import { insidePlayable } from './playable-bounds';
import { AerialLabels } from './aerial-labels';
import { drivable, type Place } from './places';
import type { Roads, RoadHit } from './roads';
import type { Terrain } from './terrain';

type Traveller = { x: number; z: number; heading: number };
const distance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);
const point = (e: MouseEvent) => ({ x: e.clientX, y: e.clientY });

const CSS = `
body.aerialMap > [inert]:not(#c,#gameError),body.aerialMap #gear{opacity:0!important}
#bigMap.aerial{background:transparent;grid-template-rows:auto minmax(0,1fr);padding:0;--edge:12px;--glass:#10242bee;--rim:1px solid #effffb55;--shade:0 2px 12px #081c2540}
#bigMap.aerial header{position:relative;z-index:2;background:none;border:0;gap:6px;padding:calc(var(--edge) + var(--safe-top,env(safe-area-inset-top,0px))) calc(var(--edge) + env(safe-area-inset-right,0px)) 0 calc(var(--edge) + env(safe-area-inset-left,0px));pointer-events:none}
#bigMap.aerial :is(h2,#mapZoomIn,#mapZoomOut,#bigMapCanvas,#mapLegend),#bigMap:not(.aerial) #aerial{display:none}
#bigMap.aerial button{pointer-events:auto;background:var(--glass);border:var(--rim);box-shadow:var(--shade);border-radius:12px;font:600 14px system-ui;flex:none}
#bigMap.aerial button:hover{background:#23474c}
#bigMap.aerial #mapLabels[aria-pressed=true]{background:#d6efdf;color:#153a38}
#bigMap:not(.aerial) #mapLabels{display:none}
@media(max-width:380px){#bigMap.aerial header{gap:4px}#bigMap.aerial header button{padding-inline:6px!important;font-size:12px!important}}
#bigMap.aerial #mapClose{margin-left:auto}
#bigMap.aerial #mapStage{position:static}
#bigMap.aerial :is(#mapCard,#mapIndex){z-index:3;top:calc(70px + var(--safe-top,env(safe-area-inset-top,0px)));max-height:calc(100% - 86px - var(--safe-top,env(safe-area-inset-top,0px)) - env(safe-area-inset-bottom,0px));right:calc(var(--edge) + env(safe-area-inset-right,0px));max-width:calc(100% - 24px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px))}
#aerial,#aerialLand{position:absolute;inset:0}
#aerialLand{touch-action:none;cursor:grab;user-select:none;-webkit-touch-callout:none}
#aerialLand:active{cursor:grabbing}
#aerialTools{position:absolute;right:calc(var(--edge) + env(safe-area-inset-right,0px));bottom:calc(var(--edge) + env(safe-area-inset-bottom,0px));display:grid;gap:6px}
#bigMap #aerialTools button{display:grid;place-items:center;width:46px;height:46px;min-height:44px;padding:0}
#aerialTools svg{display:block;width:24px;height:24px}
#bigMap #aerialTools .mapZoom{font:400 24px system-ui}
#aerialFoot{position:absolute;left:calc(var(--edge) + env(safe-area-inset-left,0px));bottom:calc(var(--edge) + env(safe-area-inset-bottom,0px));max-width:calc(100% - 106px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px));pointer-events:none;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
#aerialFoot span{box-shadow:var(--shade);background:var(--glass);font:500 12px/1.4 system-ui;border-radius:9px;padding:7px 10px}
#aerialScale{text-align:center;font-variant-numeric:tabular-nums}
#aerialScale:after{content:'';display:block;border:solid currentColor;border-width:0 1.5px 1.5px;height:4px}
#aerialHere{position:absolute;pointer-events:none;width:22px;height:22px;left:-11px;top:-11px;filter:drop-shadow(0 1px 3px #062134aa)}
@media(max-height:350px){#aerialTools{grid-template-columns:repeat(2,46px)}#aerialFoot{max-width:50%}}
@media(max-width:540px),(max-height:410px){#bigMap.aerial{--edge:8px}#bigMap.aerial header button{font-size:13px;min-height:44px;padding:6px 10px}#aerialFoot{display:grid;justify-items:start}}
`;

/** The game keeps rendering its world. Only the map receives input while it owns the camera. */
export class AerialMap {
  readonly view: MapCamera;
  active = false;
  private readonly labels: AerialLabels;
  private readonly north: SVGElement;
  private readonly tilt: HTMLButtonElement;
  private readonly scale: HTMLElement;
  private readonly marker: SVGElement;

  private readonly fingers = new Map<number, Pixel>();
  private tap?: Pixel & { time: number };
  private down?: Pixel;
  private turn = false;
  private readonly pin = new Vector3();

  constructor(private root: HTMLElement, private terrain: Terrain, private roads: Roads, area: MapArea,
              private traveller: () => Traveller, private select: (hit: RoadHit | null, pin: { x: number; z: number }) => void,
              places: readonly Place[], private openPlace: (place: Place) => void) {
    this.view = new MapCamera(terrain, area);
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    this.labels = new AerialLabels(terrain, roads, places);
    const toggle = document.createElement('button');
    toggle.id = 'mapLabels'; toggle.textContent = 'Labels'; toggle.setAttribute('aria-pressed', 'true');
    toggle.onclick = () => {
      this.labels.canvas.hidden = !this.labels.canvas.hidden;
      toggle.setAttribute('aria-pressed', String(!this.labels.canvas.hidden));
    };
    root.querySelector('#mapPlacesToggle')!.after(toggle);
    const a = document.createElement('div');
    a.id = 'aerial';
    a.innerHTML = `
      <div id="aerialLand" aria-label="Aerial map" aria-describedby="aerialHint"></div>
      <svg id="aerialHere" viewBox="0 0 24 24" aria-label="You are here"><path d="M12 2 22 22 12 18 2 22Z" fill="#168bff" stroke="white" stroke-width="2" stroke-linejoin="round"/></svg>
      <div id="aerialTools">
        <button id="mapNorth" aria-label="Face north" title="Face north"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff876d" d="M12 0 18 12H6Z"/><path fill="#e8f2eb" d="M12 24 18 12H6Z"/></svg></button>
        <button id="mapTilt" title="Tilt or look straight down">3D</button>
        <button id="mapLocate" aria-label="Back above you" title="Back above you"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/><circle cx="12" cy="12" r="2.5" fill="#5fbaff" stroke="none"/></svg></button>
        <button class="mapZoom" aria-label="Zoom in">+</button><button class="mapZoom" aria-label="Zoom out">−</button>
      </div>
      <div id="aerialFoot"><span id="aerialScale"></span><span id="aerialHint"></span></div>`;
    root.querySelector('#mapStage')!.prepend(a);
    this.north = a.querySelector('#mapNorth svg')!;
    this.tilt = a.querySelector('#mapTilt')!;
    this.marker = a.querySelector('#aerialHere')!;
    this.scale = a.querySelector('#aerialScale')!;
    a.querySelector('#aerialLand')!.after(this.labels.canvas);
    const touch = !!document.getElementById('tcGo') || matchMedia('(pointer: coarse)').matches;
    a.querySelector('#aerialHint')!.textContent = touch
      ? 'Pinch to zoom · Slide two fingers to tilt · Double-tap a road'
      : 'Scroll to zoom · Right-drag to tilt and rotate · Double-click a road';
    a.querySelector('#mapNorth')!.addEventListener('click', () => this.view.orbit(-this.view.bearing, 0));
    this.tilt.onclick = () => this.view.orbit(0, this.view.tilt ? -this.view.tilt : Math.PI / 4);
    a.querySelector('#mapLocate')!.addEventListener('click', () => this.view.reset(traveller()));
    a.querySelectorAll('.mapZoom').forEach((b, i) => b.addEventListener('click', () => this.view.zoom(i ? 1 / 1.6 : 1.6)));
    this.input(a.querySelector('#aerialLand')!);
  }

  show(on: boolean): void {
    this.active = on;
    this.root.classList.toggle('aerial', on);
    document.body.classList.toggle('aerialMap', on);
    this.root.querySelector('#mapWhole')!.textContent = on ? 'Road map' : 'Whole area';
    this.fingers.clear(); this.tap = this.down = undefined;
  }

  key(code: string): boolean {
    if (!this.active) return false;
    const v = this.view, x = innerWidth / 2, y = innerHeight / 2;
    switch (code) {
      case 'Equal': case 'NumpadAdd': v.zoom(1.5); break;
      case 'Minus': case 'NumpadSubtract': v.zoom(1 / 1.5); break;
      case 'ArrowUp': v.pan({ x, y }, { x, y: y + 48 }); break;
      case 'ArrowDown': v.pan({ x, y }, { x, y: y - 48 }); break;
      case 'ArrowLeft': v.pan({ x, y }, { x: x + 48, y }); break;
      case 'ArrowRight': v.pan({ x, y }, { x: x - 48, y }); break;
      default: return false;
    }
    return true;
  }

  frame(camera: PerspectiveCamera, dt: number): void {
    if (!this.active) return;
    const v = this.view;
    v.frame(camera, innerWidth, innerHeight, dt);
    camera.updateMatrixWorld();
    const t = this.traveller();
    this.pin.set(t.x, Math.max(this.terrain.seaLevel, this.terrain.heightAt(t.x, t.z) ?? 0), t.z).project(camera);
    this.labels.draw(camera, v, this.pin);
    this.marker.style.display = v.metresPerPixel < .12 || Math.max(Math.abs(this.pin.x), Math.abs(this.pin.y), Math.abs(this.pin.z)) > 1 ? 'none' : '';
    this.marker.style.transform = `translate(${(1 + this.pin.x) * innerWidth / 2}px,${(1 - this.pin.y) * innerHeight / 2}px) rotate(${t.heading - v.bearing}rad)`;
    this.north.style.transform = `rotate(${-v.bearing}rad)`;
    const tilt = v.tilt ? '2D' : '3D';
    if (this.tilt.textContent !== tilt) this.tilt.textContent = tilt;
    const span = 100 * v.metresPerPixel, unit = 10 ** Math.floor(Math.log10(span));
    const metres = unit * (span >= unit * 5 ? 5 : span >= unit * 2 ? 2 : 1);
    const label = metres >= 1000 ? metres / 1000 + ' km' : metres + ' m';
    if (this.scale.textContent !== label) this.scale.textContent = label;
    this.scale.style.width = metres / v.metresPerPixel + 'px';
  }

  private road(p: Pixel): void {
    const v = this.view, { bounds, boundsExtension } = v.area;
    const { x, z } = v.pick(p);
    const hit = this.roads.nearest(x, z, Math.min(45, 8 + 12 * v.metresPerPixel), drivable);
    this.select(hit && insidePlayable(hit.x, hit.z, bounds, boundsExtension) ? hit : null, { x, z });
  }

  private input(land: HTMLElement): void {
    const v = this.view, fingers = this.fingers;
    land.oncontextmenu = e => e.preventDefault();
    land.addEventListener('wheel', e => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
      v.zoom(Math.exp(-Math.max(-160, Math.min(160, delta)) * .0035), point(e));
    }, { passive: false });
    land.onpointerdown = e => {
      if (fingers.size >= 2) return;
      e.preventDefault();
      land.style.cursor = '';
      land.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, point(e));
      this.turn = e.button !== 0 || e.ctrlKey || e.shiftKey;
      this.down = fingers.size === 1 && !this.turn ? point(e) : undefined;
      if (!this.down) this.tap = undefined;
    };
    land.onpointermove = e => {
      const old = fingers.get(e.pointerId);
      if (!old) {
        if (e.pointerType === 'mouse') land.style.cursor = this.labels.pick(point(e)) ? 'pointer' : '';
        return;
      }
      const p = point(e), dx = p.x - old.x, dy = p.y - old.y;
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      if (this.down && distance(p, this.down) > 5) this.down = this.tap = undefined;
      if (other) {
        const from = distance(old, other), to = distance(p, other);
        if (from > 8 && to > 8) {
          const angle = (a: Pixel) => Math.atan2(a.y - other.y, a.x - other.x);
          v.zoom(to / from, { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }, true);
          v.orbit(angle(old) - angle(p), -dy * .003);
        }
      } else if (this.turn) v.orbit(-dx * .006, -dy * .006);
      else v.pan(old, p);
      fingers.set(e.pointerId, p);
    };
    land.onpointerup = e => {
      if (!fingers.delete(e.pointerId) || !this.down) return;
      const p = point(e);
      const place = this.labels.pick(p);
      if (place) {
        this.tap = undefined;
        this.openPlace(place);
      } else if (this.tap && e.timeStamp - this.tap.time < 420 && distance(p, this.tap) < 18) {
        this.tap = undefined;
        this.road(p);
      } else this.tap = { ...p, time: e.timeStamp };
      this.down = undefined;
    };
    land.onpointercancel = land.onlostpointercapture = e => {
      if (fingers.delete(e.pointerId)) this.down = this.tap = undefined;
    };
  }
}
