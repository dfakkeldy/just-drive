// Shared code must not ask which map it is on. web/src/area.ts says what each map has, and the rest asks that list.
//   node tools/map-names-check.mjs           fails when a file asks for a map by name more often than map-names.tsv allows
//   node tools/map-names-check.mjs --write   makes the list shorter after you have moved a question into area.ts
// A question is a comparison, a case, or a search in a list of maps: `AREA.id === 'mabou'`. Data that says where a thing
// stands (`areas: ['mabou']`) and a table with a row for each map are not questions.
// The list may not grow past the one where a branch began. On main itself that is no test: there the pull request's run is.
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
    if (ts.isCallExpression(n) && n.expression.getText() === 'area') { assert.ok(n.arguments[0] && ts.isStringLiteralLike(n.arguments[0]), 'write the id of a map in full: ' + n.getText()); ids.add(n.arguments[0].text); }
    ts.forEachChild(n, walk);
  };
  walk(parse(text));
  return ids;
}
const ids = maps(readFileSync(src + 'area.ts', 'utf8'));
assert.ok(ids.size >= 7 && ids.has('mabou') && ids.has('judique'), 'the maps are read from area.ts: ' + [...ids]);

const EQUAL = new Set([K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken]);
const SEARCH = new Set(['includes', 'has', 'indexOf', 'some', 'find', 'every']);
/** Every place in a file that asks for a map by name. */
export function questions(text) {
  const file = parse(text), found = [], named = new Set(), lists = new Set();
  const bare = n => { while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n))) n = n.expression; return n; };
  const isMap = n => { n = bare(n); return !!n && (ts.isStringLiteralLike(n) && ids.has(n.text) || ts.isIdentifier(n) && named.has(n.text)); };
  /** A list or a set that holds nothing but maps. */
  const allMaps = n => { n = bare(n); return !!n && (ts.isArrayLiteralExpression(n) ? n.elements.length > 0 && n.elements.every(isMap) : ts.isNewExpression(n) && !!n.arguments?.length && n.arguments.every(allMaps)); };
  /** A list, a set or a table of maps: written out on the spot, or a list with a name. */
  const holds = n => {
    n = bare(n);
    return !!n && (ts.isArrayLiteralExpression(n) ? n.elements.some(isMap) : ts.isNewExpression(n) ? (n.arguments ?? []).some(holds)
      : ts.isIdentifier(n) ? lists.has(n.text) : ts.isObjectLiteralExpression(n) && n.properties.some(p => p.name && ids.has(p.name.text)));
  };
  const names = n => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.parent.flags & ts.NodeFlags.Const) { if (isMap(n.initializer)) named.add(n.name.text); else if (allMaps(n.initializer)) lists.add(n.name.text); }
    ts.forEachChild(n, names);
  };
  names(file);
  // `part.kind === 'fixture'` is about a kind of thing. The word is also a map.
  const kind = n => { n = bare(n); return ['kind', 'type'].includes(ts.isPropertyAccessExpression(n) ? n.name.text : ts.isIdentifier(n) ? n.text : ''); };
  const walk = n => {
    const asks = ts.isBinaryExpression(n) ? EQUAL.has(n.operatorToken.kind) && (isMap(n.left) && !kind(n.right) || isMap(n.right) && !kind(n.left))
      : ts.isCaseClause(n) ? isMap(n.expression) && !kind(n.parent.parent.expression)
      : ts.isCallExpression(n) ? ts.isPropertyAccessExpression(n.expression) && (SEARCH.has(n.expression.name.text) && holds(n.expression.expression) || n.expression.name.text === 'startsWith' && n.arguments.some(isMap))
      : ts.isElementAccessExpression(n) ? holds(n.expression)
      // A pattern made of map names only. A road called Mabou in a longer pattern is not a map.
      : n.kind === K.RegularExpressionLiteral && [...ids].some(id => n.text.includes(id)) && !n.text.replace(new RegExp([...ids].join('|'), 'g'), '').replace(/[/^$()|?:i]/g, '');
    if (asks) found.push({ line: file.getLineAndCharacterOfPosition(n.getStart()).line + 1, text: n.getText().split('\n')[0].slice(0, 90) });
    ts.forEachChild(n, walk);
  };
  walk(file);
  return found;
}

/** Files that ask more often than they may, and files that ask less often now. */
export function compare(now, allowed) {
  const more = [], fewer = [];
  for (const file of new Set([...now.keys(), ...allowed.keys()])) { const has = now.get(file) ?? 0, may = allowed.get(file) ?? 0; if (has > may) more.push({ file, has, may }); if (has < may) fewer.push({ file, has, may }); }
  return { more, fewer };
}
const sum = counts => [...counts.values()].reduce((a, b) => a + b, 0);
/** With `torn`, a list that git could not merge: the larger count of each file. */
function read(text, torn = false) {
  const counts = new Map();
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#') || torn && /^(<{7}|={7}|>{7}|\|{7})/.test(line)) continue;
    const [file, count] = line.split('\t');
    assert.ok(file && /^[1-9]\d*$/.test(count), `${list} cannot be read at "${line}". Run: node tools/map-names-check.mjs --write`);
    counts.set(file, Math.max(Number(count), counts.get(file) ?? 0));
  }
  return counts;
}

