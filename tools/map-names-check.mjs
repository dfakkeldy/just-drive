// Shared code must not ask which map it is on. web/src/area.ts says what each map has, and the rest asks that list.
//   node tools/map-names-check.mjs           fails when a file asks for a map by name more often than map-names.tsv allows
//   node tools/map-names-check.mjs --write   makes the list shorter after you have moved a question into area.ts
// A question is a comparison, a case, or a search in a list of maps: `AREA.id === 'mabou'`. Data that says where a thing
// stands (`areas: ['mabou']`) and a table with a row for each map are not questions.
// A branch may not ask more often than the code it began from, whatever the list says. Main has no such test of its own, so
// the run on the pull request is the one that counts.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), src = root + 'web/src/', list = 'tools/map-names.tsv';
const ts = createRequire(root + 'web/package.json')('typescript'), K = ts.SyntaxKind;
const parse = text => ts.createSourceFile('x.ts', text, ts.ScriptTarget.Latest, true);
/** The maps: the first value of each area(…) call. */
export function maps(text) {
  const ids = new Set();
  const walk = n => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'area') { if (!n.arguments[0] || !ts.isStringLiteralLike(n.arguments[0])) throw Error('Write the id of a map in full in area.ts: ' + n.getText()); ids.add(n.arguments[0].text); }
    ts.forEachChild(n, walk);
  };
  walk(parse(text));
  return ids;
}
const ids = maps(readFileSync(src + 'area.ts', 'utf8'));
assert.ok(ids.size >= 7 && ids.has('mabou') && ids.has('judique'), 'the maps are read from area.ts: ' + [...ids]);

const EQUAL = new Set([K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken]);
const SEARCH = new Set(['includes', 'has', 'indexOf', 'some', 'find', 'every']);
/** Words that are a map and also a kind of thing: `part.kind === 'fixture'` is no question. */
const WORDS = new Set(['fixture']);
/** Every place in a file that asks for a map by name. `shared` has the lists of maps that other files export. */
export function questions(text, shared = new Set()) {
  const file = parse(text), found = [], named = new Set(), lists = new Set(), exported = [];
  const bare = n => { while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n))) n = n.expression; return n; };
  const isMap = n => { n = bare(n); return !!n && (ts.isStringLiteralLike(n) && ids.has(n.text) || ts.isIdentifier(n) && named.has(n.text)); };
  /** A list or a set that holds nothing but maps. */
  const allMaps = n => {
    n = bare(n);
    return !!n && (ts.isIdentifier(n) ? lists.has(n.text) : ts.isArrayLiteralExpression(n) ? n.elements.length > 0 && n.elements.every(isMap)
      : (ts.isNewExpression(n) || ts.isCallExpression(n) && n.expression.getText() === 'Object.freeze') && !!n.arguments?.length && n.arguments.every(allMaps));
  };
  /** A list, a set or a table of maps: written out on the spot, or a list with a name. */
  const holds = n => {
    n = bare(n);
    return !!n && (ts.isArrayLiteralExpression(n) ? n.elements.some(isMap) : ts.isNewExpression(n) ? (n.arguments ?? []).some(holds)
      : ts.isIdentifier(n) ? lists.has(n.text) : ts.isObjectLiteralExpression(n) && n.properties.some(p => p.name && ids.has(p.name.text)));
  };
  const names = n => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.parent.flags & ts.NodeFlags.Const) {
      const to = isMap(n.initializer) ? named : allMaps(n.initializer) ? lists : null;
      if (to) { to.add(n.name.text); if (to === lists && n.parent.parent.modifiers?.some(m => m.kind === K.ExportKeyword)) exported.push(n.name.text); }
    }
    if (ts.isImportSpecifier(n) && shared.has((n.propertyName ?? n.name).text)) lists.add(n.name.text);
    ts.forEachChild(n, names);
  };
  names(file);
  const isKind = n => { n = bare(n); return ['kind', 'type'].includes(ts.isPropertyAccessExpression(n) ? n.name.text : ts.isIdentifier(n) ? n.text : ''); };
  const asked = (map, of) => isMap(map) && !(WORDS.has(bare(map).text) && isKind(of));
  const walk = n => {
    const asks = ts.isBinaryExpression(n) ? EQUAL.has(n.operatorToken.kind) && (asked(n.left, n.right) || asked(n.right, n.left))
      : ts.isCaseClause(n) ? asked(n.expression, n.parent.parent.expression)
      : ts.isCallExpression(n) ? ts.isPropertyAccessExpression(n.expression) && (SEARCH.has(n.expression.name.text) && holds(n.expression.expression) || n.expression.name.text === 'startsWith' && n.arguments.some(isMap))
      : ts.isElementAccessExpression(n) ? holds(n.expression)
      // A pattern made of map names only. A road called Mabou in a longer pattern is not a map.
      : n.kind === K.RegularExpressionLiteral && [...ids].some(id => n.text.includes(id)) && !n.text.replace(new RegExp([...ids].join('|'), 'g'), '').replace(/[/^$()|?:i]/g, '');
    if (asks) found.push({ line: file.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: n.getText().split('\n')[0].slice(0, 90) });
    ts.forEachChild(n, walk);
  };
  walk(file);
  return Object.assign(found, { exported });
}
/** The questions of each file that has one. `files` has a name and a text for each. */
export function ask(files) {
  const shared = new Set(files.flatMap(([, text]) => questions(text).exported));
  return new Map(files.map(([name, text]) => [name, questions(text, shared)]).filter(([, asked]) => asked.length));
}

