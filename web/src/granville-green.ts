/**
 * Granville Green, Port Hawkesbury: the outdoor stage on the waterfront (replacing baked building 1967, a guessed house),
 * its deck, the spruce behind it, two benches by Granville Street and the chain-link fence along the rail. Cream walls, a low dark hip roof
 * with white fascia and corner posts, open to the east-south-east, up the lawn. Placement: granville-green-data.ts.
 *
 * Builds once the camera comes within 420 m and the finest land under it has loaded, and hides again beyond that,
 * so the Point Tupper start pays nothing. Plain lit colours only, so every art style can recolour it.
 */
import * as THREE from 'three';
import { pushOut, type Pushable, type Solid } from './parked';
import { GRANVILLE_GREEN, granvilleGreenRoofAt, granvilleGreenSolids, greenToMap } from './granville-green-data';
import { Kit, canvas, mergeKit, v } from './site-kit';
import type { Terrain } from './terrain';
import { artTags } from './art-tags';
import { snowRoof } from './weather-surfaces';

// Colours from the drives past the stage: light grey walls, a warm grey roof, white trim, a dark stage mouth and a
// brown wooden deck.
const C = {
  wall: 0xc9c8c1,
  inside: 0x4a4640,
  trim: 0xf2f1ea,
  roof: 0x6b605a,
  soffit: 0xe9e5da,
  floor: 0x7d644e,
  plinth: 0xb9b7b0,
  deck: 0x8a6a50,
  deckEdge: 0x6e5440,
  benchMetal: 0x2b2e32,
  fencePost: 0x8d9296,
  fenceMesh: 0x9aa0a4,
  bark: 0x4a3b2e,
  spruceA: 0x2c4a2e,
  spruceB: 0x355636,
};

/** Chain-link diamonds on a clear ground: one texture unit per metre across, per fence height up. */
function chainLinkTexture(): THREE.CanvasTexture {
  // No mipmaps: averaged down, thin wire falls under the alpha cut and the fabric vanishes a few metres away.
  const t = canvas(64, 64, g => {
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 3;
    for (let i = -64; i <= 64; i += 16) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke();
    }
  });
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** The stage shell, its floor, the roof and the deck, in the stage frame with y = 0 at the stage floor. */
function buildStage(kit: Kit, deckTop: number): void {
  const G = GRANVILLE_GREEN;
  const [x0, x1, z0, z1] = G.shell;
  const t = 0.2;
  // The raised stage: a plinth down into the ground, boards on top.
  kit.grounded(x0, x1, z0, z1, -0.06, C.plinth);
  kit.span(x0, x1, -0.06, 0, z0, z1, C.floor);
  // Back wall and the two side walls, full height to the eaves. The front is open.
  kit.span(x0, x1, 0, G.eave, z0, z0 + t, C.wall);
  kit.span(x0, x0 + t, 0, G.eave, z0 + t, z1, C.wall);
  kit.span(x1 - t, x1, 0, G.eave, z0 + t, z1, C.wall);
  // The inside of the shell is painted a dark warm grey, so the open front reads as a stage mouth.
  // The linings start above the white foot band and stand 5 mm off the walls, so no two faces share a plane.
  kit.span(x0 + t + 0.005, x1 - t - 0.005, 0.19, G.eave - 0.05, z0 + t + 0.005, z0 + t + 0.025, C.inside);
  for (const x of [x0 + t + 0.005, x1 - t - 0.025]) kit.span(x, x + 0.02, 0.19, G.eave - 0.05, z0 + t + 0.03, z1 - 0.31, C.inside);
  // White corner posts and the header beam over the open front, and a white band at the foot of the walls.
  // They stop 5 cm under the eave, where the roof's front slope would cut them.
  for (const x of [x0 + 0.17, x1 - 0.17]) kit.span(x - 0.2, x + 0.2, 0, G.eave - 0.05, z1 - 0.3, z1 + 0.06, C.trim);
  kit.span(x0 + 0.01, x1 - 0.01, G.eave - 0.42, G.eave - 0.06, z1 - 0.25, z1 + 0.05, C.trim);
  // Each band stands 2 cm proud of both faces of its wall; the back band takes the corners.
  kit.span(x0 - 0.02, x1 + 0.02, 0, 0.18, z0 - 0.02, z0 + t + 0.02, C.trim);
  for (const x of [x0, x1 - t]) kit.span(x - 0.02, x + t + 0.02, 0, 0.18, z0 + t + 0.02, z1, C.trim);
  // Ceiling inside the walls, then the hip roof with its white fascia, which Kit.roof gives the long sides only.
  const o = G.overhang;
  kit.span(x0 + t, x1 - t, G.eave - 0.05, G.eave - 0.01, z0 + t, z1 - 0.01, C.soffit);
  kit.roof({ a0: x0, a1: x1, c: (z0 + z1) / 2, w: (z1 - z0) / 2, eave: G.eave, rise: G.rise, over: o, hip0: true, hip1: true,
    alongX: true, color: C.roof, tex: null, fascia: C.trim });
  const ey = G.eave - o * G.rise / ((z1 - z0) / 2);
  for (const x of [x0 - o, x1 + o]) kit.facet([v(x, ey, z0 - o), v(x, ey, z1 + o), v(x, ey - 0.22, z1 + o), v(x, ey - 0.22, z0 - o)], C.trim);
  // The deck in front, a step below the stage, and its edge board.
  const [dx0, dx1, dz0, dz1] = G.deck;
  kit.grounded(dx0, dx1, dz0, dz1, deckTop, C.deck);
  kit.span(dx0 + 0.01, dx1 - 0.01, deckTop - 0.18, deckTop + 0.02, dz1 - 0.08, dz1 + 0.02, C.deckEdge);
}

