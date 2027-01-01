// The town's street lighting without the land: the plan file, the lamps it hangs, the light map, the night page that uses it, a
// fallen post, and the coverage rules. The drawn town is checked by tools/street-lights-browser.mjs.
// node tools/run-node-check.mjs tools/street-lights-check.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import * as lights from '../web/src/street-lights.ts';
import { lightPoles, lightPosts } from '../web/src/street-light-plan.ts';
import plan from '../web/src/inferred-street-lights.json';
import observed from '../web/src/observed-street-lamps.json';
import { inPortHawkesbury } from '../web/src/port-hawkesbury-mail.ts';
import { StreetLanterns } from '../web/src/street-lanterns.ts';
import { RoadsideDamage } from '../web/src/areas/roadside-damage.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { Night, NightShading } from '../web/src/night.ts';
import { nightPalette } from '../web/src/night-rules.ts';
import { applyApproachShader } from '../web/src/modern-bridges.ts';
import { TERRAIN_FRAG } from '../web/src/shaders.ts';
import * as rules from './street-lights-rules.mjs';

const root = process.env.MMM_ROOT ?? process.cwd(), read = f => readFileSync(resolve(root, f), 'utf8');
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not ${b}`);

function planFile() {
  assert.match(plan.note, /^A plan, not a survey/);
  assert.ok(plan.poles.length > 300 && plan.posts.length > 0 && plan.turned < plan.poles.length);
  assert.equal(new Set(plan.poles.map(r => r[0] + ':' + r[1])).size, plan.poles.length, 'one row for each pole');
  for (const [road, n, e, north, bearing] of plan.poles) assert.ok([road, n].every(Number.isFinite) && bearing >= 0 && bearing < 360.05 && inPortHawkesbury(e, north), `pole ${road}:${n}`);
  const seen = observed.areas.pointtupper;
  for (const [i, [e, n, bearing]] of plan.posts.entries()) {
    assert.ok(inPortHawkesbury(e, n) && bearing >= 0 && bearing < 360.05, `post ${i} is in the town`);
    assert.ok(seen.every(l => Math.hypot(l.east - e, l.north - n) > 15), `post ${i} is no double of a lamp that was seen`);
    assert.ok(plan.posts.every((p, j) => j === i || Math.hypot(p[0] - e, p[1] - n) > 20), `post ${i} is no double of another post`);
  }
}

function poles() {
  const list = [{ x: 100, y: 200, heading: 30, road: 7, n: 2, light: false, transformer: true }, { x: 150, y: 200, heading: 30, wireHeading: 12, road: 7, n: 3, light: true },
    { x: 180, y: 200, heading: 30, road: 7, n: 4, light: false }, { x: 9, y: 9, heading: 0, road: 8, n: 2, light: false }];
  const copy = structuredClone(list), lit = lightPoles(list, [[7, 2, 100, 200, 120], [7, 3, 150, 200, 121], [7, 4, 181, 200, 122], [9, 1, 0, 0, 0]]);
  assert.deepEqual(list, copy, 'the baked poles are not changed');
  assert.deepEqual(lit[0], { ...list[0], light: true, heading: 120, wireHeading: 30 }, 'the arm turns; the wires and the place stay');
  assert.equal(lit[1].wireHeading, 12, 'a measured crossarm stays');
  assert.equal(lit[2], list[2], 'a pole that a new bake moved gets no lamp'); assert.equal(lit[3], list[3]);
  const road = { id: 1, name: 'A', kind: 2, halfWidth: 3, pts: [[0, 0], [100, 0]], bridge: false }, house = { x: 50, y: 12, footprint: [[46, 8], [54, 8], [54, 16], [46, 16]] };
  const slope = { id: 2, halfWidth: 3, pts: [[200, 0], [260, 60]] };
  const rows = [[20, 6, 180], [50, 12, 180], [54.4, 12, 180], [70, 2, 180], [230 + 3.2, 30 - 3.2, 315], [230 + 2.4, 30 - 2.4, 315]];
  assert.deepEqual(lightPosts([road, slope], [house], rows), [[20, 6, 180], [233.2, 26.8, 315]].map(([east, north, bearing]) => ({ kind: 'straight', east, north, height: 8, road: bearing })),
    'no post in or against a house or in a road; the true distance counts beside a slanting street');
}

/** The light comes from where the lens is drawn, for every kind of lamp. */
function heads() {
  const village = [1000, 2000], kinds = [['straight', 8], ['twin', 10.2], ['curved', 9.9], ['timber', 9.54], ['capped', 3], ['lantern', 5.7], ['plain-lantern', 4.72]];
  for (const [kind, height] of kinds) for (const road of [0, 77, 210]) {
    const lamp = { kind, east: 1040, north: 1970, height, road }, [group] = StreetLanterns.clusters([lamp], village, { heightAt: () => 5 }, true, false);
    group.update(new THREE.Vector3(40, 10, 30));
    const lens = group.meshes[1].geometry.getAttribute('position'), sides = new Map();
    const turn = road * Math.PI / 180;
    for (let i = 0; i < lens.count; i++) {
      const u = (lens.getX(i) - 40) * Math.sin(turn) - (lens.getZ(i) - 30) * Math.cos(turn), side = kind === 'twin' ? Math.sign(u) : 0;
      const box = sides.get(side) ?? sides.set(side, new THREE.Box3()).get(side);
      box.expandByPoint(new THREE.Vector3().fromBufferAttribute(lens, i));
    }
    const given = lights.lampLights([lamp], village);
    assert.equal(given.length, sides.size, kind);
    for (const box of sides.values()) {
      const c = box.getCenter(new THREE.Vector3()), best = Math.min(...given.map(g => Math.hypot(g.x - c.x, g.z - c.z, 5 + g.rise - c.y)));
      assert.ok(best < .12, `${kind} at ${road}: the light is ${best.toFixed(2)} m from the lens`);
    }
    for (const g of given) assert.ok(g.foot.x === 40 && g.foot.z === 30 && g.power > 15 && g.power <= 190);
    group.dispose();
  }
  for (const kind of ['crossing', 'pennants', 'field', 'diamond']) assert.deepEqual(lights.lampLights([{ kind, east: 0, north: 0, height: 9, road: 0 }], village), [], `${kind} lights no street`);
  const [pole] = lights.poleLights([{ x: 10, z: 20, heading: 90, light: true, height: 10.5 }, { x: 0, z: 0, heading: 0, light: false, height: 9.5 }]);
  near(pole.x, 11.5, 1e-9, 'arm'); near(pole.z, 20, 1e-9, 'arm'); near(pole.rise, 8.82, 1e-9, 'a taller pole has a higher lamp');
}

const light = (x, z, rise = 7.82, power = 150) => ({ x, z, rise, power, foot: { x, z } });
function map() {
  const list = [light(0, 0), light(37, 12), light(300, -210, 4.5, 50)], m = new lights.LightMap(list);
  const exact = (x, z) => list.reduce((s, l) => s + lights.groundLight(Math.hypot(l.x - x, l.z - z), l.rise, l.power), 0);
  for (let j = 0; j < m.height; j += 3) for (let i = 0; i < m.width; i += 3) {
    const x = m.x + (i + .5) * m.texel, z = m.z + (j + .5) * m.texel, want = exact(x, z);
    near(m.at(x, z), want, .004 + want * .03, `map at ${x},${z}`);
  }
  for (let i = 0; i < m.width; i++) assert.ok(!m.data[i] && !m.data[(m.height - 1) * m.width + i], 'black rim');
  for (let j = 0; j < m.height; j++) assert.ok(!m.data[j * m.width] && !m.data[(j + 1) * m.width - 1], 'black rim');
  const before = m.data.slice();
  assert.equal(m.set([list[1]], false), true); assert.equal(m.set([list[1]], false), false, 'off once');
  near(m.at(37, 12), lights.groundLight(Math.hypot(37, 12), 7.82, 150), .02, 'only the other lamp is left');
  m.set([list[1]], true); assert.deepEqual(m.data, before, 'on again: the same picture');
  for (const [d, h, p] of [[0, 7.82, 150], [21, 7.82, 150], [50, 4.5, 50], [70, 8, 150]]) near(rules.lampLight(d, h, p), lights.groundLight(d, h, p), 1e-12, 'the audit and the game use one law');
  assert.ok(rules.lampLight(20, 7.82, 150) > rules.LIT && rules.lampLight(23, 7.82, 150) < rules.LIT, 'a street lamp lights about 21 m around it');
}

/** A whole night page with a lit town: the map, the glow, the two moving lights, a fallen post and the day preview. */
function nightPage() {
  const palette = nightPalette(-20, true), list = Array.from({ length: 30 }, (_, i) => light(i * 45, i % 2 ? 9 : -9));
  for (const low of [false, true]) {
    const shading = new NightShading(palette, low).expectTown(), scene = new THREE.Scene(), sky = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    const car = { root: new THREE.Group(), body: new THREE.Group(), brakeLights: [] };
    const night = new Night(shading, { scene, sky, sunDir: new THREE.Vector3(0, -1, 0), car, fog: { value: new THREE.Color() }, heightAt: () => 4, level: () => 8,
      streets: list, yards: [{ x: 200, z: 30, heading: 0, light: false, transformer: true }], village: { x: 0, z: 0 }, when: new Date('2026-10-13T00:30:00Z'), lat: 45.6, lon: -61.3 });
    const camera = new THREE.PerspectiveCamera(), renderer = { getDrawingBufferSize: v => v.set(800, 600), getPixelRatio: () => 1 };
    const step = (x, z = 0) => { camera.position.set(x, 6, z); night.update(renderer, camera); };
    for (let i = 0; i < 9; i++) step(0);
    const u = shading.uniforms, glows = () => scene.getObjectByName('night lamp glow').geometry.drawRange.count;
    assert.equal(u.nightPool.value.filter(p => p.w > 0).length, 1, 'only the yard lamp takes a pool: the town is in the map');
    assert.equal(glows(), 31); assert.ok(u.nightTownMap.value.image.data.some(v => v > 100));
    const bulbs = scene.children.filter(o => o.isPointLight); assert.equal(bulbs.length, low ? 0 : 2);
    if (!low) {
      // Drive the whole street and watch fixed walls beside it: no half metre changes the light on any of them by a jump.
      const walls = [], at = new THREE.Vector3(); for (let x = 60; x < 1100; x += 7) walls.push([x, 20], [x, -20]);
      const lit = ([x, z]) => bulbs.reduce((s, b) => s + b.intensity / Math.max(4, b.position.distanceToSquared(at.set(x, 5, z))), 0);
      let last = null, most = 0, worst = 0;
      for (let x = 60; x < 1100; x += .5) {
        step(x); const now = walls.map(lit);
        if (last) now.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - last[i])); most = Math.max(most, v); });
        last = now;
      }
      assert.ok(worst < most * .1, `no jump between lamps: ${worst.toFixed(3)} of ${most.toFixed(3)}`);
    }
    // A fallen post goes dark and comes back after the reset. Another post does not notice.
    step(90);
    const version = u.nightTownMap.value.version, before = u.nightTownMap.value.image.data.slice();
    night.setPost(90, -9, true); step(90);
    assert.equal(glows(), 30); assert.ok(u.nightTownMap.value.version > version, 'the picture is sent again');
    assert.notDeepEqual(u.nightTownMap.value.image.data, before);
    if (!low) assert.ok(bulbs.every(b => b.position.x !== 90 || b.intensity === 0), 'no light hangs in the air');
    night.setPost(90, -9, true); night.setPost(1e4, 0, true);
    night.setPost(90, -9, false); step(90);
    assert.equal(glows(), 31); assert.deepEqual(u.nightTownMap.value.image.data, before, 'the reset brings the light back');
    const lit = u.nightTownMap.value; night.setDayPreview(true); assert.notEqual(u.nightTownMap.value, lit); assert.ok(!u.nightTownMap.value.image.data[0]);
    night.setDayPreview(false); assert.equal(u.nightTownMap.value, lit);
    // A post that falls before its ground has loaded goes dark as well, and comes back once.
    {
      let ready = false;
      const late = new Night(new NightShading(palette, low).expectTown(), { scene: new THREE.Scene(), sky, sunDir: new THREE.Vector3(0, -1, 0), car, fog: { value: new THREE.Color() }, heightAt: () => ready ? 4 : null, level: () => 8,
        streets: list.slice(0, 3), yards: [], village: { x: 0, z: 0 }, when: new Date('2026-10-13T00:30:00Z'), lat: 45.6, lon: -61.3 });
      const turn = () => { for (let i = 0; i < 9; i++) late.update(renderer, camera); }, on = () => late.lampLights.filter(b => b.intensity > 0).map(b => b.position.x);
      camera.position.set(0, 6, -9); turn(); late.setPost(0, -9, true); ready = true; turn();
      assert.ok(!on().includes(0), 'the fallen lamp gives no light');
      late.setPost(0, -9, false); turn();
      assert.deepEqual(on().sort((a, b) => a - b), low ? [] : [0, 45], 'after the reset each lamp is there once');
    }
    // The land and the flat things on it read the same uniforms, also after the map is set.
    const ground = { fragmentShader: TERRAIN_FRAG, uniforms: {} }; shading.applyGround(ground);
    assert.equal(ground.fragmentShader.split('sum += nightTownLight(world)').length, 2); assert.equal(ground.uniforms.nightTownMap, u.nightTownMap);
    const walk = new THREE.MeshLambertMaterial(), deck = new THREE.MeshLambertMaterial(); applyApproachShader(deck);
    for (const material of [walk, deck]) {
      shading.applyFlat(material);
      const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
      material.onBeforeCompile(shader);
      const added = shader.fragmentShader.indexOf('reflectedLight.directDiffuse += diffuseColor.rgb * nightTownLight(vNightTown) * clamp(0.5 + 0.5 * dot(normal, viewMatrix[1].xyz), 0.0, 1.0);');
      // An art style makes the colour again from `reflectedLight` (art-style.ts), so the light must be in there, not only in the sum.
      assert.ok(added > shader.fragmentShader.indexOf('#include <lights_fragment_end>') && added < shader.fragmentShader.indexOf('outgoingLight'), 'the light joins the light sum');
      assert.ok(shader.vertexShader.includes('vNightTown =') && shader.uniforms.nightTownBox === u.nightTownBox);
      assert.ok(!shader.fragmentShader.includes('NUM_POINT_LIGHTS > 0'), 'the moving lights do not light it twice');
    }
    assert.notEqual(walk.customProgramCacheKey(), deck.customProgramCacheKey());
    assert.match(walk.customProgramCacheKey(), /^night-town:/);
  }
  // Every other area keeps its program and its pools.
  const plain = new NightShading(palette, false), ground = { fragmentShader: TERRAIN_FRAG, uniforms: {} }, walk = new THREE.MeshLambertMaterial(), hook = walk.onBeforeCompile;
  plain.applyGround(ground); plain.applyFlat(walk);
  assert.ok(!/nightTown/.test(ground.fragmentShader) && !('nightTownMap' in plain.uniforms)); assert.equal(walk.onBeforeCompile, hook);
}

/** A hit takes the light down with the post; the reset of the Smash drive brings it back. */
function smash() {
  const [group] = StreetLanterns.clusters([{ kind: 'straight', east: 10, north: 0, height: 8, road: 90 }], [0, 0], { heightAt: () => 6 }, true, false), heard = [];
  group.update(new THREE.Vector3(10, 6, 0));
  const damage = new RoadsideDamage({ heightAt: () => 6 }, null, { poleSites: [{ x: 60, z: 0, height: 9.5 }], sites: [], tip() {} }, null, [group], { smash() {} });
  damage.onPost = (...a) => heard.push(a);
  for (const x of [10, 60]) for (let i = 0; i < 3; i++) damage.step(1 / 60, { x, z: 2.3, y: 6, heading: 0, vx: 0, vz: -16, speed: 16, spec: CAR_SPEC });
  assert.deepEqual(heard, [[10, 0, true], [60, 0, true]], 'each fall is told once'); assert.equal(group.fallen.size, 1);
  damage.reset();
  assert.deepEqual(heard.slice(2), [[10, 0, false], [60, 0, false]]); assert.equal(group.fallen.size, 0);
  group.dispose();
}

/** The coverage rules on a small made-up town. */
function coverage() {
  const road = (id, name, pts, more = {}) => ({ id, name, kind: 2, half: 3, bridge: false, pts, ...more }), all = () => true;
  const roads = [road(1, 'Main', [[0, 0], [200, 0]]), road(2, 'Main', [[200, 0], [400, 0]]), road(3, 'Side', [[100, 2], [100, 150]]), road(4, 'Cross', [[300, -80], [300, 80]]),
    road(5, 'Over', [[50, -50], [50, 50]], { bridge: true }), road(6, 'Railroad', [[150, -50], [150, 50]], { kind: 3 }), road(7, null, [[20, 0], [20, 60]], { kind: 4 }), road(8, 'Bend', [[500, 0], [500, 50], [550, 50]])];
  const found = rules.junctions({ roads }, all);
  assert.deepEqual(found.map(j => [j.names.join(), j.arms]), [['Cross,Main', 4], ['Main,Side', 3]], 'a T that stops at the edge and a crossing; no road joint, bridge, railway, track or bend');
  assert.deepEqual(rules.junctions({ roads }, e => e < 200).map(j => j.names.join()), ['Main,Side']);
  const dark = rules.audit({ roads, heads: [] }, all);
  assert.ok(dark.litJunctions === 0 && dark.litMetres === 0 && dark.dark.length === 6);
  const one = rules.audit({ roads, heads: [[100, 7, 7.82, 150]] }, all);
  assert.equal(one.litJunctions, 1); near(one.streets.find(s => s.name === 'Main').lit, 40, 10, 'one lamp lights about 40 m of its street');
  const world = { roads, heads: [], poles: [[98, 7], [160, 7], [224, 7], [288, 7], [352, 7], [700, 700]].map((at, i) => ({ i, road: 1, n: i, at, light: false })) };
  const picked = rules.choosePoles(world, all);
  assert.deepEqual(picked.chosen.filter(c => c.why === 'junction').map(c => c.pole.i).sort(), [0, 3], 'junctions first, each from its own corner');
  assert.ok(!picked.chosen.some(c => c.pole.i === 5), 'no lamp far from a street'); near(picked.chosen[0].side.bearing % 360, 180, 1, 'the arm points to the street');
  const sites = rules.postSites(world, picked.left), posts = rules.choosePosts(world, all, picked.heads, sites, picked.known);
  assert.ok(posts.posts.length && posts.audit.dark.every(d => d.length <= rules.GAP), 'posts fill what no pole can reach');
  for (const [e, n] of posts.posts) for (const r of roads) if (rules.isStreet(r)) assert.ok(rules.project(r.pts, e, n).dist > r.half + 1.9, 'beside the street');
}

function wiring() {
  const main = read('web/src/main.ts');
  assert.match(main, /if \(AREA\.id === 'pointtupper' && ERA\.modern\) nightShading\?\.expectTown\(\);\n/, 'before the terrain is made, and only in the lit town');
  assert.ok(main.indexOf('expectTown()') < main.indexOf('const terrain = new Terrain('));
  assert.ok(main.includes('hawkesburyPart!.lightPoles(townStreets.addSupports(') && main.includes('roadside.onPost = (x, z, down) => night?.setPost(x, z, down);'));
}
planFile(); poles(); heads(); map(); nightPage(); smash(); coverage(); wiring();
console.log(`PASS street lights: ${plan.poles.length} planned poles (${plan.turned} only turned), ${plan.posts.length} posts; lens and light agree; map, falls, reset and coverage rules.`);
