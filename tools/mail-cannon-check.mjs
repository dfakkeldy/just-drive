// Mail Cannon scoring rules, real Mail/Props/Shift/ScoreStream/Feedback integration, and in-memory mutants.
// Run via: node tools/run-node-check.mjs tools/mail-cannon-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import {
  MAIL_CANNON_BASE, MAIL_CANNON_KIND, MAIL_CANNON_MARKS, MAIL_CANNON_MAX_SIZE,
  hitsMailboxBody, mailCannonFiredTag, mailCannonHitCode, mailCannonHitFromCode,
  mailCannonPoints, mailCannonReadout, mailCannonSize, mailCannonTag,
} from '../web/src/mail-cannon-rules.ts';
import { MailCannonFeedback } from '../web/src/mail-cannon-feedback.ts';
import { ScoreStream } from '../web/src/score-events.ts';
import { POINTS, ScoreBook, eventSize, offenceLabel, scores } from '../web/src/score-rules.ts';
import { entersMailbox } from '../web/src/mailbox-rules.ts';
import { Mail } from '../web/src/mail.ts';
import { Props } from '../web/src/props.ts';
import { Roads } from '../web/src/roads.ts';
import { Shift } from '../web/src/shift.ts';
import { FiredRun } from '../web/src/fired.ts';
import { CAR_SPEC } from '../web/src/vehicle-spec.ts';
import { AREAS } from '../web/src/area.ts';

const root = process.env.MMM_ROOT ?? resolve(import.meta.dirname, '..');