/** A park bench in its own frame: x along the seat, +z the way it faces. */
function buildBench(kit: Kit, color: number): void {
  for (const x of [-0.75, 0.75]) {
    kit.span(x - 0.04, x + 0.04, kit.ground(x, 0) - 0.1, 0.45, -0.25, 0.22, C.benchMetal);
    kit.span(x - 0.04, x + 0.04, 0.45, 0.9, -0.27, -0.19, C.benchMetal);
  }
  kit.span(-0.95, 0.95, 0.42, 0.47, -0.22, 0.24, color);
  kit.span(-0.95, 0.95, 0.55, 0.88, -0.265, -0.205, color);
}

export class GranvilleGreen {
  readonly group = new THREE.Group();
  readonly solids: Solid[];
  readonly centre: { x: number; z: number };
  built = false;
  triangles = 0;
  private disposed = false;
  /** The stage floor's world height once built (the show on the stage stands on it: granville-show.ts). */
  floorY: number | null = null;
  private nextCheck = 0;
  private readonly probes: { x: number; z: number }[];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(
    readonly village: readonly [number, number],
    private readonly terrain: Terrain,
    private readonly low: boolean,
  ) {
    this.group.name = 'granville-green';
    this.solids = granvilleGreenSolids(village, !artTags.treeless);
    const f = GRANVILLE_GREEN.frame;
    this.centre = { x: f.e - village[0], z: village[1] - f.n };
    const pt = ([e, n]: readonly [number, number]) => ({ x: e - village[0], z: village[1] - n });
    const fence = GRANVILLE_GREEN.fence;
    this.probes = [this.centre, pt(greenToMap(0, 6.2)), pt([GRANVILLE_GREEN.benches[0].e, GRANVILLE_GREEN.benches[0].n]), pt(fence[0]), pt(fence[fence.length - 1])];
  }

  /** World ground height, or null where no land has loaded. */
  readonly groundAt = (x: number, z: number): number | null => this.terrain.constructionHeightAt(x, z) ?? this.terrain.heightAt(x, z);

  roofAt(x: number, z: number): number {
    if (this.disposed) return -Infinity;
    let floor = this.floorY;
    if (floor === null) {
      const [e, n] = greenToMap(0, GRANVILLE_GREEN.shell[3]);
      const g = this.groundAt(e - this.village[0], this.village[1] - n);
      if (g === null) return -Infinity;
      floor = g + GRANVILLE_GREEN.floorLift;
    }
    return granvilleGreenRoofAt(x, z, this.village, floor);
  }

  resolveSolids(car: Pushable): void {
    if (this.disposed || !this.built) return;
    if (Math.hypot(car.x - this.centre.x, car.z - this.centre.z) < 140) pushOut(car, this.solids);
  }

  update(view: { x: number; z: number }, now: number): void {
    if (this.disposed) return;
    const far = Math.hypot(view.x - this.centre.x, view.z - this.centre.z) > GRANVILLE_GREEN.cullRadius;
    if (this.built) { this.group.visible = !far; return; }
    if (far || now < this.nextCheck) return;
    this.nextCheck = now + 200;
    if (this.probes.some(p => this.terrain.levelAt(p.x, p.z) < 8)) return;
    const fallback = this.terrain.constructionHeightAt(this.centre.x, this.centre.z);
    if (fallback === null) return;
    this.build((x, z) => this.terrain.constructionHeightAt(x, z) ?? fallback);
  }

