import * as THREE from 'three';
import { Mesher, SignAtlas, type RGB } from './yard-kit';
import { BRIDGE, CAPSTANS, DECK, FUNNEL, GANTRIES, HOUSE, STAIRS, TRACKS, VENTS, halfBeam } from './ferry-deck';

// The raised bridge, paired uptakes, lattice tie and separate boat rack follow the
// 1950 and May 1955 views in The Canso Causeway's History and Impact, items 24 and 54.
// https://www.communitystories.ca/v1/pm_v2.php?ex=00000566&fl=0&id=story_line&lg=English&pf=1&sl=4493
// https://www.marineatlantic.ca/journey/ss-scotia-ii
// The paint, bridge interior, companionway and safety rails are our interpretation.
export function colour(hex: number): RGB {
  const { r, g, b } = new THREE.Color(hex);
  return [r, g, b];
}
export const ink = colour(0x091929), navy = colour(0x10283e), steel = colour(0x28506a), mist = colour(0xabcecb);
export const cream = colour(0xffebba), paper = colour(0xfff8df), gold = colour(0xffba39), red = colour(0xce3429);
const rust = colour(0x8d3428), blue = colour(0x567e87), orange = colour(0xf66130);
const wood = [0xcc8752, 0xd9975c, 0xe0a66c, 0xd99b62, 0xcd905c, 0xeaac71].map(colour);
const tau = Math.PI * 2;
const sides = [-1, 1];

/** Two tones in the face colours keep the dark edges and gold trim on low detail too. */
export function paintedMesh(m: Mesher, name: string): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const geometry = m.geometry(), { normal, color } = geometry.attributes;
  for (let i = 0; i < normal.count; i++) {
    const light = normal.getX(i) * 0.65 + normal.getY(i) - normal.getZ(i) * 0.4;
    if (light < -0.15) color.setXYZ(i, color.getX(i) * 0.58, color.getY(i) * 0.74, color.getZ(i) * 0.84);
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.name = name;
  return mesh;
}

class Ironwork extends Mesher {
  bar(x: number, y: number, z: number, x1: number, y1: number, z1: number, w: number, paint: RGB, h = w) {
    const dx = x1 - x, dy = y1 - y, dz = z1 - z;
    this.at((x1 + x) / 2, (y1 + y) / 2, (z1 + z) / 2, Math.atan2(-dz, dx), 0, Math.atan2(dy, Math.hypot(dx, dz)));
    this.box(0, 0, 0, Math.hypot(dx, dy, dz), h, w, paint, false);
    this.at(0, 0, 0);
  }

  rail(x: number, y: number, z: number, x1: number, y1: number, z1: number, top = gold) {
    const count = Math.ceil(Math.hypot(x1 - x, z1 - z) / 2.3);
    for (let i = 0; i <= count; i++) {
      const t = i / count, a = x + (x1 - x) * t, b = y + (y1 - y) * t, c = z + (z1 - z) * t;
      this.box(a, b + 0.5, c, 0.07, 1, 0.07, navy);
      this.box(a, b + 0.08, c, 0.13, 0.16, 0.13, steel);
    }
    this.bar(x, y + 0.39, z, x1, y1 + 0.39, z1, 0.038, steel);
    this.bar(x, y + 0.7, z, x1, y1 + 0.7, z1, 0.038, navy);
    this.bar(x, y + 1, z, x1, y1 + 1, z1, 0.09, ink);
    this.bar(x, y + 1.052, z, x1, y1 + 1.052, z1, 0.08, top, 0.03);
  }

  ring(x: number, y: number, z: number, yaw: number) {
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24;
      this.at(x, y, z, yaw, 0, a);
      this.box(0, 0.412, 0, 0.136, 0.161, 0.124, ink, false);
      this.box(0, 0.412, 0, 0.128, 0.146, 0.142, i % 6 < 2 ? paper : red, false);
    }
    this.at(0, 0, 0);
  }
}

