// Only explicit tool/dev controls bypass the title card. Player choices (area, mode, vehicle,
// trailer, trip (quarry-trip.ts and church-parcel-rules.ts), site (localhost brand preview), view, radio, engine, paved, exag, q, touch, mp, room, title, finish (the
// settings switch puts finish=0 there for a browser that saves nothing: finish-choice.ts), start (the
// first place: web/src/start-key.ts), daily (Today's run: web/src/daily-rules.ts), poster (the Sugar Camp Quarry start: web/src/sugar-camp-start.ts),
// style (the art style: web/src/art-style-choice.ts), sunPaths (driving sky sun paths: web/src/sun-paths-rules.ts), tour (self-driving tour mode: web/src/tour-rules.ts),
// future and interchange (proposed Future Port Hastings roundabout & overpass: web/src/port-hastings-future-rules.ts),
// drivein (invented drive-in cinemas preview flag: web/src/drive-in-rules.ts),
// christmas and xmas (seasonal Christmas radio/look override: web/src/radio-season.ts)) and unknown/tracking
// keys do not.
// Preview-only keys are listed too, so every URL control in web/src has a deliberate classification.
// show, showt, showfrom and showlen: the hidden show on Granville Green's stage (web/src/granville-show-rules.ts).
const TEST_KEYS = new Set([
  'animal', 'at', 'blackstone', 'break', 'brooks', 'brookvillage', 'cam', 'camground', 'cap', 'cat', 'church', 'coast', 'damage', 'day',
  'aiDriver', 'aiDriverCheck', 'airport', 'boss', 'bossLook', 'depot', 'rideAlong', 'demo', 'dir', 'dirt', 'double', 'drlane', 'f', 'fishingCheck', 'trafficCheck', 'wildlife', 'granville', 'grass', 'hawkesbury', 'home', 'hour', 'hud', 'interior',
  'jumpCheck', 'knock', 'lawn', 'looks', 'low', 'mabou', 'maryville', 'mpserver', 'n', 'name', 'pair', 'park', 'photo', 'porch', 'porthoodgas', 'postOffice', 'waterfrontPark', 'prince', 'reflections',
  'relief', 'report', 'res', 'road', 'run', 'santa', 'scene', 'shadows', 'show', 'showfrom', 'showlen', 'showt', 'sidewalks', 'ptIndustry', 'storm', 'waterTowers', 'shot', 'still', 'stuffed', 'test',
  'quarry', 'throw', 'trees', 'village', 'x', 'house', 'yard', 'yardProps', 'lotprops',
  'canvasAA', 'clouds', 'finishSamples', 'finishSmooth', 'finishType', 'leaves',
]);
export function isTestVisit(params: URLSearchParams): boolean {
  if ([...params.keys()].some(key => TEST_KEYS.has(key))) return true;
  return params.get('daily') !== '1' && params.get('xmas')?.trim().toLowerCase() === 'gallery';
}
