import { CURVE_GLSL } from './far-rules';

// GLSL for the terrain and the sea. Colours are linear; three.js applies tone mapping and sRGB at the end.

export const LAND_LIGHT = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float seaLevel;
uniform float time;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
#ifdef LOW
  return 0.6 * vnoise(p) + 0.34 * vnoise(p * 2.03 + 11.0);
#else
  return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 11.0) + 0.125 * vnoise(p * 4.01 + 5.0) + 0.0625 * vnoise(p * 8.07);
#endif
}

// Sky colour in a direction: a cheap stand-in for the real sky, used for reflections and haze.
vec3 skyAt(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(fogColor, skyColor, pow(h, 0.45));
  float s = max(dot(normalize(d), sunDir), 0.0);
  return c + sunColor * (0.10 * pow(s, 6.0) + 0.5 * pow(s, 64.0));
}

vec3 applyFog(vec3 col, vec3 world, vec3 cam) {
  vec3 v = world - cam;
  float dist = length(v);
  // Haze is thicker near sea level.
  float hmid = max(0.5 * (world.y + cam.y), 0.0);
  float f = 1.0 - exp(-dist * fogDensity * exp(-hmid / 900.0));
  float s = max(dot(v / max(dist, 1.0), sunDir), 0.0);
  vec3 haze = fogColor + sunColor * 0.12 * pow(s, 5.0);
  return mix(col, haze, clamp(f, 0.0, 1.0));
}

`;

export const COMMON = /* glsl */ `
${LAND_LIGHT}
#ifdef LOW
vec3 waterColor(vec3 world, vec3 cam, float depthHint) {
  vec3 v = normalize(cam - world);
  float dist = length(cam - world);
  vec2 p = world.xz;
  // Small moving ripples; they fade with distance so far water stays calm.
  float amp = 0.11 / (1.0 + dist * 0.006);
  float t = time * 0.5;
  // Short wind ripples in three sizes; a sheltered harbour has no swell.
  vec2 g = vec2(vnoise(p * 1.1 + vec2(t, 0.4 * t)) - 0.5, vnoise(p * 1.1 + vec2(-0.3 * t, t) + 7.0) - 0.5)
    + 0.6 * vec2(vnoise(p * 3.1 - t * 1.3) - 0.5, vnoise(p * 3.1 + t * 1.1 + 9.0) - 0.5)
    + 0.35 * vec2(vnoise(p * 8.3 + t * 2.0) - 0.5, vnoise(p * 8.3 - t * 1.7 + 3.0) - 0.5);
  // Wide patches of calmer and rougher water.
  amp *= 0.55 + 0.9 * vnoise(p * 0.012 + 0.02 * t);
  vec3 n = normalize(vec3(g.x * amp, 1.0, g.y * amp));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 deep = mix(vec3(0.030, 0.050, 0.045), vec3(0.012, 0.040, 0.060), depthHint);
  vec3 body = deep * (0.35 + 0.65 * max(sunDir.y, 0.0)) * (sunColor * 0.5 + skyColor * 0.8);
  vec3 refl = skyAt(r);
  float glint = pow(max(dot(r, sunDir), 0.0), 220.0);
  return mix(body, refl, fres) + sunColor * glint * 2.5;
}
#else
vec3 inlandWaterColor(vec3 world, vec3 cam, float depthHint) {
  vec3 v = normalize(cam - world);
  float dist = length(cam - world);
  vec2 p = world.xz;
  // Small moving ripples; they fade with distance so far water stays calm.
  float amp = 0.11 / (1.0 + dist * 0.006);
  float t = time * 0.5;
  // Short wind ripples in three sizes; a sheltered harbour has no swell.
  vec2 g = vec2(vnoise(p * 1.1 + vec2(t, 0.4 * t)) - 0.5, vnoise(p * 1.1 + vec2(-0.3 * t, t) + 7.0) - 0.5)
    + 0.6 * vec2(vnoise(p * 3.1 - t * 1.3) - 0.5, vnoise(p * 3.1 + t * 1.1 + 9.0) - 0.5)
    + 0.35 * vec2(vnoise(p * 8.3 + t * 2.0) - 0.5, vnoise(p * 8.3 - t * 1.7 + 3.0) - 0.5);
  // Wide patches of calmer and rougher water.
  amp *= 0.55 + 0.9 * vnoise(p * 0.012 + 0.02 * t);
  vec3 n = normalize(vec3(g.x * amp, 1.0, g.y * amp));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 deep = mix(vec3(0.025, 0.032, 0.014), vec3(0.025, 0.032, 0.014), depthHint);
  vec3 body = deep * (0.35 + 0.65 * max(sunDir.y, 0.0)) * (sunColor * 0.5 + skyColor * 0.8);
  vec3 refl = skyAt(r);
  float glint = pow(max(dot(r, sunDir), 0.0), 220.0);
  return mix(body, refl, fres) + sunColor * glint * 2.5;
}
#endif
#if defined(SEA_WATER) && !defined(LOW)
uniform sampler2D tReflection;
uniform vec2 waterViewport;
uniform vec2 reflectionTexel;
uniform float reflectionOn;
uniform sampler2D tShore;
uniform vec4 shoreRect;
uniform vec2 waterOrigin;
uniform bool gulfTint;

float shoreDistance(vec2 p) {
  vec2 uv = (p - shoreRect.xy) * shoreRect.zw;
  if (shoreRect.z == 0.0 || min(uv.x, uv.y) < 0.0 || max(uv.x, uv.y) > 1.0) return 850.0;
  return texture2D(tShore, uv).r * 850.0;
}
#endif

#if defined(SEA_WATER) && !defined(LOW)
// footprint: how much water one pixel covers, in metres. The caller takes it from screen derivatives at the top of
// main(), outside every branch and discard: a derivative inside one is undefined where neighbours go another way.
vec3 waterColor(vec3 world, vec3 cam, float depthHint, float footprint) {
  vec3 v = normalize(cam - world);
  float dist = length(cam - world);
  vec2 p = world.xz;
  float tidal = 1.0 - smoothstep(0.6, 2.0, abs(world.y - seaLevel));
  // The gulf west of the mouth has fetch. Inside, small wind lanes leave broad calm patches.
  float gulf = 0.0;
  if (gulfTint) gulf = (1.0 - smoothstep(617900.0, 619400.0, p.x + waterOrigin.x)) * tidal;
  float windPatch = vnoise(p * vec2(0.008, 0.017) + vec2(time * 0.003, 0.0));
  float wind = mix(0.22, 1.0, smoothstep(0.25, 0.78, windPatch)) + gulf * 0.65;
  vec2 along = vec2(0.86, 0.51);
  // Unequal wave trains bend through a drifting field instead of crossing as a regular grid.
  vec2 warp = vec2(vnoise(p * 0.19 + vec2(time * 0.035, 0.0)),
    vnoise(p * 0.23 + vec2(19.0, -time * 0.027))) - 0.5;
  vec2 q = p + warp * 7.0;
  float small = 1.0 - smoothstep(0.12, 0.9, footprint);
  float medium = 1.0 - smoothstep(0.8, 5.0, footprint);
  vec2 d0 = vec2(0.91, 0.415), d1 = vec2(0.62, 0.785), d2 = vec2(0.995, -0.10);
  vec2 d3 = vec2(0.78, 0.626), d4 = vec2(0.45, 0.893);
  vec2 gradient = (
      d0 * sin(dot(q, d0) * 2.17 - time * 1.13) * 0.023 * medium
    + d1 * sin(dot(q + warp.yx * 3.7, d1) * 3.73 - time * 1.61 + 1.9) * 0.014 * medium
    + d2 * sin(dot(q, d2) * 8.91 - time * 3.37 + 4.2) * 0.019 * small
    + d3 * sin(dot(q - warp.yx * 2.3, d3) * 12.67 - time * 4.19 + 0.7) * 0.012 * small
    + d4 * sin(dot(q, d4) * 0.39 - time * 0.47 + windPatch * 9.0) * 0.007
    ) * wind;
  gradient += along * sin(dot(p, along) * 0.055 + windPatch * 9.0 - time * 0.48) * gulf * 0.032;
  vec3 n = normalize(vec3(-gradient.x, 1.0, -gradient.y));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  vec3 refl = skyAt(r);
  if (reflectionOn > 0.5 && tidal > 0.0) {
    // The reflected view uses the main projection. One vertical flip maps it to every screen pixel.
    vec2 uv = vec2(gl_FragCoord.x, waterViewport.y - gl_FragCoord.y) / waterViewport;
    uv += gradient * (0.025 + 0.055 * (1.0 - v.y));
    vec2 safeUv = clamp(uv, reflectionTexel * 0.5, 1.0 - reflectionTexel * 0.5);
    // Only an offset outside the image fades to sky; there is no fixed strip cut off at its edges.
    float edge = 1.0 - smoothstep(0.0, 0.012, length(uv - safeUv));
    vec4 land = texture2D(tReflection, safeUv);
    refl = mix(refl, land.rgb, land.a * edge * tidal);
  }
  float shore = (1.0 - smoothstep(0.0, 32.0, shoreDistance(p))) * tidal;
  // These are stained surfaces, not a claim about the unseen bottom of the harbour.
  vec3 deep = mix(vec3(0.025, 0.032, 0.014), vec3(0.016, 0.045, 0.050), tidal * depthHint);
  deep *= 0.8 + windPatch * 0.55;
  deep = mix(deep, vec3(0.055, 0.081, 0.057), shore * 0.6);
  vec3 body = deep * (sunColor * (0.25 + 0.35 * max(sunDir.y, 0.0)) + skyColor * 0.65);
  body += skyColor * wind * 0.018 * tidal;
  // A spread of unresolved slopes makes a long glitter path rather than a single bright dot.
  vec3 halfSun = normalize(v + sunDir);
  vec2 slope = halfSun.xz / max(halfSun.y, 0.05) + gradient;
  float rough = 0.055 + wind * 0.075;
  float glitter = exp(-dot(slope, slope) / (rough * rough));
  float sparkle = mix(1.0, 0.4 + vnoise(q * vec2(9.3, 6.1) + time * vec2(1.1, -0.7)), small);
  return mix(body, refl, fres) + sunColor * glitter * sparkle * (0.5 + 2.0 * fres);
}
#endif

`;

// Grass and land share their paint and shadow lookup, including all noise scales.
export const GROUND_COLOR = /* glsl */ `
vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {
  vec3 grass = mix(vec3(0.090, 0.150, 0.030), vec3(0.230, 0.230, 0.070), 0.6 * big + 0.4 * mid);
  vec3 rough = mix(vec3(0.130, 0.120, 0.045), vec3(0.230, 0.190, 0.070), mid);
  vec3 albedo = grass;
  if (cls > 4.5 || cls < 0.5) albedo = mix(rough, grass, 0.35);
  else if (cls < 1.5) albedo = mix(rough, vec3(0.110, 0.130, 0.040), mid);      // forest floor, cut blocks
  else if (cls > 2.5 && cls < 3.5) albedo = mix(grass, vec3(0.260, 0.250, 0.230), 0.25 * step(0.6, mid));
#ifdef GROUND_CLASSES
  if(cls==6.0)albedo=mix(vec3(.19,.17,.13),vec3(.31,.29,.24),.55*mid+.45*fine);
  else if(cls==7.0)albedo=mix(vec3(.17,.18,.17),vec3(.29,.29,.26),mid);
  else if(cls==8.0)albedo=mix(vec3(.085,.10,.035),vec3(.17,.18,.065),mid);
  else if(cls==9.0)albedo=mix(vec3(.055,.075,.045),vec3(.11,.12,.065),mid);
  else if(cls==10.0)albedo=mix(vec3(.28,.245,.17),vec3(.39,.35,.25),mid);
  else if(cls==11.0||cls==13.0)albedo=mix(vec3(.12,.14,.045),vec3(.21,.19,.075),mid);
  else if(cls==12.0)albedo=mix(vec3(.18,.17,.14),vec3(.27,.25,.21),fine);
#endif
  albedo *= (0.85 + 0.3 * fine) * (0.9 + 0.2 * vnoise(p * 7.0));
  return albedo;
}
`;

export const SUN_SHADOW = /* glsl */ `
#ifdef SHADOWS
uniform sampler2D tShadow;   // the sun's depth map, packed as three.js packs it
uniform mat4 shadowMatrix;   // world to that map: xy in 0..1, z the depth
uniform vec2 shadowTexel;
uniform float shadowOn;
// How much of the sun reaches a point on the land: 1 in the open, 0 behind a tree, a wall or the car.
float sunShadow(vec3 world) {
  if (shadowOn < 0.5) return 1.0;
  vec4 s = shadowMatrix * vec4(world, 1.0);
  vec3 c = s.xyz / s.w;
  vec2 edge = abs(c.xy - 0.5) * 2.0;
  if (max(edge.x, edge.y) >= 1.0 || c.z >= 1.0 || c.z <= 0.0) return 1.0;
  float lit = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++)
    lit += step(c.z - 0.00035, unpackRGBAToDepth(texture2D(tShadow, c.xy + vec2(float(i), float(j)) * shadowTexel)));
  // Shadows thin out toward the edge of the map, so no line shows where it ends.
  return mix(lit / 9.0, 1.0, smoothstep(0.82, 1.0, max(edge.x, edge.y)));
}
#endif
`;

export const TERRAIN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${CURVE_GLSL}
uniform float farCurveOn;
attribute float ground;
varying vec2 vUv;
varying vec3 vWorld;
varying float vGround;
#ifdef QUARRY
attribute float quarryWaterDrop;
varying float vQuarryWaterDrop;
#endif
#ifdef COAST_SHORE
attribute vec4 coast;
varying vec4 vCoast;
#endif
void main() {
#ifdef COAST_SHORE
  vCoast = coast;
#endif
  vUv = uv;
  vGround = ground;
#ifdef QUARRY
  vQuarryWaterDrop=quarryWaterDrop;
#endif
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  float drop = farDrop(w.xz - cameraPosition.xz) * farCurveOn;
  if (drop > 0.0) gl_Position -= projectionMatrix * viewMatrix * vec4(0.0,drop,0.0,0.0);
  #include <logdepthbuf_vertex>
}
`;

