// The printed map, for the Topographic look: contour lines, layer tints, woodland, a kilometre grid and roads with a
// casing. All of it is drawn by the land's own shader, from the land's own heights. art-style.ts puts it in place.

import type { ArtStyle } from './art-styles';

type Map = NonNullable<ArtStyle['map']>;
type Paint = (hex: number, gain?: number) => string;

/** Metres between two contour lines: [metres, half the line's width in pixels, strength]. A set fades where its lines
 * would touch, so each distance has its own sets: every metre beside the car, every 100 m on a far hill. */
const SETS: readonly [every: number, half: number, strength: number][] = [[1, 0.45, 0.36], [5, 0.60, 0.70], [25, 1.10, 0.95], [100, 1.20, 0.95]];

/** For every shader: metres east and north of the kilometre grid at the world's origin (main.ts). Land and water read it. */
export const MAP_GRID = 'uniform vec2 artGrid;\n';

/** Functions and globals for the land, before its groundColor(). Heights are metres above the sea as surveyed. The land's
 * shader has `farExag`, the height setting: 1 is true height. It also has `seaLevel`, which is both where the sea is drawn
 * and the height printed there. A land that prints its sea as 0 m gives heights above the sea, and 0 for `seaLevel`. Then
 * the lines agree with the numbers in topo-labels.ts. */
export const mapHead = (): string => /* glsl */ `
vec2 artRise = vec2(0.0);   // metres up for one pixel across and one pixel up the screen
vec4 artStep = vec4(0.0);   // the same for world x and z: (dx.x, dx.z, dy.x, dy.z)
float artCase = 0.0;        // 1 on a road's casing
float artBlue = 0.0;        // 1 where the lines are blue: snow, as on a map's glaciers
float artSet(float e, float every, float half_, float px) {
  float off = abs(fract(e / every + 0.5) - 0.5) * every / px;
  return (1.0 - smoothstep(half_ - 0.5, half_ + 0.6, off)) * smoothstep(3.0, 8.0, every / px);
}
float artContours(float e) {
  float px = max(length(artRise), 1e-5), turn = artStep.x * artStep.w - artStep.y * artStep.z;
  // How steep this face is. Level ground at just the height of a line has no line: it would be a stain.
  vec2 up = vec2(artStep.w * artRise.x - artStep.y * artRise.y, artStep.x * artRise.y - artStep.z * artRise.x);
  float steep = length(up) / max(abs(turn), 1e-9), line = 0.0;
${SETS.map(([every, half, strength]) => `  line = max(line, ${strength.toFixed(2)} * artSet(e, ${every.toFixed(1)}, ${half.toFixed(2)}, px) * smoothstep(${every < 5 ? '0.030, 0.080' : '0.004, 0.012'}, steep));`).join('\n')}
  return line * smoothstep(0.3, 0.8, e);   // the shore has its own line
}
// The kilometre grid: one line each way.
float artGridLine(vec2 p) {
  vec2 off = abs(fract((p * vec2(1.0, -1.0) + artGrid) / 1000.0 + 0.5) - 0.5) * 1000.0;
  vec2 px = max(vec2(length(artStep.xz), length(artStep.yw)), 1e-4);
  vec2 on = (1.0 - smoothstep(0.15, 1.15, off / px)) * smoothstep(20.0, 60.0, 1000.0 / px);
  return max(on.x, on.y);
}
`;

