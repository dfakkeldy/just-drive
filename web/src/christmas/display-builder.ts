/**
 * Batched compiler and renderer for the Christmas display kit.
 * Emits ALL decorated houses + Port Hood Depot into at most 2–3 draw calls total:
 *  1. `christmas-bulbs` (THREE.Points, GPU-animated shader: steady/twinkle/chase/fade/wave/sparkle)
 *  2. `christmas-props-solid` (single MeshLambertMaterial batch combining vertex-coloured solid wreaths/garlands/spruces/stakes
 *     with GPU-sway glowing snowmen/reindeer/nutcrackers/gifts/stars/snowflakes)
 *  3. `christmas-signs` (optional 1-draw frustum-culled shared canvas atlas, only created if a display has a text sign)
 * Plus up to 2 real night light pools per house fed into Night.addExtraLamps().
 */
import * as THREE from 'three';
import type { Building, BuildingStyle } from '../buildings';
import {
  AREA_BUDGET,
  HOUSE_BUDGET,
  SHOWCASE_BUDGET,
  STREET_BUDGET,
  auditAreaBudget,
  auditShowcaseHouseBudget,
  auditShowcaseSpacing,
  streetWindowCenters,
  type BudgetViolation,
  type HouseMetrics,
} from './budgets';
import {
  PATTERN_ID,
  resolvePalette,
  validateDisplaySpec,
  type AnimationKind,
  type DisplayArea,
  type FigureSpec,
  type HouseDisplaySpec,
  type LightPattern,
  type LightStyle,
  type LocalPoint3,
  type ShowcasePrimitiveSpec,
  type StarOrSignSpec,
} from './display-schema';
import { buildingAnchors, type BuildingAnchors, type Vec3 } from './placement';
import { displayMatchesBuilding, genericDisplayForHouse, loadAreaCustomDisplays, loadAreaShowcaseDisplays, parseShowcaseSpec, resolveDisplaySpec } from './presets';
import { showcaseHousesForArea } from './showcase-registry';

export interface ExtraNightLamp {
  x: number;
  y: number;
  z: number;
  colour: readonly [number, number, number];
  power: number;
}

const ANIM_ID: Record<AnimationKind, number> = { none: 0, sway: 1, bob: 2, nod: 3 };

const _c = new THREE.Color();
function hexToLinear(hex: string): [number, number, number] {
  _c.set(hex);
  return [_c.r, _c.g, _c.b];
}

export interface SignQuad {
  center: Vec3;
  right: Vec3;
  width: number;
  height: number;
  text: string;
  color: string;
}

export interface YardSeatRecord {
  x: number;
  z: number;
  baseY: number;
  seated: boolean;
  solidStart: number;
  solidEnd: number;
  glowStart: number;
  glowEnd: number;
  bulbStart: number;
  bulbEnd: number;
  signStart: number;
  signEnd: number;
  /** Minimum terrain tile level required before seating (default 6). */
  minLevel?: number;
  /** Optional site probes requiring depot readiness (level >= hasFinest ? 8 : 7 for every probe). */
  probes?: readonly (readonly [number, number])[];
  /** Prefer terrain.meshHeightAt when available (used for Port Hood Depot exterior). */
  useMeshHeight?: boolean;
  /** Optional fallback ground probe coordinates when meshHeightAt(x, z) is null. */
  fallbackCenter?: { readonly x: number; readonly z: number };
  /** Optional light pool emitted only after the prop/building finds its real ground. */
  latePool?: { x: number; yOffset: number; z: number; hex: string; intensity: number };
  /** Optional two-endpoint arch seating data so sloped arches re-seat each endpoint independently. */
  archSeat?: {
    fromX: number;
    fromZ: number;
    toX: number;
    toZ: number;
    fromBaseY: number;
    toBaseY: number;
    /** Normalized [0..1] arch parameter per emitted solid vertex (one entry per 3 floats). */
    solidT: number[];
    /** Normalized [0..1] arch parameter per emitted glow vertex (one entry per 3 floats). */
    glowT: number[];
    /** Normalized [0..1] arch parameter per emitted bulb (one entry per 3 floats). */
    bulbT: number[];
  };
  /** Optional custom terrain-seating callback (e.g. planned guardrail light profile). */
  customSeat?: (terrain: {
    heightAt(x: number, z: number): number | null;
    meshHeightAt?(x: number, z: number): number | null;
    levelAt(x: number, z: number): number;
    hasFinest?(x: number, z: number): boolean;
  }) => { bulbPositions?: readonly number[]; poolY?: number; keepWatching?: boolean } | null;
}

export interface HouseCaps {
  maxBulbs?: number;
  maxProps?: number;
  maxLightPools?: number;
  maxTriangles?: number;
  showcase?: boolean;
  /** When true, emit without clamping so budget audits report exact requested metrics. */
  strictAudit?: boolean;
}

/** Shared geometry & bulb accumulator used by both house displays and the Port Hood Depot exterior. */
export class DisplayAccumulator {
  readonly bulbPos: number[] = [];
  readonly bulbCol: number[] = [];
  readonly bulbSize: number[] = [];
  readonly bulbPhase: number[] = []; // patternId, speed, offset, index

  readonly solidPos: number[] = [];
  readonly solidCol: number[] = [];

  readonly glowPos: number[] = [];
  readonly glowCol: number[] = [];
  readonly glowAnim: number[] = []; // animKind, pivotY, phase, amp

  readonly signs: SignQuad[] = [];
  readonly lightPools: ExtraNightLamp[] = [];
  readonly yardSeats: YardSeatRecord[] = [];

  private houseBulbs = 0;
  private houseProps = 0;
  private houseTris = 0;
  private housePools = 0;
  private houseBulbCap: number = HOUSE_BUDGET.maxBulbs;
  private housePropCap: number = HOUSE_BUDGET.maxProps;
  private housePoolCap: number = HOUSE_BUDGET.maxLightPools;
  private houseTriCap: number = HOUSE_BUDGET.maxTriangles;
  private houseIsShowcase = false;
  private strictAudit = false;
  private bulbLimit: number;
  private triLimit: number;

  constructor(readonly low: boolean, areaLimits?: { maxBulbs?: number; maxTriangles?: number }) {
    this.bulbLimit = areaLimits?.maxBulbs ?? (low ? AREA_BUDGET.maxBulbsPhone : AREA_BUDGET.maxBulbsDesktop);
    this.triLimit = areaLimits?.maxTriangles ?? (low ? AREA_BUDGET.maxTrianglesPhone : AREA_BUDGET.maxTrianglesDesktop);
  }

  beginHouse(caps?: HouseCaps): void {
    this.houseBulbs = 0;
    this.houseProps = 0;
    this.houseTris = 0;
    this.housePools = 0;
    this.houseIsShowcase = !!caps?.showcase;
    this.strictAudit = !!caps?.strictAudit;
    const defBulbs = this.houseIsShowcase
      ? (this.low && !this.strictAudit ? SHOWCASE_BUDGET.phoneMaxBulbs : SHOWCASE_BUDGET.maxBulbs)
      : HOUSE_BUDGET.maxBulbs;
    const defProps = this.houseIsShowcase
      ? (this.low && !this.strictAudit ? SHOWCASE_BUDGET.phoneMaxProps : SHOWCASE_BUDGET.maxProps)
      : HOUSE_BUDGET.maxProps;
    const defPools = this.houseIsShowcase
      ? (this.low && !this.strictAudit ? SHOWCASE_BUDGET.phoneMaxLightPools : SHOWCASE_BUDGET.maxLightPools)
      : HOUSE_BUDGET.maxLightPools;
    const defTris = this.houseIsShowcase
      ? (this.low && !this.strictAudit ? SHOWCASE_BUDGET.phoneMaxTriangles : SHOWCASE_BUDGET.maxTriangles)
      : HOUSE_BUDGET.maxTriangles;
    this.houseBulbCap = Math.min(defBulbs, Math.max(0, caps?.maxBulbs ?? defBulbs));
    this.housePropCap = Math.min(defProps, Math.max(0, caps?.maxProps ?? defProps));
    this.housePoolCap = Math.min(defPools, Math.max(0, caps?.maxLightPools ?? defPools));
    this.houseTriCap = Math.min(defTris, Math.max(0, caps?.maxTriangles ?? defTris));
  }

  finishHouse(buildingId: number, x: number, z: number, custom: boolean): HouseMetrics {
    return {
      buildingId, x, z, custom,
      ...(this.houseIsShowcase ? { showcase: true } : {}),
      bulbs: this.houseBulbs,
      props: this.houseProps,
      lightPools: this.housePools,
      triangles: this.houseTris,
    };
  }

  get totalBulbs(): number { return this.bulbPos.length / 3; }
  get totalTriangles(): number { return (this.solidPos.length + this.glowPos.length) / 9 + this.signs.length * 2; }

  canAddProp(estTris = 16): boolean {
    if (this.strictAudit) return true;
    return this.houseProps < this.housePropCap
      && this.houseTris + estTris <= this.houseTriCap
      && this.totalTriangles + estTris <= this.triLimit;
  }

  markProp(): void { this.houseProps++; }

  addBulb(x: number, y: number, z: number, col: [number, number, number], size: number, pattern: LightPattern, speed: number, offset: number, index: number, bypassHouseCap = false): boolean {
    if (!this.strictAudit) {
      if (!bypassHouseCap && this.houseBulbs >= this.houseBulbCap) return false;
      if (this.totalBulbs >= this.bulbLimit) return false;
    }
    this.bulbPos.push(x, y, z);
    this.bulbCol.push(col[0], col[1], col[2]);
    this.bulbSize.push(size);
    this.bulbPhase.push(PATTERN_ID[pattern], speed, offset, index);
    this.houseBulbs++;
    return true;
  }

  /** Wrap a yard prop (or lazy building like Port Hood Depot) so its vertices shift onto fine terrain once tiles load. */
  recordYardProp(
    x: number,
    z: number,
    baseY: number,
    emit: () => void,
    opts?: {
      minLevel?: number;
      probes?: readonly (readonly [number, number])[];
      useMeshHeight?: boolean;
      fallbackCenter?: { readonly x: number; readonly z: number };
      latePool?: YardSeatRecord['latePool'];
      archSeat?: YardSeatRecord['archSeat'];
      customSeat?: YardSeatRecord['customSeat'];
    },
  ): void {
    const solidStart = this.solidPos.length;
    const glowStart = this.glowPos.length;
    const bulbStart = this.bulbPos.length;
    const signStart = this.signs.length * 18;
    emit();
    const solidEnd = this.solidPos.length;
    const glowEnd = this.glowPos.length;
    const bulbEnd = this.bulbPos.length;
    const signEnd = this.signs.length * 18;
    if (solidEnd > solidStart || glowEnd > glowStart || bulbEnd > bulbStart || signEnd > signStart || opts?.latePool) {
      this.yardSeats.push({
        x, z, baseY, seated: false, solidStart, solidEnd, glowStart, glowEnd, bulbStart, bulbEnd, signStart, signEnd,
        minLevel: opts?.minLevel,
        probes: opts?.probes,
        useMeshHeight: opts?.useMeshHeight,
        fallbackCenter: opts?.fallbackCenter,
        latePool: opts?.latePool,
        archSeat: opts?.archSeat,
        customSeat: opts?.customSeat,
      });
    }
  }

  addLightPool(x: number, y: number, z: number, hex: string, intensity: number, bypassHouseCap = false): boolean {
    if (!this.strictAudit && !bypassHouseCap && this.housePools >= this.housePoolCap) return false;
    const [r, g, b] = hexToLinear(hex);
    this.lightPools.push({ x, y, z, colour: [r, g, b], power: 14 * Math.max(0.3, Math.min(2.0, intensity)) });
    this.housePools++;
    return true;
  }

