"""Build the local roadside index from Nova Scotia Open Data and the seven baked maps.

Run from the repository root with pyproj and shapely >= 2.1. No source files are written.
"""
from collections import defaultdict
from datetime import datetime, timezone
import heapq
import json
from pathlib import Path
import subprocess
from urllib.parse import urlencode

from pyproj import Transformer
from shapely.geometry import LineString, Point, box, shape
from shapely.ops import nearest_points, substring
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


class SourceRoads:
    """Only exact NSRN endpoints connect two pieces. A crossing in the picture is not a junction."""
    def __init__(self, segments):
        self.lines = defaultdict(list)
        self.links = defaultdict(list)
        for row in segments:
            if not row.get('street') or not row.get('the_geom'):
                continue
            for line in transform(shape(row['the_geom']), PROJECT, interleaved=False).geoms:
                name = row['street']
                if row.get('segid') not in (None, '0'):
                    self.lines[row['segid'], name].append(line)
                a, b = line.coords[0], line.coords[-1]
                self.links[a].append((name, b, line))
                self.links[b].append((name, a, line))

    def entrance(self, line, front, bounds, by_name, lanes):
        # Walk from the exact addressing segment. Stay on that street or on a
        # surveyed connecting lane that the map also shows as narrow.
        if not bounds.contains(front):
            return
        todo = []
        start = line.project(front)
        for end, node in [(0, line.coords[0]), (line.length, line.coords[-1])]:
            if bounds.covers(substring(line, start, end)):
                heapq.heappush(todo, (abs(start - end), node, ""))
        seen = set()
        while todo:
            distance, node, via = heapq.heappop(todo)
            if node in seen:
                continue
            seen.add(node)
            junction = Point(node)
            exits = []
            for street, other, piece in self.links[node]:
                key = street_key(street)
                # Match both the junction and a length of the outgoing road.
                for road, path in by_name.get(key, []):
                    anchor = nearest_points(junction, path)[1]
                    gap = anchor.distance(junction)
                    if gap <= 10 and bounds.contains(anchor):
                        overlap = piece.intersection(junction.buffer(22)).intersection(path.buffer(10)).length
                        if overlap >= 12:
                            exits.append((gap, road['id'], road['name'], anchor))
                if other in seen or not bounds.covers(piece):
                    continue
                if any(path.buffer(10).covers(piece) for path in lanes.get(key, [])):
                    heapq.heappush(todo, (distance + piece.length, other, street))
            if exits:
                _, rid, name, anchor = min(exits, key=lambda item: item[:2])
                return [rid, round(anchor.x, 1), round(anchor.y, 1), name,
                        round(distance, 1), via, round(front.x, 1), round(front.y, 1)]


def addresses(points, roads):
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
        lines_here = roads.lines.get((row['segid'], ' '.join(filter(None, parts))))
        if lines_here:
            matched += 1
        street = ' '.join(filter(None, parts))
        # A building can repeat once per unit. Keep each distinct numbered entrance.
        key = (int(row['pntid']), number, street, row['comm'])
        line = min(lines_here, key=point.distance) if lines_here else None
        stops[key] = point, line
    print(f'{len(points)} source rows, {matched} match NSRN segment and street, {len(stops)} stops')
    return stops


def build_area(folder, stops, source):
    manifest = json.loads((folder / 'manifest.json').read_text())
    roads = json.loads((folder / 'roads.json').read_text())
    if manifest['crs'] != 'EPSG:2961' or roads['crs'] != manifest['crs']:
        raise ValueError('Wrong map projection')
    bounds = box(*manifest['mid']).buffer(-120)
    if manifest.get('playableExtension'):
        bounds = bounds.union(box(*manifest['playableExtension']))
    by_name = defaultdict(list)
    lanes = defaultdict(list)
    for road in roads['roads']:
        if not road['name'] or road['bridge'] or road['kind'] > 4:
            continue
        key = street_key(road['name'])
        path = LineString(road['pts'])
        if road['kind'] <= 3 and road['halfWidth'] >= 2.2:
            by_name[key].append((road, path))
        else:
            lanes[key].append(path)
    groups, additional = defaultdict(list), defaultdict(list)
    inside = kept = 0
    for (pid, number, street, community), (point, line) in sorted(stops.items()):
        if not bounds.contains(point):
            continue
        inside += 1
        front = nearest_points(point, line)[1] if line else None
        matches = by_name.get(street_key(street))
        east, north = round(point.x, 1), round(point.y, 1)
        access = None
        if matches and front is not None:
            road, path = min(matches, key=lambda item: front.distance(item[1]))
            anchor = nearest_points(front, path)[1]
            if anchor.distance(front) <= 10 and bounds.contains(anchor):
                street = road['name']
                x, y = round(anchor.x, 1), round(anchor.y, 1)
                if point.distance(front) <= 150:
                    groups[street, community].append([pid, number, road['id'], east, north, x, y])
                    kept += 1
                    continue
                if bounds.contains(front):
                    access = [road['id'], x, y, street]
        if not access and line:
            access = source.entrance(line, front, bounds, by_name, lanes)
        additional[street, community].append([pid, number, east, north, access])
    print(folder.name, kept, 'roadside matches of', inside, 'stops in bounds')
    if not kept:
        raise ValueError('No matching stops')
    return dict(village=manifest['village'], groups=[[s, c, rows] for (s, c), rows in sorted(groups.items())],
                additional=[[s, c, rows] for (s, c), rows in sorted(additional.items())])


def main():
    dates = {key: updated(key) for key in (POINTS, ROADS)}
    points = fetch(POINTS, 'pntid,segid,civicnum,civsuffix,strprefix,strname,strsuffix,strdir,comm,the_geom')
    source = SourceRoads(fetch(ROADS, 'roadsegid,segid,street,the_geom'))
    stops = addresses(points, source)
    if dates != {key: updated(key) for key in dates}:
        raise ValueError('Source changed during download. Retry.')
    for area in ('mabou', 'judique', 'glencoe', 'porthood', 'pointtupper', 'westbay', 'cansocauseway'):
        folder = Path('data/baked') / ('terrain' if area == 'mabou' else 'areas/' + area)
        pack = dict(area=area, updated=dates, **build_area(folder, stops, source))
        Path(f'web/src/civics/{area}.json').write_text(json.dumps(pack, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    main()
