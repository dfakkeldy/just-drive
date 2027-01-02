// Draws the whole drive in one art style (art-styles.ts holds the settings; art-style-choice.ts says which, if any).
// A page in today's look never downloads this file, so its programs stay exactly as they were.
//
// Nothing in the world moves: only shader text changes, in four places.
//   three.js materials   every lit material ends in the chunk `opaque_fragment`; the style sets its colour there, from the
//                        paint and from how much light the engine's own lights and shadows gave it.
//   shader materials     the land, water, sky, grass and rocks pass through `restyle` when they compile. It comes after
//                        snow, night and paved ground have added their own lines.
//   tone curve           flat colours must come out as chosen, so the film curve goes and a plain one with a soft top stays.
//   the picture pass     finish.ts draws the outline, from the depth of the picture (`artFinish`).
// The time of day and the weather are read from the sun and sky colours that every shader already has (`artMood`), so a
// change of weather or a sunset needs no wiring here.

import * as THREE from 'three';
import type { ArtStyleId } from './art-style-choice';
import type { SceneDraw } from './finish';
import { MAP_GRID, mapGround, mapHead, mapLines, mapModels, mapRoad, mapWater } from './art-map';
import { ART_PART, artTags } from './art-tags';
import { STYLES, type ArtAir, type ArtStyle } from './art-styles';

const vec = (hex: number, scale = 1): string => {
  const c = new THREE.Color(hex);   // three.js turns a screen colour into linear light
  return `vec3(${[c.r, c.g, c.b].map(v => (v * scale).toFixed(5)).join(', ')})`;
};
const num = (v: number): string => v.toFixed(5);
const ART_HASH = 'float artHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }';
const nightAmount = (sunLuma: string): string => `1.0 - smoothstep(0.03, 0.55, ${sunLuma})`;

/** Modelling dough: find the tub for any paint. Natural paint is dull, so its hue counts for more than its lightness,
 * and a grey is black or white. A sign's picture keeps soft letter edges: there near tubs share a pixel. */
function tubs(paints: readonly number[]): string {
  const own = paints.map(paint => {
    const c = new THREE.Color(paint), eye = [c.r, c.g, c.b].map(v => Math.sqrt(v)), l = 0.3 * eye[0] + 0.59 * eye[1] + 0.11 * eye[2];
    return { paint, grey: Math.max(...eye) - Math.min(...eye) < 0.12, key: `vec4(${[...eye.map(v => v / l), l].map(v => v.toFixed(4)).join(', ')})` };
  });
  const bright = own.filter(tub => !tub.grey), greys = own.filter(tub => tub.grey).map(tub => vec(tub.paint));
  return /* glsl */ `
const vec4 ART_KEYS[${bright.length}] = vec4[${bright.length}](${bright.map(tub => tub.key).join(', ')});
const vec3 ART_TUBS[${bright.length}] = vec3[${bright.length}](${bright.map(tub => vec(tub.paint)).join(', ')});
float artTubFar(vec3 hue, float l, int i) {
  vec3 d = hue - ART_KEYS[i].xyz; float b = log(l / ART_KEYS[i].w);
  return dot(d, d) + 0.16 * b * b;
}
vec3 artTub(vec3 paint) {
  vec3 c = sqrt(max(paint, 0.0));
  float l = dot(c, vec3(0.3, 0.59, 0.11)) + 0.002, most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b));
  if (most - least < 0.10 * most + 0.006) return l > 0.50 ? ${greys[1]} : ${greys[0]};
  if (l < 0.16) return ${greys[0]};
  // Dull paint is read as stronger than it is. Paint that is already bright keeps its hue, so a tub gives itself back.
  vec3 hue = 1.0 + (c / l - 1.0) * mix(1.7, 1.0, smoothstep(0.38, 0.60, (most - least) / most));
  float near = 1e9; int pick = 0;
  for (int i = 0; i < ${bright.length}; i++) { float d = artTubFar(hue, l, i); if (d < near) { near = d; pick = i; } }
  return ART_TUBS[pick];
}`;
}

/** Land paint is stored as real reflectance; this brings sunlit ground to the screen's range. */
const LAND_GAIN = 2.6;

/** The leaf colours trees.ts gives (linear), and the style's colour for each. */
const LEAVES = ({ ground: g }: ArtStyle): [string, number][] => [['vec3(0.060, 0.130, 0.074)', g.conifer], ['vec3(0.185, 0.222, 0.065)', g.green],
  ['vec3(0.400, 0.140, 0.067)', g.red], ['vec3(0.280, 0.235, 0.075)', g.gold], ['vec3(0.500, 0.370, 0.090)', g.gold], ['vec3(0.250, 0.170, 0.090)', g.rough]];

function glsl(s: ArtStyle): string {
  const ramp = (day: string, dusk: string, grey: string, night: string, snow?: string) => {
    const light = `mix(mix(${day}, ${dusk}, m.x), ${grey}, m.z)`;
    // The low sun tints snow too, less under cloud.
    const winter = snow && `mix(${snow}, ${dusk}, m.x * mix(0.68, 0.24, m.z))`;
    return `mix(${winter ? `mix(${light}, ${winter}, m.w)` : light}, ${night}, m.y)`;
  };
  const air = (k: keyof ArtAir): string => {
    const at = (a: ArtAir): string => k === 'level' ? num(a.level) : vec(a[k]);
    const type = k === 'level' ? 'float' : 'vec3';
    return `${type} art_${k}(vec4 m) { return ${ramp(at(s.air.day), at(s.air.dusk), at(s.air.grey), at(s.air.night), s.print ? at(s.print.winter) : undefined)}; }`;
  };
  let shared = /* glsl */ `
// ---- art style ----
float artLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
${ART_HASH}${s.tubs ? tubs(s.tubs) : ''}${s.map ? `\n${MAP_GRID}` : ''}
float artNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(artHash(i), artHash(i + vec2(1.0, 0.0)), f.x), mix(artHash(i + vec2(0.0, 1.0)), artHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${s.tubs ? `// The land's rounded edges: how far its surface leans (world x and z), and how deep it lies in the shade of the sheet
// above. artHeld marks paint that is one tub already, with a smooth edge.
vec2 artTilt = vec2(0.0);
float artDip = 0.0, artHeld = 0.0, artLedge = 0.0;
// A sheet on top hides the edges of the sheets under it.
void artCover(float by) { artTilt *= 1.0 - by; artDip *= 1.0 - by; artLedge *= 1.0 - by; }
// Rock and steep banks: rolled sheets, one on another. \`h\` is metres up.
vec3 artBeds(vec2 p, float h, float dist, vec3 a, vec3 b, vec3 c) {
  float q = (h + 3.4 * artNoise(p * 0.021)) / 3.6, f = fract(q), layer = mod(floor(q), 4.0), near = 1.0 - smoothstep(350.0, 1300.0, dist);
  artLedge = (f - 0.45) * 1.25 * near;
  artDip = 0.34 * smoothstep(0.40, 0.5, abs(f - 0.5)) * near; artTilt = vec2(0.0);
  return layer == 0.0 ? a : layer == 2.0 ? b : c;
}
` : ''}// Never asked for the angle or the direction of nothing: both are undefined in GLSL.
float artAngle(float y, float x) { return atan(y, abs(x) < 1e-6 ? 1e-6 : x); }
vec2 artWay(vec2 v) { float l = length(v); return l > 1e-5 ? v / l : vec2(1.0, 0.0); }
// x = dusk, y = night, z = grey weather, each 0 to 1.
${s.print ? `#ifdef ART_WINTER
uniform float artWinter;
#else
const float artWinter = 0.0;
#endif
` : ''}vec4 artMood(vec3 sunC, vec3 skyC) {
  float night = ${nightAmount('artLum(sunC)')};
  float dusk = (1.0 - smoothstep(0.40, 0.56, sunC.b / max(sunC.r, 1e-4))) * (1.0 - night);
  float grey = (1.0 - smoothstep(1.25, 1.95, skyC.b / max(skyC.r, 1e-4))) * (1.0 - night);
  return vec4(dusk, night, grey, ${s.print ? 'artWinter' : '0.0'});
}
${(['top', 'mid', 'low', 'sun', 'cloud', 'far', 'deep', 'water', 'glint', 'shade', 'lit', 'bright', 'level'] as const).map(air).join('\n')}
${s.rimOnly ? `#ifdef TONE_MAPPING
// Clear daylight only, on the direct path without the picture pass.
float artDaylight(vec4 m) { return 1.0 - smoothstep(0.0, 0.5, max(m.x, max(m.y, m.z))); }
#endif
` : ''}vec3 artColour(vec3 c) { return max(mix(vec3(artLum(c)), c, ${num(s.colour)}), 0.0); }
// A model's own paint leans to the style's palette. Its lightness stays, so a pale sign stays pale.
vec3 artPaint(vec3 paint, float strength) {
  vec3 c = artColour(paint);
  float l = artLum(c) + 0.015;
  vec3 hue = c / l, sum = vec3(0.0); float weight = 1e-5;
  ${s.palette.map(p => `{ vec3 p = ${vec(p)}; float k = artLum(p) + 0.015; vec3 d = hue - p / k; float b = log(l / k); float w = exp(-2.6 * dot(d, d) - 0.5 * b * b); sum += w * p * pow(l / k, 0.35); weight += w; }`).join('\n  ')}
  return mix(c, sum / weight, ${num(s.snap)} * strength);
}
// Leaves: the hue picks one of the land's own leaf colours, so near trees match far forest. Bark and snow are nearly
// grey and keep their own colour.
vec3 artLeaf(vec3 c) {
  float l = artLum(c) + 0.004, most = max(c.r, max(c.g, c.b)), least = min(c.r, min(c.g, c.b));
  vec3 hue = c / l, sum = vec3(0.0); float weight = 1e-6;
  ${LEAVES(s).map(([from, to]) => `{ vec3 d = hue - ${from} / artLum(${from}); float w = exp(-9.0 * dot(d, d)); sum += w * ${vec(to)}${s.fieldRelief ? ` * clamp(l / artLum(${from}), 0.4, 1.6)` : ''}; weight += w; }`).join('\n  ')}
  return mix(c, sum / weight, smoothstep(0.25, 0.5, (most - least) / max(most, 1e-4)));
}
// How a surface is lit. light: all light on it. sunE and skyE: what the open sun and sky give. sunY: the sun's height.
vec3 artShade(vec3 paint, vec3 light, vec3 sunE, vec3 skyE, float sunY, vec4 mood) {
  float sky = artLum(skyE), l = artLum(light), open = artLum(sunE) * max(sunY, 0.10) + sky * 1.2;
  float dark = sky * 0.95, k = (l - dark) / max(open - dark, 1e-4);      // 0 in the shade, 1 on level open ground
  ${s.clay ? `// Leave room on either side of level ground for light to roll across a hill.
  float lit = clamp(0.035 + 0.76 * k, 0.0, 1.0);` : `float lit = smoothstep(0.5 - ${num(s.soft)}, 0.5 + ${num(s.soft)}, k);`}
  float bright = smoothstep(1.7 - 1.4 * ${num(s.soft)}, 1.7 + 1.4 * ${num(s.soft)}, k) * lit * (1.0 - mood.y);
  vec3 tint = mix(mix(art_shade(mood), art_lit(mood), lit), art_bright(mood), bright) * art_level(mood);
  ${s.rimOnly ? `#ifdef TONE_MAPPING
  tint *= 1.0 - ${num(s.finish.shade)} * artDaylight(mood) * (1.0 - smoothstep(0.025, 0.15, artLum(paint * tint)));
  #endif
  ` : ''}// Lamps at night: what is far brighter than the sky can make it.
  float over = max(l - open * 1.5, 0.0), lamp = over / (over + 0.45) * mood.y;
  lamp = mix(lamp, floor(lamp * 3.0 + 0.5) / 3.0, ${num(Math.max(0, 1 - s.soft * 4))});
  ${s.clay ? `// The night sky lights even the parts that the headlamps miss.
  tint = mix(tint, mix(art_shade(mood), art_lit(mood), clamp(0.12 + 0.5 * k, 0.0, 1.0)) * art_level(mood), mood.y);
${s.tubs ? '' : `  paint = mix(paint, vec3(artLum(paint)), 0.22 * mood.z);
`}  return paint * mix(tint, ${vec(s.lamp, 1.2)}, lamp) + mood.y * vec3(0.002, 0.007, 0.018);` : `return paint * mix(tint, ${vec(s.lamp, 1.15)}, lamp);`}
}
vec3 artSkyBase(vec3 d, vec4 mood) {
  float h = clamp(d.y, 0.0, 1.0);
  ${s.etchedSky ? `// Blend in nearly screen space so the warm horizon rolls into the dark upper sky.
  vec3 air = mix(sqrt(art_low(mood)), sqrt(art_mid(mood)), smoothstep(-0.07, 0.24, h));
  air = mix(air, sqrt(art_top(mood)), smoothstep(0.06, 0.45, h));
  return air * air;` : 'return mix(mix(art_low(mood), art_mid(mood), smoothstep(0.0, 0.16, h)), art_top(mood), smoothstep(0.12, 0.62, h));'}
}
vec3 artSkyAt(vec3 d, vec3 sunD, vec4 mood) {
  float s = max(dot(normalize(d), sunD), 0.0);
  return mix(artSkyBase(d, mood), art_sun(mood), ${num(s.sun.halo)} * pow(s, 24.0) * (1.0 - mood.y) * (1.0 - 0.7 * mood.z));
}
// The game's fog is thin, because its trees and houses cannot fade. In a style they can, so fog closes in here: you see
// about 600 m in the fog weather. Clear air, light rain and snow add nothing.
float artThick(float density) { return max(density - 0.00014, 0.0) * 28.0; }
float artMist(float density) { return smoothstep(0.00014, 0.0003, density); }
vec3 artMistColour(vec4 mood) { return mix(art_low(mood), vec3(artLum(art_low(mood))), 0.45); }
vec3 artMisty(vec3 col, float dist, float density, vec4 mood) { return mix(col, artMistColour(mood), 1.0 - exp(-dist * artThick(density))); }
// The picture's alpha is how much outline a thing gets (artInk): it fades in thick fog with the thing. A macro, so a shader
// without fog never sees fogDensity. The water's mirror (clipped) keeps the real value.
#if NUM_CLIPPING_PLANES == 0
#define artFade(world) exp(-distance(world, cameraPosition) * artThick(fogDensity))
#else
#define artFade(world) 1.0
#endif
vec3 artFog(vec3 col, float amount, vec4 mood) {
  float f = clamp(amount, 0.0, 1.0);
  ${s.layers > 0 ? `float n = f * ${num(s.layers)}; f = (floor(n) + smoothstep(0.35, 0.65, fract(n))) / ${num(s.layers)};` : ''}
  return mix(col, art_far(mood), f);
}
// Flat colours come out as chosen up to 0.8; above that they ease into white.
vec3 artTone(vec3 c) { c = max(c, 0.0); return mix(c, 1.0 - 0.2 * exp(-(c - 0.8) / 0.2), step(0.8, c)); }
// ---- end of art style ----
`;
  if (s.tubs) {
    // A sign keeps its own picture: its letters would break up.
    shared = body(shared, 'vec3 artPaint(vec3 paint, float strength) {', '  return strength < 1.0 ? paint : artTub(paint);');
    // Three sheets of sky. Each lies over the one below it, with a wavy, rounded edge and a soft shadow under that edge.
    shared = body(shared, 'vec3 artSkyBase(vec3 d, vec4 mood) {', `  float around = artAngle(d.z, d.x), low = 0.105 + 0.020 * sin(around * 4.0 + 0.6) + 0.010 * sin(around * 9.0);
  float high = 0.37 + 0.034 * sin(around * 3.0 + 2.0) + 0.014 * sin(around * 8.0 + 1.0);
  vec2 over = d.y - vec2(low, high), on = smoothstep(-0.0012, 0.0012, over);
  vec2 lip = on * (1.0 - smoothstep(0.0, 0.020, over)), under = (1.0 - on) * exp(min(over, 0.0) / 0.016);
  vec3 sky = mix(art_low(mood) * (1.0 - 0.20 * under.x), art_mid(mood) * (1.0 - 0.24 * under.y), on.x);
  sky = mix(sky, art_top(mood), on.y);
  return sky * (1.0 + 0.22 * lip.x + 0.22 * lip.y);`);
  }
  if (!s.print) return shared;
  const { hills, inks } = s.print;
  const ridge = (i: number) => ramp(vec(hills.day[i]), vec(hills.dusk[i]), vec(hills.grey[i]), vec(hills.night[i]), vec(hills.winter[i]));
  shared = body(shared, 'vec3 artSkyBase(vec3 d, vec4 mood) {', `  vec3 sky = mix(sqrt(art_low(mood)), sqrt(art_top(mood)), clamp(d.y * 2.50, 0.0, 1.0));
  return sky * sky;`);
  // Pale, neutral colours need a paper ink of their own. Signs with a map keep the printed face.
  shared = body(shared, 'vec3 artPaint(vec3 paint, float strength) {', `  if (strength < 1.0) return paint;
  vec3 c = artColour(paint);
  float l = artLum(c);
  vec3 ink = l < 0.026 ? ${vec(inks.tar)} : l < 0.10 ? ${vec(inks.navy)} : l < 0.20 ? ${vec(inks.marine)}
    : l < 0.42 ? ${vec(inks.slate)} : l < 0.68 ? ${vec(inks.cream)} : ${vec(inks.white)};
  // Reserve signal inks for saturated paint. Zinc and granite stay on the blue-grey ladder.
  // Barn reds carry almost as much blue as green. Signal orange carries much less.
  if (paint.r > 0.09 && paint.g < 0.34 * paint.r && paint.b < 0.30 * paint.r)
    ink = paint.b < 0.45 * paint.g ? ${vec(inks.orange)} : ${vec(inks.red)};
  else if (paint.r > 0.27 && paint.g < 0.74 * paint.r && paint.b < 0.22 * paint.g) ink = ${vec(inks.gold)};
  else if (paint.r > 1.15 * paint.g && paint.g > 1.25 * paint.b && l < 0.23) ink = ${vec(inks.timber)};
  else if (max(paint.g, paint.b) > 2.35 * paint.r && l > 0.12) ink = l < 0.28 ? ${vec(inks.teal)} : ${vec(inks.aqua)};
  return mix(c, ink, ${num(s.snap)});`);
  // Read the species from the vertex tint, before leaf texture or lighting. A whole crown shares one ink.
  const g = s.ground;
  shared = body(shared, 'vec3 artLeaf(vec3 c) {', `  if (c.b > c.g * 0.96) return ${vec(s.print.snow[1])};
  if (c.g > c.r) return c.r < c.g * 0.65 ? ${vec(g.conifer)} : ${vec(g.green)};
  if (c.b > c.g * 0.62) return c.r > 0.26 ? ${vec(inks.cream)} : ${vec(inks.navy)};
  return c.r > 1.9 * c.g ? ${vec(g.red)} : c.b > c.g * 0.45 ? ${vec(g.rough)} : ${vec(g.gold)};`);
  return shared + /* glsl */ `
vec3 artHills(float d, vec4 m) {
  vec3 hill = mix(${ridge(0)}, ${ridge(1)}, smoothstep(760.0, 1040.0, d));
  return mix(hill, art_far(m), smoothstep(2250.0, 2850.0, d));
}
vec3 artUnlit(vec3 c, float amount) {
  return mix(c, ${vec(s.air.night.deep, 0.52)} + vec3(0.07, 0.15, 0.26) * artLum(c), amount);
}
`;
}

