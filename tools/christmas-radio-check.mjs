// CPU-only check for Christmas radio rules (web/src/radio-season.ts), station/track filtering,
// saved-dial fallback, Settings UI fallback, catalogue/credits rules, and main/listen wiring.
// Usage: node tools/run-node-check.mjs tools/christmas-radio-check.mjs [--mutations]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from '../web/node_modules/esbuild/lib/main.js';
import * as seasonApi from '../web/src/radio-season.ts';
import * as playerApi from '../web/src/radio-player.ts';
import { mountChristmasRadioSetting } from '../web/src/radio.ts';
import { CATALOGUE, MUSIC_CREDIT_TEXT, checkMusicContent, checkMusicCreditLength } from './radio-expectations.mjs';

const root = process.env.MMM_ROOT ?? process.cwd();
const read = (file) => readFileSync(resolve(root, file), 'utf8');

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
  };
}

function checkDateBoundaries(api) {
  const yes = ['2026-12-01', '2026-12-15', '2026-12-25', '2026-12-31', '2027-01-01', '2027-01-06'];
  const no = [
    '2026-10-10', '2026-11-30', '2027-01-07', '2026-01-07', '2026-07-01', '2026-02-01',
    '2026-12-00', '2026-12-32', '2027-01-00', '2026-13-01', '', 'not-a-date', '2026-12-1',
  ];
  for (const d of yes) assert.equal(api.isChristmasDate(d), true, `${d} must be in Christmas season`);
  for (const d of no) assert.equal(api.isChristmasDate(d), false, `${d} must be outside Christmas season`);
  // Atlantic timezone boundary: 2026-12-01T02:00:00Z is 2026-11-30 22:00 AST; 05:00Z is 2026-12-01 01:00 AST.
  assert.equal(api.atlanticToday(new Date('2026-12-01T02:00:00Z')), '2026-11-30');
  assert.equal(api.atlanticToday(new Date('2026-12-01T05:00:00Z')), '2026-12-01');
  assert.equal(api.atlanticToday(new Date('2027-01-07T02:00:00Z')), '2027-01-06');
  assert.equal(api.atlanticToday(new Date('2027-01-07T05:00:00Z')), '2027-01-07');
}