  addSolidTri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    col: [number, number, number],
    shade = 1,
    bypassHouseCap = false,
  ): void {
    if (!this.strictAudit) {
      if (!bypassHouseCap && this.houseTris >= this.houseTriCap) return;
      if (this.totalTriangles >= this.triLimit) return;
    }
    this.solidPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    const r = col[0] * shade, g = col[1] * shade, b = col[2] * shade;
    this.solidCol.push(r, g, b, r, g, b, r, g, b);
    this.houseTris++;
  }

  addGlowTri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    col: [number, number, number],
    animKind: AnimationKind,
    pivotY: number,
    phase: number,
    amp: number,
    bypassHouseCap = false,
  ): void {
    if (!this.strictAudit) {
      if (!bypassHouseCap && this.houseTris >= this.houseTriCap) return;
      if (this.totalTriangles >= this.triLimit) return;
    }
    this.glowPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.glowCol.push(col[0], col[1], col[2], col[0], col[1], col[2], col[0], col[1], col[2]);
    const id = ANIM_ID[animKind];
    this.glowAnim.push(id, pivotY, phase, amp, id, pivotY, phase, amp, id, pivotY, phase, amp);
    this.houseTris++;
  }

  addSolidBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw: number, col: [number, number, number], bypassHouseCap = false): void {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (lx: number, ly: number, lz: number): [number, number, number] => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const v000 = p(-hx, -hy, -hz), v100 = p(hx, -hy, -hz), v110 = p(hx, hy, -hz), v010 = p(-hx, hy, -hz);
    const v001 = p(-hx, -hy, hz), v101 = p(hx, -hy, hz), v111 = p(hx, hy, hz), v011 = p(-hx, hy, hz);
    const quad = (a: [number, number, number], b: [number, number, number], d: [number, number, number], e: [number, number, number], sh: number) => {
      this.addSolidTri(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2], col, sh, bypassHouseCap);
      this.addSolidTri(a[0], a[1], a[2], d[0], d[1], d[2], e[0], e[1], e[2], col, sh, bypassHouseCap);
    };
    quad(v001, v101, v111, v011, 1.0);
    quad(v100, v000, v010, v110, 0.88);
    quad(v101, v100, v110, v111, 0.92);
    quad(v000, v001, v011, v010, 0.92);
    quad(v011, v111, v110, v010, 1.05);
  }

  addGlowBox(
    cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw: number,
    col: [number, number, number], anim: AnimationKind, pivotY: number, phase: number, amp: number,
  ): void {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (lx: number, ly: number, lz: number): [number, number, number] => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const v000 = p(-hx, -hy, -hz), v100 = p(hx, -hy, -hz), v110 = p(hx, hy, -hz), v010 = p(-hx, hy, -hz);
    const v001 = p(-hx, -hy, hz), v101 = p(hx, -hy, hz), v111 = p(hx, hy, hz), v011 = p(-hx, hy, hz);
    const quad = (a: [number, number, number], b: [number, number, number], d: [number, number, number], e: [number, number, number]) => {
      this.addGlowTri(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2], col, anim, pivotY, phase, amp);
      this.addGlowTri(a[0], a[1], a[2], d[0], d[1], d[2], e[0], e[1], e[2], col, anim, pivotY, phase, amp);
    };
    quad(v001, v101, v111, v011);
    quad(v100, v000, v010, v110);
    quad(v101, v100, v110, v111);
    quad(v000, v001, v011, v010);
    quad(v011, v111, v110, v010);
  }

  addCone(
    cx: number, baseY: number, cz: number, rBottom: number, height: number, segs: number,
    col: [number, number, number], glow = false, anim: AnimationKind = 'none', pivotY = baseY, phase = 0, amp = 0,
    bypassHouseCap = false,
  ): void {
    const tipY = baseY + height;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * rBottom, z0 = cz + Math.sin(a0) * rBottom;
      const x1 = cx + Math.cos(a1) * rBottom, z1 = cz + Math.sin(a1) * rBottom;
      const sh = 0.85 + 0.15 * Math.cos(a0);
      if (glow) this.addGlowTri(x0, baseY, z0, x1, baseY, z1, cx, tipY, cz, col, anim, pivotY, phase, amp, bypassHouseCap);
      else this.addSolidTri(x0, baseY, z0, x1, baseY, z1, cx, tipY, cz, col, sh, bypassHouseCap);
    }
  }

  addOcta(
    cx: number, cy: number, cz: number, rx: number, ry: number, rz: number,
    col: [number, number, number], glow: boolean, anim: AnimationKind, pivotY: number, phase: number, amp: number,
  ): void {
    const top: [number, number, number] = [cx, cy + ry, cz];
    const bot: [number, number, number] = [cx, cy - ry, cz];
    const ring: [number, number, number][] = [
      [cx + rx, cy, cz], [cx, cy, cz + rz], [cx - rx, cy, cz], [cx, cy, cz - rz],
    ];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      if (glow) {
        this.addGlowTri(a[0], a[1], a[2], b[0], b[1], b[2], top[0], top[1], top[2], col, anim, pivotY, phase, amp);
        this.addGlowTri(b[0], b[1], b[2], a[0], a[1], a[2], bot[0], bot[1], bot[2], col, anim, pivotY, phase, amp);
      } else {
        this.addSolidTri(a[0], a[1], a[2], b[0], b[1], b[2], top[0], top[1], top[2], col, 1.0);
        this.addSolidTri(b[0], b[1], b[2], a[0], a[1], a[2], bot[0], bot[1], bot[2], col, 0.82);
      }
    }
  }

  /** Emit a string of bulbs along a 3D segment with optional catenary droop and icicle drops. */
  emitString(
    a: Vec3, b: Vec3, style: LightStyle, phaseSeed: number,
    icicles = false, spacingScale = 1, bypassHouseCap = false,
  ): void {
    const colors = resolvePalette(style.palette).map(hexToLinear);
    const pattern = style.pattern ?? 'steady';
    const speed = style.speed ?? 1.0;
    const baseSpacing = (style.spacing ?? 0.45) * spacingScale;
    const size = (style.size ?? 1.0) * 0.24;
    const droop = style.droop ?? 0.04;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 0.15) return;
    const minSpacing = this.houseIsShowcase ? 0.12 : 0.25;
    const rawCount = Math.floor(len / Math.max(minSpacing, baseSpacing)) + 1;
    const maxSegBulbs = this.strictAudit ? rawCount : (this.houseIsShowcase ? 240 : 60);
    const count = Math.max(2, Math.min(maxSegBulbs, rawCount));
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const sag = Math.sin(t * Math.PI) * droop;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t - sag;
      const z = a.z + (b.z - a.z) * t;
      const col = colors[i % colors.length];
      if (!this.addBulb(x, y, z, col, size, pattern, speed, phaseSeed + t * 6.28, i, bypassHouseCap)) break;
      if (icicles && i % 2 === 0) {
        const dropLen = 0.22 + ((i * 7) % 3) * 0.16;
        const dropCount = this.low ? 1 : 2;
        for (let d = 1; d <= dropCount; d++) {
          const dy = (dropLen * d) / dropCount;
          this.addBulb(x, y - dy, z, col, size * 0.82, pattern, speed, phaseSeed + t * 6.28 + d * 0.6, i + d, bypassHouseCap);
        }
      }
    }
  }

  /** Emit a low-poly evergreen wreath with red bow and optional warm mini-lights. */
  emitWreath(center: Vec3, normal: Vec3, radius: number, bowHex: string, lit: boolean, palette?: LightStyle['palette'], bypassHouseCap = false): void {
    if (!bypassHouseCap && !this.canAddProp(20)) return;
    this.markProp();
    const rightX = -normal.z, rightZ = normal.x;
    const pine: [number, number, number] = [0.04, 0.20, 0.06];
    const bow = hexToLinear(bowHex);
    const segs = 8;
    const rOut = radius, rIn = radius * 0.54;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const pt = (r: number, c: number, s: number, off: number): [number, number, number] => [
        center.x + rightX * (r * c) + normal.x * off,
        center.y + r * s,
        center.z + rightZ * (r * c) + normal.z * off,
      ];
      const o0 = pt(rOut, c0, s0, 0.04), o1 = pt(rOut, c1, s1, 0.04);
      const i0 = pt(rIn, c0, s0, 0.02), i1 = pt(rIn, c1, s1, 0.02);
      const sh = 0.85 + 0.15 * s0;
      this.addSolidTri(o0[0], o0[1], o0[2], o1[0], o1[1], o1[2], i1[0], i1[1], i1[2], pine, sh, bypassHouseCap);
      this.addSolidTri(o0[0], o0[1], o0[2], i1[0], i1[1], i1[2], i0[0], i0[1], i0[2], pine, sh, bypassHouseCap);
    }
    // Red ribbon bow at bottom of wreath.
    const bx = center.x + normal.x * 0.07, by = center.y - radius * 0.78, bz = center.z + normal.z * 0.07;
    const bw = radius * 0.34, bh = radius * 0.24;
    this.addSolidTri(bx, by, bz, bx - rightX * bw, by + bh * 0.6, bz - rightZ * bw, bx - rightX * bw, by - bh * 0.6, bz - rightZ * bw, bow, 1.0, bypassHouseCap);
    this.addSolidTri(bx, by, bz, bx + rightX * bw, by - bh * 0.6, bz + rightZ * bw, bx + rightX * bw, by + bh * 0.6, bz + rightZ * bw, bow, 1.0, bypassHouseCap);
    if (lit) {
      const cols = resolvePalette(palette, 'warm-white').map(hexToLinear);
      const nBulbs = 6;
      for (let i = 0; i < nBulbs; i++) {
        const a = (i / nBulbs) * Math.PI * 2;
        const rMid = (rOut + rIn) * 0.5;
        this.addBulb(
          center.x + rightX * (rMid * Math.cos(a)) + normal.x * 0.075,
          center.y + rMid * Math.sin(a),
          center.z + rightZ * (rMid * Math.cos(a)) + normal.z * 0.075,
          cols[i % cols.length], 0.19, 'twinkle', 0.8, i * 1.1, i, bypassHouseCap,
        );
      }
    }
  }

  /** Emit a scalloped evergreen garland along a segment with optional red bows and lights. */
  emitGarland(a: Vec3, b: Vec3, lit: boolean, bows: boolean, palette?: LightStyle['palette'], pattern: LightPattern = 'steady', bypassHouseCap = false): void {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (len < 0.3) return;
    const swags = Math.max(2, Math.min(8, Math.round(len / 1.1)));
    const pine: [number, number, number] = [0.04, 0.22, 0.06];
    const bow: [number, number, number] = [0.68, 0.04, 0.06];
    const cols = resolvePalette(palette, 'warm-white').map(hexToLinear);
    if (!bypassHouseCap && !this.canAddProp(swags * 4)) return;
    this.markProp();
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (let s = 0; s < swags; s++) {
      const t0 = s / swags, t1 = (s + 1) / swags, tm = (t0 + t1) * 0.5;
      const mx = a.x + (b.x - a.x) * tm, my = a.y + (b.y - a.y) * tm - 0.14, mz = a.z + (b.z - a.z) * tm;
      this.addSolidBox(mx, my, mz, 0.14, 0.15, (len / swags) * 0.92, yaw, pine, bypassHouseCap);
      if (bows && s > 0) {
        const jx = a.x + (b.x - a.x) * t0, jy = a.y + (b.y - a.y) * t0 - 0.03, jz = a.z + (b.z - a.z) * t0;
        this.addSolidBox(jx, jy, jz, 0.16, 0.14, 0.16, yaw, bow, bypassHouseCap);
      }
      if (lit) {
        this.addBulb(mx, my - 0.02, mz, cols[s % cols.length], 0.21, pattern, 0.9, s * 0.9, s, bypassHouseCap);
      }
    }
  }

  /** Emit a wrapped yard spruce tree with optional glowing topper star. */
  emitYardTree(pos: Vec3, height: number, style: LightStyle, star: boolean, phaseSeed: number, bypassHouseCap = false): void {
    if (!bypassHouseCap && !this.canAddProp(34)) return;
    this.markProp();
    const pine: [number, number, number] = [0.03, 0.17, 0.05];
    const trunk: [number, number, number] = [0.16, 0.10, 0.06];
    const baseR = height * 0.34;
    this.addSolidBox(pos.x, pos.y + height * 0.12, pos.z, 0.16, height * 0.24, 0.16, 0, trunk, bypassHouseCap);
    // Three tiered low-poly evergreen boughs.
    this.addCone(pos.x, pos.y + height * 0.18, pos.z, baseR, height * 0.44, 7, pine, false, 'none', pos.y, 0, 0, bypassHouseCap);
    this.addCone(pos.x, pos.y + height * 0.42, pos.z, baseR * 0.76, height * 0.38, 7, pine, false, 'none', pos.y, 0, 0, bypassHouseCap);
    this.addCone(pos.x, pos.y + height * 0.64, pos.z, baseR * 0.48, height * 0.34, 6, pine, false, 'none', pos.y, 0, 0, bypassHouseCap);
    // Spiral light wrap from bottom to top.
    const cols = resolvePalette(style.palette).map(hexToLinear);
    const pattern = style.pattern ?? 'twinkle';
    const speed = style.speed ?? 1.0;
    const bulbCount = this.low ? 16 : 26;
    for (let i = 0; i < bulbCount; i++) {
      const t = i / (bulbCount - 1);
      const angle = t * Math.PI * 7.5 + phaseSeed;
      const y = pos.y + height * (0.22 + t * 0.72);
      const r = baseR * (1 - t * 0.86) + 0.05;
      this.addBulb(
        pos.x + Math.cos(angle) * r, y, pos.z + Math.sin(angle) * r,
        cols[i % cols.length], (style.size ?? 1.0) * 0.24, pattern, speed, phaseSeed + t * 6.28, i, bypassHouseCap,
      );
    }
    if (star) {
      const gold: [number, number, number] = [1.0, 0.88, 0.36];
      this.addOcta(pos.x, pos.y + height + 0.08, pos.z, 0.18, 0.22, 0.18, gold, true, 'none', pos.y, 0, 0);
      this.addBulb(pos.x, pos.y + height + 0.08, pos.z, gold, 0.36, 'steady', 1, phaseSeed, 0, bypassHouseCap);
    }
  }

  /** Emit a generic low-poly lawn figure/inflatable (snowman, reindeer, nutcracker, gifts, etc.). */
  emitFigure(pos: Vec3, yaw: number, spec: FigureSpec, phaseSeed: number): void {
    if (!this.canAddProp(42)) return;
    this.markProp();
    const sc = spec.scale ?? 1.0;
    const lit = spec.lit !== false;
    const anim: AnimationKind = spec.animate ?? 'none';
    const amp = anim === 'sway' ? 0.06 : anim === 'bob' ? 0.05 : anim === 'nod' ? 0.05 : 0;
    const cols = resolvePalette(spec.palette, 'red-green').map(hexToLinear);
    const snow: [number, number, number] = [0.96, 0.96, 1.0];
    const red: [number, number, number] = [0.85, 0.08, 0.10];
    const green: [number, number, number] = [0.10, 0.62, 0.22];
    const gold: [number, number, number] = [1.0, 0.82, 0.28];
    const dark: [number, number, number] = [0.08, 0.09, 0.11];
    const orange: [number, number, number] = [0.98, 0.42, 0.06];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (lx: number, ly: number, lz: number): [number, number, number] => [
      pos.x + (lx * c + lz * s) * sc, pos.y + ly * sc, pos.z + (-lx * s + lz * c) * sc,
    ];

    if (spec.kind === 'snowman') {
      this.addOcta(...at(0, 0.42, 0), 0.44 * sc, 0.42 * sc, 0.44 * sc, snow, lit, anim, pos.y, phaseSeed, amp);
      this.addOcta(...at(0, 1.00, 0), 0.33 * sc, 0.32 * sc, 0.33 * sc, snow, lit, anim, pos.y, phaseSeed, amp);
      this.addOcta(...at(0, 1.46, 0), 0.22 * sc, 0.22 * sc, 0.22 * sc, snow, lit, anim, pos.y, phaseSeed, amp);
      // Scarf & top hat + carrot nose.
      this.addGlowBox(...at(0, 1.24, 0), 0.48 * sc, 0.10 * sc, 0.48 * sc, yaw, red, anim, pos.y, phaseSeed, amp);
      this.addSolidBox(...at(0, 1.72, 0), 0.34 * sc, 0.06 * sc, 0.34 * sc, yaw, dark);
      this.addSolidBox(...at(0, 1.88, 0), 0.22 * sc, 0.28 * sc, 0.22 * sc, yaw, dark);
      this.addGlowBox(...at(0, 1.46, 0.24), 0.06 * sc, 0.06 * sc, 0.22 * sc, yaw, orange, anim, pos.y, phaseSeed, amp);
      if (lit) this.addBulb(...at(0, 1.0, 0), [1.0, 0.94, 0.80], 0.42 * sc, 'steady', 1, phaseSeed, 0);
    } else if (spec.kind === 'reindeer' || spec.kind === 'deer-pair') {
      const deer = (ox: number, oz: number, dScale: number) => {
        const col = cols[0] ?? gold;
        const dx = pos.x + (ox * c + oz * s) * sc, dz = pos.z + (-ox * s + oz * c) * sc;
        const ds = sc * dScale;
        const p = (lx: number, ly: number, lz: number): [number, number, number] => [dx + (lx * c + lz * s) * ds, pos.y + ly * ds, dz + (-lx * s + lz * c) * ds];
        // Body, neck, head, 4 legs, antlers.
        this.addGlowBox(...p(0, 0.85, 0), 0.34 * ds, 0.32 * ds, 0.88 * ds, yaw, col, anim, pos.y, phaseSeed, amp);
        this.addGlowBox(...p(0, 1.22, 0.38), 0.18 * ds, 0.48 * ds, 0.20 * ds, yaw, col, anim, pos.y, phaseSeed, amp);
        this.addGlowBox(...p(0, 1.48, 0.54), 0.18 * ds, 0.20 * ds, 0.34 * ds, yaw, col, anim, pos.y, phaseSeed, amp);
        for (const lx of [-0.11, 0.11]) for (const lz of [-0.30, 0.30]) {
          this.addGlowBox(...p(lx, 0.36, lz), 0.07 * ds, 0.72 * ds, 0.07 * ds, yaw, col, anim, pos.y, phaseSeed, amp);
        }
        // Antlers + glowing red nose.
        for (const sx of [-1, 1]) {
          this.addGlowBox(...p(sx * 0.16, 1.72, 0.44), 0.05 * ds, 0.34 * ds, 0.05 * ds, yaw, gold, anim, pos.y, phaseSeed, amp);
        }
        this.addBulb(...p(0, 1.48, 0.74), red, 0.26 * ds, 'steady', 1, phaseSeed, 0);
        if (lit) this.addBulb(...p(0, 0.9, 0.1), col, 0.34 * ds, 'twinkle', 0.8, phaseSeed, 1);
      };
      if (spec.kind === 'deer-pair') { deer(-0.55, 0, 1.0); deer(0.55, 0.28, 0.76); }
      else deer(0, 0, 1.0);
    } else if (spec.kind === 'nutcracker') {
      this.addGlowBox(...at(0, 0.42, 0), 0.34 * sc, 0.84 * sc, 0.24 * sc, yaw, dark, anim, pos.y, phaseSeed, amp);
      this.addGlowBox(...at(0, 1.12, 0), 0.44 * sc, 0.62 * sc, 0.30 * sc, yaw, red, anim, pos.y, phaseSeed, amp);
      this.addGlowBox(...at(0, 1.15, 0.16), 0.42 * sc, 0.10 * sc, 0.04 * sc, yaw, gold, anim, pos.y, phaseSeed, amp);
      this.addGlowBox(...at(0, 1.60, 0), 0.28 * sc, 0.32 * sc, 0.26 * sc, yaw, [0.95, 0.82, 0.70], anim, pos.y, phaseSeed, amp);
      this.addSolidBox(...at(0, 1.94, 0), 0.32 * sc, 0.38 * sc, 0.32 * sc, yaw, dark);
      if (lit) this.addBulb(...at(0, 1.2, 0.2), gold, 0.32 * sc, 'steady', 1, phaseSeed, 0);
    } else if (spec.kind === 'present-stack') {
      const c0 = cols[0] ?? red, c1 = cols[1] ?? green, c2 = cols[2] ?? gold;
      this.addGlowBox(...at(-0.22, 0.28, 0), 0.56 * sc, 0.56 * sc, 0.56 * sc, yaw + 0.12, c0, anim, pos.y, phaseSeed, amp);
      this.addGlowBox(...at(0.32, 0.22, 0.14), 0.44 * sc, 0.44 * sc, 0.44 * sc, yaw - 0.24, c1, anim, pos.y, phaseSeed, amp);
      this.addGlowBox(...at(0.02, 0.72, 0.04), 0.38 * sc, 0.36 * sc, 0.38 * sc, yaw + 0.32, c2, anim, pos.y, phaseSeed, amp);
      if (lit) this.addBulb(...at(0.02, 0.94, 0.04), gold, 0.34 * sc, 'twinkle', 0.9, phaseSeed, 0);
    } else if (spec.kind === 'candy-canes') {
      for (const sx of [-0.36, 0.36]) {
        this.addGlowBox(...at(sx, 0.55, 0), 0.11 * sc, 1.1 * sc, 0.11 * sc, yaw, sx < 0 ? red : snow, anim, pos.y, phaseSeed, amp);
        this.addGlowBox(...at(sx + (sx < 0 ? 0.12 : -0.12), 1.15, 0), 0.30 * sc, 0.12 * sc, 0.11 * sc, yaw, red, anim, pos.y, phaseSeed, amp);
        if (lit) this.addBulb(...at(sx, 1.18, 0), red, 0.26 * sc, 'chase', 1.0, phaseSeed + sx, 0);
      }
    } else if (spec.kind === 'snow-globe') {
      this.addSolidBox(...at(0, 0.22, 0), 0.84 * sc, 0.44 * sc, 0.84 * sc, yaw, red);
      this.addOcta(...at(0, 0.92, 0), 0.62 * sc, 0.60 * sc, 0.62 * sc, [0.75, 0.92, 1.0], true, anim, pos.y, phaseSeed, amp);
      this.addBulb(...at(0, 0.92, 0), [0.85, 0.96, 1.0], 0.48 * sc, 'sparkle', 1.1, phaseSeed, 0);
    } else {
      // 'tree-cone': glowing modern spiral light cone.
      const col = cols[0] ?? green;
      this.addCone(pos.x, pos.y, pos.z, 0.58 * sc, 2.2 * sc, 7, col, true, anim, pos.y, phaseSeed, amp);
      for (let i = 0; i < 10; i++) {
        const t = i / 9, a = t * Math.PI * 5;
        const r = 0.60 * sc * (1 - t * 0.85);
        this.addBulb(pos.x + Math.cos(a) * r, pos.y + (0.2 + t * 1.9) * sc, pos.z + Math.sin(a) * r,
          cols[i % cols.length], 0.26 * sc, 'chase', 1.2, phaseSeed + t * 5, i);
      }
    }
  }

  /** Emit a lit star, snowflake, or holiday greeting sign. */
  emitTopper(pos: Vec3, normal: Vec3, spec: StarOrSignSpec, phaseSeed: number): void {
    if (!this.canAddProp(24)) return;
    this.markProp();
    const sc = spec.scale ?? 1.0;
    const cols = resolvePalette(spec.palette, 'warm-white').map(hexToLinear);
    const col = cols[0];
    const right: Vec3 = { x: -normal.z, y: 0, z: normal.x };
    if (spec.kind === 'sign' && spec.text) {
      const w = Math.min(2.6, Math.max(1.2, spec.text.length * 0.20)) * sc;
      const h = 0.56 * sc;
      this.signs.push({
        center: { x: pos.x + normal.x * 0.14, y: pos.y, z: pos.z + normal.z * 0.14 },
        right, width: w, height: h, text: spec.text.trim(), color: resolvePalette(spec.palette, 'warm-white')[0],
      });
      this.houseTris += 2;
      // Corner bulbs framing the sign.
      for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) {
        this.addBulb(
          pos.x + right.x * w * sx + normal.x * 0.16,
          pos.y + h * sy,
          pos.z + right.z * w * sx + normal.z * 0.16,
          col, 0.24 * sc, spec.pattern ?? 'twinkle', 0.9, phaseSeed, 0,
        );
      }
      return;
    }
    const arms = spec.kind === 'snowflake' ? 6 : 5;
    const rOuter = 0.52 * sc, rInner = spec.kind === 'snowflake' ? 0.14 * sc : 0.22 * sc;
    const cx = pos.x + normal.x * 0.12, cy = pos.y, cz = pos.z + normal.z * 0.12;
    for (let i = 0; i < arms; i++) {
      const a0 = (i / arms) * Math.PI * 2 + Math.PI / 2;
      const aL = a0 - Math.PI / arms, aR = a0 + Math.PI / arms;
      const tip: [number, number, number] = [cx + right.x * Math.cos(a0) * rOuter, cy + Math.sin(a0) * rOuter, cz + right.z * Math.cos(a0) * rOuter];
      const pL: [number, number, number] = [cx + right.x * Math.cos(aL) * rInner, cy + Math.sin(aL) * rInner, cz + right.z * Math.cos(aL) * rInner];
      const pR: [number, number, number] = [cx + right.x * Math.cos(aR) * rInner, cy + Math.sin(aR) * rInner, cz + right.z * Math.cos(aR) * rInner];
      this.addGlowTri(cx, cy, cz, pL[0], pL[1], pL[2], tip[0], tip[1], tip[2], col, 'none', cy, phaseSeed, 0);
      this.addGlowTri(cx, cy, cz, tip[0], tip[1], tip[2], pR[0], pR[1], pR[2], col, 'none', cy, phaseSeed, 0);
      this.addBulb(tip[0], tip[1], tip[2], cols[i % cols.length], 0.26 * sc, spec.pattern ?? 'sparkle', 1.0, phaseSeed + i, i);
    }
    this.addBulb(cx, cy, cz, col, 0.34 * sc, spec.pattern ?? 'steady', 1.0, phaseSeed, 0);
  }
}