// One low bank per cell. The two short rules under its lip travel with it. Wrap the seed at the sky seam.
const PRINT_CLOUD = /* glsl */ `
  float id = mod(floor(p.x / cell), 360.0 / cell), r = artHash(vec2(id, seed));
  if (r < 0.19) return 0.0;
  float w = cell * (0.20 + 0.19 * artHash(vec2(id, seed + 3.0)));
  vec2 q = vec2((fract(p.x / cell) - 0.5 + 0.18 * (r - 0.6)) * cell, p.y - base - cell * 0.24 * artHash(vec2(id, seed + 9.0))) / w;
  float edge = 0.04 / w;
  if (abs(q.x) > 1.0 || q.y < -0.13 || q.y > 0.52) return 0.0;
  float lip = 1.0 - q.x * q.x;
  float top = 0.04 * lip;
  for (int i = 0; i < 7; i++) {
    float k = float(i) - 3.0, h = artHash(vec2(id * 7.0 + k, seed));
    float x = (q.x - k * 0.22) / (0.165 - 0.056 * h);
    float height = (0.095 + 0.39 * h * h) * (1.0 - 0.21 * abs(k - 2.5 * r + 1.5));
    top = max(top, 0.017 * lip + height * sqrt(max(0.0, 1.0 - x * x)));
  }
  float bar = min(max(abs(q.y + 0.062) - 0.010, abs(q.x - 0.27) - 0.36), max(abs(q.y + 0.104) - 0.007, abs(q.x + 0.17) - 0.30));
  return max(smoothstep(-edge, edge, min(q.y + 0.022 * lip, top - q.y)), 0.63 * (1.0 - smoothstep(-edge, edge, bar))) * (0.65 + 0.35 * r);`;

// Balls pressed together in a row. The nearest ball gives the light, so a crease shows between two of them.
const DOUGH_CLOUD = /* glsl */ `
  vec2 id = vec2(mod(floor(p.x / cell), 360.0 / cell), seed);
  float r = artHash(id);
  if (r < 0.22) return 0.0;
  vec2 q = vec2(fract(p.x / cell) - 0.5, (p.y - base) / cell - 0.13 * artHash(id + 3.0)) / (0.12 + 0.13 * r);
  float near = 1e9; vec2 lean = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    float k = float(i) - 2.0, size = i == 2 ? 0.44 : abs(k) < 1.5 ? 0.33 : 0.24;
    vec2 at = (q - vec2(k * 0.34 + 0.05 * sin(r * 40.0 + k), size * 0.72 - 0.22)) / size;
    float far = (length(at) - 1.0) * size;
    if (far < near) { near = far; lean = at; }
  }
  float cover = 1.0 - smoothstep(-0.014, 0.014, near);
  float light = 0.74 + 0.30 * clamp(dot(vec3(lean, sqrt(max(1.0 - dot(lean, lean), 0.0))), vec3(-0.30, 0.74, 0.60)), -0.4, 1.0);
  artPuff = mix(artPuff, light, cover);
  return cover;`;

const SKY_FRAG = (s: ArtStyle): string => /* glsl */ `
#include <common>
varying vec3 ART_DIR;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform float time;
uniform float fogDensity;
ART_STARS
${s.etchedSky ? '' : `// A drawn cloud: round tops on a flat base. x runs around the sky, y up it, in degrees.
${s.tubs ? 'float artPuff = 0.0;   // light on the rounded cloud\n' : ''}float artCloudBank(vec2 p, float cell, float base, float seed) {
${s.print ? PRINT_CLOUD : s.tubs ? DOUGH_CLOUD : s.clay ? `  // Three puffs on a round-ended strip. The cells meet at the back of the sky.
  vec2 id = vec2(mod(floor(p.x / cell), 360.0 / cell), seed);
  float r = artHash(id);
  if (r < 0.17) return 0.0;
  vec2 q = vec2(fract(p.x / cell) - 0.5, (p.y - base) / cell - 0.13 * artHash(id + 3.0)) / (0.12 + 0.15 * r);
  float strip = length(vec2(max(abs(q.x) - 0.72, 0.0), q.y)) - 0.145;
  float top = length(q - vec2(-0.08, 0.245)) - 0.38;
  float sides = length(vec2(abs(q.x) - 0.40, q.y - 0.15)) - 0.29;
  return 1.0 - smoothstep(-0.016, 0.016, min(strip, min(top, sides)));` : `  float id = floor(p.x / cell), hide = 0.0;
  for (float i = -1.0; i <= 1.0; i++) {
    float n = id + i, r = artHash(vec2(n, seed));
    if (r < 0.42) continue;
    float size = cell * (0.16 + 0.20 * artHash(vec2(n, seed + 3.0)));
    vec2 q = vec2(p.x - (n + 0.5 + 0.4 * (artHash(vec2(n, seed + 5.0)) - 0.5)) * cell, p.y - base - cell * 0.3 * artHash(vec2(n, seed + 9.0)));
    if (q.y < 0.0) {
      // Two thin streaks below the base.
      float streak = step(abs(q.y + size * 0.16), size * 0.022) * step(abs(q.x - size * 0.4), size * 0.9);
      hide = max(hide, streak * 0.8);
      continue;
    }
    for (float b = -2.0; b <= 2.0; b++) {
      float w = size * (0.42 - 0.09 * abs(b) + 0.12 * artHash(vec2(n * 7.0 + b, seed)));
      float edge = length((q - vec2(b * size * 0.45, 0.0)) * vec2(1.0, 0.85)) - w;
      hide = max(hide, 1.0 - smoothstep(-0.03, 0.03, edge));
    }
  }
  return hide;`}
}
`}void main() {
  vec3 d = normalize(ART_DIR);
  vec4 mood = artMood(sunColor, skyColor);
  vec3 col = artSkyAt(d, sunDir, mood);
  float day = 1.0 - mood.y, around = acos(clamp(dot(d, sunDir), -1.0, 1.0)) * 57.2958;
  // Rays and the disc belong to the real place of the sun.
  vec2 level = artWay(sunDir.xz);
  vec3 side = vec3(-level.y, 0.0, level.x), up = cross(side, sunDir);
  float turn = artAngle(dot(d, up), dot(d, side));
  ${s.etchedSky ? `// Uneven shafts fan out from the disc. The three broken rings follow the same angular radius.
  float ray = smoothstep(0.32, 0.95, sin(13.0 * turn) * 0.6 + cos(41.0 * turn) * 0.4) * (1.0 - smoothstep(6.0, 44.0, around));
  float ring = (around / ${num(s.sun.size)} - 1.07) * 14.0;
  float arc = (1.0 - smoothstep(0.0, 0.23, abs(fract(ring) - 0.5))) * smoothstep(0.25, 0.87, sin(turn * 3.0 + floor(ring) * 1.6));
  col = mix(col, art_sun(mood), 0.52 * arc * step(0.0, ring) * step(ring, 3.0) * day * (1.0 - mood.z));`
    : `float ray = smoothstep(-0.12, 0.12, sin(turn * 15.0)) * (1.0 - smoothstep(${s.print ? '6.0, 37.0' : '8.0, 70.0'}, around));`}
  col = mix(col, art_sun(mood), ray * ${num(s.sun.rays)} * day * (1.0 - mood.z));
  float disc = 1.0 - smoothstep(${num(s.sun.size)} - 0.06, ${num(s.sun.size)} + 0.06, around);
  col = mix(col, art_sun(mood), disc * day * (1.0 - 0.75 * mood.z));
${s.tubs ? `  // A flattened ball, with twelve pellets around it.
  if (day > 0.0 && around < 16.0) {
    float pellet = fract(turn * 1.9098593 + 0.5) - 0.5;
    vec2 ball = vec2(dot(d, side), dot(d, up)) * 57.2958 / ${num(s.sun.size)};
    vec2 roll = vec2(pellet * 0.5235988 * around, around - ${num(s.sun.size * 1.52)}) / vec2(0.62, 1.25);
    float on = 1.0 - smoothstep(0.94, 1.0, length(roll));
    col = mix(col, art_sun(mood) * (0.84 + 0.16 * sqrt(max(1.0 - dot(roll, roll), 0.0))), on * day * (1.0 - mood.z));
    col *= mix(1.0, 0.80 + 0.14 * ball.y + 0.20 * sqrt(max(1.0 - dot(ball, ball), 0.0)), disc * day * (1.0 - mood.z));
  }
` : s.clay ? `  float radius = around / ${num(s.sun.size)};
  float rings = 0.52 * (1.0 - smoothstep(0.017, 0.045, abs(radius - 1.16))) + 0.30 * (1.0 - smoothstep(0.008, 0.031, abs(radius - 1.35)));
  col = mix(col, ${vec(s.clay.cream)}, rings * day * (1.0 - mood.z));