function runBase() {
  let passed = 0;
  const ok = (name, fn) => { fn(); passed++; };

  ok('distance: farther throws score more at the same speed, up to the cap', () => {
    const pts = [3, 6, 10, 15, 20, 26].map(d => mailCannonPoints({ distance: d, speed: 0, hit: 'clean', target: 0 }));
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i] > pts[i - 1], `distance ${i}: ${pts.join(',')}`);
    const atCap = mailCannonPoints({ distance: 40, speed: 0, hit: 'clean', target: 0 });
    const farPast = mailCannonPoints({ distance: 200, speed: 0, hit: 'clean', target: 0 });
    assert.equal(atCap, farPast, 'distance factor is capped');
  });

  ok('speed: faster launches score more at the same distance, up to the cap', () => {
    const pts = [0, 5, 10, 15, 20, 25].map(s => mailCannonPoints({ distance: 10, speed: s, hit: 'clean', target: 0 }));
    for (let i = 1; i < pts.length; i++) assert.ok(pts[i] > pts[i - 1], `speed ${i}: ${pts.join(',')}`);
    assert.ok(mailCannonSize({ distance: 100, speed: 100, hit: 'clean', target: 0 }) <= MAIL_CANNON_MAX_SIZE + 1e-12);
    assert.equal(mailCannonSize({ distance: 100, speed: 100, hit: 'clean', target: 0 }), MAIL_CANNON_MAX_SIZE);
  });

  ok('hit quality: clean opening hit > drop > hit-and-fall-out > miss (0)', () => {
    for (const [distance, speed] of [[4, 0], [10, 10], [18, 16]]) {
      const clean = mailCannonPoints({ distance, speed, hit: 'clean', target: 0 });
      const drop = mailCannonPoints({ distance, speed, hit: 'drop', target: 0 });
      const fallout = mailCannonPoints({ distance, speed, hit: 'fallout', target: 0 });
      const miss = mailCannonPoints({ distance, speed, hit: 'miss', target: -1 });
      assert.ok(clean > drop && drop > fallout && fallout > 0 && miss === 0, JSON.stringify({ distance, speed, clean, drop, fallout, miss }));
    }
    assert.equal(mailCannonSize({ distance: 20, speed: 20, hit: 'miss', target: -1 }), 0);
    assert.equal(mailCannonPoints({ distance: NaN, speed: -5, hit: 'miss', target: -1 }), 0);
  });

  ok('score-rules integration: sized in ScoreBook, miss and protected places never score', () => {
    assert.equal(POINTS[MAIL_CANNON_KIND], MAIL_CANNON_BASE);
    assert.equal(offenceLabel(MAIL_CANNON_KIND), 'Mail cannon');
    const cleanEv = { kind: MAIL_CANNON_KIND, place: 'route', speed: 14, time: 5, mailCannon: { distance: 14, speed: 14, hit: 'clean', target: 0 } };
    const fallEv = { kind: MAIL_CANNON_KIND, place: 'route', speed: 14, time: 5, mailCannon: { distance: 14, speed: 14, hit: 'fallout', target: 0 } };
    const missEv = { kind: MAIL_CANNON_KIND, place: 'route', speed: 14, time: 5, mailCannon: { distance: 14, speed: 14, hit: 'miss', target: -1 } };
    assert.equal(scores(cleanEv), true);
    assert.equal(scores(fallEv), true);
    assert.equal(scores(missEv), false, 'a miss never scores');
    assert.equal(eventSize(cleanEv), mailCannonSize(cleanEv.mailCannon));
    assert.equal(eventSize(fallEv), mailCannonSize(fallEv.mailCannon));
    assert.equal(eventSize(missEv), 0);
    const bClean = new ScoreBook().add(cleanEv).points;
    const bFall = new ScoreBook().add(fallEv).points;
    const bMiss = new ScoreBook().add(missEv).points;
    assert.ok(bClean > bFall && bFall > 0 && bMiss === 0, `${bClean} > ${bFall} > ${bMiss}`);
    for (const place of ['cemetery', 'church', 'busStop']) {
      assert.equal(new ScoreBook().add({ ...cleanEv, place }).points, 0, place);
    }
    for (const subject of ['animal', 'person']) {
      assert.equal(new ScoreBook().add({ ...cleanEv, subject }).points, 0, subject);
    }
  });

  ok('mailbox body hit geometry catches rim/roof/side grazes outside the opening and rejects wide misses', () => {
    // Style 0: width 0.25, height 0.28, depth 0.48, opening halfWidth ~0.10875, halfHeight ~0.1218, face z = 0.26.
    // Clean opening hit enters both; rim graze at x = 0.16 misses opening but hits body.
    assert.equal(entersMailbox({ x: 0, y: 1.19, z: 1 }, { x: 0, y: 1.19, z: -1 }, 0), true);
    assert.equal(entersMailbox({ x: 0.16, y: 1.19, z: 1 }, { x: 0.16, y: 1.19, z: -1 }, 0), false);
    assert.equal(hitsMailboxBody({ x: 0.16, y: 1.19, z: 1 }, { x: 0.16, y: 1.19, z: -1 }, 0), true, 'door rim graze hits box body');
    assert.equal(hitsMailboxBody({ x: 0, y: 1.38, z: 1 }, { x: 0, y: 1.38, z: -1 }, 0), true, 'roof graze hits box body');
    assert.equal(hitsMailboxBody({ x: -0.5, y: 1.19, z: 0 }, { x: 0.5, y: 1.19, z: 0 }, 0), true, 'side hit catches box body');
    assert.equal(hitsMailboxBody({ x: 0.6, y: 1.19, z: 1 }, { x: 0.6, y: 1.19, z: -1 }, 0), false, 'wide miss misses box body');
    assert.equal(hitsMailboxBody({ x: 0, y: 1.8, z: 1 }, { x: 0, y: 1.8, z: -1 }, 0), false, 'high miss misses box body');
  });

  ok('readout, tags and wire codes round-trip cleanly', () => {
    assert.equal(mailCannonHitFromCode(mailCannonHitCode('clean')), 'clean');
    assert.equal(mailCannonHitFromCode(mailCannonHitCode('drop')), 'drop');
    assert.equal(mailCannonHitFromCode(mailCannonHitCode('fallout')), 'fallout');
    assert.equal(mailCannonTag('clean'), 'CLEAN');
    assert.equal(mailCannonTag('fallout'), 'FELL OUT');
    assert.equal(mailCannonTag('miss'), '');
    assert.equal(mailCannonFiredTag({ distance: 10, speed: 10, hit: 'clean', target: 0 }), ' · clean');
    assert.equal(mailCannonFiredTag({ distance: 10, speed: 10, hit: 'fallout', target: 0 }), ' · fell out');
    assert.equal(mailCannonReadout({ distance: 12, speed: 12.5, hit: 'clean', target: 0 }, 80), '+80 · 12 m · 45 km/h · CLEAN');
    assert.equal(mailCannonReadout({ distance: 3, speed: 0, hit: 'clean', target: 0 }, 13), '+13 · 3 m · CLEAN');
    assert.equal(mailCannonReadout({ distance: 10, speed: 10, hit: 'miss', target: -1 }, 0), '');
  });

  ok('mail mode stays enabled only in Mabou and Judique', () => {
    const mailAreas = Object.values(AREAS).filter(a => a.mail).map(a => a.id).sort();
    assert.deepEqual(mailAreas, ['judique', 'mabou']);
  });

  // Real Mail + Props + Shift + ScoreStream + MailCannonFeedback integration with a minimal DOM stand-in.
  class Element {
    constructor(tag = 'div') { this.tagName = tag.toUpperCase(); }
    hidden = false; textContent = ''; id = ''; className = ''; scrollTop = 0; width = 160; height = 90;
    children = []; listeners = new Map(); attributes = {};
    style = { width: '', props: {}, getPropertyValue(k) { return this.props[k] ?? ''; }, setProperty(k, v) { this.props[k] = v; } };
    classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    addEventListener(name, fn) { this.listeners.set(name, fn); }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    after() {} focus() {} getContext() { return { drawImage() {} }; }
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.children.push(node); return node; }
    replaceChildren(...nodes) { this.children = nodes; }
  }
  const elements = new Map();
  globalThis.document = {
    head: new Element('head'), body: new Element('body'),
    getElementById(id) { if (!elements.has(id)) elements.set(id, Object.assign(new Element(), { id })); return elements.get(id); },
    createElement(tag) { return new Element(tag); },
  };
  const store = new Map();
  const memory = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  Object.defineProperty(globalThis, 'localStorage', { get() { return memory; }, configurable: true });

  ok('real Mail + Props + Shift + MailCannonFeedback: clean at speed, stopped, rim fallout, stuffed bounce, non-due, oversize knockdown, pure miss and protected place', () => {
    const terrain = { heightAt: () => 0, surfaceAt: () => ({ ground: 0, canopy: 0, roadDist: 10, halfWidth: 3, kind: 2, level: 8 }) };
    const roads = new Roads({ roads: [{ id: 1, name: 'Test Road', kind: 2, halfWidth: 3, bridge: false, pts: [[0, 60], [0, -120]] }] }, [0, 0], terrain);
    // Box 0 at (3.4, 0) facing road (-x: heading 270); box 1 at (3.4, -40) stuffed; box 2 at (3.4, -80) non-due;
    // box 3 at (3.4, -120) pre-existing down; box 4 at (3.4, +40) fresh for pure-miss complaint check;
    // community cabinet site 0 (index 5) at (3.5, -160).
    const props = new Props({
      crs: 'EPSG:2961',
      mailboxes: [
        { x: 3.4, y: 0, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false },
        { x: 3.4, y: 40, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false },
        { x: 3.4, y: 80, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false },
        { x: 3.4, y: 120, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false },
        { x: 3.4, y: -40, heading: 270, style: 0, tilt: 0, group: null, parcelBox: false },
      ],
      communityBoxes: [{ x: 3.5, y: 160, heading: 0, modules: 2 }], poles: [],
    }, [0, 0], terrain);
    const house = [{ id: 10, x: 18, y: 0, kind: 'house' }];
    const mail = new Mail(terrain, props, house, [0, 0], true);
    const shift = new Shift(props, mail, roads, terrain, house, [0, 0], true, new URLSearchParams('run=1'), () => {});
    const feedback = new MailCannonFeedback(shift.score, true);
    const pill = document.body.children.find(c => c.id === 'mailCannon');
    assert.ok(pill && pill.hidden === true, 'pill starts hidden');

    // Make box 0 due, box 1 stuffed & due, box 2 non-due, box 3 pre-existing down & due, box 4 untouched, community site 5 due.
    shift.remaining[0] = 4; shift.today.stuffed[0] = false; shift.today.down[0] = false;
    shift.remaining[1] = 2; shift.today.stuffed[1] = true; shift.today.down[1] = false;
    shift.remaining[2] = 0; shift.today.stuffed[2] = false; shift.today.down[2] = false;
    shift.remaining[3] = 2; shift.today.stuffed[3] = false; shift.today.down[3] = true;
    props.knockMailbox(3, 0, 0, true); props.mail[3].motion.angle = Math.PI * 0.49;
    shift.remaining[4] = 1; shift.today.stuffed[4] = false; shift.today.down[4] = false;
    shift.remaining[5] = 2;

    const eyePos = { x: 0.43, y: 1.36, z: 0 };
    const eye = {
      position: { set(x, y, z) { eyePos.x = x; eyePos.y = y; eyePos.z = z; } },
      updateMatrixWorld() {},
      updateWorldMatrix() {},
      getWorldPosition(out) { out.set(eyePos.x, eyePos.y, eyePos.z); return out; },
    };
    const v = { x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0, speed: 0, airborne: false, car: { driverEye: eye }, spec: CAR_SPEC };
    const place = (z, speed) => {
      v.x = 0; v.z = z; v.vx = 0; v.vz = -speed; v.speed = speed;
      eye.position.set(0.43, 1.36, z - 0.08); eye.updateMatrixWorld();
    };
    const fly = (speed, maxSteps = 240, dt = 1 / 60) => {
      for (let n = 0; n < maxSteps && mail.pieces.some(p => p.state === 'flying'); n++) {
        place(v.z - speed * dt, speed);
        mail.update(dt, v, false);
      }
    };

    // 1) Stopped clean hit on box 0.
    mail.thrown = 0; mail.throwHelp = true;
    place(0, 0); mail.update(1 / 60, v, false);
    assert.equal(mail.cue, true, 'stopped box 0 cues');
    mail.update(1 / 60, v, true);
    fly(0);
    const stoppedEv = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).at(-1);
    assert.ok(stoppedEv && stoppedEv.mailCannon.hit === 'clean', 'stopped throw emits clean mailCannon event');
    feedback.update(1 / 60, true);
    assert.equal(feedback.visible, true);
    assert.equal(pill.hidden, false);
    assert.equal(pill.attributes['data-hit'], 'clean');
    const stoppedPts = feedback.last.points;

    // 2) Moving clean hit at 50 km/h on box 0: farther and faster -> strictly more points.
    const fast = 50 / 3.6;
    let cueZ = null;
    for (let z = 20; z >= 0; z -= 0.1) {
      place(z, fast); mail.update(1 / 60, v, false);
      if (mail.cue && mail.cueIndex === 0) { cueZ = z; break; }
    }
    assert.notEqual(cueZ, null, '50 km/h approach cues box 0');
    place(cueZ, fast); mail.update(1 / 60, v, true);
    fly(fast);
    const fastEv = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).at(-1);
    assert.equal(fastEv.mailCannon.hit, 'clean');
    assert.ok(fastEv.mailCannon.distance > stoppedEv.mailCannon.distance, 'moving throw is farther');
    assert.ok(fastEv.mailCannon.speed > 10, 'moving throw carries launch speed');
    feedback.update(1 / 60, true);
    assert.ok(feedback.last.points > stoppedPts, `fast clean (${feedback.last.points}) beats stopped clean (${stoppedPts})`);
    assert.match(feedback.last.text, /^\+\d+ · \d+ m · \d+ km\/h · CLEAN$/);

    // 3) Stuffed box bounce on box 1 (at 30 Hz so the step crosses straight into the opening) -> hit-and-fall-out scores less, AND ground complaint still fires.
    mail.throwHelp = false;
    const complaintsBeforeStuffed = shift.complaints.all.length;
    const countBeforeStuffed = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    mail.thrown = 0;
    place(-40, 0);
    eye.position.set(0.43, 1.05, -40); eye.updateMatrixWorld();
    mail.update(1 / 30, v, true);
    fly(0, 240, 1 / 30);
    const afterStuffed = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(afterStuffed.length, countBeforeStuffed + 1, 'stuffed bounce reports a fallout mailCannon event');
    assert.equal(afterStuffed.at(-1).mailCannon.hit, 'fallout');
    assert.ok(shift.complaints.all.length > complaintsBeforeStuffed, 'stuffed bounce keeps ground complaint');
    feedback.update(1 / 60, true);
    assert.equal(pill.attributes['data-hit'], 'fallout');
    assert.match(feedback.last.text, /FELL OUT$/);
    assert.ok(feedback.last.points < stoppedPts, `fallout (${feedback.last.points}) scores less than clean (${stoppedPts})`);

    // 4) Rim graze on box 0 (hitsMailboxBody true, entersMailbox false) -> fallout + complaint.
    mail.thrown = 0; mail.throwHelp = false;
    const countBeforeRim = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    const deliveredBeforeRim = mail.delivered;
    // Shift z by +0.16 m so piece clips the door edge (outside halfWidth 0.109, inside width/2 + 0.14 = 0.265).
    place(0.16, 0); eye.position.set(0.43, 1.05, 0.16); eye.updateMatrixWorld();
    mail.update(1 / 60, v, true);
    fly(0);
    assert.equal(mail.delivered, deliveredBeforeRim, 'rim graze does not deliver');
    const afterRim = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(afterRim.length, countBeforeRim + 1, 'rim graze emits fallout event');
    assert.equal(afterRim.at(-1).mailCannon.hit, 'fallout');

    // 5) Non-due box 2 opening hit -> rejected, falls out, emits fallout event.
    mail.thrown = 0; mail.throwHelp = false;
    const countBeforeNonDue = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    place(-80, 0); eye.position.set(0.43, 1.05, -80); eye.updateMatrixWorld();
    mail.update(1 / 60, v, true);
    fly(0);
    const afterNonDue = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(afterNonDue.length, countBeforeNonDue + 1, 'non-due box hit emits fallout event');
    assert.equal(afterNonDue.at(-1).mailCannon.hit, 'fallout');

    // 5b) Pre-existing down box 3 ground drop -> delivered with hit === 'drop' (no clean opening bonus).
    mail.thrown = 0; mail.throwHelp = true;
    const countBeforeDownDrop = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    place(-120, 0); mail.update(1 / 60, v, false);
    assert.equal(mail.cue, true, 'pre-existing down box cues ground drop');
    mail.update(1 / 60, v, true);
    fly(0);
    const downDropEv = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(downDropEv.length, countBeforeDownDrop + 1, 'pre-existing down drop emits mailCannon event');
    assert.equal(downDropEv.at(-1).mailCannon.hit, 'drop');
    assert.equal(downDropEv.at(-1).mailCannon.target, 3);

    // 5c) Community cabinet site (index 5) delivery -> delivered with hit === 'drop'.
    mail.thrown = 0; mail.throwHelp = true;
    const countBeforeSite = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    place(-160, 0); mail.update(1 / 60, v, false);
    assert.equal(mail.cue, true, 'community cabinet cues');
    mail.update(1 / 60, v, true);
    fly(0);
    const siteEv = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(siteEv.length, countBeforeSite + 1, 'community cabinet delivery emits mailCannon event');
    assert.equal(siteEv.at(-1).mailCannon.hit, 'drop');
    assert.equal(siteEv.at(-1).mailCannon.target, 5);

    // 5d) Rim hit captured while airborne stays valid even if the box is knocked down before the piece lands.
    mail.thrown = 0; mail.throwHelp = false;
    const countBeforeLateKnock = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    place(-79.84, 0); eye.position.set(0.43, 1.05, -79.84); eye.updateMatrixWorld();
    mail.update(1 / 60, v, true);
    let knockedAfterRim = false;
    for (let n = 0; n < 240 && mail.pieces.some(p => p.state === 'flying'); n++) {
      mail.update(1 / 60, v, false);
      if (!knockedAfterRim && mail.pieces.some(p => p.state === 'flying' && p.hitBox === 2)) {
        props.knockMailbox(2, 6, 0);
        knockedAfterRim = true;
      }
    }
    assert.equal(knockedAfterRim, true, 'box 2 was knocked down after airborne rim contact');
    const afterLateKnock = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND);
    assert.equal(afterLateKnock.length, countBeforeLateKnock + 1, 'earlier rim hit retains fallout event after later box knockdown');
    assert.equal(afterLateKnock.at(-1).mailCannon.hit, 'fallout');

    // 6) Oversize parcel knockdown inside 12 m on box 0 -> knocks box down, emits NO mailCannon event.
    mail.thrown = 8; mail.throwHelp = false;
    const countBeforeOversize = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    place(0.07, 0); eye.position.set(0.43, 1.22, 0.07); eye.updateMatrixWorld();
    mail.update(1 / 60, v, true);
    fly(0);
    assert.equal(props.mail[0].motion.down, true, 'oversize parcel knocks box down');
    assert.equal(shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length, countBeforeOversize, 'oversize knockdown emits no mailCannon score');

    // 7) Pure miss far from every box -> NO mailCannon event, customer complaint (lawnMail/ditchMail) still fires.
    mail.thrown = 0; mail.throwHelp = false;
    const shotsBeforeMiss = feedback.shots;
    const countBeforeMiss = shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length;
    const groundBeforeMiss = mail.lawn + mail.ditch;
    // Throw at z = 55 (15 m past box 4 at z = 40; box 4 has no prior complaint on this shift).
    const complaintsBeforeMiss = shift.complaints.all.length;
    place(55, 0); eye.position.set(0.43, 1.36, 55); eye.updateMatrixWorld();
    mail.update(1 / 60, v, true);
    fly(0);
    assert.equal(mail.lawn + mail.ditch, groundBeforeMiss + 1, 'miss lands on ground');
    assert.equal(shift.score.recent.filter(e => e.kind === MAIL_CANNON_KIND).length, countBeforeMiss, 'miss emits no mailCannon event');
    assert.equal(feedback.shots, shotsBeforeMiss, 'miss never increments feedback shots');
    assert.ok(shift.complaints.all.length > complaintsBeforeMiss, 'pure miss still files a customer complaint');
    assert.ok(['lawnMail', 'ditchMail'].includes(shift.complaints.all.at(-1).kind), `pure miss complaint kind: ${shift.complaints.all.at(-1).kind}`);

    // 8) Protected place: event is reported on stream but scores 0 and feedback ignores it.
    const shotsBeforeChurch = feedback.shots;
    shift.placeAt = () => 'church';
    shift.reportMailCannon({ target: 0, x: 3.4, z: 0, distance: 15, speed: 12, hit: 'clean' });
    assert.equal(feedback.shots, shotsBeforeChurch, 'protected place scores nothing in feedback');
    shift.placeAt = () => 'route';

    // 9) Timer expiry and reset hide the pill cleanly.
    feedback.update(4, true);
    assert.equal(feedback.visible, false);
    assert.equal(pill.hidden, true, 'pill hides after timeout');
    shift.reportMailCannon({ target: 0, x: 3.4, z: 0, distance: 15, speed: 12, hit: 'clean' });
    feedback.update(0.1, true);
    assert.equal(feedback.visible, true);
    shift.retry();
    feedback.update(0.1, true);
    assert.equal(feedback.visible, false, 'new shift clears feedback');
    assert.equal(feedback.shots, 0);
    assert.equal(feedback.total, 0);
    feedback.dispose();

    // 10) Get Fired parity: pill displays the exact ScoreBook award (novelty x2 first, repeat x0.75 second).
    const firedShift = new Shift(props, mail, roads, terrain, house, [0, 0], true, new URLSearchParams('run=1'), () => {}, true, true);
    const firedRun = new FiredRun(firedShift, { offer() {}, close() {} }, false, () => {});
    const firedFeedback = new MailCannonFeedback(firedShift.score, false, e => firedRun.awardOf(e));
    const standalone = mailCannonPoints({ distance: 12, speed: 18, hit: 'clean', target: 0 });
    firedShift.reportMailCannon({ target: 0, x: 3.4, z: 0, distance: 12, speed: 18, hit: 'clean' });
    const firstTotal = firedRun.book.total;
    assert.equal(firedFeedback.last.points, firstTotal, 'Get Fired first throw pill matches ScoreBook novelty award');
    assert.ok(firedFeedback.last.points > standalone, `first throw (${firedFeedback.last.points}) includes novelty > standalone (${standalone})`);
    firedShift.elapsed += 10 * 120;
    firedShift.reportMailCannon({ target: 0, x: 3.4, z: 0, distance: 12, speed: 18, hit: 'clean' });
    const secondAward = firedRun.book.total - firstTotal;
    assert.equal(firedFeedback.last.points, secondAward, 'Get Fired second throw pill matches ScoreBook repeat award');
    assert.ok(firedFeedback.last.points < standalone, `repeat throw (${firedFeedback.last.points}) includes repeat decay < standalone (${standalone})`);
    firedFeedback.dispose();
  });

  console.log(`PASS mail cannon: ${passed} groups (distance, speed, clean bonus, rim/stuffed/non-due fallout, late knockdown retention, community/down drops, oversize guard, pure miss complaint, Get Fired parity, protected place, feedback lifecycle, Mabou/Judique gating)`);
}

