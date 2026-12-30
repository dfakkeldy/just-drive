#!/usr/bin/env node
// The land's canopy rules (web/src/canopy-excludes.ts): the rule list in main.ts must answer as all its rules asked in turn.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { composeCanopyRules, mapCanopyBox } from '../web/src/canopy-excludes.ts';
import { CanalLockSite } from '../web/src/canal-lock.ts';
import { CausewaySite } from '../web/src/causeway-riprap.ts';
import { FUTURE_PH, futureExcludesTree } from '../web/src/port-hastings-future-rules.ts';
import { PointTupperIndustry } from '../web/src/pt-industry.ts';
import { Stockpiles, parseStockpiles } from '../web/src/stockpiles.ts';
import { TroyTrailheadSite } from '../web/src/troy-trailhead.ts';
import { townStreets } from '../web/src/hawkesbury-streets.ts';
import { WaterTowers } from '../web/src/water-towers.ts';

const root = fileURLToPath(new URL('../', import.meta.url)), EXAG = 1.5, SEA = -0.2;
const VILLAGE = { pointtupper: [628151.016, 5052750.5], cansocauseway: [623862.811, 5056466.743], porthood: [614206.015, 5096202.736] };

// Order, overlap, early stop, missing rules and nothing to clear.
{
  const asked = [], rule = (name, boxes, answer) => ({ boxes, test: () => { asked.push(name); return answer; } });
  const far = [1000, 1000, 1010, 1010], here = [0, 0, 100, 100];
  const at = (rules, e, n) => { asked.length = 0; return [composeCanopyRules(rules)(e, n), asked.join('')]; };
  assert.deepEqual(at([rule('a', [here], false), null, rule('b', [far, here], true), rule('c', [here], true)], 50, 50), [true, 'ab'], 'rules are asked in order and stop at the first yes');
  assert.deepEqual(at([rule('a', [far], true), rule('b', [here], false)], 50, 50), [false, 'b'], 'a rule far away is not asked');
  assert.deepEqual(at([rule('a', [far], true), rule('b', [here], true)], 500, 500), [false, ''], 'land between the boxes asks nobody');
  assert.deepEqual(at([rule('a', [here], true)], 100, 100), [true, 'a'], 'the far corner of a box belongs to it');
  assert.equal(composeCanopyRules([null, null]), undefined, 'no rules');
  assert.equal(composeCanopyRules([{ boxes: [], test: () => true }]), undefined, 'no land to clear');
  assert.equal(composeCanopyRules([{ boxes: [[Infinity, Infinity, -Infinity, -Infinity]], test: () => true }]), undefined, 'an empty box');
  const many = Array.from({ length: 32 }, (_, i) => rule('x', [here], i === 31));
  assert.equal(composeCanopyRules(many)(1, 1), true, 'the 32nd rule has its own bit');
  assert.throws(() => composeCanopyRules([...many, rule('y', [here], true)]), /32 at most/);
}

// The rule list as main.ts writes it, on the real sites.
const NAMES = ['stockpiles', 'causewaySite', 'canalLockSite', 'troyTrailheadSite', 'waterTowers', 'ptIndustry', 'futureInterchange', 'townStreets', 'manifest'];
const list = readFileSync(`${root}web/src/main.ts`, 'utf8').match(/terrain\.canopyExcludes = composeCanopyRules\(\[\n([\s\S]*?)\n\]\);/);
assert.ok(list, 'main.ts composes the canopy rules');
const rulesOf = new Function('mapCanopyBox', 'FUTURE_PH', ...NAMES, `return [${list[1]}];`);

