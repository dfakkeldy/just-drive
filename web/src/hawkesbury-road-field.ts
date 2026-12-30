import type { Site, SiteSurface } from './terrain';

type Point = [number, number];
/** Each section gives the two pavement edges in metres right of the mapped line. */
export type Section = [station: number, left: number, right: number];
export type Profile = {
  edges: Section[];
  curbs: readonly [number, number][];
  wear: readonly [number, number][];
  highway?: boolean;
  trackBed?: boolean;
  plain?: boolean;
  plainFrom?: number;
  /** Kind of the original segment. Tracks, gravel and asphalt
   * have different widths in the installed distance field. */
  refit?: 2 | 3 | 4;
};
type Segment = {
  x: number; z: number; dx: number; dz: number; len: number;
  along: number; profile: Profile; direction: number;
};

export function edgesAt(profile: Profile, m: number): [number, number] {
  const { edges } = profile;
  let i = 1;
  while (i < edges.length - 1 && edges[i][0] < m) i++;
  const [start, l, r] = edges[i - 1], [end, left, right] = edges[i];
  const t = Math.max(0, Math.min(1, (m - start) / (end - start)));
  return [l + t * (left - l), r + t * (right - r)];
}

const cell = (i: number, j: number) => i * 65536 + j;

/** A single spatial index for the whole town. Only nearby segments are tested at each land sample.
 * Keep the original elevations, intersection links and road IDs. */
export class StreetField implements Site {
  drawCurbs = false;
  walkClear?: (east:number,north:number)=>boolean;
  infield?: Point;
  reevesJunction?: Point;
  turningRing?: {
    box: readonly [number,number,number,number];
    surface(x:number,z:number,curb:boolean,level:number|undefined,through:SiteSurface|null):SiteSurface|null;
  };
  readonly roadField = false;
  readonly roadPaint = true;
  readonly maxTexel = 2;
  readonly box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  private cells = new Map<number, Segment[]>();
  constructor(private village: readonly [number, number]) {}

