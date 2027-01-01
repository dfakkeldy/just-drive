import assert from 'node:assert/strict';
import { createTrafficDemand } from '../web/src/traffic-demand.ts';
import data from '../web/src/traffic-demand.json';

const close = (a, b) => assert(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const road = (id, kind, name, pts, options = {}) => ({ id, kind, name, pts, ...options });

// Fit a synthetic bend of the right length between the saved endpoints.
function fixture(area, id) {
  const { ends: [[x,z], [u,v]], name, length } = data.maps[area][id];
  const d = Math.hypot(x-u, z-v), h = Math.sqrt(Math.max(0, length**2 - d**2))/2/d;
  return road(id, 1, name, [[x,z], [(x+u)/2 + h*(z-v), (z+v)/2 + h*(u-x)], [u,v]]);
}

function checkDay(api, r, s, dir) {
  let total = 0;
  const base = api.at(r,s,dir,0);
  for (let h = 0; h < 24; h++) {
    const value = api.at(r,s,dir,h+.5);
    assert(value.vehiclesPerHour > 0);
    total += value.vehiclesPerHour;
  }
  close(total, base.daily);
  close(base.passengerShare + base.workShare + base.truckShare, 1);
  assert(base.passengerShare > 0 && base.workShare > 0 && base.truckShare >= 0);
  assert(api.at(r,s,dir,16).vehiclesPerHour > 5 * api.at(r,s,dir,2).vehiclesPerHour);
  assert.deepEqual(api.at(r,s,dir,24), base);
}

const matched = new Set();
for (const [area, map] of Object.entries(data.maps)) {
  const roads = Object.keys(map).map(id => fixture(area, +id));
  const api = createTrafficDemand(area, roads);
  for (const r of roads) {
    const { runs, length } = map[r.id];
    const reversed = { ...r, pts: r.pts.slice().reverse() };
    const back = createTrafficDemand(area, [reversed]);
    assert.equal(runs[0].start, 0);
    assert.equal(api.breaks(r).length, runs.length);
    for (const [i, run] of runs.entries()) {
      matched.add(run.source);
      const end = runs[i+1]?.start ?? length;
      assert(run.start < end && [1,-1].includes(run.positive));
      const at = (run.start + end)/2;
      const f = api.at(r,at,1,8), b = api.at(r,at,-1,8);
      assert.equal(f.source, run.source);
      assert.equal(f.status, run.local ? 'measured' : 'estimated');
      assert.deepEqual(back.at(reversed,length-at,-1,8), f);
      assert.deepEqual(back.at(reversed,length-at,1,8), b);
      checkDay(api,r,at,1);
      if (run.oneWay) assert.equal(b.status, 'unavailable');
      else {
        close(f.daily + b.daily, f.aadt);
        checkDay(api,r,at,-1);
      }
    }
  }
}
assert.equal(matched.size, Object.keys(data.stations).length);
for (const {date,counts,trucks} of Object.values(data.stations)) {
  assert.match(date, /^20\d\d-\d\d-\d\d$/);
  assert([1,2].includes(counts.length) && counts.length === trucks.length);
  assert(counts.every(n => n > 0 && n < 20000) && trucks.every(n => n === null || (n >= 0 && n <= 100)));
}

function sample(area, id, s, dir = 1, hour = 16) {
  const r = fixture(area,id);
  return createTrafficDemand(area,[r]).at(r,s,dir,hour);
}
const east = sample('pointtupper',236,600), west = sample('pointtupper',236,600,-1);
assert.deepEqual([east.date, east.aadt, east.daily, west.daily], ['2025-09-25',8350,4150,4200]);
close(east.daily * east.truckShare + west.daily * west.truckShare, 2084.5);
assert.equal(east.truckStatus, 'measured');
close(sample('pointtupper',236,600,1,8).vehiclesPerHour,4150*358/6526);
close(sample('pointtupper',236,600,-1,8).vehiclesPerHour,4200*337/6480);
close(east.vehiclesPerHour + west.vehiclesPerHour,697.5413729696598);
assert.equal(sample('pointtupper',91,300).aadt,5660);
assert.equal(sample('pointtupper',91,3000).aadt,1630);
assert.equal(sample('pointtupper',65,40).truckShare,.11);
assert.equal(sample('pointtupper',65,40,-1).truckShare,.10);
assert.equal(sample('pointtupper',49,120).daily,670);
assert.equal(sample('pointtupper',49,120,-1).daily,580);
assert.equal(sample('mabou',25,6800).daily,1660);
assert.equal(sample('mabou',25,6800,-1).daily,1500);
assert.equal(sample('mabou',25,2000).aadt,2340);
assert.equal(sample('mabou',48,150).daily,500);
assert.equal(sample('cansocauseway',33,8200).aadt,7360);
assert.equal(sample('cansocauseway',36,80).daily + sample('cansocauseway',39,80).daily,3730);
assert.equal(sample('cansocauseway',49,50).daily + sample('cansocauseway',50,50).daily,8740);
const judique = sample('judique',38,300);
assert.deepEqual([judique.aadt,judique.year,judique.directionStatus,judique.truckStatus], [2290,2023,'estimated','estimated']);
assert.equal(sample('judique',40,300).status,'estimated');
assert.equal(sample('judique',97,100).aadt,290);
assert.equal(sample('porthood',27,100).aadt,140);
assert.equal(sample('westbay',15,100).aadt,60);
assert.equal(sample('westbay',15,900).status,'estimated');

const local = road(1,3,'Glencoe Road',[[0,0],[0,800]]);
const others = Array.from({length:15}, (_,i) => road(i+2,2,'Street '+i,[[i*5,0],[i*5,800]]));
const rural = createTrafficDemand('glencoe',[local]);
const town = createTrafficDemand('new',[local,...others]);
assert.equal(rural.at(local,100,1,12).source,null);
assert.equal(rural.at(local,100,1,12).status,'estimated');
assert(town.at(local,100,1,12).daily > rural.at(local,100,1,12).daily);
checkDay(rural,local,100,1);
const moved = fixture('pointtupper',236);
moved.pts = moved.pts.map(([x,z]) => [x+200,z]);
assert.equal(createTrafficDemand('pointtupper',[moved]).at(moved,0,1,12).source,null);
const one = {...local,startDirection:-1};
const only = createTrafficDemand('new',[one]);
assert.equal(only.at(one,0,1,10).daily,0);
assert.equal(only.at(one,0,-1,10).daily,only.at(one,0,-1,10).aadt);
for (const change of [{kind:5},{kind:4},{name:'Railroad'},{railway:true},{startDirection:0},{pts:[]}]) {
  const skip = {...local,...change};
  assert.equal(createTrafficDemand('new',[skip]).at(skip,0,1,12).status,'unavailable');
}
console.log('Checked',matched.size,'traffic surveys, direction, hourly totals, vehicle shares and missing coverage.');
