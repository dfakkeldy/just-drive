/**
 * Pure witness rules for roadside relief breaks: distance, woods cover, line-of-sight
 * checks for visible people in the scene, dry-tone card copy, and office-call lines.
 *
 * No DOM, no three.js. Used by relief.ts, shift.ts, and Node rules/mutation checks.
 */
import type { Spot } from './boss-rules';

export const RELIEF_RANGES = Object.freeze({
  /** Metres: a house this close in open view sees the break. */
  houseOpen: 110,
  /** Metres: a house this close sees the break when trees surround the car. */
  houseWoods: 45,
  /** Metres: a visible person this close in open view sees the break. */
  personOpen: 60,
  /** Metres: a visible person this close sees the break when trees surround the car. */
  personWoods: 25,
});

export type ReliefWitnessKind =
  | 'painter'
  | 'visitor'
  | 'deckhand'
  | 'wharfCrew'
  | 'yardCrew'
  | 'santa'
  | 'boss';

export interface ReliefPerson {
  readonly kind: ReliefWitnessKind;
  readonly x: number;
  readonly z: number;
  /** True when the witness's own authoritative sight check (e.g. Boss pursuit sight) already confirmed line of sight. */
  readonly verified?: boolean;
}

export interface ReliefSightResult {
  readonly seen: boolean;
  /** Nearest house index when seen by a house (or nearest overall house / -1 when unseen or seen by a person). */
  readonly house: number;
  /** Person witness kind when a live visible person saw the break. */
  readonly witness?: ReliefWitnessKind;
}

const QUIET_LINES = [
  'Nobody saw. Probably.',
  'Nobody for a long way. The clock kept running.',
  'A crow watched. Crows do not phone the office.',
] as const;

const TRAIL_LINES = [
  'The rail trail: the best spot on the route.',
  'Trees on both sides, no houses, no traffic. This is what the trail is for.',
] as const;

const HOUSE_CAUGHT_LINES = [
  'A curtain moved.',
  'Somebody was at the window.',
  'A screen door closed, slowly.',
] as const;

export const PERSON_CARD_LINES: Readonly<Record<ReliefWitnessKind, readonly string[]>> = Object.freeze({
  painter: [
    'The painter saw. It may end up in the painting.',
    'The painter put the brush down and reached for a phone.',
    'The painter had a clear view from the easel. Expect a call.',
  ],
  visitor: [
    'The visitor with the camera saw the whole thing. Expect a call.',
    'The visitor turned the camera away from the cows. Expect a call.',
  ],
  deckhand: [
    'The wharf deckhand saw from the slip. Expect a call.',
    'The deckhand stopped pointing and reached for a phone.',
  ],
  wharfCrew: [
    'The skipper on the wharf saw everything. Expect a call.',
    'The harbour crew had a clear view from the dock. Expect a call.',
  ],
  yardCrew: [
    'The yard crew saw from the shop. Expect a call.',
    'A crew member with a clipboard wrote that down. Expect a call.',
  ],
  santa: [
    'Santa saw that from the road. That settles the list.',
    'Santa slowed down long enough to take a note. Expect a call.',
  ],
  boss: [
    'The Boss saw it straight through the windscreen. That goes straight on file.',
    'The Boss had a front-row view. No call needed.',
  ],
});

/** Distinct negative complaint targets so outdoor person witnesses never collide with house indices (>= 0) or scene targets (-55, -56). */
export const PERSON_COMPLAINT_TARGET: Readonly<Record<ReliefWitnessKind, number>> = Object.freeze({
  painter: -71,
  visitor: -72,
  deckhand: -73,
  wharfCrew: -74,
  yardCrew: -75,
  santa: -76,
  boss: -77,
});

const PERSON_CALLERS: Readonly<Record<ReliefWitnessKind, string>> = Object.freeze({
  painter: 'the painter on Mabou Mines Road',
  visitor: 'the visitor on Mabou Mines Road',
  deckhand: 'a deckhand at Finlay Point',
  wharfCrew: 'the harbour crew at Mabou Wharf',
  yardCrew: 'the works yard crew on Highway 19',
  santa: 'a seasonal driver in a red coat',
  boss: 'the route supervisor',
});

