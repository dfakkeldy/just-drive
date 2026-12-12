// Runs storm-days-check.mjs; with --mutations, each mutant below must fail it.
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const dir = mkdtempSync(`${tmpdir()}/mmm-storm-`);

// [name, anchor, replacement, file under web/src]
const mutants = [
  ['storm=1 ignored', "if (flag === '1') return { active: true,", "if (flag === '1') return { active: false,", 'storm-rules'],
  ['storm=0 ignored', "if (flag === '0') return { active: false, reason: '', forced: false };", '', 'storm-rules'],
  ['snow not unsafe', "if (weather.mood === 'snow' && !hasSnowSeverity) {", "if (false && weather.mood === 'snow') {", 'storm-rules'],
  ['light flurries trigger storm', "if (weather.mood === 'snow' && !hasSnowSeverity) {", "if (weather.mood === 'snow') {", 'storm-rules'],
  ['downpour not unsafe', "if (weather.mood === 'rain' && weather.rain === 'downpour') {", "if (false && weather.mood === 'rain') {", 'storm-rules'],
  ['liveUnsafe ignored', "if (liveUnsafe || weather.unsafe) {", "if (false && liveUnsafe) {", 'storm-rules'],
  ['offers in Get Fired', "return gameMode === 'mail' && modern && hasRoute && !justSite && !daily && !bare;", "return gameMode !== 'explore' && modern && hasRoute && !justSite && !daily && !bare;", 'storm-rules'],
  ['offers in daily', "return gameMode === 'mail' && modern && hasRoute && !justSite && !daily && !bare;", "return gameMode === 'mail' && modern && hasRoute && !justSite && !bare;", 'storm-rules'],
  ['offers in test visit unforced', "if (!condition.forced && isTestVisit(params)) return false;", '', 'storm-rules'],
  ['freezing rain ignored', "if (weather.freezingRain) {", "if (false && weather.freezingRain) {", 'storm-rules'],
  ['Get Fired gets extended storm clock', "return !fired && career.stormCarried ? STORM_CARRY_END_TIME : END_TIME;", "return career.stormCarried ? STORM_CARRY_END_TIME : END_TIME;", 'storm-rules'],
  ['stayHome carries today.pieces instead of remaining', "const next = stayHomeCareer(this.career, this.remaining, this.run.stops.map(s => s.index));", "const next = stayHomeCareer(this.career, this.today.pieces, this.run.stops.map(s => s.index));", 'shift'],
  ['stay home twice allowed', "return !career.stormCarried;", "return true;", 'storm-rules'],
  ['no extra clock time', "export const STORM_CARRY_EXTRA_TIME = 2.5 * 3600;", "export const STORM_CARRY_EXTRA_TIME = 0;", 'storm-rules'],
  ['no backlog pay', "return { amount: STORM_CARRY_PAY, label: 'Backlog pay (2 days)' };", "return { amount: 0, label: '' };", 'storm-rules'],
  ['no hazard pay', "return { amount: STORM_DRIVE_BONUS, label: 'Storm hazard pay' };", "return { amount: 0, label: '' };", 'storm-rules'],
  ['stayHome drops carryover', "if (idx >= 0 && idx < todayPieces.length) carryover[idx] = todayPieces[idx];", '', 'storm-rules'],
  ['stayHome does not persist', "this.career = next;\n    if (this.routeEnabled) saveCareer(this.career, this.areaId);", "this.career = next;", 'shift'],
  ['readCareer rejects stormCarried', "(c.stormCarried === undefined || typeof c.stormCarried === 'boolean') &&", "c.stormCarried === undefined &&", 'shift-rules'],
];

try {
  for (const mutant of [null, ...(process.argv.includes('--mutations') ? mutants : [])]) {
    const file = mutant?.[3];
    const source = file && resolve(root, `web/src/${file}.ts`);
    const original = file && readFileSync(source, 'utf8');
    if (mutant) assert.ok(original.split(mutant[1]).length === 2, `${mutant[0]}: anchor must match once`);
    await build({
      entryPoints: [resolve(root, 'tools/storm-days-check.mjs')],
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
  if (process.argv.includes('--mutations')) console.log(`storm days: ${mutants.length} mutants rejected`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
