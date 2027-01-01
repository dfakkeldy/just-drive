// A cab shift in Port Hawkesbury: the stops, the calls, the fares and the whole shift with the real Vehicle.
// Made-up streets run everywhere. `--real` runs the real roads and land in place of them, where data/baked has them.
// Usage: node tools/run-node-check.mjs tools/fares-check.mjs [--real [--fares N] [--seed N] [--part stops|watch|drive]]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { car, flatLand, landDir, network, openLand, readMap } from './cab-world.mjs';
import { CAB_SPEC } from '../web/src/cab/spec.ts';
import { CabDriver } from '../web/src/cab/driver.ts';
import { curbsNear } from '../web/src/cab/route.ts';
import { BAGS, CallDesk, dayPart, fareFor, NAMES } from '../web/src/cab/fares/calls.ts';
import { along, CabJob, PASS_ON, RING_TIME } from '../web/src/cab/fares/job.ts';
import { RANK, STOPS, STOP_REACH } from '../web/src/cab/fares/stops.ts';

const DT = 1 / 60, W = CAB_SPEC.halfWidth, HOLD = { throttle: 0, steer: 0, handbrake: true };
const arg = (name, other) => { const i = process.argv.indexOf(name); return i < 0 ? other : process.argv[i + 1]; };
const quiet = { bodies: [], signal: Infinity, held: false, signalled: () => false };
const body = (x, z, heading = 0) => ({ x, z, heading, vx: 0, vz: 0, halfLength: 2.25, halfWidth: .9 });

/** A shift with one car, stepped in the game's order: pedals, the car, the shift. */
function desk(world, net, village, pose, { stops, seed = 7, part = 'day' } = {}) {
  const v = car(world, CAB_SPEC, pose.x, pose.z, pose.heading), driver = new CabDriver(net, CAB_SPEC), log = [];
  const job = new CabJob({ vehicle: v, driver, net, village, seed, stops, part: () => part, place: (x, z, h) => { v.place(x, z, h); v.speed = v.vx = v.vz = 0; log.push('placed'); return true; } });
  // The player's hands: a second driver that gives the pedals, as a person would who knows the way.
  const hands = new CabDriver(net, CAB_SPEC);
  let phase = '', t = 0;
  const api = { v, driver, job, hands, log, around: quiet, get t() { return t; },
    async run(until, limit = 400, each) {
      for (const end = t + limit; t < end && !until(job, api); t += DT) {
        if (Math.round(t / DT) % 60 === 0) await world.load(v.x, v.z);
        let pedals = driver.drive(DT, v, api.around);
        if (!job.auto && !job.locked) pedals = api.player?.(job, api) ?? HOLD;
        v.update(DT, job.locked ? HOLD : job.hold ? { throttle: v.speed > .5 ? -.4 : 0, steer: 0, handbrake: v.speed < .6 } : pedals ?? { throttle: 0, steer: 0, handbrake: false });
        job.step(DT);
        if (job.phase !== phase) { phase = job.phase; log.push(phase); }
        each?.(job, api);
      }
      assert.ok(until(job, api), `reached in ${limit} s: ${until} (${job.phase}, ${driver.state} ${driver.doing}, ${log.slice(-6)})`);
      return api;
    } };
  return api;
}
/** The player drives the quickest way to the target and takes every call. */
const goodPlayer = (job, a) => {
  if (job.phase === 'call') { job.take(); return HOLD; }
  const t = job.target;
  if (!t) return HOLD;
  const key = `${job.call.id}${job.phase}`;
  if (a.key !== key) { a.key = key; assert.ok(a.hands.request(a.v, { ...t, side: 'same', reach: STOP_REACH }, key).ok); }
  return a.hands.drive(DT, a.v, a.around) ?? HOLD;
};
const paidOnce = job => { assert.equal(new Set(job.fares.map(f => f.id)).size, job.fares.length, 'each fare is paid once'); for (const f of job.fares) assert.ok(f.fare > 0 && f.metres > 0); };

// ---- The table, the phone and the price ----
assert.equal(new Set(STOPS.map(s => s.id)).size, STOPS.length); assert.ok(STOPS.includes(RANK));
for (const s of STOPS) assert.ok(!/\d/.test(s.name) && s.walk >= 1.5, `${s.id}: no civic number`);
for (const n of NAMES) assert.match(n, /^[A-Z][a-z]+$/, 'a first name only');
assert.equal(fareFor(0), 4.5); assert.equal(fareFor(1000), 7); assert.ok(fareFor(3000) > fareFor(2000));
assert.deepEqual([6, 7, 16.9, 17, 21.9, 22, 2].map(dayPart), ['night', 'day', 'day', 'evening', 'evening', 'night', 'night']);

