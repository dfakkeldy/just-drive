// Pure rules, integration and control-verified mutation check for relief person witnesses.
// Run via: node tools/run-node-check.mjs tools/relief-rules-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import {
  PERSON_CARD_LINES, PERSON_COMPLAINT_TARGET, RELIEF_RANGES,
  evaluateReliefWitness, personReliefComplaint, reliefCardCopy,
} from '../web/src/relief-rules.ts';
import { Occluders, hillBetween } from '../web/src/boss-rules.ts';
import { Complaints, dismissed } from '../web/src/complaints.ts';
import { POINTS, ScoreBook, WITNESSED } from '../web/src/score-rules.ts';
import { CallBoard } from '../web/src/party-line-rules.ts';
import { BingoCard, POOL } from '../web/src/daily-rules.ts';
import { replay, sendsEvent, wireEvent } from '../web/src/board-rules.ts';

const root = process.env.MMM_ROOT ?? resolve(import.meta.dirname, '..');

const ALL_KINDS = ['painter', 'visitor', 'deckhand', 'wharfCrew', 'yardCrew', 'santa', 'boss'];
const HOUSE_TEXT = /\b(window|curtain|screen door|hedge|home delivery|end of my lane)\b/i;

function runBase() {
  let passed = 0;
  const ok = (name, fn) => { fn(); passed++; };

  ok('painter within 60 m open sees the break; absent or beyond 60 m does not', () => {
    const painter = { kind: 'painter', x: 0, z: 0 };
    const near = evaluateReliefWitness({ x: 18, z: 0 }, [], [painter], false);
    assert.equal(near.seen, true);
    assert.equal(near.witness, 'painter');
    assert.equal(near.house, -1);

    const card = reliefCardCopy(near, false, false, 0);
    assert.equal(card.head, 'SEEN');
    assert.match(card.text, /painter/i);
    assert.doesNotMatch(card.text, HOUSE_TEXT);

    const far = evaluateReliefWitness({ x: RELIEF_RANGES.personOpen + 5, z: 0 }, [], [painter], false);
    assert.equal(far.seen, false);
    assert.equal(far.witness, undefined);
    const quiet = reliefCardCopy(far, false, false, 0);
    assert.equal(quiet.head, 'ALL CLEAR');
    assert.match(quiet.text, /nobody|crow/i);

    // Absent/hidden painter (not in live people list) never counts.
    const absent = evaluateReliefWitness({ x: 5, z: 0 }, [], [], false);
    assert.equal(absent.seen, false);
    assert.equal(absent.witness, undefined);
  });

  ok('woods cover cuts person sight range from 60 m to 25 m', () => {
    const painter = { kind: 'painter', x: 0, z: 0 };
    assert.equal(evaluateReliefWitness({ x: 35, z: 0 }, [], [painter], false).seen, true, '35 m open is seen');
    assert.equal(evaluateReliefWitness({ x: 35, z: 0 }, [], [painter], true).seen, false, '35 m in woods is hidden');
    assert.equal(evaluateReliefWitness({ x: 20, z: 0 }, [], [painter], true).seen, true, '20 m in woods is still seen');
  });

  ok('buildings (Occluders) and hills (hillBetween) block a person witness', () => {
    const painter = { kind: 'painter', x: 0, z: 0 };
    const player = { x: 35, z: 0 };
    const occluders = new Occluders([[12, -8, 22, 8]]);
    const blockedByBuilding = (a, b) => occluders.blocks(a, b);
    assert.equal(evaluateReliefWitness(player, [], [painter], false, blockedByBuilding).seen, false, 'building blocks sight');

    // Diagonal ray clipping a corner cell must not be skipped by Occluders' grid traversal.
    const cornerOccluders = new Occluders([[0, 26, 5, 31.99]]);
    assert.equal(cornerOccluders.blocks({ x: -8, z: 27 }, { x: 12, z: 37 }), true, 'diagonal corner cell building blocks sight');
    assert.equal(evaluateReliefWitness({ x: 12, z: 37 }, [], [{ kind: 'painter', x: -8, z: 27 }], false, (a, b) => cornerOccluders.blocks(a, b)).seen, false);

    // Open side around the building still sees.
    assert.equal(evaluateReliefWitness({ x: 35, z: 25 }, [], [painter], false, blockedByBuilding).seen, true, 'clear sightline sees');

    // Hill crest rising 6 m between person and player blocks sight.
    const ridgeGround = (x, _z) => (x > 10 && x < 25 ? 26 : 18);
    const blockedByHill = (a, b) => hillBetween(a, b, ridgeGround);
    assert.equal(evaluateReliefWitness(player, [], [painter], false, blockedByHill).seen, false, 'hill crest blocks sight');

    const flatGround = () => 18;
    const clearHill = (a, b) => hillBetween(a, b, flatGround);
    assert.equal(evaluateReliefWitness(player, [], [painter], false, clearHill).seen, true, 'flat ground does not block');
  });

  ok('every person kind has fitting dry-tone card lines and non-house office complaints', () => {
    assert.ok(PERSON_CARD_LINES.painter.length >= 3, 'painter has at least 3 card lines');
    const seenTargets = new Set();
    for (const kind of ALL_KINDS) {
      assert.ok(PERSON_CARD_LINES[kind].length >= 2, `${kind} has at least 2 card lines`);
      for (let i = 0; i < PERSON_CARD_LINES[kind].length; i++) {
        const copy = reliefCardCopy({ seen: true, house: -1, witness: kind }, false, false, i);
        assert.equal(copy.head, 'SEEN');
        assert.ok(copy.text.length > 10, `${kind} line ${i} non-empty`);
        assert.doesNotMatch(copy.text, HOUSE_TEXT, `${kind} card line must not use house text: ${copy.text}`);
      }
      const target = PERSON_COMPLAINT_TARGET[kind];
      assert.ok(target < -56, `${kind} target (${target}) is negative and distinct from house indices and scene targets`);
      assert.equal(seenTargets.has(target), false, `${kind} target is unique`);
      seenTargets.add(target);

      for (let day = 1; day <= 4; day++) {
        const call = personReliefComplaint(kind, day, 'Mabou Mines Road');
        assert.equal(call.target, target);
        assert.ok(call.customer.length > 3);
        assert.ok(call.line.length > 10);
        assert.doesNotMatch(call.line, HOUSE_TEXT, `${kind} office complaint must not use house text: ${call.line}`);
        assert.doesNotMatch(call.customer, /\b(yellow house|leaning mailbox|short driveway)\b/i);
      }
    }
  });

  ok('house fallback works when no person sees; nearest seeing person takes priority over distant house', () => {
    const houses = [{ x: 80, z: 0 }];
    const painter = { kind: 'painter', x: 15, z: 0 };
    const both = evaluateReliefWitness({ x: 0, z: 0 }, houses, [painter], false);
    assert.equal(both.seen, true);
    assert.equal(both.witness, 'painter');
    assert.equal(both.house, -1);

    const houseOnly = evaluateReliefWitness({ x: 0, z: 0 }, houses, [], false);
    assert.equal(houseOnly.seen, true);
    assert.equal(houseOnly.witness, undefined);
    assert.equal(houseOnly.house, 0);
    const houseCard = reliefCardCopy(houseOnly, false, false, 0);
    assert.equal(houseCard.head, 'SEEN');
    assert.match(houseCard.text, /curtain|window|screen door/i);

    // Woods hides house at 80 m (> 45 m) when no person is there.
    const hiddenInWoods = evaluateReliefWitness({ x: 0, z: 0 }, houses, [], true);
    assert.equal(hiddenInWoods.seen, false);
    const trailCard = reliefCardCopy(hiddenInWoods, true, true, 0);
    assert.equal(trailCard.head, 'ALL CLEAR');
    assert.match(trailCard.text, /trail/i);
  });

  ok('Complaints, dismissed, ScoreBook, BingoCard, board-rules and CallBoard match house parity with zero double-counting', () => {
    const complaints = new Complaints();
    const painterCall = personReliefComplaint('painter', 1);
    const bossCall = personReliefComplaint('boss', 1);
    complaints.add({
      kind: 'relief', target: painterCall.target, at: 100, x: 10, z: 20, road: -1,
      customer: painterCall.customer, line: painterCall.line,
    });
    // Duplicate from same witness on same day is ignored, while house 0 and boss count separately.
    complaints.add({
      kind: 'relief', target: painterCall.target, at: 200, x: 10, z: 20, road: -1,
      customer: painterCall.customer, line: painterCall.line,
    });
    complaints.add({
      kind: 'relief', target: 0, at: 300, x: 200, z: 200, road: -1,
      customer: 'the customer in the yellow house', line: 'A curtain moved.',
    });
    complaints.add({
      kind: 'relief', target: bossCall.target, at: 400, x: 300, z: 300, road: -1,
      customer: bossCall.customer, line: bossCall.line, seen: true,
    });
    assert.equal(complaints.all.length, 3);
    for (const c of complaints.all) {
      assert.equal(dismissed(c, [{ at: 10, facts: [], caption: 'test' }]), false, 'no photo dismisses relief');
    }

    // Verified Boss witness at 65 m takes priority over a closer painter so card, complaint and Get Fired ×2 always agree.
    const bossAndPainter = evaluateReliefWitness(
      { x: 0, z: 0 },
      [{ x: 25, z: 0 }],
      [{ kind: 'painter', x: 12, z: 0 }, { kind: 'boss', x: 65, z: 0, verified: true }],
      false,
    );
    assert.equal(bossAndPainter.seen, true);
    assert.equal(bossAndPainter.witness, 'boss');
    assert.equal(bossAndPainter.house, -1);

    // House + person both seeing the same break produces one sight result and counts once in Get Fired, Bingo and Board replay.
    const bothSight = evaluateReliefWitness({ x: 0, z: 0 }, [{ x: 20, z: 0 }], [{ kind: 'deckhand', x: 14, z: 0 }], false);
    assert.equal(bothSight.seen, true);
    assert.equal(bothSight.witness, 'deckhand');
    assert.equal(bothSight.house, -1);

    const personBook = new ScoreBook();
    const houseBook = new ScoreBook();
    const personEvent = { kind: 'relief', place: 'route', speed: 0, time: 15 };
    const houseEvent = { kind: 'relief', place: 'route', speed: 0, time: 15 };
    const personAward = personBook.add(personEvent);
    const houseAward = houseBook.add(houseEvent);
    assert.equal(personAward.firstOfKind, true);
    assert.equal(personAward.points, houseAward.points, 'person-seen break pays exact same Get Fired points as house-seen');
    assert.equal(personBook.total, houseBook.total);
    assert.equal(personBook.kinds.get('relief')?.count, 1);

    // Boss witnessed ×2 pays exact same for person-seen (boss) as house-seen with Boss watching.
    const bossBook = new ScoreBook();
    const bossAward = bossBook.add({ kind: 'relief', place: 'route', speed: 0, time: 15, witnessed: true });
    assert.equal(bossAward.points, houseAward.points * WITNESSED);

    // Daily bingo 'Seen at the roadside' fills once from a person-seen relief event, and board-rules sends/replays identically.
    const reliefSpec = POOL.find(s => s.kind === 'relief');
    assert.ok(reliefSpec, 'POOL has relief square');
    assert.equal(reliefSpec.label(1), 'Seen at the roadside');
    const card = new BingoCard([{ kind: 'relief', need: 1, label: 'Seen at the roadside' }]);
    const heard = card.hear(personEvent);
    assert.deepEqual(heard.filled, [0]);
    assert.equal(card.done, 1);
    assert.equal(sendsEvent(personEvent), true);
    assert.deepEqual(wireEvent(personEvent), ['relief', 15]);
    const replayed = replay([{ kind: 'relief', need: 1, label: 'Seen at the roadside' }], [wireEvent(personEvent)]);
    assert.equal(replayed.total, personAward.points + 3000, 'board replay matches Get Fired + full-card bingo');

    const board = new CallBoard({
      dial: '94.9',
      calls: [
        { file: 'c1.mp3', seconds: 4, about: 'box', caller: 'a', name: false },
        { file: 's1.mp3', seconds: 4, about: 'step1', caller: 'a', name: false },
      ],
      nicknames: [],
      gaps: {},
    });
    assert.equal(board.hear(personEvent, 0, 15), null, 'party-line has no direct relief clip without stepUp');
    const stepPick = board.hear(personEvent, 1, 20);
    assert.equal(stepPick?.call.file, 's1.mp3', 'relief crossing a ladder rung triggers the step call like any offence');
  });

  return passed;
}

