/** Minimum east and north, then maximum east and north, in map metres. */
export type CanopyBox = readonly [number, number, number, number];

export interface CanopyExclusion {
  box: CanopyBox;
  test(east: number, north: number): boolean;
}

export function canopyBounds(boxes: readonly CanopyBox[], pad = 0): CanopyBox {
  let minE = Infinity, minN = Infinity, maxE = -Infinity, maxN = -Infinity;
  for (const [e0, n0, e1, n1] of boxes) {
    minE = Math.min(minE, e0);
    minN = Math.min(minN, n0);
    maxE = Math.max(maxE, e1);
    maxN = Math.max(maxN, n1);
  }
  return [minE - pad, minN - pad, maxE + pad, maxN + pad];
}

/** Convert a local x/z box to east/north and allow one metre for rounding. */
export function mapCanopyBounds([x0, z0, x1, z1]: CanopyBox, [e, n]: readonly [number, number]): CanopyBox {
  return [e + x0 - 1, n - z1 - 1, e + x1 + 1, n - z0 + 1];
}

function outside(e: number, n: number, box: CanopyBox): boolean {
  return e < box[0] || n < box[1] || e > box[2] || n > box[3];
}

export function composeCanopyExcludes(exclusions: readonly (CanopyExclusion | null)[]): CanopyExclusion['test'] | undefined {
  const links = exclusions.filter(link => link !== null);
  if (!links.length) return undefined;
  const bounds = canopyBounds(links.map(link => link.box));
  return (e, n) => {
    if (outside(e, n, bounds)) return false;
    for (const { box, test } of links) if (!outside(e, n, box) && test(e, n)) return true;
    return false;
  };
}
