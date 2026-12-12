import type { AreaCrossing } from './area-crossings-rules';
import { areaSignLabel } from './area-crossings-rules';
import type { Roads } from './roads';

export type BorderSide = 'N' | 'S' | 'E' | 'W';

export interface CrossingContinuation {
  readonly to: string;
  readonly label: string;
  readonly road: string;
  readonly kind: number;
  readonly side: BorderSide;
  /** Gate in current-area world metres (+x east, +z south). */
  readonly gateX: number;
  readonly gateZ: number;
  /** Gate in EPSG:2961. */
  readonly gateE: number;
  readonly gateN: number;
  /** Outward unit direction in world metres (+x east, +z south). */
  readonly ux: number;
  readonly uz: number;
  /** Immediate straight road continuation past the gate in world metres (used until neighbour roads.json arrives). */
  readonly worldPts: readonly (readonly [number, number])[];
  /** Immediate straight road continuation past the gate in EPSG:2961 (for BigMap). */
  readonly utmPts: readonly (readonly [number, number])[];
}

const SHORT_AREA_LABELS: Readonly<Record<string, string>> = Object.freeze({
  mabou: 'Mabou',
  judique: 'Judique',
  porthood: 'Port Hood',
  glencoe: 'Glencoe',
  westbay: 'West Bay',
  pointtupper: 'Point Tupper',
  cansocauseway: 'Canso Causeway',
});

export function areaMapLabel(areaId: string): string {
  return SHORT_AREA_LABELS[areaId] ?? areaSignLabel(areaId).displayName;
}

const DEG_TO_RAD = Math.PI / 180;

function borderSideFor(ux: number, uz: number, e: number, n: number, mid?: readonly [number, number, number, number]): BorderSide {
  if (mid) {
    const dW = Math.abs(e - mid[0]);
    const dE = Math.abs(mid[2] - e);
    const dS = Math.abs(n - mid[1]);
    const dN = Math.abs(mid[3] - n);
    const min = Math.min(dW, dE, dS, dN);
    if (min === dN) return 'N';
    if (min === dS) return 'S';
    if (min === dE) return 'E';
    return 'W';
  }
  return Math.abs(ux) >= Math.abs(uz) ? (ux >= 0 ? 'E' : 'W') : (uz <= 0 ? 'N' : 'S');
}

/** Build immediate road-continuation geometry and next-area labels for every crossing out of the current area. */
export function buildCrossingContinuations(
  crossings: readonly AreaCrossing[],
  roads: Pick<Roads, 'nearest'> | null,
  village: readonly [number, number],
  mid?: readonly [number, number, number, number],
  stubMetres = 1400,
): readonly CrossingContinuation[] {
  const [ve, vn] = village;
  return crossings.map((c) => {
    const gateX = c.gateE - ve;
    const gateZ = vn - c.gateN;
    const h = c.gateHeading * DEG_TO_RAD;
    const ux = Math.sin(h);
    const uz = -Math.cos(h);
    const un = Math.cos(h);
    const hit = roads?.nearest(gateX, gateZ, Math.max(8, c.halfWidth + 4), (r) => r.kind <= 3) ?? null;
    const kind = hit?.road.kind ?? (c.halfWidth >= 3.5 ? 1 : c.halfWidth >= 2.9 ? 2 : 3);
    const side = borderSideFor(ux, uz, c.gateE, c.gateN, mid);
    const worldPts: [number, number][] = [
      [gateX, gateZ],
      [gateX + ux * 200, gateZ + uz * 200],
      [gateX + ux * stubMetres, gateZ + uz * stubMetres],
    ];
    const utmPts: [number, number][] = [
      [c.gateE, c.gateN],
      [c.gateE + ux * 200, c.gateN + un * 200],
      [c.gateE + ux * stubMetres, c.gateN + un * stubMetres],
    ];
    return {
      to: c.to,
      label: areaMapLabel(c.to),
      road: c.road,
      kind,
      side,
      gateX,
      gateZ,
      gateE: c.gateE,
      gateN: c.gateN,
      ux,
      uz,
      worldPts,
      utmPts,
    };
  });
}
