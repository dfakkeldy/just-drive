"""Build the small, offline traffic lookup. See traffic-demand.md for sources and method."""
import argparse
import json
import re
from pathlib import Path

import numpy as np
import shapely as geo
from pyproj import Transformer

C = 'cansocauseway'
T = 'pointtupper'
M = 'mabou'
P = 'porthood'
J = 'judique'
W = 'westbay'
AREAS = (C, T, M, P, J, W, 'glencoe')

# Select a complete survey by section, date and location. A suffix identifies
# another counter on the same section. The last field lists maps containing
# the station. A clipped tail on another map can only supply an estimate.
PRIMARY = {
    '4090': ('2023-06-06', '3 KM EAST OF HAVRE BOUCHER', [C]),
    '4100': ('2023-06-12', '1 KM WEST OF GRANVILLE ST INTER/S', [T]),
    '4110': ('2025-09-25', 'JUST WEST OF MACSWEEN ST', [T]),
    '4110a': ('2023-06-12', '0.5 KM WEST OF HWY 104', [T]),
    '4115': ('2023-06-19', '1 KM EAST OF HWY 104 (PORT HAWKESBURY)', [T]),
    '4115a': ('2025-10-07', 'TK 4 - 3 KM EAST OF OLD BARBERTON RD', [T]),
    '4120': ('2023-06-12', '1 KM EAST OF BASIN RD', []),
    '19010': ('2023-06-20', 'TROY (SOUTH BOUNDARY)', [C, T]),
    '19015': ('2023-06-20', '5.5 KM NORTH OF CREIGNISH MOUNTAIN RD', [C]),
    '19020': ('2023-06-20', '1.5 KM SOUTH OF JUDIQUE', [J]),
    '19025': ('2023-06-20', '0.25 KM NORTH OF HILLSDALE RD', [J, P]),
    '19028': ('2023-06-20', '0.5 KM NORTH OF JOE EFFIE RD', [P]),
    '19030': ('2024-10-03', '100 M NORTH OF EAST ST', [P]),
    '19030a': ('2023-06-20', '0.75 KM NORTH OF JUSTIN RD', [P, M]),
    '19035': ('2023-06-20', '4 KM SOUTH OF RTE 252 (MABOU)', [M]),
    '19035a': ('2025-10-08', 'JUST SOUTH OF MABOU BRIDGE', [M]),
    '19040': ('2023-06-27', '1 KM SOUTH OF BLACKSTONE RD', [M]),
    '19042': ('2023-06-27', '1 KM SOUTH OF STRATHLORNE', []),
    '104330': ('2011-11-29', '0.544 KM EAST OF EXIT 38 (LOOPS)', []),
    '104340': ('2023-06-06', 'NEAR RAILROAD OVERPASS', [T, C]),
    '104350': ('2025-10-31', 'PERMANENT COUNTER (AULDS COVE WIM SITE)', [T, C]),
    '104370': ('2023-06-05', '5 KM EAST OF EXIT 43', [T]),
    '104380': ('2023-06-05', '0.75 KM EAST OF EXIT 44', [T]),
    '104385': ('2023-06-05', '7 KM EAST OF EXIT 45', []),
    '105010': ('2025-05-22', 'PERMANENT COUNTER (PORT HASTINGS)', [C, T]),
    '105015': ('2023-08-08', '0.25 KM EAST OF MACINTYRE MOUNTAIN RD', [W]),
    '105020': ('2023-06-28', '1.5 KM EAST OF GLENDALE', [J, W]),
    '252015': ('2023-07-28', '2 KM NORTH OF SKYE GLEN CROSS RD', []),
    '252020': ('2023-06-20', '1.25 KM SOUTH OF TK 19', [M]),
    '344010': ('2025-09-09', 'RTE 344 - JUST NORTH OF MULGRAVE TOWN LINE', [T]),
    '344015': ('2025-09-25', '3.2 KM SOUTH OF MULGRAVE TOWN LINE', [T]),
    '344020': ('2023-06-13', '4 KM NORTH OF MIDDLETOWN RD', [T]),
}