export const MIRROR_TERRAIN_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${CURVE_GLSL}
uniform float farCurveOn;
attribute float ground;
attribute float mirrorCrown;
uniform vec2 mirrorFocus;
varying vec2 vUv;
varying vec3 vWorld;
varying float vGround;
#ifdef QUARRY
attribute float quarryWaterDrop;
varying float vQuarryWaterDrop;
#endif
#ifdef COAST_SHORE
attribute vec4 coast;
varying vec4 vCoast;
#endif
void main() {
#ifdef COAST_SHORE
  vCoast = coast;
#endif
  vUv = uv;
  vGround = ground;
#ifdef QUARRY
  vQuarryWaterDrop=quarryWaterDrop;
#endif
  vec4 w = modelMatrix * vec4(position, 1.0);
  w.y += mirrorCrown * smoothstep(280.0, 330.0, length(w.xz - mirrorFocus));
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  float drop = farDrop(w.xz - cameraPosition.xz) * farCurveOn;
  if (drop > 0.0) gl_Position -= projectionMatrix * viewMatrix * vec4(0.0,drop,0.0,0.0);
  #include <logdepthbuf_vertex>
}
`;


// Local shore materials, compiled only for tiles intersecting the surveyed coast box.
export const COAST_SURFACE = /* glsl */ `
#ifdef COAST_SHORE
varying vec4 vCoast;
uniform vec2 coastOrigin; // world xz to metres east/south of E618000 N5109000
uniform float coastExag;
uniform float coastOn;
#ifdef QUARRY
uniform vec4 quarryBox;
uniform float quarryReflectionLevel;
#endif
uniform vec4 coastRecessAnchor[5]; // shared map xz, unexaggerated height, width
uniform float coastRecessRise[5];
#ifdef LOW
uniform float coastPixelScale; // metres per drawing-buffer pixel at one metre of distance
#else
vec3 coastPixel; // screen footprint, set before any branch or discard in the land main program
#endif
// Ragged bed-aligned slots. IDs 0 and 4 are overhang shadows with no painted back.
void coastRecess(vec2 en, float h, vec2 centre, float centreHeight, vec2 size, float id, float distance,
    inout vec3 rock, inout vec3 normal) {
  float dx = en.x - centre.x;
  float x = dx * 1.3 / size.x;
  float y = (h - centreHeight - dx - 0.7 * (en.y - centre.y)) / size.y;
#ifdef LOW
  float pixel = max(coastPixelScale * distance,0.00001);
  float roof = 0.46 + sin(dx * 1.7 + id * 1.3) * 0.055;
  float floor = -0.42 + sin(dx * 2.1 + id * 2.3) * 0.065;
  float aaX = max(0.05,pixel * 1.3 * 1.2 / size.x);
  float aaY = max(0.05,pixel * (1.7 + 1.0/coastExag) * 1.2 / size.y);
  float nearFace = 1.0 - smoothstep(3.0,7.0,abs(en.y-centre.y));
  float inside = (1.0-smoothstep(1.0-aaX,1.0+aaX,abs(x)))
    * smoothstep(floor-aaY,floor+aaY,y) * (1.0-smoothstep(roof-aaY,roof+aaY,y)) * nearFace;
  // Use the shorter extent too: a narrow tilted slit must not survive as a subpixel dash.
  float extent = min(2.0*size.x/1.3,size.y*coastExag*0.75);
  float openingFade = smoothstep(3.5,4.0,extent/pixel) * smoothstep(3.0,6.0,extent/pixel);
  float floorLight = 1.0-smoothstep(floor,roof,y);
  vec3 hollow = mix(vec3(0.085,0.073,0.060),vec3(0.17,0.14,0.105),floorLight);
  rock = mix(rock,hollow,inside * openingFade * 0.75);
#else
  float roof = 0.48 + (vnoise(vec2(dx * 2.3, id + 7.0)) - 0.5) * 0.20;
  float floor = -0.43 + (vnoise(vec2(dx * 3.1 + 2.0, id)) - 0.5) * 0.25;
  float end = 1.0 - abs(x) + (vnoise(en * 1.7 + id) - 0.5) * 0.24;
  float aa = max(0.035, (coastPixel.y / coastExag + coastPixel.x + coastPixel.z * 0.7) / size.y);
  float nearFace = 1.0 - smoothstep(3.0, 7.0, abs(en.y - centre.y));
  float inside = smoothstep(0.0, 0.14, end) * smoothstep(0.0, aa, roof - y)
    * smoothstep(0.0, aa, y - floor) * nearFace;
  float floorLight = 1.0 - smoothstep(floor, roof, y);
  float roofLip = (1.0 - smoothstep(0.04, 0.22 + aa, abs(y - roof)))
    * smoothstep(0.0, 0.18, end) * nearFace;
  float lowerLip = (1.0 - smoothstep(0.03, 0.18 + aa, abs(y - floor)))
    * smoothstep(0.0, 0.18, end) * nearFace;
  vec3 up = normalize(vec3(0.0, 1.0, 0.0) - normal * normal.y);
  // Upper ledge catches light; its underside and the back stay dark, with a readable brown-grey floor.
  normal = normalize(normal + up * roofLip * 0.42 + up * lowerLip * 0.28);
  if (id < 0.5 || id > 3.5) {
    rock *= 1.0 - inside * (0.50 + 0.22 * (1.0 - floorLight));
  } else {
    vec3 back = mix(vec3(0.025,0.022,0.020),vec3(0.085,0.071,0.055),floorLight);
#ifndef LOW
    back *= 0.88 + vnoise(en * 4.1) * 0.20;
#endif
    rock = mix(rock,back,inside * 0.93);
  }
  rock *= 1.0 - roofLip * inside * 0.27;
  rock += vec3(0.018,0.014,0.009) * lowerLip * floorLight;
#endif
}
#ifndef LOW
// Groups contain many thin units and a few thick beds; their thresholds and hardness vary by group.
vec3 coastBed(float strata) {
  float q = strata * 0.058 + sin(strata * 0.013) * 0.7;
  float cell = floor(q), f = fract(q), seed = hash(vec2(cell,8.3));
  float a = 0.035 + seed * 0.025, b = a + 0.04 + hash(vec2(cell,2.1)) * 0.045;
  float c = b + 0.035 + hash(vec2(cell,4.7)) * 0.06;
  float d = c + 0.055 + hash(vec2(cell,6.2)) * 0.10;
  float e = 0.72 + hash(vec2(cell,3.9)) * 0.11;
  float lo = 0.0, hi = a, bed = 0.0;
  if(f>a){lo=a;hi=b;bed=1.0;} if(f>b){lo=b;hi=c;bed=2.0;}
  if(f>c){lo=c;hi=d;bed=3.0;} if(f>d){lo=d;hi=e;bed=4.0;}
  if(f>e){lo=e;hi=1.0;bed=5.0;}
  return vec3((f-lo)/max(hi-lo,0.02),(hi-lo)*17.0,hash(vec2(cell,bed+31.0)));
}

#endif
#ifdef LOW
float coastLowSeam(float strata, float level, float halfBed, float span, float along, float id) {
  float width = max(halfBed,span * 1.25);
  float band = 1.0-smoothstep(width,width+span,abs(strata-level));
  // Conserve a thin bed's coverage as its support grows. No hard pinching or dotted pixel lines.
  float strength = halfBed / width;
  return band * strength * (0.72 + 0.28*sin(along*0.018+id*2.1));
}
#endif
void coastSurface(vec2 p, float drawnHeight, float fine, float distance, inout vec3 albedo, inout vec3 normal) {
#ifdef CAUSEWAY_RIPRAP
  float rip = vCoast.w * coastOn;
  if (rip < 0.001) return;
  float ripH = seaLevel + (drawnHeight - seaLevel) / coastExag;
  vec3 coolDark = vec3(0.088, 0.094, 0.098), coolMid = vec3(0.186, 0.195, 0.188);
  vec3 warmGrey = vec3(0.242, 0.232, 0.214), ochreRust = vec3(0.270, 0.198, 0.156), paleGran = vec3(0.325, 0.320, 0.298);
#ifdef LOW
  vec3 quarryBed = mix(vec3(0.135, 0.138, 0.134), vec3(0.245, 0.240, 0.225), fine);
  albedo = mix(albedo, quarryBed * mix(0.42, 1.0, smoothstep(seaLevel + 0.08, seaLevel + 1.15, ripH + (fine - 0.5) * 0.25)), smoothstep(0.002, 0.08, rip));
  float gA = 0.5 + 0.5 * sin(p.x * 7.1 + p.y * 5.3 + fine * 4.7) * cos(p.x * 4.9 - p.y * 7.7);
  float gB = 0.5 + 0.5 * sin(p.x * 13.7 - p.y * 11.3) * cos(p.x * 9.3 + p.y * 14.1);
  vec2 w1 = vec2(sin(p.y * 1.9 + p.x * 0.7 + fine * 4.2), cos(p.x * 1.8 - p.y * 0.6 - fine * 3.9)) * 0.48;
  vec2 p1 = vec2(p.x * 0.927 - p.y * 0.375, p.x * 0.375 + p.y * 0.927) * 1.55 + w1;
  vec2 c1 = floor(p1), f1 = fract(p1) - 0.5;
  float s1 = hash(c1 + vec2(1.7, 9.2)), s1b = hash(c1 + vec2(8.3, 2.8));
  float a1 = s1 * 6.2831853; vec2 ax1 = vec2(cos(a1), sin(a1));
  float h1 = max(0.0, 0.62 - abs(dot(f1, ax1)) - 0.65 * abs(dot(f1, vec2(-ax1.y, ax1.x)))) * (0.6 + 0.9 * s1b);
  vec2 p2 = vec2(p.x * 0.545 - p.y * 0.839, p.x * 0.839 + p.y * 0.545) * 2.85 - w1.yx * 0.75;
  vec2 c2 = floor(p2), f2 = fract(p2) - 0.5;
  float s2 = hash(c2 + vec2(5.3, 2.1)), s2b = hash(c2 + vec2(3.7, 8.9));
  float a2 = s2 * 6.2831853; vec2 ax2 = vec2(cos(a2), sin(a2));
  float h2 = max(0.0, 0.62 - abs(dot(f2, ax2)) - 0.65 * abs(dot(f2, vec2(-ax2.y, ax2.x)))) * (0.55 + 0.85 * s2b);
  float win1 = step(h2, h1), rockH = max(h1, h2);
  float rSeed = mix(s2, s1, win1), wSeed = mix(s2b, s1b, win1), bSeed = hash(mix(c2, c1, win1) + vec2(14.3, 5.1));
  vec2 cAxis = mix(ax2, ax1, win1), rOff = mix(f2, f1, win1);
  float facetSide = smoothstep(-0.04, 0.04, dot(rOff, cAxis) + (gA - 0.5) * 0.28) * 2.0 - 1.0;
  float ripEdge = smoothstep(0.04, 0.66, rip + (fine - 0.5) * 0.38 + (rockH - 0.32) * 0.25);
  float wetBand = mix(0.42, 1.0, smoothstep(seaLevel + 0.08, seaLevel + 1.15, ripH + (rockH - 0.30) * 0.40));
  vec3 baseCol = rSeed < 0.34 ? mix(coolDark, coolMid, rSeed / 0.34) : rSeed < 0.72 ? mix(coolMid, warmGrey, (rSeed - 0.34) / 0.38) : rSeed < 0.88 ? mix(warmGrey, ochreRust, (rSeed - 0.72) / 0.16) : mix(ochreRust, paleGran, (rSeed - 0.88) / 0.12);
  baseCol = mix(baseCol, mix(coolMid, warmGrey, wSeed), 0.26) * (0.68 + 0.52 * bSeed) * (0.66 + 0.32 * fine + 0.24 * gA + 0.16 * gB);
  float lowFade = 1.0 - smoothstep(95.0, 270.0, distance);
  float pocket = smoothstep(0.04, 0.34, rockH + (gA - 0.5) * 0.14) * smoothstep(0.0, 0.14, abs(h1 - h2) + 0.04);
  albedo = mix(albedo, baseCol * mix(0.16, 1.08, mix(0.72, pocket, lowFade)) * wetBand, ripEdge);
  vec2 tilt = (vec2(wSeed, bSeed) - 0.5) * 1.15 + cAxis * (facetSide * 0.72) + vec2(gA - 0.5, gB - 0.5) * 0.75;
  normal = normalize(normal + vec3(tilt.x, 0.0, tilt.y) * (0.72 * ripEdge * lowFade));
#else
  float crag = fbm(p * 2.8), micro = vnoise(p * 11.0), grain = vnoise(p * 26.0);
  vec3 quarryBed = mix(vec3(0.130, 0.132, 0.128), vec3(0.242, 0.236, 0.222), crag) * (0.84 + 0.32 * grain);
  albedo = mix(albedo, quarryBed * mix(0.40, 1.0, smoothstep(seaLevel + 0.08, seaLevel + 1.15, ripH + (crag - 0.5) * 0.25)), smoothstep(0.002, 0.08, rip));
  vec2 warp = vec2(fbm(p * 0.95), fbm(p * 0.95 + vec2(19.3, 7.1))) - 0.5;
  vec2 bp = p * 1.15 + warp * 0.56, bi = floor(bp), bf = fract(bp), bigOff = vec2(0.0), bigCell = bi;
  float d1 = 8.0, d2 = 8.0;
  for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {
    vec2 g = vec2(float(ox), float(oy)), cell = bi + g;
    vec2 diff = g + 0.05 + 0.90 * vec2(hash(cell + vec2(1.7, 9.2)), hash(cell + vec2(8.3, 2.8))) - bf;
    float d = dot(diff, diff) * (0.64 + 0.80 * hash(cell + vec2(13.1, 4.7)));
    if (d < d1) { d2 = d1; d1 = d; bigOff = diff; bigCell = cell; } else if (d < d2) d2 = d;
  }
  float bigEdge = sqrt(d2) - sqrt(d1), domeA = clamp(bigEdge * 2.15, 0.0, 1.0) * (0.24 + 0.88 * hash(bigCell + vec2(4.1, 6.7)));
  vec2 rp = vec2(p.x * 0.777 - p.y * 0.629, p.x * 0.629 + p.y * 0.777);
  vec2 sp = rp * 2.40 + warp.yx * 0.44, si = floor(sp), sf = fract(sp), subOff = vec2(0.0), subCell = si;
  float sd1 = 8.0, sd2 = 8.0;
  for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {
    vec2 g = vec2(float(ox), float(oy)), cell = si + g;
    vec2 diff = g + 0.06 + 0.88 * vec2(hash(cell + vec2(5.3, 2.1)), hash(cell + vec2(3.7, 8.9))) - sf;
    float d = dot(diff, diff) * (0.66 + 0.74 * hash(cell + vec2(11.3, 2.9)));
    if (d < sd1) { sd2 = sd1; sd1 = d; subOff = diff; subCell = cell; } else if (d < sd2) sd2 = d;
  }
  float subEdge = sqrt(sd2) - sqrt(sd1), domeB = clamp(subEdge * 2.15, 0.0, 1.0) * (0.30 + 0.76 * hash(subCell + vec2(9.1, 1.4)));
  float hA = domeA * (0.62 + 0.52 * crag) + (micro - 0.5) * 0.12, hB = domeB * (0.62 + 0.50 * micro) + (crag - 0.5) * 0.12;
  float winA = smoothstep(-0.065, 0.065, hA - hB), rockH = max(hA, hB), winEdge = mix(subEdge, bigEdge, winA), overlapSeam = abs(hA - hB);
  vec2 winCell = mix(subCell + vec2(41.0, 17.0), bigCell, winA);
  vec2 winOff = mix(vec2(subOff.x * 0.777 + subOff.y * 0.629, -subOff.x * 0.629 + subOff.y * 0.777), bigOff, winA);
  float rockSeed = hash(winCell + vec2(2.3, 11.7)), warmSeed = hash(winCell + vec2(17.9, 3.1)), brightSeed = hash(winCell + vec2(7.1, 23.5));
  float ripEdge = smoothstep(0.04, 0.68, rip + (crag - 0.5) * 0.42 + (rockH - 0.40) * 0.24);
  float wetBand = mix(0.40, 1.0, smoothstep(seaLevel + 0.08, seaLevel + 1.15, ripH + (rockH - 0.40) * 0.46 + (crag - 0.5) * 0.28));
  vec3 blockCol = rockSeed < 0.34 ? mix(coolDark, coolMid, rockSeed / 0.34) : rockSeed < 0.72 ? mix(coolMid, warmGrey, (rockSeed - 0.34) / 0.38) : rockSeed < 0.88 ? mix(warmGrey, ochreRust, (rockSeed - 0.72) / 0.16) : mix(ochreRust, paleGran, (rockSeed - 0.88) / 0.12);
  blockCol = mix(blockCol, mix(coolDark, warmGrey, warmSeed), 0.26) * (0.70 + 0.54 * brightSeed) * (0.66 + 0.44 * crag + 0.22 * micro + 0.16 * (grain - 0.5));
  float detailFade = 1.0 - smoothstep(140.0, 420.0, distance);
  float bigGap = smoothstep(0.07, 0.42, rockH) * smoothstep(0.0, 0.17, winEdge + (crag - 0.5) * 0.06) * smoothstep(0.0, 0.08, overlapSeam + 0.03);
  float sunPocket = 1.0 - 0.30 * (1.0 - bigGap) * clamp(dot(normalize(-winOff + 1e-4), normalize(sunDir.xz + 1e-4)), 0.0, 1.0) * detailFade;
  albedo = mix(albedo, blockCol * mix(0.11, 1.06, mix(0.72, bigGap, detailFade)) * sunPocket * wetBand, ripEdge);
  float cleavageAng = rockSeed * 6.2831853;
  vec2 cDir = vec2(cos(cleavageAng), sin(cleavageAng));
  float cSplit = smoothstep(-0.05, 0.05, dot(winOff, cDir) + (crag - 0.5) * 0.28) * 2.0 - 1.0;
  vec2 flank = -normalize(winOff + 1e-4) * (1.0 - smoothstep(0.04, 0.30, winEdge)) * 0.68;
  vec2 microBump = vec2(vnoise(p * 7.5) - 0.5, vnoise(p * 7.5 + vec2(17.3, 9.1)) - 0.5) * 0.82 + (vec2(crag, micro) - 0.5) * 0.62;
  vec2 facet = clamp((vec2(warmSeed, brightSeed) - 0.5) * 1.15 + cDir * (cSplit * 0.68) + flank + microBump, -1.45, 1.45);
  normal = normalize(normal + vec3(facet.x, 0.0, facet.y) * (0.84 * ripEdge * detailFade));
#endif
#else
#ifdef QUARRY
  // Interpolated coarse vertices must not leak mineral paint beyond the workings' exact boundary.
  if(p.x<quarryBox.x||p.x>quarryBox.z||p.y<quarryBox.y||p.y>quarryBox.w||p.y+coastOrigin.y>47000.0)return;
#endif
  vec4 w = vCoast * coastOn;
#ifdef QUARRY
  w.yz=vec2(0.0);
#endif
  if (max(max(w.x, w.y), max(w.z, w.w)) < 0.001) return;
  vec2 en = p + coastOrigin;
  float h = seaLevel + (drawnHeight - seaLevel) / coastExag;
  float south = smoothstep(-250.0, 150.0, en.y);
#ifdef LOW
  // No new noise or texture fetches on phones. Existing fine detail and the interpolated slope/zone mask suffice.
  vec3 rock = vec3(0.69, 0.66, 0.59) * (0.88 + fine * 0.18);
#ifdef QUARRY
  rock = vec3(.83,.80,.73) * (.96 + fine * .08);
#endif
  albedo = mix(albedo, rock, w.x);
  vec3 beds = vec3(0.29, 0.245, 0.195) * (0.83 + fine * 0.24);
  if (w.y > 0.001) {
    float dip = en.y < -1100.0 ? 1.0 : mix(0.24, 2.15, 1.0 - smoothstep(130.0, 360.0, en.y));
    float across = en.y < -1100.0 ? en.x + en.y * 0.7 : en.y;
    float coalStrata = h - across * dip + (en.y < -1100.0 ? 0.0 : 450.0);
    float along = en.x * 0.57 - en.y * 0.82;
    float span = max(coastPixelScale * distance * (1.7 + 1.0/coastExag),0.00001);
    float c0 = coastLowSeam(coalStrata,235.0,0.10,span,along,0.0);
    float c1 = coastLowSeam(coalStrata,277.0,0.085,span,along,1.0);
    float c2 = coastLowSeam(coalStrata,326.0,0.115,span,along,2.0);
    float coal = max(c0,max(c1,c2));
    beds = mix(beds,vec3(0.028,0.029,0.028),coal * 0.85);
  }
  albedo = mix(albedo, beds, w.y);
  albedo = mix(albedo, vec3(0.255, 0.205, 0.165) * (0.82 + fine * 0.3), w.z);
  vec3 sand = mix(vec3(0.53, 0.46, 0.35), vec3(0.255, 0.225, 0.18), 1.0 - smoothstep(0.18, 1.0, h));
#ifdef QUARRY
  sand = vec3(.83,.805,.74);
#endif
  albedo = mix(albedo, sand * (0.9 + fine * 0.15) * (1.0 - south * 0.12), w.w);
#else
  float warp = vnoise(en * 0.13), grain = vnoise(vec2(en.x + en.y, h) * 7.3);
  if (w.x > 0.001) {
#ifdef QUARRY
    // Smooth, low-contrast mineral variation spans 7–16 m; never threshold noise into filled cells.
    vec2 local=en-vec2(13750.0,44500.0);
    vec2 broadDomain=vec2(dot(local,vec2(.62,.785)),h+dot(local,vec2(.08,-.05)));
    float broad=vnoise(broadDomain*.065),soft=vnoise(broadDomain*.14+7.0);
    vec3 gypsum=vec3(.83,.806,.744)*(.965+.05*broad+.015*soft);
    // A rotated face/up domain gives oblique joints; cell IDs only break the thin lines.
    vec2 faceAxis=abs(normal.z)>abs(normal.x)?vec2(1.0,0.0):vec2(0.0,1.0);
    vec2 face=vec2(dot(local,faceAxis),h);
    vec2 q=mat2(.978148,-.207912,.207912,.978148)*face;
    float jointCoord=q.x+.38*(vnoise(q*.075+3.0)-.5);
    float jointCell=floor(jointCoord/7.8),jointDistance=abs(fract(jointCoord/7.8)-.5)*7.8;
    float bedCoord=q.y+.45*(vnoise(q*.055+11.0)-.5);
    float bedCell=floor(bedCoord/10.5),bedDistance=abs(fract(bedCoord/10.5)-.5)*10.5;
    // coastPixel was differentiated before all branches/discards. Conserve a subpixel crack's coverage.
    float pixel=max(.002,dot(abs(faceAxis),coastPixel.xz)+coastPixel.y/coastExag);
    float aa=max(.003,pixel*.7),coverage=.045/(.045+aa);
    float joint=(1.0-smoothstep(.022,.022+aa,jointDistance))*coverage;
    float bed=(1.0-smoothstep(.018,.018+aa,bedDistance))*coverage;
    joint*=smoothstep(.27,.64,vnoise(vec2(jointCell*1.7,q.y*.12)));
    bed*=smoothstep(.48,.78,vnoise(vec2(q.x*.10,bedCell*1.3)));
    gypsum=mix(gypsum,vec3(.39,.325,.235),joint*.55+bed*.30);
    float seep=(1.0-smoothstep(.10,.30+aa,jointDistance))*smoothstep(.66,.86,soft);
    gypsum=mix(gypsum,vec3(.62,.50,.34),seep*.055);
    // Shadow belongs to measured bench feet, not an invented height contour.
    gypsum*=1.0-max(-vCoast.y,0.0)*.17;
    albedo=mix(albedo,gypsum,w.x);
  }
#else
    // Unequal upright lobes and vertical stained joints, never regular horizontal strata.
    float phase = en.y * 0.68 + en.x * 0.20 + vnoise(vec2(en.y * 0.11, h * 0.06)) * 3.0;
    float ribs = sin(phase), joint = 1.0 - smoothstep(0.02, 0.20, abs(sin(phase * 0.53 + warp * 0.7)));
    float dirty = smoothstep(0.63, 0.85, vnoise(vec2(en.y * 0.085, h * 0.23) + 13.0));
    vec3 gypsum = mix(vec3(0.70,0.67,0.61), vec3(0.87,0.85,0.79), warp);
    gypsum *= (0.88 + ribs * 0.10) * (0.91 + grain * 0.15);
    gypsum = mix(gypsum, vec3(0.30,0.205,0.125), joint * 0.66 + dirty * 0.25);
    albedo = mix(albedo, gypsum, w.x);
    normal = normalize(normal + vec3(0.0, ribs * 0.07, cos(phase) * 0.20) * w.x);
  }
