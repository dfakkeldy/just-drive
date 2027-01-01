/** Small enough for the gap between the phone's map and its view controls. */
export class DamageDisplay {
  private element: HTMLDivElement;
  private label: HTMLElement;
  private detail: HTMLElement;
  private fill: HTMLElement;
  private last='';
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
      #crashStatus[data-invincible]{box-shadow:0 0 0 2px var(--paint)}
      body.indoorOn #crashStatus{display:none}
    `;
    this.label=document.createElement('strong');
    this.detail=document.createElement('span');
    this.fill=document.createElement('i');
    panel.append(this.label,this.detail,this.fill);
    document.head.append(style);document.body.append(panel);
  }
  show(visible:boolean,damage:number,count:number,message:string,invincible=false) {
    this.element.hidden=!visible;
    if (!visible) return;
    const percent=damage>=1?100:Math.min(99,Math.round(damage*100));
    const shield=invincible && damage<1;
    const status=damage>=1 ? '100% · WRECKED' : shield ? 'INVINCIBLE'+(percent ? ' · '+percent+'% DAMAGE' : '') : percent+'% DAMAGE';
    const reset=document.body.classList.contains('tcOn')?'Reset to repair':'R to repair';
    const detail=damage>=1 ? reset : message || (count ? count+' smashed' : '');
    if (this.last===status+detail)return;
    this.last=status+detail;
    this.element.toggleAttribute('data-wrecked',damage>=1);
    this.label.textContent=status; this.detail.textContent=detail;
    this.element.toggleAttribute('data-invincible',shield);
    this.fill.style.width=(shield?100:percent)+'%';
    this.element.style.setProperty('--paint',shield?'#8fd0ff':percent>=75?'#ff977e':percent>=35?'#ffd075':'#a3e6c9');
  }
}
