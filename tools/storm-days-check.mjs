// Pure Storm Days rules + real Shift/StormShift/localStorage integration check.
// Bundled and run by tools/storm-days-mutations.mjs (cwd web/).
import assert from 'node:assert/strict';
import {
  STORM_CARRY_END_TIME, STORM_CARRY_EXTRA_TIME, STORM_CARRY_MISSED_CAP, STORM_CARRY_MISSED_STEP,
  STORM_CARRY_PAY, STORM_DRIVE_BONUS, canOfferStayHome, shiftDuration, shiftEndTime,
  stayHomeCareer, stormCondition, stormMissedCustomers, stormModalCopy, stormOfferEnabled,
  stormPageEligible, stormShiftBonus, stormWeatherFromForecast,
} from '../web/src/storm-rules.ts';
import {
  DAILY_PAY, END_TIME, START_TIME, VEHICLE_ALLOWANCE, clock, freshCareer, readCareer, saveCareer,
} from '../web/src/shift-rules.ts';
import { dailyPlan, drawCard } from '../web/src/daily-rules.ts';
import { Shift } from '../web/src/shift.ts';
import { StormShift } from '../web/src/storm.ts';
import { Props } from '../web/src/props.ts';
import { Roads } from '../web/src/roads.ts';

// 1. Storm condition detection (forced key, live-weather flags, severe moods, safe moods)
{
  const clear = { mood: 'clear', rain: 'steady' };
  const snow = { mood: 'snow', rain: 'steady' };
  const downpour = { mood: 'rain', rain: 'downpour' };
  const drizzle = { mood: 'rain', rain: 'drizzle' };

  assert.equal(stormCondition(clear, new URLSearchParams()).active, false, 'clear weather is safe');
  assert.equal(stormCondition(drizzle, new URLSearchParams()).active, false, 'light drizzle is safe');
  assert.equal(stormCondition(clear, new URLSearchParams('storm=1')).active, true, '?storm=1 forces storm');
  assert.equal(stormCondition(clear, new URLSearchParams('storm=1')).forced, true);
  assert.equal(stormCondition(snow, new URLSearchParams('storm=0')).active, false, '?storm=0 suppresses storm');
  assert.equal(stormCondition(snow, new URLSearchParams()).active, true, 'snow triggers storm');
  assert.equal(stormCondition(downpour, new URLSearchParams()).active, true, 'downpour triggers storm');
  assert.equal(stormCondition(clear, new URLSearchParams(), true).active, true, 'liveUnsafe triggers storm');
  assert.equal(stormCondition({ ...clear, unsafe: true }, new URLSearchParams()).active, true, 'weather.unsafe triggers storm');
  assert.equal(stormCondition({ ...clear, roadCondition: 'black-ice' }, new URLSearchParams()).active, true, 'black-ice roadCondition triggers storm');
  assert.equal(stormCondition({ ...clear, snowfallCmH: 4 }, new URLSearchParams()).active, true, 'heavy snowfall triggers storm');
  assert.equal(stormCondition({ mood: 'rain', rain: 'steady', windKmh: 65 }, new URLSearchParams()).active, true, 'high wind + rain triggers storm');

  // Live RoadForecast mapping (lane Christmas 1 integration)
  const dryForecast = stormWeatherFromForecast({ mood: 'clear', rain: 'steady', baseCondition: 'dry', windKmh: 12, freezingRain: false, snowfallIntensity: 'none', poorVisibility: false });
  assert.equal(stormCondition(dryForecast, new URLSearchParams()).active, false, 'dry live forecast is safe');
  const iceForecast = stormWeatherFromForecast({ mood: 'overcast', rain: 'steady', baseCondition: 'black-ice', windKmh: 20, freezingRain: false, snowfallIntensity: 'none', poorVisibility: false });
  assert.equal(stormCondition(iceForecast, new URLSearchParams()).active, true, 'live black-ice forecast triggers storm');
  const freezeRainForecast = stormWeatherFromForecast({ mood: 'rain', rain: 'steady', baseCondition: 'wet', windKmh: 20, freezingRain: true, snowfallIntensity: 'none', poorVisibility: false });
  assert.equal(stormCondition(freezeRainForecast, new URLSearchParams()).active, true, 'live freezing-rain forecast triggers storm');
  const heavySnowForecast = stormWeatherFromForecast({ mood: 'overcast', rain: 'steady', baseCondition: 'snow', windKmh: 30, freezingRain: false, snowfallIntensity: 'heavy', poorVisibility: true });
  assert.equal(stormCondition(heavySnowForecast, new URLSearchParams()).active, true, 'live heavy-snow forecast triggers storm');
  const lightFlurriesForecast = stormWeatherFromForecast({ mood: 'snow', rain: 'steady', baseCondition: 'snow', windKmh: 8, freezingRain: false, snowfallIntensity: 'light', poorVisibility: false });
  assert.equal(stormCondition(lightFlurriesForecast, new URLSearchParams()).active, false, 'light live flurries do not trigger unsafe-roads warning');
  assert.equal(stormCondition({ mood: 'snow', snowfallCmH: 0.1, windKmh: 8, poorVisibility: false }, new URLSearchParams()).active, false, 'light snowfallCmH does not trigger unsafe-roads warning');
  assert.equal(stormPageEligible('mail', true, true, false, false, false), true);
  assert.equal(stormPageEligible('fired', true, true, false, false, false), false);

  // Mode gating: plain mail play only; test visits need explicit ?storm=1
  assert.equal(stormOfferEnabled('mail', true, true, false, false, false, new URLSearchParams(), snow), true, 'plain mail snow offers storm choice');
  assert.equal(stormOfferEnabled('mail', true, true, false, false, false, new URLSearchParams('test=1'), snow), false, 'test visit without storm=1 does not pop up modal');
  assert.equal(stormOfferEnabled('mail', true, true, false, false, false, new URLSearchParams('test=1&storm=1'), clear), true, 'test visit with storm=1 offers storm choice');
  assert.equal(stormOfferEnabled('fired', true, true, false, false, false, new URLSearchParams('storm=1'), snow), false, 'Get Fired never offers storm choice');
  assert.equal(stormOfferEnabled('explore', true, true, false, false, false, new URLSearchParams('storm=1'), snow), false, 'Explore never offers storm choice');
  assert.equal(stormOfferEnabled('mail', true, true, true, false, false, new URLSearchParams('storm=1'), snow), false, 'Just Drive never offers storm choice');
  assert.equal(stormOfferEnabled('mail', true, true, false, true, false, new URLSearchParams('storm=1'), snow), false, 'Today run never offers storm choice');
  assert.equal(stormOfferEnabled('mail', false, true, false, false, false, new URLSearchParams('storm=1'), snow), false, '1884 never offers storm choice');
  assert.equal(stormOfferEnabled('mail', true, true, false, false, true, new URLSearchParams('storm=1'), snow), false, 'bare HUD never offers storm choice');
}

