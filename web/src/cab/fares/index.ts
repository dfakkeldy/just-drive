/**
 * The cab shift in the game: the rules (job.ts), what it looks like (scene.ts), and its words for the panel (../ui.ts).
 * This chunk loads only when the player starts a shift.
 */
import type { CabRide, CabWorld } from '..';
import { distanceText } from '../screen';
import type { ShiftButton, ShiftView, Summary } from '../ui';
import { dayPart, dollars } from './calls';
import { CabJob } from './job';
import { FareScene, type FareWorld } from './scene';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
/** The way to a point, as the player looks ahead. */
function arrow(v: { readonly x: number; readonly z: number; readonly heading: number }, to: { readonly x: number; readonly z: number }): string {
  const a = Math.atan2(to.x - v.x, v.z - to.z) - v.heading;
  return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(Math.round(a / (Math.PI / 4)) % 8 + 8) % 8];
}

export class Fares {
  readonly job: CabJob;
  readonly scene: FareScene;
  constructor(private readonly ride: CabRide, private readonly world: CabWorld & { readonly town: NonNullable<CabWorld['town']> }, seed: number) {
    const { town } = world;
    this.job = new CabJob({ vehicle: world.vehicle, driver: ride.driver, net: ride.network, village: world.village, seed, part: () => dayPart(town.hour()), place: (x, z, h) => town.place(x, z, h) });
    const people: FareWorld = { scene: town.scene, low: town.low, rig: world.rig, vehicle: world.vehicle, ground: town.ground, open: town.open, dark: town.dark, prepare: town.prepare };
    this.scene = new FareScene(people, this.job);
  }
  start(auto: boolean): boolean { this.scene.clear(); this.ride.driver.cancel(this.world.vehicle); return this.job.start(auto); }
  /** After the cab moved. `drove` is false while the game does not drive: a camera in the air, or a screen over the road. */
  update(dt: number, drove: boolean): void {
    if (drove) this.job.step(dt);
    if (this.job.on) this.world.rig.sitBack(this.job.auto);
    this.scene.update(dt);
  }
  end(): void { this.job.end(); this.world.rig.sitBack(false); }
  dispose(): void { this.job.dispose(); this.scene.dispose(); }

  /** The big button, also on the J key. */
  main(): void { const b = this.view()?.buttons.find(q => q?.main); if (b) this.press(b.id); }
  press(id: ShiftButton['id']): void {
    const { job } = this;
    if (id === 'take') job.take(); else if (id === 'skip') job.skip(); else if (id === 'pause') job.pause();
    else if (id === 'self') job.letDrive(); else if (id === 'drive') job.takeWheel(); else this.end();
  }
  /** It changes when the panel needs new words at once. */
  get stamp(): string { const j = this.job; return j.on ? `${j.phase}${j.call?.id}${j.call?.to.id}${j.auto}${j.paused}${j.note}` : ''; }
  /** What the panel says now. */
  view(): ShiftView | null {
    const { job } = this, v = this.world.vehicle, d = this.ride.driver, c = job.call;
    if (!job.on) return null;
    const last = job.fares[job.fares.length - 1], to = job.target, hand = !job.auto;
    const way = !to ? '' : hand ? `${arrow(v, to)} ${distanceText(Math.hypot(to.x - v.x, to.z - v.z))} · ${job.stop!.street}` : job.paused ? 'The cab waits for you.' : `${distanceText(d.left)} to go · ${d.doing || 'On the way'}`;
    let head = '', title = '', note = '';
    if (job.phase === 'call') {
      if (c) { head = `Call · ${dollars(c.fare)} · ${distanceText(c.metres)}`; title = `${c.who.name}, at ${c.from.name}`; note = `“${c.words}”`; }
      else { head = last && job.clock < 9 ? 'Paid' : 'On shift'; title = last && !job.note ? `${last.name} paid ${dollars(last.fare)}${last.tip ? ` and a ${dollars(last.tip)} tip` : ''}` : 'Waiting for a call'; note = last?.notes.join(' · ') ?? ''; }
    } else if (job.phase === 'pickup') { head = `Pick up · ${dollars(c!.fare)}`; title = `${c!.who.name}, at ${c!.from.name}`; note = way; }
    else if (job.phase === 'boarding') { head = 'Getting in'; title = `${c!.who.name} gets in`; note = `Next: ${c!.to.name}`; }
    else if (job.phase === 'riding') { head = `On board · ${dollars(c!.fare)}`; title = `${c!.who.name} to ${c!.to.name}`; note = hand ? `${way} · ${job.comfort > .8 ? 'Smooth' : job.comfort > .5 ? 'A bit rough' : 'Rough'}` : way; }
    else { head = 'Getting out'; title = `${c!.who.name} gets out`; note = cap(c!.to.name); }
    const end: ShiftButton = { id: 'end', text: 'End shift' }, buttons: (ShiftButton | null)[] = job.locked ? [null, null, end]
      : hand ? job.phase === 'call' && c ? [{ id: 'take', text: 'Take call', main: true }, { id: 'skip', text: 'Skip' }, end] : [{ id: 'self', text: 'Let it drive' }, null, end]
      : job.paused ? [{ id: 'self', text: 'Go on', main: true }, { id: 'drive', text: 'I drive' }, end] : [{ id: 'pause', text: 'Pause' }, { id: 'drive', text: 'I drive' }, end];
    return { light: hand ? 'player' : job.paused || job.locked ? 'rest' : 'self', head, total: `${job.fares.length} · ${dollars(job.total)}`, title, note: job.note || note, buttons };
  }
  summary(): Summary {
    const { fares, total } = this.job, n = fares.length, tips = fares.reduce((t, f) => t + f.tip, 0);
    return { title: n ? `${dollars(total)} this shift` : 'Shift over', text: n ? `${n} ${n === 1 ? 'fare' : 'fares'}, ${distanceText(fares.reduce((m, f) => m + f.metres, 0))} with somebody on board${tips ? `, ${dollars(tips)} in tips` : ''}.` : 'No fares this time.',
      rows: fares.slice(-6).reverse().map(f => [`${f.name}: ${f.from} to ${f.to}`, dollars(f.fare + f.tip)] as const) };
  }
  /** The stop, for the small map. */
  get mapSpot(): { x: number; z: number; label: string } | null { const t = this.job.on ? this.job.target : null; return t && { ...t, label: this.job.phase === 'pickup' || this.job.phase === 'boarding' ? this.job.call!.who.name : cap(this.job.call!.to.name) }; }
}
export function createFares(ride: CabRide, world: CabWorld & { readonly town: NonNullable<CabWorld['town']> }, seed: number): Fares { return new Fares(ride, world, seed); }
