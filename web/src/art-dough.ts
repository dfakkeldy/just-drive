// Shader text for the Play-Doh look: the paint, the sky, the sun and the water. Each game puts it into its own shaders.
// It needs artHash, artNoise, artAngle and, for the paint, the `vec` that writes a screen colour as linear light. The cloud
// also needs a global float, artPuff: it puts the light on the ball there.

const linear = (v: number): number => v < 0.04045 ? v * 0.0773993808 : Math.pow(v * 0.9478672986 + 0.0521327014, 2.4);

/** Modelling dough: find the tub for any paint. Natural paint is dull, so its hue counts for more than its lightness,
 * and a grey is black or white. A sign's picture keeps soft letter edges: there near tubs share a pixel. */
export function doughPaint(paints: readonly number[], vec: (hex: number) => string): string {
  const own = paints.map(paint => {
    const eye = [16, 8, 0].map(at => Math.sqrt(linear((paint >> at & 255) / 255))), l = 0.3 * eye[0] + 0.59 * eye[1] + 0.11 * eye[2];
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

// Balls pressed together in a row. The nearest ball gives the light, so a crease shows between two of them.
export const DOUGH_CLOUD = /* glsl */ `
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

/** Three sheets of sky. Each lies over the one below it, with a wavy, rounded edge and a soft shadow under that edge.
 * `d` is the way to look. */
export const doughSky = (low: string, mid: string, top: string): string => /* glsl */ `  float around = artAngle(d.z, d.x), low = 0.105 + 0.020 * sin(around * 4.0 + 0.6) + 0.010 * sin(around * 9.0);
  float high = 0.37 + 0.034 * sin(around * 3.0 + 2.0) + 0.014 * sin(around * 8.0 + 1.0);
  vec2 over = d.y - vec2(low, high), on = smoothstep(-0.0012, 0.0012, over);
  vec2 lip = on * (1.0 - smoothstep(0.0, 0.020, over)), under = (1.0 - on) * exp(min(over, 0.0) / 0.016);
  vec3 sky = mix(${low} * (1.0 - 0.20 * under.x), ${mid} * (1.0 - 0.24 * under.y), on.x);
  sky = mix(sky, ${top}, on.y);
  return sky * (1.0 + 0.22 * lip.x + 0.22 * lip.y);`;

/** A flattened ball, with twelve pellets around it. `around` is degrees from the sun and `turn` the angle about it, from
 * `side` toward `up`. `disc` is 1 on the sun. */
export const doughSun = (size: number, paint: string, shown: string): string => /* glsl */ `  if (around < 16.0) {
    float pellet = fract(turn * 1.9098593 + 0.5) - 0.5;
    vec2 ball = vec2(dot(d, side), dot(d, up)) * 57.2958 / ${size.toFixed(5)};
    vec2 roll = vec2(pellet * 0.5235988 * around, around - ${(size * 1.52).toFixed(5)}) / vec2(0.62, 1.25);
    float on = 1.0 - smoothstep(0.94, 1.0, length(roll));
    col = mix(col, ${paint} * (0.84 + 0.16 * sqrt(max(1.0 - dot(roll, roll), 0.0))), on * ${shown});
    col *= mix(1.0, 0.80 + 0.14 * ball.y + 0.20 * sqrt(max(1.0 - dot(ball, ball), 0.0)), disc * ${shown});
  }
`;

/** `across` is the water one pixel covers, going away. */
export const doughWater = (deep: string, water: string): string => /* glsl */ `// A thin sheet lies on the deep one. Its edge is rounded: light on one side, a soft shadow on the other.
  vec2 wide = p * vec2(0.0062, 0.0085) + 0.004 * time;
  float field = 0.7 * artNoise(wide) + 0.3 * artNoise(wide * 2.7 + 5.0), px = clamp(across * 0.012, 0.0015, 0.25);
  float sheet = smoothstep(0.49 - px, 0.49 + px, field), fine = 1.0 - smoothstep(0.004, 0.03, px);
  vec3 col = mix(${deep}, ${water}, sheet);
  col *= 1.0 + fine * (0.16 * sheet * (1.0 - smoothstep(0.49, 0.515, field)) - 0.22 * (1.0 - sheet) * smoothstep(0.455, 0.49, field));`;
