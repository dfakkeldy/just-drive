import { isTestVisit } from './visit';

/** Whether the page builds the AI at all: Point Tupper today, a player visit (or `aiDriverCheck=1`), not `aiDriver=0`.
 * LOW (phones) builds it from the parked display models (see PointTupperDriver.low). */
export function driverEnabled(area: string, modern: boolean, params: URLSearchParams, development: boolean): boolean {
  const check = params.get('aiDriverCheck') === '1';
  return area === 'pointtupper' && modern && params.get('aiDriver') !== '0' && (check || (!development && !isTestVisit(params)));
}
/** The live rule, read every frame. main.ts calls it with the live era, so a runtime swap to 1884 hides the AI at once. */
export function driverLive(modern: boolean, multiplayer: boolean): boolean { return modern && !multiplayer; }
