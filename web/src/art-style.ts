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
import { STYLES, type ArtAir, type ArtStyle } from './art-styles';

const vec = (hex: number, scale = 1): string => {
  const c = new THREE.Color(hex);   // three.js turns a screen colour into linear light
  return `vec3(${[c.r, c.g, c.b].map(v => (v * scale).toFixed(5)).join(', ')})`;
};
const num = (v: number): string => v.toFixed(5);

/** Land paint is stored as real reflectance; this brings sunlit ground to the screen's range. */
const LAND_GAIN = 2.6;

/** The leaf colours trees.ts gives (linear), and the style's colour for each. */
const LEAVES = ({ ground: g }: ArtStyle): [string, number][] => [['vec3(0.060, 0.130, 0.074)', g.conifer], ['vec3(0.185, 0.222, 0.065)', g.green],
  ['vec3(0.400, 0.140, 0.067)', g.red], ['vec3(0.280, 0.235, 0.075)', g.gold], ['vec3(0.500, 0.370, 0.090)', g.gold], ['vec3(0.250, 0.170, 0.090)', g.rough]];

function glsl(s: ArtStyle): string {
  const air = (k: keyof ArtAir): string => {
    const at = (a: ArtAir): string => k === 'level' ? num(a.level) : vec(a[k]);
    const type = k === 'level' ? 'float' : 'vec3';
    return `${type} art_${k}(vec4 m) { return mix(mix(mix(${at(s.air.day)}, ${at(s.air.dusk)}, m.x), ${at(s.air.grey)}, m.z), ${at(s.air.night)}, m.y); }`;
  };
  return /* glsl */ `
// ---- art style ----
float artLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float artHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float artNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(artHash(i), artHash(i + vec2(1.0, 0.0)), f.x), mix(artHash(i + vec2(0.0, 1.0)), artHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Never asked for the angle or the direction of nothing: both are undefined in GLSL.
float artAngle(float y, float x) { return atan(y, abs(x) < 1e-6 ? 1e-6 : x); }
vec2 artWay(vec2 v) { float l = length(v); return l > 1e-5 ? v / l : vec2(1.0, 0.0); }
// x = dusk, y = night, z = grey weather, each 0 to 1.
vec4 artMood(vec3 sunC, vec3 skyC) {
  float night = 1.0 - smoothstep(0.03, 0.55, artLum(sunC));
  float dusk = (1.0 - smoothstep(0.40, 0.56, sunC.b / max(sunC.r, 1e-4))) * (1.0 - night);
  float grey = (1.0 - smoothstep(1.25, 1.95, skyC.b / max(skyC.r, 1e-4))) * (1.0 - night);
  return vec4(dusk, night, grey, 0.0);
}
${(['top', 'mid', 'low', 'sun', 'cloud', 'far', 'deep', 'water', 'glint', 'shade', 'lit', 'bright', 'level'] as const).map(air).join('\n')}
vec3 artColour(vec3 c) { return max(mix(vec3(artLum(c)), c, ${num(s.colour)}), 0.0); }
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
  ${LEAVES(s).map(([from, to]) => `{ vec3 d = hue - ${from} / artLum(${from}); float w = exp(-9.0 * dot(d, d)); sum += w * ${vec(to)}; weight += w; }`).join('\n  ')}
  return mix(c, sum / weight, smoothstep(0.25, 0.5, (most - least) / max(most, 1e-4)));
}
// How a surface is lit. light: all light on it. sunE and skyE: what the open sun and sky give. sunY: the sun's height.
vec3 artShade(vec3 paint, vec3 light, vec3 sunE, vec3 skyE, float sunY, vec4 mood) {
  float sky = artLum(skyE), l = artLum(light), open = artLum(sunE) * max(sunY, 0.10) + sky * 1.2;
  float dark = sky * 0.95, k = (l - dark) / max(open - dark, 1e-4);      // 0 in the shade, 1 on level open ground
  float lit = smoothstep(0.5 - ${num(s.soft)}, 0.5 + ${num(s.soft)}, k);
  float bright = smoothstep(1.7 - 1.4 * ${num(s.soft)}, 1.7 + 1.4 * ${num(s.soft)}, k) * lit * (1.0 - mood.y);
  vec3 tint = mix(mix(art_shade(mood), art_lit(mood), lit), art_bright(mood), bright) * art_level(mood);
  // Lamps at night: what is far brighter than the sky can make it.
  float over = max(l - open * 1.5, 0.0), lamp = over / (over + 0.45) * mood.y;
  lamp = mix(lamp, floor(lamp * 3.0 + 0.5) / 3.0, ${num(Math.max(0, 1 - s.soft * 4))});
  return paint * mix(tint, ${vec(s.lamp, 1.15)}, lamp);
}
vec3 artSkyBase(vec3 d, vec4 mood) {
  float h = clamp(d.y, 0.0, 1.0);
  return mix(mix(art_low(mood), art_mid(mood), smoothstep(0.0, 0.16, h)), art_top(mood), smoothstep(0.12, 0.62, h));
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
}

const SKY_FRAG = (s: ArtStyle): string => /* glsl */ `
#include <common>
varying vec3 ART_DIR;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 skyColor;
uniform float time;
uniform float fogDensity;
ART_STARS
// A drawn cloud: round tops on a flat base. x runs around the sky, y up it, in degrees.
float artCloudBank(vec2 p, float cell, float base, float seed) {
  float id = floor(p.x / cell), hide = 0.0;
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
  return hide;
}
void main() {
  vec3 d = normalize(ART_DIR);
  vec4 mood = artMood(sunColor, skyColor);
  vec3 col = artSkyAt(d, sunDir, mood);
  float day = 1.0 - mood.y, around = acos(clamp(dot(d, sunDir), -1.0, 1.0)) * 57.2958;
  // Rays and the disc belong to the real place of the sun.
  vec2 level = artWay(sunDir.xz);
  vec3 side = vec3(-level.y, 0.0, level.x), up = cross(side, sunDir);
  float turn = artAngle(dot(d, up), dot(d, side));
  float ray = smoothstep(-0.12, 0.12, sin(turn * 15.0)) * (1.0 - smoothstep(8.0, 70.0, around));
  col = mix(col, art_sun(mood), ray * ${num(s.sun.rays)} * day * (1.0 - mood.z));
  float disc = 1.0 - smoothstep(${num(s.sun.size)} - 0.06, ${num(s.sun.size)} + 0.06, around);
  col = mix(col, art_sun(mood), disc * day * (1.0 - 0.75 * mood.z));
  float clear = mood.y * smoothstep(0.02, 0.2, d.y) * ${num(s.stars)} * artStars;
  if (clear > 0.0) {
    vec2 g = vec2(artAngle(d.z, d.x) * 40.0 * max(cos(asin(clamp(d.y, -1.0, 1.0))), 0.15), asin(clamp(d.y, -1.0, 1.0)) * 40.0);
    vec2 id = floor(g); float r = artHash(id);
    vec2 at = vec2(artHash(id + 3.1), artHash(id + 7.7)) * 0.7 + 0.15;
    col = mix(col, art_sun(mood), clear * step(0.86, r) * (1.0 - smoothstep(0.03, 0.06, length(fract(g) - at) / (0.6 + 2.5 * max(r - 0.86, 0.0) / 0.14))));
  }
  if (d.y > 0.0 && d.y < 0.7) {
    vec2 p = vec2(artAngle(d.z, d.x), asin(d.y)) * 57.2958;
    p.x += time * 0.02;
    float bank = max(artCloudBank(p, 30.0, 7.0, 11.0), artCloudBank(p + vec2(13.0, 0.0), 45.0, 18.0, 47.0));
    col = mix(col, art_cloud(mood), bank * ${num(s.clouds)} * 0.9);
  }
  // Fog hides the low sky, and dims the rest.
  col = mix(col, artMistColour(mood), artMist(fogDensity) * (1.0 - 0.5 * smoothstep(0.05, 0.8, d.y)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Water for every sea, lake and river. `far` metres away, the lines are too fine to draw and the colour carries it. */
const waterBody = (s: ArtStyle, mirror: boolean): string => /* glsl */ `
  vec4 mood = artMood(sunColor, skyColor);
  vec3 v = normalize(cam - world);
  float dist = length(cam - world), across = dist * 0.0011 / max(v.y, 0.02);   // metres of water in one pixel, going away
  vec2 p = world.xz;
  vec3 col = mix(art_deep(mood), art_water(mood), (1.0 - smoothstep(0.02, 0.35, v.y)) * 0.85 + 0.15);
  ${mirror ? `#if defined(SEA_WATER) && !defined(LOW)
  float tidal = 1.0 - smoothstep(0.6, 2.0, abs(world.y - seaLevel));   // the mirror is the sea's, not a pond's on a hill
  if (reflectionOn > 0.5 && tidal > 0.0) {
    vec2 uv = vec2(gl_FragCoord.x, waterViewport.y - gl_FragCoord.y) / waterViewport;
    uv.x += 0.004 * sin(p.y * 0.9 + time);
    vec4 land = texture2D(tReflection, clamp(uv, reflectionTexel * 0.5, 1.0 - reflectionTexel * 0.5));
    col = mix(col, land.rgb, land.a * tidal * ${num(s.waves.mirror)});
  }
#endif` : ''}
  float line = 0.0;
  for (int i = 0; i < 3; i++) {
    // Three sizes of the same drawn wave, each for its own distance.
    float gap = ${num(s.waves.spacing)} * (i == 0 ? 1.0 : i == 1 ? 5.0 : 25.0);
    float row = (p.y * 0.86 + p.x * 0.51) / gap + 0.22 * time / (1.0 + float(i));
    float along = (p.x * 0.86 - p.y * 0.51) / gap;
    float scallop = abs(sin(along * 1.2 + 2.6 * artHash(vec2(floor(row), 4.0)))) * 0.28;
    float at = abs(fract(row + scallop) - 0.5), px = across / gap;
    float gapLine = step(0.45, artNoise(vec2(along * 0.45, floor(row + scallop) * 3.7)));
    line = max(line, (1.0 - smoothstep(0.022, 0.022 + max(px, 0.004), at)) * gapLine * (1.0 - smoothstep(0.03, 0.12, px)) * (i == 0 ? 1.0 : smoothstep(0.002, 0.007, px)));
  }
  col = mix(col, art_glint(mood), line * ${num(s.waves.lines)} * 0.75);
  // The sun's path: dashes of light that gather toward the sun.
  vec2 toSun = artWay(sunDir.xz), away = artWay(-v.xz);
  float path = pow(max(dot(toSun, away), 0.0), 60.0) * (1.0 - smoothstep(0.1, 0.5, v.y)) * (1.0 - mood.y) * (1.0 - 0.8 * mood.z);
  float dash = step(0.62 - 0.25 * path, artNoise(vec2(dot(p, vec2(-toSun.y, toSun.x)) * 0.25, dot(p, toSun) * 0.9 / (1.0 + dist * 0.01)) + time * 0.4));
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
export function restyle(source: string, s: ArtStyle): string {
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
  out = body(out, 'vec3 groundColor(vec2 p, float cls, float big, float mid, float fine) {', `  float patches = smoothstep(0.47, 0.53, 0.65 * artNoise(p * 0.011) + 0.35 * artNoise(p * 0.037 + 9.0));
  vec3 grass = mix(${land(g.grass)}, ${land(g.grass2)}, patches), rough = mix(${land(g.rough)}, ${land(g.grass2)}, patches * 0.6);
  vec3 c = grass;
  if (cls > 4.5 || cls < 0.5) c = mix(rough, grass, 0.35);
  else if (cls < 1.5) c = ${land(g.forest)};
#ifdef GROUND_CLASSES
  if (cls == 6.0) c = mix(vec3(0.25, 0.23, 0.185), rough, 0.2);
  else if (cls == 7.0) c = vec3(0.25, 0.25, 0.23);
  else if (cls == 8.0 || cls == 9.0) c = mix(${land(g.forest)}, rough, 0.35);
  else if (cls == 10.0) c = vec3(0.34, 0.30, 0.21);
  else if (cls == 11.0 || cls == 13.0) c = rough;
  else if (cls == 12.0) c = vec3(0.24, 0.22, 0.18);
#endif
  return c;`);
  out = body(out, 'vec3 leafColor(float r, float v, float turned, float dull, float red, float yel) {', `  vec3 c = mix(${land(g.conifer)}, ${land(g.forest)}, step(0.7, v) * 0.5);
  if (r < red) c = turned < 0.82 ? ${land(g.red)} : ${land(g.green)};
  else if (r < red + yel) c = turned < 0.78 ? ${land(g.gold)} : ${land(g.green)};
  return c;`);
  out = body(out, 'vec3 farForest(vec2 p, float red, float yel, vec2 footprint) {', `  // Whole groves in one colour, in the measured shares. They blend to the stand's mean where a pixel is wider than a grove.
  float con = max(1.0 - red - yel, 0.0), pick = clamp((artNoise(p * 0.035) - 0.5) * 1.5 + 0.5, 0.0, 1.0), e = 0.04;
  vec3 grove = mix(mix(${land(g.conifer)}, ${land(g.gold)}, smoothstep(con - e, con + e, pick)), ${land(g.red)}, smoothstep(con + yel - e, con + yel + e, pick));
  vec3 mean = ${land(g.conifer)} * con + ${land(g.red)} * red + ${land(g.gold)} * yel;
  return mix(grove, mean, smoothstep(6.0, 30.0, sqrt(footprint.x * footprint.y)));`);
  // The shoulder is the gravel road's own stone, darker, so the driving part stays the brightest. Only a gravel
  // shoulder: a rough stretch keeps its grass and brush (roughVerge). Only the shoulder:
  // a gravel road's own surface is made from `gravel` too, and is coloured with the roads below.
  if (!out.includes('mix(0.62, 0.52, paved)')) swap('    albedo = mix(albedo, gravel, shoulder * 0.85',
    `#ifdef ROAD_PAVEMENT\n    if (rough < 0.5)   // \`rough\` exists only with pavement (not in 1884 or the stunt land)\n#endif\n    gravel = ${land(s.road.gravel)} * mix(0.62, 0.52, paved) * clamp(artLum(gravel) / 0.2, 0.45, 1.15);\n    albedo = mix(albedo, gravel, shoulder * 0.85`);
  // Roads: one clear colour each, and whole lines. The shape, the width and the lines' places are the land's own.
  // (The 1884 land has no `roadPaint`: eras/cart-programs.ts.)
  for (const roadDone of ['    albedo = mix(albedo, surface, onRoad * roadPaint);', '    albedo = mix(albedo, surface, onRoad);']) if (out.includes(roadDone) && !out.includes('float most = max(surface.r, surface.g)')) swap(roadDone, `    if (rkind < 2.5 || rkind > 12.5) {
      float most = max(surface.r, surface.g), mark = smoothstep(0.14, 0.34, most);
      surface = mix(${land(s.road.asphalt)} * clamp(0.75 + 4.5 * artLum(surface), 0.6, 1.15), mix(${land(s.road.white)}, ${land(s.road.yellow)}, smoothstep(0.25, 0.5, (surface.g - surface.b) / max(most, 0.01))), mark);
    } else if (rkind < 5.5) surface = mix(surface, ${land(s.road.gravel)} * clamp(artLum(surface) / 0.2, 0.45, 1.15), 0.85);
${roadDone}`);
  const mood = 'artMood(sunColor, skyColor)';
  const shade = (paint: string, light: string) => `artShade(${paint} * ${num(LAND_GAIN)}, ${light}, sunColor, skyColor, sunDir.y, ${mood})`;
  swap('  vec3 col = albedo * light * (1.0 - 0.25 * under);', `  vec3 col = ${shade('albedo', 'light')} * (1.0 - 0.25 * under);`);
  swap('applyFog(paint * light, vWorld, cameraPosition)', `applyFog(${shade('paint', 'light')}, vWorld, cameraPosition)`);
  swap('applyFog(mineral*light,vWorld,cameraPosition)', `applyFog(${shade('mineral', 'light')}, vWorld, cameraPosition)`);
  swap('vec3 silhouette = vec3(0.19,0.25,0.30) * (skyColor * 0.8 + sunColor * 0.08);', `vec3 silhouette = art_far(${mood});`);
  // Thin blades get no outline: their pixels carry 0 in the picture's alpha, which the picture pass reads.
  if (source.includes('applyFog(paint * light, vWorld')) swap('gl_FragColor = vec4(col, 1.0);', 'gl_FragColor = vec4(col, 0.0);');
  // Land, rocks, sea, far hills and towers: an outline fades in the fog with its thing, as on ordinary materials.
  if (source.includes('applyFog(') && source.includes('vWorld')) out = out.replace(/gl_FragColor\s*=\s*vec4\(([^;\n]+),\s*1\.0\);/g, 'gl_FragColor = vec4($1, artFade(vWorld));');
  return out;
}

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
  constructor(private readonly live: () => ArtLight) {
    super(0, 0);
    // The game sets the density on its own uniform; a write here is ignored.
    Object.defineProperty(this, 'density', { get: () => live().fogDensity.value as number, set: () => {} });
    this.color.getRGB = target => {
      const { sunColor, winterCover } = live(), sun = sunColor.value as THREE.Color;
      const k = THREE.MathUtils.clamp((0.2126 * sun.r + 0.7152 * sun.g + 0.0722 * sun.b - 0.03) / 0.52, 0, 1);
      target.r = Number(winterCover?.value ?? 0); target.g = 1 - k * k * (3 - 2 * k); target.b = 0;   // artMood's night
      return target;
    };
  }
  clone(): this { return new Air(this.live) as this; }
}

/** The lit three.js materials. `directionalLights[0]` is the sun. A room has lamps and windows of its own, so its
 * materials are marked ART_ROOM (`room` below) and keep today's picture. */
const OPAQUE = /* glsl */ `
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
  #ifndef USE_EMISSIVEMAP
  bvec3 on = greaterThan(emissive, vec3(0.0001));
  if (max(emissive.r, max(emissive.g, emissive.b)) < 0.0006 && any(on) && !all(on)) {
    artKind = on.r && on.g ? 4.0 : on.g && on.b ? 5.0 : on.r && on.b ? 6.0 : on.r ? 1.0 : on.g ? 2.0 : 3.0;
    totalEmissiveRadiance -= emissive;
  }
  #endif
  #ifdef ART_AIR
  artM.w = ART_SNOW;   // snow on the ground, 0 to 1
  #endif
  #ifdef ART_TREE
  vec3 artBase = artLeaf(diffuseColor.rgb);
  #else
  vec3 artBase = artPaint(diffuseColor.rgb, artStrength);
  #endif
  vec3 artCol = artShade(artBase, artLight, artSun * RECIPROCAL_PI, artSky, dot(viewMatrix[1].xyz, directionalLights[0].direction), artM);
  outgoingLight = artCol + smoothstep(0.35, 0.6, reflectedLight.directSpecular) * art_sun(artM) * 0.35 + totalEmissiveRadiance;
  #ifdef ART_AIR
  outgoingLight = artMisty(outgoingLight, vFogDepth, fogDensity, artM);
  #endif
}
#endif
#elif defined(ART_AIR)
// Plain unlit things: wires, posts, lit windows and smoke. Some are see-through (on desktop the wires are). At night a dark one must not be lighter than the sky behind it.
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
export function installArtStyle(id: ArtStyleId, renderer: THREE.WebGLRenderer, light: () => ArtLight): ArtFinish {
  const s = STYLES[id], shared = glsl(s), chunks = THREE.ShaderChunk as Record<string, string>;
  chunks.common += shared;
  chunks.fog_pars_fragment += AIR;
  chunks.fog_fragment = `#ifndef ART_AIR\n${chunks.fog_fragment}\n#endif\n`;
  chunks.opaque_fragment = OPAQUE + chunks.opaque_fragment + `\n#if defined(ART_TREE) && !defined(ALPHA_TO_COVERAGE) && NUM_CLIPPING_PLANES == 0\ngl_FragColor.a = ${num(s.ink.trees)};   // how much outline (see artInk); the water's mirror (clipped) needs the real value\n#endif\n#if defined(ART_AIR) && defined(OPAQUE) && NUM_CLIPPING_PLANES == 0\ngl_FragColor.a *= exp(-vFogDepth * artThick(fogDensity));   // an outline fades in the fog with its thing\n#endif\n`;
  const tone = shared.slice(shared.indexOf('vec3 artTone('), shared.indexOf('// ---- end of art style'));
  chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    tone.replace('artTone', 'artToneOut') + 'vec3 CustomToneMapping( vec3 color ) { return artToneOut( color * toneMappingExposure ); }');
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  THREE.ShaderMaterial.prototype.onBeforeCompile = function (shader) {
    const sky = this.name === 'SkyShader' ? 'normalize(vWorldPosition - cameraPosition)' : this.name === 'night sky' ? 'vDir' : null;
    // Grass takes its colour from the ground in its vertex shader.
    if (shader.vertexShader.includes('vec3 groundColor(')) shader.vertexShader = restyle(shader.vertexShader, s);
    if (!sky) { shader.fragmentShader = restyle(shader.fragmentShader, s); return; }
    const { sunDir, sunColor, skyColor, time, fogDensity } = light();
    Object.assign(shader.uniforms, { sunDir, sunColor, skyColor, time, fogDensity });
    const own = sky === 'vDir' ? 'vDir' : 'vWorldPosition';
    shader.fragmentShader = SKY_FRAG(s).replace('varying vec3 ART_DIR;', `varying vec3 ${own};`).replace('ART_DIR', own === 'vDir' ? own : 'vWorldPosition - cameraPosition')
      // Only the night sky has stars, and it knows how many the cloud and the town's lamps leave.
      .replace('ART_STARS', own === 'vDir' ? 'uniform float nightStars;\n#define artStars clamp(nightStars, 0.0, 1.0)' : '#define artStars 0.0');
  };
  const { ink, finish } = s, marked = new WeakSet<THREE.Material>();
  const markRoom = (scene: THREE.Scene) => scene.traverse(object => {
    const own = (object as THREE.Mesh).material;
    for (const material of Array.isArray(own) ? own : own ? [own] : []) {
      if (marked.has(material)) continue;
      marked.add(material);
      material.defines = { ...material.defines, ART_ROOM: '' }; material.needsUpdate = true;
    }
  });
  return {
    air: scene => { scene.fog = new Air(light); },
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
  float z = max(metres(here), 1e-3), most = 0.0, nearest = z, drawn = texture(tScene, vUv).a;
  vec2 d = uTexel * max(1.0, ${num(ink.width)} * (1.0 / uTexel.y) / 1080.0);
  for (int i = 0; i < 2; i++) {
    vec2 o = i == 0 ? vec2(d.x, 0.0) : vec2(0.0, d.y);
    float a = texture(tDepth, vUv + o).r, b = texture(tDepth, vUv - o).r;
    float za = a >= 1.0 ? 1e9 : max(metres(a), 1e-3), zb = b >= 1.0 ? 1e9 : max(metres(b), 1e-3), ra = z / za, rb = z / zb;
    if (za < nearest * 0.98) { nearest = za; drawn = texture(tScene, vUv + o).a; }
    if (zb < nearest * 0.98) { nearest = zb; drawn = texture(tScene, vUv - o).a; }
    most = max(most, abs(ra + rb - 2.0));
  }
  return drawn * smoothstep(0.02, 0.05, most) * mix(${num(ink.near)}, ${num(ink.far)}, smoothstep(40.0, 900.0, z)) * smoothstep(0.5, 1.5, z);
}
void main() {`)
      .replace('  col = aces(col);', `  col = artTone(col);${ink.near > 0 || ink.far > 0 ? `\n  col = mix(col, ${vec(ink.colour)}, artInk(d));` : ''}`),
  };
}
