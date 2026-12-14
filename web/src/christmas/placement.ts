/**
 * Semantic placement helpers for the Christmas display kit.
 * Derives eaves, roof ridges, gable rakes, door, windows, porch/deck rails, gable peaks and yard spots
 * directly from a Building + BuildingStyle (matching buildings.ts math), so house designers write intent, not coordinates.
 * Pure TypeScript (no DOM or WebGL).
 */
import type { Building, BuildingStyle } from '../buildings';

export interface Vec3 { readonly x: number; readonly y: number; readonly z: number }
export interface Segment3 { readonly a: Vec3; readonly b: Vec3; readonly face: 'front' | 'back' | 'left' | 'right' | 'ridge' | 'rake' | 'porch' }
export interface WindowAnchor {
  readonly face: 'front' | 'back' | 'left' | 'right';
  readonly storey: number;
  readonly center: Vec3;
  readonly normal: Vec3;
  readonly right: Vec3;
  readonly width: number;
  readonly height: number;
}
export interface PorchAnchor {
  readonly kind: 'none' | 'small steps' | 'front porch' | 'deck' | 'wrap-around';
  readonly u0: number;
  readonly u1: number;
  readonly vOuter: number;
  readonly floorY: number;
  readonly railY: number;
  readonly eaveY: number | null;
  readonly posts: readonly Vec3[];
  readonly railSegments: readonly Segment3[];
  readonly eaveSegment: Segment3 | null;
}

export interface BuildingAnchors {
  readonly buildingId: number;
  readonly cx: number;
  readonly cz: number;
  readonly base: number;
  /** Outward unit vector facing the front of the house (XZ). */
  readonly frontNormal: { readonly x: number; readonly z: number };
  /** Horizontal unit vector along the front facade (rightward when looking at the front from the yard). */
  readonly frontRight: { readonly x: number; readonly z: number };
  readonly span: number;
  readonly depth: number;
  readonly eave: number;
  readonly ridge: number;
  readonly roofShape: 'flat' | 'gable' | 'hip' | 'gambrel' | 'shed';
  readonly door: { readonly center: Vec3; readonly normal: Vec3; readonly width: number; readonly height: number } | null;
  readonly eaves: readonly Segment3[];
  readonly ridges: readonly Segment3[];
  readonly rakes: readonly Segment3[];
  readonly windows: readonly WindowAnchor[];
  readonly porch: PorchAnchor;
  readonly gablePeaks: readonly { readonly pos: Vec3; readonly normal: Vec3; readonly isFront: boolean }[];
  /** Convert building-relative (uAlongFront, vOutwardFromFrontCenter, yAboveBase) to world space. */
  frontPoint(u: number, outFromWall: number, yAboveBase: number): Vec3;
  /** Convert local (uAlongLength, vAcrossWidth, yAboveBase) to world space. */
  localPoint(u: number, v: number, yAboveBase: number): Vec3;
  /** Grounded yard anchor for semantic slots ('front-left', 'front-right', etc.). */
  yardPoint(
    slot: 'front-left' | 'front-right' | 'front-center' | 'porch-left' | 'porch-right' | 'side-left' | 'side-right',
    distance: number,
    groundAt: (x: number, z: number) => number,
  ): { pos: Vec3; yaw: number };
  /** Walkway line from front door/porch outward into the front yard. */
  walkway(length: number, groundAt: (x: number, z: number) => number): {
    start: Vec3;
    dirX: number;
    dirZ: number;
    rightX: number;
    rightZ: number;
    length: number;
    sample(along: number, sideOffset: number): Vec3;
  };
}