function checkOverridesAndEra(api) {
  // Default auto follows game date
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-10-10', true, null).active, false);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-11-30', true, null).active, false);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-12-01', true, null).active, true);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2027-01-06', true, null).active, true);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2027-01-07', true, null).active, false);

  // Address overrides (?christmas= and ?xmas=)
  for (const q of ['christmas=1', 'christmas=on', 'christmas=true', 'xmas=1', 'xmas=on', 'xmas=gallery']) {
    const got = api.readChristmasRadioSeason(new URLSearchParams(q), '2026-10-10', true, makeStorage({ 'mmm.christmas': 'off' }));
    assert.equal(got.active, true, `?${q} turns Christmas radio on`);
    assert.equal(got.choice, 'on');
    assert.equal(got.fromUrl, true);
  }
  for (const q of ['christmas=0', 'christmas=off', 'christmas=false', 'xmas=0', 'xmas=off']) {
    const got = api.readChristmasRadioSeason(new URLSearchParams(q), '2026-12-25', true, makeStorage({ 'mmm.christmas': 'on' }));
    assert.equal(got.active, false, `?${q} turns Christmas radio off even on Dec 25`);
    assert.equal(got.choice, 'off');
    assert.equal(got.fromUrl, true);
  }
  {
    const got = api.readChristmasRadioSeason(new URLSearchParams('christmas=auto'), '2026-10-10', true, makeStorage({ 'mmm.christmas': 'on' }));
    assert.equal(got.active, false, '?christmas=auto overrides stored on');
    assert.equal(got.choice, 'auto');
    assert.equal(got.fromUrl, true);
  }

  // Storage choice when URL omits param
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-10-10', true, makeStorage({ 'mmm.christmas': 'on' })).active, true);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-12-25', true, makeStorage({ 'mmm.christmas': 'off' })).active, false);

  // Blocked storage (both method errors and getter SecurityError) must not throw
  const broken = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-12-20', true, broken).active, true);
  assert.equal(api.saveChristmasRadioChoice('on', broken), false);
  const savedLocal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('SecurityError'); },
    });
    let gotUrl, gotDate, savedOk;
    assert.doesNotThrow(() => {
      gotUrl = api.readChristmasRadioSeason(new URLSearchParams('christmas=1'), '2026-10-10', true);
      gotDate = api.readChristmasRadioSeason(new URLSearchParams(), '2026-12-20', true);
      savedOk = api.saveChristmasRadioChoice('on');
    }, 'getter SecurityError must be caught');
    assert.equal(gotUrl.active, true, 'getter SecurityError still allows ?christmas=1');
    assert.equal(gotDate.active, true, 'getter SecurityError still follows date');
    assert.equal(savedOk, false, 'save catches getter SecurityError');
  } finally {
    if (savedLocal) Object.defineProperty(globalThis, 'localStorage', savedLocal);
    else delete globalThis.localStorage;
  }

  // Save + address builder (including read-only storage rejecting writes when switching back to Automatic)
  const store = makeStorage();
  assert.equal(api.saveChristmasRadioChoice('on', store), true);
  assert.equal(store.map.get('mmm.christmas'), 'on');
  assert.equal(api.christmasRadioAddress('https://mmm.fakkeldy.ca/?christmas=1&area=mabou', 'off', true).search, '?area=mabou');
  assert.equal(api.christmasRadioAddress('https://mmm.fakkeldy.ca/?xmas=1&area=mabou', 'on', false).search, '?area=mabou&christmas=1');
  assert.equal(api.christmasRadioAddress('https://mmm.fakkeldy.ca/?xmas=1', 'off', false).search, '?christmas=0');
  const readOnlyOn = { getItem(k) { return k === 'mmm.christmas' ? 'on' : null; }, setItem() { throw new Error('QuotaExceededError'); } };
  assert.equal(api.saveChristmasRadioChoice('auto', readOnlyOn), false);
  const autoReload = api.christmasRadioAddress('https://mmm.fakkeldy.ca/?christmas=1', 'auto', false);
  assert.equal(autoReload.search, '?christmas=auto', 'failed save of Automatic sets ?christmas=auto');
  assert.equal(api.readChristmasRadioSeason(autoReload.searchParams, '2026-10-10', true, readOnlyOn).active, false, 'reloaded ?christmas=auto overrides read-only stored on');

  // ?tour=lights enables Christmas radio off-season for auto/unset, but stored 'off' and ?christmas=0 win
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams('tour=lights'), '2026-10-10', true, null).active, true);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams('tour=lights'), '2026-10-10', true, makeStorage({ 'mmm.christmas': 'auto' })).active, true);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams('tour=lights'), '2026-10-10', true, makeStorage({ 'mmm.christmas': 'off' })).active, false);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams('tour=lights&christmas=0'), '2026-10-10', true, null).active, false);

  // 1884 era (modern = false) never plays Christmas radio
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams(), '2026-12-25', false, null).active, false);
  assert.equal(api.readChristmasRadioSeason(new URLSearchParams('christmas=1'), '2026-12-25', false, makeStorage({ 'mmm.christmas': 'on' })).active, false);
}

