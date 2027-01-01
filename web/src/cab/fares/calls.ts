/** The phone: who calls, from where, to where, and what the ride costs. No DOM and no three.js. */
import { curbsNear, planRoute, type CabNetwork, type Curb } from '../route';
import { STOPS, STOP_REACH, type Stop, type StopKind } from './stops';

/** Invented people. A first name only. */
export const NAMES = ['Nora', 'Alec', 'Winnie', 'Rory', 'Josie', 'Hector', 'Tess', 'Duncan', 'Opal', 'Cyril', 'Maisie', 'Angus', 'Priya', 'Leo', 'Flora', 'Sami', 'Bea', 'Murdoch', 'Ines', 'Theo'] as const;
/** Something in their hand. The figure shows it (people.ts). */
export const BAGS = ['none', 'groceries', 'backpack', 'guitar', 'parcel'] as const;
export type Bag = typeof BAGS[number];

export interface Passenger { readonly name: string; /** Picks the clothes and the height. */ readonly look: number; readonly bag: Bag }
export interface Call {
  readonly id: number; readonly who: Passenger; readonly from: Stop; readonly to: Stop;
  /** Their words on the phone. */
  readonly words: string;
  /** The quickest way from curb to curb, metres, and the price of it, dollars. */
  readonly metres: number; readonly fare: number;
}

/** Flag and distance. The price is for the quickest way, so a long way round pays no more. */
export const FLAG = 4.5, PER_KM = 2.4;
export const fareFor = (metres: number): number => Math.round((FLAG + PER_KM * metres / 1000) * 4) / 4;
export const dollars = (v: number): string => `$${v.toFixed(2)}`;

export type DayPart = 'day' | 'evening' | 'night';
export const dayPart = (hour: number): DayPart => hour >= 7 && hour < 17 ? 'day' : hour >= 17 && hour < 22 ? 'evening' : 'night';
/** How often somebody calls from a place, and goes there, at each time of day. Shops and offices close. */
const FROM: Record<DayPart, Record<StopKind, number>> = {
  day: { event: 1, park: 1.5, shops: 3, service: 2, work: 1, home: 2 },
  evening: { event: 4, park: 1.5, shops: 2, service: .3, work: 1.5, home: 1.5 },
  night: { event: 3, park: .4, shops: .5, service: .3, work: 2, home: 1 },
};
const TO: Record<DayPart, Record<StopKind, number>> = {
  day: { event: 1, park: 1.5, shops: 2.5, service: 2, work: 1.5, home: 2 },
  evening: { event: 2.5, park: 1, shops: 1, service: .2, work: .8, home: 4 },
  night: { event: .3, park: .2, shops: .2, service: .2, work: 1.5, home: 5 },
};
const WORDS: Record<StopKind, readonly string[]> = {
  event: ['It just let out here. {to}, please.', 'The music is over. Can you take me to {to}?', 'I am out front with everybody else. {to}, please.'],
  park: ['I walked further than I planned. {to}, please.', 'The wind is up. Can you take me to {to}?'],
  shops: ['My arms are full. {to}, please.', 'I am all done here. {to}, please.', 'I missed my drive. Can you take me to {to}?'],
  service: ['I am finished here. {to}, please.', 'I will wait by the street. {to}, please.'],
  work: ['My shift is done. {to}, please.', 'My car is not ready. {to}, please.'],
  home: ['I will be at the end of the drive. {to}, please.', 'No hurry. {to}, please.', 'I am going out. {to}, please.'],
};
const GOING_HOME = ['Home, please. {to}.', 'I am ready for home. {to}.'];

/** The lengths of the next rides, metres: a shuffled pack, so short and long ones change about. */
const BANDS: readonly (readonly [number, number])[] = [[350, 1100], [350, 1100], [1000, 2000], [1000, 2000], [1900, 5200]];
/** Stops that were just used wait this many turns. */
const FRESH = 6;