/** What is wrong with the counts of now, given the list and the counts where the branch began. */
export function judge(now, allowed, before) {
  const files = [...new Set([...now.keys(), ...allowed.keys()])], at = (counts, file) => counts.get(file) ?? 0;
  return {
    grown: sum(now) > sum(before), more: files.filter(f => at(now, f) > at(allowed, f)),
    // This branch took questions out and did not write the list.
    unwritten: files.filter(f => at(now, f) < at(allowed, f) && at(now, f) < at(before, f)),
    // Not a fault of this branch. Two branches that each took a question out of one file merge to a list that is one too long.
    slack: files.filter(f => at(now, f) < at(allowed, f) && at(now, f) >= at(before, f)),
  };
}
const sum = counts => [...counts.values()].reduce((a, b) => a + b, 0), count = asked => new Map([...asked].map(([file, all]) => [file, all.length]));
function read(text) {
  return new Map(text.split('\n').filter(line => line && !line.startsWith('#')).map(line => {
    const [file, n] = line.split('\t');
    if (!file || !/^[1-9]\d*$/.test(n)) throw Error(`${list} cannot be read at "${line}". Run: node tools/map-names-check.mjs --write`);
    return [file, Number(n)];
  }));
}

// The reader knows a question from data.
assert.deepEqual([...maps("const area = (id: string) => id; [area('one', 'One'), area(\"st-peters\", \"St. Peter's\")]")], ['one', 'st-peters']);
assert.throws(() => maps("area(name, 'One')"), /in full/);
for (const text of ["AREA.id === 'mabou'", "'judique' != area", "a = b.area !== ('westbay' as const)", "switch (x) { case 'porthood': y(); }", "['mabou', 'glencoe'].includes(id)", "new Set(['mabou']).has(id)",
  "({ mabou: 1, judique: 2 })[id]", "/^(mabou|judique)$/.test(id)", 'area === `pointtupper`', "id.startsWith('mabou')", "const HOME = 'mabou'; if (area === HOME) go()",
  "where.kind === 'mabou'", "const A = ['mabou'] as const, WET = new Set(A); WET.has(id)", "const WET = Object.freeze(['mabou', 'judique']); WET.includes(id)", "const WET: ReadonlySet<string> = new Set(['mabou', 'judique']); WET.has(id)", "const WET = ['mabou', 'judique'] as const; WET.includes(id)"]) assert.equal(questions(text).length, 1, 'a question: ' + text);
for (const text of ["const tower = { areas: ['mabou'], id: 'mabou' }", "const NOTES = { mabou: 'x' }; NOTES[id]", "place('porthood', 'dock')", "// AREA.id === 'mabou'", "say(\"AREA.id === 'mabou'\")", "AREA.mabouMain", "/mabou (rail )?trail/i.test(road)",
  "params.get('mabou') !== '0'", "style === 'poster'", "part.kind === 'fixture'", "const SHIFTS = ['mabou', 'long', 'short']; SHIFTS.includes(shift)", "const WET = new Set(['mabou']); for (const id of WET) go(id)"]) assert.equal(questions(text).length, 0, 'not a question: ' + text);