// 2. Shift timing, pay and missed-stop fairness rules
{
  const normal = freshCareer();
  const carried = stayHomeCareer(normal, [0, 3, 2, 0, 1], [1, 2, 4]);
  assert.equal(canOfferStayHome(normal), true);
  assert.equal(canOfferStayHome(carried), false, 'cannot stay home two days in a row');
  assert.equal(carried.day, 2);
  assert.equal(carried.pay, 0, 'staying home earns $0 today');
  assert.equal(carried.warnings, 0, 'staying home gives no warning');
  assert.equal(carried.suspended, false);
  assert.equal(carried.stormCarried, true);
  assert.equal(carried.stormFromDay, 1);
  assert.deepEqual(carried.carryover, [0, 3, 2, 0, 1]);

  assert.equal(shiftEndTime(normal), END_TIME);
  assert.equal(shiftEndTime(carried), STORM_CARRY_END_TIME);
  assert.equal(shiftEndTime(carried, true), END_TIME, 'Get Fired ignores saved stormCarried extended clock');
  assert.equal(shiftDuration(carried, true), END_TIME - START_TIME, 'Get Fired keeps normal 8-hour shift duration');
  assert.equal(shiftDuration(carried) - shiftDuration(normal), STORM_CARRY_EXTRA_TIME);
  assert.equal(clock(shiftDuration(carried), shiftEndTime(carried)), '20:30');
  assert.equal(clock(shiftDuration(normal)), '18:00');

  assert.equal(stormShiftBonus(true, false, 'clear', 10, 40).amount, STORM_CARRY_PAY);
  assert.equal(stormShiftBonus(false, true, 'clear', 20, 40).amount, STORM_DRIVE_BONUS);
  assert.equal(stormShiftBonus(false, true, 'clear', 19, 40).amount, 0, 'need at least half stops for storm hazard bonus');
  assert.equal(stormShiftBonus(false, true, 'suspension', 40, 40).amount, 0, 'no hazard bonus on suspension');
  assert.equal(stormShiftBonus(false, false, 'clear', 40, 40).amount, 0);

  const rem11 = Array(11).fill(1);
  assert.equal(stormMissedCustomers(2, rem11).length, Math.floor(11 / STORM_CARRY_MISSED_STEP));
  const rem30 = Array(30).fill(1);
  assert.equal(stormMissedCustomers(2, rem30).length, STORM_CARRY_MISSED_CAP);

  const copy = stormModalCopy(3, 'Blizzard warning.');
  assert.match(copy.tag, /Day 3/);
  assert.match(copy.lines[2], /20:30/);
  assert.match(copy.lines[2], new RegExp(`\\$${STORM_CARRY_PAY}`));
}

