// Runs stunt-score-rules-check.mjs; with --mutations, each mutant below must fail it.
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(`${tmpdir()}/mmm-stunt-score-`);

// [name, anchor, replacement, file under web/src]
const mutants = [
  ['min airtime ignored', 'export const JUMP_MIN_SECONDS = 0.45;', 'export const JUMP_MIN_SECONDS = 0.05;', 'stunt-score-rules'],
  ['min jump length ignored', 'export const JUMP_MIN_LENGTH = 6.0;', 'export const JUMP_MIN_LENGTH = 0.5;', 'stunt-score-rules'],
  ['min jump peak ignored', 'export const JUMP_MIN_PEAK = 0.30;', 'export const JUMP_MIN_PEAK = 0.01;', 'stunt-score-rules'],
  ['live air flickers on bumps', 'export const JUMP_SHOW_SECONDS = 0.25;', 'export const JUMP_SHOW_SECONDS = 0;', 'stunt-score-rules'],
  ['hanging wheel counts clean', 'return c.wheelsDown', 'return true', 'stunt-score-rules'],
  ['wheel check one-sided (buried ground)', 'Math.abs(y + sinP * hl - sinR * hw - fl) <= WHEEL_GAP', '(y + sinP * hl - sinR * hw - fl) <= WHEEL_GAP', 'stunt-score-rules'],
  ['hard landing counts clean', '&& !c.hardLanded && !c.impacted', '&& !c.impacted', 'stunt-score-rules'],
  ['pre-snap bike pitch ignored', 'const maxPitchRel = Math.max(Math.abs(s.pitch - s.slopePitch), Math.abs(this.prevPitch - s.slopePitch));', 'const maxPitchRel = Math.abs(s.pitch - s.slopePitch);', 'stunt-score-rules'],
  ['roll limit ignored', '&& Math.abs(c.rollRel) <= CLEAN_MAX_ROLL', '', 'stunt-score-rules'],
  ['pitch limit ignored', '&& Math.abs(c.pitchRel) <= CLEAN_MAX_PITCH', '', 'stunt-score-rules'],
  ['sideways limit ignored', '&& Math.abs(c.sideways) <= CLEAN_MAX_SIDEWAYS', '', 'stunt-score-rules'],
  ['cliff slam counts clean', '&& c.touchdownVy < CRASH_LAND_VY;', ';', 'stunt-score-rules'],
  ['impact counts clean', '&& !c.hardLanded && !c.impacted && !c.sunk && !c.crashed && !c.atEdge', '&& !c.hardLanded && !c.sunk && !c.crashed && !c.atEdge', 'stunt-score-rules'],
  ['takeoff-tick impact counts clean', 'this.flightImpacted = this.stepImpacted;', 'this.flightImpacted = false;', 'stunt-score-rules'],
  ['bike crash counts clean', '&& !c.hardLanded && !c.impacted && !c.sunk && !c.crashed && !c.atEdge', '&& !c.hardLanded && !c.impacted && !c.sunk && !c.atEdge', 'stunt-score-rules'],
  ['water landing counts clean', '&& !c.hardLanded && !c.impacted && !c.sunk && !c.crashed && !c.atEdge', '&& !c.hardLanded && !c.impacted && !c.crashed && !c.atEdge', 'stunt-score-rules'],
  ['placement jump not cancelled', 'if (!s.eligible || placed || jumped) {', 'if (!s.eligible) {', 'stunt-score-rules'],
  ['polite lane pass scores', 'export const NEAR_MISS_MAX_GAP = 1.15;', 'export const NEAR_MISS_MAX_GAP = 1.8;', 'stunt-score-rules'],
  ['slow near miss scores', 'export const NEAR_MISS_MIN_SPEED = 11.0;', 'export const NEAR_MISS_MIN_SPEED = 2.0;', 'stunt-score-rules'],
  ['stopping beside car scores', 'export const NEAR_MISS_EXIT_SPEED = 6.0;', 'export const NEAR_MISS_EXIT_SPEED = 0;', 'stunt-score-rules'],
  ['cruising alongside traffic scores', 'export const NEAR_MISS_MIN_RELATIVE = 6.0;', 'export const NEAR_MISS_MIN_RELATIVE = 0;', 'stunt-score-rules'],
  ['sideways pull without passing scores', 'export const NEAR_MISS_MIN_TRAVEL = 4.0;', 'export const NEAR_MISS_MIN_TRAVEL = 0;', 'stunt-score-rules'],
  ['early turn-away before target centre scores', 'if (pass.peakClosing < NEAR_MISS_MIN_RELATIVE || pass.entryProj > 0 || exitProj <= 0 || alongTravel < NEAR_MISS_MIN_TRAVEL) return;', 'if (pass.peakClosing < NEAR_MISS_MIN_RELATIVE || pass.entryProj > 0 || alongTravel < NEAR_MISS_MIN_TRAVEL) return;', 'stunt-score-rules'],
  ['moving-away-only near miss scores', 'if (pass.peakClosing < NEAR_MISS_MIN_RELATIVE || pass.entryProj > 0 || exitProj <= 0 || alongTravel < NEAR_MISS_MIN_TRAVEL) return;', 'if (pass.peakClosing < NEAR_MISS_MIN_RELATIVE || exitProj <= 0 || alongTravel < NEAR_MISS_MIN_TRAVEL) return;', 'stunt-score-rules'],
  ['different-level overpass pass scores', 'if (t.y !== undefined && Number.isFinite(t.y) && Math.abs(s.y - t.y) > NEAR_MISS_MAX_VERTICAL) {', 'if (false && t.y !== undefined) {', 'stunt-score-rules'],
  ['unrounded clearance mismatches board', 'const clearance = round2(pass.minClearance);\n    const speed = round1(pass.peakSpeed);\n    if (clearance <= NEAR_MISS_CONTACT_GAP || clearance > NEAR_MISS_MAX_GAP) return;', 'const clearance = round2(pass.minClearance);\n    const speed = round1(pass.peakSpeed);\n    if (pass.minClearance <= NEAR_MISS_CONTACT_GAP || pass.minClearance > NEAR_MISS_MAX_GAP) return;', 'stunt-score-rules'],
  ['vanished target awards near miss', 'for (const id of this.activePasses.keys()) {\n      if (!seen.has(id)) this.activePasses.delete(id);\n    }', 'for (const [id, pass] of this.activePasses) {\n      if (!seen.has(id)) { this.activePasses.delete(id); this.finishNearMiss(pass, time, playerSpeed, 10, 10); }\n    }', 'stunt-score-rules'],
  ['intermediate pass exclusion skipped', 'for (const pass of this.activePasses.values()) {\n      if (s.place !== \'route\' && pass.place === \'route\') pass.place = s.place;\n      if (s.subject && !pass.subject) pass.subject = s.subject;\n    }', '', 'stunt-score-rules'],
  ['late-frame impact keeps buffered nearMiss', 'if (e.kind === \'nearMiss\') {\n        this.out.splice(i, 1);\n        this.outCooldownIds.splice(i, 1);\n      }', 'if (false) {}', 'stunt-score-rules'],
  ['protected nearMiss burns cooldown', 'const qualifies = pass.place === \'route\' && !pass.subject;', 'const qualifies = true;', 'stunt-score-rules'],
  ['late-frame impact keeps clean jump', 'else if (e.kind === \'airtime\' && e.jump?.clean) {\n        this.out[i] = { ...e, jump: { ...e.jump, clean: false } };\n      }', '', 'stunt-score-rules'],
  ['contact scores near miss', 'if (pass.contacted) return;', '', 'stunt-score-rules'],
  ['high flight scores near miss', 'if (highAir) continue;', '', 'stunt-score-rules'],
  ['target cooldown ignored', 'export const NEAR_MISS_TARGET_COOLDOWN = 12.0;', 'export const NEAR_MISS_TARGET_COOLDOWN = 0;', 'stunt-score-rules'],
  ['target cooldown never pruned', 'if (this.targetCooldown.size >= 32) {', 'if (false) {', 'stunt-score-rules'],
  ['global cooldown ignored', 'export const NEAR_MISS_GLOBAL_COOLDOWN = 1.5;', 'export const NEAR_MISS_GLOBAL_COOLDOWN = 0;', 'stunt-score-rules'],
  ['fleet rollback not restored', 'if (snap && wasRolledBack!()) {', 'if (false && snap && wasRolledBack!()) {', 'stunt-feedback'],
  ['jump clean bonus removed', '(j.clean ? jm.clean : 1)', '1', 'score-rules'],
  ['near miss unsized', "if (e.kind === 'nearMiss' && e.nearMiss) {", 'if (false && e.nearMiss) {', 'score-rules'],
  ['traffic near miss bonus removed', "(n.target === 'traffic' ? nm.moving : 1)", '1', 'score-rules'],
];

try {
  for (const mutant of [null, ...(process.argv.includes('--mutations') ? mutants : [])]) {
    const file = mutant?.[3];
    const source = file && resolve(root, `web/src/${file}.ts`);
    const original = file && readFileSync(source, 'utf8');
    if (mutant) assert.ok(original.split(mutant[1]).length === 2, `${mutant[0]}: anchor must match once`);
    await build({
      entryPoints: [resolve(root, 'tools/stunt-score-rules-check.mjs')],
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
  if (process.argv.includes('--mutations')) console.log(`stunt score rules: ${mutants.length} mutants rejected`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