/** Compile one HouseDisplaySpec into the shared DisplayAccumulator using building anchors. */
export function compileHouseDisplay(
  acc: DisplayAccumulator,
  spec: HouseDisplaySpec,
  anchors: BuildingAnchors,
  groundAt: (x: number, z: number) => number,
  custom: boolean,
  caps?: HouseCaps,
): HouseMetrics {
  const isShowcase = spec.tier === 'showcase' || !!caps?.showcase;
  acc.beginHouse({ ...caps, showcase: isShowcase });
  const seed = (anchors.buildingId % 97) * 0.37;
  const phoneSimplified = acc.low && isShowcase && !caps?.strictAudit;
  // Slightly wider spacing on phone to stay comfortably inside street & area budgets.
  const spacingScale = phoneSimplified ? 1.65 : acc.low ? (custom ? 1.15 : 1.35) : 1.0;

  // 1. Eave strings
  if (spec.eaves) {
    const want = spec.eaves.faces ?? 'all';
    const segs = anchors.eaves.filter(s => {
      if (want === 'all' || want === 'eaves') return true;
      if (want === 'gables') return s.face === 'left' || s.face === 'right';
      return s.face === want;
    });
    segs.forEach((seg, i) => acc.emitString(seg.a, seg.b, spec.eaves!, seed + i * 1.1, !!spec.eaves!.icicles, spacingScale));
  }

  // 2. Roofline ridge & rakes
  if (spec.roofline) {
    if (spec.roofline.ridge) {
      anchors.ridges.forEach((seg, i) => acc.emitString(seg.a, seg.b, spec.roofline!, seed + 3 + i, false, spacingScale));
    }
    if (spec.roofline.rakes !== false) {
      const wantFront = spec.roofline.faces === 'front';
      const rakes = wantFront ? anchors.rakes.filter(r => r.face === 'front') : anchors.rakes;
      const list = rakes.length ? rakes : anchors.rakes.slice(0, 2);
      list.forEach((seg, i) => acc.emitString(seg.a, seg.b, spec.roofline!, seed + 5 + i, false, spacingScale));
    }
  }

  // 3. Window outlines & candles
  if (spec.windows) {
    const wantFaces = spec.windows.faces ?? 'front';
    const wantStoreys = spec.windows.storeys ?? 'all';
    const wins = anchors.windows.filter(w => {
      const faceOk = wantFaces === 'all' || (wantFaces === 'front' ? w.face === 'front' : w.face === 'left' || w.face === 'right');
      const storeyOk = wantStoreys === 'all' || (wantStoreys === 'ground' ? w.storey === 0 : w.storey > 0);
      return faceOk && storeyOk;
    });
    const cols = resolvePalette(spec.windows.palette, 'warm-white').map(hexToLinear);
    const pat = spec.windows.pattern ?? 'steady';
    const spd = spec.windows.speed ?? 1.0;
    wins.forEach((w, wi) => {
      if (spec.windows!.candles) {
        acc.addBulb(
          w.center.x + w.normal.x * 0.06,
          w.center.y - w.height * 0.22,
          w.center.z + w.normal.z * 0.06,
          [1.0, 0.80, 0.38], 0.42, 'twinkle', 0.45, seed + wi * 1.7, wi,
        );
      } else {
        const hw = w.width * 0.54, hh = w.height * 0.54;
        const cPt = (sx: number, sy: number): Vec3 => ({
          x: w.center.x + w.right.x * hw * sx + w.normal.x * 0.04,
          y: w.center.y + hh * sy,
          z: w.center.z + w.right.z * hw * sx + w.normal.z * 0.04,
        });
        const bl = cPt(-1, -1), br = cPt(1, -1), tr = cPt(1, 1), tl = cPt(-1, 1);
        const wStyle: LightStyle = { ...spec.windows!, spacing: Math.max(0.35, spec.windows!.spacing ?? 0.42), droop: 0 };
        acc.emitString(bl, br, wStyle, seed + wi, false, spacingScale);
        acc.emitString(br, tr, wStyle, seed + wi + 1, false, spacingScale);
        acc.emitString(tr, tl, wStyle, seed + wi + 2, false, spacingScale);
        acc.emitString(tl, bl, wStyle, seed + wi + 3, false, spacingScale);
      }
      void cols; void pat; void spd;
    });
  }

  // 4. Porch & railing wraps
  if (spec.porch) {
    if (spec.porch.rail !== false) {
      anchors.porch.railSegments.forEach((seg, i) => acc.emitString(seg.a, seg.b, spec.porch!, seed + 9 + i, false, spacingScale));
    }
    if (spec.porch.eave && anchors.porch.eaveSegment) {
      acc.emitString(anchors.porch.eaveSegment.a, anchors.porch.eaveSegment.b, spec.porch, seed + 11, false, spacingScale);
    }
    if (spec.porch.posts && anchors.porch.posts.length) {
      const topY = anchors.porch.eaveY ?? (anchors.porch.railY + 0.1);
      const cols = resolvePalette(spec.porch.palette).map(hexToLinear);
      anchors.porch.posts.forEach((post, pi) => {
        const n = acc.low ? 5 : 8;
        for (let k = 0; k < n; k++) {
          const t = k / Math.max(1, n - 1);
          const a = t * Math.PI * 4;
          acc.addBulb(
            post.x + Math.cos(a) * 0.11,
            post.y + t * Math.max(0.8, topY - anchors.porch.floorY),
            post.z + Math.sin(a) * 0.11,
            cols[(pi + k) % cols.length], (spec.porch!.size ?? 1.0) * 0.22,
            spec.porch!.pattern ?? 'steady', spec.porch!.speed ?? 1.0, seed + pi + t * 3, k,
          );
        }
      });
    }
  }

  // 5. Wreaths
  if (spec.wreaths) {
    for (const w of spec.wreaths) {
      const rad = 0.34 * (w.size ?? 1.0);
      const bow = w.bow ?? '#c81d25';
      if (w.target === 'door' && anchors.door) {
        acc.emitWreath(
          { x: anchors.door.center.x, y: anchors.door.center.y + anchors.door.height * 0.14, z: anchors.door.center.z },
          anchors.door.normal, rad, bow, w.lit !== false, w.palette,
        );
      } else if (w.target === 'gable' && anchors.gablePeaks.length) {
        const pk = anchors.gablePeaks[0];
        acc.emitWreath(pk.pos, pk.normal, rad * 1.25, bow, w.lit !== false, w.palette);
      } else if (w.target === 'porch' && anchors.porch.eaveSegment) {
        const s = anchors.porch.eaveSegment;
        acc.emitWreath(
          { x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 - 0.18, z: (s.a.z + s.b.z) * 0.5 },
          { x: anchors.frontNormal.x, y: 0, z: anchors.frontNormal.z }, rad * 1.05, bow, w.lit !== false, w.palette,
        );
      } else if (w.target === 'windows') {
        const frontWins = anchors.windows.filter(win => win.face === 'front' && win.storey === 0).slice(0, 3);
        for (const win of frontWins) {
          acc.emitWreath(win.center, win.normal, rad * 0.78, bow, w.lit !== false, w.palette);
        }
      }
    }
  }

  // 6. Garlands
  if (spec.garlands) {
    for (const g of spec.garlands) {
      if (g.target === 'porch-rail') {
        for (const seg of anchors.porch.railSegments) acc.emitGarland(seg.a, seg.b, g.lit !== false, g.bows !== false, g.palette, g.pattern);
      } else if (g.target === 'porch-eave' && anchors.porch.eaveSegment) {
        acc.emitGarland(anchors.porch.eaveSegment.a, anchors.porch.eaveSegment.b, g.lit !== false, g.bows !== false, g.palette, g.pattern);
      } else if (g.target === 'front-eave') {
        const frontEave = anchors.eaves.find(e => e.face === 'front') ?? anchors.eaves[0];
        if (frontEave) acc.emitGarland(frontEave.a, frontEave.b, g.lit !== false, g.bows !== false, g.palette, g.pattern);
      } else if (g.target === 'door' && anchors.door) {
        const d = anchors.door;
        const rx = -d.normal.z, rz = d.normal.x;
        const hw = d.width * 0.65, topY = d.center.y + d.height * 0.54;
        acc.emitGarland(
          { x: d.center.x - rx * hw + d.normal.x * 0.06, y: topY, z: d.center.z - rz * hw + d.normal.z * 0.06 },
          { x: d.center.x + rx * hw + d.normal.x * 0.06, y: topY, z: d.center.z + rz * hw + d.normal.z * 0.06 },
          g.lit !== false, g.bows !== false, g.palette, g.pattern,
        );
      }
    }
  }

  // 7. Yard trees wrapped in lights
  if (spec.yardTrees) {
    spec.yardTrees.forEach((t, ti) => {
      const dist = t.distance ?? 2.5;
      const h = t.height ?? 2.8;
      if (t.placement === 'flank-door') {
        const left = anchors.yardPoint('porch-left', dist, groundAt);
        const right = anchors.yardPoint('porch-right', dist, groundAt);
        acc.recordYardProp(left.pos.x, left.pos.z, left.pos.y, () => acc.emitYardTree(left.pos, h, t, !!t.star, seed + ti * 2.1));
        acc.recordYardProp(right.pos.x, right.pos.z, right.pos.y, () => acc.emitYardTree(right.pos, h, t, !!t.star, seed + ti * 2.1 + 1.3));
      } else {
        const spot = anchors.yardPoint(t.placement, dist, groundAt);
        acc.recordYardProp(spot.pos.x, spot.pos.z, spot.pos.y, () => acc.emitYardTree(spot.pos, h, t, !!t.star, seed + ti * 2.1));
      }
    });
  }

  // 8. Lawn figures & inflatables
  if (spec.figures) {
    spec.figures.forEach((f, fi) => {
      const spot = anchors.yardPoint(f.placement, f.distance ?? 2.2, groundAt);
      acc.recordYardProp(spot.pos.x, spot.pos.z, spot.pos.y, () => acc.emitFigure(spot.pos, spot.yaw, f, seed + fi * 1.9));
    });
  }

  // 9. Lit stars, snowflakes, or generic greeting signs
  if (spec.toppers) {
    spec.toppers.forEach((tp, ti) => {
      let pos: Vec3;
      let normal: Vec3 = { x: anchors.frontNormal.x, y: 0, z: anchors.frontNormal.z };
      let yardGround: Vec3 | null = null;
      if (tp.placement === 'gable-peak' && anchors.gablePeaks.length) {
        pos = anchors.gablePeaks[0].pos;
        normal = anchors.gablePeaks[0].normal;
      } else if (tp.placement === 'porch-peak' && anchors.porch.eaveSegment) {
        const s = anchors.porch.eaveSegment;
        pos = { x: (s.a.x + s.b.x) * 0.5, y: (s.a.y + s.b.y) * 0.5 + 0.45, z: (s.a.z + s.b.z) * 0.5 };
      } else if (tp.placement === 'yard-front') {
        const ySpot = anchors.yardPoint('front-center', 2.4, groundAt);
        yardGround = ySpot.pos;
        pos = { x: ySpot.pos.x, y: ySpot.pos.y + 1.1, z: ySpot.pos.z };
      } else {
        pos = anchors.frontPoint(0, 0.25, anchors.eave + Math.max(0.4, (anchors.ridge - anchors.eave) * 0.5));
      }
      if (yardGround) acc.recordYardProp(yardGround.x, yardGround.z, yardGround.y, () => acc.emitTopper(pos, normal, tp, seed + 14 + ti));
      else acc.emitTopper(pos, normal, tp, seed + 14 + ti);
    });
  }

  // 10. Ground-stake path lights
  if (spec.pathLights) {
    const pl = spec.pathLights;
    const len = pl.length ?? 5.0;
    const walk = anchors.walkway(len, groundAt);
    const sides = pl.side === 'left' ? [-0.85] : pl.side === 'right' ? [0.85] : [-0.85, 0.85];
    const spacing = Math.max(0.75, (pl.spacing ?? 1.1) * (acc.low ? 1.25 : 1.0));
    const count = Math.max(2, Math.min(8, Math.floor(len / spacing) + 1));
    const cols = resolvePalette(pl.palette).map(hexToLinear);
    const stakeCol: [number, number, number] = pl.stakeKind === 'candy-cane' ? [0.82, 0.08, 0.10] : [0.16, 0.18, 0.20];
    for (const side of sides) {
      for (let i = 0; i < count; i++) {
        const along = (i / Math.max(1, count - 1)) * len;
        const p = walk.sample(along, side);
        acc.recordYardProp(p.x, p.z, p.y, () => {
          if (acc.canAddProp(10)) {
            acc.markProp();
            acc.addSolidBox(p.x, p.y + 0.26, p.z, 0.06, 0.52, 0.06, 0, stakeCol);
          }
          acc.addBulb(
            p.x, p.y + 0.58, p.z, cols[i % cols.length], (pl.size ?? 1.0) * 0.24,
            pl.pattern ?? 'steady', pl.speed ?? 1.0, seed + i * 0.7, i,
          );
        });
      }
    }
  }

  // 11. Night light pools (hard capped at HOUSE_BUDGET.maxLightPools = 2)
  if (spec.lightPools) {
    for (const lp of spec.lightPools) {
      let p: Vec3;
      if (lp.placement === 'porch' && anchors.door) {
        p = { x: anchors.door.center.x + anchors.frontNormal.x * 1.6, y: anchors.base + 2.4, z: anchors.door.center.z + anchors.frontNormal.z * 1.6 };
      } else if (lp.placement === 'yard-left') {
        const s = anchors.yardPoint('front-left', 2.4, groundAt);
        p = { x: s.pos.x, y: s.pos.y + 2.2, z: s.pos.z };
      } else if (lp.placement === 'yard-right') {
        const s = anchors.yardPoint('front-right', 2.4, groundAt);
        p = { x: s.pos.x, y: s.pos.y + 2.2, z: s.pos.z };
      } else if (lp.placement === 'roof') {
        p = anchors.frontPoint(0, 1.5, anchors.ridge + 0.6);
      } else {
        p = anchors.frontPoint(0, 2.2, Math.min(3.4, anchors.eave + 0.4));
      }
      acc.addLightPool(p.x, p.y, p.z, lp.color, lp.intensity ?? 1.0);
    }
  }

  // ---- Showcase-only custom light strings, arches, light nets & 3D primitives ----------------
  if (isShowcase) {
    const localToWorld = (pt: LocalPoint3, baseOverrideY?: number): Vec3 => {
      const p = anchors.frontPoint(pt[0], pt[1], pt[2]);
      return baseOverrideY !== undefined ? { x: p.x, y: baseOverrideY + pt[2], z: p.z } : p;
    };
    const groundForLocal = (u: number, v: number): { x: number; z: number; g: number } => {
      const p = anchors.frontPoint(u, v, 0);
      return { x: p.x, z: p.z, g: groundAt(p.x, p.z) };
    };
    const emitShowcaseTri = (
      a: Vec3, b: Vec3, c: Vec3,
      col: [number, number, number],
      glow: boolean,
      anim: AnimationKind,
      pivotY: number,
      phase: number,
      amp: number,
      shade = 1.0,
    ) => {
      if (glow) acc.addGlowTri(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, col, anim, pivotY, phase, amp);
      else acc.addSolidTri(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, col, shade);
    };
    const rotateEuler = (lx: number, ly: number, lz: number, rot?: readonly [number, number, number]): [number, number, number] => {
      if (!rot || (rot[0] === 0 && rot[1] === 0 && rot[2] === 0)) return [lx, ly, lz];
      const rx = (rot[0] * Math.PI) / 180, ry = (rot[1] * Math.PI) / 180, rz = (rot[2] * Math.PI) / 180;
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const cz = Math.cos(rz), sz = Math.sin(rz);
      // X then Y then Z
      const y1 = ly * cx - lz * sx, z1 = ly * sx + lz * cx;
      const x2 = lx * cy + z1 * sy, z2 = -lx * sy + z1 * cy;
      const x3 = x2 * cz - y1 * sz, y3 = x2 * sz + y1 * cz;
      return [x3, y3, z2];
    };
    const emitTubePts = (
      worldPts: readonly Vec3[],
      radius: number,
      segs: number,
      col: [number, number, number],
      glow: boolean,
      anim: AnimationKind,
      pivotY: number,
      phase: number,
      amp: number,
      paramTOut?: number[],
    ) => {
      if (worldPts.length < 2) return;
      const rings: Vec3[][] = [];
      for (let i = 0; i < worldPts.length; i++) {
        const prev = worldPts[Math.max(0, i - 1)];
        const next = worldPts[Math.min(worldPts.length - 1, i + 1)];
        let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;
        // Stable orthonormal frame around tangent
        const upX = Math.abs(ty) < 0.9 ? 0 : 1, upY = Math.abs(ty) < 0.9 ? 1 : 0, upZ = 0;
        let bx = ty * upZ - tz * upY, by = tz * upX - tx * upZ, bz = tx * upY - ty * upX;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl; by /= bl; bz /= bl;
        const nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;
        const ring: Vec3[] = [];
        const p = worldPts[i];
        for (let s = 0; s < segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
          ring.push({ x: p.x + bx * ca + nx * sa, y: p.y + by * ca + ny * sa, z: p.z + bz * ca + nz * sa });
        }
        rings.push(ring);
      }
      const maxRing = Math.max(1, rings.length - 1);
      for (let i = 0; i < rings.length - 1; i++) {
        const r0 = rings[i], r1 = rings[i + 1];
        const t0 = i / maxRing, t1 = (i + 1) / maxRing;
        for (let s = 0; s < segs; s++) {
          const sn = (s + 1) % segs;
          const sh = 0.85 + 0.15 * Math.cos((s / segs) * Math.PI * 2);
          const before = glow ? acc.glowPos.length : acc.solidPos.length;
          emitShowcaseTri(r0[s], r0[sn], r1[sn], col, glow, anim, pivotY, phase, amp, sh);
          if (paramTOut && (glow ? acc.glowPos.length : acc.solidPos.length) > before) paramTOut.push(t0, t0, t1);
          const before2 = glow ? acc.glowPos.length : acc.solidPos.length;
          emitShowcaseTri(r0[s], r1[sn], r1[s], col, glow, anim, pivotY, phase, amp, sh);
          if (paramTOut && (glow ? acc.glowPos.length : acc.solidPos.length) > before2) paramTOut.push(t0, t1, t1);
        }
      }
    };

    // 12. Custom 3D light strings
    if (spec.lightStrings) {
      spec.lightStrings.forEach((ls, li) => {
        if (ls.points.length < 2) return;
        const midPt = ls.points[ls.points.length >> 1];
        const emit = () => {
          for (let i = 0; i < ls.points.length - 1; i++) {
            const pa = ls.points[i], pb = ls.points[i + 1];
            const wa = ls.groundRelative ? localToWorld(pa, groundForLocal(pa[0], pa[1]).g) : localToWorld(pa);
            const wb = ls.groundRelative ? localToWorld(pb, groundForLocal(pb[0], pb[1]).g) : localToWorld(pb);
            acc.emitString(wa, wb, ls, seed + 20 + li * 1.7 + i * 0.3, !!ls.icicles, spacingScale);
          }
        };
        if (ls.groundRelative) {
          const g0 = groundForLocal(midPt[0], midPt[1]);
          acc.recordYardProp(g0.x, g0.z, g0.g, emit);
        } else {
          emit();
        }
      });
    }

    // 13. Glowing yard/walkway arches (grounded across endpoints on sloped terrain)
    if (spec.lightArches) {
      spec.lightArches.forEach((la, ai) => {
        const gFrom = groundForLocal(la.from[0], la.from[1]);
        const gTo = groundForLocal(la.to[0], la.to[1]);
        const midU = (la.from[0] + la.to[0]) * 0.5, midV = (la.from[1] + la.to[1]) * 0.5;
        const gMid = groundForLocal(midU, midV);
        const solidT: number[] = [], glowT: number[] = [], bulbT: number[] = [];
        const emit = () => {
          const steps = phoneSimplified ? 10 : 18;
          const pts: Vec3[] = [];
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const u = la.from[0] + (la.to[0] - la.from[0]) * t;
            const v = la.from[1] + (la.to[1] - la.from[1]) * t;
            const baseG = gFrom.g + (gTo.g - gFrom.g) * t;
            const y = Math.sin(t * Math.PI) * la.height;
            pts.push(localToWorld([u, v, y], baseG));
          }
          if (la.frame && acc.canAddProp(steps * 12)) {
            acc.markProp();
            const fCol = hexToLinear(la.frameColor ?? '#ffffff');
            const fSegs = phoneSimplified ? 4 : 6;
            const glowFrame = la.glowFrame !== false;
            emitTubePts(pts, la.frameRadius ?? 0.04, fSegs, fCol, glowFrame, 'none', gMid.g, seed + ai, 0, glowFrame ? glowT : solidT);
          }
          // Emit bulbs evenly along the full arch arc
          const cols = resolvePalette(la.palette).map(hexToLinear);
          const pat = la.pattern ?? 'chase';
          const spd = la.speed ?? 1.0;
          const sz = (la.size ?? 1.0) * 0.24;
          const cum: number[] = [0];
          for (let i = 1; i < pts.length; i++) {
            cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
          }
          const totalLen = cum[cum.length - 1];
          const stepM = Math.max(0.12, (la.spacing ?? 0.30) * spacingScale);
          const rawBulbs = Math.floor(totalLen / stepM) + 1;
          const nBulbs = caps?.strictAudit ? Math.max(4, rawBulbs) : Math.max(4, Math.min(180, rawBulbs));
          for (let i = 0; i < nBulbs; i++) {
            const d = (i / Math.max(1, nBulbs - 1)) * totalLen;
            let k = 0;
            while (k < cum.length - 2 && cum[k + 1] < d) k++;
            const segLen = Math.max(1e-5, cum[k + 1] - cum[k]);
            const f = (d - cum[k]) / segLen;
            const px = pts[k].x + (pts[k + 1].x - pts[k].x) * f;
            const py = pts[k].y + (pts[k + 1].y - pts[k].y) * f;
            const pz = pts[k].z + (pts[k + 1].z - pts[k].z) * f;
            if (!acc.addBulb(px, py, pz, cols[i % cols.length], sz, pat, spd, seed + 40 + ai * 1.3 + f, i)) break;
            bulbT.push((k + f) / steps);
          }
        };
        acc.recordYardProp(gMid.x, gMid.z, gMid.g, emit, {
          archSeat: {
            fromX: gFrom.x, fromZ: gFrom.z, toX: gTo.x, toZ: gTo.z,
            fromBaseY: gFrom.g, toBaseY: gTo.g, solidT, glowT, bulbT,
          },
        });
      });
    }

    // 14. 2D light nets / curtains / pixel-art matrices
    if (spec.lightNets) {
      spec.lightNets.forEach((ln, ni) => {
        const cols = resolvePalette(ln.palette).map(hexToLinear);
        const pat = ln.pattern ?? 'twinkle';
        const spd = ln.speed ?? 1.0;
        const sz = (ln.size ?? 1.0) * 0.22;
        const stepC = phoneSimplified && !ln.mask ? 2 : 1;
        const stepR = phoneSimplified && !ln.mask ? 2 : 1;
        const baseG = ln.groundRelative ? groundForLocal(ln.origin[0], ln.origin[1]) : null;
        const emit = () => {
          let idx = 0;
          for (let r = 0; r < ln.rows; r += stepR) {
            const vr = ln.rows === 1 ? 0 : r / (ln.rows - 1);
            const maskRow = ln.mask?.[ln.rows - 1 - r];
            for (let c = 0; c < ln.cols; c += stepC) {
              let colIdx = idx % cols.length;
              if (maskRow !== undefined) {
                const ch = maskRow[c];
                if (ch === '.' || ch === ' ') continue;
                const digit = Number(ch);
                if (digit >= 1 && digit <= 6) colIdx = (digit - 1) % cols.length;
              }
              const uc = ln.cols === 1 ? 0 : c / (ln.cols - 1);
              const u = ln.origin[0] + ln.right[0] * uc + ln.up[0] * vr;
              const v = ln.origin[1] + ln.right[1] * uc + ln.up[1] * vr;
              const y = ln.origin[2] + ln.right[2] * uc + ln.up[2] * vr;
              const w = baseG ? localToWorld([u, v, y], baseG.g) : localToWorld([u, v, y]);
              if (!acc.addBulb(w.x, w.y, w.z, cols[colIdx], sz, pat, spd, seed + 60 + ni + uc * 3 + vr * 2, idx++)) return;
            }
          }
        };
        if (baseG) acc.recordYardProp(baseG.x, baseG.z, baseG.g, emit);
        else emit();
      });
    }

    // 15. Sculpted 3D primitives (box, cylinder, sphere, torus, star, tube)
    if (spec.primitives) {
      const segScale = (n: number, minVal: number) => (phoneSimplified ? Math.max(minVal, Math.round(n * 0.55)) : n);
      spec.primitives.forEach((pr: ShowcasePrimitiveSpec, pi: number) => {
        const col = hexToLinear(pr.color);
        const glow = !!pr.glow;
        const anim: AnimationKind = pr.animate ?? 'none';
        const amp = anim === 'sway' ? 0.05 : anim === 'bob' ? 0.05 : anim === 'nod' ? 0.04 : 0;
        const phase = pr.phase ?? (seed + pi * 0.9);
        const anchorPt: LocalPoint3 = pr.kind === 'tube' ? pr.points[0] : pr.at;
        const gInfo = pr.groundRelative ? groundForLocal(anchorPt[0], anchorPt[1]) : null;
        const baseY = gInfo ? gInfo.g : anchors.base;
        const pivotY = baseY + anchorPt[2];

        const estTris = (() => {
          if (pr.kind === 'box') return 12;
          if (pr.kind === 'cylinder') return segScale(pr.segs ?? 10, 4) * 4;
          if (pr.kind === 'sphere') { const s = segScale(pr.segs ?? 10, 6); return s * s; }
          if (pr.kind === 'torus') return 2 * segScale(pr.segs ?? 14, 6) * segScale(pr.tubeSegs ?? 6, 4);
          if (pr.kind === 'star') return 8 * (pr.points ?? 5);
          return 2 * Math.max(1, pr.points.length - 1) * segScale(pr.segs ?? 6, 4);
        })();

        const emit = () => {
          if (!acc.canAddProp(estTris)) return;
          acc.markProp();
          const ptOf = (lx: number, ly: number, lz: number, rot?: readonly [number, number, number]): Vec3 => {
            const [rx, ry, rz] = rotateEuler(lx, ly, lz, rot);
            return localToWorld([anchorPt[0] + rx, anchorPt[1] + rz, anchorPt[2] + ry], gInfo ? gInfo.g : undefined);
          };

          if (pr.kind === 'box') {
            const [sx, sy, sz] = pr.size;
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const v000 = ptOf(-hx, -hy, -hz, pr.rot), v100 = ptOf(hx, -hy, -hz, pr.rot);
            const v110 = ptOf(hx, hy, -hz, pr.rot), v010 = ptOf(-hx, hy, -hz, pr.rot);
            const v001 = ptOf(-hx, -hy, hz, pr.rot), v101 = ptOf(hx, -hy, hz, pr.rot);
            const v111 = ptOf(hx, hy, hz, pr.rot), v011 = ptOf(-hx, hy, hz, pr.rot);
            const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, sh: number) => {
              emitShowcaseTri(a, b, c, col, glow, anim, pivotY, phase, amp, sh);
              emitShowcaseTri(a, c, d, col, glow, anim, pivotY, phase, amp, sh);
            };
            quad(v001, v101, v111, v011, 1.0);
            quad(v100, v000, v010, v110, 0.88);
            quad(v101, v100, v110, v111, 0.92);
            quad(v000, v001, v011, v010, 0.92);
            quad(v011, v111, v110, v010, 1.05);
            quad(v000, v100, v101, v001, 0.78);
          } else if (pr.kind === 'cylinder') {
            const segs = segScale(pr.segs ?? 10, 4);
            const rb = pr.rBottom, rt = pr.rTop, h = pr.height;
            const botCenter = ptOf(0, 0, 0, pr.rot), topCenter = ptOf(0, h, 0, pr.rot);
            for (let i = 0; i < segs; i++) {
              const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
              const b0 = ptOf(Math.cos(a0) * rb, 0, Math.sin(a0) * rb, pr.rot);
              const b1 = ptOf(Math.cos(a1) * rb, 0, Math.sin(a1) * rb, pr.rot);
              const sh = 0.85 + 0.15 * Math.cos(a0);
              if (rt <= 0.005) {
                emitShowcaseTri(b0, b1, topCenter, col, glow, anim, pivotY, phase, amp, sh);
              } else {
                const t0 = ptOf(Math.cos(a0) * rt, h, Math.sin(a0) * rt, pr.rot);
                const t1 = ptOf(Math.cos(a1) * rt, h, Math.sin(a1) * rt, pr.rot);
                emitShowcaseTri(b0, b1, t1, col, glow, anim, pivotY, phase, amp, sh);
                emitShowcaseTri(b0, t1, t0, col, glow, anim, pivotY, phase, amp, sh);
                emitShowcaseTri(topCenter, t0, t1, col, glow, anim, pivotY, phase, amp, 1.05);
              }
              emitShowcaseTri(botCenter, b1, b0, col, glow, anim, pivotY, phase, amp, 0.78);
            }
          } else if (pr.kind === 'sphere') {
            const segs = segScale(pr.segs ?? 10, 6);
            const rings = Math.max(4, Math.round(segs * 0.65));
            const [rx, ry, rz] = typeof pr.radius === 'number' ? [pr.radius, pr.radius, pr.radius] : pr.radius;
            for (let r = 0; r < rings; r++) {
              const phi0 = (r / rings) * Math.PI, phi1 = ((r + 1) / rings) * Math.PI;
              const sp0 = Math.sin(phi0), cp0 = Math.cos(phi0);
              const sp1 = Math.sin(phi1), cp1 = Math.cos(phi1);
              for (let s = 0; s < segs; s++) {
                const th0 = (s / segs) * Math.PI * 2, th1 = ((s + 1) / segs) * Math.PI * 2;
                const p00 = ptOf(rx * sp0 * Math.cos(th0), ry * cp0, rz * sp0 * Math.sin(th0));
                const p10 = ptOf(rx * sp0 * Math.cos(th1), ry * cp0, rz * sp0 * Math.sin(th1));
                const p01 = ptOf(rx * sp1 * Math.cos(th0), ry * cp1, rz * sp1 * Math.sin(th0));
                const p11 = ptOf(rx * sp1 * Math.cos(th1), ry * cp1, rz * sp1 * Math.sin(th1));
                const sh = 0.85 + 0.15 * cp0;
                if (r > 0) emitShowcaseTri(p00, p10, p11, col, glow, anim, pivotY, phase, amp, sh);
                if (r < rings - 1) emitShowcaseTri(p00, p11, p01, col, glow, anim, pivotY, phase, amp, sh);
              }
            }
          } else if (pr.kind === 'torus') {
            const segs = segScale(pr.segs ?? 14, 6);
            const tSegs = segScale(pr.tubeSegs ?? 6, 4);
            const arcRad = ((pr.arc ?? 360) * Math.PI) / 180;
            const closed = (pr.arc ?? 360) >= 359.5;
            const ringCount = closed ? segs : segs + 1;
            const grid: Vec3[][] = [];
            for (let i = 0; i < ringCount; i++) {
              const a = closed ? (i / segs) * Math.PI * 2 : (i / segs) * arcRad;
              const ca = Math.cos(a), sa = Math.sin(a);
              const ring: Vec3[] = [];
              for (let j = 0; j < tSegs; j++) {
                const b = (j / tSegs) * Math.PI * 2;
                const rCur = pr.radius + Math.cos(b) * pr.tube;
                const lz = Math.sin(b) * pr.tube;
                ring.push(ptOf(ca * rCur, sa * rCur, lz, pr.rot));
              }
              grid.push(ring);
            }
            for (let i = 0; i < segs; i++) {
              const r0 = grid[i], r1 = grid[closed ? (i + 1) % segs : i + 1];
              for (let j = 0; j < tSegs; j++) {
                const jn = (j + 1) % tSegs;
                const sh = 0.86 + 0.14 * Math.sin((j / tSegs) * Math.PI * 2);
                emitShowcaseTri(r0[j], r1[j], r1[jn], col, glow, anim, pivotY, phase, amp, sh);
                emitShowcaseTri(r0[j], r1[jn], r0[jn], col, glow, anim, pivotY, phase, amp, sh);
              }
            }
          } else if (pr.kind === 'star') {
            const arms = pr.points ?? 5;
            const hd = (pr.depth ?? 0.16) * 0.5;
            const frontTip = ptOf(0, 0, hd, pr.rot);
            const backTip = ptOf(0, 0, -hd, pr.rot);
            const ring: Vec3[] = [];
            const totalVerts = arms * 2;
            for (let i = 0; i < totalVerts; i++) {
              const a = (i / totalVerts) * Math.PI * 2 + Math.PI * 0.5;
              const r = i % 2 === 0 ? pr.rOuter : pr.rInner;
              ring.push(ptOf(Math.cos(a) * r, Math.sin(a) * r, 0, pr.rot));
            }
            for (let i = 0; i < totalVerts; i++) {
              const next = (i + 1) % totalVerts;
              emitShowcaseTri(frontTip, ring[i], ring[next], col, glow, anim, pivotY, phase, amp, 1.0);
              emitShowcaseTri(backTip, ring[next], ring[i], col, glow, anim, pivotY, phase, amp, 0.85);
            }
          } else {
            const segs = segScale(pr.segs ?? 6, 4);
            const wPts = pr.points.map(pt => localToWorld(pt, gInfo ? groundForLocal(pt[0], pt[1]).g : undefined));
            emitTubePts(wPts, pr.radius, segs, col, glow, anim, pivotY, phase, amp);
          }
        };

        if (gInfo) acc.recordYardProp(gInfo.x, gInfo.z, gInfo.g, emit);
        else emit();
      });
    }
  }

  return acc.finishHouse(anchors.buildingId, anchors.cx, anchors.cz, custom);
}