export class CallDesk {
  private next = 1;
  private bands: (readonly [number, number])[] = [];
  private readonly recent: string[] = [];
  private names: string[] = [];
  private looks = 0;
  private readonly curbs = new Map<string, Curb | null>();
  private readonly metres = new Map<string, number>();
  private seed: number;
  constructor(private readonly net: CabNetwork, private readonly village: readonly [number, number], private readonly carHalf: number, seed: number, private readonly stops: readonly Stop[] = STOPS) { this.seed = seed >>> 0; for (let i = 0; i < 4; i++) this.random(); }   // small seeds start close together
  private random(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  private pick<T>(list: readonly T[], weight: (item: T) => number): T | null {
    let sum = 0;
    const w = list.map(item => { const v = Math.max(0, weight(item)); sum += v; return v; });
    if (!(sum > 0)) return null;
    let r = this.random() * sum;
    let last: T | null = null;
    for (let i = 0; i < list.length; i++) if (w[i] > 0) { last = list[i]; if ((r -= w[i]) <= 0) break; }
    return last;
  }
  /** Where a passenger of this stop stands, world metres. */
  stand(s: Stop): { x: number; z: number } { return { x: s.stand[0] - this.village[0], z: this.village[1] - s.stand[1] }; }
  /** The curb by the passenger. Streets do not move, so each one is found once. */
  curb(s: Stop): Curb | null {
    let c = this.curbs.get(s.id);
    if (c === undefined) this.curbs.set(s.id, c = curbsNear(this.net, { ...this.stand(s), side: 'same', reach: STOP_REACH }, this.carHalf)[0] ?? null);
    return c;
  }
  /** The quickest way between two stops, curb to curb. Infinity when there is none. */
  between(from: Stop, to: Stop): number {
    const key = from.id + '>' + to.id, known = this.metres.get(key);
    if (known !== undefined) return known;
    const curb = this.curb(from), way = curb && planRoute(this.net, curb, { ...this.stand(to), side: 'same', reach: STOP_REACH }, this.carHalf);
    const m = way && typeof way === 'object' ? way.metres : Infinity;
    this.metres.set(key, m);
    return m;
  }
  /**
   * Look for the next call, for a cab that stands at `at`. One look plans one route at most, because a route costs about
   * as much as a frame: ask again in the next frame after null.
   */
  ring(at: { readonly x: number; readonly z: number }, part: DayPart): Call | null {
    const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    const used = (s: Stop) => this.looks < 16 && this.recent.includes(s.id);
    // A near call is likely, but it is never the curb where the cab stands.
    const from = this.pick(this.stops, s => { const d = far(this.stand(s), at); return used(s) || d < 60 ? 0 : FROM[part][s.kind] / (1 + (d / 500) ** 3); });
    // A length that fits no stop from here goes to the back of the pack. The last one of a pack makes room for a new pack.
    if (++this.looks % 5 === 0) this.bands.push(...this.bands.splice(0, 1));
    if (!this.bands.length || this.looks % 25 === 0) this.bands = this.shuffle(BANDS);
    const [low, high] = this.bands[0], here = from && this.stand(from);
    // The streets are seldom more than twice as long as the straight line.
    const to = here && this.pick(this.stops, s => { const d = far(this.stand(s), here); return s === from || used(s) || d > high || d * 2.2 < low ? 0 : TO[part][s.kind]; });
    if (!from || !to) return null;
    const metres = this.between(from, to);
    if (metres < low || metres > high) return null;
    this.bands.shift(); this.looks = 0;
    this.recent.push(from.id, to.id); while (this.recent.length > FRESH) this.recent.shift();
    if (!this.names.length) this.names = this.shuffle(NAMES);
    const home = to.kind === 'home' && from.kind !== 'home', lines = home && this.random() < .5 ? GOING_HOME : WORDS[from.kind];
    const bag: Bag = from.kind === 'shops' ? 'groceries' : from.kind === 'event' && this.random() < .4 ? 'guitar' : BAGS[Math.floor(this.random() * BAGS.length)];
    const line = lines[Math.floor(this.random() * lines.length)], name = line.includes('. {to}') ? to.name[0].toUpperCase() + to.name.slice(1) : to.name;
    return { id: this.next++, who: { name: this.names.pop()!, look: Math.floor(this.random() * 1000), bag }, from, to, words: line.replace('{to}', name), metres, fare: fareFor(metres) };
  }
  private shuffle<T>(list: readonly T[]): T[] { return list.map(item => [this.random(), item] as const).sort((a, b) => a[0] - b[0]).map(r => r[1]); }
}
