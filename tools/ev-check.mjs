// The electric sports car beside the ordinary car and the racing car: the same drives for all three (drive-bench.mjs), its
// pedal rules, its place in the garage, its body and its voice. It prints the comparison.
// Usage: node tools/run-node-check.mjs tools/ev-check.mjs [--real] [--json]
//   --real drives two real roads of the Mabou map in place of the rest; it skips without the land.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as THREE from '../web/node_modules/three/build/three.module.js';
import { bench, car, drive, evenLine, pedal, plain, shoreRoad, until, KMH, DT } from './drive-bench.mjs';
import { CAR_SPEC, launchShare, regenBrake, REGEN_PEDAL } from '../web/src/vehicle-spec.ts';
import { GT_SPEC } from '../web/src/gameplay/gt.ts';
import { EV_SPEC } from '../web/src/ev/spec.ts';
import { TRUCK_SPEC } from '../web/src/truck.ts';
import { SXS_SPEC } from '../web/src/sxs.ts';
import { BIKE_SPEC } from '../web/src/bike.ts';
import { EV_ENGINE, buildEV } from '../web/src/ev/model.ts';
import { powerShare } from '../web/src/ev/cockpit.ts';
import { GT_ENGINE, TOURING_ENGINE, engineState } from '../web/src/engine-sound-rules.ts';
import { GARAGE, PICKER_CARS, isDroneVehicle, pickerCar, readVehicle } from '../web/src/garage.ts';
import { RIDE_KINDS } from '../web/src/ride-kinds.ts';
import { AREAS } from '../web/src/area.ts';
import { setTerrainRoadGrip } from '../web/src/road-conditions.ts';
import { canCarryBullOnRoof, cattleRoof } from '../web/src/cattle-rules.ts';

const RIDES = { 'ordinary car': CAR_SPEC, 'racing car': GT_SPEC, 'electric': EV_SPEC }, JSON_OUT = process.argv.includes('--json');
const num = (v, d = 1) => v === null || v === undefined ? '-' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : v.toFixed(d);
const table = (title, rows) => { if (!JSON_OUT) console.log(title + '\n' + rows.map(r => '  ' + r[0].padEnd(44) + r.slice(1).map(c => String(c).padStart(14)).join('')).join('\n')); };
const NAMES = Object.keys(RIDES), each = run => Object.fromEntries(NAMES.map(n => [n, run(RIDES[n])]));
const show = (d, list) => list.map(([label, key, digits]) => [label, ...NAMES.map(n => num(d[n][key], digits))]);
const LEVEL = [['0 to 50 km/h, s', 'to50', 2], ['0 to 100 km/h, s', 'to100', 2], ['80 to 120 km/h, s', 'pass', 2], ['160 to 200 km/h, s', 'fast', 2], ['top speed, km/h', 'top', 0], ['a 0.1 s tap from rest, km/h', 'tap', 1],
  ['pedal up at 80, km/h lost in 3 s', 'lift'], ['pedal up at 50, m to rest', 'rest', 0], ['brake from 100, m', 'brake'], ['full wheel at 90, degrees turned in 1 s', 'turn'], ['  and km/h left', 'kept'], ['power in a bend, widest slide in degrees', 'slide'], ['full circle at walking pace, m', 'circle']];
const DRIVE = [['time, s', 'seconds'], ['on the brake, s', 'braking'], ['brake presses', 'presses', 0], ['widest from the line, m', 'off', 2], ['hardest corner, g', 'side', 2]];
const head = title => [title, ...NAMES];

if (process.argv.includes('--real')) await real(); else level();

