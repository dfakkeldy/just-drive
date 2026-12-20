import { AREAS, type Area } from './area';
import { areaAddress, type Site } from './site';

/** Same-origin mode and area switching for Home Screen app, mobile browser and desktop.
 * Keeps every navigation inside the active origin (no target=_blank or cross-host jump),
 * hides cross-origin links in standalone Home Screen mode, never touches localStorage['mmm.mode']
 * on the Just Drive brand, and keeps mail wording strictly out of the Just Drive brand.
 */

const MODE_KEY = 'mmm.mode';
const STYLE_ID = 'modeSwitchStyle';

/** Transient keys cleared when switching mode or area so the destination starts cleanly. */
const TRANSIENT_KEYS = [
  'daily', 'trip', 'driveAt', 'start', 'poster', 'era', 'tour', 'house', 'interior', 'future', 'interchange',
  'at', 'road', 'f', 'dir', 'demo', 'shot', 'cam', 'camground', 'bare', 'report', 'test', 'x',
] as const;

export const SWITCHABLE_AREAS: readonly Area[] = Object.freeze(
  AREAS.filter(area => area.id !== 'fixture'),
);

export function areaById(id: string): Area {
  return SWITCHABLE_AREAS.find(area => area.id === id) ?? SWITCHABLE_AREAS[0];
}

function cleanQuery(params: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams(params);
  for (const key of TRANSIENT_KEYS) query.delete(key);
  if (query.get('xmas')?.trim().toLowerCase() === 'gallery') query.set('xmas', '1');
  return query;
}

/** Same-origin URL for driving in the chosen area (Just Drive / explore mode on the mail host). */
export function areaSwitchAddress(site: Site, areaId: string, pathname: string, params: URLSearchParams): string {
  const area = areaById(areaId);
  const query = cleanQuery(params);
  if (site.brand === 'just') {
    query.delete('mode');
    return areaAddress(site, area.id, pathname, query);
  }
  query.set('mode', 'explore');
  if (area.id === 'mabou') {
    query.delete('area');
    return pathname + (query.size ? `?${query}` : '');
  }
  return areaAddress(site, area.id, pathname, query);
}

/** Same-origin URL for switching from mail mode to Just Drive in the chosen area (default Mabou). */
export function justDriveSwitchAddress(site: Site, areaId: string, pathname: string, params: URLSearchParams): string {
  return areaSwitchAddress(site, areaId, pathname, params);
}

/** Same-origin URL returning to mail mode (stays in a mail-enabled area such as Judique; otherwise Mabou). Returns null on the Just Drive brand. */
export function mailModeAddress(site: Site, pathname: string, params: URLSearchParams, areaId = 'mabou'): string | null {
  if (site.brand === 'just') return null;
  const target = areaById(areaId);
  const query = cleanQuery(params);
  if (target.mail && target.id !== 'mabou') query.set('area', target.id);
  else query.delete('area');
  query.delete('vehicle');
  query.delete('car');
  query.delete('trailer');
  query.set('mode', 'mail');
  return pathname + `?${query}`;
}

function mailButtonLabel(areaId: string): string {
  const area = areaById(areaId);
  return `Deliver the mail · ${area.mail ? area.name : 'Mabou'}`;
}

/** Save mode preference on the mail host only; never touch storage on the Just Drive brand. */
export function saveModePreference(site: Site, mode: 'mail' | 'explore', storage?: Pick<Storage, 'setItem'>): void {
  if (site.brand === 'just') return;
  try { (storage ?? localStorage).setItem(MODE_KEY, mode); } catch { /* private window */ }
}

