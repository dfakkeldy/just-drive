// The player's Atlantic clock, the address values and the weather moods (web/src/weather.ts). No browser.
import assert from 'node:assert/strict';
import { BufferGeometry, MeshLambertMaterial, Object3D, ShaderLib, Vector3 } from '../web/node_modules/three/build/three.module.js';
import { build } from '../web/node_modules/esbuild/lib/main.js';
const load = async entry => {
  const result = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
};
const { atlanticNow, atlanticMoment, weatherSettings, weatherMoment, weatherClock, weatherAddress, moodLook, MOODS, CLEAR_HAZE, winterCover, rainAmount, liveWeatherOptionLabel } = await load('web/src/weather.ts');
const { AREAS } = await load('web/src/area.ts');
const { areaOpenMeteoUrl, areaWeatherPoint, liveWeatherCacheKey, formatLiveWeatherSummary, openMeteoUrl, OPEN_METEO_URL } = await load('web/src/live-weather.ts');
const { winterRoadGrip, weatherTerrainFragment, snowRoof, winterMaterials, ensureSnowHeight, METAL_ROOF_SNOW } = await load('web/src/weather-surfaces.ts');
const { Kit } = await load('web/src/site-kit.ts');
const { Mesher } = await load('web/src/yard-kit.ts');
const { TERRAIN_FRAG } = await load('web/src/shaders.ts');
const { isTestVisit } = await load('web/src/visit.ts');
const read = (query, options) => weatherSettings(new URLSearchParams(query), options);
const iso = (query, options) => weatherMoment(read(query, options)).toISOString();

// Winter is AST (UTC-4), summer is ADT (UTC-3); a missing spring hour moves forward, a repeated autumn hour is the first one.
for (const [date, hour, utc] of [
  ['2026-12-21', 12, '2026-12-21T16:00:00.000Z'],
  ['2026-06-21', 12, '2026-06-21T15:00:00.000Z'],
  ['2026-03-07', 12, '2026-03-07T16:00:00.000Z'], ['2026-03-08', 12, '2026-03-08T15:00:00.000Z'],
  ['2026-03-08', 1.5, '2026-03-08T05:30:00.000Z'], ['2026-03-08', 2.5, '2026-03-08T06:30:00.000Z'], ['2026-03-08', 3.5, '2026-03-08T06:30:00.000Z'],
  ['2026-10-31', 12, '2026-10-31T15:00:00.000Z'], ['2026-11-01', 12, '2026-11-01T16:00:00.000Z'],
  ['2026-11-01', 0.5, '2026-11-01T03:30:00.000Z'], ['2026-11-01', 1.5, '2026-11-01T04:30:00.000Z'], ['2026-11-01', 2.5, '2026-11-01T06:30:00.000Z'],
  ['2027-03-14', 12, '2027-03-14T15:00:00.000Z'], ['2027-11-07', 12, '2027-11-07T16:00:00.000Z'],
  ['2026-12-21', 0, '2026-12-21T04:00:00.000Z'], ['2026-12-21', 23.999, '2026-12-22T03:59:56.400Z'],
]) assert.equal(atlanticMoment(date, hour).toISOString(), utc, `${date} ${hour}`);

// On the default date a tool hour gives the instant of the old fixed UTC-3 formula, bit for bit: tool pictures keep their light.
for (const hour of [0, 4, 6.12345, 12, 12.5, 14, 15, 16.5, 16.75, 17.5, 18.2, 18.47375, 22, 23.99999, 1 / 3, Math.PI])
  assert.equal(+atlanticMoment('2026-10-10', hour), +new Date(Date.UTC(2026, 9, 10, 3, 0, 0) + hour * 3600e3), `legacy instant at hour ${hour}`);
