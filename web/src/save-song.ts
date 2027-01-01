import { readLibrary, saveSong } from './playlist-library';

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
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (event.detail) button.blur();
    if (!current) return;
    try { saveSong(current); show(true); } catch { show(false, true); }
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