export interface ShowcaseAuditResult {
  readonly schemaErrors: readonly string[];
  readonly desktopMetrics: HouseMetrics | null;
  readonly phoneMetrics: HouseMetrics | null;
  readonly violations: readonly BudgetViolation[];
  readonly drawCalls: number;
}

/** Strict unclamped schema + SHOWCASE_BUDGET audit for one showcase house spec (desktop + simplified phone). */
export function auditShowcaseDisplay(
  raw: unknown,
  fileName: string,
  building: Building,
  style: BuildingStyle | undefined,
  village: readonly [number, number],
  exag: number,
  seaLevel: number,
): ShowcaseAuditResult {
  const schemaErrors = validateDisplaySpec(raw, fileName);
  if (schemaErrors.length) {
    return { schemaErrors, desktopMetrics: null, phoneMetrics: null, violations: [], drawCalls: 0 };
  }
  const rawSpec = raw as HouseDisplaySpec;
  if (rawSpec.tier !== 'showcase') {
    return { schemaErrors: ['tier: showcase file must set tier to "showcase"'], desktopMetrics: null, phoneMetrics: null, violations: [], drawCalls: 0 };
  }
  const spec = resolveDisplaySpec(rawSpec);
  const anchors = buildingAnchors(building, style, village, exag, seaLevel);
  // Desktop audit compiles the resolved spec unclamped so design-rule violations cannot be hidden by runtime caps.
  const deskAcc = new DisplayAccumulator(false, { maxBulbs: 1e9, maxTriangles: 1e9 });
  const desktopMetrics = compileHouseDisplay(deskAcc, spec, anchors, () => anchors.base, true, { showcase: true, strictAudit: true });
  // Phone simplified tier is a runtime downsampler (spacing x1.65, reduced segments, capped to phoneMax*); verify it fits.
  const phoneAcc = new DisplayAccumulator(true);
  const phoneMetrics = compileHouseDisplay(phoneAcc, spec, anchors, () => anchors.base, true, { showcase: true });
  const drawCalls = (deskAcc.bulbPos.length > 0 ? 1 : 0)
    + (deskAcc.solidPos.length + deskAcc.glowPos.length > 0 ? 1 : 0)
    + (deskAcc.signs.length > 0 ? 1 : 0);
  const violations: BudgetViolation[] = [
    ...auditShowcaseHouseBudget(desktopMetrics, false),
    ...auditShowcaseHouseBudget(phoneMetrics, true),
  ];
  if (drawCalls > SHOWCASE_BUDGET.maxDrawCalls) {
    violations.push({ scope: 'house', subject: `showcase:${spec.buildingId}`, metric: 'drawCalls', actual: drawCalls, limit: SHOWCASE_BUDGET.maxDrawCalls });
  }
  return { schemaErrors: [], desktopMetrics, phoneMetrics, violations, drawCalls };
}

