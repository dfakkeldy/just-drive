import type { CrashSites } from '../areas/crash-sites';
import type { RoadsideDamage } from '../areas/roadside-damage';
import type { CrashDrive } from '../gameplay/crash-drive';
import type { Props } from '../props';
import type { Shift } from '../shift';
import type { Vehicle } from '../vehicle';

/** A reset repairs the physical scene. Only the shift can clear a complaint. */
export function bindSmashPenalties(shift:Shift, drive:CrashDrive, player:()=>Vehicle, props:Props|null,
  roadside:RoadsideDamage, sites?:CrashSites) {
  const enabled = () => player().crashDrive === drive;
  const active = () => enabled() && player().damageActive;
  const notice=()=>{ if (!shift.fired) drive.announce('One-day suspension'); };
  if (props) {
    const stop = (index:number, p:{x:number;z:number}) => {
      if (!active() || shift.ended) return false;
      shift.stopDestroyed(index,p.x,p.z);
      notice();
      return true;
    };
    props.smashEnabled = enabled;
    props.onCarKnock = i => stop(i,props.mail[i]);
    roadside.onCabinet = i => stop(props.mail.length+i,props.sites[i]);
  }
  const damagedBuilding = (owner:number,x:number,z:number) => {
    if (!active() || shift.ended) return;
    shift.buildingBroken(owner,x,z);
    notice();
  };
  if (sites) sites.onBreach = damagedBuilding;
  // Hand-built properties have no survey ID. Use the same stable target on return.
  const local = new Map<object,number>();
  drive.onBuilding = (target,x,z) => {
    if (!local.has(target)) local.set(target,-1-local.size);
    damagedBuilding(local.get(target)!,x,z);
  };
  return shift.fired ? 'Smash scenery to score. Ordinary mailbox and yard points still apply when off.' :
    'Breaking through a building or flattening a mailbox earns one unpaid day. When off, normal mailbox and yard rules apply.';
}
