// How much of a town's paved streets its lamps light, and which junctions stay dark. Pure: no browser and no land.
// A world is plain data in EPSG:2961 metres: { roads: [{ id, name, kind, half, bridge, pts }], heads: [[east, north, height, power]] }.
// tools/street-lights-browser.mjs reads it from the running game, so the road fits, pole moves and lamps are the drawn ones.

/** Light on flat ground at which the lamps give as much as the clear night sky does (night-rules.ts NIGHT.sky, as the land
 * shader uses it). Below it a driver sees the sky's blue, not the lamp. It is about 21 m from a street lamp's head. */
export const LIT = .095;
/** A lamp's light ends here (the land shader fades it between these two distances). */
const FADE = [40, 65];
export const STEP = 5, JUNCTION_MERGE = 18;

/** One lamp's light on flat ground `across` metres from the point below its head. */
export function lampLight(across, height, power) {
  const d2 = Math.max(across * across + height * height, 4), d = Math.sqrt(d2);
  const t = Math.min(1, Math.max(0, (d - FADE[0]) / (FADE[1] - FADE[0])));
  return power * height / (d2 * d) * (1 - t * t * (3 - 2 * t));
}

/** A lookup of the lamps near a point. */
export function lightAt(heads, cell = FADE[1]) {
  const grid = new Map(), key = (i, j) => i * 100003 + j;
  for (const head of heads) {
    const k = key(Math.floor(head[0] / cell), Math.floor(head[1] / cell));
    (grid.get(k) ?? grid.set(k, []).get(k)).push(head);
  }
  return (e, n) => {
    const i = Math.floor(e / cell), j = Math.floor(n / cell);
    let sum = 0;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++)
      for (const [x, y, h, p] of grid.get(key(a, b)) ?? []) sum += lampLight(Math.hypot(x - e, y - n), h, p);
    return sum;
  };
}

export const RAIL = /^Railroad$/;
/** A public street with asphalt: named, drawn as a highway or paved road, and not a controlled-access highway. */
export const isStreet = r => !!r.name && (r.kind === 1 || r.kind === 2) && !/^Highway 10\d$/.test(r.name);

/** The point of `pts` nearest to (e, n). */
export function project(pts, e, n) {
  let best = { dist: Infinity }, along = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], dx = b[0] - a[0], dn = b[1] - a[1], len = Math.hypot(dx, dn);
    const t = Math.max(0, Math.min(1, ((e - a[0]) * dx + (n - a[1]) * dn) / (len * len || 1)));
    const at = [a[0] + dx * t, a[1] + dn * t], dist = Math.hypot(at[0] - e, at[1] - n);
    if (dist < best.dist) best = { dist, at, along: along + t * len, bearing: Math.atan2(dx, dn) };
    along += len;
  }
  best.length = along;
  return best;
}

export function pointAt(pts, along) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (along <= len || i === pts.length - 1) { const t = len ? Math.min(1, along / len) : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    along -= len;
  }
}

/** Every 5 m of every street inside the town: [east, north, along]. Runs split where a street leaves the town. */
export function streetSamples(world, inside) {
  const runs = [];
  for (const road of world.roads) {
    if (!isStreet(road)) continue;
    let run = null, along = 0, next = 0;
    for (let i = 1; i < road.pts.length; i++) {
      const [a, b] = [road.pts[i - 1], road.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; next <= along + len; next += STEP) {
        const t = len ? (next - along) / len : 0, e = a[0] + (b[0] - a[0]) * t, n = a[1] + (b[1] - a[1]) * t;
        if (!inside(e, n)) { run = null; continue; }
        if (!run) runs.push(run = { road, points: [] });
        run.points.push([e, n, next]);
      }
      along += len;
    }
  }
  return runs;
}

