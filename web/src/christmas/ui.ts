/**
 * Settings section for the Christmas season switch and mail car roof look (red/green beacon vs Santa hat).
 * Mirrors weather.ts and advanced-settings.ts: collapsed by default unless changed, touch-sized, reloads on season change.
 */
import {
  saveCarTopper,
  saveChristmasChoice,
  type CarTopper,
  type ChristmasChoice,
  type ChristmasSettings,
} from './season';

const CSS = `
#christmasSet{font:13px/1.4 var(--text);margin-top:12px}
#christmasSet summary{cursor:pointer;font-weight:700;display:list-item}
#christmasSet .xmasBody{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
#settings #christmasSet label{flex:1 1 130px;min-width:130px;margin:0}
#settings #christmasSet select{display:block;box-sizing:border-box;min-width:0;width:100%;max-width:100%;min-height:40px;padding:5px;color:inherit;background:var(--panel-solid);border:1px solid #89afa2;border-radius:4px;font:inherit;color-scheme:dark}
#christmasSet button{flex:1 1 100%;font:700 13px var(--text);min-height:40px;padding:5px 14px;background:#20362e;border:1px solid #89afa2;border-radius:5px;color:inherit;cursor:pointer}
#christmasSet button:disabled{opacity:.5;cursor:default}
#christmasSet small{display:block;flex-basis:100%;font-size:11px;line-height:1.4}
body.tcOn #settings #christmasSet select{min-height:56px;font-size:16px}
body.tcOn #christmasSet button{min-height:48px}
`;

export function christmasAddress(href: string, choice: ChristmasChoice, topper?: CarTopper, stored = true): URL {
  const url = new URL(href);
  url.searchParams.delete('xmas');
  url.searchParams.delete('christmas');
  url.searchParams.delete('house');
  if (!stored) {
    if (choice === 'on') url.searchParams.set('christmas', '1');
    else if (choice === 'off') url.searchParams.set('christmas', '0');
  }
  if (topper) {
    url.searchParams.delete('carTopper');
    if (!stored && topper === 'hat') url.searchParams.set('carTopper', 'hat');
  }
  return url;
}

export function christmasUI(
  settings: ChristmasSettings,
  onTopperChange: (topper: CarTopper) => void,
  go: (href: string) => void = href => { location.assign(href); },
): HTMLDetailsElement | null {
  const panel = document.getElementById('settings');
  if (!panel) return null;
  if (!document.getElementById('christmasSetStyle')) {
    document.head.appendChild(Object.assign(document.createElement('style'), { id: 'christmasSetStyle', textContent: CSS }));
  }
  const control = document.createElement('details');
  control.id = 'christmasSet';
  control.innerHTML = `<summary>Christmas look</summary><div class="xmasBody">
    <label>Season<select aria-label="Christmas season">
      <option value="auto">Automatic (1 Dec – 6 Jan)</option>
      <option value="on">On</option>
      <option value="off">Off</option>
    </select></label>
    <label>Mail car roof<select aria-label="Mail car roof">
      <option value="beacon">Red &amp; green beacon</option>
      <option value="hat">Santa hat</option>
    </select></label>
    <button type="button" id="christmasApply" disabled>Apply season</button>
    <small>Automatic turns on from 1 Dec to 6 Jan by the game date. Switching the season reloads the page; the roof look changes right away.</small>
  </div>`;
  const seasonSel = control.querySelector<HTMLSelectElement>('[aria-label="Christmas season"]')!;
  const topperSel = control.querySelector<HTMLSelectElement>('[aria-label="Mail car roof"]')!;
  const applyBtn = control.querySelector<HTMLButtonElement>('#christmasApply')!;
  seasonSel.value = settings.choice;
  topperSel.value = settings.topper;

  const syncApply = () => {
    applyBtn.disabled = seasonSel.value === settings.choice && !settings.fromUrl;
  };
  seasonSel.addEventListener('change', syncApply);
  topperSel.addEventListener('change', () => {
    const next = topperSel.value as CarTopper;
    saveCarTopper(next);
    onTopperChange(next);
  });
  applyBtn.addEventListener('click', () => {
    const next = seasonSel.value as ChristmasChoice;
    const stored = saveChristmasChoice(next);
    const topperStored = saveCarTopper(topperSel.value as CarTopper);
    const url = christmasAddress(location.href, next, topperSel.value as CarTopper, stored && topperStored);
    go(url.href);
  });
  control.addEventListener('keydown', ev => ev.stopPropagation());
  control.open = settings.active || settings.choice !== 'auto';
  panel.insertBefore(control, document.getElementById('startOver'));
  return control;
}