const CSS = `
/* Home Screen standalone app: hide cross-origin links so players never get thrown out to Safari. */
body.homeScreen #titleOtherGame{display:none!important}
@media(display-mode:standalone){#titleOtherGame{display:none!important}}

#pauseSwitch{margin-top:8px;padding-top:8px;border-top:1px solid var(--line,rgba(238,242,246,.22))}
#pauseSwitch .msModeBtn{margin-top:0;min-height:44px;font-weight:600}
#pauseSwitch .msToDrive{border-color:#a7d9bc;background:rgba(167,217,188,.12);color:var(--ink,#eef2f6)}
#pauseSwitch .msToMail{border-color:var(--maple,#d0632e);background:rgba(208,99,46,.14);color:var(--ink,#eef2f6)}
#pauseAreas{margin-top:8px}
#pauseSwitch>#pauseAreas:first-child{margin-top:0}
.msAreasHead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 0 4px}
.msAreasHead strong{font:600 13px/1.25 var(--text,system-ui,sans-serif);color:var(--ink,#eef2f6)}
.msAreasHead span{font:11.5px/1.25 var(--text,system-ui,sans-serif);color:var(--ink-dim,#b9c3cc)}
#pauseAreas .msAreaList{gap:4px}
#pauseAreas .msAreaLink{padding:4px 7px;font:12px/1.18 var(--text,system-ui,sans-serif);gap:1px}
#pauseAreas .msAreaLink span{font-size:10.5px}

.msAreas{margin-top:10px;border:1px solid var(--ink-dim,#b9c3cc);border-radius:6px;overflow:hidden}
.msAreas>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:8px 12px;box-sizing:border-box;cursor:pointer;list-style:none;color:var(--ink,#eef2f6);font:600 14px/1.3 var(--text,system-ui,sans-serif)}
.msAreas>summary::-webkit-details-marker{display:none}
.msAreas>summary:focus-visible{outline:3px solid #fff;outline-offset:-3px}
.msAreas .msCurrent{color:var(--ink-dim,#b9c3cc);font-weight:500;font-size:13px;text-align:right}
.msAreas[open]>summary{border-bottom:1px solid var(--line,rgba(238,242,246,.22))}
#pauseScreen .msAreaNote,#title .msAreaNote,#settings .msAreaNote,.msAreaNote{margin:8px 12px 4px;font:12px/1.4 var(--text,system-ui,sans-serif);color:var(--ink-dim,#b9c3cc)}
.msAreaList{list-style:none;margin:0;padding:6px;display:grid;gap:6px}
.msAreaList.msAreaGrid{grid-template-columns:repeat(2,minmax(0,1fr));padding:0}
.msAreas .msAreaList.msAreaGrid{padding:6px}
.msAreaLink{display:flex;flex-direction:column;justify-content:center;gap:2px;min-height:44px;padding:6px 8px;box-sizing:border-box;border:1px solid rgba(238,242,246,.2);border-radius:6px;background:rgba(238,242,246,.05);color:var(--ink,#eef2f6);text-decoration:none;font:12.5px/1.25 var(--text,system-ui,sans-serif)}
.msAreaLink:hover{background:rgba(238,242,246,.12)}
.msAreaLink:focus-visible{outline:3px solid #fff;outline-offset:-2px}
.msAreaLink[aria-current="page"]{border-color:#a7d9bc;background:rgba(167,217,188,.14)}
.msAreaLink strong{font-weight:600;overflow-wrap:anywhere}
.msAreaLink span{font-size:11px;color:var(--ink-dim,#b9c3cc)}
.msAreaLink span:empty{display:none}

#titleModeSwitch{margin-top:14px}
#titleBackToMail{width:100%;min-height:46px;border:1px solid var(--maple,#d0632e);border-radius:6px;background:rgba(208,99,46,.16);color:var(--ink,#eef2f6);font:700 14px/1.3 system-ui,sans-serif;padding:8px 12px;cursor:pointer;box-sizing:border-box}
#titleBackToMail:focus-visible{outline:3px solid #fff;outline-offset:2px}
#titleAreas.msTitleAreas{margin-top:10px;border-color:rgba(238,242,246,.28);background:rgba(15,25,35,.65)}
#titleAreas.msTitleAreas>summary{min-height:44px;font-size:13px}
/* Keep the expanded title area picker completely clear of the sticky mobile Start button. */
#title #titleCard:has(#titleAreas[open]) #titleStart{position:static;box-shadow:none}
@media(max-height:500px){#titleAreas.msTitleAreas{margin-top:6px}#titleModeSwitch{margin-top:6px}}

#settingsSwitch{margin:12px 0 14px;padding-bottom:12px;border-bottom:1px solid var(--line,rgba(238,242,246,.22));display:grid;gap:10px}
#settingsModeSwitch{width:100%;min-height:48px;border-radius:6px;border:1px solid #a7d9bc;background:rgba(167,217,188,.12);color:var(--ink,#eef2f6);font:600 14px/1.3 var(--text,system-ui,sans-serif);padding:8px 12px;cursor:pointer;box-sizing:border-box}
#settingsModeSwitch.msToMail{border-color:var(--maple,#d0632e);background:rgba(208,99,46,.14)}
#settingsModeSwitch:focus-visible{outline:2px solid var(--maple,#d0632e);outline-offset:2px}
#settingsAreas{margin-top:0;border:1px solid var(--ink-dim,#b9c3cc)!important;border-radius:6px;padding:0!important}
#settingsAreas>summary{padding:8px 10px!important;min-height:48px!important;display:flex!important}

#reportSwitch{margin-top:8px}
.msReportRow{display:flex;gap:8px}
.msReportRow button{flex:1;min-height:44px;border-radius:6px;border:1px solid var(--ink-dim,#b9c3cc);background:transparent;color:var(--ink,#eef2f6);font:600 13px/1.2 var(--text,system-ui,sans-serif);padding:6px 10px;cursor:pointer;box-sizing:border-box}
#reportJustDrive{border-color:#a7d9bc;background:rgba(167,217,188,.12)}
.msReportRow button:focus-visible{outline:3px solid #fff;outline-offset:2px}
#reportAreasList{margin-top:8px;max-height:220px;overflow-y:auto}
#reportAreasList[hidden]{display:none}

#placesAreas{display:grid;gap:8px;margin-top:18px;padding-top:14px;border-top:1px solid var(--line,rgba(238,242,246,.22))}
#placesAreas h3{margin:0;font-size:16px}
#placesAreas button{width:100%}
#placesAreas #placesMailMode{border-color:var(--maple,#d0632e);background:rgba(208,99,46,.16);text-align:center}
`;

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