// Tool visits keep the fixed default 16:45 on 10 October so no check changes pictures by the calendar.
for (const toolQuery of ['test=1', 'hour=16.75', 'shot=1', 'hud=0', 'name=view&shadows=1']) {
  assert.equal(iso(toolQuery), '2026-10-10T19:45:00.000Z', `tool visit ${toolQuery}: fixed 16:45 on 10 October`);
  assert.equal(read(toolQuery).live, false, `tool visit ${toolQuery} is not live`);
}
assert.deepEqual(read('test=1'), { date: '2026-10-10', time: '', hour: 16.75, chosen: false, live: false, mood: 'clear', season: 'date', rain: 'steady' });
assert.equal(read('hour=22').chosen, false, 'a tool hour alone is not a player clock');
// Plain modern player visits default to the current Atlantic date and time (dark at ~4:30 pm in December).
{
  const decDusk = new Date('2026-12-15T20:35:00.000Z'); // 16:35 AST in Halifax/Mabou
  const liveDec = read('', { now: decDusk });
  assert.equal(liveDec.live, true);
  assert.equal(liveDec.chosen, true, 'live Atlantic clock enables night look after sunset');
  assert.equal(liveDec.date, '2026-12-15');
  assert.equal(liveDec.time, '16:35');
  assert.equal(weatherMoment(liveDec).toISOString(), '2026-12-15T20:35:00.000Z');
  assert.equal(winterCover(liveDec), true, 'December live date has winter cover');
  const summerNoon = new Date('2026-06-21T15:00:00.000Z'); // 12:00 ADT
  const liveJun = read('mode=explore', { now: summerNoon });
  assert.equal(liveJun.live, true);
  assert.equal(liveJun.date, '2026-06-21');
  assert.equal(liveJun.time, '12:00');
  assert.equal(winterCover(liveJun), false);
  // Explicit weather=live works even alongside a tool key.
  const toolLive = read('test=1&weather=live', { now: decDusk });
  assert.equal(toolLive.live, true);
  assert.equal(toolLive.date, '2026-12-15');
  assert.equal(toolLive.time, '16:35');
  // 1884 era and Today's run stay untouched (fixed default), including on other areas.
  assert.equal(read('era=1884', { now: decDusk }).live, false);
  assert.equal(read('era=1884', { now: decDusk }).date, '2026-10-10');
  assert.equal(read('area=judique&era=1884', { now: decDusk }).live, false);
  assert.equal(read('', { now: decDusk, modern: false }).live, false);
  assert.equal(read('daily=1', { now: decDusk }).live, false);
  assert.equal(read('daily=1', { now: decDusk }).date, '2026-10-10');
  assert.equal(read('area=porthood&daily=1', { now: decDusk }).live, false);
  assert.equal(read('area=pointtupper&test=1', { now: decDusk }).live, false);
  assert.equal(read('area=westbay&weather=rain', { now: decDusk }).live, false);
  assert.equal(read('area=cansocauseway', { now: decDusk }).live, true);
  assert.equal(atlanticNow(new Date(NaN)), null);

  // Per-area live weather labels, URLs, points and cache keys.
  assert.equal(liveWeatherOptionLabel(), 'Live (Mabou now)');
  assert.equal(liveWeatherOptionLabel('  '), 'Live (Mabou now)');
  assert.equal(openMeteoUrl(46.08, -61.39), OPEN_METEO_URL);
  for (const area of AREAS.filter(a => a.id !== 'fixture')) {
    assert.equal(liveWeatherOptionLabel(area.name), `Live (${area.name} now)`);
    assert.ok(formatLiveWeatherSummary(null, '16:35', false, area.name).startsWith(`${area.name} now · 16:35 Atlantic · Clear (offline fallback)`));
    const pt = areaWeatherPoint(area.id);
    assert.match(areaOpenMeteoUrl(area.id), new RegExp(`latitude=${pt.lat}&longitude=${pt.lon}`));
    assert.equal(liveWeatherCacheKey(area.id), area.id === 'mabou' ? 'mmm.liveWeather.v2' : `mmm.liveWeather.v2.${area.id}`);
  }
}

// Address values: every bad value falls back; nothing throws.
for (const bad of ['2026-02-30', '2026-13-01', '1879-12-31', '2201-01-01', '2026-1-1', '', 'tomorrow', '2026-10-10T12:00'])
  assert.deepEqual([read(`playerDate=${bad}`).date, read(`playerDate=${bad}`).chosen], ['2026-10-10', false], `bad date ${bad}`);
assert.deepEqual([read('playerDate=2028-02-29').date, read('playerDate=2028-02-29').chosen], ['2028-02-29', true]);
for (const bad of ['24:00', '12:60', '1:30', '12', '12:00:00', '', 'noon', '-1:00', '12:5'])
  assert.deepEqual([read(`playerTime=${bad}`).time, read(`playerTime=${bad}`).hour], ['', 16.75], `bad time ${bad}`);