` : ''}  float clear = mood.y * smoothstep(0.02, 0.2, d.y) * ${num(s.stars)} * artStars;
  if (clear > 0.0) {
    vec2 g = vec2(artAngle(d.z, d.x) * 40.0 * max(cos(asin(clamp(d.y, -1.0, 1.0))), 0.15), asin(clamp(d.y, -1.0, 1.0)) * 40.0);
    vec2 id = floor(g); float r = artHash(id);
    vec2 at = vec2(artHash(id + 3.1), artHash(id + 7.7)) * 0.7 + 0.15;
    col = mix(col, art_sun(mood), clear * step(0.86, r) * (1.0 - smoothstep(0.03, 0.06, length(fract(g) - at) / (0.6 + 2.5 * max(r - 0.86, 0.0) / 0.14))));
  }
  ${s.print ? `// The print's moon is a disc above the light's bearing, behind both banks of cloud.
  vec3 moon = vec3(level.x, 0.0, level.y) * cos(0.17) + vec3(0.0, sin(0.17), 0.0);
  float radius = length(d - moon) / ${num(2 * Math.sin(s.sun.size * Math.PI / 360))};
  float moonlight = 1.0 - smoothstep(0.98, 1.01, radius);
  col = mix(col, art_sun(mood), mood.y * artMoon * mix(0.085 * (1.0 - smoothstep(1.0, 1.9, radius)), 1.0, moonlight));
  ` : ''}if (d.y > 0.0 && d.y < 0.7) {
    ${s.etchedSky ? `// Short pairs of wind streaks. Twelve cells close the circle at the longitude seam.
    float row = d.y * 26.0 - 1.3 * d.x;
    float u = artAngle(d.z, d.x) * (12.0 / 6.2831853) + time * 0.001 + artHash(vec2(floor(row), 3.1));
    float r = artHash(vec2(mod(floor(u), 12.0), floor(row)));
    float x = fract(u) - 0.5, y = fract(row) - 0.25 - 0.54 * r - x * (0.13 + 0.32 * r);
    float bank = (1.0 - smoothstep(0.0, 0.11 - 0.12 * x, abs(y))) + 0.56 * (1.0 - smoothstep(0.0, 0.046, abs(y + 0.12)));
    bank = min(bank, 1.0) * (1.0 - mood.z) * (1.0 - smoothstep(0.0, 0.32, abs(x))) * smoothstep(0.43, 0.94, r) * smoothstep(0.02, 0.09, d.y) * (1.0 - smoothstep(0.34, 0.63, d.y));`
    : `vec2 p = vec2(artAngle(d.z, d.x), asin(d.y)) * 57.2958;
    p.x += time * 0.02;
    float bank = max(artCloudBank(p, 30.0, 7.0, 11.0), artCloudBank(p + vec2(13.0, 0.0), 45.0, 18.0, 47.0));`}
    col = mix(col, art_cloud(mood)${s.tubs ? ' * artPuff' : ''}, bank * ${num(s.clouds)} * ${s.tubs ? '1.0' : '0.9'});
  }
  ${s.etchedSky ? `// A low cloud ceiling covers the sun and the clear sky in grey weather.
  if (mood.z > 0.0) {
    vec2 sheet = d.xz / (0.17 + max(d.y, 0.0)) + time * vec2(0.003, 0.0007);
    float cloud = 0.68 * artNoise(sheet * 1.25) + 0.32 * artNoise(sheet * 3.7 + 4.7);
    vec3 blanket = mix(art_top(mood), art_cloud(mood), smoothstep(0.15, 0.93, cloud));
    vec3 air = mix(artSkyBase(d, mood), blanket, 0.59 * smoothstep(0.0, 0.25, d.y));
    col = mix(col, air, smoothstep(0.12, 0.72, mood.z));
  }
  ` : ''}// Fog hides the low sky, and dims the rest.
  col = mix(col, artMistColour(mood), artMist(fogDensity) * (1.0 - 0.5 * smoothstep(0.05, 0.8, d.y)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Each crest has a fixed centre in the water. Draw across the sightline, taper both ends and fade
// before the spacing falls below a few pixels. No screen derivatives in a water branch.
const printWater = (s: ArtStyle) => /* glsl */ `
  vec4 mood = artMood(sunColor, skyColor);
  vec3 v = cam - world;
  float dist = length(v);
  v /= max(dist, 0.01);
  vec2 away = artWay(-v.xz), right = artWay(vec2(viewMatrix[0].x, viewMatrix[2].x));
  vec3 col = mix(art_water(mood), art_deep(mood), smoothstep(0.02, 0.55, v.y));
  float path = pow(max(dot(away, artWay(sunDir.xz)), 0.0), 30.0) * (1.0 - 0.45 * mood.y) * (1.0 - 0.8 * mood.z);
  for (int i = 0; i < 3; i++) {
    float gap = ${num(s.waves.spacing)} * (i == 0 ? 1.0 : i == 1 ? 4.0 : 16.0);
    float px = dist * 0.0012 / gap, depth = px / max(v.y, 0.025);
    float fade = smoothstep(0.002, 0.008, px) * (1.0 - smoothstep(0.042, 0.15, depth));
    vec2 p = world.xz / gap + vec2(0.37, 0.81) * float(i);
    p.x += artHash(vec2(floor(p.y), 9.0));
    vec2 id = floor(p);
    float r = artHash(id), t = artHash(id + 13.2);
    float seed = artHash(id + 7.5);
    vec2 q = fract(p) - 0.5 + (vec2(r, t) - 0.5) * 0.31;
    float x = dot(q, right) / (0.12 + 0.21 * seed);
    float tip = max(0.0, 1.0 - x * x);
    float y = dot(q, vec2(-right.y, right.x)) - 0.021 * (tip + sin(time * 0.62 + r * 31.0));
    float line = (1.0 - smoothstep(0.0, depth + 0.002, abs(y) - 0.015 * tip)) * smoothstep(0.0, 0.65, tip);
    fade *= smoothstep(0.42 - path * 0.42, 0.72 - path * 0.42, artHash(id - 5.9));
    vec3 crest = mix(art_deep(mood), art_glint(mood), step(0.32, r));
    col = mix(col, mix(crest, art_sun(mood), path), line * fade * mix(${num(s.waves.lines)}, ${num(s.waves.path)}, path));
  }
  // The gold bars widen towards the viewer. Draw these even past the last visible crest.
  float row = v.y * 124.0, seed = artHash(vec2(floor(row), 17.0));
  float side = dot(away, artWay(vec2(sunDir.z, -sunDir.x))) + (seed - 0.5) * (0.28 + 0.46 * v.y);
  vec2 dash = vec2(side / (0.035 + 0.067 * seed + 0.048 * v.y), (fract(row) - 0.5 - 0.10 * sin(time * 0.7 + 31.0 * seed)) * 3.4);
  col = mix(col, art_sun(mood), (1.0 - smoothstep(0.34, 1.0, dot(dash, dash))) * path * ${num(s.waves.path)});
  return mix(col, art_glint(mood), 0.7 * (1.0 - smoothstep(0.001, 0.004, v.y)));`;

/** Water for every sea, lake and river. `far` metres away, the lines are too fine to draw and the colour carries it. */
const waterBody = (s: ArtStyle, mirror: boolean): string => s.print ? printWater(s) : /* glsl */ `
  vec4 mood = artMood(sunColor, skyColor);
  vec3 v = normalize(cam - world);
  float dist = length(cam - world), across = dist * 0.0011 / max(v.y, 0.02);   // metres of water in one pixel, going away
  vec2 p = world.xz;
  ${s.taperedWaves ? `// Light under the surface. The larger pools stay visible after the fine crests fade.
  float pool = artNoise(p * vec2(0.007, 0.018) + 0.015 * time);
  float swell = artNoise(p * vec2(0.054, 0.12) + vec2(0.08 * time, pool));
  vec3 col = mix(art_deep(mood), art_water(mood), exp(-5.3 * max(v.y, 0.0)) * (0.2 + 0.8 * pool));
  col *= 1.0 + (swell - 0.5) * 0.43 * (1.0 - smoothstep(1.0, 9.0, across));`
    : s.tubs ? `// A thin sheet lies on the deep one. Its edge is rounded: light on one side, a soft shadow on the other.
  vec2 wide = p * vec2(0.0062, 0.0085) + 0.004 * time;
  float field = 0.7 * artNoise(wide) + 0.3 * artNoise(wide * 2.7 + 5.0), px = clamp(across * 0.012, 0.0015, 0.25);
  float sheet = smoothstep(0.49 - px, 0.49 + px, field), fine = 1.0 - smoothstep(0.004, 0.03, px);
  vec3 col = mix(art_deep(mood), art_water(mood), sheet);
  col *= 1.0 + fine * (0.16 * sheet * (1.0 - smoothstep(0.49, 0.515, field)) - 0.22 * (1.0 - sheet) * smoothstep(0.455, 0.49, field));`
    : s.map ? mapWater(s.map, vec)
    : 'vec3 col = mix(art_deep(mood), art_water(mood), (1.0 - smoothstep(0.02, 0.35, v.y)) * 0.85 + 0.15);'}
  ${mirror && !(s.tubs && !s.waves.mirror) ? `#if defined(SEA_WATER) && !defined(LOW)
  float tidal = 1.0 - smoothstep(0.6, 2.0, abs(world.y - seaLevel));   // the mirror is the sea's, not a pond's on a hill
  if (reflectionOn > 0.5 && tidal > 0.0) {
    vec2 uv = vec2(gl_FragCoord.x, waterViewport.y - gl_FragCoord.y) / waterViewport;
    uv.x += ${s.clay ? '0.0015 * sin(p.y * 0.12 + time * 0.5)' : '0.004 * sin(p.y * 0.9 + time)'};
    vec4 land = texture2D(tReflection, clamp(uv, reflectionTexel * 0.5, 1.0 - reflectionTexel * 0.5));
    col = mix(col, land.rgb, land.a * tidal * ${num(s.waves.mirror)});
  }
#endif` : ''}
  float line = 0.0;