// ---- GPU shaders ---------------------------------------------------------------------------

const BULB_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 bulbColor;
attribute float bulbSize;
attribute vec4 bulbPhase; // x=patternId, y=speed, z=offset, w=index
uniform float uTime;
uniform float uNight;
uniform float uViewport;
uniform float uPixel;
uniform float uMaxDist;
varying vec3 vColor;
varying float vBright;

float bulbWave(float pat, float spd, float off, float idx) {
  float t = uTime * spd;
  if (pat < 0.5) return 1.0; // steady
  if (pat < 1.5) return 0.52 + 0.48 * sin(t * 4.5 + off * 3.1 + idx * 1.7); // twinkle
  if (pat < 2.5) { // chase
    float m = mod(idx - floor(t * 4.0), 4.0);
    return m < 1.5 ? 1.15 : 0.25;
  }
  if (pat < 3.5) return 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 2.2 + off * 0.25)); // fade
  if (pat < 4.5) return 0.35 + 0.65 * (0.5 + 0.5 * sin(t * 3.2 - idx * 0.45 + off)); // wave
  // sparkle
  float h = fract(sin(floor(t * 6.0) * 12.9898 + idx * 78.233 + off) * 43758.5453);
  return h > 0.72 ? 1.35 : 0.45;
}

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 0.5);
  float fade = 1.0 - smoothstep(uMaxDist * 0.72, uMaxDist, dist);
  float wave = bulbWave(bulbPhase.x, bulbPhase.y, bulbPhase.z, bulbPhase.w);
  vColor = bulbColor;
  vBright = wave * fade;
  gl_Position = projectionMatrix * mv;
  float dayScale = mix(0.75, 1.95, uNight);
  float px = bulbSize * dayScale * projectionMatrix[1][1] * 0.5 * uViewport / dist;
  gl_PointSize = fade > 0.01 ? clamp(px, 2.8 * uPixel, 44.0 * uPixel) : 0.0;
  #include <logdepthbuf_vertex>
}`;

const BULB_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float uNight;
varying vec3 vColor;
varying float vBright;
void main() {
  #include <logdepthbuf_fragment>
  if (vBright <= 0.01) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float core = 1.0 - smoothstep(0.0, 0.42, r);
  float halo = exp(-r * 3.4);
  // By day: crisp saturated bulb; at dusk/night: glowing bright core + radiant halo.
  vec3 col = mix(vColor * (0.90 + 0.50 * core), (vColor * (halo * 1.9) + vec3(1.0) * (core * 0.85)), uNight);
  float alpha = mix(1.0 - smoothstep(0.22, 0.88, r), clamp(halo * 1.35, 0.0, 1.0), uNight) * clamp(vBright, 0.20, 1.45);
  gl_FragColor = vec4(col * max(0.45, vBright), alpha);
}`;

