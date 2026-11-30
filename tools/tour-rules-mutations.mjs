// Runs tour-rules-check.mjs; with --mutations, each mutant below must fail it with AssertionError.
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(`${tmpdir()}/mmm-tour-`);

// [name, anchor, replacement, file under web/src]
const mutants = [
  ['stuck: disable no-progress detection', "else if (this.progressTimer >= STUCK_PROGRESS_TIME) reason = 'no-progress';", '', 'tour-rules'],
  ['stuck: disable off-road detection', "else if (this.offRoadTimer >= STUCK_OFFROAD_TIME) reason = 'off-road';", '', 'tour-rules'],
  ['stuck: disable wrong-way detection', "else if (this.wrongWayTimer >= STUCK_WRONGWAY_TIME) reason = 'wrong-way';", '', 'tour-rules'],
  ['stuck: disable airborne detection', "if (this.airborneTimer >= STUCK_AIRBORNE_TIME) reason = 'airborne';", 'if (false) reason = \'airborne\';', 'tour-rules'],
  ['stuck: disable edge-wall detection', "else if (this.edgeTimer >= STUCK_EDGE_TIME) reason = 'edge-wall';", '', 'tour-rules'],
  ['stuck: disable oscillating trap detection', "else if (this.trapTimer >= STUCK_TRAP_TIME) reason = 'oscillating';", '', 'tour-rules'],
  ['stuck: ignore MAX_SIGNAL_WAIT cap', 'const excusedWait = s.waitingAtSignal && this.signalTimer < MAX_SIGNAL_WAIT;', 'const excusedWait = s.waitingAtSignal;', 'tour-rules'],
  ['stuck: disable repeated-edge escalation', "const escalate = this.sameEdgeRecoveries >= 2 || reason === 'edge-wall' || reason === 'oscillating';", "const escalate = reason === 'edge-wall' || reason === 'oscillating';", 'tour-rules'],
  ['routing: allow entering dead ends when loops exist', 'if (this.graph.hasLoops && !cand.inCycle) continue;', '', 'tour-rules'],
  ['routing: drop bend curvature braking', 'const approach = Math.sqrt(cornerSpeed * cornerSpeed + 2 * 1.6 * Math.max(0, d - 8));\n        if (approach < target) target = approach;', 'const approach = target;', 'tour-rules'],
  ['routing: drop decorated-house night bonus', 'const raw = houses * 2.5 + (buildingsNear - houses) * 0.6 + decorated * decoWeight;', 'const raw = houses * 2.5 + (buildingsNear - houses) * 0.6;', 'tour-rules'],
  ['routing: disable familiarity repeat penalty', 'const freshScenic = cand.scenicScore / (1 + fam * 2.5);\n      const repeatPenalty = fam * 12;', 'const freshScenic = cand.scenicScore;\n      const repeatPenalty = 0;', 'tour-rules'],
  ['routing: disable dead-end safe turnaround', 'out.turnaroundReady = true;', 'out.turnaroundReady = false;', 'tour-rules'],
  ['camera: ignore pinned seat view', "if (this.pinnedView) {\n      this.shot = this.pinnedView;", "if (false && this.pinnedView) {\n      this.shot = this.pinnedView;", 'tour-rules'],
];

try {
  for (const mutant of [null, ...(process.argv.includes('--mutations') ? mutants : [])]) {
    const file = mutant?.[3];
    const source = file && resolve(root, `web/src/${file}.ts`);
    const original = file && readFileSync(source, 'utf8');
    if (mutant) assert.ok(original.split(mutant[1]).length === 2, `${mutant[0]}: anchor must match once`);
    await build({
      entryPoints: [resolve(root, 'tools/tour-rules-check.mjs')],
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
  if (process.argv.includes('--mutations')) console.log(`tour rules: ${mutants.length} mutants rejected`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
