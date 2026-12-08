import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from '../web/node_modules/vite/dist/node/index.js';

const root = resolve(import.meta.dirname, '..');
if (!existsSync(join(root, 'data'))) {
  console.log('SKIP foundation sources: no data directory');
  process.exit(0);
}

const file = 'building-foundations.json';
const companions = globSync([`data/baked/terrain/${file}`, `data/baked/areas/*/${file}`], { cwd: root }).sort();
const entry = join(root, 'web/src/foundation-sources.ts');
const bundle = await build({
  configFile: false,
  root: join(root, 'web'),
  logLevel: 'silent',
  define: { __PUBLIC_APP__: 'true' },
  plugins: [{
    name: 'inspect-served-foundations',
    enforce: 'pre',
    transform(source, id) {
      if (id === entry) return source + '\nexport { served };';
    },
  }],
  build: { write: false, minify: false, lib: { entry, formats: ['es'] } },
});
const code = bundle[0].output.find(chunk => chunk.isEntry).code;
const { served, readFoundations } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
assert.deepEqual(Object.keys(served).sort(), companions.map(path => '../../' + path), 'Vite served keys match all baked companions');

// Run the land-copy section with recording functions. It keeps the real READY and manifest checks
// without building the site or linking any land files.
const siteScript = readFileSync(join(root, 'tools/build_site.sh'), 'utf8');
const landCopy = siteScript.match(/^cp -al "\$ROOT\/data\/baked\/terrain"[^\n]*\n[\s\S]+?^done$/m);
assert.ok(landCopy, 'build_site.sh land-copy section is present');
const destinations = execFileSync('bash', ['-eu', '-c', `
  ROOT="$1"
  SITE=/site
  mkdir() { :; }
  cp() {
    if [[ "$2" == "$ROOT/data/baked/terrain" && -f "$2/${file}" ]]; then
      printf '%s/%s\\n' "$3" '${file}'
    elif [[ "$(basename "$2")" == '${file}' ]]; then
      printf '%s%s\\n' "$3" '${file}'
    fi
  }
  ${landCopy[0]}
`, 'foundation-copy-probe', root], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map(path => path.slice('/site'.length)).sort();

const requests = [];
for (const path of companions) {
  const areaBase = path.slice('data/baked/'.length, -('/' + file).length);
  const response = {};
  assert.equal(await readFoundations(areaBase, async name => {
    requests.push(`/${areaBase}/${name}`);
    return response;
  }), response);
}
assert.deepEqual(requests.sort(), destinations, 'public foundation reads match build_site.sh destinations');
assert.equal(readFoundations('areas/no-such-pack', () => assert.fail('missing companion was fetched')), undefined);
console.log(`PASS ${companions.length} foundation companions match Vite served keys and public site paths`);
