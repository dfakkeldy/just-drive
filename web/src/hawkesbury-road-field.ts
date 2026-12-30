import { artTags } from './art-tags';
import type { Site, SiteSurface } from './terrain';

type Point = [number, number];
/** Each section gives the two pavement edges in metres right of the mapped line. */
export type Section = [station: number, left: number, right: number];
export type Profile = {
  edges: Section[];
  curbs: readonly [number, number][];
  wear: readonly [number, number][];
  highway?: boolean;
  asphaltTone?: number;
  /** Older lane beside the dark strip of new pavement. */
  leftOverlay?: readonly [from:number,to:number,tone:number];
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

// Relative diffuse brightness of the asphalt under the same midday
// light. The smooth harbour streets are darker than the coarse grey
// surface on Reeves and the light aggregate on the hill.
export function pavementTone(name:string,east:number):number|undefined {
  switch(name) {
    case 'Reeves Street': return .141;
    case 'Highway 104': return .13;
    case 'Highway 104 EB Exit 43 On Ramp': return .096;
    // The older western part of Sydney Road has a lighter surface.
    case 'Sydney Road': return east<628400 ? .116 : .05;
    case 'Highway 4': return east>628000 ? .144 : undefined;
    case 'Industrial Park Road': return .157;
    case 'J D Maclean Cres': return .128;
    case 'Embree Island Road': return .156;
    case 'Hillcrest Drive':
    case 'Hilltop Drive':
    case 'MacKenzie Crt':
    case 'Davis Drive':
    case 'Grant Street':
    case 'Charles MacLean Road': return .168;
    case 'Crandall Drive':
    case 'Grants Crt':
    case 'Nova Crt':
    case 'MacSween Street':
    case 'Pitt Street':
    case 'Granville Street':
    case 'Church Street':
    case 'Macdonald Street':
    case 'MacIntosh Ave':
    case 'Harold Street':
    case 'Bourinot Drive': return .105;
    case 'Tupper Crt':
    case 'MacQuarrie Drive Extension':
    case 'Straitview Street':
    case 'Prince Street':
    case 'Queen Street':
    case 'Napean Street':
    case 'Kennedy Street':
    case 'Bernard Street':
    case 'Philpott Street':
    case 'MacInnis Road':
    case 'Embree Street': return .09;
    case 'Paint Street':
    case 'Hiram Street':
    case 'Tamarac Drive':
    case 'Oak Cres': return .084;
    case 'Hemlock Drive':
    case 'Reynolds Street':
    case 'Summit Drive':
    case 'MacQuarrie Drive':
    case 'Spruce Street':
    case 'Pinecrest Drive':
    case 'Birchwood Crt': return .067;
    case 'Water Street':
    case 'Pine Ridge Drive': return .055;
  }
}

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
  trail?: Point;
  ridgeStone=false;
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
  private split=false;
  constructor(private village: readonly [number, number]) {}

  add(pts: Point[], distances: number[], profile: Profile, direction: number) {
    if(profile.leftOverlay)this.split=true;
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
    if (this.infield) {
      // Compact grey-brown fines on the playing surface. Keep the loose
      // sand in other parts of the map and the underlying tyre contact.
      const [x,z] = this.infield, slab = 'vec3 slab =';
      const dirt = 'if (distance(vWorld.xz, vec2(' + x.toFixed(2) + ', ' + z.toFixed(2)
        + ')) < 33.0) sand *= vec3(0.41, 0.45, 0.51);';
      material.fragmentShader = material.fragmentShader.replace(slab, dirt + '\n      ' + slab);
    }
    // Styled roads classify lines by brightness. Keep the surveyed
    // edges but let each style mix its own stone and reflectors.
    if(artTags.on)return;
    let lotStone='',laneStone='';
    if(this.trail){
      // Grey chips at the mouth give way to packed earth under the trees.
      const [x,z]=this.trail;
      lotStone+="  vec2 pathOffset = p - vec2("+x.toFixed(2)+", "+z.toFixed(2)+");\n"+
        "  if (abs(pathOffset.x) < 27.0 && abs(pathOffset.y) < 8.0)\n"+
        "    stone *= mix(vec3(0.265,0.26,0.24),vec3(0.405,0.41,0.369),smoothstep(1.0,12.0,pathOffset.x));\n";
    }
    if(this.ridgeStone){
      // Dark crushed rock on the ball field apron. The lot mask still
      // keeps it off the grass, the sidewalk and the playing surface.
      const [e,n]=this.village;
      const centre=(x:number,y:number)=>'vec2('+(x-e).toFixed(2)+', '+(n-y).toFixed(2)+')';
      const parking=centre(628190,5053273);
      lotStone+="  vec2 diamondLot = p - "+parking+";\n"+
        "  if (abs(diamondLot.x)<43.0 && abs(diamondLot.y)<29.0)\n"+
        "    stone *= mix(vec3(.295,.325,.35),vec3(.33,.259,.219),smoothstep(-9.0,9.0,diamondLot.y));\n";
      // The gravel overlay takes precedence over the ruts here.
      // Fade out the old track shoulders under that same coverage.
      const rim='    shoulder *= 1.0-hardPaved;';
      if(material.fragmentShader.includes('float lotGravel=0.0')){
        material.fragmentShader=material.fragmentShader.replace(rim,rim+"\n"+
          "    if (rkind == 4.0 && lotGravel > 0.0 && distance(p,"+parking+") < 48.0) shoulder *= 1.0-lotGravel;");
      }
      // The unsealed roads leaving Pine Ridge have darker fines in
      // both wheel tracks. Ease off beyond the two approaches.
      laneStone="    if (rkind == 3.0) {\n"+
        "      float onCrandall = 1.0-smoothstep(64.0,164.0,distance(p,"+centre(628178,5053580)+"));\n"+
        "      float onArtie = 1.0-smoothstep(72.0,114.0,distance(p,"+centre(628413,5053596)+"));\n"+
        "      gravel *= mix(vec3(1.0),vec3(.214,.232,.244),max(onCrandall,onArtie));\n    }\n";
    }
    if(lotStone){
      const name='vec3 pavedLotGravel(vec2 p) {',term='  return stone;';
      const at=material.fragmentShader.indexOf(name);
      const end=material.fragmentShader.indexOf(term,at);
      if(at>=0 && end>at && material.fragmentShader.indexOf('}',at)>end){
        material.fragmentShader=material.fragmentShader.slice(0,end)+lotStone+material.fragmentShader.slice(end);
      }
    }
    // The wide part at the shops keeps the baked taper and markings.
    // Its nearest sample still has the plain highway code and width.
    let through = '';
    if (this.reevesJunction) {
      const [e,n]=this.reevesJunction;
      const x=(e-this.village[0]).toFixed(2),z=(this.village[1]-n).toFixed(2);
      through=`if (rflags == 65.0 && abs(rhalf - 7.55) < 0.02) {
      vec2 shop = p - vec2(${x}, ${z});
      if (shop.x > -924.0 && shop.x < -32.0 && shop.y > -540.0 && shop.y < -16.0)
        pavementTone = 0.141;
    }`;
    }
    // One street has new asphalt on just the uphill lane. Blend four
    // surveyed tones across the seam, never a coverage byte or the verge.
    const seam=this.split?`if (rkind == 2.0) {
        vec4 tones = vec4(qa.a, qb.a, qc.a, qd.a);
        if (all(greaterThan(tones, vec4(0.03))) && all(lessThan(tones, vec4(0.22))))
          pavementTone = mix(mix(qa.a, qb.a, rw.x), mix(qc.a, qd.a, rw.x), rw.y);
      }`:'';
    const initial = '    vec3 surface = asphalt;';
    material.fragmentShader = material.fragmentShader.replace(initial,`#if !defined(SITE_GRAVEL) && !defined(CAUSEWAY_RIPRAP)
    // On a surveyed road the spare texture channel is the brightness
    // of the aggregate. Ignore opaque and empty pixels on other roads.
    float pavementTone = rk.a;
    ${through}
${laneStone}
    if (rkind <= 2.0 && pavementTone > 0.03 && pavementTone < 0.22) {
      ${seam}
      float grain = 0.83 + 0.29 * speck + 1.85 * (asphalt.r - 0.04);
      vec3 stone = vec3(1.035, 1.0, 0.895) * (pavementTone * grain);
      // The later wear pass raises the dry base by about a third.
      if (rkind == 2.0 && rflags >= 128.0 && mod(rflags,128.0) < 64.0) stone *= 0.79;
      asphalt = stone;
      if (!curb && rflags < 128.0) gravel *= vec3(0.64, 0.69, 0.73);
    }
#endif
`+initial);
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
    const older=found.profile.leftOverlay;
    const tone=older && m>=older[0] && m<=older[1] && offset<(l+r)/2 ? older[2] : found.profile.asphaltTone;
    return { kind: found.profile.highway ? 1 : 2, half, dist, signedDist, replaceRoad: true,
      asphaltTone:tone,
      matchBakedOnly: outside, bakedStreetKind: found.profile.refit,
      bakedStreetDistance: refit ? Math.sign(found.direction * offset) * Math.sqrt(best) : undefined,
      plainPaint: found.profile.plain || m >= (found.profile.plainFrom ?? Infinity), curb, wornAsphalt };
  }
}