if (process.argv.includes('--real')) await real(); else await madeUp();

async function madeUp() {
  const street = (id, name, pts, more = {}) => ({ id, name, kind: 2, halfWidth: 3.5, pts, ...more });
  const grid = [street(1, 'First Street', [[-200, 0], [0, 0], [200, 0], [800, 0]]), street(2, 'Second Street', [[-200, -360], [800, -360]]), street(3, 'North Road', [[0, 120], [0, -500]]), street(4, 'East Road', [[600, 120], [600, -500]])];
  // Stops on both sides of the streets. North is up: z = -n.
  const at = (id, kind, x, z) => ({ id, kind, name: id, street: '', stand: [x, -z], walk: 5 });
  const stops = [at('rank', 'shops', 100, 4.8), at('first', 'home', 320, 4.8), at('north', 'event', -4.8, -200), at('second', 'home', 300, -364.8), at('east', 'work', 604.8, -200), at('far', 'home', 760, -364.8)];
  const open = (options = {}) => { const world = flatLand(options.roads ?? grid), net = network(world.roads, world.bounds); return desk(world, net, [0, 0], { x: -150, z: 1.6, heading: Math.PI / 2, ...options.pose }, { stops, ...options }); };
  const near = (a, want, m) => assert.ok(Math.hypot(a.v.x - want.x, a.v.z - want.z) < m, `${Math.hypot(a.v.x - want.x, a.v.z - want.z).toFixed(1)} m`);

  {
    // Nobody at the wheel: one start, and five fares in a row with no press in between.
    const a = open({ part: 'night' }); assert.ok(a.job.start(true)); assert.equal(a.job.phase, 'call');
    let most = 0;
    await a.run(j => j.fares.length === 5, 1500, j => { if (j.locked) { most = Math.max(most, Math.abs(a.v.speed)); assert.ok(a.driver.state === 'arrived'); } });
    assert.ok(most < .15, 'the cab stands still while a door is open'); paidOnce(a.job);
    assert.deepEqual(a.log.slice(0, 6), ['call', 'pickup', 'boarding', 'riding', 'alighting', 'call']);
    assert.equal(a.log.filter(p => p === 'boarding').length, 5); assert.equal(a.job.lost, 0);
assert.ok(a.job.fares.every(f => f.tip === 0 && f.self), 'the cab gets no tip');
    assert.ok(a.job.fares.every(f => f.from !== f.to)); assert.ok(new Set(a.job.fares.map(f => f.to)).size >= 3, 'different places');
    assert.ok(Math.abs(a.job.total - a.job.fares.reduce((t, f) => t + f.fare, 0)) < 1e-9);
  }
  {
    // The player's own shift. A good way and a smooth drive give a tip.
    const a = open(); a.player = goodPlayer; assert.ok(a.job.start(false));
    await a.run(() => false || a.t > 6, 8); // the call waits for an answer
    assert.ok(a.job.phase !== 'call', 'the player took it');
    await a.run(j => j.fares.length === 2, 900); paidOnce(a.job);
    for (const f of a.job.fares) { assert.ok(!f.self && f.tip > f.fare * .15 && f.tip <= f.fare * .26, JSON.stringify(f)); assert.deepEqual(f.notes, ['Good route', 'Smooth ride']); }
    assert.equal(a.driver.state, 'idle', 'the cab never took the wheel');
    a.job.end(); assert.equal(a.job.phase, 'over'); assert.equal(a.job.fares.length, 2); a.job.close(); assert.equal(a.job.phase, 'off');
  }
  {
    // A call waits for the player as long as they like. Skip brings another one, and it is not a lost fare.
    const a = open(); a.job.start(false); await a.run(j => !!j.call, 5); const first = a.job.call; await a.run(() => a.t > 30, 40); assert.equal(a.job.call, first); assert.equal(a.job.phase, 'call');
    a.job.skip(); await a.run(j => !!j.call, 5); assert.notEqual(a.job.call.id, first.id); assert.equal(a.job.lost, 0);
  }
  {
    // Driving past is no pickup, at any speed. Stopping across the street is none either, and the panel says why.
    const a = open(); a.job.start(false); await a.run(j => !!j.call, 5); a.job.take(); const t = a.job.target, stop = a.job.stop, right = { rank: Math.PI / 2, first: Math.PI / 2, north: 0, second: -Math.PI / 2, east: 0, far: -Math.PI / 2 }[stop.id];
    const s = Math.sin(right), c = Math.cos(right), put = (ahead, side, heading) => { a.v.place(t.x - c * side + s * ahead, t.z - s * side - c * ahead, heading); a.v.speed = a.v.vx = a.v.vz = 0; };
    for (const speed of [3, 9, 20]) { put(-40, 2.6, right); a.v.speed = speed; a.v.vx = s * speed; a.v.vz = -c * speed; const from = a.t; await a.run(() => a.t > from + 12, 20, j => { if (Math.abs(a.v.speed) > .2) assert.equal(j.phase, 'pickup'); a.player = () => ({ throttle: .3, steer: 0, handbrake: false }); }); assert.equal(a.job.phase, 'pickup'); }
    a.player = () => HOLD;
    put(0, 6.6, right + Math.PI); let from = a.t; await a.run(() => a.t > from + 3, 5); assert.equal(a.job.phase, 'pickup', 'on the other side of the street'); assert.match(a.job.note, /on your right/);
    put(0, 6.6, right); from = a.t; await a.run(() => a.t > from + 3, 5); assert.equal(a.job.phase, 'pickup', 'in the other lane');
    put(8, 2.6, right); from = a.t; await a.run(() => a.t > from + 3, 5); assert.equal(a.job.phase, 'pickup', 'too far along');
    put(3, 2.6, right); await a.run(j => j.phase === 'boarding', 3);
    // Along the street, and not across it or askew. A slow roll past is no stop either, and half a second is too short.
    const b = open(); b.job.start(false); await b.run(j => !!j.call, 5); b.job.take(); b.player = () => HOLD;
    const u = b.job.target, way = { rank: Math.PI / 2, first: Math.PI / 2, north: 0, second: -Math.PI / 2, east: 0, far: -Math.PI / 2 }[b.job.stop.id], S = Math.sin(way), C = Math.cos(way), set = (ahead, side, heading, speed = 0) => { b.v.place(u.x - C * side + S * ahead, u.z - S * side - C * ahead, heading); b.v.speed = speed; b.v.vx = Math.sin(heading) * speed; b.v.vz = -Math.cos(heading) * speed; };
    for (const turn of [90, 45, -60, 179]) { set(-1, 2.9, way + turn * Math.PI / 180); const t0 = b.t; await b.run(() => b.t > t0 + 3, 5); assert.equal(b.job.phase, 'pickup', `turned by ${turn} degrees`); }
    for (const creep of [.4, 1]) { set(-5, 2.6, way, creep); for (let i = 0; i < 300; i++) { b.v.speed = creep; b.v.x += S * creep * DT; b.v.z -= C * creep * DT; b.job.step(DT); } assert.equal(b.job.phase, 'pickup', `a roll at ${creep} m/s`); }
    set(0, 2.6, way); for (let i = 0; i < 36; i++) b.job.step(DT); set(0, 2.6, way, 3); b.job.step(DT); set(0, 2.6, way); for (let i = 0; i < 36; i++) b.job.step(DT); assert.equal(b.job.phase, 'pickup', 'two short stops are not one stop');
  }
  {
    // The passenger walks along the edge of the street and then to the door, and never in the lane.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'boarding', 300);
    const { walk } = a.job, edge = a.job.call.from, [e, n] = edge.stand;
    for (let m = 0; m <= walk.length; m += .2) { const p = along(walk.pts, m), side = Math.abs((p.x - a.v.x) * Math.cos(a.v.heading) + (p.z - a.v.z) * Math.sin(a.v.heading)); assert.ok(side >= W, 'outside the cab'); }
    assert.ok(Math.hypot(walk.pts[0].x - e, walk.pts[0].z + n) < .01); let shut = a.job.doors; assert.ok(shut < .1);
    let most = 0; await a.run(j => j.phase === 'riding', 20, j => { most = Math.max(most, j.doors); }); assert.ok(most === 1 && a.job.doors === 0 && a.job.aboard);
    await a.run(j => j.phase === 'alighting', 300); assert.ok(a.job.aboard); assert.equal(a.job.fares.length, 0, 'paid only after the passenger is out');
    await a.run(j => j.fares.length === 1, 10); assert.ok(!a.job.aboard);
  }
  {
    // Take over on the way, finish the same fare by hand, and give the wheel back. One fare, and no second pickup.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'riding' && a.v.speed > 5, 300);
    const { call } = a.job; a.job.takeWheel(); assert.equal(a.driver.state, 'manual'); assert.ok(!a.job.auto);
    a.player = goodPlayer; await a.run(j => j.phase === 'alighting', 300); assert.equal(a.job.call, call); assert.equal(a.driver.trip, null, 'the trip of the cab is over too');
    await a.run(j => j.fares.length === 1, 20); assert.ok(a.job.fares[0].tip > 0 && !a.job.fares[0].self);
    a.job.letDrive(); await a.run(j => j.fares.length === 3, 900); paidOnce(a.job); assert.ok(a.job.fares[2].self);
    // And on the way to a pickup: the cab goes on with the same call.
    await a.run(j => j.phase === 'pickup' && a.v.speed > 5, 60); const next = a.job.call; a.driver.takeOver(); a.player = () => HOLD; await a.run(j => !j.auto, 1); await a.run(() => Math.abs(a.v.speed) < .1, 20);
    a.job.letDrive(); await a.run(j => j.phase === 'boarding', 300); assert.equal(a.job.call, next);
  }
  {
    // Pause on the way, for a long time, and while the passenger gets in. Nothing goes on, and nothing is lost.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'pickup' && a.v.speed > 6, 60); const { call } = a.job;
    a.job.pause(); await a.run(() => a.driver.state === 'stopped', 40); let from = a.t; await a.run(() => a.t > from + 90, 100); assert.ok(a.job.phase === 'pickup' && a.job.call === call && Math.abs(a.v.speed) < .1);
    a.job.letDrive(); await a.run(j => j.phase === 'boarding', 300); a.job.pause(); await a.run(j => j.phase === 'riding', 20);
    from = a.t; await a.run(() => a.t > from + 30, 40); assert.ok(Math.abs(a.v.speed) < .1 && a.job.phase === 'riding'); a.job.letDrive(); await a.run(j => j.fares.length === 1, 300);
    a.job.pause(); from = a.t; await a.run(() => a.t > from + RING_TIME + 20, 60); assert.equal(a.job.phase, 'call', 'no call is taken while it waits'); a.job.letDrive(); await a.run(j => j.fares.length === 2, 400); paidOnce(a.job);
  }
  {
    // A reset puts the cab on the street near by: the passenger stays. A jump across the town ends the fare with no pay.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'riding' && a.v.speed > 5, 300); const { call } = a.job, p = a.v;
    const back = m => { p.place(p.x - Math.sin(p.heading) * m, p.z + Math.cos(p.heading) * m, p.heading); p.speed = p.vx = p.vz = 0; };
    back(12); await a.run(() => a.v.speed > 3, 30); assert.ok(a.job.call === call && a.job.phase === 'riding' && a.job.auto);
    const to = a.job.target; p.place(to.x, to.z - 2, p.heading); p.speed = p.vx = p.vz = 0; await a.run(j => j.call !== call, 3);
    assert.equal(a.job.fares.length, 0, 'a jump to the destination pays nothing'); assert.equal(a.job.lost, 1); assert.match(a.job.note, /No fare/);
    p.place(-150, 1.6, Math.PI / 2); p.speed = 0; await a.run(j => j.phase === 'boarding', 400); const one = a.job.call;
    back(9); await a.run(j => j.phase === 'pickup', 1); assert.equal(a.job.call, one, 'moved while the door is open: the passenger waits again'); await a.run(j => j.phase === 'riding', 300);
    await a.run(j => j.phase === 'alighting', 400); back(9); await a.run(j => j.phase === 'riding', 1); await a.run(j => j.fares.length === 1, 300); assert.equal(a.job.fares[0].id, one.id);
    await a.run(j => j.phase === 'alighting' && !j.aboard, 600); back(9); await a.run(j => j.fares.length === 2, 1); paidOnce(a.job);
  }
  {
    // Somebody stands at the stop: the cab pulls in behind, and the passenger comes to it.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'pickup', 5); const t = a.job.target, c = curbsNear(a.driver.net, { ...t, side: 'same', reach: STOP_REACH }, W)[0];
    a.around = { ...quiet, bodies: [body(c.x, c.z, c.heading)] }; await a.run(j => j.phase === 'boarding', 300);
    const gap = Math.hypot(a.v.x - c.x, a.v.z - c.z); assert.ok(gap > 5 && gap < STOP_REACH, `${gap.toFixed(1)} m behind`); assert.ok(a.job.walk.length > 5);
    // On the edge of the street until they are level with the door.
    const S = Math.sin(a.v.heading), C = Math.cos(a.v.heading), side = p => (p.x - a.v.x) * C + (p.z - a.v.z) * S, { walk } = a.job;
    for (let m = 0; m < walk.length; m += .2) { const p = along(walk.pts, m), ahead = (p.x - a.v.x) * S - (p.z - a.v.z) * C; assert.ok(Math.abs(ahead) < .1 || side(p) > side(t) - .1, `${side(p).toFixed(1)} m from the middle of the cab`); }
    await a.run(j => j.phase === 'riding', 30);
  }
  {
    // The only street to the passenger is closed: another cab takes the call, and this one takes another call.
    const one = [street(1, 'Only Street', [[0, 0], [1400, 0]])], list = [at('rank', 'shops', 60, 4.8), at('a', 'home', 500, 4.8), at('b', 'home', 640, -4.8), at('c', 'home', 1300, 4.8), at('d', 'home', 1200, -4.8)];
    const a = open({ roads: one, stops: list, pose: { x: 30, z: 1.6, heading: Math.PI / 2 } }); a.job.start(true); await a.run(j => j.phase === 'pickup' && a.v.speed > 4, 9); const { call } = a.job;
    const ahead = Math.sign(a.job.target.x - a.v.x) * 45; a.around = { ...quiet, bodies: [-2.4, 0, 2.4].map(z => body(a.v.x + ahead, z)) };
    await a.run(j => j.call !== call, 200); assert.equal(a.job.lost, 1); assert.match(a.job.note, /Another cab/); a.around = quiet; await a.run(j => j.fares.length === 1, 500);
    // With a passenger the fare goes on. The cab waits, and nobody is put out on a closed street.
    await a.run(j => j.phase === 'riding' && a.v.speed > 6, 500); const ride = a.job.call, way = Math.sign(a.job.target.x - a.v.x) * 60; a.around = { ...quiet, bodies: [-2.4, 0, 2.4].map(z => body(a.v.x + way, z)) };
    const from = a.t; await a.run(() => a.t > from + PASS_ON * 3, 200); assert.ok(a.job.call.id === ride.id && a.job.aboard); a.around = quiet; await a.run(j => j.fares.length === 2, 400); paidOnce(a.job);
  }
  {
    // The jump and a frame without time together, as after a list over the road: still no fare. By hand and by the cab.
    for (const auto of [true, false]) {
      const a = open(); a.player = goodPlayer; a.job.start(auto); await a.run(j => j.phase === 'riding' && a.v.speed > 5, 300); const t = a.job.target;
      a.v.place(t.x, t.z - 2, a.v.heading); a.v.speed = a.v.vx = a.v.vz = 0; a.driver.moved(a.v); a.job.step(0); a.job.step(0); a.player = () => HOLD;
      await a.run(j => j.lost === 1, 2); assert.equal(a.job.fares.length, 0, 'a jump pays nothing');
    }
  }
  {
    // Many short jumps are no drive either.
    const a = open(); a.player = () => HOLD; a.job.start(false); await a.run(j => !!j.call, 5); a.job.take(); const hop = async () => { for (let i = 0; i < 40; i++) { const t = a.job.target, c = a.job.curb, d = Math.hypot(c.x - a.v.x, c.z - a.v.z), k = Math.min(1, 100 / d); a.v.place(a.v.x + (c.x - a.v.x) * k, a.v.z + (c.z - a.v.z) * k, c.heading); a.v.speed = a.v.vx = a.v.vz = 0; a.job.step(DT); if (k === 1) return t; } };
    await hop(); await a.run(j => j.phase === 'riding', 20); await hop(); await a.run(j => j.phase === 'call', 20); assert.equal(a.job.fares.length, 0, 'no pay for a ride without a drive'); assert.equal(a.job.lost, 1);
  }
  {
    // The street of the destination is closed on both sides. The passenger gets out at another stop near by.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'riding', 300); a.job.call = { ...a.job.call, to: stops[0] }; a.job.stopTrip();
    a.v.place(1.7, -300, Math.PI); a.v.speed = a.v.vx = a.v.vz = 0; a.v.x = -1.7; a.job.last = null; a.driver.last = null;
    a.around = { ...quiet, bodies: [40, 200].flatMap(x => [-2.4, 0, 2.4].map(z => body(x, z))) };
    const asked = a.job.call.to, said = new Set(); await a.run(j => j.phase === 'alighting', 1200, j => said.add(j.note)); const { call, walk } = a.job; assert.notEqual(call.to, asked); assert.ok(stops.includes(call.to) && call.to !== call.from, 'another stop of the table');
    assert.ok([...said].some(n => n === `The street is closed. ${call.who.name} gets out at ${call.to.name}.`), [...said].join(' ')); assert.ok(walk.length < 6 && Math.hypot(walk.pts.at(-1).x - call.to.stand[0], walk.pts.at(-1).z + call.to.stand[1]) < .01, 'and its own proven place to stand');
    await a.run(j => j.fares.length === 1, 10);
  }
  {
    // A trip of before the shift, still running or waiting, does not run on into it.
    for (const auto of [true, false]) for (const wait of [true, false]) {
      const a = open(); a.player = () => HOLD; assert.ok(a.driver.request(a.v, { x: 594, z: 60 }, 'before').ok); await a.run(() => a.t > 3, 5); if (wait) a.driver.takeOver();
      a.job.start(auto); assert.equal(a.driver.trip, null); if (auto) await a.run(j => j.fares.length === 1, 400); else { await a.run(() => a.t > 12, 20); assert.ok(a.driver.state === 'idle' && !a.job.auto); }
    }
  }
  {
    // Anybody else may stop or start the driver. The shift follows.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'riding' && a.v.speed > 5, 300); a.driver.stop(a.v); await a.run(j => j.paused, 40); a.job.letDrive(); await a.run(j => j.fares.length === 1, 300);
    await a.run(j => j.phase === 'riding' && a.v.speed > 3 && Math.hypot(j.target.x - a.v.x, j.target.z - a.v.z) > 120, 400); a.job.takeWheel(); a.player = () => ({ throttle: a.v.speed > .3 ? -.3 : 0, steer: 0, handbrake: a.v.speed < .3 }); await a.run(() => Math.abs(a.v.speed) < .1, 20); { const q = a.driver.resume(a.v); assert.ok(q.ok, `${q.reason} ${a.v.x} ${a.v.z} ${a.v.heading}`); } await a.run(j => j.auto, 1); await a.run(j => j.fares.length === 2, 300); assert.ok(a.job.fares[1].tip === 0 && a.job.fares[1].self, 'no tip for the driving of the cab');
    await a.run(j => j.phase === 'pickup' && a.v.speed > 4, 60); a.driver.cancel(a.v); assert.ok(!a.job.auto, 'somebody ended the trip: the player has the wheel');
    a.job.letDrive(); await a.run(() => !!a.driver.trip && a.v.speed > 4, 60); a.job.takeWheel(); a.job.pause(); assert.ok(a.driver.resume(a.v).ok); await a.run(j => j.auto, 1); assert.ok(!a.job.paused, 'a cab that drives is not paused'); a.job.dispose(); assert.equal(a.driver.trip, null, 'nothing runs on after the shift');
  }
  {
    // No trip yet: the cab brakes and waits. It never rolls on with nobody at the wheel, also when it is paused there.
    const a = open(); a.v.speed = a.v.vx = 14; a.job.start(true); const x = a.v.x; await a.run(() => Math.abs(a.v.speed) < .3, 6); assert.ok(a.v.x - x < 40); a.job.pause(); const at = a.v.x, from = a.t; await a.run(() => a.t > from + 20, 30); assert.ok(a.v.x - at < 1 && a.job.phase === 'call'); a.job.letDrive(); await a.run(j => j.fares.length === 1, 400);
  }
  {
    // Out in a field the cab cannot start. It keeps the call, asks for the player, and does not plan a way in every frame.
    const a = open(); a.job.start(true); await a.run(j => j.phase === 'pickup', 8); a.job.takeWheel(); const { call } = a.job; a.v.place(300, 200, 0); a.v.speed = a.v.vx = a.v.vz = 0; a.player = () => HOLD; await a.run(() => a.t > 9, 9);
    let asked = 0; const request = a.driver.request.bind(a.driver); a.driver.request = (...q) => { asked++; return request(...q); };
    const from = a.t; a.job.letDrive(); await a.run(j => !j.auto, 30); assert.ok(asked <= 5 && a.t - from > 5, `${asked} tries in ${(a.t - from).toFixed(1)} s`); assert.ok(a.job.call === call && a.job.lost === 0 && a.job.phase === 'pickup'); assert.match(a.job.note, /needs you/);
    a.v.place(300, 1.6, Math.PI / 2); a.v.speed = 0; a.job.letDrive(); await a.run(j => j.fares.length === 1, 400);
  }
  {
    // The end, in every phase. Nobody is left, no trip runs on, and only a passenger who is out has paid.
    for (const [phase, paid, test] of [['call', 0], ['pickup', 0], ['boarding', 0], ['riding', 0], ['alighting', 0, j => j.aboard], ['alighting', 1, j => !j.aboard]]) {
      const a = open(); a.job.start(true); await a.run(j => j.phase === phase && (!test || test(j)), 400); a.job.end();
      assert.equal(a.job.phase, 'over'); assert.equal(a.job.fares.length, paid, phase); assert.ok(!a.job.call && !a.job.walk && !a.job.aboard && !a.job.locked && !a.driver.trip, phase);
      a.job.end(); assert.equal(a.job.fares.length, paid, 'twice is the same as once');
      const from = a.t; await a.run(() => a.t > from + 5, 6); assert.equal(a.job.phase, 'over');
      assert.ok(a.job.start(false) && a.job.fares.length === 0 && a.job.phase === 'call', 'a new shift is empty');
    }
  }
  {
    // Out in the country: the shift starts at the rank. From a street of the town it starts where the cab is.
    const far = open({ pose: { x: 300, z: 900, heading: 0 } }); assert.ok(far.job.start(true)); assert.deepEqual(far.log, ['placed']); near(far, { x: 100, z: 4.8 }, 5); await far.run(j => j.phase === 'boarding', 300);
    const town = open(); town.job.start(true); assert.deepEqual(town.log, []);
  }
  {
    // A long way round and hard braking cost the tip, and never the fare.
    const a = open(); a.job.start(false); a.player = goodPlayer; await a.run(j => j.phase === 'riding', 300);
    const rough = (j, q) => { const p = goodPlayer(j, q); return Math.floor(q.t) % 3 === 0 && q.v.speed > 6 ? { throttle: -1, steer: 0, handbrake: true } : p; }; a.player = rough;
    await a.run(j => j.fares.length === 1, 600); assert.ok(!a.job.fares[0].notes.includes('Smooth ride'), JSON.stringify(a.job.fares[0])); assert.ok(a.job.fares[0].fare > 0);
    await a.run(j => j.phase === 'riding', 400); a.player = goodPlayer; const quoted = a.job.call.fare; a.job.metres = 0; const extra = a.job.call.metres * 1.2 + 200; a.job.metres += extra; a.job.byHand += extra;
    await a.run(j => j.fares.length === 2, 400); assert.ok(a.job.fares[1].notes.includes('The long way round')); assert.equal(a.job.fares[1].fare, quoted, 'the price was known at the call');
  }
  console.log('PASS made-up streets: fares in a row, a manual shift, no drive-by pickup, take over, pause, reset, jump, a taken curb, a closed street, every end');
}

