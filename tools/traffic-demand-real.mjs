import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { townStreets } from '../web/src/hawkesbury-streets.ts';
import { createTrafficDemand } from '../web/src/traffic-demand.ts';
import data from '../web/src/traffic-demand.json';

const root = process.argv[2] ?? 'data/baked';
for (const area of ['mabou','porthood','glencoe','judique','cansocauseway','pointtupper','westbay']) {
  const folder = root + (area === 'mabou' ? '/terrain' : '/areas/'+area);
  const read = file => JSON.parse(readFileSync(folder+'/'+file+'.json','utf8'));
  const m = read('manifest'), {roads} = read('roads'), [x,z] = m.village;
  if (area === 'pointtupper') townStreets(roads,m.village,false,m.origin).applyToRoads(roads);
  for (const r of roads) {
    if (r.openRange) r.pts = r.pts.slice(...r.openRange);
    r.pts = r.pts.map(([e,n]) => [e-x,z-n]);
  }
  const api = createTrafficDemand(area,roads);
  const dates = new Set(), seen = new Set(), measured = new Set(), estimated = new Set();
  let km = 0, missing = 0, unavailable = 0;
  for (const r of roads) {
    const span = api.breaks(r);
    const length = r.pts.reduce((a,[e,n],i) => i ? a+Math.hypot(e-r.pts[i-1][0],n-r.pts[i-1][1]) : 0,0);
    const expected = data.maps[area][r.id];
    if (expected) {
      assert.equal(expected.name,r.name);
      assert.equal(span.length,expected.runs.length,`${area} ${r.id} ${r.name} missing breaks`);
    }
    if (!span.length) unavailable++;
    for (const [i,start] of span.entries()) {
      const end = span[i+1] ?? length, s = (start+end)/2;
      const f = api.at(r,s,1,12), b = api.at(r,s,-1,12), value = f.daily ? f : b;
      assert(end > start && value.daily > 0 && value.aadt >= value.daily);
      if (expected) {
        assert.equal(value.source,expected.runs[i].source,`${area} ${r.id} ${r.name} lost survey`);
        seen.add(r.id);
      }
      if (value.status === 'measured') {
        measured.add(r.id);
        dates.add(value.year);
        km += (end-start)/1000;
      } else {
        estimated.add(r.id);
        missing += (end-start)/1000;
      }
    }
  }
  assert.equal(seen.size,Object.keys(data.maps[area]).length);
  assert.equal(measured.size === 0,area === 'glencoe');
  assert(estimated.size > 0);
  console.log(area, {matched:seen.size, measured:measured.size, km:km.toFixed(2),
    estimated:estimated.size, missingKm:missing.toFixed(2), unavailable, years:[...dates].sort()});
}