  private build(groundAt: (x: number, z: number) => number): void {
    const G = GRANVILLE_GREEN, V = this.village;
    const cover = this.terrain.uniforms?.winterCover;
    const kit = new Kit(this.low, V, groundAt, !!cover);
    const local = ([e, n]: readonly [number, number]) => groundAt(e - V[0], V[1] - n);
    // The lawn rises up the deck and to the north-east: the deck stands clear of its highest point, the stage a step above.
    let deckGround = -Infinity;
    for (let i = 0; i <= 6; i++) for (let k = 0; k <= 4; k++) {
      deckGround = Math.max(deckGround, local(greenToMap(G.deck[0] + (G.deck[1] - G.deck[0]) * i / 6, G.deck[2] + (G.deck[3] - G.deck[2]) * k / 4)));
    }
    const floorY = Math.max(local(greenToMap(0, G.shell[3])) + G.floorLift, deckGround + 0.08 + G.deckDrop);
    kit.at(G.frame, floorY - local([G.frame.e, G.frame.n]));
    buildStage(kit, -G.deckDrop);
    for (const b of G.benches) { kit.point(b.e, b.n, b.az); buildBench(kit, b.color); }
    // Fence posts and the top rail, each post on the ground at its own point.
    const posts: [number, number][] = [];
    for (let i = 1; i < G.fence.length; i++) {
      const [ae, an] = G.fence[i - 1], [be, bn] = G.fence[i];
      const steps = Math.max(1, Math.round(Math.hypot(be - ae, bn - an) / 3));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) posts.push([ae + (be - ae) * k / steps, an + (bn - an) * k / steps]);
    }
    kit.withSnow('none', () => {
      // The spruce: a trunk and five stacked cones, narrowing to the top.
      if (!artTags.treeless) {
        const sp = G.spruce;
        kit.point(sp.e, sp.n, 0);
        kit.cylinder(0.22, 0.15, sp.h * 0.4, 0, -0.1, 0, C.bark, 8);
        for (let i = 0; i < 5; i++) {
          const y = 0.9 + i * (sp.h - 1.6) / 5, r = 2.1 * (1 - i / 5.6);
          kit.cylinder(r, 0, sp.h - y - (4 - i) * 0.9, 0, y, 0, i % 2 ? C.spruceB : C.spruceA, 10);
        }
      }
      for (const [e, n] of posts) { kit.point(e, n, 0); kit.cylinder(0.045, 0.045, G.fenceHeight + 0.05, 0, -0.05, 0, C.fencePost, 8); }
      for (let i = 1; i < posts.length; i++) {
        const [ae, an] = posts[i - 1], [be, bn] = posts[i];
        const az = (Math.atan2(be - ae, bn - an) * 180) / Math.PI, len = Math.hypot(be - ae, bn - an);
        kit.point((ae + be) / 2, (an + bn) / 2, az);
        const rise = kit.ground(len / 2, 0) - kit.ground(-len / 2, 0);
        kit.box(len, 0.04, 0.04, 0, G.fenceHeight - 0.03, 0, C.fencePost, { rz: Math.atan2(rise, len) });
      }
    });
    const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    if (cover) snowRoof(solidMat, cover);
    const meshes = mergeKit(kit, 'granville-green', () => solidMat);
    this.disposables.push(solidMat);
    for (const m of meshes.children as THREE.Mesh[]) { this.disposables.push(m.geometry); this.triangles += m.geometry.attributes.position.count / 3; }
    this.group.add(meshes);
    // The chain-link mesh between the posts, as one strip that follows the ground (not on Low detail).
    if (!this.low) {
      const pos: number[] = [], uv: number[] = [];
      let u = 0;
      for (let i = 1; i < posts.length; i++) {
        const [ae, an] = posts[i - 1], [be, bn] = posts[i];
        const len = Math.hypot(be - ae, bn - an);
        const ax = ae - V[0], az = V[1] - an, bx = be - V[0], bz = V[1] - bn;
        const ay = groundAt(ax, az) + 0.04, by = groundAt(bx, bz) + 0.04, h = G.fenceHeight - 0.06;
        const quad = [[ax, ay, az, u, 0], [bx, by, bz, u + len, 0], [bx, by + h, bz, u + len, 1], [ax, ay + h, az, u, 1]];
        for (const k of [0, 1, 2, 0, 2, 3]) { const q = quad[k]; pos.push(q[0], q[1], q[2]); uv.push(q[3] / 1.2, q[4] * h / 1.2); }
        u += len;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const tex = chainLinkTexture();
      const mat = new THREE.MeshLambertMaterial({ color: C.fenceMesh, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'granville-green-fence-mesh';
      this.group.add(mesh);
      this.disposables.push(geo, mat, tex);
      this.triangles += pos.length / 9;
    }
    this.floorY = floorY;
    this.built = true;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.solids.length = 0;
    this.group.clear();
    this.group.removeFromParent();
    this.built = false;
    this.disposed = true;
    this.floorY = null;
    this.triangles = 0;
  }
}
