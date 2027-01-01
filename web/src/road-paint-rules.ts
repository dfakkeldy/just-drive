type Point = [number, number];
type RoadPiece = { name?: string | null; kind?: number; bridge?: boolean; correction?: string; pavement?: string; taper?: number[]; halfWidth: number; pts: Point[] };
type Line = { colour: string; form: string; pts: number[][]; worn?: boolean };
type Street = {
  area: string; name: string; start: number[];
  /** Both ends identify a plain paved piece with a painted centre and no width correction. */
  surveyEnd?: number[];
  lines: Line[]; arrows: (number | string)[][]; bars?: (number | string)[][];
};
export type PaintShape = {
  colour: 'yellow' | 'white'; street: string; baseEnd: number; station: number; points: Point[]; worn?: boolean;
  /** Same street name, separate surveyed pieces whose distances each start at zero. */
  surveyKey?: string;
  tint?: readonly [number, number, number]; lift?: number;
  /** Offsets at the individual ground samples of a standing face and its cap. */
  heights?: readonly number[];
  fencePost?: true;
  /** Sample this point once for all vertices of a rigid platform and its furniture. */
  levelAt?: Point;
  /** Each end of a retaining wall follows the road at its foot. The cap
   * must also clear the bank at both edges as Hill height changes. */
  foot?: readonly { road: Point; face: Point; back: Point; top: number }[];
};

function distance(a: number[], b: number[]) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function mix(a: Point, b: Point, t: number): Point {
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

function normal(a: Point, b: Point): Point {
  const d = distance(a, b);
  return [(a[1] - b[1]) / d, (b[0] - a[0]) / d];
}

// The two offset edges meet on the bisector of the turn.
function join(a: Point, b: Point): Point {
  const d = 1 + a[0] * b[0] + a[1] * b[1];
  return [(a[0] + b[0]) / d, (a[1] + b[1]) / d];
}

function move(p: Point, n: Point, d: number): Point {
  return [p[0] + n[0] * d, p[1] + n[1] * d];
}

/** What is wrong with a street, or ''. Check bends and offsets before building the stripe edges. */
function fault(street: Street, pts: Point[], stations: number[], widths: number[]): string {
  // A centre stripe follows even the village loops. Offset lanes and arrows still require gentle bends.
  const centreOnly = !!street.surveyEnd && !street.arrows.length && street.lines.every(l => l.pts.every(p => p[1] === 0));
  const turnLimit = centreOnly ? 0.30 : 0.105, minRadius = centreOnly ? 12 : 40;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = stations[i] - stations[i - 1], b = stations[i + 1] - stations[i];
    const u = normal(pts[i - 1], pts[i]), v = normal(pts[i], pts[i + 1]);
    const turn = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    if (Math.min(a, b) < 0.5 || turn > turnLimit || turn > Math.min(a, b) / minRadius) return `a bend too sharp at ${stations[i].toFixed(0)} m`;
  }
  function width(s: number) {
    if (s <= stations[0]) return widths[0];
    const i = stations.findIndex(at => at >= s);
    if (i < 0) return widths.at(-1)!;
    const t = (s - stations[i - 1]) / (stations[i] - stations[i - 1]);
    return widths[i - 1] + t * (widths[i] - widths[i - 1]);
  }
  for (const { colour, form, pts: p } of street.lines) {
    if (!['yellow', 'white'].includes(colour) || !['double', 'solid', 'dashed'].includes(form)) return `an unknown line ${colour} ${form}`;
    if (p.length < 2 || !p.every(q => q.every(Number.isFinite))) return `a line off the road at ${p[0]?.[0]} m`;
    if (!p.every((q, i) => !i || (q[0] - p[i - 1][0] >= 0.5 && Math.abs(q[1] - p[i - 1][1]) <= 0.35 * (q[0] - p[i - 1][0]) + 1e-9))) {
      return `a line with stations out of order or too steep at ${p[0][0]} m`;
    }
    // Only the part on this land counts. The road edge can bend between two listed points, so look at every corner.
    const start = Math.max(p[0][0], stations[0]), stop = Math.min(p.at(-1)![0], stations.at(-1)!);
    const corners = [start, stop, ...p.map(q => q[0]), ...stations].filter(s => s >= start && s <= stop);
    const offset = (s: number) => {
      const i = Math.max(1, p.findIndex(q => q[0] >= s)), [a, u] = p[i - 1], [b, v] = p[i];
      return u + (v - u) * (s - a) / (b - a);
    };
    if (!corners.every(s => Math.abs(offset(s)) <= width(s) - 0.2 + 1e-9)) return `a line off the road at ${p[0][0]} m`;
  }
  for (const [s, offset, dir, turn] of street.arrows) {
    if (!['e', 'w'].includes(String(dir)) || turn !== 'left') return `an unknown arrow ${dir} ${turn}`;
    if (!(Number(s) >= 1.5 && Number(s) <= stations.at(-1)! - 1.5 && Math.abs(Number(offset)) <= width(Number(s)) - 0.6)) return `an arrow off the road at ${s} m`;
  }
  return '';
}

