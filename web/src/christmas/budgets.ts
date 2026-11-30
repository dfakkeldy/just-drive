/**
 * Hard per-house, showcase-street and area budgets for the Christmas display kit.
 * Pure rules: enforced by runtime compilation and by the Node check rows.
 */

export const HOUSE_BUDGET = Object.freeze({
  /** Maximum glowing bulbs (Points vertices) emitted by a single house display. */
  maxBulbs: 320,
  /** Maximum logical prop instances (wreaths, garlands, trees, figures, stakes, stars/signs) on one house. */
  maxProps: 48,
  /** Maximum real night light pools contributed by one house to the land shader. */
  maxLightPools: 2,
  /** Maximum triangles emitted by one house's solid + glowing prop geometry. */
  maxTriangles: 1800,
  /** Extra draw calls per house: 0 because all houses share the batched area renderers. */
  maxExtraDrawCallsPerHouse: 0,
});

export const STREET_BUDGET = Object.freeze({
  /** Showcase-street sliding window radius (metres). */
  windowMetres: 250,
  /** Max bulbs inside any 250 m showcase-street window. */
  maxBulbsDesktop: 4000,
  maxBulbsPhone: 1800,
  /** Max prop instances inside any 250 m showcase-street window. */
  maxPropsDesktop: 360,
  maxPropsPhone: 200,
  /** Max real night light pools active near a showcase street (capped by night shader pool slots). */
  maxActiveLightPoolsDesktop: 8,
  maxActiveLightPoolsPhone: 4,
});

export const AREA_BUDGET = Object.freeze({
  /** Maximum draw calls added by the entire Christmas display system (bulbs + solid props + glow props + optional signs). */
  maxDisplayDrawCalls: 4,
  /** Maximum total draw calls including the mail car Santa hat or night beacon halo. */
  maxTotalDrawCalls: 5,
  /** Maximum triangles across all decorated houses + depot in one area. */
  maxTrianglesDesktop: 60000,
  maxTrianglesPhone: 25000,
  /** Maximum total bulbs across an entire area. */
  maxBulbsDesktop: 16000,
  maxBulbsPhone: 6500,
});

export interface HouseMetrics {
  buildingId: number;
  x: number;
  z: number;
  bulbs: number;
  props: number;
  lightPools: number;
  triangles: number;
  custom: boolean;
}

export interface BudgetViolation {
  scope: 'house' | 'street' | 'area';
  subject: string;
  metric: string;
  actual: number;
  limit: number;
}

export function auditHouseBudget(m: HouseMetrics): BudgetViolation[] {
  const out: BudgetViolation[] = [];
  const sub = `house:${m.buildingId}`;
  if (m.bulbs > HOUSE_BUDGET.maxBulbs) out.push({ scope: 'house', subject: sub, metric: 'bulbs', actual: m.bulbs, limit: HOUSE_BUDGET.maxBulbs });
  if (m.props > HOUSE_BUDGET.maxProps) out.push({ scope: 'house', subject: sub, metric: 'props', actual: m.props, limit: HOUSE_BUDGET.maxProps });
  if (m.lightPools > HOUSE_BUDGET.maxLightPools) out.push({ scope: 'house', subject: sub, metric: 'lightPools', actual: m.lightPools, limit: HOUSE_BUDGET.maxLightPools });
  if (m.triangles > HOUSE_BUDGET.maxTriangles) out.push({ scope: 'house', subject: sub, metric: 'triangles', actual: m.triangles, limit: HOUSE_BUDGET.maxTriangles });
  return out;
}

export function auditStreetBudget(houses: readonly HouseMetrics[], low: boolean): BudgetViolation[] {
  const out: BudgetViolation[] = [];
  const r2 = STREET_BUDGET.windowMetres ** 2;
  const maxBulbs = low ? STREET_BUDGET.maxBulbsPhone : STREET_BUDGET.maxBulbsDesktop;
  const maxProps = low ? STREET_BUDGET.maxPropsPhone : STREET_BUDGET.maxPropsDesktop;
  let worstBulbs = 0, worstBulbsAt = -1;
  let worstProps = 0, worstPropsAt = -1;
  for (let i = 0; i < houses.length; i++) {
    const a = houses[i];
    let bulbs = 0, props = 0;
    for (let j = 0; j < houses.length; j++) {
      const b = houses[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      if (dx * dx + dz * dz <= r2) {
        bulbs += b.bulbs;
        props += b.props;
      }
    }
    if (bulbs > worstBulbs) { worstBulbs = bulbs; worstBulbsAt = a.buildingId; }
    if (props > worstProps) { worstProps = props; worstPropsAt = a.buildingId; }
  }
  if (worstBulbs > maxBulbs) out.push({ scope: 'street', subject: `near:${worstBulbsAt}`, metric: 'bulbs', actual: worstBulbs, limit: maxBulbs });
  if (worstProps > maxProps) out.push({ scope: 'street', subject: `near:${worstPropsAt}`, metric: 'props', actual: worstProps, limit: maxProps });
  return out;
}

export function auditAreaBudget(
  houses: readonly HouseMetrics[],
  totals: { drawCalls: number; triangles: number; bulbs: number },
  low: boolean,
): BudgetViolation[] {
  const out: BudgetViolation[] = [];
  for (const h of houses) out.push(...auditHouseBudget(h));
  out.push(...auditStreetBudget(houses, low));
  const maxTris = low ? AREA_BUDGET.maxTrianglesPhone : AREA_BUDGET.maxTrianglesDesktop;
  const maxBulbs = low ? AREA_BUDGET.maxBulbsPhone : AREA_BUDGET.maxBulbsDesktop;
  if (totals.drawCalls > AREA_BUDGET.maxDisplayDrawCalls) {
    out.push({ scope: 'area', subject: 'area', metric: 'drawCalls', actual: totals.drawCalls, limit: AREA_BUDGET.maxDisplayDrawCalls });
  }
  if (totals.triangles > maxTris) {
    out.push({ scope: 'area', subject: 'area', metric: 'triangles', actual: totals.triangles, limit: maxTris });
  }
  if (totals.bulbs > maxBulbs) {
    out.push({ scope: 'area', subject: 'area', metric: 'bulbs', actual: totals.bulbs, limit: maxBulbs });
  }
  return out;
}