#endif

  if (w.y > 0.001) {
    // Finlay's seaward beds dip about 45 degrees. Northward dip steepens beside the gypsum, then eases south.
    float dip = en.y < -1100.0 ? 1.0 : mix(0.24, 2.15, 1.0 - smoothstep(130.0, 360.0, en.y));
    float across = en.y < -1100.0 ? en.x + en.y * 0.7 : en.y;
    float strata = h - across * dip;
    vec3 bed = coastBed(strata + (warp - 0.5) * 0.35);
    float bend = clamp((en.y - 130.0) / 230.0, 0.0, 1.0);
    float dipChange = -1.91 * 6.0 * bend * (1.0 - bend) / 230.0;
    float span = coastPixel.y / coastExag + (en.y < -1100.0
      ? coastPixel.x + 0.7 * coastPixel.z : abs(dip + en.y * dipChange) * coastPixel.z);
    float aa = max(0.018, span / max(bed.y,0.3));
    float top = 1.0 - smoothstep(0.02, min(0.36,0.16/max(bed.y,0.3)) + aa, bed.x);
    float under = smoothstep(0.90-aa,0.99,bed.x);
    float slump = smoothstep(0.54,0.76,vnoise(vec2(en.x * 0.035, en.y * 0.023 + h * 0.045)));
    float jointCell = floor(en.x / 9.0);
    float jointX = (jointCell + 0.22 + hash(vec2(jointCell,3.7))*0.56)*9.0;
    float joint = 1.0 - smoothstep(0.04,0.18 + coastPixel.x,abs(en.x-jointX+sin(h*.23)*.16));
    float relief = (0.4 + bed.z * 0.6) * (1.0 - slump) * (1.0-joint*.6);
    vec3 gradient = en.y < -1100.0 ? vec3(-1.0,1.0/coastExag,-0.7)
      : vec3(0.0,1.0/coastExag,-dip-en.y*dipChange);
    vec3 bedUp = normalize(gradient-normal*dot(normal,gradient)+vec3(0.0,0.0001,0.0));
    normal = normalize(normal + bedUp * (top * 0.65 - under * 0.27) * relief * w.y);
    vec3 beds = vec3(0.30,0.26,0.22) * (0.94 + warp * 0.08) * (0.94 + grain * 0.10);
    float parting = (1.0 - smoothstep(0.015,0.045+aa,bed.x)) * step(0.62,bed.z) * relief;
    beds *= 1.0 - under * relief * 0.13 - parting * 0.10 - joint * 0.22;
    // Only three authored, unequal seam levels. Their thin traces pinch out and disappear in slumps.
    float along = en.x * 0.57 - en.y * 0.82;
    float coalStrata = strata + (en.y < -1100.0 ? 0.0 : 450.0);
    float c0 = (1.0-smoothstep(0.09,0.20+span,abs(coalStrata-235.0)))
      * smoothstep(0.25,0.66,vnoise(vec2(along*.035,3.7)));
    float c1 = (1.0-smoothstep(0.07,0.17+span,abs(coalStrata-277.0)))
      * smoothstep(0.30,0.70,vnoise(vec2(along*.028,8.1)));
    float c2 = (1.0-smoothstep(0.10,0.23+span,abs(coalStrata-326.0)))
      * smoothstep(0.23,0.65,vnoise(vec2(along*.041,12.4)));
    float coal = max(c0,max(c1,c2)) * (1.0-slump) / (1.0+span*1.5);
    beds = mix(beds,vec3(0.028,0.029,0.028),coal * 0.85);
    albedo = mix(albedo,beds,w.y);

  }
  if (w.z > 0.001) {
    float gully = vnoise(vec2(en.y * 0.45 + warp * 2.0, h * 0.045));
    vec3 broken = mix(vec3(0.19,0.165,0.15),vec3(0.32,0.24,0.19),warp) * (0.72 + gully * 0.42);
    float tongue = smoothstep(0.64,0.82,gully) * (1.0-smoothstep(0.3,0.8,vCoast.z));
    broken = mix(broken,vec3(0.12,0.17,0.055),tongue);
    albedo = mix(albedo,broken * (0.88+grain*0.2),w.z);
    normal = normalize(normal + vec3(0.0,0.04,(gully-.5)*.19)*w.z);
  }
  if (w.w > 0.001) {
    float wet = 1.0 - smoothstep(0.18, 1.1, h);
    vec3 sand = mix(vec3(0.55,0.48,0.365),vec3(0.245,0.22,0.18),wet);
    float sandGrain = vnoise(en * 4.3);
    // Height contours track the measured water edge: sparse broken tide lines, not cross-beach smears.
    float strandHeight = h + (vnoise(en * 0.11)-0.5)*0.05;
    float strandDistance = min(abs(strandHeight-0.30),abs(strandHeight-0.78));
    float strandPixel = coastPixel.y / coastExag;
    float strand = (1.0-smoothstep(0.015,0.045+strandPixel,strandDistance))
      * smoothstep(0.35,0.70,vnoise(en*.045)) * min(1.0,0.045/max(strandPixel,0.01));
    float toePatch = smoothstep(1.5,2.8,h) * smoothstep(.61,.84,vnoise(en*.28 + warp));
    sand = mix(sand,vec3(0.07,0.068,0.057),strand * 0.40 + toePatch * 0.22);
    float gravel = south * smoothstep(.57,.75,sandGrain);
    sand = mix(sand,vec3(0.18,0.17,0.155),gravel*.55);
#ifdef QUARRY
    sand = mix(vec3(.79,.765,.695),vec3(.89,.87,.81),sandGrain);
#endif
    albedo = mix(albedo,sand*(0.94+sandGrain*.12),w.w);
  }
#endif
  if (w.y > 0.1 && en.y < -1200.0 && en.x > 560.0 && en.x < 710.0) {
    vec3 rock = albedo;
    for (int i=0; i<5; i++) {
      vec4 anchor = coastRecessAnchor[i];
      coastRecess(en,h,anchor.xy,anchor.z,vec2(anchor.w,coastRecessRise[i]),float(i),distance,rock,normal);
    }
    albedo = mix(albedo,rock,coastOn);
  }