export interface ModeSwitchContext {
  readonly site: Site;
  readonly areaId: string;
  readonly mailMode: boolean;
  readonly navigate?: (href: string) => void;
}

function go(href: string, navigate?: (href: string) => void): void {
  if (navigate) navigate(href);
  else location.assign(href);
}

function buildAreaLinks(ctx: ModeSwitchContext, list: HTMLUListElement): void {
  const params = new URLSearchParams(location.search);
  const path = location.pathname;
  for (const area of SWITCHABLE_AREAS) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'msAreaLink';
    link.dataset.area = area.id;
    const isCurrent = area.id === ctx.areaId;
    const openMail = ctx.site.brand === 'mail' && ctx.mailMode && area.mail && !isCurrent;
    link.href = openMail ? (mailModeAddress(ctx.site, path, params, area.id) ?? areaSwitchAddress(ctx.site, area.id, path, params)) : areaSwitchAddress(ctx.site, area.id, path, params);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    const name = document.createElement('strong');
    name.textContent = area.name;
    const badge = document.createElement('span');
    if (ctx.site.brand === 'just') badge.textContent = isCurrent ? 'Current' : '';
    else if (isCurrent && ctx.mailMode) badge.textContent = 'Mail here now · tap for Just Drive';
    else if (openMail) badge.textContent = 'Mail mode';
    else if (isCurrent) badge.textContent = 'Current';
    else badge.textContent = area.mail ? 'Mail & Just Drive' : 'Just Drive';
    link.append(name, badge);
    if (ctx.navigate) {
      link.addEventListener('click', ev => { ev.preventDefault(); ctx.navigate!(link.getAttribute('href')!); });
    }
    item.appendChild(link);
    list.appendChild(item);
  }
}

function buildAreaDetails(ctx: ModeSwitchContext, id: string, toggleId: string, extraClass = ''): HTMLDetailsElement {
  const details = document.createElement('details');
  details.id = id;
  details.className = extraClass ? `msAreas ${extraClass}` : 'msAreas';
  const summary = document.createElement('summary');
  summary.id = toggleId;
  const label = document.createElement('span');
  label.textContent = 'Change area';
  const current = document.createElement('span');
  current.className = 'msCurrent';
  current.textContent = `${areaById(ctx.areaId).name} ▾`;
  summary.append(label, current);
  details.appendChild(summary);
  if (ctx.site.brand === 'mail') {
    const note = document.createElement('p');
    note.className = 'msAreaNote';
    note.textContent = 'Mail delivery is in Mabou and Judique. Other areas open in Just Drive.';
    details.appendChild(note);
  }
  const list = document.createElement('ul');
  list.className = 'msAreaList msAreaGrid';
  list.setAttribute('role', 'list');
  buildAreaLinks(ctx, list);
  details.appendChild(list);
  return details;
}

