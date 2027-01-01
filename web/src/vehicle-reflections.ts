/**
 * A sky for the paint and glass of the mail car, the cab and the electric car to reflect.
 *
 * The sky is a short formula in the material's own shader: a bright horizon, a band of cloud, blue above and dark
 * ground below. An environment picture (as on the truck, truck-reflections.ts) costs three textures and up to five
 * shader programs, which is too much for a phone. The formula costs no texture, and in the frame budget's views (tools/check-budget.sh) no program.
 *
 * It takes its colour and its strength from the scene's sky light (main.ts `skyFill`). So it is grey under cloud and
 * dark at night, and it needs no word from the game when the light changes. It adds the mirror part only: the sky
 * light itself already lights the paint from all sides.
 *
 * In an art style nothing is done: a style paints its own light (art-style.ts).
 */
import * as THREE from 'three';
import { artTags } from './art-tags';

const MAPS = '#include <lights_fragment_maps>', PARS = '#include <lights_physical_pars_fragment>';
/** `d` is where the mirrored ray goes, in world space. The widths of the bands hide the small flats of a low-poly body:
 * with sharper ones the electric car's tail shows its mesh. */
const SKY = /* glsl */ `
#if NUM_HEMI_LIGHTS > 0
vec3 skyMirror(vec3 d) {
  vec3 blue = hemisphereLights[0].skyColor * RECIPROCAL_PI;
  float grey = dot(blue, vec3(0.2126, 0.7152, 0.0722));
  float horizon = exp(-pow2(d.y / 0.19)), cloud = exp(-pow2((d.y - 0.40) / 0.21));
  vec3 above = blue * 1.4 + grey * vec3(1.06, 1.0, 0.92) * (3.1 * horizon + 0.6 * cloud);
  vec3 below = grey * vec3(1.0, 1.0, 0.92) * (0.16 + 0.2 * horizon);
  return mix(below, above, smoothstep(-0.11, 0.11, d.y));
}
#endif
`;
/** A matte part (roughness 0.9 or more) mirrors nothing: it can share the paint's shader program and look as before. */
const MIRROR = /* glsl */ `
#if NUM_HEMI_LIGHTS > 0
  radiance += skyMirror(inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix)) * (1.0 - smoothstep(0.6, 0.9, material.roughness));
#endif
`;

/** Gives these materials the sky. Call it on a car's own materials: a clone made later does not have it. */
export function reflectSky(...materials: THREE.MeshStandardMaterial[]): void {
  if (artTags.on) return;
  for (const material of materials) {
    material.onBeforeCompile = shader => {
      for (const anchor of [MAPS, PARS]) if (!shader.fragmentShader.includes(anchor)) throw new Error(`vehicle reflections: three.js has no ${anchor}`);
      shader.fragmentShader = shader.fragmentShader.replace(PARS, PARS + SKY).replace(MAPS, MAPS + MIRROR);
    };
    material.customProgramCacheKey = () => 'sky-mirror';
  }
}

/**
 * The mail car, either body: every part that has no picture on it. So the coloured lamps and the clear lamp covers
 * reflect too. The signs, plates, the lit part of the head lamps and the mud do not.
 * The matte parts are in so that the whole car keeps to the shader programs it had before. They look the same.
 */
export function reflectMailCar<T extends { root: THREE.Object3D }>(car: T): T {
  const plain = new Set<THREE.MeshStandardMaterial>();
  car.root.traverse(part => {
    const own = (part as THREE.Mesh).material;
    for (const m of Array.isArray(own) ? own : own ? [own] : []) if (m instanceof THREE.MeshStandardMaterial && !m.map) plain.add(m);
  });
  reflectSky(...plain);
  return car;
}
