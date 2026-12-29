import assert from 'node:assert/strict';
import {FAR_FOREST_REVIEWED} from './far-forest-review.mjs';
// PR #144 (reviewed): mirror reflections keep crown cells as far as the main view. Guards that pin programs to
// origin/main or to an older base read this one line as its old text on both sides; programs.json pins the new text.
const MIRROR_CROWN_NEW='  // Keep crown cells as long as the main view. Early averaging reads as bare land across water.\n  float far = clamp(smoothstep(200.0, 1400.0, dist) + step(6.0, texel), 0.0, 1.0);';
const MIRROR_CROWN_OLD='  float far = clamp(smoothstep(280.0, 420.0, dist) + step(3.0, texel), 0.0, 1.0);';
// Road junction seam fix (#1705): extrapolate this road's signed distance across different-class junction seams
// instead of blending a foreign road's distance. Guards compare all other lines; programs.json pins the new text.
const ROAD_JUNCTION_SEAM_NEW=`\n  /* MODERN_ROAD_PAINT_BEGIN */
  // Across a junction of different road classes, extrapolate this road's signed distance instead of blending a foreign class's distance.
  if (!oneRoad && rk.b > 0.0) {
    float ka = mod(floor(qa.b * 255.0 + 0.5), 16.0);
    float kb = mod(floor(qb.b * 255.0 + 0.5), 16.0);
    float kc = mod(floor(qc.b * 255.0 + 0.5), 16.0);
    float kd = mod(floor(qd.b * 255.0 + 0.5), 16.0);
    float kk = mod(floor(rk.b * 255.0 + 0.5), 16.0);
    if ((ka > 0.5 && ka != kk) || (kb > 0.5 && kb != kk) || (kc > 0.5 && kc != kk) || (kd > 0.5 && kd != kk)) {
#ifdef ROAD_PAVEMENT
      float ja = ca, jb = cb, jc = cc, jd = cd, jk = roadCode(rk.b);
#else
      float ja = qa.b, jb = qb.b, jc = qc.b, jd = qd.b, jk = rk.b;
#endif
      bool ma = qa.b > 0.0 && ja == jk && qa.g == rk.g;
      bool mb = qb.b > 0.0 && jb == jk && qb.g == rk.g;
      bool mc = qc.b > 0.0 && jc == jk && qc.g == rk.g;
      bool md = qd.b > 0.0 && jd == jk && qd.g == rk.g;
      float sk = abs(rw.x < 0.5 ? (rw.y < 0.5 ? sa : sc) : (rw.y < 0.5 ? sb : sd));
      float lim = 1.6 * texel + 0.2;
      int cnt = int(ma) + int(mb) + int(mc) + int(md);
      if (cnt == 3) {
        float ea = ma ? sa : (sb + sc - sd), eb = mb ? sb : (sa + sd - sc);
        float ec = mc ? sc : (sa + sd - sb), ed = md ? sd : (sb + sc - sa);
        if (max(max(abs(ea - eb), abs(ea - ec)), max(abs(ed - eb), abs(ed - ec))) < lim) {
          rdist = abs(mix(mix(ea, eb, rw.x), mix(ec, ed, rw.x), rw.y));
        } else {
          rdist = sk;
        }
      } else if (cnt == 2 && ma == mc && abs((ma ? sc : sd) - (ma ? sa : sb)) < lim) {
        float s0 = ma ? sa : sb, s1 = ma ? sc : sd;
        float g = s1 - s0;
        float stepX = (s0 * s1 > 0.0 && min(abs(s0), abs(s1)) > rk.g * 12.75 - 1.2 * texel)
          ? (s0 >= 0.0 ? 1.0 : -1.0) * sqrt(max(texel * texel - g * g, 0.0)) : 0.0;
        rdist = abs(mix(s0, s1, rw.y) + stepX * (ma ? rw.x : 1.0 - rw.x));
      } else if (cnt == 2 && ma == mb && abs((ma ? sb : sd) - (ma ? sa : sc)) < lim) {
        float s0 = ma ? sa : sc, s1 = ma ? sb : sd;
        float g = s1 - s0;
        float stepY = (s0 * s1 > 0.0 && min(abs(s0), abs(s1)) > rk.g * 12.75 - 1.2 * texel)
          ? (s0 >= 0.0 ? 1.0 : -1.0) * sqrt(max(texel * texel - g * g, 0.0)) : 0.0;
        rdist = abs(mix(s0, s1, rw.x) + stepY * (ma ? rw.y : 1.0 - rw.y));
      } else {
        float da = qa.b > 0.0 && !ma ? sk : abs(sa);
        float db = qb.b > 0.0 && !mb ? sk : abs(sb);
        float dc = qc.b > 0.0 && !mc ? sk : abs(sc);
        float dd = qd.b > 0.0 && !md ? sk : abs(sd);
        rdist = mix(mix(da, db, rw.x), mix(dc, dd, rw.x), rw.y);
      }
    }
  }
  /* MODERN_ROAD_PAINT_END */`;
