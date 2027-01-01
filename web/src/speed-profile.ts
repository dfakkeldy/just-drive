/** One profile per direction of travel. All stations are metres along the directed edge.
 * A sign is evidence at a point. Its reach along the road is a game decision. */
import { projectOnEdge, sampleEdge, type TourEdge, type TourGraph } from './tour-rules';
import ways from './speed-ways.json';

export interface SpeedStep {
  readonly at: number;
  readonly kmh: number;
  readonly source: 'osm' | 'posted' | 'inferred' | 'fallback';
  readonly way?: number;
}
export type SpeedProfile = readonly SpeedStep[];
export interface SpeedBoard { road: string; x: number; z: number; heading: number; kmh: number }
export interface SpeedSources {
  village: readonly [number, number];
  boards: readonly SpeedBoard[];
}

export function limitAt(profile: SpeedProfile, s: number): SpeedStep {
  let i = profile.length - 1;
  while (i && profile[i].at > s) i--;
  return profile[i];
}

/** The regular cab can have a lower handling limit than the sign. Returns m/s. */
export function cruiseSpeed(edge: TourEdge | undefined, kmh: number): number {
  return Math.min(kmh / 3.6, edge?.kind === 4 ? 4 : edge?.washboard ? 7 : Infinity);
}

/** Free-flow time, including partial first and last sections. */
export function travelTime(profile: SpeedProfile, from: number, to: number, edge?: TourEdge): number {
  let seconds = 0;
  for (let i = 0; i < profile.length && profile[i].at < to; i++) {
    const end = Math.min(to, profile[i + 1]?.at ?? to);
    seconds += Math.max(0, end - Math.max(from, profile[i].at)) / cruiseSpeed(edge, profile[i].kmh);
  }
  return seconds;
}

interface Segment { x: number; z: number; dx: number; dz: number; length: number; forward: number; reverse: number; way: number }
const cell = (x: number, z: number) => Math.floor(x / 100) * 65536 + Math.floor(z / 100);
function wayIndex([east, north]: readonly number[]) {
  const names = new Map<string, Map<number, Segment[]>>();
  for (const row of ways.ways) {
    const [way, name, forward, reverse, ...line] = row as [number, string, number, number, ...number[]];
    const road = name === 'Canso Causeway' ? 'Highway 104' : name;
    const grid = names.get(road) ?? new Map<number, Segment[]>();
    names.set(road, grid);
    for (let i = 2; i < line.length; i++) line[i] += line[i-2];
    for (let i = 2; i < line.length; i += 2) {
      const x = line[i-2] - east, z = north - line[i-1], dx = line[i] - east - x, dz = north - line[i+1] - z;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      const seg = { x, z, dx: dx / length, dz: dz / length, length, forward, reverse, way };
      for (let a = Math.floor((Math.min(x, x+dx)-16)/100); a <= Math.floor((Math.max(x, x+dx)+16)/100); a++)
        for (let b = Math.floor((Math.min(z, z+dz)-16)/100); b <= Math.floor((Math.max(z, z+dz)+16)/100); b++) {
          const key = a * 65536 + b, list = grid.get(key) ?? [];
          list.push(seg); grid.set(key, list);
        }
    }
  }
  return names;
}

function mapped({ x, z, heading }: { x: number; z: number; heading: number }, at: number, grid: Map<number, Segment[]>): SpeedStep | undefined {
  let best = 16, hit: SpeedStep | undefined;
  for (const s of grid.get(cell(x, z)) ?? []) {
    const dot = Math.sin(heading) * s.dx - Math.cos(heading) * s.dz;
    if (Math.abs(dot) < .85) continue;
    const a = x - s.x, b = z - s.z, t = a * s.dx + b * s.dz;
    const d = Math.hypot(a * s.dz - b * s.dx, Math.max(0, -t, t - s.length));
    if (d >= best) continue;
    best = d;
    const kmh = dot > 0 ? s.forward : s.reverse;
    hit = kmh ? { at, kmh, source: 'osm', way: s.way } : undefined;
  }
  return hit;
}

// These are game estimates on missing stretches. Use the same coordinates on both
// sides of a map join. The washboard affects handling separately from the limit.
function estimate(e: TourEdge, east: number, north: number): number | undefined {
  switch (e.roadName) {
    case 'Industrial Park Road': return north < 5051464 ? 70 : 60;
    case 'Reeves Street': return east > 627890 ? 50 : 70;
    case 'Lower River Road': if (north > 5056515) return north > 5057100 ? 80 : 70; break;
    case 'Highway 104': return east > 629000 || east < 620585 ? 100 : east > 624080 ? 50 : 70;
    case 'Highway 4':
      if (east > 629000 && north < 5053800 && east < 630100) return north > 5053370 ? 80 : 60;
      if (east > 624300 && east < 624890) return 50;
      break;
  }
}

