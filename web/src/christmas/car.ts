/**
 * Christmas roof looks for the mail car (works on both the Blender GLB car and the code car):
 *  - 'beacon': turns the existing roof beacon red and green, alternating, day and night, plus a tiny night glow halo.
 *  - 'hat': replaces the beacon with a generic, low-poly Santa hat (1 merged draw call, 0 textures, strictly above roofline
 *    so the seat-view camera has zero clipping or obstruction).
 */
import * as THREE from 'three';
import type { Rig } from '../vehicle-spec';
import type { CarTopper } from './season';

/** Roof beacon anchor on both Blender and code mail cars (metres in car.body local space). */
export const BEACON_ANCHOR = Object.freeze({ x: -0.39, y: 1.71, z: 1.15 });

const BEACON_RED_DIFFUSE = 0xd91c28;
const BEACON_RED_EMISSIVE = 0xff1e2a;
const BEACON_GREEN_DIFFUSE = 0x169c46;
const BEACON_GREEN_EMISSIVE = 0x1ae85a;
const AMBER_DIFFUSE = 0xf5a315;
const AMBER_EMISSIVE = 0xff8b00;

/** Pure alternation state (exported for Node checks). */
export function christmasBeaconPhase(time: number, slow: boolean, night: boolean): {
  isRed: boolean;
  diffuseHex: number;
  emissiveHex: number;
  intensity: number;
} {
  // Steady festive alternation at all speeds; slightly brisker while creeping between boxes.
  const period = slow ? 0.55 : 0.72;
  const cycle = ((time % (period * 2)) + period * 2) % (period * 2);
  const isRed = cycle < period;
  const local = (cycle % period) / period;
  // Crisp hold with a gentle pulse so each colour reads strongly in stills and video.
  const pulse = local < 0.75 ? 1 : 0.45 + 0.55 * Math.cos(((local - 0.75) / 0.25) * Math.PI);
  const base = night ? 2.8 : 2.1;
  return {
    isRed,
    diffuseHex: isRed ? BEACON_RED_DIFFUSE : BEACON_GREEN_DIFFUSE,
    emissiveHex: isRed ? BEACON_RED_EMISSIVE : BEACON_GREEN_EMISSIVE,
    intensity: 0.55 + (base - 0.55) * pulse,
  };
}