for (const bad of ['-2', '24', 'bad', '', 'Infinity', 'NaN', '-0.001']) assert.equal(read(`hour=${bad}`).hour, 16.75, `bad hour ${bad}`);
assert.equal(read('hour=23.99999').hour, 23.99999);
assert.equal(weatherClock(read('hour=23.99999')), '23:59', 'the shown clock never reads 24:00 or HH:60');
assert.equal(weatherClock(read('hour=18.47375')), '18:28');
assert.equal(weatherClock(read('playerTime=07:05&hour=3')), '07:05');
// Every minute of the day: the player's time is exact, wins over the tool hour, and shows unchanged.
for (let minute = 0; minute < 1440; minute++) {
  const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const settings = read(`playerDate=2026-12-21&playerTime=${time}&hour=3.3`);
  assert.equal(+weatherMoment(settings), Date.UTC(2026, 11, 21, 4) + minute * 60000, `winter instant at ${time}`);
  assert.equal(weatherClock(settings), time); assert.equal(settings.chosen, true);
}
assert.equal(iso('playerDate=2026-06-21&playerTime=12:00'), '2026-06-21T15:00:00.000Z');
assert.equal(iso('playerDate=2026-03-08&playerTime=02:30'), '2026-03-08T06:30:00.000Z');
assert.equal(iso('playerDate=2026-12-21&hour=12'), '2026-12-21T16:00:00.000Z', 'a tool hour on a player date is Atlantic time too');

// The five moods and the neutral clear path.
assert.deepEqual(MOODS.map(([mood]) => mood), ['clear', 'overcast', 'fog', 'rain', 'snow']);
for (const [mood] of MOODS) assert.equal(read(`weather=${mood}`).mood, mood);
for (const bad of ['', 'Fog', 'Rain', 'blizzard', 'clear ', 'overcast,fog', '__proto__']) assert.equal(read(`weather=${bad}`).mood, 'clear', `bad mood ${bad}`);
assert.equal(moodLook('clear'), null, 'clear changes no number');
assert.equal(CLEAR_HAZE, 0.000032, 'the clear haze is the game\'s old literal');
for (const mood of ['overcast', 'fog', 'rain', 'snow']) {
  const look = moodLook(mood);
  assert.deepEqual(Object.keys(look).sort(), ['dusk', 'flat', 'glow', 'haze', 'mie', 'rayleigh', 'stars', 'sun', 'turbidity'], `${mood}: numbers only`);
  for (const [key, value] of Object.entries(look)) assert.ok(Number.isFinite(value) && value >= 0, `${mood}.${key}`);
  assert.ok(look.sun > 0 && look.sun < 1 && look.flat <= 1 && look.dusk <= 1 && look.glow < 1 && look.stars <= 1, `${mood}: within range`);
  // Trees, roads and buildings take no haze: past about ten times the clear density they float on whitened ground.
  assert.ok(look.haze >= CLEAR_HAZE && look.haze <= 10 * CLEAR_HAZE, `${mood}: haze stays a haze`);
}