function level() {
  const paved = each(s => bench(s)), loose = each(s => bench(s, 'gravel')), line = shoreRoad();
  const calm = each(s => drive(s, line)), fast = each(s => drive(s, line, { corner: 9, limit: 130, slow: 7 }));
  table('', [head('LEVEL PAVEMENT'), ...show(paved, LEVEL), head('LEVEL GRAVEL'), ...show(loose, LEVEL), head('WINDING ROAD, 2.2 km, a normal drive'), ...show(calm, DRIVE), head('THE SAME ROAD, driven hard'), ...show(fast, DRIVE)]);
  const { 'ordinary car': c, 'racing car': g, electric: e } = paved;
  if (JSON_OUT) { console.log(JSON.stringify({ paved, loose, calm: each(s => calm[NAMES.find(n => RIDES[n] === s)].trace), times: { calm: NAMES.map(n => calm[n].seconds), fast: NAMES.map(n => fast[n].seconds) } })); return; }

  // Launch and passing: at once, and ahead of the racing car up to about 150 km/h. Above that the racing car wins.
  for (const [p, name] of [[paved, 'pavement'], [loose, 'gravel']]) {
    const [cc, gg, ee] = NAMES.map(n => p[n]);
    assert.ok(ee.to50 < gg.to50 * .88 && ee.to100 < gg.to100 * .86 && ee.to100 < cc.to100 * .5, 'launch on ' + name);
    assert.ok(ee.pass < gg.pass * .88 && ee.pass < cc.pass * .3, 'passing on ' + name);
    assert.ok(ee.fast > gg.fast * 1.2 && ee.top < gg.top - 30 && ee.top > cc.top + 40, 'the racing car keeps the top end on ' + name);
    // Regenerative braking: far more than a lift in the others, and less than the brake.
    assert.ok(ee.lift > 30 && ee.lift > gg.lift * 2.5 && ee.lift > cc.lift * 2.5, 'a clear slowing on ' + name);
    assert.ok(ee.rest > 15 && ee.rest < 45, 'the pedal alone stops it from 50 km/h: ' + ee.rest);
    assert.ok(ee.brake < cc.brake && ee.brake > 20, 'the brake is still a brake');
    // Grip: it holds its line under power where the racing car slides.
    assert.ok(!ee.slid && ee.slide < 2 && gg.slid && gg.slide > 15, 'no power slide on ' + name);
  }
  assert.ok(e.tap < 2.6 && e.tap < g.tap * .75, 'a tap of the pedal is a small step: ' + e.tap);
  assert.ok(e.circle < c.circle && e.circle < g.circle, 'it turns in less room than both');
  for (const p of [paved, loose]) assert.ok(p.electric.turn > p['racing car'].turn * .88 && p.electric.turn < p['ordinary car'].turn, 'it turns in nearly as hard as the racing car');
  assert.ok(e.kept > c.kept + 8, 'a hard bend does not scrub its speed away');
  for (const n of NAMES) for (const d of [calm[n], fast[n]]) { assert.ok(d.finished && d.off < 1.5, `${n} keeps to its lane: ${d.off.toFixed(2)} m`); assert.ok(!d.slid); }
  assert.ok(calm.electric.braking < 1 && calm['racing car'].braking > 8 && calm['ordinary car'].braking > 8, 'a normal drive needs almost no brake');
  assert.ok(calm.electric.seconds < calm['ordinary car'].seconds && fast.electric.seconds < fast['ordinary car'].seconds - 4, 'and it is quicker than the ordinary car');
  assert.ok(Math.abs(fast.electric.seconds - fast['racing car'].seconds) < 4, 'level with the racing car on a winding road, in its own way');
  // The same again: no number moves.
  assert.deepEqual(bench(EV_SPEC), e);

  // ---- The pedal ----
  const d = EV_SPEC.electric;
  for (const s of [CAR_SPEC, GT_SPEC, TRUCK_SPEC, SXS_SPEC, BIKE_SPEC]) { assert.equal(s.electric, undefined); assert.equal(regenBrake(s.electric, 20, 0), 0); assert.equal(launchShare(s.electric, 0), 1); }
  assert.equal(regenBrake(d, 20, 1), 0); assert.equal(regenBrake(d, 20, REGEN_PEDAL), 0); assert.equal(regenBrake(d, 20, -.5), 0, 'the brake pedal is the brake alone');
  let last = regenBrake(d, 15, 0); assert.equal(last, d.regen);
  for (let t = .01; t < REGEN_PEDAL; t += .01) { const now = regenBrake(d, 15, t); assert.ok(now < last && now > 0, 'a trigger blends it'); last = now; }
  assert.ok(regenBrake(d, 55, 0) < d.regen * .65, 'it fades at high speed'); assert.equal(regenBrake(d, -4, 0), regenBrake(d, 4, 0));
  // It can stop the car, in both directions, and never push it back.
  for (const from of [12, 3, .3, .04, -5, -.2]) {
    const v = car(EV_SPEC, plain(), from); let worst = 0;
    until(v, pedal(0), () => { worst = Math.min(worst, v.speed * Math.sign(from)); return false; }, 12);
    assert.ok(v.speed === 0 && worst > -1e-9, `from ${from} m/s: ${v.speed}`);
  }
  // On a hill it stays where it stopped. The ordinary car rolls away. A light touch moves it again.
  for (const grade of [.08, .2, -.08, -.2]) {
    const v = car(EV_SPEC, plain('pavement', grade)), stock = car(CAR_SPEC, plain('pavement', grade));
    until(v, pedal(0), () => false, 5); until(stock, pedal(0), () => false, 5);
    assert.ok(Math.abs(v.z) < .05 && v.speed === 0, `held on ${grade}: ${v.z}`); if (Math.abs(grade) > .1) assert.ok(Math.abs(stock.z) > 1, 'the ordinary car rolls');
    until(v, pedal(.6), () => false, 1); assert.ok(v.speed > 1, 'and away again'); until(v, pedal(-1), () => v.speed < -1, 6); assert.ok(v.speed < -.9, 'and back');
  }
  // A light pedal on a hill, as from a controller: it stands or it climbs. It never rolls back, with its nose up the hill or down it.
  for (const grade of [.08, .2, -.08, -.2]) for (const t of [.03, .05, .14, .2, .3, .4, .6]) {
    const v = car(EV_SPEC, plain('pavement', grade)), to = grade > 0 ? t : -t; let back = 0;
    until(v, pedal(to), () => { back = Math.min(back, v.speed * Math.sign(to)); return false; }, 5); assert.ok(back > -.01, `pedal ${to} on ${grade}: back at ${back.toFixed(2)} m/s`);
  }
  // At walking pace a lift is gentle: under half of what it is at speed.
  const walk = car(EV_SPEC, plain(), 1); until(walk, pedal(0), () => false, .25); assert.ok(1 - walk.speed > .2 && 1 - walk.speed < .5, 'a gentle stop from a walk: ' + walk.speed);
  // Parking: creep forward two metres and back with short taps. It never gets fast.
  const park = car(EV_SPEC); let fastest = 0;
  for (let i = 0; i < 6; i++) { until(park, pedal(1), () => false, .12); until(park, pedal(0), () => { fastest = Math.max(fastest, park.speed); return park.speed === 0; }, 3); }
  assert.ok(fastest * KMH < 4 && -park.z > .6 && -park.z < 4, `six taps: ${(-park.z).toFixed(2)} m, at most ${(fastest * KMH).toFixed(1)} km/h`);
  // On ice a lift is no more than the tyres hold. In a slide it still slows the car. In the air it does nothing.
  const lost = (grip, spec = EV_SPEC) => { const world = plain(); setTerrainRoadGrip(world.terrain, () => grip); const v = car(spec, world, 15); until(v, pedal(0), () => false, 1); return 15 - v.speed; };
  const coasting = { ...EV_SPEC, electric: { ...d, regen: 0, crawl: 0 } };
  assert.ok(lost(.15) - lost(.15, coasting) < 1.1 && lost(.15) - lost(.15, coasting) > .3 && lost(1) - lost(1, coasting) > 2.7, `ice ${lost(.15).toFixed(2)}, dry ${lost(1).toFixed(2)}`);
  const slide = spec => { const v = car(spec, plain('gravel'), 22); until(v, pedal(0, 1, true), () => false, .4); assert.ok(v.drift.active); const from = v.speed; until(v, pedal(0, 1), () => false, .25); assert.ok(v.drift.active, 'still in the slide'); return from - v.speed; };
  assert.ok(slide(EV_SPEC) > slide(coasting) + .4, `in a slide: ${slide(EV_SPEC).toFixed(2)} against ${slide(coasting).toFixed(2)}`);
  const air = car(EV_SPEC, plain(), 20); air.y = 30; air.airborne = true; const before = Math.hypot(air.vx, air.vz); air.update(DT, pedal(0)); assert.ok(before - Math.hypot(air.vx, air.vz) < .01, 'no regen in the air');
  // The handbrake still swings it, at speed, and it comes back with opposite lock.
  const swing = car(EV_SPEC, plain('gravel'), 20); until(swing, pedal(0, 1, true), () => false, .4); assert.ok(swing.drift.active, 'the handbrake swings the tail');
  until(swing, pedal(0), () => !swing.drift.active, 3); assert.ok(!swing.drift.active, 'and it gathers itself up');
  garage(); body(); voice();
  console.log('PASS electric sports car: launch, passing, regen, hills, parking, grip, a winding road, the garage, the body and the voice');
}