${s.taperedWaves ? `  // A glint lies across the line of sight. Stagger the rows and keep both tips inside the moving cell.
  vec2 right = artWay(vec2(viewMatrix[0].x, viewMatrix[2].x));
  float shine = 0.0;
  #ifdef LOW
  across *= 2.4;
  #endif
  for (int i = 0; i < 3; i++) {
    float gap = ${num(s.waves.spacing)} * (i == 0 ? 1.0 : i == 1 ? 3.7 : 13.0);
    float px = across / gap;
    vec2 q = (p + vec2(0.35, 0.17) * time * (1.0 + float(i))) / gap;
    q.x += artHash(vec2(floor(q.y), 3.7));
    vec2 seed = vec2(artHash(floor(q)), artHash(floor(q) + 23.0));
    vec2 delta = fract(q) - 0.5 - (seed - 0.5) * 0.26;
    float x = dot(delta, right);
    float y = dot(delta, vec2(-right.y, right.x)) + 0.004 * sin(13.0 * x + 6.28 * seed.x + time * 0.4);
    float taper = 1.0 - smoothstep(0.055, 0.21 + 0.14 * seed.y, abs(x));
    float stroke = taper * (1.0 - smoothstep(0.0, clamp(px * 0.96, 0.001, 0.074), abs(y)));
    float fade = smoothstep(0.0016, 0.005, px * max(v.y, 0.02)) * (1.0 - smoothstep(0.06, 0.22, px));
    float gleam = 0.5 + 0.5 * sin(seed.x * 23.0 + seed.y * 11.0 + time * 0.34);
    line = max(line, stroke * fade * smoothstep(0.32, 0.94, gleam));
    shine = max(shine, stroke * fade * (0.4 + gleam));
  }` : `${s.clay ? `  vec2 axis = artWay(vec2(viewMatrix[0].z, viewMatrix[2].z));
` : ''}  for (int i = 0; i < 3; i++) {
${s.clay ? `    // Short, round-ended glints. Their centres stay put in the water as the car moves.
    float gap = ${num(s.waves.spacing)} * (i == 0 ? 1.0 : i == 1 ? 5.0 : 25.0), px = across / gap;
    vec2 grid = p / gap + float(i) * 7.3, id = floor(grid);
    float r = artHash(id), drift = 0.03 * sin(time * 0.8 + r * 6.28);
    vec2 q = fract(grid) - 0.5 + 0.40 * (vec2(artHash(id + 9.0), artHash(id + 17.0)) - 0.5);
    float d = length(vec2(max(0.0, abs(dot(q, vec2(axis.y, -axis.x))) - 0.12 - 0.10 * r), dot(q, axis) + drift));
    float fade = (1.0 - smoothstep(0.028, 0.11, px)) * (i == 0 ? 1.0 : smoothstep(0.005, 0.016, px));
    line = max(line, fade * step(0.80, r) * (1.0 - smoothstep(0.010, 0.029 + px, d)));` : `    // Three sizes of the same drawn wave, each for its own distance.
    float gap = ${num(s.waves.spacing)} * (i == 0 ? 1.0 : i == 1 ? 5.0 : 25.0);
    float row = (p.y * 0.86 + p.x * 0.51) / gap + 0.22 * time / (1.0 + float(i));
    float along = (p.x * 0.86 - p.y * 0.51) / gap;
    float scallop = abs(sin(along * 1.2 + 2.6 * artHash(vec2(floor(row), 4.0)))) * 0.28;
    float at = abs(fract(row + scallop) - 0.5), px = across / gap;
    float gapLine = step(0.45, artNoise(vec2(along * 0.45, floor(row + scallop) * 3.7)));
    line = max(line, (1.0 - smoothstep(0.022, 0.022 + max(px, 0.004), at)) * gapLine * (1.0 - smoothstep(0.03, 0.12, px)) * (i == 0 ? 1.0 : smoothstep(0.002, 0.007, px)));`}
  }`}
  col = mix(col, art_glint(mood), line * ${num(s.waves.lines)} * 0.75);
  // The sun's path: dashes of light that gather toward the sun.
  vec2 toSun = artWay(sunDir.xz), away = artWay(-v.xz);
  float path = pow(max(dot(toSun, away), 0.0), 60.0) * (1.0 - smoothstep(0.1, 0.5, v.y)) * (1.0 - mood.y) * (1.0 - 0.8 * mood.z);
  ${s.taperedWaves ? `// As the crests get too small, the broken reflection still follows the bearing of the sun.
  vec2 sunPath = vec2(dot(away, vec2(-toSun.y, toSun.x)) * 28.0, v.y * 144.0 + time * 0.31);
  float row = artHash(vec2(floor(sunPath.y), 2.1));
  sunPath.x += 13.0 * row;
  float spark = artHash(floor(sunPath));
  vec2 offset = abs(fract(sunPath) - vec2(0.5, 0.26 + 0.48 * fract(spark * 17.0)));
  float glimmer = (1.0 - smoothstep(0.07, 0.31 + 0.17 * row, offset.x)) * (1.0 - smoothstep(0.0, 0.25, offset.y));
  float dash = min(1.0, 0.02 + 0.055 * pool + 2.5 * shine + glimmer * smoothstep(0.31, 0.94, spark));`
    : `float dash = ${s.clay ? '0.28 + 0.72 * line' : 'step(0.62 - 0.25 * path, artNoise(vec2(dot(p, vec2(-toSun.y, toSun.x)) * 0.25, dot(p, toSun) * 0.9 / (1.0 + dist * 0.01)) + time * 0.4))'};`}
  col = mix(col, art_sun(mood), path * dash * ${num(s.waves.path)});
  return col;`;

/** Swap the whole body of one GLSL function. A missing function is left alone: not every shader has every one. */
function body(source: string, head: string, text: string): string {
  const start = source.indexOf(head);
  if (start < 0) return source;
  let depth = 1, at = start + head.length;
  for (; depth > 0 && at < source.length; at++) depth += source[at] === '{' ? 1 : source[at] === '}' ? -1 : 0;
  return source.slice(0, start + head.length) + '\n' + text + '\n}' + source.slice(at);
}

/** One shader material's fragment text in the style. Text with no known line comes back as it is. */
export function restyle(source: string, s: ArtStyle, transparent = false, ink = true): string {
  let out = source;
  const swap = (from: string, to: string) => { out = out.split(from).join(to); };
  const land = (hex: number) => vec(hex, 1 / LAND_GAIN);
  // The fine grain of every surface comes from one noise function.
  if (out.includes('float vnoise(vec2 p) {') && !out.includes('float artGrain(')) {
    swap('float vnoise(vec2 p) {', 'float artGrain(vec2 p) {');
    swap('float fbm(vec2 p) {', `float vnoise(vec2 p) { return ${s.grain > 0 ? `mix(0.5, artGrain(p), ${num(s.grain)})` : '0.5'}; }\nfloat fbm(vec2 p) {`);
  }
  out = body(out, 'vec3 skyAt(vec3 d) {', '  return artSkyAt(d, sunDir, artMood(sunColor, skyColor));');
  out = body(out, 'vec3 applyFog(vec3 col, vec3 world, vec3 cam) {', `  vec3 v = world - cam;
  float hmid = max(0.5 * (world.y + cam.y), 0.0);
  vec4 mood = artMood(sunColor, skyColor);
  float dist = length(v);
  col = artFog(col, 1.0 - exp(-dist * min(fogDensity, 0.00014) * ${num(s.haze)} * exp(-hmid / 900.0)), mood);
  return artMisty(col, dist, fogDensity, mood);`);
  out = body(out, 'vec3 waterColor(vec3 world, vec3 cam, float depthHint) {', waterBody(s, false));
  out = body(out, 'vec3 inlandWaterColor(vec3 world, vec3 cam, float depthHint) {', waterBody(s, false));
  out = body(out, 'vec3 waterColor(vec3 world, vec3 cam, float depthHint, float footprint) {', waterBody(s, true));
  const g = s.ground;
  if (s.map) {
    // The paper comes right up to a road's casing and a brook's line.
    swap('albedo = mix(albedo, gravel, shoulder * 0.85', 'albedo = mix(albedo, gravel, 0.0');
    swap('albedo = mix(albedo, vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine), under * 0.55);', '');
    swap(', rank * 0.6);', ', 0.0);');
    swap(', wet * 0.85);', ', 0.0);');
    swap('brookWater = (1.0 - smoothstep(bhalf - baa, bhalf + baa, bdist)) * open;', 'brookWater = (1.0 - smoothstep(max(bhalf, 1.2 * baa) - baa, max(bhalf, 1.2 * baa) + baa, bdist)) * open;');
  }
  const stoneLight = (n: string, grain: string) => `mix(${vec(s.air.day.shade, 1.4)}, vec3(0.40), smoothstep(-0.75, 0.95, dot(${n}, sunDir) + 0.20 * (${grain})))`;
  if (s.fieldRelief) {
    // Keep the gravel's own wheel paths. At this grain the brightest stone is 0.258, above the road pass's 0.23 cut.
    const tracks = 'surface = mix(gravel, gravel * 0.72, track);';
    swap('float track = smoothstep(0.55, 0.15, abs(rdist - rhalf * 0.5));\n      ' + tracks,
      `float track = 1.0 - smoothstep(0.15, 0.55, abs(rdist - rhalf * 0.5));\n      ${tracks}\n      surface *= 0.87;`);
    // Shade the stone after the quarry has chosen its own rock. Its pale loose fill also catches the light.
    swap('  albedo = mix(albedo, rock, w.x);', `#ifdef QUARRY
  vec3 stone = ${stoneLight('normal', 'fine - 0.5')};
#else
  float rib = sin(en.y * 0.68 + en.x * 0.20);
  float stone = 0.19 + 0.40 * smoothstep(0.12, 0.95, dot(normal, sunDir) + 0.16 * rib);
#endif
  albedo = mix(albedo, rock * stone, w.x);`);
    swap('    albedo=mix(albedo,gypsum,w.x);', `    albedo=mix(albedo, gypsum * ${stoneLight('normal', 'broad - 0.5')}, w.x);`);
    swap('    albedo = mix(albedo, gypsum, w.x);',
      '    albedo = mix(albedo, gypsum * (0.19 + 0.40 * smoothstep(0.12, 0.95, dot(normal, sunDir) + 0.16 * ribs)), w.x);');
    swap('sand = vec3(.83,.805,.74);', 'sand = vec3(.83,.805,.74) * stone;');
    const sand = 'sand = mix(vec3(.79,.765,.695),vec3(.89,.87,.81),sandGrain)';
    swap(sand + ';', `${sand} * ${stoneLight('normal', 'sandGrain - 0.5')};`);
    // The quarry overlay shows at the edges of pads and on steep ground. Match the road dust that covers it.
    for (const start of ['if(inQuarry)stone=', 'vec3 dust=']) swap(start + 'vec3(.74,.72,.66)*', start + '0.29*vec3(.74,.72,.66)*');
  }
  if (s.snow !== undefined) swap('vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);',
    `float snowFace = smoothstep(0.01, 0.65, dot(n, sunDir));
    vec3 snow = ${land(s.snow)} * mix(snowLo, snowHi, smoothstep(0.36, 0.62, fine * 0.4 + mid * 0.6)) * (0.40 + 0.73 * snowFace);`);
  out = body(out, 'vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {', s.tubs ? `  // A green sheet on a lime one. \`inside\` is metres from the cut edge.
#ifdef GROUND_CLASSES
  if (cls == 6.0 || cls == 7.0 || cls == 10.0 || cls == 12.0) return ${land(s.road.gravel)};
#endif
  float px = max(distance(p, cameraPosition.xz) * 0.002, 0.015);
  vec2 q = p * 0.011, w = p * 0.031 + 9.0;
  float field = 0.65 * artNoise(q) + 0.35 * artNoise(w) - 0.50;
#ifdef LOW
  return mix(${land(g.grass)}, ${land(g.grass2)}, smoothstep(-px, px, field * 110.0));
#else
  vec2 rise = vec2(0.65 * artNoise(q + vec2(0.011, 0.0)) + 0.35 * artNoise(w + vec2(0.031, 0.0)), 0.65 * artNoise(q + vec2(0.0, 0.011)) + 0.35 * artNoise(w + vec2(0.0, 0.031))) - 0.50 - field;
  float inside = field / max(length(rise), 0.005), on = smoothstep(-px, px, inside), close = 1.0 - smoothstep(0.2, 0.7, px);
  artTilt = -artWay(rise) * 0.85 * on * (1.0 - smoothstep(0.0, 0.9, inside)) * close;
  artDip = 0.30 * (1.0 - on) * exp(min(inside, 0.0) / 0.35) * close;
  return mix(${land(g.grass)}, ${land(g.grass2)}, on);
#endif` : `  float patches = smoothstep(${s.clay ? '0.14, 0.86' : s.fieldRelief ? '0.29, 0.71' : '0.47, 0.53'}, 0.65 * artNoise(p * 0.011) + 0.35 * artNoise(p * 0.037 + 9.0));
  vec3 grass = mix(${land(g.grass)}, ${land(g.grass2)}, patches), rough = mix(${land(g.rough)}, ${land(g.grass2)}, patches * 0.6);
  vec3 c = grass;
  if (cls > 4.5 || cls < 0.5) c = mix(rough, grass, ${s.clay ? '0.9' : '0.35'});
  else if (cls < 1.5) c = ${s.clay ? `mix(grass, ${land(g.forest)}, 0.12 + 0.22 * patches)` : land(g.forest)};
#ifdef GROUND_CLASSES
  if (cls == 6.0) c = mix(vec3(0.25, 0.23, 0.185), rough, 0.2);
  else if (cls == 7.0) c = vec3(0.25, 0.25, 0.23);
  else if (cls == 8.0 || cls == 9.0) c = mix(${land(g.forest)}, rough, ${s.clay ? '0.74' : '0.35'});
  else if (cls == 10.0) c = vec3(0.34, 0.30, 0.21);
  else if (cls == 11.0 || cls == 13.0) c = rough;
  else if (cls == 12.0) c = vec3(0.24, 0.22, 0.18);
#endif
  ${s.clay ? `vec4 mood = artMood(sunColor, skyColor);
  c = mix(c, mix(rough, ${land(g.gold)}, 0.48 + 0.28 * patches), mood.x * 0.40);
  c = mix(c, ${land(s.clay.mint)}, mood.y * 0.30);
  ` : s.fieldRelief ? `float tufts = 0.6 * (artNoise(p * vec2(2.1, 3.5)) - 0.5) + 1.3 * (fine - 0.5);
  c *= 1.0 + clamp(tufts, -0.56, 0.56) * (1.0 - smoothstep(28.0, 100.0, distance(p, cameraPosition.xz)));
  ` : ''}return c;`);
  out = body(out, 'vec3 leafColor(float r, float v, float turned, float dull, float red, float yel) {', `  vec3 c = mix(${land(g.conifer)}, ${land(g.forest)}, step(0.7, v) * 0.5);
  if (r < red) c = turned < 0.82 ? ${land(g.red)} : ${land(g.green)};
  else if (r < red + yel) c = turned < 0.78 ? ${land(g.gold)} : ${land(g.green)};
  return c;`);
  out = body(out, 'vec3 farForest(vec2 p, float red, float yel, vec2 footprint) {', s.tubs ? `  // Broad sheets in the measured shares: pine with green on it, and orange, yellow or red where the hardwoods stand.
  float size = sqrt(footprint.x * footprint.y), e = clamp(size * 0.007, 0.012, 0.3), hardwood = min(red + yel, 0.94), rust = red / max(red + yel, 0.001);
  vec3 pick = vec3(0.7 * artNoise(p * 0.0072) + 0.3 * artNoise(p * 0.021 + 3.0), artNoise(p * 0.0061 + 31.0), artNoise(p * 0.0088 + 57.0));
  pick = clamp((pick - 0.5) * 1.5 + 0.5, 0.0, 1.0);
  vec3 c = mix(${land(g.conifer)}, ${land(g.green)}, smoothstep(0.62 - e, 0.62 + e, pick.z));
  vec3 turned = mix(${land(g.gold)}, ${land(s.road.yellow)}, smoothstep(0.66 - e, 0.66 + e, pick.z));
  turned = mix(turned, ${land(g.red)}, smoothstep(1.0 - rust - e, 1.0 - rust + e, pick.y));
  c = mix(c, turned, smoothstep(1.0 - hardwood - e, 1.0 - hardwood + e, pick.x));
#ifndef LOW
  float close = 1.0 - smoothstep(1.2, 5.0, size);
  if (close > 0.01) {
    vec2 off;
    float rim = crownCell(p / 11.0, off).z;
    artTilt = -off * 1.5 * close;
    artDip = 0.34 * smoothstep(0.42, 0.78, rim) * close;
  }
#endif
  return c;` : s.print ? `  // Broad patches within the measured mix of hardwoods and conifers.
  float hardwood = red + yel, rust = red / max(hardwood, 0.001);
  vec2 pick = 0.06 + 0.88 * vec2(artNoise(p * 0.008), artNoise(p * 0.006 + 4.0));
  vec3 grove = mix(${land(s.print.autumn.gold)}, ${land(s.print.autumn.rust)}, smoothstep(pick.y - 0.06, pick.y + 0.06, rust));
  return mix(${land(g.conifer)}, grove, 0.82 * smoothstep(pick.x - 0.06, pick.x + 0.06, hardwood));` : s.clay ? `  // Give the hill a quiet body colour and round the tops of groups of trees.
  float hardwood = min(red + yel, 1.0);
  vec3 autumn = ${land(g.red)} * red + ${land(g.gold)} * yel;
  float stand = artNoise(p / 105.0);
  vec3 grove = mix(${land(g.conifer)}, ${land(g.forest)}, 0.58);
  grove += (0.14 + 0.46 * stand) * (0.66 * autumn - 0.74 * hardwood * grove);
#ifdef LOW
  return grove * (0.90 + 0.20 * stand);
#else
  float detail = 1.0 - smoothstep(3.0, 16.0, sqrt(footprint.x * footprint.y));
  if (detail < 0.01) return grove;
  vec2 off;
  vec3 cell = crownCell(p / 34.0, off);
  float dome = 1.0 - smoothstep(0.0, 0.72, cell.z);
  vec3 crown = grove + (0.06 * ${land(g.green)} + 0.12 * autumn) * artHash(cell.xy);
  return mix(grove * (1.0 - 0.14 * detail), crown * (1.23 - 0.7 * dot(off, sunDir.xz)), dome * detail);
#endif` : `  // Whole groves in one colour, in the measured shares. They blend to the stand's mean where a pixel is wider than a grove.
  float con = max(1.0 - red - yel, 0.0), pick = clamp((artNoise(p * 0.035) - 0.5) * 1.5 + 0.5, 0.0, 1.0), e = 0.04;
  vec3 grove = mix(mix(${land(g.conifer)}, ${land(g.gold)}, smoothstep(con - e, con + e, pick)), ${land(g.red)}, smoothstep(con + yel - e, con + yel + e, pick));
  vec3 mean = ${land(g.conifer)} * con + ${land(g.red)} * red + ${land(g.gold)} * yel;
  ${s.fieldRelief ? `mean = mix(mean, ${land(g.forest)}, 0.62);
  return mix(grove, mean, 0.46 + 0.54 * smoothstep(0.3, 5.0, sqrt(footprint.x * footprint.y)));`
    : 'return mix(grove, mean, smoothstep(6.0, 30.0, sqrt(footprint.x * footprint.y)));'}`);
  // The shoulder is the gravel road's own stone, darker, so the driving part stays the brightest. Only a gravel
  // shoulder: a rough stretch keeps its grass and brush (roughVerge). Only the shoulder:
  // a gravel road's own surface is made from `gravel` too, and is coloured with the roads below.
  if (!out.includes('mix(0.62, 0.52, paved)')) swap('    albedo = mix(albedo, gravel, shoulder * 0.85',
    `#ifdef ROAD_PAVEMENT\n    if (rough < 0.5)   // \`rough\` exists only with pavement (not in 1884 or the stunt land)\n#endif\n    gravel = ${land(s.road.gravel)} * mix(0.62, 0.52, paved) * clamp(artLum(gravel) / 0.2, 0.45, 1.15);\n    albedo = mix(albedo, gravel, shoulder * 0.85`);
  if (s.clay) {
    out = body(out, 'vec3 treeColor(vec2 p, vec2 world, float big, float dist, vec2 footprint) {', `  vec2 shares = canopyShares(world, smoothstep(0.36, 0.60, big));
  return farForest(world, shares.x, shares.y, footprint);`);
    // The grass switch still draws every tuft. Keep a short pile and give it the field's paint.
    swap('paint *= mix(0.38, 1.48, sqrt(tip));', 'if (tip > 0.065) discard;\n  paint = vPaint * (0.98 + 0.4 * tip);');
    swap('through * shade * tip * 0.65', 'through * shade * tip * 0.025');
    swap('nightLight(vWorld, vNormal, 1.0)', 'nightLight(vWorld, vNormal, 0.0)');
    swap('ring * (0.20 + 0.12 * vnoise(p * 11.0))', 'ring * 0.015');
    swap('vec3(0.170, 0.125, 0.070) * (0.8 + 0.4 * fine)', `mix(albedo, ${land(g.forest)}, 0.65)`);
    swap('float onRoad = 0.0;', 'float onRoad = 0.0, artStripe = 0.0;');
    swap('albedo = mix(albedo, gravel, shoulder * 0.85', 'albedo = mix(albedo, gravel, smoothstep(0.22, 0.76, shoulder)');
    // A quadratic filter moves smoothly across the same nine shadow texels.
    swap('lit += step(c.z - 0.00035, unpackRGBAToDepth(texture2D(tShadow, c.xy + vec2(float(i), float(j)) * shadowTexel)));', `{
      vec2 o = vec2(float(i), float(j)), d = abs(o + 0.5 - fract(c.xy / shadowTexel));
      vec2 w = mix(0.75 - d * d, 0.5 * (1.5 - d) * (1.5 - d), step(0.5, d));
      lit += 9.0 * w.x * w.y * step(c.z - 0.00035, unpackRGBAToDepth(texture2D(tShadow, c.xy + o * shadowTexel)));
    }`);
    // The washboard phase shimmers on a twisted road cell. Show its mean there and beyond the pixel limit.
    out = body(out, '    if (wash > 0.5) {', `      vec2 along = artWay(vec2(sa - sc, sb - sa));
      float ridges = (1.0 - step(0.001, abs(sa - sb - sc + sd))) * (1.0 - smoothstep(0.07, 0.30, landFootprint.y));
      float crest = cos(dot(p, along) * 10.134) * ridges;
      surface *= 1.0 - (0.14 + 0.024 * crest) * (1.0 - smoothstep(25.0, 90.0, dist)) * (1.0 - jump);`);
    // Snow starts in scene light. Fit its brightest parts under paper white and preserve the road's own snow mask.
    swap('vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);', s.tubs ? `vec3 snow = ${land(s.clay.snow)};` : `float drift = 0.54 + 0.30 * (artNoise(p * 0.087) - 0.5) + 0.8 * dot(n.xz, sunDir.xz);
    vec3 snow = mix(${land(s.clay.snow)}, ${land(s.air.grey.bright)}, clamp(drift, 0.0, 1.0));
    // Use the game's mask for the cool undercoat too. No tint below the tideline, in brooks or on cliffs.
    float bank = groundCover * (1.0 - tree) * (1.0 - onRoad) * (1.0 - smoothstep(0.38, 0.65, slope));
#ifdef GROUND_CLASSES
    if (cls == 10.0) bank = 0.0;
#endif
#ifdef COAST_SHORE
    bank *= 1.0 - smoothstep(0.01, 0.20, max(max(vCoast.x, vCoast.y), max(vCoast.z, vCoast.w)));
#endif
    albedo = mix(albedo, ${land(s.clay.snow)} * 0.58, bank * 0.72);
    albedo = mix(albedo, ${land(s.clay.winterGravel)} * artLum(albedo) / artLum(${land(s.road.gravel)}),
      winterCover * (isGravel + isTrackOrTrail) * onRoad * 0.92);`);
    // The snow can hide the paint. Do not light the covering snow as a reflector.
    if (!out.includes('artStripe *= 1.0 - snowMix;')) swap('albedo = mix(albedo, snow, snowMix);',
      'artStripe *= 1.0 - snowMix;\n    albedo = mix(albedo, snow, snowMix);');
  }
  if (s.tubs) {
    const { road, clay } = s;
    const sand = land(road.gravel), brown = land(clay!.bark), black = land(road.asphalt), yellow = land(road.yellow), white = land(road.white), snow = land(clay!.cream), pink = land(clay!.rose);
    // The stone beside pavement is a sheet under the road. Beside gravel it is a brown one.
    // A rough stretch has no stone beside it: the grass comes up to the wheels.
    swap('albedo = mix(albedo, gravel, smoothstep(0.22, 0.76, shoulder)', `gravel = paved > 0.5 ? ${sand} : ${brown};
#ifdef ROAD_PAVEMENT
    if (rough > 0.5) gravel = ${land(g.rough)};
#endif
    albedo = mix(albedo, gravel, smoothstep(0.40, 0.60, shoulder)`);
    swap('surface = mix(surface, vec3(0.550, 0.400, 0.040), yellow * wear * fade);', 'artCentre = 1.0 - jump;');
    swap('surface = mix(surface, vec3(0.550, 0.550, 0.520), white * wear * fade);', 'artEdge = 1.0;');
    swap('float onRoad = 0.0, artStripe = 0.0;', 'float onRoad = 0.0, artStripe = 0.0, artCentre = 0.0, artEdge = 0.0;');
    // Lots (paved-shader.ts): a black sheet or a sand one, with a cut edge and white lines.
    out = body(out, 'vec3 pavedLotAsphalt(vec2 p) {', `  return ${black};`);
    out = body(out, 'vec3 pavedLotGravel(vec2 p) {', `  return ${sand};`);
    out = body(out, 'float pavedEdge(float v,vec2 p) {', `  float px = clamp(distance(p, cameraPosition.xz) * 0.001, 0.01, 0.4);
  return smoothstep(0.5 - px, 0.5 + px, v);`);
    swap('lotRim=smoothstep(0.03,0.2,lotClass.r)*', 'lotRim=0.0*');
    swap('albedo=mix(albedo,vec3(.47,.47,.44),pavedStallPaint(p,stallAA)*', `albedo=mix(albedo,${white},min(1.0,1.9*pavedStallPaint(p,stallAA))*`);
    // A gravel yard is a sheet too.
    if (!out.includes('artCover(gravelOverlay);')) swap('albedo=mix(albedo,stone,gravelOverlay);', 'albedo=mix(albedo,stone,gravelOverlay); artCover(gravelOverlay);');
    if (!out.includes('artHeld = max(hardPaved, lotGravel);')) swap('  canopy *= 1.0-hardPaved;\n', '  canopy *= 1.0-hardPaved;\n  artHeld = max(hardPaved, lotGravel); artCover(artHeld);\n');
    swap('  albedo = mix(albedo, vec3(0.240, 0.210, 0.170), (1.0 - smoothstep(0.3, 1.4, vGround - seaLevel)) * step(canopy, 1.0));', `  float beach = (1.0 - smoothstep(0.3, 1.4, vGround - seaLevel)) * step(canopy, 1.0);
  albedo = mix(albedo, vec3(0.240, 0.210, 0.170), beach); artCover(smoothstep(0.4, 0.6, beach));`);
    // Winter: the far woods are pine with sheets of snow on them.
    swap('albedo = mix(albedo, mix(vec3(0.053, 0.077, 0.066), snow, 0.44 * n.y * mid), tree * winterCover);',
      `albedo = mix(albedo, mix(${land(g.conifer)}, ${snow}, smoothstep(0.47, 0.53, artNoise(p * 0.011) + 0.25 * (n.y - 0.9))), smoothstep(0.40, 0.60, tree) * smoothstep(0.1, 0.5, winterCover));`);
    swap('  albedo = mix(albedo, mix(albedo, ' + land(g.forest) + ', 0.65), under * 0.55);', `  albedo = mix(albedo, ${land(g.green)}, smoothstep(0.42, 0.58, under)); artCover(smoothstep(0.42, 0.58, under));`);
    swap('  if (tree > 0.001) albedo = mix(albedo, treeColor(p + vWorld.y * vec2(0.71, 0.37), p, big, dist, landFootprint), tree);', `  if (tree > 0.001) {
    artCover(tree);
    vec3 open = vec3(artTilt, artDip); artTilt = vec2(0.0); artDip = 0.0;
    vec3 wood = treeColor(p + vWorld.y * vec2(0.71, 0.37), p, big, dist, landFootprint);
    artTilt = open.xy + artTilt * tree; artDip = open.z + artDip * tree;
    albedo = mix(albedo, wood, smoothstep(0.40, 0.60, tree)); artHeld = max(artHeld, tree);
  }`);
    // White and pink in the gypsum; brown, orange and sand in the other beds and on steep banks.
    swap('  albedo = mix(albedo, soil, smoothstep(0.55, 0.9, slope) * 0.7);', `  if (slope > 0.90) albedo = artBeds(p, vGround, dist, ${brown}, ${land(g.gold)}, ${sand});`);
    if (!out.includes('float cliff =')) swap('  coastSurface(p, vGround, fine, dist, albedo, n);', `  coastSurface(p, vGround, fine, dist, albedo, n);
#ifdef CAUSEWAY_RIPRAP
  if (vCoast.w * coastOn > 0.03) { albedo = ${brown}; artCover(1.0); }
#else
  {
    vec4 w = vCoast * coastOn;
#ifdef QUARRY
    // There y says wet and z is the lake's level. The paint stops at the edge of the workings.
    w.yz = vec2(0.0);
    if (p.x < quarryBox.x || p.x > quarryBox.z || p.y < quarryBox.y || p.y > quarryBox.w || p.y + coastOrigin.y > 47000.0) w = vec4(0.0);
#endif
    float cliff = max(w.x, max(w.y, w.z)), h = seaLevel + (vGround - seaLevel) / coastExag;
    if (w.w > 0.3) { albedo = ${sand}; artCover(1.0); }
    if (cliff > 0.3) albedo = w.x >= max(w.y, w.z) ? artBeds(p, h, dist, ${snow}, ${pink}, ${snow}) : artBeds(p, h, dist, ${brown}, ${land(g.gold)}, ${sand});
  }
#endif`);
    for (const done of ['    albedo = mix(albedo, surface, onRoad * roadPaint);', '    albedo = mix(albedo, surface, onRoad);']) if (out.includes(done) && !out.includes('vec2 outward =')) swap(done, `    {
      // A sheet rolled flat, with a rounded edge. \`outward\` points away from the middle of the road.
      vec2 outward = artWay(vec2(sb - sa + sd - sc, sc - sa + sd - sb)) * (rsigned < 0.0 ? -1.0 : 1.0) * (oneRoad ? 1.0 : 0.0);
      float close = 1.0 - smoothstep(0.10, 0.45, aa), lip = 1.0 - smoothstep(0.0, 0.34, rhalf - rdist), lean = 1.15 * lip * lip, dip = 0.0;
      if (rkind < 2.5 || rkind > 12.5) {
        // Strips on top: two yellow ones in the middle and a white one along each edge, where the road has them. A runway has white
        // lines, and the yellow ones of the drag strip.
        float mark = rkind > 12.5 ? smoothstep(0.2, 0.3, surface.r) : 0.0;
        bool gold = rkind > 12.5 && surface.b < 0.5 * surface.r;
        vec2 from = (vec2(rdist - 0.20, rdist - rhalf + 0.36) ) / vec2(0.135, 0.12), strip = (1.0 - smoothstep(vec2(1.0) - aa * 4.0, vec2(1.0) + aa * 4.0, abs(from))) * vec2(artCentre, artEdge);
        mark = max(mark, max(strip.x, strip.y));
        surface = mix(${black}, gold || strip.x > strip.y ? ${yellow} : ${white}, mark);
        lean = mix(lean, strip.x > strip.y ? from.x * 1.2 : from.y * 1.2, max(strip.x, strip.y));
        vec2 beside = exp(-max(abs(from) - 1.0, 0.0) * 2.2) * vec2(artCentre, artEdge);
        float round = strip.x > strip.y ? from.x : from.y;
        dip = mix(0.5 * max(beside.x, beside.y), 0.30 * round * round - 0.06, max(strip.x, strip.y));
        artStripe = mark * onRoad${done.includes('roadPaint') ? ' * roadPaint' : ''};
      } else if (rkind < 3.5) {
        // Two grooves where the wheels pressed the gravel sheet. It is smooth: a washboard road has no ridges here.
        float from = clamp((rdist - rhalf * 0.5) / 0.55, -1.0, 1.0), press = 1.0 - from * from;
        surface = ${sand};
        lean -= 1.1 * from * press;
        dip = 0.13 * press;
      } else if (rkind < 4.5) surface = mix(${land(g.grass)}, ${brown}, smoothstep(0.35, 0.55, 1.0 - smoothstep(0.2, 0.45, abs(rdist - 0.75))));
      else if (rkind < 5.5) surface = ${sand};
      else surface = rkind > 11.5 ? ${land(g.green)} : rkind > 8.5 && rkind < 9.5 ? ${snow} : ${sand};
${out.includes('float hole =') ? `      float dent = smoothstep(0.0, 0.03, hole) * (1.0 - smoothstep(120.0, 400.0, dist));
      surface = mix(surface, ${brown}, dent); artStripe *= 1.0 - dent;
      dip = mix(dip, 0.34 * smoothstep(0.02, 0.09, hole), dent);
` : ''}      float side = smoothstep(0.40, 0.60, shoulder) * step(rkind, 11.5), sheet = max(onRoad, side);
      vec2 tilt = outward * close * (onRoad > 0.5 ? lean : 2.6 * shoulder * (1.0 - shoulder));
      dip = onRoad > 0.5 ? dip * close : 0.42 * exp(-max(rdist - rhalf, 0.0) / 0.13) * close;
      artCover(sheet); artTilt += tilt * sheet; artDip += dip * sheet; artHeld = max(artHeld, sheet);
    }
${done}`);
    // Snow is a white sheet with a cut edge. Thin snow is a sheet with holes, and never a grey mix.
    if (!out.includes('artHeld = max(artHeld, snowMix);')) swap('artStripe *= 1.0 - snowMix;', `float cut = clamp(max(landFootprint.x, landFootprint.y) * 0.5, 0.02, 0.30);
    snowMix = smoothstep(0.5 - cut, 0.5 + cut, snowMix + 0.9 * (artNoise(p * 0.55) - 0.5) * (1.0 - abs(2.0 * snowMix - 1.0)));
    artHeld = max(artHeld, snowMix); artCover(snowMix * 0.6);
    artStripe *= 1.0 - snowMix;`);
    // Whatever the paint was made from, it comes out as one tub. Snow is a white sheet on top, so this comes after it.
    if (out.includes('vec3 albedo = groundColor(')) swap('  float diff = max(dot(n, sunDir), 0.0);', `  albedo = mix(artTub(albedo * ${num(LAND_GAIN)}) * ${num(1 / LAND_GAIN)}, albedo, clamp(artHeld, 0.0, 1.0));
  n = normalize(n + vec3(artTilt.x, artLedge, artTilt.y));
  float diff = max(dot(n, sunDir), 0.0), artSettled = 1.0;`);
  }
  // Roads: one clear colour each, and whole lines. The shape, the width and the lines' places are the land's own.
  // (The 1884 land has no `roadPaint`: eras/cart-programs.ts.)
  for (const roadDone of ['    albedo = mix(albedo, surface, onRoad * roadPaint);', '    albedo = mix(albedo, surface, onRoad);']) if (!s.tubs && !s.map && out.includes(roadDone) && !out.includes('float most = max(surface.r, surface.g)')) swap(roadDone, `    if (rkind < 2.5 || rkind > 12.5) {
      float most = max(surface.r, surface.g), mark = smoothstep(0.14, 0.34, most);
      surface = mix(${land(s.road.asphalt)} * clamp(0.75 + 4.5 * artLum(surface), 0.6, 1.15), mix(${land(s.road.white)}, ${land(s.road.yellow)}, smoothstep(0.25, 0.5, (surface.g - surface.b) / max(most, 0.01))), mark);
${s.clay ? `      artStripe = mark * onRoad${roadDone.includes('roadPaint') ? ' * roadPaint' : ''};
` : ''}    } else if (rkind < 5.5) surface = mix(surface, ${land(s.road.gravel)} * clamp(artLum(surface) / 0.2, 0.45, 1.15), 0.85);
${roadDone}`);
  const mood = 'artMood(sunColor, skyColor)';
  if (s.map) {
    const m = s.map;
    if (!out.includes('float artContours(')) {
      if (out.includes('void main() {') && out.includes('vec4 nm = texture2D(tNormal, tuv);')) swap('vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {', mapHead() + 'vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {');
      // Before any discard: a derivative after one is undefined.
      swap('  float footprintX = length(dFdx(vWorld.xz))', `  artRise = vec2(dFdx(vGround), dFdy(vGround)) / farExag; artStep = vec4(dFdx(vWorld.xz), dFdy(vWorld.xz));
  float footprintX = length(dFdx(vWorld.xz))`);
    }
    // A brook is a blue line, and a lit one at night.
    out = body(out, 'vec3 brookColor(vec3 world, vec3 cam, vec2 flow, float mid, float fall, vec3 light) {', `  vec4 mood = ${mood};
  return mix(${vec(m.blue)} * art_level(mood), ${vec(m.night.grid)}, mood.y);`);
    // On snow the lines are blue.
    if (!out.includes('artBlue = snowMix;')) swap('albedo = mix(albedo, snow, snowMix);', 'artBlue = snowMix;\n    albedo = mix(albedo, snow, snowMix);');
    // Lots (paved-shader.ts) are printed in grey, on top of the paper.
    const lots = '  float hardPaved=cls==4.0?', above = out.includes(lots) ? lots : '  // ---- roads: painted from a distance field';
    if (!out.includes('float artE =')) swap(above, mapGround(m, s, land, vec) + above);
    out = body(out, 'vec3 pavedLotAsphalt(vec2 p) {', `  return ${land(m.lot)};`);
    out = body(out, 'vec3 pavedLotGravel(vec2 p) {', `  return ${land(m.yard)};`);
    out = body(out, 'float pavedEdge(float v,vec2 p) {', `  float px = clamp(distance(p, cameraPosition.xz) * 0.001, 0.01, 0.4);
  return smoothstep(0.5 - px, 0.5 + px, v);`);
    swap('lotRim=smoothstep(0.03,0.2,lotClass.r)*', 'lotRim=0.0*');
    swap('albedo=mix(albedo,vec3(.47,.47,.44),pavedStallPaint', `albedo=mix(albedo,${land(m.white)},pavedStallPaint`);
    for (const done of ['    albedo = mix(albedo, surface, onRoad * roadPaint);', '    albedo = mix(albedo, surface, onRoad);']) if (out.includes(done) && !out.includes('vec2 away =')) swap(done, mapRoad(m, land, done, out.includes('float hole =')));
  }
  const shade = (paint: string, light: string) => `artShade(${paint} * ${num(LAND_GAIN)}, ${light}, sunColor, skyColor, sunDir.y, ${mood})`;
  // Fit pale rock to the paper before the land gain clips all three channels.
  const inks = s.print?.inks;
  const chalk = (rock: string) => inks ? `mix(${land(inks.slate)}, ${land(inks.cream)}, smoothstep(0.28, 0.72, artLum(${rock})))` : rock;
  swap('  vec3 col = albedo * light * (1.0 - 0.25 * under);', `  vec3 col = ${shade('albedo', 'light')}${s.map ? '' : ' * (1.0 - 0.25 * under)'}${s.tubs ? ' * (1.0 - artDip)' : ''};${s.map ? mapLines(s.map, vec, mood) : ''}${s.tubs ? `
  {
    // Dough has a soft shine. It shows the rounded edges, most of all on a black road.
    vec3 eye = normalize(cameraPosition - vWorld);
    float shine = pow(max(dot(n, normalize(eye + sunDir)), 0.0), 26.0) * min(diff * 3.0, 1.0), edge = 1.0 - max(dot(n, eye), 0.0);
    edge *= edge; col += art_bright(${mood}) * (0.085 * shine + 0.030 * edge * edge * clamp(length(artTilt) * 2.0, 0.0, 1.0)) * (1.0 - ${mood}.y);
  }` : ''}${s.print ? `
  // The raised forest joins the same ridge as the last individual trees. Leave roads and rock faces legible.
  vec4 hillMood = ${mood};
  float wood = max(tree, under);
  float layer = mix(0.60 * smoothstep(420.0, 1450.0, dist), smoothstep(450.0, 1000.0, dist), wood);
  col = artUnlit(col, hillMood.y * (1.0 - smoothstep(0.11, 0.30, artLum(light))) * (1.0 - onRoad));
  col = mix(col, artHills(dist, hillMood), layer * (1.0 - onRoad));` : s.clay ? `
  // Reflective stripes return the brightness of the headlamps, while keeping the paint's own hue.
  col = mix(col, albedo * ${num(LAND_GAIN)} * (0.48 + 0.62 * smoothstep(0.12, 0.70, artLum(light))), artStripe * ${mood}.y);` : ''}`);
  if (s.print) {
    const [blue, mist, white] = s.print.snow.map(land);
    out = body(out, 'vec3 treeColor(vec2 p, vec2 world, float big, float dist, vec2 footprint) {', `  vec2 shares = canopyShares(world, smoothstep(0.36, 0.60, big));
  return farForest(world, shares.x, shares.y, footprint);`);
    // The game still chooses where snow settles and where the plough or tyres clear it.
    swap('vec3 snow = mix(snowLo, snowHi, fine * 0.56 + mid * 0.44);', `float drift = 0.52 * artNoise(p * 0.047) + dot(n.xz, vec2(0.84, 0.54));
    vec3 snow = mix(mix(${blue}, ${mist}, smoothstep(0.04, 0.08, drift)), ${white}, smoothstep(0.29, 0.33, drift));
    // A blue cut at the foot of the bank. Keep the road's own snow cover and tyre marks.
    float bank = isGravel * (1.0 - smoothstep(0.24, 0.48, rdist - rhalf));
    snow = mix(snow, ${blue}, bank * (1.0 - onRoad));
    cover = mix(cover, mix(groundCover, roadCover, onRoad), isGravel);`);
    swap('albedo = mix(albedo, rock, w.x);', `albedo = mix(albedo, ${chalk('rock')}, w.x);`);
    swap('albedo = mix(albedo, gypsum, w.x);', `albedo = mix(albedo, ${chalk('gypsum')}, w.x);`);
    swap('albedo=mix(albedo,gypsum,w.x);', `albedo=mix(albedo,${chalk('gypsum')},w.x);`);
    swap('paint *= mix(0.38, 1.48, sqrt(tip));', `paint = mix(vPaint, ${land(g.grass2)}, 0.35 * vDry);
  paint *= mix(0.82, 1.07, step(0.67, tip));`);
    swap('light += sunColor * vec3(0.9, 0.72, 0.36) * through * shade * tip * 0.65;', '');
    swap('skyColor * 0.45 + sunColor * 0.06, edge * broken * 0.4', `art_glint(${mood}), edge * 0.85`);
    swap('float track = smoothstep(0.55, 0.15, abs(rdist - rhalf * 0.5));', 'float track = 1.0 - smoothstep(0.26, 0.37 + aa, abs(rdist - rhalf * 0.5));');
    // The washboard has a physical pitch. Lower its contrast so it does not sparkle in motion.
    swap('surface *= 1.0 - 0.30 * (1.0 - crest)', 'surface *= 1.0 - 0.06 * (1.0 - crest)');
  }
  const grass = shade('paint', 'light');
  const blade = s.print ? `artUnlit(${grass}, ${mood}.y * (1.0 - smoothstep(0.11, 0.30, artLum(light))))` : grass;
  swap('applyFog(paint * light, vWorld, cameraPosition)', `applyFog(${blade}, vWorld, cameraPosition)`);
  // The dark causeway boulders use the same light line, but only the gypsum blocks have this side grain.
  const mineral = s.fieldRelief && source.includes('float side=hash(') ? `mineral * ${stoneLight('n', 'side - 0.5')}`
    : s.tubs ? land(source.includes('float side=hash(') ? s.clay!.cream : s.clay!.bark)
    : source.includes('varying float vFoot;') ? chalk('mineral') : 'mineral';
  swap('applyFog(mineral*light,vWorld,cameraPosition)', `applyFog(${shade(mineral, 'light')}, vWorld, cameraPosition)`);
  swap('vec3 silhouette = vec3(0.19,0.25,0.30) * (skyColor * 0.8 + sunColor * 0.08);', `vec3 silhouette = art_far(${mood});`);
  // Transparent materials need their alpha for blending. In particular, both types of beacon share land fog.
  if (s.print && transparent) return out;
  // Thin blades get no outline: their pixels carry 0 in the picture's alpha, which the picture pass reads.
  if (ink && (source.includes('applyFog(paint * light, vWorld') || source.includes('varying float vTip;'))) swap('gl_FragColor = vec4(col, 1.0);', 'gl_FragColor = vec4(col, 0.0);');
  else if (ink && s.ink.land !== 1 && !source.includes('gl_FragColor.a =') && source.includes('vec3 applyFog(vec3 col, vec3 world, vec3 cam) {')
    && /gl_FragColor\s*=\s*vec4\((col|applyFog\(silhouette, [^)]+\)),\s*1\.0\);/.test(source)) {
    swap('#include <tonemapping_fragment>', `#if !defined(MIRROR) && NUM_CLIPPING_PLANES == 0
  gl_FragColor.a = ${num(s.ink.land)};
  #endif
  #include <tonemapping_fragment>`);
  }
  // Land, rocks, sea, far hills and towers: an outline fades in the fog with its thing, as on ordinary materials.
  if (ink && source.includes('applyFog(') && source.includes('vWorld')) out = out.replace(/gl_FragColor\s*=\s*vec4\(([^;\n]+),\s*1\.0\);/g, 'gl_FragColor = vec4($1, artFade(vWorld));');
  return out;
}

