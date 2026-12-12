import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OBSERVED_COMMUNITY_BOXES,
  matchObservedCommunityBox,
  mergeObservedCommunityBoxes,
} from '../web/src/observed-community-boxes.ts';
import { inPortHawkesbury } from '../web/src/port-hawkesbury-mail.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAND = process.argv.includes('--land');

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'web/src/observed-community-boxes.json'), 'utf8'));
assert.equal(raw.provenance, 'from dash-cam footage, approximate position', 'provenance must use exact public wording');
assert.ok(Array.isArray(raw.boxes) && raw.boxes.length >= 1, 'boxes array must be non-empty');

const PRIVACY_BAD = /\b(202\d-\d{2}-\d{2}|GRMN\d+|NB\d+|dashcam|frame|clip|\/Users\/)\b/i;
assert.ok(!PRIVACY_BAD.test(JSON.stringify(raw)), 'observed-community-boxes.json must contain no private dates, clips, or paths');

for (const [i, box] of OBSERVED_COMMUNITY_BOXES.entries()) {
  assert.ok(typeof box.road === 'string' && box.road.length > 0, `box[${i}]: road required`);
  assert.ok(Array.isArray(box.at) && box.at.length === 2 && box.at.every(Number.isFinite), `box[${i}]: finite at required`);
  assert.ok(Number.isFinite(box.bearing) && box.bearing >= 0 && box.bearing < 360, `box[${i}]: bearing in [0,360)`);
  assert.ok(box.side === -1 || box.side === 1, `box[${i}]: side must be -1 or 1`);
  assert.ok(box.modules === 2 || box.modules === 3 || box.modules === 4, `box[${i}]: modules must be 2, 3, or 4`);
  if (box.offset !== undefined) assert.ok(Number.isFinite(box.offset) && box.offset >= 1 && box.offset <= 10, `box[${i}]: offset in [1,10]`);
  assert.ok(!inPortHawkesbury(box.at[0], box.at[1]), `box[${i}] (${box.road}): no community mailbox banks inside Port Hawkesbury`);
}

// Direction-invariance and deduplication unit check.
const fwdRoad = { id: 1, name: 'Test Road', kind: 2, bridge: false, halfWidth: 3.0, pts: [[615000, 5096000], [615100, 5096000]] };
const revRoad = { ...fwdRoad, pts: [...fwdRoad.pts].reverse() };
const entry = { road: 'Test Road', at: [615050, 5096000], bearing: 90, side: 1, modules: 2 };
const a = matchObservedCommunityBox([fwdRoad], entry);
const b = matchObservedCommunityBox([revRoad], entry);
assert.ok(a && b, 'must match forward and reversed polylines');
assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-6, 'placement must be polyline-direction invariant');
assert.ok(Math.abs(a.heading - b.heading) < 1e-6, 'heading must be polyline-direction invariant');
assert.equal(a.heading, 0, 'south-side box on eastbound road must face north (0 deg) toward road');
assert.ok(a.y < 5096000 - 4.5, 'south-side box must sit off the south shoulder');

const merged1 = mergeObservedCommunityBoxes({ communityBoxes: [] }, [fwdRoad], [entry]);
assert.equal(merged1.communityBoxes.length, 1, 'merge adds unmatched box');
const merged2 = mergeObservedCommunityBoxes({ communityBoxes: [a] }, [fwdRoad], [entry]);
assert.equal(merged2.communityBoxes.length, 1, 'merge skips duplicate within dedupe radius');

if (LAND) {
  const AREAS = [
    ['mabou', 'data/baked/terrain/roads.json'],
    ['judique', 'data/baked/areas/judique/roads.json'],
    ['porthood', 'data/baked/areas/porthood/roads.json'],
    ['glencoe', 'data/baked/areas/glencoe/roads.json'],
    ['pointtupper', 'data/baked/areas/pointtupper/roads.json'],
    ['westbay', 'data/baked/areas/westbay/roads.json'],
    ['cansocauseway', 'data/baked/areas/cansocauseway/roads.json'],
  ];
  const matched = new Set();
  for (const [area, rel] of AREAS) {
    const roadData = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    for (const [i, box] of OBSERVED_COMMUNITY_BOXES.entries()) {
      const placed = matchObservedCommunityBox(roadData.roads, box);
      if (placed) {
        matched.add(i);
        assert.ok(!inPortHawkesbury(placed.x, placed.y), `${area} box[${i}]: placed point must stay outside Port Hawkesbury`);
      }
    }
  }
  for (let i = 0; i < OBSERVED_COMMUNITY_BOXES.length; i++) {
    assert.ok(matched.has(i), `box[${i}] (${OBSERVED_COMMUNITY_BOXES[i].road}) did not match any baked road`);
  }
  console.log(`PASS observed-community-boxes-land (${OBSERVED_COMMUNITY_BOXES.length} boxes matched across baked areas)`);
} else {
  console.log(`PASS observed-community-boxes (${OBSERVED_COMMUNITY_BOXES.length} boxes valid)`);
}
