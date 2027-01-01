import type { Mail } from './mail';
import type { DriveSession } from './explore';
import type { Vehicle } from './vehicle';
import { toggle } from './settings';
import { setHud, speedReadout } from './hud-text';
import { clock, CLOCK_FACTOR, END_TIME, START_TIME } from './shift-rules';

/** Keep telemetry on the first line and place the current road name on its own compact second line. */
export function phoneLineSpans(text: string): Node[] {
  const split = text.lastIndexOf(' · ');
  if (split < 0) return [document.createTextNode(text)];
  const sep = Object.assign(document.createElement('span'), { className: 'plSep', textContent: ' · ' });
  const road = Object.assign(document.createElement('span'), { className: 'plRoad', textContent: text.slice(split + 3) });
  return [document.createTextNode(text.slice(0, split)), sep, road];
}

/** Settings work for every input; the compact dashboard exists only on touch mail runs. */
export class PhoneMailHud {
  private readonly button = document.getElementById('mailButton');
  private line: HTMLElement | null = null;
  private elapsed = 0;
  private lastElapsed = 0;
  private day = -1;
  private dismissed = false;
  constructor(private readonly mail: Mail, private readonly phone: boolean, bare: boolean) {
    try { mail.throwHelp = localStorage.getItem('mmm.throwHelp') !== '0'; } catch { /* default on */ }
    if (!bare) toggle('throwHelp', 'Throw help', mail.throwHelp, on => { mail.throwHelp = on; });
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
      #mailButton.throwSoon,body:not(.tcOn):not(.droneSticks) #mailButton.throwSoon{box-shadow:0 0 0 3px #ffdf7099,0 0 12px #ffdf7055;border-color:#ffe89a}
      #mailButton.throwNow,body:not(.tcOn):not(.droneSticks) #mailButton.throwNow{background:#f5c842;color:#1a1204;box-shadow:0 0 0 5px #ffdf70,0 0 24px #ffdf70cc;border-color:#fff8cc}
    ` }));
    if (!phone) return;
    document.body.classList.add('mailPhone');
    for (const id of ['cameraButton', 'gear']) document.getElementById(id)?.addEventListener('click', () => {
      this.dismissed = true; document.body.classList.add('introDone');
    });
  }
  update(shift: DriveSession, v: Vehicle, driving: boolean, roadName = v.roadName): void {
    const now = driving && this.mail.throwHelp && this.mail.cue;
    this.button?.classList.toggle('throwNow', now);
    this.button?.classList.toggle('throwSoon', driving && this.mail.throwHelp && !now && !!this.mail.cueReady);
    if (!this.phone) return;
    if (!this.line) {
      const status = document.getElementById('phoneStatus');
      if (!status) return;
      this.line = Object.assign(document.createElement('div'), { id: 'phoneLine' });
      status.appendChild(this.line);
    }
    if (this.day !== shift.career.day || shift.elapsed < this.lastElapsed) {
      this.day = shift.career.day; this.elapsed = 0; this.dismissed = false;
    }
    this.elapsed += Math.max(0, shift.elapsed - this.lastElapsed) / CLOCK_FACTOR;
    this.lastElapsed = shift.elapsed;
    document.body.classList.toggle('introDone', this.dismissed || this.elapsed >= 20);
    const endTime = shift.endTime ?? END_TIME;
    const duration = shift.duration ?? (END_TIME - START_TIME);
    const text = `${speedReadout(v.speed, driving ? v.activeTouchSpeedLimit : 0)} · D${shift.career.day} ${shift.done}/${shift.stops} · ${clock(shift.elapsed, endTime)}${shift.endsAtSix ? ` → ${clock(duration, endTime)}` : ''} · ${roadName ?? 'off road'}`;
    setHud(this.line, text, phoneLineSpans);
    this.line.title = `${shift.run.short} · Day ${shift.career.day} · ${shift.done}/${shift.stops} stops`;
  }
}
