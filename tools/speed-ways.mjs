// node tools/run-node-check.mjs tools/speed-ways.mjs ways.geojson.gz
// Input is the tagged LineStrings in OSM way order, with id and properties.tags.
// Keep only road names, numeric km/h and projected geometry. Zero means no evidence.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { latLonToUtm20 } from '../web/src/start-here.ts';
const { source, source_sha256, attribution, licence, features } = JSON.parse(gunzipSync(readFileSync(process.argv[2])));
const kmh = value => /^([2-9]\d|1[01]\d)( km\/h)?$/.test(value) ? parseInt(value) : 0;
const ways = [];
for (const { id, properties: { tags }, geometry } of features) {
  const forward = tags.oneway === '-1' ? 0 : kmh(tags['maxspeed:forward'] ?? tags.maxspeed);
  const backward = tags.oneway === 'yes' ? 0 : kmh(tags['maxspeed:backward'] ?? tags.maxspeed);
  if (!forward && !backward || !tags.name) continue;
  const line = geometry.coordinates.flatMap(([lon, lat]) => {
    const { e, n } = latLonToUtm20(lat, lon);
    return [Math.round(e), Math.round(n)];
  });
  // Keep the first point absolute. Metre deltas compress well in the game bundle.
  for (let i = line.length - 1; i >= 2; i--) line[i] -= line[i-2];
  ways.push([id, tags.name, forward, backward, ...line]);
}
const meta = { source, source_sha256, attribution, licence, columns: 'way, name, forward km/h, backward km/h, east, north, delta east, delta north, ... (EPSG:2961)' };
writeFileSync('web/src/speed-ways.json', JSON.stringify(meta, null, 2).slice(0, -2)
  + ',\n  "ways": [\n' + ways.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ]\n}\n');
