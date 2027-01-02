// Shared code must not ask which map it is on. web/src/area.ts says what each map has, and the rest asks that list.
//   node tools/map-names-check.mjs           fails when a file asks for a map by name more often than map-names.tsv allows
//   node tools/map-names-check.mjs --write   makes the list shorter after you have moved such a line into area.ts
// A question is a comparison, a case, or a search in a list: `AREA.id === 'mabou'`. Data that says where a thing stands
// (`areas: ['mabou']`) and a table with a row for each map are not questions.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), src = root + 'web/src/', list = 'tools/map-names.tsv';
const ts = createRequire(root + 'web/package.json')('typescript'), K = ts.SyntaxKind;
const ids = new Set([...readFileSync(src + 'area.ts', 'utf8').matchAll(/\barea\('([a-z0-9]+)', '/g)].map(m => m[1]));
assert.ok(ids.size >= 7 && ids.has('mabou') && ids.has('judique'), 'the maps are read from area.ts: ' + [...ids]);

const EQUAL = new Set([K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken]);
const SEARCH = new Set(['includes', 'has', 'indexOf', 'some', 'find', 'every']);
/** The lines of a file that ask for a map by name. */
export function questions(text) {
  const file = ts.createSourceFile('x.ts', text, ts.ScriptTarget.Latest, true), lines = new Map(), named = new Set();
  const bare = n => { while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n))) n = n.expression; return n; };
  const isMap = n => { n = bare(n); return !!n && (ts.isStringLiteralLike(n) && ids.has(n.text) || ts.isIdentifier(n) && named.has(n.text)); };
  /** A list, a set or a table that is written out on the spot. */
  const holds = n => {
    n = bare(n);
    return !!n && (ts.isArrayLiteralExpression(n) ? n.elements.some(isMap) : ts.isNewExpression(n) ? (n.arguments ?? []).some(holds)
      : ts.isObjectLiteralExpression(n) && n.properties.some(p => p.name && ids.has(p.name.text)));
  };
  const names = n => { if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.parent.flags & ts.NodeFlags.Const && (isMap(n.initializer))) named.add(n.name.text); ts.forEachChild(n, names); };
  names(file);
  const walk = n => {
    const asks = ts.isBinaryExpression(n) ? EQUAL.has(n.operatorToken.kind) && (isMap(n.left) || isMap(n.right))
      : ts.isCaseClause(n) ? isMap(n.expression)
      : ts.isCallExpression(n) ? ts.isPropertyAccessExpression(n.expression) && (SEARCH.has(n.expression.name.text) && holds(n.expression.expression) || n.expression.name.text === 'startsWith' && n.arguments.some(isMap))
      : ts.isElementAccessExpression(n) ? holds(n.expression)
      // A pattern made of map names only. A road called Mabou in a longer pattern is not a map.
      : n.kind === K.RegularExpressionLiteral && [...ids].some(id => n.text.includes(id)) && !n.text.replace(new RegExp([...ids].join('|'), 'g'), '').replace(/[/^$()|?:i]/g, '');
    if (asks) { const line = file.getLineAndCharacterOfPosition(n.getStart()).line + 1; if (!lines.has(line)) lines.set(line, n.getText().split('\n')[0].slice(0, 90)); }
    ts.forEachChild(n, walk);
  };
  walk(file);
  return lines;
}

/** What is wrong, given the count of each file now and the count that the list allows. */
export function faults(now, allowed) {
  const out = [];
  for (const file of new Set([...now.keys(), ...allowed.keys()])) {
    const has = now.get(file) ?? 0, may = allowed.get(file) ?? 0;
    if (has > may) out.push(`${file} asks for a map by name in ${has} lines, and ${may} are allowed. Add what the map has to web/src/area.ts, and ask that.`);
    if (has < may) out.push(`${file} asks in ${has} lines now, and the list still allows ${may}. Run: node tools/map-names-check.mjs --write`);
  }
  return out;
}
const sum = counts => [...counts.values()].reduce((a, b) => a + b, 0);
const read = text => new Map(text.split('\n').filter(line => line && !line.startsWith('#')).map(line => { const [file, count] = line.split('\t'); assert.ok(file && /^[1-9]\d*$/.test(count), `${list}: ${line}`); return [file, Number(count)]; }));

