// Whether the Future Port Hastings layout is on, and its links. Every page reads this; the layout itself
// (port-hastings-future-rules.ts) downloads only when it is on.

/** Show links to enter Future Port Hastings from the present-day rotary (title card, Settings, Places). */
export const SHOW_FUTURE_PORT_HASTINGS_LINKS = false;

/** True when the title-card link, Settings switch and Places button should be shown on this page. */
export function showFuturePortHastingsControls(
  areaId: string,
  eraModern: boolean,
  mailMode: boolean,
  futureActive: boolean,
  showEntryLinks = SHOW_FUTURE_PORT_HASTINGS_LINKS,
): boolean {
  if (areaId !== 'cansocauseway' || !eraModern || mailMode) return false;
  return futureActive || showEntryLinks;
}

/** Check if the Future Port Hastings concept interchange is active for this page. */
export function isFuturePortHastings(
  areaId: string,
  eraModern: boolean,
  mailMode: boolean,
  params: URLSearchParams,
): boolean {
  if (areaId !== 'cansocauseway' || !eraModern || mailMode) return false;
  const f = params.get('future')?.trim().toLowerCase() ?? '';
  const i = params.get('interchange')?.trim().toLowerCase() ?? '';
  return f === '1' || i === 'future';
}

/** Build a same-origin URL toggling the Future Port Hastings interchange while keeping other driving choices. */
export function futurePortHastingsUrl(
  pathname: string,
  params: URLSearchParams,
  enable: boolean,
): string {
  const next = new URLSearchParams(params);
  next.delete('interchange');
  if (enable) {
    next.set('future', '1');
    for (const k of ['at', 'driveAt', 'start', 'road', 'dir', 'shot', 'cam']) next.delete(k);
  } else {
    next.delete('future');
    for (const k of ['at', 'driveAt', 'start', 'road', 'dir', 'shot', 'cam']) next.delete(k);
  }
  const q = next.toString();
  return pathname + (q ? `?${q}` : '');
}