const MUTANTS = [
  ['old house-only behaviour ignores people', 'web/src/relief-rules.ts',
    '  if (bestPerson) {\n    return { seen: true, house: -1, witness: bestPerson.kind };\n  }',
    '  if (false && bestPerson) {\n    return { seen: true, house: -1, witness: bestPerson.kind };\n  }'],
  ['person woods range ignored', 'web/src/relief-rules.ts',
    'const personRange: number = woods ? RELIEF_RANGES.personWoods : RELIEF_RANGES.personOpen;',
    'const personRange: number = RELIEF_RANGES.personOpen;'],
  ['person sightline blocker ignored', 'web/src/relief-rules.ts',
    'if (blocked?.(p, player)) continue;',
    'if (false && blocked?.(p, player)) continue;'],
  ['person card reuses house window text', 'web/src/relief-rules.ts',
    '  if (sight.witness) {\n    return { head: \'SEEN\', text: pick(PERSON_CARD_LINES[sight.witness]) };\n  }',
    '  if (false && sight.witness) {\n    return { head: \'SEEN\', text: pick(PERSON_CARD_LINES[sight.witness]) };\n  }'],
  ['painter complaint uses window text', 'web/src/relief-rules.ts',
    "'I came up here to paint the coast. That was not in the composition.',",
    "'I looked out the window at the wrong moment.',"],
  ['painter target collides with house 0', 'web/src/relief-rules.ts',
    'painter: -71,',
    'painter: 0,'],
  ['house range broken', 'web/src/relief-rules.ts',
    'const seen = Math.sqrt(bestHouseSq) < houseRange;',
    'const seen = false;'],
];

