// What a first visit must download before anything else runs: main.ts and every module it reaches by static imports
// (app.js and its shared core, web/area-chunks-build.ts). A feature that only some starts use must stay behind an
// import(). One new static import anywhere can pull such a feature back in, and nothing else would notice.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';

/** Never in the first download. Each one loads under its own gate in main.ts. */
const LATER = ['property-looks', 'fleet', 'towing', 'fired', 'daily', 'board', 'boss', 'boss-car', 'ride-along', 'santa',
  'point-tupper-driver', 'port-hawkesbury-site', 'street-light-plan', 'port-hastings-future-rules', 'port-hastings-future', 'drlane-house', 'prince-house',
  'blackstone-house', 'stunt-test-park', 'stunt-kit', 'drive-in', 'highway19/index', 'gameplay/gt', 'ev/index', 'cab/index', 'gameplay/crash-drive', 'aerial-map', 'aerial-labels', 'car-model'];

/** The source's import graph. `edits` maps a file to a change of its text, for the mutants. */
async function graph(edits = {}) {
  const { metafile } = await build({
    entryPoints: ['web/src/main.ts'], bundle: true, write: false, metafile: true, format: 'esm', target: 'es2022', logLevel: 'silent',
    define: { 'import.meta.glob': '__viteGlob' }, loader: { '.glb': 'empty', '.css': 'empty' },
    plugins: [{ name: 'edits', setup(b) {
      b.onLoad({ filter: /\/web\/src\/.*\.ts$/ }, ({ path }) => {
        const edit = edits[path.split('/web/src/')[1]];
        return edit ? { contents: edit(readFileSync(path, 'utf8')), loader: 'ts' } : null;
      });
      // Vite's own suffixes (a worker, a raw text) mean nothing to esbuild, and no feature hides behind one.
      b.onResolve({ filter: /\?/ }, ({ path }) => ({ path, external: true }));
    } }],
  });
  return metafile.inputs;
}
const name = path => path.replace(/^web\/src\//, '').replace(/\.ts$/, '');

function firstDownload(inputs) {
  const seen = new Set(), stack = ['web/src/main.ts'];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const i of inputs[file]?.imports ?? []) if (i.kind === 'import-statement' && !i.external) stack.push(i.path);
  }
  return seen;
}

async function check(edits) {
  const inputs = await graph(edits), first = firstDownload(inputs);
  for (const file of LATER) {
    assert.ok(inputs[`web/src/${file}.ts`] || file === 'property-looks', `${file} is still a part of the game`);
    assert.ok(!first.has(`web/src/${file}.ts`), `${file} is back in the first download`);
  }
  assert.deepEqual([...first].filter(f => f.startsWith('web/src/property-looks/')), [], 'no area looks in the first download');
  // The offline shell pins its chunks through app.js, so app.js must name each one (tools/pwa-build-check.mjs). An import()
  // in a file that a chunk also needs lands in the shared core instead. main.ts then has to name that module as well.
  const lazy = file => (inputs[file]?.imports ?? []).filter(i => i.kind === 'dynamic-import' && !i.external).map(i => i.path);
  const main = new Set(lazy('web/src/main.ts')), shared = new Set();
  for (const file of Object.keys(inputs)) for (const root of lazy(file)) {
    const stack = [root];
    while (stack.length) {
      const f = stack.pop();
      if (shared.has(f)) continue;
      shared.add(f);
      for (const i of inputs[f]?.imports ?? []) if (i.kind === 'import-statement' && !i.external) stack.push(i.path);
    }
  }
  for (const file of shared) for (const target of lazy(file)) assert.ok(main.has(target), `${name(file)} loads ${name(target)}, and main.ts does not name it`);
}

function looks(main, all) {
  const at = text => { const i = main.indexOf(text); assert.ok(i > 0 && main.indexOf(text, i + 1) < 0, `main.ts has one "${text}"`); return i; };
  assert.ok(at("import.meta.glob<AreaPropertyLooks>('./property-looks/*.json'") < at('registerPropertyLooks(AREA.id, looksPack)'), 'the looks start early');
  assert.ok(at('registerPropertyLooks(AREA.id, looksPack)') < at('applyPropertyLooks(AREA.id,'), 'the looks are registered before they are applied');
  assert.ok(at('registerPropertyLooks(AREA.id, looksPack)') < at('goneBuildingIds(AREA.id,'), 'and before the gone buildings are asked for');
  // The checks read every area through property-looks.ts, so an area's file missing there would go unchecked.
  for (const file of readdirSync('web/src/property-looks')) assert.ok(all.includes(`'./property-looks/${file}'`), `property-looks.ts reads ${file}`);
}
const mainText = readFileSync('web/src/main.ts', 'utf8'), allLooks = readFileSync('web/src/property-looks.ts', 'utf8');

await check();
looks(mainText, allLooks);
console.log(`PASS ${LATER.length} features stay out of the first download, and main.ts names every import() the shared core can reach`);

if (process.argv.includes('--mutations')) {
  const swap = (from, to) => text => { assert.ok(text.includes(from), `mutant anchor: ${from}`); return text.replace(from, to); };
  for (const [label, edits, why] of [
    ['a static import in main.ts', { 'main.ts': text => "import { Towing as Eager } from './towing';\nconsole.log(Eager);\n" + text }, /towing is back/],
    ['every area\'s looks in the game', { 'main.ts': swap("from './property-looks-apply'", "from './property-looks'") }, /property-looks is back/],
    ['a static import far down', { 'mail.ts': text => "import { FiredRun as Eager } from './fired';\nconsole.log(Eager);\n" + text }, /fired is back/],
    ['the mail car\'s chunk not named by main.ts', { 'main.ts': swap(", () => import('./car-model'))", ')') }, /main\.ts does not name it/],
  ]) await assert.rejects(check(edits), why, `escaped: ${label}`).then(() => console.log('caught mutation:', label));
  assert.throws(() => looks(mainText.replace('if (looksPack) registerPropertyLooks(AREA.id, looksPack);', ''), allLooks), /main\.ts has one/);
  console.log('caught mutation: the looks never registered');
}