const WALLS = ['melon', 'lemon', 'cream', 'mint', 'rose', 'sky'] as const;
/** Choose once from unshaded paint. Many houses are almost white: the balance of green against
 * red and blue separates the warm, neutral and cool whites before rounding can erase the difference. */
function clayWall([r, g, b]: readonly number[]): typeof WALLS[number] {
  const total = Math.max(r + g + b, 0.001);
  const warmth = (r - b) / total, red = (r - g) / total, blush = (2 * r - 3 * g + b) / total;
  if (warmth < 0.006) return b > g ? 'sky' : 'mint';
  if (warmth > 0.10) return warmth > 0.35 ? 'melon' : 'lemon';
  if (warmth > 0.082) return 'cream';
  // The fallback barns use warm weathered boards. Reserve pink for the pale siding.
  if (red > 0.018) return 'melon';
  if (red > 0.012) return 'mint';
  if (blush < -0.0283) return blush < -0.035 ? 'sky' : 'melon';
  return red < 0.001 || blush < -0.024 ? 'cream' : 'rose';
}

/** Round the light on the models. The sun, normal and eye are all in view space. */
const clayModels = (s: ArtStyle, c: NonNullable<ArtStyle['clay']>, phone: boolean): string => /* glsl */ `
  vec3 eye = geometryViewDir, key = directionalLights[0].direction, up = viewMatrix[1].xyz;
  vec3 n = normal, paint = diffuseColor.rgb;
  float pane = 0.0;
  int line = 0;   // 1 yellow, 2 white
  #ifdef ART_TREE
${phone ? `  // The offset keeps black bark on the wood side of zero.
  paint.r = -artTreeHue - 0.01;
  #ifdef ART_AIR
  // Recover the eye ray from the full-canvas perspective view. The forest can
  // drop the view position from each vertex and still put the highlight in place.
  float focal = projectionMatrix[1][1];
  eye = normalize(vec3(vec2(focal / projectionMatrix[0][0], 1.0) - gl_FragCoord.xy * fogColor.b, focal));
  #endif
