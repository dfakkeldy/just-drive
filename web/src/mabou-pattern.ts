import type { MeshLambertMaterial } from 'three';

// Main Street, the wharf and Brook Village share one textured Lambert
// program on desktop. Keep full colour for the wharf and the store signs.
export function mabouPattern(material: MeshLambertMaterial, channel: 'rgb' | 'red' | 'green') {
  const before = material.onBeforeCompile, cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.patternChannel = { value: channel === 'rgb' ? 0 : channel === 'red' ? 1 : 2 };
    shader.fragmentShader = 'uniform int patternChannel;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>', `vec4 pattern = texture2D(map, vMapUv);
      if (patternChannel == 1) pattern.rgb = pattern.rrr;
      if (patternChannel == 2) pattern.rgb = pattern.ggg;
      diffuseColor *= pattern;`);
  };
  material.customProgramCacheKey = () => cacheKey + '-mabou-pattern';
}
