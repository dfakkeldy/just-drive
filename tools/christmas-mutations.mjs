#!/usr/bin/env node
// Christmas check + in-memory mutation suite (no source writes, no browser, runs in CI with or without data/).
// Usage: node tools/christmas-mutations.mjs [--mutations]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../web/node_modules/esbuild/lib/main.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const checkPath = resolve(root, 'tools/christmas-check.mjs');

async function runCheck(edits = {}) {
  const result = await build({
    entryPoints: [checkPath],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
    plugins: [
      {
        name: 'christmas-mutants',
        setup(b) {
          b.onResolve({ filter: /^three$/ }, () => ({
            path: pathToFileURL(resolve(root, 'web/node_modules/three/build/three.module.js')).href,
            external: true,
          }));
          b.onLoad({ filter: /web\/src\/(christmas\/[^/]+|depot-rules|shift-rules|mail-flight)\.ts$/ }, args => {
            const rel = args.path.slice(root.length + 1);
            if (!edits[rel]) return null;
            let text = readFileSync(args.path, 'utf8');
            for (const [from, to] of edits[rel]) {
              assert.equal(text.split(from).length, 2, `anchor missing in ${rel}: ${from}`);
              text = text.replace(from, to);
            }
            return { contents: text, loader: 'ts' };
          });
        },
      },
    ],
  });
  const code = result.outputFiles[0].text;
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, encoding: 'utf8' });
}

const base = await runCheck();
if (base.status !== 0) {
  console.error(base.stdout, base.stderr);
  process.exit(base.status ?? 1);
}
process.stdout.write(base.stdout);

if (!process.argv.includes('--mutations')) process.exit(0);

const MUTANTS = {
  'dec1-excluded': { 'web/src/christmas/season.ts': [['if (month === 12) return day >= 1 && day <= 31;', 'if (month === 12) return day >= 2 && day <= 31;']] },
  'jan6-excluded': { 'web/src/christmas/season.ts': [['if (month === 1) return day >= 1 && day <= 6;', 'if (month === 1) return day >= 1 && day <= 5;']] },
  'allow-1884-christmas': { 'web/src/christmas/season.ts': [['const active = modern && (choice === \'on\'', 'const active = (choice === \'on\'']] },
  'ignore-url-override': { 'web/src/christmas/season.ts': [['const choice: ChristmasChoice = gallery ? \'on\' : (urlChoice ?? storedChoice ?? \'auto\');', 'const choice: ChristmasChoice = gallery ? \'on\' : (storedChoice ?? \'auto\');']] },
  'beacon-stuck-red': { 'web/src/christmas/car.ts': [['const isRed = cycle < period;', 'const isRed = true;']] },
  'hat-drops-into-cabin': { 'web/src/christmas/car.ts': [['export const BEACON_ANCHOR = Object.freeze({ x: -0.39, y: 1.71, z: 1.15 });', 'export const BEACON_ANCHOR = Object.freeze({ x: -0.39, y: 0.90, z: 1.15 });']] },
  'allow-3-light-pools': { 'web/src/christmas/display-schema.ts': [['raw.lightPools.length > HOUSE_BUDGET.maxLightPools', 'raw.lightPools.length > HOUSE_BUDGET.maxLightPools + 1']] },
  'allow-brand-sign': { 'web/src/christmas/display-schema.ts': [['|| FORBIDDEN_TEXT.test(tp.text)', '']] },
  'drop-house-bulb-cap': { 'web/src/christmas/display-builder.ts': [['if (!bypassHouseCap && this.houseBulbs >= HOUSE_BUDGET.maxBulbs) return false;', 'if (false && !bypassHouseCap && this.houseBulbs >= HOUSE_BUDGET.maxBulbs) return false;']] },
  'drop-christmas-bundles': { 'web/src/depot-rules.ts': [['const count = christmas', 'const count = false && christmas']] },
  'drop-christmas-route-stops': { 'web/src/shift-rules.ts': [['const chance = christmas', 'const chance = false && christmas']] },
  'flood-oversize-parcels': { 'web/src/mail-flight.ts': [['export const CHRISTMAS_MAIL_CYCLE = [2, 2, 0, 2, 2, 1, 2, 3, 2, 0, 2, 2, 1];', 'export const CHRISTMAS_MAIL_CYCLE = [3, 3, 0, 2, 2, 1, 2, 3, 2, 0, 2, 2, 1];']] },
};

let killed = 0;
for (const [name, edits] of Object.entries(MUTANTS)) {
  const r = await runCheck(edits);
  assert.notEqual(r.status, 0, `mutant survived: ${name}`);
  console.log(`KILLED ${name} (exit ${r.status})`);
  killed++;
}
console.log(`PASS ${killed} christmas mutations killed.`);