function checkFilteringAndFallback(pApi) {
  const sample = {
    start: '103.5',
    stations: [
      {
        dial: '94.9', name: 'THE PARTY LINE',
        tracks: [
          { file: 'talk-call-soaked.mp3', title: 'Mail Madness: Soaked', seconds: 55 },
          { file: 'talk-call-mixup-fruitcake.mp3', title: 'Mail Madness: Wrong Village, Wrong Fruitcake', seconds: 64, season: 'christmas' },
        ],
      },
      {
        dial: '103.5', name: 'THE LONG WAY ROUND',
        tracks: [
          { file: 'year-round.mp3', title: 'Year Round', seconds: 120 },
          { file: 'xmas-track.mp3', title: 'Holiday Track', seconds: 125, season: 'christmas' },
        ],
      },
      {
        dial: '105.3', name: 'POSTMARK NORTH', season: 'christmas',
        tracks: [
          { file: 'postmark-1.mp3', title: 'Kitchen Party in the Snow', seconds: 120 },
        ],
      },
      {
        dial: '107.3', name: 'SECOND DELIVERY',
        tracks: [
          { file: 'pop-normal.mp3', title: 'Normal Pop', seconds: 130 },
          { file: 'pop-xmas.mp3', title: 'December Pop', seconds: 118, season: 'christmas' },
        ],
      },
    ],
  };

  const off = pApi.readRadio(sample, false);
  assert.deepEqual(off.map((s) => s.dial), ['94.9', '103.5', '107.3'], 'off-season drops 105.3');
  assert.deepEqual(off[0].tracks.map((t) => t.file), ['talk-call-soaked.mp3'], 'off-season drops seasonal tracks on 94.9');
  assert.deepEqual(off[1].tracks.map((t) => t.file), ['year-round.mp3'], 'off-season drops seasonal tracks on 103.5');
  assert.deepEqual(off[2].tracks.map((t) => t.file), ['pop-normal.mp3'], 'off-season drops seasonal tracks on 107.3');

  const on = pApi.readRadio(sample, true);
  assert.deepEqual(on.map((s) => s.dial), ['94.9', '103.5', '105.3', '107.3'], 'in-season includes 105.3 between 103.5 and 107.3');
  assert.deepEqual(on[0].tracks.map((t) => t.file), ['talk-call-soaked.mp3', 'talk-call-mixup-fruitcake.mp3'], 'in-season includes seasonal tracks on 94.9');
  assert.deepEqual(on[1].tracks.map((t) => t.file), ['year-round.mp3', 'xmas-track.mp3'], 'in-season includes seasonal tracks on 103.5');
  assert.deepEqual(on[2].tracks.map((t) => t.file), ['postmark-1.mp3'], 'in-season includes 105.3 tracks');
  assert.deepEqual(on[3].tracks.map((t) => t.file), ['pop-normal.mp3', 'pop-xmas.mp3'], 'in-season includes seasonal tracks on 107.3');

  // Saved 105.3 dial falls back cleanly to 103.5 off-season without clobbering localStorage, and tunes 105.3 in-season.
  const savedKeys = ['Audio', 'localStorage'];
  const saved = Object.fromEntries(savedKeys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  try {
    globalThis.Audio = class { preload = ''; volume = 1; addEventListener() {} };
    const store = makeStorage({ 'mmm.radio': '105.3' });
    globalThis.localStorage = store;
    const offPlayer = new pApi.RadioPlayer(off, '/audio', '103.5', 'mmm.radio');
    assert.equal(offPlayer.stations[offPlayer.station].dial, '103.5', 'saved 105.3 falls back to 103.5 off-season');
    assert.equal(store.map.get('mmm.radio'), '105.3', 'off-season fallback does not overwrite saved dial');
    const onPlayer = new pApi.RadioPlayer(on, '/audio', '103.5', 'mmm.radio');
    assert.equal(onPlayer.stations[onPlayer.station].dial, '105.3', 'saved 105.3 tunes straight to 105.3 in-season');
  } finally {
    for (const [k, d] of Object.entries(saved)) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  }
}

function checkCatalogueAndWiring(mainSource = read('web/src/main.ts'), listenSource = read('web/src/listen.ts')) {
  assert.ok(mainSource.includes("from './radio-season'"), 'main.ts imports radio-season');
  assert.ok(mainSource.includes('readChristmasRadioSeason(params, weather.date, ERA.modern)'), 'main.ts computes radioSeason from params, weather.date and ERA.modern');
  assert.ok(mainSource.includes('christmas: radioSeason.active'), 'main.ts passes radioSeason.active to loadRadio');
  assert.ok(listenSource.includes("from './radio-season'"), 'listen.ts imports radio-season');
  assert.ok(listenSource.includes('fetchStations(base, \'radio.json\', christmas)'), 'listen.ts passes christmas state to fetchStations');

  // Catalogue checks: Christmas music belongs on Postmark North. The Party Line keeps its seasonal calls.
  checkMusicContent(null, CATALOGUE.stations, CATALOGUE.credits);
  checkMusicCreditLength(MUSIC_CREDIT_TEXT, CATALOGUE.stations);
  const christmasStation = CATALOGUE.stations.find((s) => s.dial === '105.3');
  assert.ok(christmasStation, 'catalogue must include 105.3 POSTMARK NORTH');
  assert.equal(christmasStation.season, 'christmas', '105.3 is marked season: christmas');
  assert.equal(christmasStation.name, 'POSTMARK NORTH', '105.3 name is POSTMARK NORTH');
  const songs = new Set([
    'kitchen-party-in-the-snow', 'dark-at-four-oclock', 'parcels-to-the-ceiling',
    'harbour-lights-in-december', 'snowbank-bounce', 'salt-truck-ahead',
    'snow-on-the-porch', 'noreaster-on-boxing-day', 'midnight-plough',
    'red-and-green-on-the-roof', 'parcel-rush-beat', 'frozen-latch-anthem',
    'glencoe-winter-road', 'boxing-day-overtime', 'december-on-the-ceilidh-trail',
    'winter-reel-at-west-mabou', 'two-days-of-mail', 'frost-on-the-causeway',
    'port-hood-winter-groove', 'tinsel-on-the-dash',
  ]);
  assert.equal(christmasStation.tracks.length, songs.size, 'one slot per Christmas song');
  assert.deepEqual(new Set(christmasStation.tracks.map((t) => t.source)), songs, '105.3 carries every Christmas song');
  for (const station of CATALOGUE.stations) {
    if (station !== christmasStation) assert.ok(station.tracks.every((t) => !songs.has(t.source)), 'no Christmas music on ' + station.dial);
  }
  assert.ok(christmasStation.tracks.every((t) => t.public === true), 'every 105.3 track is public');
  const dials = CATALOGUE.stations.map((s) => s.dial);
  assert.equal(dials.indexOf('105.3'), dials.indexOf('103.5') + 1, '105.3 sits immediately after 103.5 on the dial');
  for (const dial of ['88.3', '90.3', '92.5', '96.1', '96.7', '99.1', '103.5', '105.7', '107.3']) {
    const station = CATALOGUE.stations.find((s) => s.dial === dial);
    assert.ok(station, `station ${dial} exists`);
    assert.equal(station.tracks.filter((t) => t.season === 'christmas').length, 0, `${dial} has no seasonal tracks`);
  }
  const talk = CATALOGUE.stations.find((s) => s.dial === '94.9');
  assert.ok(talk, 'station 94.9 exists');
  const expectedArc = [
    'talk-call-mixup-fruitcake',
    'talk-call-mixup-empty',
    'talk-call-mixup-moo',
    'talk-call-mixup-mines',
    'talk-call-mixup-driver',
    'talk-road-mixup-swap-shop',
    'talk-news-mixup',
  ];
  const talkSeasonal = talk.tracks.filter((t) => t.season === 'christmas');
  assert.deepEqual(talkSeasonal.map((t) => t.source), expectedArc, '94.9 carries the 7-part parcel mix-up arc as Christmas tracks in order');
  assert.ok(talkSeasonal.every((t) => t.public === true), 'every seasonal track on 94.9 is public');
  const soakedIndex = talk.tracks.findIndex((t) => t.source === 'talk-call-soaked');
  const arcStart = talk.tracks.findIndex((t) => t.source === expectedArc[0]);
  assert.ok(soakedIndex >= 0 && soakedIndex < arcStart, '94.9 keeps talk-call-soaked ahead of the parcel mix-up arc');
}

function checkSettingsFallback() {
  const savedDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  try {
    const existing = { id: 'christmasSet' };
    const panel = { children: [], insertBefore(node) { this.children.push(node); } };
    globalThis.document = {
      head: { appendChild() {} },
      getElementById(id) { return id === 'settings' ? panel : id === 'christmasSet' ? existing : null; },
      createElement() { return { style: {}, addEventListener() {}, querySelector() { return null; } }; },
    };
    // When #christmasSet already exists (mounted by Christmas look lane), radio fallback does not duplicate it.
    assert.equal(mountChristmasRadioSetting({ active: false, choice: 'auto', fromUrl: false }), null);
    assert.equal(panel.children.length, 0);
  } finally {
    if (savedDoc) Object.defineProperty(globalThis, 'document', savedDoc);
    else delete globalThis.document;
  }
}

checkDateBoundaries(seasonApi);
checkOverridesAndEra(seasonApi);
checkFilteringAndFallback(playerApi);
checkCatalogueAndWiring();
checkSettingsFallback();
console.log('PASS christmas radio rules, date boundaries, overrides, filtering, fallback, settings guard and wiring');

if (process.argv.includes('--mutations')) {
  const load = async (file, source) => {
    const out = await build({
      stdin: { contents: source, resolveDir: resolve(root, 'web/src'), loader: 'ts' },
      bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
    });
    return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  };
  const seasonSource = read('web/src/radio-season.ts');
  const playerSource = read('web/src/radio-player.ts');
  const mainSource = read('web/src/main.ts');
  const listenSource = read('web/src/listen.ts');

  const seasonMutants = [
    ['C1 includes Nov 30', 'if (month === 12) return day >= 1 && day <= 31;', 'if (month === 12 || (month === 11 && day === 30)) return true;', checkDateBoundaries],
    ['C2 excludes Jan 6', 'if (month === 1) return day >= 1 && day <= 6;', 'if (month === 1) return day >= 1 && day < 6;', checkDateBoundaries],
    ['C3 includes Jan 7', 'if (month === 1) return day >= 1 && day <= 6;', 'if (month === 1) return day >= 1 && day <= 7;', checkDateBoundaries],
    ['C4 allows Dec 32', 'if (month === 12) return day >= 1 && day <= 31;', 'if (month === 12) return day >= 1;', checkDateBoundaries],
    ['C5 allows 1884 era', 'const active = modern && (choice === \'on\' || (choice === \'auto\' && (isChristmasDate(gameDate) || tourLights)));', 'const active = choice === \'on\' || (choice === \'auto\' && (isChristmasDate(gameDate) || tourLights));', checkOverridesAndEra],
    ['C6 ignores ?christmas=0', 'if (v === \'0\' || v === \'off\' || v === \'false\') return \'off\';', 'if (false) return \'off\';', checkOverridesAndEra],
    ['C7 ignores ?xmas=1', 'const urlChoice = parseChoice(params.get(\'xmas\')) ?? parseChoice(params.get(\'christmas\'));', 'const urlChoice = parseChoice(params.get(\'christmas\'));', checkOverridesAndEra],
    ['C8 stored choice beats URL', 'const choice: ChristmasChoice = urlChoice ?? storedChoice ?? (tourLights ? \'on\' : \'auto\');', 'const choice: ChristmasChoice = storedChoice ?? urlChoice ?? (tourLights ? \'on\' : \'auto\');', checkOverridesAndEra],
    ['C9 tour=lights beats stored off', 'const choice: ChristmasChoice = urlChoice ?? storedChoice ?? (tourLights ? \'on\' : \'auto\');', 'const choice: ChristmasChoice = urlChoice ?? (tourLights ? \'on\' : storedChoice) ?? \'auto\';', checkOverridesAndEra],
    ['C10 unguarded localStorage getter', 'try { return typeof localStorage !== \'undefined\' ? localStorage : null; } catch { return null; }', 'return typeof localStorage !== \'undefined\' ? localStorage : null;', checkOverridesAndEra],
    ['C11 failed save of auto omits URL override', "url.searchParams.set('christmas', choice === 'on' ? '1' : choice === 'off' ? '0' : 'auto');", "if (choice === 'on') url.searchParams.set('christmas', '1'); else if (choice === 'off') url.searchParams.set('christmas', '0');", checkOverridesAndEra],
  ];
  for (const [name, from, to, test] of seasonMutants) {
    assert.equal(seasonSource.split(from).length, 2, `${name}: anchor`);
    const api = await load('web/src/radio-season.ts', seasonSource.replace(from, to));
    assert.throws(() => test(api), assert.AssertionError, `${name} survived`);
    console.log(`KILLED ${name}`);
  }

  const playerMutants = [
    ['P1 ignores seasonal filter on readRadio', 'return christmas === undefined ? out : filterSeasonalStations(out, christmas);', 'return out;'],
    ['P2 drops station season tag', 'if (s.season === \'christmas\') station.season = \'christmas\';', ''],
    ['P3 drops track season tag', 'if (t.season === \'christmas\') track.season = \'christmas\';', ''],
  ];
  for (const [name, from, to] of playerMutants) {
    assert.equal(playerSource.split(from).length, 2, `${name}: anchor`);
    const api = await load('web/src/radio-player.ts', playerSource.replace(from, to));
    assert.throws(() => checkFilteringAndFallback(api), assert.AssertionError, `${name} survived`);
    console.log(`KILLED ${name}`);
  }

  const wiringMutants = [
    ['W1 main drops christmas option', () => checkCatalogueAndWiring(mainSource.replace('christmas: radioSeason.active', 'christmas: false'), listenSource)],
    ['W2 listen drops christmas option', () => checkCatalogueAndWiring(mainSource, listenSource.replace("fetchStations(base, 'radio.json', christmas)", 'fetchStations(base)'))],
  ];
  for (const [name, run] of wiringMutants) {
    assert.throws(run, assert.AssertionError, `${name} survived`);
    console.log(`KILLED ${name}`);
  }

  console.log(`PASS ${seasonMutants.length + playerMutants.length + wiringMutants.length} christmas radio mutants killed`);
}