/** Mount direct mode switch and two-tap area grid inside the Pause menu (#pauseScreen section). */
export function mountPauseModeSwitch(pauseScreen: HTMLElement, ctx: ModeSwitchContext): HTMLElement | null {
  const section = pauseScreen.querySelector('section');
  if (!section) return null;
  ensureStyles();
  const box = document.createElement('div');
  box.id = 'pauseSwitch';
  if (ctx.site.brand === 'mail') {
    const button = document.createElement('button');
    button.type = 'button';
    if (ctx.mailMode) {
      button.id = 'pauseJustDrive';
      button.className = 'msModeBtn msToDrive';
      button.textContent = 'Just Drive · no mail';
      button.addEventListener('click', () => {
        saveModePreference(ctx.site, 'explore');
        go(justDriveSwitchAddress(ctx.site, ctx.areaId, location.pathname, new URLSearchParams(location.search)), ctx.navigate);
      });
    } else {
      button.id = 'pauseMailMode';
      button.className = 'msModeBtn msToMail';
      button.textContent = mailButtonLabel(ctx.areaId);
      button.addEventListener('click', () => {
        const href = mailModeAddress(ctx.site, location.pathname, new URLSearchParams(location.search), ctx.areaId);
        if (!href) return;
        saveModePreference(ctx.site, 'mail');
        go(href, ctx.navigate);
      });
    }
    box.appendChild(button);
  }
  const areas = document.createElement('div');
  areas.id = 'pauseAreas';
  const head = document.createElement('div');
  head.className = 'msAreasHead';
  const heading = document.createElement('strong');
  heading.textContent = 'Change area';
  const sub = document.createElement('span');
  sub.textContent = ctx.site.brand === 'mail' ? 'Mail in Mabou & Judique' : areaById(ctx.areaId).name;
  head.append(heading, sub);
  const list = document.createElement('ul');
  list.className = 'msAreaList msAreaGrid';
  list.setAttribute('role', 'list');
  buildAreaLinks(ctx, list);
  areas.append(head, list);
  box.appendChild(areas);
  section.appendChild(box);
  return areas;
}

/** Mount same-origin area picker (and Back to Mail in non-Mabou/1884 areas) on the mail-host title card. */
export function mountTitleModeSwitch(titleCard: HTMLElement | null, ctx: ModeSwitchContext): void {
  if (!titleCard || ctx.site.brand !== 'mail') return;
  ensureStyles();
  const modeChoice = titleCard.querySelector('#modeChoice');
  const areas = buildAreaDetails(ctx, 'titleAreas', 'titleAreasToggle', 'msTitleAreas');
  if (modeChoice) {
    const anchor = titleCard.querySelector('#dailyChoice') ?? modeChoice;
    anchor.after(areas);
    return;
  }
  const wrap = document.createElement('div');
  wrap.id = 'titleModeSwitch';
  const back = document.createElement('button');
  back.id = 'titleBackToMail';
  back.type = 'button';
  back.textContent = mailButtonLabel(ctx.areaId);
  back.addEventListener('click', () => {
    const href = mailModeAddress(ctx.site, location.pathname, new URLSearchParams(location.search), ctx.areaId);
    if (!href) return;
    saveModePreference(ctx.site, 'mail');
    go(href, ctx.navigate);
  });
  wrap.append(back, areas);
  const before = titleCard.querySelector('#vehicleChoice') ?? titleCard.querySelector('#titleControls');
  if (before) before.before(wrap);
  else titleCard.appendChild(wrap);
}

