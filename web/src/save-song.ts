import { readLibrary, saveSong } from './playlist-library';

// The same song can have two controls, for instance a film and the car radio.
const saved = new WeakMap<HTMLButtonElement, (file: string) => void>();

/** Show the result on the button itself. No navigation, player commands or change of focus. */
export function saveButton(compact = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'saveSong';
  button.setAttribute('aria-live', 'polite');
  let current = '';
  function show(saved: boolean, failed = false) {
    const label = failed ? 'Could not save. Check browser storage.' : saved ? 'Saved to inbox' : 'Save song to inbox';
    button.title = label;
    button.setAttribute('aria-label', label);
    if (compact) button.setAttribute('data-icon', failed ? '!' : saved ? '✓' : '+');
    else button.textContent = failed ? 'Save failed' : saved ? '✓ Saved' : '+ Save song';
  }
  saved.set(button, file => { if (file === current) show(true); });
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (event.detail) button.blur();
    if (!current) return;
    try { saveSong(current); } catch { show(false, true); return; }
    for (const control of document.querySelectorAll<HTMLButtonElement>('button.saveSong')) saved.get(control)?.(current);
  });
  function set(file?: string, refresh = false) {
    if (!refresh && file && file === current) return;
    current = file ?? '';
    button.hidden = !current;
    if (current) show(readLibrary().inbox.includes(current));
  }
  set();
  return { button, set };
}