function buildSignsMesh(signs: readonly SignQuad[]): { mesh: THREE.Mesh; texture: THREE.CanvasTexture; posAttr: THREE.BufferAttribute } | null {
  if (!signs.length || typeof document === 'undefined') return null;
  const rows = signs.length;
  const cw = 256, ch = 64;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch * rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  signs.forEach((s, i) => {
    const y0 = i * ch;
    ctx.fillStyle = '#182420';
    ctx.fillRect(0, y0, cw, ch);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, y0 + 4, cw - 8, ch - 8);
    ctx.fillStyle = s.color;
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.text, cw / 2, y0 + ch / 2, cw - 20);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const pos: number[] = [], uv: number[] = [];
  signs.forEach((s, i) => {
    const hw = s.width / 2, hh = s.height / 2;
    const v0 = 1 - (i + 1) / rows, v1 = 1 - i / rows;
    const bl: [number, number, number] = [s.center.x - s.right.x * hw, s.center.y - hh, s.center.z - s.right.z * hw];
    const br: [number, number, number] = [s.center.x + s.right.x * hw, s.center.y - hh, s.center.z + s.right.z * hw];
    const tr: [number, number, number] = [s.center.x + s.right.x * hw, s.center.y + hh, s.center.z + s.right.z * hw];
    const tl: [number, number, number] = [s.center.x - s.right.x * hw, s.center.y + hh, s.center.z - s.right.z * hw];
    pos.push(...bl, ...br, ...tr, ...bl, ...tr, ...tl);
    uv.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  });
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.Float32BufferAttribute(pos, 3);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'christmas-signs';
  mesh.frustumCulled = true;
  return { mesh, texture, posAttr };
}

export interface ChristmasBuildOptions {
  area: DisplayArea;
  buildings: readonly Building[];
  styles: Readonly<Record<string, BuildingStyle>>;
  village: readonly [number, number];
  exag: number;
  seaLevel: number;
  low: boolean;
  nightLevel: number;
  groundAt: (x: number, z: number) => number;
  /** Optional building ID to force decorated (for ?xmas=gallery&house=<id>). */
  galleryHouse?: number | null;
  /** Optional initial camera/player position for immediate distance-loaded showcase builds. */
  initialView?: { readonly x: number; readonly z: number } | null;
  /** Optional extra emitter hook (used for Port Hood Mail Depot exterior, sharing the same area batch). */
  extraEmit?: (acc: DisplayAccumulator) => void;
  /** World-space origin of the extraEmit landmark so its bulbs/props/pools count in the street window budget. */
  extraOrigin?: { readonly x: number; readonly z: number };
  /** Optional callback for late-grounded light pools (e.g. Port Hood Depot once fine terrain loads). */
  onLatePools?: (pools: readonly ExtraNightLamp[]) => void;
  /** Optional callback whenever distance-loaded showcase light pools change. */
  onShowcasePools?: (pools: readonly ExtraNightLamp[]) => void;
  /** Optional custom modules map (for testing without Vite glob). */
  customModules?: Record<string, unknown>;
  /** Optional synchronous showcase modules map (for testing without network fetches). */
  showcaseModules?: Record<string, unknown>;
  /** Optional base URL for on-demand showcase JSON fetches (default: './showcase/displays/'). */
  showcaseBaseUrl?: string;
}

interface ShowcaseEntry {
  readonly slug: string;
  readonly buildingId: number;
  readonly building: Building;
  readonly anchors: BuildingAnchors;
  spec: HouseDisplaySpec | null;
  fetchState: 'idle' | 'loading' | 'loaded' | 'missing';
  retryAfterMs: number;
  retryCount: number;
}

/** Batched scene object holding all Christmas house + depot displays for an area, with distance-loaded showcase houses. */
export class ChristmasDisplays {
  readonly group = new THREE.Group();
  houses: readonly HouseMetrics[] = [];
  readonly specs: ReadonlyMap<number, HouseDisplaySpec>;
  readonly lightPools: readonly ExtraNightLamp[];
  showcaseLightPools: readonly ExtraNightLamp[] = [];
  violations: readonly BudgetViolation[] = [];
  drawCalls = 0;
  totalBulbs = 0;
  totalTriangles = 0;
  loadedShowcaseIds: ReadonlySet<number> = new Set();
  readonly showcaseCount: number;
  pendingShowcase = 0;

  private readonly area: DisplayArea;
  private readonly low: boolean;
  private readonly nightMix: number;
  private readonly groundAt: (x: number, z: number) => number;
  private readonly galleryHouse: number | null;
  private readonly showcaseBaseUrl: string;
  private readonly baseAcc: DisplayAccumulator;
  private readonly baseHouses: HouseMetrics[];
  private readonly extraStreetItems: HouseMetrics[];
  private readonly showcaseEntries: ShowcaseEntry[];
  private readonly spacingViolations: BudgetViolation[];
  private bulbMat: THREE.ShaderMaterial | null = null;
  private propUniforms: { uTime: { value: number }; uNight: { value: number } } | null = null;
  private bulbPosAttr: THREE.BufferAttribute | null = null;
  private solidPosAttr: THREE.BufferAttribute | null = null;
  private solidNormAttr: THREE.BufferAttribute | null = null;
  private glowAnimAttr: THREE.BufferAttribute | null = null;
  private glowPosOffset = 0;
  private glowAnimOffset = 0;
  private signPosAttr: THREE.BufferAttribute | null = null;
  private signGeo: THREE.BufferGeometry | null = null;
  private yardSeats: YardSeatRecord[] = [];
  private baseSeatCount = 0;
  private readonly onLatePools?: (pools: readonly ExtraNightLamp[]) => void;
  private readonly onShowcasePools?: (pools: readonly ExtraNightLamp[]) => void;
  private seatWait = 0;
  private lastViewportHeight = 900;
  private lastPixelRatio = 1;
  private lastTime = 0;
  private activeShowcaseKey = '';
  private lastSyncX = NaN;
  private lastSyncZ = NaN;
  private lastRetryCheckMs = 0;
  private lastView: { readonly x: number; readonly z: number } | null = null;
  private lastTerrain: { heightAt(x: number, z: number): number | null } | null = null;
  private disposed = false;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(options: ChristmasBuildOptions) {
    this.group.name = 'christmas-displays';
    this.area = options.area;
    this.low = options.low;
    this.nightMix = Math.max(0, Math.min(1, options.nightLevel));
    this.groundAt = options.groundAt;
    this.galleryHouse = options.galleryHouse ?? null;
    this.showcaseBaseUrl = options.showcaseBaseUrl ?? './showcase/displays/';
    this.onLatePools = options.onLatePools;
    this.onShowcasePools = options.onShowcasePools;

    const custom = loadAreaCustomDisplays(options.area, options.customModules);
    const primaryHouses = options.buildings.filter(b =>
      b.kind === 'house' && b.shape === undefined && (b.buildingId ?? b.id) === b.id,
    );

    // Prepare distance-loaded showcase entries first so spacing & street/area headroom are reserved upfront.
    const showcaseEntries: ShowcaseEntry[] = [];
    const showcaseIdSet = new Set<number>();
    const resolvedSpecs = new Map<number, HouseDisplaySpec>();
    if (options.showcaseModules !== undefined) {
      const showcase = loadAreaShowcaseDisplays(options.area, options.showcaseModules);
      for (const b of primaryHouses) {
        const id = b.buildingId ?? b.id;
        const scSpec = showcase.get(id);
        if (!scSpec || !displayMatchesBuilding(scSpec, b)) continue;
        const style = options.styles[String(id)];
        const anchors = buildingAnchors(b, style, options.village, options.exag, options.seaLevel);
        showcaseEntries.push({ slug: `${options.area}-${id}`, buildingId: id, building: b, anchors, spec: scSpec, fetchState: 'loaded', retryAfterMs: 0, retryCount: 0 });
        showcaseIdSet.add(id);
        resolvedSpecs.set(id, scSpec);
      }
    } else {
      const regById = new Map(showcaseHousesForArea(options.area).map(h => [h.buildingId, h]));
      for (const b of primaryHouses) {
        const id = b.buildingId ?? b.id;
        const reg = regById.get(id);
        if (!reg) continue;
        const site = b.site ?? b;
        if (Math.hypot(site.x - reg.at[0], site.y - reg.at[1]) > 4) continue;
        const style = options.styles[String(id)];
        const anchors = buildingAnchors(b, style, options.village, options.exag, options.seaLevel);
        showcaseEntries.push({ slug: reg.slug, buildingId: id, building: b, anchors, spec: null, fetchState: 'idle', retryAfterMs: 0, retryCount: 0 });
        showcaseIdSet.add(id);
      }
    }
    this.showcaseEntries = showcaseEntries;
    this.showcaseCount = showcaseEntries.length;
    this.spacingViolations = auditShowcaseSpacing(
      showcaseEntries.map(e => ({ buildingId: e.buildingId, x: e.anchors.cx, z: e.anchors.cz })),
    );

    // Reserve area bulb headroom for distance-loaded showcase displays when this area has showcase houses.
    const areaMaxBulbs = options.low ? AREA_BUDGET.maxBulbsPhone : AREA_BUDGET.maxBulbsDesktop;
    const areaMaxTris = options.low ? AREA_BUDGET.maxTrianglesPhone : AREA_BUDGET.maxTrianglesDesktop;
    const reservedShowcaseBulbs = showcaseEntries.length > 0
      ? (options.low ? SHOWCASE_BUDGET.phoneMaxBulbs : Math.min(2, showcaseEntries.length) * SHOWCASE_BUDGET.maxBulbs)
      : 0;
    const reservedShowcaseTris = showcaseEntries.length > 0
      ? (options.low ? SHOWCASE_BUDGET.phoneMaxTriangles : Math.min(2, showcaseEntries.length) * SHOWCASE_BUDGET.maxTriangles)
      : 0;
    const acc = new DisplayAccumulator(options.low, {
      maxBulbs: Math.max(0, areaMaxBulbs - reservedShowcaseBulbs),
      maxTriangles: Math.max(0, areaMaxTris - reservedShowcaseTris),
    });
    const houseMetrics: HouseMetrics[] = [];
    const extraStreetItems: HouseMetrics[] = [];
    const streetItems: HouseMetrics[] = [];

    // Reserve street window headroom at each showcase house so nearby generic houses never crowd a showcase window.
    for (const sc of showcaseEntries) {
      streetItems.push({
        buildingId: sc.buildingId,
        x: sc.anchors.cx,
        z: sc.anchors.cz,
        custom: true,
        showcase: true,
        bulbs: options.low ? SHOWCASE_BUDGET.phoneMaxBulbs : SHOWCASE_BUDGET.maxBulbs,
        props: options.low ? SHOWCASE_BUDGET.phoneMaxProps : SHOWCASE_BUDGET.maxProps,
        lightPools: options.low ? SHOWCASE_BUDGET.phoneMaxLightPools : SHOWCASE_BUDGET.maxLightPools,
        triangles: options.low ? SHOWCASE_BUDGET.phoneMaxTriangles : SHOWCASE_BUDGET.maxTriangles,
      });
    }

    // Emit any landmark extra (e.g. Port Hood Mail Depot) FIRST so houses share the same 250 m street budget with it.
    if (options.extraEmit) {
      const b0 = acc.totalBulbs, t0 = acc.totalTriangles, p0 = acc.lightPools.length, s0 = acc.yardSeats.length;
      acc.beginHouse({ maxBulbs: HOUSE_BUDGET.maxBulbs, maxProps: HOUSE_BUDGET.maxProps, maxLightPools: HOUSE_BUDGET.maxLightPools });
      options.extraEmit(acc);
      const extraBulbs = acc.totalBulbs - b0;
      const extraTris = acc.totalTriangles - t0;
      const latePools = acc.yardSeats.slice(s0).filter(s => !!s.latePool).length;
      const extraPools = (acc.lightPools.length - p0) + latePools;
      const ox = options.extraOrigin?.x ?? (acc.bulbPos.length >= 3 ? acc.bulbPos[0] : 0);
      const oz = options.extraOrigin?.z ?? (acc.bulbPos.length >= 3 ? acc.bulbPos[2] : 0);
      const finished = acc.finishHouse(-1, ox, oz, true);
      const extraMetric: HouseMetrics = {
        buildingId: -1, x: ox, z: oz, custom: true,
        bulbs: extraBulbs, props: finished.props, lightPools: extraPools, triangles: extraTris,
      };
      if (extraBulbs > 0 || extraTris > 0 || extraPools > 0) {
        extraStreetItems.push(extraMetric);
        streetItems.push(extraMetric);
      }
    }

    const streetBulbCap = options.low ? STREET_BUDGET.maxBulbsPhone : STREET_BUDGET.maxBulbsDesktop;
    const streetPropCap = options.low ? STREET_BUDGET.maxPropsPhone : STREET_BUDGET.maxPropsDesktop;
    const streetPoolCap = options.low ? STREET_BUDGET.maxActiveLightPoolsPhone : STREET_BUDGET.maxActiveLightPoolsDesktop;
    const streetHeadroom = (x: number, z: number): HouseCaps => {
      const r = STREET_BUDGET.windowMetres;
      const r2 = (r + 1e-3) ** 2;
      const twoR2 = (2 * r + 1e-3) ** 2;
      const near2r = streetItems.filter(m => {
        const dx = m.x - x, dz = m.z - z;
        return dx * dx + dz * dz <= twoR2;
      });
      if (!near2r.length) return { maxBulbs: streetBulbCap, maxProps: streetPropCap, maxLightPools: streetPoolCap };
      const candidates = streetWindowCenters([...near2r, { x, z }], r);
      let maxBulbs: number = streetBulbCap;
      let maxProps: number = streetPropCap;
      let maxLightPools: number = streetPoolCap;
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const cdx = x - c.x, cdz = z - c.z;
        if (cdx * cdx + cdz * cdz > r2) continue;
        let bulbs = 0, props = 0, pools = 0;
        for (let j = 0; j < near2r.length; j++) {
          const m = near2r[j];
          const dx = m.x - c.x, dz = m.z - c.z;
          if (dx * dx + dz * dz <= r2) {
            bulbs += m.bulbs; props += m.props; pools += m.lightPools;
          }
        }
        maxBulbs = Math.min(maxBulbs, Math.max(0, streetBulbCap - bulbs));
        maxProps = Math.min(maxProps, Math.max(0, streetPropCap - props));
        maxLightPools = Math.min(maxLightPools, Math.max(0, streetPoolCap - pools));
      }
      return { maxBulbs, maxProps, maxLightPools };
    };

