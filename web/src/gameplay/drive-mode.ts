/** The same mode is available on every modern map. A mail shift, guided tour
 * or shared room keeps its own vehicle and collision rules. */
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
