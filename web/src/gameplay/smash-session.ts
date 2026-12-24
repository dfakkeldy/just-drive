import type { AmbientTraffic } from '../ambient-traffic';
import type { Vehicle } from '../vehicle';
import { CrashDrive } from './crash-drive';
import { smashPreference, smashSetting } from './drive-mode';

/** Turning off damage or entering multiplayer releases the whole local overlay.
 * Mail complaints, deliveries and the shift's repair account live elsewhere. */
export class SmashSession {
  private wanted: boolean;
  private online?: boolean;
  private active=false;
  private roomNote?: (online:boolean)=>void;
  onReset?: ()=>void;
  constructor(readonly drive:CrashDrive, private player:Vehicle, private traffic:AmbientTraffic|null,
      params:URLSearchParams, help:string|undefined, hud:boolean, online:boolean) {
    this.wanted=smashPreference(params);
    if(hud)this.roomNote=smashSetting(this.wanted,help,value=>{this.wanted=value;this.apply();});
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
