/** The GT shortcut is for free driving. The scenery switch is independent. */
export function allowsCrashDrive(q: URLSearchParams, modern: boolean, mail: boolean, tour: boolean) {
  return modern && !mail && !tour && (!q.has('mp') || q.get('mp') === '0') &&
    !['room','trip','demo','trailer','daily'].some(k=>q.has(k));
}

export function crashSetting(active: boolean) {
  const panel = document.getElementById('settings');
  if (!panel) return;
  const button = document.createElement('button');
  button.type='button'; button.id='chooseCrash';
  button.textContent=active ? 'Leave Crash Drive' : 'Crash Drive · GT with traffic';
  button.style.cssText='width:100%;margin-top:12px;padding:10px 6px;min-height:48px;border:1px solid #dc9e63;background:var(--panel-solid);color:var(--ink);border-radius:6px;cursor:pointer;font:600 14px var(--text)';
  button.addEventListener('click',()=>{
    const url=new URL(location.href);
    for(const k of ['car','race','vehicle','traffic','crash','view'])url.searchParams.delete(k);
    if(!active)url.searchParams.set('crash','1');
    location.href=url.href;
  });
  panel.insertBefore(button,document.getElementById('startOver'));
}

/** Crash Drive selects a GT and traffic. This separate preference applies to
 * the player's own ride as well, including a mail day. */
export function smashPreference(q: URLSearchParams, store: () => Pick<Storage, 'getItem'> = () => localStorage) {
  const requested = q.get('smash');
  if (requested === '0' || requested === '1') return requested === '1';
  try { return store().getItem('mmm.smash') !== '0'; } catch { return true; }
}

/** A second choice beside Smash scenery. It is off until the player asks for it. */
export function invinciblePreference(q: URLSearchParams, store: () => Pick<Storage, 'getItem'> = () => localStorage) {
  const requested = q.get('invincible');
  if (requested === '0' || requested === '1') return requested === '1';
  try { return store().getItem('mmm.invincible') === '1'; } catch { return false; }
}

/** One switch with its own line of help, at the top of Settings. The choice stays over a map or ride change. */
function gameSwitch(id: string, key: 'smash'|'invincible', title: string, initial: boolean, change: (on:boolean) => void) {
  const panel=document.getElementById('settings');
  if (!panel) return;
  const label=document.createElement('label');
  label.style.cssText='margin:12px 0 0;display:flex;gap:10px;align-items:center;cursor:pointer;min-height:44px';
  const box=document.createElement('input');
  box.id=id; box.type='checkbox'; box.checked=initial;
  box.style.cssText='width:20px;height:20px;flex:none';
  const note=document.createElement('small');
  note.id=key+'Help';
  box.setAttribute('aria-describedby',note.id);
  label.append(box,title);
  // Each switch goes under the one before it.
  const anchor=document.getElementById('smashHelp')?.nextSibling ?? document.getElementById('settingsHeader')?.nextSibling ?? panel.firstChild;
  panel.insertBefore(label,anchor); panel.insertBefore(note,anchor);
  box.addEventListener('change',()=>{
    change(box.checked);
    try { localStorage.setItem('mmm.'+key,box.checked?'1':'0'); } catch { /* This visit only. */ }
    const url=new URL(location.href);
    if (url.searchParams.has(key)) {
      url.searchParams.set(key,box.checked?'1':'0');
      try { history.replaceState(history.state,'',url); } catch { /* Local previews can disallow history changes. */ }
    }
  });
  return (disabled:boolean, text:string)=>{
    box.disabled=disabled; note.textContent=text;
    label.style.opacity=disabled?'.55':'';
  };
}

export function smashSetting(initial: boolean, help: string | undefined, change: (on:boolean) => void) {
  const description=help ?? 'Break through walls and plough down trees and roadside objects. Reset repairs your vehicle.';
  const show=gameSwitch('smashScenery','smash','Smash scenery',initial,change);
  show?.(false,description);
  return show && ((online:boolean,shielded:boolean)=>show(online || shielded,online ? 'Smashing is paused while you are in a shared room.' :
    shielded ? 'Invincible includes smashing. Your choice here applies when you turn it off.' : description));
}

export type Shield = 'ready'|'online'|'ranked';
export function invincibleSetting(initial: boolean, change: (on:boolean) => void) {
  const show=gameSwitch('invincible','invincible','Invincible',initial,change);
  return show && ((state:Shield)=>show(state!=='ready',{
    ready:'Smash through scenery and send cars spinning into explosions. No new damage. Old damage stays until you reset.',
    online:'Invincible is paused while you are in a shared room.',
    ranked:'Invincible is off in the timed sprint.',
  }[state]));
}
