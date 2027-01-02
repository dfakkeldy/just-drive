import { CivicHud, loadCivics, type CivicPack } from './civics';
import { insidePlayable } from './playable-bounds';
import { bikeKeys, horseKeys } from './vehicle-choice';
import { installSettings, toggle } from './settings';
import { Sidewalks } from './sidewalks';
import { loadSidewalkData } from './sidewalks-cache';
import { loadBridgeDecks } from './bridge-decks';
import { StreamCulverts } from './stream-culverts';
import { sugarCampStart } from './sugar-camp-start';
import { driverEnabled, driverLive } from './point-tupper-driver-rules';
import { KEYS, TOUCH, DRIVING_KEYS, DRIVING_TOUCH, padKeys } from './controls';
import { PauseGate } from './pause';
import { mountFullscreen } from './fullscreen';
import { TrafficSignals } from './traffic-signals';
import { StreetLanterns } from './street-lanterns';
import { lampLights, poleLights } from './street-lights';
import observedLamps from './observed-street-lamps.json';
import { precipitation, updatePrecipitation } from './precipitation';
import { CLEAR_HAZE, MOODS, moodLook, rainAmount, weatherClock, weatherMoment, weatherSettings, weatherUI, winterCover } from './weather';
import { fetchLiveWeather, formatLiveWeatherSummary, hasSnowOnGround, LIVE_WEATHER_TTL_MS, readCachedLiveWeather, windVector, type LiveWeatherReading } from './live-weather';
import {
  activeBannerLabel, buildShiftWeatherPlan, evaluateShiftWeather, forecastsEqual, isCameraInputFresh, isHighwayReportFresh, localRoadCondition, resolveRoadCondition,
  RoadConditionAnnouncer, roadSurfaceGrip, setTerrainRoadGrip, weatherInputFromFallback, weatherInputFromLive,
  type CameraRoadInput, type HighwayRoadReport, type LocalConditionReason, type RoadCondition, type RoadForecast,
  type ShiftWeatherEvent, type WeatherRoadInput,
} from './road-conditions';
import { RoadConditionHud } from './road-condition-hud';
import { placeUrlPose } from './placement-pose';
import { bootTripParams, tripId } from './quarry-trip';
import {historyRoadName} from './eras/history-road-names';
import { PhoneMailHud } from './phone-mail-hud';
import { hudLine, setHud, type HudState } from './hud-text';
import { SITE, siteArea } from './site-page';
import { siteRadio } from './site';
import { isTestVisit } from './visit';
import { pageState } from './page-state';
import type { Towing } from './towing';
import { AreaContacts, type ContactSite } from './world-contacts';
import { freezeLocalTransform } from './scene-freeze';
import { pushOut } from './parked';
import { bindShiftWear } from './mail/vehicle-wear';
import { bindSmashPenalties } from './mail/smash-penalties';
import { allowsCrashDrive, crashSetting } from './gameplay/drive-mode';
import type { Fleet } from './fleet';
import { fleetEnabled, fleetRig } from './fleet-models';
import { fleetHud } from './fleet-hud';
import * as THREE from 'three';
import { ABOUT_URL } from './credits';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { baxtersCoveBuildingArt, isHillsideBuilding, littleMabouBuildingArt, NovemberBuildings } from './november-buildings';
import { NovemberRoadDetails } from './november-road-details';
import { RoadPaint } from './road-paint';
import { mabouRoadOverrides, registerRailContacts } from './november-bridges';
import { applyObservedGuardrails } from './observed-guardrails';
import { OBSERVED_ROAD_SIGNS, RoadSigns } from './road-signs';
import { Buildings, applyBuildingFoundations, buildingSites, buildingAppearance, clearBoxes, readBuildingStyles, roofSites, type Building } from './buildings';
import { BuildingSolids, clearBuildingsForRoads } from './building-solids';
import { buildingAnchorSeed, harmonizeSharedBuildings, isSharedBuildingPosition } from './shared-buildings';
import { Animals, CatTileUnread, HIGHLAND_BULL_ENABLED } from './animals';
import { AREAS, loadAreaManifest, readServedAreaBoxes, roadStart, utm20ToLatLon } from './area';
import { areaScreen } from './area-screen';
import { CAR_SPEC, regenBrake, type Rig } from './vehicle-spec';
import { CAB, EV, GARAGE, RACING_CAR, isDroneVehicle, pickerCar, readVehicle } from './garage';
import { rideFeatures } from './ride-features';
import { legacyVehicle, type RideInput } from './ride';
import { Landmarks } from './landmarks';
import { WaterTowers } from './water-towers';
import { hemlock, hemlockSite } from './water-towers-hemlock';
import { Roads } from './roads';
import { detailSetting } from './detail';
import { offlinePlay } from './offline-play';
import { bindOfflineVersion, watchGameVersion } from './offline-version';
import { pictureSetting } from './picture';
import { savePicture } from './save-picture';
import { EdgeSamples, Finish, type CloudLight } from './finish';
import { FINISH, finishSetting } from './finish-choice';
import { cloudReflections } from './finish-shaders';
import { ART, ART_OFFERED, ART_PAGE, ART_SHAPES, artStyleFailed, artStyleSetting } from './art-style-choice';
import { startHere, placeAtStart } from './start-here';
import { startKey } from './start-key';
import { startTouchQuality } from './touch-quality';
import { Props, splitRoadLines } from './props';
import { TallLandmarks } from './tall';
import { causewayTransmissionFile } from './tall-strait';
import { FarLand, farSeaVertex, farSeaFragment } from './far-land';
import { FarTurbines } from './far-turbines';
import type { ArtLight } from './art-style';
import { curveSceneMaterials } from './far-materials';
import { FarVisibility } from './far-visibility';
import type { FarFile } from './far-rules';
import { farPhoneChoice, farPlan, readFarPhone } from './far-choice';
import { advancedSection, farPhoneSetting } from './advanced-settings';
import { coarseTurbines } from './far-turbines';
import type { TallFile } from './tall-rules';
import { tallPlaces } from './places';
import { Radio, loadRadio } from './radio';
import { readChristmasRadioSeason } from './radio-season';
import { Mail } from './mail';
import { createMail, startShift } from './mail/session';
import { Shift } from './shift';
import { readMode } from './mode';
import { readEra, areaInEra } from './era';
import { FreeDrive, SceneryContact, quietInteriors, quietRelief, quietEndings, prepareExplore, exploreKey, watchPictureStatus } from './explore';
import { placesFor, homePlaces, churchPlaces, westBayPlaces, areaPlaces } from './places';
import { DRIVE_IN_BUILD_RANGE, driveInDistance, driveInEnabled, driveInOpen, driveInPlaces, driveInSitesForArea } from './drive-in-rules';
import { DriveInSite } from './drive-in-site';
import type { DriveIn } from './drive-in';
import { PlacesUI } from './places-ui';
import { addressAreas } from './map-address';
import { BigMap } from './big-map';
import { typing, hikesFor, playableBox, worldHikeLines } from './hikes';
import { Footpaths } from './footpaths';
import { RoadScene } from './road-scene';
import { SchoolBus } from './school-bus';
import { BUS } from './school-bus-rules';
import { SceneRoad } from './road-scene-rules';
import { BUS_STOP_RADIUS, churchZones, placeAt } from './score-rules';
import { YardProps } from './yard-props';
import { placeYard, scoreKind, SIZE as YARD_SIZE } from './yard-props-rules';
import type { DailyRun } from './daily';
import { atlanticDate, CARD_SIZE, dailyArea, dailyPlan, drawCard, supplyFor, type Square } from './daily-rules';
import { PartyLine, fetchCalls } from './party-line';
import { callSign } from './party-line-rules';
import { inventedName } from './mp/social';
import { DriftFeedback } from './drift-feedback';
import { createStuntScore, type StuntScore } from './stunt-feedback';
import { RolloverFeedback } from './rollover-feedback';
import { MailCannonFeedback } from './mail-cannon-feedback';
import { CattleRustling } from './cattle-rustling';
import { phoneHandbrake } from './drift-rules';
import type { Boss } from './boss';
import type { SantaDriver } from './santa';
import { santaEnabled, santaSeasonDate } from './santa-rules';
import { StormShift } from './storm';
import { stormCondition, stormPageEligible, stormWeatherFromForecast, type StormWeather } from './storm-rules';
import type { RideAlong } from './ride-along';
import { rideAlongEnabled } from './ride-along-rules';
import { autoLoadingOnStart, depotEnabled, loadingEnabled, mergeSeenOffences, needsInterrogation, readBossLook, type InterrogationComplaint, type InterrogationReason } from './depot-rules';
import { JUDIQUE_COUNTER_DOOR_ID, counterEnabled, type CounterComplaintInput } from './judique-counter-rules';
import { Occluders, bossEnabled, hillBetween } from './boss-rules';
import { AmbientTraffic } from './ambient-traffic';
import { RoadAnimals } from './road-animals';
import { noZoom } from './no-zoom';
import { multiplayerSwitch } from './mp/switch';
import { MiniMap, type MapMark, type MapStop } from './minimap';
import { propertyLines } from './property-lines';
import { PropertyGround } from './property-lines-ground';
import { Relief } from './relief';
import type { ReliefPerson } from './relief-rules';
import { CLOCK_FACTOR, clock } from './shift-rules';
import { Interiors } from './interiors';
import { MineSite } from './mine-site';
import { MineInterior } from './interior-mine';
import { plantDoor } from './interior-plant';
import { LawnDemo } from './shift-demo';
import { Route } from './route';
import { SEA_FRAG, SEA_VERT } from './shaders';
import { SunShadows, lookFocus } from './shadows';
import { Streams, type StreamFile } from './streams';
import { WaterReflections } from './water';
import { initStore, readFile } from './store';
import { early, nextTask } from './boot-tasks';
import { Edge } from './edge';
import { AreaCrossings, areaSignLabel, crossingsForArea, hasActiveRoomEvent, readCrossingHandoff, reconcileCrossingMultiplayerUrl, resolveCrossingMultiplayer, shoreAfterCrossingFor, type AreaCrossing } from './area-crossings';
import { CrossingCurtain, captureCanvasSnapshot, clearCrossingCurtain } from './crossing-curtain';
import { buildCrossingContinuations } from './map-crossings';
import { NeighbourTerrain } from './neighbour-terrain';
import { railwayRoad } from './railway-road';
import { directionFromAngles, sunAngles } from './sun';
import { readLightStudy, studyScale, studyLightingElevation, lightStudyUI, readDrivePosition } from './light-study';
import { readChristmasSettings, GALLERY_DEFAULT_DATE, GALLERY_DEFAULT_TIME } from './christmas/season';
import { christmasUI } from './christmas/ui';
import type { DisplayArea } from './christmas/display-schema';
import type { GalleryPose } from './christmas/gallery';
import type { SunSeeker, SunViewLight } from './sun-seeker';
import { gameSunPathDate, readSunPaths, skySunPathsVisible, SUN_PATHS_KEY, SUN_PATHS_LABEL, SUN_PATHS_STORAGE } from './sun-paths-rules';
import type { SkySunPaths } from './sun-paths';
import { chooseYardLights, nightPalette } from './night-rules';
import { Night, NightShading, nightSkyMaterial } from './night';
import { HarbourLights } from './harbour-lights';
import { Terrain, placeBoxes, type Manifest } from './terrain';
import { summerFoliage } from './hawkesbury-summer';
import { createTitle } from './title';
import { mountPauseModeSwitch, mountPlacesAreaSwitch, mountReportModeSwitch, mountSettingsModeSwitch, mountTitleModeSwitch } from './mode-switch';
import { cameraById, shouldShowCameraBack } from './highway-cameras';
import { mountHighwayCameraBackControl, mountHighwayCamerasPanel, type HighwayCamerasPanelHandle } from './highway-cameras-panel';
import { Endings } from './ending';
import { YardJob } from './yard-job';
import { FishingSite } from './fishing-site';
import { wharfBuildingArt } from './mabou-wharf-buildings';
import { addedLookMailboxes, applyPropertyLooks, filterGoneBuildings, filterGoneServiceDrops, goneBuildingIds, goneMailboxIndices, registerPropertyLooks, retiredMailboxBuildingIds, type AreaPropertyLooks } from './property-looks-apply';
import { Fishing } from './fishing';
import { Deckhand } from './deckhand';
import { PublicWharves, hasWharves } from './wharves';
import { createTouchControls, moveEndShiftToSettings } from './touch';
import { trackHomeScreen } from './phone-layout';
import { scrollMore } from './scroll-more';
import { createGamepad } from './gamepad';
import { GT_ENGINE, TOURING_ENGINE } from './engine-sound-rules';
import { DrivingHelp, drivingHelpSetting } from './driving-help';
import { Trees, crownTest, treeLook } from './trees';
import { autumnTrees } from './areas/autumn-trees';
import { artTags } from './art-tags';
import { CoastSite } from './coast-site';
import { CausewaySite, CausewayBoulders } from './causeway-riprap';
import { CausewayFixtures } from './causeway-fixtures';
import { CanalLockSite, filterCanalLockBuildings, isBogusCanalLockBuilding } from './canal-lock';
import { TroyTrailheadSite, TroyTrailhead } from './troy-trailhead';
import { Coast } from './coast';
import { Vehicle, type Input } from './vehicle';
import { DevHooks } from './dev-hooks';
import { Yard } from './yard';
import { Home } from './home';
import { Cemeteries } from './cemeteries';
import { composeCanopyRules, mapCanopyBox, type CanopyBox } from './canopy-excludes';
import { Stockpiles } from './stockpiles';
import { HomeSite } from './home-site';
import { PorchDog } from './porch-dog';
import { drawnWithout, lazyPlaceRow, placeRow, placeSlots, sitesOf, type BuiltPlaces, type HandBuiltPlace, type PlaceRow } from './place';
import { YardDogSite } from './yard-dog-site';
import { YardDog } from './yard-dog';
import { LotProps } from './lot-props';
import { chooseLotProps } from './lot-props-rules';
import { PorchHouse } from './porch-house';
import { DrLaneSite } from './drlane-site';
import { PrinceSite } from './prince-site';
import { BlackstoneSite } from './blackstone-site';
import { BrookVillageSite } from './brook-village-site';
import { PortHoodGasSite } from './porthood-gas-site';
import { PorchSite } from './porch-site';
import { CHURCH_START, ChurchSite } from './church-site';
import { roughRoads, setPuddleField } from './rough-roads';
import { Puddles, splashLevel } from './puddles';
import { MountainHint, checkSwapRoom, defaultSideBySideId, isSideBySideId, safeSwapRide } from './mountain-hint';
import { askedCabShift, cabShiftArea, cabShiftPlaces, goToCabShift, isCabShift } from './cab-shift';
import { bootChurchParcelParams, churchParcelAddress, churchParcelPlace, churchParcelTripId, startKindForTrip } from './church-parcel-rules';
import type { ChurchParcelMission } from './church-parcel';
import { BULL_PAINT, bootBullPaintParams, bullPaintAvailable, isBullPaintTrip } from './bull-paint-rules';
import { BullPaintTrigger } from './bull-paint-trigger';
import { JudiqueVillageSite, VILLAGE_PLACES } from './judique-village-site';
import { creignishHallClear, creignishHallExcludesGrass, creignishHallReplaceBuildings, creignishHallReplacedIds } from './creignish-hall-data';
import { granvilleGreenAimDrops, granvilleGreenClear, granvilleGreenExcludesGrass, granvilleGreenReplaceBuildings, granvilleGreenReplacedIds } from './granville-green-data';
import { futurePortHastingsUrl, isFuturePortHastings, showFuturePortHastingsControls } from './port-hastings-future-gate';
import { filterPointTupperProps, postOfficeClear, postOfficeReplaceBuildings, postOfficeReplacedIds } from './port-hawkesbury-mail';
import { waterfrontParkClear, waterfrontParkExcludesGrass } from './waterfront-park-data';
import { mergeObservedCommunityBoxes } from './observed-community-boxes';
import { MabouMainSite, MAIN_ITEMS, aimDrops as aimMabouDrops } from './mabou-main-site';
import { Replay } from './replay';
import { YardSite, yardMode } from './yard-site';
import { EngineSound, engineVolumeSetting, saveEngineVolume, savedEngineVolume, type DrivingMoment } from './engine-sound';
import { DEFAULT_HOOF_VOLUME } from './horse-sound';
import { Drone, createDroneButton, createDroneRig, createDroneSticks, createTerrainReady, roofHeights, droneSpans, DRONE_HELP, DRONE_TOUCH_HELP, DRONE_FREE_HELP, DRONE_FREE_TOUCH_HELP } from './drone';
import { DRONE, DRONE_LOAD, loadSpeedCap } from './drone-rules';
import { deckCounts } from './bridge-contact';
import type { TourMode } from './tour';

// Mabou village, and the game's moment: the second week of October, late afternoon (Atlantic Daylight Time, UTC-3).
const LAT = 46.0717, LON = -61.392;
const SEA_LEVEL = -0.2;   // metres CGVD2013; the surveyed harbour surface is at about -0.3 to -0.7

const params = bootBullPaintParams(bootChurchParcelParams(bootTripParams()));
const churchTrip = churchParcelTripId(params);
const bullPaintTrip = isBullPaintTrip(params);
const astra = params.get('astra');
const baseArea = await siteArea(params);
const touchDevice = matchMedia('(pointer: coarse)').matches || params.get('touch') === '1';   // ?touch=1 shows the phone controls for a test
const quality = startTouchQuality(touchDevice, params.get('q'));
const LOW = quality.low;
// A test of a richer look (?leaves=1): leaf clumps on the trees.
crownTest.lobed = params.get('crowns') === '1';   // a test: lobed far crowns, off by default
treeLook.leafy = params.get('leaves') === '1';
treeLook.oneSample = FINISH.oneSample;
treeLook.art = ART !== null;
treeLook.poster = ART === 'poster';
treeLook.dough = ART_SHAPES.trees === 'dough';
artTags.on = ART !== null;
artTags.treeless = ART_SHAPES.trees === 'none';
const ERA = readEra(params, baseArea.id, SITE.era);
const AREA = areaInEra(baseArea, ERA);
const tourRaw = params.get('tour')?.trim().toLowerCase() ?? '';
const tourConfig = ERA.modern && !!tourRaw && tourRaw !== '0' && tourRaw !== 'off' && tourRaw !== 'false';
// Today's run (?daily=1, daily-rules.ts): one seeded Get Fired run a day, the same for everybody. Only on the mail game's own
// land today; Just Drive, 1884 and the areas without a route ignore it. The seed sets the player keys it fixes, in memory:
// the address keeps ?daily=1, so a reload is still today's run.
const DAILY = !tourConfig && params.get('daily') === '1' && SITE.brand !== 'just' && ERA.modern && !ERA.explore && AREA.mail && dailyArea(AREA.id)
  ? dailyPlan(atlanticDate(new Date()), AREA.id) : null;
if (DAILY) {
  params.set('mode', 'fired'); params.set('vehicle', DAILY.vehicle); params.set('weather', DAILY.mood); params.set('start', DAILY.start);
  for (const key of ['playerDate', 'playerTime', 'driveAt', 'house']) params.delete(key);
}
// ?xmas=gallery defaults to a winter night so house review pictures show the lights lit unless a clock was asked for.
let galleryDefaultClock = false;
if (!DAILY && ERA.modern && params.get('xmas')?.toLowerCase() === 'gallery' && !tourConfig && !params.has('playerDate') && !params.has('playerTime') && !params.has('date') && !params.has('time') && !params.has('hour')) {
  galleryDefaultClock = true;
  params.set('playerDate', GALLERY_DEFAULT_DATE);
  params.set('playerTime', GALLERY_DEFAULT_TIME);
}
const gameMode = tourConfig || ERA.explore ? 'explore' : AREA.mail ? readMode(params, undefined, SITE) : 'explore', firedMode = gameMode === 'fired', mailMode = gameMode === 'mail' || firedMode;
const canCrash = allowsCrashDrive(params, ERA.modern, mailMode, !!tourConfig);
const crashMode = canCrash && params.get('crash') === '1';
if (crashMode) {
  params.set('vehicle','car');
  if (!params.has('view')) params.set('view','chase');
}
// An opt-in, single-player daylight study. Keep the normal visit and saved settings intact.
const highwayStudy = (astra === 'highway19' || astra === 'highway19-back') && AREA.id === 'mabou' && ERA.modern && !mailMode && !tourConfig && params.get('vehicle') !== CAB && params.get('vehicle') !== EV &&
  (!ART || ART === 'poster') && !params.has('room') && !params.has('mp') && !params.has('trip') && !params.has('date') &&
  (!params.has('weather') || params.get('weather') === 'clear') && params.get('season') !== 'winter';
if (highwayStudy) {
  if (!params.has('vehicle') && !params.has('car')) params.set('vehicle', 'car');
  if (!params.has('playerDate')) params.set('playerDate', '2026-10-09');
  if (!params.has('playerTime')) params.set('playerTime', '16:55');
}
const droneVehicle = !tourConfig && isDroneVehicle(params, !mailMode);
// Smashing is independent of the GT, game mode and map. Coupled trailer
// sweeps, ranked days and automated tours keep their own contact rules.
const smashEligible = ERA.modern && !tourConfig && !droneVehicle && !DAILY && !params.has('demo') &&
  !['1','empty'].includes(params.get('trailer') ?? '');
const tourChunk = tourConfig ? early(import('./tour')) : null;
if (!mailMode) prepareExplore();
// The racing car is a ride of its own on every modern map. Crash Drive always uses it.
const picked = crashMode ? RACING_CAR : tourConfig || droneVehicle ? null : pickerCar(params, !mailMode);
const gtChunk = picked === RACING_CAR ? early(import('./gameplay/gt')) : null;
// The self-driving cab (cab/) is a ride of its own in the same way: its model, its driver and its panel are one chunk.
const cabChunk = picked === CAB ? early(import('./cab')) : null;
const evChunk = picked === EV ? early(import('./ev')) : null;   // the electric sports car (ev/), the same way
// A vehicle whose model is a file starts its download now, beside the land. The game waits for it once, just before
// the vehicle is built (below); the entry's own time limit counts from that wait, not from here.
if (!droneVehicle && !picked) (tourConfig ? GARAGE.find(e => e.id === 'car') ?? GARAGE[0] : readVehicle(params, !mailMode))
  .preload?.(params, LOW, () => import('./car-model'));   // the import stands here, so the published app.js names its chunk
// The player's date, time and weather mood (weather.ts). The light study, when it is on, keeps its own clock and light.
const weather = weatherSettings(params, { modern: ERA.modern });
const lightStudy = readLightStudy(params, !mailMode);
// Vertical exaggeration of the land. 1 is true scale; Dan prefers a stretched look (9 Nov 2026).
// It is a game setting: the address bar wins, then the saved choice, then the default of 1.5.
const stored = lightStudy.active ? null : (() => { try { return localStorage.getItem('mmm.exag'); } catch { return null; } })();
const EXAG = studyScale(params, lightStudy.active, () => stored);
// A study that failed (a bad date) carries the game's own moment; a player's own clock wins over that.
const when = (weather.chosen && !lightStudy.active ? undefined : lightStudy.when) ?? weatherMoment(weather);
// Fixed views for match shots: east and north in EPSG:2961, eye height above ground (or an absolute height),
// heading from north, pitch, vertical field of view.
interface Shot { name: string; e: number; n: number; eye?: number; abs?: number; heading: number; pitch: number; fov: number }
const SHOTS: Shot[] = AREA.fixedShots ? [
  { name: 'Mabou Harbour Road, toward the harbour mouth', e: 622951.3, n: 5104332.1, eye: 2.2, heading: 270, pitch: -3, fov: 51 },
  { name: 'Over Mabou village, toward the highlands', e: 624500, n: 5102900, abs: 90, heading: 318, pitch: -7, fov: 51 },
  { name: 'Above the harbour, toward the village', e: 619062.3, n: 5104643.4, abs: 420, heading: 105, pitch: -13, fov: 45 },
  { name: 'Above Glenora Falls, toward the sea', e: 627900, n: 5108200, abs: 520, heading: 250, pitch: -16, fov: 50 },
  { name: 'Mabou River bridge, long lens on the church', e: 624095.0, n: 5103049.8, eye: 2.2, heading: 9, pitch: -0.6, fov: 7 },
  { name: 'Near the church', e: 624230, n: 5103300, abs: 45, heading: 325, pitch: -8, fov: 51 },
] : [];
// Today's Run resolves Christmas rules purely from the shared Daily date so every player gets the same shift and start.
const christmasSettings = DAILY
  ? readChristmasSettings(new URLSearchParams(), DAILY.date, ERA.modern, null)
  : readChristmasSettings(params, weather.date, ERA.modern);

const page = pageState(params, import.meta.env.DEV, SITE.brand === 'just' ? document.title : undefined);
if (ERA.title) page.setTitle(ERA.title, true);
else if (!import.meta.env.DEV && SITE.brand !== 'just' && AREA.mailTitle && AREA.id !== 'mabou') page.setTitle(`${AREA.name} Mail Madness`, true);
trackHomeScreen();
const isEmbeddedFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();
const backCamera = shouldShowCameraBack(params, isEmbeddedFrame);
const cameraBack = backCamera ? mountHighwayCameraBackControl({ camera: backCamera, site: SITE, areaId: backCamera.area, params }) : null;
const showAreaScreen = (message: string, retry = false): Promise<never> => {
  const stalled = areaScreen(message, retry);
  if (cameraBack && !cameraBack.button.isConnected) document.body.appendChild(cameraBack.button);
  return stalled;
};

const base = `${import.meta.env.BASE_URL}${AREA.base}`;
const localJust = SITE.brand === 'just' && location.hostname === 'localhost';
const offlinePageKey = __PUBLIC_APP__ && !localJust ? bindOfflineVersion(AREA.id) : '';
let resolveSidewalkMid: ((mid: readonly number[] | undefined) => void) | undefined;
const sidewalkMid = new Promise<readonly number[] | undefined>(r => { resolveSidewalkMid = r; });
let resolveReeves: ((wide: boolean | null) => void) | undefined;
const reeves = AREA.id === 'pointtupper' ? new Promise<boolean | null>(r => { resolveReeves = r; }) : false;
const sidewalkDataReady = ERA.modern && params.get('sidewalks') !== '0' ? loadSidewalkData(AREA.id, base, LOW, sidewalkMid, reeves) : Promise.resolve(null);
const bridgeDecksReady = ERA.modern && params.get('brooks') !== '0' ? loadBridgeDecks(AREA.id, base, EXAG, SEA_LEVEL) : Promise.resolve(null);
// The 1884 scene and the Canso canal have their own chunks. Only their era or area downloads them. They need no manifest,
// so the download starts here, before the manifest read.
const historyModules = ERA.id === '1884' ? early(Promise.all([import('./eras/history-ground'), import('./eras/history-approaches'), import('./eras/history-scene'), import('./eras/era-road-restore')])) : null;
const canalModule = ERA.modern && AREA.canal ? early(import('./canal')) : null;
// So have the features that only some starts build. Each gate here is the gate of the line below that builds the feature.
// The observed looks are one chunk for each area. ?looks=0 reads them too: a building that is gone is never solid.
const looksPacks = import.meta.glob<AreaPropertyLooks>('./property-looks/*.json', { import: 'default' });
const loadLooks = ERA.modern ? looksPacks[`./property-looks/${AREA.id}.json`] : undefined;
const looksChunk = loadLooks ? early(loadLooks()) : null;
const firedChunk = firedMode ? early(import('./fired')) : null;
const dailyChunk = DAILY ? early(import('./daily')) : null;
const bossChunk = bossEnabled(firedMode, ERA.modern, params, !!DAILY) ? early(import('./boss')) : null;
const rideAlongChunk = !firedMode && AREA.route && rideAlongEnabled(gameMode === 'mail', ERA.modern, SITE.brand === 'just', params) ? early(import('./ride-along')) : null;
const santaDate = santaSeasonDate(weather.date, params, isTestVisit(params), atlanticDate(new Date()));
const santaChunk = santaEnabled(firedMode, ERA.modern, params, santaDate, !!DAILY) ? early(import('./santa')) : null;
const aiDriverChunk = !tourConfig && driverEnabled(AREA.id, ERA.modern, params, import.meta.env.DEV) ? early(import('./point-tupper-driver')) : null;
// The pack index needs no manifest either. It never rejects (store.ts), and the line below still waits for it.
const storeRead = early(initStore(base));
const manifest = await loadAreaManifest<Manifest>(AREA, base).catch(error => {
  resolveSidewalkMid?.(undefined);
  resolveReeves?.(null);
  if (__PUBLIC_APP__ && error instanceof Error && error.name === 'GameUpdateRequired') return new Promise<never>(() => {});
  return showAreaScreen(error instanceof Error ? error.message : String(error));
});
resolveSidewalkMid?.(manifest.mid);
if (__PUBLIC_APP__) offlinePlay(document.getElementById('settings'), document.getElementById('startOver'), offlinePageKey, AREA.id, SITE.brand === 'just', localJust);
const getJson = async (name: string) => (await fetch(`${base}/${name}`)).json();
await storeRead.take();
// Every boot read below needs only the manifest, so all start now, under the same conditions as before. Each line that used
// to start its read now waits for it there (boot-tasks.ts), so the build order and the failures stay as they were.
const landmarksRead = AREA.landmarks ? early(getJson('landmarks.json')) : null;
const buildingsRead = manifest.buildings ? early(fetch(`${base}/${manifest.buildings.file}`).then(r => r.text())) : null;
const civicPacks = __PUBLIC_APP__
  ? Object.fromEntries(AREAS.map(area => [`./civics/${area.id}.json`, async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}${area.base}/civics.json`, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Error('No civic index');
    return response.json() as Promise<CivicPack>;
  }]))
  : import.meta.glob<CivicPack>('./civics/*.json', { import: 'default' });
const localCivics = ERA.modern ? loadCivics(civicPacks, AREA.id, manifest.village) : null;
// Start the active area's corrections with the other land reads. A clean build has no matching files.
const foundationPacks = import.meta.glob<unknown>(
  ['../../data/baked/terrain/building-foundations.json', '../../data/baked/areas/*/building-foundations.json'],
  { import: 'default' },
);
const loadFoundations = ERA.modern && buildingsRead
  ? foundationPacks[`../../data/baked/${AREA.base}/building-foundations.json`]
  : undefined;
const foundationsRead = loadFoundations ? early(loadFoundations().catch(() => undefined)) : null;
const stylesRead = ERA.modern && manifest.buildingStyles ? early(getJson(manifest.buildingStyles.file)) : null;
const pavedRead = ERA.modern && params.get('paved') !== '0' && (!!manifest.paved || params.get('paved') === '1') ? early(readFile(base, 'paved/index.json')) : null;
const cemeteryEntry = (manifest as Manifest & { cemeteries?: { file: string } }).cemeteries;
const cemeteriesRead = ERA.modern && cemeteryEntry ? early(getJson(cemeteryEntry.file)) : null;
const stockpilesRead = ERA.modern && manifest.stockpiles ? early(getJson(manifest.stockpiles.file)) : null;
// The brook file has two readers: the brooks (unless ?brooks=0) and the 1884 land, which reads it even with ?brooks=0.
const wantBrooks = params.get('brooks') !== '0';
const historyLand = ERA.id === '1884';
const streamUses = +wantBrooks + +historyLand;
const streamsRead = manifest.streams && streamUses ? early(getJson(manifest.streams.file), streamUses) : null;
const roadsRead = manifest.roads ? early(getJson(manifest.roads.file).then(data => {
  if (resolveReeves && !Array.isArray(data?.roads)) throw new TypeError('Missing roads array');
  resolveReeves?.(data.roads.some((r: { correction?: string }) => r.correction === 'width:Reeves Street'));
  return data;
}).catch(error => { resolveReeves?.(null); throw error; })) : null;
if (!roadsRead) resolveReeves?.(null);
const propsRead = ERA.modern && manifest.props ? early(getJson(manifest.props.file)) : null;
// The ground classes (modern land only); the terrain reads them through this read (terrain.ts readGroundCover).
const groundEntry = manifest.cover.ground;
const groundRead = ERA.modern && groundEntry?.version === 1 ? early(fetch(`${base}/${groundEntry.file}`).then(response => {
  if (!response.ok) throw Error('Ground classes unavailable');
  return response.arrayBuffer();
})) : null;
// The area code chunks start here too, each under the same gate as the line below that waits for it. They need no more
// than the manifest, and their top levels only set up constants, so they all download together instead of one by one.
const quarryChunk = AREA.quarry ? early(import('./quarry-feature')) : null;
const maryvilleChunk = ERA.modern && AREA.maryville && params.get('maryville') !== '0' ? early(import('./maryville-store')) : null;
const depotChunk = depotEnabled(AREA.depot, ERA.modern, params) ? early(import('./depot')) : null;
const depotInteriorParam = params.get('interior');
const depotRoomChunk = ((depotChunk && SITE.brand !== 'just') || depotInteriorParam === 'depot-loading' || depotInteriorParam === 'depot-interrogation' || depotInteriorParam === 'boss-looks') ? early(import('./interior-depot')) : null;
const counterRoomChunk = counterEnabled(AREA.id, ERA.modern, SITE.brand, mailMode, params) ? early(import('./interior-judique-counter')) : null;
const airportChunk = ERA.modern && AREA.airport && params.get('airport') !== '0' ? early(import('./airport')) : null;
const pavedChunk = pavedRead ? early(import('./paved')) : null;
const christmasChunk = christmasSettings.active && ERA.modern
  ? early(Promise.all([import('./christmas/car'), import('./christmas/display-builder'), import('./christmas/gallery'), import('./christmas/depot-decor'), import('./christmas/bull')])) : null;
const weatherActive = ERA.modern && !lightStudy.active && !DAILY;
const dynamicWeather = weatherActive && weather.live;
let activeWeatherAreaId = AREA.id;
let liveReading: LiveWeatherReading | null = dynamicWeather ? readCachedLiveWeather(Date.now(), undefined, LIVE_WEATHER_TTL_MS, AREA.id) : null;
const initialMood = liveReading ? liveReading.mood : weather.mood;
const initialRain = liveReading ? liveReading.rain : weather.rain;
const calendarWinter = weatherActive && winterCover(weather);
const monthNumber = +weather.date.slice(5, 7) || 10;
const initialLiveForecast = dynamicWeather
  ? resolveRoadCondition(liveReading ? weatherInputFromLive(liveReading, calendarWinter) : weatherInputFromFallback(initialMood, initialRain, calendarWinter, monthNumber))
  : null;
const winter = !dynamicWeather && calendarWinter;
const falling = weatherActive && (initialMood === 'rain' || initialMood === 'snow') ? initialMood : null;
const initialPrecipAmount = liveReading
  ? liveReading.precipAmount
  : falling === 'rain' ? rainAmount(initialRain) : falling === 'snow' ? 1 : 0;
const wetness = falling === 'rain' ? rainAmount(initialRain) : 0;
const grassEnabled = !LOW && !winter && ART_SHAPES.grass !== false;
const grassChunk = grassEnabled ? early(import('./grass')) : null;
const ptInfrastructureChunk = ERA.modern && AREA.ptInfrastructure && !LOW
  ? early(Promise.all([import('./pt-infrastructure'), import('./pt-infrastructure-source')])) : null;
const ptIndustryChunk = ERA.modern && AREA.ptInfrastructure && params.get('ptIndustry') !== '0'
  ? early(import('./pt-industry')) : null;
const churchChunk = ERA.modern && AREA.church && params.get('church') !== '0' ? early(import('./church')) : null;
const churchRoomChunk = churchChunk ? early(import('./interior-church')) : null;
const churchParcelChunk = ERA.modern && AREA.church && !droneVehicle && !crashMode ? early(import('./church-parcel')) : null;
const villageChunk = ERA.modern && AREA.judiqueVillage && params.get('village') !== '0' ? early(import('./judique-village')) : null;
const judiqueHighwayChunk = ERA.modern && AREA.id === 'judique' ? early(import('./judique-highway')) : null;
const hawkesburyChunk = ERA.modern && AREA.hawkesbury && params.get('hawkesbury') !== '0' ? early(import('./port-hawkesbury')) : null;
const hawkesburySiteChunk = hawkesburyChunk ? early(import('./port-hawkesbury-site')) : null;
const parkChunk = ERA.modern && AREA.hawkesbury && params.get('waterfrontPark') !== '0' ? early(import('./waterfront-park')) : null;
const postOfficeChunk = ERA.modern && AREA.hawkesbury && params.get('hawkesbury') !== '0' && params.get('postOffice') !== '0' ? early(import('./ph-post-office')) : null;
const creignishHallChunk = ERA.modern && AREA.id === 'cansocauseway' ? early(import('./creignish-hall')) : null;
// Granville Green's outdoor stage on the Port Hawkesbury waterfront. ?granville=0 leaves the surveyed box.
const granvilleGreenChunk = ERA.modern && AREA.hawkesbury && params.get('granville') !== '0' ? early(import('./granville-green')) : null;
const futurePortHastings = isFuturePortHastings(AREA.id, ERA.modern, mailMode, params);
const futureInterchangeChunk = futurePortHastings ? early(import('./port-hastings-future')) : null;
const futureRulesChunk = futurePortHastings ? early(import('./port-hastings-future-rules')) : null;
const mabouMainChunk = ERA.modern && AREA.mabouMain && params.get('mabou') !== '0' ? early(import('./mabou-main')) : null;
// Almost every start can smash things: these small parts load beside the land, not after it.
const smashChunk = smashEligible ? early(Promise.all([
  import('./gameplay/crash-drive'), import('./gameplay/smash-session'), import('./areas/crash-sites'), import('./areas/roadside-damage'), import('./areas/rail-breaks'),
])) : null;
// The stunt park stands in the works yard's field.
const testParkChunk = AREA.worksYard ? early(import('./stunt-test-park')) : null;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const hud = document.getElementById('hud')!;
const bare = params.get('hud') === '0';
const noHud = bare || !!tourConfig;
// The aerial map is Just Drive's, behind the MAP button (bigMap below).
const aerialChunk = SITE.brand === 'just' && !mailMode && !noHud && ERA.modern ? early(import('./aerial-map')) : null;
if (canCrash && !noHud) crashSetting(crashMode);
if (noHud) for (const id of ['hud', 'credit', 'gear', 'touch', 'mailButton', 'mailScore', 'shiftHud', 'cameraButton', 'endShift', 'stopHint', 'photoTag', 'photoFlash']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }

if (touchDevice) noZoom();   // two quick taps on a button must not zoom the page (no-zoom.ts)
// Phone mode trades detail for speed (first measured on an iPhone 12: 20 fps before this mode existed).
// ?q=low or ?q=high forces it either way.
// A desktop can choose it too, for a slow computer (the "Low detail" switch in the settings panel: detail.ts).
// Saved touch full detail is guarded by an early start mark (touch-quality.ts).
// The logarithmic depth buffer keeps far shores clean but makes every pixel cost more, so phone mode goes without it.
quality.watch(canvas);
if (FINISH.mode && FINISH.low !== LOW) console.warn('finish: the choice was made for another detail', FINISH.low, LOW);
if (FINISH.clouds) cloudReflections();
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW && FINISH.canvasSamples, logarithmicDepthBuffer: !LOW, powerPreference: 'high-performance' });
// Phones have many pixels and less power. On a desktop the player chooses how sharp the picture is (picture.ts).
// A picture run (hud=0) is drawn at full sharpness, and ?res=<ratio> pins any value: so pictures and frame rate
// measurements can be compared with each other.
const askedRatio = Number(params.get('res'));
const chosenPicture = (!LOW || touchDevice) && !noHud && !(askedRatio > 0);
// A first-visit measurement that ends under 30 frames a second, at whatever choice, points the player at Low detail.
const picture = chosenPicture ? pictureSetting(renderer, document.getElementById('settings'), document.getElementById('startOver'),
  (choice, rate) => { if (rate < 30) detail?.nudge(rate); }, touchDevice, touchDevice && LOW) : null;
const detail = !noHud ? detailSetting(renderer.getContext(), document.getElementById('settings'), document.getElementById('startOver'), LOW, undefined, touchDevice, quality.writable, quality.chosen) : null;
if (!noHud && FINISH.offered && !LOW && !touchDevice) finishSetting(document.getElementById('settings'), document.getElementById('startOver'), FINISH.mode !== null);
if (!noHud && !mailMode && ART_PAGE && (ART_OFFERED || ART)) artStyleSetting(document.getElementById('settings'), document.getElementById('startOver'), ART, touchDevice);
if (!noHud) quality.notice(document.getElementById('settings'));
if (!picture) renderer.setPixelRatio(askedRatio > 0 ? Math.min(askedRatio, 3) : Math.min(devicePixelRatio, LOW ? 1.35 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;
// An art style (art-style-choice.ts) rewrites the shaders, so it must be here before the first material compiles.
// If its file does not arrive, the page loads once more in today's look; the saved choice stays for the next visit.
const artFinish = ART ? await import('./art-style').then(m => m.installArtStyle(ART!, renderer, () => shared as unknown as ArtLight, LOW), artStyleFailed) : null;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(51, 1, LOW ? 0.45 : 0.3, LOW ? 150000 : 400000);
camera.rotation.order = 'YXZ';

const { lat, lon } = AREA.fixedSun ? { lat: LAT, lon: LON } : utm20ToLatLon(...manifest.village);
const sun = sunAngles(when, lat, lon);
if (!mailMode && !bare) lightStudyUI(lightStudy, when, lat, lon, () => ({ e: vehicle.x + manifest.village[0], n: manifest.village[1] - vehicle.z, heading: THREE.MathUtils.radToDeg(vehicle.heading) }));
// A clock that was chosen (the light study's, or the player's own date or time) may put the sun below the horizon.
// It then gets the night look; a tool view with only `hour` keeps the old light.
const chosenClock = lightStudy.active || weather.chosen;
const sunDir = directionFromAngles(sun.az, studyLightingElevation(sun.el, chosenClock));
// Low sun is warmer and weaker; the sky fill grows in share as the sun drops.
function solarColors(low: number, night: ReturnType<typeof nightPalette>) {
  const sunColor = new THREE.Color().setRGB(1.0, 0.62 + 0.3 * low, 0.36 + 0.5 * low).multiplyScalar(2.2 + 2.3 * low);
  const skyColor = new THREE.Color().setRGB(0.30, 0.44, 0.72).multiplyScalar(0.55 + 0.5 * low);
  const fogColor = new THREE.Color().setRGB(0.62, 0.66, 0.72).multiplyScalar(0.75 + 0.35 * low);
  if (night) { sunColor.multiplyScalar(night.sunScale); skyColor.setRGB(...night.sky); fogColor.setRGB(...night.fog); }
  return { sunColor, skyColor, fogColor };
}
const low = THREE.MathUtils.clamp(sun.el / 35, 0, 1);
// The night of a chosen clock (night-rules.ts). On every other page this is null and none of the night is built.
const nightLook = nightPalette(sun.el, chosenClock);
const { sunColor, skyColor, fogColor } = solarColors(low, nightLook);
const baseSunColor = sunColor.clone(), baseSkyColor = skyColor.clone(), baseFogColor = fogColor.clone();
const baseNightStars = nightLook?.stars ?? 0, baseNightWarm = nightLook?.warm ?? 0, baseNightPink = nightLook?.pink ?? 0;
let churchParcel: ChurchParcelMission | null = null;
let bullPaint: BullPaintTrigger | null = null;
let driveIn: DriveIn | null = null;
const driveIns = new Map<string, DriveIn>();
const driveInLoading = new Set<string>();
const driveInFailed = new Set<string>();
let driveInExposed = false;
// At a looping drive-in the film may start before the radio has loaded its playlists.
let driveInTune: { owner: string; apply: (radio: Radio) => void } | null = null;
function stopAllDriveIns(reason = ''): void {
  for (const cinema of driveIns.values()) {
    if (cinema.playing) cinema.stopFilm(reason);
  }
}
function exitAllDriveInViews(): void {
  for (const cinema of driveIns.values()) {
    if (cinema.screenView) cinema.setScreenView(false);
  }
}
function maybeLoadDriveIn(): void {
  if (!driveInSites.length) return;
  if (!driveInExposed && import.meta.env.DEV) {
    driveInExposed = true;
    expose({ get driveIn() { return driveIn; } }, false);
  }
  for (const s of driveInSites) {
    const id = s.spec.id;
    if (driveIns.has(id) || driveInLoading.has(id) || driveInFailed.has(id)) continue;
    if (driveInDistance(s.spec, manifest.village, camera.position.x, camera.position.z) > DRIVE_IN_BUILD_RANGE
      && driveInDistance(s.spec, manifest.village, vehicle.x, vehicle.z) > DRIVE_IN_BUILD_RANGE) continue;
    driveInLoading.add(id);
    void import('./drive-in').then(({ DriveIn: DriveInClass }) => {
      const cinema = new DriveInClass({
        site: s,
        terrain,
        brand: SITE.brand === 'just' ? 'just' : 'mail',
        videoBase: `${import.meta.env.BASE_URL}video`,
        night: !!nightLook,
        onPlaybackChange: () => {
          const anyPlaying = [...driveIns.values()].some(d => d.playing);
          radio?.setExternalHold(anyPlaying);
        },
        onExternalTune: (tune, onClick) => {
          if (tune) {
            driveInTune = { owner: id, apply: r => r.setExternalTune(tune, onClick) };
            if (radio) driveInTune.apply(radio);
          } else if (driveInTune?.owner === id) {
            driveInTune = null;
            radio?.setExternalTune(null);
          }
        },
        onExitScreenView: () => { camReady = false; },
      });
      driveIns.set(id, cinema);
      scene.add(cinema.group);
      if (!driveIn) driveIn = cinema;
    }).catch(err => {
      driveInFailed.add(id);
      driveInLoading.delete(id);
      console.warn('drive-in: module failed to load', id, err);
    });
  }
}
let cattleRustling: CattleRustling | null = null;
// Drive around: Apply keeps the player's place, as the light study does. A mail shift starts its day again unless carrying the mountain church parcel.
const weatherPanel = !noHud && !lightStudy.active
  ? weatherUI(weather, mailMode
      ? () => (churchParcel?.active ? { e: vehicle.x + manifest.village[0], n: manifest.village[1] - vehicle.z, heading: THREE.MathUtils.radToDeg(vehicle.heading) } : { e: NaN, n: NaN, heading: NaN })
      : () => ({ e: vehicle.x + manifest.village[0], n: manifest.village[1] - vehicle.z, heading: THREE.MathUtils.radToDeg(vehicle.heading) }), weatherActive,
      dynamicWeather ? formatLiveWeatherSummary(liveReading, weatherClock(weather), !liveReading, AREA.name) : '', AREA.name)
  : null;
// A weather mood changes numbers the light already has. Clear gives null: nothing below runs and the frame is as before.
const mood = lightStudy.active || (!weatherActive && (initialMood === 'rain' || initialMood === 'snow'))
  ? null : moodLook(initialMood, initialRain);
if (mood) {
  // Thick haze takes the low sun's colour and dims with it; without this, far hills stand pale against a dusk sky.
  const dusk = mood.dusk * (1 - low) * (1 - (nightLook?.level ?? 0));
  fogColor.lerp(new THREE.Color().setRGB(1.0, 0.62 + 0.3 * low, 0.36 + 0.5 * low).multiplyScalar(fogColor.r), 0.5 * dusk).multiplyScalar(1 - 0.38 * dusk);
  sunColor.multiplyScalar(mood.sun); skyColor.lerp(fogColor, mood.flat);
  // Cloud hides the dusk bands as it hides the stars.
  if (nightLook) { nightLook.stars *= mood.stars; nightLook.warm *= 1 - mood.flat; nightLook.pink *= 1 - mood.flat; }
}
// Clear-day maritime air: cool skylight on nearby slopes and more extinction across the harbour.
const coastalAir = astra === 'coastal-air' && sun.el > 0 && !nightLook && !lightStudy.active && !mood;
if (coastalAir) {
  skyColor.setRGB(0.38, 0.54, 0.76).multiplyScalar(0.55 + 0.5 * low);
  fogColor.setRGB(0.52, 0.67, 0.79).multiplyScalar(0.75 + 0.35 * low);
}
const nightShading = nightLook ? new NightShading(nightLook, LOW) : null;
// Port Hawkesbury has a lamp on almost every street: one map holds their light on the ground (street-lights.ts).
if (AREA.id === 'pointtupper' && ERA.modern) nightShading?.expectTown();

const shared: Record<string, THREE.IUniform> = {
  sunDir: { value: sunDir }, sunColor: { value: sunColor }, skyColor: { value: skyColor }, fogColor: { value: fogColor },
  fogDensity: { value: mood?.haze ?? (coastalAir ? 0.000115 : CLEAR_HAZE) }, seaLevel: { value: SEA_LEVEL }, time: { value: 0 },
  gulfTint: { value: AREA.gulfTint },
  farExag: { value: EXAG }, farCurveOn: { value: 0 },
  tallViewport: { value: new THREE.Vector2(1920,1080) },
  tallPixelRatio: { value: 1 },
};
if (dynamicWeather) {
  shared.winterCover = { value: initialLiveForecast!.winterCover };
  shared.roadSnow = { value: new THREE.Vector3(initialLiveForecast!.highwayRoadSnow, initialLiveForecast!.pavedRoadSnow, initialLiveForecast!.gravelRoadSnow) };
  shared.rainWet = { value: initialLiveForecast!.rainWet };
} else {
  if (winter) {
    shared.winterCover = { value: 1 };
    shared.roadSnow = { value: new THREE.Vector3(0, 0, 0) };
  }
  if (wetness) shared.rainWet = { value: wetness };
}
artFinish?.air(scene);   // a style's fog, snow and night reach trees, cars and houses
let precipitationMesh = falling ? precipitation(falling, initialPrecipAmount, LOW, shared.time, shared.skyColor, dynamicWeather) : null;
if (precipitationMesh && liveReading) {
  const w = windVector(liveReading.windKmh, liveReading.windDirDeg);
  updatePrecipitation(precipitationMesh, falling, initialPrecipAmount, LOW, w.x, w.z);
}
if (precipitationMesh) scene.add(precipitationMesh);
if (import.meta.env.DEV) expose({ get precipitationMesh() { return precipitationMesh; } }, false);
if (nightShading) Object.assign(shared, nightShading.uniforms);   // before the terrain: every land material spreads them

const sky = new Sky();
sky.scale.setScalar(300000);
const daySkyMaterial = sky.material;
const su = daySkyMaterial.uniforms;
su.turbidity.value = 5.5; su.rayleigh.value = 1.7; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.82;
if (coastalAir) {
  su.turbidity.value = 3.4; su.rayleigh.value = 2.25; su.mieCoefficient.value = 0.0038;
}
su.sunPosition.value.copy(sunDir);
if (mood) { su.turbidity.value = mood.turbidity; su.rayleigh.value = mood.rayleigh; su.mieCoefficient.value = mood.mie; su.mieDirectionalG.value = mood.glow; }
scene.add(sky);

const sea = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(
  new THREE.PlaneGeometry(600000, 600000).rotateX(-Math.PI / 2),
  new THREE.ShaderMaterial({ vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, defines: LOW ? { LOW: 1 } : { SEA_WATER: 1 }, uniforms: shared }));
// WaterReflections swaps the mesh material; retain the original colour target.
const seaColour = sea.material;
sea.name = 'near-sea';
sea.position.y = SEA_LEVEL;
sea.frustumCulled = false;
if (LOW) {
  // Without the fine depth buffer the sea and the sea floor would flicker far away. So the sea is painted first,
  // as a backdrop, and the land leaves out everything below sea level.
  sky.renderOrder = -2;
  sea.renderOrder = -1;
  seaColour.depthTest = false;
  seaColour.depthWrite = false;
}
scene.add(sea);

const landmarkList = landmarksRead ? await landmarksRead.take() : [];
const clear = landmarkList.map((lm: { footprint: [number, number][] }) => {
  const xs = lm.footprint.map((p) => p[0] - manifest.village[0]), zs = lm.footprint.map((p) => manifest.village[1] - p[1]);
  return [Math.min(...xs) - 4, Math.min(...zs) - 4, Math.max(...xs) + 4, Math.max(...zs) + 4];
});
// The works yard on Highway 19: its own model replaces the measured boxes there, unless the owners said no.
const yardSite = AREA.worksYard ? new YardSite(manifest.village, yardMode(params)) : null;
// the Red Roof by the Brook house on Old Chisholm Mill Road (Judique): newer than the land survey, so it is modelled by hand.
const homeSite = AREA.home && params.get('home') !== '0' ? new HomeSite(manifest.village) : null;
const quarryFeature = AREA.quarry ? await quarryChunk!.take().then(feature => feature.load()).catch(() => showAreaScreen('The park could not load. Retry or choose another area.', true)) : null;
// In the published build each import() is a file of its own. A deploy during a start can remove the old file: show Retry.
const partFailed = (error: unknown) => { console.warn('Area part unavailable', error); return showAreaScreen('Part of this area could not load. Retry or choose another area.', true); };
const quarrySite = quarryFeature && params.get('quarry') !== '0' ? new quarryFeature.QuarrySite(manifest.village) : null;
const churchSite = ERA.modern && AREA.church && params.get('church') !== '0' ? new ChurchSite(manifest.village) : null;
// The heart of Judique on Highway 19 (stone church, music centre, community centre, store, garage): built by hand from
// the dash cam brief. ?village=0 leaves the surveyed boxes.
const villageSite = ERA.modern && AREA.judiqueVillage && params.get('village') !== '0' ? new JudiqueVillageSite(manifest.village) : null;
// Port Hawkesbury (the hardware store front, the dealers, the gas bars, the corner garage, the big lots' furniture): built by
// hand from the dash cam brief. ?hawkesbury=0 leaves the surveyed boxes and bare lots.
const hawkesburyPart = hawkesburySiteChunk ? await hawkesburySiteChunk!.take().catch(partFailed) : null;
const hawkesburySite = ERA.modern && AREA.hawkesbury && params.get('hawkesbury') !== '0' ? new hawkesburyPart!.PortHawkesburySite(manifest.village) : null;
// The old store and tractor yard at Maryville Station Road. ?maryville=0 leaves the surveyed land.
const maryvilleFeature = ERA.modern && AREA.maryville && params.get('maryville') !== '0'
  ? await maryvilleChunk!.take().catch(partFailed) : null;
const maryvilleSite = maryvilleFeature ? new maryvilleFeature.MaryvilleStoreSite(manifest.village) : null;
// The invented Port Hood Mail Depot on Highway 19. ?depot=0 leaves the surveyed land.
const depotFeature = depotChunk ? await depotChunk!.take().catch(partFailed) : null;
const depotSite = depotFeature ? new depotFeature.DepotSite(manifest.village) : null;
// Read only behind `futurePortHastings`, which is also what loads them.
const futureRules = futureRulesChunk ? await futureRulesChunk!.take().catch(partFailed) : null;
const { FUTURE_PH, futureFilterBuildings, futurePortHastingsPlaces, futureRoadOverrides } = futureRules ?? {} as typeof import('./port-hastings-future-rules');
let mappedBuildings: Building[] = [];
let includeHemlock = false;
let littleMabouArt: ReturnType<typeof littleMabouBuildingArt> | undefined;
// Mabou's main street (the grocery, the post office building and its memorial lawn, the hall, the gas station, the junction
// group, the pub, the bank branch, lamp posts, sidewalk, string lights): built by hand from the dash cam brief. The boxes
// it replaces leave the drawing only; they stay properties. ?mabou=0 leaves the surveyed boxes.
const mabouSite = ERA.modern && AREA.mabouMain && params.get('mabou') !== '0' ? new MabouMainSite(manifest.village) : null;
const surveyedBuildings: Building[] | null = buildingsRead ? await buildingsRead.take().then(async (source: string) => {
  const data: { buildings: Building[] } = JSON.parse(source);
  await applyBuildingFoundations(data.buildings, source, await foundationsRead?.take());
  // Replace the false house before choosing properties, mail and
  // collision boxes. Keep the raw survey for the foundation checksum.
  if (ERA.modern && AREA.id==='pointtupper' && params.get('waterTowers')!=='0') {
    const old=hemlockSite(data.buildings);
    if(old) {
      data.buildings=data.buildings.filter(b=>b!==old);
      includeHemlock=true;
    }
  }
  mappedBuildings = data.buildings;
  // Little Mabou Road's two homes (Port Hood pack only); the area's other sites still run on the result.
  if (ERA.modern && AREA.id === 'porthood') littleMabouArt = littleMabouBuildingArt(data.buildings);
  const base = littleMabouArt?.buildings ?? data.buildings;
  const list = homeSite ? Home.buildings(base, homeSite, manifest.village) : yardSite ? Yard.buildings(base, yardSite, manifest.village) : base;
  const kept = churchSite ? churchSite.buildings(list) : list;
  const placed = villageSite ? villageSite.buildings(kept) : kept;
  const ph = hawkesburySite ? hawkesburySite.fitRoofs(hawkesburySite.buildings(placed)) : placed;
  const cleaned = (AREA.id === 'cansocauseway' || AREA.id === 'pointtupper') && ERA.modern ? filterCanalLockBuildings(ph) : ph;
  const po = postOfficeChunk ? postOfficeReplaceBuildings(cleaned) : cleaned;
  const ch = creignishHallChunk ? creignishHallReplaceBuildings(po) : po;
  const gg = granvilleGreenChunk ? granvilleGreenReplaceBuildings(ch) : ch;
  return futurePortHastings ? futureFilterBuildings(gg) : gg; }) : null;
const postOfficeReplaced = postOfficeChunk ? postOfficeReplacedIds(mappedBuildings) : new Set<number>();
const creignishHallReplaced = creignishHallChunk ? creignishHallReplacedIds(mappedBuildings) : new Set<number>();
const granvilleGreenReplaced = granvilleGreenChunk ? granvilleGreenReplacedIds(mappedBuildings) : new Set<number>();
const bakedBuildingStyles = stylesRead
  ? await stylesRead.take().then(readBuildingStyles)
    .catch((e: unknown) => { console.warn('building styles', e); return undefined; })
  : undefined;
// Observed building looks (?looks=0 disables for before/after comparison).
// Buildings marked `gone: true` leave no mesh, collision, light, lawn, yard prop, rut, roof animal or service drop.
// Buildings whose look sets `kind` carry that kind into `properties`, so mail, lawns,
// lawn ruts, ?lawn=, yard props, lot props, relief, tour scoring and animals all follow the look.
const looksPack = looksChunk ? await looksChunk!.take().catch(partFailed) : null;
if (looksPack) registerPropertyLooks(AREA.id, looksPack);
const propertyLooks = ERA.modern && params.get('looks') !== '0' && surveyedBuildings
  ? applyPropertyLooks(AREA.id, surveyedBuildings, bakedBuildingStyles) : null;
const goneIds = propertyLooks?.goneIds ?? new Set<number>();
const preGoneProperties = buildingSites(surveyedBuildings ?? []);
const surveyedActive: Building[] | null = surveyedBuildings ? filterGoneBuildings(surveyedBuildings, goneIds) : surveyedBuildings;
const buildingList: Building[] | null = propertyLooks ? propertyLooks.buildings : surveyedActive;
// One house at the end of Beaton Road is built by hand, with a dog on its porch (Mabou today). ?porch=0 leaves the surveyed box.
const porchBox = ERA.modern && AREA.porch && params.get('porch') !== '0' && surveyedActive ? PorchSite.find(surveyedActive) : null;
const porchSite = porchBox ? new PorchSite(porchBox, manifest.village) : null;
// One house on D.R.'s Lane (Judique) is built by hand with its yard. ?drlane=0 leaves the surveyed box.
const drLaneBox = ERA.modern && AREA.drLane && params.get('drlane') !== '0' && surveyedActive ? DrLaneSite.find(surveyedActive) : null;
const drLaneSite = drLaneBox ? new DrLaneSite(drLaneBox, manifest.village) : null;
const drLaneChunk = drLaneBox ? early(import('./drlane-house')) : null;
// A house on Prince Street, Port Hawkesbury, is built by hand with its yard. ?prince=0 leaves the surveyed box.
const princeBox = ERA.modern && AREA.prince && params.get('prince') !== '0' && surveyedActive ? PrinceSite.find(surveyedActive) : null;
const princeSite = princeBox ? new PrinceSite(princeBox, manifest.village) : null;
const princeChunk = princeBox ? early(import('./prince-house')) : null;
// A house on Blackstone Road (Mabou) is built by hand with its outbuildings and yard. ?blackstone=0 leaves the surveyed box.
const blackstoneBox = ERA.modern && AREA.blackstone && params.get('blackstone') !== '0' && surveyedActive ? BlackstoneSite.find(surveyedActive) : null;
const blackstoneSite = blackstoneBox ? new BlackstoneSite(blackstoneBox, manifest.village) : null;
const blackstoneChunk = blackstoneBox ? early(import('./blackstone-house')) : null;
// Brook Village store and St. John the Baptist Church on Highway 252 (Mabou). ?brookvillage=0 leaves the surveyed boxes.
const brookVillageBoxes = ERA.modern && AREA.brookVillage && params.get('brookvillage') !== '0' && surveyedActive ? BrookVillageSite.find(surveyedActive) : null;
const brookVillageSite = brookVillageBoxes ? new BrookVillageSite(brookVillageBoxes, manifest.village) : null;
const brookVillageChunk = brookVillageBoxes ? early(import('./brook-village')) : null;
// The Port Hood service station and gas bar at High Road and Dunmore Road. ?porthoodgas=0 leaves the surveyed box.
const portHoodGasBox = ERA.modern && AREA.portHoodGas && params.get('porthoodgas') !== '0' && surveyedActive ? PortHoodGasSite.find(surveyedActive) : null;
const portHoodGasSite = portHoodGasBox ? new PortHoodGasSite(portHoodGasBox, manifest.village) : null;
const portHoodGasChunk = portHoodGasBox ? early(import('./porthood-gas')) : null;
const drawnBuildings = buildingList ? drawnWithout(buildingList, porchBox, drLaneBox, princeBox, blackstoneBox, brookVillageBoxes?.store ?? null, brookVillageBoxes?.church ?? null, portHoodGasBox) : buildingList;
const looksDrawn = villageSite && drawnBuildings ? villageSite.buildings(drawnBuildings, true) : drawnBuildings;
const wharfArt = ERA.modern && AREA.fishing && looksDrawn ? wharfBuildingArt(looksDrawn) : null;
// Baxters Cove harbour and the Highway 19 end of its road (Judique, 21 Nov dash cam): the drawing only.
const coveArt = ERA.modern && AREA.id === 'judique' && looksDrawn ? baxtersCoveBuildingArt(looksDrawn) : null;
const looksBuildings = wharfArt?.buildings ?? coveArt?.buildings ?? looksDrawn;
const roadData = roadsRead ? await roadsRead.take() : { roads: [] };
const looksMergedStyles = propertyLooks || littleMabouArt || wharfArt || coveArt
  ? { ...bakedBuildingStyles, ...propertyLooks?.styles, ...littleMabouArt?.styles, ...wharfArt?.styles, ...coveArt?.styles } : bakedBuildingStyles;
const protectedSharedIds = new Set<string>([
  ...Object.keys(propertyLooks?.styles ?? {}),
  ...Object.keys(littleMabouArt?.styles ?? {}),
  ...Object.keys(wharfArt?.styles ?? {}),
  ...Object.keys(coveArt?.styles ?? {}),
]);
const sharedBuildings = ERA.modern && looksBuildings
  ? harmonizeSharedBuildings(looksBuildings, looksMergedStyles, roadData.roads, protectedSharedIds) : null;
const resolvedBuildingStyles: Readonly<Record<string, import('./buildings').BuildingStyle>> = (sharedBuildings?.styles ?? looksMergedStyles) ?? {};
const buildingStyles = buildingAppearance(astra, LOW, sunDir, sharedBuildings?.styles ?? looksMergedStyles);
const sceneryBuildings = sharedBuildings?.buildings ?? looksBuildings;
// A building drawn from wings is still one property, at its place from before the split. Everything that counts
// houses, customers or complaints reads this list; only the drawing (and the roof animals) reads the wings.
const properties = buildingSites(buildingList ?? []);
const novemberBuildings = ERA.modern && AREA.november
  ? new NovemberBuildings(AREA.id, properties, manifest.village, EXAG, SEA_LEVEL, LOW, !!shared.winterCover) : null;
const omitCanalBogus = (AREA.id === 'cansocauseway' || AREA.id === 'pointtupper') && ERA.modern;
const canalBogusGroups = omitCanalBogus
  ? new Set(mappedBuildings.filter(b => isBogusCanalLockBuilding(b)).map(b => b.buildingId ?? b.id))
  : new Set<number>();
const finalBuildings = novemberBuildings && AREA.hillside ? sceneryBuildings?.filter(b => !isHillsideBuilding(b)) : sceneryBuildings;
const christmasNightMix = nightLook ? Math.max(0.55, nightLook.level) : (sun.el < 6 ? 0.55 : 0);
const rawDrawnOrdinaryBuildings = finalBuildings ? (mabouSite ? mabouSite.drawn(finalBuildings) : finalBuildings) : null;
const shops = hawkesburySite && propertyLooks ? hawkesburySite.trades : undefined;
const ordinaryBuildings = shops && rawDrawnOrdinaryBuildings
  ? shops.complete(rawDrawnOrdinaryBuildings, roadData.roads, mappedBuildings) : rawDrawnOrdinaryBuildings;
const drawnOrdinaryBuildings = ordinaryBuildings && ERA.modern && (AREA.buildingSolids || smashEligible)
  ? clearBuildingsForRoads(ordinaryBuildings, manifest.village, mabouRoadOverrides(roadData.roads, ERA.modern, AREA.id))
  : ordinaryBuildings;
const crashSpans = smashEligible ? new Map<import('./buildings').Building, import('./buildings').BuildingRange>() : undefined;
const buildings = ERA.modern && drawnOrdinaryBuildings ? new Buildings(drawnOrdinaryBuildings,
  manifest.village, EXAG, SEA_LEVEL, buildingStyles, novemberBuildings?.drawing, shared.winterCover, crashSpans,
  LOW && AREA.id === 'pointtupper' ? 10 : undefined, shops?.fronts(drawnOrdinaryBuildings,LOW,EXAG)) : null;
const solidGoneIds = goneIds.size || !surveyedBuildings ? goneIds : goneBuildingIds(AREA.id, surveyedBuildings);
const buildingSolids = ERA.modern && (AREA.buildingSolids || smashEligible) && drawnOrdinaryBuildings
  ? new BuildingSolids(filterGoneBuildings(drawnOrdinaryBuildings, solidGoneIds), manifest.village) : null;
if (import.meta.env.DEV) expose({ buildingSolids }, false);
if (buildings) clear.push(...buildings.clear);
if (novemberBuildings) clear.push(...novemberBuildings.clear);
if (yardSite) clear.push(...yardSite.clear);
const fishingSite = AREA.fishing ? new FishingSite(manifest.village, EXAG, SEA_LEVEL) : null;
if (fishingSite) clear.push(...fishingSite.clear);
// One row per hand-built place (place.ts): its site from above, and how to build it once the land and roads are ready
// (below). The rows' order is the places list's order. A lazy row waits for its chunk, which started early, just before its build. The site
// lines stay apart: the building list reads four sites, the porch needs that list, and Maryville's module loads first.
// The home and the porch house take the car, not the clock, so their slots wrap them; the porch's slot also turns its
// dog and waits for it.
let porchDog = null as PorchDog | null;   // the porch's build seats it; the cast keeps tsc from narrowing it to null below
const lift = (metres: number) => (metres > SEA_LEVEL ? SEA_LEVEL + (metres - SEA_LEVEL) * EXAG : metres);
const placeRows = {
  home: placeRow(homeSite, site => new Home(site, terrain, lift),
    home => ({ group: home.group, resolveSolids: car => home.resolveSolids(car), update: (view, _now, car) => home.update(view, car) })),
  porch: placeRow(porchSite, site => { const porch = new PorchHouse(site, terrain, lift); porchDog = new PorchDog(LOW); porch.seat(porchDog.group); return porch; },
    porch => ({ group: porch.group, resolveSolids: car => porch.resolveSolids(car),
      update: (view, now, car, dt) => { porch.update(view, car); porchDog?.update(dt, car, now / 1000); },
      get waiting() { return porch.waiting || porchDog?.state === 'loading'; } })),
  church: lazyPlaceRow(churchSite, () => churchChunk!.take().catch(partFailed), (site, part) => new part.Church(site, terrain)),
  village: lazyPlaceRow(villageSite, () => villageChunk!.take().catch(partFailed), (site, part) => new part.JudiqueVillage(site, terrain, LOW, calendarWinter)),
  hawkesbury: lazyPlaceRow(hawkesburySite, () => hawkesburyChunk!.take().catch(partFailed), (site, part) => new part.PortHawkesbury(site, terrain, LOW,
    roads.roads.map(r => ({ halfWidth: r.halfWidth, pts: r.pts.map(([x, z]): [number, number] => [x + manifest.village[0], manifest.village[1] - z]) })), mappedBuildings, drawnOrdinaryBuildings ?? [])),
  mabouMain: lazyPlaceRow(mabouSite, () => mabouMainChunk!.take().catch(partFailed), (site, part) => new part.MabouMain(site, terrain, LOW, roads.roads)),
  maryville: placeRow(maryvilleSite, site => new maryvilleFeature!.MaryvilleStore(site, terrain, LOW)),
  drLane: lazyPlaceRow(drLaneSite, () => drLaneChunk!.take().catch(partFailed), (site, part) => new part.DrLaneHouse(site, terrain, lift, LOW)),
  depot: placeRow(depotSite, site => new depotFeature!.PortHoodDepot(site, terrain, LOW, SITE.brand === 'just')),
  prince: lazyPlaceRow(princeSite, () => princeChunk!.take().catch(partFailed), (site, part) => new part.PrinceHouse(site, terrain, lift, LOW)),
  blackstone: lazyPlaceRow(blackstoneSite, () => blackstoneChunk!.take().catch(partFailed), (site, part) => new part.BlackstoneHouse(site, terrain, lift, LOW)),
  brookVillage: lazyPlaceRow(brookVillageSite, () => brookVillageChunk!.take().catch(partFailed), (site, part) => new part.BrookVillage(site, terrain, lift, LOW)),
  portHoodGas: lazyPlaceRow(portHoodGasSite, () => portHoodGasChunk!.take().catch(partFailed), (site, part) => new part.PortHoodGas(site, terrain, lift, LOW)),
};
// Each site clears its surveyed land (Blackstone, Brook Village and Port Hood gas keep their original canopy-clear boxes so L5-L7 match
// the unreplaced baseline, and register their wider yard/lot clear boxes as tree-only plus L8 clearCanopy).
const placeSites = sitesOf(placeRows);
for (const site of Object.values(placeSites)) if (site && site !== blackstoneSite && site !== brookVillageSite && site !== portHoodGasSite) clear.push(...site.clear);
if (villageSite) clear.push(...villageSite.field);
if (blackstoneSite && blackstoneBox) clear.push(...clearBoxes(blackstoneBox, manifest.village, 2.5));
if (brookVillageSite && brookVillageBoxes) {
  clear.push(...clearBoxes(brookVillageBoxes.store, manifest.village, 2.5));
  clear.push(...clearBoxes(brookVillageBoxes.church, manifest.village, 2.5));
}
if (portHoodGasSite && portHoodGasBox) clear.push(...clearBoxes(portHoodGasBox, manifest.village, 2.5));
const postOfficeBoxes = postOfficeChunk ? postOfficeClear(manifest.village) : [];
if (postOfficeBoxes.length) clear.push(...postOfficeBoxes);
if (parkChunk) clear.push(...waterfrontParkClear(manifest.village));
if (creignishHallChunk) clear.push(...creignishHallClear(manifest.village));
if (granvilleGreenChunk) clear.push(...granvilleGreenClear(manifest.village));
if (quarrySite) clear.push(...quarrySite.clear);
// Modern Point Tupper only; airport=0 turns it off. Only then does the module (and its source extract) load (airportChunk).
const airportModule = ERA.modern && AREA.airport && params.get('airport') !== '0' ? await airportChunk!.take().catch(partFailed) : null;
const airportSite = airportModule ? new airportModule.AirportSite(manifest.village) : null;
// Invented drive-in cinemas (hidden until DRIVE_IN_OFFERED or ?drivein=1; never in 1884; 3D chunk loads lazily when near).
const driveInSpecs = driveInEnabled(AREA.id, ERA.modern, params) ? driveInSitesForArea(AREA.id) : [];
const driveInSites = driveInSpecs.map(spec => new DriveInSite(spec, manifest.village));
const driveInSite: DriveInSite | null = driveInSites[0] ?? null;
for (const s of driveInSites) clear.push(...s.clear);
// Share the Highway 19 foliage wherever the same daylight, non-winter look
// is in use. Keep bare branches, night lighting and the other art styles.
const fullTrees = params.get('trees') !== 'far';
const autumn = ERA.modern && !ART && !calendarWinter && !nightLook && !lightStudy.active &&
  !treeLook.leafy && !crownTest.lobed && fullTrees;
const summerLeaves = (!!hawkesburySite || AREA.id === 'judique') && summerFoliage(monthNumber, weather.season);
// The kilometre grid of the survey, for a style that draws it: eastings and northings at the world's origin, within one kilometre.
// The land copies `shared` when it is made, so this comes first.
if (ART_SHAPES.grid) shared.artGrid = { value: new THREE.Vector2(manifest.village[0] % 1000, manifest.village[1] % 1000) };
// Known before the first tile. Phones: fine tiles and single trees reach less far, and past 600 m, land outside the view is
// read later, in the background (terrain.ts lazyRange). Desktop: sun shadows, unless ?shadows=0 or a night (it has no sun).
const terrain = new Terrain(manifest, base, shared, EXAG, SEA_LEVEL, clear, { ground: groundRead, night: nightShading, cartRoads: ERA.cartRoads,
  summerLeaves: autumn && summerLeaves,
  judiqueRoads: AREA.id === 'judique' && ERA.modern,
  ...(LOW ? { split: AREA.quarry ? 1 : 1.15, low: true, lazyRange: 600 } : {}), shadows: !LOW && params.get('shadows') !== '0' && !nightLook, wideLand: ART_SHAPES.wideLand, bareLand: ART_SHAPES.trees === 'none' });
const crossingArrival = ERA.modern && !mailMode && !tourConfig && !droneVehicle ? readCrossingHandoff(AREA.id, params) : null;
if (crossingArrival && !params.has('at') && params.has('driveAt')) {
  const parts = params.get('driveAt')?.split(',').map(Number);
  if (parts && parts.length >= 2 && parts.every(Number.isFinite)) {
    terrain.preloadArrivalTiles(parts[0] - manifest.village[0], manifest.village[1] - parts[1], ((parts[2] ?? 0) * Math.PI) / 180);
  }
}
if (blackstoneSite) for (const box of blackstoneSite.clear) terrain.addTreeClear(box as [number, number, number, number]);
if (brookVillageSite) for (const box of brookVillageSite.clear) terrain.addTreeClear(box as [number, number, number, number]);
if (portHoodGasSite) for (const box of portHoodGasSite.clear) terrain.addTreeClear(box as [number, number, number, number]);
// Complete the approved CPU class mask before any terrain canopy or individual tree is built.
// Modern land only: the 1884 era keeps today's cover handling, like other modern features.
if (ERA.modern) await terrain.readGroundCover().catch(() => showAreaScreen('The land could not load. Retry this area.', true));
if (airportSite) terrain.sites.push(airportSite);
for (const s of driveInSites) terrain.sites.push(s);
const dragModule = airportSite && !mailMode && !noHud ? await import('./airport-drag').catch(partFailed) : null;
const airport = airportModule && airportSite ? new airportModule.Airport(airportSite, terrain, !!nightLook, !!dragModule) : null;
const airportDrag = dragModule ? new dragModule.AirportDrag(terrain, ({ x, z, heading }) => jumpToPlace(x, z, heading)) : null;
if (airportDrag) {
  scene.add(airportDrag.rival);
  if (import.meta.env.DEV) expose({ airportDrag }, false);
}
if (airport) {
  scene.add(airport.group);
  if (import.meta.env.DEV) expose({ airport });   // only where the airfield stands, like fleet: the pinned dev keys stay
}
const townStreets = hawkesburySite ? hawkesburyPart!.townStreets(roadData.roads, manifest.village, LOW, manifest.origin, drawnOrdinaryBuildings ?? [],
  {styles:resolvedBuildingStyles,houses:hawkesburySite.waterfront}) : null;
if (townStreets && hawkesburySite) {
  if (hawkesburySite.court) terrain.sites.push(hawkesburySite.court);
  terrain.sites.push(...townStreets.sites);
  hawkesburySite.streetWalls = hawkesburySite.streetContacts(townStreets.walls,shops,solidGoneIds);
  hawkesburySite.park = townStreets.recreation?.fixtures;
  hawkesburySite.bays = townStreets.bays;
  hawkesburySite.stock = townStreets.stock;
  hawkesburySite.fleet = townStreets.fleet;
  hawkesburySite.partsDisplay = townStreets.partsDisplay;
  hawkesburySite.play = townStreets.play;
  hawkesburySite.diamond = townStreets.diamond;
}
// Open designated pavement (NSTDB lots): on by default in an area whose bake lists it.
// paved=0 turns it off; paved=1 forces a load (work-bake previews). Absent data means no request. A missing chunk shows Retry; a bad index warns.
if (ERA.modern && params.get('paved') !== '0' && (!!manifest.paved || params.get('paved') === '1')) {
  terrain.paved = await pavedChunk!.take().catch(partFailed).then(m => m.loadPaved(base, manifest.village, AREA.id, pavedRead?.take(), villageSite?.lots ?? townStreets?.lots)).catch(e => { console.warn('Paved layer unavailable', e); return null; });
}
if (terrain.paved && townStreets?.streetFinish) {
  terrain.paved.streetFinish = townStreets.streetFinish;
  townStreets.streetFinish.drawCurbs = true;
}
if (yardSite) terrain.sites.push(yardSite);
if (maryvilleSite) terrain.sites.push(maryvilleSite);
if (depotSite) terrain.sites.push(depotSite);
const testParkPart = testParkChunk ? await testParkChunk!.take().catch(partFailed) : null;
const testPark = testParkPart ? await testParkPart.createTestPark(terrain, yardSite, LOW, buildingList ?? []) : null;
const quarryStuntPark = quarryFeature && quarrySite && ERA.modern
  ? quarryFeature.createQuarryStuntPark(terrain, LOW) : null;
if (quarryStuntPark) await quarryStuntPark.prepare();
const stuntPark = testPark ?? quarryStuntPark;
if(stuntPark)scene.add(stuntPark.group);
if (fishingSite) terrain.sites.push(fishingSite);
if (homeSite) terrain.sites.push(homeSite);
if (porchSite) terrain.sites.push(porchSite);
if (drLaneSite) terrain.sites.push(drLaneSite);
if (princeSite) terrain.sites.push(princeSite);
if (blackstoneSite) terrain.sites.push(blackstoneSite);
if (brookVillageSite) terrain.sites.push(brookVillageSite);
if (portHoodGasSite) terrain.sites.push(portHoodGasSite);
if (churchSite) terrain.sites.push(churchSite);
if (quarrySite) { terrain.sites.push(quarrySite); terrain.coast=quarrySite; }
const cemeteries = ERA.modern ? await Cemeteries.load(manifest, name => cemeteriesRead?.take() ?? getJson(name), terrain, LOW, AREA.id) : null;
if (cemeteries) scene.add(cemeteries.group);
const stockpiles = ERA.modern ? await Stockpiles.load(manifest, name => stockpilesRead?.take() ?? getJson(name), terrain, LOW, AREA.id) : null;
if (stockpiles) scene.add(stockpiles.group);
// The coast at Mabou Coal Mines is Mabou's own: another area gets none of it.
const coast = !AREA.coast || params.get('coast') === '0' ? null : new Coast(new CoastSite(manifest.village), terrain, LOW);
if (coast) { terrain.coast = coast.site; scene.add(coast.group); }
// Brooks are scenery: when their file is missing or broken, the game still starts, without them.
// ?brooks=0 leaves them out (to time one build both ways).
terrain.streams = streamsRead && wantBrooks
  ? await streamsRead.take().then((d: StreamFile) => new Streams(d, manifest.village)).catch((e: unknown) => { console.warn('streams', e); return null; })
  : null;
if (buildings) scene.add(buildings.mesh);
const judiqueHighways = judiqueHighwayChunk ? await judiqueHighwayChunk!.take().catch(partFailed) : null;
const highway105 = judiqueHighways?.judiqueHighway(roadData.roads, manifest.village, LOW);
const shoreArmour = judiqueHighways?.shoreArmour(roadData.roads, manifest.village, LOW);
if (shoreArmour) {
  scene.add(shoreArmour.mesh);
  novemberBuildings?.solids.push(...shoreArmour.solids);
}
// Lane lines and turn arrows on streets whose real width is in the land.
const roadPaint = RoadPaint.forArea(roadData.roads, AREA.id, manifest.village, LOW, ERA.modern ? 'today' : '1884',
  townStreets?.surfaces ?? highway105?.paint.concat(highway105.turns.paint),
  townStreets?.replacedApproaches, townStreets?.replacedEnd, townStreets?.replacedLines);
if (roadPaint) scene.add(roadPaint.group);
const novemberRoads = ERA.modern && AREA.november
  ? new NovemberRoadDetails(roadData.roads, AREA.id, manifest.village, SEA_LEVEL, EXAG) : null;
if (novemberRoads) {
  if (highway105) novemberRoads.sites.push(highway105.field, ...highway105.turns.sites);
  if (highway105?.entrance) novemberRoads.sites.push(highway105.entrance);
  if (highway105?.riverside) novemberRoads.sites.push(highway105.riverside);
  terrain.sites.push(...novemberRoads.sites); scene.add(novemberRoads.group);
  // Not enumerable: tools/ui-check.mjs pins the listed dev keys. tools/area-browser.mjs counts its surfaces in Judique.
  if (import.meta.env.DEV) expose({ novemberRoads }, false);
}
// Rough stretches of gravel and track, and their puddles (rough-roads.ts). Their sites paint the road samples, so they go
// in before the first tile loads. No puddle lies on the church start.
const rough = ERA.modern ? roughRoads(roadData.roads, AREA.id, manifest.village,
  [{ x: CHURCH_START.e - manifest.village[0], z: manifest.village[1] - CHURCH_START.n, r: 40 }]) : null;
if (rough) { terrain.sites.push(...rough.sites); setPuddleField(rough.field); }
const causewaySite = ERA.modern ? CausewaySite.forArea(AREA.id, roadData.roads, manifest.village, manifest.roads?.encoding) : null;
const canalLockSite = ERA.modern ? CanalLockSite.forArea(AREA.id, manifest.village, EXAG, SEA_LEVEL) : null;
const causewayBoulders = causewaySite ? new CausewayBoulders(causewaySite, terrain, LOW) : null;
const causewayFixtures = causewaySite ? new CausewayFixtures(causewaySite, terrain, LOW, !AREA.canal, futurePortHastings) : null;
if (causewaySite) {
  terrain.sites.push(causewaySite);
  terrain.coast = causewaySite;
}
if (canalLockSite) {
  terrain.sites.push(canalLockSite);
}
if (causewayBoulders) scene.add(causewayBoulders.group);
if (causewayFixtures) scene.add(causewayFixtures.group);
const troyTrailheadSite = ERA.modern ? TroyTrailheadSite.forArea(AREA.id, manifest.village, manifest.mid) : null;
const troyTrailhead = troyTrailheadSite ? new TroyTrailhead(troyTrailheadSite, terrain, manifest.village, LOW) : null;
if (troyTrailheadSite) {
  terrain.sites.push(...troyTrailheadSite.sites);
}
if (troyTrailhead) scene.add(troyTrailhead.group);
const futureInterchange = futureInterchangeChunk
  ? new (await futureInterchangeChunk!.take().catch(partFailed)).PortHastingsFuture(manifest.village, terrain, EXAG, SEA_LEVEL, LOW, roadData.roads)
  : null;
if (futureInterchange) {
  terrain.sites.push(futureInterchange.site);
  scene.add(futureInterchange.group);
  if (import.meta.env.DEV) expose({ futureInterchange }, false);
}
if (import.meta.env.DEV) expose({ causewaySite, canalLockSite, causewayBoulders, causewayFixtures, troyTrailheadSite, troyTrailhead }, false);
const waterTowers = ERA.modern && params.get('waterTowers') !== '0'
  ? WaterTowers.forArea(AREA.id, manifest.village, EXAG, SEA_LEVEL, LOW, includeHemlock) : null;
if (waterTowers) {
  scene.add(waterTowers.group);
  if (import.meta.env.DEV) expose({ waterTowers }, false);
}
const treeExcludes = (novemberRoads || stockpiles || waterTowers || causewaySite || canalLockSite || troyTrailheadSite || futureInterchange || townStreets)
  ? (e: number, n: number) => !!novemberRoads?.excludesTree(e, n) || !!stockpiles?.excludes(e, n) || !!waterTowers?.excludesCanopy(e, n) || !!causewaySite?.excludesCanopy(e, n) || !!canalLockSite?.excludesCanopy(e, n) || !!troyTrailheadSite?.excludesTree(e, n) || !!futureInterchange?.excludesTree(e, n)
    || !!townStreets?.streetFinish?.excludesTree(e, n) || !!highway105?.excludesTree(e, n)
  : undefined;
const verges = villageSite && manifest.trees ? judiqueHighways?.judiqueVerges(roadData.roads, manifest.village, terrain.clear, terrain.streams) : null;
if (verges) for (const box of verges.clear) terrain.addTreeClear(box);
const trees = manifest.trees && ART_SHAPES.trees !== 'none' ? new Trees(manifest.trees.tiles, base, terrain, fullTrees, treeExcludes, calendarWinter,
  autumn ? autumnTrees(LOW, sunColor, skyColor, summerLeaves, !!villageSite || !!townStreets) : undefined,
  townStreets?.addTrees, townStreets?.planting ?? villageSite?.planting.concat(verges?.planting ?? [])) : null;
if (trees) scene.add(trees.group);
// A printed map writes the heights on its contour lines and summits.
const topoLabels = ART_SHAPES.grid ? new (await import('./topo-labels').catch(partFailed)).TopoLabels(terrain, { y: SEA_LEVEL, metres: SEA_LEVEL }, EXAG, shared, LOW) : null;
if (topoLabels) scene.add(topoLabels.mesh);
scene.add(terrain.group);
const [VE, VN] = manifest.village;
const toWorld = (e: number, n: number) => new THREE.Vector3(e - VE, 0, VN - n);
// The scene and the land stay at the world's origin. While either of them updated itself, three.js worked out every
// matrix below it again in every frame. Everything that moves still updates its own.
freezeLocalTransform(scene); freezeLocalTransform(terrain.group);

// Models use the standard materials, so they need scene lights that agree with the terrain shader.
const sunLight = new THREE.DirectionalLight(sunColor, 1.0);
sunLight.position.copy(sunDir);
const skyFill = new THREE.HemisphereLight(skyColor, new THREE.Color(0.22, 0.20, 0.15), 3.2);
scene.add(sunLight, skyFill);
// Desktop quality: real shadows from the low sun. The phone build keeps its speed and goes without.
// ?shadows=0 turns them off; ?shadows=1 keeps them on even on a slow computer (pictures are taken that way).
const sunShadows = terrain.shadows ? new SunShadows(renderer, scene, sunLight, sunDir, params.get('shadows') === '1') : null;
if (sunShadows) Object.assign(terrain.uniforms, sunShadows.uniforms);   // every land tile made from here on reads the map
// Phones do not load the grass module or read the cover image back to the CPU.
const grassExcludes = stockpiles ? (east: number, north: number) => stockpiles.excludes(east, north) || (parkChunk !== null && waterfrontParkExcludesGrass(east, north)) || (granvilleGreenChunk !== null && granvilleGreenExcludesGrass(east, north)) || !!townStreets?.lawnAt(east, north) || !!cemeteries?.excludes(east, north) : parkChunk || creignishHallChunk || granvilleGreenChunk || futureInterchange || townStreets ? (east: number, north: number) => (parkChunk !== null && waterfrontParkExcludesGrass(east, north)) || (granvilleGreenChunk !== null && granvilleGreenExcludesGrass(east, north)) || (creignishHallChunk !== null && creignishHallExcludesGrass(east, north)) || (futureInterchange !== null && futureInterchange.excludesTree(east, north)) || !!townStreets?.lawnAt(east, north) || !!cemeteries?.excludes(east, north) : cemeteries?.excludes;
const grass = grassEnabled ? new (await grassChunk!.take().catch(partFailed)).Grass(terrain, params.get('grass'), grassExcludes) : null;
if (grass) {
  if (dynamicWeather) grass.group.visible = (shared.winterCover?.value ?? 0) < 0.55;
  scene.add(grass.group); freezeLocalTransform(grass.group);
}
// Mapped public wharves (today, in the areas that have them); like airport, the dev key exists only there.
const wharves = ERA.id === 'today' && hasWharves(AREA.id) ? new PublicWharves(AREA.id, terrain, manifest.village, SEA_LEVEL, (buildings ? buildingList ?? [] : []).map(b => b.footprint)) : null;
const marina=wharves && townStreets?.walkCanopy && hawkesburyPart ?
  hawkesburyPart.harbourDeck(wharves.sources,manifest.village,SEA_LEVEL,EXAG,LOW,
    roadData.roads,drawnOrdinaryBuildings??[]) : undefined;
const harbour=marina && wharves ? new THREE.Mesh(marina.geometry,wharves.batches.get('edge')!.material) : undefined;
if(harbour && marina && wharves){
  harbour.name='Water Street landings';
  harbour.receiveShadow=true;
  wharves.group.add(harbour);
  terrain.sites.push(marina.site);
}
if (wharves) { scene.add(wharves.group); if (import.meta.env.DEV) expose({ wharves }); }

const landmarks = AREA.landmarks ? new Landmarks(landmarkList, manifest.village, EXAG, SEA_LEVEL, shared.winterCover) : null;
if (landmarks) scene.add(landmarks.group);
const harbourLights = ERA.modern ? new HarbourLights(AREA.id, manifest.village, EXAG, nightLook !== null, SEA_LEVEL) : null;
if (harbourLights) scene.add(harbourLights.group);
const waterReflections = LOW || ART_SHAPES.mirror === false ? null : new WaterReflections(renderer, scene, sea, SEA_LEVEL,
  new Set([terrain.group, ...(landmarks ? [landmarks.group] : []), ...(buildings ? [buildings.mesh] : []), ...(trees ? [trees.group] : [])]),
  terrain, trees?.group ?? null, params.get('reflections'));
if (coast) waterReflections?.include(coast.group);
if (causewayBoulders) waterReflections?.include(causewayBoulders.group);
if (shoreArmour) waterReflections?.include(shoreArmour.mesh);
if (waterReflections) {
  Object.assign(shared, waterReflections.uniforms);
  Object.assign(terrain.uniforms, waterReflections.uniforms);
}

const roadLines = mabouRoadOverrides(roadData.roads, ERA.modern, AREA.id);
if (futurePortHastings) roadLines.splice(0, roadLines.length, ...futureRoadOverrides(roadLines));
if (troyTrailheadSite?.added.length) roadLines.push(...troyTrailheadSite.added);
roadLines.splice(0, roadLines.length, ...applyObservedGuardrails(roadLines, ERA.modern, judiqueHighways?.judiqueGuardrails));
if (townStreets) townStreets.applyToRoads(roadLines);
highway105?.applyToRoads(roadLines);
const bridgeMarkers = judiqueHighways?.paintLocalBridges(roadLines) ?? [];
const bridgeDecks = (manifest.streams && !terrain.streams) ? null : await bridgeDecksReady;
const roads = new Roads({ ...roadData, roads: novemberRoads?.added.length ? [...roadLines, ...novemberRoads.added] : roadLines }, manifest.village, terrain, bridgeDecks);
const highway19 = highwayStudy && !nightLook && !winter && !mood && !dynamicWeather
  ? (await import('./highway19')).prepare(params, roads, terrain, ART === 'poster', touchDevice, !noHud, crashMode) : null;
if (highway19 && !ART) {
  skyFill.intensity = 4.4;
  skyFill.groundColor.setRGB(.33, .22, .15);
  sunColor.multiply(new THREE.Color(1.54, 1.18, 1.02));
  sunLight.color.copy(sunColor);
  skyColor.setRGB(.46, .535, .63);
  skyFill.color.copy(skyColor);
  shared.fogDensity.value = .000235;
  su.turbidity.value = 3.6;
  su.rayleigh.value = 2.2;
}
if (causewaySite && roads.guardrails) {
  roads.guardrails.setCausewayCable(causewaySite);
  if (import.meta.env.DEV) expose({ causewayCable: roads.guardrails.cableRail }, false);
}
const culvertMouths = ERA.modern && terrain.streams
  ? new StreamCulverts(terrain.streams, roads.roads, (x, z) => { const s = terrain.surfaceAt(x, z); return s && s.level >= 8 ? s.ground : null; }, LOW,
    // A modern bridge build moves the ground through its road cuts without a dataRevision change (both only grow).
    () => terrain.dataRevision + roads.bridgeRevision, roads.bridgeRuns())
  : null;
if (culvertMouths) scene.add(culvertMouths.group);
scene.add(roads.group);
// Null where no sourced junction stands (every area but Point Tupper, and 1884): no registry entry, no draws.
const trafficSignals = TrafficSignals.forArea(AREA.id, manifest.village, roads, terrain, ERA.id === '1884', townStreets?.signals);
if (trafficSignals) {
  scene.add(trafficSignals.group);
  if (import.meta.env.DEV) expose({ trafficSignals });   // only where signals stand, like fleet: the pinned dev keys stay
}

// Modern Point Tupper only. A chunk that does not load shows Retry, like the airport.
// Not on LOW: the Point Tupper phone start is already at PHONE_CAP (tools/frame-budget-policy.mjs) with the AI driver.
if (ERA.modern && AREA.ptInfrastructure && !LOW) {
  const loaded = await ptInfrastructureChunk!.take().catch(partFailed);
  scene.add(new loaded[0].PointInfrastructure(loaded[1].PT_FEATURES, manifest.village, EXAG, SEA_LEVEL, roads).group);
}
// Point Tupper industrial waterfront: power plant stack & boiler house parts, coal yard & conveyors, and marine terminal piers.
let ptIndustry: { readonly excludesCanopy: (east: number, north: number) => boolean; readonly canopyBoxes: readonly CanopyBox[] } | null = null;
if (ERA.modern && AREA.ptInfrastructure && params.get('ptIndustry') !== '0') {
  const { PointTupperIndustry } = await ptIndustryChunk!.take().catch(partFailed);
  const builtPtIndustry = new PointTupperIndustry(manifest.village, EXAG, SEA_LEVEL, LOW, nightLook !== null, !!stockpiles);
  ptIndustry = builtPtIndustry;
  scene.add(builtPtIndustry.group);
  if (import.meta.env.DEV) expose({ ptIndustry: builtPtIndustry }, false);
}
// A new rule needs boxes that hold all the land it clears: it is asked nowhere else.
terrain.canopyExcludes = composeCanopyRules([
  stockpiles && { boxes: stockpiles.boxes, test: stockpiles.excludes },
  causewaySite && { boxes: [mapCanopyBox(causewaySite.riprapBox, manifest.village)], test: causewaySite.excludesCanopy },
  canalLockSite && { boxes: [mapCanopyBox(canalLockSite.box, manifest.village)], test: canalLockSite.excludesCanopy },
  troyTrailheadSite && { boxes: [mapCanopyBox(troyTrailheadSite.box, manifest.village)], test: troyTrailheadSite.excludesTree },
  waterTowers && { boxes: waterTowers.canopyBoxes, test: waterTowers.excludesCanopy },
  ptIndustry && { boxes: ptIndustry.canopyBoxes, test: ptIndustry.excludesCanopy },
  futureInterchange && { boxes: [FUTURE_PH.boundsEN], test: futureInterchange.excludesTree },
  townStreets?.walkCanopy ?? null,
]);

const history = historyLand ? await (async () => {
  await terrain.readCover();
  const streams = streamsRead ? await streamsRead.take() as StreamFile : null;
  const [{ historyGround }, { HistoryBridgeApproaches }, { HistoryScene }, { createEraRoadRestore }] = await historyModules!.take().catch(partFailed);
  terrain.eraRoadRestore = createEraRoadRestore(roadData);
  const ground=await historyGround(manifest,base,roads.roads.filter(r=>r.bridge).flatMap(r=>r.pts.map(([x,z]):[number,number]=>[x+manifest.village[0],manifest.village[1]-z])));
  new HistoryBridgeApproaches(roads,terrain,ground).install(terrain);
  return new HistoryScene(terrain, roads, streams, roofSites(buildingList ?? []), ground);
})() : null;
if (history) { scene.add(history.group); waterReflections?.include(history.group); }
const sidewalkData = await sidewalkDataReady;
// The checked offline plan contains the current site reservations and source road geometry.
// An optional layer: a failure or a refused budget warns once and leaves the town as main draws it (no clearing, no pole moves).
const sidewalks = (() => {
  if (!ERA.modern || !sidewalkData) return null;
  try {
    const layer = new Sidewalks(sidewalkData, manifest.village, terrain, roads, LOW);
    if (!layer.audit.disabled) {
      if (townStreets && roadPaint) layer.replaceAlong(townStreets.replacedWalks, townStreets.walkOpenings);
      for (const [id, walk] of layer.bridgeReservations) roads.bridgeWalks.set(id, walk);   // its walks widen the bridge parapets
      return layer;
    }
    layer.dispose();
  } catch (error) { console.warn('Sidewalks failed to start; skipping sidewalks', error); }
  return null;
})();
if (sidewalks && ART === 'poster') {
  const concrete = sidewalks.group.getObjectByName('sidewalk-concrete');
  if (concrete instanceof THREE.Mesh) concrete.material.defines = { ...concrete.material.defines, ART_CONCRETE: 1 };
}
if (sidewalks) { terrain.sidewalks=sidewalks; scene.add(sidewalks.group); if (mabouSite) mabouSite.sidewalkLayer = true; }
// If the height worker fails later, the walks hide: give Mabou's street its own look back for what is built after. The
// bridge walks are dropped too, but no modern deck narrows again: ModernBridges.reserveWalks only widens a deck, so a deck
// widened for a walk stays wide (its parapet then stands past the hidden walk).
if (sidewalks) sidewalks.onDisabled = () => { for (const id of sidewalks.bridgeReservations.keys()) roads.bridgeWalks.delete(id); if (mabouSite) mabouSite.sidewalkLayer = false; };
// Roadside props are scenery: when their file is missing or broken, the game still starts.
const props = await (async () => {
  if (!propsRead) return null;
  try {
    const read = await propsRead.take();
    // The service drops of the boxes Port Hawkesbury, Prince Street and Mabou's main street replace end on their models, not in the air.
    const dropRoofs = hawkesburySite?.dropRoofs(drawnOrdinaryBuildings ?? [], mappedBuildings, propertyLooks?.styles);
    const placed = hawkesburyPart && Array.isArray(read.serviceDrops) ? { ...read, serviceDrops:
      hawkesburyPart.aimDrops(read.serviceDrops).map(d => hawkesburySite?.fitDrop(d, dropRoofs) ?? d) } : read;
    const withPrince = princeSite && Array.isArray(placed.serviceDrops) ? { ...placed, serviceDrops: princeSite.aimDrops(placed.serviceDrops) } : placed;
    const withBlackstone = blackstoneSite ? blackstoneSite.adjustProps(withPrince) : withPrince;
    const withBrookVillage = brookVillageSite ? brookVillageSite.adjustProps(withBlackstone) : withBlackstone;
    const withJudique = villageSite ? villageSite.adjustProps(withBrookVillage) : withBrookVillage;
    const onVerge = highway105 ? highway105.roadside(withJudique) : withJudique;
    const withObservedBoxes = ERA.modern ? mergeObservedCommunityBoxes(onVerge, roadData.roads) : onVerge;
    const mabouAimed0 = mabouSite && Array.isArray(withObservedBoxes.serviceDrops) ? { ...withObservedBoxes, serviceDrops: aimMabouDrops(withObservedBoxes.serviceDrops) } : withObservedBoxes;
    const mabouAimed = granvilleGreenReplaced.size && Array.isArray(mabouAimed0.serviceDrops) ? { ...mabouAimed0, serviceDrops: granvilleGreenAimDrops(mabouAimed0.serviceDrops, granvilleGreenReplaced) } : mabouAimed0;
    // Inside the Town of Port Hawkesbury's legal limits, roadside mailboxes and posts are removed.
    const data = filterPointTupperProps(mabouAimed, AREA.id, postOfficeReplaced);
    const withYard = yardSite ? Yard.props(data, yardSite, manifest.village) : data;
    const propsData = goneIds.size && Array.isArray(withYard.serviceDrops)
      ? { ...withYard, serviceDrops: filterGoneServiceDrops(withYard.serviceDrops, goneIds) } : withYard;
    const keptBoxes = Array.isArray(propsData.mailboxes)
      ? (cemeteries?.excludes ? propsData.mailboxes.filter((m: { x: number; y: number }) => !cemeteries.excludes(m.x, m.y)) : propsData.mailboxes)
      : [];
    const retiredBuildingIds = propertyLooks
      ? retiredMailboxBuildingIds(preGoneProperties, properties, goneIds, propertyLooks.kindOverrideIds, AREA.id)
      : goneIds;
    const retiredMail = retiredBuildingIds.size
      ? goneMailboxIndices(preGoneProperties, retiredBuildingIds, keptBoxes, roadData.roads, AREA.id)
      : undefined;
    const addedMail = propertyLooks && Array.isArray(propsData.mailboxes)
      ? addedLookMailboxes({
        areaId: AREA.id,
        village: manifest.village,
        rawProperties: preGoneProperties,
        activeProperties: properties,
        allBuildings: buildingList ?? [],
        kindOverrideIds: propertyLooks.kindOverrideIds,
        existingMailboxes: keptBoxes,
        retiredIndices: retiredMail,
        communityBoxes: Array.isArray(propsData.communityBoxes) ? propsData.communityBoxes : [],
        roads: roadData.roads,
        bounds: manifest.mid,
        excludes: cemeteries?.excludes,
      })
      : [];
    const finalPropsData = addedMail.length
      ? { ...propsData, mailboxes: [...propsData.mailboxes, ...addedMail] }
      : propsData;
    const futurePropsData = futureInterchange
      ? {
        ...finalPropsData,
        poles: Array.isArray(finalPropsData.poles) ? finalPropsData.poles.filter((p: { x: number; y: number }) => !futureInterchange.excludesProp(p.x, p.y)) : finalPropsData.poles,
        mailboxes: Array.isArray(finalPropsData.mailboxes) ? finalPropsData.mailboxes.filter((m: { x: number; y: number }) => !futureInterchange.excludesProp(m.x, m.y)) : finalPropsData.mailboxes,
        serviceDrops: Array.isArray(finalPropsData.serviceDrops) ? finalPropsData.serviceDrops.filter((d: { poleX?: number; poleY?: number; x?: number; y?: number }) => !futureInterchange.excludesProp(d.poleX ?? d.x ?? 0, d.poleY ?? d.y ?? 0)) : finalPropsData.serviceDrops,
      }
      : finalPropsData;
    if (townStreets && Array.isArray(futurePropsData.poles)) {
      const planned = sidewalks && !sidewalks.audit.disabled ? sidewalkData?.plans[LOW ? 1 : 0].poleMoves : undefined;
      const moves = townStreets.movePoles(futurePropsData.poles, planned);
      const skipPole = (e: number, n: number, road: number) => townStreets.excludesPole(e, n, road)
        || !!causewaySite?.excludesPole(e, n) || !!villageSite?.excludesPole(e, n);
      const excluded = (e: number, n: number, road: number) => !!cemeteries?.excludes(e, n) || skipPole(e, n, road);
      const poles = hawkesburyPart!.lightPoles(townStreets.addSupports(futurePropsData.poles, moves, excluded));
      const serviceDrops = Array.isArray(futurePropsData.serviceDrops)
        ? townStreets.serviceLines(futurePropsData.serviceDrops, poles, moves, drawnOrdinaryBuildings ?? [], excluded)
        : futurePropsData.serviceDrops;
      const mailboxes=townStreets.moveMail(futurePropsData.mailboxes, cemeteries?.excludes);
      return new Props({ ...futurePropsData, poles, serviceDrops, mailboxes }, manifest.village, terrain, cemeteries?.excludes, moves, splitRoadLines(roadData), skipPole, retiredMail);
    }
    return new Props(futurePropsData, manifest.village, terrain, cemeteries?.excludes, sidewalks && !sidewalks.audit.disabled ? sidewalkData?.plans[LOW?1:0].poleMoves : undefined, splitRoadLines(roadData), causewaySite?.excludesPole ?? villageSite?.excludesPole, retiredMail); }
  catch (e) { console.warn('props', e); return null; }
})();
if (props) { scene.add(props.group); roads.guardrails?.setObstacles(props.railObstacles); }
const judiqueSigns = judiqueHighways && OBSERVED_ROAD_SIGNS.concat(judiqueHighways.highway19Signs,
  judiqueHighways.shoreSigns, judiqueHighways.inlandSigns, bridgeMarkers);
const roadSigns = ERA.modern ? new RoadSigns(roads, terrain, manifest.village, LOW, true,
  judiqueSigns ? highway105?.turns.withStops(judiqueSigns) ?? judiqueSigns
    : townStreets?.withRoadSigns(OBSERVED_ROAD_SIGNS), props, nightLook?.level ?? 0) : null;
if (import.meta.env.DEV) expose({ roadSigns }, false);
if (roadSigns) scene.add(roadSigns.group);
// Optional scenery starts after a drawn frame and Start; it never delays boot.
const rootBounds = [manifest.origin[0], manifest.origin[1] - manifest.size, manifest.origin[0] + manifest.size, manifest.origin[1]];
const sameRoot = (root: readonly number[] | undefined) => Array.isArray(root) && root.length === 4 && root.every((n, i) => n === rootBounds[i]);
const farPack = (manifest as Manifest & { farLand?: { file: string } }).farLand;
// Phone detail draws the far views only when the player asks (Settings > Advanced, or ?far=): far-choice.ts.
// Off (the default) leaves both keys unset, so a phone fetches, hooks and draws exactly what it did before the pack.
const farPhone = farPhoneChoice(params, readFarPhone()), farUse = farPlan(LOW, farPhone.choice);
const farKey = farUse ? farPack : undefined;
// Only the far pack's manifest key (it carries a far count) names a version 2 tall.json. The older live key
// names a file the game never draws, so before install nothing is fetched and no Places UI appears.
const tallKey = farUse ? ((t?: { file: string; far?: number }) => (t && Number.isInteger(t.far) ? t : undefined))((manifest as Manifest & { tall?: { file: string; far?: number } }).tall) : undefined;
let farLand: FarLand | null = null, tall: TallLandmarks | null = null, farTurbines: FarTurbines | null = null;
// Keep the two real Canso Causeway transmission corridors drawn even on phone LOW with Far Views Off (no network fetch).
if (ERA.modern && causewaySite && !tallKey) {
  tall = new TallLandmarks(causewayTransmissionFile(manifest), terrain, LOW, shared, sun.el < 0, false, false, true);
  scene.add(tall.group);
}
let farVisibility: FarVisibility | null = null, farLoading = false;
async function loadFarViews(): Promise<void> {
  const [landResult,tallResult] = await Promise.allSettled([
    (async()=>{
      if(!farKey)return null;
      const data:FarFile=await getJson(farKey.file);
      if(!sameRoot(data.root)||data.origin?.[0]!==manifest.village[0]||data.origin?.[1]!==manifest.village[1])throw Error('Far land belongs to another terrain pack');
      const land=await FarLand.load(data,base,farUse!.level,shared);
      const vertex=farSeaVertex(SEA_VERT),fragment=farSeaFragment(SEA_FRAG);
      return {land,vertex,fragment};
    })(),
    (async()=>{
      if(!(ERA.modern && tallKey))return null;
      const data:TallFile=await getJson(tallKey.file);
      if(data.version!==2||!sameRoot(data.root))return null;
      return {data,near:new TallLandmarks(data,terrain,LOW,shared,sun.el<0,false,farUse!.coarse,farUse!.coarse && !!causewaySite)};
    })(),
  ]);
  if(landResult.status==='rejected')console.warn('optional far land',landResult.reason);
  if(tallResult.status==='rejected')console.warn('optional tall landmarks',tallResult.reason);
  const landPart=landResult.status==='fulfilled'?landResult.value:null;
  const tallPart=tallResult.status==='fulfilled'?tallResult.value:null;
  if(landPart){
    try{
      // Check both query rewrites before changing the live sea. This failure
      // affects only land/water; valid turbines and their solids still attach.
      waterReflections?.transformSea(farSeaVertex,farSeaFragment);
      sea.geometry.dispose();sea.geometry=landPart.land.seaGeometry;
      seaColour.vertexShader=landPart.vertex;seaColour.fragmentShader=landPart.fragment;
      seaColour.depthTest=seaColour.depthWrite=true;seaColour.needsUpdate=true;
      shared.farCurveOn.value=1;
      farLand=landPart.land;scene.add(farLand.group);
    }catch(e){console.warn('optional far sea',e);}
  }
  let near=tallPart?.near??null;
  if(tallPart&&near&&farLand){
    // Coarse: the near turbines join this one draw, first in its list (TallLandmarks keeps only their solids).
    const coarse=farUse!.coarse,heightAt=(x:number,z:number)=>terrain.heightAt(x,z);
    const points=coarse?coarseTurbines(tallPart.data,manifest.village,heightAt,terrain.seaLevel,terrain.exag):tallPart.data.far;
    const seat=coarse?{count:points.length-tallPart.data.far.length,heightAt,seaLevel:terrain.seaLevel,exag:terrain.exag}:undefined;
    try{farTurbines=new FarTurbines(points,manifest.village,LOW,shared,sun.el<0,coarse,seat);scene.add(farTurbines.group);}
    catch(e){console.warn('optional far turbines',e);}
  }
  // Coarse without its far draw (far land or turbines failed): no turbine is drawn, so none may be solid.
  if(farUse!.coarse&&!farTurbines)near=null;
  if(!near && !tall && ERA.modern && causewaySite) near = new TallLandmarks(causewayTransmissionFile(manifest), terrain, LOW, shared, sun.el < 0, false, false, true);
  if(near){tall=near;scene.add(near.group);}
  const queryMeshes:THREE.Mesh[]=[];
  if(farLand){farLand.land.renderOrder=3;queryMeshes.push(farLand.land);}
  if(farTurbines){for(const mesh of farTurbines.group.children)mesh.renderOrder=3;if(sun.el>=0&&farTurbines.count)queryMeshes.push(farTurbines.group.children[0] as THREE.Mesh);}
  farVisibility=new FarVisibility(renderer,queryMeshes);
  if(near?.turbineCount&&!history)placesUI?.addPlaces(tallPlaces(AREA.id));
  if(import.meta.env.DEV)expose({tall,farLand,farTurbines,farVisibility});
}

// One invented driveway, guarded against all mailboxes, houses and existing site clearings.
const yardDogSite = ERA.modern && AREA.yardDog && buildingList && props ? YardDogSite.create({
  roads: roads.roads, village: manifest.village, mail: [...props.activeMail,...props.sites],
  houses: properties.filter(b=>b.kind==='house').map(b=>({x:b.x-manifest.village[0],z:manifest.village[1]-b.y})),
  excluded: [...placeBoxes(terrain.sites), ...(coast ? [coast.site.box] : []), ...clear.map((b: number[]):[number,number,number,number]=>[b[0],b[1],b[2],b[3]])],
}) : null;
if (yardDogSite) { clear.push(...yardDogSite.clear); terrain.sites.push(yardDogSite); }
// Lot props at houses: parked cars, SUVs and pickups, now and then a trailer, a motorhome or a ride-on mower, and a few
// farm dogs. Chosen by a seeded rule from the map's house ids alone (lot-props-rules.ts), never from what stands at a
// real house; each on its own house's lot, clear of roads, drives and the hand-built sites. ?lotprops=0 leaves them out.
const effectiveKindById = new Map<number, Building['kind']>();
for (const b of sceneryBuildings ?? []) if ((b.buildingId ?? b.id) === b.id) effectiveKindById.set(b.id, b.kind);
// Extra footprints are scenery, so keep the customer list unchanged.
// Both parked cars and breakable yard props must miss their porches.
const detachedBoxes=(shops?.detached ?? []).flatMap(b=>clearBoxes(b,manifest.village,2.95))
  .map(([x,z,u,v]): [number,number,number,number]=>[x,z,u,v]);
const lotPropList = ERA.modern && buildingList && params.get('lotprops') !== '0' ? chooseLotProps({
  houses: properties.filter(b => (effectiveKindById.get(b.id) ?? b.kind) === 'house').map(b => ({ id: b.buildingId ?? b.id,
    ...(isSharedBuildingPosition(b.x, b.y) ? { seedId: buildingAnchorSeed(b.x, b.y, 73) } : {}),
    x: b.x - VE, z: VN - b.y, axis: THREE.MathUtils.degToRad(b.axisDeg),
    length: b.length, width: b.width, footprint: b.footprint.map(([e, n]): [number, number] => [e - VE, VN - n]) })),
  buildings: buildingList.map(b => ({ id: b.buildingId ?? b.id, footprint: b.footprint.map(([e, n]): [number, number] => [e - VE, VN - n]) })),
  roads: roads.roads,
  // Drawn things a prop must not stand in: power poles, mailboxes and community boxes. Only ever a reason to stand
  // elsewhere, never a reason to choose a house.
  obstacles: props ? [...props.poleSites, ...props.activeMail, ...props.sites].map(p => [p.x, p.z] as [number, number]) : [],
  // A hand-built place that is not a terrain site keeps props off through its clear boxes (village, hawkesbury, mabouMain, postOffice).
  excluded: [...detachedBoxes, ...placeBoxes(terrain.sites), ...(coast ? [coast.site.box] : []), ...postOfficeBoxes, ...Object.values(placeSites).filter((s): s is NonNullable<typeof s> => !!s && !(terrain.sites as readonly object[]).includes(s)).flatMap(s => s.clear)],
}) : [];
// No single tree stands in a parked car; the canopy is left as it is.
// Kept apart: these only clear trees. Mail play's breakable yard props must not give way to them (they give way to those).
const lotTreeClear = new Set<number[]>();
for (const p of lotPropList) { const r = Math.hypot(p.half, p.halfWidth) + 0.6, box: [number, number, number, number] = [p.x - r, p.z - r, p.x + r, p.z + r]; lotTreeClear.add(box); terrain.addTreeClear(box); }
const lotProps = lotPropList.length ? new LotProps(lotPropList, terrain, LOW, SEA_LEVEL) : null;
if (lotProps) scene.add(lotProps.group);
// The standalone drone keeps the car entry underneath (a hidden, zero-mesh rig): a saved bike or horse ride cannot
// drive an empty rig.
let garageEntry = droneVehicle || tourConfig ? GARAGE.find(e => e.id === 'car') ?? GARAGE[0] : readVehicle(params, !mailMode), vehicleSpec = garageEntry.spec;
// The trailer and the vehicles it carries: both gates are read again where they are built (below).
const towingChunk = ERA.modern && garageEntry.id === 'truck' && ['1', 'empty'].includes(params.get('trailer') ?? '') ? early(import('./towing')) : null;
const fleetChunk = towingChunk && fleetEnabled(garageEntry, params, !mailMode, ERA.modern) ? early(import('./fleet')) : null;
// A vehicle whose model is a file (the mail car): its download began at the top of this file. A load that fails must
// never stop the game: the entry builds its fallback, and a rejection is swallowed here.
// The same holds for the racing car in free driving. Crash Drive has no other car, so it offers a retry.
const gtFailed = (error: unknown) => {
  if (crashMode) return partFailed(error);
  console.warn('The racing car did not load. The ordinary car is used instead.', error);
  return null;
};
const gtPart = gtChunk ? await gtChunk!.take().catch(gtFailed) : null;
const gt = gtPart ?? (highway19?.gt ? await import('./gameplay/gt') : null);
if (gt) vehicleSpec = gt.GT_SPEC;
const cabPart = cabChunk ? await cabChunk!.take().catch((error: unknown) => { console.warn('The self-driving cab did not load. The ordinary car is used instead.', error); return null; }) : null;
if (cabPart) vehicleSpec = cabPart.CAB_SPEC;
const ev = evChunk ? await evChunk!.take().catch((error: unknown) => { console.warn('The electric sports car did not load. The ordinary car is used instead.', error); return null; }) : null;
if (ev) vehicleSpec = ev.EV_SPEC;
if (!droneVehicle && !gt && !cabPart && !ev) await garageEntry.ready?.(params, LOW).catch((error: unknown) => { console.warn('The vehicle model did not load.', error); });
const horse = !droneVehicle && vehicleSpec.locomotion === 'horse';
const cabRig = cabPart?.buildCab(LOW) ?? null;
let car: Rig = droneVehicle ? createDroneRig() : gt ? gt.buildGT(LOW) : ev ? ev.buildEV(LOW) : cabRig ?? fleetRig(garageEntry, mailMode, LOW, params, SITE.brand === 'just', ERA.modern);
if (!droneVehicle) scene.add(car.root);
let vehicle = garageEntry.ride
  ? legacyVehicle(garageEntry.ride(car, terrain, roads, SEA_LEVEL, vehicleSpec))
  : new Vehicle(car, terrain, roads, SEA_LEVEL, vehicleSpec);
/** The ride by its picker name. The racing car sits in the car's garage entry; a switch on the road can replace it. */
const rideId = (): string => droneVehicle ? 'drone' : gt && garageEntry.id === 'car' ? RACING_CAR : ev && garageEntry.id === 'car' ? EV : cabPart && garageEntry.id === 'car' ? CAB : garageEntry.id;
/** Live selection seam for journey HUDs, saves and other host consumers. */
export function getDrivenVehicle(): Vehicle { return vehicle; }
if (terrain.paved) terrain.paved.car = vehicle;
if (!mailMode) vehicle.touchSpeedLimit = false;
if (vehicleSpec.drift?.rearDrive) vehicle.assist = 0;
const ride = rideFeatures(vehicle, garageEntry, terrain, !mailMode, SITE.brand !== 'just', SITE.brand === 'just', droneVehicle, gt ? RACING_CAR : ev ? EV : cabPart ? CAB : null);
const reducedMotionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;
let reducedMotion = reducedMotionQuery?.matches ?? false;
vehicle.reducedMotion = reducedMotion;
// The playable area stops 120 m inside the box of fine map data. Past it the roads are not in the data.
const EDGE = 120;
const junction = ERA.modern && manifest.playableExtension;
if (junction) {
  const [east0, north0, east1, north1] = junction;
  vehicle.boundsExtension = [east0 - VE, VN - north1, east1 - VE, VN - north0];
}
const edge = manifest.mid ? new Edge(roads, terrain, [manifest.mid[0] - VE + EDGE, VN - manifest.mid[3] + EDGE, manifest.mid[2] - VE - EDGE, VN - manifest.mid[1] - EDGE], SITE.brand === 'just' ? false : AREA.route, vehicleSpec.envelope.nose, !ERA.modern, vehicle.boundsExtension) : null;
if (edge) { vehicle.bounds = edge.bounds; scene.add(edge.group); }
const yardDog = yardDogSite ? new YardDog(yardDogSite, terrain) : null;
if (yardDog) scene.add(yardDog.group);
// The town's own street lamps, where they were seen from the road.
const mainLamps = StreetLanterns.forArea(AREA.id, manifest.village, terrain, ERA.modern, !!nightShading, LOW);
// The planned posts stand only where no surveyed lamp and no power pole lights the street (street-light-plan.ts).
const lightingPosts = townStreets ? hawkesburyPart!.lightPosts(roadLines, drawnOrdinaryBuildings ?? []) : [];
const townLamps = townStreets ? [...townStreets.lamps, ...lightingPosts] : [];
const lights = townStreets ? StreetLanterns.clusters(townLamps, manifest.village, terrain, !!nightShading, LOW) : [];
if (mainLamps) lights.unshift(mainLamps);
for (const cluster of lights) scene.add(cluster.group);
const parks = [townStreets?.recreation?.fixtures, townStreets?.play, townStreets?.diamond]
  .filter(p => p !== undefined);
const barriers = townStreets?.barriers;
if (barriers) scene.add(barriers.group);
const unityGate = townStreets?.gate;
if (unityGate) scene.add(unityGate.group);
for (const park of parks) scene.add(park.group);
const streetLanterns = lights.length || parks.length || unityGate || barriers ? {
  update(position: THREE.Vector3) {
    for (const cluster of lights) cluster.update(position);
    for (const park of parks) park.update(position, terrain);
    barriers?.update(position, terrain, roads);
    unityGate?.update(position, vehicle, terrain);
  },
} : null;
// Night lamps: the town street lamps the props already draw, and invented yard lamps far from every house and box.
const night = nightShading ? new Night(nightShading, {
  scene, sky, sunDir: directionFromAngles(sun.az, sun.el), car, fog: shared.fogColor,
  heightAt: (x, z) => terrain.heightAt(x, z), level: (x, z) => terrain.levelAt(x, z),
  streets: nightShading.town
    ? [...poleLights(props?.poleSites ?? []), ...lampLights([...(mainLamps ? observedLamps.areas.pointtupper : []), ...townLamps], manifest.village)]
    : props?.poleSites.filter(p => p.light) ?? [],
  yards: props ? chooseYardLights(props.poleSites, {
    protectedPlaces: [...properties.map(b => ({ x: b.x - VE, z: VN - b.y })), ...props.mail, ...props.sites],
    excluded: [...placeBoxes(terrain.sites), ...(coast ? [coast.site.box] : [])], village: { x: 0, z: 0 },
  }) : [],
  village: { x: 0, z: 0 }, when, lat, lon,
}) : null;
if (import.meta.env.DEV && townStreets) expose({ townStreets, lightingPosts, streetLamps: lights }, false);   // for tools/street-lights-browser.mjs
for (const material of [...roadPaint?.groundMaterials ?? [], ...sidewalks?.groundMaterials ?? [], ...roads.deckMaterials]) nightShading?.applyFlat(material);
if (night) scene.onBeforeRender = (r, _scene, view) => night.update(r, view);
const christmasModules = christmasSettings.active && ERA.modern ? await christmasChunk!.take().catch(partFailed) : null;
const christmasCar = christmasModules ? new christmasModules[0].ChristmasCarTopper(christmasSettings.topper, mailMode, !!nightLook) : null;
const christmasBull = christmasModules && AREA.animals && HIGHLAND_BULL_ENABLED ? new christmasModules[4].ChristmasBullHat(!!nightLook, LOW) : null;
if (christmasCar && !droneVehicle && !gt && !ev && !cabPart && garageEntry.id === 'car') christmasCar.attach(car, mailMode);
if (ERA.modern && !bare && !DAILY) christmasUI(christmasSettings, next => { christmasCar?.setTopper(next); });
const bullGuardrailExtra = !depotSite && AREA.animals && HIGHLAND_BULL_ENABLED && christmasModules;
const christmasDisplays = christmasModules && finalBuildings
  ? new christmasModules[1].ChristmasDisplays({
    area: AREA.id as DisplayArea,
    buildings: drawnOrdinaryBuildings ?? (mabouSite ? mabouSite.drawn(finalBuildings) : finalBuildings),
    styles: resolvedBuildingStyles ?? {},
    village: manifest.village,
    exag: EXAG,
    seaLevel: SEA_LEVEL,
    low: LOW,
    nightLevel: christmasNightMix,
    groundAt: (x, z) => terrain.heightAt(x, z) ?? NaN,
    galleryHouse: christmasSettings.galleryHouse,
    extraEmit: depotSite
      ? acc => {
        const ready = christmasModules[3].depotTerrainReady(depotSite, terrain);
        const baseY = ready ? terrain.meshHeightAt(depotSite.centre.x, depotSite.centre.z) : null;
        christmasModules[3].emitDepotChristmas(acc, depotSite, baseY, ready ? (x, z) => terrain.meshHeightAt(x, z) ?? baseY : undefined);
      }
      : bullGuardrailExtra
        ? acc => { christmasModules[4].emitBullGuardrailChristmas(acc, roads, manifest.village, terrain, roads.guardrails); }
        : undefined,
    extraOrigin: depotSite?.centre ?? (bullGuardrailExtra ? christmasModules[4].bullWorldOrigin(manifest.village) : undefined),
    onLatePools: pools => night?.addExtraLamps(pools),
    onShowcasePools: pools => night?.setShowcaseLamps(pools),
  }) : null;
let lastChristmasTime = 0;
if (christmasDisplays) {
  scene.add(christmasDisplays.group);
  if (night && christmasDisplays.lightPools.length) night.addExtraLamps(christmasDisplays.lightPools);
  if (night && christmasDisplays.showcaseLightPools.length) night.setShowcaseLamps(christmasDisplays.showcaseLightPools);
}
const yard = yardSite ? new Yard(yardSite, terrain, LOW) : null;
if (yard) scene.add(yard.group);
// Build the places in the rows' order. A lazy row waits here for its chunk, which started early (above); the others add no wait.
const builtPlaces = {} as BuiltPlaces<typeof placeRows>;
for (const [name, row] of Object.entries(placeRows) as [string, PlaceRow<unknown, object, unknown>][]) {
  (builtPlaces as Record<string, object | null>)[name] = row.site ? row.build(row.site, row.load && await row.load()) : null;
}
const { hawkesbury, mabouMain, brookVillage, portHoodGas } = builtPlaces;
const waterfrontParkSite = parkChunk
  ? await parkChunk!.take().catch(partFailed).then(module => module.waterfrontPark(scene, manifest.village, terrain, LOW))
  : null;
if (waterfrontParkSite && import.meta.env.DEV) expose({ waterfrontPark: waterfrontParkSite }, false);
const updateWaterfrontPark = waterfrontParkSite ? (view: THREE.Vector3) => waterfrontParkSite.update(view) : null;
const postOffice = postOfficeChunk ? new (await postOfficeChunk!.take().catch(partFailed)).PortHawkesburyPostOffice(manifest.village, terrain, LOW) : null;
if (postOffice) {
  scene.add(postOffice.group);
  if (import.meta.env.DEV) expose({ postOffice }, false);
}
const creignishHall = creignishHallChunk ? new (await creignishHallChunk!.take().catch(partFailed)).CreignishHall(manifest.village, terrain, LOW) : null;
if (creignishHall) {
  scene.add(creignishHall.group);
  if (import.meta.env.DEV) expose({ creignishHall }, false);
}
const granvilleGreen = granvilleGreenChunk ? new (await granvilleGreenChunk!.take().catch(partFailed)).GranvilleGreen(manifest.village, terrain, LOW) : null;
if (granvilleGreen) {
  scene.add(granvilleGreen.group);
  if (import.meta.env.DEV) expose({ granvilleGreen }, false);
}
// One slot for each row. A slot keeps its name while its place is off, so the frame's update list keeps the same
// entries. `dev` is what the dev tools see.
const places = placeSlots(placeRows, builtPlaces);
const handBuilt = Object.values(places);
for (const { place } of handBuilt) if (place) scene.add(place.group);
// The frame asks this; an index loop makes no array iterator.
// A fixed scenery view can be a long way from the parked car. Keep
// drive and live drone missions centred on the vehicle as before.
const townView = () => AREA.hawkesbury && mode === 'fly' && !drone.active ? camera.position : undefined;
const placesWaiting = (): boolean => {
  const view = townView();
  if (view && hawkesbury?.waitingForView(view)) return true;
  for (let i = 0; i < handBuilt.length; i++) if (handBuilt[i].place?.waiting) return true;
  return Boolean(neighbourTerrain?.pending || crossingCurtain?.active);
};
const placeContact = ({ place }: { place: HandBuiltPlace | null }): ContactSite | null => place && { resolve: body => place.resolveSolids(body) };
const quarry = quarryFeature && quarrySite ? new quarryFeature.Quarry(quarrySite, terrain, roads) : null;
if (quarry) quarry.attach(scene, waterReflections);
// The small switch loads other players' cars only after consent.
// A build made with VITE_MP=0 has the code compiled out (web/vite.artifact.config.ts sets the default, which is on).
// Off in a history era or the Future Port Hastings layout: rooms are per area, so two layouts would meet in one room.
// No rooms for the standalone drone: the room code sends a car on the ground, and races would let it fly over the course.
const MULTIPLAYER = (import.meta.env.DEV || import.meta.env.VITE_MP === '1') && !crashMode && !droneVehicle && !tourConfig && !futurePortHastings && ERA.modern;
// Room games keep off the real places where nothing scores: church grounds, cemeteries and the school bus stop.
let quietPlaces: { x: number; z: number; radius: number }[] | null = null;
const roomQuiet = () => quietPlaces ??= [
  ...churchZones(landmarkList, manifest.village).map(({ x, z, radius }) => ({ x, z, radius })),
  ...cemeteries?.zones() ?? [],
  ...(() => {
    if (!AREA.schoolBus) return [];
    const loop = roads.roads.find(r => r.name === BUS.road && r.pts.length > 2 && Math.hypot(r.pts[0][0] - r.pts[r.pts.length - 1][0], r.pts[0][1] - r.pts[r.pts.length - 1][1]) < 1);
    if (!loop) return [];
    const stop = { x: 0, z: 0, heading: 0 }; new SceneRoad(loop.pts, 0, 1).at(BUS.stop, BUS.lane, stop);
    return [{ x: stop.x, z: stop.z, radius: BUS_STOP_RADIUS }];
  })(),
];
const multiplayer = MULTIPLAYER ? multiplayerSwitch({ scene, roads: roads.roads, quiet: roomQuiet, get vehicle() { return vehicle; }, low: LOW, bare, params, area: AREA.id, touch: touchDevice, label: SITE.brand === 'just' ? (_name, id) => `Driver ${id}` : undefined,
  // Other players see the racing car, the electric sports car and the cab as the ordinary car: their shapes are not in the room models.
  ride: () => ({ kind: (horse ? 'car' : garageEntry.id) as import('./mp/wire').RideKind, trailer: towing?.attached ?? false }),
  settings: document.getElementById('settings'), before: document.getElementById('startOver'),
  heightScale:EXAG,seaLevel:SEA_LEVEL,ground: (x, z, referenceY) => terrain.heightAt(x,z,referenceY) }) : null;
const canal = canalModule ? new (await canalModule.take().catch(partFailed)).Canal(roads, terrain, manifest.village, SEA_LEVEL, LOW) : null;
if (canal) { canal.group.visible = false; scene.add(canal.group); }
let canalBeforeX = 0, canalBeforeZ = 0;
// Each solid site's contact row is written once, here. The registry (fleet sweeps, fleet driving and the quarry) adds
// the park, the quarry and then these rows in this order. Solo driving and a solo trailer use soloContacts (below).
const fleetContacts = new AreaContacts();
const parkContacts = stuntPark?.contactProvider();
if (parkContacts) fleetContacts.add(parkContacts);
if (quarry) {
  fleetContacts.add(quarry.contactProvider());
  if (!fleetEnabled(garageEntry, params, !mailMode, ERA.modern)) quarry.bindVehicle(vehicle, fleetContacts);
}
const siteContacts: [string, ContactSite | null][] = [
  ['yard', yard && { revision: () => yard.collisionVersion(), resolve: body => yard.resolveSolids(body), allows: body => yard.allowsBody(body, body.spec, body.y) }],
  ['history', history && { resolve: body => history.resolve(body as unknown as Vehicle) }],
  ['home', placeContact(places.home)],
  ['porch', placeContact(places.porch)],
  ['lotProps', lotProps && { revision: () => lotProps.dropped, resolve: body => lotProps.resolveSolids(body) }],
  ['church', placeContact(places.church)],
  // The optional pack arrives after boot; the registry must see its new solids.
  ['tall', tallKey ? { revision: () => tall?.solids.length ?? 0, resolve: body => tall?.resolveSolids(body) } : null],
  ['causewayTall', !tallKey && tall ? { revision: () => tall?.solids.length ?? 0, resolve: body => tall?.resolveSolids(body) } : null],
  ['village', placeContact(places.village)],
  ['hawkesbury', placeContact(places.hawkesbury)],
  ['waterfrontPark', waterfrontParkSite && { resolve: body => waterfrontParkSite.resolveSolids(body) }],
  ['postOffice', postOffice && { resolve: body => postOffice.resolveSolids(body) }],
  ['creignishHall', creignishHall && { resolve: body => creignishHall.resolveSolids(body) }],
  ['granvilleGreen', granvilleGreen && { resolve: body => granvilleGreen.resolveSolids(body) }],
  ['futureInterchange', futureInterchange ? futureInterchange.contactProvider() : null],
  ['mabouMain', placeContact(places.mabouMain)],
  ['maryville', placeContact(places.maryville)],
  ['drLane', placeContact(places.drLane)],
  ['depot', placeContact(places.depot)],
  ['prince', placeContact(places.prince)],
  ['blackstone', placeContact(places.blackstone)],
  ['brookVillage', placeContact(places.brookVillage)],
  ['portHoodGas', placeContact(places.portHoodGas)],
  ['novemberBuildings', novemberBuildings && { resolve: body => novemberBuildings.resolveSolids(body) }],
  ['buildings', buildingSolids && { resolve: body => buildingSolids.resolveSolids(body) }],
  ['cemeteries', cemeteries && { resolve: body => cemeteries.resolveSolids(body) }],
  ['waterTowers', waterTowers && { resolve: body => waterTowers.resolveSolids(body) }],
  ['causewayFixtures', causewayFixtures && { resolve: body => causewayFixtures.resolveSolids(body) }],
  ['troyTrailhead', troyTrailhead && { resolve: body => troyTrailhead.resolveSolids(body) }],
  ['driveIn', driveInSites.length > 0 ? { resolve: body => { let hit = 0; for (const s of driveInSites) hit += s.resolveSolids(body); return hit; } } : null],
];
// A place without a row would compile and boot, and the car would drive through it. Stop at boot instead.
for (const name of Object.keys(places)) if (!siteContacts.some(([row]) => row === name)) throw new Error(`hand-built place '${name}' has no contact row`);
for (const [, row] of siteContacts) if (row) fleetContacts.add(row);
// Solo driving (no fleet, no quarry) keeps its own order of the same rows: tall moves after every other site,
// and the park after tall. This is kept history, not a known overlap rule. The old hand-written solo resolver got tall
// at its end with the turbines (#9), and the park after it when Kicker Field opened (#57), so ordinary rides kept their
// exact poses. No known overlap depends on this order; the works yard and Kicker Field are the one pair where it could.
// A new site row lands in both lists, with the same neighbours; only its place next to tall and the park differs.
const soloContacts = new AreaContacts();
for (const [, row] of [...siteContacts.filter(([name]) => name !== 'tall'), ...siteContacts.filter(([name]) => name === 'tall')]) if (row) soloContacts.add(row);
if (parkContacts) soloContacts.add(parkContacts);
if (import.meta.env.DEV && futureInterchange) expose({ futureContacts: { fleet: fleetContacts, solo: soloContacts } }, false);
if (props) fleetContacts.add({ revision: () => props.downCount, resolve: () => {}, allows: body => props.allowsFleetBody(body) });
if (roads.guardrails) registerRailContacts(fleetContacts, soloContacts, roads.guardrails, body => body === vehicle, vehicleSpec);
fleetContacts.add({ resolve: () => {}, allows: body =>
  insidePlayable(body.x, body.z, vehicle.bounds, vehicle.boundsExtension, body.spec.envelope.reach) });
// LOW (phones) builds the AI from the parked display models, without the car.
const aiDriver = aiDriverChunk ? new (await aiDriverChunk!.take().catch(partFailed)).PointTupperDriver(roads, terrain, fleetContacts, garageEntry.id, SEA_LEVEL, Math.random, undefined, LOW) : null;
if (aiDriver) scene.add(aiDriver.group);
// Get Fired's Boss (boss.ts), or in mail play the ride-along Boss (ride-along.ts), is built further down, with the run
// it watches; the physics below already serve it.
let boss: Boss | RideAlong | null = null;
let santa: SantaDriver | null = null;
let deckhand: Deckhand | null = null;
let fishing: Fishing | null = null;
// Time-travel seam: read the live era every call, so a runtime swap to 1884 hides the AI.
const aiDriverOn = () => driverLive(ERA.modern, !!multiplayer?.choice.on);
let towing: Towing | null = null;
let fleet: Fleet | null = null, updateFleetHud: (() => void) | null = null;
const syncReducedMotion = () => {
  reducedMotion = reducedMotionQuery?.matches ?? false;
  vehicle.reducedMotion = reducedMotion;
  if (fleet) for (const m of fleet.members) m.vehicle.reducedMotion = reducedMotion;
};
reducedMotionQuery?.addEventListener?.('change', syncReducedMotion);
syncReducedMotion(); // the setting may have changed while the land was loading
const aiObstacles = () => [...(towing?.bodies() ?? []), ...(fleet?.members.filter(m => m.state === 'PARKED' || m.state === 'DRIVEN').map(m => m.vehicle) ?? [])];
if (aiDriver) aiDriver.obstacles = () => [...aiObstacles(), ...(boss?.driver.onRoad ?? [])];
let drivenChanged: (() => void) | null = null;
let roadsidePlaying = false;
let hookPlaced = false, jumpPlacement = 0;
const jumpCheck = import.meta.env.DEV && params.get('jumpCheck') === '1';
const fishingCheck = import.meta.env.DEV && params.get('fishingCheck') === '1';
// Build breakable yard and field props after the shift names its protected places.
let yardProps: YardProps | null = null;
let stuntScore: StuntScore | null = null;
let rolloverFeedback: RolloverFeedback | null = null;
const resolveYardSolids = () => {
  if (endings.busy) return;
  canal?.resolve(vehicle, canalBeforeX, canalBeforeZ);
  if (aiDriverOn()) aiDriver?.resolve(vehicle);
  boss?.driver.resolve(vehicle);
  santa?.resolve(vehicle);
  if (fleet || quarry) fleetContacts.resolve(vehicle);
  else soloContacts.resolve(vehicle);
  stuntPark?.step(1/120,vehicle,started&&mode==='drive',jumpPlacement,false);
  fishing?.step(1 / 120, started && !shift.ended && !demo && mode === 'drive' && (!hookPlaced || fishingCheck), jumpPlacement);
  yardJob?.step(1 / 120, started && !shift.ended && !demo && mode === 'drive' && (!hookPlaced || jumpCheck), jumpPlacement);
  syncRoadScenePause();
  if (!scenePaused()) roadScene?.step(1 / 120, vehicle, horse ? roadsidePlaying : vehicle.damageActive);
  if (!scenePaused()) ambientTraffic?.step(1 / 120, vehicle);
  if (!scenePaused()) roadAnimals?.step(1 / 120, vehicle, horse ? roadsidePlaying : vehicle.damageActive);
  if (!scenePaused()) canal?.advance(1 / 120, vehicle, !multiplayer?.choice.on);   // the canal clock runs with the traffic
  if (!fleet && !quarry) ambientTraffic?.resolve(vehicle);   // otherwise fleetContacts, above, holds the traffic
  vehicle.crashDrive?.step(1 / 120);
  if (highway19?.sprint && started && !scenePaused() && garageEntry.id === 'car') highway19.sprint.step(1 / 120, vehicle, jumpPlacement);
  schoolBus?.setPaused(scenePaused());
  schoolBus?.step(1 / 120, vehicle, horse ? roadsidePlaying : vehicle.damageActive, jumpPlacement);
  yardProps?.step(1 / 120, vehicle, started && !shift.ended && !demo && mode === 'drive' && !scenePaused());
  if (fleet) fleet.resolve(); else towing?.step();
  airportDrag?.step(1 / 120, vehicle);
  stuntScore?.step(1 / 120, vehicle, started && !shift.ended && !demo && !tour && !cab?.driver.engaged && mode === 'drive' && !interiors.busy && !scenePaused(), jumpPlacement);
};
let civicHud: CivicHud | undefined;
void localCivics?.then(([index]) => { if (index) civicHud = new CivicHud(index, roads); });
/** The self-driving cab's driver and its panel, when the player rides in it (built below, with the map). */
let cab: import('./cab').CabRide | null = null, cabHeld = false;
let engineThrottle = 0;   // the pedal the vehicle really got this frame, for the engine sound
const engineMoment: DrivingMoment = { kind: '', speed: 0, throttle: 0, surface: '', airborne: false, grade: 0, towing: false, radio: false, slide: 0 };
function driveVehicle(dt: number, input: Input): void {
  // A wreck can coast, steer and brake, but the engine no longer drives it.
  if (vehicle.crashDrive?.wrecked && (input.throttle * vehicle.speed >= 0 || Math.abs(vehicle.speed) < .6)) {
    input = { ...input, throttle: 0, handbrake: input.handbrake || Math.abs(vehicle.speed)<.6 };
  }
  engineThrottle = input.throttle;
  if (vehicle.flipped) engineThrottle = 0;
  syncRoadScenePause();
  if (scenePaused()) return;
  canalBeforeX = vehicle.x; canalBeforeZ = vehicle.z;
  const activeFleet = fleet;
  const runDrive = () => terrain.withGroundContact(vehicle, () => fleet ? fleet.drive(dt, ride.input(input), resolveYardSolids) : vehicle.update(dt, ride.input(input), resolveYardSolids));
  if (stuntScore) stuntScore.withImpactWatch(vehicle, runDrive, activeFleet ? () => activeFleet.lastMoveRolledBack : undefined); else runDrive();
  if (!fleet) towing?.update();
  if (aiDriverOn()) aiDriver?.step(dt, vehicle);
  boss?.step(dt);
  santa?.step(dt, vehicle);
}
// For test scripts on the dev server only. Each call is guarded by import.meta.env.DEV so a production build drops the
// whole statement, arguments included. tools/yard-drive.mjs moves the car through this, and tools/fps-check.mjs
// reads from the renderer how many frames it has really drawn.
function expose(part: object, enumerable = true): void {
  if (import.meta.env.DEV) {
    const dev = window as unknown as { mmm?: object };
    // Keep live driven-vehicle accessors when adding development tools.
    const properties = Object.getOwnPropertyDescriptors(part);
    if (!enumerable) for (const property of Object.values(properties)) property.enumerable = false;
    const target = dev.mmm ??= {};
    for (const [name, property] of Object.entries(properties)) {
      // Data assignments still notify instrumentation installed before boot; incoming getters stay live.
      if ('value' in property && Object.getOwnPropertyDescriptor(target, name)?.set) Reflect.set(target, name, property.value);
      else Object.defineProperty(target, name, property);
    }
  }
}
if (import.meta.env.DEV) expose({ vehicle: new Proxy(vehicle, {
  getPrototypeOf() { return Object.getPrototypeOf(vehicle); },
  set(target, key, value) {
    if (['x', 'z', 'y', 'heading', 'vx', 'vz', 'vy', 'speed', 'airborne'].includes(String(key))) { hookPlaced = true; jumpPlacement++; }
    return Reflect.set(vehicle, key, value);
  },
  get(target, key) {
    const current = vehicle, value = Reflect.get(current, key);
    if (typeof value !== 'function') return value;
    return (...args: unknown[]) => {
      if (key === 'place' || key === 'restart' || key === 'respawn') { hookPlaced = true; jumpPlacement++; }
      return value.apply(current, args);
    };
  },
}), era: ERA, history, canal, scene, props, buildings, landmarks, harbourLights, tall, farLand, farTurbines, farVisibility, area: AREA, roads, edge, yard, ...(stuntPark ? { stuntPark, sunShadows } : {}), renderer, grass, trees, terrain, camera, driveVehicle, chase, water: waterReflections, detail, quality, picture, coast, culverts: culvertMouths, low: LOW });
if (import.meta.env.DEV && multiplayer) expose({ mp: multiplayer });   // for tools/mp-game-check.mjs
const shiftArea = { id: AREA.id, route: AREA.route, village: manifest.village, roads, terrain, props, properties };
const mail = mailMode ? createMail(shiftArea, LOW, christmasSettings.active) : new SceneryContact(props);
scene.add(mail.group);
const phoneMailHud = mail instanceof Mail ? new PhoneMailHud(mail, touchDevice && !bare, bare) : null;
const mailScore = document.getElementById('mailScore');
const mailButton = document.getElementById('mailButton');
const mailPointers = new Set<number>();
let mailRequested = false, photoRequested = false;
mailButton?.addEventListener('pointerdown', (ev) => {
  ev.preventDefault(); ev.stopPropagation();
  mailButton.setPointerCapture(ev.pointerId); mailPointers.add(ev.pointerId); mailRequested = true;
  mailButton.classList.add('held');
});
const releaseMail = (ev: PointerEvent) => {
  mailPointers.delete(ev.pointerId);
  if (!mailPointers.size) mailButton?.classList.remove('held');
};
mailButton?.addEventListener('pointerup', releaseMail);
mailButton?.addEventListener('pointercancel', releaseMail);
mailButton?.addEventListener('lostpointercapture', releaseMail);
addEventListener('blur', () => { mailRequested = false; mailPointers.clear(); mailButton?.classList.remove('held'); });
const animals = AREA.animals && !tourConfig ? new Animals(roads, terrain, buildingList, manifest.village) : null;
if (animals) animals.drone = droneVehicle;
// The cat's place is read from land tiles; a failed read is a land that could not load (area-screen.ts).
// Any other fault in choosing the animals' places still stops the start with its own message (page-state.ts).
await animals?.ready.catch((error: unknown) => {
  if (!(error instanceof CatTileUnread)) throw error;
  console.error(error);
  return showAreaScreen('The land could not load. Retry this area.', true);
});
if (animals) {
  scene.add(animals.group);
  if (christmasBull) animals.setBullAccessory((rig, blender) => christmasBull.attach(rig, blender));
}

// ---- modes --------------------------------------------------------------------------------
// drive: behind the car. fly: the camera drone (F, drone.active), or a free camera for the fixed views and ?cam.
let mode: 'drive' | 'fly' = AREA.fixedShots && params.has('shot') || params.has('cam') ? 'fly' : 'drive';
let view: 'chase' | 'seat' = params.get('view') === 'seat' ? 'seat' : 'chase';
/** V: inside or outside. From the view beside a cab stop it first goes back to the cab. */
function turnView(): void { if (!cab?.fares?.scene.leaveView()) view = view === 'chase' ? 'seat' : 'chase'; }
let ferry: ReturnType<typeof import('./ferry-rehearsal').rehearseFerry | typeof import('./train-concert').trainConcert> | null = null;
const devHooks = new DevHooks(params);
const demo = devHooks.demo;   // seconds of self-driving, including production screenshot links
let yaw = 0, pitch = 0, flySpeed = 40, pendingShot: Shot | null = null;
let waitingToDrive = true;
const drone = new Drone();
const terrainReadyAt = createTerrainReady(terrain);
scene.add(drone.group);
// The drone's floor reads the roofs that are drawn: the surveyed boxes less those Mabou's main street replaces, and the
// hand-built main street's own roofs, measured from its geometry once each place is built. 1884 draws other roofs.
const mappedRoofs = villageSite && buildingList ? buildingList.filter(villageSite.keepRoof) : buildingList;
const roofList=shops && mappedRoofs ? mappedRoofs.filter(b=>shops.keepRoof(b)) : mappedRoofs;
const boxRoofAt = roofHeights(ERA.modern && roofList ? drawnWithout(mabouSite ? mabouSite.drawn(roofList) : roofList, princeBox, blackstoneBox, brookVillageBoxes?.store ?? null, brookVillageBoxes?.church ?? null, portHoodGasBox) : [], manifest.village, EXAG, SEA_LEVEL);
// Also include landmarks (churches and spires) and surveyed boxes replaced by non-Mabou hand-built sites (yard, home, church, village, hawkesbury, porch).
const extraRoofAt = ERA.modern ? (() => {
  const keptIds = new Set((drawnBuildings ?? []).map(b => b.id));
  const extra: Pick<Building, 'x' | 'y' | 'ground' | 'axisDeg' | 'length' | 'width' | 'eave' | 'ridge' | 'shape'>[] =
    (mabouSite ? mabouSite.drawn(mappedBuildings) : mappedBuildings).filter(b => !keptIds.has(b.id) && b.id !== princeBox?.id && b.id !== blackstoneBox?.id && b.id !== brookVillageBoxes?.store.id && b.id !== brookVillageBoxes?.church.id && b.id !== portHoodGasBox?.id && !postOfficeReplaced.has(b.id) && !creignishHallReplaced.has(b.id) && !granvilleGreenReplaced.has(b.id) && !canalBogusGroups.has(b.buildingId ?? b.id) && !goneIds.has(b.buildingId ?? b.id))
      .map(b => ({ ...b, floorGround: undefined }));
  if (hawkesburySite) extra.push(...hawkesburySite.roofBoxes());
  if (marina) extra.push(...marina.roofs);
  if (shops) extra.push(...shops.roofs);
  if (shops?.rail) extra.push(shops.rail);
  if (shops) extra.push(...shops.outsideRoofs,...shops.porchRoofs);
  if (includeHemlock) extra.push({x:hemlock.e,y:hemlock.n,ground:hemlock.g,axisDeg:0,shape:'tank',
    length:hemlock.diameter,width:hemlock.diameter,eave:hemlock.shellHeight,ridge:hemlock.shellHeight+hemlock.roofHeight+.77});
  if (princeSite) extra.push(...princeSite.roofBoxes());
  if (blackstoneSite) extra.push(...blackstoneSite.roofBoxes());
  if (brookVillageSite) extra.push(...brookVillageSite.roofBoxes());
  if (portHoodGasSite) extra.push(...portHoodGasSite.roofBoxes());
  if (propertyLooks?.roofBoxes.length) extra.push(...(villageSite ? propertyLooks.roofBoxes.filter(villageSite.keepRoof) : propertyLooks.roofBoxes));
  for (const lm of landmarkList) {
    const a = lm.axisDeg * Math.PI / 180, alongX = Math.sin(a), alongZ = -Math.cos(a), acrossX = Math.cos(a), acrossZ = Math.sin(a);
    let lo = Infinity, hi = -Infinity, wl = Infinity, wh = -Infinity;
    for (const [e, n] of lm.footprint) {
      const dx = e - lm.x, dz = lm.y - n, u = dx * alongX + dz * alongZ, v = dx * acrossX + dz * acrossZ;
      lo = Math.min(lo, u); hi = Math.max(hi, u); wl = Math.min(wl, v); wh = Math.max(wh, v);
    }
    const midU = (lo + hi) / 2, midV = (wl + wh) / 2;
    extra.push({ x: lm.x + alongX * midU + acrossX * midV, y: lm.y - (alongZ * midU + acrossZ * midV), ground: lm.ground,
      axisDeg: lm.axisDeg, length: hi - lo, width: wh - wl, eave: lm.eave, ridge: lm.ridge });
    if (lm.spire) extra.push({ x: lm.spire.x, y: lm.spire.y, ground: lm.ground,
      axisDeg: lm.axisDeg, length: 7, width: 7, eave: lm.spire.height, ridge: lm.spire.height, shape: 'tank' });
  }
  return extra.length ? roofHeights(extra, manifest.village, EXAG, SEA_LEVEL) : null;
})() : null;
const roofAt = (x: number, z: number) => Math.max(boxRoofAt(x, z), builtPlaces.village?.roofAt(x, z) ?? -Infinity, mabouMain ? mabouMain.roofAt(x, z) : -Infinity, postOffice ? postOffice.roofAt(x, z) : -Infinity, creignishHall ? creignishHall.roofAt(x, z) : -Infinity, granvilleGreen ? granvilleGreen.roofAt(x, z) : -Infinity, waterfrontParkSite ? waterfrontParkSite.roofAt(x, z) : -Infinity, brookVillage ? brookVillage.roofAt(x, z) : -Infinity, portHoodGas ? portHoodGas.roofAt(x, z) : -Infinity, extraRoofAt ? extraRoofAt(x, z) : -Infinity);
if (import.meta.env.DEV) expose({ drone });

function applyShot(s: Shot) {
  drone.stow(); droneSticks?.show(false);
  mode = 'fly';
  const p = toWorld(s.e, s.n);
  yaw = -THREE.MathUtils.degToRad(s.heading);
  pitch = THREE.MathUtils.degToRad(s.pitch);
  camera.fov = s.fov;
  camera.position.set(p.x, s.abs !== undefined ? s.abs * EXAG : 80, p.z);
  pendingShot = s.eye !== undefined ? s : null;   // settle on the ground once it has loaded
  resize();
}

// Today's run starts every try at its seeded place, not at the first stop of the route.
const dailyPose = DAILY ? startKey(DAILY.start, roads.roads, vehicle.bounds) : null;
function placeFirstStop(kind: 'start-over' | 'new-visit' = 'start-over'): boolean {
  const start = (AREA.route ? shift.run.start : null) ?? roadStart(roads.roads);
  const futureStart = futurePortHastings
    ? { x: FUTURE_PH.defaultStart.e - manifest.village[0], z: manifest.village[1] - FUTURE_PH.defaultStart.n, heading: FUTURE_PH.defaultStart.heading }
    : undefined;
  const namedStart = AREA.id === 'westbay' && ERA.modern && params.get('poster') === 'sugar-camp-quarry' ? sugarCampStart(roads.roads, manifest.village, vehicle.bounds!) : undefined;
  const pose = futureStart ?? namedStart ?? dailyPose ?? start ?? { x: 0, z: 0, heading: Math.PI / 4 };
  // The poster start always faces south, toward the quarry, on Start over too.
  const southward = namedStart ? (candidate: { heading: number }) => Math.cos(candidate.heading) < 0 : undefined;
  if (fleet) return kind === 'new-visit' ? fleet.startVisit(pose.x, pose.z, pose.heading, southward) : fleet.restart(pose.x, pose.z, pose.heading, 'start-over', southward);
  return vehicle.restart(pose.x, pose.z, pose.heading);
}
// Boxes within 12 m of the wall, or past it, are left to the next carrier.
if (edge) { const [bx0, bz0, bx1, bz1] = edge.bounds; Route.reachable = (x, z) => x > bx0 + 12 && x < bx1 - 12 && z > bz0 + 12 && z < bz1 - 12; }
const resets: Array<() => void> = [];
// Named slots preserve the old reset order, independent of feature construction order.
const resetSlot = { interiors: 0, relief: 1, yardJob: 2, fishing: 3, roadScene: 4, schoolBus: 5, stuntPark: 6, roadAnimals: 7, stuntScore: 8, cattle: 9, traffic: 10 };
let resetShiftWeather: (() => void) | null = null;
const shift = mail instanceof Mail ? startShift(shiftArea, mail, {
  low: LOW, params, fired: firedMode, day: DAILY?.day ?? 0, restart: () => {
    multiplayer?.reset();
    smashing?.reset(); resets.forEach(reset => reset()); resetShiftWeather?.(); hookPlaced = false; jumpPlacement++; if (placeFirstStop()) mountainHint?.clearActive(); churchParcel?.reset(); bullPaint?.resetForNewShift(); exitAllDriveInViews(); waitingToDrive = true; keys.clear(); pointers.clear(); mailPointers.clear(); mailRequested = photoRequested = false;
    touch.steer = touch.throttle = 0; camReady = false; mode = 'drive'; drove = demo; devHooks.reset();
  },
}) : new FreeDrive(roads, manifest.village);
if (shift instanceof Shift) shift.endsAtSix = !DAILY;
const roadScene = AREA.roadScene && shift instanceof Shift ? new RoadScene(roads, terrain, shift, params) : null;
resets[resetSlot.roadScene] = () => roadScene?.reset();
if (roadScene) { scene.add(roadScene.group, roadScene.painter.group); vehicle.placementGuard = pose => roadScene.allowPlacement(pose, vehicleSpec); }
// The Highway 19 study includes traffic on the dev server. Other checks request it with trafficCheck=1.
const trafficWanted = crashMode ? true : highway19 ? !highway19.gt : params.get('trafficCheck') === '1' || !import.meta.env.DEV && !isTestVisit(params);
const ambientTraffic = !tourConfig && ERA.modern && params.get('traffic') !== '0' && trafficWanted && !futurePortHastings ? new AmbientTraffic(roads, terrain, LOW) : null;
if (ambientTraffic && !highway19) {
  const signed: { network?: import('./traffic-flow').SignedRoads; placed: readonly unknown[] } | null = roadSigns;
  ambientTraffic.regional(AREA.id, () => weather.hour, roadSigns?.placed, signed?.network);
  resets[resetSlot.traffic] = () => ambientTraffic.reset();
}
// A deck counts only within reach of the body's own height (#156), so a car under an overpass reads the lower road.
const bodyGround = (x: number, z: number, referenceY?: number): number | null => { const g = terrain.heightAt(x, z, referenceY), deck = roads.deckHeight(x, z); return g === null ? null : deckCounts(deck, referenceY, terrain.cartRoads) ? Math.max(deck, g) : g; };
let smashing: import('./gameplay/smash-session').SmashSession | null = null;
if (smashEligible) {
  const [{ CrashDrive }, { SmashSession }, { CrashSites }, { RoadsideDamage }, { RailBreaks }] = await smashChunk!.take().catch(partFailed);
  const drive = new CrashDrive(vehicle,scene,LOW,!noHud,crashMode,(x,z,y)=>y===undefined ? terrain.heightAt(x,z) : bodyGround(x,z,y));
  if(buildings)novemberBuildings?.attach(buildings.mesh);
  const roadside = new RoadsideDamage(terrain,trees,props,roadSigns,lights,drive);
  roadside.onPost = (x, z, down) => night?.setPost(x, z, down);
  drive.roadside = roadside;
  if (roads.guardrails) roads.guardrails.breaks = drive.rails = new RailBreaks(drive);
  if (props) {
    props.onPostHit = (x,z,speed) => vehicle.crashDrive?.yardImpact(x,z,speed);
    props.explosivePosts = () => !!vehicle.crashDrive?.invincible;
  }
  const sites = buildingSolids && crashSpans && buildings && drawnOrdinaryBuildings
    ? new CrashSites(buildings,filterGoneBuildings(drawnOrdinaryBuildings,solidGoneIds),
      manifest.village,crashSpans,buildingSolids,()=>vehicle,drive.hit,AREA.buildingSolids,hawkesbury?.facings,
      crashMode ? undefined : hawkesburySite?.properties ?? new Map())
    : undefined;
  drive.sites = sites;
  const help = shift instanceof Shift
    ? bindSmashPenalties(shift,drive,()=>vehicle,props,roadside,sites)
    : undefined;
  smashing = new SmashSession(drive,vehicle,ambientTraffic,params,help,!noHud,!!multiplayer?.choice.on,!!highway19?.sprint);
  // Every repair goes through the shift's own bill: impacts, landings, rough ground, mailboxes and yards.
  shift.damage.spared = () => !!vehicle.crashDrive?.invincible;
}
if (ambientTraffic && highway19) highway19.traffic(ambientTraffic);
if (ambientTraffic) { scene.add(ambientTraffic.group); fleetContacts.add(ambientTraffic); }
// At Canso the traffic stops at the closed canal barrier and its queue, and holds the transit while it is on the span.
if (canal && ambientTraffic) { ambientTraffic.others = canal.drivers; ambientTraffic.keepOut = canal.keepOut; canal.traffic = ambientTraffic.cars; }
// Traffic and the Point Tupper drivers use the lights shown at the junctions.
if (ambientTraffic && townStreets) ambientTraffic.signals = trafficSignals;
if (unityGate) {
  if (ambientTraffic) unityGate.traffic = ambientTraffic.cars;
  unityGate.others = approach => {
    if (aiDriver && aiDriverOn()) for (const car of aiDriver.onRoad) approach(car,car.speed);
    if (boss) for (const car of boss.driver.onRoad) approach(car,car.speed);
    if (fleet) for (const m of fleet.members) if (m.state==='PARKED') approach(m.vehicle,0);
  };
  unityGate.trailer = () => towing?.attached ? towing : null;
}
if (aiDriver) {
  aiDriver.signals = trafficSignals;
  if (ambientTraffic) {
    aiDriver.traffic = ambientTraffic.cars;
    if (canal) ambientTraffic.extraOthers = aiDriver.onRoad;
    else ambientTraffic.others = aiDriver.onRoad;
  }
}
if (import.meta.env.DEV) expose({ ambientTraffic });
if (import.meta.env.DEV && highway19?.sprint) expose({ sprint19: highway19.sprint }, false);
const schoolBus = ERA.modern && AREA.schoolBus && shift instanceof Shift ? new SchoolBus(roads, terrain, shift) : null;
// The score stream names real places where nothing scores: church grounds, cemeteries and the school bus stop.
const scorePlaceAt = (() => {
  const stop = { x: 0, z: 0, heading: 0 }; schoolBus?.road?.at(BUS.stop, BUS.lane, stop);
  const zones = [...churchZones(landmarkList, manifest.village), ...schoolBus?.road ? [{ place: 'busStop', ...stop, radius: BUS_STOP_RADIUS }] : []];
  const cemetery = cemeteries ? (x: number, z: number) => cemeteries.excludes(x + manifest.village[0], manifest.village[1] - z) : undefined;
  return (x: number, z: number) => placeAt(x, z, zones, cemetery);
})();
if (shift instanceof Shift) {
  shift.placeAt = scorePlaceAt;
  if (schoolBus) schoolBus.onPass = p => shift.reportScore('schoolBus', p.x, p.z, p.speed);
}
// Share the same yards in solo driving. Only a shift files complaints and keeps score.
if (ERA.modern && (mailMode || smashEligible) && params.get('yardProps') !== '0' && properties.length) {
  const VX = manifest.village[0], VZ = manifest.village[1], houseBoxes = new Set(buildings?.clear ?? []);
  const near = (kinds: (k: number) => boolean) => (x: number, z: number, reach: number) => {
    const h = roads.nearest(x, z, reach, r => kinds(r.kind));
    return h && { dist: h.dist, x: h.x, z: h.z, heading: h.heading, halfWidth: h.road.halfWidth };
  };
  const placedYards = placeYard({
    driveways: townStreets?.driveways,
    buildings: properties.map(b => ({ id: b.id, x: b.x - VX, z: VZ - b.y, kind: b.kind,
      openYard: !!propertyLooks?.styles[b.id]?.miniHome, axis: b.axisDeg * Math.PI / 180, length: b.length, width: b.width })),
    mailboxes: [...props?.activeMail ?? [], ...props?.sites ?? []],
    publicRoad: near(k => k >= 1 && k <= 3), anyRoad: near(() => true), place: scorePlaceAt,
    // Hand-built sites and landmarks stay clear; ordinary buildings are kept clear by the oriented rule instead
    // (their own clear boxes would push most yard props out of the yards).
    excluded: [...placeBoxes(terrain.sites), ...(coast ? [coast.site.box] : []),
      ...detachedBoxes, ...clear.filter((b: number[]) => !houseBoxes.has(b) && !lotTreeClear.has(b)).map((b: number[]): [number, number, number, number] => [b[0], b[1], b[2], b[3]])],
  });
  const yardList = shops?.openLawns(placedYards) ?? placedYards;
  // On touch devices, let input and painting run before building the yard meshes.
  if (touchDevice) await nextTask();
  yardProps = new YardProps(yardList, terrain, LOW || touchDevice);
  // Yards belong to every mail shift. In free driving they follow the switch.
  if (!mailMode) yardProps.enabled = () => !!vehicle.crashDrive;
  // No parked car or mower stands in a fence, a clothesline or a woodpile: where these are out, a lot prop on one is left out.
  lotProps?.clearOf(yardList.map(p => ({ x: p.x, z: p.z, heading: p.yaw, half: YARD_SIZE[p.kind].half, halfWidth: YARD_SIZE[p.kind].halfWidth })));
  scene.add(yardProps.group);
  if (shift instanceof Shift) {
    shift.yard = yardProps; yardProps.reset(shift.career.day);
  } else yardProps.reset(1);
  yardProps.onBreak = (p,speed,byBale) => {
    if (shift instanceof Shift) shift.propBroken(scoreKind(p.kind),p.owner,p.x,p.z,speed,byBale);
    if (byBale) vehicle.crashDrive?.destroyedAt(p.kind,p,speed);
    else vehicle.crashDrive?.yardImpact(p.x,p.z,speed,p.kind);
  };
  yardProps.onImpact = speed => {
    if (vehicle.damageActive) shift.damage.hit('impact', speed);
    stuntScore?.noteImpact(speed);
  };
}
if (smashing && !mailMode) smashing.onReset = () => { yardProps?.reset(1); props?.resetShift(); };
if (import.meta.env.DEV) expose({ yardProps }, false);   // for tools/yard-props-browser.mjs; not enumerable: ui-check pins the public key set
resets[resetSlot.schoolBus] = () => schoolBus?.reset();
resets[resetSlot.stuntPark]=()=>stuntPark?.reset();
if (schoolBus) {
  scene.add(schoolBus.group);
  fleetContacts.add({ resolve: body => pushOut(body, schoolBus.placementSolids, true), allows: body => schoolBus.allows(body, body.spec) });
  const previousGuard = vehicle.placementGuard;
  vehicle.placementGuard = pose => (!previousGuard || previousGuard(pose)) && schoolBus.allows(pose, vehicleSpec);
}
// Deer, foxes and a rare moose on the paved and gravel roads of a mail day (a roadside scene, so mail areas only: never the
// Canso canal span). The same gate as the traffic: players get them; the dev server and test visits only with wildlife=1,
// so existing checks keep their scenes. A multiplayer room clears them, as it clears the traffic.
const wildlifeWanted = params.get('wildlife') === '1' || !import.meta.env.DEV && !isTestVisit(params);
const animalApart: { x: number; z: number }[] = roadScene ? [roadScene.centre] : [];
// The school bus loop too: its STOP hint must never share the HUD line with an animal's, nor its lane with one.
if (schoolBus?.road) for (let along = 0; along < schoolBus.road.cumulative.at(-1)!; along += 50) { const p = { x: 0, z: 0, heading: 0 }; schoolBus.road.at(along, 0, p); animalApart.push(p); }
const roadAnimals = ERA.modern && shift instanceof Shift && wildlifeWanted ? new RoadAnimals(roads, terrain, shift,
  [...(coast ? [coast.site.box] : []), ...(props?.railObstacles ?? []).map(p => { const r = (p.radius ?? 1) + 1; return [p.x - r, p.z - r, p.x + r, p.z + r]; })],
  animalApart) : null;
// The dogs, the bull and the cows keep their roads: their homes are chosen after the first frames.
if (roadAnimals && animals) void animals.ready.then(() => { animalApart.push(...animals.places); });
resets[resetSlot.roadAnimals] = () => roadAnimals?.reset();
// Built after the fish truck, painter and school bus: shift.roadside order is HUD priority, and theirs comes first.
if (roadAnimals) scene.add(roadAnimals.group);
if (import.meta.env.DEV) expose({ roadAnimals });
const fleetPart = fleetChunk ? await fleetChunk!.take().catch(partFailed) : null;
if (ERA.modern && garageEntry.id === 'truck' && ['1', 'empty'].includes(params.get('trailer') ?? '')) {
  const { Towing, trailerHelpSetting } = await towingChunk!.take().catch(partFailed);
  if (!mailMode && roadScene) fleetContacts.add({ resolve: body => { if (roadScene.rules.enabled) pushOut(body, roadScene.placementSolids, true); } });
  // Without the fleet the trailer meets the same solid sites as the truck: soloContacts.
  const contacts = quarry || fleetEnabled(garageEntry, params, !mailMode, ERA.modern) ? fleetContacts : soloContacts;
  towing = new Towing(vehicle, terrain, roads, params.get('trailer') !== 'empty', touchDevice, { yard, scene: roadScene, bus: schoolBus, props, solids: hawkesbury ? [...hawkesbury.solids, ...postOffice?.solids ?? []] : churchSite || villageSite || mabouSite ? [...churchSite?.solids ?? [], ...villageSite?.solids ?? [], ...mabouSite?.solids ?? []] : undefined, contacts }, true, LOW);
  if (towing.attached) scene.add(towing.trailer.root);
  trailerHelpSetting(towing, document.getElementById('settings'), document.getElementById('startOver'));
  if (import.meta.env.DEV) expose({ towing });
  if (fleetEnabled(garageEntry, params, !mailMode, ERA.modern) && towing.attached) {
    fleet = new fleetPart!.Fleet(vehicle, towing, terrain, roads, scene, LOW, member => {
      garageEntry = member.entry; vehicleSpec = member.entry.spec; car = member.rig; vehicle = member.vehicle;
      night?.setCar(car);
      if (terrain.paved) terrain.paved.car = getDrivenVehicle();
      ride.select(getDrivenVehicle(), garageEntry); vehicle.touchSpeedLimit = mailMode; vehicle.desktopPull = !touchDevice && !LOW; vehicle.reducedMotion = reducedMotion;
      drivenChanged?.();
    }, SEA_LEVEL, fleetContacts, true);
    if (import.meta.env.DEV) expose({ fleet });
  }
} else if (!ERA.modern && garageEntry.id === 'truck' && ['1', 'empty'].includes(params.get('trailer') ?? '')) {
  console.warn('Trailers are not available in 1884; driving without a trailer.');
}
if (edge && ERA.modern && !tourConfig) edge.attachCrossings(crossingsForArea(AREA.id, manifest.mid), manifest.village, mailMode, mailMode || !!fleet);
// The animals keep clear of a hitched trailer as well as the truck.
if (roadAnimals && towing) roadAnimals.towed = towing;
// The racing car has no driving help. Keep the player's choice for the side by side that can replace it on the road.
let strongHelp = false;
if (touchDevice && !bare && !horse && !droneVehicle && ride.drivingHelp) {
  drivingHelpSetting(document.getElementById('settings'), document.getElementById('startOver'), strong => {
    strongHelp = strong;
    if (rideId() !== RACING_CAR) vehicle.strongHelp = strong;
    if (fleet) for (const m of fleet.members) m.vehicle.strongHelp = strong;
  });
  const help = document.getElementById('drivingHelp');
  if (help) help.hidden = !!gt;   // ride.select shows it after the change of ride
}
bindShiftWear(vehicle, shift.damage, horse, !touchDevice && !LOW);
if (import.meta.env.DEV) expose({ shift, roadScene, schoolBus, animals, sidewalks, aiDriver });
if (import.meta.env.DEV && night) expose({ night });   // for tools/night-shots.mjs and the guard rail night pictures
// Outside the mail game a door is only a place to look: no shift, no receipt. Mabou has no such door, so it stays quiet.
const churchRoom = churchSite ? await churchRoomChunk!.take().catch(partFailed) : null;
const depotRoom = depotRoomChunk ? await depotRoomChunk!.take().catch(partFailed) : null;
const counterRoom = counterRoomChunk ? await counterRoomChunk!.take().catch(partFailed) : null;
// Taken here and built far below, in their old order. The keys and buttons in between read what is made after them, so
// the boot must not wait there.
const firedPart = firedChunk ? await firedChunk!.take().catch(partFailed) : null;
const dailyPart = dailyChunk ? await dailyChunk!.take().catch(partFailed) : null;
const bossPart = bossChunk ? await bossChunk!.take().catch(partFailed) : null;
const rideAlongPart = rideAlongChunk ? await rideAlongChunk!.take().catch(partFailed) : null;
const santaPart = santaChunk ? await santaChunk!.take().catch(partFailed) : null;
const aerialPart = aerialChunk ? await aerialChunk!.take().catch(partFailed) : null;
const bossLook = readBossLook(params);
let depotRoomLoaded: typeof import('./interior-depot') | null = depotRoom;
const ensureDepotRoom = async () => depotRoomLoaded ??= await import('./interior-depot');
let counterRoomLoaded: typeof import('./interior-judique-counter') | null = counterRoom;
const ensureCounterRoom = async () => counterRoomLoaded ??= await import('./interior-judique-counter');
// Depot and Judique store counter doors never file an 'indoors' shift complaint on exit.
const DEPOT_DOORS = new Set(['depot', 'depot-loading', 'depot-interrogation', 'boss-looks', JUDIQUE_COUNTER_DOOR_ID]);
let onDepotExit: ((doorId: string) => void) | null = null;
const interiors = mailMode ? new Interiors(() => shift.career.day, () => clock(shift.elapsed, shift.endTime), receipt => {
  if (DEPOT_DOORS.has(receipt.door.id)) onDepotExit?.(receipt.door.id); else shift.interiorResult(receipt);
}, bare)
  : (churchRoom || depotRoom || counterRoom) ? new Interiors(() => 0, () => '', receipt => {
    if (DEPOT_DOORS.has(receipt.door.id)) onDepotExit?.(receipt.door.id);
  }, bare) : quietInteriors();
if (testPark && !fleet) {
  // Adding the park must not change other sites' placement checks for an ordinary ride.
  const previousGuard = vehicle.placementGuard;
  vehicle.placementGuard = pose => (!previousGuard || previousGuard(pose))
    && (!testPark.contains(pose.x, pose.z, vehicle.spec.envelope.reach) || testPark.placementAllowed(pose, vehicle.spec));
} else if (stuntPark) {
  for (const actor of fleet ? fleet.members.map(m => m.vehicle) : [vehicle]) {
    // A placement over joined terrain must use the deck within reach of its own height; outside the park defer to prior bindings.
    fleetContacts.bindVehicle(actor, pose => stuntPark.contains(pose.x, pose.z, actor.spec.envelope.reach) ? terrain.heightAt(pose.x, pose.z, pose.y) : undefined);
  }
}
const mineSite = AREA.colliery ? new MineSite(roads, terrain, vehicle.bounds, manifest.village, SITE.brand === 'just') : null;
if (mineSite) scene.add(mineSite.group);
if (mineSite?.roadPoint) interiors.register({ id: 'mine', name: 'Mabou Mines', position: mineSite.roadPoint, radius: 14,
  prompt: 'Parcel for the night shift. Signature required.', create: day => new MineInterior(day) });
if (AREA.colliery && params.get('interior') === 'mine') interiors.enter('mine');
// Only under the invented name: a 'named' yard would need the owners' own name on this door too.
if (yardSite?.mode === 'invented') interiors.register(plantDoor(yardSite));
if (yardSite?.mode === 'invented' && params.get('interior') === 'plant') interiors.enter('plant');
if (churchSite && churchRoom) interiors.register(churchRoom.churchDoor(churchSite, mailMode));
if (churchRoom && params.get('interior') === 'church') interiors.enter('church');
let pendingInterrogation: { reason: InterrogationReason; complaints: readonly InterrogationComplaint[]; day: number; advanceAfter: boolean } | null = null;
let pendingCounterComplaints: readonly CounterComplaintInput[] | null = null;
let pendingOfficeJump = false;
let depotOpening = false;
let counterOpening = false;
let depotGen = 0;   // a reset while a depot or counter room loads cancels that opening and its fallback
resets[resetSlot.interiors] = () => { pendingOfficeJump = false; pendingInterrogation = null; pendingCounterComplaints = null; depotGen++; depotOpening = false; counterOpening = false; interiors.reset(); };
function registerDepotRooms(mod: typeof import('./interior-depot')): void {
  if (!interiors.doors.has('depot-loading')) {
    interiors.register({
      id: 'depot-loading', name: 'Port Hood Mail Depot', position: { x: 0, z: 0 }, radius: 0,
      prompt: '', leave: touchDevice ? 'SKIP' : 'SKIP · Esc', repeat: true,
      create: day => new mod.DepotLoadingInterior({
        day: Math.max(1, day || shift.career.day),
        double: shift instanceof Shift ? (shift.career.double || !!shift.career.stormCarried) : false,
        stops: shift instanceof Shift ? shift.stops : 0,
        look: bossLook,
        touch: touchDevice,
        christmas: christmasSettings.active,
        carTopper: christmasCar?.mode ?? christmasSettings.topper,
      }),
    });
  }
  if (!interiors.doors.has('depot-interrogation')) {
    interiors.register({
      id: 'depot-interrogation', name: 'The Boss’s office', position: { x: 0, z: 0 }, radius: 0,
      prompt: '', leave: touchDevice ? 'LEAVE' : 'LEAVE · Esc', repeat: true, afterShift: true,
      create: day => new mod.DepotInterrogationInterior({
        reason: pendingInterrogation?.reason ?? 'visit',
        day: pendingInterrogation?.day ?? Math.max(1, day || shift.career.day),
        complaints: pendingInterrogation?.complaints ?? [],
        look: bossLook,
        touch: touchDevice,
      }),
    });
  }
  if (!interiors.doors.has('boss-looks')) {
    interiors.register({
      id: 'boss-looks', name: 'The Boss · character options', position: { x: 0, z: 0 }, radius: 0,
      prompt: '', leave: 'CLOSE · Esc', repeat: true, afterShift: true,
      create: () => new mod.BossLooksInterior(),
    });
  }
}
async function openDepotLoading(): Promise<void> {
  if (depotOpening || interiors.busy || !(interiors instanceof Interiors)) return;
  depotOpening = true;
  const gen = depotGen;
  try {
    const mod = await ensureDepotRoom();
    if (gen !== depotGen || interiors.busy || (shift instanceof Shift && shift.ended)) return;
    registerDepotRooms(mod);
    interiors.enter('depot-loading');
  } catch (e) {
    console.warn('Depot loading bay unavailable', e);
  } finally {
    if (gen === depotGen) depotOpening = false;   // a reset already released the lock, maybe to a newer opening
  }
}
async function openDepotInterrogation(info: { reason: InterrogationReason; complaints: readonly InterrogationComplaint[]; day: number; advanceAfter: boolean }): Promise<void> {
  if (depotOpening || interiors.busy || !(interiors instanceof Interiors)) return;
  depotOpening = true;
  const gen = depotGen;
  pendingInterrogation = info;
  const report = document.getElementById('shiftReport');
  const hadReport = !!report && !report.hidden;
  if (report) report.hidden = true;
  let startDay = false;
  try {
    const mod = await ensureDepotRoom();
    if (gen !== depotGen) return;   // the reset cleared this opening; a newer one may own pendingInterrogation
    if (interiors.busy) {
      if (report && hadReport) report.hidden = false;
      pendingInterrogation = null;
      return;
    }
    registerDepotRooms(mod);
    interiors.enter('depot-interrogation');
  } catch (e) {
    console.warn('Depot interrogation room unavailable', e);
    if (gen !== depotGen) return;
    pendingInterrogation = null;
    // From "Start day N": the day still turns over, so a room that cannot load never strands the report.
    if (info.advanceAfter && shift instanceof Shift) startDay = true;
    else if (report && hadReport) report.hidden = false;
  } finally {
    if (gen === depotGen) depotOpening = false;   // a reset already released the lock, maybe to a newer opening
  }
  if (startDay && shift instanceof Shift) {
    shift.advanceToNextDay();
    if (!stormDay?.maybeOffer() && depotAutoLoad) void openDepotLoading();
  }
}
if (depotRoom) {
  registerDepotRooms(depotRoom);
  if (depotSite && SITE.brand !== 'just') interiors.register(depotRoom.depotDoor(depotSite, bossLook, () => { pendingOfficeJump = true; interiors.leave(); }, touchDevice, christmasSettings.active, () => christmasCar?.mode ?? christmasSettings.topper));
  if (depotInteriorParam === 'depot-loading') interiors.enter('depot-loading');
  else if (depotInteriorParam === 'depot-interrogation') {
    pendingInterrogation = { reason: 'suspension', day: Math.max(1, shift.career.day), complaints: [], advanceAfter: false };
    interiors.enter('depot-interrogation');
  } else if (depotInteriorParam === 'boss-looks') interiors.enter('boss-looks');
}
function registerJudiqueCounter(mod: typeof import('./interior-judique-counter')): void {
  if (!interiors.doors.has(JUDIQUE_COUNTER_DOOR_ID)) {
    interiors.register(mod.judiqueCounterDoor(
      manifest.village,
      () => pendingCounterComplaints ?? (shift instanceof Shift ? shift.complaints.all : []),
      touchDevice,
    ));
  }
}
async function openJudiqueCounter(complaints?: readonly CounterComplaintInput[]): Promise<void> {
  if (!counterEnabled(AREA.id, ERA.modern, SITE.brand, mailMode, params) || counterOpening || interiors.busy || !(interiors instanceof Interiors)) return;
  counterOpening = true;
  const gen = depotGen;
  pendingCounterComplaints = complaints ?? null;
  const report = document.getElementById('shiftReport');
  const hadReport = !!report && !report.hidden;
  if (report) report.hidden = true;
  try {
    const mod = await ensureCounterRoom();
    if (gen !== depotGen) return;
    if (interiors.busy) {
      if (report && hadReport) report.hidden = false;
      pendingCounterComplaints = null;
      return;
    }
    registerJudiqueCounter(mod);
    interiors.enter(JUDIQUE_COUNTER_DOOR_ID);
  } catch (e) {
    console.warn('Judique store counter unavailable', e);
    if (gen !== depotGen) return;
    pendingCounterComplaints = null;
    if (report && hadReport) report.hidden = false;
  } finally {
    if (gen === depotGen) counterOpening = false;
  }
}
if (counterRoom) {
  registerJudiqueCounter(counterRoom);
  if (depotInteriorParam === JUDIQUE_COUNTER_DOOR_ID) interiors.enter(JUDIQUE_COUNTER_DOOR_ID);
}
// The mini map and the bladder gauge build their own parts of the page.
const hikeBox = playableBox(manifest), hikes = mailMode || !ERA.modern ? [] : hikesFor(AREA.id, roads.roads, manifest.village, hikeBox);
const footpaths = !mailMode && hikes.length ? new Footpaths(hikes, terrain) : null;
if (footpaths) scene.add(footpaths.mesh);
const miniMap = noHud ? null : new MiniMap(roads, !mailMode, worldHikeLines(hikes, manifest.village));
if (miniMap) miniMap.cartMap = ERA.cartRoads;
const propertyLayer = propertyLines(miniMap, manifest.village, ERA.modern && params.get('era') !== '1884');
if (propertyLayer && !LOW) propertyLayer.setGround(new PropertyGround(terrain));
const journey = quarryFeature && quarrySite && tripId(params) ? new quarryFeature.QuarryJourney(params, roads, manifest.village, getDrivenVehicle, miniMap, await quarryFeature.loadQuarryRoute(roads.roads,terrain)) : null;
const mapStops: MapStop[] = [], mapMarks: MapMark[] = [], mapCars: { x: number; z: number }[] = [];
let mapTimer = 0;
function refreshMap(): void {
  mapStops.length = mapMarks.length = 0;
  multiplayer?.marks(mapCars);
  if (placesUI) mapMarks.push(...placesUI.marks);
  multiplayer?.gameMarks(mapMarks);
  if (props) for (const stop of shift.run.stops) {
    const i = stop.index, p = i < props.mail.length ? props.mail[i] : props.sites[i - props.mail.length];
    if (p) mapStops.push({ x: p.x, z: p.z, due: shift.remaining[i] > 0 });
  }
  // A place that already has its own mark does not get a second one for its door.
  for (const door of interiors.doors.values()) if (door.radius > 0 && !mapMarks.some(mark => mark.label === door.name)) mapMarks.push({ x: door.position.x, z: door.position.z, label: door.name, rank: 3, radius: door.radius });
  const fareStop = cab?.fares?.mapSpot;
  if (fareStop) mapMarks.push({ x: fareStop.x, z: fareStop.z, label: fareStop.label, rank: 0, colour: '#ffb14d' });
  if (santa?.mapSpot) mapMarks.push({ x: santa.mapSpot.x, z: santa.mapSpot.z, label: 'Santa', rank: 1, colour: '#e03535' });
}
let cachedSight: Occluders | null | undefined;
const bossSight = () => cachedSight === undefined
  ? (cachedSight = buildings ? new Occluders(buildings.clear as [number, number, number, number][]) : null)
  : cachedSight;
const liveReliefPeople = (player: { x: number; z: number }): ReliefPerson[] => {
  const out: ReliefPerson[] = [];
  if (roadScene?.painter.enabled && roadScene.painter.group.visible) {
    out.push({ kind: 'painter', x: roadScene.painter.pose.x, z: roadScene.painter.pose.z });
  }
  const visitor = roadScene?.visitorWitness;
  if (visitor) out.push({ kind: 'visitor', x: visitor.x, z: visitor.z });
  if (deckhand?.group.visible) {
    out.push({ kind: 'deckhand', x: deckhand.group.position.x, z: deckhand.group.position.z });
  }
  const crew = fishing?.crewWitness;
  if (crew) out.push({ kind: 'wharfCrew', x: crew.x, z: crew.z });
  if (yard) {
    for (const p of yard.witnesses()) out.push({ kind: 'yardCrew', x: p.x, z: p.z });
  }
  if (santa?.active && santa.group.visible) {
    out.push({ kind: 'santa', x: santa.vehicle.x, z: santa.vehicle.z });
  }
  if (boss?.driver.active && boss.group.visible && boss.witnesses(player.x, player.z)) {
    out.push({ kind: 'boss', x: boss.vehicle.x, z: boss.vehicle.z, verified: true });
  }
  return out;
};
const relief = mailMode ? new Relief(properties.filter((b) => b.kind === 'house').map((b) => ({ x: b.x - manifest.village[0], z: manifest.village[1] - b.y })),
  terrain, (o) => { if (o.seen) shift.seenAtRoadside(o.house, o.x, o.z, o.witness); if (params.has('relief')) console.log(`[relief] ${JSON.stringify(o)} calls ${shift.complaints.all.length}`); }, bare, {
    people: liveReliefPeople,
    blocked: (a, b) => !!bossSight()?.blocks(a, b) || !!yard?.blocksSight(a, b) || hillBetween(a, b, (x, z) => terrain.heightAt(x, z)),
  }) : quietRelief();
resets[resetSlot.relief] = () => relief.reset();
// The car radio plays the author's own songs when the build carries them (audio/radio.json). ?radio=0 leaves it out.
// It is fetched further down, once the title card exists.
let radio: Radio | null = null;
// Get Fired only: callers phone 94.9 about the run (party-line.ts), when the build carries recorded calls.
let partyLine: PartyLine | null = null;
// Test links: ?relief=0.9 sets the gauge (and shows it in a demo drive); ?break=1 steps out as soon as the car has stopped.
const reliefTest = Number(params.get('relief'));
if (reliefTest > 0) relief.level = Math.min(1, reliefTest);
const placeVisit = (x: number, z: number, heading: number) => fleet ? fleet.startVisit(x, z, heading) || fleet.visitQueued : vehicle.placeAt(x, z, heading);
const urlPlacement = fleet ? { bounds: vehicle.bounds, boundsExtension: vehicle.boundsExtension, place: placeVisit } : vehicle;
const startPlacement = fleet ? {
  get x() { return vehicle.x; }, get z() { return vehicle.z; }, get heading() { return vehicle.heading; },
  get placementGuard() { return vehicle.placementGuard; }, set placementGuard(guard: Vehicle['placementGuard']) { vehicle.placementGuard = guard; },
  restart(x: number, z: number, heading: number) { const guard = vehicle.placementGuard; fleet!.startVisit(x, z, heading, pose => guard?.(pose) !== false); },
} : vehicle;
// The daily run supplies the start unless the address bar supplies: ?at=east,north,heading
let crossingPosePlaced = false;
let explicitUrlPlaced = false;
{
  const at = params.get('at')?.split(',').map(Number);
  const driveAt = !mailMode && !params.has('at') ? readDrivePosition(params, manifest.village, vehicle.bounds, vehicle.boundsExtension) : undefined;
  // ?road=Mabou Harbour Road&f=0.4 puts the car on a named road, at a fraction of its longest piece.
  const named = params.get('road');
  const piece = named ? roads.roads.filter((r) => r.name?.toLowerCase() === named.toLowerCase() && !r.bridge).sort((a, b) => b.pts.length - a.pts.length)[0] : undefined;
  if (import.meta.env.DEV && (params.get('at') === 'wharf' || params.get('at') === 'wharf-road')) {
    const roadStart = params.get('at') === 'wharf-road';
    const p = toWorld(roadStart ? 618800.52 : 618657.9, roadStart ? 5105101.83 : 5104815.8);
    explicitUrlPlaced = placeVisit(p.x, p.z, THREE.MathUtils.degToRad(roadStart ? 168 : 165));
    hookPlaced = true; jumpPlacement++;
  } else if (piece) {
    const k = Math.min(piece.pts.length - 2, Math.floor(THREE.MathUtils.clamp(parseFloat(params.get('f') ?? '0.5'), 0, 1) * (piece.pts.length - 1)));
    const [ax, az] = piece.pts[k], [bx, bz] = piece.pts[k + 1];
    const flip = params.get('dir') === 'back' ? Math.PI : 0;
    explicitUrlPlaced = placeVisit(ax, az, Math.atan2(bx - ax, -(bz - az)) + flip);
  } else {
    const pose = at && at.length >= 2 ? at : driveAt;
    const placedUrlPose = !!(pose && placeUrlPose(urlPlacement, manifest.village, pose));
    explicitUrlPlaced = placedUrlPose;
    if (placedUrlPose && !at && driveAt) crossingPosePlaced = true;
    if (!placedUrlPose) {
      if (journey) journey.place(placeVisit);
      else {
        // ?start=mabou-harbour-road is a player's link: the title card stays, and only this first place changes.
        const start = params.get('start');
        const asked = airportDrag && start === dragModule?.DRAG_START_KEY
          ? { ...airportDrag.strip.start, distance: 0 } : startKey(start, roads.roads, vehicle.bounds, vehicle.boundsExtension);
        if (!asked || (!placeAtStart(startPlacement, asked) && !fleet?.visitQueued)) placeFirstStop('new-visit');
      }
    }
  }
}

scene.add(shift.group);
let christmasGalleryPose: GalleryPose | null = null;
if (!DAILY && christmasSettings.gallery && !tourConfig && christmasModules && finalBuildings && !params.has('at') && !params.has('road')) {
  const candidates = (mabouSite ? mabouSite.drawn(finalBuildings) : finalBuildings).filter(b => b.kind === 'house' && b.shape === undefined && (b.buildingId ?? b.id) === b.id);
  const wanted = christmasSettings.galleryHouse;
  const target = (wanted !== null ? candidates.find(b => (b.buildingId ?? b.id) === wanted) : undefined)
    ?? (christmasDisplays?.houses[0] ? candidates.find(b => (b.buildingId ?? b.id) === christmasDisplays.houses[0].buildingId) : undefined)
    ?? candidates[0];
  if (target) {
    christmasGalleryPose = christmasModules[2].galleryPoseForHouse(target, resolvedBuildingStyles?.[String(target.buildingId ?? target.id)], manifest.village, EXAG, SEA_LEVEL, view);
    placeVisit(christmasGalleryPose.x, christmasGalleryPose.z, christmasGalleryPose.heading);
    hookPlaced = true; jumpPlacement++;
  }
}
const activeCrossingArrival = crossingPosePlaced && !christmasGalleryPose ? crossingArrival : null;
if (activeCrossingArrival) ambientTraffic?.resumeCrossing(activeCrossingArrival.from, manifest.village, vehicle);
// Self-driving tour mode (?tour=lights): lazy-loaded so ordinary play downloads zero tour code.
const tourMod = tourConfig ? await tourChunk!.take().catch(partFailed) : null;
const parsedTour = tourMod ? tourMod.readTour(params) : null;
const tourRadioExplicit = params.has('radio');
const decoratedIds = christmasDisplays?.houses.length
  ? new Set(christmasDisplays.houses.map(h => h.buildingId))
  : undefined;
const tour: TourMode | null = tourMod && parsedTour ? new tourMod.TourMode(
  parsedTour,
  roads,
  properties.map(b => ({ id: b.buildingId ?? b.id, x: b.x - manifest.village[0], z: manifest.village[1] - b.y, kind: b.kind })),
  vehicle.bounds,
  vehicle.boundsExtension,
  !!nightLook,
  decoratedIds,
  AREA.id as DisplayArea,
) : null;
if (tour) {
  tour.placeStart(vehicle, params);
  christmasDisplays?.syncShowcase({ x: vehicle.x, z: vehicle.z }, terrain);
  if (import.meta.env.DEV) expose({ tour }, false);
}
// Dust from the rear wheels and the small meter, only while the ride drifts (drift-rules.ts).
const driftFeedback = new DriftFeedback(LOW, !bare);
scene.add(driftFeedback.mesh);
if (import.meta.env.DEV) expose({ driftFeedback });
stuntScore = createStuntScore({
  score: shift instanceof Shift ? shift.score : undefined,
  groundAt: (x, z, refY) => { const d = roads.deckHeight(x, z), g = terrain.heightAt(x, z, refY); if (g === null) return d; return d !== null && d <= refY + .25 ? Math.max(d, g) : g; },
  placeAt: scorePlaceAt,
  witness: shift instanceof Shift ? (x, z) => shift.witness(x, z) : undefined,
  time: shift instanceof Shift ? () => shift.elapsed / CLOCK_FACTOR : undefined,
  animals, roadAnimals, lotProps, roadScene, ambientTraffic,
  yardDog: () => yardDog, deckhand: () => deckhand,
  aiDriver: () => aiDriverOn() ? aiDriver?.onRoad : undefined,
  boss: () => boss?.driver.onRoad,
  parkedSets: [
    ...(yard ? [{ id: 'yard', solids: () => yard.parkedSolids }] : []),
    { id: 'home', solids: () => builtPlaces.home?.parkedSolids },
    { id: 'portHoodGas', solids: () => builtPlaces.portHoodGas?.parkedSolids },
    { id: 'brookVillage', solids: () => builtPlaces.brookVillage?.parkedSolids },
  ],
}, !bare);
rolloverFeedback = new RolloverFeedback(stuntScore.rolloverHost(), resetToRoad, !bare);
resets[resetSlot.stuntScore] = () => { stuntScore?.reset(); rolloverFeedback?.reset(); };
if (import.meta.env.DEV) expose({ stuntScore, rolloverFeedback }, false);   // not enumerable: ui-check pins the public key set
// The water on the rough stretches and the spray a wheel throws from it: one draw each, only where there is water.
const puddles = rough ? new Puddles(rough.field, terrain, LOW) : null;
if (puddles) scene.add(puddles.group);
// Not enumerable: tools/ui-check.mjs pins the listed dev keys. tools/rough-road-check.mjs and the browser probes read them.
if (import.meta.env.DEV) expose({ puddles, roughRoads: rough }, false);
if (import.meta.env.DEV) expose({ christmas: { settings: christmasSettings, displays: christmasDisplays, car: christmasCar, bull: christmasBull, gallery: christmasGalleryPose } }, false);
function switchToSideBySide(onSettled?: (ok: boolean, reason?: string) => void): { ok: boolean; pending?: boolean; reason?: string } {
  if (crashMode) return { ok: false, reason: 'Leave Crash Drive to switch vehicles.' };
  const targetId = defaultSideBySideId(GARAGE);
  const nextEntry = targetId ? GARAGE.find(e => e.id === targetId) : undefined;
  if (!nextEntry || ride.kind === nextEntry.id) return { ok: false, reason: 'Already in the side-by-side' };
  if (fleet) {
    return fleet.switchToMember('sxs', onSettled);
  }
  const cleanHooks = towing ? towing.cleanHooks() : { placementGuard: vehicle.placementGuard, onPlaced: vehicle.onPlaced };
  const buildRig = fleetRig;
  let nextCar: ReturnType<typeof fleetRig> | null = null;
  const swapped = safeSwapRide(vehicle, () => {
    nextCar = buildRig(nextEntry, mailMode, LOW, params, SITE.brand === 'just', ERA.modern);
    const next = nextEntry.ride
      ? legacyVehicle(nextEntry.ride(nextCar, terrain, roads, SEA_LEVEL, nextEntry.spec))
      : new Vehicle(nextCar, terrain, roads, SEA_LEVEL, nextEntry.spec);
    next.bounds = vehicle.bounds;
    next.boundsExtension = vehicle.boundsExtension;
    next.touchSpeedLimit = vehicle.touchSpeedLimit;
    next.reducedMotion = reducedMotion;
    next.desktopPull = vehicle.desktopPull;
    next.strongHelp = gt ? strongHelp : vehicle.strongHelp;
    next.damage = vehicle.damage;
    next.placementGuard = cleanHooks.placementGuard;
    next.canDrift = cab ? true : vehicle.canDrift;   // the self-driving cab turns it off while it drives
    next.onPlaced = cleanHooks.onPlaced;
    return next;
  }, pose => checkSwapRoom(pose, {
    terrain,
    roads,
    allows: at => {
      const body = { ...at, spec: nextEntry.spec };
      if (!fleetContacts.allows(body)) return false;
      const probe = { ...body, vx: 0, vz: 0, speed: 0, car: { root: { position: { x: at.x, z: at.z } } } };
      if (mailMode && roadScene?.rules.enabled) pushOut(probe, roadScene.placementSolids, true);
      if (aiDriverOn()) aiDriver?.resolve(probe as unknown as Vehicle);
      boss?.driver.resolve(probe as unknown as Vehicle);
      return Math.hypot(probe.x - at.x, probe.z - at.z) <= 1e-7;
    },
  }));
  if (!swapped.ok || !nextCar) return { ok: false, reason: swapped.ok ? 'Could not switch right now' : swapped.reason };
  if (towing) {
    towing.detach();
    scene.remove(towing.trailer.root);
    towing = null;
    document.getElementById('trailerHelp')?.remove();
  }
  if (cab) { cab.dispose(); cab = null; if (bigMap) bigMap.ride = null; }
  scene.remove(car.root);
  scene.add((nextCar as typeof car).root);
  garageEntry = nextEntry;
  vehicleSpec = nextEntry.spec;
  car = nextCar;
  vehicle = swapped.vehicle;
  smashing?.replace(vehicle);
  beaconMat = car.beacon?.material as THREE.MeshStandardMaterial | undefined;
  if (christmasCar) { if (garageEntry.id === 'car') christmasCar.attach(car, mailMode); else christmasCar.detach(); }
  night?.setCar(car);
  if (terrain.paved) terrain.paved.car = vehicle;
  ride.select(vehicle, garageEntry);
  drivenChanged?.();
  jumpPlacement++;
  return { ok: true };
}
const mountainHint = ERA.modern && AREA.church && !noHud && !droneVehicle && !crashMode ? new MountainHint(roads, manifest.village, switchToSideBySide) : null;
if (import.meta.env.DEV) expose({ mountainHint }, false);
const churchParcelMod = churchParcelChunk ? await churchParcelChunk!.take().catch(partFailed) : null;
churchParcel = churchParcelMod ? new churchParcelMod.ChurchParcelMission({
  roads, terrain, scene, village: manifest.village, miniMap, bare, mailMode,
  isFleet: () => !!fleet,
  pause: paused => { started = !paused; clearEndingInput(); },
  currentRig: () => car,
  currentRideKind: () => ride.kind,
  switchToSxs: switchToSideBySide,
  placeAt: pose => jumpToPlace(pose.x, pose.z, pose.heading),
  clearMountainHint: () => mountainHint?.clearActive(),
}) : null;
if (churchParcel && churchTrip && isSideBySideId(ride.kind)) {
  const hasUrlOverride = params.has('at') || params.has('driveAt') || params.has('road');
  let placedMailDriveAt = false;
  if (mailMode && !params.has('at') && !params.has('road') && params.has('driveAt')) {
    const mailDriveAt = readDrivePosition(params, manifest.village, vehicle.bounds, vehicle.boundsExtension);
    placedMailDriveAt = !!(mailDriveAt && placeUrlPose(urlPlacement, manifest.village, mailDriveAt));
  }
  if (!hasUrlOverride || (mailMode && params.has('driveAt') && !params.has('at') && !params.has('road') && !placedMailDriveAt)) {
    const p = churchParcel.poseForTrip(churchTrip);
    placeVisit(p.x, p.z, p.heading);
  }
  churchParcel.beginCarry(startKindForTrip(churchTrip), !hasUrlOverride);
}
if (import.meta.env.DEV) expose({ churchParcel }, false);
bullPaint = bullPaintAvailable({ areaId: AREA.id, era: ERA.id, bare, drone: droneVehicle, tour: !!tourConfig, multiplayer: false }) && HIGHLAND_BULL_ENABLED
  ? new BullPaintTrigger({
    roads,
    village: manifest.village,
    mailMode,
    touch: touchDevice,
    camera,
    day: () => shift instanceof Shift ? shift.career.day : 1,
    bullPosition: () => animals?.bullPosition ?? null,
    groundAt: (x, z) => terrain.meshHeightAt?.(x, z) ?? terrain.heightAt(x, z),
    setBullLook: (target, offset) => animals?.setBullLook(target, offset),
    hatOn: () => !!christmasBull?.attached,
    wetWeather: () => (shared.rainWet?.value ?? 0) > 0.1 || (shared.winterCover?.value ?? 0) > 0.2,
    painterPresent: () => !!roadScene?.painter.enabled,
    shiftClockText: () => shift instanceof Shift ? `SHIFT ${clock(shift.elapsed, shift.endTime)}` : '',
    passingVehicles: () => {
      const list: { x: number; z: number; speed: number; roadDistance: number }[] = [];
      if (boss?.driver.active) {
        const b = boss.driver.vehicle;
        const near = roads.nearest(b.x, b.z, 12);
        if (near) list.push({ x: b.x, z: b.z, speed: b.speed, roadDistance: near.dist });
      }
      if (roadScene?.rules.enabled && roadScene.rules.speed > 0.5 && roadScene.ready) {
        const t = roadScene.placementSolids[1];
        if (t) list.push({ x: t.x, z: t.z, speed: roadScene.rules.speed, roadDistance: 0 });
      }
      if (ambientTraffic) {
        for (const c of ambientTraffic.cars) {
          if (!c.active) continue;
          const near = roads.nearest(c.solid.x, c.solid.z, 12);
          if (near) list.push({ x: c.solid.x, z: c.solid.z, speed: c.speed, roadDistance: near.dist });
        }
      }
      return list;
    },
    canOpenNow: (): boolean => mode === 'drive' && started && !shift.ended && !endings.busy && !pause.blocked && !placesUI?.busy && !bigMap?.busy && !fleet?.busy && !interiors.busy && !multiplayer?.choice.on && !sunSeeker && !replay.active && !cattleRustling?.bullAway,
    onExitRestore: () => {
      keys.clear(); pointers.clear(); mailPointers.clear();
      touch.steer = touch.throttle = 0; camReady = false;
    },
  }) : null;
if (bullPaint && bullPaintTrip && !multiplayer?.choice.on) {
  let placed = explicitUrlPlaced;
  if (!placed) {
    const bx = BULL_PAINT.placeSpawn.e - manifest.village[0];
    const bz = manifest.village[1] - BULL_PAINT.placeSpawn.n;
    placed = placeVisit(bx, bz, BULL_PAINT.placeSpawn.heading);
    if (!placed) {
      const near = roads.nearest(bx, bz, 60, r => r.kind <= 3 && !r.bridge);
      if (near) placed = placeVisit(near.x, near.z, BULL_PAINT.placeSpawn.heading);
    }
    if (!placed) console.warn('Bull paint trip placement was refused.');
  }
  if (placed) bullPaint.requestAutoOpen();
}
if (import.meta.env.DEV) expose({ bullPaint }, false);
const areaCrossingList = ERA.modern && !tourConfig ? crossingsForArea(AREA.id, manifest.mid) : [];
const mapCrossings = areaCrossingList.length ? buildCrossingContinuations(areaCrossingList, roads, manifest.village, manifest.mid) : [];
if (mapCrossings.length) miniMap?.setCrossings(mapCrossings);
const neighbourTerrain: NeighbourTerrain | null = areaCrossingList.length ? new NeighbourTerrain(terrain, areaCrossingList, {
  mailMode,
  onRoads: (to, segs) => {
    miniMap?.setNeighbourRoads(to, segs);
    bigMap?.setNeighbourRoads(to, segs);
  },
}) : null;
const nbrCamDir = new THREE.Vector3();
const updateNeighbourTerrain = () => {
  if (!neighbourTerrain) return;
  camera.getWorldDirection(nbrCamDir);
  neighbourTerrain.update(camera.position.x, camera.position.z, nbrCamDir.x, nbrCamDir.z);
};
const resolveServedCrossing = async (crossing: AreaCrossing): Promise<AreaCrossing> => {
  if (crossing.from !== 'judique' || crossing.to !== 'porthood' || typeof fetch !== 'function') return crossing;
  const cachedMid = neighbourTerrain?.manifestMid('porthood');
  if (cachedMid) return shoreAfterCrossingFor(crossing, cachedMid);
  const root = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const prefix = root.endsWith('/') ? root : root + '/';
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 600);
  try {
    const res = await fetch(`${prefix}areas/porthood/manifest.json`, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return crossing;
    const body = await res.text();
    if (body.trimStart().startsWith('<')) return crossing;
    const doc = JSON.parse(body) as { mid?: unknown };
    return Array.isArray(doc.mid) ? shoreAfterCrossingFor(crossing, doc.mid as number[]) : crossing;
  } catch {
    return crossing;
  } finally {
    clearTimeout(timer);
  }
};
const areaCrossings = ERA.modern && !tourConfig && !droneVehicle ? new AreaCrossings({
  areaId: AREA.id, site: SITE, village: manifest.village, loadedMid: manifest.mid, arrival: activeCrossingArrival,
  resolveCrossing: resolveServedCrossing,
  cabCross: crossing => cab?.cross(crossing) ?? false,
  cabTransfer: crossing => cab?.transfer(crossing),
  captureFrame: () => {
    ambientTraffic?.saveCrossing(AREA.id, manifest.village, vehicle);
    try { drawWorld(); } catch { /* ignore */ }
    return captureCanvasSnapshot(canvas, LOW ? 640 : 960);
  },
  runtimeState: () => ({
    vehicleId: rideId(),
    trailerAttached: !!towing?.attached,
    trailerPolicy: fleet ? 'drop' : mailMode ? 'empty' : 'keep',
    view,
    effectiveWeather: DAILY ? DAILY.mood : undefined,
    effectivePlayerDate: galleryDefaultClock ? GALLERY_DEFAULT_DATE : undefined,
    effectivePlayerTime: galleryDefaultClock ? GALLERY_DEFAULT_TIME : undefined,
    multiplayer: multiplayer ? (multiplayer.consented ? multiplayer.choice : { on: false, room: multiplayer.choice.room }) : undefined,
    multiplayerStored: multiplayer ? multiplayer.observedSnapshot : undefined,
  }),
  radioDial: () => radio?.tunedDial ?? null,
  bounds: () => vehicle.bounds,
  boundsExtension: () => vehicle.boundsExtension,
  onRoadCorridor: (x, z, c) => {
    const hit = roads.nearest(x, z, c.halfWidth + 2.5, r => r.kind <= 3 && !railwayRoad(r) && (!c.road || !r.name || r.name.toLowerCase() === c.road.toLowerCase()));
    return !!hit && hit.dist <= hit.road.halfWidth + 1.2;
  },
}) : null;
const crossingCurtain: CrossingCurtain | null = activeCrossingArrival
  ? new CrossingCurtain(AREA.id, `Entering ${areaSignLabel(AREA.id).displayName}`, activeCrossingArrival.road || '')
  : null;
if (!crossingCurtain) {
  clearCrossingCurtain();
  terrain.clearPrefetchedTiles();
}
const onCrossingStep = (prevX: number, prevZ: number, x: number, z: number, vx: number, vz: number, heading: number, speed: number) => {
  areaCrossings?.recordStep(prevX, prevZ, x, z, vx, vz, heading, speed);
};
let boundCrossingVehicle: Vehicle | null = null;
const bindCrossingStep = () => {
  if (boundCrossingVehicle && boundCrossingVehicle !== vehicle) boundCrossingVehicle.beforeClamp = null;
  boundCrossingVehicle = areaCrossings ? vehicle : null;
  if (boundCrossingVehicle) boundCrossingVehicle.beforeClamp = onCrossingStep;
};
bindCrossingStep();
if (import.meta.env.DEV) expose({ areaCrossings, neighbourTerrain, crossingCurtain }, false);
animals?.registerEvidence(shift.evidence);
document.getElementById('cameraButton')!.addEventListener('click', () => { if (live()) photoRequested = true; });
for (const id of ['cameraButton', 'endShift', 'shiftReport', 'settings']) {
  for (const event of ['pointerdown', 'pointerup', 'pointermove']) document.getElementById(id)?.addEventListener(event, (ev) => ev.stopPropagation());
}
// ?stuffed=first (or a stable props index) gives a close inspection of today's old flyers.
if (mailMode && params.has('stuffed') && props) {
  const asked = Number(params.get('stuffed'));
  const i = Number.isInteger(asked) && asked >= 0 && shift.today.stuffed[asked] ? asked : shift.today.stuffed.findIndex(Boolean);
  const p = props.mail[i];
  if (p) {
    const road = roads.nearest(p.x, p.z, 40);
    if (road) {
      let heading = road.heading;
      if ((p.x - road.x) * Math.cos(heading) + (p.z - road.z) * Math.sin(heading) < 0) heading += Math.PI;
      vehicle.placeAt(road.x - Math.sin(heading) * 3, road.z + Math.cos(heading) * 3, heading);
    }
  }
}

const lawnHouse = mailMode && params.has('lawn') ? properties.find((b) => b.id === Number(params.get('lawn')) && b.kind === 'house') : null;
const lawnDemo = lawnHouse ? new LawnDemo(lawnHouse, manifest.village, vehicle) : null;

// ---- input --------------------------------------------------------------------------------
const keys = new Set<string>();
let pictureRequested = false, savingPicture = false;
const canSavePicture = () => !mailMode && !page.stopped && !scenePaused() && !fleet?.busy && !interiors.busy && !bullPaint?.busy && (mode === 'drive' || drone.active);
const requestPicture = () => { if (canSavePicture() && !savingPicture) pictureRequested = true; };
// Enter or Space on a control that has the focus (Tab, then the key) belongs to that control, not to the game.
// The one exception is Space on the mail button, which throws mail by design.
const ownedByControl = (ev: KeyboardEvent) => (ev.code === 'Enter' || ev.code === 'Space') && ev.target instanceof HTMLElement
  && !(ev.code === 'Space' && ev.target === mailButton) && ev.target.closest('button, input, select, textarea, a[href]') !== null;
// A mouse click or a tap leaves the focus on the button it hit. Hand the focus back, so Space stays the brake.
addEventListener('click', (ev) => { if (ev.detail > 0 && ev.target instanceof HTMLElement) ev.target.closest('button')?.blur(); });
addEventListener('keydown', (ev) => {
  if (!live() || typing(ev)) return;   // a modal or text field owns input
  if (ev.code === 'KeyR' && !ev.repeat && fleet?.waitingForDeck && !interiors.busy && !(mode === 'fly' && drone.active)) { resetToRoad(); return; }
  if (fleet?.busy || fleet && ev.repeat && !keys.has(ev.code)) return;
  if (ownedByControl(ev)) return;
  if (!mailMode && ev.code === 'KeyO' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    if (!ev.repeat && canSavePicture()) { ev.preventDefault(); requestPicture(); }
    return;
  }
  // The drone's own keys (arrows, Q/E turn, C down, R flies home) never reach the mail, explore or interior keys.
  if (mode === 'fly' && drone.active && DRONE_KEYS.includes(ev.code)) {
    ev.preventDefault(); keys.add(ev.code);
    if (ev.code === 'KeyR' && !ev.repeat) droneHome();
    return;
  }
  // C is the photo key when driving and still lowers the fly camera (with Q) where photos are not taken.
  if (!mailMode && mode === 'fly' && ev.code === 'KeyC') { keys.add(ev.code); return; }
  if (bullPaint?.busy) return;
  // G is a mail key, but a door met on a drive still opens with it.
  if (!mailMode && ev.code === 'KeyG' && (interiors.doors.size > 0 || bullPaint?.promptVisible) && !interiors.busy) {
    if (!ev.repeat) {
      ev.preventDefault();
      if (bullPaint?.promptVisible && !interiors.promptVisible) { void bullPaint.open(); keys.clear(); touch.steer = touch.throttle = 0; return; }
      interiors.enter(); if (interiors.busy) { keys.clear(); touch.steer = touch.throttle = 0; }
    }
    return;
  }
  if (mode === 'drive' && !interiors.busy && !ev.repeat && driveIn?.handleKey(ev.code, ev)) {
    ev.preventDefault();
    if (driveIn.screenView) { keys.clear(); touch.steer = touch.throttle = 0; }
    return;
  }
  if (driveIn?.screenView) return;
  if (mode === 'drive' && !interiors.busy && ev.code === 'Enter' && !ev.repeat) {
    if (bullPaint?.promptVisible) { ev.preventDefault(); void bullPaint.open(); keys.clear(); touch.steer = touch.throttle = 0; return; }
    if (churchParcel?.promptVisible) { ev.preventDefault(); churchParcel.acceptPickup(); return; }
    if (mountainHint?.accept() || airportDrag?.begin()) { ev.preventDefault(); return; }
  }
  if (!mailMode && exploreKey(ev.code)) return;
  if (interiors.busy) {
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'].includes(ev.code)) { ev.preventDefault(); keys.add(ev.code); }
    if (ev.code === 'Escape' && !ev.repeat) { ev.preventDefault(); interiors.leave(); }
    return;
  }
  if (ev.code === 'KeyG' && !ev.repeat) {
    ev.preventDefault();
    if (bullPaint?.promptVisible && !interiors.promptVisible) { void bullPaint.open(); keys.clear(); touch.steer = touch.throttle = 0; return; }
    interiors.enter(); keys.clear(); touch.steer = touch.throttle = 0; return;
  }
  keys.add(ev.code);
  if (ev.code === 'KeyC' && !ev.repeat) { ev.preventDefault(); photoRequested = true; }
  if (ev.code === 'Enter' && !ev.repeat) { ev.preventDefault(); shift.end(); return; }
  if (mode === 'drive' && !ev.repeat && (ev.code === 'KeyM' || ev.code === 'KeyE')) { ev.preventDefault(); mailRequested = true; }
  const n = parseInt(ev.key, 10);
  if (n >= 1 && n <= SHOTS.length) applyShot(SHOTS[n - 1]);
  // F launches the drone from the vehicle; F again sets it back on the roof (and leaves a fixed view).
  if (ev.code === 'KeyF' && !ev.repeat) { yardJob?.judge.cancel(); if (mode === 'drive') launchDrone(); else landDrone(); }
  if (ev.code === 'KeyV') turnView();
  if (ev.code === 'KeyR' && !ev.repeat) resetToRoad();
  if (ev.code === 'KeyH' && !ev.repeat && mode === 'drive') honk();
  if (ev.code === 'KeyX' && !ev.repeat && mode === 'drive' && !vehicle.flipped) { if (cattleRustling?.triggerAction()) ev.preventDefault(); }
  if (ev.code === 'KeyB' && !ev.repeat && mode === 'drive' && !vehicle.flipped) relief.request();
  if (ev.code === 'KeyT' && !ev.repeat && (mode === 'drive' || ride.kind === 'drone' && drone.active)) radio?.next();
});
addEventListener('keyup', (ev) => keys.delete(ev.code));
// A key still held when the drone lands (an arrow tilting the camera) must not become a pedal through its key repeat,
// nor a key held while driving fly the drone off at launch: it counts again once let go and pressed afresh.
const heldAtLanding = new Set<string>();
addEventListener('keydown', (ev) => { if (ev.repeat && heldAtLanding.has(ev.code)) ev.stopImmediatePropagation(); }, { capture: true });
addEventListener('keyup', (ev) => heldAtLanding.delete(ev.code));
addEventListener('blur', () => heldAtLanding.clear());
// Give the deck first choice, before Places, the map, replay and the driving keys.
if (import.meta.env.DEV) addEventListener('keydown', ev => {
  const ride = ferry?.ride;
  if (!ride) return;
  if (ev.code === 'KeyP') { ride.release(); return; }
  if (pause.blocked) {
    if (!['Escape', 'Tab', 'Space', 'Enter'].includes(ev.code)) ev.stopImmediatePropagation();
    return;
  }
  ride.keyDown(ev);
  heldAtLanding.add(ev.code);
}, { capture: true });
addEventListener('blur', () => keys.clear());
// Only a wheel over the picture sets the drone's speed: scrolling Settings must not.
addEventListener('wheel', (ev) => { if (sunSeeker) return; if (drone.active) { if (ev.target === canvas) drone.wheel(ev.deltaY); } else flySpeed = THREE.MathUtils.clamp(flySpeed * (ev.deltaY < 0 ? 1.25 : 0.8), 2, 4000); }, { passive: true });

const pointers = new Map<number, { x: number; y: number; sx: number; sy: number }>();
let flyTouch = 0, droneTurn = 0;   // droneTurn: how far a drag has turned the drone since its last frame
// On a phone the visible pad and pedals own the driving input; with a mouse the old drag on the picture still works.
const honk = () => { if (live() && !fleet?.busy && !document.hidden && !interiors.busy && mode === 'drive') { animals?.honk(vehicle); roadScene?.honk(vehicle); roadAnimals?.honk(vehicle); multiplayer?.horn(); ride.honk(); } };
moveEndShiftToSettings();
const pad = touchDevice && !noHud ? createTouchControls({
  reset: resetToRoad,
  view: () => { if (!fleet?.busy) turnView(); },
  horn: honk,
}) : null;
const touch = pad?.state ?? { steer: 0, throttle: 0, handbrake: false, chordAt: 0 };
// The drone on a phone: DRONE beside Pause launches it; two sticks and RETURN (or ROAD in standalone mode) fly it.
const droneSticks = touchDevice && !bare ? createDroneSticks(() => droneHome(), droneVehicle) : null;
if (pad && !droneVehicle) {
  const top = document.getElementById('phoneTop'), button = createDroneButton(() => { if (live() && !fleet?.busy && !interiors.busy && mode === 'drive') { yardJob?.judge.cancel(); launchDrone(); } });
  top?.insertBefore(button, document.getElementById('gear'));
}
let sunSeeker: SunSeeker | null = null;
let sunPathsOn = readSunPaths(params, () => localStorage.getItem(SUN_PATHS_STORAGE));
let sunPathsChunk = sunPathsOn ? early(import('./sun-paths')) : null;
let sunPathsMod: typeof import('./sun-paths') | null = null;
let skySunPaths: SkySunPaths | null = null;
const pictureButton = pad && !mailMode ? Object.assign(document.createElement('button'), {
  id: 'savePictureButton', type: 'button', textContent: 'Save picture', hidden: true,
}) : null;
if (pictureButton) {
  document.body.append(pictureButton);
  pictureButton.addEventListener('click', requestPicture);
}
const pictureStatus = !bare && !mailMode ? Object.assign(document.createElement('div'), { id: 'savePictureStatus' }) : null;
if (pictureStatus) { pictureStatus.setAttribute('role', 'status'); document.body.append(pictureStatus); watchPictureStatus(pictureStatus); }
let pictureStatusTimer = 0;
// A controller (gamepad.ts): the same values and the same actions as the keys. Nothing runs until one is used.
const padAct = (action: () => void) => () => { if (!fleet?.busy && !interiors.busy) action(); };
const gamepad = createGamepad({
  horn: honk,
  mail: padAct(() => { if (bullPaint?.promptVisible) { void bullPaint.open(); return; } if (driveIn?.inLotNow && !mailMode && driveIn.triggerGamepadEnter()) return; if (churchParcel?.promptVisible) churchParcel.acceptPickup(); else if (mailMode) mailRequested = true; else if (!mountainHint?.accept()) airportDrag?.begin(); }),
  // B changes the view; inside a building (where every other driving button rests) it climbs out, as Esc does.
  view: () => { if (bullPaint?.busy) bullPaint.leave(); else if (driveIn?.screenView) driveIn.setScreenView(false); else if (interiors.busy) interiors.leave(); else if (!fleet?.busy) turnView(); },
  pause: () => { if (bullPaint?.busy) bullPaint.leave(); else if (driveIn?.screenView) driveIn.setScreenView(false); else if (sunSeeker) closeSunSeeker(); else if (pauseAllowed()) { pause.toggle(); syncPauseUI(); } },
  reset: () => { if (!interiors.busy && (!fleet?.busy || fleet.waitingForDeck)) resetToRoad(); },
  radio: padAct(() => radio?.next()),
  photo: padAct(() => { if (mailMode) photoRequested = true; }),
  relief: padAct(() => { if (cab) cab.ui.open(); else relief.request(); }),
  places: padAct(() => placesUI?.open()),
  back: () => { if (cab?.ui.busy) cab.ui.close(); else if (bullPaint?.busy) bullPaint.leave(); else if (driveIn?.screenView) driveIn.setScreenView(false); else if (sunSeeker) closeSunSeeker(); else if (replay.active) replay.close(); else if (churchParcel?.modalBusy) churchParcel.closeModal(); else if (placesUI?.busy) placesUI.close(); else if (bigMap?.busy) bigMap.close(); else if (pause.blocked && pauseAllowed()) { pause.toggle(); syncPauseUI(); } },
}, touchDevice, () => mode === 'drive' && live());
if (import.meta.env.DEV) expose({ gamepad });   // for tools/gamepad-browser.mjs
ride.configure(!fleet && !bullPaintTrip && !churchTrip);
if (fleet) shift.startOver = () => { if (drone.active) landDrone(); airportDrag?.reset(); if (placeFirstStop()) mountainHint?.clearActive(); churchParcel?.reset(); bullPaint?.resetForNewShift(); exitAllDriveInViews(); waitingToDrive = true; camReady = false; };
if (fleet && !bare) {
  updateFleetHud = fleetHud(fleet, () => started && mode === 'drive' && !scenePaused() && !placesUI?.busy && !bigMap?.busy);
  const restart = document.createElement('button'); restart.id = 'fleetStartOver'; restart.textContent = 'Start over with the trailer';
  restart.onclick = () => shift.startOver();
  document.getElementById('settings')?.append(restart);
}
shift.phone = pad !== null;
canvas.addEventListener('pointerdown', (ev) => {
  canvas.setPointerCapture(ev.pointerId);
  pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY });
  readTouch();
});
const release = (ev: PointerEvent) => { pointers.delete(ev.pointerId); if (pointers.size < 2) flyTouch = 0; readTouch(); };
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointermove', (ev) => {
  const p = pointers.get(ev.pointerId);
  if (!p) return;
  const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
  p.x = ev.clientX; p.y = ev.clientY;
  if (mode === 'drive') { readTouch(); return; }
  if (pointers.size >= 2) { flyTouch = THREE.MathUtils.clamp(flyTouch - dy * 0.02, -1, 1); return; }   // two fingers: drag up to fly forward
  const k = (camera.fov / 51) * 0.0032;
  yaw -= dx * k; droneTurn -= dx * k;
  pitch = THREE.MathUtils.clamp(pitch - dy * k, -1.5, 1.5);
  pendingShot = null;
});

/** Touch driving: the left half of the screen steers by sideways drag; the right half is the pedals (top: go, bottom: brake and reverse). */
function readTouch() {
  if (pad) return;
  touch.steer = 0; touch.throttle = 0;
  if (mode !== 'drive') return;
  for (const p of pointers.values()) {
    if (p.sx < innerWidth / 2) touch.steer = THREE.MathUtils.clamp((p.x - p.sx) / 70, -1, 1);
    else touch.throttle = p.y < innerHeight * 0.62 ? 1 : -1;
  }
}

let chordOn = false;   // the phone's two-pedal handbrake was on last frame
function driveInput(): RideInput {
  if (pause.blocked) return { throttle: 0, steer: 0, handbrake: true };
  const k = (a: string, b: string) => (keys.has(a) || keys.has(b) ? 1 : 0), g = gamepad.state;
  // GO and BRAKE held together a moment at speed are the handbrake, with no brake under it, only on a ride that drifts (the
  // bike and the horse keep their pedals) and not on the fleet's pickup, whose handbrake is its parking latch (fleet.ts).
  const drift = vehicle.spec.drift;
  chordOn = touch.handbrake && !!drift && fleet?.driven.id !== 'truck'
    && phoneHandbrake(drift, (performance.now() - touch.chordAt) / 1000, vehicle.speed, touch.steer + g.steer, chordOn);
  const chord = chordOn;
  const input: RideInput = {
    throttle: THREE.MathUtils.clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + (chord ? 0 : touch.throttle) + g.throttle, -1, 1),
    steer: THREE.MathUtils.clamp(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + touch.steer + g.steer, -1, 1),
    handbrake: keys.has('Space') && document.activeElement !== mailButton || g.handbrake || chord,
    touch: touchDevice && k('KeyW', 'ArrowUp') + k('KeyS', 'ArrowDown') + k('KeyA', 'ArrowLeft') + k('KeyD', 'ArrowRight') === 0,
  };
  if (g.pull) input.pull = true;   // the dirt bike's PULL from a bumper; bike-controls.ts adds Shift and the PULL button
  return input;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  sunSeeker?.lookSize();
  skySunPaths?.setSize(w, h);
}
addEventListener('resize', resize);

const DRONE_KEYS = ['KeyQ', 'KeyE', 'KeyC', 'KeyR', 'KeyG', 'KeyM', 'KeyB', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
/** The landing spot: the middle of the vehicle's roof. */
const droneRoof = () => ({ x: vehicle.x, y: vehicle.y + vehicleSpec.height, z: vehicle.z });
let droneGrounded = false;
const droneTrafficDummy = { x: 1e9, z: 1e9, speed: 0 } as Vehicle;
function syncDroneVehicle(): void {
  const s = drone.state;
  vehicle.x = s.x; vehicle.y = droneUnder.ground ?? s.y; vehicle.z = s.z;
  vehicle.heading = -s.yaw;
  vehicle.vx = s.vx; vehicle.vy = s.vy; vehicle.vz = s.vz;
  vehicle.speed = Math.hypot(s.vx, s.vz);
}
function placeDroneAt(x: number, z: number, heading: number): void {
  const g = terrain.heightAt(x, z);
  const ground = g !== null ? Math.max(g, SEA_LEVEL) : SEA_LEVEL;
  droneGrounded = g !== null;
  droneUnder.ground = g !== null ? ground : null;
  droneUnder.floor = g !== null ? Math.max(ground, roofAt(x, z)) + DRONE.clearance : null;
  if (!drone.active) {
    drone.launch(x, ground, z, -heading, true);
    camera.fov = 62; resize();
  } else {
    drone.place(x, ground, z, -heading);
  }
  drone.placeCamera(camera, droneUnder.ground);
  yaw = drone.state.yaw; pitch = drone.pitch; droneTurn = 0;
  mode = 'fly'; pendingShot = null; keys.clear();
  syncDroneVehicle();
}
function launchDrone(): void {
  if (droneVehicle) { placeDroneAt(vehicle.x, vehicle.z, vehicle.heading); return; }
  const roof = droneRoof();
  drone.launch(roof.x, roof.y, roof.z, -vehicle.heading);
  droneUnder.ground = vehicle.y; droneUnder.floor = vehicle.y + DRONE.clearance;
  for (const code of keys) heldAtLanding.add(code);   // a key held while driving does not fly the drone off by key repeat
  mode = 'fly'; pendingShot = null; keys.clear(); droneTurn = 0;
  yaw = drone.state.yaw; pitch = drone.pitch;
  camera.fov = 62; resize();
}
/** Back to driving: the drone is put away on the roof (F, the end of the return flight, or leaving a fixed view). */
function landDrone(): void {
  if (droneVehicle) { if (!drone.active) launchDrone(); return; }
  for (const code of keys) heldAtLanding.add(code);
  drone.stow(); droneSticks?.show(false); keys.clear();
  mode = 'drive';
}
// Picture tools that only need the car held still and a camera of their own get the old free camera (what F did
// before the drone), so no drone hovers in their pictures or moves their camera.
if (import.meta.env.DEV) expose({ freeCamera: () => { yardJob?.judge.cancel(); if (drone.active) { drone.stow(); droneSticks?.show(false); } mode = 'fly'; pendingShot = null; camera.fov = 51; resize(); } });
/** R or RETURN: fly home; pressed again on the way, land at once. In standalone drone mode, hover over the nearest road. */
function droneHome(): void {
  if (mode !== 'fly' || !drone.active) return;
  if (droneVehicle) {
    const s = drone.state;
    let hit = roads.nearest(s.x, s.z, 900) ?? roads.nearest(s.x, s.z, 4000) ?? roads.nearest(s.x, s.z, 8000);
    if (!hit) {   // farther than 8 km from every road: the closest road point of all, then the road through it
      let best = Infinity, bx = 0, bz = 0;
      for (const r of roads.roads) for (const [x, z] of r.pts) { const d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < best) { best = d; bx = x; bz = z; } }
      if (best < Infinity) hit = roads.nearest(bx, bz, 60);
    }
    if (hit) placeDroneAt(hit.x, hit.z, hit.heading);
    else { const start = roadStart(roads.roads) ?? { x: 0, z: 0, heading: 0 }; placeDroneAt(start.x, start.z, start.heading); }
    return;
  }
  if (drone.callHome()) landDrone();
}
const droneCommand = { forward: 0, right: 0, up: 0, turn: 0 }, droneRoofAt = { x: 0, y: 0, z: 0 };
const droneUnder: { ground: number | null; floor: number | null } = { ground: null, floor: null };
const droneKey = (code: string) => keys.has(code) ? 1 : 0;
function flyDrone(dt: number) {
  droneSticks?.show(!shift.ended && started, drone.returning);
  if (droneVehicle) drone.setRadio(!!radio);
  if (pause.blocked) return;
  const s = drone.state;
  // Once the first ground tile arrives after start or a jump, snap the standalone drone to hover over the road.
  if (droneVehicle && !droneGrounded) {
    const g = terrain.heightAt(s.x, s.z);
    if (g !== null) {
      const ground = Math.max(g, SEA_LEVEL);
      droneGrounded = true;
      drone.place(s.x, ground, s.z, s.yaw);
      droneUnder.ground = ground;
      droneUnder.floor = Math.max(ground, roofAt(s.x, s.z)) + DRONE.clearance;
    }
  }
  const stick = droneSticks?.command;
  // Keyboard alone flies it: WASD move it level, ←/→ (or Q/E) turn it, ↑/↓ tilt the camera, Space/Shift (or C) climb
  // and descend. Not Ctrl: Ctrl with W, S or D is the browser's own (close tab, save, bookmark).
  const down = Math.max(droneKey('ShiftLeft'), droneKey('ShiftRight'), droneKey('KeyC'));
  droneCommand.forward = droneKey('KeyW') - droneKey('KeyS') + (stick?.forward ?? 0);
  droneCommand.right = droneKey('KeyD') - droneKey('KeyA') + (stick?.right ?? 0);
  droneCommand.up = droneKey('Space') - down + (stick?.up ?? 0);
  droneCommand.turn = Math.max(droneKey('ArrowLeft'), droneKey('KeyQ')) - Math.max(droneKey('ArrowRight'), droneKey('KeyE')) + (stick?.turn ?? 0);
  // A drag (optional) turns the drone and tilts its camera; the gimbal looks from straight down to a little above level.
  const look = droneTurn; droneTurn = 0;
  drone.gimbal(dt, droneKey('ArrowUp') - droneKey('ArrowDown'), pitch);
  // Ground, trees and roofs under it. Where no land is loaded (or off the map) the last known ground still holds.
  const surface = terrain.surfaceAt(s.x, s.z);
  const roof = roofAt(s.x, s.z);
  if (surface) {
    droneUnder.ground = Math.max(surface.ground, SEA_LEVEL);
    droneUnder.floor = Math.max(droneUnder.ground + surface.canopy, roof) + DRONE.clearance;
  } else if (roof > -Infinity) {
    droneUnder.floor = Math.max(droneUnder.floor ?? -Infinity, roof + DRONE.clearance);
  }
  // In standalone mode, slow down near land that is still loading so the drone never outruns the tiles under it.
  let speedCap = drone.maxSpeed;
  if (drone.free) {
    let clear = terrainReadyAt(s.x, s.z) ? DRONE_LOAD.full : -1;
    if (clear >= 0) {
      const probe = (dx: number, dz: number): number => {
        let ready = -1;
        for (let i = 0; i < DRONE_LOAD.probes.length; i++) {
          const d = DRONE_LOAD.probes[i];
          if (!terrainReadyAt(s.x + dx * d, s.z + dz * d)) break;
          ready = d;
        }
        return ready;
      };
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      const cx = -sin * droneCommand.forward + cos * droneCommand.right;
      const cz = -cos * droneCommand.forward - sin * droneCommand.right;
      const cl = Math.hypot(cx, cz);
      if (cl > 0.05) clear = Math.min(clear, probe(cx / cl, cz / cl));
      const vl = Math.hypot(s.vx, s.vz);
      if (vl > 0.5 && (cl <= 0.05 || s.vx * cx + s.vz * cz > 0)) clear = Math.min(clear, probe(s.vx / vl, s.vz / vl));
    }
    speedCap = loadSpeedCap(drone.maxSpeed, clear);
  }
  droneRoofAt.x = vehicle.x; droneRoofAt.y = vehicle.y + vehicleSpec.height; droneRoofAt.z = vehicle.z;
  const landed = drone.update(dt, droneCommand, droneUnder, drone.free ? null : droneRoofAt, look, speedCap);
  yaw = drone.state.yaw; pitch = drone.pitch;
  drone.placeCamera(camera, droneUnder.ground);
  if (drone.free) {
    syncDroneVehicle();
    if (!scenePaused() && dt > 0) ambientTraffic?.step(dt, droneTrafficDummy);
  }
  if (landed) landDrone();
}

const flyDir = new THREE.Vector3(), flyRight = new THREE.Vector3();
function fly(dt: number) {
  if (drone.active) { flyDrone(dt); return; }
  if (pause.blocked) return;
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + flyTouch;
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  const u = (keys.has('KeyE') || keys.has('Space') ? 1 : 0) - (keys.has('KeyQ') || keys.has('KeyC') ? 1 : 0);
  if (f || r || u) pendingShot = null;
  const v = flySpeed * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5 : 1) * dt;
  camera.rotation.set(pitch, yaw, 0);
  const dir = flyDir.set(0, 0, -1).applyEuler(camera.rotation);
  const right = flyRight.set(1, 0, 0).applyEuler(camera.rotation);
  camera.position.addScaledVector(dir, f * v).addScaledVector(right, r * v);
  camera.position.y += u * v;
  const g = terrain.heightAt(camera.position.x, camera.position.z);
  if (g !== null) {
    const floor = Math.max(g, SEA_LEVEL) + 1.2;
    if (pendingShot) camera.position.y = Math.max(g, SEA_LEVEL) + pendingShot.eye!;
    else if (camera.position.y < floor) camera.position.y = floor;
  }
}

// The chase camera trails the car's direction of travel and never dips under the ground.
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camAim = new THREE.Vector3(), camTarget = new THREE.Vector3();
let camHeading = 0, camReady = false;
drivenChanged = () => { ride.resetInput(); animals?.resetVehicleHistory(); mail.reset(); bindCrossingStep(); camReady = false; waitingToDrive = false; keys.clear(); pointers.clear(); mailPointers.clear(); pad?.release(); touch.steer = touch.throttle = 0; };
if (fleet) fleet.releaseInput = drivenChanged;
if (fleet) fleet.capturePresentation = () => {
  const restoreRideCamera = ride.checkpointCamera();
  const position = camera.position.clone(), rotation = camera.quaternion.clone(), fov = camera.fov, savedView = view;
  const ready = camReady, heading = camHeading, pos = camPos.clone(), look = camLook.clone();
  return () => { restoreRideCamera(); camera.position.copy(position); camera.quaternion.copy(rotation); camera.fov = fov; camera.updateProjectionMatrix(); view = savedView; camReady = ready; camHeading = heading; camPos.copy(pos); camLook.copy(look); };
};
function chase(dt: number, lead?: number) {
  if (drone.active) landDrone();   // driving again after a reset, a jump or a new shift: the drone is back on the roof
  if (fleet?.camera(camera, dt, view)) return;
  if (ride.chase(camera, dt, view, !camReady || !started)) { camReady = true; return; }
  if (view === 'seat') {
    car.driverEye.getWorldPosition(camera.position);
    if (vehicle.flipped) {
      const g = terrain.heightAt(camera.position.x, camera.position.z, vehicle.y);
      if (g !== null && camera.position.y < g + 0.45) camera.position.y = g + 0.45;
    }
    camera.rotation.set(vehicle.pitch * (reducedMotion ? 0.35 : 0.8), -(lead ?? vehicle.heading), vehicle.flipped ? vehicle.roll : 0);
    if (camera.fov !== 68) { camera.fov = 68; camera.updateProjectionMatrix(); }
    return;
  }
  const towCamera = !fleet || fleet.driven.id === 'truck' ? towing?.camera() : undefined, chaseFov = towCamera?.fov ?? 58;
  if (camera.fov !== chaseFov) { camera.fov = chaseFov; camera.updateProjectionMatrix(); }
  const moving = !vehicle.flipped && Math.hypot(vehicle.vx, vehicle.vz) > 2 && vehicle.speed > 0;
  const want = lead ?? (towCamera && towing!.reverseTime > .5 ? towCamera.heading : vehicle.flipped ? (camReady ? camHeading : vehicle.heading) : moving ? Math.atan2(vehicle.vx, -vehicle.vz) : vehicle.heading);
  if (!camReady) camHeading = want;
  camHeading += Math.atan2(Math.sin(want - camHeading), Math.cos(want - camHeading)) * Math.min(1, 3.5 * dt);
  const back = vehicleSpec.chase.back + (towCamera?.back ?? 0) + Math.min(Math.abs(vehicle.speed) * vehicleSpec.chase.speedBack, vehicleSpec.chase.maxSpeedBack);
  const side = towCamera?.side ?? 0;
  const tx = vehicle.x - Math.sin(camHeading) * back + Math.cos(camHeading) * side, tz = vehicle.z + Math.cos(camHeading) * back + Math.sin(camHeading) * side;
  let ty = vehicle.y + vehicleSpec.chase.height + (towCamera?.height ?? 0);
  const g = terrain.surfaceAt(tx, tz,vehicle.y);
  if (g) ty = towCamera?.followGround && !vehicle.airborne
    ? g.ground + vehicleSpec.chase.height + towCamera.height
    : Math.max(ty, g.ground + g.canopy * 0.5 + 1.3);
  const k = camReady ? Math.min(1, 7 * dt) : 1;
  camPos.lerp(camAim.set(tx, ty, tz), k);
  const lookAhead = towCamera ? -towCamera.lookBack : vehicleSpec.chase.lookAhead;
  const target = camTarget.set(vehicle.x + Math.sin(lead ?? vehicle.heading) * lookAhead + Math.cos(camHeading) * (towCamera?.lookSide ?? 0), vehicle.y + vehicleSpec.chase.lookHeight, vehicle.z - Math.cos(lead ?? vehicle.heading) * lookAhead + Math.sin(camHeading) * (towCamera?.lookSide ?? 0));
  if (astra === 'bend-camera' && garageEntry.id === 'car' && vehicle.speed > 2 && !vehicle.airborne) {
    // Aim into the next fraction of a second of the turn. Keep the horizon level and the right shoulder in view.
    const pace = THREE.MathUtils.smoothstep(vehicle.speed, 2, 14);
    const yawRate = vehicle.speed * Math.tan(vehicle.steerAngle) / vehicleSpec.wheelbase;
    const sideLead = pace * THREE.MathUtils.clamp(0.5 * vehicle.speed * yawRate * 0.65 ** 2, -1.8, 1.8);
    const forwardLead = pace * 3.2;
    const sin = Math.sin(vehicle.heading), cos = Math.cos(vehicle.heading);
    target.x += sin * forwardLead + cos * sideLead;
    target.z += -cos * forwardLead + sin * sideLead;
    target.y += 0.32 * pace;
  }
  if (towCamera?.drop !== undefined) target.y = camPos.y - Math.hypot(target.x - camPos.x, target.z - camPos.z) * towCamera.drop;
  camLook.lerp(target, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camReady = true;
}

// Instant replay (replay.ts): records the driven ride in every mode; the replay itself runs inside the paused frame.
let replayResume = false, replayOpener: HTMLElement | null = null;
const replay = new Replay({
  canvas, camera, ground: bodyGround, wheelRadius: () => vehicleSpec.wheelRadius,
  floor: (x, z) => { const s = terrain.surfaceAt(x, z); return s ? Math.max(s.ground + s.canopy * 0.5 + 1.3, roads.deckHeight(x, z) ?? -Infinity) : bodyGround(x, z); },
  // The towed trailer cannot follow the recording; a trailer parked with the truck while another ride drives stays.
  hide: () => [...(towing?.attached && (!fleet || fleet.driven.id === 'truck') ? [towing.trailer.root] : []), ...(cab?.fares?.scene.still() ?? [])],
  brand: SITE.brand === 'just' ? 'just' : 'mail', phone: touchDevice,
  closed: () => {
    cab?.fares?.scene.update(0);   // the passenger and the door, also behind the pause screen
    if (replayResume) pause.resume();
    replayResume = false;
    sunShadows?.update(0, shadowFocus.set(vehicle.x, vehicle.y, vehicle.z), 0, true);
    syncPauseUI();
    if (replayOpener?.isConnected && replayOpener.offsetParent !== null && (pauseScreen.hidden || pauseScreen.contains(replayOpener))) replayOpener.focus({ preventScroll: true });
    replayOpener = null;
  },
});
if (import.meta.env.DEV) expose({ replay, get replayRig() { return car; } }, false);   // for tools/replay-browser.mjs; not enumerable: ui-check pins the public key set
// Nothing scores, breaks or is shown off at a cemetery, a church ground or the school bus stop: marks there are quiet.
const judiqueChurch = villageSite ? toWorld(VILLAGE_PLACES.church.e, VILLAGE_PLACES.church.n) : null;
const quietSites = history?.trades.filter(s => s.kind === 'church').map(s => ({ x: s.x, z: s.z })) ?? [];
// The war memorial lawn on Mabou's main street gets the same respect as a church ground.
const memorial = mabouSite ? toWorld(MAIN_ITEMS.memorial[0], MAIN_ITEMS.memorial[1]) : null;
const quietGround = (x: number, z: number): boolean => !!cemeteries?.near(x + VE, VN - z, 10)
  || !!animals?.near(x, z, 8)   // a stop at an animal is never shown off
  || quietSites.some(s => Math.hypot(x - s.x, z - s.z) < 60)
  || !!memorial && Math.hypot(x - memorial.x, z - memorial.z) < 25
  || !!churchSite && x >= churchSite.box[0] - 15 && x <= churchSite.box[2] + 15 && z >= churchSite.box[1] - 15 && z <= churchSite.box[3] + 15
  || !!judiqueChurch && Math.hypot(x - judiqueChurch.x, z - judiqueChurch.z) < 60
  || !!schoolBus?.active && Math.hypot(x - schoolBus.solid.x, z - schoolBus.solid.z) < 40;
/** Opens the replay over the paused game: from the R-free key I, the pause screen, the day's report or an end card. */
function openReplay(): boolean {
  if (replay.active) return true;
  if (!started || !!tour || interiors.busy || placesUI?.busy || multiplayer?.choice.on || settingsPanel.classList.contains('open') || !replay.available) return false;
  const wasBlocked = pause.blocked;
  if (!wasBlocked) pause.toggle();
  replayOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if (!replay.open(car)) { if (!wasBlocked) pause.resume(); syncPauseUI(); return false; }
  replayResume = !wasBlocked;
  syncPauseUI();
  return true;
}
const replayButton = (id: string): HTMLButtonElement => {
  const button = Object.assign(document.createElement('button'), { id, type: 'button', textContent: 'Watch replay', ariaLabel: 'Watch replay. I' });
  button.addEventListener('click', () => { openReplay(); });
  return button;
};
const pause = new PauseGate();
// The title card, an ending, the places panel and an active crossing arrival own pause blocking.
const pauseAllowed = (): boolean => started && !endings.busy && !placesUI?.busy && !bigMap?.busy && !crossingCurtain?.active;
const pauseButton = Object.assign(document.createElement('button'), { id: 'pauseButton', hidden: true, textContent: 'Pause', ariaLabel: 'Pause game. Esc or P' });
const pauseScreen = document.createElement('div');
pauseScreen.id = 'pauseScreen';
pauseScreen.hidden = true;
pauseScreen.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="pauseTitle"><h2 id="pauseTitle">Paused</h2><p class="roomPauseNote" hidden>A room keeps going when you pause.</p><p id="pauseState"></p><p id="pauseRadio"></p><p id="pauseRace" hidden></p><details id="pauseKeys"><summary>Keys</summary><dl></dl></details><button id="resumeGame">Resume · Esc</button><button id="pauseReplay" aria-label="Watch replay. I">Watch replay</button><button id="pauseSettings">Settings</button><button id="pauseEndShift" hidden>End shift</button></section>';
if (SITE.brand === 'just') pauseScreen.querySelector('section')!.insertAdjacentHTML('beforeend', `<a id="pauseHome" href="${new URL(ABOUT_URL.just).origin}/">All places (front page)</a>`);
const sunButton = Object.assign(document.createElement('button'), { id: 'pauseSun', type: 'button', textContent: 'Sun Seeker' });
if (!mailMode) pauseScreen.querySelector('#pauseSettings')!.after(sunButton);
const modeSwitchCtx = { site: SITE, areaId: AREA.id, mailMode };
if (!bare) mountPauseModeSwitch(pauseScreen, modeSwitchCtx);
document.body.append(pauseScreen);
(document.getElementById('phoneTop') ?? document.body).append(pauseButton);
if (tour && touchDevice && !bare) {
  const tourPause = Object.assign(document.createElement('button'), { id: 'tourPause', type: 'button', textContent: 'Pause', ariaLabel: 'Pause tour' });
  tourPause.addEventListener('click', () => { if (pauseAllowed()) { pause.toggle(); syncPauseUI(); } });
  document.body.append(tourPause);
}
const settingsPanel = document.getElementById('settings')!;
let settingsOpen = settingsPanel.classList.contains('open');
scrollMore(settingsPanel, () => settingsPanel.classList.contains('open'), 'settingsMore', document.body);
const settingsRoomPauseNote = touchDevice ? null : Object.assign(document.createElement('p'), { className: 'roomPauseNote', hidden: true, textContent: 'A room keeps going when you pause.' });
if (settingsRoomPauseNote) settingsPanel.querySelector('#settingsHeader')!.after(settingsRoomPauseNote);
function syncPauseUI(): void {
  if (ferry && 'syncPause' in ferry) ferry.syncPause();
  keys.clear(); pointers.clear(); mailPointers.clear(); mailRequested = photoRequested = false;
  pictureRequested = false;
  touch.steer = touch.throttle = flyTouch = 0;
  droneSticks?.release();
  const room = !!multiplayer?.choice.on;
  pauseScreen.querySelector<HTMLElement>('.roomPauseNote')!.hidden = !room;
  if (settingsRoomPauseNote) settingsRoomPauseNote.hidden = !room;
  settingsOpen = pause.blocked && !pause.screen && !document.hidden;
  settingsPanel.classList.toggle('open', settingsOpen);
  pauseScreen.hidden = !pause.screen || document.hidden || replay.active || !!sunSeeker;
  document.getElementById('pauseEndShift')!.hidden = !mailMode || document.getElementById('endShift')!.hidden || interiors.busy || bare;
  if (!pauseScreen.hidden) {
    // Rooms do not pause, so they have no replay; a fresh start has nothing to show yet.
    const watch = document.getElementById('pauseReplay') as HTMLButtonElement;
    watch.hidden = room || !!tour; watch.disabled = !replay.available;
    document.getElementById('pauseSettings')!.hidden = !!tour;
    sunButton.hidden = room || interiors.busy || !!tour;
    const station = radio?.tunedDial;
    document.getElementById('pauseTitle')!.textContent = mode === 'drive' && !room && !ferry?.ride && !interiors.busy && ride.kind === 'car'
      ? `Pulled over${vehicle.roadName ? ' on ' + vehicle.roadName : ''}` : 'Paused';
    document.getElementById('pauseState')!.textContent = DAILY ? 'Today’s run' : firedMode ? 'Get fired' : mailMode ? 'Deliver the mail' : 'Free drive';
    document.getElementById('pauseRadio')!.textContent = station ? `On the radio: ${radio!.stationNamed(station)!}` : 'Radio quiet';
    const race = document.querySelector('#racePanel [role=status]')?.textContent;
    const raceLine = document.getElementById('pauseRace')!;
    raceLine.hidden = !multiplayer?.current?.net.race?.startAt || !race || /no active race/i.test(race);
    raceLine.textContent = raceLine.hidden ? '' : race!;
    const hints = drone.active ? (droneVehicle ? (touchDevice ? (radio ? [...DRONE_FREE_TOUCH_HELP, ['RADIO', 'Next station']] : DRONE_FREE_TOUCH_HELP) : (radio ? [...DRONE_FREE_HELP, ['T', 'Radio']] : DRONE_FREE_HELP)) : touchDevice ? DRONE_TOUCH_HELP : DRONE_HELP)
      : gamepad.device === 'gamepad' ? padKeys(ride.kind, mailMode, !!radio)
      : ride.kind === 'horse' ? horseKeys(touchDevice, mailMode) : ride.kind === 'bike' ? bikeKeys(touchDevice)
      : touchDevice ? (mailMode ? TOUCH : DRIVING_TOUCH) : (mailMode ? KEYS : DRIVING_KEYS);
    document.querySelector<HTMLDetailsElement>('#pauseKeys')!.open = false;
    const list = document.querySelector('#pauseKeys dl')!;
    list.replaceChildren(...hints.flatMap(([key, help]) => {
      const term = document.createElement('dt'), text = document.createElement('dd');
      term.textContent = key; text.textContent = help;
      return [term, text];
    }));
    document.getElementById('resumeGame')!.focus();
  }
  syncRoadScenePause();
}
addEventListener('keydown', ev => {
  if (sunSeeker) {
    const eventIsInput = ev.target instanceof HTMLInputElement;
    if (ev.code !== 'Escape' && eventIsInput) return;
    sunSeeker.key(ev);
    ev.stopImmediatePropagation();
    return;
  }
  // The replay owns every key while it shows; Tab, and Enter or Space on its focused control, keep their usual action.
  if (replay.active) { replay.key(ev); ev.stopImmediatePropagation(); return; }
  if (bullPaint?.busy) {
    if (ev.code === 'Escape' && !ev.repeat) { ev.preventDefault(); bullPaint.handleEscape(); ev.stopImmediatePropagation(); return; }
    const typingPaint = ev.target instanceof HTMLElement && ev.target.closest('input,select,textarea');
    if (!typingPaint && (ev.code === 'KeyL' || ev.code === 'KeyM' || ev.code === 'KeyP' || ev.code === 'KeyI' || ev.code === 'KeyO')) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    return;
  }
  const typing = ev.target instanceof HTMLElement && ev.target.closest('input,select,textarea');
  if (ev.code === 'KeyI' && !typing && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey && openReplay()) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
  // Escape still closes the places panel and leaves an interior; those modals own it first.
  const escapeOwned = ev.code === 'Escape' && !pause.blocked && (interiors.busy || !!bullPaint?.busy || !!driveIn?.screenView);
  if ((ev.code === 'Escape' && !escapeOwned || ev.code === 'KeyP' && !typing) && pauseAllowed()) {
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (!ev.repeat) {
      const settingsClosed = ev.code === 'Escape' && settingsPanel.classList.contains('open');
      if (settingsClosed && !pause.blocked) { settingsOpen = false; settingsPanel.classList.remove('open'); }
      else { pause.toggle(); syncPauseUI(); }
      if (settingsClosed) document.getElementById('gear')!.focus();
    }
  } else if (ev.code === 'Tab' && !pauseScreen.hidden) {
    ev.preventDefault();
    const list = [...pauseScreen.querySelectorAll<HTMLElement>('button:not([disabled]):not([hidden]), a[href], summary')].filter(el => el.tagName === 'SUMMARY' || !el.closest?.('details:not([open])'));
    const at = list.indexOf(document.activeElement as HTMLElement);
    list[(at + (ev.shiftKey ? list.length - 1 : 1) + list.length) % list.length]?.focus();
  }
}, { capture: true });
pauseButton.addEventListener('click', () => { if (pauseAllowed()) { pause.toggle(); syncPauseUI(); } });
// Several controls close the Settings panel directly (END SHIFT, Enlarge map, Start over); some notices open it.
// The panel's real state decides the Settings pause, so a closed panel never leaves the game frozen unseen.
// Watch only changes to the `open` class, so scrollMore's `moreRoom` toggle does not pause a boot recovery notice.
new MutationObserver(() => {
  const open = settingsPanel.classList.contains('open');
  if (open === settingsOpen) return;
  settingsOpen = open;
  if ((!open || pauseAllowed()) && open !== (pause.blocked && !pause.screen && !document.hidden)) { pause.setSettings(open); syncPauseUI(); }
}).observe(settingsPanel, { attributes: true, attributeFilter: ['class'] });
document.getElementById('resumeGame')!.addEventListener('click', () => { pause.resume(); syncPauseUI(); });
document.getElementById('pauseEndShift')!.addEventListener('click', () => { pause.resume(); syncPauseUI(); shift.end(); });
document.getElementById('pauseSettings')!.addEventListener('click', () => { pause.setSettings(true); syncPauseUI(); });
document.getElementById('pauseReplay')!.addEventListener('click', () => { openReplay(); });
sunButton.addEventListener('click', async () => {
  if (!pause.screen || sunSeeker || multiplayer?.choice.on || interiors.busy) return;
  sunButton.disabled = true;
  try {
    const { SunSeeker } = await import('./sun-seeker');
    if (pauseScreen.hidden || sunSeeker || multiplayer?.choice.on || interiors.busy) return;
    const eye = mode === 'fly' ? camera.position.clone() : new THREE.Vector3(vehicle.x, vehicle.y + 1.7, vehicle.z);
    const position = utm20ToLatLon(eye.x + VE, VN - eye.z);
    sunSeeker = new SunSeeker({
      camera, eye, ...position,
      groundAtEye: terrain.bareHeightAt(eye.x, eye.z) ?? SEA_LEVEL,
      seaLevel: SEA_LEVEL, exag: EXAG,
      ground: range => terrain.bareGroundRays(eye.x, eye.z, range),
      place: AREA.name,
      close: closeSunSeeker,
      savePicture: (view, when) => savePicture({
        canvas, place: AREA.name, touch: touchDevice, when, prefix: 'sun-seeker', solid: ART ? renderer.getContext() as WebGL2RenderingContext : undefined,
        render: () => {
          view.invalidate();
          drawSunSeeker(view, performance.now());
        },
        overlay: (context, width, height) => view.drawPictureOverlay(context, width, height),
      }),
    });
    sunViewLoading = false;
    sunViewFarLand = farLand;
    syncPauseUI();
  } catch (error) {
    console.warn('Sun Seeker could not open.', error);
  } finally {
    sunButton.disabled = false;
  }
});
for (const element of [pauseScreen, pauseButton]) for (const event of ['pointerdown', 'pointerup', 'pointermove']) element.addEventListener(event, ev => ev.stopPropagation());
if (!bare) mountSettingsModeSwitch(settingsPanel, modeSwitchCtx);
if (!bare && showFuturePortHastingsControls(AREA.id, ERA.modern, mailMode, futurePortHastings)) {
  const wrap = document.createElement('div');
  wrap.id = 'futurePortHastingsSetting';
  wrap.style.cssText = 'margin-top:12px';
  const label = document.createElement('label');
  label.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer';
  const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: futurePortHastings });
  box.style.width = 'auto';
  box.addEventListener('change', () => {
    location.href = futurePortHastingsUrl(location.pathname, params, box.checked);
  });
  label.append(box, 'Future Port Hastings roundabout');
  const note = Object.assign(document.createElement('small'), {
    textContent: 'Proposed roundabout, Trunk 4 overpass and bypass lane. The page loads again.',
  });
  note.style.cssText = 'display:block;margin-top:2px;color:var(--ink-dim)';
  wrap.append(label, note);
  settingsPanel.insertBefore(wrap, document.getElementById('startOver'));
}

// ---- settings -----------------------------------------------------------------------------
installSettings();
// Reserve the credit chip's full height, including when it wraps beside property lines.
const creditChip = document.getElementById('credit');
if (creditChip) new ResizeObserver(() => {
  settingsPanel.style.setProperty('--settings-credit-height', `${creditChip.getBoundingClientRect().height + 24}px`);
}).observe(creditChip);
{
  const slider = document.getElementById('exag') as HTMLInputElement, label = document.getElementById('exagValue')!;
  const panel = document.getElementById('settings')!;
  slider.value = String(EXAG);
  label.textContent = EXAG.toFixed(1);
  slider.addEventListener('input', () => { label.textContent = (+slider.value).toFixed(1); });
  // The land is rebuilt from the tiles, so a new value reloads the view.
  slider.addEventListener('change', () => {
    try { localStorage.setItem('mmm.exag', slider.value); } catch { /* private window: the choice lasts for this visit only */ }
    // Some hosts drop the address bar's query, so the saved value is the main way; the query is the fallback.
    const q = new URLSearchParams(location.search);
    if (q.has('exag') || stored === null && (() => { try { return localStorage.getItem('mmm.exag') === null; } catch { return true; } })()) {
      q.set('exag', slider.value);
      location.search = q.toString();
    } else location.reload();
  });
  document.getElementById('gear')!.addEventListener('click', () => {
    pause.setSettings(!panel.classList.contains('open'));
    syncPauseUI();
    // A short phone can scroll this panel; each visit starts with END SHIFT in reach.
    if (panel.classList.contains('open')) panel.scrollTop = 0;
  });
}

// ---- loop ---------------------------------------------------------------------------------
// ?cam=east,north,height above sea,heading,pitch,field of view: a free fixed view, for pictures.
// With &camground=1 the height is above the ground, and the view settles on the ground as it loads.
if (params.has('cam')) {
  const c = params.get('cam')!.split(',').map(Number);
  const at = { name: 'cam', e: c[0], n: c[1], heading: c[3] ?? 0, pitch: c[4] ?? -20, fov: c[5] ?? 45 };
  applyShot(params.get('camground') === '1' ? { ...at, eye: c[2] ?? 2 } : { ...at, abs: (c[2] ?? 100) / EXAG });
}
if (SHOTS.length && params.has('shot')) applyShot(SHOTS[THREE.MathUtils.clamp(parseInt(params.get('shot')!, 10) || 1, 1, SHOTS.length) - 1]);
const clearEndingInput = () => {
  pause.resume();
  syncPauseUI();
  keys.clear(); pointers.clear(); mailPointers.clear(); mailRequested = photoRequested = false;
  touch.steer = touch.throttle = 0;
  document.getElementById('settings')?.classList.remove('open');
};
const endings = mailMode ? new Endings(clearEndingInput, () => { shift.startOver(); pause.resetClock(); }) : quietEndings();
// Built with hud=0 too: a fired Shift ends through it. Only its panel follows the bare HUD.
let daily: DailyRun | null = null;
// The card holds only what the area can supply today: the painter or the fish truck only when the scene is really there.
// If a layer failed to load and nine squares cannot be drawn, this is a plain Get Fired run: no short card, no record.
const dailySupply = DAILY ? supplyFor(DAILY, { boxes: !!props?.mail.length,
  lawns: properties.some(b => b.kind === 'house'), relief: relief instanceof Relief, painter: !!roadScene?.painter.enabled, fish: !!roadScene?.rules.enabled }) : null;
const drawn: Square[] | null = DAILY && dailySupply ? drawCard(DAILY.seed, dailySupply) : null;
const dailySquares = drawn?.length === CARD_SIZE ? drawn : null;
const fired = firedPart && shift instanceof Shift && endings instanceof Endings ? new firedPart.FiredRun(shift, endings, touchDevice, () => pause.resetClock(),
  DAILY && dailySquares ? { limit: DAILY.limit, onEnd: end => daily?.finish(end) } : {}) : null;
const mailCannonFeedback = shift instanceof Shift ? new MailCannonFeedback(shift.score, !bare, fired ? e => fired.awardOf(e) : undefined) : null;
if (import.meta.env.DEV) expose({ mailCannonFeedback }, false);
cattleRustling = animals && !tourConfig && !droneVehicle ? new CattleRustling({
  animals, terrain, roads, contacts: fleetContacts, seaLevel: SEA_LEVEL,
  score: shift instanceof Shift ? shift.score : undefined,
  placeAt: scorePlaceAt,
  witness: shift instanceof Shift ? (x, z) => shift.witness(x, z) : undefined,
  time: shift instanceof Shift ? () => shift.elapsed / CLOCK_FACTOR : undefined,
  shiftKey: () => shift instanceof Shift ? `day:${shift.career.day}:run:${shift.score.runs}` : 'free',
  award: fired ? e => fired.awardOf(e) : undefined,
  rideKind: rideId,
  vehicle: () => vehicle,
  rig: () => car,
  towing: () => towing,
  fleet: () => fleet,
  multiplayer: () => !!multiplayer?.choice.on,
  touch: touchDevice,
}, !bare) : null;
resets[resetSlot.cattle] = () => cattleRustling?.reset();
if (fleet && cattleRustling) fleet.externalDeckBusy = () => cattleRustling!.trailerOccupied;
if (import.meta.env.DEV) expose({ cattleRustling }, false);
if (fired && dailyPart && DAILY && dailySquares && shift instanceof Shift && endings instanceof Endings) daily = new dailyPart.DailyRun(DAILY, dailySquares, AREA.name, shift, fired, endings, () => pause.resetClock(), dailySupply);
if (fired && bare) document.getElementById('firedHud')!.style.display = 'none';
// The Boss: Get Fired only, one car, single player only (bossLive); ?boss=0 leaves it out. Buildings block its sight.
// Mail play (not Get Fired, so not Today's run; never Just Drive): the Boss rides along on about one day in four, the
// same days for everybody (ride-along-rules.ts); on other days it stays hidden and sees nothing. ?boss=0 or ?rideAlong=0.
boss = fired && bossPart
  ? new bossPart.Boss(roads, terrain, fleetContacts, SEA_LEVEL, LOW, shift as Shift, fired, bossSight(), vehicle, touchDevice)
  : rideAlongPart && shift instanceof Shift
    ? new rideAlongPart.RideAlong(roads, terrain, fleetContacts, SEA_LEVEL, LOW, shift, bossSight(), vehicle, touchDevice, params, props) : null;
// The traffic keeps its distance from every AI car on the road; one shared list, refilled each frame.
const aiCars: Vehicle[] = [];
if (boss) {
  scene.add(boss.group);
  boss.driver.signals = trafficSignals;
  boss.driver.obstacles = () => [...aiObstacles(), ...(aiDriverOn() ? aiDriver?.onRoad ?? [] : [])];
  if (ambientTraffic) {
    boss.driver.traffic = ambientTraffic.cars;
    if (canal) ambientTraffic.extraOthers = aiCars;
    else ambientTraffic.others = aiCars;
  }
}
// Generic Santa in Get Fired during the Christmas season (1 Dec to 6 Jan) or ?santa=1. Never in plain mail play, Today's run or Just Drive.
santa = fired && santaPart
  ? new santaPart.SantaDriver(roads, terrain, fleetContacts, SEA_LEVEL, LOW, shift as Shift, fired, vehicle) : null;
if (santa) {
  scene.add(santa.group);
  if (ambientTraffic) {
    if (canal) ambientTraffic.extraOthers = aiCars;
    else ambientTraffic.others = aiCars;
  }
}
const yardJob = yard && endings instanceof Endings ? ride.yardJob?.(yard) ?? new YardJob(yard, vehicle, terrain, camera, endings) : null;
resets[resetSlot.yardJob] = () => yardJob?.reset();
deckhand = AREA.coast && ERA.modern ? new Deckhand(manifest.village, terrain) : null;
if (deckhand) { scene.add(deckhand.group); waterReflections?.include(deckhand.group); }
fishing = fishingSite && endings instanceof Endings ? new Fishing(fishingSite, terrain, vehicle, camera, endings, SEA_LEVEL, LOW) : null;
resets[resetSlot.fishing] = () => fishing?.reset();
if (fishing) { scene.add(fishing.group); waterReflections?.include(fishing.group); }
// Hidden from Object.keys(mmm): ui-check pins the public dev key set.
if (import.meta.env.DEV) expose({ fired, daily, boss, santa, miniMap, depotScenes: { openLoading: openDepotLoading, openInterrogation: openDepotInterrogation }, openJudiqueCounter }, false);
if (import.meta.env.DEV) expose({ lotProps }, false);   // for tools/lot-props-browser.mjs; not enumerable: ui-check pins the public key set
if (import.meta.env.DEV) expose({ deckhand, yardDog, yardDogSite, yardJob, fishing, endings, shift, interiors, relief, animals, landmarks, mineSite, ...Object.fromEntries(Object.entries(places).map(([name, { dev }]) => [name, dev])), porchDog, porchSite });
if (endings instanceof Endings) endings.extra = () => replay.available && !multiplayer?.choice.on ? replayButton('endingReplay') : null;
const depotMailLoading = loadingEnabled(gameMode, ERA.modern, AREA.route, SITE.brand === 'just', bare, params);
const plainVisit = !isTestVisit(params);
const depotAutoLoad = autoLoadingOnStart(depotMailLoading, plainVisit, params) && !churchTrip && !bullPaintTrip;
// Storm Days (storm-rules.ts): in plain mail play, evaluate live weather / activeRoadForecast (or ?storm=1) at each shift start.
let currentStormWeather: () => StormWeather = () => weather;
const stormDay = shift instanceof Shift && endings instanceof Endings
  && stormPageEligible(gameMode, ERA.modern, AREA.route, SITE.brand === 'just', !!DAILY, bare)
  && (!bullPaintTrip || params.get('storm') === '1')
  ? new StormShift(shift, endings, () => stormCondition(currentStormWeather(), params), () => { if (depotAutoLoad) void openDepotLoading(); }, !plainVisit)
  : null;
if (stormDay && shift instanceof Shift) shift.onStartOver = () => { stormDay.reset(); stormDay.maybeOffer(); };
if (import.meta.env.DEV) expose({ stormDay }, false);
let lastReportHearing: { reason: InterrogationReason; complaints: readonly InterrogationComplaint[]; day: number; visited: boolean } | null = null;
onDepotExit = doorId => {
  if (doorId === 'depot' && pendingOfficeJump) {
    pendingOfficeJump = false;
    void openDepotInterrogation({ reason: 'visit', day: Math.max(1, shift.career.day), complaints: [], advanceAfter: false });
    return;
  }
  if (doorId === 'depot-loading' && shift instanceof Shift && !shift.ended && shift.elapsed < shift.duration && shift.done === 0 && shift.complaints.all.length === 0) {
    shift.elapsed = 0;
    if (waitingToDrive && !endings.busy) stormDay?.maybeOffer(() => {});
  }
  if (doorId === 'depot-interrogation') {
    const info = pendingInterrogation;
    pendingInterrogation = null;
    if (lastReportHearing) lastReportHearing.visited = true;
    if (info?.advanceAfter && shift instanceof Shift) {
      shift.advanceToNextDay();
      if (!stormDay?.maybeOffer() && depotAutoLoad) void openDepotLoading();
    } else if (shift.ended) {
      const report = document.getElementById('shiftReport');
      if (report) report.hidden = false;
    }
  }
  if (doorId === JUDIQUE_COUNTER_DOOR_ID) {
    pendingCounterComplaints = null;
    if (shift.ended) {
      const report = document.getElementById('shiftReport');
      if (report) report.hidden = false;
    }
  }
};
{
  const report = document.getElementById('shiftReport'), footer = report?.querySelector('.reportFooter');
  if (report && footer && mailMode) {
    const officeBtn = Object.assign(document.createElement('button'), {
      id: 'bossOfficeButton', type: 'button', textContent: 'Report to the Boss’s office', hidden: true,
    });
    officeBtn.style.cssText = 'width:100%;min-height:48px;margin-bottom:8px;background:#26343e;color:#f5ebd6;border:1px solid #ffa526;border-radius:6px;font:700 14px var(--text);cursor:pointer';
    officeBtn.addEventListener('click', () => {
      if (!lastReportHearing) return;
      void openDepotInterrogation({ reason: lastReportHearing.reason, complaints: lastReportHearing.complaints, day: lastReportHearing.day, advanceAfter: false });
    });
    footer.prepend(officeBtn);
    if (AREA.id === 'judique' && ERA.modern && SITE.brand !== 'just' && !bare) {
      const counterBtn = Object.assign(document.createElement('button'), {
        id: 'storeCounterButton', type: 'button', textContent: 'Hear walk-in complaints at the store',
      });
      counterBtn.style.cssText = 'width:100%;min-height:48px;margin-bottom:8px;background:#3a2b1d;color:#f5ebd6;border:1px solid #d0632e;border-radius:6px;font:700 14px var(--text);cursor:pointer';
      counterBtn.addEventListener('click', () => {
        void openJudiqueCounter(shift instanceof Shift ? shift.complaints.all : []);
      });
      footer.prepend(counterBtn);
    }
    if (shift instanceof Shift && !firedMode) {
      shift.onReport = info => {
        const due = !bare && ERA.modern && params.get('boss') !== '0' && params.get('depot') !== '0' && needsInterrogation(info.outcome, info.bossSeen);
        lastReportHearing = due ? {
          reason: info.outcome === 'suspension' ? 'suspension' : 'bossVerdict',
          complaints: mergeSeenOffences(info.complaints, info.seenNotes),
          day: info.day,
          visited: false,
        } : null;
        officeBtn.hidden = !due;
      };
      shift.onNextDay = () => {
        if (depotAutoLoad && lastReportHearing && !lastReportHearing.visited) {
          lastReportHearing.visited = true;   // asked once: if the room cannot open now, the next click starts the day
          void openDepotInterrogation({ reason: lastReportHearing.reason, complaints: lastReportHearing.complaints, day: lastReportHearing.day, advanceAfter: true });
          return true;
        }
        if (depotAutoLoad || stormDay) {
          shift.advanceToNextDay();
          if (!stormDay?.maybeOffer() && depotAutoLoad) void openDepotLoading();
          return true;
        }
        return false;
      };
    }
    const watch = replayButton('reportReplay');
    footer.append(watch);
    if (!bare) mountReportModeSwitch(footer, modeSwitchCtx);
    const refresh = () => { watch.hidden = !replay.available || !!multiplayer?.choice.on; };
    new MutationObserver(refresh).observe(report, { attributes: true, attributeFilter: ['hidden'] });
    refresh();
  }
}

let fps = 60, quiet = 0, drove = 0, beaconT = 0;
let shiftReady = false;
let beaconMat = car.beacon?.material as THREE.MeshStandardMaterial | undefined;
// The title card holds the game still until the player starts. Test links (any placement or demo parameter)
// skip it; ?title=1 shows it in a test. Live area crossings also resume driving without reopening the card.
// A cab shift that the last page asked for starts at once (cab-shift.ts).
const cabShiftAsked = cabPart && cabRig ? askedCabShift() : null;
let started = noHud || !!activeCrossingArrival || !!cabShiftAsked || (!plainVisit && !params.has('room') && params.get('title') !== '1');
if (activeCrossingArrival) waitingToDrive = false;
let hasStarted = started;
let firstShiftStart = true;
// Today's run shows its card, vehicle and weather on the title card.
const titleDaily = DAILY && dailySquares ? { date: DAILY.date, squares: dailySquares, vehicle: GARAGE.find(g => g.id === DAILY.vehicle)?.name ?? 'Mail car',
  mood: MOODS.find(([m]) => m === DAILY.mood)?.[1] ?? 'Clear' } : undefined;
let highwayCams: HighwayCamerasPanelHandle | null = null;
let applyHighwayCameraInput: ((input: CameraRoadInput | null) => void) | null = null;
let pendingHighwayCameraInput: CameraRoadInput | null | undefined = undefined;
const title = started ? null : createTitle(touchDevice, () => {
  highwayCams?.teardownLiveViews();
  hasStarted = true; started = true; pause.resetClock(); radio?.start();
  if (firstShiftStart) {
    firstShiftStart = false;
    if (!stormDay?.maybeOffer() && depotAutoLoad) void openDepotLoading();
  }
}, gameMode, SITE.brand === 'just' || !AREA.mailTitle ? AREA.name : undefined, ride.choice, SITE.brand === 'just', SITE.brand !== 'just', ERA, !!terrain.paved, titleDaily, SITE.brand !== 'just' && AREA.mailTitle && AREA.name !== 'Mabou' ? AREA.name : undefined);   // runs each time the card closes
const restoredCrossingMp = activeCrossingArrival && multiplayer
  ? resolveCrossingMultiplayer(
    activeCrossingArrival.multiplayer,
    multiplayer.storedChoice,
    activeCrossingArrival.multiplayerStored,
    multiplayer.storedSnapshot,
  )
  : null;
if (restoredCrossingMp && multiplayer) {
  multiplayer.restoreChoice(restoredCrossingMp);
  const nextPath = reconcileCrossingMultiplayerUrl(location.href, multiplayer.choice);
  if (nextPath !== location.pathname + location.search + location.hash) window.history.replaceState(window.history.state, '', nextPath);
}
if (__PUBLIC_APP__ && !tour) watchGameVersion(SITE.brand === 'just', () => !hasStarted && document.getElementById('title')?.hidden === false && !document.getElementById('settings')?.classList.contains('open') && document.getElementById('titleLegal')?.hidden !== false && !document.activeElement?.matches('input,textarea,select'));
// A ride-along day says so on the start card.
if (title && rideAlongPart && boss instanceof rideAlongPart.RideAlong) boss.announce(document.getElementById('titleCard'));
if (title && !bare) mountTitleModeSwitch(document.getElementById('titleCard'), modeSwitchCtx);
if (!bare) mountFullscreen(!noHud);
if (title && !bare && showFuturePortHastingsControls(AREA.id, ERA.modern, mailMode, futurePortHastings)) {
  const card = document.getElementById('titleCard');
  if (card) {
    if (futurePortHastings) {
      const tag = card.querySelector('.tag');
      if (tag) tag.textContent = 'Proposed concept interchange · Cape Breton';
      const h1 = card.querySelector('h1');
      if (h1) h1.textContent = 'Future Port Hastings Roundabout';
      const lede = document.getElementById('titleLede');
      if (lede) lede.textContent = 'Drive the proposed Port Hastings roundabout, Trunk 4 overpass, two-lane causeway storage and Trunk 19 bypass.';
    }
    const link = document.createElement('a');
    link.id = 'titleFuture';
    link.href = futurePortHastingsUrl(location.pathname, params, !futurePortHastings);
    link.textContent = futurePortHastings
      ? 'Back to present-day Port Hastings rotary'
      : 'Drive the proposed Future Port Hastings roundabout and overpass';
    link.style.cssText = 'display:block;color:var(--ink-dim,#b9c3cc);font:13px/1.4 system-ui,sans-serif;text-align:left;padding:8px 0;min-height:24px;box-sizing:content-box';
    const anchor = document.getElementById('titleStart');
    if (anchor) anchor.insertAdjacentElement('afterend', link);
  }
}
startHere({ mode: gameMode, era: ERA.id, area: AREA.id, site: SITE, village: manifest.village, roads: roads.roads, buildings: buildings?.clear ?? [], bounds: vehicle.bounds, boundsExtension: vehicle.boundsExtension, mid: manifest.mid, readAreaBoxes: () => readServedAreaBoxes(AREA.id, manifest.mid), multiplayer, place: s => { const placed = placeAtStart(fleet ? startPlacement : vehicle, s); if (placed) { airportDrag?.reset(); mountainHint?.clearActive(); churchParcel?.markUnrecordable(); waitingToDrive = true; camReady = false; mode = 'drive'; } return placed; } });
quarryFeature?.quarryCard();
let getParentPreviewWeatherParams: (() => URLSearchParams) | null = null;
const titleCardEl = title && ERA.modern ? document.getElementById('titleCard') : null;
if (titleCardEl) {
  highwayCams = mountHighwayCamerasPanel({
    card: titleCardEl,
    areaId: AREA.id,
    site: SITE,
    liveWeather: weather.live,
    autoClassify: plainVisit && AREA.id === 'mabou' && !params.has('title'),
    getPreviewWeatherParams: () => getParentPreviewWeatherParams?.() ?? new URLSearchParams({
      playerDate: weather.date,
      playerTime: weatherClock(weather),
      weather: weather.mood,
      rain: weather.rain,
      season: weather.season,
    }),
    onRoadCondition: AREA.id === 'mabou' ? input => {
      if (activeWeatherAreaId !== 'mabou') return;
      if (input?.source) {
        const cam = cameraById(input.source);
        if (cam && cam.area !== activeWeatherAreaId) return;
      }
      pendingHighwayCameraInput = input;
      applyHighwayCameraInput?.(input);
      if (typeof CustomEvent === 'function') dispatchEvent(new CustomEvent('mmm:camera-road', { detail: input }));
    } : undefined,
  });
}
if (import.meta.env.DEV) expose({ highwayCams }, false);
// Cemeteries stay drawn in the 3D scene and quiet for scoring, not in the Places list.
const stuntPlaces = testParkPart && testPark ? testParkPart.testParkPlaces(testPark, manifest.village)
  : quarryStuntPark ? quarryFeature?.quarryCoursePlaces() ?? [] : [];
function resetToRoad(): void {
  if (bullPaint?.busy) return;
  exitAllDriveInViews();
  if (vehicle.crashDrive && mode === 'drive') {
    const p = vehicle.crashDrive.start;
    // Repair and clear wrecks before a placement guard checks the starting spot.
    smashing?.reset();
    if (crashMode && p && jumpToPlace(p.x,p.z,p.heading)) return;
  }
  if (highway19?.sprint && garageEntry.id === 'car' && mode === 'drive') {
    const p = highway19.sprint.start;
    if (jumpToPlace(p.x, p.z, p.heading)) { highway19.sprint.reset(); return; }
  }
  if (!fleet && vehicle.flipped) {
    airportDrag?.reset();
    jumpPlacement++;
    if (vehicle.flipUpright()) return;
    multiplayer?.reset();
    vehicle.respawn();
    return;
  }
  airportDrag?.reset();
  multiplayer?.reset();
  jumpPlacement++;
  if (fleet) fleet.respawn(); else vehicle.respawn();
}
let savedFlyCamera: { pos: THREE.Vector3; yaw: number; pitch: number } | null = null;
function jumpToPlace(x: number, z: number, heading: number): boolean {
  let jumped = false;
  const finishJump = (placed: boolean) => {
    jumped = placed;
    savedFlyCamera = null;
    exitAllDriveInViews();
    multiplayer?.reset();
    vehicle.vx = vehicle.vz = vehicle.vy = vehicle.speed = 0;
    if (placed) { mountainHint?.clearActive(); churchParcel?.reset(); }
    mail.reset();
    waitingToDrive = true; camReady = false;
    if (droneVehicle) placeDroneAt(x, z, heading); else mode = 'drive';
    pendingShot = null; hookPlaced = false; jumpPlacement++;
  };
  if (fleet) {
    const before = fleet.deckWaitToken;
    if (fleet.restart(x, z, heading, 'place-jump', undefined, () => finishJump(true))) finishJump(true);
    else if (fleet.deckWaitToken !== before) camReady = false;
    return jumped;
  }
  const placed = vehicle.restart(x, z, heading);
  if (placed) finishJump(true);
  return placed;
}
const dragPlaces = dragModule ? [dragModule.airportDragPlace(AREA.id as 'pointtupper' | 'cansocauseway')] : [];
const missionPlaces = [...(churchParcel ? [churchParcelPlace()] : []), ...(cabShiftArea(AREA.id, ERA.modern) && !droneVehicle ? cabShiftPlaces() : [])];
const placeList = history?.places ?? [...(AREA.id === 'westbay' ? westBayPlaces() : AREA.id === 'mabou' ? placesFor(manifest.village) : [...(homeSite ? homePlaces() : []), ...(churchSite ? churchPlaces() : []), ...areaPlaces(AREA.id)]), ...dragPlaces, ...missionPlaces, ...stuntPlaces];
if (driveInSite && !history) placeList.push(...driveInPlaces(AREA.id, ERA.modern));
if (futurePortHastings && !history) {
  placeList.splice(0, placeList.length, ...futurePortHastingsPlaces(), ...placeList.filter(p => p.id !== 'visitor-centre'));
}
const placesUI = !mailMode && !bare && (placeList.length || (ERA.modern && !!tallKey)) ? new PlacesUI(placeList, manifest.village, history?.placeRoads ?? roads, {

  canOpen: () => started,
  pause: paused => { started = !paused; clearEndingInput(); },
  jump: (x, z, heading) => { bullPaint?.clearDismissed(); jumpToPlace(x, z, heading); },
  startMission: id => { if (isCabShift(id)) { if (cab) void cab.work(id === 'cab-watch'); else goToCabShift(id); return; } if (id === 'church-parcel' && !churchParcel?.startFrom('church-parcel')) location.href = churchParcelAddress('church-parcel', 'explore'); },
}, hikes) : null;
// Keep the HUD, Map and cab on the same packs. A failed fetch can be retried.
const indexes = new Map<string, ReturnType<typeof loadCivics>>();
if (localCivics) indexes.set(AREA.id, localCivics);
function civicIndex(id: string) {
  const read = indexes.get(id) ?? loadCivics(civicPacks, id, id === AREA.id ? manifest.village : undefined);
  indexes.set(id, read);
  return read.then(items => {
    if (!items.length && indexes.get(id) === read) indexes.delete(id);
    return items;
  });
}
const bigMap = !mailMode && !noHud && ERA.modern ? new BigMap(terrain, roads, placeList.filter(p => !p.trip && !p.mission), hikes, hikeBox, {
  area: AREA.id,
  addresses: async () => (await Promise.all([civicIndex(AREA.id),
    ...addressAreas.filter(a => a.id !== AREA.id).map(a => civicIndex(a.id))])).flat(),
  canOpen: () => started && !interiors.busy && !pause.blocked && !crossingCurtain?.active && (mode !== 'fly' || droneVehicle),   // in car-launched flight M is a drone key; in standalone drone mode M opens the map
  pause: paused => { started = !paused; clearEndingInput(); },
  jump: (x, z, heading) => {
    bullPaint?.clearDismissed();
    const token = fleet?.deckWaitToken;
    return jumpToPlace(x, z, heading) || fleet?.deckWaitToken !== token;
  },
}, SITE.brand === 'just' ? vehicle : undefined, aerialPart?.AerialMap) : null;
if (bigMap && placesUI) {
  bigMap.phoneTop = false;
  placesUI.mapButton(() => bigMap.open(null));
  placesUI.onPlaceAdded = place => bigMap.addPlace(place);
}
if (cabPart && cabRig && roadSigns?.network) {
  const others: { x: number; z: number; heading: number; speed: number; spec: { halfLength: number; halfWidth?: number } }[] = [];
  const none: never[] = [];
  cab = cabPart.createCab({
    civics: civicIndex,
    area: AREA.id, mid: manifest.mid ?? [],
    connected: areaCrossings && !mailMode && !futurePortHastings ? {
      arrival: activeCrossingArrival,
      async fit(id, m, lines) {
        if (id === 'pointtupper') {
          const town = (await import('./port-hawkesbury-site')).townStreets(lines, m.village, LOW, m.origin);
          town?.applyToRoads(lines);
          return town?.withRoadSigns(OBSERVED_ROAD_SIGNS);
        }
        if (id === 'judique') {
          const j = await import('./judique-highway');
          j.judiqueHighway(lines, m.village, LOW)?.applyToRoads(lines);
          return OBSERVED_ROAD_SIGNS.concat(j.highway19Signs, j.shoreSigns, j.inlandSigns, j.paintLocalBridges(lines));
        }
        if (id === 'mabou') lines.splice(0, lines.length, ...mabouRoadOverrides(lines, true, id));
      },
    } : undefined,
    vehicle, rig: cabRig, network: roadSigns.network, village: manifest.village, touch: touchDevice,
    places: () => placesUI?.places ?? placeList, signals: trafficSignals,
    openGround: (x, z) => {
      const h = terrain.heightAt(x, z);
      return h !== null && roofAt(x, z) < h + .5 ? h : null;
    },
    cars: () => ambientTraffic?.cars ?? none,
    drivers: () => {
      others.length = 0;
      if (aiDriver && aiDriverOn()) others.push(...aiDriver.onRoad);
      if (canal && !multiplayer?.choice.on) others.push(...canal.drivers);
      for (const p of multiplayer?.current?.peers ?? none) others.push({ x: p.x, z: p.z, heading: p.heading, speed: p.speed, spec: CAR_SPEC });
      return others;
    },
    // A room race or game wants the player's own driving.
    refuse: () => hasActiveRoomEvent(multiplayer?.current?.net) ? 'Self-driving is off during a race or a game.' : null,
    placements: () => jumpPlacement, held: () => relief.busy || bullPaint?.busy || driveIn?.screenView || crossingCurtain?.active ? 'screen' : cabHeld && 'animal',
    canOpen: () => started && !shift.ended && mode === 'drive' && !pause.blocked && !interiors.busy && !placesUI?.busy && !bigMap?.busy && !bullPaint?.busy && !replay.active && !crossingCurtain?.active && !settingsPanel.classList.contains('open'),
    pause: paused => { started = !paused; clearEndingInput(); },
    ...(bigMap ? { openMap: () => bigMap.open(null) } : {}),
    town: cabShiftArea(AREA.id, ERA.modern) ? { scene, low: LOW, load: () => import('./cab/fares'), hour: () => Number(weatherClock(weather).slice(0, 2)) + Number(weatherClock(weather).slice(3)) / 60, place: jumpToPlace,
      ground: (x, z) => { const g = terrain.heightAt(x, z); return g === null ? null : g + (sidewalks?.vegetationAt(x, z) ? .12 : 0); },
      open: (x, z) => { const s = terrain.surfaceAt(x, z); return !!s && s.canopy < .5 && roofAt(x, z) < s.ground + .5; },
      dark: nightLook?.level ?? 0, prepare: () => { const build = () => { renderer.compile(scene, camera); }; if (finish?.on) finish.onWorld(build); else build(); } } : null,
  });
  if (bigMap) bigMap.ride = {
    text: 'Ride here in the cab',
    address: async p => cab!.working ? 'End the cab shift first.' : cab!.ui.mapAddress(p),
    go: async (x, z, name, reach, current, area) => {
      const answer = await cab!.toPoint({ x, z, reach }, name, current, area);
      return answer.ok ? null : answer.text;
    },
  };
  if (import.meta.env.DEV) expose({ cab }, false);
}
if (mapCrossings.length) bigMap?.setCrossings(mapCrossings);
if (placesUI) mountPlacesAreaSwitch(modeSwitchCtx);
if (placesUI && showFuturePortHastingsControls(AREA.id, ERA.modern, mailMode, futurePortHastings)) {
  const body = document.getElementById('placesBody');
  if (body) {
    const btn = document.createElement('button');
    btn.id = 'placesFutureToggle';
    btn.type = 'button';
    btn.style.cssText = 'width:100%;margin-top:12px;border-color:#a7d9bc;background:rgba(167,217,188,.14)';
    btn.append(
      Object.assign(document.createElement('strong'), {
        textContent: futurePortHastings ? 'Switch to present-day Port Hastings rotary' : 'Switch to Future Port Hastings roundabout',
      }),
      Object.assign(document.createElement('span'), {
        textContent: futurePortHastings
          ? 'Return to the existing Port Hastings rotary and visitor centre.'
          : 'Drive the proposed roundabout, Trunk 4 overpass, two-lane causeway storage and Trunk 19 bypass.',
        style: 'display:block;color:var(--ink-dim);font-size:13px;margin-top:4px',
      }),
    );
    btn.addEventListener('click', () => {
      location.href = futurePortHastingsUrl(location.pathname, params, !futurePortHastings);
    });
    const areasBlock = document.getElementById('placesAreas');
    if (areasBlock) body.insertBefore(btn, areasBlock);
    else body.appendChild(btn);
  }
}
if (import.meta.env.DEV) {
  expose({ gameMode, get vehicleId() { return rideId(); }, quarry, journey, places: placesUI, miniMap, cemeteries, stockpiles, bigMap, hikes, footpaths });
  // Internal diagnostics preserve the established enumerable dev API.
  expose({ ride, frame }, false);
}

if (droneVehicle && !bare) {
  const nearestRoad = Object.assign(document.createElement('button'), { id: 'droneNearestRoad', type: 'button', textContent: 'Back to nearest road' });
  nearestRoad.style.cssText = 'display:block;margin-top:12px;width:100%;min-height:44px;border-radius:6px;border:1px solid #6b7780;background:none;color:inherit;font:inherit;cursor:pointer';
  nearestRoad.addEventListener('click', () => { settingsPanel.classList.remove('open'); pause.resume(); syncPauseUI(); droneHome(); });
  settingsPanel.append(nearestRoad);
}
if (title) {
  const more = Object.assign(document.createElement('button'), { textContent: 'Controls, credits and data' });
  more.style.cssText = 'margin-top:12px;width:100%;min-height:40px;border-radius:6px;border:1px solid #6b7780;background:none;color:inherit;font:inherit;cursor:pointer';
  // Reading the card stops the clock, the car and the gauge until it closes.
  more.addEventListener('click', () => { pause.resume(); syncPauseUI(); started = false; roadScene?.setPaused(true); keys.clear(); touch.steer = touch.throttle = 0; document.getElementById('settings')?.classList.remove('open'); title.open(); });
  document.getElementById('settings')?.appendChild(more);
}
// The title card's rows and the body's padMode follow the device used last (gamepad.ts).
gamepad.onDevice(device => { title?.setDevice(device === 'gamepad'); document.body.classList.toggle('padMode', device === 'gamepad'); });
const radioSeason = readChristmasRadioSeason(params, weather.date, ERA.modern);
if (!bare && params.get('radio') !== '0') {
  if (ERA.radio && ride.kind !== 'horse') {
  const audioBase = `${import.meta.env.BASE_URL}audio`;
  void loadRadio(audioBase, { ...siteRadio(SITE), christmas: radioSeason.active, season: ERA.modern ? radioSeason : undefined }).then(next => {
    radio = next; if (SITE.brand === 'just') { title?.setRadio(!!radio); ride.setRadio(!!radio); }
    // Only the mail shift has reception: the places with no signal are its joke. Just driving (explore mode: every Just Drive
    // page, the mail game's "Just drive" mode, its other areas and 1884) hears every station everywhere (the owner, 20 Nov 2026).
    if (gameMode === 'explore') radio?.useReception(null);
    if (params.get('reception') === '0') radio?.useReception(null);   // every station everywhere, as on the Just Listen page
    if (activeCrossingArrival?.radioDial && radio && radio.tunedDial !== activeCrossingArrival.radioDial) radio.tuneTemporarily(activeCrossingArrival.radioDial);
    radio?.setPlace(vehicle.x + manifest.village[0], manifest.village[1] - vehicle.z);
    if ([...driveIns.values()].some(d => d.playing)) radio?.setExternalHold(true);
    if (radio) driveInTune?.apply(radio);
    if (import.meta.env.DEV && ferry?.ride) radio?.setExternalHold(true);
    if (import.meta.env.DEV) expose({ radio });   // for tools/radio-check.mjs
    if (started) radio?.start();
    if (fired && next) void fetchCalls(audioBase).then(list => {
      if (!list || radio !== next) return;
      const stored = (() => { try { return localStorage.getItem('mmm.mp.handle'); } catch { return null; } })();
      partyLine = new PartyLine(next, list, audioBase, callSign(stored, inventedName()));
      fired.calls = partyLine;
      if (import.meta.env.DEV) expose({ partyLine });   // for tools/party-line-browser.mjs
    });
  });
  }
}
// Engine and tyre sounds (engine-sound.ts): synthesised, and started only by the first tap or key. A horse keeps its own
// hoof sound (horse-sound.ts) under the same stored volume. ?engine=0 leaves the engine out.
const engineSound = !droneVehicle && !bare && !horse && params.get('engine') !== '0' ? new EngineSound(LOW, mailMode ? undefined : gt ? GT_ENGINE : ev?.EV_ENGINE ?? cabPart?.CAB_ENGINE ?? TOURING_ENGINE) : null;
if (!bare) {
  const startVolume = horse ? savedEngineVolume(DEFAULT_HOOF_VOLUME) : savedEngineVolume();
  ride.setHoofVolume(startVolume);
  if (engineSound || horse) engineVolumeSetting(horse ? 'Hoof sound' : 'Engine sound', startVolume, v => { if (engineSound) engineSound.setVolume(v); else saveEngineVolume(v); ride.setHoofVolume(v); });
}
if (smashing && engineSound) smashing.drive.effects.sound = power => engineSound.blast(power);
if (import.meta.env.DEV) expose({ engineSound });   // for tools/engine-sound-browser.mjs
if (droneVehicle && mode === 'drive') launchDrone();


// Modal input is stopped locally even when a room keeps simulating.
function live(): boolean { return started && !shift.ended && !endings.busy && !pause.blocked; }
function scenePaused(): boolean { return !live() || document.hidden || interiors.busy; }
function syncRoadScenePause(paused = scenePaused()): void { roadScene?.setPaused(paused); ride.pause?.(paused); }
document.addEventListener('visibilitychange', () => {
  // A tab hidden under the replay comes back to the pause screen when the replay closes, as any hidden tab does.
  if (document.hidden && replay.active) replayResume = false;
  if (crossingCurtain?.active) {
    if (!document.hidden && pause.blocked) pause.resume();
  } else {
    pause.setHidden(document.hidden);
  }
  if (!document.hidden) sunSeeker?.invalidate();
  syncPauseUI();
});

// Segments keep the drive frame's camera, activity and render work between the same updates.
// Endings move two entries right after a named entry, where shared terrain state prevents an independence proof.
type WorldSegment = 'ride' | 'before-camera' | 'landscape' | 'landmarks' | 'after-activities' | 'grass' | 'mirror';
// The frame's own flags at the mirror segment, for the updates there that read them. One reused record.
const mirrorFlags = { driving: false, bossClock: false, bossHeld: false };
const worldUpdates: Array<{ name: string; segment: WorldSegment; ending: boolean; endingAfter?: string; update: (dt: number, realDt: number, now: number) => void }> = [
  ...(ride.update ? [{ name: 'ride', segment: 'ride' as const, ending: false, update: (_dt: number, realDt: number) => ride.update!(realDt, !scenePaused() && mode === 'drive') }] : []),
  { name: 'yard', segment: 'before-camera', ending: false, update: dt => yard?.update(dt, vehicle, camera.position) },
  { name: 'yardDog', segment: 'before-camera', ending: false, update: dt => yardDog?.update(dt, vehicle) },
  ...Object.entries(places).filter(([name]) => name !== 'prince' && name !== 'blackstone' && name !== 'brookVillage' && name !== 'portHoodGas').map(([name, { place }]) => ({ name, segment: 'before-camera' as const, ending: false, update: (dt: number, _realDt: number, now: number) => place?.update(camera.position, now, vehicle, dt) })),
  ...(updateWaterfrontPark ? [{ name: 'waterfrontPark', segment: 'before-camera' as const, ending: false, update: () => updateWaterfrontPark(camera.position) }] : []),
  ...(postOffice ? [{ name: 'postOffice', segment: 'before-camera' as const, ending: false, update: (_dt: number, _realDt: number, now: number) => postOffice.update(camera.position, now) }] : []),
  ...(creignishHall ? [{ name: 'creignishHall', segment: 'before-camera' as const, ending: false, update: (_dt: number, _realDt: number, now: number) => creignishHall.update(camera.position, now) }] : []),
  ...(granvilleGreen ? [{ name: 'granvilleGreen', segment: 'before-camera' as const, ending: false, update: (_dt: number, _realDt: number, now: number) => granvilleGreen.update(camera.position, now) }] : []),
  { name: 'stockpiles', segment: 'before-camera', ending: false, update: () => stockpiles?.update(camera.position) },
  { name: 'cemeteries', segment: 'before-camera', ending: false, update: () => cemeteries?.update(camera.position, vehicle) },
  { name: 'terrain', segment: 'landscape', ending: true, update: () => { updateNeighbourTerrain(); if (crossingCurtain?.active) terrain.warmArrival(vehicle.x, vehicle.z, vehicle.heading); terrain.update(camera, scenePaused() || !!crossingCurtain?.active, townView()); } },
  { name: 'wharves', segment: 'landscape', ending: true, update: () => {
    wharves?.update(camera.position);
    if(harbour)harbour.visible=harbour.geometry.boundingSphere!.center.distanceToSquared(camera.position)<850*850;
  } },
  { name: 'novemberRoads', segment: 'landscape', ending: true, update: () => {
    novemberRoads?.update(terrain, camera.position);
    shoreArmour?.update(terrain, camera.position);
  } },
  { name: 'roadPaint', segment: 'landscape', ending: true, update: () => roadPaint?.update(terrain, camera.position) },
  // After the terrain update, so the water lies on the tiles drawn this frame; endings and the replay keep it too.
  { name: 'puddles', segment: 'landscape', ending: true, update: () => puddles?.refit(camera.position) },
  // After the terrain update, so the Prince Street, Blackstone Road, Brook Village and Port Hood gas sites match the tile level drawn this frame.
  { name: 'prince', segment: 'landscape', ending: false, update: (dt, _realDt, now) => places.prince.place?.update(camera.position, now, vehicle, dt) },
  { name: 'blackstone', segment: 'landscape', ending: true, update: (dt, _realDt, now) => places.blackstone.place?.update(camera.position, now, vehicle, dt) },
  { name: 'brookVillage', segment: 'landscape', ending: true, update: (dt, _realDt, now) => places.brookVillage.place?.update(camera.position, now, vehicle, dt) },
  { name: 'portHoodGas', segment: 'landscape', ending: true, update: (dt, _realDt, now) => places.portHoodGas.place?.update(camera.position, now, vehicle, dt) },
  ...(fleet ? [{ name: 'fleet', segment: 'landscape' as const, ending: true, update: (dt: number) => { fleet!.refresh(dt); fleet!.draw(camera.position); updateFleetHud?.(); } }] : []),
  { name: 'coast', segment: 'landscape', ending: true, update: () => coast?.update(camera.position) },
  ...(causewayBoulders ? [{ name: 'causewayBoulders', segment: 'landscape' as const, ending: true, update: () => causewayBoulders.update(camera.position) }] : []),
  ...(causewayFixtures ? [{ name: 'causewayFixtures', segment: 'landscape' as const, ending: true, update: () => { const near = causewayFixtures.update(camera.position); tall?.setCausewayCustomTowers(near); } }] : []),
  ...(troyTrailhead ? [{ name: 'troyTrailhead', segment: 'landscape' as const, ending: true, update: () => troyTrailhead.update(camera.position) }] : []),
  { name: 'lotProps', segment: 'landscape', ending: true, update: () => lotProps?.update(camera, vehicle) },
  { name: 'airport', segment: 'landscape', ending: true, update: () => airport?.update(camera.position) },
  { name: 'quarry', segment: 'landscape', ending: true, update: () => quarry?.update(camera.position, vehicle) },
  ...(stuntPark ? [{ name: 'stuntPark', segment: 'landscape' as const, ending: true, update: (dt:number) => stuntPark.update(dt,vehicle,camera.position) }] : []),
  { name: 'trees', segment: 'landscape', ending: true, endingAfter: 'novemberRoads', update: () => trees?.update(terrain.drawnFine, camera.position) },
  ...(topoLabels ? [{ name: 'topoLabels', segment: 'landscape' as const, ending: true, update: () => topoLabels.update(camera.position) }] : []),
  { name: 'culvertMouths', segment: 'landscape', ending: false, update: () => culvertMouths?.update(camera.position) },
  { name: 'roadSigns', segment: 'landscape', ending: false, update: () => roadSigns?.update(camera.position) },
  ...(streetLanterns ? [{ name: 'streetLanterns', segment: 'landscape' as const, ending: true, update: () => streetLanterns.update(camera.position) }] : []),
  { name: 'landmarks', segment: 'landmarks', ending: true, update: () => landmarks?.update(camera) },
  { name: 'history', segment: 'after-activities', ending: false, update: dt => history?.update(camera.position, dt) },
  { name: 'roads', segment: 'after-activities', ending: true, update: () => roads.update(camera.position) },
  { name: 'canal', segment: 'after-activities', ending: true, update: () => {
    if (!canal) return;
    canal.update(0, vehicle, !multiplayer?.choice.on);
    canal.group.visible = Math.hypot(camera.position.x - canal.centre.x, camera.position.z - canal.centre.y) < 2500;
  } },
  { name: 'sidewalks', segment: 'after-activities', ending: true, update: () => sidewalks?.update() },
  ...(futureInterchange ? [{ name: 'futureInterchange', segment: 'after-activities' as const, ending: true, update: () => futureInterchange.update(canal?.seconds ?? 0) }] : []),
  ...(trafficSignals ? [{ name: 'trafficSignals', segment: 'after-activities' as const, ending: false, update: (dt: number, realDt: number) => trafficSignals!.update(dt, camera.position, realDt) }] : []),
  { name: 'edge', segment: 'after-activities', ending: false, update: () => edge?.update(camera.position) },
  { name: 'mineSite', segment: 'after-activities', ending: false, update: () => mineSite?.update(camera.position) },
  { name: 'deckhand', segment: 'after-activities', ending: false, update: dt => deckhand?.update(dt, vehicle, camera.position) },
  { name: 'fishing', segment: 'after-activities', ending: true, update: dt => fishing?.update(dt, camera.position) },
  { name: 'roadScene', segment: 'after-activities', ending: false, update: () => roadScene?.update(camera) },
  { name: 'schoolBus', segment: 'after-activities', ending: false, update: () => schoolBus?.update(camera) },
  { name: 'ambientTraffic', segment: 'after-activities', ending: false, update: () => ambientTraffic?.update(camera, vehicle, !multiplayer?.choice.on) },
  { name: 'roadAnimals', segment: 'after-activities', ending: false, update: dt => roadAnimals?.update(dt, vehicle, !multiplayer?.choice.on) },
  { name: 'props', segment: 'after-activities', ending: true, endingAfter: 'canal', update: dt => props?.update(camera, dt) },
  { name: 'yardProps', segment: 'after-activities', ending: false, update: dt => yardProps?.update(camera, dt) },
  { name: 'harbourLights', segment: 'after-activities', ending: false, update: (_dt, _realDt, now) => harbourLights?.update(now / 1000) },
  ...(christmasDisplays ? [{ name: 'christmas', segment: 'after-activities' as const, ending: true, update: (_dt: number, _realDt: number, now: number) => {
    if (now > 0) lastChristmasTime = now / 1000;
    christmasDisplays.update(lastChristmasTime, renderer.domElement.height, renderer.getPixelRatio(), terrain, camera.position);
  } }] : []),
  { name: 'tall', segment: 'after-activities', ending: false, update: (_dt, _realDt, now) => { const dpr = renderer.getPixelRatio(); tall?.update(camera, now / 1000); farTurbines?.update(now / 1000, renderer.domElement.width, renderer.domElement.height, dpr); if (tall) { (shared.tallViewport.value as THREE.Vector2).set(renderer.domElement.width, renderer.domElement.height); shared.tallPixelRatio.value = dpr; } } },
  { name: 'grass', segment: 'grass', ending: false, update: (_dt, realDt) => grass?.update(realDt, camera, ride.kind === 'drone' ? 1e9 : vehicle.x, ride.kind === 'drone' ? 1e9 : vehicle.z, vehicle.heading, vehicleSpec) },
  { name: 'aiDriver', segment: 'mirror', ending: false, update: () => aiDriver?.update(camera, vehicle, aiDriverOn(), fleet?.driven.id ?? garageEntry.id) },
  { name: 'boss', segment: 'mirror', ending: false, update: dt => {
    if (!boss) return;
    // Held, not hidden, while the player is out of the car (a drone flight, indoors) or the tab is away.
    boss.update(camera, dt, !!multiplayer?.choice.on, mirrorFlags.bossClock, mirrorFlags.bossHeld);
    aiCars.length = 0;
    if (aiDriverOn() && aiDriver) for (const c of aiDriver.onRoad) aiCars.push(c);
    for (const c of boss.driver.onRoad) aiCars.push(c);
  } },
  ...(santa ? [{ name: 'santa', segment: 'mirror' as const, ending: false, update: (dt: number) => {
    santa!.update(camera, dt, !!multiplayer?.choice.on, mirrorFlags.bossClock, mirrorFlags.bossHeld);
    if (!boss) {
      aiCars.length = 0;
      if (aiDriverOn() && aiDriver) for (const c of aiDriver.onRoad) aiCars.push(c);
    }
    for (const c of santa!.onRoad) aiCars.push(c);
  } }] : []),
  { name: 'multiplayer', segment: 'mirror', ending: false, update: (dt, realDt) => multiplayer?.update(realDt, camera, dt > 0 && mirrorFlags.driving) },
  { name: 'farVisibility', segment: 'mirror', ending: false, update: (_dt, _realDt, now) => farVisibility?.update(camera, now / 1000) },
  { name: 'mirror', segment: 'mirror', ending: true, update: () => waterReflections?.update(camera) },
];
// Build the plain segment arrays once. Frame calls visit only their segment's entries.
const worldSegments: Record<WorldSegment | 'ending' | 'ending-mirror', typeof worldUpdates> = {
  ride: [], 'before-camera': [], landscape: [], landmarks: [], 'after-activities': [], grass: [], mirror: [],
  ending: [], 'ending-mirror': [],
};
const endingWorldUpdates: typeof worldUpdates = [];
for (let i = 0; i < worldUpdates.length; i++) {
  const entry = worldUpdates[i];
  worldSegments[entry.segment].push(entry);
  if (entry.ending) endingWorldUpdates.push(entry);
}
// Anchors are entry names: trees follows the terrain updates (after novemberRoads); props follows roads and canal.
// They hold whichever optional entries (fleet, stunt park) are present. A missing anchor stops the boot.
for (let i = 0; i < worldUpdates.length; i++) {
  const entry = worldUpdates[i];
  if (!entry.ending || entry.endingAfter === undefined) continue;
  endingWorldUpdates.splice(endingWorldUpdates.indexOf(entry), 1);
  const anchor = endingWorldUpdates.findIndex(other => other.name === entry.endingAfter);
  if (anchor < 0) throw new Error(`ending anchor '${entry.endingAfter}' for '${entry.name}' is missing`);
  endingWorldUpdates.splice(anchor + 1, 0, entry);
}
for (let i = 0; i < endingWorldUpdates.length; i++) {
  const entry = endingWorldUpdates[i];
  worldSegments[entry.segment === 'mirror' ? 'ending-mirror' : 'ending'].push(entry);
}
const worldCost: Record<string, number> = {};
if (import.meta.env.DEV) expose({ cost: worldCost });
// The frame's own blocks outside the table (the drive steps, animals, chase, mail, sun shadows), in milliseconds, on the
// dev server only. A separate record, so mmm.cost keeps exactly the table's entries. Not enumerable: ui-check pins the
// public key set. Each call site is guarded like updateWorld: the production bundle keeps no clock. A key keeps its last
// value on frames that skip its block (drive and chase while flying; some or all keys on frames that return early, such
// as interior or ending frames), so a reader counts only the keys written this frame.
const frameCost: Record<string, number> = {};
if (import.meta.env.DEV) expose({ frameCost }, false);
let frameClock = 0;
// Writes the time since frameClock under `name` and restarts the clock for the next block.
function frameLap(name: string): void {
  const end = performance.now();
  frameCost[name] = end - frameClock;
  frameClock = end;
}
function updateWorld(segment: WorldSegment | 'ending' | 'ending-mirror', dt: number, realDt = dt, now = 0): void {
  const list = worldSegments[segment];
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    // Guard at the call site: the production bundle contains neither clocks nor cost writes.
    if (import.meta.env.DEV) {
      const start = performance.now();
      entry.update(dt, realDt, now);
      worldCost[entry.name] = performance.now() - start;
    } else entry.update(dt, realDt, now);
  }
}

// The finish pass (finish.ts; finish-choice.ts says when). Without it the world is drawn straight to the screen, as before.
// More cost-check choices (tools/finish-cost.mjs): finishType=byte colour store, finishSmooth=0|1 edge smoothing.
const finishTest = { samples: FINISH.samples,
  type: params.get('finishType') === 'byte' ? THREE.UnsignedByteType : undefined, smooth: params.has('finishSmooth') ? params.get('finishSmooth') === '1' : undefined };
const finish = FINISH.mode ? new Finish(renderer, FINISH.mode, LOW, !!nightLook, FINISH.clouds ? shared as unknown as CloudLight : null, finishTest, artFinish) : null;
// The GT and the electric sports car carry their driver's view with them, including outside the Highway 19 study.
const makeCockpit = gt?.cockpit ?? ev?.cockpit ?? highway19?.cockpit;
const driverCabin = makeCockpit && garageEntry.id === 'car' ? makeCockpit(LOW, scene, renderer, terrain, car.root, !!gt) : null;
// The interiors do not go through the pass. On a canvas without edge samples they bring their own.
const plainInterior = !LOW && !FINISH.canvasSamples ? new EdgeSamples(renderer).draw : undefined;
const interiorDraw = artFinish ? artFinish.room(plainInterior) : plainInterior;   // a room keeps today's picture in every style
// The cost check times one world draw from here (dev server only).
const drawProbe: { before?: () => void; after?: () => void } | null = import.meta.env.DEV && finish ? {} : null;
// The water check reads the depth of the world just drawn: the pass keeps that in its own picture.
function afterWorld(): void {
  if (!waterReflections) return;
  if (finish?.on) finish.onWorld(() => waterReflections.afterRender(camera)); else waterReflections.afterRender(camera);
}
let drawSkySunPaths: (() => void) | null = null;
function drawWorld(): void {
  const cabin = driverCabin && garageEntry.id === 'car' && view === 'seat' && mode === 'drive' && car.root.visible &&
    !vehicle.flipped && !replay.active && !bullPaint?.busy && !driveIn?.screenView && (gt || ev || highway19?.inside(vehicle.x, vehicle.z, 40)) ? driverCabin : null;
  const hideCar = (!!bullPaint?.busy || (!!cabin && (LOW || !sunShadows?.enabled))) && car.root.visible;
  // The head lamps hang on the car, and a hidden group lights nothing. From the cockpit at night, hide only the car's parts.
  const parts = hideCar && cabin && night ? car.root.children.filter(part => part.visible && !(part instanceof THREE.Light)) : null;
  if (parts) for (const part of parts) part.visible = false;
  else if (hideCar) car.root.visible = false;
  try {
    cabin?.show(camera, vehicle, engineThrottle, reducedMotion);
    drawProbe?.before?.();
    if (finish?.on) finish.render(scene, camera); else renderer.render(scene, camera);
    if (drawSkySunPaths) drawSkySunPaths();
    drawProbe?.after?.();
    cabin?.reflect(camera);
  } finally {
    cabin?.hide();
    if (parts) for (const part of parts) part.visible = true;
    else if (hideCar) car.root.visible = true;
  }
}
async function drawPicture(): Promise<void> {
  savingPicture = true;
  let message = '';
  const room = multiplayer?.current;
  try {
    if (await savePicture({
      canvas, render: drawWorld, place: AREA.name, touch: touchDevice, solid: ART ? renderer.getContext() as WebGL2RenderingContext : undefined,
      hide: [drone.group, room?.ghosts.labels, room?.race.group, room?.games.group, animals?.horn],
    })) message = 'Picture saved';
  } catch {
    message = 'Could not save picture';
  } finally {
    savingPicture = false;
  }
  if (message && pictureStatus) {
    pictureStatus.textContent = message;
    clearTimeout(pictureStatusTimer);
    pictureStatusTimer = window.setTimeout(() => { pictureStatus.textContent = ''; }, 1800);
  }
}
if (drawProbe) Object.assign((window as unknown as { mmm?: Record<string, unknown> }).mmm ??= {}, { finish, drawProbe });

const shadowFocus = new THREE.Vector3();
let sunViewLoading = false;
let sunViewFarLand: FarLand | null = farLand;
let sunViewLight: SunViewLight | null = null;
let restoreSunViewLight: (() => void) | null = null;
let sunViewShadows: SunShadows | null = null;

function closeSunSeeker(): void {
  if (!sunSeeker) return;
  sunSeeker.dispose();
  sunSeeker = null;
  restoreSunViewLight?.();
  restoreSunViewLight = sunViewLight = null;
  if (dynamicWeather) applyWeatherForecast(activeRoadForecast, false);
  terrain.setPreviewShadows(null);
  sunViewShadows?.disposePreview();
  sunViewShadows = null;
  sky.position.copy(camera.position);
  updateWorld('ending', 0);
  if (sunShadows?.enabled) {
    let reach = 0;
    if (mode === 'drive') shadowFocus.set(vehicle.x, vehicle.y, vehicle.z);
    else reach = lookFocus(camera, terrain, SEA_LEVEL, shadowFocus);
    sunShadows.update(0, shadowFocus, reach, true);
  }
  syncPauseUI();
  if (!pauseScreen.hidden) sunButton.focus();
}

/** Use the light study's sun direction and colours without changing the visit's clock or its terrain scale. */
function previewSunViewLight(light: SunViewLight): void {
  if (light === sunViewLight) return;
  restoreSunViewLight?.();
  sunViewLight = light;
  const original = {
    direction: sunDir.clone(), sun: sunColor.clone(), sky: skyColor.clone(), fog: fogColor.clone(),
    ground: skyFill.groundColor.clone(), fill: skyFill.intensity, material: sky.material,
    shadows: sunShadows?.enabled, haze: shared.fogDensity.value, sunPosition: sunLight.position.clone(),
    air: [su.turbidity.value, su.rayleigh.value, su.mieCoefficient.value, su.mieDirectionalG.value] as const,
    clouds: finish?.skip.clouds,
  };
  const { sun: angles } = light, palette = nightPalette(angles.el, true);
  if (finish && palette) finish.skip.clouds = true;
  night?.setDayPreview(!palette);
  if (!palette && nightLook && !LOW && params.get('shadows') !== '0') {
    sunViewShadows ??= new SunShadows(renderer, scene, sunLight, sunDir, params.get('shadows') === '1', false);
    terrain.setPreviewShadows(sunViewShadows.enabled ? sunViewShadows.uniforms : null);
  }
  const colors = solarColors(THREE.MathUtils.clamp(angles.el / 35, 0, 1), palette);
  sunColor.copy(colors.sunColor);
  skyColor.copy(colors.skyColor);
  fogColor.copy(colors.fogColor);
  sunDir.copy(directionFromAngles(angles.az, studyLightingElevation(angles.el, true)));
  sunLight.color.copy(sunColor);
  if (!sunShadows?.enabled) sunLight.position.copy(sunDir);
  skyFill.color.copy(skyColor);
  skyFill.groundColor.setRGB(...(palette?.ground ?? [0.22, 0.20, 0.15] as const));
  skyFill.intensity = 3.2 * (1 - .45 * (palette?.level ?? 0));
  shared.fogDensity.value = CLEAR_HAZE;
  su.sunPosition.value.copy(sunDir);
  [su.turbidity.value, su.rayleigh.value, su.mieCoefficient.value, su.mieDirectionalG.value] = [5.5, 1.7, .006, .82];
  const nightPreview = palette ? nightSkyMaterial(palette, shared.fogColor, directionFromAngles(angles.az, angles.el), light.when, light.lat, light.lon) : null;
  sky.material = nightPreview ?? daySkyMaterial;
  const previewShadowsEnabled = sunViewShadows?.enabled;
  if (palette) {
    if (sunViewShadows?.enabled) sunViewShadows.enabled = false;
    if (sunShadows?.enabled) sunShadows.enabled = false;
    terrain.setPreviewShadows(null);
  }
  const shadows = sunShadows ?? sunViewShadows;
  shadows?.refreshDirection();

  restoreSunViewLight = () => {
    sky.material = original.material;
    nightPreview?.dispose();
    sunDir.copy(original.direction);
    sunColor.copy(original.sun); skyColor.copy(original.sky); fogColor.copy(original.fog);
    sunLight.color.copy(sunColor);
    skyFill.color.copy(skyColor); skyFill.groundColor.copy(original.ground); skyFill.intensity = original.fill;
    shared.fogDensity.value = original.haze;
    su.sunPosition.value.copy(sunDir);
    [su.turbidity.value, su.rayleigh.value, su.mieCoefficient.value, su.mieDirectionalG.value] = original.air;
    sunLight.position.copy(original.sunPosition);
    if (finish) finish.skip.clouds = !!original.clouds;
    night?.setDayPreview(false);
    if (sunViewShadows && sunViewShadows.enabled !== previewShadowsEnabled) sunViewShadows.enabled = !!previewShadowsEnabled;
    if (sunShadows && sunShadows.enabled !== original.shadows) sunShadows.enabled = !!original.shadows;
    sunShadows?.refreshDirection();
  };
}

function drawSunSeeker(view: SunSeeker, now: number): void {
  if (document.hidden) return;
  // When a turn brings in new tiles, finish their builds and redraw after they settle.
  if (sunViewLoading) {
    camera.updateMatrixWorld();
    updateWorld('ending', 0);
    if (!terrain.pending && !trees?.pending) {
      sunViewLoading = false;
      (sunShadows ?? sunViewShadows)?.refreshDirection();
      view.invalidate();
    }
  }
  if (sunViewFarLand !== farLand) {
    sunViewFarLand = farLand;
    view.invalidate();
  }
  const light = view.takeDraw();
  if (!light) return;
  previewSunViewLight(light);
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  updateWorld('ending', 0);
  sunViewLoading = terrain.pending > 0 || (trees?.pending ?? 0) > 0;
  const shadows = sunShadows ?? sunViewShadows;
  const waitingForShadow = shadows?.enabled && !sunLight.shadow.map;
  if (shadows?.enabled) {
    const reach = lookFocus(camera, terrain, SEA_LEVEL, shadowFocus);
    shadows.update(0, shadowFocus, reach, true);
  }
  renderer.localClippingEnabled = LOW && !!fishing?.group.visible;
  const showCar = car.root.visible, showDrone = drone.group.visible;
  car.root.visible = false;
  drone.group.visible = false;
  if (precipitationMesh) precipitationMesh.visible = false;
  try {
    updateWorld('ending-mirror', 0);
    farVisibility?.update(camera, now / 1000);
    drawWorld();
  } finally {
    farVisibility?.settle(); waterReflections?.settle();
    car.root.visible = showCar; drone.group.visible = showDrone;
    if (precipitationMesh) precipitationMesh.visible = true;
  }
  if (precipitationMesh && precipitationMesh.userData.active === false) precipitationMesh.visible = false;
  afterWorld();
  bullPaint?.afterWorld(canvas);
  view.drawOverlay(renderer);
  // The renderer allocates the map on its first draw. The terrain can sample it on the next one.
  if (waitingForShadow && sunLight.shadow.map) view.invalidate();
}

function drawEnding(dt: number): void {
  vehicle.crashDrive?.draw(false);
  highway19?.sprint?.display(false);
  if (ride.update) updateWorld('ride', 0);
  engineSound?.update(dt, null);
  roadScene?.setPaused(true);
  endings.update(dt);
  // A call about the run that waits or plays keeps the radio up under the end card (the Fired call comes here).
  pad?.show(false); radio?.update(false, !partyLine?.wantsAir); partyLine?.update();
  drawHeldWorld();
  bullPaint?.afterWorld(canvas);
}

// The camera can move while the vehicle and the road simulation stay put.
function drawHeldWorld(): void {
  camera.updateMatrixWorld(); sky.position.copy(camera.position);
  updateWorld('ending', 0);
  // LOW water is a backdrop. Enable site clipping only while the wharf/boat is visible.
  renderer.localClippingEnabled = LOW && !!fishing?.group.visible;
  farVisibility?.update(camera,performance.now()/1000);
  updateWorld('ending-mirror', 0);
  try { drawWorld(); } finally { farVisibility?.settle(); waterReflections?.settle(); }
  afterWorld();
}

// Live weather, changing road conditions during a shift, and multi-source input (Open-Meteo + #1495 camera + future road report).
let baseWeatherInput: WeatherRoadInput = liveReading
  ? weatherInputFromLive(liveReading, calendarWinter)
  : weatherInputFromFallback(initialMood, initialRain, calendarWinter, monthNumber);
let cameraRoadInput: CameraRoadInput | null = null;
let highwayRoadReport: HighwayRoadReport | null = null;
let shiftWeatherElapsed = 0;
let shiftEventOrigin = 0;
let shiftWeatherPlan: ShiftWeatherEvent[] = dynamicWeather && mailMode
  ? buildShiftWeatherPlan(weather.date, shift instanceof Shift ? shift.career.day : 1, baseWeatherInput)
  : [];
let activeShiftEvent: ShiftWeatherEvent | null = null;
let activeRoadForecast: RoadForecast = initialLiveForecast ?? resolveRoadCondition(baseWeatherInput, cameraRoadInput, Date.now(), highwayRoadReport);
currentStormWeather = () => {
  if (!dynamicWeather) return weather;
  const fromForecast = stormWeatherFromForecast(activeRoadForecast);
  return liveReading?.storm ? { ...fromForecast, unsafe: true } : fromForecast;
};
// Direct storm visits without the title card (e.g. ?storm=1) hold play until settled, then open the choice.
// Skip holding if a direct ?interior=... room is already open (it runs with started=true; depot-loading checks stormDay on exit).
if (stormDay && started && !interiors.busy && stormDay.shouldOffer() && shift instanceof Shift) {
  started = false;
  hasStarted = false;
  stormDay.pendingDirect = true;
  const prevUpdate = shift.onUpdate;
  shift.onUpdate = dt => {
    prevUpdate?.(dt);
    if (stormDay.pendingDirect && document.documentElement.dataset.mmmReady === 'true') {
      started = true;
      hasStarted = true;
      pause.resetClock();
      shift.elapsed = 0;
      stormDay.maybeOffer();
    }
  };
}
let localRoadState: { condition: RoadCondition; reason: LocalConditionReason } = {
  condition: activeRoadForecast.baseCondition, reason: 'base',
};
let targetWinterCover = activeRoadForecast.winterCover;
let targetRainWet = activeRoadForecast.rainWet;
const targetRoadSnow = new THREE.Vector3(activeRoadForecast.highwayRoadSnow, activeRoadForecast.pavedRoadSnow, activeRoadForecast.gravelRoadSnow);
const roadAnnouncer = new RoadConditionAnnouncer();
roadAnnouncer.reset(activeRoadForecast.baseCondition);
const roadConditionHud = dynamicWeather && !noHud ? new RoadConditionHud() : null;
const lowTintScratch = new THREE.Color();

function applyWeatherForecast(forecast: RoadForecast, immediate = false): void {
  activeRoadForecast = forecast;
  targetWinterCover = forecast.winterCover;
  targetRainWet = forecast.rainWet;
  targetRoadSnow.set(forecast.highwayRoadSnow, forecast.pavedRoadSnow, forecast.gravelRoadSnow);
  if (immediate && shared.winterCover) shared.winterCover.value = targetWinterCover;
  if (immediate && shared.roadSnow) (shared.roadSnow.value as THREE.Vector3).copy(targetRoadSnow);
  if (immediate && shared.rainWet) shared.rainWet.value = targetRainWet;
  if (grass && dynamicWeather) grass.group.visible = (shared.winterCover?.value ?? 0) < 0.55;
  if (!sunViewLight) {
    sunColor.copy(baseSunColor);
    skyColor.copy(baseSkyColor);
    fogColor.copy(baseFogColor);
    const nextMood = moodLook(forecast.mood, forecast.rain);
    if (nextMood) {
      const dusk = nextMood.dusk * (1 - low) * (1 - (nightLook?.level ?? 0));
      lowTintScratch.setRGB(1.0, 0.62 + 0.3 * low, 0.36 + 0.5 * low).multiplyScalar(fogColor.r);
      fogColor.lerp(lowTintScratch, 0.5 * dusk).multiplyScalar(1 - 0.38 * dusk);
      sunColor.multiplyScalar(nextMood.sun);
      skyColor.lerp(fogColor, nextMood.flat);
      su.turbidity.value = nextMood.turbidity;
      su.rayleigh.value = nextMood.rayleigh;
      su.mieCoefficient.value = nextMood.mie;
      su.mieDirectionalG.value = nextMood.glow;
      shared.fogDensity.value = forecast.poorVisibility ? Math.max(nextMood.haze, 0.00026) : nextMood.haze;
      if (nightLook) {
        nightLook.stars = baseNightStars * nextMood.stars;
        nightLook.warm = baseNightWarm * (1 - nextMood.flat);
        nightLook.pink = baseNightPink * (1 - nextMood.flat);
        night?.syncMood(nightLook.warm, nightLook.pink);
      }
    } else {
      su.turbidity.value = 5.5; su.rayleigh.value = 1.7; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.82;
      shared.fogDensity.value = forecast.poorVisibility ? 0.00026 : CLEAR_HAZE;
      if (nightLook) {
        nightLook.stars = baseNightStars;
        nightLook.warm = baseNightWarm;
        nightLook.pink = baseNightPink;
        night?.syncMood(nightLook.warm, nightLook.pink);
      }
    }
    sunLight.color.copy(sunColor);
    skyFill.color.copy(skyColor);
    if (finish) finish.skip.clouds = !!nightLook || forecast.mood !== 'clear';
  }
  const kind: 'rain' | 'snow' | null = forecast.mood === 'rain' || forecast.mood === 'snow' ? forecast.mood : null;
  if (kind && forecast.precipAmount > 0.01) {
    if (!precipitationMesh) {
      precipitationMesh = precipitation(kind, forecast.precipAmount, LOW, shared.time, shared.skyColor, true);
      scene.add(precipitationMesh);
    }
    const wind = windVector(forecast.windKmh, forecast.windDirDeg);
    updatePrecipitation(precipitationMesh, kind, forecast.precipAmount, LOW, wind.x, wind.z);
  } else if (precipitationMesh) {
    updatePrecipitation(precipitationMesh, null, 0, LOW, 0, 0);
  }
}

function refreshDynamicWeather(immediate = false, nowMs = Date.now()): void {
  if (!dynamicWeather) return;
  if (mailMode) {
    const next = evaluateShiftWeather(baseWeatherInput, shiftWeatherPlan, Math.max(0, shiftWeatherElapsed - shiftEventOrigin), cameraRoadInput, nowMs, highwayRoadReport);
    activeShiftEvent = next.activeEvent;
    applyWeatherForecast(next.forecast, immediate);
  } else {
    activeShiftEvent = null;
    applyWeatherForecast(resolveRoadCondition(baseWeatherInput, cameraRoadInput, nowMs, highwayRoadReport), immediate);
  }
}

if (dynamicWeather) {
  if (finish) finish.skip.clouds = !!nightLook || activeRoadForecast.mood !== 'clear';
  applyWeatherForecast(activeRoadForecast, true);
  setTerrainRoadGrip(terrain, (onRoad, onBridge, slopeF, slopeR, fx, fz, rx, rz, touch, roadKind) => {
    const result = localRoadCondition(activeRoadForecast, { onRoad, onBridge, slopeF, slopeR, fx, fz, rx, rz, sunDir, roadKind });
    localRoadState = result;
    return roadSurfaceGrip(result.condition, onRoad, touch);
  });
  resetShiftWeather = () => {
    shiftWeatherElapsed = 0;
    shiftEventOrigin = 0;
    activeShiftEvent = null;
    shiftWeatherPlan = mailMode
      ? buildShiftWeatherPlan(weather.date, shift instanceof Shift ? shift.career.day : 1, baseWeatherInput)
      : [];
    refreshDynamicWeather(true);
    roadAnnouncer.reset(activeRoadForecast.baseCondition);
  };
  let liveAreaName = AREA.name;
  let liveAreaBounds: readonly [number, number, number, number] | null =
    Array.isArray(manifest.mid) && manifest.mid.length === 4
      ? manifest.mid as readonly [number, number, number, number]
      : null;
  const applyLiveReading = (reading: LiveWeatherReading | null, immediate = false) => {
    if (reading) {
      liveReading = reading;
      baseWeatherInput = weatherInputFromLive(reading, winterCover(weather));
      // Anchor future simulated spells after this fresh live observation so live data takes effect immediately.
      shiftEventOrigin = shiftWeatherElapsed;
      shiftWeatherPlan = mailMode
        ? buildShiftWeatherPlan(weather.date, shift instanceof Shift ? shift.career.day : 1, baseWeatherInput)
        : [];
      refreshDynamicWeather(immediate);
    } else if (liveReading && Date.now() - liveReading.fetchedAt > LIVE_WEATHER_TTL_MS) {
      // Failed refresh beyond TTL: clear stale weather back to the offline/default forecast.
      liveReading = null;
      baseWeatherInput = weatherInputFromFallback(weather.mood, weather.rain, calendarWinter, monthNumber);
      shiftEventOrigin = shiftWeatherElapsed;
      shiftWeatherPlan = mailMode
        ? buildShiftWeatherPlan(weather.date, shift instanceof Shift ? shift.career.day : 1, baseWeatherInput)
        : [];
      refreshDynamicWeather(immediate);
    }
    weatherPanel?.setLiveStatus(formatLiveWeatherSummary(liveReading, weatherClock(weather), false, liveAreaName));
    highwayCams?.setAreaSnowOnGround(activeWeatherAreaId, hasSnowOnGround(liveReading));
    if (stormDay && started && !endings.busy && !interiors.busy && shift instanceof Shift && !shift.ended && shift.done === 0 && shift.complaints.all.length === 0 && waitingToDrive) {
      stormDay.maybeOffer(() => {});
    }
  };
  let liveRefreshInFlight = false;
  let liveRefreshSeq = 0;
  let liveRefreshController: AbortController | null = null;
  const cancelLiveRefresh = () => {
    liveRefreshSeq++;
    liveRefreshInFlight = false;
    liveRefreshController?.abort();
    liveRefreshController = null;
  };
  const triggerLiveRefresh = (forceRefresh: boolean) => {
    if (liveRefreshInFlight) return;
    liveRefreshInFlight = true;
    const seq = ++liveRefreshSeq;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    liveRefreshController = controller;
    void fetchLiveWeather({ areaId: activeWeatherAreaId, bounds: liveAreaBounds, forceRefresh, signal: controller?.signal })
      .then(reading => { if (seq === liveRefreshSeq) applyLiveReading(reading); })
      .finally(() => {
        if (seq === liveRefreshSeq) {
          liveRefreshInFlight = false;
          liveRefreshController = null;
        }
      });
  };
  const refreshIfStale = () => {
    if (document.hidden || page.stopped) return;
    if (liveReading && Date.now() - liveReading.fetchedAt > LIVE_WEATHER_TTL_MS) {
      applyLiveReading(null);
      triggerLiveRefresh(true);
    } else if (!liveReading) {
      triggerLiveRefresh(true);
    }
  };
  // Never block boot: fetch current area conditions in the background and cache for 15 minutes.
  if (!liveReading) triggerLiveRefresh(false);
  let weatherRefreshTimer: ReturnType<typeof setInterval> | null = null;
  const startWeatherRefresh = () => {
    if (weatherRefreshTimer !== null) return;
    weatherRefreshTimer = setInterval(() => {
      if (!document.hidden && !page.stopped) triggerLiveRefresh(true);
    }, LIVE_WEATHER_TTL_MS);
  };
  const stopWeatherRefresh = () => {
    if (weatherRefreshTimer !== null) { clearInterval(weatherRefreshTimer); weatherRefreshTimer = null; }
  };
  startWeatherRefresh();
  addEventListener('pagehide', stopWeatherRefresh);
  addEventListener('pageshow', event => {
    startWeatherRefresh();
    if (event.persisted) refreshIfStale();
  });
  document.addEventListener('visibilitychange', refreshIfStale);

  /** Area-crossing hook (#1505 / just-drive#276): navigation crossings automatically boot on the destination AREA.id,
   * while an in-page area switch calls `setArea` to switch cache key, fetch point, weather menu label and summary. */
  const setLiveWeatherArea = (
    nextArea: { readonly id: string; readonly name: string },
    bounds?: readonly [number, number, number, number] | null,
  ) => {
    const sameArea = nextArea.id === activeWeatherAreaId;
    activeWeatherAreaId = nextArea.id;
    liveAreaName = nextArea.name;
    liveAreaBounds = bounds ?? null;
    weatherPanel?.setAreaName(liveAreaName);
    if (sameArea) {
      weatherPanel?.setLiveStatus(formatLiveWeatherSummary(liveReading, weatherClock(weather), !liveReading && liveRefreshInFlight, liveAreaName));
      return;
    }
    cancelLiveRefresh();
    pendingHighwayCameraInput = undefined;
    cameraRoadInput = null;
    highwayRoadReport = null;
    const cached = readCachedLiveWeather(Date.now(), undefined, LIVE_WEATHER_TTL_MS, activeWeatherAreaId);
    if (cached) {
      applyLiveReading(cached, true);
    } else {
      liveReading = null;
      baseWeatherInput = weatherInputFromFallback(weather.mood, weather.rain, calendarWinter, monthNumber);
      shiftEventOrigin = shiftWeatherElapsed;
      shiftWeatherPlan = mailMode
        ? buildShiftWeatherPlan(weather.date, shift instanceof Shift ? shift.career.day : 1, baseWeatherInput)
        : [];
      refreshDynamicWeather(true);
      highwayCams?.setAreaSnowOnGround(activeWeatherAreaId, false);
      weatherPanel?.setLiveStatus(formatLiveWeatherSummary(null, weatherClock(weather), true, liveAreaName));
      triggerLiveRefresh(false);
    }
  };

  const liveWeatherController = {
    get live() { return weather.live; },
    get areaId() { return activeWeatherAreaId; },
    get areaName() { return liveAreaName; },
    get reading() { return liveReading; },
    get forecast() { return activeRoadForecast; },
    get localCondition() { return localRoadState; },
    get banner() { return roadAnnouncer.text; },
    get shiftPlan() { return shiftWeatherPlan; },
    get shiftElapsed() { return shiftWeatherElapsed; },
    setArea: setLiveWeatherArea,
    setCameraInput(input: CameraRoadInput | null) {
      if (input?.source) {
        const cam = cameraById(input.source);
        if (cam && cam.area !== activeWeatherAreaId) return;
      }
      cameraRoadInput = input;
      refreshDynamicWeather(true);
      roadAnnouncer.update(0, activeRoadForecast.baseCondition, localRoadState.condition, localRoadState.reason, activeBannerLabel(activeRoadForecast, activeShiftEvent), false);
      roadConditionHud?.show(roadAnnouncer.text, roadAnnouncer.condition, mode === 'drive' && started && !shift.ended && !interiors.busy);
    },
    setHighwayReport(report: HighwayRoadReport | null) {
      highwayRoadReport = report;
      refreshDynamicWeather(true);
      roadAnnouncer.update(0, activeRoadForecast.baseCondition, localRoadState.condition, localRoadState.reason, activeBannerLabel(activeRoadForecast, activeShiftEvent), false);
      roadConditionHud?.show(roadAnnouncer.text, roadAnnouncer.condition, mode === 'drive' && started && !shift.ended && !interiors.busy);
    },
    applyReading(reading: LiveWeatherReading | null) {
      cancelLiveRefresh();
      applyLiveReading(reading, true);
    },
    setShiftElapsed(seconds: number) {
      shiftEventOrigin = 0;
      shiftWeatherElapsed = Math.max(0, seconds);
      refreshDynamicWeather(true);
      roadAnnouncer.update(0, activeRoadForecast.baseCondition, localRoadState.condition, localRoadState.reason, activeBannerLabel(activeRoadForecast, activeShiftEvent), false);
      roadConditionHud?.show(roadAnnouncer.text, roadAnnouncer.condition, mode === 'drive' && started && !shift.ended && !interiors.busy);
    },
  };
  getParentPreviewWeatherParams = () => {
    if (cameraRoadInput && activeRoadForecast.source === 'weather+camera' && !isCameraInputFresh(cameraRoadInput)) {
      refreshDynamicWeather(true);
    }
    return new URLSearchParams({
      playerDate: weather.date,
      playerTime: weatherClock(weather),
      weather: activeRoadForecast.mood,
      rain: activeRoadForecast.rain,
      season: activeRoadForecast.winterCover >= 0.5 ? 'winter' : 'off',
    });
  };
  applyHighwayCameraInput = input => liveWeatherController.setCameraInput(input);
  if (pendingHighwayCameraInput !== undefined) liveWeatherController.setCameraInput(pendingHighwayCameraInput);
  if (import.meta.env.DEV) expose({ liveWeather: liveWeatherController }, false);
}

// Reuse this record: the HUD path allocates no per-frame state object.
const hudState: HudState = {
  debugFps: params.get('fps') === '1',
  mode, mailMode, touchDevice, fps, speed: 0, activeTouchSpeedLimit: 0, roadName: '', surfaceName: '', airborne: false, help: '', jumpLine: '',
  e: 0, n: 0, height: 0, exag: EXAG, sunAz: 0, sunEl: 0, drawn: 0, pending: 0, flySpeed, views: SHOTS.length,
  done: 0, stops: 0, delivered: 0, lawn: 0, ditch: 0, trailerReason: '', atEdge: false, route: !!AREA.route,
  showRuts: params.has('lawn'), ruts: 0, lawns: 0, drone: '',
};
if (!mailMode && !noHud) {
  if (crashMode && !touchDevice) hudState.driveHelp = '\nWASD/arrows · Space handbrake · R repair and reset\nV view · T radio · F drone · Esc pause';
  if (highway19?.sprint && !touchDevice) hudState.driveHelp =
    '\nWASD/arrows · Space handbrake · R retry\nV view · T radio · F drone · Esc pause';
  let saved: string | null = null;
  try { saved = localStorage.getItem('mmm.fps'); } catch { /* This visit only. */ }
  if (!params.has('fps')) hudState.debugFps = saved === null ? !!highway19 : saved === '1';
  toggle('fps', 'Show FPS', !!hudState.debugFps, on => { hudState.debugFps = on; });
}
// A quiet frame still waits for every wanted terrain tile and sidewalk.
function outdoorReady() {
  page.ready(quiet > 20 && terrain.failed === 0 && terrain.pending === 0 && (sidewalks?.pending ?? 0) === 0);
}

function frame(now: number) {
  pauseButton.hidden = !started || bare;
  document.body.classList.toggle('gameStarted', started);
  if (page.stopped) return;
  try {
  if (pictureButton) {
    const hidden = !canSavePicture();
    if (pictureButton.hidden !== hidden) pictureButton.hidden = hidden;
  }
  if (!import.meta.env.DEV || !ferry?.ride) gamepad.poll(now);
  const pauseFrame = pause.frame(now, !!multiplayer?.choice.on);
  if (pauseFrame.paused) {
    vehicle.crashDrive?.draw(false, started && !shift.ended && !replay.active && !sunSeeker && !interiors.busy && !bullPaint?.busy ? camera.position : null, true);
    highway19?.sprint?.display(false);
    syncRoadScenePause(true);
    engineSound?.update(1 / 60, null);   // the pause screen is quiet (paused frames carry no clock: count one display frame)
    stopAllDriveIns('Paused');
    if (sunSeeker) {
      drawSunSeeker(sunSeeker, now);
      requestAnimationFrame(frame); return;
    }
    if (replay.active) {
      // The world holds still; the recorded ride and the replay camera move. Drawn like an ending: frozen world, moving camera.
      replay.frame(now);
      sky.position.copy(camera.position);
      sunShadows?.update(0, shadowFocus.copy(car.root.position), 0, true);
      updateWorld('ending', 0);
      renderer.localClippingEnabled = LOW && !!fishing?.group.visible;
      updateWorld('ending-mirror', 0);
      // The replay camera moves: re-check far visibility as the drive and ending frames do.
      farVisibility?.update(camera,now/1000);
      try { drawWorld(); } finally { farVisibility?.settle(); waterReflections?.settle(); }
      afterWorld();
      bullPaint?.afterWorld(canvas);
      replay.afterRender();
      requestAnimationFrame(frame); return;
    }
    // The simulation holds still, but turning the room Off in Settings removes every other driver at once: the map
    // drops their dots now, once, not after the pause. A paused frame never has a room, so this does not repeat.
    if (miniMap && mapCars.length) {
      refreshMap(); miniMap.redrawNext();
      miniMap.update(0, vehicle.x, vehicle.z, vehicle.heading, mapStops, mapMarks, mapCars);
    }
    if (interiors.busy) interiors.render(renderer, interiorDraw);
    else drawWorld();
    requestAnimationFrame(frame); return;
  }
  // Simulation time excludes paused wall time, including shader/animal animation.
  now = pause.time;
  const frameLive = started && !shift.ended && !endings.busy;
  // The shift clock ignores hidden tabs, interiors and fly mode; endings return before it runs.
  const clockRuns = started && !shift.ended;
  const worldRuns = frameLive && !document.hidden;
  const driving = mode === 'drive';
  const roadPaused = !frameLive || document.hidden || interiors.busy;
  // Playing ignores visibility and interiors, unlike the road scene and the frame's dt.
  const playing = driving && clockRuns;
  // Picture measurement omits the ending gate; ending frames return before measurement.
  const picturePaused = !clockRuns || document.hidden || interiors.busy;
  // Damage also requires the mail game, outdoors, with no demo or daily-start parking.
  const damageActive = mailMode && playing && !interiors.busy && !demo && !waitingToDrive;
  // Until the first pedal after a start or a jump, phones read only the land in view and near the camera.
  terrain.holdBackground = waitingToDrive && ride.kind !== 'drone';
  // Places remain available after a shift; journey progress alone also excludes the places panel.
  const placesEnabled = (driving || ride.kind === 'drone') && started && !bullPaint?.busy;
  const journeyRuns = placesEnabled && !placesUI?.busy && !bigMap?.busy;
  // Mail controls omit started; the title owns input, and the places panel hides the pad separately.
  // A room keeps its frame while Settings or the pause screen is up: no mail is thrown, but the pad (and the
  // race readout inside it) stays painted; driveInput already holds the brake.
  const mailControls = driving && !shift.ended && !pause.blocked && !bullPaint?.busy;
  const padVisible = driving && !shift.ended && !placesUI?.busy && !bigMap?.busy && !bullPaint?.busy;
  const clockDt = pauseFrame.dt;
  const realDt = Math.min(clockDt, 0.1);
  const dt = worldRuns ? realDt : 0;
  // Let the ferry carry the eye. Keep drawing the same Strait and hold the drive in place.
  if (import.meta.env.DEV && ferry?.ride) {
    engineSound?.update(realDt, null);
    terrain.holdBackground = false;
    ferry.update(dt);
    shared.time.value = now / 1000;
    drawHeldWorld();
    quiet = terrain.pending === 0 && !trees?.pending ? quiet + 1 : 0;
    outdoorReady();
    requestAnimationFrame(frame); return;
  }
  if (!started) camReady = false;   // behind the title card the camera snaps to the car as the ground arrives
  if (shift.ended) vehicle.vx = vehicle.vz = vehicle.speed = 0;
  if (clockDt > 0) fps += (1 / Math.max(clockDt, 1e-3) - fps) * 0.05;   // the zero-length first frame after a pause is not a frame rate
  const qualityReady = quiet > 20 && terrain.pending === 0 && (grass?.pending ?? 0) === 0 && (trees?.pending ?? 0) === 0;
  if (!interiors.busy || endings.busy) quality.frame(clockDt, qualityReady);
  if (endings.busy) {
    if (bullPaint?.busy) bullPaint.closeForShiftEnd();
    stopAllDriveIns('');
    exitAllDriveInViews();
    drawEnding(realDt); requestAnimationFrame(frame); return;
  }
  syncRoadScenePause(roadPaused);
  smashing?.sync(!!multiplayer?.choice.on);
  if (mode === 'fly') { yardJob?.judge.cancel(); fishing?.judge.cancel(); }
  const loaded = terrain.pending === 0;
  // Picture measurement and the shadow guard skip the same frames: paused, or tiles still pending.
  const pictureBusy = picturePaused || !loaded;
  // The one measurement of the picture at a first visit (picture.ts): only frames of real play count.
  if (picture?.measuring) picture.frame(clockDt, pictureBusy);
  if (lawnDemo?.prepare(terrain, vehicle)) { camReady = false; drove = 0; }
  roadsidePlaying = damageActive;
  vehicle.damageActive = !horse && damageActive;
  if (ride.update) updateWorld('ride', realDt);
  car.setWindowDown?.(shift.damage.windowStuck);
  radio?.setWind(shift.damage.windowStuck, mode === 'drive' ? vehicle.speed : 0);
  radio?.setPlace(vehicle.x + manifest.village[0], manifest.village[1] - vehicle.z);   // reception by place (radio-reception.ts)
  // The engine runs while the carrier drives: not behind the title card, in the fly view, indoors or in a hidden tab.
  if (engineSound) {
    const m = engineMoment;   // one reused record: the frame allocates nothing for the sound
    m.kind = ride.kind; m.speed = vehicle.speed; m.throttle = engineThrottle; m.surface = vehicle.surfaceName; m.airborne = vehicle.airborne;
    // A fleet keeps the trailer on the truck while another member drives: only the truck pulls it.
    m.grade = vehicle.pitch; m.towing = !!towing?.attached && ride.kind === 'truck'; m.radio = !!radio?.audible;
    m.slide = vehicle.drift.slide(vehicle.spec.drift);
    m.splash = splashLevel(vehicle);
    if (vehicle.flipped) { m.throttle = 0; m.speed = 0; }
    engineSound.update(realDt, playing && mode === 'drive' && !interiors.busy && !document.hidden && !driveIn?.playing ? m : null);
  }
  // Bull painting never holds the shift clock (shouldHoldShiftClock() === false).
  shift.clockHold = started && !!(churchParcel?.active || churchParcel?.modalBusy);
  if (interiors.busy) {
    vehicle.crashDrive?.draw(false);
    highway19?.sprint?.display(false);
    radio?.update(false, true);
    pad?.show(!shift.ended && gamepad.device !== 'gamepad');
    // Closing time only while the shift runs: a room opened from the report (the Boss's office) is not closed by it.
    if (!shift.ended && shift.updateIndoors(clockRuns ? clockDt : 0)) { quality.frame(0, false); interiors.closeForDay(); shift.end(); }
    else {
      interiors.update(dt, driveInput(), vehicle, false);
      interiors.render(renderer, interiorDraw);
      quality.frame(clockDt, qualityReady);
    }
    // Finish outdoor tile builds on the paused budget while the interior freezes the world.
    terrain.update(camera, true);
    sidewalks?.update();
    quiet = loaded && terrain.pending === 0 ? quiet + 1 : 0; page.ready(quiet > 20 && terrain.failed === 0 && terrain.pending === 0 && (sidewalks?.pending ?? 0) === 0);
    mailRequested = photoRequested = pictureRequested = false;
    if (!interiors.busy) { keys.clear(); touch.steer = touch.throttle = 0; camReady = false; }
    requestAnimationFrame(frame); return;
  }
  let curtainRevealNow = false;
  if (crossingCurtain?.active) {
    // While the crossing curtain covers the screen, put 100% of frame budget into building the arrival terrain.
    terrain.holdBackground = true;
    if (terrain.surfaceAt(vehicle.x, vehicle.z) !== null) vehicle.retryPlace();
    camReady = false;
    chase(0);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    updateNeighbourTerrain();
    terrain.warmArrival(vehicle.x, vehicle.z, vehicle.heading);
    terrain.update(camera, true);
    if (terrain.surfaceAt(vehicle.x, vehicle.z) !== null) vehicle.retryPlace();
    if (!crossingCurtain.readyToReveal(terrain, vehicle.x, vehicle.z, vehicle.heading, vehicle.awaitingGround)) {
      quiet = 0;
      requestAnimationFrame(frame);
      return;
    }
    // Ground under the car and road ahead are drawn: fall through to render one full live frame, then reveal.
    curtainRevealNow = true;
    vehicle.retryPlace();
    if (!vehicle.roadName) vehicle.roadName = roads.nameAt?.(vehicle.x, vehicle.z, vehicle.y) ?? activeCrossingArrival?.road ?? null;
    camReady = false;
  }
  interiors.update(realDt, driveInput(), vehicle, playing && !vehicle.flipped && (mailMode || !churchParcel?.promptVisible));
  if (airportDrag) airportDrag.sync(vehicle, rideId(), jumpPlacement, driving, driving && !scenePaused() && !fleet?.busy);
  pad?.show(padVisible && gamepad.device !== 'gamepad');   // a controller in use hides the phone pad; a touch brings it back
  if (mode === 'drive' && ride.kind !== 'drone') {
    const input = pause.blocked ? driveInput() : tour ? tour.driveInput(dt, vehicle, trafficSignals, loaded) : devHooks.inputEnabled ? devHooks.demoInput(drove, vehicle, roads, props, lawnDemo, mailMode, driveInput) : cab ? cab.input(dt, driveInput()) : driveInput();
    const refusal = tour || (Math.abs(vehicle.speed) < 0.15 && input.throttle < 0) ? 0 : (animals?.influence(vehicle).brake ?? 0);
    cabHeld = refusal > 0;
    if (refusal > 0) {
      input.throttle = Math.abs(vehicle.speed) > 0.15 ? -Math.sign(vehicle.speed) * refusal : 0;
      input.handbrake = true; input.held = true;   // a stop for an animal, not a drift
    }
    if ((vehicleSpec.drift?.rearDrive || ev) && garageEntry.id === 'car') {
      const tail = car.brakeLights[0]?.material as THREE.MeshStandardMaterial;
      if (tail) tail.emissiveIntensity = input.handbrake || input.throttle * vehicle.speed < 0 || regenBrake(vehicleSpec.electric, vehicle.speed, input.throttle) > 1.3 ? 2.5 : ev && night ? 1.1 : .35;   // the electric car's line stays lit after dark
    }
    if ((tour && loaded) || (input.throttle !== 0 && (!demo || loaded))) waitingToDrive = false;
    if (import.meta.env.DEV) frameClock = performance.now();
    // Hold the car frozen at the crossing arrival pose while the crossing curtain waits for ground and road ahead.
    if (crossingCurtain?.active) {
      if (terrain.surfaceAt(vehicle.x, vehicle.z) !== null) vehicle.retryPlace();
      camReady = false;
    } else if (fleet) { const active = !fleet.busy; driveVehicle(dt, input); if (active && loaded && !animals?.waitingForTerrain) drove += dt; }
    else if (input.guide && dt > 0) {
      if (!areaCrossings?.busy && !cab?.crossingDone && !relief.busy && !bullPaint?.busy && !driveIn?.screenView)
        driveVehicle(Math.min(clockDt, 1), input);
      if (cab?.crossingDone && !areaCrossings?.busy) areaCrossings?.beginCrossing(cab.crossingDone, vehicle.speed, true);
      drove += dt;
    }
    else if (terrain.surfaceAt(vehicle.x, vehicle.z)?.level === undefined) { if (vehicle.waitingForDeck) driveVehicle(dt, { ...input, throttle: 0, handbrake: true }); else vehicle.retryPlace(); }
    else {
      if (!vehicle.flipped && !vehicle.waitingForDeck && (refusal > 0 || demo && drove >= demo) && Math.abs(vehicle.speed) < 0.15) { vehicle.retryPlace(); vehicle.speed = 0; }
      else if (waitingToDrive) {
        const { x, z, heading, y } = vehicle;
        driveVehicle(dt, { ...input, throttle: 0, handbrake: true });
        if (vehicle.parkedPlace(x, z, heading, y)) vehicle.speed = 0;
      } else driveVehicle(dt, relief.busy || bullPaint?.busy || driveIn?.screenView ? { throttle: 0, steer: 0, handbrake: true } : cattleRustling?.holdingRamp && input.throttle === 0 ? { ...input, handbrake: true, held: true } : input);
      if ((loaded || lawnDemo?.driving) && !animals?.waitingForTerrain) drove += dt;
    }
    if (import.meta.env.DEV) frameLap('drive');
    animals?.update(dt, vehicle, camera);
    if (import.meta.env.DEV) frameLap('animals');
    savedFlyCamera = null;
    if (tour) { tour.syncRadio(radio, tourRadioExplicit); tour.updateCamera(camera, dt, vehicle, car.driverEye, terrain); }
    else if (bullPaint?.busy) bullPaint.aimCamera(camera);
    else if (driveIn?.screenView) driveIn.aimCamera(camera, vehicle);
    else if (cab?.aim(camera, dt)) camReady = false;
    else if (cab?.driver.trip?.crazy) chase(dt, cab.driver.cameraHeading(vehicle));
    else chase(dt);
    if (import.meta.env.DEV) frameLap('chase');
  } else {
    if (mode === 'drive' && ride.kind === 'drone') launchDrone();
    if (fleet?.waitingForDeck) {
      if (!savedFlyCamera) savedFlyCamera = { pos: camera.position.clone(), yaw, pitch };
      fleet.camera(camera, dt, view);
      if (import.meta.env.DEV) frameClock = performance.now();
      animals?.update(dt, vehicle, camera);
      if (import.meta.env.DEV) frameLap('animals');
    } else {
      if (savedFlyCamera) {
        camera.position.copy(savedFlyCamera.pos); yaw = savedFlyCamera.yaw; pitch = savedFlyCamera.pitch;
        savedFlyCamera = null;
      }
      fly(dt);
      if (import.meta.env.DEV) frameClock = performance.now();
      animals?.update(dt, vehicle, camera);
      if (import.meta.env.DEV) frameLap('animals');
      camera.rotation.set(pitch, yaw, 0);
    }
  }
  if (endings.busy) { if (bullPaint?.busy) bullPaint.closeForShiftEnd(); drawEnding(0); requestAnimationFrame(frame); return; }
  airportDrag?.draw(vehicle, gamepad.device);
  if (driveInSite) {
    maybeLoadDriveIn();
    const allowDriveInUi = driveInOpen({
      driving, flipped: vehicle.flipped, room: !!multiplayer?.choice.on,
      screenTaken: scenePaused() || !!placesUI?.busy || !!bigMap?.busy || !!fleet?.busy || interiors.busy || !!bullPaint?.busy || endings.busy || !!sunSeeker || replay.active || noHud,
    });
    let active: DriveIn | null = null;
    let bestDist = Infinity;
    for (const cinema of driveIns.values()) {
      cinema.update(camera.position, vehicle, allowDriveInUi, sun.el, !!nightLook, gamepad.device);
      if (cinema.screenView) { active = cinema; bestDist = -2; }
      else if (cinema.playing && bestDist > -1) { active = cinema; bestDist = -1; }
      else if (cinema.inLotNow && bestDist > 0) { active = cinema; bestDist = 0; }
      else if (bestDist > 0) {
        const d = driveInDistance(cinema.spec, manifest.village, vehicle.x, vehicle.z);
        if (d < bestDist) { bestDist = d; active = cinema; }
      }
    }
    if (active !== driveIn) {
      driveIn = active;
    }
  }
  mountainHint?.update(dt, vehicle, ride.kind, driving && !scenePaused() && !placesUI?.busy && !bigMap?.busy && !fleet?.busy, gamepad.device);
  // A parcel run with Invincible on, or cut through the woods by smashing, is still a run. It sets no best time.
  if (vehicle.crashDrive && driving && !scenePaused()) churchParcel?.watchSmash(dt, vehicle.crashDrive.invincible, vehicle.surfaceName === 'brush' && Math.abs(vehicle.speed) > 3);
  churchParcel?.update(dt, vehicle, ride.kind, driving && !scenePaused() && !placesUI?.busy && !bigMap?.busy && !fleet?.busy && !interiors.busy, gamepad.device, mailMode && !!interiors.promptVisible);
  if (bullPaint?.busy && multiplayer?.choice.on) bullPaint.leave();
  bullPaint?.update(dt, vehicle, driving && !vehicle.flipped && !scenePaused() && !placesUI?.busy && !bigMap?.busy && !fleet?.busy && !interiors.busy && !multiplayer?.choice.on && !endings.busy && !sunSeeker && !replay.active && !cattleRustling?.bullAway, shift.ended, loaded, gamepad.device);
  areaCrossings?.update(
    dt,
    vehicle,
    driving && !scenePaused() && !shift.ended && !placesUI?.busy && !bigMap?.busy && !fleet?.busy && !demo && ride.kind !== 'drone',
    mailMode ? 'mail' : fleet ? 'fleet' : hasActiveRoomEvent(multiplayer?.current?.net) ? 'room-event' : 'auto',
    !crossingCurtain?.active && terrain.surfaceAt(vehicle.x, vehicle.z)?.level !== undefined && !vehicle.awaitingGround && !fleet?.busy && !fleet?.waitingForDeck,
    !fleet && !towing?.attached && !cab?.driver.trip?.crazy,
  );
  const impactSpeed = Math.hypot(vehicle.vx, vehicle.vz);
  if (import.meta.env.DEV) frameClock = performance.now();
  const impact = shift.ended || ride.kind === 'drone' ? 1 : mail.update(dt, vehicle,
    mailControls && (mailRequested || keys.has('KeyM') || keys.has('KeyE') ||
      keys.has('Space') && document.activeElement === mailButton ||
      mailPointers.size > 0 || !!(demo && drove < demo && loaded && devHooks.throwMail)) && !vehicle.flipped, camera);
  if (import.meta.env.DEV) frameLap('mail');
  mailRequested = false;
  if (impact < 1 && vehicle.damageActive) shift.damage.hit('impact', impactSpeed);
  if (impact < 1) { vehicle.drift.hit(vehicle.x, vehicle.z); stuntScore?.noteImpact(impactSpeed); }   // a mailbox knock ends a drift and disqualifies a clean landing / near miss
  vehicle.vx *= impact; vehicle.vz *= impact; vehicle.speed *= impact;
  // The replay recorder reads the ride and its drawn rig once the frame's motion (and any mailbox knock) is final.
  // The clock's own step (not the 0.1 s physics cap): a long frame on a busy phone still follows the one before it.
  if (dt > 0 && driving) replay.record(vehicle, car, horse ? 'horse' : ride.kind, now / 1000, clockDt, quietGround);
  // The fire on an Invincible ride belongs to the world. It stays when only the HUD goes, as in a drone flight.
  vehicle.crashDrive?.draw(playing && !replay.active && !placesUI?.busy && !bigMap?.busy && !bullPaint?.busy && !driveIn?.screenView,
    clockRuns && !replay.active && !bullPaint?.busy ? camera.position : null, !driving);
  // Read the same completed physics step as the instruments and the drift meter.
  highway19?.sprint?.display(playing && !replay.active && garageEntry.id === 'car' && !placesUI?.busy &&
    !bigMap?.busy && !interiors.busy && !endings.busy && !bullPaint?.busy && !driveIn?.screenView);
  gamepad.feel(vehicle, dt, playing && mode === 'drive' && !interiors.busy, now);
  driftFeedback.update(dt, vehicle, camera, playing && mode === 'drive' && !interiors.busy);
  mailCannonFeedback?.update(dt, playing && mode === 'drive' && !interiors.busy && !shift.ended);
  // The cab's own driving scores nothing.
  stuntScore?.update(dt, playing && mode === 'drive' && !interiors.busy && !tour && !cab?.driver.engaged && ride.kind !== 'drone');
  cab?.update(dt, playing && !interiors.busy && !placesUI?.busy && !bigMap?.busy && !bullPaint?.busy && !driveIn?.screenView && !replay.active && !noHud);
  rolloverFeedback?.update(
    vehicle,
    playing && mode === 'drive' && !interiors.busy && !bullPaint?.busy && !placesUI?.busy && !bigMap?.busy && !pause.blocked && !tour && ride.kind !== 'drone',
    started && !shift.ended && !demo && !tour && mode === 'drive' && !interiors.busy && !scenePaused(),
    gamepad.device === 'gamepad' ? 'gamepad' : touchDevice ? 'touch' : 'keyboard',
  );
  cattleRustling?.update(dt, playing && mode === 'drive' && !interiors.busy && !bullPaint?.busy && !tour && !placesUI?.busy && !bigMap?.busy && !endings.busy && !sunSeeker && !replay.active && ride.kind !== 'drone');
  puddles?.update(dt, camera, playing && mode === 'drive' && !interiors.busy ? vehicle : null);
  bigMap?.aerial?.frame(camera, realDt);
  updateWorld('before-camera', dt, realDt, now);
  camera.updateMatrixWorld();
  sky.position.copy(camera.position);
  shared.time.value = now / 1000;
  beaconT += dt;
  if (christmasCar) christmasCar.update(dt, vehicle.speed, renderer.domElement.height, renderer.getPixelRatio());
  else if (beaconMat) beaconMat.emissiveIntensity = !mailMode ? 0 : Math.abs(vehicle.speed) < 8 ? (Math.sin(beaconT * 9) > 0.3 ? 2.2 : 0.15) : 0.15;   // flashes while it creeps between boxes
  updateWorld('landscape', dt, realDt, now);
  updateWorld('landmarks', dt, realDt, now);
  {
    placesUI?.update(vehicle, placesEnabled);
    journey?.update(realDt, journeyRuns);
    if (devHooks.breakEnabled) devHooks.beforeRelief(drove, relief);
    bigMap?.update(vehicle, placesEnabled);
    footpaths?.update(realDt, camera.position);
    relief.update(dt, playing ? clockDt * CLOCK_FACTOR : 0, vehicle, playing && (!demo || reliefTest > 0));
    if (miniMap) {
      miniMap.setFlight(drone.active);
      miniMap.show(playing || drone.active && clockRuns);
      mapTimer -= realDt;
      if (mapTimer <= 0) { mapTimer = 0.25; refreshMap(); }
      miniMap.boss = boss?.mapSpot ?? null;
      const focus = drone.active ? drone.state : vehicle;
      miniMap.update(realDt, focus.x, focus.z, drone.active ? -drone.state.yaw : vehicle.heading, mapStops, mapMarks, mapCars, drone.active && !droneVehicle ? vehicle : null);
    }
    // Paused frames return early, but a multiplayer room keeps running them: ground property lines still stop while Settings is open.
    propertyLayer?.update?.(vehicle.x, vehicle.z, (playing || ride.kind === 'drone' && clockRuns) && !pause.blocked && !interiors.busy);
    radio?.update(playing || ride.kind === 'drone' && drone.active && clockRuns, false);
    partyLine?.update();
  }
  updateWorld('after-activities', dt, realDt, now);
  if (loaded) shiftReady = true;
  if (shiftReady) shift.update(clockRuns ? clockDt : 0, vehicle);
  if ((shift.ended || endings.busy) && bullPaint?.busy) bullPaint.closeForShiftEnd();
  if (dynamicWeather) {
    if (mailMode && playing && !interiors.busy && !shift.ended && dt > 0) {
      const prevEvent = activeShiftEvent;
      shiftWeatherElapsed += dt;
      const next = evaluateShiftWeather(baseWeatherInput, shiftWeatherPlan, Math.max(0, shiftWeatherElapsed - shiftEventOrigin), cameraRoadInput, Date.now(), highwayRoadReport);
      if (next.activeEvent !== prevEvent || !forecastsEqual(activeRoadForecast, next.forecast)) {
        activeShiftEvent = next.activeEvent;
        applyWeatherForecast(next.forecast, false);
      }
    } else if (
      (cameraRoadInput && activeRoadForecast.source === 'weather+camera' && !isCameraInputFresh(cameraRoadInput))
      || (highwayRoadReport && activeRoadForecast.source === 'weather+report' && !isHighwayReportFresh(highwayRoadReport))
    ) {
      refreshDynamicWeather(false);
    }
    if (dt > 0) {
      const blend = Math.min(1, dt * 0.25);
      if (shared.winterCover) shared.winterCover.value += (targetWinterCover - shared.winterCover.value) * blend;
      if (shared.roadSnow) (shared.roadSnow.value as THREE.Vector3).lerp(targetRoadSnow, blend);
      if (shared.rainWet) shared.rainWet.value += (targetRainWet - shared.rainWet.value) * blend;
      if (grass) grass.group.visible = (shared.winterCover?.value ?? 0) < 0.55;
    }
    const movingForHazard = driving && !waitingToDrive && Math.abs(vehicle.speed) > 0.5;
    roadAnnouncer.update(
      dt,
      activeRoadForecast.baseCondition,
      localRoadState.condition,
      localRoadState.reason,
      activeBannerLabel(activeRoadForecast, activeShiftEvent),
      movingForHazard,
    );
    roadConditionHud?.show(roadAnnouncer.text, roadAnnouncer.condition, driving && started && !shift.ended && !interiors.busy);
  }
  if (sunShadows) {
    if (import.meta.env.DEV) frameClock = performance.now();
    // The shadow box follows the car; with the free camera it sits a little ahead of the lens.
    let reach = 0;
    if (mode === 'drive') shadowFocus.set(vehicle.x, vehicle.y, vehicle.z);
    else reach = lookFocus(camera, terrain, SEA_LEVEL, shadowFocus);
    sunShadows.update(realDt, shadowFocus, reach, pictureBusy);
    if (import.meta.env.DEV) frameLap('sunShadows');
  }
  updateWorld('grass', dt, realDt, now);
  // LOW water is a backdrop. Enable site clipping only while the wharf/boat is visible.
  renderer.localClippingEnabled = LOW && !!fishing?.group.visible;
  mirrorFlags.driving = driving; mirrorFlags.bossClock = clockRuns && frameLive; mirrorFlags.bossHeld = !driving || interiors.busy || document.hidden;
  updateWorld('mirror', dt, realDt, now);
  try {
    if (pictureRequested && canSavePicture()) void drawPicture();
    else drawWorld();
    pictureRequested = false;
  } finally { farVisibility?.settle(); waterReflections?.settle(); }
  afterWorld();
  if (curtainRevealNow && crossingCurtain) {
    crossingCurtain.release();
    terrain.clearPrefetchedTiles();
    areaCrossings?.update(
      0,
      vehicle,
      driving && !scenePaused() && !shift.ended && !placesUI?.busy && !bigMap?.busy && !fleet?.busy && !demo && ride.kind !== 'drone',
      mailMode ? 'mail' : fleet ? 'fleet' : hasActiveRoomEvent(multiplayer?.current?.net) ? 'room-event' : 'auto',
      terrain.surfaceAt(vehicle.x, vehicle.z)?.level !== undefined && !vehicle.awaitingGround && !fleet?.busy && !fleet?.waitingForDeck,
      !fleet && !towing?.attached && !cab?.driver.trip?.crazy,
    );
  }
  bullPaint?.afterWorld(canvas);
  if(started&&!farLoading&&(farKey||tallKey)){farLoading=true;setTimeout(()=>{void loadFarViews();},0);}
  // A photo is evidence of what the driver saw: the free camera takes none.
  if (photoRequested) { if (mode === 'drive') shift.takePhoto(vehicle, camera); photoRequested = false; }
  if (devHooks.afterEnabled) devHooks.afterFrame(drove, loaded, mode, vehicle, camera, shift, relief);

  // A page is "settled" when nothing has been loading for a while; screenshots wait for this.
  const waiting = !loaded || (grass?.pending ?? 0) > 0 || (trees?.pending ?? 0) > 0 || (mode === 'fly' && pendingShot !== null && terrain.heightAt(camera.position.x, camera.position.z) === null)
    || (mode === 'drive' && demo > 0 && (drove < demo || Math.abs(vehicle.speed) > 0.15)) || relief.busy
    || placesWaiting();
  quiet = waiting ? 0 : quiet + 1;
  if (import.meta.env.DEV && ferry?.first && quiet > 10) ferry.start();
  outdoorReady();
  // The clock or report can end the shift above: these final HUD reads must use the new state.
  hudState.padHelp = !touchDevice && mode === 'drive' && gamepad.device === 'gamepad' ? ride.padHelp : '';
  if (mailButton) mailButton.hidden = mode !== 'drive' || shift.ended;
  if (mailScore && !bare && mailScore.textContent !== mail.tally) mailScore.textContent = mail.tally;
  if (!bare) {
    // Behind the title card the readout said "0 km/h off the map" while the land was still loading: keep it out of sight.
    hud.style.visibility = started ? '' : 'hidden';
    hudState.mode = mode; hudState.fps = fps;
    const fpsText = fps.toFixed(0);
    if (hud.dataset.fps !== fpsText) hud.dataset.fps = fpsText;
    hudState.hintsHidden = drove >= 60;
    if (mode === 'drive') {
      hudState.speed = vehicle.speed; hudState.activeTouchSpeedLimit = scenePaused() ? 0 : vehicle.activeTouchSpeedLimit; hudState.surfaceName = vehicle.surfaceName; hudState.airborne = vehicle.airborne;
      hudState.roadName = civicHud?.label(vehicle) ?? vehicle.roadName ?? (yardSite?.surface(vehicle.x, vehicle.z) ? 'works yard' : homeSite?.surface(vehicle.x, vehicle.z) ? 'house yard' : 'off the map');
      if (airportDrag?.onStrip(vehicle)) hudState.roadName = 'airport runway';
      if (driveIn?.inLot(vehicle)) hudState.roadName = driveIn.lotName;
      if (ERA.id === '1884') hudState.roadName = historyRoadName(hudState.roadName, AREA.id);
      if (touchDevice) hudState.jumpLine = ride.jumpLine;
      else if (!mailMode) hudState.help = ride.help;
      hudState.airLine = touchDevice ? '' : ride.airLine;
    } else {
      hudState.e = camera.position.x + VE; hudState.n = VN - camera.position.z; hudState.height = camera.position.y;
      hudState.sunAz = sun.az; hudState.sunEl = sun.el; hudState.drawn = terrain.drawn; hudState.pending = terrain.pending; hudState.flySpeed = flySpeed;
      hudState.drone = drone.active ? drone.readout(touchDevice) : '';
    }
    hudState.done = shift.done; hudState.stops = shift.stops; hudState.delivered = mail.delivered; hudState.lawn = mail.lawn; hudState.ditch = mail.ditch;
    hudState.stuntLine=stuntPark?.hudLine;
    hudState.trailerReason = towing?.reason; hudState.atEdge = vehicle.atEdge;
    if (mailMode && hudState.showRuts) { hudState.ruts = shift.ruts.count; hudState.lawns = shift.ruts.lawns; }
    if (fleet && mode === 'drive') {
      const line = fleet.message || fleet.driven.entry.name;
      hudState.fleetLine = fleet.driven.id === 'truck' && fleet.handbrake && !line.includes('Handbrake on') ? `Handbrake on · ${line}` : line;
    } else hudState.fleetLine = '';
    ride.hud?.(hudState);
    setHud(hud, hudLine(hudState), drone.active && hudState.drone ? droneSpans : undefined);
  }
  phoneMailHud?.update(shift, vehicle, mode === 'drive' && !scenePaused(), mode === 'drive' ? hudState.roadName : vehicle.roadName);

  requestAnimationFrame(frame);
  } catch (error) { page.fail(error); }
}
async function syncSunPaths(on: boolean): Promise<void> {
  sunPathsOn = on;
  if (!on) {
    drawSkySunPaths = null;
    skySunPaths?.dispose();
    skySunPaths = null;
    return;
  }
  if (skySunPaths) return;
  try {
    if (!sunPathsMod) {
      const chunk = sunPathsChunk;
      sunPathsChunk = null;
      sunPathsMod = chunk ? await chunk.take() : await import('./sun-paths');
    }
    if (!sunPathsOn || skySunPaths) return;
    skySunPaths = new sunPathsMod.SkySunPaths(gameSunPathDate(lightStudy, weather), lat, lon, sun, innerWidth, innerHeight, !!finish);
    drawSkySunPaths = () => skySunPaths?.render(renderer, camera, finish?.on ? finish.depthTexture : null, skySunPathsVisible({
      sunSeeker: !!sunSeeker,
      bigMap: !!bigMap?.busy,
      replay: replay.active,
      pauseScreen: pause.screen,
      interiors: interiors.busy,
    }));
  } catch (error) {
    console.warn('Sky sun paths could not load.', error);
  }
}
if (!noHud) {
  const sunPathsBox = toggle(SUN_PATHS_KEY, SUN_PATHS_LABEL, sunPathsOn, on => { void syncSunPaths(on); });
  if (sunPathsBox) sunPathsBox.id = 'sunPaths';
}
if (import.meta.env.DEV) expose({ get skySunPaths() { return skySunPaths; } }, false);
// Settings > Advanced: on phone detail, once the far views pack is installed (desktop always draws it).
if (!bare && LOW && farPack) farPhoneSetting(advancedSection(document.getElementById('settings'), document.getElementById('startOver'), touchDevice), farPhone.choice, farPhone.fromUrl, touchDevice);
const graphics = document.getElementById('graphics');
if (graphics) (document.getElementById('advanced') ?? advancedSection(document.getElementById('settings'), document.getElementById('startOver'), touchDevice))?.append(graphics);
// A cover file that has arrived is on the first land drawn, so wait here for its bitmap. Edge and Chrome decode it off the
// main thread. WebKit does not. It loads the cover as an <img> with no bitmap, so it has nothing to wait for.
if (terrain.coverDecoding) await terrain.coverDecoding;
resize();
document.getElementById('boot')?.remove();
// Finalize all initial material hooks before their first compile. Activation only flips a uniform.
if(farKey)curveSceneMaterials(scene,shared);
// Three r170 defers shader diagnostics and uniform lookup until the first
// draw. Do both during load so the first glimpse of the Mabou coast on
// Phone detail doesn't make the driver wait for the GPU to catch up.
if (LOW && coast && ERA.modern && !renderer.getContext().isContextLost()) {
  const prepareRocks = () => {
    renderer.compile(coast.mesh, camera, scene);
    const state = renderer.properties.get(coast.mesh.material) as { currentProgram?: THREE.WebGLProgram };
    state.currentProgram?.getUniforms();
  };
  if (finish?.on) finish.onWorld(prepareRocks); else prepareRocks();
}
if (sunPathsOn) await syncSunPaths(true);
if (import.meta.env.DEV && ['ferry', 'train'].includes(params.get('test') ?? '') && AREA.id === 'pointtupper' && ERA.modern &&
    ART === 'poster' && !mailMode && !tour && !droneVehicle && !multiplayer?.choice.on) {
  const host = { scene, camera, village: manifest.village, seaLevel: SEA_LEVEL,
    touch: touchDevice, reducedMotion, paused: () => pause.blocked };
  const canEnter = () => live() && mode === 'drive' && !placesUI?.busy && !bigMap?.busy && !fleet?.busy &&
    !interiors.busy && !multiplayer?.choice.on && !driveIn?.playing && !driveIn?.screenView && !bullPaint?.busy && !crossingCurtain?.active;
  const hold = (active: boolean) => {
    keys.clear(); pointers.clear(); pad?.release(); touch.steer = touch.throttle = 0;
    radio?.setExternalHold(active);
    quiet = 0; pause.resetClock();
    if (active) previewSunViewLight({ sun: { az: 319, el: 15 }, when, lat, lon });
    else { restoreSunViewLight?.(); restoreSunViewLight = null; sunViewLight = null; }
  };
  if (params.get('test') === 'ferry') {
    const { rehearseFerry } = await import('./ferry-rehearsal');
    ferry = rehearseFerry(host, canEnter, hold);
  } else if (granvilleGreen && !params.has('show')) {
    const { trainConcert } = await import('./train-concert');
    ferry = trainConcert({ ...host, green: granvilleGreen, canEnter, hold,
      pause: () => { if (pauseAllowed()) { pause.toggle(); syncPauseUI(); } },
      light: { sunColor, skyColor, sunDir, sunLight, skyFill, haze: shared.fogDensity },
      prepare: props => {
        props.traverse(o => { if (o instanceof THREE.Mesh && o.material.map) renderer.initTexture(o.material.map); });
        const compile = () => renderer.compile(props, camera, scene);
        if (finish?.on) finish.onWorld(compile); else compile();
      },
    });
  }
  expose({ ferry }, false);
}
// Only now: a shift builds shaders ahead, and every hook of a material is set by this point.
if (cabShiftAsked) void cab?.work(cabShiftAsked === 'cab-watch');
requestAnimationFrame(frame);
// The first touch-help step needs the junction index. Build it in its own task after the first frame, not during the load.
if (touchDevice) requestAnimationFrame(() => { void nextTask().then(() => DrivingHelp.for(roads)); });
