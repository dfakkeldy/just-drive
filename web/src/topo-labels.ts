// The Topographic look's numbers: heights along the contour lines, and a spot height on each summit. Both come from the
// land that is loaded (the survey's bare earth), in metres above the sea. Only that look loads this file.
//
// The ground around the camera is a grid of cells, fixed to the world. Each cell looks for one place for a number. A few
// cells are looked at again on every frame, because finer land arrives as you drive.

import * as THREE from 'three';
import { STYLES } from './art-styles';

/** What the numbers ask of a land, in the world's own metres. With `keep` false a read must not hold a tile in memory: the
 * numbers look at land all around, every few seconds. */
export interface Land {
  bareHeightAt(x: number, z: number): number | null;
  surfaceAt(x: number, z: number, referenceY?: number, keep?: boolean): { water?: boolean; roadDist: number; halfWidth: number } | null;
}
/** Where the sea is drawn, and the height that the map prints there. */
export interface Sea { y: number; metres: number }
/** One ring of cells around the camera: how far it reaches, the cell's size, the height of a figure (all in metres), and
 * which contour lines get numbers. A farther ring has larger figures, so that a number can be read from anywhere. */
interface Ring { name: string; from: number; to: number; cell: number; size: number; every: number }
const RINGS: readonly Ring[] = [
  { name: 'near', from: 0, to: 330, cell: 110, size: 3.4, every: 25 },
  { name: 'middle', from: 330, to: 1300, cell: 320, size: 17, every: 25 },
  { name: 'far', from: 1300, to: 4800, cell: 950, size: 46, every: 50 },
];
const PEAKS = { to: 5200, cell: 650 };

/** A place on a contour line: its middle, the direction up the hill, and the height in metres. */
export interface ContourPlace { x: number; z: number; upX: number; upZ: number; metres: number }

/** From (x, z), walk straight up or down the slope to the nearest line. Null on level, rough or unloaded ground, or if the
 * line is more than `reach` away. */
export function contourNear(metresAt: (x: number, z: number) => number | null, x: number, z: number, every: number, reach: number, step: number): ContourPlace | null {
  const slope = (px: number, pz: number): [number, number, number] | null => {
    const e = metresAt(px, pz), a = metresAt(px + step, pz), b = metresAt(px - step, pz), c = metresAt(px, pz + step), d = metresAt(px, pz - step);
    return e === null || a === null || b === null || c === null || d === null ? null : [e, (a - b) / (2 * step), (c - d) / (2 * step)];
  };
  let px = x, pz = z, line = 0;
  for (let n = 0; n < 8; n++) {
    const s = slope(px, pz);
    if (!s) return null;
    const [e, gx, gz] = s, g = Math.hypot(gx, gz);
    if (g < 0.035 || g > 1.1) return null;
    if (!n) { line = Math.round(e / every) * every; if (line < every) return null; }
    if (Math.abs(line - e) < 0.15) {
      return { x: px, z: pz, upX: gx / g, upZ: gz / g, metres: line };
    }
    const go = Math.max(-reach / 2, Math.min(reach / 2, (line - e) / g));
    px += gx / g * go; pz += gz / g * go;
    if (Math.hypot(px - x, pz - z) > reach) return null;
  }
  return null;
}

/** The highest point of a cell, when it is a real summit: higher than everything \`around\` metres from it by \`rise\`. */
export function summitIn(metresAt: (x: number, z: number) => number | null, x0: number, z0: number, cell: number, rise = 6): { x: number; z: number; metres: number } | null {
  const n = 9, at = cell / n;
  let best: { x: number; z: number; metres: number } | null = null;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * at, z = z0 + (j + 0.5) * at, metres = metresAt(x, z);
    if (metres !== null && (!best || metres > best.metres)) best = { x, z, metres };
  }
  if (!best || best.metres < 20) return null;
  for (let step = at / 2; step > 2; step /= 2) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const metres = metresAt(best.x + dx * step, best.z + dz * step);
    if (metres !== null && metres > best.metres) best = { x: best.x + dx * step, z: best.z + dz * step, metres };
  }
  for (let k = 0; k < 12; k++) {
    const metres = metresAt(best.x + Math.cos(k * Math.PI / 6) * cell * 0.45, best.z + Math.sin(k * Math.PI / 6) * cell * 0.45);
    if (metres === null || metres > best.metres - rise) return null;
  }
  return best;
}