  add(pts: Point[], distances: number[], profile: Profile, direction: number) {
    const extent = Math.max(...profile.edges.flatMap(([, l, r]) => [-l, r])) + 5;
    for (let k = 1; k < pts.length; k++) {
      const x = pts[k - 1][0] - this.village[0], z = this.village[1] - pts[k - 1][1];
      const u = pts[k][0] - this.village[0], v = this.village[1] - pts[k][1];
      const len = distances[k] - distances[k - 1];
      if (distances[k] < profile.edges[0][0] || distances[k - 1] > profile.edges.at(-1)![0]) continue;
      const seg = { x, z, dx: (u - x) / len, dz: (v - z) / len, len, profile, along: distances[k - 1], direction };
      const l = Math.min(x, u) - extent, r = Math.max(x, u) + extent;
      const top = Math.min(z, v) - extent, bottom = Math.max(z, v) + extent;
      this.box[0] = Math.min(this.box[0], l); this.box[2] = Math.max(this.box[2], r);
      this.box[1] = Math.min(this.box[1], top); this.box[3] = Math.max(this.box[3], bottom);
      for (let i = Math.floor(l / 16); i <= Math.floor(r / 16); i++) {
        for (let j = Math.floor(top / 16); j <= Math.floor(bottom / 16); j++) {
          const key = cell(i, j);
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key)!.push(seg);
        }
      }
    }
  }

  height(_x: number, _z: number, y: number) { return y; }

  /** Keep both old and new roots out of the measured asphalt. The grass
   * verge beyond the edge and unrelated roads keep their own trees. */
  excludesTree(e: number, n: number) {
    if(this.walkClear?.(e,n))return true;
    const surface = this.surface(e - this.village[0], this.village[1] - n);
    return !!surface && surface.dist <= surface.half + .15;
  }

  affectsTile(x: number, z: number, size: number) {
    const box=this.turningRing?.box;
    if(box && x+size>=box[0] && z+size>=box[1] && x<=box[2] && z<=box[3])return true;
    for (let i = Math.floor(x / 16); i <= Math.floor((x + size) / 16); i++) {
      for (let j = Math.floor(z / 16); j <= Math.floor((z + size) / 16); j++) {
        if (this.cells.has(cell(i, j))) return true;
      }
    }
    return false;
  }

  /** Only the streets in this survey use the curbed drawing class. Keep the
   * distance field, pavement texture and weather shared with the rest of town. */
  applyGround(material: { fragmentShader: string }) {
    const kind = 'float rkind = mod(rflags, 16.0);';
    const shoulder = '    albedo = mix(albedo, gravel, shoulder * 0.85';
    const source = material.fragmentShader;
    if (!source.includes(kind) || !source.includes(shoulder)) return;
    // Sealed cracks here are thin, broken lines in grey pavement. The
    // intersection widths and tyre contact still use the unmodified field.
    material.fragmentShader = source
      .replace('0.008, 0.026, min(edge.x, edge.y)', '0.003, 0.013, min(edge.x, edge.y)')
      .replace('0.32, 0.62, vnoise(p * 0.25)', '0.38, 0.67, vnoise(p * 0.41)')
      .replace('asphalt * 0.43, crack', 'asphalt * 0.66, crack')
      .replace(kind, kind + '\n  bool curb = rkind == 14.0 || rkind == 15.0;\n  if (curb) rkind = 16.0 - rkind;')
      .replace(shoulder, '    if (curb) shoulder = 0.0;\n' +
        // The older residential streets meet a narrow strip of dark
        // aggregate. Keep the highway shoulder and gravel lanes intact.
        '    if (rkind == 2.0 && rflags >= 128.0) {\n' +
        '      shoulder *= 1.0 - smoothstep(rhalf + 0.16, rhalf + 0.76 + aa, rdist);\n' +
        '      gravel *= vec3(0.40, 0.45, 0.49);\n    }\n' + shoulder);
    if(this.reevesJunction){
      // The main lanes and the paved infill between the ramps share
      // the same grey aggregate. Fade back to the usual surface up
      // Reeves and along both arms of the highway, before road paint.
      const [e,n]=this.reevesJunction;
      const x=(e-this.village[0]).toFixed(2),z=(this.village[1]-n).toFixed(2);
      const finish=`vec3 atLights(vec2 p, vec3 road, float speck) {
  vec2 a = p - vec2(${x}, ${z});
  if (dot(a,a)>26000.0) return road;
  // Along Highway 4 at 42 degrees, then across towards the water.
  float u = abs(dot(a, vec2(0.66913, -0.743145)));
  float v = dot(a, vec2(0.743145, 0.66913));
  float across = (1.0-smoothstep(16.0, 23.0, abs(v))) * (1.0-smoothstep(65.0, 152.0, u));
  float up = (1.0-smoothstep(16.0, 23.0, u)) * (1.0-smoothstep(74.0, 156.0, -v)) * (1.0-smoothstep(12.0, 18.0, v));
  vec3 aggregate = vec3(0.151, 0.157, 0.150) * (0.84 + 0.32 * speck);
  return mix(road, aggregate, 0.92 * max(across, up));
}`;
      const lot='vec3 pavedLotAsphalt(vec2 p) {';
      const exit='return road*1.045;';
      const surface='    vec3 surface = asphalt;';
      const paved=source.includes(lot);
      const at=paved?lot:'void main() {';
      let code=material.fragmentShader;
      if(code.includes(at) && code.includes(surface) && (!paved || code.includes(exit))){
        if(paved)code=code.replace(exit,'return atLights(p, road*1.045, speck);');
        material.fragmentShader=code.replace(at,finish+'\n'+at)
          .replace(surface,'    if (rkind <= 2.0) asphalt = atLights(p, asphalt, speck);\n'+surface);
      }
    }
    if (this.infield) {
      // Compact grey-brown fines on the playing surface. Keep the loose
      // sand in other parts of the map and the underlying tyre contact.
      const [x,z] = this.infield, slab = 'vec3 slab =';
      const dirt = 'if (distance(vWorld.xz, vec2(' + x.toFixed(2) + ', ' + z.toFixed(2)
        + ')) < 33.0) sand *= vec3(0.41, 0.45, 0.51);';
      material.fragmentShader = material.fragmentShader.replace(slab, dirt + '\n      ' + slab);
    }
  }

  surface(x: number, z: number, _height?: number, level?: number): SiteSurface | null {
    const base=this.streetSurface(x,z,level),turn=this.turningRing;
    if(!turn || x<turn.box[0] || z<turn.box[1] || x>turn.box[2] || z>turn.box[3])return base;
    return turn.surface(x,z,this.drawCurbs,level,base);
  }

  private streetSurface(x:number, z:number, level?:number):SiteSurface|null {
    const near = this.cells.get(cell(Math.floor(x / 16), Math.floor(z / 16)));
    if (!near) return null;
    let best = Infinity, found: Segment | undefined, m = 0, offset = 0;
    for (const seg of near) {
      const a = x - seg.x, b = z - seg.z;
      const t = a * seg.dx + b * seg.dz;
      const clamped = Math.max(0, Math.min(t, seg.len));
      const d2 = (a - clamped * seg.dx) ** 2 + (b - clamped * seg.dz) ** 2;
      if (d2 >= best) continue;
      const station = seg.along + clamped, profile = seg.profile;
      // Reject extensions beyond a measured end, including at side streets.
      if (seg.along + t < profile.edges[0][0] || seg.along + t > profile.edges.at(-1)![0]) continue;
      best = d2; found = seg; m = station;
      offset = b * seg.dx - a * seg.dz;
    }
    if (!found) return null;
    const [l, r] = edgesAt(found.profile, m);
    const signedDist = found.direction * (offset - (l + r) / 2), dist = Math.abs(signedDist), half = (r - l) / 2;
    // The shader draws a 1.9 m gravel shoulder. Provide all four
    // neighbouring samples out to its far edge, even on a diagonal.
    // Leave wheel, tree and junction queries at the measured distances.
    const border = level === undefined || found.profile.trackBed || found.profile.highway
      ? 1.5 : level === 8 ? 3.4 : 4.8;
    // A relocated road can leave the old 1.9 m gravel shoulder across
    // a grass island. Reach the old edge plus its shoulder and one
    // texel diagonal. Clearance queries still stop at the new edge.
    const outside = dist > half + border || best > (Math.max(-l, r) + border) ** 2;
    const refit = found.profile.refit && level !== undefined && best < (level === 8 ? 6.35 : 7.75) ** 2;
    if (outside && !refit) return null;
    // The road texture below the rail overpass can still carry the
    // original road. Keep its driving and display bytes on the railway.
    if (found.profile.trackBed) return { kind:3, half, dist, signedDist, replaceRoad:true };
    const curb = this.drawCurbs && found.profile.curbs.some(([a, b]) => a <= m && m <= b);
    const wornAsphalt = found.profile.wear.some(([a, b]) => a <= m && m <= b);
    return { kind: found.profile.highway ? 1 : 2, half, dist, signedDist, replaceRoad: true,
      matchBakedOnly: outside, bakedStreetKind: found.profile.refit,
      bakedStreetDistance: refit ? Math.sign(found.direction * offset) * Math.sqrt(best) : undefined,
      plainPaint: found.profile.plain || m >= (found.profile.plainFrom ?? Infinity), curb, wornAsphalt };
  }
}
