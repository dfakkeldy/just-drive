/**
 * Pure rules and state machine for the Judique General Store post office counter complaint scene.
 * Invented store name and invented walk-in customers on real Judique roads; no real people's names,
 * no civic numbers, no real postal service names or logos, low-pressure dry humour (no fighting).
 * Pure: no DOM, no three.js.
 */
import type { ComplaintKind } from './complaints';
import { VILLAGE_PLACES, toMap } from './judique-village-site';
import { JUDIQUE_ROUTE_ROADS } from './route';
import { draw } from './shift-rules';

export const JUDIQUE_STORE_NAME = 'Judique General Store';
export const JUDIQUE_COUNTER_TITLE = 'Judique General Store · Mail Counter';
export const JUDIQUE_COUNTER_DOOR_ID = 'judique-counter';
export const JUDIQUE_COUNTER_DOOR_RADIUS = 14;
/** Local point in front of the store's front concrete step (VILLAGE_PLACES.store frame), ~5.7 m west of Highway 19. */
export const JUDIQUE_COUNTER_DOOR_LOCAL: readonly [number, number] = Object.freeze([14.5, 0.4]);

/** World coordinates (metres from Judique village origin) for the store front door trigger. */
export function counterDoorWorld(village: readonly [number, number]): { x: number; z: number } {
  const [e, n] = toMap(VILLAGE_PLACES.store, JUDIQUE_COUNTER_DOOR_LOCAL[0], JUDIQUE_COUNTER_DOOR_LOCAL[1]);
  return { x: e - village[0], z: village[1] - n };
}

/** Active in modern Judique on the mail host (never Just Drive, never 1884, never other areas). */
export function counterEnabled(
  areaId: string,
  modern: boolean,
  siteBrand: string,
  mailMode: boolean,
  params: URLSearchParams,
): boolean {
  if (areaId !== 'judique' || !modern || siteBrand === 'just') return false;
  return mailMode || params.get('interior') === JUDIQUE_COUNTER_DOOR_ID;
}

export type CustomerOutfit = 'plaid' | 'slicker' | 'parka' | 'fleece' | 'cardigan';
export type CustomerProp = 'flyer' | 'parcel' | 'envelope';

export interface CounterComplaintInput {
  readonly kind?: ComplaintKind | 'counter';
  readonly customer: string;
  readonly line: string;
}

export interface CounterReplyChoice {
  readonly label: string;
  readonly reaction: string;
  readonly boughtStamps: boolean;
}

export interface CounterVisitor {
  readonly id: string;
  readonly customer: string;
  readonly roadNote: string;
  readonly line: string;
  readonly outfit: CustomerOutfit;
  readonly prop: CustomerProp;
  readonly fromShift: boolean;
  readonly replies: readonly CounterReplyChoice[];
}

interface CounterTemplate {
  readonly id: string;
  readonly customer: string;
  readonly roadNote: string;
  readonly line: string;
  readonly outfit: CustomerOutfit;
  readonly prop: CustomerProp;
  readonly replies: readonly CounterReplyChoice[];
}

const OUTFITS: readonly CustomerOutfit[] = Object.freeze(['plaid', 'slicker', 'parka', 'fleece', 'cardigan']);

const SHIFT_REPLY_SETS: readonly (readonly CounterReplyChoice[])[] = Object.freeze([
  [
    {
      label: 'I’ll leave a polite note for the carrier.',
      reaction: '“Well, thank you kindly. Tell them my tea gets cold waiting. Give me a book of stamps too.”',
      boughtStamps: true,
    },
    {
      label: 'Straight into the thick binder under the counter.',
      reaction: '“Good. Make sure it goes near the top. I’ll be back Thursday to check on it.”',
      boughtStamps: false,
    },
    {
      label: 'Must have been the wind off St. George’s Bay. Need stamps?',
      reaction: '“The wind didn’t steer onto my grass, dear, but yes — a book of stamps and a loaf of bread.”',
      boughtStamps: true,
    },
  ],
  [
    {
      label: 'I’ll write it down word for word.',
      reaction: '“Appreciate that. Mind the spelling on the road name. And pass me two padded envelopes.”',
      boughtStamps: true,
    },
    {
      label: 'I’ll tell the Boss when they call for the tally.',
      reaction: '“Oh, they’ll hear from me too, don’t you worry. Have a nice afternoon now.”',
      boughtStamps: false,
    },
    {
      label: 'Hard day on Highway 19. Fresh coffee on the side table.',
      reaction: '“Fair enough, the frost heaves are awful. I’ll take a coffee and a strip of stamps.”',
      boughtStamps: true,
    },
  ],
  [
    {
      label: 'Sorry about that — I’ll mark it on tomorrow’s sheet.',
      reaction: '“That’s all I ask. No hard feelings. I’ll grab a book of stamps while I’m standing here.”',
      boughtStamps: true,
    },
    {
      label: 'We’ve got a whole folder just for that stretch of road.',
      reaction: '“I’m not surprised one bit. Keep the kettle on, you’ll see my neighbour next.”',
      boughtStamps: false,
    },
    {
      label: 'Could be worse — the ditch kept the envelope dry, mostly.',
      reaction: '“Mostly dry is Cape Breton dry, I suppose. Give me ten stamps and we’ll call it even.”',
      boughtStamps: true,
    },
  ],
]);

