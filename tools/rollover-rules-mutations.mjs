// Runs rollover-rules-check.mjs; with --mutations, each mutant below must fail it.
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..'), dir = mkdtempSync(`${tmpdir()}/mmm-rollover-`);

// [name, anchor, replacement, file under web/src]
const mutants = [
  ['car-only gate removed', 'this.spec === CAR_SPEC;', 'true;', 'vehicle'],
  ['clean landing rolls', 'export const LAND_ROLL_REL = 0.45;', 'export const LAND_ROLL_REL = 0.04;', 'rollover-rules'],
  ['bad landing never rolls', 'if (c.touchdownVy < LAND_MIN_VY) return null;', 'return null;', 'rollover-rules'],
  ['washboard and road drift guard removed', "if (c.onRoad && (c.surface === 'washboard' || c.drifting)) { this.tripTime = 0; return false; }", '', 'rollover-rules'],
  ['low-speed ditch trips', 'if (horiz < TRIP_MIN_SPEED || absSide < TRIP_MIN_LATERAL', 'if (horiz < 1 || absSide < 1', 'rollover-rules'],
  ['engine still drives while flipped', 'if (this.#rollover.active) {', 'if (false) {', 'vehicle'],
  ['auto-reset after 3 seconds', 'this.overSeconds += dt;', 'this.overSeconds += dt; if (this.overSeconds > 3) this.flipUpright();', 'rollover-rules'],
  ['zero roof lift sinks car', 'return minClear < 0 ? -minClear : 0;', 'return 0;', 'rollover-rules'],
  ['sloped bank lift ignores bank angle', 'const tanR = Math.tan(clamp(slopeR, -1.2, 1.2));', 'const tanR = 0;', 'rollover-rules'],
  ['hard landing damps sideways speed before rollover check', 'forwardSpeed: inVf, sidewaysSpeed: inVl, hardLanded: wasHard,', 'forwardSpeed: vf, sidewaysSpeed: vl, hardLanded: wasHard,', 'vehicle'],
  ['flipUpright skips placementGuard', 'if (this.placementGuard) {', 'if (false && this.placementGuard) {', 'vehicle'],
  ['flipUpright substitutes centre for missing wheel', 'if (fl === null || fr === null || rl === null || rr === null) return false;', 'const fl2 = fl ?? g, fr2 = fr ?? g, rl2 = rl ?? g, rr2 = rr ?? g; void (fl2 + fr2 + rl2 + rr2);', 'vehicle'],
  ['legacy mp server receives unnegotiated rolled flag', 'const rawFlags = this.rolloverSupported ? s.flags : (s.flags & ~FLAG.rolled);', 'const rawFlags = s.flags;', 'mp/net'],
  ['lying on roof farms events', 'if (!this.emitted && Math.abs(this.rollAngle - slopeR) >= ROLLOVER_SCORE_ANGLE)', 'if (Math.abs(this.rollAngle - slopeR) >= ROLLOVER_SCORE_ANGLE)', 'rollover-rules'],
  ['rollover counts as clean landing', '    && !c.rolled\n', '', 'stunt-score-rules'],
  ['flipUpright allows wet spot', 'if (g0 === null || !this.isDryPose(this.x, this.z, g0)) return false;', 'if (g0 === null) return false;', 'vehicle'],
  ['water rescue skipped while flipped', 'if (this.sunk > WATER_SINK_SECONDS) this.respawn();\n      } else {', '} else {', 'vehicle'],
  ['cattle prompt shown while overturned', 'this.offer = active && !this.host.vehicle().flipped ? evaluateOffer(this.slots, v, this.host.touch) : null;', 'this.offer = active ? evaluateOffer(this.slots, v, this.host.touch) : null;', 'cattle-rustling'],
  ['cattle action runs while overturned', 'if (this.host.vehicle().flipped) return false;', '', 'cattle-rustling'],
  ['retryPlace clears rollover while flipped', 'if (!keepRollover) {', 'if (true) {', 'vehicle'],
  ['animal protectPoint clears rollover via place', 'const nudge = (nx: number, nz: number) => (v.nudge ? v.nudge(nx, nz, v.heading, v.y) : v.place(nx, nz, v.heading, v.y));', 'const nudge = (nx: number, nz: number) => v.place(nx, nz, v.heading, v.y);', 'animals'],
  ['intentional place leaves inverted roll', 'if (this.#rollover.active) { this.roll = 0; this.pitch = 0; }\n      this.#rollover.reset();', 'this.#rollover.reset();', 'vehicle'],
];

async function run(edit) {
  const out = `${dir}/check.mjs`, plugins = [];
  if (edit) {
    const file = resolve(root, `web/src/${edit.file}.ts`), source = readFileSync(file, 'utf8');
    assert.ok(source.includes(edit.anchor), `anchor missing in ${edit.file}.ts: ${edit.anchor}`);
    const mutated = source.replace(edit.anchor, edit.replacement);
    assert.notEqual(mutated, source, `no-op mutant: ${edit.name}`);
    plugins.push({ name: 'mutate', setup(b) {
      b.onLoad({ filter: new RegExp(`${edit.file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.ts$`) }, a =>
        a.path === file ? { contents: mutated, loader: 'ts', resolveDir: dirname(file) } : null);
    } });
  }
  await build({
    entryPoints: [`${root}/tools/rollover-rules-check.mjs`],
    outfile: out, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent',
    nodePaths: [`${root}/web/node_modules`], plugins,
  });
  return spawnSync(process.execPath, [out], { cwd: `${root}/web`, encoding: 'utf8' });
}

try {
  const base = await run(null);
  process.stdout.write(base.stdout); process.stderr.write(base.stderr);
  assert.equal(base.status, 0, 'baseline must pass');
  if (process.argv.includes('--mutations')) {
    for (const [name, anchor, replacement, file] of mutants) {
      const r = await run({ name, anchor, replacement, file });
      assert.notEqual(r.status, 0, `SURVIVED: ${name}`);
      console.log(`REJECTED ${name}`);
    }
    console.log(`PASS all ${mutants.length} rollover mutants rejected`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
