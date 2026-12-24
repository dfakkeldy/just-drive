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

export function smashSetting(initial: boolean, help: string | undefined, change: (on:boolean) => void) {
  const panel=document.getElementById('settings');
  if (!panel) return;
  const label=document.createElement('label');
  label.style.cssText='margin:12px 0 0;display:flex;gap:10px;align-items:center;cursor:pointer;min-height:44px';
  const box=document.createElement('input');
  box.id='smashScenery'; box.type='checkbox'; box.checked=initial;
  box.style.cssText='width:20px;height:20px;flex:none';
  const note=document.createElement('small');
  const description=help ?? 'Break through walls and knock down roadside objects. Reset repairs your vehicle.';
  note.textContent=description; note.id='smashHelp';
  box.setAttribute('aria-describedby',note.id);
  label.append(box,'Smash scenery');
  const anchor=document.getElementById('settingsHeader')?.nextSibling ?? panel.firstChild;
  panel.insertBefore(label,anchor); panel.insertBefore(note,anchor);
  box.addEventListener('change',()=>{
    change(box.checked);
    try { localStorage.setItem('mmm.smash',box.checked?'1':'0'); } catch { /* This visit only. */ }
    const url=new URL(location.href);
    if (url.searchParams.has('smash')) {
      url.searchParams.set('smash',box.checked?'1':'0');
      try { history.replaceState(history.state,'',url); } catch { /* Local previews can disallow history changes. */ }
    }
  });
  return (online:boolean)=>{
    box.disabled=online;
    note.textContent=online ? 'Smashing is paused while you are in a shared room.' : description;
  };
}