function sites(area, future, low) {
  const dir = `${root}data/baked/areas/${area}/`, read = name => JSON.parse(readFileSync(dir + name, 'utf8')), land = existsSync(`${dir}manifest.json`);
  const manifest = land ? read('manifest.json') : { village: VILLAGE[area] }, village = manifest.village, roads = land ? read(manifest.roads.file ?? 'roads.json').roads : null;
  const ground = { seaLevel: SEA, exag: EXAG };
  return {
    manifest,
    stockpiles: land && manifest.stockpiles ? new Stockpiles(parseStockpiles(read(manifest.stockpiles.file), area), village, ground, low) : null,
    causewaySite: roads ? CausewaySite.forArea(area, roads, village, manifest.roads.encoding) : null,
    canalLockSite: CanalLockSite.forArea(area, village, EXAG, SEA),
    troyTrailheadSite: TroyTrailheadSite.forArea(area, village, manifest.mid),
    waterTowers: WaterTowers.forArea(area, village, EXAG, SEA, low),
    townStreets: roads && area === 'pointtupper' ? townStreets(roads, village, low, manifest.origin) : null,
    ptIndustry: area === 'pointtupper' ? new PointTupperIndustry(village, EXAG, SEA, low, false, false) : null,
    futureInterchange: future ? { excludesTree: futureExcludesTree } : null,
  };
}

/** Points where the composed test and the plain chain differ: a 16 m grid 1 km past every box, then each box finely, edges included. */
function differences(rules, composed = composeCanopyRules(rules)) {
  const used = rules.filter(Boolean), boxes = used.flatMap(rule => rule.boxes);
  let bad = 0, cleared = 0, asked = 0;
  const at = (e, n) => { const plain = used.some(rule => rule.test(e, n)); asked++; if (plain) cleared++; if (composed(e, n) !== plain) bad++; };
  const [e0, n0] = [0, 1].map(k => Math.min(...boxes.map(b => b[k])) - 1000), [e1, n1] = [2, 3].map(k => Math.max(...boxes.map(b => b[k])) + 1000);
  for (let e = e0; e <= e1; e += 16) for (let n = n0; n <= n1; n += 16) at(e, n);
  for (const b of boxes) {
    const se = Math.max(0.5, (b[2] - b[0]) / 200), sn = Math.max(0.5, (b[3] - b[1]) / 200);
    for (let e = b[0] - 4 * se; e <= b[2] + 4 * se; e += se) for (let n = b[1] - 4 * sn; n <= b[3] + 4 * sn; n += sn) at(e, n);
    for (let k = 0; k <= 400; k++) for (const d of [-1e-6, 0, 1e-6]) {
      const e = b[0] + (b[2] - b[0]) * k / 400, n = b[1] + (b[3] - b[1]) * k / 400;
      at(b[0] + d, n); at(b[2] + d, n); at(e, b[1] + d); at(e, b[3] + d);
    }
  }
  return { bad, cleared, asked };
}

let points = 0;
const seen = new Set();
for (const [area, future] of [['pointtupper', false], ['cansocauseway', false], ['cansocauseway', true], ['porthood', false]]) for (const low of [false, true]) {
  const site = sites(area, future, low), rules = rulesOf(mapCanopyBox, FUTURE_PH, ...NAMES.map(name => site[name]));
  NAMES.forEach(name => { if (site[name]) seen.add(name); });
  const { bad, cleared, asked } = differences(rules);
  assert.equal(bad, 0, `${area}${future ? ' future' : ''}${low ? ' low' : ''}: ${bad} of ${asked} points differ from the rules asked in turn`);
  assert.ok(cleared > 0, `${area}: the rules clear something`);
  points += asked;
  // The control: a rule whose boxes are in the wrong place must be caught.
  if (!low) rules.forEach((rule, i) => {
    if (!rule) return;
    const moved = rules.map((r, k) => k === i ? { ...r, boxes: r.boxes.map(([a, b, c, d]) => [a + 5000, b, c + 5000, d]) } : r);
    assert.ok(differences(rules, composeCanopyRules(moved)).bad > 0, `${area}: rule ${i} with its boxes 5 km away goes unnoticed`);
  });
}
const absent = NAMES.filter(name => !seen.has(name));
console.log(`PASS canopy-rules: ${points} points answer as the rules asked in turn${absent.length ? ` (no land data here: ${absent.join(', ')} not built)` : ''}`);