// Apply writes player keys only. A link made by the settings is a plain visit: title card, traffic and page title stay.
const applied = weatherAddress('https://example.test/play/?mode=explore&hour=22&date=2026-12-21&time=16:30&q=low#top', '2026-12-21', '17:30', 'fog');
assert.equal(applied.href, 'https://example.test/play/?mode=explore&q=low&playerDate=2026-12-21&playerTime=17%3A30&weather=fog#top');
assert.equal(isTestVisit(applied.searchParams), false, 'an applied address is a player visit');
assert.equal(isTestVisit(new URLSearchParams('hour=12')), true, 'hour stays a tool key');
assert.deepEqual(read(applied.search), { date: '2026-12-21', time: '17:30', hour: 17.5, chosen: true, live: false, mood: 'fog', season: 'date', rain: 'steady' });
// Applying Live on a player address removes fixed keys so the clean link opens Live by default.
const backLive = weatherAddress(applied.href, '2026-12-21', '17:30', 'live');
assert.equal(backLive.href, 'https://example.test/play/?mode=explore&q=low#top');
assert.equal(isTestVisit(backLive.searchParams), false);
assert.equal(read(backLive.search, { now: new Date('2026-12-15T20:35:00Z') }).live, true);
const toolBackLive = weatherAddress('https://example.test/?hud=1&test=1&weather=fog', '2026-12-21', '17:30', 'live');
assert.equal(toolBackLive.searchParams.get('weather'), 'live', 'tool address keeps explicit weather=live');
assert.equal(read(toolBackLive.search, { now: new Date('2026-12-15T20:35:00Z') }).live, true);
// Drive around keeps the player's place; a pose that is not finite is left out.
const placed = weatherAddress('https://example.test/?mode=explore&driveAt=1,2,3', '2026-12-21', '17:30', 'clear', { e: 624321.125, n: 5103210.5, heading: 217.25 });
assert.equal(placed.searchParams.get('driveAt'), '624321.125,5103210.5,217.25'); assert.equal(isTestVisit(placed.searchParams), false);
assert.equal(weatherAddress('https://example.test/?mode=explore', '2026-12-21', '17:30', 'clear', { e: NaN, n: 1, heading: 0 }).searchParams.has('driveAt'), false);
// Only a chosen date, Snow or the Winter switch enables cover. The Autumn switch wins.
for (const [query, winter] of [
  ['test=1', false], ['playerDate=2026-11-30', false], ['playerDate=2026-12-01', true],
  ['playerDate=2027-01-01', true], ['playerDate=2028-02-29', true],
  ['playerDate=2027-03-31', true], ['playerDate=2027-04-01', false],
  ['date=2026-12-21', false], ['playerDate=2026-02-31', false], ['weather=snow', true],
  ['season=winter&test=1', true], ['season=off&weather=snow&playerDate=2026-12-21', false],
]) assert.equal(winterCover(read(query)), winter, query);
for (const date of ['', '2026-00-21']) assert.equal(winterCover({ ...read('test=1'), date }), false, 'a missing or zero month does not start winter');
assert.equal(read('season=bad&rain=bad&test=1').season, 'date');
assert.equal(read('season=bad&rain=bad&test=1').rain, 'steady');
assert.ok(rainAmount('drizzle') < rainAmount('steady') && rainAmount('steady') < rainAmount('downpour'));
assert.ok(moodLook('rain', 'drizzle').sun > moodLook('rain', 'downpour').sun);
const rainLink = weatherAddress(applied.href, '2026-06-21', '18:30', 'rain', undefined, 'off', 'downpour');
assert.deepEqual([read(rainLink.search).season, read(rainLink.search).rain, isTestVisit(rainLink.searchParams)], ['off', 'downpour', false]);
assert.equal(weatherAddress(rainLink.href, '2026-06-21', '18:30', 'clear').searchParams.has('rain'), false);
assert.equal(weatherAddress(rainLink.href, '2026-06-21', '18:30', 'clear').searchParams.has('season'), false);
assert.equal(weatherTerrainFragment(TERRAIN_FRAG, false, false), TERRAIN_FRAG, 'clear keeps exact terrain source');
const snowFrag = weatherTerrainFragment(TERRAIN_FRAG, true, true);
assert.match(snowFrag, /uniform float winterCover;/);
assert.match(snowFrag, /uniform vec3 roadSnow;/);
assert.match(snowFrag, /uniform float rainWet;/);
assert.match(snowFrag, /isHighway = rkind > 0\.5 && rkind < 1\.5/, 'highways read roadSnow.x');
assert.match(snowFrag, /isGravel = rkind > 2\.5 && rkind < 3\.5/, 'gravel roads read roadSnow.z for packed snow');
assert.match(snowFrag, /isTrackOrTrail = rkind > 3\.5 && rkind < 5\.5/, 'tracks and trails match both ground snow and roadSnow.z');
assert.match(snowFrag, /max\(groundCover, roadCover\)/, 'tracks and trails show snow when falling snow covers them at 0 cm');
assert.match(snowFrag, /patchMask/, 'terrain snow supports patchy cover between 1 cm and 5 cm');
assert.doesNotMatch(snowFrag, /rkind < 8\.0/, 'tracks (4) and rail trails (5) must not stay bare under winterCover');