async function real() {
  const dir = landDir('pointtupper');
  if (!dir) { console.log('SKIP the real town: data/baked/areas/pointtupper is not here'); return; }
  const map = readMap('pointtupper', dir), world = openLand(map), net = network(world.roads, map.bounds), village = map.manifest.village, [E, N] = village, part = arg('--part', 'stops watch drive');
  const phone = new CallDesk(net, village, W, 1), curb = s => phone.curb(s);
  const ring = (line, at, time) => { for (let i = 0; i < 300; i++) { const c = line.ring(at, time); if (c) { looks = Math.max(looks, i); return c; } } return null; }; let looks = 0;
  const inside = (r, e, n) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > n !== yj > n && e < (xj - xi) * (n - yi) / (yj - yi) + xi) c = !c; } return c; };
  const segment = (x, z, [ax, az], [bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t); };
  let streets = [], buildings = []; const all = JSON.parse(readFileSync(`${dir}/buildings.json`, 'utf8')).buildings;
  const wall = (x, z) => { const e = x + E, n = N - z; let g = 99; for (const b of buildings) { if (inside(b.footprint, e, n)) return -1; b.footprint.forEach((p, i) => { g = Math.min(g, segment(e, n, p, b.footprint[(i + 1) % b.footprint.length])); }); } return g; };
  /** Metres outside the edge of the nearest street: the baked roads, the fitted edges and the road lines. */
  const verge = (x, z) => { const s = world.terrain.surfaceAt(x, z), f = map.town.streetFinish?.surface(x, z, 0, 8); let out = Math.min(s?.kind && s.kind < 4 ? s.roadDist - s.halfWidth : 9, f ? f.dist - f.half : 9);
    for (const r of streets) for (let i = 0; i + 1 < r.pts.length; i++) out = Math.min(out, segment(x, z, r.pts[i], r.pts[i + 1]) - r.halfWidth); return out; };

  if (part.includes('stops')) {
    const rows = [];
    for (const s of STOPS) {
      const p = phone.stand(s), c = curb(s);
      buildings = all.filter(b => Math.hypot(b.x - s.stand[0], b.y - s.stand[1]) < 110); streets = world.roads.roads.filter(r => r.kind < 4 && r.pts.some((q, i) => i && segment(p.x, p.z, r.pts[i - 1], q) < 60));
      assert.ok(c, s.id + ': a curb'); await world.load(c.x, c.z, 60);
      assert.equal(c.street, s.street, s.id); assert.ok(c.sameSide && c.distance > 2 && c.distance < 5.6, `${s.id}: ${c.distance.toFixed(1)} m from the cab`);
      // Every other curb within reach is on the same street and the same way, so the passenger never walks round a corner.
      for (const q of curbsNear(net, { ...p, side: 'same', reach: STOP_REACH }, W)) assert.ok(q.street === c.street && Math.cos(q.heading - c.heading) > .9 && Math.hypot(q.x - c.x, q.z - c.z) < 9, `${s.id}: another curb on ${q.street}`);
      const out = [Math.cos(c.heading), Math.sin(c.heading)]; let edge = 9, near = 99, step = 0, h = world.terrain.heightAt(p.x, p.z);
      for (let m = 0; m <= s.walk; m += .5) { const x = p.x + out[0] * m, z = p.z + out[1] * m, y = world.terrain.heightAt(x, z); edge = Math.min(edge, verge(x, z)); near = Math.min(near, wall(x, z)); if (m) step = Math.max(step, Math.abs(y - h) / .5); h = y; }
      // Along the edge of the street too, where the cab stops behind somebody.
      let side = 9; for (let m = -STOP_REACH + 4; m <= 2; m += 1) side = Math.min(side, verge(p.x + Math.sin(c.heading) * m, p.z - Math.cos(c.heading) * m));
      assert.ok(edge > .8 && near > 1 && step < .75, `${s.id}: ${edge.toFixed(1)} m off the street, ${near.toFixed(1)} m from a wall, slope ${step.toFixed(2)}`); assert.ok(side > .2, `${s.id}: along the edge ${side.toFixed(1)} m`);
      rows.push(`${s.id} ${edge.toFixed(1)}/${near.toFixed(0)}`);
    }
    const ways = []; for (const a of STOPS) for (const b of STOPS) if (a !== b) { const m = phone.between(a, b); assert.ok(m > 60 && m < 8000, `${a.id} to ${b.id}: ${m}`); ways.push(m); }
    console.log(`PASS ${STOPS.length} stops, each off the street and clear of walls (metres): ${rows.join(', ')}`); console.log(`PASS ${ways.length} ways between them, ${Math.round(Math.min(...ways))} to ${Math.round(Math.max(...ways))} m`);
    // A long night on the phone: short and long rides, all over the town, nothing twice in a row.
    for (const time of ['day', 'evening', 'night']) {
      const line = new CallDesk(net, village, W, 42), seen = new Set(), pairs = new Set(), metres = []; let at = phone.stand(RANK), last = null;
      for (let i = 0; i < 120; i++) { const c = ring(line, at, time); assert.ok(c && c.from !== c.to && c.metres >= 350 && c.metres <= 5200 && !/\{/.test(c.words) && BAGS.includes(c.who.bag)); assert.ok(!last || c.from !== last.to && c.from !== last.from, 'never the curb where the cab stands'); assert.equal(c.fare, fareFor(c.metres));
        seen.add(c.from.id).add(c.to.id); pairs.add(c.from.id + c.to.id); metres.push(c.metres); last = c; at = phone.stand(c.to); }
      assert.ok(seen.size > STOPS.length * .8 && pairs.size > 75, `${time}: ${seen.size} stops, ${pairs.size} pairs`); assert.ok(metres.filter(m => m < 1100).length > 25 && metres.filter(m => m > 1900).length > 15, 'short and long');
    }
    console.log('PASS 360 calls: short and long, day and night, no fixed loop, at most ' + looks + ' looks for one');
  }
  const pose = { ...map.at(628086.7, 5052826.7), heading: 140 * Math.PI / 180 }, fares = Number(arg('--fares', 4)), seed = Number(arg('--seed', 5));
  for (const [name, auto] of [['watch', true], ['drive', false]]) {
    if (!part.includes(name)) continue;
    await world.load(pose.x, pose.z);
    const a = desk(world, net, village, pose, { seed, part: auto ? 'night' : 'day' }), rows = []; a.player = goodPlayer; assert.ok(a.job.start(auto)); assert.deepEqual(a.log, []);
    let n = 0;
    for (let i = 1; i <= (auto ? fares : 2); i++) { await a.run(j => j.fares.length === i, 2400, (j, q) => { if (j.locked && ++n % 20 === 0) { const p = along(j.walk.pts, j.clock * 1.35); assert.ok(Math.abs(q.v.speed) < .15); const s = (p.x - q.v.x) * Math.cos(q.v.heading) + (p.z - q.v.z) * Math.sin(q.v.heading); assert.ok(s > W, 'the door is on the side of the curb'); } }); const f = a.job.fares.at(-1); rows.push(`${f.name}: ${f.from} to ${f.to}, ${Math.round(f.metres)} m, $${f.fare} + $${f.tip} ${f.notes.join(', ')}`); }
    paidOnce(a.job); assert.equal(a.job.lost, 0); assert.ok(a.job.fares.every(f => f.self === auto && (auto ? f.tip === 0 : f.tip > 0)));
    console.log(rows.join('\n')); console.log(`PASS ${a.job.fares.length} real fares in a row, ${auto ? 'the cab drives' : 'by hand'}, ${Math.round(a.t / 60)} minutes`);
  }
}