// 3. Persistence round-trip + invalid storage rejection
{
  let stored = null;
  const mem = { getItem: () => stored, setItem: (_k, v) => { stored = String(v); } };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => mem });
  const c = stayHomeCareer(freshCareer(), [2, 0, 3], [0, 2]);
  saveCareer(c);
  assert.deepEqual(readCareer(), c, 'stormCarried and stormFromDay round-trip through localStorage');
  stored = JSON.stringify({ ...c, stormCarried: 'yes' });
  assert.deepEqual(readCareer(), freshCareer(), 'invalid stormCarried falls back to freshCareer');
  stored = JSON.stringify({ ...c, stormFromDay: 0 });
  assert.deepEqual(readCareer(), freshCareer(), 'non-positive stormFromDay falls back to freshCareer');
}

// 4. Daily-run determinism remains untouched
{
  const planA = dailyPlan('2026-12-25', 'mabou');
  const planB = dailyPlan('2026-12-25', 'mabou');
  assert.deepEqual(planA, planB);
  const supply = { boxes: true, lawns: true, relief: true, painter: planA.scene === 'painter', fish: planA.scene === 'fish' };
  assert.deepEqual(drawCard(planA.seed, supply), drawCard(planB.seed, supply));
}

// 5. Real Shift + StormShift integration (multi-run Mabou route names so Day 1 and Day 2 are distinct runs)
class Element {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); }
  hidden = false; textContent = ''; id = ''; scrollTop = 0; width = 160; height = 90; children = []; listeners = new Map();
  style = { width: '' };
  classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  addEventListener(name, fn) { this.listeners.set(name, fn); }
  setAttribute() {} after() {} focus() {} getContext() { return { drawImage() {} }; }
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
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  get: () => ({ getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }),
});