// Shared roof snow: no change without snow; shared program key, metal retention and sign/glass skips with snow.
{
  const paint = new MeshLambertMaterial({ vertexColors: true });
  const seam = new MeshLambertMaterial({ vertexColors: true });
  const sign = new MeshLambertMaterial({ vertexColors: true });
  const base = new Map([['paint', paint], ['seam', seam], ['sign', sign]]);
  assert.equal(winterMaterials(base, undefined), base, 'winterMaterials returns original map untouched without snow');
  const cover = { value: 1 };
  const wintry = winterMaterials(base, cover, { skip: new Set(['sign']), metal: new Set(['seam']) });
  assert.notEqual(wintry.get('paint'), paint);
  assert.notEqual(wintry.get('seam'), seam);
  assert.equal(wintry.get('sign'), sign, 'sign material is never snow-patched');
  assert.equal(wintry.get('paint').customProgramCacheKey(), 'winter-roof');
  assert.equal(wintry.get('seam').customProgramCacheKey(), 'winter-roof', 'metal and shingle roofs share one program key');
  const compiled = (mat) => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
    mat.onBeforeCompile(shader);
    return shader;
  };
  const paintShader = compiled(wintry.get('paint'));
  const seamShader = compiled(wintry.get('seam'));
  assert.equal(paintShader.uniforms.winterCover, cover);
  assert.equal(paintShader.uniforms.snowRetention.value, 1);
  assert.equal(seamShader.uniforms.snowRetention.value, METAL_ROOF_SNOW);
  assert.ok(METAL_ROOF_SNOW > 0 && METAL_ROOF_SNOW < 1, 'metal roofs retain less snow than shingles');
  assert.match(paintShader.vertexShader, /attribute float snowHeight;/);
  assert.match(paintShader.vertexShader, /modelMatrix/);
  assert.match(paintShader.fragmentShader, /uniform float snowRetention;/);
  assert.match(paintShader.fragmentShader, /gl_FrontFacing \? vSnowRoof\.y : -vSnowRoof\.y/);

  // Unpaved bridge approaches must match terrain snow: gravel uses uBridgeRoadSnow.z, tracks and rail trails take ground snow.
  const bridgesSrc = (await import('node:fs')).readFileSync('web/src/modern-bridges.ts', 'utf8');
  assert.match(bridgesSrc, /bUnploughed = bKind > 3\.5 && bKind < 5\.5/,
    'unpaved bridge approaches give tracks and rail trails ground snow while gravel approaches match roadSnow.z');
  assert.match(bridgesSrc, /uBridgeRoadSnow\.z/, 'gravel bridge approaches share the gravel road snow uniform');
  assert.match(bridgesSrc, /max\(bGroundCover, bRoadCover\)/, 'track and trail bridge approaches show road snow when falling snow covers them');
  const g = new BufferGeometry();
  ensureSnowHeight(g);
  assert.ok(g.hasAttribute('snowHeight'));
  assert.equal(g.getAttribute('snowHeight').count, 0);

  // SiteKit snowHeight modes: clear adds no attribute; winter records positive/negative/zero heights.
  const clearKit = new Kit(false, [0, 0], () => 10, false);
  clearKit.at({ e: 0, n: 0, az: 0 }, 0);
  clearKit.box(2, 4, 2, 0, 2, 0, 0xffffff);
  assert.equal(clearKit.parts.get(null)[0].hasAttribute('snowHeight'), false, 'clear SiteKit emits no snowHeight');

  const snowKit = new Kit(false, [0, 0], () => 10, true);
  snowKit.at({ e: 0, n: 0, az: 0 }, 0);
  snowKit.box(2, 4, 2, 0, 2, 0, 0xffffff);
  snowKit.withSnow('metal', () => snowKit.box(2, 4, 2, 0, 2, 0, 0xffffff));
  snowKit.withSnow('none', () => snowKit.box(2, 4, 2, 0, 2, 0, 0xffffff));
  const [normalGeo, metalGeo, noneGeo] = snowKit.parts.get(null);
  assert.equal(Math.max(...normalGeo.getAttribute('snowHeight').array), 4);
  assert.equal(Math.min(...metalGeo.getAttribute('snowHeight').array), -4);
  assert.ok(Array.from(noneGeo.getAttribute('snowHeight').array).every(v => v === 0));

  // Mesher snowHeight modes: clear adds no attribute; winter tracks explicit snowBase and normal/metal/none modes.
  const clearM = new Mesher(false);
  clearM.at(0, 10, 0).box(0, 2, 0, 2, 4, 2, [1, 1, 1]);
  assert.equal(clearM.geometry().hasAttribute('snowHeight'), false, 'clear Mesher emits no snowHeight');

  const snowM = new Mesher(true);
  snowM.snowBase(10, 'normal').at(0, 10, 0).box(0, 2, 0, 2, 4, 2, [1, 1, 1]);
  const nLen = snowM.snowHeight.length;
  snowM.snowBase(10, 'metal').at(0, 12, 0).box(0, 1, 0, 2, 2, 2, [1, 1, 1]); // elevated at() keeps explicit base 10
  const mLen = snowM.snowHeight.length;
  snowM.noSnow().at(0, 10, 0).box(0, 2, 0, 2, 4, 2, [1, 1, 1]);
  assert.equal(Math.max(...snowM.snowHeight.slice(0, nLen)), 4);
  assert.equal(Math.min(...snowM.snowHeight.slice(nLen, mLen)), -4);
  assert.ok(snowM.snowHeight.slice(mLen).every(v => v === 0));
  assert.ok(snowM.geometry().hasAttribute('snowHeight'));
  snowRoof(new MeshLambertMaterial(), cover);

  // Actual assembled-site exclusion checks: Port Hawkesbury props/pylons and Blackstone skylight glass stay un-snowed.
  const { buildGroup } = await load('web/src/port-hawkesbury.ts');
  const { PortHawkesburySite, PH_SIGNS, GAS_TREES, PH_PLACES, toMap } = await load('web/src/port-hawkesbury-site.ts');
  const phVillage = [627500, 5052500];
  const phSite = new PortHawkesburySite(phVillage);
  const countSnowNear = (models, e, n, r, minH = 1.25) => {
    const w = phSite.world(e, n);
    let hits = 0;
    for (const [tex, geo] of models) {
      if (tex === 'glass' || tex === 'decal') continue;
      const pos = geo.getAttribute('position'), norm = geo.getAttribute('normal'), sh = geo.getAttribute('snowHeight');
      if (!sh) continue;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(sh.getX(i)) > minH && Math.abs(norm.getY(i)) > 0.37 && Math.hypot(pos.getX(i) - w.x, pos.getZ(i) - w.z) <= r) hits++;
      }
    }
    return hits;
  };
  for (const [groupName, checks] of [
    ['plaza', [
      ...GAS_TREES.gasBar.map(([x, z]) => [...toMap(PH_PLACES.gasBar, x, z), 2.5, 'gasBar tree']),
      [...PH_SIGNS.dealerAPylon.at, 2.5, 'dealerA pylon'],
      [...PH_SIGNS.plazaPylon.at, 3.0, 'plaza pylon'],
    ]],
    ['eastNorth', [
      [...PH_SIGNS.dealerBPylon.at, 2.5, 'dealerB pylon'],
      [...PH_SIGNS.bigBoxPylon.at, 3.5, 'bigBox pylon'],
    ]],
    ['eastSouth', [
      ...GAS_TREES.eastGas.map(([x, z]) => [...toMap(PH_PLACES.eastGas, x, z), 2.5, 'eastGas tree']),
    ]],
  ]) {
    const clearBuilt = buildGroup(groupName, phSite, () => 20, false, [], [], () => false, {}, false);
    for (const geo of clearBuilt.models.values()) assert.equal(geo.hasAttribute('snowHeight'), false, `clear PH ${groupName} has no snowHeight`);
    const winterBuilt = buildGroup(groupName, phSite, () => 20, false, [], [], () => false, {}, true);
    let roofHits = 0;
    for (const [tex, geo] of winterBuilt.models) {
      if (tex === 'glass' || tex === 'decal') continue;
      const sh = geo.getAttribute('snowHeight'), norm = geo.getAttribute('normal');
      for (let i = 0; i < sh.count; i++) if (Math.abs(sh.getX(i)) > 2.5 && Math.abs(norm.getY(i)) > 0.7) roofHits++;
    }
    assert.ok(roofHits > 0, `winter PH ${groupName} roofs carry snowHeight`);
    for (const [e, n, r, label] of checks) {
      assert.equal(countSnowNear(winterBuilt.models, e, n, r), 0, `${label} must not carry roof snow`);
    }
  }

  // Blackstone House: house roofs get snowHeight, skylight glass stays excluded (snowHeight === 0).
  const { BlackstoneHouse } = await load('web/src/blackstone-house.ts');
  const { BlackstoneSite } = await load('web/src/blackstone-site.ts');
  const bsBox = { id: 1, x: 626000, y: 5106000, ground: 20, length: 12, width: 8, eave: 4, ridge: 7, axisDeg: 0, roof: 'gable', kind: 'house', footprint: [] };
  const bsSite = new BlackstoneSite(bsBox, [626000, 5106000]);
  const fakeTerrain = (withSnow) => ({
    heightAt: () => 20,
    meshHeightAt: () => 20,
    levelAt: () => 8,
    surfaceAt: () => ({ level: 8 }),
    uniforms: withSnow ? { winterCover: { value: 1 } } : {},
  });
  const bsClear = new BlackstoneHouse(bsSite, fakeTerrain(false), m => m, false);
  bsClear.update(new Vector3(0, 20, 0), 0, { x: 0, z: 0 });
  let clearMeshes = 0;
  bsClear.group.traverse(o => { if (o.isMesh) { clearMeshes++; assert.equal(o.geometry.hasAttribute('snowHeight'), false, 'clear Blackstone has no snowHeight'); } });
  assert.ok(clearMeshes > 0);
  const bsSnow = new BlackstoneHouse(bsSite, fakeTerrain(true), m => m, false);
  bsSnow.update(new Vector3(0, 20, 0), 0, { x: 0, z: 0 });
  const skyCol = [0.24, 0.30, 0.37];
  let skylightVerts = 0, roofVerts = 0;
  bsSnow.group.traverse(o => {
    if (!o.isMesh) return;
    const col = o.geometry.getAttribute('color'), sh = o.geometry.getAttribute('snowHeight'), norm = o.geometry.getAttribute('normal');
    assert.ok(sh, 'winter Blackstone mesh has snowHeight');
    for (let i = 0; i < col.count; i++) {
      if (Math.abs(col.getX(i) - skyCol[0]) < 1e-3 && Math.abs(col.getY(i) - skyCol[1]) < 1e-3 && Math.abs(col.getZ(i) - skyCol[2]) < 1e-3) {
        skylightVerts++;
        assert.equal(sh.getX(i), 0, 'Blackstone skylight glass must have snowHeight === 0');
      }
      if (sh.getX(i) > 2.5 && Math.abs(norm.getY(i)) > 0.7) roofVerts++;
    }
  });
  assert.ok(skylightVerts >= 24 && roofVerts > 0, `Blackstone verified skylight (${skylightVerts}) and roof (${roofVerts}) vertices`);
}
assert.equal(winterRoadGrip(undefined, true), 1);
assert.equal(winterRoadGrip({ value: 1 }, false), 1);
assert.ok(winterRoadGrip({ value: 1 }, true) < winterRoadGrip({ value: 1 }, true, true));
assert.ok(winterRoadGrip({ value: 1 }, true, true) < 1);
// Drive the bike through its public update path so the solver must receive the touch flag.
const { BikeRide, BIKE_STEP } = await load('web/src/bike-ride.ts');
function brakeBike(winter, touch, deck = null, bridge = false) {
  const surface = { kind: 2, ground: 10, canopy: 0, roadDist: 0, halfWidth: 4, bridge };
  const terrain = {
    heightAt: () => surface.ground,
    surfaceAt: () => surface,
    withContactHeight: (_bike, read) => read(),
    uniforms: { winterCover: { value: Number(winter) } },
  };
  const roads = { deckHeight: () => deck, nearest: () => null };
  const bike = new BikeRide({ root: new Object3D(), pose() {} }, terrain, roads, -0.2);
  assert.equal(bike.place(0, 0, 0), true);
  assert.equal(bike.y, surface.ground);
  bike.vz = -13;
  bike.speed = 13;
  for (let i = 0; i < 24; i++) bike.update(BIKE_STEP, { throttle: -1, steer: 0, handbrake: false, touch });
  assert.equal(bike.surfaceName, 'pavement');
  return bike.speed;
}
const clearBikeSpeed = brakeBike(false, false);
const snowKeyboardSpeed = brakeBike(true, false);
const snowTouchSpeed = brakeBike(true, true);
assert.ok(clearBikeSpeed < snowTouchSpeed && snowTouchSpeed < snowKeyboardSpeed,
  'the bike brakes less on snow and retains more braking grip with touch');
