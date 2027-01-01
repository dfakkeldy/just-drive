import type { Roads } from './roads';

/** Public map point and its independently matched road frontage. Metres in the destination area's frame. */
export interface Civic {
  readonly id: string; readonly area: string; readonly label: string;
  readonly number: string; readonly street: string; readonly community: string;
  readonly east: number; readonly north: number; readonly x: number; readonly z: number;
  /** Absent on nearby HUD points. Null means the address has no verified approach here. */
  readonly access?: { street: string; along?: number; via?: string } | null;
  readonly roadId: number; readonly frontX: number; readonly frontZ: number;
}
type Row = [number, string, number, number, number, number, number];
type Access = [roadId: number, east: number, north: number, street: string,
  along?: number, via?: string, frontageEast?: number, frontageNorth?: number];
type Extra = [number, string, number, number, Access | null];
export interface CivicPack {
  updated?: Record<string, string>;
  additional?: [string, string, Extra[]][];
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
    const add = (street: string, community: string, rows: Extra[], nearby: boolean) => {
      const list: Civic[] = [];
      for (const [pid, number, east, north, entry] of rows) {
        if (!Number.isSafeInteger(pid) || pid <= 0 || !street || !community || !/^[1-9]\d*(?:[A-Z]|-\d+)?$/.test(number) ||
            ![east, north, e, n].every(Number.isFinite)) continue;
        const [rid, x, y, name, along, via, fx, fy] = entry ?? [];
        // An entrance cannot be farther from the source frontage than the
        // traced lane plus the 10 m map fit and rounding to tenths of a metre.
        const valid = entry && Number.isSafeInteger(rid) && Number.isFinite(x) && Number.isFinite(y) && name &&
          (along === undefined ? name === street : Number.isFinite(along) && along >= 0 &&
            typeof via === 'string' && Number.isFinite(fx) && Number.isFinite(fy) &&
            Math.hypot(x! - fx!, y! - fy!) <= along + 10.2);
        if (nearby && !valid) continue;
        const [roadId, fe, fn] = valid ? entry : [-1, east, north];
        const p: Civic = { id: 'ns:' + pid + ':' + number, area: pack.area, number, street, community,
          label: number + ' ' + street, east, north, x: east - e, z: n - north, roadId, frontX: fe - e, frontZ: n - fn,
          access: nearby ? undefined : valid ? { street: name, along, via: via || street } : null };
        this.ids.add(p.id); list.push(p);
        if (!nearby) continue;
        const key = cell(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
        const cellPoints = this.cells.get(key) ?? [];
        cellPoints.push(p); this.cells.set(key, cellPoints);
      }
      this.groups.push({ terms: words(street + ' ' + community), list });
    };
    for (const [street, community, rows] of pack.groups)
      add(street, community, rows.map(([id, num, rid, x, y, fx, fy]) => [id, num, x, y, [rid, fx, fy, street]]), true);
    for (const [street, community, rows] of pack.additional ?? []) add(street, community, rows, false);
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
      // An older cached pack cannot answer a negative lookup for the full map.
      if (pack.updated && !Array.isArray(pack.additional)) return;
      if (path !== './civics/' + pack.area + '.json' || village && (village[0] !== pack.village[0] || village[1] !== pack.village[1])) return;
      return new CivicIndex(pack);
    } catch { return; }
  }));
  return indexes.filter((index): index is CivicIndex => !!index);
}

// Only a trailing Nova Scotia qualifier can be omitted. Keep the community and all other terms.
const civicQuery = (query: string) => query.trim().replace(
  /(?:,\s*|\s+)(?:NS|N\.S\.?|Nova\s+Scotia)(?:(?:,\s*|\s+)Canada)?$/i, '');

/** A partial street or community is a suggestion, not evidence of a particular address. */
export function exactAddress(query: string, point: Civic): boolean {
  const key = words(civicQuery(query)).join(' ').replace(/^(\d+) ([a-z]) /, (match, n, suffix) =>
    point.number.toLowerCase() === n + suffix ? n + suffix + ' ' : match);
  const street = words(point.label).join(' ');
  return key === street || key === street + ' ' + words(point.community).join(' ');
}

/** Omit area for the planner. The same point may lie in two overlapping playable maps. */
export function searchCivics(indexes: readonly CivicIndex[], query: string, area?: string, accept?: (p: Civic) => boolean): Civic[] {
  const raw = query.trim().slice(0, 100), text = civicQuery(raw).toUpperCase();
  const leading = text.match(/^#?(\d+)(?:[ -]?([A-Z])(?=[\s,]|$)|-(\d+)\b)?(?=\W|$)/);
  const number = leading ? leading[1] + (leading[2] ?? (leading[3] ? '-' + leading[3] : '')) : '';
  const terms = words(text.slice(leading?.[0].length ?? 0));
  if (!number && terms.join('').length < 3) return [];
  const found = new Map<string, Civic>(), exact = new Map<string, Civic>();
  // A separated letter can also be the first initial of a street name.
  const variants = [{ number, terms, initial: '' }];
  if (leading?.[2] && leading[0].includes(' ')) variants.push({ number: leading[1], terms, initial: leading[2] });
  for (const variant of variants) for (const index of indexes) {
    if (area && area !== index.area) continue;
    for (const p of index.matches(variant.number, variant.terms)) {
      if (variant.initial && !p.street.toUpperCase().startsWith(variant.initial + ' ')) continue;
      // A single full address can refer to more than twelve different points.
      // Cap suggestions only. Filter each map copy before deduplicating.
      if (found.has(p.id) || exact.has(p.id)) continue;
      const full = number && terms.length && exactAddress(raw, p);
      if ((!full && found.size >= LIMIT) || (accept && !accept(p))) continue;
      if (full) exact.set(p.id, p);
      else found.set(p.id, p);
      if (!terms.length && found.size === LIMIT) return [...found.values()];
    }
  }
  return exact.size ? [...exact.values()] : [...found.values()];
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

export function civicCurb(access: NonNullable<Civic['access']>, stop: { street: string | null; distance: number }) {
  const entrance = access.along === undefined ? '' : ' · Entrance via ' + access.via;
  return 'Stop on ' + stop.street + entrance + ' · ' + Math.round(stop.distance) + ' m straight to the address.';
}

/** Aim just to the address side of the centre line. Do not let a cheaper route pick a neighbouring street. */
export function civicStop(civic: Civic) {
  const dx = civic.x - civic.frontX, dz = civic.z - civic.frontZ;
  const fraction = Math.min(1, 3 / (Math.hypot(dx, dz) || 1));
  // A fitted junction can move the centre line by nearly 27 m. The cab still requires the same road ID and name.
  const { area, label, east, north } = civic;
  return { civic, area, label, east, north, x: civic.frontX + dx * fraction, z: civic.frontZ + dz * fraction, reach: civic.access === null ? 0 : 27 };
}
