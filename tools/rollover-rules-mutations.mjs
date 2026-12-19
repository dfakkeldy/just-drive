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
  ['zero roof lift sinks car', 'return minY < 0 ? -minY : 0;', 'return 0;', 'rollover-rules'],
  ['lying on roof farms events', 'if (!this.emitted && Math.abs(this.rollAngle - slopeR) >= ROLLOVER_SCORE_ANGLE)', 'if (Math.abs(this.rollAngle - slopeR) >= ROLLOVER_SCORE_ANGLE)', 'rollover-rules'],
  ['rollover counts as clean landing', '    && !c.rolled\n', '', 'stunt-score-rules'],
  ['flipUpright allows wet spot', 'if (g === null || !this.isDryPose(this.x, this.z, g)) return false;', 'if (g === null) return false;', 'vehicle'],
  ['water rescue skipped while flipped', 'if (this.sunk > WATER_SINK_SECONDS) this.respawn();\n      } else {', '} else {', 'vehicle'],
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
