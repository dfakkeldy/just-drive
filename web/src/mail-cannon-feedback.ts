/**
 * Light on-screen feedback for Mail Cannon throws, matching drift-feedback.ts.
 * Listens to the shared score stream (ScoreStream), shows a brief pill on each scoring throw, and hides itself when
 * the timer runs out, indoors, or on a new shift. Zero extra 3D meshes or draws.
 */
import { setHud } from './hud-text';
import type { ScoreEvent, ScoreStream } from './score-events';
import { scores } from './score-rules';
import { MAIL_CANNON_KIND, mailCannonPoints, mailCannonReadout, type MailCannonHit } from './mail-cannon-rules';

const SHOW_SECONDS = 2.8;

const CSS = `
#mailCannon{position:fixed;z-index:3;left:50%;top:calc(26vh + 34px);transform:translateX(-50%);
 display:flex;align-items:center;gap:7px;max-width:calc(100vw - 24px);padding:4px 9px;border-radius:6px;
 background:var(--panel,rgba(8,14,20,.72));border-bottom:2px solid var(--maple,#d0632e);
 font:700 12px/1.3 var(--mono,ui-monospace,Menlo,Consolas,monospace);letter-spacing:.05em;
 color:var(--ink,#eef2f6);pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
 font-variant-numeric:tabular-nums}
#mailCannon[hidden]{display:none}
#mailCannon[data-hit="clean"]{border-bottom-color:#f5c842}
#mailCannon[data-hit="fallout"]{border-bottom-color:#b88c5a}
#mailCannon .mcLabel{color:#ffdf70}
#mailCannon[data-hit="fallout"] .mcLabel{color:#d2c5b0}
body.tcOn #mailCannon{top:35vh;font-size:11px;letter-spacing:.03em;gap:5px;padding:4px 7px}
@media(orientation:portrait){
 body.tcOn #mailCannon{--mc-l:calc(14px + var(--test-safe-left,env(safe-area-inset-left,0px)) + min(190px,22vw,calc(25vw - 12px - var(--test-safe-left,env(safe-area-inset-left,0px)))));
  --mc-r:calc(8px + var(--test-safe-right,env(safe-area-inset-right,0px)));
  left:var(--mc-l);right:var(--mc-r);top:calc(26vh + 30px);transform:none;width:fit-content;
  max-width:calc(100vw - var(--mc-l) - var(--mc-r));box-sizing:border-box;margin-inline:auto;
  flex-wrap:wrap;justify-content:center;row-gap:1px;white-space:normal;text-align:center;overflow:visible;text-overflow:clip}
 body.tcOn.phoneReadoutsMenu #mailCannon{--mc-l:calc(8px + var(--test-safe-left,env(safe-area-inset-left,0px)))}
}
@media(orientation:portrait) and (max-width:420px){
 body.tcOn #mailCannon{flex-direction:column;gap:1px}
}
@media(orientation:portrait) and (max-width:343px),(orientation:portrait) and (max-height:507px){
 body.tcOn #mailCannon{--mc-r:calc(70px + var(--test-safe-right,env(safe-area-inset-right,0px)));top:calc(23vh + 42px);padding:3px 5px;letter-spacing:.02em;line-height:1.2}
}
body.indoorOn #mailCannon,body.bullPaintOn #mailCannon{display:none}
`;

export interface MailCannonLast {
  readonly event: ScoreEvent;
  readonly points: number;
  readonly text: string;
}

export class MailCannonFeedback {
  /** Number of scoring throws and summed Mail Cannon points in this shift. */
  shots = 0;
  total = 0;
  last: MailCannonLast | null = null;
  private remaining = 0;
  private run: number;
  private shown = false;
  private hitAttr: MailCannonHit | '' = '';
  private readonly box: HTMLElement | null = null;
  private readonly text: HTMLElement | null = null;
  private readonly stop: () => void;

  constructor(private readonly stream: ScoreStream, hud: boolean, private readonly award?: (e: ScoreEvent) => number) {
    this.run = stream.runs;
    if (hud) {
      document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
      this.box = Object.assign(document.createElement('div'), { id: 'mailCannon', hidden: true });
      this.box.setAttribute('role', 'status');
      this.box.setAttribute('aria-label', 'Mail cannon');
      const label = Object.assign(document.createElement('span'), { className: 'mcLabel', textContent: 'MAIL CANNON' });
      this.text = Object.assign(document.createElement('span'), { className: 'mcText' });
      this.box.append(label, this.text);
      document.body.appendChild(this.box);
    }
    this.stop = stream.listen(e => this.hear(e));
  }

  get visible(): boolean { return this.shown; }

  private sync(): void {
    if (this.stream.runs !== this.run) {
      this.run = this.stream.runs;
      this.reset();
    }
  }

  private hear(e: ScoreEvent): void {
    this.sync();
    if (e.kind !== MAIL_CANNON_KIND || !e.mailCannon || !scores(e)) return;
    const points = this.award ? this.award(e) : mailCannonPoints(e.mailCannon);
    if (points <= 0) return;
    const text = mailCannonReadout(e.mailCannon, points);
    this.shots++;
    this.total += points;
    this.last = { event: e, points, text };
    this.remaining = SHOW_SECONDS;
    if (this.text) setHud(this.text, text);
    if (this.box && this.hitAttr !== e.mailCannon.hit) {
      this.hitAttr = e.mailCannon.hit;
      this.box.setAttribute('data-hit', e.mailCannon.hit);
    }
  }

  /** Once a frame while playing. `driving`: the player is actively driving a live shift (not title, indoors, or ended). */
  update(dt: number, driving: boolean): void {
    this.sync();
    if (dt > 0 && driving && this.remaining > 0) this.remaining = Math.max(0, this.remaining - dt);
    const show = driving && this.remaining > 0;
    if (this.shown !== show) {
      this.shown = show;
      if (this.box) this.box.hidden = !show;
    }
  }

  reset(): void {
    this.shots = 0;
    this.total = 0;
    this.last = null;
    this.remaining = 0;
    this.shown = false;
    this.hitAttr = '';
    if (this.box) this.box.hidden = true;
  }

  dispose(): void {
    this.stop();
    this.reset();
  }
}