    // Compile custom standard houses first, skipping showcase houses (which distance-load dynamically).
    const nonShowcase = primaryHouses.filter(b => !showcaseIdSet.has(b.buildingId ?? b.id));
    const ordered = [
      ...nonShowcase.filter(b => custom.has(b.buildingId ?? b.id) || (b.buildingId ?? b.id) === options.galleryHouse),
      ...nonShowcase.filter(b => !custom.has(b.buildingId ?? b.id) && (b.buildingId ?? b.id) !== options.galleryHouse),
    ];

    for (const b of ordered) {
      const id = b.buildingId ?? b.id;
      const customSpec = custom.get(id);
      const useCustom = customSpec !== undefined && displayMatchesBuilding(customSpec, b);
      const spec = useCustom
        ? customSpec
        : genericDisplayForHouse(options.area, b, options.low, id === options.galleryHouse);
      if (!spec) continue;
      const style = options.styles[String(id)];
      const anchors = buildingAnchors(b, style, options.village, options.exag, options.seaLevel);
      const caps = streetHeadroom(anchors.cx, anchors.cz);
      if ((caps.maxBulbs ?? 0) <= 0 && (caps.maxProps ?? 0) <= 0) continue;
      const gAt = (x: number, z: number) => {
        const g = options.groundAt(x, z);
        return Number.isFinite(g) ? g : anchors.base;
      };
      const metrics = compileHouseDisplay(acc, spec, anchors, gAt, useCustom, caps);
      if (metrics.bulbs > 0 || metrics.triangles > 0 || metrics.lightPools > 0) {
        houseMetrics.push(metrics);
        streetItems.push(metrics);
        resolvedSpecs.set(id, spec);
      }
    }

    this.baseAcc = acc;
    this.baseHouses = houseMetrics;
    this.extraStreetItems = extraStreetItems;
    this.baseSeatCount = acc.yardSeats.length;
    this.specs = resolvedSpecs;
    this.lightPools = acc.lightPools;