/** Mount mode and controller-friendly area switching near the top of Settings (#settings) on the mail host. */
export function mountSettingsModeSwitch(settingsPanel: HTMLElement | null, ctx: ModeSwitchContext): void {
  if (!settingsPanel || ctx.site.brand !== 'mail') return;
  ensureStyles();
  const box = document.createElement('div');
  box.id = 'settingsSwitch';
  const modeBtn = document.createElement('button');
  modeBtn.id = 'settingsModeSwitch';
  modeBtn.type = 'button';
  if (ctx.mailMode) {
    modeBtn.textContent = 'Just Drive · no mail';
    modeBtn.addEventListener('click', () => {
      saveModePreference(ctx.site, 'explore');
      go(justDriveSwitchAddress(ctx.site, ctx.areaId, location.pathname, new URLSearchParams(location.search)), ctx.navigate);
    });
  } else {
    modeBtn.className = 'msToMail';
    modeBtn.textContent = mailButtonLabel(ctx.areaId);
    modeBtn.addEventListener('click', () => {
      const href = mailModeAddress(ctx.site, location.pathname, new URLSearchParams(location.search), ctx.areaId);
      if (!href) return;
      saveModePreference(ctx.site, 'mail');
      go(href, ctx.navigate);
    });
  }
  const areas = buildAreaDetails(ctx, 'settingsAreas', 'settingsAreasToggle');
  box.append(modeBtn, areas);
  // Stand above the weather and light-study sections: they sit directly above Hill height.
  const anchor = settingsPanel.querySelector('#weatherSet') ?? settingsPanel.querySelector('#lightStudy') ?? settingsPanel.querySelector('label[for="exag"]');
  if (anchor) anchor.before(box);
  else settingsPanel.insertBefore(box, settingsPanel.querySelector('#startOver'));
}

/** Mount compact Just Drive and Change area actions in the end-of-shift report footer. */
export function mountReportModeSwitch(footer: Element | null, ctx: ModeSwitchContext): void {
  if (!footer || ctx.site.brand !== 'mail' || !ctx.mailMode) return;
  ensureStyles();
  const wrap = document.createElement('div');
  wrap.id = 'reportSwitch';
  const row = document.createElement('div');
  row.className = 'msReportRow';
  const drive = document.createElement('button');
  drive.id = 'reportJustDrive';
  drive.type = 'button';
  drive.textContent = 'Just Drive';
  drive.addEventListener('click', () => {
    saveModePreference(ctx.site, 'explore');
    go(justDriveSwitchAddress(ctx.site, ctx.areaId, location.pathname, new URLSearchParams(location.search)), ctx.navigate);
  });
  const toggle = document.createElement('button');
  toggle.id = 'reportAreasButton';
  toggle.type = 'button';
  toggle.textContent = 'Change area ▾';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'reportAreasList');
  const list = document.createElement('ul');
  list.id = 'reportAreasList';
  list.className = 'msAreaList msAreaGrid';
  list.setAttribute('role', 'list');
  list.hidden = true;
  buildAreaLinks(ctx, list);
  toggle.addEventListener('click', () => {
    list.hidden = !list.hidden;
    toggle.setAttribute('aria-expanded', String(!list.hidden));
    toggle.textContent = list.hidden ? 'Change area ▾' : 'Change area ▴';
  });
  row.append(drive, toggle);
  wrap.append(row, list);
  footer.appendChild(wrap);
}

/** Mount Other areas (and Deliver the mail on the mail host) at the bottom of the Just Drive Places panel. */
export function mountPlacesAreaSwitch(ctx: ModeSwitchContext): void {
  const body = document.getElementById('placesBody');
  const listAnchor = document.getElementById('hikesList') ?? document.getElementById('placesList');
  if (!body || !listAnchor) return;
  ensureStyles();
  const section = document.createElement('div');
  section.id = 'placesAreas';
  const heading = document.createElement('h3');
  heading.textContent = 'Other areas';
  section.appendChild(heading);
  const params = new URLSearchParams(location.search);
  const path = location.pathname;
  for (const area of SWITCHABLE_AREAS) {
    if (area.id === ctx.areaId) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.switchArea = area.id;
    const title = document.createElement('strong');
    title.textContent = area.name;
    button.appendChild(title);
    button.addEventListener('click', () => {
      go(areaSwitchAddress(ctx.site, area.id, path, params), ctx.navigate);
    });
    section.appendChild(button);
  }
  if (ctx.site.brand === 'mail') {
    const mailBtn = document.createElement('button');
    mailBtn.id = 'placesMailMode';
    mailBtn.type = 'button';
    mailBtn.textContent = mailButtonLabel(ctx.areaId);
    mailBtn.addEventListener('click', () => {
      const href = mailModeAddress(ctx.site, location.pathname, new URLSearchParams(location.search), ctx.areaId);
      if (!href) return;
      saveModePreference(ctx.site, 'mail');
      go(href, ctx.navigate);
    });
    section.appendChild(mailBtn);
  }
  listAnchor.after(section);
}