function hull(m: Ironwork) {
  // Flared sides, fine ends and a red boot stripe beneath the low navy sheer.
  const stations = [-46, -43, -41, 41, 43, 46];
  const profile = [[0, 0], [-0.21, 0], [-0.29, 0.05], [-1.5, 0.55], [-1.61, 0.6], [-2.7, 1.35], [-4, 2.4]];
  const paints = [ink, gold, navy, cream, red, rust];
  for (let k = 1; k < stations.length; k++) {
    const a = stations[k - 1], b = stations[k];
    for (const s of sides) {
      const point = (z: number, i: number) => {
        const [y, inset] = profile[i];
        return [s * (halfBeam(z) - inset), y, z * (1 - inset * 0.019)];
      };
      for (let i = 0; i < paints.length; i++) {
        const face = [point(a, i), point(b, i), point(b, i + 1), point(a, i + 1)];
        m.quad(s > 0 ? face : face.reverse(), paints[i]);
        if (k === 1) {
          const p = point(s * a, i), q = point(s * a, i + 1);
          m.quad([p, q, [-q[0], q[1], q[2]], [-p[0], p[1], p[2]]], paints[i]);
        }
      }
    }
    m.quad([[-halfBeam(a), -0.01, a], [-halfBeam(b), -0.01, b], [halfBeam(b), -0.01, b], [halfBeam(a), -0.01, a]], rust);
  }
  // Individual boards, staggered joints and iron edge straps. Keep rail heads nearly flush.
  for (let i = 0; i < 320; i++) {
    const z = (i + 0.5) * 92 / 320 - 46, w = halfBeam(z) - 0.06, joint = (i * 7 % 13 - 6) * 0.75;
    const board = wood[(i * 7 + Math.floor(i / 7)) % wood.length];
    m.box(0, -0.04, z, w * 2, 0.08, 0.279, board);
    m.box(joint, 0.002, z, 0.019, 0.004, 0.279, rust);
  }
  for (const x of TRACKS) for (const s of sides) {
    const r = x + s * 1.435 / 2;
    m.box(r, 0.009, 0, 0.27, 0.018, 91.9, ink);
    m.box(r, 0.031, 0, 0.095, 0.037, 91.94, mist);
    for (let z = -45; z <= 45; z += 1.5) {
      m.box(r, 0.018, z, 0.4, 0.034, 0.16, steel);
      for (const edge of sides) m.box(r + edge * 0.149, 0.041, z, 0.05, 0.017, 0.06, navy);
    }
  }
  for (const s of sides) {
    m.rail(-5.53, 0, s * 45.9, 5.53, 0, s * 45.9, red);
    m.box(0, -0.74, s * 45.83, 4.22, 0.96, 0.34, ink, false);
    m.rail(s * 7.9, 0, -41, s * 7.9, 0, 41);
    for (const end of sides) m.rail(s * 7.9, 0, end * 41, s * 5.53, 0, end * 45.9);
    m.box(s * 7.76, 0.085, 0, 0.41, 0.17, 82, navy);
    m.box(s * 7.52, 0.005, 0, 0.14, 0.012, 82, cream);
    for (const z of [-35, 7, 35]) m.ring(s * 7.71, 0.79, z, Math.PI / 2);
    for (let z = -38; z <= 38; z += 4) {
      m.box(s * 7.88, -0.83, z, 0.43, 1.68, 0.34, ink, false);
      m.box(s * 8.11, -0.8, z, 0.055, 1.4, 0.2, steel);
    }
  }
}