#endif
}
#endif
`;

const ROAD_CUT_PARS = /* glsl */ `
/* MODERN_ROAD_CUT_BEGIN */
uniform highp sampler2DArray tRoadCut;
uniform vec4 roadCutLayout;
uniform vec4 roadCutRect;
uniform float roadCuts;
vec4 cutPixel(int pixel){
  int side=int(roadCutLayout.w),pageSize=side*side,layer=pixel/pageSize,at=pixel-layer*pageSize;
  return texelFetch(tRoadCut,ivec3(at%side,at/side,int(roadCutLayout.z)+layer),0);
}
/* MODERN_ROAD_CUT_END */
`;
const ROAD_CUT_FRAG = /* glsl */ `
/* MODERN_ROAD_CUT_BEGIN */
bool roadCutDiscard=false;
if (roadCuts > 0.5) {
  ivec2 cell=ivec2(floor(vWorld.xz-roadCutRect.xy)),dims=ivec2(roadCutLayout.xy);
  if(min(cell.x,cell.y)>=0 && cell.x<dims.x && cell.y<dims.y){
    int cols=(dims.x+15)/16,head=(cell.y/16)*cols+cell.x/16;
    int block=int(cutPixel(head).r);
    if(block>=0){
      vec4 record=cutPixel(block+(cell.y%16)*16+cell.x%16);
      int offset=int(record.r),count=int(record.g);float lowest=1e20;
      for(int i=0;i<count;i++){
        int ix=offset+i;vec4 ids=cutPixel(ix/4);int refId=int(ids[ix%4]);
        int vertex=refId/3,order=refId%3;
        vec4 p0=cutPixel(vertex),p1=cutPixel(vertex+1),p2=cutPixel(vertex+2);
        vec3 p3=vec3(p0.w,p1.w,p2.w);
        vec3 a=order==1?p2.xyz:order==2?p1.xyz:p0.xyz;
        vec3 b=order==2?p3:p1.xyz,c=order==1?p3:p2.xyz;
        vec2 ab=b.xz-a.xz,ac=c.xz-a.xz,p=vWorld.xz-a.xz;float det=ab.x*ac.y-ab.y*ac.x;
        if(abs(det)<1e-8)continue;
        float u=(p.x*ac.y-p.y*ac.x)/det,v=(ab.x*p.y-ab.y*p.x)/det;
        if(u>=0.0&&v>=0.0&&u+v<=1.0)lowest=min(lowest,a.y+u*(b.y-a.y)+v*(c.y-a.y));
      }
      if(vWorld.y>lowest-.035)roadCutDiscard=true;
    }
  }
}
/* MODERN_ROAD_CUT_END */
`;

export const TERRAIN_FRAG = /* glsl */ `
#ifdef AIRPORT
// Point Tupper airport markings, shaded on the land itself so they cannot float above a changing LOD.
// Only tiles that overlap the airport site compile this (terrain.ts sets AIRPORT); other programs are unchanged.
uniform vec4 airportFrame; // threshold world xz, unit direction world xz
uniform vec2 airportSize; // length, width; zero outside Point Tupper
uniform vec4 airportDrag; // start, finish, lane centre, lane half-width
float airportBox(vec2 p, vec2 c, vec2 h) { return 1.0-step(0.0,max(abs(p.x-c.x)-h.x,abs(p.y-c.y)-h.y)); }
float airportDigit(vec2 p,float digit){
  // Seven straight strokes. Local x across the runway, y along the reading direction.
  float a=airportBox(p,vec2(0.,8.),vec2(1.6,.35));
  float g=airportBox(p,vec2(0.,4.),vec2(1.6,.35));
  float d=airportBox(p,vec2(0.,0.),vec2(1.6,.35));
  float b=airportBox(p,vec2(1.6,6.),vec2(.35,2.));
  float c=airportBox(p,vec2(1.6,2.),vec2(.35,2.));
  float e=airportBox(p,vec2(-1.6,2.),vec2(.35,2.));
  float f=airportBox(p,vec2(-1.6,6.),vec2(.35,2.));
  return digit<1.5?max(b,c):digit<2.5?max(max(max(a,b),g),max(e,d)):max(max(max(a,b),c),max(max(f,g),d));
}
float airportPaint(vec2 world){
  if(airportSize.x<=0.)return 0.;
  vec2 d=world-airportFrame.xy,u=airportFrame.zw;
  float along=dot(d,u),across=dot(d,vec2(-u.y,u.x));
  if(along<0.||along>airportSize.x||abs(across)>airportSize.y*.5)return 0.;
  float end=min(along,airportSize.x-along);
  float edge=step(airportSize.y*.5-.65,abs(across));
  float centre=(1.-step(.45,abs(across)))*step(90.,end)*(1.-step(30.,mod(along,60.)));
  float bars=step(6.,end)*(1.-step(30.,end))*step(3.,abs(across))*(1.-step(18.,abs(across)))*(1.-step(1.8,mod(abs(across)-3.,3.)));
  bool west=along<airportSize.x*.5;
  vec2 p=vec2(west?across:-across,end-48.);
  float nums=max(airportDigit(p-vec2(-3.3,0.),west?1.:2.),airportDigit(p-vec2(3.3,0.),west?1.:9.));
  return max(max(edge,centre),max(bars,nums));
}
#endif
#include <common>
#include <packing>
#include <logdepthbuf_pars_fragment>
${COMMON}
${SUN_SHADOW}
${GROUND_COLOR}
${COAST_SURFACE}
#if !defined(LOW) && !defined(MIRROR)
uniform vec3 grassFocus;   // camera xz and local grass shade strength; zero when off
#endif
${ROAD_CUT_PARS}
/* MODERN_ROAD_PAINT_BEGIN */
// The road field is horizontal. Limit colour, keeping road occupancy/water logic unchanged.
bool roadPaintOnGrade(float grade) { return grade <= 0.70020754; } // tan(35 degrees)
/* MODERN_ROAD_PAINT_END */
uniform sampler2D tNormal;   // RG normal xz, B canopy height / 51 m, A ground slope
uniform sampler2D tCover;    // R red-turning share, G yellow-turning share, B class
uniform sampler2D tRoad;     // R distance to the road centreline (signed about roadZero when baked so), G half width / 12.75 m, B kind (1-5)
uniform float roadZero;      // 0 for the old unsigned field, 128/255 for the signed one
uniform sampler2D tBrook;    // RG vector to a brook's centre line in world x and z (128/255 is zero, 0.1 m a step), B half width / 5.1 m, A direction of flow
uniform float brook;         // 1 when this tile has a brook field
uniform vec4 hideQuad;       // 1 hides a quarter of the tile (NW, NE, SW, SE) that finer tiles draw instead
#ifdef MIRROR
uniform float sourceHull;
uniform vec2 mirrorFocus;
#define hull mix(sourceHull, 1.0, smoothstep(280.0, 330.0, length(vWorld.xz - mirrorFocus)))
#else
uniform float hull;
#endif
// 1: this tile shows forest as a raised surface; 0: single trees stand on it
uniform vec4 coverRect;      // xmin, zmin, 1/width, 1/depth in world units
uniform float texel;         // metres per sample of this tile
/* MODERN_ROAD_PAINT_BEGIN */
// Recover the signed distance at a grid point from the local road plane.
// The two neighbours inside the cell are already in hand. Read the two
// opposite ones. Keep the shared tile border and any break in the plane.
float roadCorner(vec4 q, vec4 x, vec4 y, ivec2 at, int dx, int dy) {
  float flags = floor(q.b * 255.0 + 0.5), kind = mod(flags, 16.0);
  if (mod(flags, 32.0) >= 16.0 || !(kind == 1.0 || kind == 2.0 || kind >= 14.0)) return q.r;
  if (x.b != q.b || y.b != q.b) return q.r;
  if (at.x == 0 || at.y == 0 || at.x == 256 || at.y == 256) return q.r;
  vec4 u = texelFetch(tRoad, at + ivec2(dx, 0), 0);
  vec4 v = texelFetch(tRoad, at + ivec2(0, dy), 0);
  if (u.b != q.b || v.b != q.b) return q.r;
  float ex = (x.r + u.r - 2.0 * q.r) * 255.0;
  float ey = (y.r + v.r - 2.0 * q.r) * 255.0;
  // The field rounds to decimetres. Fit only within the rounding interval.
  if (max(abs(ex), abs(ey)) > 1.1) return q.r;
  return q.r + (ex + ey) * (0.2 / 255.0);
}
/* MODERN_ROAD_PAINT_END */
varying vec2 vUv;
varying vec3 vWorld;
varying float vGround;
#ifdef QUARRY
uniform sampler2D quarryLakeAtlas;
uniform mat4 projectionMatrix;
uniform vec4 quarryViewport; // actual draw viewport, including render targets
varying float vQuarryWaterDrop;
uniform vec4 quarryLakeGrid; // world xz origin, grid width, cell size
uniform vec2 quarryLakeAtlasSize;
uniform vec2 quarryLakeExtra; // coverage length and row count; boundary records follow it in atlas alpha
uniform vec2 quarryLakePlanes; // actual drawn planes, including their 0.18 m offset
uniform vec2 quarryLakeVisible;
float quarryLakeBits(vec2 p){
  vec2 cell=floor((p-quarryLakeGrid.xy)/quarryLakeGrid.w);
  float index=cell.y*quarryLakeGrid.z+cell.x;
  if(cell.x<0.0||cell.x>=quarryLakeGrid.z||cell.y<0.0||index>=quarryLakeExtra.x)return 0.0;
  ivec2 pixel=ivec2(int(mod(index,quarryLakeAtlasSize.x)),int(quarryLakeAtlasSize.y-1.0-floor(index/quarryLakeAtlasSize.x)));
  // WebGL2 texel fetch ignores the sign atlas's anisotropic colour filtering and mipmaps.
  return floor(texelFetch(quarryLakeAtlas,pixel,0).a*255.0+.5)-240.0;
}
float quarryLakeId(vec2 p){return mod(quarryLakeBits(p),4.0);}
// Alpha nibbles keep the existing opaque sign RGB intact; no extra texture or draw.
float quarryNibble(float index){
  ivec2 pixel=ivec2(int(mod(index,quarryLakeAtlasSize.x)),int(quarryLakeAtlasSize.y-1.0-floor(index/quarryLakeAtlasSize.x)));
  return floor(texelFetch(quarryLakeAtlas,pixel,0).a*255.0+.5)-240.0;
}
uint quarryWord(float at,int count){uint value=0u;for(int j=0;j<8;j++){if(j>=count)break;value|=uint(quarryNibble(at+float(j)))<<uint(j*4);}return value;}
float quarryFloat(float at){return uintBitsToFloat(quarryWord(at,8));}
bool quarryLakeBoundaryHit(vec2 p,int lake){
  float row=floor((p.y-quarryLakeGrid.y)/quarryLakeGrid.w);if(row<0.0||row>=quarryLakeExtra.y)return false;
  float head=quarryLakeExtra.x+(row*2.0+float(lake))*8.0,at=float(quarryWord(head,6));int count=int(quarryWord(head+6.0,2)),winding=0;
  for(int j=0;j<255;j++){
    if(j>=count)break;float base=at+float(j)*32.0;
    float az=quarryFloat(base+8.0),bz=quarryFloat(base+24.0);
    if((az>p.y)==(bz>p.y))continue;
    float ax=quarryFloat(base),bx=quarryFloat(base+16.0);
    float crossing=(bx-ax)*(p.y-az)/(bz-az);
    if(p.x-ax<crossing)winding+=bz>az?1:-1;
  }
  return winding!=0;
}
// Use the actual pixel, not interpolated surveyed heights. At grazing angles,
// subtracting their nearly equal Float32 values shifts the sheet hit by centimetres.
vec3 quarryViewRay(){
  vec2 ndc=(gl_FragCoord.xy-quarryViewport.xy)/quarryViewport.zw*2.0-1.0;
  vec2 xy=(ndc+vec2(projectionMatrix[2][0],projectionMatrix[2][1]))/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  return transpose(mat3(viewMatrix))*vec3(xy,-1.0);
}
bool quarryWaterBacked(vec3 p){
  if(p.x<quarryBox.x||p.x>quarryBox.z||p.z<quarryBox.y||p.z>quarryBox.w)return false;
  vec3 ray=quarryViewRay();
  if(abs(ray.y)<.000001)return false;
  for(int i=0;i<2;i++){
    if((i==0?quarryLakeVisible.x:quarryLakeVisible.y)<.5)continue;
    float plane=i==0?quarryLakePlanes.x:quarryLakePlanes.y;
    float level=seaLevel+(plane-.18-seaLevel)/coastExag;
    // Each pool clips its own returns, viewed from above its real plane.
    if(cameraPosition.y<=plane||abs(100.0*vCoast.z-level)>.02)continue;
    float t=(plane-cameraPosition.y)/ray.y;
    if(t<=0.0)continue;
    vec2 hit=cameraPosition.xz+ray.xz*t;
    float id=float(i+1),back=quarryLakeId(hit);
    // Exposed bank remains. Higher survey returns are removed only inside this same lake,
    // with a real sheet triangle behind their screen ray.
    bool covered=abs(back-id)<.1||(back>2.5&&quarryLakeBoundaryHit(hit,i));
    if(covered&&(p.y<plane||p.y<vGround-vQuarryWaterDrop-.01))return true;
  }
  return false;
}
#endif

// Crowns: each tree is a cell of a jittered grid. Returns the cell id (xy) and the distance to its centre (z);
// off is the vector from the pixel to the crown centre.
// One pothole at most in each 3 m cell, from an integer hash. web/src/defects.ts has the same maths for the wheels.
float pothole(vec2 p, float density) {
  vec2 c = floor(p / 3.0);
  uint h = (uint(int(c.x)) * 73856093u) ^ (uint(int(c.y)) * 19349663u);
  h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15;
  float r1 = float(h & 255u) / 255.0, r2 = float((h >> 8) & 255u) / 255.0, r3 = float((h >> 16) & 255u) / 255.0, r4 = float(h >> 24) / 255.0;
  if (r1 >= density) return 0.0;
  vec2 pc = (c + 0.22 + 0.56 * vec2(r2, r3)) * 3.0;
  float radius = 0.25 + 0.4 * r4, d = length(p - pc);
  if (d >= radius) return 0.0;
  return (0.05 + 0.09 * r2) * min(1.0, (1.0 - d / radius) * 2.2);
}

