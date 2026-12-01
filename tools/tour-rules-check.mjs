/**
 * Pure Node checks for Self-Driving Tour Mode (web/src/tour-rules.ts).
 * Covers URL parsing, loop/dead-end graph pruning, house & decorated-house preference,
 * calm legal speed & bend/junction/dead-end/signal braking, stuck detection (all 6 modes + escalation),
 * camera choreography, main.ts wiring guards, and (when data/baked exists) 200-hop multi-hour
 * verification across all six Cape Breton areas.
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  MAX_SIGNAL_WAIT,
  RECOVERY_ESCALATE_WINDOW,
  STUCK_AIRBORNE_TIME,
  STUCK_EDGE_TIME,
  STUCK_OFFROAD_MARGIN,
  STUCK_OFFROAD_TIME,
  STUCK_PROGRESS_MIN,
  STUCK_PROGRESS_TIME,
  STUCK_TRAP_MIN,
  STUCK_TRAP_TIME,
  STUCK_WRONGWAY_TIME,
  TOUR_ALT_HOLD,
  TOUR_CHASE_HOLD,
  StuckDetector,
  TourCameraDirector,
  TourPlanner,
  buildTourGraph,
  readTour,
  sampleEdge,
  tourEdgeCruise,
  tourLaneOffset,
  wrapAngle,
} from '../web/src/tour-rules.ts';
import { showcaseIdsForArea } from '../web/src/christmas/showcase-registry.ts';

// 1. URL parsing
assert.equal(readTour(new URLSearchParams()), null, 'absent tour key is off');
assert.equal(readTour(new URLSearchParams('tour=0')), null, 'tour=0 is off');
assert.equal(readTour(new URLSearchParams('tour=off')), null, 'tour=off is off');
assert.equal(readTour(new URLSearchParams('tour=false')), null, 'tour=false is off');
assert.equal(readTour(new URLSearchParams('tour=')), null, 'empty tour is off');

const lightsCfg = readTour(new URLSearchParams('tour=lights'));
assert.ok(lightsCfg, 'tour=lights enables tour');
assert.equal(lightsCfg.kind, 'lights');
assert.equal(lightsCfg.preferChristmas, true);
assert.equal(lightsCfg.preferHouses, true);
assert.equal(lightsCfg.pinnedView, null);

const seatCfg = readTour(new URLSearchParams('tour=lights&view=seat'));
assert.equal(seatCfg?.pinnedView, 'seat', 'view=seat pins seat view');
const chaseCfg = readTour(new URLSearchParams('tour=scenic&view=chase'));
assert.equal(chaseCfg?.kind, 'scenic');
assert.equal(chaseCfg?.preferChristmas, false);
assert.equal(chaseCfg?.pinnedView, 'chase');

const showcaseCfg = readTour(new URLSearchParams('tour=showcase'));
assert.ok(showcaseCfg, 'tour=showcase enables showcase tour');
assert.equal(showcaseCfg.kind, 'showcase');
assert.equal(showcaseCfg.preferChristmas, true);
assert.equal(showcaseCfg.preferHouses, true);

// 2. Synthetic road graph: square loop + dead-end spur + one-way ramp + out-of-bounds road
const squareAndSpur = [
  // Square loop: (0,0) -> (200,0) -> (200,-200) -> (0,-200) -> (0,0)
  { id: 1, name: 'South Street', kind: 2, halfWidth: 3.2, pts: [[0, 0], [200, 0]] },
  { id: 2, name: 'East Street', kind: 2, halfWidth: 3.2, pts: [[200, 0], [200, -200]] },
  { id: 3, name: 'North Street', kind: 2, halfWidth: 3.2, pts: [[200, -200], [0, -200]] },
  { id: 4, name: 'West Street', kind: 2, halfWidth: 3.2, pts: [[0, -200], [0, 0]] },
  // Second loop to the east (rich with houses / decorated houses)
  { id: 5, name: 'Lights Avenue', kind: 2, halfWidth: 3.2, pts: [[200, 0], [420, 0]] },
  { id: 6, name: 'Holly Lane', kind: 2, halfWidth: 3.2, pts: [[420, 0], [420, -200]] },
  { id: 7, name: 'Pine Street', kind: 2, halfWidth: 3.2, pts: [[420, -200], [200, -200]] },
  // Dead-end spur off (200,0) heading south with lots of buildings (must be pruned as non-cycle!)
  { id: 8, name: 'Dead End Spur', kind: 2, halfWidth: 3.2, pts: [[200, 0], [200, 180]] },
  // One-way ramp must be excluded
  { id: 9, name: 'Highway 104 WB Ramp', kind: 1, halfWidth: 3.6, pts: [[0, 0], [-150, 0]] },
  // Narrow path (< 2.2 m) excluded
  { id: 10, name: 'Narrow Lane', kind: 3, halfWidth: 1.5, pts: [[0, -200], [-100, -200]] },
  // Track (kind 4) excluded
  { id: 11, name: 'Woods Track', kind: 4, halfWidth: 3.0, pts: [[0, -200], [0, -350]] },
];
const syntheticBuildings = [
  // Put many houses on Dead End Spur (to prove loop preference still avoids dead ends!)
  ...Array.from({ length: 10 }, (_, i) => ({ id: 100 + i, x: 215, z: 20 + i * 15, kind: 'house' })),
  // Put decorated houses on Lights Avenue (road 5)
  { id: 201, x: 260, z: -18, kind: 'house' },
  { id: 202, x: 310, z: -18, kind: 'house' },
  { id: 203, x: 360, z: -18, kind: 'house' },
  // One ordinary house on East Street (road 2)
  { id: 301, x: 218, z: -100, kind: 'house' },
];
const decoratedIds = new Set([201, 202, 203]);
const graph = buildTourGraph(squareAndSpur, syntheticBuildings, [-500, -500, 600, 500], null, {
  isNight: true,
  decoratedIds,
  preferLights: true,
});

assert.equal(graph.hasLoops, true, 'synthetic graph has loops');
assert.equal(graph.edges.some(e => e.roadId === 9), false, 'one-way ramp excluded');
assert.equal(graph.edges.some(e => e.roadId === 10), false, 'narrow road excluded');
assert.equal(graph.edges.some(e => e.roadId === 11), false, 'track excluded');

const spurEdges = graph.edges.filter(e => e.roadId === 8);
assert.equal(spurEdges.length, 2, 'dead-end spur exists as two directed edges');
const spurIntoDeadEnd = spurEdges.find(e => Math.cos(wrapAngle(e.startHeading - Math.PI)) > 0.9);
const spurOutOfDeadEnd = spurEdges.find(e => Math.cos(wrapAngle(e.startHeading)) > 0.9);
assert.ok(spurIntoDeadEnd && spurOutOfDeadEnd, 'both spur directions exist');
assert.equal(spurIntoDeadEnd.inCycle, false, 'edge entering dead-end spur is pruned out of inCycle');
assert.equal(spurOutOfDeadEnd.inCycle, true, 'edge exiting dead-end spur back to loop remains inCycle');

const lightsEdge = graph.edges.find(e => e.roadId === 5 && e.startHeading > 0);
const eastEdge = graph.edges.find(e => e.roadId === 2 && e.startHeading < 0.5 && e.startHeading > -0.5);
assert.ok(lightsEdge && eastEdge, 'Lights Avenue and East Street edges exist');
assert.equal(lightsEdge.inCycle, true);
assert.equal(lightsEdge.decoratedCount, 3);
assert.ok(lightsEdge.scenicScore > eastEdge.scenicScore * 3, 'decorated houses at night boost Lights Avenue score strongly');

// Verify night decorated bonus exceeds plain daytime without decorations
const graphPlain = buildTourGraph(squareAndSpur, syntheticBuildings, [-500, -500, 600, 500], null, {
  isNight: false,
  decoratedIds: undefined,
  preferLights: true,
});
const lightsPlain = graphPlain.edges.find(e => e.roadId === 5 && e.startHeading > 0);
assert.ok(lightsEdge.scenicScore > lightsPlain.scenicScore + 25, 'decoratedIds at night add substantial scenic bonus');

// Verify planner arriving at (200, 0) from South Street chooses Lights Avenue (NOT Dead End Spur, NOT East Street)
const planner = new TourPlanner(graph, true, true);
const southFwd = graph.edges.find(e => e.roadId === 1 && Math.abs(wrapAngle(e.startHeading - Math.PI / 2)) < 0.1);
assert.ok(southFwd, 'South Street eastbound edge exists');
planner.setEdge(southFwd.id, 0);
assert.equal(graph.edges[planner.nextEdge].roadId, 5, 'planner prefers decorated Lights Avenue over dead-end spur and sparse East Street');
assert.equal(graph.edges[planner.nextEdge].inCycle, true, 'planner never enters dead-end spur when loops exist');

// Verify long-run multi-hour simulation (2,000 hops): zero dead ends, visits both loops, bounded familiarity
const visitedRoadIds = new Set();
for (let i = 0; i < 2000; i++) {
  const e = graph.edges[planner.currentEdge];
  assert.equal(e.inCycle, true, `hop ${i}: stays on loop network`);
  visitedRoadIds.add(e.roadId);
  assert.ok(planner.nextEdge >= 0, `hop ${i}: always has valid next edge`);
  planner.setEdge(planner.nextEdge, 0);
}
assert.ok(visitedRoadIds.has(1) && visitedRoadIds.has(2) && visitedRoadIds.has(3) && visitedRoadIds.has(4) && visitedRoadIds.has(5), 'familiarity decay explores both western and eastern loops');
assert.ok(!visitedRoadIds.has(8), 'never enters dead-end spur');
assert.ok(planner.familiarity.every(v => Number.isFinite(v) && v >= 0 && v <= 20), 'familiarity stays bounded over 2,000 hops');

// 3. Calm speed, curvature bend braking, junction braking, signal stop, and dead-end turnaround
const baseVehicle = {
  x: 0, z: 0, heading: Math.PI / 2, speed: 12,
  wheelbase: 2.7, halfWidth: 0.9, maxSteer: 0.52, gripLock: 0.9, cornering: 1.0, surfaceName: 'paved',
};
const cmd = { throttle: 0, steer: 0, handbrake: false, targetSpeed: 0, turnaroundReady: false };

// Straight vs sharp bend braking test
const bendRoad = [
  { id: 50, name: 'Hairpin Road', kind: 1, halfWidth: 3.6, pts: [[0, 0], [60, 0], [72, -12], [60, -24], [0, -24]] },
  { id: 51, name: 'Return Road', kind: 1, halfWidth: 3.6, pts: [[0, -24], [0, 0]] },
];
const bendGraph = buildTourGraph(bendRoad, [], [-200, -200, 200, 200], null, { isNight: false });
const bendPlanner = new TourPlanner(bendGraph, false, false);
const approachEdge = bendGraph.edges.find(e => e.roadId === 50 && Math.abs(wrapAngle(e.startHeading - Math.PI / 2)) < 0.1);
assert.ok(approachEdge, 'bend approach edge exists');
bendPlanner.setEdge(approachEdge.id, 30);
const straightCruise = tourEdgeCruise(approachEdge, false, false);
const bendCmd = bendPlanner.stepControl({ ...baseVehicle, x: 38, z: tourLaneOffset(3.6, 0.9), heading: Math.PI / 2, speed: 14 }, Infinity, cmd);
assert.ok(bendCmd.targetSpeed < straightCruise - 2.0, `bend braking slows target (${bendCmd.targetSpeed.toFixed(2)} vs cruise ${straightCruise.toFixed(2)})`);
assert.ok(bendCmd.throttle < 0, 'approaching hairpin at 14 m/s applies calm braking');

// Signal stop test
const sigCmd = bendPlanner.stepControl({ ...baseVehicle, x: 10, z: tourLaneOffset(3.6, 0.9), heading: Math.PI / 2, speed: 10 }, 5.0, cmd);
assert.equal(sigCmd.handbrake, true, 'stops cleanly for red/amber signal stop line');
assert.equal(sigCmd.targetSpeed, 0);

// Dead-end safe turnaround (graph with ONLY a dead-end street)
const deadOnlyGraph = buildTourGraph(
  [{ id: 60, name: 'Cove Road', kind: 2, halfWidth: 3.0, pts: [[0, 0], [150, 0]] }],
  [],
  [-200, -200, 300, 200],
);
assert.equal(deadOnlyGraph.hasLoops, false);
const deadPlanner = new TourPlanner(deadOnlyGraph, false, false);
const deadFwd = deadOnlyGraph.edges[0];
deadPlanner.setEdge(deadFwd.id, 130);
const deadFast = deadPlanner.stepControl({ ...baseVehicle, x: 120, z: 1.4, heading: Math.PI / 2, speed: 10 }, Infinity, cmd);
assert.ok(deadFast.targetSpeed < 6, 'brakes smoothly before dead end');
const deadSlow = deadPlanner.stepControl({ ...baseVehicle, x: 132, z: 1.4, heading: Math.PI / 2, speed: 0.2 }, Infinity, cmd);
assert.equal(deadSlow.turnaroundReady, true, 'requests smooth fade turnaround once stopped before dead end');
const turnPose = deadPlanner.turnaroundPose(0.9);
assert.ok(turnPose, 'turnaroundPose returns valid return pose');
assert.ok(Math.cos(wrapAngle(turnPose.heading - (Math.PI / 2 + Math.PI))) > 0.95, 'turnaround faces back out on opposite carriageway');

// 4. StuckDetector: all six failure modes, signal wait cap, and recovery escalation
const okSample = (over = {}) => ({
  x: 0, z: 0, heading: 0, speed: 8,
  roadDist: 1.2, roadHalfWidth: 3.2, roadHeading: 0,
  airborne: false, vehicleStuck: false, waitingAtSignal: false, atEdge: false, edgeId: 7,
  ...over,
});

// 4a. Normal progress never false-triggers over 60 seconds
{
  const det = new StuckDetector();
  for (let i = 0; i < 60; i++) {
    const res = det.tick(1.0, okSample({ z: -i * 8 }));
    assert.equal(res, null, `normal driving at t=${i}s must not trigger stuck`);
  }
}

// 4b. No-progress stuck detection
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < STUCK_PROGRESS_TIME + 2; i++) {
    got = det.tick(1.0, okSample({ x: 0, z: -0.5, speed: 0.1 }));
    if (got) break;
  }
  assert.equal(got?.reason, 'no-progress', 'stalled car triggers no-progress');
  assert.equal(got?.escalate, false, 'first recovery on edge does not escalate');
  // Second stall on same edge within RECOVERY_ESCALATE_WINDOW escalates!
  let second = null;
  for (let i = 0; i < STUCK_PROGRESS_TIME + 2; i++) {
    second = det.tick(1.0, okSample({ x: 0, z: -0.5, speed: 0.1 }));
    if (second) break;
  }
  assert.equal(second?.reason, 'no-progress');
  assert.equal(second?.escalate, true, 'repeated stall on same edge within window escalates to alternate road');
  assert.ok(RECOVERY_ESCALATE_WINDOW >= 20);
}

// 4c. Legitimate red-light wait is excused up to MAX_SIGNAL_WAIT, then caught
{
  const det = new StuckDetector();
  for (let i = 0; i < 20; i++) {
    assert.equal(det.tick(1.0, okSample({ speed: 0, waitingAtSignal: true })), null, 'red light wait < MAX_SIGNAL_WAIT is excused');
  }
  let expired = null;
  for (let i = 0; i < MAX_SIGNAL_WAIT + STUCK_PROGRESS_TIME + 2; i++) {
    expired = det.tick(1.0, okSample({ speed: 0, waitingAtSignal: true }));
    if (expired) break;
  }
  assert.equal(expired?.reason, 'no-progress', 'broken signal past MAX_SIGNAL_WAIT still triggers stuck recovery');
}

// 4d. Off-road stuck detection
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < 6; i++) {
    got = det.tick(0.6, okSample({ z: -i * 4, roadDist: 3.2 + STUCK_OFFROAD_MARGIN + 1.5 }));
    if (got) break;
  }
  assert.equal(got?.reason, 'off-road', 'sustained off-road triggers off-road recovery');
  assert.ok(STUCK_OFFROAD_TIME > 0);
}

// 4e. Wrong-way stuck detection
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < 10; i++) {
    got = det.tick(0.5, okSample({ z: i * 3, heading: Math.PI, roadHeading: 0 }));
    if (got) break;
  }
  assert.equal(got?.reason, 'wrong-way', 'driving wrong way triggers wrong-way recovery');
  assert.ok(STUCK_WRONGWAY_TIME > 0);
}

// 4f. Airborne / water hang detection
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < 8; i++) {
    got = det.tick(0.5, okSample({ z: -i * 2, airborne: true }));
    if (got) break;
  }
  assert.equal(got?.reason, 'airborne', 'sustained airborne triggers airborne recovery');
  assert.ok(STUCK_AIRBORNE_TIME > 0);
}

// 4g. Edge-wall detection (immediately escalates)
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < 8; i++) {
    got = det.tick(0.5, okSample({ z: -i * 2, atEdge: true }));
    if (got) break;
  }
  assert.equal(got?.reason, 'edge-wall', 'edge wall triggers edge-wall recovery');
  assert.equal(got?.escalate, true, 'edge-wall escalates away from boundary');
  assert.ok(STUCK_EDGE_TIME > 0);
}

// 4h. Oscillation / trap detection (moves >= STUCK_PROGRESS_MIN back and forth, but never >= STUCK_TRAP_MIN)
{
  const det = new StuckDetector();
  let got = null;
  for (let i = 0; i < STUCK_TRAP_TIME + 4; i++) {
    const z = i % 2 === 0 ? 0 : -(STUCK_PROGRESS_MIN + 1.5);
    assert.ok(Math.abs(z) < STUCK_TRAP_MIN);
    got = det.tick(1.0, okSample({ z }));
    if (got) break;
  }
  assert.equal(got?.reason, 'oscillating', 'back-and-forth trap triggers oscillating recovery');
  assert.equal(got?.escalate, true, 'oscillating escalates to alternate road');
}

// 4i. Recovery pose skips to alternate loop edge on escalation
{
  const recPlanner = new TourPlanner(graph, true, true);
  recPlanner.setEdge(southFwd.id, 10);
  const normalRec = recPlanner.recoveryPose(0.9, false);
  assert.ok(normalRec && recPlanner.currentEdge === southFwd.id, 'first recovery advances along current edge');
  const escRec = recPlanner.recoveryPose(0.9, true);
  assert.ok(escRec && recPlanner.currentEdge !== southFwd.id, 'escalated recovery switches to alternate loop edge');
}

// 5. TourCameraDirector choreography
{
  const pinnedSeat = new TourCameraDirector('seat');
  pinnedSeat.update(100, 10, 1);
  assert.equal(pinnedSeat.shot, 'seat', 'pinned seat stays seat');

  const dir = new TourCameraDirector(null);
  assert.equal(dir.shot, 'chase', 'starts in calm chase view');
  dir.update(TOUR_CHASE_HOLD + 0.5, 5, 1);
  assert.equal(dir.shot, 'side', 'switches to side view when passing houses');
  assert.equal(dir.sideDir, -1, 'places side camera opposite the houses to view lit houses');
  assert.equal(dir.blend, 0, 'exterior-to-exterior transition starts smooth blend');
  dir.update(TOUR_ALT_HOLD + 0.5, 5, 1);
  assert.equal(dir.shot, 'chase', 'returns to chase view after alternate shot');
  dir.update(TOUR_CHASE_HOLD + 0.5, 5, 1);
  assert.equal(dir.shot, 'high', 'cycles to high follow view');
  dir.update(TOUR_ALT_HOLD + 0.5, 5, 1);
  assert.equal(dir.shot, 'chase');
  dir.update(TOUR_CHASE_HOLD + 0.5, 5, 1);
  assert.equal(dir.shot, 'seat', 'cycles to seat view');
  assert.equal(dir.blend, 1, 'seat view cuts cleanly without slicing roof');
}

// 6. Wiring guards in main.ts (works both from repo root and web/)
const repoRoot = existsSync('web/src/main.ts') ? process.cwd() : resolve(process.cwd(), '..');
const mainSource = readFileSync(resolve(repoRoot, 'web/src/main.ts'), 'utf8');
assert.ok(mainSource.includes("const tourRaw = params.get('tour')"), 'main.ts reads tour parameter');
assert.ok(mainSource.includes("const tourChunk = tourConfig ? early(import('./tour')) : null;"), 'tour module lazy-loads only when active');
assert.ok(mainSource.includes('const gameMode = tourConfig || ERA.explore'), 'tour forces explore mode (no mail / Get Fired)');
assert.ok(mainSource.includes('!tourConfig && ERA.modern && params.get(\'traffic\')'), 'tour disables ambient traffic collisions');
assert.ok(mainSource.includes('!tourConfig && driverEnabled('), 'tour disables AI driver collisions');
assert.ok(mainSource.includes('AREA.animals && !tourConfig'), 'tour disables road-blocking animals');
assert.ok(mainSource.includes('!droneVehicle && !tourConfig'), 'tour disables multiplayer');
assert.ok(mainSource.includes('tour.syncRadio(radio'), 'tour syncs radio');

// 6b. Regressions: short 20 m dead end, mid-bridge false junction, wide parallel gap, closed single-polyline ring
{
  // Short 20 m dead-end road: must drive forward before turnaround and not loop in repeated fades.
  const shortG = buildTourGraph([
    { id: 101, name: 'Short Lane', kind: 3, halfWidth: 3.0, pts: [[0, 0], [0, -20]] },
  ]);
  const sp = new TourPlanner(shortG, false, true);
  const startPose = sp.pickStart(0, 0, 0.9);
  assert.ok(startPose, 'short dead end picks a valid start pose');
  const cmd = { throttle: 0, steer: 0, handbrake: false, targetSpeed: 0, turnaroundReady: false };
  const baseV = { wheelbase: 2.6, halfWidth: 0.9, maxSteer: 0.65, gripLock: 0.85, cornering: 1, surfaceName: 'paved' };
  sp.stepControl({ ...baseV, x: startPose.x, z: startPose.z, heading: startPose.heading, speed: 0 }, Infinity, cmd);
  assert.equal(cmd.turnaroundReady, false, 'short 20 m dead end must not immediately turnaround at start');
  assert.ok(cmd.throttle > 0, 'short 20 m dead end accelerates forward first');
  // Approach the end of the 20 m road and slow down -> now turnaround is ready.
  const endPose = sampleEdge(shortG.edges[sp.currentEdge], 16, tourLaneOffset(3.0, 0.9), { x: 0, z: 0, heading: 0 });
  sp.stepControl({ ...baseV, x: endPose.x, z: endPose.z, heading: endPose.heading, speed: 0.2 }, Infinity, cmd);
  assert.equal(cmd.turnaroundReady, true, 'short 20 m dead end requests turnaround near end');
  const turned = sp.turnaroundPose(0.9);
  assert.ok(turned, 'short 20 m dead end produces reverse turnaround pose');
  sp.stepControl({ ...baseV, x: turned.x, z: turned.z, heading: turned.heading, speed: 0 }, Infinity, cmd);
  assert.equal(cmd.turnaroundReady, false, 'after turnaround on 20 m road, reverse direction drives forward without looping');
  assert.ok(cmd.throttle > 0, 'reverse direction accelerates forward after turnaround');

  // Bridge mid-span crossing must not join to a lower road ending beneath the span.
  const bridgeG = buildTourGraph([
    { id: 201, name: 'High Bridge', kind: 1, halfWidth: 3.5, bridge: true, pts: [[0, 0], [0, -200]] },
    { id: 202, name: 'Under Road', kind: 3, halfWidth: 3.0, bridge: false, pts: [[-80, -100], [0, -100]] },
  ]);
  const bridgeEdges = bridgeG.edges.filter(e => e.roadId === 201);
  assert.equal(bridgeEdges.length, 2, 'bridge is not split mid-span by lower crossing road');
  const underEdge = bridgeG.edges.find(e => e.roadId === 202 && Math.hypot(e.pts[e.pts.length - 1][0], e.pts[e.pts.length - 1][1] + 100) < 1);
  assert.ok(underEdge, 'under road edge exists');
  assert.equal(bridgeG.nodes[underEdge.to].outEdges.some(id => bridgeG.edges[id].roadId === 201), false, 'under road does not connect into mid-span bridge');

  // Parallel roads separated by more than combined half-widths + 2 m must not snap together.
  const parallelG = buildTourGraph([
    { id: 301, name: 'East St', kind: 3, halfWidth: 3.0, pts: [[0, 0], [0, -80]] },
    { id: 302, name: 'West St', kind: 3, halfWidth: 3.0, pts: [[12, 0], [12, -80]] },
  ]);
  assert.equal(parallelG.nodes.length, 4, 'parallel roads 12 m apart do not merge endpoints into false junctions');

  // Transitive cluster-center 12 m gap: Center Rd is a short dead-end stub at (0,0) sharing a node cluster with Left (-6,0) and Right (+6,0).
  // Without endpoint-pair checking, Left -> Right -> Return forms a false loop across the 12 m gap; with canLink, cycle pruning and chooseNextEdge reject it.
  const clusterG = buildTourGraph([
    { id: 311, name: 'Center Stub', kind: 3, halfWidth: 4.0, pts: [[0, 0], [30, 30]] },
    { id: 312, name: 'Left Lane', kind: 3, halfWidth: 2.2, pts: [[-6, 60], [-6, 0]] },
    { id: 313, name: 'Right Lane', kind: 3, halfWidth: 2.2, pts: [[6, 0], [6, -60]] },
    { id: 314, name: 'Return Loop', kind: 2, halfWidth: 4.0, pts: [[6, -60], [-40, -60], [-40, 60], [-6, 60]] },
  ]);
  const leftIn = clusterG.edges.find(e => e.roadId === 312 && Math.hypot(e.pts[e.pts.length - 1][0] + 6, e.pts[e.pts.length - 1][1]) < 1);
  const rightOut = clusterG.edges.find(e => e.roadId === 313 && Math.hypot(e.pts[0][0] - 6, e.pts[0][1]) < 1);
  assert.ok(leftIn && rightOut, 'left inbound and right outbound edges exist');
  assert.equal(leftIn.to, rightOut.from, 'fixture forces both 2.2 m edges into the same cluster node via Center Stub');
  assert.equal(clusterG.hasLoops, false, 'cycle pruning rejects the false 12 m transitive loop');
  const cp = new TourPlanner(clusterG, false, true);
  cp.setEdge(leftIn.id, 0);
  assert.notEqual(cp.nextEdge, rightOut.id, 'chooseNextEdge refuses the 12 m gap onto Right Lane');

  // Valid single-polyline closed ring road (u === v, length >= 60) must stay inCycle, resist seam jitter, and count one lap on end-to-start wrap.
  const ringG = buildTourGraph([
    { id: 401, name: 'Harbour Ring', kind: 2, halfWidth: 3.5, pts: [[0, 0], [60, 0], [80, -40], [60, -80], [0, -80], [-20, -40], [0, 0]] },
  ]);
  assert.equal(ringG.hasLoops, true, 'single-polyline closed ring road is recognized as a loop');
  assert.ok(ringG.edges.every(e => e.inCycle), 'both directions of closed ring road stay inCycle');
  const rp = new TourPlanner(ringG, false, true);
  assert.ok(rp.pickStart(0, 0, 0.9), 'closed ring picks start pose');
  assert.equal(rp.nextEdge, rp.currentEdge, 'closed ring continues forward onto itself');
  const ringEdge = ringG.edges[rp.currentEdge];
  const famBefore = rp.familiarity[rp.currentEdge];
  const seamA = sampleEdge(ringEdge, ringEdge.length - 3.6, tourLaneOffset(3.5, 0.9), { x: 0, z: 0, heading: 0 });
  const seamB = sampleEdge(ringEdge, ringEdge.length - 3.4, tourLaneOffset(3.5, 0.9), { x: 0, z: 0, heading: 0 });
  for (let tick = 0; tick < 30; tick++) {
    const pt = tick % 2 === 0 ? seamA : seamB;
    rp.stepControl({ ...baseV, x: pt.x, z: pt.z, heading: pt.heading, speed: 6 }, Infinity, cmd);
  }
  assert.equal(rp.familiarity[rp.currentEdge], famBefore, 'jittering before the seam without completing a lap never spikes familiarity');
  const pastSeam = sampleEdge(ringEdge, 5, tourLaneOffset(3.5, 0.9), { x: 0, z: 0, heading: 0 });
  rp.stepControl({ ...baseV, x: pastSeam.x, z: pastSeam.z, heading: pastSeam.heading, speed: 6 }, Infinity, cmd);
  assert.equal(rp.currentEdge, ringEdge.id, 'crossing ring seam stays on closed ring');
  assert.ok(rp.along < 15, 'crossing ring seam advances into start of ring');
  assert.ok(rp.familiarity[rp.currentEdge] > famBefore && rp.familiarity[rp.currentEdge] <= famBefore + 1.1, 'completing one lap increments familiarity once');
}

// 6c. Radio temporary tuning preserves saved station for both Mail (mmm.radio) and Just Drive (mmm.radio.just)
{
  const radioSrc = readFileSync(resolve(repoRoot, 'web/src/radio.ts'), 'utf8');
  const tourSrc = readFileSync(resolve(repoRoot, 'web/src/tour.ts'), 'utf8');
  assert.ok(radioSrc.includes('tuneTemporarily(dial: string): boolean'), 'radio.ts exposes temporary non-persisting tune');
  assert.ok(tourSrc.includes('radio.tuneTemporarily(XMAS_DIAL)'), 'tour.ts uses temporary tuning for Christmas station');
  assert.ok(!tourSrc.includes('localStorage'), 'tour.ts never mutates localStorage for either brand');
  // Install a real globalThis.localStorage spy covering both brand keys and invoke tuneTemporarily directly.
  const store = new Map([['mmm.radio', '98.9'], ['mmm.radio.just', '101.5']]);
  let writes = 0;
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => { writes++; store.set(k, String(v)); },
    removeItem: k => { writes++; store.delete(k); },
  };
  try {
    const fnBody = radioSrc.match(/tuneTemporarily\(dial: string\): boolean \{([\s\S]*?)\n  \}/);
    assert.ok(fnBody, 'found tuneTemporarily implementation');
    const tuneTemp = new Function('dial', fnBody[1]);
    for (const brandKey of ['mmm.radio', 'mmm.radio.just']) {
      const fakeRadio = {
        storageKey: brandKey,
        stations: [{ dial: '98.9' }, { dial: '101.5' }, { dial: '105.3' }],
        station: 0,
        initial: true,
        on: false,
        audio: { pause() {} },
        tuneLive() {},
        receive() {},
      };
      assert.equal(tuneTemp.call(fakeRadio, '105.3'), true, `${brandKey}: temporary tune selects 105.3`);
      assert.equal(fakeRadio.station, 2, `${brandKey}: tuned to 105.3 index`);
      assert.equal(tuneTemp.call(fakeRadio, '99.9'), false, `${brandKey}: missing dial returns false`);
    }
    assert.equal(writes, 0, 'zero localStorage writes across both Mail and Just Drive brands');
    assert.equal(store.get('mmm.radio'), '98.9', 'Mail saved station preserved');
    assert.equal(store.get('mmm.radio.just'), '101.5', 'Just Drive saved station preserved');
  } finally {
    globalThis.localStorage = prevStorage;
  }
}

// 6d. Local recorder safety guards: output stays under data/work/*.mp4 (including symlink refusal), ENOSPC backpressure safety, and no streaming endpoints
const recorderSource = readFileSync(resolve(repoRoot, 'tools/record-tour.mjs'), 'utf8');
const recorderSh = readFileSync(resolve(repoRoot, 'tools/record-tour.sh'), 'utf8');
assert.ok(recorderSource.includes('Refusing to write recording outside data/work/'), 'recorder guards output path');
assert.ok(!/rtmp:\/\/|youtube\.com|twitch\.tv|stream_key/i.test(recorderSource + recorderSh), 'recorder contains no streaming/upload endpoints');
assert.ok(!recorderSh.includes("float('$MINUTES')"), 'record-tour.sh passes --minutes as argv, not interpolated Python source');
const { assertLocalWorkOutput, createChunkSink } = await import(resolve(repoRoot, 'tools/record-tour.mjs'));
assert.ok(assertLocalWorkOutput(resolve(repoRoot, 'data/work/tour-recordings/sample.mp4'), repoRoot).endsWith('.mp4'));
assert.throws(() => assertLocalWorkOutput(resolve(repoRoot, 'assets/tour/bad.mp4'), repoRoot), /outside data\/work/);
assert.throws(() => assertLocalWorkOutput(resolve(repoRoot, 'data/work/tour-recordings/bad.webm'), repoRoot), /\.mp4/);
{
  // Symlink escape tests (dangling file symlink + directory symlink under data/work/).
  const fakeRoot = mkdtempSync(resolve(tmpdir(), 'mmm-tour-rec-'));
  try {
    mkdirSync(resolve(fakeRoot, 'data', 'work', 'tour-recordings'), { recursive: true });
    const outsideMp4 = resolve(fakeRoot, 'outside.mp4');
    const danglingLink = resolve(fakeRoot, 'data', 'work', 'tour-recordings', 'dangling.mp4');
    symlinkSync(outsideMp4, danglingLink);
    assert.throws(() => assertLocalWorkOutput(danglingLink, fakeRoot), /symlink/i, 'refuses dangling .mp4 symlink outside data/work');
    const dirEscape = resolve(fakeRoot, 'data', 'work', 'escape');
    symlinkSync(fakeRoot, dirEscape);
    assert.throws(() => assertLocalWorkOutput(resolve(dirEscape, 'out.mp4'), fakeRoot), /symlink/i, 'refuses directory symlink under data/work');
  } finally {
    rmSync(fakeRoot, { recursive: true, force: true });
  }
}
{
  // Backpressure + ENOSPC disk failure must reply HTTP 500 and settle pendingWrites cleanly (no hang).
  const fakeStream = Object.assign(new EventEmitter(), {
    destroyed: false,
    writableEnded: false,
    write(_buf, cb) {
      queueMicrotask(() => {
        const err = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' });
        cb?.(err);
        fakeStream.emit('error', err);
      });
      return false; // simulate backpressure with no subsequent drain event
    },
  });
  const { sink, sinkErrors, waitSinkIdle, stats } = createChunkSink(fakeStream);
  await new Promise(res => sink.listen(0, '127.0.0.1', res));
  try {
    const port = sink.address().port;
    const resp = await fetch(`http://127.0.0.1:${port}/chunk`, { method: 'POST', body: Buffer.from('webm-slice') });
    assert.equal(resp.status, 500, 'ENOSPC under backpressure returns HTTP 500');
    await waitSinkIdle();
    assert.equal(stats().pendingWrites, 0, 'pendingWrites settles to 0 after ENOSPC');
    assert.ok(sinkErrors.some(e => e.includes('ENOSPC')), 'sinkErrors records ENOSPC failure');
  } finally {
    await new Promise(res => sink.close(res));
  }
}

// 7. Real baked land verification across all six areas (skips cleanly on clean-clone CI without data/)
const areas = [
  ['mabou', 'data/baked/terrain'],
  ['porthood', 'data/baked/areas/porthood'],
  ['judique', 'data/baked/areas/judique'],
  ['pointtupper', 'data/baked/areas/pointtupper'],
  ['cansocauseway', 'data/baked/areas/cansocauseway'],
  ['westbay', 'data/baked/areas/westbay'],
];
let checkedAreas = 0;
for (const [name, relDir] of areas) {
  const dir = resolve(repoRoot, relDir);
  if (!existsSync(`${dir}/roads.json`) || !existsSync(`${dir}/manifest.json`)) continue;
  const manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
  const [vx, vn] = manifest.village;
  const rData = JSON.parse(readFileSync(`${dir}/roads.json`, 'utf8'));
  const bData = existsSync(`${dir}/buildings.json`) ? JSON.parse(readFileSync(`${dir}/buildings.json`, 'utf8')) : { buildings: [] };
  const roads = rData.roads.map(r => ({ ...r, pts: r.pts.map(([e, n]) => [e - vx, vn - n]) }));
  const buildings = bData.buildings.map(b => ({ id: b.buildingId ?? b.id, x: b.x - vx, z: vn - b.y, kind: b.kind }));
  const half = manifest.size / 2;
  const bounds = [-half + 120, -half + 120, half - 120, half - 120];
  const g = buildTourGraph(roads, buildings, bounds, null, { isNight: true, preferLights: true });
  assert.equal(g.hasLoops, true, `${name}: baked road network must have forward-drivable loops`);
  const p = new TourPlanner(g, true, true);
  const start = p.pickStart(0, 0, 0.9);
  assert.ok(start && Number.isFinite(start.x) && Number.isFinite(start.z), `${name}: valid start pose`);
  const seen = new Set();
  for (let step = 0; step < 200; step++) {
    const e = g.edges[p.currentEdge];
    assert.equal(e.inCycle, true, `${name} step ${step}: stays on loop`);
    seen.add(e.roadName ?? `#${e.roadId}`);
    assert.ok(p.nextEdge >= 0, `${name} step ${step}: no dead end`);
    const next = g.edges[p.nextEdge];
    const endPt = e.pts[e.pts.length - 1], startPt = next.pts[0];
    const gap = Math.hypot(endPt[0] - startPt[0], endPt[1] - startPt[1]);
    const maxGap = e.halfWidth + next.halfWidth + 3.0;
    assert.ok(gap <= maxGap, `${name} step ${step}: transition gap ${gap.toFixed(1)}m > ${maxGap.toFixed(1)}m (${e.roadName} -> ${next.roadName})`);
    p.setEdge(p.nextEdge, 0);
  }
  assert.ok(seen.size >= 5, `${name}: tours at least 5 distinct roads (got ${seen.size})`);
  assert.ok(p.familiarity.every(v => Number.isFinite(v) && v >= 0 && v <= 20), `${name}: familiarity bounded`);

  // Showcase tour route: visits EVERY showcase house in Mabou (10), Port Hood (10) and Judique (7) with 0 dead ends and verified geometric proximity
  const scIds = showcaseIdsForArea(name);
  if (scIds.size > 0) {
    const scGraph = buildTourGraph(roads, buildings, bounds, null, { isNight: true, preferLights: true, showcaseIds: scIds });
    const scPlanner = new TourPlanner(scGraph, true, true, true);
    assert.equal(scPlanner.totalShowcaseIds.size, scIds.size, `${name}: all ${scIds.size} showcase houses lie on tour loop edges`);
    const scStart = scPlanner.pickStart(0, 0, 0.9);
    assert.ok(scStart && Number.isFinite(scStart.x), `${name}: showcase tour picks valid start`);
    const scCoords = new Map(buildings.filter(b => scIds.has(b.id)).map(b => [b.id, b]));
    const drivenNear = new Set();
    const recordProximity = (edge) => {
      for (const [id, b] of scCoords) {
        if (drivenNear.has(id)) continue;
        for (const [px, pz] of edge.pts) {
          if (Math.hypot(px - b.x, pz - b.z) <= 55) { drivenNear.add(id); break; }
        }
      }
    };
    const visitedAll = new Set(scPlanner.visitedShowcaseIds);
    recordProximity(scGraph.edges[scPlanner.currentEdge]);
    for (let step = 0; step < 300 && (visitedAll.size < scIds.size || drivenNear.size < scIds.size); step++) {
      const e = scGraph.edges[scPlanner.currentEdge];
      assert.equal(e.inCycle, true, `${name} showcase step ${step}: stays on loop`);
      assert.ok(scPlanner.nextEdge >= 0, `${name} showcase step ${step}: no dead end`);
      scPlanner.setEdge(scPlanner.nextEdge, 0);
      recordProximity(scGraph.edges[scPlanner.currentEdge]);
      for (const id of scPlanner.visitedShowcaseIds) visitedAll.add(id);
    }
    assert.equal(visitedAll.size, scIds.size, `${name}: showcase tour visits all ${scIds.size} showcase houses (got ${visitedAll.size})`);
    assert.equal(drivenNear.size, scIds.size, `${name}: showcase tour drives within 55 m of all ${scIds.size} showcase houses (got ${drivenNear.size})`);
  }
  checkedAreas++;
}

console.log(`PASS tour rules (URL, loops, lights scoring, braking, 6 stuck modes + escalation, camera choreography, main wiring${checkedAreas ? `, ${checkedAreas} baked areas x 200 hops with 0 dead ends` : ', baked-land check skipped in clean clone'})`);