/** The land's paint before its roads: what was there is covered. `land` writes a paint in the land's own range. */
export const mapGround = (m: Map, s: ArtStyle, land: Paint, vec: Paint): string => /* glsl */ `
  float artE = seaLevel + (vGround - seaLevel) / farExag, tide = artE - seaLevel;
  {
    // Layer tints: a little warmer with every 50 m, and the woods in green over them.
    float band = artE / 50.0; band = (floor(band) + smoothstep(0.40, 0.60, fract(band))) * 50.0;
    vec3 paper = mix(mix(${land(s.ground.grass)}, ${land(m.mid)}, smoothstep(0.0, 130.0, band)), ${land(m.high)}, smoothstep(130.0, 380.0, band));
    float soft = clamp(landFootprint.y * 0.25, 0.06, 0.65), wood = smoothstep(1.95 - soft, 1.95 + soft, canopy);
    albedo = mix(paper, paper * ${vec(m.wood)}, wood);
#ifdef GROUND_CLASSES
    if (cls == 6.0 || cls == 7.0 || cls == 12.0) albedo = ${land(m.yard)};
#endif
    // Wet ground: rows of short blue strokes.
    if (cls == 8.0 || cls == 9.0) {
      float row = p.y / 5.0, stroke = fract(p.x / 7.0 + 0.5 * mod(floor(row), 2.0)), fade = 1.0 - smoothstep(0.35, 1.4, landFootprint.y);
      albedo = mix(albedo, ${land(m.blue)}, 0.7 * fade * (1.0 - smoothstep(0.10, 0.10 + landFootprint.y / 4.0, abs(fract(row) - 0.5))) * step(stroke, 0.45));
    }
    // The beach, then bare rock with strokes down the slope.
    albedo = mix(albedo, ${land(m.sand)}, (1.0 - smoothstep(1.0, 1.6, tide)) * (1.0 - wood));
    float rock = smoothstep(0.90, 0.99, slope) * (1.0 - wood);
    if (rock > 0.0) {
      vec2 fall = artWay(n.xz);
      // Counted along one world axis: far from the origin, a turned axis would swing by metres with every small bend.
      float across = (abs(fall.x) > abs(fall.y) ? p.y : p.x) / 2.2 + 0.5 * artNoise(p * 0.3), fade = 1.0 - smoothstep(0.15, 0.7, landFootprint.x);
      float stroke = (1.0 - smoothstep(0.10, 0.22, abs(fract(across) - 0.5))) * step(0.35, artNoise(vec2(floor(across) * 3.1, artE * 0.35)));
      albedo = mix(albedo, mix(${land(m.rock)}, ${land(m.casing)}, 0.55 * stroke * fade), rock);
    }
    // Light from the sky's side, a little stronger than it is, so every rise can be read.
    n = normalize(vec3(n.x * 1.5, n.y, n.z * 1.5));
  }
`;

/** One road, from its distance field. A casing line stands on both sides. Tracks and trails are dashes. */
export const mapRoad = (m: Map, land: Paint, done: string, holes: boolean): string => /* glsl */ `    {
      vec2 away = artWay(vec2(sb - sa + sd - sc, sc - sa + sd - sb));
      float along = abs(away.x) > abs(away.y) ? p.y : p.x, edge = rhalf - rdist, most = max(surface.r, surface.g);
      float line = max(0.14, 0.9 * aa), casing = 1.0 - smoothstep(line - 0.5 * aa, line + 0.5 * aa, edge);
      if (rkind < 2.5 || rkind > 12.5) {
        float mark = smoothstep(0.14, 0.34, most);
        surface = rkind < 1.5 ? mix(${land(m.highway)}, ${land(m.white)}, mark) : mix(${land(m.local)}, ${land(m.casing)}, 0.75 * mark);
      } else if (rkind < 3.5) surface = ${land(m.white)};
      else if (rkind < 5.5) {
        // Two dashed lines for a track, one for a trail.
        float from = rkind < 4.5 ? abs(edge - 0.45) : rdist, dash = smoothstep(0.0, 0.06, abs(fract(along / 5.0) - 0.5) - 0.17);
        surface = mix(albedo, ${land(m.casing)}, (1.0 - smoothstep(0.17, 0.17 + aa, from)) * dash);
        casing = 0.0;
      } else { surface = rkind > 11.5 ? albedo : ${land(m.yard)}; casing *= step(rkind, 11.5); }
      surface = mix(surface, ${land(m.casing)}, casing);
      artCase = casing * onRoad;
${holes ? `      surface = mix(surface, ${land(m.rock)}, smoothstep(0.0, 0.03, hole) * (1.0 - smoothstep(60.0, 180.0, dist)));
` : ''}    }
${done}`;