function machinery(m: Ironwork) {
  for (const s of sides) {
    const x = s * FUNNEL.x, z = FUNNEL.z;
    m.box(x, 0.83, z, FUNNEL.width, 1.66, FUNNEL.length, cream);
    m.box(x, 0.16, z, FUNNEL.width + 0.06, 0.32, FUNNEL.length + 0.06, navy);
    m.box(x, 1.66, z, FUNNEL.width + 0.07, 0.15, FUNNEL.length + 0.08, red);
    for (const offset of [-1, 0, 1]) {
      m.cyl(x - s * 1.16, 1, z + offset, 0.289, 0.06, gold, 'x', 16);
      m.cyl(x - s * 1.2, 1, z + offset, 0.234, 0.04, navy, 'x', 16);
    }
    m.cyl(x, 2.3, z, 1.08, 1.23, paper, 'y', 18, 0.86);
    m.cyl(x, 8.75, z, 0.84, 11.8, gold, 'y', 18, 0.75);
    m.cyl(x, 14.61, z, 0.77, 0.46, red, 'y', 18);
    m.cyl(x, 16.38, z, 0.765, 3.12, navy, 'y', 18);
    for (const y of [2.9, 8.2, 13.85, 17.97]) m.cyl(x, y, z, y < 9 ? 0.88 : 0.82, 0.16, ink, 'y', 18);
    for (const end of sides) {
      m.bar(x, 12.2, z, s * 7.8, 1, end * 5.65, 0.031, navy);
    }
    for (const v of VENTS) {
      m.cyl(s * 7.05, 1.06, v, 0.39, 2.12, cream);
      m.cyl(s * 7.05, 0.23, v, 0.53, 0.46, steel);
      m.cyl(s * 7.05, 2.12, v, 0.4, 0.8, cream, 'z', 16, 0.66);
      m.cyl(s * 7.05, 2.12, v + 0.41, 0.67, 0.1, red, 'z', 16);
      m.cyl(s * 7.05, 2.12, v + 0.468, 0.55, 0.035, ink, 'z', 16);
    }
    for (const end of CAPSTANS) {
      const cx = 5.95 * s;
      m.box(cx, 0.08, end, 1.25, 0.16, 1.25, steel);
      m.cyl(cx, 0.5, end, 0.31, 0.83, navy, 'y', 12);
      for (const y of [0.22, 0.94]) m.cyl(cx, y, end, 0.48, 0.15, ink, 'y', 16);
      for (let i = 0; i < 5; i++) m.cyl(cx, 0.33 + i * 0.093, end, 0.37, 0.082, wood[3], 'y', 16);
      m.cyl(cx, 1.036, end, 0.28, 0.045, gold);
      const bz = Math.sign(end) * 43.6;
      m.box(s * 5.35, 0.11, bz, 0.75, 0.22, 1.2, navy);
      for (const side of sides) {
        m.cyl(s * 5.35, 0.48, bz + side * 0.31, 0.15, 0.65, ink);
        m.cyl(s * 5.35, 0.82, bz + side * 0.31, 0.2, 0.1, steel);
      }
      // Paired cranked davits at the apron end, as in the May photograph.
      if (end < 0) {
        const dx = s * 5.35;
        m.cyl(dx, 1.84, bz, 0.092, 3.34, navy);
        m.bar(dx, 3.5, bz, dx, 3.84, bz - 0.44, 0.18, steel);
        m.bar(dx, 3.84, bz - 0.44, dx, 3.54, bz - 1.11, 0.15, steel);
        m.bar(dx, 3.54, bz - 1.11, dx, 0.53, bz - 1.11, 0.042, navy);
        m.cyl(dx, 3.54, bz - 1.11, 0.14, 0.19, gold, 'x');
        m.box(dx, 0.32, bz - 1.11, 0.32, 0.61, 0.25, ink);
      }
    }
  }
  for (const y of [13.75, 14.45]) m.bar(-6.84, y, 0.5, 6.84, y, 0.5, 0.11, ink);
  for (let i = -6; i < 6; i++) for (const d of sides) m.bar(i, 14.1 + d * 0.35, 0.5, i + 1, 14.1 - d * 0.35, 0.5, 0.052, steel);
}