#ifdef ROAD_PAVEMENT
// A road sample's flag byte as one road: the rough bit (rough-roads.ts, 128 on gravel and tracks) marks a stretch of the
// same road, so it must not count as a seam where a stretch starts or ends.
float roadCode(float b) {
  float f = floor(b * 255.0 + 0.5), k = mod(f, 16.0);
  return k > 2.5 && k < 4.5 && f >= 128.0 ? f - 128.0 : f;
}
// A rough stretch (rough-roads.ts). Survey, 21 Nov 2026: brown packed earth and loose stone, not grey gravel; two wet
// ruts a car's width apart (RUT), a ridge of stone and dead grass between them, and dead grass and brush right up to
// the ruts. A wide gravel road worn back to a two-track keeps only TWO_TRACK metres either side of its centre line;
// beyond that the paint is verge, although the wheels can still drive it.
vec3 roughVerge(vec2 p, float speck) {
  float n = vnoise(p * 0.7);
  vec3 grass = mix(vec3(0.340, 0.270, 0.140), vec3(0.215, 0.180, 0.085), n) * (0.8 + 0.4 * speck);
  return mix(grass, vec3(0.120, 0.085, 0.055), smoothstep(0.62, 0.8, vnoise(p * 0.31 + 4.0)) * 0.7);   // soft mud patches
}
vec3 roughLane(vec3 gravel, float rdist, float rhalf, vec2 p, float grit, float speck) {
  vec3 earth = mix(vec3(0.180, 0.132, 0.085), vec3(0.265, 0.195, 0.125), grit) * (0.8 + 0.4 * speck);
  vec3 lane = mix(earth, gravel * vec3(1.0, 0.95, 0.86), 0.35 * smoothstep(0.4, 0.8, vnoise(p * 0.23)));
  // Wet orange clay where the stone has washed off.
  lane = mix(lane, mix(vec3(0.235, 0.135, 0.068), vec3(0.300, 0.180, 0.092), grit), smoothstep(0.55, 0.78, vnoise(p * 0.17 + 9.0)) * 0.8);
  // Wet ruts: dark brown mud, glossy in places, a little wider where the road is worse.
  vec3 mud = mix(vec3(0.088, 0.062, 0.040), vec3(0.140, 0.098, 0.062), grit) * (1.0 - 0.3 * smoothstep(0.35, 0.75, vnoise(p * 0.45)));
  float rut = smoothstep(0.55 + 0.12 * vnoise(p * 0.9), 0.16, abs(rdist - 0.8));
  lane = mix(lane, mud, rut * 0.92);
  // The centre ridge: dead grass and stone, broken by bare patches.
  vec3 ridge = mix(vec3(0.215, 0.185, 0.100), vec3(0.135, 0.145, 0.060), speck);
  lane = mix(lane, ridge, smoothstep(0.42, 0.12, rdist) * (0.45 + 0.4 * vnoise(p * 0.6)));
  // The worn lane ends in a ragged line of dead grass (rough-roads.ts TWO_TRACK = 1.75 m).
  float edge = min(rhalf, 1.75) + (vnoise(p * 0.5) - 0.5) * 0.5;
  return mix(lane, roughVerge(p, speck), smoothstep(edge - 0.15, edge + 0.25, rdist));
}
#endif
vec3 crownCell(vec2 p, out vec2 off) {
  vec2 g = floor(p), f = fract(p);
  float md = 8.0;
  vec2 id = g;
  off = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 c = g + o;
    vec2 r = o + vec2(hash(c), hash(c + 31.7)) - f;
    float d = dot(r, r);
    if (d < md) { md = d; id = c; off = r; }
  }
  return vec3(id, sqrt(md));
}

vec3 leafColor(float r, float v, float turned, float dull, float red, float yel) {
  vec3 conifer = mix(vec3(0.020, 0.050, 0.028), vec3(0.040, 0.085, 0.035), v);
  vec3 lateGreen = mix(vec3(0.090, 0.130, 0.030), vec3(0.150, 0.170, 0.040), v);
  vec3 redC = mix(vec3(0.230, 0.040, 0.020), vec3(0.400, 0.130, 0.028), v);
  vec3 yelC = mix(vec3(0.330, 0.200, 0.035), vec3(0.470, 0.330, 0.060), v);
  vec3 brown = vec3(0.150, 0.095, 0.050);
  vec3 c = conifer;
  if (r < red) c = turned < 0.82 ? mix(redC, brown, step(0.86, dull)) : lateGreen;
  else if (r < red + yel) c = turned < 0.78 ? mix(yelC, brown, step(0.90, dull)) : lateGreen;
  return c;
}

// Far forest colours: conifer, red-turning and yellow-turning crowns seen together.
const vec3 FAR_CONIFER = vec3(0.030, 0.068, 0.032);
const vec3 FAR_RED = vec3(0.2676, 0.0967, 0.0285);   // mix(late green, red, 0.82)
const vec3 FAR_YELLOW = vec3(0.3306, 0.2358, 0.0467); // mix(late green, yellow, 0.78)
// Crowns shade each other and the gaps between them. From a distance this keeps a forest darker than a field,
// as in the dash cam, where the old 0.80 left turned stands as light as dry grass.
const float FAR_SHADE = 0.60;
// Canopy palette for one cover sample: stand shares for forest (classes 1 and 9), yard/fence shares for other
// known classes, or the regional noise fallback outside the cover image (fading over 150 m inside its edge).
vec2 coverShares(vec2 at, float hardwood) {
  vec2 uv = (at - coverRect.xy) * coverRect.zw;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec2 fallback = vec2(0.45, 0.55) * hardwood;
  if (inside < 0.5) return fallback;
  vec4 c = textureLod(tCover, uv, 0.0);
  float k = floor(c.b * 255.0 + 0.5);
  if (k < 0.5) return fallback;
  vec2 edge = min(uv, 1.0 - uv) / coverRect.zw;
  float w = smoothstep(0.0, 150.0, min(edge.x, edge.y));
#ifdef GROUND_CLASSES
  vec2 pal = (k > 1.5 && k != 9.0) ? vec2(0.30, 0.40) : c.rg * (255.0 / 250.0);
#else
  vec2 pal = k > 1.5 ? vec2(0.30, 0.40) : c.rg * (255.0 / 250.0);
#endif
  return mix(fallback, pal, w);
}
// Blend canopy shares across a 16 m jittered lattice so neither stand polygons nor overhanging canopy
// over field/yard boundaries show a hard colour step. Only called on canopy pixels (tree > 0.001).
vec2 canopyShares(vec2 world, float hardwood) {
  vec2 jitter = (vec2(vnoise(world * 0.045), vnoise(world * 0.045 + 31.7)) - 0.5) * 18.0;
  vec2 q = (world + jitter) / 16.0;
  vec2 q0 = floor(q), f = q - q0;
  f = f * f * (3.0 - 2.0 * f);
  vec2 s00 = coverShares(q0 * 16.0, hardwood);
  vec2 s10 = coverShares((q0 + vec2(1.0, 0.0)) * 16.0, hardwood);
  vec2 s01 = coverShares((q0 + vec2(0.0, 1.0)) * 16.0, hardwood);
  vec2 s11 = coverShares((q0 + vec2(1.0, 1.0)) * 16.0, hardwood);
  return mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
}
// A forest too far for single crowns. Within a stand, hardwood clumps of about 6-17 m stand among the conifers
// in the blended shares, with soft shade between crown groups. Where a pixel is wider than the clumps they fade
// to the stand's mean.
vec3 farForest(vec2 p, float red, float yel, vec2 footprint) {
  float con = max(1.0 - red - yel, 0.0);
  vec3 plain = (FAR_CONIFER * con + FAR_RED * red + FAR_YELLOW * yel) * FAR_SHADE * (0.9 + 0.2 * vnoise(p * 0.02));
  // Clumps are soft noise, so they may fade by the pixel's mean size rather than its long side.
  float detail = 1.0 - smoothstep(4.0, 12.0, sqrt(footprint.x * footprint.y));
  if (detail <= 0.0) return plain;
  float clump = smoothstep(0.22, 0.78, 0.65 * vnoise(p * 0.06) + 0.35 * vnoise(p * 0.17 + 5.3));
  float hardwood = smoothstep(con - 0.1, con + 0.1, clump);
  float redShare = red / max(red + yel, 0.001);
  vec3 turned = mix(FAR_YELLOW, FAR_RED, smoothstep(0.9 - redShare, 1.1 - redShare, vnoise(p * 0.09 + 17.0)));
  float shade = 0.55 + 0.9 * vnoise(p * 0.21 + 9.1);
  return mix(plain, mix(FAR_CONIFER, turned, hardwood) * shade * FAR_SHADE, detail);
}

vec3 treeColor(vec2 p, vec2 world, float big, float dist, vec2 footprint) {
  // Crown cells near; crown groups or their mean where one pixel holds many crowns.
  // Land with no stand record gets stands of about 250 m from the regional shares.
  vec2 shares = canopyShares(world, smoothstep(0.36, 0.60, big));
  float red = shares.x, yel = shares.y;
#if defined(MIRROR)
  // Keep crown cells as long as the main view. Early averaging reads as bare land across water.
  float far = clamp(smoothstep(200.0, 1400.0, dist) + step(6.0, texel), 0.0, 1.0);
#elif defined(LOW)
  float far = clamp(smoothstep(50.0, 200.0, dist) + step(3.0, texel), 0.0, 1.0);
#else
  float far = clamp(smoothstep(200.0, 1400.0, dist) + step(6.0, texel), 0.0, 1.0);
#endif
#ifndef MIRROR
  // Crowns 5.5 m apart need about four pixels each. Finer, they shimmer into speckles and streaks on a far slope.
  // The reflection is drawn at half size, so its pixels are twice as wide; it keeps the distance rule alone.
  far = max(far, smoothstep(0.7, 1.5, footprint.y));
#endif
  vec3 avg = farForest(p, red, yel, footprint);
  if (far > 0.999) return avg;
  vec2 off;
  vec3 cell = crownCell(p / 5.5, off);
  vec2 id = cell.xy;
  vec3 c = leafColor(hash(id), hash(id + 17.3), hash(id + 71.9), hash(id + 5.5), red, yel);
  // A crown is a dome: darker at its rim, brighter on the side that faces the sun.
  float rim = 1.0 - 0.5 * smoothstep(0.22, 0.72, cell.z);
  float side = 1.0 + 0.35 * dot(normalize(-off + 1e-4), normalize(sunDir.xz + 1e-4)) * smoothstep(0.05, 0.5, cell.z);
  c *= rim * side * (0.85 + 0.3 * vnoise(p * 1.3));
  // Crowns in a forest's raised surface shade one another: 0.75 brings their mean (about 0.80) to FAR_SHADE, so the
  // fade to the far colour leaves no band, and nearly half the clump colour keeps one bright crown from standing
  // out against dark conifers as a block.
  return mix(mix(c * 0.75, avg, 0.45), avg, far);
}

// A brook: shallow tea-brown water over stones. The pattern runs downstream; where the bed falls fast it breaks white.
// mid is 0 at the water's edge and 1 in the middle; fall is the slope of the bed along the flow (1 = one in four);
// light is what falls on the bed.
vec3 brookColor(vec3 world, vec3 cam, vec2 flow, float mid, float fall, vec3 light) {
  vec2 p = world.xz, across = vec2(-flow.y, flow.x);
  vec3 v = normalize(cam - world);
  vec3 bed = mix(vec3(0.060, 0.050, 0.036), vec3(0.120, 0.104, 0.080), vnoise(p * 3.7)) * (0.75 + 0.5 * vnoise(p * 13.0));
  vec3 body = mix(bed, vec3(0.030, 0.023, 0.013), smoothstep(0.0, 0.9, mid) * 0.8) * light;
#ifdef LOW
  return mix(body, skyAt(reflect(-v, vec3(0.0, 1.0, 0.0))) * 0.5, 0.2);
#else
  vec2 q = vec2(dot(p, across), dot(p, flow) - time * (0.45 + 1.8 * fall));
  float rip = 0.6 * vnoise(q * vec2(6.0, 1.1)) + 0.4 * vnoise(q * vec2(13.0, 2.4) + 7.0);
  float tilt = (rip - 0.5) * (0.30 + 0.5 * fall);
  vec3 n = normalize(vec3(across.x * tilt, 1.0, across.y * tilt));
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  // Banks and trees stand over a brook, so it mirrors only part of the sky.
  vec3 col = mix(body, skyAt(r) * 0.55, fres * 0.7) + sunColor * pow(max(dot(r, sunDir), 0.0), 160.0) * 0.35;
  // White water where it runs fast: thin streaks that move with the flow.
  float riffle = smoothstep(0.72, 0.92, rip) * smoothstep(0.16, 0.55, fall) * (0.35 + 0.65 * mid);
  return mix(col, vec3(0.42, 0.44, 0.42) * (0.3 + 0.7 * clamp(light.g, 0.15, 1.0)), riffle * 0.5);
#endif
}

