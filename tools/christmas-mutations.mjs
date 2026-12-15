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

async function runCheck(edits = {}, extraEnv = {}) {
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
          b.onLoad({ filter: /web\/src\/(christmas\/[^/]+|depot-rules|shift-rules|mail-flight|night|guardrail-look)\.ts$/ }, args => {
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
  return spawnSync(process.execPath, ['--input-type=module'], {
    cwd: root,
    input: code,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  });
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
  'allow-3-light-pools': { 'web/src/christmas/display-schema.ts': [['const maxPools = showcase ? SHOWCASE_BUDGET.maxLightPools : HOUSE_BUDGET.maxLightPools;', 'const maxPools = showcase ? SHOWCASE_BUDGET.maxLightPools : HOUSE_BUDGET.maxLightPools + 1;']] },
  'drop-showcase-spacing': { 'web/src/christmas/budgets.ts': [['if (d < minSpacing - 1e-3) {', 'if (false && d < minSpacing - 1e-3) {']] },
  'drop-showcase-strict-audit': { 'web/src/christmas/display-builder.ts': [['if (!this.strictAudit) {\n      if (!bypassHouseCap && this.houseBulbs >= this.houseBulbCap) return false;', 'if (true) {\n      if (!bypassHouseCap && this.houseBulbs >= this.houseBulbCap) return false;']] },
  'drop-showcase-distance-unload': { 'web/src/christmas/display-builder.ts': [['const limit = wasLoaded ? unloadR : loadR;', 'const limit = wasLoaded ? 1e9 : loadR;']] },
  'drop-showcase-phone-single': { 'web/src/christmas/display-builder.ts': [['const maxLoaded = this.low ? 1 : 2;', 'const maxLoaded = 2;']] },
  'allow-brand-sign': { 'web/src/christmas/display-schema.ts': [['if (!ALLOWED_SIGN_SET.has(normalized)) {', 'if (false && !ALLOWED_SIGN_SET.has(normalized)) {']] },
  'allow-proto-palette': { 'web/src/christmas/display-schema.ts': [['if (!Object.hasOwn(PALETTES, v))', 'if (!(v in PALETTES))']] },
  'drop-house-bulb-cap': { 'web/src/christmas/display-builder.ts': [['if (!bypassHouseCap && this.houseBulbs >= this.houseBulbCap) return false;', 'if (false && !bypassHouseCap && this.houseBulbs >= this.houseBulbCap) return false;']] },
  'drop-street-headroom': { 'web/src/christmas/display-builder.ts': [['const metrics = compileHouseDisplay(acc, spec, anchors, gAt, useCustom, caps);', 'const metrics = compileHouseDisplay(acc, spec, anchors, gAt, useCustom);']] },
  'no-midpoint-street-centers': { 'web/src/christmas/budgets.ts': [['if (d2 <= 1e-9 || d2 > maxD2) continue;', 'continue;']] },
  'depot-seats-at-level7': { 'web/src/christmas/display-builder.ts': [['if (s.probes) {', 'if (false && s.probes) {']] },
  'sign-skips-grounding': { 'web/src/christmas/display-builder.ts': [['if (signArr && s.signEnd > s.signStart) {', 'if (false && signArr && s.signEnd > s.signStart) {']] },
  'extra-lamps-in-ready': { 'web/src/night.ts': [['this.extraLamps.push({ x: e.x, z: e.z, y: e.y,', 'this.ready.push({ x: e.x, z: e.z, y: e.y,']] },
  'drop-christmas-bundles': { 'web/src/depot-rules.ts': [['const count = christmas', 'const count = false && christmas']] },
  'drop-christmas-route-stops': { 'web/src/shift-rules.ts': [['const chance = christmas', 'const chance = false && christmas']] },
  'flood-oversize-parcels': { 'web/src/mail-flight.ts': [['export const CHRISTMAS_MAIL_CYCLE = [2, 2, 0, 2, 2, 1, 2, 3, 2, 0, 2, 2, 1];', 'export const CHRISTMAS_MAIL_CYCLE = [3, 3, 0, 2, 2, 1, 2, 3, 2, 0, 2, 2, 1];']] },
  'bull-hat-not-on-head': { 'web/src/christmas/bull.ts': [['rig.head.add(hat);', 'rig.body.add(hat);']] },
  'bull-hat-floats-high': { 'web/src/christmas/bull.ts': [['y: 0.145,', 'y: 0.45,']] },
  'bull-fallback-hat-floats': { 'web/src/christmas/bull.ts': [['y: 0.205,', 'y: 0.75,']] },
  'bull-hat-collides-car-name': { 'web/src/christmas/bull.ts': [["export const BULL_HAT_NAME = 'Christmas bull Santa hat';", "export const BULL_HAT_NAME = 'Christmas Santa hat';"]] },
  'bull-rail-seats-at-level7': { 'web/src/christmas/bull.ts': [['if (t.levelAt(ep.x, ep.z) < 8) return false;', 'if (t.levelAt(ep.x, ep.z) < 7) return false;']] },
  'bull-rail-duplicate-post-bulbs': { 'web/src/christmas/bull.ts': [['const endIdx = k === maxSpans - 1 ? spanCount : spanCount - 1;', 'const endIdx = spanCount;']] },
  'bull-rail-range-ready-wipes-visible': { 'web/src/christmas/bull.ts': [
    ['const top = guardrails.railTopAt(road, side, st.along, true);', 'const top = guardrails.railReady(road, firstPost, lastPost) ? guardrails.railTopAt(road, side, st.along, true) : null;'],
  ] },
  'bull-rail-stops-watching-plan': { 'web/src/christmas/bull.ts': [['return { bulbPositions, keepWatching: true };', 'return { bulbPositions };']] },
  'bull-rail-ignores-cull-visibility': { 'web/src/christmas/bull.ts': [
    ['guardrails ? guardrails.railTopAt(road, side, along, true)', 'guardrails ? guardrails.railTopAt(road, side, along, false)'],
    ['guardrails.railTopAt(road, side, st.along, true)', 'guardrails.railTopAt(road, side, st.along, false)'],
  ] },
  'bull-rail-omits-dent-roll': { 'web/src/guardrail-look.ts': [['const out = d.bend + v * sn;', 'const out = d.bend;']] },
  'low-bull-hat-adds-draw-call': { 'web/src/christmas/bull.ts': [['if (this.low) {', 'if (false && this.low) {']] },
  'bull-scarf-dropped': { 'web/src/christmas/bull.ts': [['this.attachScarf(rig, blender);', '// scarf skipped']] },
  'bull-scarf-not-merged': { 'web/src/christmas/bull.ts': [['if (torsoMesh) {', 'if (false && torsoMesh) {']] },
  'bull-scarf-on-head': { 'web/src/christmas/bull.ts': [['rig.body.add(scarf);', 'rig.head.add(scarf);']] },
  'bull-scarf-floats-high': { 'web/src/christmas/bull.ts': [['y: 0.81,', 'y: 1.35,']] },
  'bull-scarf-low-floats-high': { 'web/src/christmas/bull.ts': [['y: 0.83,', 'y: 1.35,']] },
  'bull-fallback-scarf-floats': { 'web/src/christmas/bull.ts': [['y: 1.04,', 'y: 1.70,']] },
  'bull-scarf-clips-head': { 'web/src/christmas/bull.ts': [['z: -0.39,', 'z: -0.78,']] },
  'bull-scarf-inverted-winding': { 'web/src/christmas/bull.ts': [['pushQuad(a[s], a[ns], b[ns], b[s], rgb);', 'pushQuad(a[s], b[s], b[ns], a[ns], rgb);']] },
};

let killed = 0;
for (const [name, edits] of Object.entries(MUTANTS)) {
  const r = await runCheck(edits);
  assert.notEqual(r.status, 0, `mutant survived: ${name}`);
  console.log(`KILLED ${name} (exit ${r.status})`);
  killed++;
}
// Vite-path mutant: typeof import.meta.glob guard breaks production custom display loading
{
  const brokenPresets = readFileSync(resolve(root, 'web/src/christmas/presets.ts'), 'utf8').replace(
    /const customModules: Record<string, unknown> = \(\(\) => \{[\s\S]*?\}\)\(\);/,
    "const customModules: Record<string, unknown> = typeof import.meta.glob === 'function' ? import.meta.glob('./displays/*.json', { eager: true, import: 'default' }) : {};",
  );
  const r = await runCheck({}, { MMM_PRESETS_OVERRIDE: brokenPresets });
  assert.notEqual(r.status, 0, 'mutant survived: typeof-glob-guard');
  console.log(`KILLED typeof-glob-guard (exit ${r.status})`);
  killed++;
}
console.log(`PASS ${killed} christmas mutations killed.`);