/** Places where three or more arms of named roads meet on the ground and at least one arm is a paved street. */
export function junctions(world, inside) {
  const roads = world.roads.filter(r => r.name && !RAIL.test(r.name) && !r.bridge && r.pts.length > 1 && r.pts.some(p => inside(...p)));
  const boxes = roads.map(r => r.pts.reduce((b, [e, n]) => [Math.min(b[0], e), Math.min(b[1], n), Math.max(b[2], e), Math.max(b[3], n)], [Infinity, Infinity, -Infinity, -Infinity]));
  const near = (i, e, n, m) => e > boxes[i][0] - m && n > boxes[i][1] - m && e < boxes[i][2] + m && n < boxes[i][3] + m;
  const spots = [];
  const add = (e, n) => { if (!spots.some(s => Math.hypot(s[0] - e, s[1] - n) < .5)) spots.push([e, n]); };
  roads.forEach((a, i) => {
    for (const [e, n] of [a.pts[0], a.pts.at(-1)]) roads.forEach((b, j) => {
      // A side street's line can stop at the through road's edge: the junction is on the through road.
      if (i === j || !near(j, e, n, 9)) return;
      const hit = project(b.pts, e, n);
      if (hit.dist < Math.max(1.5, b.half + 1.5)) add(...hit.at);
    });
    // Two through roads that cross.
    for (let j = i + 1; j < roads.length; j++) {
      const b = roads[j];
      if (boxes[i][0] > boxes[j][2] || boxes[j][0] > boxes[i][2] || boxes[i][1] > boxes[j][3] || boxes[j][1] > boxes[i][3]) continue;
      for (let p = 1; p < a.pts.length; p++) for (let q = 1; q < b.pts.length; q++) {
        const [x1, y1] = a.pts[p - 1], [x2, y2] = a.pts[p], [x3, y3] = b.pts[q - 1], [x4, y4] = b.pts[q];
        if (Math.max(x1, x2) < Math.min(x3, x4) || Math.max(x3, x4) < Math.min(x1, x2) || Math.max(y1, y2) < Math.min(y3, y4) || Math.max(y3, y4) < Math.min(y1, y2)) continue;
        const det = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
        if (!det) continue;
        const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / det, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / det;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) add(x1 + t * (x2 - x1), y1 + t * (y2 - y1));
      }
    }
  });
  // One junction can have several meeting points (a dual mouth, a jog between two side streets).
  const groups = [];
  for (const s of spots) {
    const mates = groups.filter(g => g.some(q => Math.hypot(q[0] - s[0], q[1] - s[1]) < JUNCTION_MERGE));
    for (const g of mates) groups.splice(groups.indexOf(g), 1);
    groups.push([s, ...mates.flat()]);
  }
  const found = [];
  for (const group of groups) {
    const e = group.reduce((s, p) => s + p[0], 0) / group.length, n = group.reduce((s, p) => s + p[1], 0) / group.length;
    if (!inside(e, n)) continue;
    let paved = 0; const names = new Set(), bearings = [];
    roads.forEach((r, i) => {
      if (!near(i, e, n, 30)) return;
      let hit = null;
      for (const s of group) { const h = project(r.pts, ...s); if (h.dist < r.half + 2.5 && (!hit || h.dist < hit.dist)) hit = h; }
      if (!hit) return;
      names.add(r.name); if (isStreet(r)) paved++;
      // Look 15 m along each way out. A road cut into pieces at the junction gives each arm once: arms are directions.
      for (const way of [-15, 15]) {
        const at = hit.along + way;
        if (at < 0 || at > hit.length) continue;
        const [x, y] = pointAt(r.pts, at), bearing = Math.atan2(x - hit.at[0], y - hit.at[1]);
        if (!bearings.some(q => Math.cos(q - bearing) > Math.cos(35 * Math.PI / 180))) bearings.push(bearing);
      }
    });
    if (bearings.length >= 3 && paved) found.push({ at: [+e.toFixed(2), +n.toFixed(2)], names: [...names].sort(), arms: bearings.length });
  }
  return found.sort((a, b) => a.names.join().localeCompare(b.names.join()) || a.at[0] - b.at[0]);
}