/** Whether the eye at (x, y, z) sees the top of a hill, or other land stands before it. Heights are as drawn. */
export function inSight(heightAt: (x: number, z: number) => number | null, x: number, y: number, z: number, topX: number, topY: number, topZ: number): boolean {
  const far = Math.hypot(topX - x, topZ - z), n = Math.min(130, Math.max(8, Math.ceil(far / 40)));
  // Not the last part: there the line meets the top itself.
  for (let k = 1; k < n && far * (1 - k / n) > 40; k++) {
    const t = k / n, land = heightAt(x + (topX - x) * t, z + (topZ - z) * t);
    if (land !== null && land > y + (topY - y) * t) return false;
  }
  return true;
}

// Ten figures and a triangle, white on black: red is the figure and green is the halo around it.
const FIGURES = '0123456789▲', ACROSS = 0.58;   // a figure's width as a part of its height
function figures(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'), h = 96, w = Math.round(h * ACROSS);
  canvas.width = w * FIGURES.length; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, h);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.globalCompositeOperation = 'lighter';
  [...FIGURES].forEach((figure, i) => {
    c.save(); c.beginPath(); c.rect(i * w, 0, w, h); c.clip();
    c.font = `600 ${figure === '▲' ? 54 : 76}px "Helvetica Neue", Arial, sans-serif`;
    const x = (i + 0.5) * w, y = h * 0.53;
    c.strokeStyle = '#0f0'; c.lineWidth = 15; c.strokeText(figure, x, y, w * 0.9);
    c.fillStyle = '#f00'; c.fillText(figure, x, y, w * 0.9);
    c.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return map;
}

const VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 figure;   // for a summit: the corner of the figure in pixels, and 1
uniform vec2 view;       // the picture in pixels
varying vec2 vCell;
varying vec3 vWorld;
varying float vSign;
void main() {
  vWorld = position;
  vSign = figure.z;
  vCell = uv;
  // Far land is drawn with a wider mesh than the heights come from. Move the figure along the line of sight, toward the
  // camera: its place in the picture stays, and the land does not cover it.
  // A summit's sign comes farther: it is shown only when nothing stands before it.
  vec3 eye = cameraPosition - position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position + eye * min(0.03 + 0.22 * figure.z + 0.4 / max(length(eye), 0.1), 0.5), 1.0);
  // A summit's sign stands in the picture at one size, however far it is.
  gl_Position.xy += figure.xy * 2.0 / view * gl_Position.w * figure.z;
  #include <logdepthbuf_vertex>
}`;
/** art-style.ts puts artMood, art_level and artMisty before this text. Another game must do so too. */
const FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D figures;
uniform vec3 sunColor, skyColor, ink, inkNight, halo, haloNight;
uniform float fogDensity;
uniform vec2 reach;   // where the numbers on the lines fade out, and the summits
varying vec2 vCell;
varying vec3 vWorld;
varying float vSign;
void main() {
  #include <logdepthbuf_fragment>
  vec2 on = texture2D(figures, vCell).rg;
  vec4 mood = artMood(sunColor, skyColor);
  float dist = distance(vWorld, cameraPosition);
  float fade = 1.0 - smoothstep(0.75, 1.0, dist / (vSign > 0.5 ? reach.y : reach.x));
  float letter = smoothstep(0.35, 0.65, on.r), around = smoothstep(0.25, 0.75, on.g) * 0.72, alpha = max(letter, around) * fade;
  if (alpha < 0.02) discard;
  vec3 col = mix(mix(halo * art_level(mood), haloNight, mood.y), mix(ink * art_level(mood), inkNight, mood.y), letter);
  gl_FragColor = vec4(artMisty(col, dist, fogDensity, mood), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Entry { text: string; figures: number; /** A summit's place and height, and whether the camera can see it. */ top?: { x: number; z: number; metres: number; seen: boolean }; position: Float32Array; figure: Float32Array; uv: Float32Array }
const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

export class TopoLabels {
  readonly mesh: THREE.Mesh;
  /** Cells with a number, by ring and place. A cell with no place for one is null. */
  private readonly cells = new Map<string, Entry | null>();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly room: number;
  private wanted: { key: string; ring: Ring | null; i: number; j: number; far: number }[] = [];
  private at = 0;
  private centre = new THREE.Vector2(Infinity, Infinity);
  private readonly view = new THREE.Vector2();
  private changed = false;

  constructor(private readonly land: Land, private readonly sea: Sea, private readonly exag: number, uniforms: Record<string, THREE.IUniform>, private readonly low: boolean) {
    const paint = STYLES.topo.map!;
    this.room = low ? 500 : 1100;   // figures
    const { geometry, room } = this, set = (name: string, size: number) =>
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(room * 4 * size), size).setUsage(THREE.DynamicDrawUsage));
    set('position', 3); set('figure', 3); set('uv', 2);
    const index = new Uint16Array(room * 6);
    for (let k = 0; k < room; k++) index.set([0, 1, 2, 2, 1, 3].map(v => v + k * 4), k * 6);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.setDrawRange(0, 0);
    const { sunColor, skyColor, fogDensity } = uniforms, colour = (hex: number) => ({ value: new THREE.Color(hex) });
    const material = new THREE.ShaderMaterial({ name: 'topo labels', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      // The picture's alpha is the outline's strength: leave it as the land set it.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { sunColor, skyColor, fogDensity, figures: { value: figures() }, view: { value: this.view }, reach: { value: new THREE.Vector2(low ? 2200 : 4800, low ? 3500 : PEAKS.to) },
        ink: colour(paint.figure), inkNight: colour(paint.night.figure), halo: colour(paint.halo), haloNight: colour(paint.night.halo) } });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'topo labels';
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 3;
    this.mesh.onBeforeRender = renderer => { renderer.getDrawingBufferSize(this.view); };
  }

  private metresAt = (x: number, z: number): number | null => {
    const y = this.land.bareHeightAt(x, z);
    return y === null ? null : this.sea.metres + (y - this.sea.y) / this.exag;
  };
  private drawnAt = (metres: number): number => this.sea.y + (metres - this.sea.metres) * this.exag;

  /** Look at a few cells, for at most half a millisecond. All of them are seen about once in two seconds. */
  update(camera: THREE.Vector3): void {
    if (Math.hypot(camera.x - this.centre.x, camera.z - this.centre.y) > 60) this.list(camera);
    const { wanted } = this, until = performance.now() + 0.5;
    for (let n = 0; n < wanted.length && (n < 2 || performance.now() < until); n++) {
      const cell = wanted[this.at = (this.at + 1) % wanted.length], have = this.cells.get(cell.key), entry = cell.ring ? this.line(cell.ring, cell.i, cell.j) : this.peak(camera, cell.i, cell.j);
      if (have === undefined || have !== entry && !(have && entry && have.text === entry.text && have.top?.seen === entry.top?.seen && have.position.every((v, k) => Math.abs(v - entry.position[k]) < 0.05))) {
        this.cells.set(cell.key, entry); this.changed = true;
      }
    }
    if (this.changed) this.fill();
  }

  private list(camera: THREE.Vector3): void {
    this.centre.set(camera.x, camera.z);
    this.wanted = [];
    const ring = (name: string, cell: number, from: number, to: number, own: Ring | null) => {
      const reach = Math.ceil(to / cell), ci = Math.floor(camera.x / cell), cj = Math.floor(camera.z / cell);
      for (let j = cj - reach; j <= cj + reach; j++) for (let i = ci - reach; i <= ci + reach; i++) {
        const far = Math.hypot((i + 0.5) * cell - camera.x, (j + 0.5) * cell - camera.z);
        if (far >= from && far < to) this.wanted.push({ key: `${name}${i}_${j}`, ring: own, i, j, far });
      }
    };
    for (const own of RINGS) ring(own.name, own.cell, own.from, this.low ? Math.min(own.to, 2200) : own.to, own);
    ring('summit', PEAKS.cell, 0, this.low ? 3500 : PEAKS.to, null);
    this.wanted.sort((a, b) => a.far - b.far);
    const keep = new Set(this.wanted.map(cell => cell.key));
    for (const key of this.cells.keys()) if (!keep.has(key)) { this.cells.delete(key); this.changed = true; }
  }

  /** A cell tries a few spots: most slopes bend too much for a straight number. */
  private line(ring: Ring, i: number, j: number): Entry | null {
    for (let n = 0; n < 5; n++) {
      const entry = this.spot(ring, (i + 0.15 + 0.7 * hash(i + n * 17, j)) * ring.cell, (j + 0.15 + 0.7 * hash(j + n * 31, i + 7)) * ring.cell);
      if (entry) return entry;
    }
    return null;
  }

  private spot({ cell, size, every }: Ring, x0: number, z0: number): Entry | null {
    const place = contourNear(this.metresAt, x0, z0, every, cell * 0.3, size);
    if (!place) return null;
    const text = String(place.metres), wide = text.length * size * ACROSS;
    // Along the line, so that the figures read up the hill. The line must be nearly straight under them.
    const ax = -place.upZ, az = place.upX;
    for (const side of [-1, 1]) {
      const e = this.metresAt(place.x + ax * side * wide * 0.6, place.z + az * side * wide * 0.6);
      if (e === null || Math.abs(e - place.metres) > size * 0.45) return null;
    }
    // No water, and no road under any figure. The land knows a road only from about 12 m away.
    for (let at = -wide / 2, n = Math.max(1, Math.ceil(wide / 12)), k = 0; k <= n; k++) {
      const ground = this.land.surfaceAt(place.x + ax * (at + wide * k / n), place.z + az * (at + wide * k / n), undefined, false);
      if (!ground || ground.water || ground.roadDist < ground.halfWidth + Math.min(size, 11) * 0.6 + 2) return null;
    }
    return this.write(text, (u, v) => {
      const x = place.x + ax * u * size + place.upX * v * size, z = place.z + az * u * size + place.upZ * v * size;
      return [x, (this.land.bareHeightAt(x, z) ?? this.drawnAt(place.metres)) + size * 0.045, z];
    });
  }

  private peak(camera: THREE.Vector3, i: number, j: number): Entry | null {
    const top = summitIn(this.metresAt, i * PEAKS.cell, j * PEAKS.cell, PEAKS.cell);
    if (!top) return null;
    const y = this.drawnAt(top.metres) + 2;
    const seen = inSight((x, z) => this.land.bareHeightAt(x, z), camera.x, camera.y, camera.z, top.x, y, top.z);
    return { ...this.write('▲' + Math.round(top.metres), null, [top.x, y, top.z]), top: { ...top, seen } };
  }

  /** Two triangles for each figure. \`drape\` puts a corner on the land; a summit's sign stands at one point instead. */
  private write(text: string, drape: ((u: number, v: number) => [number, number, number]) | null, stand?: [number, number, number]): Entry {
    const letters = [...text], n = letters.length, entry: Entry = { text, figures: n, position: new Float32Array(n * 12), figure: new Float32Array(n * 12), uv: new Float32Array(n * 8) };
    const tall = this.low ? 15 : 20;   // pixels
    letters.forEach((letter, k) => {
      const cell = FIGURES.indexOf(letter);
      for (let c = 0; c < 4; c++) {
        const right = c & 1, up = c >> 1, u = (k + right - n / 2) * ACROSS, o = k * 4 + c;
        entry.position.set(drape ? drape(u, up - 0.5) : stand!, o * 3);
        entry.figure.set([(k + right - 0.5) * ACROSS * tall, (up + 0.05) * tall, drape ? 0 : 1], o * 3);
        entry.uv.set([(cell + right) / FIGURES.length, up], o * 2);
      }
    });
    return entry;
  }

  private fill(): void {
    this.changed = false;
    const { geometry } = this, names = ['position', 'figure', 'uv'] as const;
    let at = 0;
    const tops = [...this.cells.values()].flatMap(entry => entry?.top ?? []);
    for (const cell of this.wanted) {
      const entry = this.cells.get(cell.key), top = entry?.top;
      if (!entry || top && !top.seen || at + entry.figures > this.room) continue;
      // Two cells can find shoulders of one hill. Only the higher one is its summit.
      if (top && tops.some((other, k) => (other.metres > top.metres || other.metres === top.metres && k < tops.indexOf(top)) && Math.hypot(other.x - top.x, other.z - top.z) < PEAKS.cell)) continue;
      for (const name of names) { const to = geometry.getAttribute(name) as THREE.BufferAttribute; (to.array as Float32Array).set(entry[name], at * 4 * to.itemSize); }
      at += entry.figures;
    }
    for (const name of names) (geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    geometry.setDrawRange(0, at * 6);
  }
}