# Secondary Roads, printed pages 47, 48 and 78. Date, location, AADT
# (both or positive/negative), truck percentages in the same order.
# Positive is east or north. Anchor to a surveyed endpoint in EPSG:2961.
# The final sign gives the positive direction from that end.
SECONDARY = {
    'INV438': ('2025-10-07', 'Big Brook Road', 'north of Cenotaph', [60], [5], (635560, 5065667), 1),
    'INV459': ('2024-10-03', 'East Street', '100 m north of 19', [140], [4], (615026, 5096455), 1),
    'INV411': ('2024-10-03', 'River Denys Road', '100 m east of 19', [290], [2], (617136, 5081411), 1),
    'INV401': ('2020-06-22', 'Long Stretch Road', 'east of 105', [190], [None], (626374, 5058114), 1),
    'INV609': ('2017-08-28', 'Mabou Harbour Road', '150 m west of 19', [490, 500], [3, 3], (624331, 5103283), -1),
    'INV9064': ('2020-07-20', 'Granville Street', '200 m south of 4', [580, 670], [3, 2], (627368, 5053305), -1),
    'RIC493': ('2018-08-22', 'Henry Paint Street', 'west of Industrial Park', [410, 410], [10, 11], (628405, 5051553), -1),
    'RIC447': ('2025-10-07', 'Evanston Road', 'north of 104', [260], [3], (638985, 5052887), 1),
    'RIC453': ('2020-08-12', 'County Line Road', 'between 4 and West Bay', [471], [None], (637708, 5058679), 1),
}

# Along the section line from the described start, in metres. Use the
# Industrial Park junction, Old Barberton, and midpoints between stations.
CUTS = {4110: 2085, 4115: 4200, 19030: 3400, 19035: 5680}


def survey(rows, key, section):
    date, location, _ = PRIMARY[key]
    selected = {}
    for row in rows:
        if int(row['section_id']) != int(key.rstrip('a')) or row['date'][:10] != date:
            continue
        if re.sub(r' \([NSEW]B\)', '', row['description']) != location:
            continue
        assert row['section_description'] == section['sect_desc'], key
        length = float(section['sectkm_dat'])
        assert (not length and key == '104330') or length == float(row['section_length']), key
        direction = row.get('direction', '')
        pair = (int(row['aadt']), int(row['ptrucks']) if 'ptrucks' in row else None)
        assert direction not in selected or selected[direction] == pair, key
        selected[direction] = pair
    # Reject both-plus-directions, partial pairs and conflicting records.
    assert set(selected) in (set('EW'), set('NS'), {''}), (key, selected)
    counts, trucks = zip(*(selected[d] for d in sorted(selected)))
    return dict(date=date, location=location, counts=counts, trucks=trucks)


def sections(file, bounds):
    project = Transformer.from_crs(4326, 2961, always_xy=True).transform
    result = {}
    for feature in json.loads(file.read_text())['features']:
        p = feature['properties']
        line = geo.transform(geo.geometry.shape(feature['geometry']), project, interleaved=False)
        if not any(line.intersects(b) for b in bounds):
            continue
        key = int(p['section_id']), p.get('dir') or ''
        assert key not in result, key
        result[key] = (line, p)
    assert {k for k, _ in result} == {int(k.rstrip('a')) for k in PRIMARY}
    assert {k for k, d in result if d} == {105010}
    for (k, d), (line, p) in result.items():
        if d:
            continue
        # 105's section length includes the longer of its two forks once.
        length = line.length + (result[k, 'NB'][0].length if k == 105010 else 0)
        assert abs(length - (float(p['sectkm_dat']) or 8.13)*1000) < 150, k
    return result


