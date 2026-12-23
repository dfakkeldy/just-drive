import type { Damage } from '../damage-rules';
import type { Vehicle } from '../vehicle';

/** Mail repairs belong to the shift. Free driving has no repair bill. */
export function bindShiftWear(vehicle: Vehicle, damage: Damage, horse: boolean, desktop: boolean) {
  if (horse) damage.reset();
  vehicle.damage = horse ? null : damage;
  vehicle.desktopPull = desktop;
}