/** Build a single merged vertex-coloured low-poly Santa hat (~180 tris, 1 draw call, 0 textures). */
export function buildSantaHatGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    r: number, g: number, b: number,
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    col.push(r, g, b, r, g, b, r, g, b);
  };

  // Helper: loft rings around a bent spine.
  const addLoft = (
    rings: { cx: number; cy: number; cz: number; rx: number; rz: number; tiltZ: number; tiltX: number; color: [number, number, number] }[],
    segs: number,
    closeBottom = false,
    closeTop = false,
  ) => {
    const ringPts = rings.map(ring => {
      const pts: [number, number, number][] = [];
      const cosX = Math.cos(ring.tiltX), sinX = Math.sin(ring.tiltX);
      const cosZ = Math.cos(ring.tiltZ), sinZ = Math.sin(ring.tiltZ);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const lx = Math.cos(a) * ring.rx;
        const lz = Math.sin(a) * ring.rz;
        // Tilt around X then Z so the flopped hat cross-section stays full.
        const y1 = -lz * sinX, z1 = lz * cosX;
        const x2 = lx * cosZ - y1 * sinZ, y2 = lx * sinZ + y1 * cosZ;
        pts.push([ring.cx + x2, ring.cy + y2, ring.cz + z1]);
      }
      return pts;
    });
    for (let j = 0; j < rings.length - 1; j++) {
      const a = ringPts[j], b = ringPts[j + 1];
      const [r, g, bl] = rings[j].color;
      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        const p0 = a[i], p1 = a[ni], p2 = b[ni], p3 = b[i];
        pushTri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], r, g, bl);
        pushTri(p0[0], p0[1], p0[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], r, g, bl);
      }
    }
    if (closeBottom && rings.length) {
      const a = ringPts[0], c = rings[0];
      const [r, g, bl] = c.color;
      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        pushTri(c.cx, c.cy, c.cz, a[i][0], a[i][1], a[i][2], a[ni][0], a[ni][1], a[ni][2], r, g, bl);
      }
    }
    if (closeTop && rings.length) {
      const a = ringPts[rings.length - 1], c = rings[rings.length - 1];
      const [r, g, bl] = c.color;
      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        pushTri(c.cx, c.cy, c.cz, a[ni][0], a[ni][1], a[ni][2], a[i][0], a[i][1], a[i][2], r, g, bl);
      }
    }
  };

  // Colours in linear RGB (MeshLambertMaterial vertex colours).
  const furBase: [number, number, number] = [0.84, 0.82, 0.77];
  const furBright: [number, number, number] = [0.95, 0.93, 0.88];
  const redDeep: [number, number, number] = [0.56, 0.03, 0.04];
  const redMain: [number, number, number] = [0.72, 0.045, 0.055];
  const redTip: [number, number, number] = [0.64, 0.035, 0.045];

  // 1. Puffy white fur brim cuff sitting flush at y = 0..0.12 (covers beacon base cleanly).
  addLoft([
    { cx: 0, cy: 0.0, cz: 0, rx: 0.27, rz: 0.27, tiltZ: 0, tiltX: 0, color: furBase },
    { cx: 0, cy: 0.04, cz: 0, rx: 0.315, rz: 0.315, tiltZ: 0, tiltX: 0, color: furBright },
    { cx: 0, cy: 0.09, cz: 0, rx: 0.31, rz: 0.31, tiltZ: 0, tiltX: 0, color: furBright },
    { cx: 0, cy: 0.125, cz: 0, rx: 0.265, rz: 0.265, tiltZ: 0, tiltX: 0, color: furBase },
  ], 12, true, false);

  // 2. Curved crimson cone rising from cuff and flopping jauntily back-left (-X, +Z).
  addLoft([
    { cx: 0.0, cy: 0.115, cz: 0.0, rx: 0.255, rz: 0.255, tiltZ: 0.0, tiltX: 0.0, color: redDeep },
    { cx: -0.02, cy: 0.26, cz: 0.02, rx: 0.215, rz: 0.215, tiltZ: 0.14, tiltX: 0.12, color: redMain },
    { cx: -0.07, cy: 0.42, cz: 0.07, rx: 0.155, rz: 0.155, tiltZ: 0.42, tiltX: 0.34, color: redMain },
    { cx: -0.15, cy: 0.51, cz: 0.14, rx: 0.095, rz: 0.095, tiltZ: 0.95, tiltX: 0.72, color: redTip },
    { cx: -0.24, cy: 0.46, cz: 0.22, rx: 0.048, rz: 0.048, tiltZ: 1.55, tiltX: 1.15, color: redTip },
    { cx: -0.29, cy: 0.36, cz: 0.27, rx: 0.018, rz: 0.018, tiltZ: 1.85, tiltX: 1.35, color: redTip },
  ], 10, false, true);

  // 3. White pom-pom at the flopped tip (low-poly faceted sphere).
  const px = -0.30, py = 0.33, pz = 0.29, pr = 0.088;
  const pom = new THREE.IcosahedronGeometry(pr, 0);
  const nonIdx = pom.index ? pom.toNonIndexed() : pom;
  const pp = nonIdx.getAttribute('position');
  for (let i = 0; i < pp.count; i += 3) {
    pushTri(
      pp.getX(i) + px, pp.getY(i) + py, pp.getZ(i) + pz,
      pp.getX(i + 1) + px, pp.getY(i + 1) + py, pp.getZ(i + 1) + pz,
      pp.getX(i + 2) + px, pp.getY(i + 2) + py, pp.getZ(i + 2) + pz,
      furBright[0], furBright[1], furBright[2],
    );
  }
  pom.dispose();
  if (nonIdx !== pom) nonIdx.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