assert.equal(brakeBike(true, false, 10), brakeBike(false, false, 10),
  'a supporting road deck keeps ordinary bike traction in winter');
assert.equal(brakeBike(true, false, 20, true), snowKeyboardSpeed,
  'the road below a raster-marked overhead deck keeps winter grip');
// Snow depth steps, calendar independence when depth is known, and plain-English settings depth text.
{
  const { SNOW_DEPTH, snowCoverFromDepth, mapOpenMeteo } = await load('web/src/live-weather.ts');
  const { resolveRoadCondition, weatherInputFromLive, localRoadCondition } = await load('web/src/road-conditions.ts');
  assert.equal(snowCoverFromDepth(0), 0);
  assert.equal(snowCoverFromDepth(0.8), 0);
  assert.equal(snowCoverFromDepth(3), SNOW_DEPTH.patchCover);
  assert.ok(snowCoverFromDepth(10) > SNOW_DEPTH.fullCover && snowCoverFromDepth(10) < 1);
  assert.equal(snowCoverFromDepth(40), 1);
  const mkLive = (snowDepthM, tempC, code = 3) => mapOpenMeteo({
    current: {
      time: '2026-12-12T18:45', temperature_2m: tempC, precipitation: 0, rain: 0, snowfall: 0,
      snow_depth: snowDepthM, weather_code: code, cloud_cover: 80, wind_speed_10m: 10, wind_direction_10m: 270,
    },
  }, 1000);
  const bareDec = resolveRoadCondition(weatherInputFromLive(mkLive(0, -2, 0), true), null, 1000);
  assert.equal(bareDec.winterCover, 0, 'December with 0 cm snow depth stays brown');
  assert.equal(bareDec.roadConditions.highway, 'dry');
  assert.equal(bareDec.roadConditions.gravel, 'dry');
  const aprSnow = resolveRoadCondition(weatherInputFromLive(mkLive(0.10, -1, 0), false), null, 1000);
  assert.ok(aprSnow.winterCover >= SNOW_DEPTH.fullCover, 'April with 10 cm snow depth shows full snow cover');
  assert.equal(aprSnow.roadConditions.highway, 'dry', 'ploughed highway is dry when not snowing at -1 C');
  assert.equal(aprSnow.roadConditions.gravel, 'snow', 'gravel road keeps packed snow at 10 cm');
  assert.equal(aprSnow.highwayRoadSnow, 0, 'ploughed dry highway look matches grip');
  assert.ok(aprSnow.gravelRoadSnow > 0.85, 'packed-snow gravel look matches grip');
  const decThaw = mkLive(0.04, 1.0, 3);
  assert.match(formatLiveWeatherSummary(decThaw, '18:45', false, 'Mabou'), /about 4 cm of snow on the ground/);
  const decThawForecast = resolveRoadCondition(weatherInputFromLive(decThaw, true), null, 1000);
  const flatSunny = { onRoad: true, onBridge: false, slopeF: 0, slopeR: 0, fx: 0, fz: -1, rx: 1, rz: 0, sunDir: { x: 0, y: 0.6, z: 0.8 } };
  assert.equal(localRoadCondition(decThawForecast, { ...flatSunny, roadKind: 1 }).condition, 'wet', '12 Dec 1 C 4 cm overcast gives bare wet highway');
  assert.equal(localRoadCondition(decThawForecast, { ...flatSunny, roadKind: 3 }).condition, 'slush', '12 Dec 1 C 4 cm overcast gives slushy gravel road');
  const nullDec = resolveRoadCondition(weatherInputFromLive(mkLive(null, 1.0, 3), true), null, 1000);
  assert.equal(nullDec.baseCondition, 'slush', 'null snow depth keeps legacy December behaviour');
}
// A failed light study (a bad date) must not replace a player's own clock: main.ts gives the player's moment then.
const main = (await import('node:fs')).readFileSync('web/src/main.ts', 'utf8');
assert.match(main, /const when = \(weather\.chosen && !lightStudy\.active \? undefined : lightStudy\.when\) \?\? weatherMoment\(weather\);/);
console.log('weather: AST/ADT and both clock changes, exact legacy tool hours, 1440 player minutes, address validation, moods and plain-visit links PASS');