const terrain = { heightAt: () => 0, surfaceAt: () => ({ ground: 0, canopy: 0, roadDist: 0, halfWidth: 3, kind: 2, level: 8 }) };
// Highway 19 (Run 1) + Southwest Ridge Road (Run 2) so Day 1 -> Day 2 genuinely spans two runs.
const roads = new Roads({
  roads: [
    { id: 1, name: 'Highway 19', kind: 1, halfWidth: 3.5, bridge: false, pts: [[-800, 0], [800, 0]] },
    { id: 2, name: 'Southwest Ridge Road', kind: 2, halfWidth: 3, bridge: false, pts: [[0, 100], [0, 900]] },
  ],
}, [0, 0], terrain);
const mailboxes = [
  ...Array.from({ length: 12 }, (_, i) => ({ x: -600 + i * 30, y: 0, heading: 0, style: 0, tilt: 0, group: null, parcelBox: false })),
  ...Array.from({ length: 12 }, (_, i) => ({ x: 0, y: 200 + i * 30, heading: 90, style: 0, tilt: 0, group: null, parcelBox: false })),
];
const makeProps = () => new Props({ crs: 'EPSG:2961', mailboxes, communityBoxes: [], poles: [] }, [0, 0], terrain);
const mailStub = () => ({ delivered: 0, lawn: 0, ditch: 0, reset() { this.delivered = this.lawn = this.ditch = 0; } });

// 5a. Stay home carries Day 1 mail forward to Day 2, persists across reload, combines both runs' load & stops, extends clock to 20:30, pays backlog pay.
{
  const offers = [];
  let restarts = 0, closed = 0, afterCalls = 0;
  const endings = {
    busy: false,
    offer(tag, title, lines, choices) { this.busy = true; offers.push({ tag, title, lines, choices }); },
    close() { this.busy = false; closed++; },
  };
  const props = makeProps();
  const shift = new Shift(props, mailStub(), roads, terrain, [], [0, 0], true, new URLSearchParams(), () => { restarts++; });
  const day1Stops = shift.stops;
  const day1Pieces = shift.remaining.reduce((a, b) => a + b, 0);
  assert.ok(day1Stops > 0 && day1Pieces > 0, 'Day 1 has stops and pieces');

  const storm = new StormShift(shift, endings, stormCondition({ mood: 'snow' }, new URLSearchParams()), () => { afterCalls++; });
  assert.equal(storm.maybeOffer(), true, 'offers storm choice on Day 1');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].choices.length, 2);

  // Pick "Stay home · carry mail"
  offers[0].choices[1].action();
  assert.equal(storm.lastChoice, 'stay');
  assert.equal(closed, 1);
  assert.equal(restarts, 1);
  assert.equal(afterCalls, 1);
  assert.equal(shift.career.day, 2);
  assert.equal(shift.career.stormCarried, true);
  assert.equal(shift.endTime, STORM_CARRY_END_TIME);
  assert.match(document.getElementById('shiftHud').textContent, /ENDS 20:30/);
  assert.match(document.getElementById('shiftHud').textContent, /STORM CARRY · 2 DAYS/);

  const day2Stops = shift.stops;
  const day2Pieces = shift.remaining.reduce((a, b) => a + b, 0);
  assert.ok(day2Stops > day1Stops, `carried Day 2 stops (${day2Stops}) > Day 1 stops (${day1Stops})`);
  assert.ok(day2Pieces > day1Pieces, `carried Day 2 pieces (${day2Pieces}) > Day 1 pieces (${day1Pieces})`);
  assert.equal(storm.maybeOffer(), false, 'storm-carried Day 2 cannot stay home again');

  // Reload from localStorage: must restore exact same carried Day 2 load, stops and extended clock!
  const reloaded = new Shift(makeProps(), mailStub(), roads, terrain, [], [0, 0], true, new URLSearchParams(), () => {});
  assert.equal(reloaded.career.day, 2);
  assert.equal(reloaded.career.stormCarried, true);
  assert.equal(reloaded.stops, day2Stops, 'reloaded shift keeps exact two-day stop count');
  assert.equal(reloaded.remaining.reduce((a, b) => a + b, 0), day2Pieces, 'reloaded shift keeps exact two-day piece count');
  assert.equal(reloaded.endTime, STORM_CARRY_END_TIME);

  // Opening ordinary Get Fired against the same stormCarried save must keep 18:00 closing time!
  const firedShift = new Shift(makeProps(), mailStub(), roads, terrain, [], [0, 0], true, new URLSearchParams(), () => {}, true, true);
  assert.equal(firedShift.endTime, END_TIME, 'Get Fired keeps 18:00 even with saved stormCarried');
  assert.match(document.getElementById('shiftHud').textContent, /ENDS 18:00/);
  assert.doesNotMatch(document.getElementById('shiftHud').textContent, /STORM CARRY/);

  // Finishing the carried shift awards DAILY_PAY + VEHICLE_ALLOWANCE + STORM_CARRY_PAY and clears stormCarried for Day 3.
  reloaded.end();
  const savedAfter = readCareer();
  assert.equal(savedAfter.day, 3);
  assert.equal(savedAfter.stormCarried, undefined, 'Day 3 is no longer stormCarried');
  assert.equal(savedAfter.pay, DAILY_PAY + VEHICLE_ALLOWANCE + STORM_CARRY_PAY);
}