    // Initial mesh build (including any showcase house matching galleryHouse or initialView).
    const initialIds = this.selectShowcaseIds(options.initialView ?? null);
    this.rebuildBatches(initialIds, null);
  }

  /** Determine which showcase house IDs should currently be loaded for `view` (with load/unload hysteresis), fetching JSON on demand. */
  private selectShowcaseIds(view: { readonly x: number; readonly z: number } | null): number[] {
    if (!this.showcaseEntries.length || this.disposed) return [];
    const loadR = this.low ? SHOWCASE_BUDGET.phoneLoadDistanceMetres : SHOWCASE_BUDGET.loadDistanceMetres;
    const unloadR = this.low ? SHOWCASE_BUDGET.phoneUnloadDistanceMetres : SHOWCASE_BUDGET.unloadDistanceMetres;
    const scored: Array<{ entry: ShowcaseEntry; dist: number; forced: boolean }> = [];
    for (const e of this.showcaseEntries) {
      if (e.fetchState === 'missing') continue;
      const forced = this.galleryHouse !== null && e.buildingId === this.galleryHouse;
      const dist = view ? Math.hypot(e.anchors.cx - view.x, e.anchors.cz - view.z) : Infinity;
      const wasLoaded = this.loadedShowcaseIds.has(e.buildingId);
      const limit = wasLoaded ? unloadR : loadR;
      if (forced || dist <= limit) {
        scored.push({ entry: e, dist, forced });
      }
    }
    scored.sort((a, b) => (a.forced !== b.forced ? (a.forced ? -1 : 1) : a.dist - b.dist));
    const maxLoaded = this.low ? 1 : 2;
    const minCoLoadSep = STREET_BUDGET.windowMetres * 2 + 1; // Guarantee at most one loaded showcase house per 250 m street window
    const nowMs = Date.now();
    const selected: ShowcaseEntry[] = [];
    let fetchSlots = maxLoaded;
    for (const { entry } of scored) {
      if (selected.length >= maxLoaded) break;
      const sharesWindow = selected.some(
        s => Math.hypot(s.anchors.cx - entry.anchors.cx, s.anchors.cz - entry.anchors.cz) < minCoLoadSep,
      );
      if (sharesWindow) continue;
      if (entry.spec) {
        selected.push(entry);
      } else if (entry.fetchState === 'idle' && entry.retryAfterMs <= nowMs && fetchSlots > 0 && typeof fetch === 'function') {
        fetchSlots--;
        this.fetchShowcaseEntry(entry);
      }
    }
    return selected.map(e => e.buildingId).sort((a, b) => a - b);
  }

  private fetchShowcaseEntry(entry: ShowcaseEntry): void {
    entry.fetchState = 'loading';
    this.pendingShowcase++;
    const fileName = `${entry.slug}.json`;
    type FetchOutcome = { kind: 'missing' } | { kind: 'retry' } | { kind: 'json'; raw: unknown };
    const scheduleRetry = () => {
      entry.retryCount++;
      entry.retryAfterMs = Date.now() + Math.min(60_000, 5_000 * 2 ** (entry.retryCount - 1));
      entry.fetchState = 'idle';
    };
    fetch(`${this.showcaseBaseUrl}${fileName}`)
      .then((res): FetchOutcome | Promise<FetchOutcome> => {
        if (res.status === 404) return { kind: 'missing' };
        if (!res.ok) return { kind: 'retry' };
        return res.json().then((raw): FetchOutcome => ({ kind: 'json', raw }), (): FetchOutcome => ({ kind: 'missing' }));
      })
      .then(outcome => {
        if (this.disposed) return;
        if (outcome.kind === 'retry') {
          scheduleRetry();
          return;
        }
        if (outcome.kind === 'missing') {
          entry.fetchState = 'missing';
          return;
        }
        const spec = parseShowcaseSpec(outcome.raw, fileName, this.area);
        if (spec && displayMatchesBuilding(spec, entry.building)) {
          entry.spec = spec;
          entry.fetchState = 'loaded';
          entry.retryAfterMs = 0;
          entry.retryCount = 0;
          (this.specs as Map<number, HouseDisplaySpec>).set(entry.buildingId, spec);
        } else {
          entry.fetchState = 'missing';
        }
      })
      .catch(() => {
        if (!this.disposed) scheduleRetry();
      })
      .finally(() => {
        this.pendingShowcase = Math.max(0, this.pendingShowcase - 1);
        if (!this.disposed) this.syncShowcase(this.lastView, this.lastTerrain);
      });
  }

  private clearMeshes(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.group.clear();
    this.bulbMat = null;
    this.propUniforms = null;
    this.bulbPosAttr = null;
    this.solidPosAttr = null;
    this.solidNormAttr = null;
    this.glowAnimAttr = null;
    this.glowPosOffset = 0;
    this.glowAnimOffset = 0;
    this.signPosAttr = null;
    this.signGeo = null;
  }

  private rebuildBatches(
    showcaseIds: readonly number[],
    terrain: { heightAt(x: number, z: number): number | null } | null,
  ): void {
    this.clearMeshes();
    const base = this.baseAcc;
    const scAcc = new DisplayAccumulator(this.low, {
      maxBulbs: Math.max(0, (this.low ? AREA_BUDGET.maxBulbsPhone : AREA_BUDGET.maxBulbsDesktop) - base.totalBulbs),
      maxTriangles: Math.max(0, (this.low ? AREA_BUDGET.maxTrianglesPhone : AREA_BUDGET.maxTrianglesDesktop) - base.totalTriangles),
    });
    const activeMetrics: HouseMetrics[] = [];
    for (const id of showcaseIds) {
      const entry = this.showcaseEntries.find(e => e.buildingId === id);
      if (!entry?.spec) continue;
      const gAt = (x: number, z: number) => {
        const tg = terrain?.heightAt(x, z);
        if (tg !== null && tg !== undefined && Number.isFinite(tg)) return tg;
        const g = this.groundAt(x, z);
        return Number.isFinite(g) ? g : entry.anchors.base;
      };
      const m = compileHouseDisplay(scAcc, entry.spec, entry.anchors, gAt, true, { showcase: true });
      if (m.bulbs > 0 || m.triangles > 0 || m.lightPools > 0) activeMetrics.push(m);
    }

    const concat = (a: readonly number[], b: readonly number[]): Float32Array => {
      const out = new Float32Array(a.length + b.length);
      out.set(a, 0);
      out.set(b, a.length);
      return out;
    };

    let draws = 0;
    const totalBulbLen = base.bulbPos.length + scAcc.bulbPos.length;
    if (totalBulbLen > 0) {
      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(concat(base.bulbPos, scAcc.bulbPos), 3);
      geo.setAttribute('position', posAttr);
      this.bulbPosAttr = posAttr;
      geo.setAttribute('bulbColor', new THREE.BufferAttribute(concat(base.bulbCol, scAcc.bulbCol), 3));
      geo.setAttribute('bulbSize', new THREE.BufferAttribute(concat(base.bulbSize, scAcc.bulbSize), 1));
      geo.setAttribute('bulbPhase', new THREE.BufferAttribute(concat(base.bulbPhase, scAcc.bulbPhase), 4));
      const mat = new THREE.ShaderMaterial({
        name: 'christmas-bulbs',
        vertexShader: BULB_VERT,
        fragmentShader: BULB_FRAG,
        uniforms: {
          uTime: { value: this.lastTime },
          uNight: { value: this.nightMix },
          uViewport: { value: this.lastViewportHeight },
          uPixel: { value: this.lastPixelRatio },
          uMaxDist: { value: this.low ? 320 : 550 },
        },
        transparent: true,
        depthWrite: false,
        blending: this.nightMix > 0.25 ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.name = 'christmas-bulbs';
      pts.frustumCulled = false;
      this.group.add(pts);
      this.bulbMat = mat;
      this.disposables.push(geo, mat);
      draws++;
    }

    const totalSolidLen = base.solidPos.length + scAcc.solidPos.length;
    const totalGlowLen = base.glowPos.length + scAcc.glowPos.length;
    if (totalSolidLen + totalGlowLen > 0) {
      const geo = new THREE.BufferGeometry();
      const posArr = new Float32Array(totalSolidLen + totalGlowLen);
      posArr.set(base.solidPos, 0);
      posArr.set(scAcc.solidPos, base.solidPos.length);
      posArr.set(base.glowPos, totalSolidLen);
      posArr.set(scAcc.glowPos, totalSolidLen + base.glowPos.length);
      const colArr = new Float32Array(totalSolidLen + totalGlowLen);
      colArr.set(base.solidCol, 0);
      colArr.set(scAcc.solidCol, base.solidCol.length);
      colArr.set(base.glowCol, totalSolidLen);
      colArr.set(scAcc.glowCol, totalSolidLen + base.glowCol.length);
      const solidVerts = totalSolidLen / 3;
      const glowVerts = totalGlowLen / 3;
      const animArr = new Float32Array((solidVerts + glowVerts) * 4);
      const glowAnimOffset = solidVerts * 4;
      animArr.set(base.glowAnim, glowAnimOffset);
      animArr.set(scAcc.glowAnim, glowAnimOffset + base.glowAnim.length);
      const glowMask = new Float32Array(solidVerts + glowVerts);
      glowMask.fill(1, solidVerts);

      const posAttr = new THREE.BufferAttribute(posArr, 3);
      const animAttr = new THREE.BufferAttribute(animArr, 4);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      geo.setAttribute('aAnim', animAttr);
      geo.setAttribute('aGlow', new THREE.BufferAttribute(glowMask, 1));
      geo.computeVertexNormals();
      this.solidPosAttr = posAttr;
      this.solidNormAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
      this.glowAnimAttr = animAttr;
      this.glowPosOffset = totalSolidLen;
      this.glowAnimOffset = glowAnimOffset;

      const uniforms = {
        uTime: { value: this.lastTime },
        uNight: { value: this.nightMix },
      };
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      mat.name = 'christmas-props-solid';
      mat.customProgramCacheKey = () => 'christmas-props';
      mat.onBeforeCompile = shader => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uNight = uniforms.uNight;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
attribute vec4 aAnim;
attribute float aGlow;
uniform float uTime;
varying float vGlow;
varying vec3 vGlowCol;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
vGlow = aGlow;
vGlowCol = color;
if (aGlow > 0.5) {
  float xmasH = max(0.0, transformed.y - aAnim.y);
  if (aAnim.x > 0.5 && aAnim.x < 1.5) {
    transformed.x += sin(uTime * 1.9 + aAnim.z) * aAnim.w * xmasH;
  } else if (aAnim.x >= 1.5 && aAnim.x < 2.5) {
    transformed.y += sin(uTime * 2.6 + aAnim.z) * aAnim.w;
  } else if (aAnim.x >= 2.5) {
    transformed.z += sin(uTime * 2.2 + aAnim.z) * aAnim.w * xmasH;
  }
}`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
uniform float uNight;
varying float vGlow;
varying vec3 vGlowCol;`)
          .replace('#include <dithering_fragment>', `#include <dithering_fragment>
if (vGlow > 0.5) {
  gl_FragColor = vec4(vGlowCol * mix(0.92, 1.35, uNight), 1.0);
}`);
      };
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'christmas-props-solid';
      mesh.frustumCulled = false;
      if (glowVerts > 0) {
        if (solidVerts === 0) {
          // Glow-only batch never casts or receives shadows (matches pre-merge ShaderMaterial).
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.userData.shadowSet = true;
        } else {
          // Restrict the shadow pass to solid vertices [0..solidVerts) so animated glowing props cast no static shadow.
          mesh.onBeforeShadow = () => { geo.setDrawRange(0, solidVerts); };
          mesh.onAfterShadow = () => { geo.setDrawRange(0, Infinity); };
        }
      }
      this.group.add(mesh);
      this.propUniforms = uniforms;
      this.disposables.push(geo, mat);
      draws++;
    }

    const allSigns = scAcc.signs.length ? [...base.signs, ...scAcc.signs] : base.signs;
    const builtSigns = buildSignsMesh(allSigns);
    if (builtSigns) {
      this.group.add(builtSigns.mesh);
      this.signPosAttr = builtSigns.posAttr;
      this.signGeo = builtSigns.mesh.geometry;
      this.disposables.push(builtSigns.mesh.geometry, builtSigns.mesh.material as THREE.Material, builtSigns.texture);
      draws++;
    }

    // Offset showcase yardSeat ranges by base buffer lengths so terrain seating shifts showcase props accurately.
    const shiftedScSeats: YardSeatRecord[] = scAcc.yardSeats.map(s => ({
      ...s,
      solidStart: s.solidStart + base.solidPos.length,
      solidEnd: s.solidEnd + base.solidPos.length,
      glowStart: s.glowStart + base.glowPos.length,
      glowEnd: s.glowEnd + base.glowPos.length,
      bulbStart: s.bulbStart + base.bulbPos.length,
      bulbEnd: s.bulbEnd + base.bulbPos.length,
      signStart: s.signStart + base.signs.length * 18,
      signEnd: s.signEnd + base.signs.length * 18,
    }));
    this.yardSeats = [...base.yardSeats, ...shiftedScSeats];

    const allHouses = [...this.baseHouses, ...activeMetrics];
    this.houses = allHouses;
    this.loadedShowcaseIds = new Set(showcaseIds);
    this.activeShowcaseKey = showcaseIds.join(',');
    this.drawCalls = draws;
    this.totalBulbs = base.totalBulbs + scAcc.totalBulbs;
    this.totalTriangles = base.totalTriangles + scAcc.totalTriangles;
    this.showcaseLightPools = scAcc.lightPools;
    this.violations = [
      ...this.spacingViolations,
      ...auditAreaBudget(
        allHouses,
        { drawCalls: draws, triangles: this.totalTriangles, bulbs: this.totalBulbs },
        this.low,
        this.extraStreetItems,
      ),
    ];
    this.onShowcasePools?.(scAcc.lightPools);
  }

  /** Sync distance-loaded showcase displays around `view`. Returns true if the loaded showcase set changed. */
  syncShowcase(
    view: { readonly x: number; readonly z: number } | null,
    terrain?: { heightAt(x: number, z: number): number | null } | null,
  ): boolean {
    if (this.disposed) return false;
    this.lastView = view;
    this.lastTerrain = terrain ?? null;
    if (!this.showcaseEntries.length) return false;
    const nextIds = this.selectShowcaseIds(view);
    const nextKey = nextIds.join(',');
    if (nextKey === this.activeShowcaseKey) return false;
    this.rebuildBatches(nextIds, terrain ?? null);
    return true;
  }

  update(
    timeSeconds: number,
    viewportHeight?: number,
    pixelRatio?: number,
    terrain?: {
      heightAt(x: number, z: number): number | null;
      meshHeightAt?(x: number, z: number): number | null;
      levelAt(x: number, z: number): number;
      hasFinest?(x: number, z: number): boolean;
    } | null,
    view?: { x: number; z: number } | null,
  ): void {
    if (this.disposed) return;
    this.lastTime = timeSeconds;
    if (viewportHeight && viewportHeight > 0) this.lastViewportHeight = viewportHeight;
    if (pixelRatio && pixelRatio > 0) this.lastPixelRatio = pixelRatio;

    // Distance-load / unload showcase displays whenever the player moves > 15 m, or when a parked retry backoff expires.
    if (view && this.showcaseEntries.length) {
      const moved = !Number.isFinite(this.lastSyncX) || Math.hypot(view.x - this.lastSyncX, view.z - this.lastSyncZ) >= 15;
      let retryDue = false;
      if (!moved) {
        const nowMs = Date.now();
        if (this.lastRetryCheckMs === 0 || nowMs - this.lastRetryCheckMs >= 1000) {
          this.lastRetryCheckMs = nowMs;
          const loadR = this.low ? SHOWCASE_BUDGET.phoneLoadDistanceMetres : SHOWCASE_BUDGET.loadDistanceMetres;
          retryDue = this.showcaseEntries.some(
            e =>
              e.fetchState === 'idle' &&
              e.retryAfterMs > 0 &&
              e.retryAfterMs <= nowMs &&
              ((this.galleryHouse !== null && e.buildingId === this.galleryHouse) ||
                Math.hypot(e.anchors.cx - view.x, e.anchors.cz - view.z) <= loadR),
          );
        }
      }
      if (moved || retryDue) {
        this.lastSyncX = view.x;
        this.lastSyncZ = view.z;
        this.syncShowcase(view, terrain ?? null);
      }
    }

    if (this.bulbMat) {
      this.bulbMat.uniforms.uTime.value = timeSeconds;
      this.bulbMat.uniforms.uViewport.value = this.lastViewportHeight;
      this.bulbMat.uniforms.uPixel.value = this.lastPixelRatio;
    }
    if (this.propUniforms) {
      this.propUniforms.uTime.value = timeSeconds;
    }
    if (terrain && view && this.yardSeats.length) {
      let solidDirty = false, solidNormDirty = false, glowDirty = false, bulbDirty = false, signDirty = false;
      const latePools: ExtraNightLamp[] = [];
      const bulbArr = this.bulbPosAttr?.array as Float32Array | undefined;
      const base = this.baseAcc;
      // Custom seats (e.g. guardrail light visibility/re-seating) run every frame with O(1) key short-circuit so bulbs
      // never lag behind culled rail chunks by up to 11 frames.
      for (let i = 0; i < this.yardSeats.length; i++) {
        const s = this.yardSeats[i];
        if (s.seated || !s.customSeat) continue;
        const res = s.customSeat(terrain);
        if (!res) continue;
        if (!res.keepWatching) s.seated = true;
        const isBase = i < this.baseSeatCount;
        if (res.bulbPositions && bulbArr && s.bulbEnd > s.bulbStart) {
          const count = Math.min(s.bulbEnd - s.bulbStart, res.bulbPositions.length);
          for (let k = 0; k < count; k++) {
            const v = res.bulbPositions[k];
            bulbArr[s.bulbStart + k] = v;
            if (isBase) base.bulbPos[s.bulbStart + k] = v;
          }
          bulbDirty = true;
        }
        if (s.latePool && res.poolY !== undefined && Number.isFinite(res.poolY)) {
          const [r, gr, b] = hexToLinear(s.latePool.hex);
          latePools.push({
            x: s.latePool.x, y: res.poolY + s.latePool.yOffset, z: s.latePool.z,
            colour: [r, gr, b], power: 14 * Math.max(0.3, Math.min(2.0, s.latePool.intensity)),
          });
          s.latePool = undefined;
        }
      }
      if (++this.seatWait >= 12) {
      this.seatWait = 0;
      const solidArr = this.solidPosAttr?.array as Float32Array | undefined;
      const solidNormArr = this.solidNormAttr?.array as Float32Array | undefined;
      const animArr = this.glowAnimAttr?.array as Float32Array | undefined;
      const signArr = this.signPosAttr?.array as Float32Array | undefined;
      const glowPosOff = this.glowPosOffset;
      const glowAnimOff = this.glowAnimOffset;
      for (let i = 0; i < this.yardSeats.length; i++) {
        const s = this.yardSeats[i];
        if (s.seated || s.customSeat) continue;
        if (Math.hypot(s.x - view.x, s.z - view.z) > 450) continue;
        if (s.archSeat) {
          const a = s.archSeat;
          const minL = s.minLevel ?? 6;
          if (terrain.levelAt(a.fromX, a.fromZ) < minL || terrain.levelAt(a.toX, a.toZ) < minL) continue;
          const gFrom = terrain.heightAt(a.fromX, a.fromZ);
          const gTo = terrain.heightAt(a.toX, a.toZ);
          if (gFrom === null || !Number.isFinite(gFrom) || gTo === null || !Number.isFinite(gTo)) continue;
          const dFrom = gFrom - a.fromBaseY, dTo = gTo - a.toBaseY;
          s.seated = true;
          a.fromBaseY = gFrom;
          a.toBaseY = gTo;
          if (Math.abs(dFrom) < 0.01 && Math.abs(dTo) < 0.01) continue;
          const isBase = i < this.baseSeatCount;
          if (solidArr && s.solidEnd > s.solidStart) {
            for (let k = s.solidStart + 1, vi = 0; k < s.solidEnd; k += 3, vi++) {
              const dy = dFrom + (dTo - dFrom) * (a.solidT[vi] ?? 0.5);
              solidArr[k] += dy;
              if (isBase) base.solidPos[k] += dy;
            }
            if (solidNormArr && Math.abs(dTo - dFrom) >= 1e-4) {
              for (let k = s.solidStart; k + 8 < s.solidEnd; k += 9) {
                const ax = solidArr[k], ay = solidArr[k + 1], az = solidArr[k + 2];
                const e1x = solidArr[k + 3] - ax, e1y = solidArr[k + 4] - ay, e1z = solidArr[k + 5] - az;
                const e2x = solidArr[k + 6] - ax, e2y = solidArr[k + 7] - ay, e2z = solidArr[k + 8] - az;
                let nx = e1y * e2z - e1z * e2y;
                let ny = e1z * e2x - e1x * e2z;
                let nz = e1x * e2y - e1y * e2x;
                const len = Math.hypot(nx, ny, nz) || 1;
                nx /= len; ny /= len; nz /= len;
                solidNormArr[k] = solidNormArr[k + 3] = solidNormArr[k + 6] = nx;
                solidNormArr[k + 1] = solidNormArr[k + 4] = solidNormArr[k + 7] = ny;
                solidNormArr[k + 2] = solidNormArr[k + 5] = solidNormArr[k + 8] = nz;
              }
              solidNormDirty = true;
            }
            solidDirty = true;
          }
          if (solidArr && s.glowEnd > s.glowStart) {
            for (let k = s.glowStart + 1, vi = 0; k < s.glowEnd; k += 3, vi++) {
              const dy = dFrom + (dTo - dFrom) * (a.glowT[vi] ?? 0.5);
              solidArr[glowPosOff + k] += dy;
              if (isBase) base.glowPos[k] += dy;
            }
            if (animArr) {
              const a0 = (s.glowStart / 3) * 4, a1 = (s.glowEnd / 3) * 4;
              for (let k = a0 + 1, vi = 0; k < a1; k += 4, vi++) {
                const dy = dFrom + (dTo - dFrom) * (a.glowT[vi] ?? 0.5);
                animArr[glowAnimOff + k] += dy;
                if (isBase) base.glowAnim[k] += dy;
              }
            }
            glowDirty = true;
          }
          if (bulbArr && s.bulbEnd > s.bulbStart) {
            for (let k = s.bulbStart + 1, vi = 0; k < s.bulbEnd; k += 3, vi++) {
              const dy = dFrom + (dTo - dFrom) * (a.bulbT[vi] ?? 0.5);
              bulbArr[k] += dy;
              if (isBase) base.bulbPos[k] += dy;
            }
            bulbDirty = true;
          }
          continue;
        }
        if (s.probes) {
          if (s.probes.some(([px, pz]) => terrain.levelAt(px, pz) < (terrain.hasFinest?.(px, pz) ? 8 : 7))) continue;
        } else if (terrain.levelAt(s.x, s.z) < (s.minLevel ?? 6)) {
          continue;
        }
        let g = (s.useMeshHeight && terrain.meshHeightAt ? terrain.meshHeightAt(s.x, s.z) : terrain.heightAt(s.x, s.z));
        if ((g === null || !Number.isFinite(g)) && s.fallbackCenter && s.useMeshHeight && terrain.meshHeightAt) {
          g = terrain.meshHeightAt(s.fallbackCenter.x, s.fallbackCenter.z);
        }
        if (g === null || !Number.isFinite(g)) continue;
        const dy = g - s.baseY;
        s.seated = true;
        s.baseY = g;
        if (s.latePool) {
          const [r, gr, b] = hexToLinear(s.latePool.hex);
          latePools.push({
            x: s.latePool.x, y: g + s.latePool.yOffset, z: s.latePool.z,
            colour: [r, gr, b], power: 14 * Math.max(0.3, Math.min(2.0, s.latePool.intensity)),
          });
        }
        if (Math.abs(dy) < 0.01) continue;
        const isBase = i < this.baseSeatCount;
        if (solidArr && s.solidEnd > s.solidStart) {
          for (let k = s.solidStart + 1; k < s.solidEnd; k += 3) {
            solidArr[k] += dy;
            if (isBase) base.solidPos[k] += dy;
          }
          solidDirty = true;
        }
        if (solidArr && s.glowEnd > s.glowStart) {
          for (let k = s.glowStart + 1; k < s.glowEnd; k += 3) {
            solidArr[glowPosOff + k] += dy;
            if (isBase) base.glowPos[k] += dy;
          }
          if (animArr) {
            const a0 = (s.glowStart / 3) * 4, a1 = (s.glowEnd / 3) * 4;
            for (let k = a0 + 1; k < a1; k += 4) {
              animArr[glowAnimOff + k] += dy;
              if (isBase) base.glowAnim[k] += dy;
            }
          }
          glowDirty = true;
        }
        if (bulbArr && s.bulbEnd > s.bulbStart) {
          for (let k = s.bulbStart + 1; k < s.bulbEnd; k += 3) {
            bulbArr[k] += dy;
            if (isBase) base.bulbPos[k] += dy;
          }
          bulbDirty = true;
        }
        if (signArr && s.signEnd > s.signStart) {
          for (let k = s.signStart + 1; k < s.signEnd; k += 3) signArr[k] += dy;
          if (isBase) {
            const q0 = s.signStart / 18, q1 = s.signEnd / 18;
            for (let q = q0; q < q1; q++) {
              const sq = base.signs[q];
              if (sq) base.signs[q] = { ...sq, center: { ...sq.center, y: sq.center.y + dy } };
            }
          }
          signDirty = true;
        }
      }
      }
      if ((solidDirty || glowDirty) && this.solidPosAttr) this.solidPosAttr.needsUpdate = true;
      if (solidNormDirty && this.solidNormAttr) this.solidNormAttr.needsUpdate = true;
      if (glowDirty && this.glowAnimAttr) this.glowAnimAttr.needsUpdate = true;
      if (bulbDirty && this.bulbPosAttr) this.bulbPosAttr.needsUpdate = true;
      if (signDirty && this.signPosAttr) {
        this.signPosAttr.needsUpdate = true;
        this.signGeo?.computeBoundingSphere();
      }
      if (latePools.length && this.onLatePools) this.onLatePools(latePools);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearMeshes();
    this.loadedShowcaseIds = new Set();
    this.activeShowcaseKey = '';
    this.showcaseLightPools = [];
    this.onShowcasePools?.([]);
  }
}
