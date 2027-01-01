import type { AmbientTraffic } from '../ambient-traffic';
import type { Vehicle } from '../vehicle';
import { CrashDrive } from './crash-drive';
import { invinciblePreference, invincibleSetting, smashPreference, smashSetting, type Shield } from './drive-mode';

/** Turning off damage or entering multiplayer releases the whole local overlay.
 * Mail complaints, deliveries and the shift's repair account live elsewhere. */
export class SmashSession {
  private wanted: boolean;
  private online?: boolean;
  private active=false;
  private roomNote?: (online:boolean)=>void;
  private shielded: boolean;
  private shieldNote?: (state:Shield)=>void;
  onReset?: ()=>void;
  constructor(readonly drive:CrashDrive, private player:Vehicle, private traffic:AmbientTraffic|null,
      params:URLSearchParams, help:string|undefined, hud:boolean, online:boolean, private ranked=false) {
    this.wanted=smashPreference(params);
    this.shielded=invinciblePreference(params);
    if(hud)this.roomNote=smashSetting(this.wanted,help,value=>{this.wanted=value;this.apply();});
    if(hud)this.shieldNote=invincibleSetting(this.shielded,value=>{this.shielded=value;this.apply();});
    this.sync(online);
  }
  sync(online:boolean) {
    if(this.online===online)return;
    this.online=online;
    this.roomNote?.(online);
    this.apply();
  }
  private apply() {
    const on=this.wanted && !this.online;
    // It only stops new damage. Switching it never repairs the car or touches the scenery.
    this.drive.invincible=on && this.shielded && !this.ranked;
    this.shieldNote?.(this.online ? 'online' : this.ranked ? 'ranked' : this.wanted ? 'ready' : 'smashOff');
    if(this.active===on)return;
    if(!on)this.reset();
    this.active=on;
    this.player.crashDrive=on?this.drive:undefined;
    if(this.traffic)this.traffic.crashes=this.player.crashDrive;
  }
  replace(next: Vehicle) {
    this.player.crashDrive=undefined;
    this.player=next;
    this.drive.replaceVehicle(next);
    if(this.active)next.crashDrive=this.drive;
  }
  reset() { this.drive.reset(); this.onReset?.(); }
}