` : ''}  // leafTint marks wood independently of snow. The instance supplies the unchanging autumn colour.
  n = normalize(n + up * (2.6 * dot(n, up)));
  if (artTreeHue < 0.0) {
    paint = ${s.tubs ? `paint.r > 0.35 ? ${vec(c.cream)} : ${vec(c.bark)}` : `mix(${vec(c.bark)}, ${vec(c.cream)} * 0.74, smoothstep(0.19, 0.56, paint.r))`};
  } else {
${s.tubs ? `    // One ball, one tub.
    paint = artTreeHue > 9.0 ? ${vec(c.bark)} : artTreeHue < 0.67 ? ${vec(s.ground.conifer)} : artTreeHue < 1.0 ? ${vec(s.ground.green)} : artTreeHue < 1.43 ? ${vec(s.road.yellow)}
      : artTreeHue < 2.90 ? ${vec(s.ground.gold)} : ${vec(s.ground.red)};
    if (artM.w > 0.35 && artTreeHue >= 0.67) paint = ${vec(c.bark)};   // bare in winter
` : `    vec3 leaf = mix(${vec(s.ground.green)}, ${vec(s.ground.gold)}, smoothstep(0.85, 1.24, artTreeHue));
    leaf = mix(leaf, ${vec(s.ground.red)}, smoothstep(1.35, 1.96, artTreeHue));
    paint = mix(${vec(s.ground.conifer)}, leaf, smoothstep(0.56, 0.78, artTreeHue));
`}  }
  // Blue light on a spruce is a continuous layer over its needles, even below the snowy tips.
${phone ? '  #ifndef ART_NO_TREE_SNOW\n' : ''}  float frost = min(artM.w, smoothstep(0.09, 0.72, vColor.b));
  if (artTreeHue < 0.0) frost *= smoothstep(-0.02, 0.05, vColor.b - vColor.r);  // pale birch bark stays warm
  paint = ${s.tubs ? `frost > 0.34 ? ${vec(c.snow)} : paint` : `mix(paint, mix(${vec(c.snow)}, vec3(0.88, 0.94, 1.0), frost), frost)`};
${phone ? '  #endif\n' : ''}  #else
  if (artKind == 5.0) line = ${lineKind('paint')};
  if (artKind == 0.0 || (artKind == 5.0 && line == 0)) {
    // Parked vehicles share their material with scenery. Lift the darker paints a little together.
    paint = artPaint(paint, artStrength)${s.tubs ? '' : ' * (1.0 + 0.22 * (1.0 - smoothstep(0.08, 0.45, artLum(paint))))'};
  }
${s.tubs ? `  #if defined(USE_MAP) && defined(LAMBERT)
  // Siding, stone and shingles are a picture over a paint. A picture over plain white is a sign, and keeps its letters.
  vec3 under = diffuse;
  #ifdef USE_COLOR
  under *= vColor.rgb;
  #endif
  if (min(under.r, min(under.g, under.b)) < (artKind == 6.0 ? 0.80 : 0.97)) paint = artTub(under * texture2D(map, vMapUv, 4.0).rgb);   // its blurred colour: no stray boards
  #endif
` : ''}  #ifdef ART_PARTS
  if (artKind == 1.0) {
    float label = floor(artHousePart + 0.5), part = mod(label, 8.0);
    if (part == ${num(ART_PART.wall)}) {
      const vec3 walls[6] = vec3[6](${WALLS.map(name => vec(c[name])).join(', ')});
      paint = walls[clamp(int(floor(label / 8.0)), 0, 5)];
    } else if (part == ${num(ART_PART.trim)}) paint = ${vec(s.tubs ? s.road.yellow : s.road.white)};
    else if (part == ${num(ART_PART.pane)}) {
      paint = ${vec(c.glass)};
      pane = max(artM.y, 0.7 * artM.x);
    } else if (part == ${num(ART_PART.roof)}) {
      vec3 roof = vColor.r > vColor.b * 1.09 ? ${vec(c.berry)} : ${vec(s.ground.conifer)};
      paint = mix(roof, paint, smoothstep(0.01, 0.32, artLum(paint - vColor.rgb)));
    }${s.tubs ? '\n    else paint = artTub(paint);' : ''}
  } else if (artKind == 2.0) {
    // The triangular ends of the nave are vertical too. Only the sloped roof and spire are pine.
    vec3 stone = abs(dot(n, up)) < 0.06 ? ${s.tubs ? `${vec(c.cream)} : ${vec(c.glass)}` : `${vec(c.cream, 1.18)} : ${vec(s.ground.conifer, 0.66)}`};
    paint = mix(stone, paint, smoothstep(0.01, 0.32, artLum(paint - vColor.rgb)));
  }
  #endif
  #ifdef STANDARD
  if (artKind == 3.0) {
    float trim = max(smoothstep(1.19, 1.22, artHeight), 1.0 - smoothstep(0.014, 0.025, abs(artHeight - 0.81)));
    vec3 body = ${s.tubs ? vec(c.melon) : `mix(${vec(c.berry)}, ${vec(c.melon)}, smoothstep(0.12, 0.78, artHeight))`};
    paint = mix(body, ${vec(c.cream)}, trim);
  }
  #endif
  if (artKind == 4.0) {
    // Traffic has four body paints. Keep the dark glass, tyres and bumpers between the coloured panels.
    if (paint.g > 0.78) totalEmissiveRadiance += ${vec(s.lamp)} * artM.y;
    else if (paint.r > 5.0 * paint.g && paint.r > 0.40) totalEmissiveRadiance += ${vec(c.melon)} * artM.y;
    else if (paint.r > 5.0 * paint.g) paint = ${vec(c.melon)};
    else if (paint.b > 2.2 * paint.r) paint = ${vec(c.sky)};
    else if (paint.g > 0.32) paint = ${vec(c.lemon)};
    else if (paint.g > 0.05 && paint.g < 0.08) paint = ${vec(c.mint)};
  }
  if (line > 0) paint = line == 1 ? ${vec(s.road.yellow)} : ${vec(s.road.white)};
  #endif
  float skyward = dot(n, up), sunward = dot(n, key);
${phone ? `  #if defined(ART_FOLIAGE) && NUM_DIR_LIGHTS == 1 && NUM_SPOT_LIGHTS == 0 && NUM_POINT_LIGHTS == 0 && !defined(USE_SHADOWMAP)
  // Only the sun. Its Lambert term still reaches the warm pool at dusk and in heavy cloud.
  float direct = artLum(artSun) * RECIPROCAL_PI * saturate(dot(normal, key));
  #else
