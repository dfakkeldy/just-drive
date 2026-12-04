// Brief non-blocking HUD chip shown when road conditions change (snow, slush, wet, black ice).
import type { RoadCondition } from './road-conditions';

const CSS = `
#roadCondition{position:fixed;z-index:4;top:calc(10px + var(--safe-top,env(safe-area-inset-top,0px)));left:50%;transform:translateX(-50%);
  max-width:min(360px,calc(100vw - 140px));padding:5px 11px;border-radius:6px;background:var(--panel);
  border:1px solid #89afa2;border-left:3px solid #9bd0ff;color:var(--ink);font:600 12px/1.35 var(--mono);
  pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(0,0,0,.35)}
#roadCondition[data-condition="black-ice"]{border-left-color:#ff9f6e}
#roadCondition[data-condition="snow"]{border-left-color:#cce6ff}
#roadCondition[data-condition="slush"]{border-left-color:#a5c7d9}
#roadCondition[data-condition="wet"]{border-left-color:#74b3e0}
#roadCondition[data-condition="dry"]{border-left-color:#a7d9bc}
#roadCondition[hidden]{display:none!important}
body:not(.gameStarted) #roadCondition,body:has(#settings.open) #roadCondition,
body:has(#pauseScreen:not([hidden])) #roadCondition,body:has(#bigMap:not([hidden])) #roadCondition,
body:has(#placesPanel:not([hidden])) #roadCondition,body.indoorOn #roadCondition,
body.replaying #roadCondition,body.hasEnding #roadCondition{display:none!important}
/* On phones the chip lives inside #phoneHint flow below #stopHint and wraps instead of truncating hazard text. */
body.tcOn #roadCondition{position:static;left:auto;top:auto;transform:none;z-index:auto;box-sizing:border-box;
  width:fit-content;max-width:100%;margin:0;padding:2px 6px;border-radius:4px;font-size:10px;line-height:13px;
  white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:break-word;box-shadow:none;order:1}
@media(orientation:portrait) and (max-width:379px){
  body.tcOn #roadCondition{font-size:9px;line-height:11px;padding:1px 5px}
}
@media(orientation:landscape){
  body.tcOn #roadCondition{font-size:9px;line-height:11px;padding:1px 5px}
}
`;

export class RoadConditionHud {
  readonly element: HTMLDivElement;
  private lastText = '';
  private lastCondition: RoadCondition = 'dry';

  constructor() {
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
    this.element = document.createElement('div');
    this.element.id = 'roadCondition';
    this.element.hidden = true;
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');
    (document.getElementById('phoneHint') ?? document.body).appendChild(this.element);
  }

  show(text: string, condition: RoadCondition, active: boolean): void {
    const visible = active && !!text;
    if (this.element.hidden !== !visible) this.element.hidden = !visible;
    if (!visible) return;
    if (text !== this.lastText) {
      this.element.textContent = text;
      this.lastText = text;
    }
    if (condition !== this.lastCondition) {
      this.element.dataset.condition = condition;
      this.lastCondition = condition;
    }
  }
}
