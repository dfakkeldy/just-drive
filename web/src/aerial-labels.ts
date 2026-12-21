import { Vector3, type PerspectiveCamera } from 'three';
import { drivable, mapRank, placePosition, type Place } from './places';
import { insidePlayable } from './playable-bounds';
import type { MapCamera, Pixel } from './map-camera';
import type { Roads } from './roads';
import type { Terrain } from './terrain';

/** The same roads and places as the chart, projected into the live view. */
export class AerialLabels {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private ranked: Place[] = [];
  private readonly labels: { place: Place; x: number; y: number; w: number }[] = [];
  private readonly point = new Vector3();
  private previous = '';
  private sampling = false;
  private lines?: { kind: number; points: Vector3[] }[];

  constructor(private terrain: Terrain, private roads: Roads, private places: readonly Place[]) {
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  }

  pick({ x, y }: Pixel): Place | undefined {
    if (this.canvas.hidden) return;
    return this.labels.find(l => Math.abs(l.y - y) <= 16 && x >= l.x - 10 && x <= l.x + l.w)?.place;
  }

  private ground(x: number, z: number): number {
    return Math.max(this.terrain.seaLevel, this.terrain.bareHeightAt(x, z) ?? 0);
  }

  draw(camera: PerspectiveCamera, view: MapCamera, here: Vector3): void {
    if (this.canvas.hidden) return;
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 2);
    const key = [w, h, dpr, this.places.length, view.bearing, view.tilt, view.distance, ...view.eye.toArray(), here.x, here.y, this.terrain.pending === 0].join();
    if (key === this.previous) return;
    this.previous = key;
    const g = this.ctx, p = this.point;
    if (this.canvas.width !== Math.round(w * dpr)) this.canvas.width = Math.round(w * dpr);
    if (this.canvas.height !== Math.round(h * dpr)) this.canvas.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    // Fade in road lines as the real pavement shrinks to a pixel. Sample once per overview.
    if (view.metresPerPixel > 3) {
      const { bounds, boundsExtension } = view.area;
      // Replace coarse heights once the overview has finished streaming.
      if (this.sampling && !this.terrain.pending) this.lines = undefined;
      this.sampling = this.terrain.pending > 0;
      this.lines ??= this.roads.roads.filter(drivable).map(({ kind, pts }) => ({
        kind, points: pts.filter((_, i) => i % 10 === 0 || i === pts.length - 1)
          .map(([x, z]) => new Vector3(x, this.ground(x, z), z)),
      }));
      g.globalAlpha = Math.min(.85, (view.metresPerPixel - 3) * .18);
      g.lineJoin = 'round';
      for (const kind of [3, 2, 1]) {
        g.beginPath();
        for (const line of this.lines) {
          if (line.kind !== kind) continue;
          let start = true;
          for (const q of line.points) {
            p.copy(q).project(camera);
            if (Math.abs(p.z) > 1 || !insidePlayable(q.x, q.z, bounds, boundsExtension)) { start = true; continue; }
            const x = (1 + p.x) * w / 2, y = (1 - p.y) * h / 2;
            if (start) g.moveTo(x, y); else g.lineTo(x, y);
            start = false;
          }
        }
        g.lineWidth = kind === 1 ? 2.5 : 1.25;
        g.strokeStyle = kind === 1 ? '#ffd180' : kind === 2 ? '#fff' : '#dcc8a9';
        g.stroke();
      }
      g.globalAlpha = 1;
    } else this.lines = undefined;
    this.labels.length = 0;
    g.font = '600 13px system-ui'; g.textBaseline = 'middle';
    const carX = (1 + here.x) * w / 2, carY = (1 - here.y) * h / 2;
    if (this.ranked.length !== this.places.length) this.ranked = [...this.places].sort((a, b) => mapRank(a) - mapRank(b));
    for (const place of this.ranked) {
      const pos = placePosition(place, this.terrain.manifest.village);
      p.set(pos.x, this.ground(pos.x, pos.z), pos.z).project(camera);
      const x = (1 + p.x) * w / 2, width = g.measureText(place.name).width + 24;
      let y = (1 - p.y) * h / 2;
      if (Math.abs(y - carY) < 30 && x < carX + 24 && x + width > carX - 16) y = carY - 32;
      if (Math.abs(p.z) > 1 || x < 14 || x + width > w - 12 || y < 82 || y > h - 80 ||
          x + width > w - 80 && y > h - 280 ||
          this.labels.some(l => Math.abs(y - l.y) < 34 && x < l.x + l.w + 16 && l.x < x + width + 16)) continue;
      this.labels.push({ place, x, y, w: width });
      g.fillStyle = '#0e2531dc'; g.beginPath(); g.roundRect(x - 10, y - 13, width + 10, 26, 13); g.fill();
      g.fillStyle = '#ffdb91'; g.beginPath(); g.arc(x + 2, y, 3.5, 0, 2 * Math.PI); g.fill();
      g.fillStyle = '#fff'; g.fillText(place.name, x + 12, y);
    }
  }
}
