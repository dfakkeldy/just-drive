// Every area's looks at once, for the checks. The game imports property-looks-apply.ts and loads only its own area's pack
// (main.ts): importing this file in the game would put all the packs back into the first download.
import { registerPropertyLooks, type AreaPropertyLooks } from './property-looks-apply';
import cansocausewayLooks from './property-looks/cansocauseway.json';
import glencoeLooks from './property-looks/glencoe.json';
import judiqueLooks from './property-looks/judique.json';
import mabouLooks from './property-looks/mabou.json';
import pointtupperLooks from './property-looks/pointtupper.json';
import porthoodLooks from './property-looks/porthood.json';
import westbayLooks from './property-looks/westbay.json';

export * from './property-looks-apply';

for (const [areaId, pack] of Object.entries({
  cansocauseway: cansocausewayLooks, glencoe: glencoeLooks, judique: judiqueLooks, mabou: mabouLooks,
  pointtupper: pointtupperLooks, porthood: porthoodLooks, westbay: westbayLooks,
})) registerPropertyLooks(areaId, pack as unknown as AreaPropertyLooks);
