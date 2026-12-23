import type { SceneRoad } from '../road-scene-rules';
import type { Vehicle } from '../vehicle';
import { lane } from './stretch';

const seconds = (t: number) => t.toFixed(2) + ' s';

/** A standing start. Score by simulated time, so a pause, replay or slow screen never advances the clock. */
export class Sprint {
  readonly start;
  readonly key: string;
  private readonly point = {x:0, z:0, heading:0};
  private lastX: number;
  private lastZ: number;
  private placement = -1;
  state: 'ready' | 'running' | 'finish' | 'invalid' = 'ready';
  distance = 0;
  elapsed = 0;
  peak = 0;
  slide = 0;
  best = Infinity;
  private panel?: HTMLElement;
  private status?: HTMLElement;
  private time?: HTMLElement;
  private bar?: HTMLElement;

  constructor(private road: SceneRoad, private reverse: boolean, private touch: boolean, hud: boolean) {
    this.start = lane(road, reverse ? 1000 : 0, reverse);
    this.key = 'mmm.sprint19.' + (reverse ? 'west' : 'east');
    try {
      const best = Number(localStorage.getItem(this.key));
      if (best > 0 && Number.isFinite(best)) this.best = best;
    } catch { /* Session best only. */ }
    this.lastX = this.start.x; this.lastZ = this.start.z;
    if (!hud) return;
    const panel = this.panel = document.createElement('div');
    panel.id = 'sprint19'; panel.hidden = true;
    const style = document.createElement('style');
    style.textContent = `
      #sprint19 {position:fixed;z-index:3;pointer-events:none;top:calc(var(--safe-top,0px) + 84px);
        left:50%;transform:translateX(-50%);color:#fff;border-radius:6px;background:#0b1520eb;overflow:hidden;
        font:600 12px/1.4 ui-monospace,monospace;text-align:center;padding:6px 12px;white-space:nowrap}
      @media(min-width:1210px){body:not(.tcOn) #sprint19{top:12px}}
      @media(max-width:620px),(max-height:490px){#sprint19{font-size:10px;padding:4px 8px}}
      body.tcOn #sprint19{top:calc(var(--safe-top,0px) + 68px)}
      @media(orientation:portrait){.tcOn #sprint19{left:53%;max-width:calc(100% - 178px);white-space:normal}}
      @media(orientation:landscape) and (max-height:440px){
        .tcOn #sprint19{top:calc(var(--safe-top,0px) + 38px);left:33%;font-size:10px}
      }`;
    const time = this.time = document.createElement('div');
    time.style.cssText = 'color:#ffcc79;font-size:1.2em;font-weight:800';
    this.status = document.createElement('div');
    const bar = this.bar = document.createElement('div');
    bar.style.cssText = 'position:absolute;bottom:0;left:0;height:3px;background:#ef7b43';
    panel.append(time,this.status,bar); document.head.append(style); document.body.append(panel);
  }

  reset() {
    this.state = 'ready'; this.placement = -1;
    this.elapsed = this.distance = this.peak = this.slide = 0;
    this.lastX = this.start.x; this.lastZ = this.start.z;
  }

  step(dt: number, v: Vehicle, placement: number) {
    if (this.state === 'finish' || this.state === 'invalid') return;
    // Reject jumps, a drive across a field, and a run started from elsewhere.
    if (this.placement < 0) this.placement = placement;
    const travel = Math.hypot(v.x - this.lastX, v.z - this.lastZ);
    if (this.placement !== placement || travel > 1 + 105 * dt || v.flipped) {
      this.state = 'invalid'; return;
    }
    this.lastX = v.x; this.lastZ = v.z;
    if (this.state === 'ready' && Math.abs(v.speed) < .05 && Math.hypot(v.x-this.start.x, v.z-this.start.z) < .2) return;
    this.state = 'running';
    const s = this.road.alongAt(v.x, v.z);
    this.road.at(s, 0, this.point);
    if (Math.hypot(v.x-this.point.x, v.z-this.point.z) > 6) { this.state = 'invalid'; return; }
    this.distance = this.reverse ? 1000-s : s;
    this.peak = Math.max(this.peak, Math.hypot(v.vx, v.vz) * 3.6);
    this.elapsed += dt;
    if (v.drift.active) this.slide += travel;
    if (this.distance >= 999.99) {
      this.state = 'finish';
      if (this.elapsed < this.best) {
        this.best = this.elapsed;
        try { localStorage.setItem(this.key, String(this.best)); } catch { /* Session best only. */ }
      }
    }
  }

  display(show: boolean) {
    if (!this.panel || !this.status || !this.bar || !this.time) return;
    this.panel.hidden = !show;
    if (!show) return;
    const retry = this.touch ? 'Reset' : 'R to retry';
    const best = Number.isFinite(this.best) ? 'Best ' + seconds(this.best) : '1 km sprint';
    const finished = this.state === 'finish';
    const time = this.state === 'invalid' ? 'Off course' : this.state === 'ready' ? 'MABOU GT' :
      (finished ? 'Finish' : Math.floor(this.distance) + ' m') + '  ·  ' + seconds(this.elapsed);
    const status = this.state === 'ready' ? best + (this.touch ? ' · GO' : ' · W to launch') :
      this.state === 'invalid' ? retry : finished ? best + ' · ' + retry :
      Math.round(this.peak) + ' km/h peak · ' + Math.round(this.slide) + ' m drift';
    if (this.time.textContent !== time) this.time.textContent = time;
    if (this.status.textContent !== status) this.status.textContent = status;
    this.bar.style.width = (finished ? 100 : this.distance / 10).toFixed(1) + '%';
  }
}