` : ''}  float direct = artLum(reflectedLight.directDiffuse / artOwn);
${phone ? '  #endif\n' : ''}  float occluded = clamp(dot(normal, key) - direct / max(artLum(artSun) * RECIPROCAL_PI, 0.001), 0.0, 1.0);
  float wrap = clamp(0.33 + 0.56 * sunward + 0.22 * skyward - 0.72 * occluded, 0.0, 1.0);
  wrap = mix(wrap, clamp(0.39 + 0.39 * skyward + 0.15 * sunward, 0.0, 1.0), artM.y);
  vec3 tint = mix(art_shade(artM), art_lit(artM), wrap) * art_level(artM);
  float pool = artM.y * direct / (direct + 0.22);
  float edge = 1.0 - min(abs(dot(n, eye)), 1.0);
  vec3 halfLight = eye + key;
  ${phone ? `float h = max(0.0, dot(n, halfLight) * inversesqrt(max(dot(halfLight, halfLight), 1e-4)));
  float h2 = h * h, h4 = h2 * h2, h8 = h4 * h4;
  float sheen = h8 * h8 * h2;` : 'float sheen = pow(max(0.0, dot(n, halfLight) / max(length(halfLight), 1e-5)), 18.0);'}
  vec3 bounce = vec3(0.055, 0.026, 0.013) * (0.5 - 0.5 * skyward) * (1.0 - artM.y);
  vec3 sparkle = art_bright(artM) * (0.063 * sheen * (1.0 - occluded) + 0.046 * edge * edge * edge);
  outgoingLight = paint * mix(tint, ${vec(s.lamp)}, pool) + bounce * (0.25 + paint) + sparkle + totalEmissiveRadiance;
  outgoingLight = mix(outgoingLight, ${vec(s.lamp, 1.25)}, pane);
  if (line > 0) outgoingLight = mix(outgoingLight, paint * (0.48 + 0.62 * pool), artM.y);
  #ifdef USE_COLOR
  // Only the front plate samples the atlas with a white vertex tint. Backs and posts stay in scene light.
  if (artKind == 6.0 && vColor.g > 0.80) {
    // Keep the atlas readable beyond the beams, even on a phone with no street lamps.
    float nightFace = 0.54 + 0.38 * smoothstep(0.014, 0.16, direct);
    outgoingLight = mix(outgoingLight, diffuseColor.rgb, mix(0.92, nightFace, artM.y));
  }
  #endif`;

/** three.js hands a scene's fog to every ordinary material on each frame. `air` (below) uses that to carry the weather to
 * trees, cars and houses: the density is the game's own, and the colour's red and green are the snow cover and the night.
 * A room has a fog of its own (not the squared kind) and keeps it. */
const AIR = `
#if defined(USE_FOG) && defined(FOG_EXP2)
#define ART_AIR
#define ART_SNOW fogColor.r
#define ART_NIGHT fogColor.g
#endif
`;
class Air extends THREE.FogExp2 {
  constructor(private readonly live: () => ArtLight, private readonly renderer?: THREE.WebGLRenderer) {
    super(0, 0);
    // The game sets the density on its own uniform; a write here is ignored.
    Object.defineProperty(this, 'density', { get: () => live().fogDensity.value as number, set: () => {} });
    this.color.getRGB = target => {
      const { sunColor, winterCover } = live(), sun = sunColor.value as THREE.Color;
      const k = THREE.MathUtils.clamp((0.2126 * sun.r + 0.7152 * sun.g + 0.0722 * sun.b - 0.03) / 0.52, 0, 1);
      target.r = Number(winterCover?.value ?? 0); target.g = 1 - k * k * (3 - 2 * k);   // artMood's night
      // One pixel in the view. A browser can clamp the buffer below the canvas's requested size.
      target.b = renderer ? 2 / Math.max(renderer.getRenderTarget()?.height ?? renderer.getContext().drawingBufferHeight, 1) : 0;
      return target;
    };
  }
  clone(): this { return new Air(this.live, this.renderer) as this; }
}

/** Streets draw their lines, curbs, brick, grass strips and patches of pavement with one material (road-paint.ts).
 * Only yellow (1) and bright white (2) are lines. The rest keep a paint of their own: a curb is a greyer white. */
const lineKind = (c: string) => `${c}.r > 0.4 && ${c}.g > 0.5 * ${c}.r && ${c}.g < 0.92 * ${c}.r && ${c}.b < 0.52 * ${c}.g ? 1 : min(${c}.r, min(${c}.g, ${c}.b)) > 0.6 ? 2 : 0`;
// modern-bridges.ts and swing-bridge.ts use the same two paints.
const bridgeStripe = (paint: string) => `min(distance(${paint}, vec3(0.55, 0.40, 0.04)), distance(${paint}, vec3(0.55, 0.55, 0.52))) <= 0.005`;

/** The lit three.js materials. `directionalLights[0]` is the sun. A room has lamps and windows of its own, so its
 * materials are marked ART_ROOM (`room` below) and keep today's picture. */
const OPAQUE = (s: ArtStyle, phoneClay: boolean): string => /* glsl */ `
#if defined(LAMBERT) || defined(PHONG) || defined(STANDARD)
#if NUM_DIR_LIGHTS > 0 && !defined(ART_ROOM)
{
  vec3 artOwn = max(material.diffuseColor, vec3(0.0005));
  vec3 artSun = directionalLights[0].color, artSky = vec3(0.0);
  #if NUM_HEMI_LIGHTS > 0
  artSky = hemisphereLights[0].skyColor * RECIPROCAL_PI;
  #endif
  vec3 artLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / artOwn;
  float artStrength = 1.0;
  #ifdef USE_MAP
  artStrength = 0.25;   // a sign or a label keeps its own colours
  #endif
  vec4 artM = artMood(artSun, artSky);
  // What the thing is (art-tags.ts): 1 a house, 2 a landmark such as the church, 3 the player's car, 4 passing traffic,
  // 5 measured lane paint, 6 a road sign, 0 not known.
  // A label is never all three channels and never under a glow map; those keep their glow.
  float artKind = 0.0;
  ${phoneClay ? '#if !defined(USE_EMISSIVEMAP) && !defined(ART_FOLIAGE)' : '#ifndef USE_EMISSIVEMAP'}
  bvec3 on = greaterThan(emissive, vec3(0.0001));
  if (max(emissive.r, max(emissive.g, emissive.b)) < 0.0006 && any(on) && !all(on)) {
    artKind = on.r && on.g ? 4.0 : on.g && on.b ? 5.0 : on.r && on.b ? 6.0 : on.r ? 1.0 : on.g ? 2.0 : 3.0;
    totalEmissiveRadiance -= emissive;
  }
  #endif
  #ifdef ART_AIR
  artM.w = ART_SNOW;   // snow on the ground, 0 to 1
  #endif
${s.print ? `  float up = dot(viewMatrix[1].xyz, normal);
  float direct = artLum(reflectedLight.directDiffuse / artOwn);
  // One cut per face. Shadow map samples turn into dots on the flat planes of a sunlit wall.
  float face = dot(normal, directionalLights[0].direction);
  float dist = length(vViewPosition);
  #if defined(ART_TREE) && defined(USE_COLOR)
  vec3 artBase = artLeaf(vColor.rgb);
  // Snow adds blue faster than green to the needles. A dusted pine has a dark base and a snow cap.
  if (artM.w > 0.0 && vColor.g > vColor.r) {
    float cap = smoothstep(0.08, 0.13, vColor.b - 0.25 * artM.w);
    artBase = mix(artBase, mix(${vec(s.print.hills.winter[0])}, ${vec(s.print.snow[1])}, cap), smoothstep(0.0, 0.15, artM.w));
  }
  vec3 autumn = mix(${vec(s.print.autumn.rust)}, ${vec(s.print.autumn.gold)}, step(0.28, artBase.g));
  artBase = mix(artBase, autumn, step(1.55 * artBase.g, artBase.r) * smoothstep(110.0, 440.0, dist));
  #else
  bool building = artKind == 1.0 || artKind == 2.0;
  vec3 paint = diffuseColor.rgb;
  float grain = 1.0;
  #if defined(USE_COLOR) && !defined(USE_MAP)
  vec3 pigment = diffuse * vColor.rgb;
  // A texture that only multiplies the vertex colour (as on 1884 wood) must not change inks.
  float gain = (artLum(paint) + 0.0001) / (artLum(pigment) + 0.0001);
  if (distance(paint, pigment * gain) < 0.0005) {
    grain = clamp(gain, 0.88, 1.0);
    paint = pigment;
  }
  if (building) paint = max(pigment, paint);   // keep snow on roofs
  #endif
  #ifdef ART_CONCRETE
  // The narrow expansion joints otherwise snap to a dark ink and break into dashes.
  // Give horizontal concrete one flat ink across both triangles of each slab.
  if (abs(up) > 0.8) {
    if (distance(vColor.rgb, vec3(.72)) < .01) paint = diffuse;
    face = .75;
  }
  #endif
  vec3 artBase = artPaint(paint, artStrength) * grain;
  #ifdef STANDARD
  // Keep the player's own paint. The roof catches skylight even when the low sun is behind it.
  artBase = mix(artBase, diffuseColor.rgb, artKind == 3.0 ? 1.0 : 0.50);
  // Pure metal has no diffuse reflection to measure. Use the face normal in that limit.
  face = max(mix(direct / max(artLum(artSun) * RECIPROCAL_PI, 0.01), face, smoothstep(0.97, 1.0, metalnessFactor)), up - 0.36);
  #endif
  #endif
  float lit = smoothstep(0.25 - ${num(s.soft)}, 0.25 + ${num(s.soft)}, mix(face, up - 0.36, artM.y));
  float clearDay = (1.0 - artM.x) * (1.0 - artM.y) * (1.0 - artM.z) * (1.0 - artM.w);
  vec3 shade = mix(art_shade(artM), ${vec(s.print.sides.cream)}, smoothstep(0.24, 0.45, artBase.b) * clearDay);
  vec3 warm = mix(${vec(s.print.sides.red)}, ${vec(s.print.sides.gold)}, step(0.25, artBase.g));
  shade = mix(shade, warm, step(artBase.g * 1.6, artBase.r) * (1.0 - artM.y));
  vec3 tint = mix(shade, art_lit(artM), lit) * art_level(artM);
  float lamp = smoothstep(0.04, 0.18, direct) * artM.y;
  vec3 artCol = artBase * mix(tint, ${vec(s.lamp)}, lamp);
  #ifdef USE_MAP
  artCol = max(artCol, artBase * (0.68 - 0.43 * artM.y));
  #elif defined(LAMBERT) && defined(USE_COLOR) && !defined(ART_TREE)
  // The measured stripes in road-paint.ts lie flat. Keep the white and yellow visible at a grazing sun angle.
  float stripe = step(0.999, up) * step(0.99, diffuseColor.r) * step(0.79, diffuseColor.g);
  artCol = max(artCol, artBase * stripe * (0.74 - 0.48 * artM.y));
  #endif
  #if defined(ART_TREE) && defined(USE_COLOR)
  artCol = mix(artUnlit(artCol, artM.y - lamp), artHills(dist, artM), smoothstep(450.0, 1000.0, dist));
  #else
  if (building) {
    // The glass ink from buildings.ts, allowing for the phone's byte-packed vertices.
    float pane = 1.0 - step(0.004, distance(diffuseColor.rgb, vec3(0.065, 0.105, 0.130)));
    artCol = mix(artCol, ${vec(s.road.yellow)}, pane * artM.y);
  } else if (artKind == 3.0) {
    // A narrow ink edge at grazing angles separates silver paint from sunlit gravel on a phone.
    float rim = 1.0 - abs(dot(normal, vViewPosition / max(dist, 0.01)));
    artCol = mix(artCol, artBase, (0.15 + 0.63 * lit) * clearDay);
    artCol += ${vec(s.print.inks.cream)} * smoothstep(0.68, 0.72, rim) * (0.16 - 0.12 * artM.y);
    artCol = mix(artCol, ${vec(s.print.inks.navy)}, smoothstep(0.82, 0.85, rim));
  }
  #endif
  outgoingLight = artCol + totalEmissiveRadiance;` : s.clay ? clayModels(s, s.clay, phoneClay) : s.map ? mapModels(s.map, vec, ART_PART) : `  #ifdef ART_TREE
  vec3 artBase = artLeaf(diffuseColor.rgb);${s.fieldRelief ? `
  // The bluest needles keep a dark base beneath the pale tips.
  float frost = artM.w * smoothstep(0.008, 0.035, diffuseColor.b - diffuseColor.r);
  artBase = mix(artBase, mix(${vec(s.ground.conifer)}, artBase * 0.76, smoothstep(0.34, 0.72, artLum(diffuseColor.rgb))), frost);` : ''}
  #else
  vec3 artBase = artPaint(diffuseColor.rgb, artStrength);${s.reflectors ? `
  #if defined(LAMBERT) && defined(USE_COLOR) && !defined(USE_MAP)
  // Both faces of a bridge stripe take the road's paint before light, shade and headlamps fall on it.
  int line = 0;   // 1 yellow, 2 white
  if (artKind == 5.0) line = ${lineKind('diffuseColor')};
  else if (artKind == 0.0 && dot(normal, viewMatrix[1].xyz) > 0.92 && ${bridgeStripe('diffuseColor.rgb')}) line = diffuseColor.b < 0.35 ? 1 : 2;
  if (line > 0) artBase = line == 1 ? ${vec(s.road.yellow)} : ${vec(s.road.white)};
  #endif` : ''}
  #endif
  vec3 artCol = artShade(artBase, artLight, artSun * RECIPROCAL_PI, artSky, dot(viewMatrix[1].xyz, directionalLights[0].direction), artM);
  ${s.rimOnly ? `// Draw the rim on the material itself, including on phones.
  vec3 artView = vViewPosition / max(length(vViewPosition), 1e-4);
  float rim = 1.0 - clamp(abs(dot(normal, artView)), 0.0, 1.0);
  rim *= rim * rim;
  #ifdef ART_TREE
  float sunlight = artLum(reflectedLight.directDiffuse / artOwn) / max(artLum(artSun) * RECIPROCAL_PI, 0.03);
  float sunward = smoothstep(0.02, 0.44, sunlight);
  // A shaded crown sees more of the cold sky across its top than underneath.
  float up = 0.5 + 0.5 * dot(normal, viewMatrix[1].xyz);
  vec3 canopy = art_shade(artM) * (0.025 + 0.11 * up * up);
  float facing = dot(normal, directionalLights[0].direction);
  float gain = 0.48 + 0.52 * max(facing, 0.0), fade = sunward;
  #ifdef TONE_MAPPING
  // Direct-to-screen trees miss the picture pass. Use its contact shade strength here.
  canopy *= ${num(1 - s.finish.shade)};
  float flank = smoothstep(-0.42, 0.24, facing);
  canopy = mix(canopy, canopy * (0.08 + 0.50 * up * up) + artBase * 0.16 * gain * flank * flank, artDaylight(artM));
  // In clear air hold the copper on the shaded side until the sun can outshine it, even at noon.
  vec3 litCrown = artCol * gain;
  fade *= max(artM.y, max(artM.z, artM.w));
  #endif
  // Diffuse cloud light still shows the maple's copper. Backlit crowns keep a little of it too.
  float shade = (1.0 - fade) * (1.0 - artM.y) * (1.0 - artM.w);
  float backlight = smoothstep(0.64, 0.96, -dot(artView, directionalLights[0].direction));
  artCol = mix(artCol, canopy, 0.86 * shade * (1.0 - artM.z));
  artCol += artBase * shade * (0.016 + 0.15 * max(artM.z, 0.65 * backlight)) * (0.22 + 1.24 * up * up) * art_level(artM);
  artCol *= mix(1.0, gain, fade * (1.0 - artM.w) * (1.0 - artM.z));
  #ifdef TONE_MAPPING
  artCol += max(litCrown - artCol, 0.0) * (sunward - fade);
  #endif
  artCol += ${vec(s.ground.gold, 0.82)} * rim * sunward * (1.0 - artM.y) * (1.0 - 0.86 * artM.z);
  #else
  if (artKind == 3.0) artCol += art_mid(artM) * rim * 0.42;
  #endif
  ` : ''}${s.reflectors ? `#if defined(LAMBERT) && defined(USE_COLOR) && !defined(USE_MAP) && !defined(ART_TREE)
  // Only the panes on tagged buildings use this glass paint from buildings.ts.
  if (artKind == 1.0) {
    float pane = step(distance(diffuseColor.rgb, vec3(0.065, 0.105, 0.13)), 0.005);
    artCol += ${vec(s.lamp, 1.28)} * pane * max(0.52 * artM.x, artM.y);
  } else if (artKind == 4.0) {
    // Passing traffic keeps the two lens paints from parked.ts.
    float head = step(distance(diffuseColor.rgb, vec3(0.9, 0.9, 0.82)), 0.005);
    float tail = step(distance(diffuseColor.rgb, vec3(0.5, 0.04, 0.03)), 0.005);
    float lamps = max(artM.y, max(0.62 * artM.x, 0.40 * artM.z));
    artCol += art_sun(artM) * (0.24 + 1.36 * lamps) * head + vec3(1.2, 0.012, 0.006) * lamps * tail;
  }
  #endif
  ` : ''}outgoingLight = artCol + smoothstep(0.35, 0.6, reflectedLight.directSpecular) * art_sun(artM) * 0.35 + totalEmissiveRadiance;`}
  #ifdef ART_AIR
${phoneClay ? `  #ifdef ART_FOLIAGE
  if (artThick(fogDensity) > 0.0) outgoingLight = artMisty(outgoingLight, 1.0 / gl_FragCoord.w, fogDensity, artM);
  #else