assert.deepEqual([...count(ask([['a.ts', "export const WET = new Set(['mabou', 'judique']);"], ['b.ts', "import { WET as wet } from './a'; wet.has(id)"], ['c.ts', "const WET = new Map(); WET.has(id)"]]))], [['b.ts', 1]], 'a list from another file');
assert.equal(questions("a === 'mabou' || a === 'judique';\nb === 'mabou';").length, 3, 'each question counts, also two on one line');
// The list can only get shorter.
{
  const at = (a, b) => new Map(Object.entries({ 'a.ts': a, 'b.ts': b }).filter(([, n]) => n)), says = (...counts) => Object.entries(judge(...counts)).filter(([, v]) => v === true || v.length).map(([k, v]) => v === true ? k : `${k} ${v}`).join();
  assert.equal(says(at(2, 1), at(2, 1), at(2, 1)), '', 'nothing changed');
  assert.equal(says(at(3, 1), at(2, 1), at(2, 1)), 'grown,more a.ts', 'a new question');
  assert.equal(says(at(3, 1), at(3, 1), at(2, 1)), 'grown', 'and the list was made longer by hand');
  assert.equal(says(at(1, 1), at(1, 1), at(2, 1)), '', 'one less, and written');
  assert.equal(says(at(1, 1), at(2, 1), at(2, 1)), 'unwritten a.ts', 'one less, and not written');
  assert.equal(says(at(1, 2), at(1, 2), at(2, 1)), '', 'one moved to another file');
  assert.equal(says(at(1, 1), at(2, 1), at(1, 1)), 'slack a.ts', 'two good branches met on main');
  assert.equal(says(at(2, 1), at(2, 1), at(1, 1)), 'grown', 'nobody may use the slack');
  assert.throws(() => read('<<<<<<< HEAD\nb.ts\t3\n'), /--write/);
}

const stop = text => { console.error(text); process.exit(1); }, again = 'Run: node tools/map-names-check.mjs --write';
const mine = f => f.endsWith('.ts') && !f.endsWith('.d.ts') && f !== 'area.ts';
const found = ask(readdirSync(src, { recursive: true }).filter(mine).sort().map(f => [f, readFileSync(src + f, 'utf8')])), now = count(found);
const git = (args, input = '') => execFileSync('git', args, { cwd: root, input, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] });
let base; try { base = String(git(['merge-base', 'HEAD', 'origin/main'])).trim(); } catch { stop('This check compares with the place where the branch left origin/main, and git cannot find it. Run: git fetch origin (in a shallow clone: git fetch --unshallow origin)'); }
/** web/src as it was where the branch began. */
function began() {
  const names = String(git(['ls-tree', '-r', '--name-only', base, 'web/src/'])).split('\n').map(f => f.slice('web/src/'.length)).filter(mine), out = git(['cat-file', '--batch'], names.map(f => `${base}:web/src/${f}\n`).join('')), files = [];
  let at = 0;
  for (const name of names) { const end = out.indexOf(10, at), size = Number(String(out.subarray(at, end)).split(' ')[2]); files.push([name, String(out.subarray(end + 1, end + 1 + size))]); at = end + size + 2; }
  return ask(files);
}
const old = began(), before = count(old);
/** The questions that are new in a file. A question with the same words as an old one cannot be told apart, so show both. */
const fresh = file => { const times = (all, text) => (all ?? []).filter(q => q.text === text).length, all = found.get(file); return all.filter(q => times(all, q.text) > times(old.get(file), q.text)); };
const advice = 'Say what the map has in web/src/area.ts, and ask that. If data names its own map, compare it with AREA.id.';
if (process.argv.includes('--write')) {
  if (sum(now) > sum(before)) stop(`The list would grow from ${sum(before)} to ${sum(now)}. ${advice}`);
  writeFileSync(root + list, `# How often each file in web/src asks for a map by name. tools/map-names-check.mjs reads and writes this.\n# It may only get shorter.\n${[...now].map(row => row.join('\t')).join('\n')}\n`);
  console.log(`${list}: ${sum(now)} questions in ${now.size} files.`);
} else {
  let allowed; try { allowed = read(readFileSync(root + list, 'utf8')); } catch (error) { stop(error.code === 'ENOENT' ? `${list} is missing. ${again}` : error.message); }
  const { grown, more, unwritten, slack } = judge(now, allowed, before);
  if (grown) console.error(`web/src asks for a map by name ${sum(now)} times. It was ${sum(before)} where this branch began. ${advice}`);
  else if (more.length) console.error(`These questions moved to another file. ${again}`);
  for (const file of grown ? [...found.keys()] : more) for (const { line, text } of fresh(file)) console.error(`  web/src/${file}:${line}  ${text}`);
  if (unwritten.length) console.error(`There are fewer questions in ${unwritten.join(', ')} now. Make the list shorter too. ${again}`);
  if (grown || more.length || unwritten.length) process.exit(1);
  if (slack.length) console.log(`The list can be shorter for ${slack.join(', ')}. ${again}`);
  console.log(`PASS: ${sum(now)} questions in ${now.size} files still name a map${sum(before) > sum(now) ? `, ${sum(before) - sum(now)} fewer than before` : ''}.`);
}
