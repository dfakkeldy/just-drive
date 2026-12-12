// Pure Node rules + in-memory mutation check for web/src/judique-counter-rules.ts.
// Run: node tools/run-node-check.mjs tools/judique-counter-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import { JUDIQUE_ROUTE_ROADS } from '../web/src/route.ts';
import { VILLAGE_PLACES } from '../web/src/judique-village-site.ts';

const root = process.env.MMM_ROOT ?? process.cwd();
const rulesSource = readFileSync(`${root}/web/src/judique-counter-rules.ts`, 'utf8');
const interiorSource = readFileSync(`${root}/web/src/interior-judique-counter.ts`, 'utf8');
const checkSource = readFileSync(`${root}/tools/judique-counter-check.mjs`, 'utf8');
const browserSource = readFileSync(`${root}/tools/judique-mail-browser.mjs`, 'utf8');
const mainSource = readFileSync(`${root}/web/src/main.ts`, 'utf8');
const villageSource = readFileSync(`${root}/web/src/judique-village.ts`, 'utf8');

async function load(text) {
  const { outputFiles } = await build({
    stdin: { contents: text, resolveDir: `${root}/web/src`, loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
}

// Encoded deny-list pattern so no literal real postal service brand names appear in source or tests.
const FORBIDDEN_MARKS = new RegExp(
  Buffer.from('XGIoY2FuYWRhXHMqcG9zdHxwb3N0ZXNccypjYW5hZGF8cm95YWxccyptYWlsfHVzcHN8cHVyb2xhdG9yfGZlZGV4fHVwcylcYg==', 'base64').toString('utf8'),
  'i',
);
const FORBIDDEN_FIGHT = /\b(punch|fight|brawl|slap|fist|attack)\b/i;
const CIVIC_ADDRESS = /\b\d{2,5}\s+(highway|route|road|rd|lane|ave|street)\b/i;

function verify(m) {
  // 1. Privacy, branding and low-pressure tone guards (across app code and test files)
  assert.equal(m.JUDIQUE_STORE_NAME, 'Wayne’s', 'approved store name');
  assert.equal(m.JUDIQUE_COUNTER_TITLE, 'Wayne’s · Mail Counter', 'approved counter title');
  assert.equal(m.JUDIQUE_COUNTER_DOOR_ID, 'judique-counter');
  assert.ok(m.JUDIQUE_COUNTER_DOOR_RADIUS >= 10 && m.JUDIQUE_COUNTER_DOOR_RADIUS <= 20, 'door radius sensible');
  for (const [name, src] of [
    ['judique-counter-rules.ts', rulesSource],
    ['interior-judique-counter.ts', interiorSource],
    ['judique-village.ts', villageSource],
    ['judique-counter-check.mjs', checkSource],
    ['judique-mail-browser.mjs', browserSource],
  ]) {
    assert.doesNotMatch(src, FORBIDDEN_MARKS, `${name} contains no real postal service names`);
  }
  for (const [name, src] of [
    ['judique-counter-rules.ts', rulesSource],
    ['interior-judique-counter.ts', interiorSource],
    ['judique-village.ts', villageSource],
    ['judique-mail-browser.mjs', browserSource],
  ]) {
    assert.doesNotMatch(src, /Judique General Store/i, `${name} does not use old invented store name`);
  }
  for (const [name, src] of [['judique-counter-rules.ts', rulesSource], ['interior-judique-counter.ts', interiorSource]]) {
    assert.doesNotMatch(src, FORBIDDEN_FIGHT, `${name} stays low-pressure with no fighting`);
    assert.doesNotMatch(src, CIVIC_ADDRESS, `${name} contains no civic numbers`);
  }

  // 2. Real Judique roads only in the invented walk-in pool
  const realRoads = new Set(JUDIQUE_ROUTE_ROADS);
  assert.ok(m.COUNTER_POOL.length >= 6, `at least 6 walk-in complaint templates (got ${m.COUNTER_POOL.length})`);
  const seenIds = new Set();
  for (const item of m.COUNTER_POOL) {
    assert.ok(!seenIds.has(item.id), `unique template id ${item.id}`);
    seenIds.add(item.id);
    assert.ok(realRoads.has(item.roadNote), `roadNote "${item.roadNote}" is a real Judique road`);
    assert.equal(item.replies.length, 3, `${item.id} has 3 clerk replies`);
    assert.doesNotMatch(item.line, CIVIC_ADDRESS, `${item.id} has no civic address`);
    for (const r of item.replies) {
      assert.ok(r.label.length >= 10 && r.reaction.length >= 10, `${item.id} reply non-empty`);
    }
  }

  // 3. Door placement in front of VILLAGE_PLACES.store and beside Highway 19
  const sampleVillage = [617107.2, 5081472.6];
  const doorAtStoreOrigin = m.counterDoorWorld(sampleVillage);
  const distFromStore = Math.hypot(doorAtStoreOrigin.x, doorAtStoreOrigin.z);
  assert.ok(distFromStore > 10 && distFromStore < 20, `door is in front of store (${distFromStore.toFixed(2)} m)`);

  const judiqueDir = existsSync(`${root}/data/baked/areas/judique/manifest.json`)
    ? `${root}/data/baked/areas/judique` : null;
  if (judiqueDir) {
    const manifest = JSON.parse(readFileSync(`${judiqueDir}/manifest.json`, 'utf8'));
    const roads = JSON.parse(readFileSync(`${judiqueDir}/roads.json`, 'utf8'));
    const doorW = m.counterDoorWorld(manifest.village);
    const doorE = manifest.village[0] + doorW.x;
    const doorN = manifest.village[1] - doorW.z;
    const storeDist = Math.hypot(doorE - VILLAGE_PLACES.store.e, doorN - VILLAGE_PLACES.store.n);
    assert.ok(storeDist > 12 && storeDist < 17, `door offset from store centre (${storeDist.toFixed(2)} m)`);
    // Closest point on Highway 19 should be within 8 m so pulling over triggers the door reliably
    let minHwy19 = Infinity;
    for (const r of roads.roads) {
      if (r.name !== 'Highway 19') continue;
      const pts = r.pts ?? [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((doorE - ax) * dx + (doorN - ay) * dy) / len2)) : 0;
        const d = Math.hypot(doorE - (ax + t * dx), doorN - (ay + t * dy));
        if (d < minHwy19) minHwy19 = d;
      }
    }
    assert.ok(minHwy19 < 8, `door within 8 m of Highway 19 (got ${minHwy19.toFixed(2)} m)`);
  }

  // 4. Enablement gate: modern Judique mail host only (never Just Drive, never 1884, never other areas)
  assert.equal(m.counterEnabled('judique', true, 'mail', true, new URLSearchParams('')), true, 'enabled in Judique mail mode');
  assert.equal(m.counterEnabled('judique', true, 'mail', false, new URLSearchParams('interior=judique-counter')), true, 'deep link works on mail host');
  assert.equal(m.counterEnabled('judique', true, 'mail', false, new URLSearchParams('')), false, 'quiet in plain Judique explore');
  assert.equal(m.counterEnabled('judique', true, 'just', true, new URLSearchParams('interior=judique-counter')), false, 'never enabled on Just Drive');
  assert.equal(m.counterEnabled('judique', false, 'mail', true, new URLSearchParams('interior=judique-counter')), false, 'never enabled in 1884');
  for (const other of ['mabou', 'porthood', 'pointtupper', 'westbay', 'cansocauseway']) {
    assert.equal(m.counterEnabled(other, true, 'mail', true, new URLSearchParams('interior=judique-counter')), false, `never enabled in ${other}`);
  }

  // 5. Visitor selection: zero shift complaints, partial shift complaints, and capped >3 shift complaints
  const poolOnlyA = m.selectCounterVisitors(3, [], 3);
  const poolOnlyB = m.selectCounterVisitors(3, [], 3);
  assert.equal(poolOnlyA.length, 3);
  assert.deepEqual(poolOnlyA.map(v => v.id), poolOnlyB.map(v => v.id), 'seeded deterministically by day');
  assert.equal(new Set(poolOnlyA.map(v => v.id)).size, 3, 'three distinct walk-in visitors');
  assert.ok(poolOnlyA.every(v => !v.fromShift), 'all visitors from pool when shift had no complaints');

  const mixed = m.selectCounterVisitors(4, [
    { kind: 'lawnDamage', customer: 'a customer on Hillsdale Road who would like it noted', line: 'Two fresh tire marks across the clover.' },
    { kind: 'boxDown', customer: 'a customer on Judique Flyer Trail who would like it noted', line: 'The mailbox post is pointing at the bay.' },
  ], 3);
  assert.equal(mixed.length, 3);
  assert.equal(mixed[0].fromShift, true);
  assert.equal(mixed[0].customer, 'a customer on Hillsdale Road who would like it noted', 'approved Judique road label preserved');
  assert.equal(mixed[1].fromShift, true);
  assert.equal(mixed[1].customer, m.GENERIC_SHIFT_CUSTOMER, 'trail/non-road label replaced with generic Judique label');
  assert.equal(mixed[2].fromShift, false);
  assert.equal(mixed[0].line, 'Two fresh tire marks across the clover.');
  // Partial-match and punctuated trail names must also be rejected; generic shift descriptions stay intact.
  assert.equal(m.sanitizeShiftCustomer('a customer on Highway 19 Trail who would like it noted'), m.GENERIC_SHIFT_CUSTOMER, 'partial road match rejected');
  assert.equal(m.sanitizeShiftCustomer('a customer on Highway 19, Trail who would like it noted'), m.GENERIC_SHIFT_CUSTOMER, 'punctuated partial road match rejected');
  assert.equal(m.sanitizeShiftCustomer('a customer on Highway 19 who would like it noted'), 'a customer on Highway 19 who would like it noted', 'exact Highway 19 preserved');
  assert.equal(m.sanitizeShiftCustomer('the customer behind the hedge'), 'the customer behind the hedge', 'standard generic shift label preserved');

  const capped = m.selectCounterVisitors(2, [
    { kind: 'missing', customer: 'Customer A', line: 'Line 1' },
    { kind: 'wet', customer: 'Customer B', line: 'Line 2' },
    { kind: 'late', customer: 'Customer C', line: 'Line 3' },
    { kind: 'boxDown', customer: 'Customer D', line: 'Line 4' },
  ], 3);
  assert.equal(capped.length, 3, 'capped at 3 walk-in visitors');
  assert.ok(capped.every(v => v.fromShift));

  // 6. Full CounterSession state machine walkthrough
  const s = new m.CounterSession(1, [
    { kind: 'missing', customer: 'A customer on Shore Road', line: 'My parcel took the scenic route.' },
  ]);
  assert.equal(s.phase, 'intro');
  assert.equal(s.visitors.length, 3);
  assert.equal(s.handled, 0);
  assert.equal(s.stampsSold, 0);
  assert.equal(s.choose(0), false, 'cannot choose during intro');

  // Open counter -> visitor 1 walks in
  s.advance();
  assert.equal(s.phase, 'entering');
  assert.equal(s.index, 0);
  assert.equal(s.walkT, 0);
  assert.equal(s.choices.length, 0, 'no reply choices while visitor is walking in');
  assert.equal(s.choose(0), false, 'cannot choose while visitor is walking in');
  for (let i = 0; i < 4; i++) s.update(0.1);
  assert.ok(s.walkT > 0 && s.walkT < 1, `walk progresses (${s.walkT})`);
  for (let i = 0; i < 10; i++) s.update(0.1);
  assert.equal(s.phase, 'complaint', 'walk-in finishes at complaint');
  assert.equal(s.choices.length, 3);

  // Pick a reply that sells stamps vs one that does not
  const stampChoice = s.choices.findIndex(c => c.boughtStamps);
  assert.ok(stampChoice >= 0, 'at least one stamp-selling reply exists');
  assert.equal(s.choose(stampChoice), true);
  assert.equal(s.phase, 'reaction');
  assert.equal(s.handled, 1);
  assert.equal(s.stampsSold, 1);
  assert.ok(s.reactionLine.length > 10);

  // Advance -> leaving -> next visitor (test advance() skip-walk shortcut too)
  s.advance();
  assert.equal(s.phase, 'leaving');
  s.advance(); // skips leaving walk straight to next visitor entering
  assert.equal(s.phase, 'entering');
  assert.equal(s.index, 1);
  s.advance(); // skips entering walk straight to complaint
  assert.equal(s.phase, 'complaint');

  const noStampChoice = s.choices.findIndex(c => !c.boughtStamps);
  assert.ok(noStampChoice >= 0, 'at least one non-stamp reply exists');
  assert.equal(s.choose(noStampChoice), true);
  assert.equal(s.handled, 2);
  assert.equal(s.stampsSold, 1, 'non-stamp reply keeps stampsSold unchanged');

  // Finish visitor 2 and visitor 3 to summary -> done
  s.advance(); // leaving visitor 2
  for (let i = 0; i < 10; i++) s.update(0.1); // finishes leaving -> visitor 3 entering
  assert.equal(s.phase, 'entering');
  assert.equal(s.index, 2);
  s.advance();
  assert.equal(s.phase, 'complaint');
  assert.equal(s.choose(0), true);
  assert.equal(s.handled, 3);
  s.advance(); // leaving visitor 3
  for (let i = 0; i < 10; i++) s.update(0.1); // finishes leaving -> summary
  assert.equal(s.phase, 'summary');
  assert.match(s.summaryLine, /3 walk-in complaints heard/);
  assert.match(s.summaryLine, /stamp/i);
  s.advance();
  assert.equal(s.phase, 'done');
  assert.equal(s.skipped, false);

  // Skip exits cleanly at any point
  const skipped = new m.CounterSession(2, []);
  assert.match(skipped.clerkPrompt, /behind the mail counter at Wayne’s\./, 'quiet intro prompt names Wayne’s naturally');
  skipped.advance();
  skipped.skip();
  assert.equal(skipped.phase, 'done');
  assert.equal(skipped.skipped, true);

  // 7. main.ts wiring invariants: non-shift door set, shift report button, isolation guard, and one-at-a-time prompt coordination
  assert.match(mainSource, /DEPOT_DOORS\s*=\s*new Set\([^)]*JUDIQUE_COUNTER_DOOR_ID/, 'judique-counter registered in non-shift door set');
  assert.match(mainSource, /id:\s*'storeCounterButton'/, 'shift report exposes Judique store counter button');
  assert.match(mainSource, /async function openJudiqueCounter\([\s\S]{0,160}!counterEnabled\(/, 'openJudiqueCounter enforces counterEnabled isolation');
  assert.match(mainSource, /interiors\.update\([^\n]*mailMode \|\| !churchParcel\?\.promptVisible/, 'Just Drive / Explore shows church parcel prompt before store door');
  assert.match(mainSource, /churchParcel\?\.update\([^\n]*mailMode && !!interiors\.promptVisible/, 'Mail mode shows store counter door before church parcel prompt');
}

const clean = await load(rulesSource);
verify(clean);
console.log('PASS judique-counter-check: privacy, door geometry, gates, session state machine and wiring');

if (process.argv.includes('--mutations')) {
  const mutants = [
    ['wrong store name', "export const JUDIQUE_STORE_NAME = 'Wayne’s';", "export const JUDIQUE_STORE_NAME = 'Other Store';"],
    ['enable on Just Drive', "if (areaId !== 'judique' || !modern || siteBrand === 'just') return false;", "if (areaId !== 'judique' || !modern) return false;"],
    ['enable in all areas', "if (areaId !== 'judique' || !modern || siteBrand === 'just') return false;", "if (!modern || siteBrand === 'just') return false;"],
    ['wrong door offset', 'Object.freeze([14.5, 0.4])', 'Object.freeze([0, 0])'],
    ['skip trail sanitization', 'customer: sanitizeShiftCustomer(c.customer),', 'customer: c.customer,'],
    ['allow partial road match', 'if (roadMatch && APPROVED_JUDIQUE_ROADS.has(roadMatch[1].trim().toLowerCase())) return clean;', 'if (roadMatch && [...APPROVED_JUDIQUE_ROADS].some(r => roadMatch[1].toLowerCase().includes(r))) return clean;'],
    ['ignore shift complaints', 'const usedShift = shiftComplaints.slice(0, count);', 'const usedShift: readonly CounterComplaintInput[] = [];'],
    ['never cap visitors at 3', 'const usedShift = shiftComplaints.slice(0, count);', 'const usedShift = shiftComplaints.slice();'],
    ['never count stamps sold', 'if (pick.boughtStamps) this.stampsSold++;', 'if (false && pick.boughtStamps) this.stampsSold++;'],
    ['broken skip', "    this.skipped = true;\n    this.phase = 'done';", "    this.skipped = true;\n    this.phase = 'summary';"],
    ['expose choices while entering', "if (this.phase !== 'complaint') return [];", "if (this.phase === 'done') return [];"],
  ];
  for (const [name, target, replacement] of mutants) {
    assert.ok(rulesSource.includes(target), `mutant anchor missing: ${name}`);
    const mutated = rulesSource.replace(target, replacement);
    let killed = false;
    try {
      const mod = await load(mutated);
      verify(mod);
    } catch {
      killed = true;
    }
    assert.equal(killed, true, `mutant survived: ${name}`);
  }
  console.log(`PASS judique-counter-check mutations: ${mutants.length}/${mutants.length} killed`);
}