def route_runs(road, line, area, lines):
    name = road['name']
    match = re.fullmatch(r'Highway (\d+)(?: (NB|SB))?', name or '')
    if match:
        route, branch = int(match[1]), match[2] or ''
    elif name in ('Reeves Street', 'Main Street'):
        route, branch = (4 if name == 'Reeves Street' else 344), ''
    else:
        return []
    # The two short Reeves slips carry turning traffic, not through traffic.
    if name == 'Reeves Street' and road['id'] in (237, 239):
        return []
    candidates = [(k, g) for (k, d), (g, _) in lines.items()
                  if k//1000 == route and d == branch and g.distance(line) < 12]
    if not candidates:
        return []
    # One nearest section per interval, even on a bridge or near a fork.
    metres = np.arange(0, line.length, 5)
    samples = geo.line_interpolate_point(line, (metres + np.minimum(metres+5, line.length))/2)
    distances = np.array([geo.distance(g, samples) for _, g in candidates])
    closest = distances.argmin(axis=0)
    # The census line follows only the northbound leg of the 19 fork.
    fork = route == 19 and line.length < 70 and line.distance(geo.Point(624284, 5056129)) < 2
    assert distances.min(axis=0).max() < (30 if fork else 12), (area, road['id'], name)
    # Direction along the game line was checked against the section endpoints.
    # 344 runs north, including Mulgrave's Main Street which was drawn south.
    sign = -1 if name == 'Main Street' or branch == 'SB' else 1
    if route == 104 and line.coords[-1][0] < line.coords[0][0]:
        sign = -1
    only = bool(branch) or fork
    if fork:
        sign = 1 if line.coords[-1][1] > line.coords[0][1] else -1
    if route == 4 and line.distance(geo.Point(624478, 5055938)) < 2 and line.length < 150:
        only = True
        sign = 1 if line.coords[-1][0] > line.coords[0][0] else -1
    result = []
    for i, (k, g) in enumerate(candidates):
        positions = np.flatnonzero(closest == i)
        if not len(positions):
            continue
        assert positions[-1] - positions[0] + 1 == len(positions)
        start, end = positions[0], positions[-1]+1
        idx = start
        if k in CUTS:
            assert len(g.geoms) == 1
            along = geo.line_locate_point(g.geoms[0], samples[start:end])
            assert np.all(np.diff(along) >= 0), (area, road['id'], 'check direction before splitting')
            idx += int(np.count_nonzero(along < CUTS[k]))
        for lo, hi, key in [(start, idx, str(k)), (idx, end, str(k)+'a' if k in CUTS else str(k))]:
            if lo < hi:
                result.append([int(metres[lo]), key, sign, area in PRIMARY[key][2], only])
    return sorted(result)


def make_map(area, manifest, roads, lines):
    entries = {}
    e, n = manifest['village']
    for road in roads:
        if road['kind'] not in (1, 2, 3) or not road['name']:
            continue
        line = geo.LineString(road['pts'])
        runs = route_runs(road, line, area, lines)
        for key, (_, name, _, _, _, anchor, sign) in SECONDARY.items():
            if road['name'] != name or line.length < 250:
                continue
            for end in (0, -1):
                if geo.Point(line.coords[end]).distance(geo.Point(anchor)) > 2:
                    continue
                assert not runs
                # Keep a short approach. Beyond that the same road is an estimate.
                span = line.length if key == 'RIC453' else min(500, line.length)
                direction = sign if end == 0 else -sign
                local = (end == 0 or span == line.length) and not (key == 'RIC453' and area == T)
                runs = [[0, key, direction, local, False]]
                if span < line.length:
                    runs.append([span if end == 0 else round(line.length-span, 2), key, direction, end != 0, False])
        if runs:
            ends = [[round(x-e, 1), round(n-y, 1)] for x, y in (line.coords[0], line.coords[-1])]
            entries[road['id']] = dict(name=road['name'], ends=ends, length=round(line.length, 2),
                                       runs=[dict(start=s, source=k, positive=d, local=m, oneWay=o)
                                             for s, k, d, m, o in runs])
    return entries


def build(root):
    paths = {a: root / ('terrain' if a == M else 'areas/'+a) for a in AREAS}
    manifests = {a: json.loads((p/'manifest.json').read_text()) for a, p in paths.items()}
    bounds = [geo.box(*m[key]) for m in manifests.values() for key in ('mid', 'playableExtension') if m.get(key)]
    lines = sections(root/'lines.json', bounds)
    rows = json.loads((root/'counts.json').read_text())
    stations = {k: survey(rows, k, lines[int(k.rstrip('a')), ''][1]) for k in PRIMARY}
    for k, (date, name, loc, counts, trucks, _, _) in SECONDARY.items():
        stations[k] = dict(date=date, location=name+' '+loc, counts=counts, trucks=trucks)
    maps = {}
    for a, p in paths.items():
        data = json.loads((p/'roads.json').read_text())
        assert data['crs'] == manifests[a]['crs'] == 'EPSG:2961'
        maps[a] = make_map(a, manifests[a], data['roads'], lines)
    used = {run['source'] for roads in maps.values() for r in roads.values() for run in r['runs']}
    assert used == stations.keys(), stations.keys()-used
    return dict(stations=stations, maps=maps)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scratch', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    data = json.dumps(build(args.scratch), separators=(',', ':'))
    args.output.write_text(data.replace('},"', '},\n"')+'\n')