async function buildAndRunVariant(dir, label, targetAbs, mutatedContents) {
  const out = join(dir, `${label}.mjs`);
  await build({
    entryPoints: [join(root, 'tools/relief-rules-check.mjs')],
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'mutate-and-stub-esbuild',
      setup(b) {
        b.onResolve({ filter: /esbuild/ }, () => ({ path: 'esbuild-stub', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export function build() { throw new Error("stub"); }', loader: 'js' }));
        if (targetAbs && mutatedContents !== null) {
          b.onLoad({ filter: /\.ts$/ }, args => {
            if (resolve(args.path) === resolve(targetAbs)) {
              return { contents: mutatedContents, loader: 'ts', resolveDir: dirname(targetAbs) };
            }
            return null;
          });
        }
      },
    }],
  });
  return spawnSync(process.execPath, [out], {
    env: { ...process.env, MMM_ROOT: root },
    encoding: 'utf8',
  });
}

async function runMutations() {
  for (const [name, rel, from] of MUTANTS) {
    const abs = join(root, rel);
    const original = readFileSync(abs, 'utf8');
    const hits = original.split(from).length - 1;
    assert.equal(hits, 1, `mutant anchor "${name}" in ${rel} matched ${hits} times`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'mmm-relief-mut-'));
  try {
    const control = await buildAndRunVariant(dir, 'control', null, null);
    assert.equal(control.status, 0, `Unmutated control bundle failed (${control.status}): ${control.stderr}`);
    for (let i = 0; i < MUTANTS.length; i++) {
      const [name, rel, from, to] = MUTANTS[i];
      const targetAbs = join(root, rel);
      const original = readFileSync(targetAbs, 'utf8');
      const mutated = original.replace(from, to);
      const res = await buildAndRunVariant(dir, `mut-${i}`, targetAbs, mutated);
      if (res.status === 0) throw new Error(`Mutant survived: ${name}`);
      assert.match(res.stderr, /AssertionError/, `Mutant "${name}" must fail by assertion: ${res.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return MUTANTS.length;
}

const passed = runBase();
if (process.argv.includes('--mutations')) {
  const killed = await runMutations();
  console.log(`PASS relief witness rules (${passed} groups) and ${killed}/${MUTANTS.length} control-verified mutants rejected`);
} else {
  console.log(`PASS relief witness rules (${passed} groups)`);
}