// 5c. Dynamic live-forecast getter: starts clear (no modal), then live weather refreshes to snow (modal opens) and stayHome carries remaining only.
{
  store.clear();
  const offers = [];
  const endings = {
    busy: false,
    offer(tag, title, lines, choices) { this.busy = true; offers.push({ tag, title, lines, choices }); },
    close() { this.busy = false; },
  };
  let liveForecast = { mood: 'clear', rain: 'steady', baseCondition: 'dry', windKmh: 10, freezingRain: false, snowfallIntensity: 'none', poorVisibility: false };
  const shift = new Shift(makeProps(), mailStub(), roads, terrain, [], [0, 0], true, new URLSearchParams(), () => {});
  const storm = new StormShift(shift, endings, () => stormCondition(stormWeatherFromForecast(liveForecast), new URLSearchParams()));
  assert.equal(storm.maybeOffer(), false, 'clear live forecast does not open storm modal');
  liveForecast = { mood: 'snow', rain: 'steady', baseCondition: 'snow', windKmh: 42, freezingRain: false, snowfallIntensity: 'heavy', poorVisibility: true };
  assert.equal(storm.maybeOffer(), true, 'refreshed live snowstorm opens storm modal');
  // Simulate a piece already delivered before stayHome: only remaining mail carries forward.
  const firstDue = shift.remaining.findIndex(n => n > 0);
  const beforePiece = shift.remaining[firstDue];
  shift.remaining[firstDue] = beforePiece - 1;
  offers[0].choices[1].action();
  assert.equal(shift.career.carryover[firstDue], beforePiece - 1, 'stayHome carries remaining pieces, not already-delivered pieces');
}

// 5b. Choosing "Drive now in the storm" marks stormDriven, shows STORM SHIFT, and earns STORM_DRIVE_BONUS when >= half stops delivered cleanly.
{
  store.clear();
  const offers = [];
  const endings = {
    busy: false,
    offer(tag, title, lines, choices) { this.busy = true; offers.push({ tag, title, lines, choices }); },
    close() { this.busy = false; },
  };
  const shift = new Shift(makeProps(), mailStub(), roads, terrain, [], [0, 0], true, new URLSearchParams(), () => {});
  const storm = new StormShift(shift, endings, stormCondition({ mood: 'snow' }, new URLSearchParams()));
  assert.equal(storm.maybeOffer(), true);
  offers[0].choices[0].action();
  assert.equal(storm.lastChoice, 'drive');
  assert.equal(shift.stormDriven, true);
  assert.equal(shift.career.day, 1);
  assert.match(document.getElementById('shiftHud').textContent, /STORM SHIFT/);
  assert.match(document.getElementById('shiftHud').textContent, /ENDS 18:00/);
  // Deliver all stops cleanly and end shift -> earns STORM_DRIVE_BONUS
  for (let i = 0; i < shift.remaining.length; i++) shift.remaining[i] = 0;
  shift.done = shift.stops;
  shift.end();
  assert.equal(readCareer().pay, DAILY_PAY + VEHICLE_ALLOWANCE + STORM_DRIVE_BONUS);
}

console.log('PASS storm days: conditions, mode gating, stay-home carryover & persistence across reload, two-day load/stops, 20:30 clock, backlog & hazard pay, daily determinism.');