// The reader knows a question from data.
for (const text of ["AREA.id === 'mabou'", "'judique' != area", "a = b.area !== ('westbay' as const)", "switch (x) { case 'porthood': y(); }", "['mabou', 'glencoe'].includes(id)", "new Set(['mabou']).has(id)",
  "({ mabou: 1, judique: 2 })[id]", "/^(mabou|judique)$/.test(id)", 'area === `pointtupper`', "id.startsWith('mabou')", "const HOME = 'mabou'; if (area === HOME) go()"]) assert.equal(questions(text).size, 1, 'a question: ' + text);
for (const text of ["const tower = { areas: ['mabou'], id: 'mabou' }", "const NOTES = { mabou: 'x' }; NOTES[id]", "place('porthood', 'dock')", "// AREA.id === 'mabou'", "say(\"AREA.id === 'mabou'\")", "AREA.mabouMain", "/mabou (rail )?trail/i.test(road)",
  "params.get('mabou') !== '0'", "style === 'poster'"]) assert.equal(questions(text).size, 0, 'not a question: ' + text);
assert.equal(questions("a === 'mabou' || a === 'judique';\nb === 'mabou';").size, 2, 'lines are counted, not names');
// The list can only get shorter.
const two = new Map([['a.ts', 2]]);
assert.equal(faults(two, two).length, 0); assert.match(faults(new Map([['a.ts', 3]]), two)[0], /area\.ts/); assert.match(faults(new Map([['b.ts', 1], ['a.ts', 2]]), two)[0], /^b\.ts/); assert.match(faults(new Map(), two)[0], /--write/);

const files = readdirSync(src, { recursive: true }).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && f !== 'area.ts').sort(), found = new Map();
for (const file of files) { const lines = questions(readFileSync(src + file, 'utf8')); if (lines.size) found.set(file, lines); }
const now = new Map([...found].map(([file, lines]) => [file, lines.size]));
let allowed; try { allowed = read(readFileSync(root + list, 'utf8')); } catch (error) { if (error.code !== 'ENOENT' || !process.argv.includes('--write')) throw error; }
if (process.argv.includes('--write')) {
  if (allowed && sum(now) > sum(allowed)) { console.error(`The list would grow from ${sum(allowed)} to ${sum(now)} lines. Use web/src/area.ts instead.`); process.exit(1); }
  writeFileSync(root + list, `# Lines that ask for a map by name, for each file in web/src. tools/map-names-check.mjs reads and writes this.\n# It may only get shorter.\n${[...now].map(row => row.join('\t')).join('\n')}\n`);
  console.log(`${list}: ${sum(now)} lines in ${now.size} files.`);
} else {
  const wrong = faults(now, allowed);
  for (const fault of wrong) { console.error(fault); for (const [line, text] of found.get(fault.split(' ')[0]) ?? []) console.error(`  web/src/${fault.split(' ')[0]}:${line}  ${text}`); }
  // A branch may move such a line to another file. It may not have more of them than where it started.
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let before = null; try { before = sum(read(git('show', `${git('merge-base', 'HEAD', 'origin/main').trim()}:${list}`))); } catch { console.log('No older list to compare with.'); }
  if (before !== null && sum(allowed) > before) { wrong.push('longer'); console.error(`${list} allows ${sum(allowed)} lines, and it allowed ${before} where this branch began. It may only get shorter.`); }
  if (wrong.length) process.exit(1);
  console.log(`PASS: ${sum(now)} lines in ${now.size} files still ask for a map by name${before !== null && before > sum(now) ? `, ${before - sum(now)} fewer than before` : ''}. No file asks more than it may.`);
}
