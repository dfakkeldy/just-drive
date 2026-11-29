export type Bounds = [number, number, number, number];

export function insideBounds(x: number, z: number, bounds: Bounds, margin = 0): boolean {
  return x >= bounds[0] + margin && x <= bounds[2] - margin
    && z >= bounds[1] + margin && z <= bounds[3] - margin;
}

/** Find the rectangle that gives the shortest clamp back onto playable land. */
export function nearestBounds(x: number, z: number, base: Bounds, extension: Bounds): Bounds {
  if (insideBounds(x, z, base)) return base;
  if (insideBounds(x, z, extension)) return extension;
  const distance = ([x0, z0, x1, z1]: Bounds) =>
    Math.max(x0 - x, 0, x - x1) ** 2 + Math.max(z0 - z, 0, z - z1) ** 2;
  const join = joinBounds(base, extension);
  const outer = distance(base) <= distance(extension) ? base : extension;
  return distance(join) < distance(outer) ? join : outer;
}

export function joinBounds(base: Bounds, extension: Bounds): Bounds {
  // The base boundary has a 120 m terrain inset. In this approach strip,
  // open half of that inset so Blackstone can bend east before the next tile.
  return [Math.max(base[0], extension[0]), extension[3], Math.min(base[2] + 60, extension[2]), base[1]];
}

/** The northern extension and its approach meet the old boundary without opening its sides. */
export function insidePlayable(x: number, z: number, base: Bounds | null, extension: Bounds | null, margin = 0, depth = margin): boolean {
  if (!base) return true;
  if (x - margin >= base[0] && x + margin <= base[2]
      && z - depth >= base[1] && z + depth <= base[3]) return true;
  if (!extension) return false;
  if (x - margin >= extension[0] && x + margin <= extension[2]
      && z - depth >= extension[1] && z + depth <= extension[3]) return true;
  if (z - depth < extension[1] || z + depth > base[3]) return false;
  const join = joinBounds(base, extension);
  if (margin === 0 && depth === 0) return [extension, join, base].some(box => insideBounds(x, z, box));
  for (const box of [extension, join, base]) {
    if (z - depth >= box[3] || z + depth <= box[1]) continue;
    if (x - margin < box[0] || x + margin > box[2]) return false;
  }
  return true;
}
