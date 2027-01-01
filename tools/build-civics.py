"""Build the local roadside index from Nova Scotia Open Data and the seven baked maps.

Run from the repository root with pyproj and shapely >= 2.1. No source files are written.
"""
from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
from urllib.parse import urlencode

from pyproj import Transformer
from shapely.geometry import LineString, Point, box, shape
from shapely.ops import nearest_points
from shapely import transform

PORTAL = 'https://data.novascotia.ca'
POINTS, ROADS = 'tntn-er5g', '484g-adjn'
PROJECT = Transformer.from_crs(4326, 2961, always_xy=True).transform
# The road bake expands some abbreviations, and only a non-leading St.
def street_key(name):
    expand = dict(Rd='Road', Br='Branch', Exten='Extension', Dr='Drive', Ave='Avenue',
                  Crt='Court', Cres='Crescent', Pl='Place', Blvd='Boulevard', Conn='Connector')
    return ' '.join('Street' if i and word == 'St' else expand.get(word, word)
                    for i, word in enumerate(name.split())).casefold()


def get(url):
    return json.loads(subprocess.check_output(
        ['curl', '-fsSL', '--compressed', '--retry', '2', '--max-time', '240', url]))


def updated(dataset):
    stamp = get(f'{PORTAL}/api/views/{dataset}.json')['rowsUpdatedAt']
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat()


def fetch(dataset, fields):
    query = urlencode({'$select': fields, '$where': 'within_box(the_geom,46.17,-61.7,45.52,-60.95)',
                       '$limit': 50000, '$order': fields.split(',')[0]})
    rows = get(f'{PORTAL}/resource/{dataset}.json?{query}')
    if not 0 < len(rows) < 50000:
        raise ValueError('Empty or capped response. Check the query before rebuilding.')
    return rows


def addresses(points, segments):
    # NSRN splits one addressing segment into several road pieces. Exclude zero IDs.
    lines = defaultdict(list)
    for row in segments:
        if row.get('segid') not in (None, '0') and row.get('street') and row.get('the_geom'):
            lines[row['segid'], row['street']].append(transform(shape(row['the_geom']), PROJECT, interleaved=False))
    stops = {}
    matched = 0
    for row in points:
        geom = row.get('the_geom')
        if not geom or geom['type'] != 'Point' or not all(row.get(k) for k in
                ('pntid', 'civicnum', 'strname', 'comm', 'segid')) or int(row['civicnum']) <= 0:
            continue
        point = Point(*PROJECT(*geom['coordinates']))
        suffix = row.get('civsuffix', '').strip()
        number = row['civicnum'] + ('-' if suffix.isdigit() else '') + suffix
        parts = [row.get(k, '') for k in ('strprefix', 'strname', 'strsuffix', 'strdir')]
        lines_here = lines.get((row['segid'], ' '.join(filter(None, parts))))
        if lines_here:
            matched += 1
        street = ' '.join(filter(None, parts))
        # A building can repeat once per unit. Keep each distinct numbered entrance.
        key = (int(row['pntid']), number, street, row['comm'])
        front = nearest_points(point, min(lines_here, key=point.distance))[1] if lines_here else None
        stops[key] = point, front
    print(f'{len(points)} source rows, {matched} match NSRN segment and street, {len(stops)} stops')
    return stops


def build_area(folder, stops):
    manifest = json.loads((folder / 'manifest.json').read_text())
    roads = json.loads((folder / 'roads.json').read_text())
    if manifest['crs'] != 'EPSG:2961' or roads['crs'] != manifest['crs']:
        raise ValueError('Wrong map projection')
    bounds = box(*manifest['mid']).buffer(-120)
    if manifest.get('playableExtension'):
        bounds = bounds.union(box(*manifest['playableExtension']))
    by_name = defaultdict(list)
    for road in roads['roads']:
        if road['name'] and not road['bridge'] and road['kind'] <= 3 and road['halfWidth'] >= 2.2:
            by_name[street_key(road['name'])].append((road, LineString(road['pts'])))
    groups = defaultdict(list)
    inside = kept = 0
    for (pid, number, street, community), (point, front) in sorted(stops.items()):
        if not bounds.contains(point):
            continue
        inside += 1
        matches = by_name.get(street_key(street))
        if not matches or front is None or point.distance(front) > 150:
            continue
        road, line = min(matches, key=lambda item: front.distance(item[1]))
        anchor = nearest_points(front, line)[1]
        if anchor.distance(front) > 10 or not bounds.contains(anchor):
            continue
        groups[road['name'], community].append([pid, number, road['id'],
            round(point.x, 1), round(point.y, 1), round(anchor.x, 1), round(anchor.y, 1)])
        kept += 1
    print(folder.name, kept, 'roadside matches of', inside, 'stops in bounds')
    if not kept:
        raise ValueError('No matching stops')
    return dict(village=manifest['village'], groups=[[s, c, rows] for (s, c), rows in sorted(groups.items())])


def main():
    dates = {key: updated(key) for key in (POINTS, ROADS)}
    stops = addresses(fetch(POINTS, 'pntid,segid,civicnum,civsuffix,strprefix,strname,strsuffix,strdir,comm,the_geom'),
                      fetch(ROADS, 'roadsegid,segid,street,the_geom'))
    if dates != {key: updated(key) for key in dates}:
        raise ValueError('Source changed during download. Retry.')
    for area in ('mabou', 'judique', 'glencoe', 'porthood', 'pointtupper', 'westbay', 'cansocauseway'):
        folder = Path('data/baked') / ('terrain' if area == 'mabou' else 'areas/' + area)
        pack = dict(area=area, updated=dates, **build_area(folder, stops))
        Path(f'web/src/civics/{area}.json').write_text(json.dumps(pack, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
