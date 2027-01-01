/**
 * Where passengers of a Port Hawkesbury cab shift wait and get out. Each stop is a place beside a street that the cab can
 * use (../route.ts), picked from the public road and building data. tools/fares-check.mjs --real proves each one: off every
 * street, clear of buildings, on the cab's side, and joined to all the others.
 *
 * Names are public places or streets, as somebody would say them on the phone. No house, business name or civic number.
 */
export type StopKind = 'event' | 'park' | 'shops' | 'service' | 'work' | 'home';
export interface Stop {
  readonly id: string;
  /** As the passenger says it: "Going to …". */
  readonly name: string;
  readonly street: string;
  readonly kind: StopKind;
  /** Where the passenger stands, EPSG:2961. */
  readonly stand: readonly [number, number];
  /** Metres straight away from the street that a passenger can walk from there, short of a fence, a hedge or a wall. */
  readonly walk: number;
}
const stop = (id: string, kind: StopKind, name: string, street: string, e: number, n: number, walk: number): Stop => ({ id, kind, name, street, stand: [e, n], walk });

export const STOPS: readonly Stop[] = [
  // The Civic Centre's own drive is a private lane on the map, so the cab stops at the entrance on Reeves Street.
  stop('civic', 'event', 'the Civic Centre', 'Reeves Street', 628172.6, 5052748.9, 10),
  stop('granville-green', 'event', 'Granville Green', 'Granville Street', 627735.4, 5052344.1, 7),
  stop('waterfront', 'park', 'the waterfront park', 'Granville Street', 627241.3, 5053203.3, 1.5),
  stop('station', 'park', 'the old station on Water Street', 'Water Street', 627579.9, 5052395.7, 4),
  stop('post-office', 'service', 'the post office', 'Pitt Street', 627819.7, 5052401.4, 4),
  stop('courthouse', 'service', 'the courthouse', 'Kennedy Street', 627984.3, 5052305.1, 4),
  stop('fire-hall', 'service', 'the fire hall', 'Hiram Street', 627943.4, 5052799.9, 7),
  stop('clinic', 'service', 'the clinic on Reeves', 'Reeves Street', 627907.2, 5053057, 7),
  stop('church', 'service', 'Church Street', 'Church Street', 628198.7, 5052579, 4),
  stop('plaza', 'shops', 'the plaza on Reeves', 'Reeves Street', 628438.4, 5052620.7, 7),
  stop('hardware', 'shops', 'the hardware store', 'Reeves Street', 628266.9, 5052682.5, 10),
  stop('reeves-shops', 'shops', 'the shops on Reeves', 'Reeves Street', 628038.1, 5052879.1, 4),
  stop('pitt-cafe', 'shops', 'the cafe on Pitt Street', 'Pitt Street', 628129.1, 5052721.6, 5),
  stop('garage', 'work', 'the garage on Sydney Road', 'Sydney Road', 628199.3, 5052167, 4),
  stop('paint-street', 'work', 'the top of Paint Street', 'Paint Street', 629980.8, 5052923.4, 6),
  stop('point-tupper', 'work', 'Point Tupper', 'Henry Paint Street', 627521.6, 5051760, 6),
  stop('queen-extension', 'home', 'Queen Street Extension', 'Queen Street Extension', 629104.1, 5052028.2, 2.5),
  stop('queen-extension-end', 'home', 'the far end of Queen Street Extension', 'Queen Street Extension', 629245, 5051959.8, 2),
  stop('philpott', 'home', 'Philpott Street', 'Philpott Street', 627501, 5052837, 4),
  stop('rose', 'home', 'Rose Street', 'Rose Street', 628535.1, 5052206, 4),
  stop('bourinot', 'home', 'Bourinot Drive', 'Bourinot Drive', 628989.3, 5052389.2, 4),
  stop('summit', 'home', 'Summit Drive', 'Summit Drive', 628766.4, 5052757.1, 2.5),
  stop('pine-ridge', 'home', 'Pine Ridge Drive', 'Pine Ridge Drive', 628459.2, 5053718.1, 4),
  stop('spruce', 'home', 'Spruce Street', 'Spruce Street', 628747.8, 5053677.6, 3),
  stop('tamarac', 'home', 'Tamarac Drive', 'Tamarac Drive', 629552.9, 5053210.2, 4),
  stop('oak', 'home', 'Oak Crescent', 'Oak Cres', 629790.6, 5053378.9, 4),
  stop('hillcrest', 'home', 'Hillcrest Drive', 'Hillcrest Drive', 626925.9, 5054005.9, 4),
  stop('hilltop', 'home', 'Hilltop Drive', 'Hilltop Drive', 626601.2, 5054737.7, 4),
];
/** The driver may stop this far from the passenger, metres: room to pull in behind somebody at the curb. */
export const STOP_REACH = 16;
/** The cab rank. A shift starts here when the cab is out in the country. */
export const RANK: Stop = STOPS.find(s => s.id === 'pitt-cafe')!;