if (!process.argv.includes('--mutations')) {
  runBase();
} else {
  runBase();
  const mutants = [
    ['distance ignored', 'clamp(distance / m.distance, m.minDistance, m.maxDistance)', '1', 'mail-cannon-rules'],
    ['speed ignored', 'clamp(1 + (speed / m.speed) * m.speedBonus, 1, m.maxSpeed)', '1', 'mail-cannon-rules'],
    ['no clean bonus', "f.hit === 'clean' ? m.clean :", "f.hit === 'clean' ? m.drop :", 'mail-cannon-rules'],
    ['fallout pays like clean', ': m.fallout;', ': m.clean;', 'mail-cannon-rules'],
    ['miss scores', "if (f.hit === 'miss') return 0;", 'if (false) return 0;', 'mail-cannon-rules'],
    ['rim body hit disabled', 'const body = this.props.mailBodyHit(ax, ay, az, p.x, p.y, p.z);', 'const body = -1;', 'mail'],
    ['stuffed bounce ignored', "if (condition === 'stuffed') {\n      p.rejected = true; p.vx *= -.4; p.vz *= -.4; p.vy = .8;\n      if (this.props && index < this.props.mail.length && p.hitBox < 0) {", "if (condition === 'stuffed') {\n      p.rejected = true; p.vx *= -.4; p.vz *= -.4; p.vy = .8;\n      if (false) {", 'mail'],
    ['mailCannon unsized in score-rules', 'if (e.kind === MAIL_CANNON_KIND && e.mailCannon) return mailCannonSize(e.mailCannon);', 'if (e.kind === MAIL_CANNON_KIND && e.mailCannon) return 1;', 'score-rules'],
    ['feedback scores protected places', "if (e.kind !== MAIL_CANNON_KIND || !e.mailCannon || !scores(e)) return;", "if (e.kind !== MAIL_CANNON_KIND || !e.mailCannon) return;", 'mail-cannon-feedback'],
    ['feedback ignores Get Fired award', 'const points = this.award ? this.award(e) : mailCannonPoints(e.mailCannon);', 'const points = mailCannonPoints(e.mailCannon);', 'mail-cannon-feedback'],
    ['shift drops mailCannon event', "if (this.ended || shot.hit === 'miss') return;", 'return;', 'shift'],
  ];
  const dir = mkdtempSync(join(tmpdir(), 'mmm-mail-cannon-'));
  try {
    for (const [name, anchor, replacement, file] of mutants) {
      const sourcePath = resolve(root, `web/src/${file}.ts`);
      const original = readFileSync(sourcePath, 'utf8');
      assert.equal(original.split(anchor).length, 2, `${name}: anchor must match once in ${file}.ts`);
      await build({
        entryPoints: [resolve(root, 'tools/mail-cannon-check.mjs')],
        bundle: true, platform: 'node', format: 'esm', outfile: `${dir}/check.mjs`, logLevel: 'silent',
        plugins: [{
          name: 'mutate',
          setup(b) {
            b.onResolve({ filter: /esbuild\/lib\/main\.js$/ }, a => ({ path: resolve(a.resolveDir, a.path), external: true }));
            b.onLoad({ filter: new RegExp(`/${file}\\.ts$`) }, () => ({
              contents: original.replace(anchor, () => replacement), loader: 'ts', resolveDir: dirname(sourcePath),
            }));
          },
        }],
      });
      const r = spawnSync(process.execPath, [`${dir}/check.mjs`], {
        cwd: root, encoding: 'utf8', timeout: 60000, env: { ...process.env, MMM_ROOT: root },
      });
      assert.notEqual(r.status, 0, `${name} survived`);
      assert.match(r.stderr, /AssertionError/, `${name}: ${r.stderr.slice(0, 400)}`);
      console.log('REJECTED', name);
    }
    console.log(`PASS mail cannon mutations: ${mutants.length} mutants rejected`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