function middleLine(street: Street, roads: readonly RoadPiece[]) {
  const endAnchor = street.surveyEnd;
  const matches = endAnchor ? roads.filter(r => {
    if (r.name !== street.name || r.kind !== 2 || r.bridge || r.pavement || r.correction || r.pts.length < 2) return false;
    const a = r.pts[0], b = r.pts.at(-1)!;
    return (distance(street.start, a) <= 2 && distance(endAnchor, b) <= 2)
      || (distance(street.start, b) <= 2 && distance(endAnchor, a) <= 2);
  }) : roads.filter(r => r.correction === 'width:' + street.name).sort((a, b) => b.halfWidth - a.halfWidth);
  if (endAnchor && matches.length !== 1) return;
  if (!matches.length || matches[0].halfWidth === matches[1]?.halfWidth) return;
  const pts = matches[0].pts.filter((p, i, a) => !i || distance(p, a[i - 1]) > 0);
  if (pts.length < 2) return;
  const first = distance(street.start, pts[0]), last = distance(street.start, pts.at(-1)!);
  if (Math.min(first, last) > 2) return;
  if (last < first) pts.reverse();

  const stations = [0], widths = pts.map(() => matches[0].halfWidth);
  for (let i = 1; i < pts.length; i++) stations.push(stations[i - 1] + distance(pts[i - 1], pts[i]));
  const baseEnd = stations.at(-1)!;
  const tapers = matches.slice(1).filter(r => r.pavement === 'lane-paint' && r.taper && r.pts.length === 2);
  function extend(dir: number) {
    const end = dir < 0 ? 0 : -1;
    function add(p: Point, width: number) {
      const s = stations.at(end)! + dir * distance(pts.at(end)!, p);
      if (dir < 0) { pts.unshift(p); stations.unshift(s); widths.unshift(width); }
      else { pts.push(p); stations.push(s); widths.push(width); }
    }
    const start = pts.length;
    while (tapers.length) {
      const tip = pts.at(end)!;
      const i = tapers.findIndex(r => r.pts.some(p => distance(p, tip) <= 0.01));
      if (i < 0) break;
      const [piece] = tapers.splice(i, 1);
      const next = distance(piece.pts[0], tip) <= 0.01 ? 1 : 0;
      add(piece.pts[next], piece.taper![next]);
    }
    if (pts.length === start) return;
    // Carry paint across the gap where the road code changes.
    const a = pts.at(end)!, b = pts.at(end - dir)!;
    add(mix(a, b, -2 / distance(a, b)), widths.at(end)!);
  }
  extend(-1);
  extend(1);
  const normals = pts.slice(1).map((p, i) => normal(pts[i], p));
  const wrong = fault(street, pts, stations, widths);
  if (wrong) { console.warn(`Lane paint for ${street.name} skipped: ${wrong}`); return; }
  const joins = pts.map((_, i) => join(normals[i - 1] ?? normals[0], normals[i] ?? normals.at(-1)!));
  function sample(s: number) {
    let i = 0;
    while (i < pts.length - 2 && stations[i + 1] < s) i++;
    const t = (s - stations[i]) / (stations[i + 1] - stations[i]);
    return { p: mix(pts[i], pts[i + 1], t), n: mix(joins[i], joins[i + 1], t), side: normals[i] };
  }
  function centre(s: number, offset: number) {
    const { p, n } = sample(s);
    return move(p, n, offset);
  }
  const end = stations.at(-1)!;
  function readBar(row: (number | string)[]) {
    if (!Array.isArray(row) || row.length !== 6) return;
    const [colour, ...values] = row;
    if (colour !== 'yellow' && colour !== 'white') return;
    if (!values.every((v): v is number => Number.isFinite(v))) return;
    const [start, u, stop, v, width] = values;
    if (start < 0 || start > end || stop < 0 || stop > end) return;
    if (endAnchor && (start !== stop || Math.max(Math.abs(u), Math.abs(v)) > matches[0].halfWidth)) return;
    if (Math.abs(u) > 14 || Math.abs(v) > 14 || width < 0.1 || width > 0.7) return;
    const a = centre(start, u), b = centre(stop, v), length = distance(a, b);
    if (length < 0.5 || length > 14) return;
    return { colour, start, stop, a, b, width, length } as const;
  }
  const bars = [];
  for (const row of street.bars ?? []) {
    const bar = readBar(row);
    if (!bar) { console.warn(`Lane paint for ${street.name} skipped: an invalid bar`); return; }
    bars.push(bar);
  }
  return { stations, sample, end, baseEnd, bars };
}