// The atlas shares an exact edge between adjacent bridge triangles.
// Compare only this reviewed unpacking sequence with the former XYZ reads.
// The 200 program pins still check the unmodified current source.
const CUT_UNPACK_OLD=`        int ix=offset+i;vec4 ids=cutPixel(ix/4);int vertex=int(ids[ix%4]);
        vec3 a=cutPixel(vertex).xyz,b=cutPixel(vertex+1).xyz,c=cutPixel(vertex+2).xyz;
`;
const CUT_UNPACK_NEW=`        int ix=offset+i;vec4 ids=cutPixel(ix/4);int refId=int(ids[ix%4]);
        int vertex=refId/3,order=refId%3;
        vec4 p0=cutPixel(vertex),p1=cutPixel(vertex+1),p2=cutPixel(vertex+2);
        vec3 p3=vec3(p0.w,p1.w,p2.w);
        vec3 a=order==1?p2.xyz:order==2?p1.xyz:p0.xyz;
        vec3 b=order==2?p3:p1.xyz,c=order==1?p3:p2.xyz;
`;
export function reviewedMirrorCrown(source){
 const decoders=source.split(CUT_UNPACK_NEW).length-1;
 assert.ok(decoders<=1,'only one copy of the reviewed bridge decoder');
 source=source.replace(CUT_UNPACK_NEW,CUT_UNPACK_OLD);
 const n=source.split(MIRROR_CROWN_NEW).length-1;assert.ok(n<=1,'the reviewed mirror crown line stands once at most');
 const j=source.split(ROAD_JUNCTION_SEAM_NEW).length-1;assert.ok(j<=1,'the reviewed road junction seam block stands once at most');
 source=source.replace(ROAD_JUNCTION_SEAM_NEW,'');
 // The far forest blocks: all of them or none (an older source), never a part.
 const found=FAR_FOREST_REVIEWED.filter(([now])=>source.includes(now)).length;
 assert.ok(found===0||found===FAR_FOREST_REVIEWED.length,'the reviewed far forest blocks stand all together or not at all');
 for(const [now,old] of FAR_FOREST_REVIEWED){assert.ok(source.split(now).length-1<=1,'a reviewed far forest block stands once at most');source=source.replace(now,old);}
 return source.replace(MIRROR_CROWN_NEW,MIRROR_CROWN_OLD);
}

// A different winding, an adjacent edit, or a second copy must still fail the comparison.
assert.equal(reviewedMirrorCrown(CUT_UNPACK_NEW),CUT_UNPACK_OLD);
assert.notEqual(reviewedMirrorCrown(CUT_UNPACK_NEW.replace('p2.xyz','p0.xyz')),CUT_UNPACK_OLD);
assert.notEqual(reviewedMirrorCrown(CUT_UNPACK_NEW+'changed'),CUT_UNPACK_OLD);
assert.throws(()=>reviewedMirrorCrown(CUT_UNPACK_NEW+CUT_UNPACK_NEW),/one copy/);