function trestles(m: Ironwork) {
  const h = BRIDGE.height;
  for (const z of GANTRIES) {
    for (const s of sides) {
      const x = s * 7;
      m.box(x, 0.23, z, 1.25, 0.46, 1.1, navy);
      for (const i of sides) {
        m.box(x + i * 0.46, (h - 0.4) / 2, z, 0.21, h - 0.4, 0.25, steel);
        m.box(x + i * 0.46, (h - 0.4) / 2, z, 0.27, h - 0.4, 0.11, mist);
        for (let j = 0; j < 3; j++) {
          const y = 0.3 + j * 1.8;
          m.bar(x - 0.46, y, z + i * 0.14, x + 0.46, y + 1.8, z + i * 0.14, 0.095, navy);
          m.bar(x + 0.46, y, z + i * 0.14, x - 0.46, y + 1.8, z + i * 0.14, 0.095, steel);
        }
      }
      m.bar(x, 4.43, z, s * 5.55, h - 0.36, z, 0.21, navy);
      m.box(x, h - 0.8, z, 1.34, 0.22, 0.64, steel);
    }
    m.box(0, h - 0.52, z, 15.38, 0.72, 0.36, cream, false);
    m.box(0, h - 0.9, z, 15.43, 0.12, 0.45, navy, false);
    for (let x = -6; x <= 6; x++) m.cyl(x, h - 0.56, z, 0.21, 0.38, steel, 'z', 12);
  }
  // Four covered boats on davits, clear of the trains below.
  m.box(0, h - 0.15, 28, 15.3, 0.29, 7.15, navy, false);
  for (const x of [-5.35, -2.05, 2.05, 5.35]) {
    const profile = [[-3.65, 0.94], [-2.35, 0.16], [1.97, 0.16], [3.77, 1.14], [0, 0.88]];
    m.at(x, h, 28, -Math.PI / 2);
    m.extrude(profile, -1.06, 1.06, paper);
    m.box(0, 0.97, 0, 6.86, 0.2, 2.28, red, false);
    m.box(0, 1.14, 0, 6.27, 0.19, 2.11, steel);
    for (const end of sides) {
      m.box(end * 2.4, 0.64, 0, 0.1, 1.15, 2.3, navy);
      m.box(end * 2.4, 2.18, 0, 0.043, 2, 0.043, ink);
    }
    m.at(0, 0, 0);
    for (const d of sides) {
      const z = 28 + d * 2.4;
      m.bar(x + 1.32, h, z, x + 1.32, h + 2.4, z, 0.12, navy);
      m.bar(x + 1.32, h + 2.4, z, x, h + 3.18, z, 0.12, navy);
      m.cyl(x, h + 3.12, z, 0.12, 0.14, gold, 'z');
    }
  }
}