function garage() {
  const q = text => new URLSearchParams(text), saved = ride => () => ({ getItem: () => ride });
  const areas = AREAS.map(a => a.id).filter(id => id !== 'fixture'); assert.ok(areas.length > 5);
  for (const id of areas) {
    for (const [text, ride] of [['vehicle=ev', null], ['vehicle=ev', 'gt'], ['vehicle=ev', 'drone'], ['', 'ev']]) {
      const params = q(`area=${id}&${text}`);
      assert.equal(pickerCar(params, true, saved(ride)), 'ev', `${id} ${text} saved ${ride}`); assert.equal(readVehicle(params, true, saved(ride)).id, 'car', 'it drives in the place of the car'); assert.equal(isDroneVehicle(params, true, saved(ride)), false);
      assert.equal(pickerCar(params, false, saved(ride)), null, 'mail play keeps the mail car');
    }
    for (const other of ['car', 'gt', 'cab', 'sxs', 'bike', 'truck', 'drone']) assert.notEqual(pickerCar(q(`area=${id}&vehicle=${other}`), true, saved('ev')), 'ev', other + ' wins over the saved ride');
  }
  assert.equal(pickerCar(q('era=1884&vehicle=ev'), true, saved('ev')), null); assert.equal(readVehicle(q('era=1884'), true, saved('ev')).id, 'horse', '1884 keeps its horse');
  assert.ok(!RIDE_KINDS.includes('ev') && !GARAGE.some(g => g.id === 'ev'), 'replays, rooms and the computer drivers keep their list');
  assert.equal(PICKER_CARS.filter(c => c === 'ev').length, 1);
  assert.ok(canCarryBullOnRoof('ev') && Math.abs(cattleRoof('ev').y - EV_SPEC.height) < .02, 'the bull stands on its roof');
}
function body() {
  const count = low => {
    const rig = buildEV(low), box = new THREE.Box3(), at = new THREE.Vector3(), materials = new Set(); let triangles = 0, draws = 0, sails = 0;
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(m => {
      if (!m.isMesh) return;
      draws++; materials.add(m.material); triangles += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
      const p = m.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { at.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); assert.ok(Number.isFinite(at.x + at.y + at.z)); box.expandByPoint(at); if (Math.abs(at.x) < .5) sails = Math.max(sails, at.y); }
    });
    assert.ok(box.min.y > -.01 && Math.abs(sails - EV_SPEC.height) < .03, 'the roof is as high as the spec: ' + sails);
    assert.ok(box.max.x < EV_SPEC.halfWidth + .02 && -box.min.x < EV_SPEC.halfWidth + .02 && box.max.z < EV_SPEC.halfLength + .1 && -box.min.z < EV_SPEC.halfLength + .03, JSON.stringify(box));
    // The skin faces out. A skin turned inside out shades itself in bands.
    const skin = rig.body.children.find(m => m.isMesh).geometry, pos = skin.getAttribute('position'), idx = skin.index, tri = [0, 1, 2].map(() => new THREE.Vector3()); let out = 0, all = 0;
    for (let i = 0; i < idx.count; i += 3) { tri.forEach((v, k) => v.fromBufferAttribute(pos, idx.getX(i + k))); const n = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])), c = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3); all++; if (n.x * c.x + n.y * (c.y - .45) > 0) out++; }
    assert.ok(out > all * .97, `${out} of ${all} faces look out`);
    assert.equal(rig.driverEye.position.x, 0, 'the driver sits in the middle'); assert.equal(rig.brakeLights.length, 1);
    let lamps = 0; rig.root.traverse(m => { if (m.material?.name === 'Head lamp') lamps++; }); assert.equal(lamps, 1, 'night.ts finds the head lamps by this name');
    return { triangles, draws, materials: materials.size };
  };
  const full = count(false), low = count(true);
  console.log(`body: ${full.triangles} triangles and ${full.draws} draws, ${low.triangles} on a phone, ${full.materials} materials`);
  assert.ok(full.triangles < 9000 && low.triangles < 6000 && full.draws <= 14 && low.draws <= 14 && full.materials <= 8);
}
function voice() {
  const at = (profile, speed, throttle) => engineState(profile, { speed, throttle, airborne: false, grade: 0, towing: false }, 1);
  assert.equal(at(EV_ENGINE, 0, 0).frequency, 0, 'silent at rest'); assert.equal(at(EV_ENGINE, 0, 1).frequency, 0, 'no flare when it pulls away');
  let last = -1; for (let v = 0; v < 61; v += 2) { const e = at(EV_ENGINE, v, 1); assert.ok(e.frequency > last && e.gear === 1, 'one gear, one rising note'); last = e.frequency; }
  assert.ok(last > 700 && last < 1100, last); assert.ok(at(EV_ENGINE, 20, 0).gain > at(EV_ENGINE, 20, .1).gain * .5 && at(EV_ENGINE, 20, 0).load === .55, 'it sings under regen');
  assert.equal(at(GT_ENGINE, 20, 0).load, .06); assert.equal(at(TOURING_ENGINE, 20, 0).load, .06); assert.ok(at(GT_ENGINE, 0, 1).rpm > GT_ENGINE.idle * 2, 'the others still have a clutch');
  // The long display: power to one side, charge to the other.
  const show = (speed, throttle) => powerShare({ speed, airborne: false }, throttle);
  assert.ok(show(0, 0) === 0); assert.ok(show(20, 1) > .5 && show(20, 0) < -.9 && show(20, .05) < -.5 && show(20, .2) > 0 && show(50, 0) > show(20, 0) && show(20, -1) === -1 && show(-3, -1) > 0);
}
async function real() {
  const { landDir, openLand, readMap } = await import('./cab-world.mjs');
  const dir = process.env.EV_LAND ?? landDir('mabou');
  if (!dir || !existsSync(dir + '/manifest.json')) { console.log('SKIP the real roads: data/baked/terrain is not here'); return; }
  const world = openLand(readMap('mabou', dir)), out = [];
  for (const [name, kind, from, to] of [['Mabou Harbour Road', 2, 60, 2040], ['Mabou Mines Road', 3, 200, 3200]]) {
    const road = world.roads.roads.filter(r => r.name === name && r.kind === kind).sort((a, b) => b.pts.length - a.pts.length)[0], line = evenLine(road.pts, from, to);
    for (let i = 0; i < line.length; i += 120) await world.load(line[i][0], line[i][1]);
    let climb = 0, high = -1e9, low = 1e9; for (let i = 20; i < line.length; i += 20) { const a = world.terrain.heightAt(...line[i - 20]), b = world.terrain.heightAt(...line[i]); climb += Math.max(0, b - a); high = Math.max(high, b); low = Math.min(low, b); }
    const calm = each(s => drive(s, line, { world })), fast = each(s => drive(s, line, { world, corner: 8, limit: 120, slow: 6 }));
    table('', [head(`${name.toUpperCase()}, ${(line.length / 1000).toFixed(1)} km of ${kind === 2 ? 'pavement' : 'gravel'}, ${climb.toFixed(0)} m of climbing`), ...show(calm, DRIVE), head('  driven hard'), ...show(fast, DRIVE)]);
    out.push({ name, traces: NAMES.map(n => calm[n].trace) });
    // The bench driver looks at the bends, not at the surface. Driven hard on gravel it asks for more than the road holds.
    for (const n of NAMES) assert.ok(calm[n].finished && fast[n].finished && (kind !== 2 || Math.max(calm[n].off, fast[n].off) < 2.5), `${n} on ${name}`);
    assert.ok(calm.electric.off < calm['ordinary car'].off + .5, 'it keeps to the road as the ordinary car does on ' + name);
    assert.ok(calm.electric.braking < calm['ordinary car'].braking * .5 && calm.electric.braking < calm['racing car'].braking * .5, 'less than half the braking on ' + name);
    assert.ok(fast.electric.seconds < fast['ordinary car'].seconds, 'quicker than the ordinary car on ' + name);
  }
  if (JSON_OUT) console.log(JSON.stringify(out)); else console.log('PASS electric sports car on two real roads');
}
