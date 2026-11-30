// Runs santa-rules-check.mjs; with --mutations, each mutant below must fail it.
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(`${tmpdir()}/mmm-santa-`);

// [name, anchor, replacement, file under web/src]
const mutants = [
  ['Jan 7 counted in season', 'if (month === 1) return day >= 1 && day <= 6;', 'if (month === 1) return day >= 1 && day <= 7;', 'santa-rules'],
  ['Jan 6 excluded from season', 'if (month === 1) return day >= 1 && day <= 6;', 'if (month === 1) return day >= 1 && day < 6;', 'santa-rules'],
  ['Nov counted in season', 'if (month === 12) return day >= 1 && day <= 31;', 'if (month >= 11) return day >= 1 && day <= 31;', 'santa-rules'],
  ['enabled in plain mail play', 'if (!firedMode || daily || !modern) return false;', 'if (daily || !modern) return false;', 'santa-rules'],
  ['enabled in daily run', 'if (!firedMode || daily || !modern) return false;', 'if (!firedMode || !modern) return false;', 'santa-rules'],
  ['enabled in 1884', 'if (!firedMode || daily || !modern) return false;', 'if (!firedMode || daily) return false;', 'santa-rules'],
  ['santa=0 ignored', "if (flag === '0') return false;", '', 'santa-rules'],
  ['santa=1 ignored', "if (flag === '1') return true;", '', 'santa-rules'],
  ['runs in multiplayer', 'return !multiplayer;', 'return true;', 'santa-rules'],
  ['touch on road scores', 'const offEdge = !input.onRoad || input.roadDist > input.roadHalfWidth + OFF_ROAD_MARGIN;', 'const offEdge = true;', 'santa-rules'],
  ['unprovoked off road scores', 'if (this.time - this.lastInfluence > CAUSE_WINDOW) {', 'if (false) {', 'santa-rules'],
  ['double scores while ditched', "if (this.state === 'ditched') {\n      this.ditchTimer = Math.max(0, this.ditchTimer - dt);\n      return null;\n    }", '', 'santa-rules'],
  ['slow crowding counts', 'if (input.contacted || (input.crowded && input.playerSpeed >= CROWD_SPEED)) {', 'if (input.contacted || input.crowded) {', 'santa-rules'],
  ['no santa note in FiredRun', "if (e.kind === SANTA_OFFENCE_KIND && r.points > 0) {", "if (false) {", 'fired'],
  ['santa line dropped on Fired end card', '...(this.firedBySantaLine ? [this.firedBySantaLine] : []),', '', 'fired'],
  ['wide road surface ignored for nearest centreline', 'const outside = s.dist - s.halfWidth;', 'const outside = s.dist;', 'santa-rules'],
  ['time-only URL suppresses Christmas date', "const hasExplicitDate = askedDate !== '' && weatherDate === askedDate;", "const hasExplicitDate = params.has('playerDate') || params.has('playerTime');", 'santa-rules'],
  ['santa points zeroed', 'export const SANTA_POINTS = 300;', 'export const SANTA_POINTS = 0;', 'santa-rules'],
];

try {
  for (const mutant of [null, ...(process.argv.includes('--mutations') ? mutants : [])]) {
    const file = mutant?.[3];
    const source = file && resolve(root, `web/src/${file}.ts`);
    const original = file && readFileSync(source, 'utf8');
    if (mutant) assert.ok(original.split(mutant[1]).length === 2, `${mutant[0]}: anchor must match once`);
    await build({
      entryPoints: [resolve(root, 'tools/santa-rules-check.mjs')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: `${dir}/check.mjs`,
      logLevel: 'silent',
      plugins: mutant ? [{
        name: 'mutate',
        setup(b) {
          b.onLoad({ filter: new RegExp(`/${file}\\.ts$`) }, () => ({
            contents: original.replace(mutant[1], () => mutant[2]),
            loader: 'ts',
            resolveDir: dirname(source),
          }));
        },
      }] : [],
    });
    const r = spawnSync(process.execPath, [`${dir}/check.mjs`], { cwd: resolve(root, 'web'), encoding: 'utf8', timeout: 120000 });
    if (!mutant) {
      assert.equal(r.status, 0, r.stdout + r.stderr);
      console.log(r.stdout.trim());
    } else {
      assert.notEqual(r.status, 0, `${mutant[0]} survived`);
      assert.match(r.stderr, /AssertionError/, `${mutant[0]}: ${r.stderr.slice(0, 400)}`);
      console.log('REJECTED', mutant[0]);
    }
  }
  if (process.argv.includes('--mutations')) console.log(`santa rules: ${mutants.length} mutants rejected`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
