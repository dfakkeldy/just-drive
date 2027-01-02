/** Small enough for the gap between the phone's map and its view controls.
 * Invincible stays on for the whole drive, so its card keeps to a corner. */
export class DamageDisplay {
  private element: HTMLDivElement;
  private label: HTMLElement;
  private detail: HTMLElement;
  private fill: HTMLElement;
  private last='';
  private checked=-Infinity;
  constructor() {
    const panel=this.element=document.createElement('div');
    panel.id='crashStatus'; panel.hidden=true;
    const style=document.createElement('style');
    style.textContent=`
      #crashStatus{position:fixed;z-index:2;left:50%;transform:translateX(-50%);top:calc(var(--safe-top,0px) + 88px);
        font:600 12px/1.4 ui-monospace,monospace;color:#fff9ee;border-radius:6px;overflow:hidden;
        background:#101921ed;text-align:center;padding:6px 11px 9px;pointer-events:none;white-space:nowrap}
      #crashStatus strong{color:var(--paint);font-size:1.08em}
      #crashStatus span:empty{display:none}
      #crashStatus span{display:block}
      #crashStatus i{position:absolute;left:0;bottom:0;height:3px;background:var(--paint)}
      body.tcOn #crashStatus {font-size:10px;padding:4px 6px 7px;top:calc(var(--safe-top,0px) + 69px)}
      @media(orientation:portrait){body.tcOn #crashStatus{left:53%;white-space:normal;max-width:calc(100% - 170px);width:max-content}}
      @media(max-height:480px){body.tcOn #crashStatus{left:31%;top:calc(var(--safe-top,0px) + 38px)}}
      body:has(#sprint19:not([hidden])) #crashStatus:not([data-wrecked]) {display:none}
      body:has(#crashStatus[data-wrecked]:not([hidden])) #sprint19 {visibility:hidden}
      #crashStatus[data-invincible]{left:auto;right:max(10px,env(safe-area-inset-right,0px));top:calc(var(--safe-top,0px) + 64px);
        transform:none;box-shadow:inset 0 0 0 1.5px var(--paint);background:#1c120ded;text-align:right;padding:6px 11px 8px}
      #crashStatus[data-invincible] i{background:linear-gradient(90deg,#ffd76a,#ff8a24,#e0431a)}
      @media(max-width:639px){#crashStatus[data-invincible]{top:calc(var(--safe-top,0px) + 192px);white-space:normal;max-width:calc(100% - 230px)}}
      /* On a touch screen the card joins the readouts in the top left corner. */
      body.tcOn #phoneStatus>#crashStatus[data-invincible]{position:relative;inset:auto;z-index:auto;order:3;flex:none;box-sizing:border-box;
        width:fit-content;max-width:100%;padding:2px 6px 4px;border-radius:4px;font-size:10px;line-height:13px;text-align:left;white-space:normal}
      body.tcOn #phoneStatus>#crashStatus span{display:inline;margin-left:7px}
      body.tcOn #phoneStatus>#crashStatus span:empty{display:none}
      body.tcOn #phoneStatus>#crashStatus i{height:2px}
      body.tcOn #phoneStatus:has(>#crashStatus:not([hidden])){gap:2px}
      body.tcOn #phoneStatus:has(>#crashStatus:not([hidden]))>#phoneLine{line-height:13px;padding:1px 5px}
      @media(orientation:portrait){body.tcOn #phoneStatus:has(>#crashStatus:not([hidden])){max-height:none;overflow:visible}}
      /* Sideways, the top row keeps its height. The card takes one line under the readout. */
      @media(orientation:landscape){
        body.tcOn #phoneStatus>#crashStatus[data-invincible]{white-space:nowrap;text-overflow:ellipsis;line-height:12px;padding:2px 6px 3px}
        /* With more readouts there is no line left, so the card stands beside them. */
        body.tcOn #phoneStatus:has(>#crashStatus:not([hidden])):has(>:is(#firedLine,#bikeJump,#churchParcelHud,#tripHud):not([hidden])){
          display:grid;grid-template-columns:minmax(0,max-content) minmax(84px,max-content);
          grid-auto-flow:row dense;justify-content:start;align-items:start;column-gap:6px}
        body.tcOn #phoneStatus:has(>#crashStatus:not([hidden])):has(>:is(#firedLine,#bikeJump,#churchParcelHud,#tripHud):not([hidden]))>*{grid-column:1}
        body.tcOn #phoneStatus:has(>:is(#firedLine,#bikeJump,#churchParcelHud,#tripHud):not([hidden]))>#crashStatus[data-invincible]{
          grid-column:2;grid-row:1/span 3;max-width:130px;max-height:56px;white-space:normal}
        body.tcOn #phoneStatus:has(>:is(#firedLine,#bikeJump,#churchParcelHud,#tripHud):not([hidden]))>#crashStatus span{display:block;margin-left:0}
      }
      body.indoorOn #crashStatus{display:none}
    `;
    this.label=document.createElement('strong');
    this.detail=document.createElement('span');
    this.fill=document.createElement('i');
    panel.append(this.label,this.detail,this.fill);
    document.head.append(style);document.body.append(panel);
  }
  show(visible:boolean,damage:number,count:number,message:string,invincible=false) {
    if (this.element.hidden===visible) this.element.hidden=!visible;
    if (!visible) return;
    const percent=damage>=1?100:Math.min(99,Math.round(damage*100));
    const shield=invincible && damage<1;
    // A controller can hide the touch controls, and their layout with them.
    const home=(shield && document.body.classList.contains('tcOn') && document.getElementById('phoneStatus')) || document.body;
    if (this.element.parentElement!==home) { home.appendChild(this.element); this.element.style.top=''; this.checked=-Infinity; }
    const status=damage>=1 ? '100% · WRECKED' : shield ? 'INVINCIBLE'+(percent ? ' · '+percent+'% DAMAGE' : '') : percent+'% DAMAGE';
    const reset=document.body.classList.contains('tcOn')?'Reset to repair':'R to repair';
    const detail=damage>=1 ? reset : message || (count ? count+' smashed' : '');
    const corner=shield && home===document.body;
    if (this.last===status+detail) { if (corner) this.dodge(); return; }
    this.last=status+detail;
    this.checked=-Infinity;
    this.element.toggleAttribute('data-wrecked',damage>=1);
    this.label.textContent=status; this.detail.textContent=detail;
    this.element.toggleAttribute('data-invincible',shield);
    if (corner) this.dodge(); else this.element.style.top='';
    this.fill.style.width=(shield?100:percent)+'%';
    this.element.style.setProperty('--paint',shield?'#ffab45':percent>=75?'#ff977e':percent>=35?'#ffd075':'#a3e6c9');
  }
  /** Sit below the help text in a narrow window, and below an evidence photo. */
  private dodge() {
    const now=performance.now();
    if (now-this.checked<500) return;
    this.checked=now;
    const el=this.element;
    el.style.top='';
    for (const id of ['hud','photoTag']) {
      const other=document.getElementById(id)?.getBoundingClientRect();
      if (!other?.height) continue;
      const box=el.getBoundingClientRect();
      if (other.right>box.left-6 && other.left<box.right+6 && other.bottom>box.top-6 && other.top<box.bottom+6)
        el.style.top=Math.ceil(other.bottom+8)+'px';
    }
  }
}