const leftArrow: Point[][] = [
  [[-1.5, -0.6], [0.72, -0.6], [0.72, -0.32], [-1.5, -0.32]],
  [[0.72, -0.6], [1.08, -0.45], [0.88, -0.25], [0.72, -0.32]],
  [[1.08, -0.45], [1.22, -0.04], [0.94, -0.04], [0.88, -0.25]],
  [[0.66, -0.04], [1.5, -0.04], [1.08, 0.6]],
];

export function paintShapes(streets: Street[], roads: readonly RoadPiece[], area: string, low: boolean) {
  const shapes: PaintShape[] = [];
  for (const data of streets) {
    if (data.area !== area) continue;
    const road = middleLine(data, roads);
    if (!road) continue;
    const street = data.name;
    const from = shapes.length;
    const { stations, sample, end, baseEnd } = road;

    function stripe(line: Line, start: number, stop: number, shift: number) {
      // Keep both road bends and changes in the slope of the paint.
      const knots = [start, ...line.pts.map(p => p[0]).filter(s => s > start + 0.2 && s < stop - 0.2), stop];
      // Avoid a sliver where a knot falls almost on an end, or a bend almost on a knot.
      const bends = stations.filter(s => s > start && s < stop && knots.every(k => Math.abs(k - s) > 0.2));
      const cuts = [...knots, ...bends].sort((a, b) => a - b);
      const centres = cuts.map(s => {
        const i = line.pts.findIndex(([at], j) => j > 0 && at >= s);
        const [a, u] = line.pts[i - 1], [b, v] = line.pts[i];
        const { p, n } = sample(s);
        return move(p, n, shift + u + (v - u) * (s - a) / (b - a));
      });
      const sides = centres.slice(1).map((p, i) => normal(centres[i], p));
      const edges = centres.map((p, i) => {
        const side = sides[i] ?? sides[i - 1];
        let n = join(sides[i - 1] ?? side, side);
        if (!i || i === centres.length - 1) {
          // Cut the ends across the road, even on a taper.
          const cross = sample(cuts[i]).side;
          const scale = cross[0] * side[0] + cross[1] * side[1];
          n = [cross[0] / scale, cross[1] / scale];
        }
        return [move(p, n, -0.07), move(p, n, 0.07)];
      });
      const colour = line.colour === 'yellow' ? 'yellow' : 'white';
      for (let i = 1; i < edges.length; i++) {
        const [a, b] = edges[i - 1], [c, d] = edges[i];
        const count = Math.ceil(Math.max(distance(a, c), distance(b, d)) / (low ? 4 : 2));
        let right = a, left = b;
        for (let j = 1; j <= count; j++) {
          const r = j === count ? c : mix(a, c, j / count);
          const l = j === count ? d : mix(b, d, j / count);
          const station = cuts[i - 1] + (cuts[i] - cuts[i - 1]) * (j - 0.5) / count;
          shapes.push({ baseEnd, colour, street, station, points: [right, r, l, left], worn: line.worn });
          right = r; left = l;
        }
      }
    }

    for (const line of data.lines) {
      const first = line.pts[0][0], start = Math.max(first, stations[0]), stop = Math.min(end, line.pts.at(-1)![0]);
      if (stop - start < 0.05) continue;
      if (line.form === 'dashed') {
        for (let s = first + 9 * Math.floor((start - first) / 9); s < stop && s + 1 <= line.pts.at(-1)![0]; s += 9) {
          const a = Math.max(start, s), b = Math.min(s + 3, stop);
          if (b - a >= 0.05) stripe(line, a, b, 0);
        }
      } else {
        for (const shift of line.form === 'double' ? [-0.115, 0.115] : [0]) stripe(line, start, stop, shift);
      }
    }
    for (const [s, offset, dir] of data.arrows) {
      const station = Number(s);
      const { p, side } = sample(station);
      const centre = move(p, side, Number(offset)), sign = dir === 'e' ? 1 : -1;
      const forward: Point = [side[1], -side[0]];
      for (const polygon of leftArrow) {
        const points = polygon.map(([u, v]) => move(move(centre, forward, sign * u), side, sign * v));
        shapes.push({ baseEnd, street, station, points, colour: 'white' });
      }
    }
    for (const { colour, start, stop, a, b, width, length } of road.bars) {
      // Square both ends to the bar, even where the road bends.
      const n = normal(a, b), count = Math.ceil(length / (low ? 4 : 2));
      let right = move(a, n, -width / 2), left = move(a, n, width / 2);
      for (let i = 1; i <= count; i++) {
        const p = mix(a, b, i / count);
        const r = move(p, n, -width / 2), l = move(p, n, width / 2);
        const station = start + (stop - start) * (i - 0.5) / count;
        shapes.push({ baseEnd, colour, street, station, points: [right, r, l, left] });
        right = r; left = l;
      }
    }
    if (data.area === 'judique' && data.surveyEnd) {
      const surveyKey = street + '/' + data.start.join(',');
      for (let i = from; i < shapes.length; i++) shapes[i].surveyKey = surveyKey;
    }
  }
  return shapes;
}