void main() {
#if defined(COAST_SHORE) && !defined(LOW)
  // Derivatives must precede the material branches and quadrant discard, including in the mirror.
  coastPixel = fwidth(vec3(vWorld.x, vGround, vWorld.z));
#endif
/* MODERN_ROAD_PAINT_BEGIN */
  // Use the rendered face, not the smoothed lighting normal or the clamped DTM slope.
  // Derivatives precede all quadrant/material discards, including the mirror pass.
  vec3 roadFace = cross(dFdx(vWorld), dFdy(vWorld));
  float roadGrade = length(roadFace.xz) / max(abs(roadFace.y), 0.000001);
  float roadPaint = roadPaintOnGrade(roadGrade) ? 1.0 : 0.0;
/* MODERN_ROAD_PAINT_END */
#if defined(SEA_WATER) && !defined(LOW) && !defined(MIRROR)
  float waterFootprint = max(length(dFdx(vWorld.xz)), length(dFdy(vWorld.xz))), groundEdge = fwidth(vGround);
#endif
  // A pixel's size on the land, in metres, taken before any discard: its short side (x) and long side (y).
  // Far crowns fade by it. On a far slope seen low, the long side is many times the short one.
  float footprintX = length(dFdx(vWorld.xz)), footprintY = length(dFdy(vWorld.xz));
  vec2 landFootprint = vec2(min(footprintX, footprintY), max(footprintX, footprintY));
#ifdef QUARRY
  // The plane bounds ordinary clipping; higher survey noise needs a water-backed footprint too.
  if(vCoast.z>0.0 && quarryWaterBacked(vWorld))discard;
#ifdef MIRROR
  if(vWorld.x>=quarryBox.x&&vWorld.x<=quarryBox.z&&vWorld.z>=quarryBox.y&&vWorld.z<=quarryBox.w&&vGround<quarryReflectionLevel)discard;
#endif
#endif
  float quarter = step(0.5, vUv.x) + 2.0 * step(0.5, vUv.y);
  if ((quarter < 0.5 ? hideQuad.x : quarter < 1.5 ? hideQuad.y : quarter < 2.5 ? hideQuad.z : hideQuad.w) > 0.5) discard;
  #include <logdepthbuf_fragment>
  ${ROAD_CUT_FRAG}
  vec2 tuv = (vUv * 256.0 + 0.5) / 257.0;
  vec4 nm = texture2D(tNormal, tuv);
  vec2 nxz = nm.xy * 2.0 - 1.0;
  vec3 n = normalize(vec3(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y));
  float canopy = nm.b * 51.0;
  float slope = nm.a;
  float dist = length(cameraPosition - vWorld);

  vec2 cuv = vec2((vWorld.x - coverRect.x) * coverRect.z, (vWorld.z - coverRect.y) * coverRect.w);
  float inCover = step(0.0, cuv.x) * step(cuv.x, 1.0) * step(0.0, cuv.y) * step(cuv.y, 1.0);
  vec4 cov = texture2D(tCover, cuv);
  float cls = floor(cov.b * 255.0 + 0.5) * inCover;
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
  // The raised bank at the beach and the marsh east of the bridge. Same boundaries as Terrain.coverAt.
  if (cls == 4.0) {
    float bank = vWorld.z + 3483.0 - 0.117 * (vWorld.x + 980.0);
    if (vWorld.x >= -986.0 && vWorld.x <= -900.0 && bank >= -13.0 && bank <= 5.0) cls = 5.0;
    if (vWorld.z > -3268.0 && vWorld.z < -3108.0 && vWorld.x > 526.0 - 0.27 * (vWorld.z + 3195.0) && vWorld.x < 660.0) {
      float creek = vWorld.x - 634.0 - 0.31 * min(vWorld.z + 3170.0, 0.0) + 0.29 * max(vWorld.z + 3170.0, 0.0);
      if (vWorld.z < -3176.0 || abs(creek) > 9.0) cls = 8.0;
    }
    // Cameron's Pond. Along and across the old rail bed, as in Terrain.coverAt.
    if (vWorld.z > -2430.0 && vWorld.z < -1980.0 && vWorld.x > 140.0 && vWorld.x < 425.0) {
      vec2 delta = vWorld.xz - vec2(343.435, -2243.319);
      float along = dot(delta, vec2(.458, -.889)), across = dot(delta, vec2(.889, .458));
      if (along > 5.0 && along < 137.0 && across < 5.0 && across > -7.0 - .84 * max(along - 54.0, 0.0)) {
        cls = along > 60.0 && across > -min(22.0, 6.0 + .4 * (along - 60.0)) ? 3.0 : 8.0;
      }
      if (along > -262.0 && along < -3.0 + min(39.0, .42 * max(0.0, -across - 25.0)) && across < 5.0) {
        float width = 21.0 + .12 * (along + 262.0) + .64 * max(0.0, along + 110.0) + 1.85 * max(0.0, along + 77.0);
        if (across > -min(133.0, width) && length(vec2(across + 111.0, 2.2 * (along + 41.0))) > 14.0
            && length(vec2(across + 102.0, along - 10.0)) > 5.0) cls = 8.0;
      }
    }
  }
#endif
/* MODERN_ROAD_PAINT_END */
#ifdef GROUND_CLASSES
  if(cls==6.0||cls==8.0)canopy=0.0;
#endif
  vec2 p = vWorld.xz;
  float big = fbm(p * 0.004), mid = fbm(p * 0.03), fine = vnoise(p * 0.9);

  vec3 soil = vec3(0.150, 0.110, 0.075);
  vec3 albedo = groundColor(p, cls, big, mid, fine);
  albedo = mix(albedo, soil, smoothstep(0.55, 0.9, slope) * 0.7);
#ifdef GROUND_CLASSES
  if(cls==6.0)albedo=mix(albedo,vec3(.29,.29,.27)*(.8+.3*fine),smoothstep(.35,.75,slope));
#endif
  // Shingle and mud at the shore.
  albedo = mix(albedo, vec3(0.240, 0.210, 0.170), (1.0 - smoothstep(0.3, 1.4, vGround - seaLevel)) * step(canopy, 1.0));
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
  // Low salt grass in the tidal meadow.
  if (cls == 8.0 && cov.b * 255.0 < 4.5) {
    albedo = mix(vec3(0.083, 0.09, 0.026), vec3(0.221, 0.176, 0.057), 0.45 * mid + 0.35 * big + 0.2 * fine);
    albedo *= 0.83 + 0.34 * fine;
  }
  // The cut and the meadows at the Flyer have grass down to the creek.
  if (p.y > -2430.0 && p.y < -1970.0 && p.x > 133.0 && p.x < 420.0 && cls != 4.0 && cls != 3.0) {
    float marsh = 1.0 - smoothstep(.75, 1.72, vGround - seaLevel);
    vec3 rushes = mix(vec3(.095,.115,.036), vec3(.186,.191,.061), .45 * mid + .35 * big + .20 * fine);
    albedo = mix(albedo, rushes * (.77 + .44 * fine), marsh);
  }
#endif
/* MODERN_ROAD_PAINT_END */

#if defined(SEA_WATER) && !defined(LOW)
  // Wet shingle darkens below the last small lap; it dries gradually above the tide.
  float lap = 0.055 * sin(time * 1.35 + dot(p, vec2(0.18, 0.11)));
  float wet = (1.0 - smoothstep(0.12 + lap, 0.85, vGround - seaLevel)) * step(canopy, 1.0);
  albedo *= 1.0 - wet * 0.42;
#endif

#ifdef CAUSEWAY_RIPRAP
  vec3 baseLandN = n;
#endif
#ifdef COAST_SHORE
  coastSurface(p, vGround, fine, dist, albedo, n);
#endif

#ifdef QUARRY
  bool inQuarry=p.x>=quarryBox.x&&p.x<=quarryBox.z&&p.y>=quarryBox.y&&p.y<=quarryBox.w;
#endif
  // ---- roads: painted from a distance field, so they cannot float above or sink into the land ----
  // The road field is read by hand, four samples at a time. Inside one road the signed distance blends smoothly and
  // passes through zero at the centre line. Where two roads meet, or a road ends, the samples disagree; a plain
  // blend there would pass through zero too and paint a thin false road along the seam (it showed as a zigzag strip
  // beside real roads). So in that case the unsigned distances are blended instead.
  vec2 rf = vUv * 256.0, r0 = min(floor(rf), 255.0), rw = rf - r0;
  ivec2 ri = ivec2(r0);
  vec4 qa = texelFetch(tRoad, ri, 0), qb = texelFetch(tRoad, ri + ivec2(1, 0), 0);
  vec4 qc = texelFetch(tRoad, ri + ivec2(0, 1), 0), qd = texelFetch(tRoad, ri + ivec2(1, 1), 0);
/* MODERN_ROAD_PAINT_BEGIN */
  // The curbed drawing codes are 14 and 15. Leave decks and coarse land alone.
  // Decide per corner. A different road at the diagonal must not open a seam.
  if (roadZero > 0.0 && texel <= 2.0 && (qa.b > 0.0 || qb.b > 0.0 || qc.b > 0.0 || qd.b > 0.0)) {
    vec4 corners = vec4(roadCorner(qa, qb, qc, ri, -1, -1),
                        roadCorner(qb, qa, qd, ri + ivec2(1, 0), 1, -1),
                        roadCorner(qc, qd, qa, ri + ivec2(0, 1), -1, 1),
                        roadCorner(qd, qc, qb, ri + ivec2(1, 1), 1, 1));
    qa.r = corners.x; qb.r = corners.y; qc.r = corners.z; qd.r = corners.w;
  }
/* MODERN_ROAD_PAINT_END */
  // A sample with no road counts as far away.
  float sa = qa.b > 0.0 ? (qa.r - roadZero) * 25.5 : 13.0, sb = qb.b > 0.0 ? (qb.r - roadZero) * 25.5 : 13.0;
  float sc = qc.b > 0.0 ? (qc.r - roadZero) * 25.5 : 13.0, sd = qd.b > 0.0 ? (qd.r - roadZero) * 25.5 : 13.0;
#ifdef ROAD_PAVEMENT
  float ca = roadCode(qa.b), cb = roadCode(qb.b), cc = roadCode(qc.b), cd = roadCode(qd.b);
  bool oneRoad = qa.b > 0.0 && ca == cb && ca == cc && ca == cd && qa.g == qb.g && qa.g == qc.g && qa.g == qd.g
#else
  bool oneRoad = qa.b > 0.0 && qa.b == qb.b && qa.b == qc.b && qa.b == qd.b && qa.g == qb.g && qa.g == qc.g && qa.g == qd.g
#endif
    && max(max(abs(sa - sb), abs(sa - sc)), max(abs(sd - sb), abs(sd - sc))) < 1.6 * texel + 0.2;
  float rsigned = mix(mix(sa, sb, rw.x), mix(sc, sd, rw.x), rw.y);
  float rdist = oneRoad ? abs(rsigned) : mix(mix(abs(sa), abs(sb), rw.x), mix(abs(sc), abs(sd), rw.x), rw.y);
  // Kind and width are codes of the nearest sample, never blended.
  vec4 rk = rw.x < 0.5 ? (rw.y < 0.5 ? qa : qc) : (rw.y < 0.5 ? qb : qd);
  /* MODERN_ROAD_PAINT_BEGIN */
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
  /* MODERN_ROAD_PAINT_END */
#ifdef ROAD_PAVEMENT
  // Let the edge follow the painted taper.
  if (qa.b == qb.b && qa.b == qc.b && qa.b == qd.b && mod(ca, 16.0) == 1.0 && mod(ca, 128.0) >= 64.0) {
    rk.g = mix(mix(qa.g, qb.g, rw.x), mix(qc.g, qd.g, rw.x), rw.y);
  }
#endif
  float rhalf = rk.g * 12.75;
  float rflags = floor(rk.b * 255.0 + 0.5);
  float rkind = mod(rflags, 16.0);
/* MODERN_ROAD_PAINT_BEGIN */
  // Measured widths change in 5 cm steps. On a continuous paved road
  // a single step is not a junction. Keep the stripe through it.
  if (!oneRoad && roadZero > 0.0 && texel <= 2.0 && (rkind == 1.0 || rkind == 2.0) &&
      mod(rflags, 32.0) < 16.0 && rflags != 65.0 && qa.b == qb.b && qa.b == qc.b && qa.b == qd.b &&
      max(max(qa.g, qb.g), max(qc.g, qd.g)) - min(min(qa.g, qb.g), min(qc.g, qd.g)) <= 1.1 / 255.0) {
    float gx = sb - sa, gy = sc - sa;
    if (abs(sa + sd - sb - sc) < 0.22 && abs(sqrt(gx * gx + gy * gy) - texel) < 0.18) {
      oneRoad = true;
      rdist = abs(rsigned);
      rhalf = mix(mix(qa.g, qb.g, rw.x), mix(qc.g, qd.g, rw.x), rw.y) * 12.75;
    }
  }
/* MODERN_ROAD_PAINT_END */
#ifdef CAUSEWAY_RIPRAP
#ifndef SITE_GRAVEL
  // Highway 104 exact signed distance in tRoad.a (1..255, zero at 128, 0.15 m/step covering L8..L5; 0 outside repair span),
  // leaving tRoad.rgb (including parallel Railroad distance and half-width) untouched.
  if (qa.a > 0.0 && qb.a > 0.0 && qc.a > 0.0 && qd.a > 0.0 && mod(floor(rflags / 16.0), 2.0) < 0.5 && (rkind < 1.5 || (rkind > 2.5 && rkind < 4.5))) {
    float hwa = (qa.a - roadZero) * 38.25, hwb = (qb.a - roadZero) * 38.25;
    float hwc = (qc.a - roadZero) * 38.25, hwd = (qd.a - roadZero) * 38.25;
    float hwDist = abs(mix(mix(hwa, hwb, rw.x), mix(hwc, hwd, rw.x), rw.y));
    if (hwDist <= 3.70) {
      rkind = 1.0;
      rflags = 1.0;
      rhalf = 3.6;
      rdist = hwDist;
      oneRoad = true;
    } else if (rkind > 0.5 && rkind < 1.5) {
      rdist = max(rdist, hwDist);
    }
  }
#endif
#endif
#ifdef AIRPORT
  // Inside the runway rectangle the field is exact: sampled paint would stair-step its 0.9 degree
  // edges. rdist reaches rhalf at the true edge, so the road edge and its stripe follow the line.
  vec2 ad=vWorld.xz-airportFrame.xy;
  float aAlong=dot(ad,airportFrame.zw),aAcross=dot(ad,vec2(-airportFrame.w,airportFrame.z));
  float aEdge=abs(aAcross)-airportSize.y*.5;
  if(airportSize.x>0.&&aAlong>=0.&&aAlong<=airportSize.x&&aEdge<=0.){rkind=13.;rflags=13.;rhalf=2.;rdist=max(0.,aEdge+2.);}
#endif
#ifdef SITE_GRAVEL
  float gravelOverlay=0.0;
  // Independent coverage avoids mixing the yard's distance field with mapped track distances.
  // The RGBA texels are already fetched above; no extra texture, sampler or draw is needed.
#ifdef QUARRY
  if(inQuarry){
#endif
  float coverage=mix(mix(qa.a,qb.a,rw.x),mix(qc.a,qd.a,rw.x),rw.y);
  gravelOverlay=smoothstep(0.25,0.75,coverage);
  if(gravelOverlay>0.001){
    float grit=vnoise(p*3.1),speck=vnoise(p*23.0);
    vec3 stone=mix(vec3(0.200,0.180,0.150),vec3(0.300,0.270,0.230),grit)*(0.8+0.4*speck);
#ifdef QUARRY
    if(inQuarry)stone=vec3(.74,.72,.66)*(0.92+speck*.14);
#endif
    albedo=mix(albedo,stone,gravelOverlay);
  }
#ifdef QUARRY
  }
#endif
#endif
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
  // At a graded T, the through road ends at the interpolated zero
  // of the shoulder distance. Only the four samples of a marked cell
  // carry that distance. Keep the driving field and the outer verge.
  if (!oneRoad && (rkind == 2.0 || rkind == 3.0) && rk.a < 0.76) {
    vec4 lip = vec4(qa.a, qb.a, qc.a, qd.a);
    if (all(greaterThan(lip, vec4(0.24))) && all(lessThan(lip, vec4(0.76)))) {
      float edge = mix(mix(lip.x, lip.y, rw.x), mix(lip.z, lip.w, rw.x), rw.y);
      rkind = edge > 128.0 / 255.0 ? 3.0 : 2.0;
      rflags = rkind == 3.0 ? 3.0 : 130.0;
    }
  }
  // The Flyer Trail parking entrances meet a straight length of Highway 19.
  // Draw the edge at its surveyed offset through both openings. Choosing
  // asphalt or gravel at the nearest sample would step sideways a metre.
  if (p.y < -2267.0 && p.y > -2353.0 && (rflags == 65.0 || (rkind == 3.0 && abs(rhalf - 3.6) < 0.01))) {
    float west = (431.44 - p.x - 0.3476 * (p.y + 2310.0)) * 0.9445;
    if (west > 1.0 && west < 4.8) {
      rkind = 1.0;
      rflags = 1.0;
      rdist = west;
    }
  }
  // Shore Road is the only minor paved road in this strip. Use the existing faded asphalt finish.
  bool shoreAsphalt = rkind == 2.0 && p.x < 780.0 && p.y > -5406.9 && p.y < -3095.0;
  // Chisholm-MacLean turns north at the brook. Stop short of James MacDonald Road on the west.
  bool chisholm = rkind == 2.0 && p.x > 916.0 && p.x < 2418.0 && p.y > 5862.0 && p.y < 7324.0
    && (p.x > 1993.0 || p.y > 6840.0);
  if ((shoreAsphalt || chisholm) && rflags < 64.0) rflags += 128.0;
#endif
/* MODERN_ROAD_PAINT_END */
  float wash = step(32.0, mod(rflags, 64.0));   // washboard road
#ifdef ROAD_PAVEMENT
  // A rough stretch of gravel or track (rough-roads.ts, bit 128). On pavement the same bit means faded asphalt.
  float rough = rkind > 2.5 && rkind < 4.5 && rflags >= 128.0 ? 1.0 : 0.0;
#endif
  float onRoad = 0.0;
  if (rkind > 0.5 && rdist < 11.5) {
    float aa = max(fwidth(rdist), 0.02);
    float jump = oneRoad ? 0.0 : 1.0;   // no centre line and no ridges across a seam
    float paved = step(rkind, 2.5);
    onRoad = 1.0 - smoothstep(rhalf - aa, rhalf + aa, rdist);
    // A gravel shoulder beside pavement; a soft worn edge beside gravel and tracks.
    float shoulder = (1.0 - smoothstep(rhalf + mix(0.5, 1.3, paved), rhalf + mix(1.1, 1.9, paved) + aa, rdist)) * (1.0 - onRoad);
    float grit = vnoise(p * 3.1), speck = vnoise(p * 23.0);
    vec3 gravel = mix(vec3(0.200, 0.180, 0.150), vec3(0.300, 0.270, 0.230), grit) * (0.8 + 0.4 * speck);
#ifdef CAUSEWAY_RIPRAP
    if (vCoast.w * coastOn > 0.005 && (rkind < 1.5 || (rkind > 2.5 && rkind < 3.5))) {
#ifdef LOW
      float edgeJag = (fine - 0.5) * 0.70 + sin(p.x * 1.3 + p.y * 1.7) * 0.18;
#else
      float edgeJag = (vnoise(p * 0.85) - 0.5) * 0.75 + (vnoise(p * 2.3) - 0.5) * 0.32;
#endif
      float outerLo = max(0.55, (rkind < 1.5 ? 0.75 : 0.35) + edgeJag * 0.65);
      shoulder = (1.0 - smoothstep(rhalf + outerLo, rhalf + outerLo + 0.55 + aa, rdist)) * (1.0 - onRoad);
      gravel *= mix(vec3(1.0), vec3(0.72, 0.71, 0.69), smoothstep(0.005, 0.35, vCoast.w * coastOn));
    }
#endif
    vec3 asphalt = mix(vec3(0.045, 0.046, 0.050), vec3(0.070, 0.070, 0.072), fbm(p * 0.35)) * (0.85 + 0.3 * speck);
    asphalt = mix(asphalt, vec3(0.030, 0.030, 0.033), step(0.72, vnoise(p * 0.11)) * 0.6);   // patches
    vec3 surface = asphalt;
    if (rkind > 7.5) {
      // A works yard or a lot (kinds 8 to 10): one even surface from edge to edge, with no potholes.
      float worn = fbm(p * 0.09);
      vec3 stone = mix(vec3(0.215, 0.212, 0.205), vec3(0.300, 0.292, 0.280), grit) * (0.82 + 0.36 * speck);
      vec3 sand = mix(vec3(0.330, 0.280, 0.215), vec3(0.430, 0.375, 0.290), grit) * (0.86 + 0.28 * speck);
      vec3 slab = mix(vec3(0.360, 0.350, 0.325), vec3(0.430, 0.420, 0.395), fbm(p * 0.6)) * (0.94 + 0.12 * speck);
      // Kind 12 is a mown lawn: short, even grass, a little striped by the mower.
      vec3 lawn = mix(vec3(0.085, 0.150, 0.035), vec3(0.150, 0.195, 0.055), fbm(p * 0.22)) * (0.90 + 0.20 * speck) * (0.95 + 0.05 * sin(p.x * 1.7 + p.y * 2.9));
      surface = rkind > 11.5 ? lawn : (rkind < 8.5 ? stone : rkind < 9.5 ? slab : sand) * (0.86 + 0.28 * worn);
#ifdef AIRPORT
      if (rkind > 12.5) surface = asphalt;
#endif
    } else if (rkind > 2.5 && rkind < 3.5) {
      // Gravel road: two packed wheel paths, loose stone between and outside, potholes.
      float track = smoothstep(0.55, 0.15, abs(rdist - rhalf * 0.5));
      surface = mix(gravel, gravel * 0.72, track);
#ifdef ROAD_PAVEMENT
      if (rough > 0.5) surface = roughLane(gravel, rdist, rhalf, p, grit, speck);
#endif
    } else if (rkind > 4.5) {
      // Rail trail: fine crusher dust, packed flat and kept that way. Paler than a gravel road; no ruts, no holes.
      vec3 dust = mix(vec3(0.300, 0.280, 0.240), vec3(0.380, 0.360, 0.315), grit) * (0.92 + 0.16 * speck);
      float worn = smoothstep(0.5, 0.15, abs(rdist - rhalf * 0.45));
      surface = mix(dust, dust * 0.88, worn);
    } else if (rkind > 3.5) {
      // Track: dirt ruts with grass in the middle.
      float rut = smoothstep(0.45, 0.2, abs(rdist - 0.75));
#ifdef SITE_GRAVEL
      surface = mix(mix(albedo, vec3(0.160, 0.170, 0.060), 0.5*(1.0-gravelOverlay)), vec3(0.170, 0.130, 0.090), rut);
#else
      surface = mix(mix(albedo, vec3(0.160, 0.170, 0.060), 0.5), vec3(0.170, 0.130, 0.090), rut);
#endif
#ifdef ROAD_PAVEMENT
      if (rough > 0.5) surface = roughLane(gravel, rdist, rhalf, p, grit, speck);
#endif
#ifdef ROAD_PAVEMENT
    } else if (rkind == 1.0 && mod(rflags, 128.0) >= 64.0) {
      // Leave the asphalt plain for measured lane lines.
      surface = asphalt;
    } else if (rkind < 1.5 || (rkind == 2.0 && mod(rflags, 128.0) >= 64.0)) {
#else
    } else if (rkind < 1.5) {
#endif
      // Highway paint: a double yellow centre line and white edge lines, worn in places.
      float wear = 0.55 + 0.45 * step(0.25, vnoise(p * 0.7));
      float yellow = smoothstep(0.045, 0.065 + aa, rdist) * (1.0 - smoothstep(0.165, 0.185 + aa, rdist)) * (1.0 - jump);
      float white = smoothstep(rhalf - 0.34 - aa, rhalf - 0.32, rdist) * (1.0 - smoothstep(rhalf - 0.22, rhalf - 0.20 + aa, rdist));
      float fade = 1.0 - smoothstep(60.0, 260.0, dist) * 0.6;
      surface = mix(surface, vec3(0.550, 0.400, 0.040), yellow * wear * fade);
#ifdef ROAD_PAVEMENT
      if (rkind < 1.5)
#endif
      surface = mix(surface, vec3(0.550, 0.550, 0.520), white * wear * fade);
#ifdef ROAD_PAVEMENT
    } else if (rkind == 2.0 && rflags >= 128.0) {
      // Faded asphalt with irregular, broken cracks. Keep the fine lines near the camera.
      vec2 seam = p * vec2(0.18, 0.47) + vec2(vnoise(p * 0.34), vnoise(p * 0.41 + 17.0)) * 0.7;
      vec2 edge = abs(fract(seam + 0.5) - 0.5);
      float crack = 1.0 - smoothstep(0.008, 0.026, min(edge.x, edge.y));
      crack *= smoothstep(0.32, 0.62, vnoise(p * 0.25)) * (1.0 - smoothstep(22.0, 80.0, dist));
      surface = mix(asphalt * (1.18 + 0.32 * grit), asphalt * 0.43, crack);
#endif
    }
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
    // A thin worn seal with fine, broken cracks. The patches and their driving depths remain.
    if (shoreAsphalt) {
      surface = mix(asphalt, surface, .22 + .37 * grit) * vec3(1.12, 1.065, .91);
      gravel *= vec3(.81, .82, .78);
    }
    if (chisholm) {
      // The first half kilometre has stretches of red aggregate in alternating lanes.
      float west = smoothstep(972.0, 985.0, p.x) * (1.0 - smoothstep(1372.0, 1395.0, p.x));
      float centre = 7275.8 - .13 * (p.x - 994.0) - .145 * max(0., p.x - 1284.0);
      float lane = smoothstep(-.25, .25, p.y - centre);
      float south = 1.0 - smoothstep(1088.0, 1116.0, p.x) + smoothstep(1144.0, 1154.0, p.x)
        - smoothstep(1207.0, 1244.0, p.x);
      float red = mix(1.0 - lane, lane, south) * (.56 + .42 * grit);
      surface *= mix(vec3(1.14, 1.10, .98), vec3(1.56, .85, .70), west * red);
      gravel *= vec3(.75, .71, .61);
    }
    // Pink crusher dust and narrow grass margins on the Flyer beside the pond.
    if (rkind == 5.0 && p.x > 115.0 && p.x < 492.0 && p.y > -2500.0 && p.y < -1810.0) {
      float strength = smoothstep(-2500.0, -2450.0, p.y) * (1.0 - smoothstep(-1860.0, -1810.0, p.y));
      surface *= mix(vec3(1.0), vec3(.83,.685,.65) * (.88 + .21 * speck), strength);
      float lip = smoothstep(1.04, 1.53, rdist + .2 * (fine - .5)) * strength;
      vec3 edgeGrass = mix(albedo, vec3(.15, .168, .052) * (.7 + .58 * speck), .61);
      surface = mix(surface, edgeGrass, lip);
      gravel = mix(gravel, albedo, strength);
    }
    // Packed tan stone on the gravel roads. A logging track has a broken, stony centre between its ruts.
    if (rkind == 3.0 || rkind == 4.0) {
      vec3 stone = gravel * vec3(0.72, 0.66, 0.57);
      gravel = stone;
      if (rflags >= 128.0) {
        // Keep the two muddy wheel paths and the grass on rough stretches.
        surface *= vec3(0.79, 0.80, 0.83);
      } else if (rkind == 3.0) {
        surface *= vec3(0.72, 0.66, 0.57);
      } else {
        float bare = smoothstep(0.15, 0.74, vnoise(p * 0.14) + 0.25 * (grit - 0.5));
        float rutEdge = 1.0 - smoothstep(0.17, 0.6 + aa, abs(rdist - 0.78));
        surface = mix(surface, stone * (1.02 - 0.30 * rutEdge), 0.42 + 0.54 * bare);
      }
    }
#endif
/* MODERN_ROAD_PAINT_END */
    if (wash > 0.5) {
      // Washboard: ridges across the road. The road's direction is at right angles to the slope of the distance field.
      vec2 dpx = dFdx(vWorld.xz), dpy = dFdy(vWorld.xz);
      float ddx = dFdx(rsigned), ddy = dFdy(rsigned), det = dpx.x * dpy.y - dpx.y * dpy.x;
      vec2 g = abs(det) > 1e-9 ? vec2(ddx * dpy.y - ddy * dpx.y, ddy * dpx.x - ddx * dpy.x) / det : vec2(1.0, 0.0);
      vec2 along = normalize(vec2(-g.y, g.x) + 1e-5);
      float crest = 0.5 - 0.5 * cos(dot(p, along) * 10.134);   // one ridge every 0.62 m
      surface *= 1.0 - 0.30 * (1.0 - crest) * (1.0 - smoothstep(25.0, 90.0, dist)) * (1.0 - jump);
    }
#ifdef AIRPORT
    if(rkind>12.5) {
      surface=mix(surface,vec3(.82),airportPaint(vWorld.xz));
      if(airportDrag.y>0.) {
        float lane=abs(abs(aAcross)-airportDrag.z), halfLane=airportDrag.w;
        // Warm paint for the start bars and thin lane markings; white checks at the finish.
        float lanes=step(airportDrag.x-15.,aAlong)*(1.-step(airportDrag.y,aAlong))
          *(1.-step(.11,abs(lane-halfLane)))*(1.-step(8.,mod(aAlong-airportDrag.x+15.,20.)));
        float start=(1.-step(.4,abs(aAlong-airportDrag.x)))*(1.-step(halfLane,lane));
        float finish=(1.-step(.75,abs(aAlong-airportDrag.y)))*(1.-step(halfLane,lane))
          *mod(floor((aAlong-airportDrag.y+.75)/.75)+floor(aAcross/.75),2.);
        surface=mix(surface,vec3(.82,.59,.23),max(start,lanes));
        surface=mix(surface,vec3(.82),finish);
      }
    }
#endif
    // Potholes: dark, broken bottoms. The wheels drop into the same ones.
#ifdef ROAD_PAVEMENT
    float density = rkind > 7.5 ? 0.0 : (rkind < 1.5 ? 0.17 : rkind < 2.5 ? 0.28 : rkind < 3.5 ? 0.42 : rkind < 4.5 ? 0.36 : 0.0) + 0.2 * wash + 0.3 * rough;   // defects.ts ROUGH_POTHOLES
#else
    float density = rkind > 7.5 ? 0.0 : (rkind < 1.5 ? 0.17 : rkind < 2.5 ? 0.28 : rkind < 3.5 ? 0.42 : rkind < 4.5 ? 0.36 : 0.0) + 0.2 * wash;
#endif
    float hole = rdist < rhalf - 0.2 && density > 0.0 ? pothole(p, density) : 0.0;
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
    // The loose rim is paler than the bottom. Keep the same hole centre, radius and depth for driving.
    if (rkind == 3.0 || rkind == 4.0) hole *= 0.11 + 0.25 * grit * speck;
#endif
/* MODERN_ROAD_PAINT_END */
    surface = mix(surface, mix(vec3(0.060, 0.052, 0.045), vec3(0.105, 0.092, 0.078), speck), smoothstep(0.0, 0.03, hole) * (1.0 - smoothstep(120.0, 400.0, dist)));
#ifdef ROAD_PAVEMENT
    // A rough stretch has no graded shoulder: the dead grass and brush come up to the ruts.
    if (rough > 0.5) gravel = roughVerge(p, speck);
#endif
    albedo = mix(albedo, gravel, shoulder * 0.85 * step(rkind, 11.5) * roadPaint);   // a lawn has no gravel shoulder
#ifdef QUARRY
    if(inQuarry && ((rkind > 2.5 && rkind < 4.5) || rkind == 8.0)) {
      vec3 dust=vec3(.74,.72,.66)*(0.92+speck*.14);
      float wheel=1.0-smoothstep(.22,.52,abs(rdist-0.78));
      surface=mix(dust,dust*vec3(.58,.56,.51),wheel*.72*step(rkind,4.5));
#ifdef SITE_GRAVEL
      if(rkind==8.0)onRoad*=gravelOverlay;
#endif
      albedo=mix(albedo,dust*(.86+grit*.25),shoulder*.9 * roadPaint);
    }
#endif
    albedo = mix(albedo, surface, onRoad * roadPaint);
#ifdef CAUSEWAY_RIPRAP
    // Keep Highway 104 asphalt (and white edge lines) plus shoulder flat even where mesh triangles interpolate vCoast.w.
    float flatRoad = clamp(onRoad + shoulder * 0.85, 0.0, 1.0) * roadPaint;
    if (flatRoad > 0.001) n = normalize(mix(n, baseLandN, flatRoad));
#endif
    canopy *= 1.0 - max(onRoad, shoulder);
  }

  // ---- brooks: painted from a field, read by hand as the road field is ----
  float brookWater = 0.0, brookMid = 0.0;
  vec2 brookFlow = vec2(0.0, 1.0);
  if (brook > 0.5) {
    vec4 ba = texelFetch(tBrook, ri, 0), bb = texelFetch(tBrook, ri + ivec2(1, 0), 0);
    vec4 bc = texelFetch(tBrook, ri + ivec2(0, 1), 0), bd = texelFetch(tBrook, ri + ivec2(1, 1), 0);
    // Each sample holds the vector from itself to the centre line. The blend of the four vectors passes through zero
    // on the line, so a brook narrower than a sample comes out whole, and no choice between formulas is needed.
    // Between two separate brooks the vectors point opposite ways and would also blend to zero. So each sample sets
    // a floor as well: a sample 8 m from every brook proves that a point 2 m from it is at least 6 m from one.
    // On the edge of a tile only the two edge samples count (the others fade out with their share of the blend),
    // so the next tile paints the same thing there. web/src/streams.ts has the same maths (brookBlend): keep them alike.
    // A point within painting distance of a brook (5 m at most) has a brook at all four samples: the field reaches
    // 12.5 m and is made only for samples 2 m apart or less (BROOK_NEAR and BROOK_SAMPLE in streams.ts give the sum).
    bool known = ba.b > 0.0 && bb.b > 0.0 && bc.b > 0.0 && bd.b > 0.0;
    vec2 va = ba.rg * 25.5 - 12.8, vb = bb.rg * 25.5 - 12.8, vc = bc.rg * 25.5 - 12.8, vd = bd.rg * 25.5 - 12.8;
    vec4 share = vec4((1.0 - rw.x) * (1.0 - rw.y), rw.x * (1.0 - rw.y), (1.0 - rw.x) * rw.y, rw.x * rw.y);
    vec4 away = vec4(length(rw), length(rw - vec2(1.0, 0.0)), length(rw - vec2(0.0, 1.0)), length(rw - vec2(1.0, 1.0))) * texel;
    // 0.071: the most that rounding a stored vector can add to its length, so a floor is never above the truth.
    vec4 least = vec4(length(va), length(vb), length(vc), length(vd)) - 0.071 - away - 20.0 * (1.0 - clamp(share * 8.0, 0.0, 1.0));
    float bdist = known ? max(length(va * share.x + vb * share.y + vc * share.z + vd * share.w), max(max(least.x, least.y), max(least.z, least.w))) : 13.0;
    vec4 bk = rw.x < 0.5 ? (rw.y < 0.5 ? ba : bc) : (rw.y < 0.5 ? bb : bd);
    float bhalf = bk.b * 5.1;
    if (known && bdist < bhalf + 3.0) {
      float baa = max(fwidth(bdist), 0.02);
      // Not under a road or its shoulder (the water is in a pipe there), and not on water that the map already shows.
      float nearRoad = rkind > 0.5 ? 1.0 - smoothstep(rhalf + 0.9, rhalf + 2.6, rdist) : 0.0;
      float mapped = (cls > 3.5 && cls < 4.5 && slope < 0.07) || vGround < seaLevel + 0.02 ? 1.0 : 0.0;
      float open = (1.0 - nearRoad) * (1.0 - mapped);
      brookWater = (1.0 - smoothstep(bhalf - baa, bhalf + baa, bdist)) * open;
      brookMid = clamp(1.0 - bdist / max(bhalf, 0.05), 0.0, 1.0);
      float ang = bk.a * 6.2831853;
      brookFlow = vec2(sin(ang), -cos(ang));   // world x is east, z is south
      // The banks: wet stones and mud at the edge, then a strip of rank grass that stays green late.
      float wet = (1.0 - smoothstep(bhalf + 0.15, bhalf + 0.75 + baa, bdist)) * open;
      float rank = (1.0 - smoothstep(bhalf + 0.8, bhalf + 2.8, bdist)) * open * (1.0 - smoothstep(1.8, 3.5, canopy));
      albedo = mix(albedo, mix(vec3(0.110, 0.140, 0.035), vec3(0.150, 0.165, 0.045), mid) * (0.8 + 0.4 * fine), rank * 0.6);
      albedo = mix(albedo, mix(vec3(0.090, 0.075, 0.055), vec3(0.200, 0.185, 0.160), step(0.55, vnoise(p * 2.3)) * vnoise(p * 9.0)), wet * 0.85);
      // No leaf litter on the water under single trees. A far forest, drawn as one raised surface, keeps its canopy:
      // the brook is under it and must stay hidden.
      canopy *= 1.0 - brookWater * (1.0 - hull);
    }
  }

  float tree = smoothstep(1.8, 3.5, canopy) * hull;
  // Under single trees the ground is leaf litter, in their shade.
  float under = smoothstep(1.8, 3.5, canopy) * (1.0 - hull);
  albedo = mix(albedo, vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine), under * 0.55);
  // Height shifts the crown pattern, so the steep side of a forest edge is not striped.
  // Open land skips the forest colour: it would be mixed in at zero weight, and its noise costs most on phones.
  if (tree > 0.001) albedo = mix(albedo, treeColor(p + vWorld.y * vec2(0.71, 0.37), p, big, dist, landFootprint), tree);

