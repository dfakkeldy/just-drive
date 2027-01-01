// The sky in the paint and glass of the mail car, the cab and the electric car (web/src/vehicle-reflections.ts).
// Usage: node tools/run-node-check.mjs tools/vehicle-reflections-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { artTags } from '../web/src/art-tags.ts';
import { buildCab } from '../web/src/cab/model.ts';
import { buildEV } from '../web/src/ev/model.ts';
import { buildMailCar } from '../web/src/car-switch.ts';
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
// The mail car with the materials of its real model files, and the code car through the game's own builder.
const mail = file => {
  const bytes = readFileSync(join(process.env.MMM_ROOT ?? process.cwd(), 'web/public/models', file)), root = new THREE.Group();
  for (const { name, pbrMetallicRoughness: p } of JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12))).materials) {
    const m = new THREE.MeshStandardMaterial({ roughness: p.roughnessFactor ?? 1, map: p.baseColorTexture ? new THREE.Texture() : null });
    m.name = name; root.add(new THREE.Mesh(new THREE.BufferGeometry(), m));
  }
  return { root };
};
for (const file of ['mail-car.glb', 'mail-car-low.glb']) {
  const all = materials(mail(file).root), names = shiny(reflectMailCar(mail(file)).root).map(m => m.name);
  for (const name of ['Body paint', 'Front glass', 'Rear tint']) assert.ok(names.includes(name), `${file}: ${name} reflects`);
  assert.deepEqual(all.map(m => m.name).filter(n => !names.includes(n)).sort(), ['Head lamp', 'Mud overlay', 'Sign atlas'], `${file}: the parts with a picture do not`);
  assert.ok(all.filter(m => /^Matte/.test(m.name)).every(m => m.roughness >= .9), `${file}: its matte parts are rough enough to mirror nothing`);
}
assert.ok(shiny(buildMailCar().root).some(m => m.name === 'Body paint'), "the game's own builder gives the mail car its sky");
assert.match(shader.fragmentShader, /radiance \+= skyMirror\(.*\* \(1\.0 - smoothstep\(0\.6, 0\.9, material\.roughness\)\);/, 'a matte part mirrors nothing');

// The electric car's nose in the driver's view has a paint of its own. It must not lose the sky when the view changes.
assert.match(readFileSync(join(process.env.MMM_ROOT ?? process.cwd(), 'web/src/ev/cockpit.ts'), 'utf8'), /reflectSky\(paint\);/, "the nose in the driver's view reflects");

// ---- an art style keeps its own light
artTags.on = true;
for (const root of [buildMailCar().root, buildCab(false).root, buildEV(false).root]) assert.equal(shiny(root).length, 0, 'no sky in an art style');
artTags.on = false;
console.log('vehicle reflections: PASS');