// The reader knows a question from data.
assert.deepEqual([...maps("const area = (id: string) => id; [area('one', 'One'), area(\"st-peters\", \"St. Peter's\")]")], ['one', 'st-peters']);
assert.throws(() => maps("area(name, 'One')"), /in full/);
for (const text of ["AREA.id === 'mabou'", "'judique' != area", "a = b.area !== ('westbay' as const)", "switch (x) { case 'porthood': y(); }", "['mabou', 'glencoe'].includes(id)", "new Set(['mabou']).has(id)",
  "({ mabou: 1, judique: 2 })[id]", "/^(mabou|judique)$/.test(id)", 'area === `pointtupper`', "id.startsWith('mabou')", "const HOME = 'mabou'; if (area === HOME) go()",
  "const WET: ReadonlySet<string> = new Set(['mabou', 'judique']); WET.has(id)", "const WET = ['mabou', 'judique'] as const; WET.includes(id)"]) assert.equal(questions(text).length, 1, 'a question: ' + text);
for (const text of ["const tower = { areas: ['mabou'], id: 'mabou' }", "const NOTES = { mabou: 'x' }; NOTES[id]", "place('porthood', 'dock')", "// AREA.id === 'mabou'", "say(\"AREA.id === 'mabou'\")", "AREA.mabouMain", "/mabou (rail )?trail/i.test(road)",
  "params.get('mabou') !== '0'", "style === 'poster'", "part.kind === 'fixture'", "const SHIFTS = ['mabou', 'long', 'short']; SHIFTS.includes(shift)", "const WET = new Set(['mabou']); for (const id of WET) go(id)"]) assert.equal(questions(text).length, 0, 'not a question: ' + text);
assert.equal(questions("a === 'mabou' || a === 'judique';\nb === 'mabou';").length, 3, 'each question counts, also two on one line');
// The list can only get shorter.
const two = new Map([['a.ts', 2]]);
assert.deepEqual(compare(two, two), { more: [], fewer: [] }); assert.equal(compare(new Map([['a.ts', 3]]), two).more[0].file, 'a.ts'); assert.equal(compare(new Map([['b.ts', 1], ['a.ts', 2]]), two).more[0].file, 'b.ts'); assert.equal(compare(new Map(), two).fewer[0].has, 0);
assert.deepEqual([...read('# x\na.ts\t2\n<<<<<<< HEAD\nb.ts\t3\n=======\nb.ts\t4\n>>>>>>> main\n', true)], [['a.ts', 2], ['b.ts', 4]]); assert.throws(() => read('<<<<<<< HEAD\nb.ts\t3\n'), /--write/);

const found = new Map();
for (const file of readdirSync(src, { recursive: true }).filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts') && f !== 'area.ts').sort()) { const asked = questions(readFileSync(src + file, 'utf8')); if (asked.length) found.set(file, asked); }
const now = new Map([...found].map(([file, asked]) => [file, asked.length])), write = process.argv.includes('--write');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
const stop = text => { console.error(text); process.exit(1); };
let base; try { base = git('merge-base', 'HEAD', 'origin/main').trim(); } catch { stop('This check compares with origin/main, and it is not here. Run: git fetch origin'); }
let before = null; try { before = sum(read(git('show', `${base}:${list}`))); } catch { console.log('There was no list yet where this branch began.'); }
if (write) {
  let old = null; try { old = sum(read(readFileSync(root + list, 'utf8'), true)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const may = Math.min(before ?? Infinity, old ?? Infinity);
  if (sum(now) > may) stop(`The list would grow from ${may} to ${sum(now)}. Use web/src/area.ts instead.`);
  writeFileSync(root + list, `# How often each file in web/src asks for a map by name. tools/map-names-check.mjs reads and writes this.\n# It may only get shorter.\n${[...now].map(row => row.join('\t')).join('\n')}\n`);
  console.log(`${list}: ${sum(now)} questions in ${now.size} files.`);
} else {
  let allowed; try { allowed = read(readFileSync(root + list, 'utf8')); } catch (error) { stop(error.message); }
  const { more, fewer } = compare(now, allowed);
  for (const { file, has, may } of more) {
    console.error(`web/src/${file} asks for a map by name ${has} times, and ${may} is allowed. Say what the map has in web/src/area.ts, and ask that. If data names its own map, compare it with AREA.id.`);
    // Show the questions that this branch brought, if there are any.
    let old = []; try { old = questions(git('show', `${base}:web/src/${file}`)).map(q => q.text); } catch { /* a new file */ }
    const fresh = found.get(file).filter(q => { const at = old.indexOf(q.text); if (at >= 0) old.splice(at, 1); return at < 0; });
    for (const { line, text } of fresh.length ? fresh : found.get(file)) console.error(`  web/src/${file}:${line}  ${text}`);
  }
  const longer = before !== null && sum(allowed) > before;
  if (longer) console.error(`${list} allows ${sum(allowed)} questions, and it allowed ${before} where this branch began. It may only get shorter.`);
  if (more.length || longer) process.exit(1);
  // Not a fault: two branches that each took a question out of one file merge to a list that is one too long.
  if (fewer.length) console.log(`The list can be shorter for ${fewer.map(f => f.file).join(', ')}. Run: node tools/map-names-check.mjs --write`);
  console.log(`PASS: ${sum(now)} questions in ${now.size} files still name a map. No file asks more often than it may.`);
}