` : ''}  outgoingLight = artMisty(outgoingLight, vFogDepth, fogDensity, artM);
${phoneClay ? '  #endif\n' : ''}  #endif
}
#endif
#elif defined(ART_AIR)
${s.tubs ? `#if defined(OPAQUE) && !defined(USE_MAP)
outgoingLight = artTub(outgoingLight);
#endif
` : ''}// Plain unlit things: wires, posts, lit windows and smoke. Some are see-through (on desktop the wires are). At night a dark one must not be lighter than the sky behind it.
outgoingLight *= mix(1.0, 0.25, ART_NIGHT * (1.0 - smoothstep(0.03, 0.10, artLum(outgoingLight))));
outgoingLight = artMisty(outgoingLight, vFogDepth, fogDensity, vec4(0.0, ART_NIGHT, 1.0 - ART_NIGHT, 0.0));
#endif
`;

/** What the picture pass (finish.ts) takes from a style. */
export interface ArtFinish {
  shade: number; glow: number; from: number; corners: number; grain: number; shadeTint: THREE.Color;
  fragment(source: string): string;
  /** Draw a room in today's picture: `draw` is how it is drawn without a style. */
  room(draw?: SceneDraw): SceneDraw;
  /** Carry fog, snow cover and night to the drive's ordinary materials. Call before they first compile. */
  air(scene: THREE.Scene): void;
}

export interface ArtLight { sunDir: THREE.IUniform; sunColor: THREE.IUniform; skyColor: THREE.IUniform; time: THREE.IUniform; fogDensity: THREE.IUniform; winterCover?: THREE.IUniform }

/** Call once, before the first material compiles. `light` gives the game's shared sun and sky when a sky compiles. */
export function installArtStyle(id: ArtStyleId, renderer: THREE.WebGLRenderer, light: () => ArtLight, low: boolean): ArtFinish {
  const s = STYLES[id], shared = glsl(s), chunks = THREE.ShaderChunk as Record<string, string>;
  const phoneClay = low && !!s.clay;
  chunks.common += shared;
  if (s.clay) {
    artTags.wall = paint => WALLS.indexOf(clayWall(paint));
    // three.js folds instance and batch colours into USE_COLOR only in the fragment stage.
    // Declare both ends of each varying together. Unlabelled meshes leave artPart at zero.
    chunks.common += `
#if !defined(ART_ROOM) && defined(ART_TREE)
#define ART_FOLIAGE
varying float artTreeHue;
#elif !defined(ART_ROOM) && defined(STANDARD)
#define ART_BODY
varying float artHeight;
#elif !defined(ART_ROOM) && defined(LAMBERT) && !defined(USE_MAP) && (defined(USE_COLOR) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR))
#define ART_PARTS
varying float artHousePart;
#endif
`;
    chunks.color_pars_vertex += `
#ifdef ART_PARTS
attribute float artPart;
#endif
`;
    const wood = low ? '-(vColor.r + 0.01)' : '-1.0';
    chunks.color_vertex += `
#ifdef ART_FOLIAGE
  #ifdef USE_INSTANCING_COLOR
    artTreeHue = leafTint > 0.5 ? instanceColor.r / max(instanceColor.g, 0.001) : ${wood};
  #else
    artTreeHue = ${wood};
  #endif
#elif defined(ART_BODY)
artHeight = position.y * length(modelMatrix[1].xyz);
#elif defined(ART_PARTS)
artHousePart = artPart;
#endif
`;
  } else {
    delete artTags.wall;
    // The map's houses need only the label of each part.
    if (s.map) {
      chunks.common += `
#if !defined(ART_ROOM) && defined(LAMBERT) && !defined(USE_MAP) && (defined(USE_COLOR) || defined(USE_INSTANCING_COLOR) || defined(USE_BATCHING_COLOR))
#define ART_PARTS
varying float artHousePart;
#endif
`;
      chunks.color_pars_vertex += '\n#ifdef ART_PARTS\nattribute float artPart;\n#endif\n';
      chunks.color_vertex += '\n#ifdef ART_PARTS\nartHousePart = artPart;\n#endif\n';
    }
  }
  // The double-sided approach stripes face down. Bias only their shadow lookup away from the deck, as for upward paint.
  if (s.reflectors) chunks.shadowmap_vertex = chunks.shadowmap_vertex.replace('vec4 shadowWorldPosition;', `vec4 shadowWorldPosition;
  #if defined(LAMBERT) && defined(USE_COLOR) && defined(DOUBLE_SIDED) && !defined(USE_MAP) && !defined(ART_TREE)
  if (shadowWorldNormal.y < -0.92 && ${bridgeStripe('vColor.rgb')}) shadowWorldNormal = -shadowWorldNormal;
  #endif`);
  chunks.fog_pars_fragment += AIR;
  if (phoneClay) chunks.fog_pars_fragment += '#ifdef ART_FOLIAGE\nuniform mat4 projectionMatrix;\n#endif\n';
  chunks.fog_fragment = `#ifndef ART_AIR\n${chunks.fog_fragment}\n#endif\n`;
  chunks.opaque_fragment = OPAQUE(s, phoneClay) + chunks.opaque_fragment;
  // The phone saves the canvas directly. Zero ink would make opaque trees transparent in the PNG.
  if (!phoneClay) chunks.opaque_fragment += `\n#if defined(ART_TREE)${s.print ? ' && defined(USE_COLOR) && defined(OPAQUE)' : ''} && !defined(ALPHA_TO_COVERAGE) && NUM_CLIPPING_PLANES == 0\ngl_FragColor.a = ${num(s.ink.trees)};   // how much outline (see artInk); the water's mirror (clipped) needs the real value\n#endif\n#if defined(ART_AIR) && defined(OPAQUE) && NUM_CLIPPING_PLANES == 0\ngl_FragColor.a *= exp(-vFogDepth * artThick(fogDensity));   // an outline fades in the fog with its thing\n#endif\n`;
  const tone = shared.slice(shared.indexOf('vec3 artTone('), shared.indexOf('// ---- end of art style'));
  chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    tone.replace('artTone', 'artToneOut') + 'vec3 CustomToneMapping( vec3 color ) { return artToneOut( color * toneMappingExposure ); }');
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  THREE.ShaderMaterial.prototype.onBeforeCompile = function (shader) {
    // Finish binds the destination before compiling. When it skips smoothing, the outline goes straight to the canvas.
    if (s.print && (shader.fragmentShader.includes('uniform vec2 uGrain;') ||
      (shader.fragmentShader.includes('float artInk(float here)') && renderer.getRenderTarget() === null))) {
      if (shader.fragmentShader.includes('float tooth =')) return;
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${ART_HASH}\nvoid main() {`)
        .replace('  outColor = vec4(col, 1.0);', line => paper + line);
      return;
    }
    const sky = this.name === 'SkyShader' ? 'normalize(vWorldPosition - cameraPosition)' : this.name === 'night sky' ? 'vDir' : null;
    const winter = s.print && light().winterCover;
    if (winter && (sky || shader.fragmentShader.includes('vec3 skyAt(vec3 d) {'))) {
      shader.uniforms.artWinter = winter;
      shader.defines = { ...shader.defines, ART_WINTER: 1 };
    }
    // Grass takes its colour from the ground in its vertex shader.
    if (shader.vertexShader.includes('vec3 groundColor(')) shader.vertexShader = restyle(shader.vertexShader, s);
    // The picture pass normally gets the sun only when it draws clouds. Tide needs it for twilight too.
    if (s.rimOnly && shader.fragmentShader.includes('float artNight =')) shader.uniforms.uSunColor = light().sunColor;
    if (!sky) { shader.fragmentShader = restyle(shader.fragmentShader, s, this.transparent, !phoneClay); return; }
    const { sunDir, sunColor, skyColor, time, fogDensity } = light();
    Object.assign(shader.uniforms, { sunDir, sunColor, skyColor, time, fogDensity });
    const own = sky === 'vDir' ? 'vDir' : 'vWorldPosition';
    // night.ts dims stars near lamps. Undo only that factor for the moon, as the car moves.
    // nightTown.z is the town glow times the night level. night-rules.ts gives nightGlow = (1 - level)^1.5.
    if (s.print && own === 'vDir') {
      const { nightGlow, nightStars, nightTown } = shader.uniforms;
      const level = Math.max(0.001, 1 - nightGlow.value ** (2 / 3));
      shader.uniforms.artMoon = { get value() {
        const town = Math.max(0.2, 1 - 0.8 * nightTown.value.z / level);
        return Math.min(1, nightStars.value / town);
      } };
    }
    const moon = s.print ? (own === 'vDir' ? '\nuniform float artMoon;' : '\n#define artMoon 0.0') : '';
    shader.fragmentShader = SKY_FRAG(s).replace('varying vec3 ART_DIR;', `varying vec3 ${own};`).replace('ART_DIR', own === 'vDir' ? own : 'vWorldPosition - cameraPosition')
      // Only the night sky has stars, and it knows how many the cloud and the town's lamps leave.
      .replace('ART_STARS', (own === 'vDir' ? 'uniform float nightStars;\n#define artStars clamp(nightStars, 0.0, 1.0)' : '#define artStars 0.0') + moon);
  };
  const { ink, finish } = s, marked = new WeakSet<THREE.Material>();
  // The ink and the last trace of navy in dark shadows follow the same light as the sky.
  const night = s.rimOnly ? `
  float artNight = ${nightAmount('luma(uSunColor)')};
  if (d < 1.0) col += ${vec(s.air.night.top, 0.48)} * artNight * (1.0 - smoothstep(0.0, 0.01, luma(col)));` : '';
  const outline = ink.near > 0 || ink.far > 0 ? `\n  col = mix(col, ${vec(ink.colour)}, artInk(d)${s.rimOnly ? ' * (1.0 - 0.9 * artNight)' : ''});` : '';
  const markRoom = (scene: THREE.Scene) => scene.traverse(object => {
    const own = (object as THREE.Mesh).material;
    for (const material of Array.isArray(own) ? own : own ? [own] : []) {
      if (marked.has(material)) continue;
      marked.add(material);
      material.defines = { ...material.defines, ART_ROOM: '' }; material.needsUpdate = true;
    }
  });
  // The sheet stays put. Sample at a pixel and in small fixed blocks, after the screen curve.
  const paper = s.print ? `
  {
    vec2 p = floor(gl_FragCoord.xy);
    float fibre = artHash(floor(p / vec2(3.0, 2.0)));
    float tooth = artHash(p) + artHash(p + 21.7) - 1.0 + 0.42 * (artHash(floor(p / 3.0)) - 0.5)
      + 0.18 * (artHash(floor(p / vec2(9.0, 7.0))) - 0.5) + 1.6 * (step(0.999, fibre) - step(fibre, 0.001));
    col += ${num(s.print.paper)} * tooth * (1.0 - 0.38 * abs(2.0 * luma(col) - 1.0));
  }
` : '';
  return {
    air: scene => {
      // This runs before the first compile. Live weather has a cover uniform even when it starts clear.
      if (phoneClay && !light().winterCover) chunks.common += '#define ART_NO_TREE_SNOW\n';
      scene.fog = new Air(light, phoneClay ? renderer : undefined);
    },
    room: draw => (scene, camera) => {
      markRoom(scene);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      try { if (draw) draw(scene, camera); else renderer.render(scene, camera); } finally { renderer.toneMapping = THREE.CustomToneMapping; }
    },
    ...finish, shadeTint: new THREE.Color(s.air.day.shade),
    fragment: source => source
      .replace('void main() {', `${tone}
// Outline from depth alone. One over the distance changes evenly across any flat surface, so the sum below is zero on a
// road, a wall or a roof at any angle, and is not zero where a surface bends or ends.
float artInk(float here) {
  if (here >= 1.0) return 0.0;
  float z = max(metres(here), 1e-3), most = 0.0, ${s.rimOnly || s.print ? '' : 'nearest = z, '}drawn = texture(tScene, vUv).a;
  vec2 d = uTexel * max(1.0, ${num(ink.width)} * (1.0 / uTexel.y) / 1080.0);
  for (int i = 0; i < 2; i++) {
    vec2 o = i == 0 ? vec2(d.x, 0.0) : vec2(0.0, d.y);
    float a = texture(tDepth, vUv + o).r, b = texture(tDepth, vUv - o).r;
    float za = a >= 1.0 ? 1e9 : max(metres(a), 1e-3), zb = b >= 1.0 ? 1e9 : max(metres(b), 1e-3), ra = z / za, rb = z / zb;
    ${s.rimOnly ? `// One edge must fall away and there must be a face behind this pixel, not a wire.
    float edge = smoothstep(0.32, 0.76, 1.0 - min(ra, rb));
    float back = textureLod(tDepth, vUv + (ra < rb ? -3.0 : 3.0) * o, 0.0).r;
    float inside = back >= 1.0 ? 1e9 : max(metres(back), 1e-3);
    float face = 1.0 - smoothstep(0.025, 0.09, max(abs(max(ra, rb) - 1.0), abs(z / inside - 1.0)));
    most = max(most, edge * face * (i == 0 ? 0.44 : ra < rb ? 1.0 : 0.08));`
    : s.print ? `// Signed inverse depth cancels on planes. Ink only the near face using its own mask.
    most = max(most, 2.0 - ra - rb);`
    : `if (za < nearest * 0.98) { nearest = za; drawn = texture(tScene, vUv + o).a; }
    if (zb < nearest * 0.98) { nearest = zb; drawn = texture(tScene, vUv - o).a; }
    most = max(most, abs(ra + rb - 2.0));`}
  }
  return drawn * ${s.rimOnly ? 'most' : 'smoothstep(0.02, 0.05, most)'} * mix(${num(ink.near)}, ${num(ink.far)}, smoothstep(${s.print ? '18.0, 165.0' : '40.0, 900.0'}, z)) * smoothstep(0.5, 1.5, z);
}
void main() {`)
      .replace('  col = aces(col);', `  col = artTone(col);${night}${outline}`),
  };
}
