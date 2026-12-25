/** Rules that clear false tree returns from the land (`terrain.canopyExcludes`), each asked only near the land it can clear. */

/** Minimum east and north, then maximum east and north, in map metres. */
export type CanopyBox = readonly [number, number, number, number];

export interface CanopyRule {
  /** Together these must hold every point `test` can clear. */
  readonly boxes: readonly CanopyBox[];
  readonly test: (east: number, north: number) => boolean;
}

const CELL = 64;

/** A site's x/z box as east and north, one metre wider all round so that rounding cannot leave out its edge. */
export function mapCanopyBox([x0, z0, x1, z1]: CanopyBox, [e, n]: readonly [number, number]): CanopyBox {
  return [e + x0 - 1, n - z1 - 1, e + x1 + 1, n - z0 + 1];
}

/**
 * One test for all the rules, in the order given. The land asks it for every texel it builds, and most land is near no
 * rule, so a map of 64 m cells holds which rules reach each cell (one bit per rule).
 */
export function composeCanopyRules(rules: readonly (CanopyRule | null)[]): CanopyRule['test'] | undefined {
  const used = rules.filter(rule => rule !== null), boxes = used.flatMap(rule => rule.boxes);
  if (used.length > 32) throw new Error('canopy rules: one bit each, 32 at most');
  const minE = Math.min(...boxes.map(b => b[0])), minN = Math.min(...boxes.map(b => b[1]));
  const maxE = Math.max(...boxes.map(b => b[2])), maxN = Math.max(...boxes.map(b => b[3]));
  if (!(maxE >= minE && maxN >= minN)) return undefined;   // no rule, or none with land to clear
  const col = (e: number) => Math.floor((e - minE) / CELL), row = (n: number) => Math.floor((n - minN) / CELL);
  const cols = col(maxE) + 1, cells = new Uint32Array(cols * (row(maxN) + 1));
  used.forEach((rule, i) => {
    for (const [e0, n0, e1, n1] of rule.boxes)
      for (let r = row(n0); r <= row(n1); r++) for (let c = col(e0); c <= col(e1); c++) cells[r * cols + c] |= 1 << i;
  });
  const tests = used.map(rule => rule.test);
  return (e, n) => {
    if (e < minE || e > maxE || n < minN || n > maxN) return false;
    const near = cells[row(n) * cols + col(e)];
    if (near === 0) return false;
    for (let i = 0; i < tests.length; i++) if ((near & 1 << i) !== 0 && tests[i](e, n)) return true;
    return false;
  };
}