/** Coverage of a world: junctions lit, metres of street lit, and every unlit stretch of a street. */
export const survey = (world, inside) => ({ junctions: junctions(world, inside), runs: streetSamples(world, inside) });
export function audit(world, inside, known = survey(world, inside)) {
  const light = lightAt(world.heads), places = known.junctions.map(j => ({ ...j, light: light(...j.at) }));
  const streets = new Map(), dark = [];
  for (const { road, points } of known.runs) {
    const row = streets.get(road.name) ?? streets.set(road.name, { name: road.name, metres: 0, lit: 0, longest: 0 }).get(road.name);
    let from = -1;
    for (let i = 0; i <= points.length; i++) {
      const p = points[i], on = p && light(p[0], p[1]) >= LIT;
      if (p) { row.metres += STEP; if (on) row.lit += STEP; }
      if (p && !on) { if (from < 0) from = i; continue; }
      if (from < 0) continue;
      const a = points[from], b = points[i - 1], length = b[2] - a[2] + STEP, mid = points[(from + i - 1) >> 1];
      dark.push({ road, length, from: a, to: b, mid });
      row.longest = Math.max(row.longest, length);
      from = -1;
    }
  }
  const rows = [...streets.values()], sum = key => rows.reduce((s, r) => s + r[key], 0);
  return {
    junctions: places, litJunctions: places.filter(j => j.light >= LIT).length,
    streets: rows.sort((a, b) => b.metres - a.metres), metres: sum('metres'), litMetres: sum('lit'), dark,
  };
}