/** Invented Judique walk-in complaints referencing real Judique roads only (no civic numbers, no real names). */
export const COUNTER_POOL: readonly CounterTemplate[] = Object.freeze([
  {
    id: 'noon-clock',
    customer: 'A regular from Hillsdale Road',
    roadNote: 'Hillsdale Road',
    line: 'The mail used to reach the top of Hillsdale before noon. Today I had to eat lunch without knowing what’s on sale.',
    outfit: 'plaid',
    prop: 'flyer',
    replies: [
      {
        label: 'I’ll ask the carrier to bring the flyers before soup.',
        reaction: '“You’re a gem. Give me a book of stamps and I’ll let them off with a warning.”',
        boughtStamps: true,
      },
      {
        label: 'Adding it to the Hillsdale timing log.',
        reaction: '“Put today’s time in red ink. See you Friday.”',
        boughtStamps: false,
      },
      {
        label: 'The wind was right against the windshield coming down the ridge.',
        reaction: '“Always is up there. Hand over a book of stamps and I won’t phone the depot.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'shore-neighbour',
    customer: 'A neighbour from Shore Road',
    roadNote: 'Shore Road',
    line: 'My neighbour down Shore Road got their mail twelve minutes before I did. I timed it from the kitchen window.',
    outfit: 'slicker',
    prop: 'envelope',
    replies: [
      {
        label: 'That is because their mailbox is twelve minutes closer.',
        reaction: '“Don’t bring geometry into it. Still, I suppose I’ll take a book of stamps.”',
        boughtStamps: true,
      },
      {
        label: 'I’ll note “kitchen-window stopwatch” in the ledger.',
        reaction: '“Good. Tell them I’m watching next Tuesday too.”',
        boughtStamps: false,
      },
      {
        label: 'We can swap your turn on the route if you move the house.',
        reaction: '“Ha! Not in this breeze. Give me a couple of stamps and have a good day.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'bent-flyer',
    customer: 'The customer from Baxters Cove Road',
    roadNote: 'Baxters Cove Road',
    line: 'My hardware flyer came folded the long way instead of the wide way. The whole kitchen table was thrown off.',
    outfit: 'cardigan',
    prop: 'flyer',
    replies: [
      {
        label: 'I’ll remind the carrier: wide fold only down by the cove.',
        reaction: '“Much obliged. Let me grab a book of stamps before the fog rolls in.”',
        boughtStamps: true,
      },
      {
        label: 'I’ll iron it flat with the parcel scale if you like.',
        reaction: '“Now that is proper rural service. Keep the change.”',
        boughtStamps: true,
      },
      {
        label: 'We’ll file that under “creasing disputes, volume four.”',
        reaction: '“Volume four sounds about right. Tell the carrier I still waved.”',
        boughtStamps: false,
      },
    ],
  },
  {
    id: 'key-box',
    customer: 'A mailbox-bank regular on Highway 19',
    roadNote: 'Highway 19',
    line: 'I forgot my little cabinet key at home, walked all the way down the pad, and somehow I feel the carrier should have mentioned it.',
    outfit: 'parka',
    prop: 'parcel',
    replies: [
      {
        label: 'Next time we’ll tap the horn twice as a key reminder.',
        reaction: '“Now you’re thinking. Sell me a book of stamps so the trip counts.”',
        boughtStamps: true,
      },
      {
        label: 'The parcel is safe behind the counter until you’re back.',
        reaction: '“Knew I could count on this counter. Back in ten minutes.”',
        boughtStamps: false,
      },
      {
        label: 'That happens to half the village on Fridays.',
        reaction: '“Makes me feel better anyway. Give me five stamps while I’m dry.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'river-denys-dust',
    customer: 'A customer from River Denys Road',
    roadNote: 'River Denys Road',
    line: 'The mail car raised a puff of gravel dust on River Denys Road, and my parcel arrived looking like it hiked over from Glendale.',
    outfit: 'fleece',
    prop: 'parcel',
    replies: [
      {
        label: 'I’ll dust the box off right here — good as new.',
        reaction: '“Well, it is River Denys Road. Throw in a book of stamps and we’re square.”',
        boughtStamps: true,
      },
      {
        label: 'Gravel dust is complimentary on the inland run.',
        reaction: '“Fair point. At least it made it up the hill in one piece.”',
        boughtStamps: false,
      },
      {
        label: 'I’ll tell the carrier to ease off past your mailbox.',
        reaction: '“Thank you kindly. And let me pick up some stamps for my sister’s card.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'chisholm-flag',
    customer: 'A customer from Chisholm-MacLean Road',
    roadNote: 'Chisholm-MacLean Road',
    line: 'The carrier put my mailbox flag up, which tells the crows I have mail. Yesterday they left it down, so I had to walk out in slippers.',
    outfit: 'plaid',
    prop: 'envelope',
    replies: [
      {
        label: 'Would half-mast work for tomorrow?',
        reaction: '“Half-mast! That might fool the crows. Give me a book of stamps.”',
        boughtStamps: true,
      },
      {
        label: 'Flag policy is officially “no right answer.”',
        reaction: '“Long as somebody’s writing it down, I’m satisfied. Good day to you.”',
        boughtStamps: false,
      },
      {
        label: 'I’ll pass that along to the carrier right after the shift.',
        reaction: '“Appreciate it. Tell them I put the kettle on if they slow down.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'gussieville-box',
    customer: 'A customer from Gussieville Road',
    roadNote: 'Gussieville Road',
    line: 'My mailbox leans three degrees to the east. It has leaned since 1998, but the mail car looked at it suspiciously today.',
    outfit: 'fleece',
    prop: 'envelope',
    replies: [
      {
        label: 'I’ll note “historic lean, approved since 1998” on the route sheet.',
        reaction: '“Thank you. You’re the only sensible one in the county. Ten stamps, please.”',
        boughtStamps: true,
      },
      {
        label: 'Three degrees east is practically plumb for Cape Breton.',
        reaction: '“Exactly what I told my brother! Have a quiet afternoon.”',
        boughtStamps: false,
      },
      {
        label: 'Did the letters stay dry inside?',
        reaction: '“Dry as a bone, I just like to keep the office informed. Stamps too, please.”',
        boughtStamps: true,
      },
    ],
  },
  {
    id: 'centennial-dog',
    customer: 'A regular from Centennial Road',
    roadNote: 'Centennial Road',
    line: 'Our dog barked at the mail car from the porch and the carrier didn’t even honk back. He was waiting all morning.',
    outfit: 'cardigan',
    prop: 'parcel',
    replies: [
      {
        label: 'Two friendly toots on Centennial Road, starting tomorrow.',
        reaction: '“He’ll be thrilled. Give me a book of stamps for the trouble.”',
        boughtStamps: true,
      },
      {
        label: 'The Boss docked them for honking last week.',
        reaction: '“Oh, the Boss needs a hobby. Tell the carrier the dog forgives them.”',
        boughtStamps: false,
      },
      {
        label: 'Maybe they didn’t want to wake the cows.',
        reaction: '“The cows don’t mind a horn. Hand over some stamps and I’ll head home.”',
        boughtStamps: true,
      },
    ],
  },
]);

function propForKind(kind?: ComplaintKind | 'counter'): CustomerProp {
  if (kind === 'stuffed' || kind === 'lawnMail') return 'flyer';
  if (kind === 'indoors' || kind === 'propertyDamage' || kind === 'boxDown') return 'parcel';
  return 'envelope';
}

const APPROVED_JUDIQUE_ROADS = new Set(JUDIQUE_ROUTE_ROADS.map(r => r.toLowerCase()));
const GENERIC_SHIFT_DESCRIPTIONS = new Set([
  'the customer with the leaning mailbox',
  'the customer in the yellow house',
  'the customer behind the hedge',
  'the customer with the very short driveway',
]);
export const GENERIC_SHIFT_CUSTOMER = 'A neighbour from today’s Judique route';

/** Keep shift complaint labels only when they name an exact approved Judique public road or a standard generic description (never trails or partial matches). */
export function sanitizeShiftCustomer(raw: string): string {
  const clean = raw.trim();
  if (!clean) return GENERIC_SHIFT_CUSTOMER;
  const lower = clean.toLowerCase();
  if (GENERIC_SHIFT_DESCRIPTIONS.has(lower)) return clean;
  const roadMatch = clean.match(/\b(?:on|from)\s+(.+?)(?:\s+who\s+would\s+like\s+it\s+noted)?$/i);
  if (roadMatch && APPROVED_JUDIQUE_ROADS.has(roadMatch[1].trim().toLowerCase())) return clean;
  return GENERIC_SHIFT_CUSTOMER;
}

/** Build the 3 walk-in visitors for a counter session: real shift complaints first, topped up from the Judique pool. */
export function selectCounterVisitors(
  day: number,
  shiftComplaints: readonly CounterComplaintInput[] = [],
  count = 3,
): CounterVisitor[] {
  const d = Math.max(1, day);
  const out: CounterVisitor[] = [];
  const usedShift = shiftComplaints.slice(0, count);
  usedShift.forEach((c, i) => {
    out.push({
      id: `shift-${d}-${i}`,
      customer: sanitizeShiftCustomer(c.customer),
      roadNote: 'From today’s route',
      line: c.line,
      outfit: OUTFITS[(d + i * 2) % OUTFITS.length],
      prop: propForKind(c.kind),
      fromShift: true,
      replies: SHIFT_REPLY_SETS[(d + i) % SHIFT_REPLY_SETS.length],
    });
  });

  const need = Math.max(0, count - out.length);
  if (need > 0) {
    const ranked = COUNTER_POOL
      .map((item, i) => ({ item, rank: draw(d, i, 211) }))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, need);
    for (const { item } of ranked) {
      out.push({ ...item, fromShift: false });
    }
  }
  return out;
}

export type CounterPhase = 'intro' | 'entering' | 'complaint' | 'reaction' | 'leaving' | 'summary' | 'done';

export const WALK_IN_SECONDS = 0.85;
export const WALK_OUT_SECONDS = 0.65;

/** Pure state machine for the Judique General Store post office counter complaint scene. */
export class CounterSession {
  readonly visitors: readonly CounterVisitor[];
  phase: CounterPhase = 'intro';
  index = 0;
  walkT = 0;
  handled = 0;
  stampsSold = 0;
  skipped = false;
  clerkPrompt: string;
  reactionLine = '';

  constructor(readonly day: number, shiftComplaints: readonly CounterComplaintInput[] = []) {
    this.visitors = selectCounterVisitors(day, shiftComplaints, 3);
    const hasShift = this.visitors.some(v => v.fromShift);
    this.clerkPrompt = hasShift
      ? 'The brass bell over the front door is already jingling. Neighbours from today’s route have walked into the store.'
      : 'Quiet morning behind the mail counter at the Judique General Store. The front door bell is about to ring.';
  }

  get current(): CounterVisitor | null {
    return this.phase === 'entering' || this.phase === 'complaint' || this.phase === 'reaction' || this.phase === 'leaving'
      ? this.visitors[this.index] ?? null
      : null;
  }

  get choices(): readonly CounterReplyChoice[] {
    if (this.phase !== 'complaint') return [];
    return this.current?.replies ?? [];
  }

  get summaryLine(): string {
    const stamps = this.stampsSold === 1 ? '1 neighbour still bought stamps' : `${this.stampsSold} neighbours still bought stamps`;
    return `${this.handled} walk-in ${this.handled === 1 ? 'complaint' : 'complaints'} heard · ${stamps} · Nobody raised their voice.`;
  }

  update(dt: number): void {
    const step = Math.max(0, Math.min(dt, 0.1));
    if (this.phase === 'entering') {
      this.walkT = Math.min(1, this.walkT + step / WALK_IN_SECONDS);
      if (this.walkT >= 1) this.phase = 'complaint';
    } else if (this.phase === 'leaving') {
      this.walkT = Math.min(1, this.walkT + step / WALK_OUT_SECONDS);
      if (this.walkT >= 1) this.nextVisitorOrSummary();
    }
  }

  advance(): void {
    if (this.phase === 'done') return;
    if (this.phase === 'intro') {
      this.startVisitor(0);
      return;
    }
    if (this.phase === 'entering') {
      this.walkT = 1;
      this.phase = 'complaint';
      return;
    }
    if (this.phase === 'reaction') {
      this.phase = 'leaving';
      this.walkT = 0;
      return;
    }
    if (this.phase === 'leaving') {
      this.nextVisitorOrSummary();
      return;
    }
    if (this.phase === 'summary') {
      this.phase = 'done';
    }
  }

  choose(choiceIndex: number): boolean {
    if (this.phase !== 'complaint') return false;
    const list = this.choices;
    const pick = list[Math.max(0, Math.min(list.length - 1, choiceIndex))];
    if (!pick) return false;
    this.handled++;
    if (pick.boughtStamps) this.stampsSold++;
    this.reactionLine = pick.reaction;
    this.clerkPrompt = `You: “${pick.label}”`;
    this.phase = 'reaction';
    return true;
  }

  skip(): void {
    if (this.phase === 'done') return;
    this.skipped = true;
    this.phase = 'done';
  }

  private startVisitor(i: number): void {
    this.index = i;
    this.walkT = 0;
    this.reactionLine = '';
    const v = this.visitors[i];
    this.clerkPrompt = v ? `${v.customer} steps up to the mail counter.` : '';
    this.phase = v ? 'entering' : 'summary';
  }

  private nextVisitorOrSummary(): void {
    if (this.index + 1 < this.visitors.length) {
      this.startVisitor(this.index + 1);
    } else {
      this.phase = 'summary';
      this.reactionLine = '';
      this.clerkPrompt = this.summaryLine;
    }
  }
}
