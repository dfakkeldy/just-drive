import { BufferAttribute, type BufferGeometry, type IUniform, type MeshLambertMaterial } from 'three';

const TERRAIN_SNOW = /* glsl */ `
  if (winterCover > 0.0) {
    float slopeMask = 1.0 - smoothstep(0.31, 0.70, slope);
    float heightMask = smoothstep(0.25, 2.2, vGround - seaLevel);
    // Driven roads (highways, paved, gravel and gravel drives: kinds 1-3) stay ploughed.
    // Unploughed tracks (kind 4) and rail trails (kind 5) take the same snow as the ground.
    float ploughed = rkind > 0.5 && rkind < 3.5
      ? smoothstep(rhalf - 0.58, rhalf + 0.78, rdist + 0.38 * (fine - 0.5)) : 1.0;
    float cover = slopeMask * heightMask * ploughed * (1.0 - brookWater);
    cover *= mix(0.69, 1.0, smoothstep(0.25, 0.66, mid));
    vec3 snow = mix(vec3(0.50, 0.59, 0.69), vec3(0.85, 0.90, 0.95), fine * 0.56 + mid * 0.44);
    albedo = mix(albedo, snow, cover * (1.0 - tree) * winterCover);
    // The distant canopy is a solid stand. Break up the snow and leave the shaded sides dark.
    albedo = mix(albedo, mix(vec3(0.053, 0.077, 0.066), snow, 0.44 * n.y * mid), tree * winterCover);
  }
`;
const TERRAIN_WET = /* glsl */ `
  if (rainWet > 0.0) {
    float roadWet = rkind > 0.5 ? 1.0 - smoothstep(rhalf, rhalf + 0.8, rdist) : 0.0;
    float wetness = rainWet * (1.0 - tree) * (1.0 - brookWater);
    col *= 1.0 - wetness * mix(0.23, 0.48, roadWet);
    // A broad sky reflection on wet ground. The existing road normal and depth still do all the work.
    vec3 view = normalize(cameraPosition - vWorld);
    float grazing = 1.0 - clamp(dot(n, view), 0.0, 1.0);
    col += skyColor * wetness * max(n.y, 0.0) * mix(0.025, 0.11, roadWet) * grazing * grazing;
  }
`;

const weatherFragments = new Map<string, string>();
/** Build a weather variant of each active terrain shader. Clear play uses the exact original source. */
export function weatherTerrainFragment(source: string, winter: boolean, rain: boolean): string {
  if (!winter && !rain) return source;
  const key = `${winter ? 'snow' : ''}:${rain ? 'wet' : ''}:${source}`;
  const cached = weatherFragments.get(key);
  if (cached) return cached;
  const snowAt = '  float diff = max(dot(n, sunDir), 0.0);';
  const wetAt = '  // Mapped water must also be flat:';
  if (!source.includes(snowAt) || !source.includes(wetAt)) throw new Error('Weather terrain shader anchors changed');
  let shader = source;
  if (winter) shader = 'uniform float winterCover;\n' + shader.replace(snowAt, TERRAIN_SNOW + snowAt);
  if (rain) shader = 'uniform float rainWet;\n' + shader.replace(wetAt, TERRAIN_WET + wetAt);
  weatherFragments.set(key, shader);
  return shader;
}

/** Snow retention on metal roofs relative to shingle roofs (steep metal sheds more snow). */
export const METAL_ROOF_SNOW = 0.72;

export interface SnowRoofOptions {
  /** Snow retention multiplier (1 for shingles/paint, METAL_ROOF_SNOW for standing-seam or sheet metal). */
  retention?: number;
}

/**
 * Shared roof snow for surveyed and hand-built buildings. Uses per-vertex `snowHeight` (metres above building base;
 * negative encodes metal-roof retention on mixed-material meshes; zero excludes walls, signs, glass and ground props)
 * and the world-space upward normal. Steep and metal roofs carry less snow. Shares one Lambert program key.
 */
export function snowRoof(material: MeshLambertMaterial, cover: IUniform, options?: SnowRoofOptions): void {
  const retention = options?.retention ?? 1;
  material.onBeforeCompile = shader => {
    shader.uniforms.winterCover = cover;
    shader.uniforms.snowRetention = { value: retention };
    shader.vertexShader = 'attribute float snowHeight; varying vec3 vSnowRoof;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
        vec3 snowN = objectNormal;
        vec4 snowP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowN = mat3(instanceMatrix) * snowN;
          snowP = instanceMatrix * snowP;
        #endif
        snowN = normalize(mat3(modelMatrix) * snowN);
        snowP = modelMatrix * snowP;
        vSnowRoof = vec3(snowHeight, snowN.y, snowP.x + snowP.z * 0.6);`,
    );
    shader.fragmentShader = 'uniform float winterCover; uniform float snowRetention; varying vec3 vSnowRoof;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
        float roofUp = gl_FrontFacing ? vSnowRoof.y : -vSnowRoof.y;
        float roofH = abs(vSnowRoof.x);
        float roofRetain = vSnowRoof.x < -0.001 ? min(snowRetention, ${METAL_ROOF_SNOW.toFixed(2)}) : snowRetention;
        float roofSlope = smoothstep(0.37, 0.76, roofUp);
        float metalSlope = smoothstep(0.44, 0.78, roofUp);
        float slopeKeep = mix(metalSlope, roofSlope, smoothstep(${METAL_ROOF_SNOW.toFixed(2)}, 0.95, roofRetain));
        float roofCover = smoothstep(1.25, 2.15, roofH) * slopeKeep * roofRetain;
        float roofGrain = 0.94 + 0.06 * sin(vSnowRoof.z * 2.4 + roofH * 5.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.89, 0.96) * roofGrain, roofCover * winterCover);
      `,
    );
  };
  material.customProgramCacheKey = () => 'winter-roof';
}

/** Add a zero `snowHeight` attribute if missing, so excluded meshes share a roof-snow material safely. */
export function ensureSnowHeight(geometry: BufferGeometry): void {
  if (!geometry.hasAttribute('snowHeight')) {
    const count = geometry.getAttribute('position')?.count ?? 0;
    geometry.setAttribute('snowHeight', new BufferAttribute(new Float32Array(count), 1));
  }
}

/** Clone a site's material map for winter roof snow, or return it untouched when there is no snow. */
export function winterMaterials<K>(
  base: Map<K, MeshLambertMaterial>,
  cover: IUniform | undefined,
  options?: { skip?: ReadonlySet<K>; metal?: ReadonlySet<K> },
): Map<K, MeshLambertMaterial> {
  if (!cover) return base;
  const out = new Map<K, MeshLambertMaterial>();
  for (const [key, original] of base) {
    if (options?.skip?.has(key)) {
      out.set(key, original);
      continue;
    }
    const material = original.clone();
    snowRoof(material, cover, options?.metal?.has(key) ? { retention: METAL_ROOF_SNOW } : undefined);
    out.set(key, material);
  }
  return out;
}

/** Keep an easy steering margin on touch. The surface's roughness and washboard suspension stay in use. */
export function winterRoadGrip(cover: IUniform | undefined, onRoad: boolean, touch?: boolean): number {
  return cover?.value && onRoad ? (touch ? 0.88 : 0.76) : 1;
}
