// Bundle the permanent check with one in-memory rule edit. Never write web/src.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { mutationSources } from './mutation-source.mjs';

const suites = {
  'yard-props': {
    check: 'yard-props-rules-check.mjs',
    mutants: [
      ['protected place', " || input.place(px, pz) !== 'route') return false;", ') return false;'],
      ['driveway clearance', 'DRIVEWAY_CLEAR = 3.5', 'DRIVEWAY_CLEAR = 1'],
      ['bins on the shoulder', 'SHOULDER = 1.8', 'SHOULDER = .3'],
      ['mailbox clearance', 'boxDistance(m.x, m.z, x, z, yaw, half, halfWidth) < MAILBOX_CLEAR', 'boxDistance(m.x, m.z, x, z, yaw, half, halfWidth) < 1'],
      ['props overlap', 'Math.hypot(p.x - x, p.z - z) < r + reach(p.kind) + .4', 'Math.hypot(p.x - x, p.z - z) < .2'],
      ['garbage every day', '((day - 1) % 7 + 7) % 7 === GARBAGE_WEEKDAY', 'day > 0'],
      ['break threshold', 'speed >= BREAK_SPEED[kind]', 'speed > BREAK_SPEED[kind] * 2'],
      ['pieces never rest', 'if (p.age >= PIECE_LIFE) { p.y = floor; settle(p); }', ''],
      ['bale stops on a slope', 'if (speed < .15 && !steep || p.age >= BALE_LIFE) settle(p);', 'if (speed < .15 || p.age >= BALE_LIFE) settle(p);'],
      ['bale in woods', 's.canopy < .4 && ', ''],
      ['props in water', 'return !s.water && s.brook > BROOK_CLEAR', 'return s.brook > BROOK_CLEAR'],
      ['props at the shore', 's.height > s.seaLevel + SEA_CLEAR', 's.height > s.seaLevel - SEA_CLEAR'],
    ],
  },
  'yard-dog': {
    check: 'yard-dog-rules-check.mjs',
    mutants: [
      ['pause gate', 'if(dt<=0)return;', 'if(dt<0)return;'],
      ['trigger range', 'Math.hypot(carAlong,carAcross)<42', 'Math.hypot(carAlong,carAcross)<20'],
      ['follow limit', 'carAlong-this.direction*4,-18,18', 'carAlong-this.direction*4,-10,10'],
      ['bark event', 'this.bark=true;', 'this.bark=false;'],
    ],
  },
  'lot-props': {
    check: 'lot-props-rules-check.mjs',
    mutants: [
      ['vehicle share', 'vehicle: 1 / 3,', 'vehicle: 1 / 2,'],
      ['public road clearance', 's.halfWidth + (s.isPublic ? LOT_PROPS.public : LOT_PROPS.drive)', 's.halfWidth + (s.isPublic ? LOT_PROPS.drive : LOT_PROPS.drive)'],
      ['own lot', 'if (pointPolygon(x, z, f) <= mine) return false;', 'if (pointPolygon(x, z, f) <= mine - 3) return false;'],
      ['driveway mouth', '< LOT_PROPS.mouth) return false;', '< LOT_PROPS.mouth / 3) return false;'],
      ['clear of yard props', 'if (rectRect(p, o) < margin) { out.push(i); return; }', 'if (rectRect(p, o) < 0) { out.push(i); return; }'],
    ],
  },
  damage: {
    check: 'damage-check.mjs',
    mutants: [
      ['landing threshold', "cause === 'landing' ? 4.5 : 5", "cause === 'landing' ? 6 : 5"],
      ['impact alignment threshold', 'if (speed >= 10)', 'if (speed >= 20)'],
      ['rough ground speed threshold', "['dirt track', 'grass', 'brush'].includes(surface) && speed > 12", "['dirt track', 'grass', 'brush'].includes(surface) && speed > 8"],
      ['ditch depth threshold', 'ditchDepth > .65', 'ditchDepth > 1'],
    ],
  },
  jump: {
    check: 'jump-rules-check.mjs',
    mutants: [
      ['launch speed', 's.speed < 4', 's.speed < 1'],
      ['placement continuity', 's.placement === p.placement', 'true'],
      ['landing roll', 'Math.abs(s.roll) < 0.35', 'Math.abs(s.roll) < 1'],
      ['settling slide', 'Math.abs(s.sideways) >= 3', 'Math.abs(s.sideways) >= 30'],
    ],
  },
  'ground-motion': {
    file: 'ground-motion.ts',
    check: 'ground-motion-check.mjs',
    mutants: [
      ['flat road launches', 'const drop = height - next;', 'const drop = height - next; if (height === 0 && next === 0) return 0;'],
      ['no takeoff', '\n  return velocity;', '\n  return null;'],
      ['fixed launch speed', 'Math.min(launchGrade * speed, MAX_LAUNCH_SPEED)', 'Math.min(launchGrade * 25, MAX_LAUNCH_SPEED)'],
      ['no takeoff limit', 'Math.min(launchGrade * speed, MAX_LAUNCH_SPEED)', 'launchGrade * speed'],
      ['gentle lips use the smooth-ground margin', 'if (!lip || clearance <= 0 || height - ahead <= LIP_DROP) return null;', 'return null;'],
      ['two grooves count as a sustained lip', 'if (between === null || height - between <= LIP_DROP) return null;', ''],
      ['no drop threshold', 'peak - support > LANDING_DROP', 'peak - support > 0'],
      ['slow roll-off launches upward', 'if (ledge) return speed <= 3 ? 0 : velocity;', 'if (ledge) return velocity;'],
      ['no trailer built-ramp probe', 'if (this.samplesReady) {', 'if (false && this.samplesReady) {', 'towing.ts'],
      ['trailer leading probe skips sustained check', 'if (between !== null && nearY - between > LIP_DROP && ahead !== null && farY - ahead > LIP_DROP) {', 'if (true) {', 'towing.ts'],
      ['trailer leading probe ignores downhill slope', 'if (between !== null && nearY - between > LIP_DROP && ahead !== null && farY - ahead > LIP_DROP) {', 'if (between !== null && prev.height - between > LIP_DROP && ahead !== null && prev.height - ahead > LIP_DROP) {', 'towing.ts'],
      ['trailer leading probe uses step displacement velocity',
        'if (along <= 0 || across > Math.max(along * .5, .02) || Math.hypot(dispX, dispZ) > vSpeed * dt * 1.5 + .03) continue;\n          const grade = this.slopeX * tx + this.slopeZ * tz;\n          const probeDt = Math.max(dt, along / vSpeed);\n          const candidate = crestVelocity(this.launchGround, prev.x, prev.z, vx, vz, probeDt, this.ground(prev.x, prev.z, prev.height), prev.height, false, grade);\n          if (candidate === null) continue;\n          const nearDist = Math.max(.5, along + .25), farDist = Math.max(1.5, along + 1.25);\n          const nearY = prev.height + grade * nearDist, farY = prev.height + grade * farDist;\n          const between = this.ground(prev.x + tx * nearDist, prev.z + tz * nearDist, nearY);\n          const ahead = this.ground(prev.x + tx * farDist, prev.z + tz * farDist, farY);',
        'const wVx = dispX / dt, wVz = dispZ / dt, wSpeed = Math.hypot(wVx, wVz);\n          if (wSpeed <= .05) continue;\n          const wx = wVx / wSpeed, wz = wVz / wSpeed, grade = this.slopeX * wx + this.slopeZ * wz;\n          const candidate = crestVelocity(this.launchGround, prev.x, prev.z, wVx, wVz, dt, this.ground(prev.x, prev.z, prev.height), prev.height, false, grade);\n          if (candidate === null) continue;\n          const nearY = prev.height + grade * .5, farY = prev.height + grade * 1.5;\n          const between = this.ground(prev.x + wx * .5, prev.z + wz * .5, nearY);\n          const ahead = this.ground(prev.x + wx * 1.5, prev.z + wz * 1.5, farY);',
        'towing.ts'],
    ],
  },
  mine: {
    check: 'mine-check.mjs',
    mutants: [
      ['bend speed', 'this.speed > 4.2', 'this.speed > 9'],
      ['tip recovery', 'this.timer = 8;', 'this.timer = 4;'],
      ['fork direction', 'input.lean * this.layout[this.stage].direction < .25', 'input.lean * this.layout[this.stage].direction > .25'],
      ['signature branch', 'this.signed = true;', 'this.signed = false;'],
    ],
  },
  shift: {
    check: 'shift-check.mjs',
    mutants: [
      ['suspension threshold', 'avoidable.length >= 3', 'avoidable.length >= 4'],
      ['suspension day', '(suspended ? 2 : 1)', '(suspended ? 1 : 1)'],
      ['vehicle allowance', 'VEHICLE_ALLOWANCE = 135', 'VEHICLE_ALLOWANCE = 134'],
      ['double delivery', '2 * Math.max(a, b)', '2 * Math.min(a, b)'],
      ['property damage suspension', ".length >= PROPERTY_SUSPENSION) return 'suspension';", ".length >= PROPERTY_SUSPENSION + 1) return 'suspension';"],
    ],
  },
  cab: {
    check: 'cab-check.mjs',
    mutants: [
      ['short pieces are dropped again', 'if (!s || length(s.pts) >= SHORT) continue;', 'if (s) continue;', 'cab/route.ts'],
      ['crossroads without a shared end', 'return cutCrossings(joinShort(open), deck);', 'return joinShort(open);', 'cab/route.ts'],
      ['the railway is a road', '&& !railwayRoad(r) ', '', 'cab/route.ts'],
      ['one-way ramps', "|| !ONE_WAY.test(r.name ?? '')", '|| true', 'cab/route.ts'],
      ['no turn round at a dead end', 'if (out.every(l => graph.edges[l.to].kind === 4)) out.push(', 'if (false) out.push(', 'cab/route.ts'],
      ['the other side of the street', 'const sameSide = p.side >= 0;', 'const sameSide = p.side < 0;', 'cab/route.ts'],
      ['a field is a start', 'export const ON_ROAD = 4;', 'export const ON_ROAD = 60;', 'cab/route.ts'],
      ['the left lane', 'let p = planner.lane(s, body.halfWidth);', 'let p = planner.lane(s, body.halfWidth); p.x -= Math.cos(p.heading) * 5; p.z -= Math.sin(p.heading) * 5;', 'cab/line.ts'],
      ['a cut corner', 'const CORNER_CUT = 0;', 'const CORNER_CUT = 1.2;', 'cab/line.ts'],
      ['the same line after a scrape', 'if (wider > .1) passLine(line, this.along, this.along + 7, wider, 4);', 'if (wider > 99) return this.out;', 'cab/driver.ts'],
      ['a red light', 'if (Number.isFinite(around.signal)) { brakeTo(', 'if (around.signal < 0) { brakeTo(', 'cab/driver.ts'],
      ['no giving way', 'if (way && !around.signalled(way.x, way.z)) {', 'if (way && around.signalled(way.x, way.z)) {', 'cab/driver.ts'],
      ['traffic ahead', '      brakeTo(block.gap - keep, Math.max(0, block.speed));\n', '', 'cab/driver.ts'],
      ['no pass', 'if (this.held > PASS_AFTER && block)', 'if (this.held > 1e9 && block)', 'cab/driver.ts'],
      ['a jump counts as a drive', 'if (step > 4 + Math.abs(at.speed) * dt * 3)', 'if (step > 1e9)', 'cab/driver.ts'],
      ['a stop forgets the trip', "this.clear('manual');", "this.trip = null; this.clear('manual');", 'cab/driver.ts'],
      ['a turn round at speed', "const roll = speed > 1 ? brake + 5 : 0", 'const roll = 0', 'cab/route.ts'],
      ['a result before the change is complete', '    this.news.push(this.result);', '    for (const hear of [...this.listeners]) hear(this.result);', 'cab/driver.ts'],
      ['a stop that undoes itself', "if (this.state === 'stopping' && this.rest > REST_TIME) {", "if (this.state === 'stopping' && this.rest > 1e9) {", 'cab/driver.ts'],
      ['wheels turned before the line begins', 'const m = clamp(q, .5, last), a', 'const m = q, a', 'cab/driver.ts'],
      ['a skew corner', '(b - a * cos) / sin', '(b + a * cos) / sin', 'cab/line.ts'],
      ['half a swing on every corner', 'const short = start - lastRun(pts, start) < 26;', 'const short = true;', 'cab/line.ts'],
      ['a shift through the corner', 'Math.max(8, (line.end - from) * .7), corner));', 'Math.max(8, (line.end - from) * .7)));', 'cab/line.ts'],
      ['past the place to turn round', 'const deadEnd = net.links[here.id].some(l => l.round), late = deadEnd &&', 'const deadEnd = net.links[here.id].some(l => l.round), late = false && deadEnd &&', 'cab/route.ts'],
      ['fast over a crossroads', 'gap > v * v / 7 + 1.5) { brakeTo(gap - 3, 6.5);', 'gap > 6) {', 'cab/driver.ts'],
      ['a short look before a pass', 'return toward > 0 && d - road < Math.hypot(b.vx, b.vz) * (road / 4 + 2.5);', 'return toward > 0 && d < 30;', 'cab/driver.ts'],
      ['a curb out of reach', 'if (curb.distance > (want.reach ?? CURB_REACH)) continue;', '', 'cab/route.ts'],
      ['pulls out after a long wait', 'if (way.stop && this.waited < .6 || !clear) {', 'if (way.stop && this.waited < .6 || !clear && this.waited < 25) {', 'cab/driver.ts'],
      ['a held car backs up', "if (around.held) return this.wait(around.held === 'animal' ? dt : 0, at);", '', 'cab/driver.ts'],
      ['an arrival on the move', 'if (this.rest > REST_TIME) return this.arrive(at);', 'return this.arrive(at);', 'cab/driver.ts'],
      ['a refusal ends the trip', "if (typeof route === 'string') return { ok: false, reason: route, text: REFUSAL[route] };\n    if (this.trip) this.finish('replaced', at);", "if (this.trip) this.finish('replaced', at);\n    if (typeof route === 'string') return { ok: false, reason: route, text: REFUSAL[route] };", 'cab/driver.ts'],
    ],
  },
  fares: {
    check: 'fares-check.mjs',
    mutants: [
      ['a pickup by driving past', 'near === \'here\' && Math.abs(at.speed) < .15 ?', 'near === \'here\' ?', 'cab/fares/job.ts'],
      ['a stop across the street', 'right > this.world.driver.spec.halfWidth && right < side + 1.7 ?', 'Math.abs(right) < side + 9 ?', 'cab/fares/job.ts'],
      ['a stop too far along', 'STOP_ALONG = 6;', 'STOP_ALONG = 14;', 'cab/fares/job.ts'],
      ['paid at the door', 'if (phase === \'alighting\') pts.reverse();', 'if (phase === \'alighting\') { pts.reverse(); this.pay(); }', 'cab/fares/job.ts'],
      ['paid again at the end', 'if (this.phase === \'alighting\' && !this.aboard) this.pay();', 'if (this.phase !== \'call\') this.pay();', 'cab/fares/job.ts'],
      ['a jump pays', 'if (this.phase === \'riding\' && metres > RESET_REACH) {', 'if (this.phase === \'riding\' && metres > 1e9) {', 'cab/fares/job.ts'],
      ['a reset loses the passenger', 'RESET_REACH = 120;', 'RESET_REACH = 5;', 'cab/fares/job.ts'],
      ['moved with the door open', 'if (this.phase === \'boarding\') { this.phase = inside ? \'riding\' : \'pickup\';', 'if (this.phase === \'boarding\') { this.phase = \'riding\';', 'cab/fares/job.ts'],
      ['pause takes a call', 'if (this.auto && !this.paused && this.clock > RING_TIME)', 'if (this.auto && this.clock > RING_TIME)', 'cab/fares/job.ts'],
      ['pause asks for a trip', 'if (this.paused || this.clock - this.asked < 2) return;', 'if (this.clock - this.asked < 2) return;', 'cab/fares/job.ts'],
      ['a take over is not seen', 'if (this.auto && d.state === \'manual\') {', 'if (this.auto && d.state === \'idle\') {', 'cab/fares/job.ts'],
      ['a closed street holds the call for ever', 'this.stuck > PASS_ON', 'this.stuck > 1e9', 'cab/fares/job.ts'],
      ['a passenger is put out on a closed street', 'if (this.phase === \'pickup\') { this.stopTrip(); this.passOn(); } else this.further();', '{ this.stopTrip(); this.passOn(); }', 'cab/fares/job.ts'],
      ['a walk in the lane', '{ x: stand.x + s * ahead, z: stand.z - c * ahead }, door]', '{ x: at.x, z: at.z }, door]', 'cab/fares/job.ts'],
      ['the trip of the cab stays', '    if (mine) d.cancel(this.world.vehicle);', '', 'cab/fares/job.ts'],
      ['a tip for the cab', 'if (this.byHand > this.metres * .5) {', 'if (true) {', 'cab/fares/job.ts'],
      ['rough is smooth', 'this.rough += Math.max(0, Math.hypot(this.ax, this.az) - ROUGH) * .07 * dt;', '', 'cab/fares/job.ts'],
      ['the long way pays a tip', 'const direct = this.metres < c.metres * 1.2 + 60;', 'const direct = true;', 'cab/fares/job.ts'],
      ['a result of another trip', 'if (!this.trip || r.id !== this.trip) return;', '', 'cab/fares/job.ts'],
      ['a jump hidden by a frame without time', '    if (!(dt > 0)) return;\n    const was = this.last; this.last = { x: at.x, z: at.z };', '    const was = this.last; this.last = { x: at.x, z: at.z };\n    if (!(dt > 0)) return;', 'cab/fares/job.ts'],
      ['a stop across the lane', 'return Math.cos(at.heading - curb.heading) > .9 && right', 'return right', 'cab/fares/job.ts'],
      ['no other stop near by', 'for (const to of near.slice(0, 2)) {', 'for (const to of near.slice(0, 0)) {', 'cab/fares/job.ts'],
      ['pay for many small jumps', 'DRIVEN = .7;', 'DRIVEN = 0;', 'cab/fares/job.ts'],
      ['an old trip runs on', '    this.world.driver.cancel(this.world.vehicle);   // a trip of before the shift\n', '', 'cab/fares/job.ts'],
      ['nobody at the wheel', "return this.on && this.auto && this.world.driver.state === 'idle';", 'return false;', 'cab/fares/job.ts'],
      ['calls lost in a field', "if (no === 'off-road' || ", "if (no === 'blocked' && ", 'cab/fares/job.ts'],
      ['a way planned in every frame', 'this.clock - this.asked < 2) return;', 'this.clock - this.asked < .01) return;', 'cab/fares/job.ts'],
      ['a roll is a stop', 'Math.abs(at.speed) < .15 ? this.rest', 'Math.abs(at.speed) < 2 ? this.rest', 'cab/fares/job.ts'],
      ['a short stop is a stop', 'STILL_TIME = 1,', 'STILL_TIME = .05,', 'cab/fares/job.ts'],
      ['a stop by somebody else', "      else if (this.auto && d.state === 'stopped') this.paused = true;\n", '', 'cab/fares/job.ts'],
      ['a start by somebody else', "      else if (!this.auto && d.state === 'driving') { this.auto = true; this.paused = false; }\n", '', 'cab/fares/job.ts'],
      ['paused on the move', '{ this.auto = true; this.paused = false; }', '{ this.auto = true; }', 'cab/fares/job.ts'],
      ['a trip ended by somebody else', "else if (r.end === 'cancelled') this.auto = false;", '', 'cab/fares/job.ts'],
      ['a trip after the shift', "dispose(): void { this.stopTrip();", 'dispose(): void {', 'cab/fares/job.ts'],
      ['the same curb again', 'used(s) || d < 60 ? 0 :', 'd < 0 ? 0 :', 'cab/fares/calls.ts'],
      ['a shift starts out in the country', 'if (!this.reaches()) {', 'if (false) {', 'cab/fares/job.ts'],
    ],
  },
  ev: {
    check: 'ev-check.mjs',
    mutants: [
      ['a lifted pedal only coasts', 'return Math.min(low, drive.regenPower', 'return 0 * Math.min(low, drive.regenPower', 'vehicle-spec.ts'],
      ['the motors brake under power', '* (1 - throttle / REGEN_PEDAL)', '', 'vehicle-spec.ts'],
      ['the full pull at the first touch', 'Math.min(this.spec.engineAcceleration * launchShare(this.spec.electric, vf),', 'Math.min(this.spec.engineAcceleration,', 'vehicle.ts'],
      ['it rolls on a hill', '(this.spec.electric?.hold ?? 0)', '0', 'vehicle.ts'],
      ['it rolls back against a light pedal', 't * vf < 0 && Math.abs(vf) < .05', 't * vf < 0 && Math.abs(vf) < 0', 'vehicle.ts'],
      ['more than the tyres hold on ice', 'Math.min(regenBrake(this.spec.electric, vf, t), mu * G * .6)', 'regenBrake(this.spec.electric, vf, t)', 'vehicle.ts'],
      ['no motor braking in a slide', '(a - drag - regen) * dt', '(a - drag) * dt', 'vehicle.ts'],
      ['a hard stop at walking pace', 'crawl: 1.2,', 'crawl: 3,', 'ev/spec.ts'],
      ['less grip', 'cornering: 1.52', 'cornering: 1.2', 'ev/spec.ts'],
      ['the display forgets a light pedal', '- regenBrake(drive, v, throttle)', '- regenBrake(drive, v, throttle > .01 ? 1 : 0)', 'ev/cockpit.ts'],
      ['it creeps after a stop', '|| brushCrawl || regen > 0)', '|| brushCrawl)', 'vehicle.ts'],
      ['a clutch', ' && !p.direct)', ')', 'engine-sound-rules.ts'],
      ['silent when it slows', 'p.overrun ?? .06', '.06', 'engine-sound-rules.ts'],
      ['not in the picker', 'PICKER_CARS = [RACING_CAR, EV, CAB]', 'PICKER_CARS = [RACING_CAR, CAB]', 'garage.ts'],
      ['the bull slides off', " || rideKind === 'ev' || rideKind === 'truck'", " || rideKind === 'truck'", 'cattle-rules.ts'],
      ['the skin inside out', 'quad = s ? [', 'quad = !s ? [', 'ev/model.ts'],
    ],
  },
};
const name = process.argv[2], suite = suites[name];
assert.ok(suite, 'usage: node tools/rule-mutants.mjs <suite> [--base]');
assert.ok(process.argv.slice(3).every(arg => arg === '--base'), 'unknown argument');
const root = resolve(import.meta.dirname, '..');
const cases = suite.mutants.map(([name, from, to, file]) => ({ name, edits: [{ file: `web/src/${file ?? suite.file ?? `${process.argv[2]}-rules.ts`}`, from, to }] }));
// Validate all anchors before running anything, including in --base mode.
for (const test of cases) mutationSources(root, test);
const scratch = mkdtempSync(join(tmpdir(), 'mmm-rule-mutants-'));
try {
  for (const test of [null, ...(process.argv.includes('--base') ? [] : cases)]) {
    const sources = test ? mutationSources(root, test) : new Map();
    const file = join(scratch, 'check.mjs');
    await build({ entryPoints: [resolve(root, 'tools', suite.check)], bundle: true,
      platform: 'node', format: 'esm', outfile: file, logLevel: 'silent',
      plugins: [{ name: 'one-rule', setup(builder) {
        builder.onLoad({ filter: /\.ts$/ }, args => sources.has(args.path)
          ? { contents: sources.get(args.path), loader: 'ts' } : undefined);
      } }],
    });
    const result = spawnSync(process.execPath, [file], { cwd: resolve(root, 'web'), encoding: 'utf8', timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
    assert.ifError(result.error);
    assert.equal(result.signal, null, 'check must exit normally');
    const output = result.stdout + result.stderr;
    if (!test) {
      assert.equal(result.status, 0, `unmodified ${name} check must pass\n${output}`);
      console.log(`PASS ${name}: unmodified ${suite.check}`);
    } else {
      assert.equal(result.status, 1, `${test.name}: mutant must fail\n${output}`);
      assert.match(result.stderr, /AssertionError \[ERR_ASSERTION\]/, `${test.name}: must fail an assertion, not setup\n${output}`);
      console.log(`KILLED ${name}: ${test.name}`);
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
