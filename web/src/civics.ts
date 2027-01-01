import type { Roads } from './roads';

/** Public map point and its independently matched road frontage. Metres in the destination area's frame. */
export interface Civic {
  readonly id: string; readonly area: string; readonly label: string;
  readonly number: string; readonly street: string; readonly community: string;
  readonly east: number; readonly north: number; readonly x: number; readonly z: number;
  readonly roadId: number; readonly frontX: number; readonly frontZ: number;
}
type Row = [number, string, number, number, number, number, number];
export interface CivicPack {
  area: string; village: [number, number]; groups: [string, string, Row[]][];
}
const aliases: Record<string, string> = {
  rd: 'road', st: 'street', dr: 'drive', hwy: 'highway', ave: 'avenue', av: 'avenue',
  ct: 'court', crt: 'court', cres: 'crescent', ln: 'lane', blvd: 'boulevard', pl: 'place',
  br: 'branch', ext: 'extension', exten: 'extension', conn: 'connector',
};
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.'’]/g, '')
  .split(/[^a-z0-9]+/).filter(Boolean).map(w => Object.hasOwn(aliases, w) ? aliases[w] : w);

const CELL = 80;
const cell = (i: number, j: number) => i * 65536 + j;
const LIMIT = 12;

export class CivicIndex {
  private readonly groups: { terms: string[]; list: Civic[] }[] = [];
  private readonly cells = new Map<number, Civic[]>();
  private readonly ids = new Set<string>();
  has(id: string) { return this.ids.has(id); }
  readonly area: string;
  constructor(pack: CivicPack) {
    this.area = pack.area;
    const [e, n] = pack.village;
    for (const [street, community, rows] of pack.groups) {
      const list: Civic[] = [];
      for (const [pid, number, roadId, east, north, fe, fn] of rows) {
        if (!pid || !street || !community || !/^[1-9]\d*(?:[A-Z]|-\d+)?$/.test(number) ||
            ![east, north, fe, fn, e, n, roadId].every(Number.isFinite)) continue;
        const p = { id: 'ns:' + pid + ':' + number, area: pack.area, number, street, community,
          label: number + ' ' + street, east, north, x: east - e, z: n - north, roadId, frontX: fe - e, frontZ: n - fn };
        this.ids.add(p.id); list.push(p);
        const key = cell(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
        const nearby = this.cells.get(key) ?? [];
        nearby.push(p); this.cells.set(key, nearby);
      }
      this.groups.push({ terms: words(street + ' ' + community), list });
    }
  }

  *matches(number: string, terms: string[]): Generator<Civic> {
    for (const group of this.groups) {
      if (!terms.every(t => group.terms.some(w => /^\d+$/.test(t) ? w === t : w.startsWith(t)))) continue;
      for (const p of group.list) {
        if (!number || p.number === number || p.number.replace(/[A-Z]$|-\d+$/, '') === number) yield p;
      }
    }
  }

  /** Only look beside the named, ground-level road under the wheels. Keep the old number through a close tie. */
  nearest(roadId: number, street: string, x: number, z: number, previous?: Civic): Civic | undefined {
    let best: Civic | undefined, score = Infinity;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const list = this.cells.get(cell(a, b));
      if (!list) continue;
      for (const p of list) {
        if (p.roadId !== roadId || p.street !== street || Math.hypot(x - p.frontX, z - p.frontZ) > 55) continue;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > 75) continue;
        const cost = d - (p === previous ? 3 : 0);
        if (cost < score) { best = p; score = cost; }
      }
    }
    return best;
  }
}

/** Pass the Vite loaders from main. Skip a missing chunk without losing other maps or ordinary destinations. */
export async function loadCivics(loaders: Record<string, () => Promise<CivicPack>>, area?: string, village?: readonly number[]) {
  const indexes = await Promise.all(Object.entries(loaders).map(async ([path, load]) => {
    if (area && path !== './civics/' + area + '.json') return;
    try {
      const pack = await load();
      if (path !== './civics/' + pack.area + '.json' || village && (village[0] !== pack.village[0] || village[1] !== pack.village[1])) return;
      return new CivicIndex(pack);
    } catch { return; }
  }));
  return indexes.filter((index): index is CivicIndex => !!index);
}

/** A partial street or community is a suggestion, not evidence of a particular address. */
export function exactAddress(query: string, point: Civic): boolean {
  const key = words(query).join(' ').replace(/^(\d+) ([a-z]) /, (match, n, suffix) =>
    point.number.toLowerCase() === n + suffix ? n + suffix + ' ' : match);
  const street = words(point.label).join(' ');
  return key === street || key === street + ' ' + words(point.community).join(' ');
}

/** Omit area for the planner. The same point may lie in two overlapping playable maps. */
export function searchCivics(indexes: readonly CivicIndex[], query: string, area?: string, accept?: (p: Civic) => boolean): Civic[] {
  const text = query.trim().slice(0, 100).toUpperCase();
  const leading = text.match(/^#?(\d+)(?:[ -]?([A-Z])(?=[\s,]|$)|-(\d+)\b)?(?=\W|$)/);
  const number = leading ? leading[1] + (leading[2] ?? (leading[3] ? '-' + leading[3] : '')) : '';
  const terms = words(text.slice(leading?.[0].length ?? 0));
  if (!number && terms.join('').length < 3) return [];
  const found = new Map<string, Civic>();
  // A separated letter can also be the first initial of a street name.
  const variants = [{ number, terms, initial: '' }];
  if (leading?.[2] && leading[0].includes(' ')) variants.push({ number: leading[1], terms, initial: leading[2] });
  for (const variant of variants) for (const index of indexes) {
    if (area && area !== index.area) continue;
    for (const p of index.matches(variant.number, variant.terms)) {
      if (variant.initial && !p.street.toUpperCase().startsWith(variant.initial + ' ')) continue;
      if ((!accept || accept(p)) && !found.has(p.id)) found.set(p.id, p);
      if (found.size === LIMIT) return [...found.values()];
    }
  }
  return [...found.values()];
}

export class CivicHud {
  private previous?: Civic;
  constructor(private readonly index: CivicIndex, private readonly roads: Pick<Roads, 'nearest' | 'bridgeDeck'>) {}
  label(v: { roadName: string | null; x: number; z: number; heading: number; airborne: boolean }): string | undefined {
    const { x, z, roadName } = v;
    const hit = roadName && !v.airborne && this.roads.nearest(x, z, 12);
    // At a turn the road name can change before the car has left the crossing.
    this.previous = hit && hit.road.name === roadName && !hit.road.bridge && hit.dist <= hit.road.halfWidth + 1 &&
      Math.abs(Math.cos(v.heading - hit.heading)) > .8 && !this.roads.bridgeDeck(x, z, 1)
      ? this.index.nearest(hit.road.id, roadName!, x, z, this.previous) : undefined;
    return this.previous?.label;
  }
}

/** Aim just to the address side of the centre line. Do not let a cheaper route pick a neighbouring street. */
export function civicStop(civic: Civic) {
  const dx = civic.x - civic.frontX, dz = civic.z - civic.frontZ;
  const fraction = Math.min(1, 3 / (Math.hypot(dx, dz) || 1));
  // A fitted junction can move the centre line by nearly 27 m. The cab still requires the same road ID and name.
  const { area, label, east, north } = civic;
  return { civic, area, label, east, north, x: civic.frontX + dx * fraction, z: civic.frontZ + dz * fraction, reach: 27 };
}