const PERSON_COMPLAINT_LINES: Readonly<Record<ReliefWitnessKind, readonly string[]>> = Object.freeze({
  painter: [
    'I came up here to paint the coast. That was not in the composition.',
    'I set up an easel by the road, not a rest stop.',
  ],
  visitor: [
    'I stopped to photograph the cows and got rather more than the scenery.',
    'Your mail carrier stopped right beside us on the road. I took down the plate.',
  ],
  deckhand: [
    'The mail car pulled right up by the wharf and the driver stepped out in plain sight.',
    'I was standing on the slip when the carrier stopped. There is a washroom in town.',
  ],
  wharfCrew: [
    'We were working on the wharf when the mail carrier stopped in front of the boat.',
    'Half the harbour could see the mail carrier from the dock.',
  ],
  yardCrew: [
    'The mail carrier stopped right in view of the yard crew. Everybody saw.',
    'We have a whole shop crew looking right out at the road.',
  ],
  santa: [
    'I was making my rounds on the road and saw the mail carrier stop in plain view.',
    'Even in December, some things belong behind a tree.',
  ],
  boss: [
    'Observed the carrier stopped in full view from the road. Noted on the shift file.',
    'I was right behind the mail car. No further report needed.',
  ],
});

/**
 * Decide whether a relief break at `player` was seen by a live visible person or by a nearby house.
 * Visible people are tested with distance (shorter in woods) and optional line-of-sight blocking (buildings/hills).
 */
export function evaluateReliefWitness(
  player: Spot,
  houses: readonly Spot[],
  people: readonly ReliefPerson[],
  woods: boolean,
  blocked?: (a: Spot, b: Spot) => boolean,
): ReliefSightResult {
  const personRange: number = woods ? RELIEF_RANGES.personWoods : RELIEF_RANGES.personOpen;
  let bossWitness: ReliefPerson | null = null;
  let bestBossDist = Infinity;
  let bestPerson: ReliefPerson | null = null;
  let bestPersonDist: number = personRange;
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    const d = Math.hypot(p.x - player.x, p.z - player.z);
    if (p.verified) {
      if (p.kind === 'boss') {
        if (d < bestBossDist) { bestBossDist = d; bossWitness = p; }
      } else if (d < bestPersonDist) {
        bestPersonDist = d; bestPerson = p;
      }
      continue;
    }
    if (d >= personRange) continue;
    if (blocked?.(p, player)) continue;
    if (p.kind === 'boss') {
      if (d < bestBossDist) { bestBossDist = d; bossWitness = p; }
    } else if (d < bestPersonDist) {
      bestPersonDist = d;
      bestPerson = p;
    }
  }
  if (bossWitness) {
    return { seen: true, house: -1, witness: 'boss' };
  }
  if (bestPerson) {
    return { seen: true, house: -1, witness: bestPerson.kind };
  }

  let house = -1;
  let bestHouseSq = Infinity;
  for (let i = 0; i < houses.length; i++) {
    const dx = houses[i].x - player.x;
    const dz = houses[i].z - player.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestHouseSq) {
      bestHouseSq = d2;
      house = i;
    }
  }
  const houseRange = woods ? RELIEF_RANGES.houseWoods : RELIEF_RANGES.houseOpen;
  const seen = Math.sqrt(bestHouseSq) < houseRange;
  return { seen, house };
}

/** Card heading and dry-tone text for one finished break. */
export function reliefCardCopy(
  sight: ReliefSightResult,
  trail: boolean,
  woods: boolean,
  breaks: number,
): { head: 'SEEN' | 'ALL CLEAR'; text: string } {
  const pick = (lines: readonly string[]) => lines[breaks % lines.length];
  if (!sight.seen) {
    return { head: 'ALL CLEAR', text: trail && woods ? pick(TRAIL_LINES) : pick(QUIET_LINES) };
  }
  if (sight.witness) {
    return { head: 'SEEN', text: pick(PERSON_CARD_LINES[sight.witness]) };
  }
  return { head: 'SEEN', text: `${pick(HOUSE_CAUGHT_LINES)} Expect a call. No photo answers this one.` };
}

/** Office complaint caller, line, and target key for an outdoor person witness (never a house-window line). */
export function personReliefComplaint(
  witness: ReliefWitnessKind,
  day: number,
  roadName?: string | null,
): { target: number; customer: string; line: string } {
  const lines = PERSON_COMPLAINT_LINES[witness];
  const idx = Math.abs(Math.floor(day) - 1) % lines.length;
  const baseCustomer = PERSON_CALLERS[witness];
  const customer = witness === 'santa' && roadName ? `${baseCustomer} on ${roadName}` : baseCustomer;
  return {
    target: PERSON_COMPLAINT_TARGET[witness],
    customer,
    line: lines[idx],
  };
}