function bridge(m: Ironwork) {
  const h = BRIDGE.height, w = BRIDGE.halfWidth, z = (BRIDGE.fore + BRIDGE.aft) / 2;
  const { x, head, foot, width, count } = STAIRS, run = (foot - head) / count, rise = h / count;
  m.box(x, (h - 0.3) / 2, head, width, h - 0.3, 0.12, steel);
  m.box(x, 1.22, head - 0.07, 1.25, 1.82, 0.06, navy);
  for (let i = 0; i < 12; i++) m.box(x, 0.44 + 0.14 * i, head - 0.12, 1.15, 0.055, 0.085, blue);
  // The closed stringers guard the full flight. The rail has a real gap where the steps meet the bridge.
  for (let i = 0; i < count; i++) {
    const b = foot - (i + 0.5) * run, top = rise * (i + 1);
    m.box(x, top - rise / 2, b, width, rise, run, navy, false);
    m.box(x, top, b, width, 0.024, run - 0.025, blue);
    m.box(x, top - 0.011, b + run / 2, width, 0.04, 0.04, gold);
  }
  for (const s of sides) {
    const edge = x + s * width / 2;
    m.rail(edge, 0.1, foot, edge, h + 0.1, head, paper);
    m.bar(edge, -0.1, foot, edge, h - 0.1, head, 0.11, steel, 0.42);
    m.at(edge, 0, 0, -Math.PI / 2);
    m.extrude([[head, 0], [foot, 0], [head, h - 0.26]], -0.042, 0.042, steel);
    m.at(0, 0, 0);
    for (let i = 1; i < 6; i++) {
      const b = head + (foot - head) * i / 6;
      m.box(edge, (foot - b) * rise / run * 0.47, b, 0.16, (foot - b) * rise / run * 0.94, 0.1, navy);
    }
    m.rail(s * w, h, BRIDGE.fore, s * w, h, BRIDGE.aft, paper);
    m.ring(s * 5.37, h + 0.67, BRIDGE.fore - 0.08, 0);
  }
  m.box(0, h - 0.17, z, w * 2 + 0.38, 0.32, BRIDGE.aft - BRIDGE.fore + 0.06, navy, false);
  for (let i = 0; i < 24; i++) m.box(0, h - 0.035, BRIDGE.fore + (i + 0.5) * 6.4 / 24, w * 2, 0.07, 0.255, wood[i % 3]);
  m.rail(-w, h, BRIDGE.fore, w, h, BRIDGE.fore, paper);
  m.rail(-w, h, BRIDGE.aft, x - width / 2, h, BRIDGE.aft, paper);
  m.rail(x + width / 2, h, BRIDGE.aft, w, h, BRIDGE.aft, paper);
  // Open sash windows. The door in the after wall stays open.
  for (const s of sides) {
    const a = HOUSE.halfWidth, b = s > 0 ? HOUSE.aft : HOUSE.fore;
    m.box(s * a, h + 0.55, z, 0.16, 1.1, 3.2, cream);
    m.box(s * a, h + 1.09, z, 0.25, 0.08, 3.26, rust);
    for (let i = 0; i <= 4; i++) m.box(s * a, h + 1.76, HOUSE.fore + i * 0.8, 0.12, 1.35, 0.09, cream);
    for (const end of sides) {
      const from = s > 0 ? HOUSE.door / 2 : 0, span = a - from, mid = end * (a + from) / 2;
      m.box(mid, h + 0.55, b, span, 1.1, 0.16, cream);
      m.box(mid, h + 0.13, b, span, 0.25, 0.19, red);
      m.box(mid, h + 1.07, b, span, 0.11, 0.29, rust);
      for (let i = 0; i <= 2; i++) m.box(end * (a - i * span / 3), h + 1.73, b, 0.115, 1.3, 0.17, cream);
      if (s > 0) m.box(end * from, h + 1.22, b, 0.12, 2.44, 0.23, navy);
    }
  }
  m.box(0, h + 2.36, z, 6.25, 0.25, 3.45, cream, false);
  m.box(0, h + 2.58, z, 6.77, 0.24, 3.9, ink, false);
  m.box(0, h + 2.72, z, 6.84, 0.13, 3.95, red, false);
  m.box(0, h + 2.83, z, 6.58, 0.12, 3.72, navy);
  m.cyl(0, h + 4.85, z, 0.104, 4.1, navy, 'y', 10, 0.045);
  m.cyl(0, h + 6.93, z, 0.116, 0.17, gold);
  m.box(0, h + 5.03, z, 4.22, 0.072, 0.072, steel, false);
  for (const s of sides) {
    m.bar(s * 2, h + 5, z, 0, h + 6.6, z, 0.027, navy);
    m.cyl(s * 3, h + 2.99, z, 0.14, 0.3, s > 0 ? colour(0x19c5a4) : orange);
    m.cyl(s * 3, h + 3.19, z, 0.18, 0.12, ink);
  }
  // Brass whistle and speaking tube. A wood wheel with eight handles faces the door.
  for (const s of sides) {
    m.cyl(1.5, h + 3.3, z + s * 0.18, 0.11, s === 1 ? 1.05 : 0.82, gold);
    m.cyl(1.5, h + 3.42, z + s * 0.18, 0.14, 0.05, navy);
  }
  const helm = HOUSE.fore + 0.88;
  m.box(0, h + 0.49, helm - 0.36, 1.4, 0.98, 0.6, steel);
  m.box(0, h + 0.99, helm - 0.36, 1.44, 0.11, 0.64, rust);
  for (const s of sides) {
    m.cyl(s * 0.53, h + 1.1, helm - 0.39, 0.135, 0.17, gold, 'y', 12);
    m.cyl(s * 0.53, h + 1.2, helm - 0.39, 0.095, 0.05, ink);
  }
  for (let i = 0; i < 24; i++) {
    m.at(0, h + 0.95, helm, 0, 0, i * tau / 24);
    m.box(0, 0.384, 0, 0.114, 0.067, 0.095, rust, false);
    if (i % 3 === 0) {
      m.box(0, 0.26, 0, 0.043, 0.52, 0.057, gold, false);
      m.cyl(0, 0.503, 0, 0.036, 0.135, wood[0], 'y', 8);
    }
  }
  m.at(0, 0, 0);
  m.cyl(0, h + 0.95, helm, 0.126, 0.33, gold, 'z', 16);
  m.cyl(0, h + 0.95, helm + 0.17, 0.075, 0.036, ink, 'z', 16);
}

