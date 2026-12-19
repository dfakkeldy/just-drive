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