#ifdef QUARRY
  float mineralFill = 0.0;
  if(inQuarry&&p.y+coastOrigin.y<=47000.0&&max(vCoast.x,vCoast.w)>.001){
    mineralFill=smoothstep(.05,.60,max(vCoast.x,vCoast.w))*(1.0-tree);
  }
#endif
#if !defined(LOW) && !defined(MIRROR)
#ifdef GROUND_CLASSES
  if (grassFocus.z > 0.0 && cls != 4.0 && cls != 6.0 && cls != 7.0 && cls != 10.0 && cls != 12.0 && canopy < 1.8 && vGround > seaLevel + 1.45 && slope < 0.62
#else
  if (grassFocus.z > 0.0 && cls != 4.0 && canopy < 1.8 && vGround > seaLevel + 1.45 && slope < 0.62
#endif
    && (rkind < 0.5 || rdist > rhalf + (rkind < 2.5 ? 2.35 : 1.5))) {
    // Dense roots shade the soil locally. Nothing changes beyond the near ring or on phones.
    float ring = (1.0 - smoothstep(14.0, 20.0, length(p - grassFocus.xy))) * grassFocus.z;
#ifdef COAST_SHORE
    // The bare beach has no grass roots; the old height cutoff otherwise draws a false sand seam.
    ring *= 1.0 - smoothstep(0.05,0.20,vCoast.w);
#endif
#ifdef QUARRY
    // The grass patch builder leaves exposed gypsum bare at this fill and canopy cutoff.
    float exposedGypsum = mineralFill;
#ifdef STUNT_PARK
    exposedGypsum *= 1.0 - siteStyle.a;
#endif
    if (canopy <= 1.6) ring *= 1.0 - step(0.25, exposedGypsum);
#endif
    albedo *= 1.0 - ring * (0.20 + 0.12 * vnoise(p * 11.0));
  }
#endif

  float diff = max(dot(n, sunDir), 0.0);
  // Crowns scatter light, so the shaded side of a forest is not black.
  diff = mix(diff, 0.35 + 0.65 * diff, tree * 0.5);
#ifdef SHADOWS
  diff *= sunShadow(vWorld);
#endif
  // Sky light from above, plus warm light that the sunlit land throws back onto shaded slopes.
  vec3 light = sunColor * diff + skyColor * (0.65 + 0.55 * n.y) * (1.0 - 0.35 * tree * (1.0 - n.y)) + sunColor * vec3(0.060, 0.050, 0.035);
#ifdef QUARRY
  if(mineralFill>0.0){
  vec3 warmFill=vec3(max(dot(skyColor,vec3(.3,.5,.2)),.82*smoothstep(0.0,.20,sunDir.y)))*vec3(1.025,1.01,.97);
  light=mix(light,sunColor*diff+warmFill*(.82+.40*max(n.y,0.0))+sunColor*vec3(.10,.08,.05),mineralFill);
  }
#endif
  vec3 col = albedo * light * (1.0 - 0.25 * under);

  // Mapped water must also be flat: the map's shorelines are coarser than the LiDAR banks.
#ifdef LOW
  if (vGround < seaLevel + 0.02 || vWorld.y < seaLevel - 0.25) discard;   // the sea is painted behind the land in phone mode
#endif
  // A road or trail on a causeway is flat too, and the map's water polygon often runs under it: the road wins.
  bool water = (cls > 3.5 && cls < 4.5 && canopy < 1.5 && slope < 0.07 && onRoad < 0.5) || vGround < seaLevel + 0.02;
/* MODERN_ROAD_PAINT_BEGIN */
#ifdef JUDIQUE_ROADS
  // A steep return in the middle of the mapped inlet creates a long strip
  // of bare sand across Cameron's Pond. Keep the low channel continuous
  // on both settings, respecting the corrected bank and the trail surface.
  if (cls == 4.0 && p.x > 170.0 && p.x < 415.0 && p.y > -2385.0 && p.y < -2005.0
      && vGround < seaLevel + .63 && onRoad < .5 && canopy < 1.5) water = true;
#endif
/* MODERN_ROAD_PAINT_END */
#ifdef QUARRY
  if(inQuarry)water = vGround < seaLevel + 0.02;
#endif
#ifdef LOW
  if (water) col = waterColor(vWorld, cameraPosition, 0.2);
#else
#ifdef MIRROR
  if (water || vWorld.y < seaLevel + 0.03) discard;
#elif defined(SEA_WATER)
  if (water) {
    float tidal = 1.0 - smoothstep(0.6, 2.0, abs(vGround - seaLevel));
    col = waterColor(vWorld, cameraPosition, mix(0.2, 1.0, tidal), waterFootprint);
  } else if (onRoad < 0.1 && canopy < 1.0 && abs(vGround - seaLevel) < 0.6) {
    // The measured bank supplies a thin lapping edge without needing underwater LiDAR.
    float wash = 1.0 - smoothstep(0.02 + lap, 0.30 + lap, vGround - seaLevel);
    vec3 washing = waterColor(vec3(vWorld.x, seaLevel, vWorld.z), cameraPosition, 1.0, waterFootprint);
    col = mix(col, washing, wash * 0.9);
    float edge = 1.0 - smoothstep(0.02, 0.09 + groundEdge, abs(vGround - seaLevel - 0.14 - lap));
    float broken = 0.45 + 0.55 * vnoise(p * 1.8 + time * 0.3);
    col = mix(col, skyColor * 0.45 + sunColor * 0.06, edge * broken * 0.4);
  }
#else
  if (water) col = inlandWaterColor(vWorld, cameraPosition, 0.2);
#endif
#endif
  // A far forest is drawn as one raised surface: the brook is under it.
  if (brookWater > 0.0) col = mix(col, brookColor(vWorld, cameraPosition, brookFlow, brookMid, clamp(dot(n.xz, brookFlow) / max(n.y, 0.3) * 4.0, 0.0, 1.0), light), brookWater * (1.0 - tree));

  col = applyFog(col, vWorld, cameraPosition);
  /* MODERN_ROAD_CUT_BEGIN */
  if(roadCutDiscard)discard;
  /* MODERN_ROAD_CUT_END */
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const SEA_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  #include <logdepthbuf_vertex>
}
`;

export const SEA_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${COMMON}
varying vec3 vWorld;
void main() {
  #include <logdepthbuf_fragment>
#if defined(SEA_WATER) && !defined(LOW)
  vec3 col = waterColor(vWorld, cameraPosition, 1.0, max(length(dFdx(vWorld.xz)), length(dFdy(vWorld.xz))));
#else
  vec3 col = waterColor(vWorld, cameraPosition, 1.0);
#endif
  col = applyFog(col, vWorld, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const WATER_MASK_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${ROAD_CUT_PARS}
uniform sampler2D tNormal;
uniform sampler2D tCover;
uniform sampler2D tRoad;
uniform vec4 coverRect;
uniform vec4 hideQuad;
uniform float roadZero;
uniform float texel;
uniform float seaLevel;
varying vec2 vUv;
varying vec3 vWorld;
varying float vGround;
void main() {
  float quarter = step(0.5, vUv.x) + 2.0 * step(0.5, vUv.y);
  if ((quarter < 0.5 ? hideQuad.x : quarter < 1.5 ? hideQuad.y : quarter < 2.5 ? hideQuad.z : hideQuad.w) > 0.5) discard;
  #include <logdepthbuf_fragment>
  ${ROAD_CUT_FRAG}
  if (vGround >= seaLevel + 0.02) {
    if (vGround > seaLevel + 2.0) discard;
    vec4 nm = texture2D(tNormal, (vUv * 256.0 + 0.5) / 257.0);
    vec2 cuv = (vWorld.xz - coverRect.xy) * coverRect.zw;
    if (min(cuv.x, cuv.y) < 0.0 || max(cuv.x, cuv.y) > 1.0) discard;
    float cls = floor(texture2D(tCover, cuv).b * 255.0 + 0.5);
    if (cls != 4.0 || nm.a >= 0.07) discard;
  vec2 rf = vUv * 256.0, r0 = min(floor(rf), 255.0), rw = rf - r0;
  ivec2 ri = ivec2(r0);
  vec4 qa = texelFetch(tRoad, ri, 0), qb = texelFetch(tRoad, ri + ivec2(1, 0), 0);
  vec4 qc = texelFetch(tRoad, ri + ivec2(0, 1), 0), qd = texelFetch(tRoad, ri + ivec2(1, 1), 0);
  // A sample with no road counts as far away.
  float sa = qa.b > 0.0 ? (qa.r - roadZero) * 25.5 : 13.0, sb = qb.b > 0.0 ? (qb.r - roadZero) * 25.5 : 13.0;
  float sc = qc.b > 0.0 ? (qc.r - roadZero) * 25.5 : 13.0, sd = qd.b > 0.0 ? (qd.r - roadZero) * 25.5 : 13.0;
  bool oneRoad = qa.b > 0.0 && qa.b == qb.b && qa.b == qc.b && qa.b == qd.b && qa.g == qb.g && qa.g == qc.g && qa.g == qd.g
    && max(max(abs(sa - sb), abs(sa - sc)), max(abs(sd - sb), abs(sd - sc))) < 1.6 * texel + 0.2;
  float rsigned = mix(mix(sa, sb, rw.x), mix(sc, sd, rw.x), rw.y);
  float rdist = oneRoad ? abs(rsigned) : mix(mix(abs(sa), abs(sb), rw.x), mix(abs(sc), abs(sd), rw.x), rw.y);
  // Kind and width are codes of the nearest sample, never blended.
  vec4 rk = rw.x < 0.5 ? (rw.y < 0.5 ? qa : qc) : (rw.y < 0.5 ? qb : qd);
  float rhalf = rk.g * 12.75;
  float rflags = floor(rk.b * 255.0 + 0.5);
  float rkind = mod(rflags, 16.0);


    float onRoad = 0.0, shoulder = 0.0;
    if (rkind > 0.5 && rdist < 11.5) {
      float aa = max(fwidth(rdist), 0.02), paved = step(rkind, 2.5);
      onRoad = 1.0 - smoothstep(rhalf - aa, rhalf + aa, rdist);
      shoulder = (1.0 - smoothstep(rhalf + mix(0.5, 1.3, paved), rhalf + mix(1.1, 1.9, paved) + aa, rdist)) * (1.0 - onRoad);
    }
    if (onRoad >= 0.5 || nm.b * 51.0 * (1.0 - max(onRoad, shoulder)) >= 1.5) discard;
  }
  /* MODERN_ROAD_CUT_BEGIN */
  if(roadCutDiscard)discard;
  /* MODERN_ROAD_CUT_END */
  gl_FragColor = vec4(0.0);
}
`;

// The sea while it is hidden, and for the frame or two before the answer that it is in view: one plain sea colour
// under the sky's reflection, with the fog. No waves, no mirror, no shore.
export const SEA_QUERY_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${COMMON}
varying vec3 vWorld;
void main() {
  #include <logdepthbuf_fragment>
  vec3 v = normalize(cameraPosition - vWorld);
  float fres = 0.02 + 0.98 * pow(1.0 - max(v.y, 0.0), 5.0);
  vec3 body = vec3(0.012, 0.040, 0.060) * (0.35 + 0.65 * max(sunDir.y, 0.0)) * (sunColor * 0.5 + skyColor * 0.8);
  vec3 col = mix(body, skyAt(vec3(-v.x, abs(v.y), -v.z)), fres);
  col = applyFog(col, vWorld, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