/** The lines, over the lit land: ink has no shade. At night they glow on dark paper. */
export const mapLines = (m: Map, vec: Paint, mood: string): string => /* glsl */ `
  {
    vec4 hour = ${mood};
    // At night a line glows, except where a lamp lights the paper.
    hour.y *= 1.0 - smoothstep(0.03, 0.25, artLum(light));
    float open = 1.0 - onRoad, steady = mix(1.0, art_level(hour), 0.6);
    vec3 brown = mix(mix(${vec(m.contour)}, ${vec(m.blue)}, artBlue) * steady, ${vec(m.night.contour)}, hour.y);
    vec3 blue = mix(${vec(m.grid)} * steady, ${vec(m.night.grid)}, hour.y);
    col = mix(col, ${vec(m.night.casing)}, artCase * hour.y);
    col = mix(col, blue, 0.55 * artGridLine(p) * open);
    col = mix(col, brown, artContours(artE) * open);
    // The shore is a blue line.
    float shore = abs(tide - 0.12) / max(length(artRise), 1e-5);
    col = mix(col, mix(${vec(m.blue)} * steady, ${vec(m.night.grid)}, hour.y), (1.0 - smoothstep(0.9, 2.0, shore)) * open);
  }`;

/** Flat water with the grid across it. \`across\` is the water one pixel covers, going away. */
export const mapWater = (m: Map, vec: Paint): string => /* glsl */ `vec3 col = mix(art_deep(mood), art_water(mood), exp(-dist / 2600.0));
  {
    vec2 off = abs(fract((p * vec2(1.0, -1.0) + artGrid) / 1000.0 + 0.5) - 0.5) * 1000.0;
    float px = dist * 0.0011, far = max(across, px);
    vec2 on = (1.0 - smoothstep(vec2(0.3), vec2(1.3), off / mix(vec2(px), vec2(far), abs(artWay(v.xz))))) * (1.0 - smoothstep(12.0, 40.0, far));
    col = mix(col, mix(${vec(m.grid)} * art_level(mood), ${vec(m.night.grid)}, mood.y), 0.40 * max(on.x, on.y));
  }`;

/** Houses are card: pale walls, dark roofs. Everything else leans to the map's inks and keeps its lightness. */
export const mapModels = (m: Map, vec: Paint, part: { wall: number; trim: number; pane: number; roof: number }): string => /* glsl */ `  vec3 artBase = artPaint(diffuseColor.rgb, artStrength);
  #ifdef ART_PARTS
  if (artKind == 1.0) {
    float role = mod(floor(artHousePart + 0.5), 8.0);
    vec3 card = role == ${part.wall.toFixed(1)} ? ${vec(m.wall)} : role == ${part.trim.toFixed(1)} ? ${vec(m.white)} : role == ${part.pane.toFixed(1)} ? ${vec(m.glass)} : role == ${part.roof.toFixed(1)} ? ${vec(m.roof)} : ${vec(m.casing)};
    artBase = mix(card, artBase, smoothstep(0.01, 0.32, artLum(diffuseColor.rgb - vColor.rgb)));   // snow stays on a roof
  } else if (artKind == 2.0) {
    artBase = abs(dot(normal, viewMatrix[1].xyz)) < 0.06 ? ${vec(m.white)} : ${vec(m.church)};
  } else if (artKind == 5.0) artBase = diffuseColor.b < 0.5 ? ${vec(m.casing)} : ${vec(m.white)};
  #endif
  vec3 artCol = artShade(artBase, artLight, artSun * RECIPROCAL_PI, artSky, dot(viewMatrix[1].xyz, directionalLights[0].direction), artM);
  #ifdef ART_PARTS
  if (artKind == 1.0 && mod(floor(artHousePart + 0.5), 8.0) == ${part.pane.toFixed(1)}) artCol = mix(artCol, ${vec(m.night.window)}, artM.y);
  #endif
  outgoingLight = artCol + totalEmissiveRadiance;`;
