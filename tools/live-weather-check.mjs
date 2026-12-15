// Node-only check for live Mabou clock, Open-Meteo mapping/cache/timeout/fallback,
// changing road conditions, bridge/shaded-hill black ice, two-source camera input (#1495),
// Vehicle/BikeRide grip response, HUD banner rules, and source mutations (--mutations).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Object3D } from '../web/node_modules/three/build/three.module.js';
import { build } from '../web/node_modules/esbuild/lib/main.js';

const root = process.cwd();
const loadBundle = async (entry, replacements = {}) => {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins: Object.keys(replacements).length ? [{
      name: 'mutate',
      setup(b) {
        for (const [rel, text] of Object.entries(replacements)) {
          const abs = resolve(root, rel);
          b.onLoad({ filter: new RegExp('^' + abs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }, () => ({ contents: text, loader: 'ts' }));
        }
      },
    }] : [],
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
};

const forbiddenJustDrive = /\b(mail|post|route|shift|carrier|delivery)\b/i;

function memoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return () => ({
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => { map.set(k, String(v)); },
  });
}

async function runSuite(replacements = {}) {
  const weatherMod = await loadBundle('web/src/weather.ts', replacements);
  const liveMod = await loadBundle('web/src/live-weather.ts', replacements);
  const areaMod = await loadBundle('web/src/area.ts');
  const startHereMod = await loadBundle('web/src/start-here.ts');
  const roadMod = await loadBundle('web/src/road-conditions.ts', replacements);
  const sunMod = await loadBundle('web/src/sun.ts');
  const nightMod = await loadBundle('web/src/night-rules.ts');
  const bikeMod = await loadBundle('web/src/bike-ride.ts', replacements);
  // Share the same road-conditions module instance with bikeMod for WeakMap lookup!
  const roadBikeMod = await loadBundle('web/src/bike-ride.ts', {
    ...replacements,
    'web/src/bike-ride.ts': readFileSync(resolve(root, 'web/src/bike-ride.ts'), 'utf8')
      + '\nexport { setTerrainRoadGrip, roadSurfaceGrip } from "./road-conditions";\n',
  });

  // 1. Live Atlantic clock default vs tool/1884/daily fixed default.
  const decDusk = new Date('2026-12-15T20:35:00.000Z'); // 16:35 AST (after sunset in Mabou)
  const playerDec = weatherMod.weatherSettings(new URLSearchParams(), { now: decDusk });
  assert.equal(playerDec.live, true, 'plain player visit defaults to live');
  assert.equal(playerDec.chosen, true, 'live clock enables real night look');
  assert.equal(playerDec.date, '2026-12-15');
  assert.equal(playerDec.time, '16:35');
  const decSun = sunMod.sunAngles(weatherMod.weatherMoment(playerDec), 46.08, -61.39);
  assert.ok(decSun.el < -0.83, `Dec 15 16:35 AST sun is below horizon (el=${decSun.el.toFixed(2)})`);
  assert.ok(nightMod.nightPalette(decSun.el, playerDec.chosen) !== null, 'December 4:35 pm live clock activates dusk/night look');

  const summerNoon = new Date('2026-06-21T15:00:00.000Z'); // 12:00 ADT
  const playerSummer = weatherMod.weatherSettings(new URLSearchParams('mode=explore'), { now: summerNoon });
  assert.equal(playerSummer.live, true);
  assert.equal(playerSummer.date, '2026-06-21');
  assert.equal(playerSummer.time, '12:00');
  const junSun = sunMod.sunAngles(weatherMod.weatherMoment(playerSummer), 46.08, -61.39);
  assert.ok(junSun.el > 60 && nightMod.nightPalette(junSun.el, playerSummer.chosen) === null);

  for (const toolQuery of ['test=1', 'hour=16.75', 'shot=1', 'hud=0', 'cam=1,2,3,0,0,50', 'name=shot&shadows=1']) {
    const tool = weatherMod.weatherSettings(new URLSearchParams(toolQuery), { now: decDusk });
    assert.equal(tool.live, false, `${toolQuery} keeps fixed tool default`);
    assert.equal(tool.date, '2026-10-10');
    assert.equal(tool.hour, 16.75);
  }
  const explicitToolLive = weatherMod.weatherSettings(new URLSearchParams('test=1&weather=live'), { now: decDusk });
  assert.equal(explicitToolLive.live, true);
  assert.equal(explicitToolLive.date, '2026-12-15');

  assert.equal(weatherMod.weatherSettings(new URLSearchParams('era=1884'), { now: decDusk }).live, false, '1884 query stays fixed');
  assert.equal(weatherMod.weatherSettings(new URLSearchParams(), { now: decDusk, modern: false }).live, false, '1884 path stays fixed');
  assert.equal(weatherMod.weatherSettings(new URLSearchParams('daily=1'), { now: decDusk }).live, false, 'daily run stays fixed');

  // Autumn DST fall-back instant preservation (2026-11-01T05:30Z is the second 01:30 in Halifax; must NOT jump back to 04:30Z).
  const dstFallBack = new Date('2026-11-01T05:30:00.000Z');
  const liveDst = weatherMod.weatherSettings(new URLSearchParams(), { now: dstFallBack });
  assert.equal(liveDst.live, true);
  assert.equal(weatherMod.weatherMoment(liveDst).toISOString(), '2026-11-01T05:30:00.000Z', 'live clock preserves exact instant across autumn DST fall-back');

  // Explicit clock params beat weather=live, standalone time= disables live, and season=winter/off links keep fixed mode.
  assert.equal(weatherMod.weatherSettings(new URLSearchParams('weather=live&playerDate=2026-12-21&playerTime=12:00'), { now: decDusk }).live, false, 'explicit player clock beats weather=live');
  assert.equal(weatherMod.weatherSettings(new URLSearchParams('time=12:00'), { now: decDusk }).live, false, 'standalone time= disables live');
  const seasonWinterJuly = weatherMod.weatherSettings(new URLSearchParams('season=winter'), { now: summerNoon });
  assert.equal(seasonWinterJuly.live, false, 'season=winter link stays fixed');
  assert.equal(seasonWinterJuly.season, 'winter', 'season=winter link keeps winter season');
  assert.equal(weatherMod.winterCover(seasonWinterJuly), true, 'season=winter link enables snow cover in July');
  const seasonOffDec = weatherMod.weatherSettings(new URLSearchParams('season=off'), { now: decDusk });
  assert.equal(seasonOffDec.live, false, 'season=off link stays fixed');
  assert.equal(seasonOffDec.season, 'off', 'season=off link keeps off season');

  // 2. Per-area Open-Meteo source: Mabou keeps 46.08, -61.39; every baked area has its own point inside its playable box;
  // EPSG:2961 bounds fallback works for new areas; no API keys, no geolocation, full WMO mapping.
  assert.match(liveMod.OPEN_METEO_URL, /latitude=46\.08&longitude=-61\.39/);
  assert.match(liveMod.OPEN_METEO_URL, /current=[^&]*snow_depth/);
  assert.match(liveMod.OPEN_METEO_URL, /hourly=snow_depth,temperature_2m,snowfall&past_days=2/);
  assert.match(liveMod.OPEN_METEO_URL, /models=best_match,gem_hrdps_continental/);
  assert.doesNotMatch(liveMod.openMeteoFallbackUrl(46.08, -61.39), /models=/);
  assert.match(liveMod.openMeteoFallbackUrl(46.08, -61.39), /latitude=46\.08&longitude=-61\.39/);
  assert.doesNotMatch(liveMod.OPEN_METEO_URL, /key=|apikey=|token=/i);
  assert.equal(liveMod.openMeteoUrl(46.08, -61.39), liveMod.OPEN_METEO_URL);
  assert.match(liveMod.openMeteoUrl(46.01, -61.52), /latitude=46\.01&longitude=-61\.52/);
  assert.doesNotMatch(liveMod.openMeteoUrl(46.01, -61.52), /key=|apikey=|token=/i);
  for (const [badLat, badLon] of [[Number.NaN, -61.52], [95, -61.52], [46.01, -200], [46.01, Number.POSITIVE_INFINITY]]) {
    assert.equal(liveMod.openMeteoUrl(badLat, badLon), liveMod.OPEN_METEO_URL, `bad coords (${badLat}, ${badLon}) fall back to Mabou`);
  }
  const bakedAreas = areaMod.AREAS.filter(a => a.id !== 'fixture');
  assert.equal(bakedAreas.length, 7, 'all seven baked areas present');
  const seenPoints = new Set();
  const seenKeys = new Set();
  for (const area of bakedAreas) {
    const pt = liveMod.areaWeatherPoint(area.id);
    assert.ok(Number.isFinite(pt.lat) && Number.isFinite(pt.lon), `${area.id} point finite`);
    const tag = `${pt.lat},${pt.lon}`;
    assert.equal(seenPoints.has(tag), false, `${area.id} has distinct weather point (${tag})`);
    seenPoints.add(tag);
    const box = startHereMod.AREA_BOXES.find(b => b.id === area.id)?.box;
    assert.ok(box, `${area.id} has playable box`);
    const utm = startHereMod.latLonToUtm20(pt.lat, pt.lon);
    assert.ok(
      utm.e >= box[0] && utm.e <= box[2] && utm.n >= box[1] && utm.n <= box[3],
      `${area.id} weather point (${pt.lat}, ${pt.lon}) lies inside playable box`,
    );
    const areaUrl = liveMod.areaOpenMeteoUrl(area.id);
    assert.match(areaUrl, new RegExp(`latitude=${pt.lat}&longitude=${pt.lon}`));
    assert.doesNotMatch(areaUrl, /key=|apikey=|token=/i);
    const key = liveMod.liveWeatherCacheKey(area.id);
    assert.equal(seenKeys.has(key), false, `${area.id} has distinct cache key (${key})`);
    seenKeys.add(key);
    assert.equal(weatherMod.liveWeatherOptionLabel(area.name), `Live (${area.name} now)`);
  }
  assert.deepEqual(liveMod.areaWeatherPoint('mabou'), { lat: 46.08, lon: -61.39 });
  assert.equal(liveMod.liveWeatherCacheKey('mabou'), 'mmm.liveWeather.v3');
  assert.equal(liveMod.liveWeatherCacheKey('porthood'), 'mmm.liveWeather.v3.porthood');
  assert.equal(liveMod.liveWeatherCacheKey('PortHood'), 'mmm.liveWeather.v3.porthood');
  assert.equal(liveMod.liveWeatherCacheKey(''), 'mmm.liveWeather.v3');
  assert.equal(liveMod.liveWeatherCacheKey('../bad'), 'mmm.liveWeather.v3');
  // Unknown area converts its EPSG:2961 playable-bounds centre; without valid bounds it falls back to Mabou.
  const boundsPoint = liveMod.areaWeatherPoint('newarea', [620000, 5060000, 630000, 5070000]);
  assert.ok(boundsPoint.lat > 45.65 && boundsPoint.lat < 45.78 && boundsPoint.lon < -61.3 && boundsPoint.lon > -61.5);
  assert.deepEqual(liveMod.areaWeatherPoint('newarea'), { lat: 46.08, lon: -61.39 });
  assert.deepEqual(liveMod.areaWeatherPoint('__proto__'), { lat: 46.08, lon: -61.39 });
  assert.deepEqual(liveMod.areaWeatherPoint('newarea', [630000, 5070000, 620000, 5060000]), { lat: 46.08, lon: -61.39 });
  const liveSource = readFileSync(resolve(root, 'web/src/live-weather.ts'), 'utf8');
  assert.doesNotMatch(liveSource, /geolocation/i, 'never reads player location');

  const mkPayload = overrides => ({
    current: {
      time: '2026-12-15T16:30',
      temperature_2m: -3.4,
      precipitation: 0,
      rain: 0,
      snowfall: 0,
      weather_code: 0,
      cloud_cover: 15,
      wind_speed_10m: 12,
      wind_direction_10m: 270,
      ...overrides,
    },
  });

  const clearR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 18 }), 1000);
  assert.equal(clearR.mood, 'clear'); assert.equal(clearR.storm, false); assert.equal(clearR.precipAmount, 0);

  const overcastR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 3, cloud_cover: 100, temperature_2m: 4 }), 1000);
  assert.equal(overcastR.mood, 'overcast'); assert.equal(overcastR.storm, false);

  const fogR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 45, temperature_2m: 6 }), 1000);
  assert.equal(fogR.mood, 'fog');

  const drizzleR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 51, rain: 0.2, precipitation: 0.2, temperature_2m: 8 }), 1000);
  assert.equal(drizzleR.mood, 'rain'); assert.equal(drizzleR.rain, 'drizzle'); assert.equal(drizzleR.freezingRain, false);

  const downpourR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 65, rain: 6.5, precipitation: 6.5, temperature_2m: 11, wind_speed_10m: 60 }), 1000);
  assert.equal(downpourR.mood, 'rain'); assert.equal(downpourR.rain, 'downpour'); assert.equal(downpourR.storm, true);

  const freezingR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 66, rain: 1.5, precipitation: 1.5, temperature_2m: -1.0 }), 1000);
  assert.equal(freezingR.mood, 'rain'); assert.equal(freezingR.freezingRain, true); assert.equal(freezingR.storm, true);

  const coldRainR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 61, rain: 1.0, temperature_2m: 0.2 }), 1000);
  assert.equal(coldRainR.freezingRain, true, 'rain at <= 0.5 C counts as freezing rain');

  const flurriesR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 71, snowfall: 0.1, temperature_2m: -5 }), 1000);
  assert.equal(flurriesR.mood, 'snow'); assert.equal(flurriesR.snowfallIntensity, 'flurries'); assert.ok(flurriesR.precipAmount > 0 && flurriesR.precipAmount < 0.7);

  const heavySnowR = liveMod.mapOpenMeteo(mkPayload({ weather_code: 75, snowfall: 2.4, temperature_2m: -6, wind_speed_10m: 48, wind_direction_10m: 315 }), 1000);
  assert.equal(heavySnowR.mood, 'snow'); assert.equal(heavySnowR.snowfallIntensity, 'heavy'); assert.equal(heavySnowR.precipAmount, 1); assert.equal(heavySnowR.storm, true);

  // Wind direction: from North (0 deg) blows South (+z); from West (270 deg) blows East (+x).
  const northWind = liveMod.windVector(36, 0);
  assert.ok(Math.abs(northWind.x) < 1e-6 && northWind.z > 9.9, 'north wind blows south (+z)');
  const westWind = liveMod.windVector(36, 270);
  assert.ok(westWind.x > 9.9 && Math.abs(westWind.z) < 1e-6, 'west wind blows east (+x)');

  // Malformed payloads rejected cleanly.
  for (const bad of [null, {}, { current: {} }, mkPayload({ temperature_2m: NaN }), mkPayload({ temperature_2m: 95 }), mkPayload({ wind_speed_10m: -5 })]) {
    assert.equal(liveMod.mapOpenMeteo(bad, 1000), null, 'malformed payload returns null');
  }
  // Snow depth parsing: metres -> cm; missing, negative or foolish values become null without dropping the reading.
  assert.equal(liveMod.mapOpenMeteo(mkPayload({}), 1000).snowDepthCm, null, 'missing snow_depth becomes null');
  assert.equal(liveMod.mapOpenMeteo(mkPayload({ snow_depth: 0 }), 1000).snowDepthCm, 0);
  assert.equal(liveMod.mapOpenMeteo(mkPayload({ snow_depth: 0.03 }), 1000).snowDepthCm, 3);
  assert.equal(liveMod.mapOpenMeteo(mkPayload({ snow_depth: 0.04 }), 1000).snowDepthCm, 4);
  assert.equal(liveMod.mapOpenMeteo(mkPayload({ snow_depth: 0.10 }), 1000).snowDepthCm, 10);
  assert.equal(liveMod.mapOpenMeteo(mkPayload({ snow_depth: 0.40 }), 1000).snowDepthCm, 40);
  for (const badDepth of [null, undefined, -0.01, -3, Number.NaN, Number.POSITIVE_INFINITY, 5.5, 99, '0.1']) {
    const r = liveMod.mapOpenMeteo(mkPayload({ snow_depth: badDepth }), 1000);
    assert.ok(r !== null, `bad snow_depth (${String(badDepth)}) still produces valid weather reading`);
    assert.equal(r.snowDepthCm, null, `bad snow_depth (${String(badDepth)}) maps to null`);
  }
  // Hourly history detects recent thaw and recent snowfall when present; ignores missing/corrupt hourly cleanly.
  const thawPayload = {
    ...mkPayload({ time: '2026-12-12T18:45', temperature_2m: -2.0, snow_depth: 0.04, weather_code: 0 }),
    hourly: {
      time: ['2026-12-12T12:00', '2026-12-12T15:00', '2026-12-12T18:00'],
      snow_depth: [0.09, 0.06, 0.04],
      temperature_2m: [2.2, 0.8, -2.0],
      snowfall: [0, 0, 0],
    },
  };
  const thawReading = liveMod.mapOpenMeteo(thawPayload, 1000);
  assert.equal(thawReading.snowDepthCm, 4);
  assert.equal(thawReading.recentThaw, true, 'daytime thaw > 0.5 C with snow sets recentThaw');
  const recentSnowPayload = {
    ...mkPayload({ time: '2026-12-12T18:45', temperature_2m: -3.0, snow_depth: 0.12, weather_code: 3 }),
    hourly: {
      time: ['2026-12-12T15:00', '2026-12-12T16:00', '2026-12-12T17:00', '2026-12-12T18:00'],
      snow_depth: [0.05, 0.08, 0.11, 0.12],
      temperature_2m: [-3.5, -3.2, -3.0, -3.0],
      snowfall: [0.8, 1.0, 0.4, 0],
    },
  };
  const recentSnowReading = liveMod.mapOpenMeteo(recentSnowPayload, 1000);
  assert.equal(recentSnowReading.recentSnowfallCm, 2.2);
  assert.equal(recentSnowReading.recentThaw, undefined);
  // Multi-model Open-Meteo response: HRDPS snow depth (current hour and hourly history) beats best_match 0 cm;
  // explicit HRDPS 0 cm stays 0 cm; missing/bad HRDPS falls back cleanly to best_match.
  const hrdpsPayload = {
    ...mkPayload({ time: '2026-12-14T07:25', temperature_2m: -1.5, snow_depth: 0, weather_code: 3, cloud_cover: 90 }),
    hourly: {
      time: ['2026-12-14T05:00', '2026-12-14T06:00', '2026-12-14T07:00', '2026-12-14T08:00'],
      snow_depth_best_match: [0, 0, 0, 0],
      snow_depth_gem_hrdps_continental: [0.05, 0.04, 0.04, 0.03],
      temperature_2m_best_match: [-2.0, -1.8, -1.5, -1.0],
      temperature_2m_gem_hrdps_continental: [-2.5, -2.1, -1.7, -1.2],
      snowfall_best_match: [0, 0.2, 0.3, 0],
      snowfall_gem_hrdps_continental: [0, 0, 0, 0],
    },
  };
  const hrdpsReading = liveMod.mapOpenMeteo(hrdpsPayload, 1000);
  assert.equal(hrdpsReading.snowDepthCm, 4, 'HRDPS snow_depth (4 cm) overrides best_match 0 cm');
  assert.equal(hrdpsReading.snowDepthModel, 'gem_hrdps_continental');
  assert.equal(hrdpsReading.recentSnowfallCm, 0.5, 'best_match hourly snowfall is read from suffixed key');
  assert.equal(liveMod.hasSnowOnGround(hrdpsReading), true);

  // Explicit HRDPS 0 cm must NOT be overwritten by a non-zero best_match value.
  const hrdpsZeroPayload = {
    ...mkPayload({ time: '2026-12-15T02:00', temperature_2m: 9.0, snow_depth: 0.05, weather_code: 3 }),
    hourly: {
      time: ['2026-12-15T01:00', '2026-12-15T02:00'],
      snow_depth_best_match: [0.05, 0.05],
      snow_depth_gem_hrdps_continental: [0, 0],
      temperature_2m_best_match: [8.5, 9.0],
      snowfall_best_match: [0, 0],
    },
  };
  const hrdpsZeroReading = liveMod.mapOpenMeteo(hrdpsZeroPayload, 1000);
  assert.equal(hrdpsZeroReading.snowDepthCm, 0, 'explicit HRDPS 0 cm is kept over best_match');
  assert.equal(hrdpsZeroReading.snowDepthModel, 'gem_hrdps_continental');
  assert.equal(liveMod.hasSnowOnGround(hrdpsZeroReading), false);

  // Missing, null or out-of-range HRDPS snow_depth falls back to best_match.
  for (const missingHrdps of [null, undefined, -0.02, 99, 'bad']) {
    const fbPayload = {
      ...mkPayload({ time: '2026-12-14T07:25', temperature_2m: -1.5, snow_depth: 0.03, weather_code: 3 }),
      hourly: {
        time: ['2026-12-14T06:00', '2026-12-14T07:00'],
        snow_depth_best_match: [0.03, 0.03],
        snow_depth_gem_hrdps_continental: [missingHrdps, missingHrdps],
        temperature_2m_best_match: [-2.0, -1.5],
        snowfall_best_match: [0, 0],
      },
    };
    const fbReading = liveMod.mapOpenMeteo(fbPayload, 1000);
    assert.equal(fbReading.snowDepthCm, 3, `missing/bad HRDPS (${String(missingHrdps)}) falls back to best_match 3 cm`);
    assert.equal(fbReading.snowDepthModel, 'best_match');
  }

  // HRDPS hourly history supplies snow moisture for recentThaw even when best_match hourly snow_depth is 0.
  const hrdpsThawPayload = {
    ...mkPayload({ time: '2026-12-14T18:15', temperature_2m: -1.5, snow_depth: 0, weather_code: 0 }),
    hourly: {
      time: ['2026-12-14T12:00', '2026-12-14T15:00', '2026-12-14T18:00'],
      snow_depth_best_match: [0, 0, 0],
      snow_depth_gem_hrdps_continental: [0.06, 0.04, 0.03],
      temperature_2m_best_match: [2.0, 0.8, -1.5],
      snowfall_best_match: [0, 0, 0],
    },
  };
  const hrdpsThawReading = liveMod.mapOpenMeteo(hrdpsThawPayload, 1000);
  assert.equal(hrdpsThawReading.snowDepthCm, 3);
  assert.equal(hrdpsThawReading.snowDepthModel, 'gem_hrdps_continental');
  assert.equal(hrdpsThawReading.recentThaw, true, 'HRDPS hourly snow depth triggers recentThaw even when best_match is 0');

  // hasSnowOnGround boundary checks.
  assert.equal(liveMod.hasSnowOnGround(null), false);
  assert.equal(liveMod.hasSnowOnGround({ snowDepthCm: null }), false);
  assert.equal(liveMod.hasSnowOnGround({ snowDepthCm: 0 }), false);
  assert.equal(liveMod.hasSnowOnGround({ snowDepthCm: 0.9 }), false);
  assert.equal(liveMod.hasSnowOnGround({ snowDepthCm: 1 }), true);
  assert.equal(liveMod.hasSnowOnGround({ snowDepthCm: 4 }), true);

  // Old v1 and v2 cache keys are ignored, and cached entries missing/invalid snowDepthModel or snowDepthCm are rejected.
  const v1OnlyStore = memoryStore({ 'mmm.liveWeather.v1': JSON.stringify({ ...clearR, fetchedAt: 1000 }) });
  assert.equal(liveMod.readCachedLiveWeather(1500, v1OnlyStore), null, 'legacy v1 cache entry is ignored');
  const v2OnlyStore = memoryStore({
    'mmm.liveWeather.v2': JSON.stringify({ ...clearR, fetchedAt: 1000 }),
    'mmm.liveWeather.v2.porthood': JSON.stringify({ ...clearR, fetchedAt: 1000 }),
  });
  assert.equal(liveMod.readCachedLiveWeather(1500, v2OnlyStore, liveMod.LIVE_WEATHER_TTL_MS, 'mabou'), null, 'legacy v2 Mabou cache entry is ignored');
  assert.equal(liveMod.readCachedLiveWeather(1500, v2OnlyStore, liveMod.LIVE_WEATHER_TTL_MS, 'porthood'), null, 'legacy v2 Port Hood cache entry is ignored');
  for (const badModel of [undefined, null, '', 'ecmwf_ifs025', 42]) {
    const badModelStore = memoryStore({
      [liveMod.LIVE_WEATHER_CACHE_KEY]: JSON.stringify({ ...clearR, fetchedAt: 1000, snowDepthModel: badModel }),
    });
    assert.equal(liveMod.readCachedLiveWeather(1500, badModelStore), null, `invalid cached snowDepthModel (${String(badModel)}) rejected`);
  }
  for (const badCachedDepth of [undefined, -1, 999, '4']) {
    const badDepthStore = memoryStore({
      [liveMod.LIVE_WEATHER_CACHE_KEY]: JSON.stringify({ ...clearR, fetchedAt: 1000, snowDepthCm: badCachedDepth }),
    });
    assert.equal(liveMod.readCachedLiveWeather(1500, badDepthStore), null, `invalid cached snowDepthCm (${String(badCachedDepth)}) rejected`);
  }
  // Corrupt cached reading with out-of-range windDirDeg (1e308) rejected cleanly and never yields NaN wind.
  const corruptCache = memoryStore({
    [liveMod.LIVE_WEATHER_CACHE_KEY]: JSON.stringify({ ...clearR, fetchedAt: 1000, windDirDeg: 1e308 }),
  });
  assert.equal(liveMod.readCachedLiveWeather(1500, corruptCache), null, 'out-of-range cached windDirDeg rejected');
  const extremeWind = liveMod.windVector(20, 1e308);
  assert.ok(Number.isFinite(extremeWind.x) && Number.isFinite(extremeWind.z), 'windVector never returns NaN');

  // Caching (15 min TTL), per-area URL and cache isolation, fast timeout, offline/error fallback, blocked storage.
  const store = memoryStore();
  let calls = 0;
  const fetchedUrls = [];
  const fakeFetch = async url => {
    calls++;
    fetchedUrls.push(String(url));
    const isPortHood = String(url).includes('latitude=46.01&longitude=-61.52');
    const isPointTupper = String(url).includes('latitude=45.62&longitude=-61.36');
    return {
      ok: true,
      json: async () => isPortHood
        ? mkPayload({ weather_code: 63, rain: 2.2, precipitation: 2.2, temperature_2m: 6 })
        : isPointTupper
          ? mkPayload({ weather_code: 0, temperature_2m: 11 })
          : mkPayload({ weather_code: 73, snowfall: 0.8, temperature_2m: -4 }),
    };
  };
  const t0 = 1_700_000_000_000;
  const first = await liveMod.fetchLiveWeather({ nowMs: t0, fetchImpl: fakeFetch, storage: store });
  assert.equal(first.mood, 'snow'); assert.equal(calls, 1);
  assert.equal(fetchedUrls[0], liveMod.OPEN_METEO_URL);
  const cached = await liveMod.fetchLiveWeather({ nowMs: t0 + 10 * 60_000, fetchImpl: fakeFetch, storage: store });
  assert.equal(cached.mood, 'snow'); assert.equal(calls, 1, '10 min old cache skips network fetch');
  // Another area does NOT reuse Mabou's cache; it fetches its own lat/lon and caches under its own key.
  assert.equal(liveMod.readCachedLiveWeather(t0 + 10 * 60_000, store, liveMod.LIVE_WEATHER_TTL_MS, 'porthood'), null, 'Port Hood cache isolated from Mabou');
  const portHood = await liveMod.fetchLiveWeather({ areaId: 'porthood', nowMs: t0 + 10 * 60_000, fetchImpl: fakeFetch, storage: store });
  assert.equal(portHood.mood, 'rain', 'Port Hood fetches its own rain reading');
  assert.equal(calls, 2);
  assert.match(fetchedUrls[1], /latitude=46\.01&longitude=-61\.52/);
  // Re-reading Port Hood within TTL hits Port Hood cache without disturbing Mabou's snow cache.
  const portHoodCached = await liveMod.fetchLiveWeather({ areaId: 'porthood', nowMs: t0 + 12 * 60_000, fetchImpl: fakeFetch, storage: store });
  assert.equal(portHoodCached.mood, 'rain'); assert.equal(calls, 2, 'Port Hood cache reused within 15 min');
  assert.equal(liveMod.readCachedLiveWeather(t0 + 12 * 60_000, store, liveMod.LIVE_WEATHER_TTL_MS, 'mabou')?.mood, 'snow', 'Mabou cache intact');
  // Explicit lat/lon override with an explicit areaId caches under that area's key;
  // coordinate-only requests without an explicit valid areaId bypass the cache so Mabou's legacy key is never contaminated.
  const ptFetch = await liveMod.fetchLiveWeather({ areaId: 'pointtupper', nowMs: t0 + 12 * 60_000, fetchImpl: fakeFetch, storage: store });
  assert.equal(ptFetch.mood, 'clear'); assert.equal(calls, 3);
  assert.match(fetchedUrls[2], /latitude=45\.62&longitude=-61\.36/);
  const explicitUrls = [];
  await liveMod.fetchLiveWeather({
    areaId: 'customarea',
    lat: 45.77,
    lon: -61.22,
    nowMs: t0,
    fetchImpl: async url => { explicitUrls.push(String(url)); return { ok: true, json: async () => mkPayload({ weather_code: 0, temperature_2m: 9 }) }; },
    storage: store,
  });
  assert.match(explicitUrls[0], /latitude=45\.77&longitude=-61\.22/);
  assert.equal(liveMod.readCachedLiveWeather(t0 + 60_000, store, liveMod.LIVE_WEATHER_TTL_MS, 'customarea')?.temperatureC, 9);
  const coordStore = memoryStore();
  let coordCalls = 0;
  const coordReading = await liveMod.fetchLiveWeather({
    lat: 46.01,
    lon: -61.52,
    nowMs: t0,
    fetchImpl: async url => {
      coordCalls++;
      assert.match(String(url), /latitude=46\.01&longitude=-61\.52/);
      return { ok: true, json: async () => mkPayload({ weather_code: 63, rain: 2.0, temperature_2m: 7 }) };
    },
    storage: coordStore,
  });
  assert.equal(coordReading?.mood, 'rain');
  assert.equal(coordCalls, 1);
  assert.equal(liveMod.readCachedLiveWeather(t0 + 1000, coordStore, liveMod.LIVE_WEATHER_TTL_MS, 'mabou'), null, 'coordinate-only request must not contaminate Mabou cache');
  // Out-of-order completion: a superseded request (aborted via signal OR completing with an older fetchedAt) must never overwrite a fresher cache entry.
  const raceStore = memoryStore();
  let resolveSlow;
  const slowController = new AbortController();
  const slowReq = liveMod.fetchLiveWeather({
    areaId: 'mabou',
    nowMs: t0,
    signal: slowController.signal,
    fetchImpl: () => new Promise(resolve => {
      resolveSlow = () => resolve({ ok: true, json: async () => mkPayload({ weather_code: 75, snowfall: 2.0, temperature_2m: -4 }) });
    }),
    storage: raceStore,
  });
  slowController.abort();
  const fastReq = await liveMod.fetchLiveWeather({
    areaId: 'mabou',
    nowMs: t0 + 1000,
    fetchImpl: async () => ({ ok: true, json: async () => mkPayload({ weather_code: 0, temperature_2m: 15 }) }),
    storage: raceStore,
  });
  assert.equal(fastReq?.temperatureC, 15);
  resolveSlow();
  assert.equal(await slowReq, null, 'aborted superseded request returns null');
  assert.equal(liveMod.readCachedLiveWeather(t0 + 2000, raceStore, liveMod.LIVE_WEATHER_TTL_MS, 'mabou')?.temperatureC, 15, 'aborted superseded request must not overwrite newer cache');
  // Even without an AbortSignal, an out-of-order older response must not overwrite a fresher cached reading.
  const oooStore = memoryStore();
  let resolveOlder;
  const olderReq = liveMod.fetchLiveWeather({
    areaId: 'mabou',
    nowMs: t0,
    forceRefresh: true,
    fetchImpl: () => new Promise(resolve => {
      resolveOlder = () => resolve({ ok: true, json: async () => mkPayload({ weather_code: 75, snowfall: 2.0, temperature_2m: -4 }) });
    }),
    storage: oooStore,
  });
  await liveMod.fetchLiveWeather({
    areaId: 'mabou',
    nowMs: t0 + 5000,
    forceRefresh: true,
    fetchImpl: async () => ({ ok: true, json: async () => mkPayload({ weather_code: 0, temperature_2m: 14 }) }),
    storage: oooStore,
  });
  resolveOlder();
  await olderReq;
  assert.equal(liveMod.readCachedLiveWeather(t0 + 6000, oooStore, liveMod.LIVE_WEATHER_TTL_MS, 'mabou')?.temperatureC, 14, 'older out-of-order response must not overwrite fresher cache');
  // Network fallback: if the multi-model request returns HTTP 400 (model retired/failed), fetchLiveWeather falls back to plain best_match URL.
  const fbUrls = [];
  const fbStore = memoryStore();
  const fbRes = await liveMod.fetchLiveWeather({
    areaId: 'mabou',
    nowMs: t0,
    storage: fbStore,
    fetchImpl: async url => {
      const s = String(url);
      fbUrls.push(s);
      if (s.includes('models=best_match,gem_hrdps_continental')) {
        return { ok: false, status: 400, json: async () => ({ error: true }) };
      }
      return { ok: true, json: async () => mkPayload({ weather_code: 3, temperature_2m: -1, snow_depth: 0.03 }) };
    },
  });
  assert.equal(fbUrls.length, 2, 'failed multi-model request falls back once to plain best_match URL');
  assert.match(fbUrls[0], /models=best_match,gem_hrdps_continental/);
  assert.doesNotMatch(fbUrls[1], /models=/);
  assert.equal(fbRes?.snowDepthCm, 3);
  assert.equal(fbRes?.snowDepthModel, 'best_match');
  assert.equal(liveMod.readCachedLiveWeather(t0 + 60_000, fbStore, liveMod.LIVE_WEATHER_TTL_MS, 'mabou')?.snowDepthModel, 'best_match');

  // Offline network error makes only one request (does not retry fallback URL while offline).
  let offlineCalls = 0;
  assert.equal(
    await liveMod.fetchLiveWeather({
      areaId: 'westbay',
      nowMs: t0 + 12 * 60_000,
      fetchImpl: async () => { offlineCalls++; throw Error('offline'); },
      storage: store,
    }),
    null,
    'offline uncached area returns null rather than another area cache',
  );
  assert.equal(offlineCalls, 1, 'offline network error stops after one attempt');
  const expired = await liveMod.fetchLiveWeather({ nowMs: t0 + 16 * 60_000, fetchImpl: fakeFetch, storage: store });
  assert.equal(expired.mood, 'snow'); assert.equal(calls, 4, '16 min old Mabou cache refetches');
  assert.equal(liveMod.readCachedLiveWeather(t0 + 16 * 60_000, store, liveMod.LIVE_WEATHER_TTL_MS, 'porthood')?.mood, 'rain', 'Port Hood 6-min cache stays valid when Mabou expires');

  // Timeout aborts fetch cleanly and returns null.
  let aborted = false;
  const slowFetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
  });
  let watchdog;
  const timedOut = await Promise.race([
    liveMod.fetchLiveWeather({ areaId: 'judique', nowMs: t0 + 40 * 60_000, timeoutMs: 25, fetchImpl: slowFetch, storage: memoryStore() }),
    new Promise((_, reject) => { watchdog = setTimeout(() => reject(new Error('timeout did not abort')), 150); }),
  ]).finally(() => clearTimeout(watchdog));
  assert.equal(timedOut, null, 'timeout returns null fallback');
  assert.equal(aborted, true, 'timeout aborts fetch signal');

  // Offline error and blocked storage never throw.
  const blockedStore = () => ({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
  assert.equal(await liveMod.fetchLiveWeather({ areaId: 'cansocauseway', fetchImpl: async () => { throw Error('offline'); }, storage: blockedStore }), null);
  assert.equal(await liveMod.fetchLiveWeather({ areaId: 'cansocauseway', fetchImpl: async () => ({ ok: false, status: 503 }), storage: blockedStore }), null);

  // Settings live summary names each area and never contains Just Drive forbidden mail words.
  for (const area of bakedAreas) {
    assert.equal(liveMod.formatLiveWeatherSummary(null, '16:35', true, area.name), `${area.name} now · 16:35 Atlantic · Checking weather…`);
    assert.equal(liveMod.formatLiveWeatherSummary(null, '16:35', false, area.name), `${area.name} now · 16:35 Atlantic · Clear (offline fallback)`);
    for (const r of [null, clearR, overcastR, fogR, drizzleR, downpourR, freezingR, flurriesR, heavySnowR]) {
      const text = liveMod.formatLiveWeatherSummary(r, '16:35', false, area.name);
      assert.ok(text.startsWith(`${area.name} now · 16:35 Atlantic · `), `summary names ${area.name}: ${text}`);
      assert.doesNotMatch(text, forbiddenJustDrive, `summary clean for Just Drive: ${text}`);
    }
  }
  // Settings summary states snow depth in plain words when known and omits it when null or warm-bare.
  const mabou4cm = liveMod.mapOpenMeteo(mkPayload({ weather_code: 3, cloud_cover: 90, temperature_2m: 1.0, snow_depth: 0.04 }), t0);
  const mabou4cmText = liveMod.formatLiveWeatherSummary(mabou4cm, '18:45', false, 'Mabou');
  assert.match(mabou4cmText, /about 4 cm of snow on the ground/, `4 cm depth summary: ${mabou4cmText}`);
  assert.doesNotMatch(mabou4cmText, forbiddenJustDrive);
  const coldBareText = liveMod.formatLiveWeatherSummary(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -2, snow_depth: 0 }), t0), '12:00', false, 'Mabou',
  );
  assert.match(coldBareText, /no snow on the ground/, `cold 0 cm summary: ${coldBareText}`);
  assert.doesNotMatch(coldBareText, forbiddenJustDrive);
  const warmBareText = liveMod.formatLiveWeatherSummary(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 18, snow_depth: 0 }), t0), '14:00', false, 'Mabou',
  );
  assert.doesNotMatch(warmBareText, /snow on the ground/, `warm 0 cm summary omits snow note: ${warmBareText}`);
  const nullDepthText = liveMod.formatLiveWeatherSummary(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 3, temperature_2m: 1.0 }), t0), '18:45', false, 'Mabou',
  );
  assert.doesNotMatch(nullDepthText, /snow on the ground/, `null depth summary omits snow note: ${nullDepthText}`);

  // 3. Road conditions, grip monotonicity, phone touch margin, bridge & shaded hill black ice.
  const order = ['dry', 'wet', 'slush', 'snow', 'black-ice'];
  for (let i = 0; i < order.length; i++) {
    const d = roadMod.roadSurfaceGrip(order[i], true, false);
    const t = roadMod.roadSurfaceGrip(order[i], true, true);
    assert.equal(roadMod.roadSurfaceGrip(order[i], false, false), 1, 'off-road grip stays 1');
    if (i > 0) {
      assert.ok(d < roadMod.roadSurfaceGrip(order[i - 1], true, false), `${order[i]} desktop grip < ${order[i - 1]}`);
      assert.ok(t > d && t < 1, `${order[i]} touch grip (${t}) keeps margin above desktop (${d})`);
      assert.ok(t >= 0.65, `${order[i]} stays driveable on touch`);
    }
  }

  // Bridge and shaded hill black ice detection.
  const wetCold = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 61, rain: 1.0, temperature_2m: 1.0 }), t0),
    false,
  ), null, t0);
  assert.equal(wetCold.baseCondition, 'wet');
  assert.equal(wetCold.blackIceRisk, true);
  const flatSunny = { onRoad: true, onBridge: false, slopeF: 0, slopeR: 0, fx: 0, fz: -1, rx: 1, rz: 0, sunDir: { x: 0, y: 0.6, z: 0.8 } };
  assert.deepEqual(roadMod.localRoadCondition(wetCold, flatSunny), { condition: 'wet', reason: 'base' });
  assert.deepEqual(roadMod.localRoadCondition(wetCold, { ...flatSunny, onBridge: true }), { condition: 'black-ice', reason: 'bridge' });
  // Hill sloping down toward the north (facing away from southern sunDir z = +0.8, y = 0.25): shaded hill!
  const shadedHill = { onRoad: true, onBridge: false, slopeF: -0.18, slopeR: 0, fx: 0, fz: -1, rx: 1, rz: 0, sunDir: { x: 0, y: 0.22, z: 0.975 } };
  assert.deepEqual(roadMod.localRoadCondition(wetCold, shadedHill), { condition: 'black-ice', reason: 'shaded-hill' });
  // Warm rain: no black ice on bridge or hill.
  const warmRain = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 63, rain: 2.0, temperature_2m: 14 }), t0),
    false,
  ), null, t0);
  assert.equal(warmRain.blackIceRisk, false);
  assert.equal(roadMod.localRoadCondition(warmRain, { ...flatSunny, onBridge: true }).condition, 'wet');

  // 3b. Snow depth steps (0, 3, 10, 40 cm), warm and cold, null fallback, December 0 cm, April 10 cm,
  // every road kind (highway 1, paved 2, gravel 3, track 4, trail 5, deckRoadKind), thaw->frost black ice,
  // look/grip agreement, and future highway road-report hook (grok-bots#1702).
  assert.equal(roadMod.snowCoverFromDepth(0), 0);
  assert.equal(roadMod.snowCoverFromDepth(0.9), 0, 'under 1 cm has zero cover');
  assert.equal(roadMod.snowCoverFromDepth(3), roadMod.SNOW_DEPTH.patchCover, '3 cm gives patchy cover');
  assert.equal(roadMod.snowCoverFromDepth(5), roadMod.SNOW_DEPTH.fullCover, '5 cm reaches full cover');
  const cover10 = roadMod.snowCoverFromDepth(10);
  assert.ok(cover10 > roadMod.SNOW_DEPTH.fullCover && cover10 < 1, `10 cm (${cover10}) lies between full and deep`);
  assert.equal(roadMod.snowCoverFromDepth(20), 1, '20 cm reaches deep cover');
  assert.equal(roadMod.snowCoverFromDepth(40), 1, '40 cm stays at deep cover');
  let prevCover = 0;
  for (let cm = 0; cm <= 45; cm += 0.5) {
    const c = roadMod.snowCoverFromDepth(cm);
    assert.ok(c >= prevCover - 1e-12 && c >= 0 && c <= 1, `snowCoverFromDepth monotonic at ${cm} cm`);
    prevCover = c;
  }

  // Known snow depth MUST beat calendar month in every month (December 0 cm is bare brown; April 10 cm is white).
  for (const tempC of [-4, 1, 8]) {
    const decBareInput = roadMod.weatherInputFromLive(
      liveMod.mapOpenMeteo(mkPayload({ weather_code: 3, cloud_cover: 80, temperature_2m: tempC, snow_depth: 0 }), t0),
      true, // December calendar flag
    );
    assert.equal(decBareInput.winterGround, false, `December 0 cm at ${tempC} C ignores calendar winterGround`);
    for (const input of [decBareInput, { ...decBareInput, winterGround: true }]) {
      const decBare = roadMod.resolveRoadCondition(input, null, t0);
      assert.equal(decBare.winterCover, 0, `December 0 cm at ${tempC} C has brown ground (winterCover=0)`);
      assert.equal(decBare.highwayRoadSnow, 0);
      assert.equal(decBare.pavedRoadSnow, 0);
      assert.equal(decBare.gravelRoadSnow, 0);
      assert.equal(decBare.blackIceRisk, false, `dry bare 0 cm without recentThaw at ${tempC} C has no black ice`);
      for (const rk of [1, 2, 3, 4, 5]) {
        assert.equal(roadMod.localRoadCondition(decBare, { ...flatSunny, roadKind: rk }).condition, 'dry', `0 cm roadKind ${rk} is dry`);
      }
    }
  }

  // April (winterGround=false) with 10 cm snow depth shows full cover both cold and warm.
  const aprCold = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -2, snow_depth: 0.10 }), t0),
    false, // April calendar flag
  ), null, t0);
  assert.equal(aprCold.winterCover, cover10, 'April 10 cm gets full snow cover');
  assert.equal(aprCold.roadConditions.highway, 'dry', 'cold 10 cm ploughed highway is dry');
  assert.equal(aprCold.roadConditions.paved, 'dry', 'cold 10 cm ploughed paved road is dry');
  assert.equal(aprCold.roadConditions.gravel, 'snow', 'cold 10 cm gravel road keeps packed snow');
  assert.equal(aprCold.roadConditions.track, 'snow', 'cold 10 cm track keeps packed snow');
  assert.equal(aprCold.highwayRoadSnow, 0, 'dry highway visual matches grip');
  assert.equal(aprCold.pavedRoadSnow, 0, 'dry paved visual matches grip');
  assert.ok(aprCold.gravelRoadSnow > 0.85, 'packed-snow gravel visual matches grip');
  assert.equal(aprCold.blackIceRisk, true, 'snowbanks at -2 C keep bridge/shaded-hill black ice risk');
  assert.equal(roadMod.localRoadCondition(aprCold, { ...flatSunny, roadKind: 1, onBridge: true }).condition, 'black-ice');
  assert.equal(roadMod.localRoadCondition(aprCold, { ...shadedHill, roadKind: 1 }).condition, 'black-ice');

  const aprWarm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 7, snow_depth: 0.10 }), t0),
    false,
  ), null, t0);
  assert.equal(aprWarm.winterCover, cover10, 'warm April 10 cm still renders existing 10 cm snowpack');
  assert.equal(aprWarm.roadConditions.highway, 'wet', 'warm 10 cm snowmelt wets ploughed highway');
  assert.equal(aprWarm.roadConditions.paved, 'wet', 'warm 10 cm snowmelt wets paved road');
  assert.equal(aprWarm.roadConditions.gravel, 'slush', 'warm 10 cm turns gravel snowpack to slush');
  assert.equal(aprWarm.roadConditions.track, 'slush', 'warm 10 cm turns track snowpack to slush');
  assert.equal(aprWarm.blackIceRisk, false, 'warm 7 C has no black ice');

  // Sweep 0, 3, 10, 40 cm cold and warm across all road kinds; verify look and grip agree.
  for (const depthCm of [0, 3, 10, 40]) {
    const coldF = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
      liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -4, snow_depth: depthCm / 100 }), t0),
      true,
    ), null, t0);
    const warmF = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
      liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 6, snow_depth: depthCm / 100 }), t0),
      false,
    ), null, t0);
    assert.equal(coldF.winterCover, roadMod.snowCoverFromDepth(depthCm));
    assert.equal(warmF.winterCover, roadMod.snowCoverFromDepth(depthCm));
    assert.equal(coldF.roadConditions.highway, 'dry');
    assert.equal(coldF.roadConditions.paved, 'dry');
    assert.equal(coldF.highwayRoadSnow, 0);
    assert.equal(coldF.roadConditions.gravel, depthCm >= 1 ? 'snow' : 'dry');
    assert.equal(coldF.roadConditions.track, depthCm >= 1 ? 'snow' : 'dry');
    assert.equal(coldF.gravelRoadSnow > 0, depthCm >= 1, `cold ${depthCm} cm gravel visual matches packed snow`);
    assert.equal(warmF.roadConditions.highway, depthCm >= 1 ? 'wet' : 'dry');
    assert.equal(warmF.roadConditions.gravel, depthCm >= 1 ? 'slush' : 'dry');
    assert.equal(warmF.gravelRoadSnow > 0, depthCm >= 1, `warm ${depthCm} cm gravel visual matches slush`);
  }

  // 12 Dec 18:45 AST real case: 4 cm snow, 1 C, overcast -> highway Bare Wet, gravel slush, icy bridges.
  const dec12 = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(mabou4cm, true), null, t0);
  assert.ok(dec12.winterCover > roadMod.SNOW_DEPTH.patchCover && dec12.winterCover < roadMod.SNOW_DEPTH.fullCover);
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 1 }).condition, 'wet', '12 Dec highway is Bare Wet');
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 2 }).condition, 'wet', '12 Dec paved road is wet');
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 3 }).condition, 'slush', '12 Dec gravel road is slush');
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 4 }).condition, 'slush', '12 Dec track is slush');
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 5 }).condition, 'slush', '12 Dec rail trail is slush');
  assert.equal(dec12.highwayRoadSnow, 0, 'Bare Wet highway has no snow blanket');
  assert.ok(dec12.rainWet > 0, 'Bare Wet highway shows wet sheen');
  assert.equal(roadMod.localRoadCondition(dec12, { ...flatSunny, roadKind: 1, onBridge: true }).condition, 'black-ice');

  // Threshold agreement: at 1.0 cm (cover 0) gravel/track stay dry with 0 visual snow; at 1.5 cm both ground and gravel/track have snow.
  const at1cm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -3, snow_depth: 0.01 }), t0), true,
  ), null, t0);
  assert.equal(at1cm.winterCover, 0);
  assert.equal(at1cm.roadConditions.gravel, 'dry', '1.0 cm bare ground keeps gravel dry so look and grip agree');
  assert.equal(at1cm.roadConditions.track, 'dry', '1.0 cm bare ground keeps track dry so look and grip agree');
  assert.equal(at1cm.gravelRoadSnow, 0);
  const at15mm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -3, snow_depth: 0.015 }), t0), true,
  ), null, t0);
  assert.ok(at15mm.winterCover > 0);
  assert.equal(at15mm.roadConditions.gravel, 'snow');
  assert.equal(at15mm.roadConditions.track, 'snow');
  assert.ok(at15mm.gravelRoadSnow > 0);
  // Heavy snowfall at 0 cm depth gives snow grip AND visual road snow on highways, paved, gravel and tracks.
  const heavy0cm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 75, snowfall: 2.2, temperature_2m: -4, snow_depth: 0 }), t0), true,
  ), null, t0);
  assert.equal(heavy0cm.winterCover, 0);
  assert.equal(heavy0cm.roadConditions.highway, 'snow');
  assert.equal(heavy0cm.roadConditions.track, 'snow');
  assert.ok(heavy0cm.highwayRoadSnow > 0.8 && heavy0cm.gravelRoadSnow >= 0.62, '0 cm heavy snow keeps road/track visual snow matching grip');

  // Shift events must NOT override known bare snow depth, and a highway report during a shift spell must stay highway-only.
  const bareCold0cm = roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -3, snow_depth: 0 }), t0), true,
  );
  const bareColdPlan = roadMod.buildShiftWeatherPlan('2026-12-15', 1, bareCold0cm);
  const snowSpell = bareColdPlan.find(e => e.kind === 'snow-start');
  assert.ok(snowSpell, 'cold clear day schedules a snow-start shift spell');
  const duringSnowSpell = roadMod.evaluateShiftWeather(bareCold0cm, bareColdPlan, snowSpell.atSeconds + 1, null, t0);
  assert.equal(duringSnowSpell.forecast.winterCover, 0, 'shift snow-start spell preserves known 0 cm ground cover');
  const coolRainInput = roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 4, snow_depth: 0 }), t0), false,
  );
  const coolPlan = roadMod.buildShiftWeatherPlan('2026-11-15', 1, coolRainInput);
  const rainSpell = coolPlan.find(e => e.kind === 'rain-start');
  assert.ok(rainSpell, 'cool day schedules a rain-start spell');
  const shiftWithReport = roadMod.evaluateShiftWeather(
    coolRainInput, coolPlan, rainSpell.atSeconds + 1, null, t0,
    { condition: 'snow', observedAt: t0, source: 'test-report' },
  );
  assert.equal(shiftWithReport.forecast.source, 'weather+report');
  assert.equal(shiftWithReport.forecast.roadConditions.highway, 'snow', 'highway report replaces highway during shift spell');
  assert.equal(shiftWithReport.forecast.roadConditions.paved, 'wet', 'highway report does NOT leak onto paved side roads during shift spell');
  assert.equal(shiftWithReport.forecast.roadConditions.gravel, 'wet', 'gravel stays wet during rain spell');
  assert.equal(shiftWithReport.forecast.roadConditions.track, 'wet', 'track stays wet during rain spell');
  // Highway report black-ice/icyPatches hazards stay scoped to highways (never make bare dry side-road bridges icy).
  const dryColdWithReport = roadMod.resolveRoadCondition(
    bareCold0cm, null, t0, { condition: 'snow', icyPatches: true, observedAt: t0, source: 'test-report' },
  );
  assert.equal(dryColdWithReport.blackIceRisk, false, 'report-only snow on bare dry day does not set side-road blackIceRisk');
  assert.equal(dryColdWithReport.highwayBlackIceRisk, true, 'report sets highwayBlackIceRisk');
  assert.equal(roadMod.localRoadCondition(dryColdWithReport, { ...flatSunny, roadKind: 1, onBridge: true }).condition, 'black-ice', 'highway bridge gets black ice from report');
  assert.equal(roadMod.localRoadCondition(dryColdWithReport, { ...flatSunny, roadKind: 2, onBridge: true }).condition, 'dry', 'paved side-road bridge stays dry when only highway report has snow');
  // Fresh bare camera during a shift rain spell keeps paved side roads dry even when a highway report sets highway to snow.
  const shiftCamAndReport = roadMod.evaluateShiftWeather(
    coolRainInput, coolPlan, rainSpell.atSeconds + 1,
    { road: 'bare', confidence: 0.9, observedAt: t0, source: 'mabou-hwy19' }, t0,
    { condition: 'snow', observedAt: t0, source: 'test-report' },
  );
  assert.equal(shiftCamAndReport.forecast.roadConditions.highway, 'snow', 'highway report wins on highway');
  assert.equal(shiftCamAndReport.forecast.roadConditions.paved, 'dry', 'fresh bare camera still beats rain spell on paved roads alongside highway report');

  // Ploughed highway lifecycle: heavy snow -> snow; recent snow after stopping -> slush; later -> dry.
  const heavyFalling = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 75, snowfall: 2.2, temperature_2m: -4, snow_depth: 0.10 }), t0), true,
  ), null, t0);
  assert.equal(heavyFalling.roadConditions.highway, 'snow', 'highway is snow-covered while snow falls hard');
  assert.ok(heavyFalling.highwayRoadSnow >= 0.8, 'snow-covered highway visual agrees with grip');
  const afterStorm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(recentSnowReading, true), null, t0);
  assert.equal(afterStorm.roadConditions.highway, 'slush', 'ploughed highway is slush right after heavy snow stops');
  assert.ok(afterStorm.highwayRoadSnow > 0.3 && afterStorm.highwayRoadSnow < 0.7, 'slushy highway visual agrees with grip');

  // After a thaw and then frost (even if snow finished melting to 0 cm), bridges and shaded hills hold black ice.
  const thawFrost0cm = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo({
      ...mkPayload({ time: '2026-12-12T20:00', weather_code: 0, temperature_2m: -2.0, snow_depth: 0 }),
      hourly: {
        time: ['2026-12-12T13:00', '2026-12-12T20:00'],
        snow_depth: [0.02, 0],
        temperature_2m: [2.0, -2.0],
        snowfall: [0, 0],
      },
    }, t0),
    true,
  ), null, t0);
  assert.equal(thawFrost0cm.winterCover, 0);
  assert.equal(thawFrost0cm.roadConditions.highway, 'dry');
  assert.equal(thawFrost0cm.blackIceRisk, true, 'thaw followed by frost keeps black-ice risk on bridges and shaded hills');
  assert.equal(roadMod.localRoadCondition(thawFrost0cm, { ...flatSunny, roadKind: 1, onBridge: true }).condition, 'black-ice');
  assert.equal(roadMod.localRoadCondition(thawFrost0cm, { ...shadedHill, roadKind: 1 }).condition, 'black-ice');

  // Null snow depth behaves identically to today (legacy calendar winterGround).
  const nullDecCloudy = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 3, temperature_2m: 1.0 }), t0),
    true,
  ), null, t0);
  assert.equal(nullDecCloudy.baseCondition, 'slush', 'null depth keeps legacy 1 C December slush');
  assert.equal(nullDecCloudy.winterCover, 1, 'null depth keeps legacy December full winterCover');
  const nullAprCold = roadMod.resolveRoadCondition(roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -2.0 }), t0),
    false,
  ), null, t0);
  assert.equal(nullAprCold.winterCover, 0, 'null depth keeps legacy non-winter April');

  // Future highway road report hook (grok-bots#1702): replaces ONLY highway (roadKind 1), not paved/gravel/track.
  const withReport = roadMod.resolveRoadCondition(
    roadMod.weatherInputFromLive(liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -3, snow_depth: 0.10 }), t0), true),
    null,
    t0,
    { condition: 'slush', icyPatches: true, observedAt: t0 - 2 * 60 * 60_000, source: 'test-report' },
  );
  assert.equal(withReport.source, 'weather+report');
  assert.equal(withReport.roadConditions.highway, 'slush', 'highway report replaces highway condition');
  assert.equal(withReport.roadConditions.paved, 'dry', 'highway report does not replace local paved side roads');
  assert.equal(withReport.roadConditions.gravel, 'snow', 'highway report does not replace gravel roads');
  assert.equal(withReport.roadConditions.track, 'snow', 'highway report does not replace tracks');
  assert.ok(withReport.highwayRoadSnow > 0.3, 'highway visual updates to match report');
  assert.equal(withReport.pavedRoadSnow, 0, 'local paved visual stays untouched by highway report');
  // Stale (> 12 h) report is ignored; freezing rain and heavy snowfall beat bare reports.
  const staleReport = roadMod.resolveRoadCondition(
    roadMod.weatherInputFromLive(liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: -3, snow_depth: 0.10 }), t0), true),
    null,
    t0,
    { condition: 'snow', observedAt: t0 - 13 * 60 * 60_000 },
  );
  assert.equal(staleReport.source, 'weather', 'report older than 12 h is ignored');
  assert.equal(staleReport.roadConditions.highway, 'dry');
  const freezeBeatsReport = roadMod.resolveRoadCondition(
    roadMod.weatherInputFromLive(freezingR, true), null, t0, { condition: 'dry', observedAt: t0 },
  );
  assert.equal(freezeBeatsReport.roadConditions.highway, 'black-ice', 'freezing rain beats dry highway report');
  const heavyBeatsReport = roadMod.resolveRoadCondition(
    roadMod.weatherInputFromLive(liveMod.mapOpenMeteo(mkPayload({ weather_code: 75, snowfall: 2.2, temperature_2m: -4, snow_depth: 0.10 }), t0), true),
    null, t0, { condition: 'dry', observedAt: t0 },
  );
  assert.equal(heavyBeatsReport.roadConditions.highway, 'snow', 'active heavy snowfall beats dry highway report');

  // 4. Two-source input merge (weather + #1495 511 highway camera).
  const winterClear = roadMod.weatherInputFromFallback('clear', 'steady', true, 1);
  const bareCam = roadMod.resolveRoadCondition(winterClear, { road: 'bare', confidence: 0.85, observedAt: t0 - 5 * 60_000, source: 'mabou-hwy19' }, t0);
  assert.equal(bareCam.baseCondition, 'dry'); assert.equal(bareCam.ploughed, true); assert.equal(bareCam.source, 'weather+camera');
  // Low-confidence camera ignored -> weather wins (snow).
  const lowConfCam = roadMod.resolveRoadCondition(winterClear, { road: 'bare', confidence: 0.2, observedAt: t0 }, t0);
  assert.equal(lowConfCam.baseCondition, 'snow'); assert.equal(lowConfCam.source, 'weather');
  // Stale camera (> 45 min) ignored -> weather wins.
  const staleCam = roadMod.resolveRoadCondition(winterClear, { road: 'bare', confidence: 0.95, observedAt: t0 - 60 * 60_000 }, t0);
  assert.equal(staleCam.baseCondition, 'snow'); assert.equal(staleCam.source, 'weather');
  // Freezing rain ALWAYS keeps black-ice even if camera reports bare/wet.
  const freezeWeather = roadMod.weatherInputFromLive(freezingR, true);
  const freezeWithBareCam = roadMod.resolveRoadCondition(freezeWeather, { road: 'bare', confidence: 0.95, observedAt: t0 }, t0);
  assert.equal(freezeWithBareCam.baseCondition, 'black-ice', 'freezing rain keeps black-ice over bare camera');
  // Poor visibility from camera raises poorVisibility.
  const visCam = roadMod.resolveRoadCondition(winterClear, { road: 'poor-visibility', visibility: 'poor', confidence: 0.8, observedAt: t0 }, t0);
  assert.equal(visCam.poorVisibility, true);

  // 5. Shift weather timeline: deterministic, covers snow start, plough pass, freezing rain, expires back to live,
  // separates warm December days from winter snow, and lets fresh camera readings take precedence over simulated events.
  const warmDecClear = roadMod.weatherInputFromLive(
    liveMod.mapOpenMeteo(mkPayload({ weather_code: 0, temperature_2m: 19 }), t0),
    true, // December calendar flag
  );
  assert.equal(warmDecClear.winterGround, false, '19 C December day does not force snow road ground');
  const warmDecForecast = roadMod.resolveRoadCondition(warmDecClear, null, t0);
  assert.equal(warmDecForecast.baseCondition, 'dry');
  assert.equal(warmDecForecast.winterCover, 0);
  const warmDecPlan = roadMod.buildShiftWeatherPlan('2026-12-15', 1, warmDecClear);
  assert.ok(warmDecPlan.every(e => e.kind !== 'snow-start' && e.kind !== 'freezing-rain'), '19 C December day never schedules snowfall or freezing rain');

  // Warm live downpour gets at most a passing lull and returns to live downpour/wet after the spell expires.
  const warmDownpour = roadMod.weatherInputFromLive(downpourR, false);
  const rainPlan = roadMod.buildShiftWeatherPlan('2026-07-10', 1, warmDownpour);
  assert.ok(rainPlan.length >= 1);
  const afterRainSpell = roadMod.evaluateShiftWeather(warmDownpour, rainPlan, rainPlan.at(-1).atSeconds + rainPlan.at(-1).durationSeconds + 5, null, t0);
  assert.equal(afterRainSpell.activeEvent, null, 'shift spell expires after durationSeconds');
  assert.equal(afterRainSpell.forecast.mood, 'rain', 'expired spell returns to live rain');
  assert.equal(afterRainSpell.forecast.baseCondition, 'wet', 'expired spell keeps wet road grip');

  const winterPlan = roadMod.buildShiftWeatherPlan('2026-12-15', 1, winterClear);
  assert.deepEqual(winterPlan, roadMod.buildShiftWeatherPlan('2026-12-15', 1, winterClear), 'deterministic plan');
  assert.ok(winterPlan.some(e => e.kind === 'snow-start'));
  assert.ok(winterPlan.some(e => e.kind === 'plough-pass'));
  assert.ok(winterPlan.some(e => e.kind === 'freezing-rain'));
  for (const e of winterPlan) assert.doesNotMatch(e.label, forbiddenJustDrive, `event label clean: ${e.label}`);
  const atStart = roadMod.evaluateShiftWeather(winterClear, winterPlan, 0, null, t0);
  const atFirst = roadMod.evaluateShiftWeather(winterClear, winterPlan, winterPlan[0].atSeconds + 1, null, t0);
  const atSecond = roadMod.evaluateShiftWeather(winterClear, winterPlan, winterPlan[1].atSeconds + 1, null, t0);
  const atThird = roadMod.evaluateShiftWeather(winterClear, winterPlan, winterPlan[2].atSeconds + 1, null, t0);
  assert.equal(atStart.activeEvent, null);
  assert.equal(atFirst.forecast.baseCondition, 'snow');
  assert.equal(atSecond.forecast.baseCondition, 'slush');
  assert.equal(atThird.forecast.baseCondition, 'black-ice');
  // Fresh bare camera takes precedence over a simulated plough-pass slush spell, and HUD banner matches 'dry' (not slush)!
  const camDuringPlough = roadMod.evaluateShiftWeather(
    winterClear, winterPlan, winterPlan[1].atSeconds + 1,
    { road: 'bare', confidence: 0.9, observedAt: t0, source: 'mabou-hwy19' }, t0,
  );
  assert.equal(camDuringPlough.forecast.baseCondition, 'dry', 'fresh bare camera overrides simulated slush event');
  assert.equal(camDuringPlough.forecast.source, 'weather+camera');
  assert.equal(roadMod.activeBannerLabel(camDuringPlough.forecast, camDuringPlough.activeEvent), undefined, 'mismatched event label is dropped when bare camera makes road dry');
  assert.equal(roadMod.formatRoadConditionBanner(camDuringPlough.forecast.baseCondition, 'base', roadMod.activeBannerLabel(camDuringPlough.forecast, camDuringPlough.activeEvent)), 'Dry roads');
  // Camera 'poor-visibility' has no surface observation: keeps slush from plough spell while setting poorVisibility!
  const poorVisDuringPlough = roadMod.evaluateShiftWeather(
    winterClear, winterPlan, winterPlan[1].atSeconds + 1,
    { road: 'poor-visibility', visibility: 'poor', confidence: 0.9, observedAt: t0, source: 'mabou-hwy19' }, t0,
  );
  assert.equal(poorVisDuringPlough.forecast.baseCondition, 'slush', 'poor-visibility camera keeps plough-pass slush surface');
  assert.equal(poorVisDuringPlough.forecast.poorVisibility, true, 'poor-visibility camera still flags poor visibility');
  assert.equal(poorVisDuringPlough.forecast.source, 'weather+camera');

  // 6. Announcer: no boot banner on unchanged state, shows briefly on change, expires, no spam while stationary on ice.
  const announcer = new roadMod.RoadConditionAnnouncer();
  announcer.reset('dry');
  assert.equal(announcer.text, '');
  assert.equal(announcer.update(0.1, 'dry', 'dry', 'base'), false, 'unchanged road produces no spurious boot banner');
  assert.equal(announcer.text, '');
  assert.equal(announcer.update(0.1, 'snow', 'snow', 'base', 'Snow starting · snow-covered roads'), true);
  assert.equal(announcer.text, 'Snow starting · snow-covered roads');
  announcer.update(6.0, 'snow', 'snow', 'base', 'Snow starting · snow-covered roads');
  assert.equal(announcer.text, '', 'banner clears after duration');
  assert.equal(announcer.update(1.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads'), true);
  assert.equal(announcer.text, 'Black ice on bridge');
  // Starting parked on ice suppresses the banner while stationary, then warns on first movement,
  // and stopping + resuming on that same bridge never repeats the warning.
  const spawnOnIce = new roadMod.RoadConditionAnnouncer();
  spawnOnIce.reset('snow');
  assert.equal(spawnOnIce.update(0.2, 'snow', 'black-ice', 'bridge', undefined, false), false, 'parked on icy bridge at spawn stays quiet');
  assert.equal(spawnOnIce.update(0.2, 'snow', 'black-ice', 'bridge', undefined, true), true, 'first movement on icy bridge announces warning');
  assert.equal(spawnOnIce.text, 'Black ice on bridge');
  spawnOnIce.update(6.0, 'snow', 'black-ice', 'bridge', undefined, true);
  assert.equal(spawnOnIce.update(20.0, 'snow', 'black-ice', 'bridge', undefined, false), false, 'stopping on same bridge stays quiet');
  assert.equal(spawnOnIce.update(1.0, 'snow', 'black-ice', 'bridge', undefined, true), false, 'resuming on same bridge does not repeat');

  // Staying continuously on the same icy bridge for 25 s (> 18 s cooldown) — including stopping and resuming — must NOT repeat.
  announcer.update(6.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads', true);
  assert.equal(announcer.text, '');
  assert.equal(announcer.update(20.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads', false), false, 'stopped on icy bridge does not re-announce');
  assert.equal(announcer.update(1.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads', true), false, 'resuming on the same icy bridge does not repeat warning');
  assert.equal(announcer.text, '');
  // Leaving the icy bridge and entering another one after cooldown announces again.
  announcer.update(1.0, 'snow', 'snow', 'base', 'Snow starting · snow-covered roads');
  assert.equal(announcer.update(1.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads'), true);
  assert.equal(announcer.text, 'Black ice on bridge');
  announcer.update(6.0, 'snow', 'snow', 'base', 'Snow starting · snow-covered roads');
  // Entering a second bridge within 18 s cooldown does NOT spam.
  assert.equal(announcer.update(5.0, 'snow', 'black-ice', 'bridge', 'Snow starting · snow-covered roads'), false);
  assert.equal(announcer.text, '');
  for (const cond of order) {
    assert.doesNotMatch(roadMod.formatRoadConditionBanner(cond, 'base'), forbiddenJustDrive);
  }

  // 7. Real BikeRide braking responds to roadGrip across dry/wet/slush/snow/black-ice, touch margin,
  // wharf vs bridge distinction, and cross-slope shaded-hill sampling matching the car.
  function brakeSpeed(condition, touch) {
    const surface = { kind: 2, ground: 10, canopy: 0, roadDist: 0, halfWidth: 4, bridge: false };
    const terrain = {
      heightAt: () => surface.ground,
      surfaceAt: () => surface,
      withContactHeight: (_bike, read) => read(),
    };
    roadBikeMod.setTerrainRoadGrip(terrain, (onRoad, _bridge, _sf, _sr, _fx, _fz, _rx, _rz, isTouch) =>
      roadBikeMod.roadSurfaceGrip(condition, onRoad, isTouch));
    const roads = { deckHeight: () => null, nearest: () => null };
    const bike = new roadBikeMod.BikeRide({ root: new Object3D(), pose() {} }, terrain, roads, -0.2);
    bike.place(0, 0, 0);
    bike.vz = -13; bike.speed = 13;
    for (let i = 0; i < 24; i++) bike.update(roadBikeMod.BIKE_STEP, { throttle: -1, steer: 0, handbrake: false, touch });
    return bike.speed;
  }
  const speeds = order.map(c => brakeSpeed(c, false));
  for (let i = 1; i < speeds.length; i++) {
    assert.ok(speeds[i] > speeds[i - 1], `braking speed on ${order[i]} (${speeds[i].toFixed(3)}) > ${order[i - 1]} (${speeds[i - 1].toFixed(3)})`);
  }
  assert.ok(brakeSpeed('black-ice', true) < brakeSpeed('black-ice', false), 'touch keeps better black-ice braking');

  // Bike on a wharf deck (deck: true, roadDeck: false) is NOT reported as a bridge; bike on a cross-slope hill passes non-zero slopeR.
  let seenBridge = null, seenSlopeR = 0;
  const wharfSurface = { kind: 2, ground: 10, canopy: 0, roadDist: 0, halfWidth: 4, deck: true, roadDeck: false, bridge: false };
  const tiltedTerrain = {
    heightAt: (x, _z) => 10 + x * 0.12, // 12% cross-slope along +x (right axis when heading 0)
    surfaceAt: () => wharfSurface,
    withContactHeight: (_bike, read) => read(),
  };
  roadBikeMod.setTerrainRoadGrip(tiltedTerrain, (_onRoad, onBridge, _sf, sr) => {
    seenBridge = onBridge; seenSlopeR = sr; return 1;
  });
  const tiltedBike = new roadBikeMod.BikeRide({ root: new Object3D(), pose() {} }, tiltedTerrain, { deckHeight: () => null, nearest: () => null }, -0.2);
  tiltedBike.place(0, 0, 0);
  tiltedBike.update(roadBikeMod.BIKE_STEP, { throttle: 0, steer: 0, handbrake: false, touch: false });
  assert.equal(seenBridge, false, 'wharf deck is not misclassified as a bridge');
  assert.ok(Math.abs(seenSlopeR - Math.atan(0.12)) < 0.01, `bike passes cross-slope slopeR (got ${seenSlopeR.toFixed(3)})`);

  // Bike passes terrain roadKind (and deckRoadKind) to roadGripFn so highway vs gravel grip differ under 10 cm snow.
  const seenKinds = [];
  for (const surf of [
    { kind: 1, ground: 10, canopy: 0, roadDist: 0, halfWidth: 4, bridge: false },
    { kind: 3, ground: 10, canopy: 0, roadDist: 0, halfWidth: 3, bridge: false },
    { kind: 9, deckRoadKind: 1, ground: 10, canopy: 0, roadDist: 0, halfWidth: 4, deck: true, roadDeck: true, bridge: true },
  ]) {
    const t = { heightAt: () => 10, surfaceAt: () => surf, withContactHeight: (_b, read) => read() };
    roadBikeMod.setTerrainRoadGrip(t, (_onRoad, _br, _sf, _sr, _fx, _fz, _rx, _rz, _touch, rk) => {
      seenKinds.push(rk); return 1;
    });
    const b = new roadBikeMod.BikeRide({ root: new Object3D(), pose() {} }, t, { deckHeight: () => null, nearest: () => null }, -0.2);
    b.place(0, 0, 0);
    b.update(roadBikeMod.BIKE_STEP, { throttle: 0, steer: 0, handbrake: false, touch: false });
  }
  assert.deepEqual(seenKinds, [1, 3, 1], 'BikeRide passes kind and deckRoadKind to roadGripFn');
}

await runSuite();
console.log('PASS live-weather: live Atlantic clock, fixed tool/1884/daily defaults, Open-Meteo mapping/cache/timeout/fallback, road grip, bridge/shaded-hill black ice, #1495 camera merge, shift weather timeline and HUD announcer');

if (process.argv.includes('--mutations')) {
  const weatherSrc = readFileSync(resolve(root, 'web/src/weather.ts'), 'utf8');
  const liveSrc = readFileSync(resolve(root, 'web/src/live-weather.ts'), 'utf8');
  const roadSrc = readFileSync(resolve(root, 'web/src/road-conditions.ts'), 'utf8');

  const mutants = [
    ['M1 live default disabled for plain player', 'web/src/weather.ts', weatherSrc,
      'const wantLive = explicitLive || (modern && !daily && !testVisit && !hasFixedChoice);',
      'const wantLive = explicitLive;'],
    ['M2 tool visit accidentally made live', 'web/src/weather.ts', weatherSrc,
      'const testVisit = options?.testVisit ?? isTestVisit(params);',
      'const testVisit = false;'],
    ['M3 1884 accidentally made live', 'web/src/weather.ts', weatherSrc,
      "const modern = (options?.modern ?? true) && params.get('era') !== '1884';",
      'const modern = true;'],
    ['M4 cache TTL skipped', 'web/src/live-weather.ts', liveSrc,
      'const cached = readCachedLiveWeather(nowMs, storage, ttlMs, areaId);',
      'const cached = null;'],
    ['M5 fetch timeout abort removed', 'web/src/live-weather.ts', liveSrc,
      'const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;',
      'const timer = null;'],
    ['M6 freezing rain loses black-ice', 'web/src/road-conditions.ts', roadSrc,
      "if (freezingRain) {\n    baseCondition = 'black-ice';",
      "if (false && freezingRain) {\n    baseCondition = 'black-ice';"],
    ['M7 bridge black-ice removed', 'web/src/road-conditions.ts', roadSrc,
      "if (sample.onBridge) return { condition: 'black-ice', reason: 'bridge' };",
      ''],
    ['M8 shaded hill black-ice removed', 'web/src/road-conditions.ts', roadSrc,
      "if (isShadedHill(sample)) return { condition: 'black-ice', reason: 'shaded-hill' };",
      ''],
    ['M9 camera low-confidence guard removed', 'web/src/road-conditions.ts', roadSrc,
      'if (camera.confidence !== undefined && (!Number.isFinite(camera.confidence) || camera.confidence < CAMERA_MIN_CONFIDENCE)) return false;',
      ''],
    ['M10 camera staleness guard removed', 'web/src/road-conditions.ts', roadSrc,
      'if (age < -60_000 || age > CAMERA_MAX_AGE_MS) return false;',
      ''],
    ['M11 camera overrides freezing rain', 'web/src/road-conditions.ts', roadSrc,
      "if (camera.visibility === 'poor' || camera.road === 'poor-visibility') poorVisibility = true;\n    if (!freezingRain) {",
      "if (camera.visibility === 'poor' || camera.road === 'poor-visibility') poorVisibility = true;\n    if (true) {"],
    ['M12 touch grip margin removed', 'web/src/road-conditions.ts', roadSrc,
      'return touch ? entry.touch : entry.desktop;',
      'return entry.desktop;'],
    ['M13 local hazard cooldown removed', 'web/src/road-conditions.ts', roadSrc,
      '&& this.clock - this.lastHazardAt >= LOCAL_HAZARD_COOLDOWN_S',
      '&& true'],
    ['M14 autumn DST fall-back instant dropped', 'web/src/weather.ts', weatherSrc,
      'if (weather.live && weather.instant && Number.isFinite(+weather.instant)) return new Date(+weather.instant);',
      ''],
    ['M15 cached windDirDeg bounds check removed', 'web/src/live-weather.ts', liveSrc,
      '&& finite(r.windDirDeg, 0, 360) !== null',
      '&& typeof r.windDirDeg === "number"'],
    ['M16 shift spell never expires back to live', 'web/src/road-conditions.ts', roadSrc,
      'if (elapsedDrivingSeconds >= ev.atSeconds && elapsedDrivingSeconds < ev.atSeconds + ev.durationSeconds)',
      'if (elapsedDrivingSeconds >= ev.atSeconds)'],
    ['M17 camera precedence during shift event removed', 'web/src/road-conditions.ts', roadSrc,
      "if (cameraHasSurface) {\n    return { forecast: resolved, activeEvent };\n  }",
      ''],
    ['M18 announcer reset key mismatch reintroduced', 'web/src/road-conditions.ts', roadSrc,
      'this.lastGlobalKey = `${initialCondition}|${initialEventLabel}`;',
      'this.lastGlobalKey = initialCondition;'],
    ['M19 season=winter link overridden by live', 'web/src/weather.ts', weatherSrc,
      "const hasFixedSeason = askedSeason === 'winter' || askedSeason === 'off';",
      'const hasFixedSeason = false;'],
    ['M20 poor-visibility camera clobbers shift road surface', 'web/src/road-conditions.ts', roadSrc,
      "const cameraHasSurface = cameraActive && camera?.road !== 'poor-visibility';",
      'const cameraHasSurface = cameraActive;'],
    ['M21 mismatched shift label kept when camera changes condition', 'web/src/road-conditions.ts', roadSrc,
      'if (activeEvent.patch.baseCondition && forecast.baseCondition !== activeEvent.patch.baseCondition) return undefined;',
      ''],
    ['M22 per-area cache key collapses to Mabou', 'web/src/live-weather.ts', liveSrc,
      "return id === 'mabou' ? LIVE_WEATHER_CACHE_KEY : `${LIVE_WEATHER_CACHE_KEY}.${id}`;",
      'return LIVE_WEATHER_CACHE_KEY;'],
    ['M23 per-area fetch ignores area point', 'web/src/live-weather.ts', liveSrc,
      'const requestUrl = options.url ?? openMeteoUrl(point.lat, point.lon);',
      'const requestUrl = options.url ?? OPEN_METEO_URL;'],
    ['M24 summary hardcodes Mabou name', 'web/src/live-weather.ts', liveSrc,
      "const place = areaName.trim() || 'Mabou';",
      "const place = 'Mabou';"],
    ['M25 weather menu label hardcodes Mabou', 'web/src/weather.ts', weatherSrc,
      'return `Live (${place} now)`;',
      "return 'Live (Mabou now)';"],
    ['M26 coordinate-only request contaminates Mabou cache', 'web/src/live-weather.ts', liveSrc,
      'const bypassCache =\n    !validExplicitArea &&\n    hasExplicitCoords &&\n    (point.lat !== MABOU_WEATHER_LAT || point.lon !== MABOU_WEATHER_LON);',
      'const bypassCache = false;'],
    ['M27 aborted superseded request still writes cache', 'web/src/live-weather.ts', liveSrc,
      '    if (options.signal?.aborted || !response.ok) return { reading: null, networkError: false };\n    try {\n      const data: unknown = await response.json();\n      if (options.signal?.aborted) return { reading: null, networkError: false };\n      return { reading: mapOpenMeteo(data, nowMs), networkError: false };\n    } catch {\n      return { reading: null, networkError: false };\n    }\n  };\n  try {\n    let { reading, networkError } = await readUrl(requestUrl);\n    if (\n      !reading\n      && !networkError\n      && fallbackUrl\n      && fallbackUrl !== requestUrl\n      && !options.signal?.aborted\n      && !controller?.signal.aborted\n    ) {\n      reading = (await readUrl(fallbackUrl)).reading;\n    }\n    if (!reading || options.signal?.aborted) return null;',
      '    if (!response.ok) return { reading: null, networkError: false };\n    try {\n      const data: unknown = await response.json();\n      return { reading: mapOpenMeteo(data, nowMs), networkError: false };\n    } catch {\n      return { reading: null, networkError: false };\n    }\n  };\n  try {\n    let { reading, networkError } = await readUrl(requestUrl);\n    if (!reading) return null;'],
    ['M28 out-of-order older response overwrites fresher cache', 'web/src/live-weather.ts', liveSrc,
      'if (!existing || existing.fetchedAt <= reading.fetchedAt || existing.fetchedAt - reading.fetchedAt > ttlMs) {',
      'if (true) {'],
    ['M29 calendar decides ground snow when depth is known', 'web/src/road-conditions.ts', roadSrc,
      'const hasDepth = typeof weather.snowDepthCm === \'number\' && Number.isFinite(weather.snowDepthCm) && weather.snowDepthCm >= 0;',
      'const hasDepth = false;'],
    ['M30 calendar overrides known snow depth in weatherInputFromLive', 'web/src/road-conditions.ts', roadSrc,
      'winterGround: hasDepth\n      ? (reading.snowDepthCm as number) > SNOW_DEPTH.noneCm\n      : reading.mood === \'snow\' || (winterGround && reading.temperatureC <= 2.5),',
      'winterGround: reading.mood === \'snow\' || (winterGround && reading.temperatureC <= 2.5),'],
    ['M31 snowCoverFromDepth bypassed by calendar winterCover', 'web/src/road-conditions.ts', roadSrc,
      'const winterCover = hasDepth\n    ? snowCoverFromDepth(depthCm as number)',
      'const winterCover = false\n    ? snowCoverFromDepth(depthCm as number)'],
    ['M32 gravel road uses ploughed highway condition instead of snowpack', 'web/src/road-conditions.ts', roadSrc,
      'let gravelCondition: RoadCondition = baseCondition;\n  if (hasDepth) {',
      'let gravelCondition: RoadCondition = baseCondition;\n  if (false && hasDepth) {'],
    ['M33 negative or foolish snow_depth accepted instead of null', 'web/src/live-weather.ts', liveSrc,
      'const metres = finite(value, 0, SNOW_DEPTH.maxMeters);',
      'const metres = typeof value === "number" ? value : null;'],
    ['M34 highway road report leaks onto paved side roads', 'web/src/road-conditions.ts', roadSrc,
      'highwayCondition = highwayReport.condition;\n        baseCondition = highwayCondition;',
      'highwayCondition = highwayReport.condition;\n        pavedCondition = highwayReport.condition;\n        baseCondition = highwayCondition;'],
    ['M35 snow_depth omitted from Open-Meteo URL', 'web/src/live-weather.ts', liveSrc,
      "'&current=temperature_2m,precipitation,rain,snowfall,snow_depth,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m'",
      "'&current=temperature_2m,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m'"],
    ['M36 shift event overrides known snow depth cover', 'web/src/road-conditions.ts', roadSrc,
      'const winterCover = hasDepth\n    ? resolved.winterCover',
      'const winterCover = hasDepth\n    ? (activeEvent.patch.baseCondition === \'snow\' ? SNOW_DEPTH.fullCover : resolved.winterCover)'],
    ['M37 highway report leaks onto paved roads during shift event', 'web/src/road-conditions.ts', roadSrc,
      'const pavedCond = spellBaseCondition;',
      'const pavedCond = highwayCond;'],
    ['M38 highway report leaks black-ice onto dry side-road bridges', 'web/src/road-conditions.ts', roadSrc,
      'const iceRisk = group === \'highway\' ? (forecast.highwayBlackIceRisk ?? forecast.blackIceRisk) : forecast.blackIceRisk;',
      'const iceRisk = forecast.highwayBlackIceRisk ?? forecast.blackIceRisk;'],
    ['M39 highway report disables camera precedence during shift spell', 'web/src/road-conditions.ts', roadSrc,
      'const cameraActive = isCameraInputFresh(camera, nowMs);',
      'const cameraActive = resolved.source === \'weather+camera\';'],
    ['M40 Canadian HRDPS model omitted from Open-Meteo URL', 'web/src/live-weather.ts', liveSrc,
      '`&models=${FALLBACK_WEATHER_MODEL},${SNOW_DEPTH_MODEL}` +',
      "'' +"],
    ['M41 HRDPS snow_depth ignored in mapOpenMeteo', 'web/src/live-weather.ts', liveSrc,
      'const hrdpsDepthCm = parseSnowDepthCm(current.snow_depth_gem_hrdps_continental) ?? history.hrdpsCurrentDepthCm;',
      'const hrdpsDepthCm = null;'],
    ['M42 best_match snow_depth fallback removed when HRDPS is missing', 'web/src/live-weather.ts', liveSrc,
      'const snowDepthCm = hrdpsDepthCm !== null ? hrdpsDepthCm : fallbackDepthCm;',
      'const snowDepthCm = hrdpsDepthCm;'],
    ['M43 multi-model HTTP failure stops falling back to plain best_match URL', 'web/src/live-weather.ts', liveSrc,
      'reading = (await readUrl(fallbackUrl)).reading;',
      'reading = null;'],
    ['M44 cache key left on v2 instead of v3', 'web/src/live-weather.ts', liveSrc,
      "export const LIVE_WEATHER_CACHE_KEY = 'mmm.liveWeather.v3';",
      "export const LIVE_WEATHER_CACHE_KEY = 'mmm.liveWeather.v2';"],
    ['M45 cached reading accepted without valid snowDepthModel', 'web/src/live-weather.ts', liveSrc,
      '&& (r.snowDepthModel === SNOW_DEPTH_MODEL || r.snowDepthModel === FALLBACK_WEATHER_MODEL)',
      '&& true'],
    ['M46 HRDPS hourly snow depth history ignored', 'web/src/live-weather.ts', liveSrc,
      'const hrdpsDepths = Array.isArray(h.snow_depth_gem_hrdps_continental) ? h.snow_depth_gem_hrdps_continental : [];',
      'const hrdpsDepths: unknown[] = [];'],
  ];

  for (const [name, file, source, from, to] of mutants) {
    assert.equal(source.split(from).length, 2, `${name}: unique anchor in ${file}`);
    let killed = false;
    try {
      await runSuite({ [file]: source.replace(from, to) });
    } catch {
      killed = true;
    }
    assert.ok(killed, `${name} MUST be killed`);
    console.log(`KILLED ${name}`);
  }
  console.log(`PASS all ${mutants.length} live-weather/road-condition mutants killed`);
}