function pilothouse(m: Ironwork) {
  const h = BRIDGE.height;
  // Narrow, dark reveals keep the sashes legible from the wheel. Varnished wainscot inside.
  for (const d of sides) {
    const side = d * HOUSE.halfWidth;
    m.box(side, h + 0.14, -18, 0.22, 0.28, 3.23, red);
    m.box(side, h + 2.18, -18, 0.22, 0.12, 3.25, navy, false);
    m.box(side - d * 0.1, h + 0.53, -18, 0.045, 0.91, 3.04, wood[0]);
    for (let i = 1; i < 12; i++) m.box(side - d * 0.13, h + 0.53, HOUSE.fore + 0.265 * i, 0.04, 0.92, 0.021, rust);
    const b = d > 0 ? HOUSE.aft : HOUSE.fore;
    m.box(0, h + 2.18, b, 6.2, 0.12, 0.2, navy, false);
    m.box(0, h + 2.21, b - d * 0.14, 6, 0.1, 0.16, wood[0], false);
    for (const end of sides) {
      m.box(end * 2.97, h + 1.66, b, 0.23, 1.17, 0.23, navy, false);
      m.box(end * 1.03, h + 1.66, b, 0.085, 1.17, 0.19, navy, false);
    }
    m.box(d * 1.62, h + 0.56, HOUSE.fore + 0.12, 2.55, 0.94, 0.07, wood[1]);
    m.box(d * 1.62, h + 0.52, HOUSE.fore + 0.165, 2.47, 0.79, 0.04, rust);
  }
  for (const b of [-18.9, -18, -17.1]) m.box(0, h + 2.23, b, 6, 0.15, 0.1, wood[0], false);
  // Brass-rimmed dials and a compass card on the wheel stand.
  for (const s of sides) {
    const x = s * 0.53, z = HOUSE.fore + 0.49;
    m.cyl(x, h + 1.228, z, 0.086, 0.018, paper, 'y', 16);
    m.at(x, h + 1.24, z, s * 0.63);
    m.box(0, 0, 0, 0.014, 0.008, 0.146, red);
    m.at(0, 0, 0);
    m.cyl(x, h + 0.76, z + 0.343, 0.113, 0.075, gold, 'z', 16);
    m.cyl(x, h + 0.76, z + 0.385, 0.09, 0.016, navy, 'z', 16);
    m.bar(x, h + 0.76, z + 0.405, x + s * 0.056, h + 0.8, z + 0.405, 0.012, paper);
  }
  // A bell under the starboard eave, seen on the way round the bridge.
  m.bar(2.27, h + 2.34, HOUSE.aft + 0.1, 2.27, h + 2.34, HOUSE.aft + 0.42, 0.065, ink);
  m.cyl(2.27, h + 2.15, HOUSE.aft + 0.38, 0.185, 0.29, gold, 'y', 12, 0.074);
  m.cyl(2.27, h + 1.997, HOUSE.aft + 0.38, 0.203, 0.039, rust, 'y', 12);
  m.cyl(2.27, h + 1.87, HOUSE.aft + 0.38, 0.019, 0.25, cream);
  m.cyl(2.27, h + 1.736, HOUSE.aft + 0.38, 0.035, 0.049, gold);
}

