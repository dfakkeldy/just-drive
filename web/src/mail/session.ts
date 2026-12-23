import { Mail } from '../mail';
import { Shift } from '../shift';
import type { Roads } from '../roads';
import type { Terrain } from '../terrain';
import type { Props } from '../props';
import type { Building } from '../buildings';

export interface ShiftArea {
  id: string;
  route: boolean;
  village: [number,number];
  roads: Roads;
  terrain: Terrain;
  props: Props | null;
  properties: Building[];
}

/** The mail game supplies its own paper, career, shift clock and scoring rules.
 * Neither the vehicle nor the land renderer needs to know which shift is active. */
export function createMail(area: ShiftArea, low: boolean, christmas: boolean) {
  const mail = new Mail(area.terrain, area.props, area.properties, area.village, low);
  mail.christmas = christmas;
  return mail;
}

export function startShift(area: ShiftArea, mail: Mail, options: {
  low: boolean; params: URLSearchParams; fired: boolean; day: number; restart: () => void;
}) {
  return new Shift(area.props, mail, area.roads, area.terrain, area.properties, area.village,
    options.low, options.params, options.restart, area.route, options.fired, options.day,
    mail.christmas, area.id);
}
