// Pure Santa-in-Get-Fired rules, procedural sleigh-car draw counts, and real Shift/FiredRun integration.
// Bundled and run by tools/santa-rules-mutations.mjs (cwd web/).
import assert from 'node:assert/strict';
import {
  CAUSE_WINDOW, CROWD_SPEED, DITCH_SHOW, OFF_ROAD_DEEP, OFF_ROAD_HOLD, OFF_ROAD_MARGIN,
  SANTA_LINES, SANTA_OFFENCE_KIND, SANTA_OFFENCE_LABEL, SANTA_POINTS, SantaRunoff,
  bestRoadSurface, isChristmasSeason, santaEnabled, santaLive, santaOffenceLine, santaSeasonDate, santaSummary,
} from '../web/src/santa-rules.ts';
import { buildSantaCar } from '../web/src/santa-car.ts';
import { LADDER, NEW_KIND, POINTS, ScoreBook, offenceLabel } from '../web/src/score-rules.ts';
import { Shift } from '../web/src/shift.ts';
import { FiredRun } from '../web/src/fired.ts';
import { Props } from '../web/src/props.ts';
import { Roads } from '../web/src/roads.ts';

// 1. Season date boundaries (1 Dec to 6 Jan inclusive)
for (const d of ['2026-12-01', '2026-12-15', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-06']) {
  assert.equal(isChristmasSeason(d), true, `${d} is in Christmas season`);
}
for (const d of ['2026-11-30', '2027-01-07', '2026-10-10', '2026-07-04', '', '2026-12-32', '2026-01-00', 'bad']) {
  assert.equal(isChristmasSeason(d), false, `${d} is outside Christmas season`);
}
assert.equal(santaSeasonDate('2026-10-10', new URLSearchParams(), false, '2026-12-24'), '2026-12-24', 'player visit reads live Atlantic date');
assert.equal(santaSeasonDate('2026-10-10', new URLSearchParams('playerTime=16:00'), false, '2026-12-24'), '2026-12-24', 'time-only URL still uses live Atlantic date');
assert.equal(santaSeasonDate('2026-12-20', new URLSearchParams('playerDate=2026-12-20'), false, '2026-10-10'), '2026-12-20', 'explicit playerDate wins');
assert.equal(santaSeasonDate('2026-10-10', new URLSearchParams('day=1'), true, '2026-12-24'), '2026-10-10', 'test visit without playerDate keeps fixed page date');
assert.equal(santaSeasonDate('2026-12-25', new URLSearchParams('day=1&playerDate=2026-12-25'), true, '2026-10-10'), '2026-12-25', 'explicit playerDate wins on test visit too');

// Wide-road surface containment beats a closer narrow road centreline (e.g. 4.5 m inside 5 m wide road vs 4.2 m from 2.6 m road)
{
  const surf = bestRoadSurface([{ dist: 4.2, halfWidth: 2.6 }, { dist: 4.5, halfWidth: 5.0 }]);
  assert.equal(surf.onRoad, true);
  assert.equal(surf.roadHalfWidth, 5.0, 'picks wider road containing Santa instead of closer narrow centreline');
  assert.equal(surf.roadDist, 4.5);
  const r = new SantaRunoff();
  for (let i = 0; i < 10; i++) {
    assert.equal(r.tick(0.1, { ...surf, contacted: true, crowded: false, playerSpeed: 10 }), null, 'touch on wide road near narrower road never scores');
  }
  assert.deepEqual(bestRoadSurface([]), { onRoad: false, roadDist: Infinity, roadHalfWidth: 0 });
}

// 2. Mode gating: Get Fired only (never plain mail play, Just Drive, Today's run, 1884 or multiplayer)
assert.equal(santaEnabled(true, true, new URLSearchParams(), '2026-12-24', false), true, 'Get Fired in Dec enables Santa');
assert.equal(santaEnabled(true, true, new URLSearchParams(), '2027-01-06', false), true, 'Get Fired on Jan 6 enables Santa');
assert.equal(santaEnabled(true, true, new URLSearchParams(), '2027-01-07', false), false, 'Get Fired on Jan 7 disables Santa');
assert.equal(santaEnabled(true, true, new URLSearchParams('santa=1'), '2026-10-10', false), true, '?santa=1 forces Santa in Get Fired');
assert.equal(santaEnabled(true, true, new URLSearchParams('santa=0'), '2026-12-25', false), false, '?santa=0 turns Santa off in season');
assert.equal(santaEnabled(false, true, new URLSearchParams('santa=1'), '2026-12-25', false), false, 'never in plain mail play or Just Drive');
assert.equal(santaEnabled(true, true, new URLSearchParams('santa=1'), '2026-12-25', true), false, 'never in Today run (deterministic)');
assert.equal(santaEnabled(true, false, new URLSearchParams('santa=1'), '2026-12-25', false), false, 'never in 1884 era');
assert.equal(santaLive(false), true);
assert.equal(santaLive(true), false, 'single-player only');

// 3. Runoff state machine: touching on-road NEVER scores; running off road DOES score once per ditching
{
  const r = new SantaRunoff();
  // Repeated contact on pavement (roadDist <= roadHalfWidth + OFF_ROAD_MARGIN): never scores
  for (let i = 0; i < 20; i++) {
    assert.equal(r.tick(0.1, { onRoad: true, roadDist: 3.0, roadHalfWidth: 3.0, contacted: true, crowded: false, playerSpeed: 12 }), null);
  }
  assert.equal(r.state, 'driving');
  assert.equal(r.ditchedCount, 0, 'touching on road scores nothing');

  // Off road with NO player influence: never scores
  const alone = new SantaRunoff();
  for (let i = 0; i < 10; i++) {
    assert.equal(alone.tick(0.1, { onRoad: true, roadDist: 3.0 + OFF_ROAD_DEEP + 1, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 0 }), null);
  }
  assert.equal(alone.ditchedCount, 0, 'unprovoked off-road never scores');

  // Contact then wait past CAUSE_WINDOW then off road: never scores
  const stale = new SantaRunoff();
  stale.tick(0.1, { onRoad: true, roadDist: 1.5, roadHalfWidth: 3.0, contacted: true, crowded: false, playerSpeed: 10 });
  stale.tick(CAUSE_WINDOW + 0.2, { onRoad: true, roadDist: 1.5, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 10 });
  assert.equal(stale.tick(OFF_ROAD_HOLD + 0.1, { onRoad: true, roadDist: 3.0 + OFF_ROAD_DEEP + 1, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 10 }), null);

  // Contact then pushed past roadHalfWidth + OFF_ROAD_MARGIN for OFF_ROAD_HOLD: scores 'offRoad' once
  assert.equal(r.tick(OFF_ROAD_HOLD * 0.5, { onRoad: true, roadDist: 3.0 + OFF_ROAD_MARGIN + 0.2, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 12 }), null);
  assert.equal(r.tick(OFF_ROAD_HOLD * 0.6, { onRoad: true, roadDist: 3.0 + OFF_ROAD_MARGIN + 0.2, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 12 }), 'offRoad');
  assert.equal(r.state, 'ditched');
  assert.equal(r.ditchedCount, 1);
  // Already ditched: no double scoring
  assert.equal(r.tick(0.5, { onRoad: false, roadDist: 20, roadHalfWidth: 0, contacted: true, crowded: true, playerSpeed: 15 }), null);
  assert.equal(r.ditchedCount, 1);
  assert.equal(r.canRecycle, false);
  r.tick(DITCH_SHOW, { onRoad: false, roadDist: 20, roadHalfWidth: 0, contacted: false, crowded: false, playerSpeed: 0 });
  assert.equal(r.canRecycle, true);
  r.recover();
  assert.equal(r.state, 'driving');

  // Crowding at speed >= CROWD_SPEED pushes Santa deep off road: scores second time
  const slowCrowd = new SantaRunoff();
  slowCrowd.tick(0.1, { onRoad: true, roadDist: 2.0, roadHalfWidth: 3.0, contacted: false, crowded: true, playerSpeed: CROWD_SPEED - 0.5 });
  assert.equal(slowCrowd.tick(0.3, { onRoad: true, roadDist: 3.0 + OFF_ROAD_DEEP + 0.5, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 1 }), null, 'slow crowding does not count');

  r.tick(0.1, { onRoad: true, roadDist: 2.0, roadHalfWidth: 3.0, contacted: false, crowded: true, playerSpeed: CROWD_SPEED + 2 });
  assert.equal(r.tick(0.05, { onRoad: true, roadDist: 3.0 + OFF_ROAD_DEEP + 0.2, roadHalfWidth: 3.0, contacted: false, crowded: false, playerSpeed: 8 }), 'offRoad');
  assert.equal(r.ditchedCount, 2);
}

// 4. Dry-humour steward/boss lines and generic wording
assert.ok(SANTA_LINES.length >= 3);
assert.notEqual(santaOffenceLine(1), santaOffenceLine(2));
for (const line of SANTA_LINES) {
  assert.ok(line.length > 20 && line.length < 180, line);
  assert.doesNotMatch(line, /Canada Post|CUPW|Postes|USPS|Royal Mail|Teamsters|Unifor|PSAC/i);
}
assert.equal(santaSummary(0), '');
assert.match(santaSummary(1), /once/);
assert.match(santaSummary(2), /twice/);

// 5. Score rules & FiredRun integration (including protected places)
assert.equal(POINTS[SANTA_OFFENCE_KIND], SANTA_POINTS);
assert.equal(offenceLabel(SANTA_OFFENCE_KIND), SANTA_OFFENCE_LABEL);
{
  const b = new ScoreBook();
  for (const place of ['church', 'cemetery', 'busStop']) {
    assert.equal(b.add({ kind: SANTA_OFFENCE_KIND, place, speed: 12, time: 1 }).points, 0, `no points at ${place}`);
  }
  const scored = b.add({ kind: SANTA_OFFENCE_KIND, place: 'route', speed: 12, time: 2 });
  assert.equal(scored.points, SANTA_POINTS * NEW_KIND);
}

class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); }
  hidden = false; textContent = ''; id = ''; scrollTop = 0; width = 160; height = 90; children = []; listeners = new Map();
  style = { width: '', props: {}, getPropertyValue(k) { return this.props[k] ?? ''; }, setProperty(k, v) { this.props[k] = v; } };
  classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  addEventListener(name, fn) { this.listeners.set(name, fn); }
  setAttribute() {} after() {} focus() {} getContext() { return { drawImage() {} }; }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren(...nodes) { this.children = nodes; }
  get text() { return [this.textContent, ...this.children.map(c => typeof c === 'string' ? c : c.text)].join(' '); }
}
const elements = new Map();
globalThis.document = {
  head: new Element('head'), body: new Element('body'),
  getElementById(id) { if (!elements.has(id)) elements.set(id, Object.assign(new Element(), { id })); return elements.get(id); },
  createElement(tag) { return new Element(tag); },
};
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get: () => ({ getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }),
});
{
  const terrain = { heightAt: () => 0, surfaceAt: () => ({ ground: 0, canopy: 0, roadDist: 0, halfWidth: 3, kind: 2, level: 8 }) };
  const roads = new Roads({ roads: [{ id: 1, name: 'Highway 19', kind: 1, halfWidth: 3.5, bridge: false, pts: [[0, 0], [500, 0]] }] }, [0, 0], terrain);
  const props = new Props({ crs: 'EPSG:2961', mailboxes: [{ x: 100, y: 0, heading: 0, style: 0, tilt: 0, group: null, parcelBox: false }], communityBoxes: [], poles: [] }, [0, 0], terrain);
  const mail = { delivered: 0, lawn: 0, ditch: 0, reset() { this.delivered = this.lawn = this.ditch = 0; } };
  const offers = [];
  const endings = { offer(tag, title, lines, choices) { offers.push({ tag, title, lines, choices }); }, close() {} };
  const shift = new Shift(props, mail, roads, terrain, [], [0, 0], true, new URLSearchParams('run=1'), () => {}, true, true);
  const fired = new FiredRun(shift, endings, false, () => {});
  fired.santa = { summary: () => santaSummary(1) };

  shift.reportScore(SANTA_OFFENCE_KIND, 50, 0, 14);
  const note = document.body.children.find(c => c.id === 'firedNote');
  assert.equal(note.hidden, false, 'Santa offence shows steward/boss card in #firedNote');
  assert.match(note.text, /Santa in the ditch/);
  assert.ok(note.text.includes(santaOffenceLine(1)), `note contains dry-humour line: ${note.text}`);
  assert.equal(fired.book.total, SANTA_POINTS * NEW_KIND);

  shift.end();
  assert.equal(offers.length, 1);
  assert.ok(offers[0].lines.some(l => /Ran Santa off the road/.test(l)), 'top offences lists Santa offence');
  assert.ok(offers[0].lines.some(l => /Ran Santa into the ditch once/.test(l)), 'end card includes Santa summary');

  // When running Santa off the road crosses Fired, the end card keeps the Santa steward/boss line!
  shift.retry();
  fired.award('setup', LADDER.at(-1).at - 10, 'setup');
  shift.reportScore(SANTA_OFFENCE_KIND, 50, 0, 14);
  shift.update(0.05, { x: 0, z: 0, vx: 0, vz: 0, heading: 0, airborne: false, speed: 0, spec: { halfWidth: 0.95, halfLength: 2.3 } });
  assert.equal(offers.length, 2, 'crossing Fired ends the run');
  assert.equal(offers[1].title, 'Fired');
  assert.ok(offers[1].lines.includes(santaOffenceLine(1)), `Fired end card keeps Santa steward/boss line: ${JSON.stringify(offers[1].lines)}`);
}

// 6. Procedural Santa sleigh-car draw budget & geometry sanity (HIGH and LOW)
for (const low of [false, true]) {
  const rig = buildSantaCar(low);
  let meshes = 0, triangles = 0;
  rig.root.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    const pos = g.getAttribute('position');
    assert.ok(pos && pos.count > 0);
    for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]), 'finite vertex');
    triangles += (g.index ? g.index.count : pos.count) / 3;
  });
  if (low) assert.ok(meshes <= 2, `LOW Santa sleigh-car must stay <= 2 draws, got ${meshes}`);
  else assert.ok(meshes <= 7, `HIGH Santa sleigh-car must stay <= 7 draws, got ${meshes}`);
  assert.ok(triangles > 200 && triangles < 6000, `reasonable triangle count (${triangles})`);
  rig.flashNose(true, 0.1);
  rig.flashNose(true, 0.3);
  rig.dispose();
}

console.log('PASS Santa rules: season boundaries (1 Dec–6 Jan), Get Fired gating, runoff vs touch, steward/boss lines, protected places, FiredRun card, sleigh-car draw budget.');