/** Point in a ring. */
export function within(ring, e, n) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > n) !== (yj > n) && e < (xj - xi) * (n - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** An unlit stretch longer than this is a dark gap. Real street lights hang on the power poles, which stand about 64 m apart
 * here: a lamp on each pole leaves about 24 m of dimmer road between two pools, and one pole without a lamp leaves 88 m. */
export const GAP = 50;
const ARM = { out: 1.5, height: 7.82, power: 150 };
/** The head of a street lamp on a utility pole that is aimed at `bearing` degrees. */
export const poleHead = (at, bearing) => { const a = bearing * Math.PI / 180; return [at[0] + ARM.out * Math.sin(a), at[1] + ARM.out * Math.cos(a), ARM.height, ARM.power]; };

/** The street beside a point, by the distance to its edge, and the compass bearing toward it. */
export function streetBeside(world, e, n, reach = 18) {
  let best = null;
  for (const road of world.roads) {
    if (!isStreet(road) || road.bridge) continue;
    const hit = project(road.pts, e, n), edge = hit.dist - road.half;
    if (edge < reach && (!best || edge < best.edge)) best = { road, edge, at: hit.at, bearing: (Math.atan2(hit.at[0] - e, hit.at[1] - n) * 180 / Math.PI + 360) % 360 };
  }
  return best;
}

/**
 * Choose lamps for the dark junctions first, then for the dark gaps. Every choice stands on a pole that is already there;
 * what no pole can light comes back in `left`, for a separate post or for the report.
 */
export function choosePoles(world, inside) {
  const heads = [...world.heads], chosen = [];
  // A negative road id is a pole of the cross-country power line: the game adds those itself, after the lamps are hung.
  const free = world.poles.filter(p => !p.light && p.road >= 0 && inside(...p.at)).map(p => ({ pole: p, side: streetBeside(world, ...p.at) })).filter(c => c.side)
    .map(c => ({ ...c, head: poleHead(c.pole.at, c.side.bearing) }));
  const crowded = head => heads.some(h => Math.hypot(h[0] - head[0], h[1] - head[1]) < 26 && h[3] > 90);
  const take = (c, why) => { heads.push(c.head); free.splice(free.indexOf(c), 1); chosen.push({ ...c, why }); };
  const known = survey(world, inside), first = audit({ ...world, heads }, inside, known);
  const at = (h, e, n) => lampLight(Math.hypot(h[0] - e, h[1] - n), h[2], h[3]);
  for (const j of first.junctions) {
    const light = lightAt(heads)(...j.at);
    if (light >= LIT) continue;
    const best = free.map(c => ({ c, gain: at(c.head, ...j.at) })).filter(v => v.gain + light >= LIT * 1.15).sort((a, b) => b.gain - a.gain)[0];
    if (best) take(best.c, 'junction');
  }
  for (;;) {
    const now = audit({ ...world, heads }, inside, known), light = lightAt(heads);
    const gaps = now.dark.filter(d => d.length > GAP);
    if (!gaps.length) break;
    const dim = [];
    for (const { road, points } of known.runs) for (const p of points)
      if (gaps.some(g => g.road === road && p[2] >= g.from[2] && p[2] <= g.to[2])) dim.push([p[0], p[1], light(p[0], p[1])]);
    // Take every clear winner of this round that does not stand beside another one of the same round.
    const round = [];
    const scored = free.filter(c => !crowded(c.head)).map(c => ({ c, gain: STEP * dim.filter(p => Math.abs(p[0] - c.head[0]) < 30 && Math.abs(p[1] - c.head[1]) < 30 && p[2] + at(c.head, p[0], p[1]) >= LIT).length }))
      .filter(v => v.gain >= 15).sort((a, b) => b.gain - a.gain || a.c.pole.i - b.c.pole.i);
    for (const { c } of scored) if (!round.some(r => Math.hypot(r.head[0] - c.head[0], r.head[1] - c.head[1]) < 90)) round.push(c);
    if (!round.length) break;
    for (const c of round) take(c, 'gap');
  }
  const last = audit({ ...world, heads }, inside, known);
  return { chosen, heads, known, left: { junctions: last.junctions.filter(j => j.light < LIT), gaps: last.dark.filter(d => d.length > GAP) }, audit: last };
}

/** A separate post: 8 m high, its head 1.95 m out (street-lanterns.ts 'straight'). */
export const postHead = ([e, n, bearing]) => { const a = bearing * Math.PI / 180, rise = 7.8; return [e + 1.95 * Math.sin(a), n + 1.95 * Math.cos(a), rise, 150 * (rise / 7.82) ** 2]; };
/** Places on both verges where a post could light what no pole lights, [east, north, bearing to the street, metres behind the edge]. */
export function postSites(world, left) {
  const sites = [];
  const along = (road, from, to) => {
    for (let m = from; m <= to; m += 4) {
      const [e, n] = pointAt(road.pts, m), [x, y] = pointAt(road.pts, m + 1), len = Math.hypot(x - e, y - n);
      if (len < .5) continue;
      const u = (x - e) / len, v = (y - n) / len;
      for (const side of [1, -1]) for (const back of [2, 2.8, 3.8, 5])
        sites.push([e + side * v * (road.half + back), n - side * u * (road.half + back), (Math.atan2(-side * v, side * u) * 180 / Math.PI + 360) % 360, back]);
    }
  };
  for (const g of left.gaps) along(g.road, g.from[2] + 8, g.to[2] - 8);
  for (const j of left.junctions) for (const road of world.roads) {
    if (!isStreet(road) || road.bridge || !j.names.includes(road.name)) continue;
    const hit = project(road.pts, ...j.at);
    if (hit.dist < road.half + 12) along(road, Math.max(0, hit.along - 20), Math.min(hit.length - 1, hit.along + 20));
  }
  return sites.map(s => s.map(v => +v.toFixed(2)));
}
/** Pick posts among the sites that the running game found clear. */
export function choosePosts(world, inside, heads, sites, known) {
  heads = [...heads]; const posts = [];
  for (let free = sites.map(s => ({ s, head: postHead(s) }));;) {
    const light = lightAt(heads), now = audit({ ...world, heads }, inside, known), gaps = now.dark.filter(d => d.length > GAP), dark = now.junctions.filter(j => j.light < LIT);
    const at = (h, e, n) => lampLight(Math.hypot(h[0] - e, h[1] - n), h[2], h[3]), dim = [];
    for (const { road, points } of known.runs) for (const p of points)
      if (gaps.some(g => g.road === road && p[2] >= g.from[2] && p[2] <= g.to[2])) dim.push([p[0], p[1], light(p[0], p[1])]);
    free = free.filter(c => !heads.some(h => Math.hypot(h[0] - c.head[0], h[1] - c.head[1]) < 24 && h[3] > 90 && !dark.some(j => Math.hypot(j.at[0] - c.head[0], j.at[1] - c.head[1]) < 25)));
    const best = free.map(c => ({ c, gain: 60 * dark.filter(j => j.light + at(c.head, ...j.at) >= LIT * 1.1).length - c.s[3]
      + STEP * dim.filter(p => p[2] + at(c.head, p[0], p[1]) >= LIT).length })).sort((a, b) => b.gain - a.gain)[0];
    if (!best || best.gain < 12) break;
    posts.push(best.c.s.slice(0, 3)); heads.push(best.c.head); free.splice(free.indexOf(best.c), 1);
  }
  return { posts, heads, audit: audit({ ...world, heads }, inside, known) };
}