const HALO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uSize;
uniform float uViewport;
uniform float uPixel;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * projectionMatrix[1][1] * 0.5 * uViewport / max(-mv.z, 1.0), 6.0 * uPixel, 84.0 * uPixel);
  #include <logdepthbuf_vertex>
}`;

const HALO_FRAG = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float a = (exp(-r * 4.5) + 1.2 * exp(-r * 22.0)) * uAlpha;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

export class ChristmasCarTopper {
  private rig: Rig | null = null;
  private beaconMat: THREE.MeshStandardMaterial | null = null;
  private hatMesh: THREE.Mesh | null = null;
  private hatGeo: THREE.BufferGeometry | null = null;
  private hatMat: THREE.MeshLambertMaterial | null = null;
  private halo: THREE.Points | null = null;
  private haloGeo: THREE.BufferGeometry | null = null;
  private haloMat: THREE.ShaderMaterial | null = null;
  private topper: CarTopper;
  private mailTrim: boolean;
  private night: boolean;
  private time = 0;

  constructor(topper: CarTopper, mailTrim: boolean, night: boolean) {
    this.topper = topper;
    this.mailTrim = mailTrim;
    this.night = night;
  }

  get mode(): CarTopper { return this.topper; }
  get hatTriangles(): number { return this.hatGeo ? this.hatGeo.getAttribute('position').count / 3 : 0; }
  get hatWorldBounds(): THREE.Box3 | null {
    if (!this.hatMesh || !this.hatMesh.visible) return null;
    this.hatMesh.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(this.hatMesh);
  }

  attach(rig: Rig, mailTrim = this.mailTrim): void {
    this.detach();
    this.rig = rig;
    this.mailTrim = mailTrim;
    const parent = rig.body ?? rig.root;
    const beacon = rig.beacon;
    this.beaconMat = beacon?.material instanceof THREE.MeshStandardMaterial ? beacon.material : null;

    if (!this.hatGeo) this.hatGeo = buildSantaHatGeometry();
    if (!this.hatMat) {
      this.hatMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        emissive: this.night ? new THREE.Color(0x3a2622) : new THREE.Color(0x000000),
        emissiveIntensity: this.night ? 0.45 : 0,
      });
      this.hatMat.name = 'Christmas Santa hat';
    }
    const hat = new THREE.Mesh(this.hatGeo, this.hatMat);
    hat.name = 'Christmas Santa hat';
    hat.castShadow = true;
    hat.position.set(BEACON_ANCHOR.x, BEACON_ANCHOR.y, BEACON_ANCHOR.z);
    parent.add(hat);
    this.hatMesh = hat;

    // Tiny additive halo sprite over the beacon when night is active (0 draw calls when hidden/day/hat).
    if (this.night && beacon) {
      this.haloGeo = new THREE.BufferGeometry();
      this.haloGeo.setAttribute('position', new THREE.Float32BufferAttribute([BEACON_ANCHOR.x, BEACON_ANCHOR.y + 0.16, BEACON_ANCHOR.z], 3));
      this.haloMat = new THREE.ShaderMaterial({
        name: 'Christmas beacon halo',
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        uniforms: {
          uSize: { value: 0.95 },
          uViewport: { value: 900 },
          uPixel: { value: 1 },
          uColor: { value: new THREE.Color(BEACON_RED_EMISSIVE) },
          uAlpha: { value: 0.7 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.halo = new THREE.Points(this.haloGeo, this.haloMat);
      this.halo.name = 'Christmas beacon halo';
      this.halo.frustumCulled = false;
      parent.add(this.halo);
    }

    this.applyVisibility();
  }

  setTopper(next: CarTopper): void {
    this.topper = next;
    this.applyVisibility();
  }

  private applyVisibility(): void {
    const hasBeacon = !!this.rig?.beacon;
    const wantHat = this.topper === 'hat';
    if (this.hatMesh) this.hatMesh.visible = wantHat;
    if (this.rig?.beacon) this.rig.beacon.visible = this.mailTrim && !wantHat;
    if (this.halo) this.halo.visible = this.night && this.mailTrim && !wantHat && hasBeacon;
    if (!wantHat && this.beaconMat && this.mailTrim) {
      this.applyBeacon(this.time, true);
    }
  }

  private applyBeacon(t: number, slow: boolean): void {
    if (!this.beaconMat) return;
    const phase = christmasBeaconPhase(t, slow, this.night);
    this.beaconMat.color.setHex(phase.diffuseHex);
    this.beaconMat.emissive.setHex(phase.emissiveHex);
    this.beaconMat.emissiveIntensity = phase.intensity;
    if (this.haloMat) {
      (this.haloMat.uniforms.uColor.value as THREE.Color).setHex(phase.emissiveHex);
      this.haloMat.uniforms.uAlpha.value = 0.32 + 0.48 * Math.min(1, phase.intensity / 2.6);
    }
  }

  update(dt: number, speed: number, viewportHeight?: number, pixelRatio?: number): void {
    this.time += Math.max(0, dt);
    if (this.haloMat) {
      if (viewportHeight && viewportHeight > 0) this.haloMat.uniforms.uViewport.value = viewportHeight;
      if (pixelRatio && pixelRatio > 0) this.haloMat.uniforms.uPixel.value = pixelRatio;
    }
    if (this.topper === 'beacon' && this.mailTrim && this.beaconMat) {
      this.applyBeacon(this.time, Math.abs(speed) < 8);
    }
  }

  detach(): void {
    if (this.hatMesh) { this.hatMesh.removeFromParent(); this.hatMesh = null; }
    if (this.halo) { this.halo.removeFromParent(); this.halo = null; }
    if (this.haloGeo) { this.haloGeo.dispose(); this.haloGeo = null; }
    if (this.haloMat) { this.haloMat.dispose(); this.haloMat = null; }
    if (this.beaconMat) {
      this.beaconMat.color.setHex(AMBER_DIFFUSE);
      this.beaconMat.emissive.setHex(AMBER_EMISSIVE);
      this.beaconMat.emissiveIntensity = 0.8;
    }
    if (this.rig?.beacon) this.rig.beacon.visible = this.mailTrim;
    this.rig = null;
    this.beaconMat = null;
  }

  dispose(): void {
    this.detach();
    if (this.hatGeo) { this.hatGeo.dispose(); this.hatGeo = null; }
    if (this.hatMat) { this.hatMat.dispose(); this.hatMat = null; }
  }
}