// A pair of boards may be tens of metres apart. Shift the nearby mapped
// boundary to the actual post on this approach only. Other boards are repeats.
function approach(b: SpeedBoard, east: number, north: number): [before: number, reach: number] {
  switch (b.road) {
    case 'Industrial Park Road': return [b.kmh === 60 ? 70 : 60, 150];
    case 'Highway 4':
      if (north < 5053400) return [b.kmh === 60 ? 80 : 60, 550];
      if (east > 637000) return [80, 220];
      break;
    case 'Highway 104':
      if (east < 620600) return [b.kmh === 70 ? 100 : 70, 100];
      if (east > 624000 && east < 624200) return [b.kmh === 50 ? 70 : 50, 120];
      break;
    case 'Lower River Road':
      if (north > 5058000) return [50, 80];
      if (north > 5057000) return [b.kmh === 80 ? 70 : 80, 120];
      break;
    case 'Highway 19':
      if (b.kmh === 60 || b.kmh === 80) return [b.kmh === 60 ? 80 : 60, 150];
      if (b.kmh === 90) return [80, 100];
      break;
    case 'Reeves Street': if (b.kmh === 50 && east < 628000) return [70, 110]; break;
  }
  return [0, 0];
}

export function speedProfiles(graph: TourGraph, sources?: SpeedSources): SpeedProfile[] {
  const index = sources && wayIndex(sources.village);
  const signs = graph.edges.map(() => [] as { at: number; board: SpeedBoard }[]);
  for (const board of sources?.boards ?? []) {
    let best = 20, edge = -1, at = 0;
    for (const e of graph.edges) {
      if (e.wrongWay || e.roadName !== board.road) continue;
      const p = projectOnEdge(e, board.x, board.z, { s: 0, dist: 0, side: 0, heading: 0, x: 0, z: 0 });
      if (Math.cos(p.heading - board.heading) < .65 || p.dist >= best) continue;
      best = p.dist; edge = e.id; at = p.s;
    }
    if (edge >= 0) signs[edge].push({ at, board });
  }
  return graph.edges.map(e => {
    const grid = e.roadName && index?.get(e.roadName);
    // Carry the rotary's 50 to the westbound 70 board at the end of its exit.
    const base = e.roadName === 'Highway 104 - Highway 105 Rotary Off' ? 50 : e.kind === 1 ? 70 : e.kind === 2 ? 50 : e.kind === 4 ? 15 : 35;
    const fallback: SpeedStep = { at: 0, kmh: base, source: 'fallback' };
    const local = signs[e.id].sort((a, b) => a.at - b.at);
    if (!sources || !grid && !local.length && e.roadName !== 'Lower River Road') return [fallback];
    const [ve, vn] = sources.village;
    const count = Math.ceil(e.length / 6), interval = e.length / count;
    const raw: SpeedStep[] = [];
    // Sample the same intervals in either direction, away from ambiguous junction vertices.
    for (let i = 0; i < count; i++) {
      const at = i * interval, mid = at + interval / 2;
      const p = sampleEdge(e, mid, 0, { x: 0, z: 0, heading: 0 });
      const east = p.x + ve, north = vn - p.z;
      const match = grid && mapped(p, at, grid), guess = estimate(e, east, north);
      // Highway 4's tagged 60 continues past the observed northbound 80 board.
      const conflict = e.roadName === 'Highway 4' && guess === 80 && match && match.kmh === 60;
      if (match && !conflict) raw.push({ ...match, at });
      else if (guess) raw.push({ at, kmh: guess, source: 'inferred' });
      else raw.push({ ...fallback, at });
    }
    // Suppress isolated matches at forks and short holes between pieces of one zone.
    for (let i = 0; i < count;) {
      let j = i + 1;
      while (j < count && raw[j].kmh === raw[i].kmh) j++;
      const left = raw[i-1], right = raw[j];
      const adjacent = left ?? right;
      // A short match at the start after an even shorter gap is still isolated.
      if (right && j*interval < 40 && right.source === 'fallback') {
        for (let k = 0; k < j; k++) raw[k] = { ...right, at: raw[k].at };
        i = j;
        continue;
      }
      if (adjacent && (j-i)*interval < 40 && (!i || j === count || adjacent.kmh === raw[j].kmh)) {
        for (let k = i; k < j; k++) raw[k] = { at: raw[k].at, kmh: adjacent.kmh, source: 'inferred' };
      }
      i = j;
    }
    for (const [j, { at, board }] of local.entries()) {
      const next = local[j+1]?.at ?? Infinity;
      const [before, reach] = approach(board, board.x + ve, vn - board.z);
      const pin = { at, kmh: board.kmh, source: 'posted' as const };
      const i = raw.findIndex(p => p.at >= at);
      raw.splice(i < 0 ? raw.length : i, 0, pin);
      for (let k = 0; k < raw.length; k++) {
        const p = raw[k];
        if (p.source === 'posted' || p.at >= next) continue;
        const kmh = p.at < at ? before : board.kmh;
        if (kmh && p.kmh !== kmh && (Math.abs(p.at - at) < reach || p.at >= at && p.source === 'fallback'))
          raw[k] = { at: p.at, kmh, source: 'inferred' };
      }
    }
    const steps: SpeedStep[] = [];
    for (const step of raw) {
      const last = steps.at(-1);
      if (last?.at === step.at) { if (step.source === 'posted') steps[steps.length-1] = step; continue; }
      if (!last || last.kmh !== step.kmh || last.source !== step.source || last.way !== step.way) steps.push(step);
    }
    return steps;
  });
}
