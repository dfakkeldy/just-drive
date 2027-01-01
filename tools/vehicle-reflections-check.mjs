// The sky in the paint and glass of the mail car, the cab and the electric car (web/src/vehicle-reflections.ts).
// Usage: node tools/run-node-check.mjs tools/vehicle-reflections-check.mjs
import assert from 'node:assert/strict';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { artTags } from '../web/src/art-tags.ts';
import { buildCab } from '../web/src/cab/model.ts';
import { buildEV } from '../web/src/ev/model.ts';
import { reflectMailCar, reflectSky } from '../web/src/vehicle-reflections.ts';

// The cab draws its screen on a canvas. Nothing is drawn here.
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {}, width: 1 }), set: () => true });
globalThis.document = { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) };

const materials = root => { const all = new Set(); root.traverse(o => { if (o.isMesh) for (const m of [o.material].flat()) all.add(m); }); return [...all]; };
const shiny = root => materials(root).filter(m => m.customProgramCacheKey() === 'sky-mirror');

// ---- three.js still has the two places where the sky goes in, and the sky reads the scene's own sky light
const paint = new THREE.MeshStandardMaterial(), before = THREE.ShaderLib.physical.fragmentShader, shader = { uniforms: {}, fragmentShader: before };
reflectSky(paint);
paint.onBeforeCompile(shader);
const at = text => { const i = shader.fragmentShader.indexOf(text); assert.ok(i >= 0, `the shader has ${text}`); return i; };
assert.ok(at('vec3 skyMirror(') < at('void main()') && at('#include <lights_fragment_maps>') < at('radiance += skyMirror(')
  && at('radiance += skyMirror(') < at('#include <lights_fragment_end>'), 'the sky is added after the other light and before the light is used');
assert.match(shader.fragmentShader, /hemisphereLights\[0\]\.skyColor/, 'no fixed brightness: a car must not shine at night');
assert.match(THREE.ShaderChunk.lights_fragment_begin, /vec3 radiance = vec3\( 0\.0 \)/, 'three.js still collects mirrored light in `radiance`');
assert.match(THREE.ShaderChunk.lights_fragment_end, /RE_IndirectSpecular\( radiance,/, 'and still uses it with no environment picture');
assert.deepEqual([paint.envMap, Object.keys(shader.uniforms).length], [null, 0], 'no picture and no uniform: nothing to load or to keep in step');
assert.throws(() => paint.onBeforeCompile({ uniforms: {}, fragmentShader: 'void main() {}' }), /three\.js has no/, 'a new three.js is heard, not ignored');

// ---- which parts reflect
for (const low of [false, true]) for (const [name, build] of [['cab', buildCab], ['electric car', buildEV]]) {
  const found = shiny(build(low).root);
  assert.equal(found.length, 3, `${name}: paint, the dark body parts and glass`);
  assert.ok(found.every(m => m.emissive.getHex() === 0 && !m.map && !m.vertexColors), `${name}: no lamp, screen or cabin part`);
}
const mail = () => {
  const root = new THREE.Group();
  for (const name of ['Body paint', 'Front glass', 'Matte metal', 'Brake red', 'Sign atlas', 'Mud overlay']) {
    const m = new THREE.MeshStandardMaterial(/Sign|Mud/.test(name) ? { map: new THREE.Texture() } : {}); m.name = name; root.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  }
  return { root };
};
assert.deepEqual(shiny(reflectMailCar(mail()).root).map(m => m.name), ['Body paint', 'Front glass', 'Matte metal', 'Brake red'], 'mail car: not its signs or its mud');
assert.match(shader.fragmentShader, /radiance \+= skyMirror\(.*\* \(1\.0 - smoothstep\(0\.6, 0\.9, material\.roughness\)\);/, 'a matte part mirrors nothing');

// ---- an art style keeps its own light
artTags.on = true;
for (const root of [reflectMailCar(mail()).root, buildCab(false).root, buildEV(false).root]) assert.equal(shiny(root).length, 0, 'no sky in an art style');
artTags.on = false;
console.log('vehicle reflections: PASS');