export function ferrySteel() {
  const m = new Ironwork();
  hull(m); machinery(m); trestles(m); bridge(m); pilothouse(m);
  return paintedMesh(m, 'Scotia II • rail deck, engine casings and bridge');
}

export function ferrySigns() {
  const m = new Mesher(), atlas = new SignAtlas(1024, 512);
  function sign(title: string, background = '#112d42', text = '#ffebba') {
    return atlas.add(496, 112, (g, w, h) => {
      g.fillStyle = background; g.fillRect(0, 0, w, h);
      g.lineWidth = 4; g.strokeStyle = text; g.strokeRect(7, 7, w - 14, h - 14);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 73px "Arial Black", sans-serif';
      g.fillStyle = text; g.fillText(title, w / 2, h * 0.53, w - 49);
    }).cell;
  }
  const name = sign('SCOTIA  II'), stair = sign('BRIDGE  →', '#bd3527');
  const down = sign('↓   RAIL DECK', '#bd3527'), home = sign('CANSO   N.S.', '#ffebba', '#10283e');
  for (const s of sides) {
    m.at(s * 8.01, 1.01, FUNNEL.z, s * Math.PI / 2).plate(3.29, 0.75, name);
    m.at(0, BRIDGE.height - 0.54, s > 0 ? BRIDGE.aft - 0.35 : BRIDGE.fore + 0.35, s > 0 ? 0 : Math.PI).plate(3.35, 0.69, name);
    m.at(0, -0.74, s * DECK.halfLength, s > 0 ? 0 : Math.PI).plate(4.1, 0.84, s > 0 ? home : name);
  }
  m.at(-5.59, 1.04, FUNNEL.z, Math.PI / 2).plate(2.97, 0.66, stair);
  m.at(-6.82, 1.06, FUNNEL.z + 1.83).plate(2, 0.46, sign('BRIDGE   ↗', '#bd3527'));
  m.at(-3.61, BRIDGE.height + 0.65, BRIDGE.aft - 0.06, Math.PI).plate(2.1, 0.48, down);
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshBasicMaterial({ map: atlas.texture }));
  mesh.name = 'Scotia II • enamel boards';
  return mesh;
}

/** A second pass of ink on the planks. The graphic shadows stay attached to
 * the ship even on phones where neither shadow maps nor the finish pass run. */
export function ferryShadows() {
  const m = new Mesher();
  function patch(x: number, z: number, w: number, l: number, skew: number, y = 0.009) {
    m.quad([[x, y, z], [x - w, y, z + skew], [x - w, y, z + l + skew], [x, y, z + l]], navy);
  }
  for (const s of sides) {
    for (const z of GANTRIES) patch(7 * s + 0.62, z - 0.55, s > 0 ? 2 : 1.34, 1.1, 0.46);
    for (const z of CAPSTANS) patch(5.95 * s + 0.6, z - 0.63, 1.98, 1.26, 0.43);
    patch(s * FUNNEL.x + 1.04, FUNNEL.z - 1.78, s > 0 ? 3.9 : 2, 3.56, 0.76);
    for (const v of VENTS) patch(s * 7.05 + 0.42, v - 0.47, s > 0 ? 2 : 1.12, 0.94, 0.39);
    for (const z of [-20.65, 25]) patch(7 * s + 0.5, z + 0.55, 1.04, 4.2, 0.16);
  }
  patch(6.6, -20.35, 14, 5.76, 2.25);
  patch(6.5, 25.2, 13.9, 6.43, 2.15);
  patch(-4.9, STAIRS.head, 2.67, STAIRS.foot - STAIRS.head, 0.35);
  patch(3, HOUSE.fore, 7.48, 3.35, 0.59, BRIDGE.height + 0.009);
  for (let z = -39; z < 41; z += 82 / 36) patch(7.8, z, 1.42, 0.081, 0.64);
  patch(6.43, -39, 0.081, 79, 0);
  const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshBasicMaterial({ color: 0x142c42, transparent: true, opacity: 0.26, depthWrite: false }));
  mesh.name = 'Scotia II • deck shadows';
  return mesh;
}