const bHash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Compute all semantic Christmas placement anchors for a building, matching web/src/buildings.ts geometry. */
export function buildingAnchors(
  b: Building,
  style: BuildingStyle | undefined,
  village: readonly [number, number],
  exag: number,
  seaLevel: number,
): BuildingAnchors {
  const identity = b.buildingId ?? b.id;
  const cx = b.x - village[0];
  const cz = village[1] - b.y;
  const floorGround = b.floorGround ?? b.ground;
  const base = seaLevel + (floorGround - seaLevel) * exag;

  const rad = (b.axisDeg * Math.PI) / 180;
  const ux = Math.sin(rad), uz = -Math.cos(rad); // along ridge (length)
  const vx = Math.cos(rad), vz = Math.sin(rad);  // across ridge (width)
  const L = b.length / 2, W = b.width / 2;
  const e = b.eave, r = b.ridge;
  const shape = style?.roofShape ?? (b.buildingId !== undefined && b.roof !== 'flat' ? 'gable' : b.roof);
  const flat = shape === 'flat';
  const shed = shape === 'shed';
  const over = b.shape === 'block' ? 0 : flat ? 0.20 : 0.30;

  const localPoint = (u: number, v: number, h: number): Vec3 => ({
    x: cx + ux * u + vx * v,
    y: base + h,
    z: cz + uz * u + vz * v,
  });

  const front = style?.front?.side ?? (bHash(identity + 2) > 0.5 ? 1 : -1);
  const frontEnd = style?.front?.end ?? false;
  const span = frontEnd ? W : L;
  const depth = frontEnd ? L : W;

  // Front outward normal and front-parallel horizontal axis.
  const fnx = frontEnd ? ux * front : vx * front;
  const fnz = frontEnd ? uz * front : vz * front;
  // Rightward axis when facing the building from the front yard (cross(up, frontNormal)).
  const frx = -fnz;
  const frz = fnx;
  const frontNormal = { x: fnx, z: fnz };
  const frontRight = { x: frx, z: frz };

  const frontPoint = (uAlongFront: number, outFromWall: number, h: number): Vec3 => {
    const vDist = depth + outFromWall;
    return {
      x: cx + frx * uAlongFront + fnx * vDist,
      y: base + h,
      z: cz + frz * uAlongFront + fnz * vDist,
    };
  };

  // Map (end, side) from buildings.ts panel coordinates to semantic face ('front'|'back'|'left'|'right').
  const classifyFace = (end: boolean, side: number): 'front' | 'back' | 'left' | 'right' => {
    if (end === frontEnd) return side === front ? 'front' : 'back';
    // Side walls: check dot with frontRight.
    const nx = end ? ux * side : vx * side;
    const nz = end ? uz * side : vz * side;
    return nx * frx + nz * frz >= 0 ? 'right' : 'left';
  };

  const panelPoint = (end: boolean, side: number, along: number, h: number, offset: number): Vec3 =>
    end ? localPoint(side * (L + offset), along, h) : localPoint(along, side * (W + offset), h);

  const panelNormal = (end: boolean, side: number): Vec3 =>
    end ? { x: ux * side, y: 0, z: uz * side } : { x: vx * side, y: 0, z: vz * side };

  const panelRight = (end: boolean, side: number): Vec3 => {
    const n = panelNormal(end, side);
    return { x: -n.z, y: 0, z: n.x };
  };

  // 1. Eave segments (slightly proud of fascia so bulbs never z-fight the roof/fascia).
  const eaves: Segment3[] = [];
  const edgeHeightForSide = (side: number) => flat ? r
    : shed && side === 1 ? r
    : shape === 'gambrel' ? e - over * ((r - e) * 0.72) / (W * 0.38)
    : e - over * (r - e) / (shed ? 2 * W : W);
  const fasciaU = shape === 'hip' ? L + over * Math.min(L * 0.55, W) / W : L + over;
  for (const side of [-1, 1] as const) {
    const eh = edgeHeightForSide(side) - 0.06;
    const out = (shed && side === 1 ? 0.08 : over + 0.08);
    const face = classifyFace(false, side);
    eaves.push({
      a: localPoint(-fasciaU, side * (W + out), eh),
      b: localPoint(fasciaU, side * (W + out), eh),
      face,
    });
  }
  if (flat || shape === 'hip') {
    const eh = flat ? r - 0.06 : edgeHeightForSide(1) - 0.06;
    const out = shape === 'hip' ? over * Math.min(L * 0.55, W) / W + 0.08 : over + 0.08;
    for (const side of [-1, 1] as const) {
      const face = classifyFace(true, side);
      eaves.push({
        a: localPoint(side * (L + out), -(W + over), eh),
        b: localPoint(side * (L + out), (W + over), eh),
        face,
      });
    }
  } else {
    // Gable/shed end horizontal eave bars (at eave height on the end walls).
    for (const side of [-1, 1] as const) {
      const face = classifyFace(true, side);
      eaves.push({
        a: localPoint(side * (L + 0.12), -W, e - 0.06),
        b: localPoint(side * (L + 0.12), W, e - 0.06),
        face,
      });
    }
  }

  // 2. Roofline ridge & gable rakes.
  const ridges: Segment3[] = [];
  const rakes: Segment3[] = [];
  if (!flat) {
    const ridgeInset = shape === 'hip' ? Math.min(L * 0.55, W) : 0;
    const ridgeV = shed ? W : 0;
    ridges.push({
      a: localPoint(-L + ridgeInset, ridgeV, r + 0.06),
      b: localPoint(L - ridgeInset, ridgeV, r + 0.06),
      face: 'ridge',
    });
    if (shape === 'gable' || shape === 'gambrel') {
      const lowH = shape === 'gambrel' ? e - over * ((r - e) * 0.72) / (W * 0.38) : e - over * (r - e) / W;
      const outL = L + over + 0.06;
      for (const side of [-1, 1] as const) {
        const isFrontEnd = frontEnd && side === front;
        const face = isFrontEnd ? 'front' : 'rake';
        rakes.push(
          { a: localPoint(side * outL, -(W + over), lowH), b: localPoint(side * outL, 0, r + 0.04), face },
          { a: localPoint(side * outL, 0, r + 0.04), b: localPoint(side * outL, W + over, lowH), face },
        );
      }
    } else if (shed) {
      const outL = L + over + 0.06;
      const lowH = e - over * (r - e) / (2 * W);
      for (const side of [-1, 1] as const) {
        rakes.push({ a: localPoint(side * outL, -(W + over), lowH), b: localPoint(side * outL, W, r + 0.04), face: 'rake' });
      }
    }
  }

  // 3. Door & garage (matching buildings.ts lines 560–584).
  const garage = style?.attachedGarage;
  const garageSpan = garage ? (garage.end ? W : L) : 0;
  const garageDoors = garage?.doors ?? 1;
  const garageSingleW = garage ? Math.min(garage.width ?? (garageDoors === 2 ? 2.4 : 2.8), garageSpan * (garageDoors === 2 ? 0.38 : 0.65)) : 0;
  const garageGap = garageDoors === 2 ? 0.32 : 0;
  const garageTotalW = garage ? garageSingleW * garageDoors + garageGap : 0;
  const garageCenter = garage ? Math.max(-garageSpan + garageTotalW / 2 + 0.25,
    Math.min(garageSpan - garageTotalW / 2 - 0.25, garage.offset ?? (garageSpan > 3.5 ? garageSpan * 0.35 : 0))) : 0;
  const garageH = garage ? Math.min(2.2, e - 0.35) : 0;
  const hasGarage = !!garage && garageH > 1.2 && garageSingleW > 1.2;

  const tallFront = shed && !!style?.steppedShed && !!style?.windowWall && !frontEnd && front === 1;
  const deckHeight = tallFront ? 0.62 : 0.23;
  const dh = Math.min(2.05, e - 0.35);
  const dw = Math.min(0.95, b.length * 0.22);
  let doorU = tallFront ? span * 0.57 : span > 4 ? -span * 0.25 : 0;
  let showDoor = dh > 1.1;
  if (showDoor && hasGarage && garage.end === frontEnd && garage.side === front) {
    const minGap = garageTotalW / 2 + dw / 2 + 0.4;
    if (Math.abs(doorU - garageCenter) < minGap) {
      const leftU = garageCenter - minGap;
      const rightU = garageCenter + minGap;
      const leftOk = leftU - dw / 2 >= -span + 0.25;
      const rightOk = rightU + dw / 2 <= span - 0.25;
      if (leftOk && (!rightOk || Math.abs(leftU - doorU) <= Math.abs(rightU - doorU))) doorU = leftU;
      else if (rightOk) doorU = rightU;
      else showDoor = false;
    }
  }
  const doorBottom = tallFront ? deckHeight : 0.22;
  const door = showDoor ? {
    center: panelPoint(frontEnd, front, doorU, doorBottom + dh * 0.5, 0.09),
    normal: panelNormal(frontEnd, front),
    width: dw,
    height: dh,
  } : null;

  // 4. Windows (matching buildings.ts lines 609–656).
  const windows: WindowAnchor[] = [];
  const storeys = style?.storeys
    ? Math.max(1, Math.min(style.storeys, Math.floor(e / 1.8)))
    : Math.max(1, Math.min(3, Math.floor((e + 0.3) / 2.65)));
  const floor = e / storeys;
  const wh = Math.min(1.25, floor * 0.43);
  const hitsGarage = (end: boolean, side: number, u: number, row: number) =>
    hasGarage && row === 0 && garage.end === end && garage.side === side &&
    Math.abs(u - garageCenter) < garageTotalW / 2 + 0.7;

  // buildings.ts takes no windowColumns on a shop front (the same test as there).
  const storefront = b.buildingId === undefined && b.kind === 'house' && !!style?.storefront && frontEnd && shape === 'gable' && e >= 2.8 && r - e > 0.8 && W >= 3;
  const columns = (storefront ? undefined : style?.windowColumns) ?? Math.max(1, Math.min(9, Math.floor((b.length - 1.5) / 2.7)));
  for (const side of [-1, 1] as const) {
    const face = classifyFace(false, side);
    for (let row = 0; row < storeys; row++) {
      const y = row * floor + Math.max(0.65, (floor - wh) * 0.48);
      for (let c = 0; c < columns; c++) {
        const u = -L + (c + 0.5) * b.length / columns;
        if (tallFront && side === front) continue;
        if (showDoor && !frontEnd && side === front && row === 0 && Math.abs(u - doorU) < 1.2) continue;
        if (hitsGarage(false, side, u, row)) continue;
        const ww = Math.min(1.1, b.length / columns * 0.48);
        windows.push({
          face, storey: row, width: ww, height: wh,
          center: panelPoint(false, side, u, y + wh * 0.5, 0.08),
          normal: panelNormal(false, side),
          right: panelRight(false, side),
        });
      }
    }
  }
  for (const side of [-1, 1] as const) {
    const face = classifyFace(true, side);
    if (W > 2) for (const v of [-W * 0.48, W * 0.48]) {
      if (!hitsGarage(true, side, v, 0) && !(showDoor && frontEnd && side === front && Math.abs(v - doorU) < 1.2)) {
        const ww = Math.min(0.95, W * 0.35), h0 = Math.min(1.2, e * 0.38);
        windows.push({
          face, storey: 0, width: ww, height: h0,
          center: panelPoint(true, side, v, 0.85 + h0 * 0.5, 0.08),
          normal: panelNormal(true, side),
          right: panelRight(true, side),
        });
      }
      if (style?.storeys && storeys >= 2 && frontEnd && side === front && e >= 4.2) {
        const ww = Math.min(0.95, W * 0.35), y = floor + Math.max(0.65, (floor - wh) * 0.48);
        windows.push({
          face, storey: 1, width: ww, height: wh,
          center: panelPoint(true, side, v, y + wh * 0.5, 0.08),
          normal: panelNormal(true, side),
          right: panelRight(true, side),
        });
      }
    }
  }

  // 5. Porch / deck geometry (matching buildings.ts lines 657–709).
  const entrance = b.buildingId !== undefined ? 'none' : style?.entrance ?? (bHash(identity + 6) > 0.4 ? 'small steps' : 'none');
  const hasRealPorch = showDoor && (entrance === 'front porch' || entrance === 'deck' || entrance === 'wrap-around');
  const porchHalf = entrance === 'small steps' ? 0.85 : Math.min(span - 0.4, entrance === 'wrap-around' ? span * 0.85 : 2.5);
  const porchReach = entrance === 'small steps' ? 0.85 : hasRealPorch ? 2.2 : 0;
  let u0 = tallFront ? -span : Math.max(-span, doorU - porchHalf);
  let u1 = tallFront ? span : Math.min(span, doorU + porchHalf);
  if (hasGarage && garage.end === frontEnd && garage.side === front) {
    const gLo = garageCenter - garageTotalW / 2 - 0.15;
    const gHi = garageCenter + garageTotalW / 2 + 0.15;
    if (doorU < garageCenter) u1 = Math.min(u1, gLo);
    else u0 = Math.max(u0, gHi);
  }
  const porchPosts: Vec3[] = [];
  const railSegments: Segment3[] = [];
  let porchEave: Segment3 | null = null;
  let porchEaveY: number | null = null;
  const railY = deckHeight + 0.87;
  if (hasRealPorch && u1 - u0 >= 0.8) {
    const vOut = depth + porchReach - 0.12;
    const pLeft = panelPoint(frontEnd, front, u0 + 0.12, deckHeight, porchReach - 0.12);
    const pRight = panelPoint(frontEnd, front, u1 - 0.12, deckHeight, porchReach - 0.12);
    porchPosts.push(pLeft, pRight);
    railSegments.push({
      a: panelPoint(frontEnd, front, u0 + 0.12, railY, porchReach - 0.08),
      b: panelPoint(frontEnd, front, u1 - 0.12, railY, porchReach - 0.08),
      face: 'porch',
    });
    if (entrance === 'front porch' || entrance === 'wrap-around') {
      porchEaveY = Math.min(2.65, e - 0.22);
      porchEave = {
        a: panelPoint(frontEnd, front, u0 - 0.1, porchEaveY, porchReach + 0.16),
        b: panelPoint(frontEnd, front, u1 + 0.1, porchEaveY, porchReach + 0.16),
        face: 'porch',
      };
    }
    void vOut;
  } else if (showDoor) {
    // Graceful fallback so porch-rail / porch-eave requests still decorate around the front entrance cleanly.
    const fb0 = Math.max(-span + 0.3, doorU - 1.4);
    const fb1 = Math.min(span - 0.3, doorU + 1.4);
    railSegments.push({
      a: panelPoint(frontEnd, front, fb0, 1.05, 0.16),
      b: panelPoint(frontEnd, front, fb1, 1.05, 0.16),
      face: 'porch',
    });
    porchEaveY = Math.min(e - 0.15, doorBottom + dh + 0.32);
    porchEave = {
      a: panelPoint(frontEnd, front, fb0, porchEaveY, 0.16),
      b: panelPoint(frontEnd, front, fb1, porchEaveY, 0.16),
      face: 'porch',
    };
  }
  const porch: PorchAnchor = {
    kind: entrance,
    u0,
    u1,
    vOuter: depth + porchReach,
    floorY: deckHeight,
    railY,
    eaveY: porchEaveY,
    posts: porchPosts,
    railSegments,
    eaveSegment: porchEave,
  };

  // 6. Gable peaks (front gable preferred when house faces end; otherwise front-centre upper eave/roof).
  const gablePeaks: { pos: Vec3; normal: Vec3; isFront: boolean }[] = [];
  if (shape === 'gable' || shape === 'gambrel') {
    for (const side of [-1, 1] as const) {
      const peakY = Math.max(e + 0.45, r - Math.min(0.65, (r - e) * 0.28));
      gablePeaks.push({
        pos: localPoint(side * (L + 0.14), 0, peakY),
        normal: panelNormal(true, side),
        isFront: frontEnd && side === front,
      });
    }
  }
  if (!gablePeaks.some(g => g.isFront)) {
    // Provide a front-facade roof/eave centre anchor as primary front peak.
    gablePeaks.unshift({
      pos: frontPoint(0, 0.18, Math.min(r - 0.15, e + Math.min(0.75, (r - e) * 0.45))),
      normal: { x: fnx, y: 0, z: fnz },
      isFront: true,
    });
  }

  // Convert doorU from panel coordinate to frontPoint's frontRight coordinate.
  const doorFrontAlong = (() => {
    if (!door) return 0;
    const dx = door.center.x - cx, dz = door.center.z - cz;
    return dx * frx + dz * frz;
  })();

  const yardPoint = (
    slot: 'front-left' | 'front-right' | 'front-center' | 'porch-left' | 'porch-right' | 'side-left' | 'side-right',
    distance: number,
    groundAt: (x: number, z: number) => number,
  ): { pos: Vec3; yaw: number } => {
    const out = porchReach + distance;
    let x = cx, z = cz;
    let yaw = Math.atan2(fnx, fnz);
    if (slot === 'front-left') {
      const p = frontPoint(-Math.max(1.4, span * 0.55), out, 0);
      x = p.x; z = p.z;
    } else if (slot === 'front-right') {
      const p = frontPoint(Math.max(1.4, span * 0.55), out, 0);
      x = p.x; z = p.z;
    } else if (slot === 'front-center') {
      const p = frontPoint(doorFrontAlong * 0.35, out, 0);
      x = p.x; z = p.z;
    } else if (slot === 'porch-left') {
      const p = frontPoint(doorFrontAlong - 1.35, porchReach + Math.min(distance, 1.4), 0);
      x = p.x; z = p.z;
    } else if (slot === 'porch-right') {
      const p = frontPoint(doorFrontAlong + 1.35, porchReach + Math.min(distance, 1.4), 0);
      x = p.x; z = p.z;
    } else if (slot === 'side-left') {
      const p = frontPoint(-span - distance, Math.max(0.5, depth * 0.15), 0);
      x = p.x; z = p.z;
    } else {
      const p = frontPoint(span + distance, Math.max(0.5, depth * 0.15), 0);
      x = p.x; z = p.z;
    }
    const y = groundAt(x, z);
    return { pos: { x, y, z }, yaw };
  };

  const walkway = (length: number, groundAt: (x: number, z: number) => number) => {
    const startP = frontPoint(doorFrontAlong, porchReach + 0.55, 0);
    const start = { x: startP.x, y: groundAt(startP.x, startP.z), z: startP.z };
    return {
      start,
      dirX: fnx,
      dirZ: fnz,
      rightX: frx,
      rightZ: frz,
      length,
      sample(along: number, sideOffset: number): Vec3 {
        const sx = start.x + fnx * along + frx * sideOffset;
        const sz = start.z + fnz * along + frz * sideOffset;
        return { x: sx, y: groundAt(sx, sz), z: sz };
      },
    };
  };

  return {
    buildingId: identity,
    cx, cz, base,
    frontNormal, frontRight,
    span, depth, eave: e, ridge: r, roofShape: shape,
    door, eaves, ridges, rakes, windows, porch, gablePeaks,
    frontPoint, localPoint, yardPoint, walkway,
  };
}
