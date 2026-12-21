"""Add asphalt to the wide street. Coordinates are station and signed offset in metres."""
import argparse
import importlib
import json
from pathlib import Path
import sys
import tempfile

import numpy as np
import shapely as geo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
patch = importlib.import_module('reeves-delta.patch')
C, PACK = patch.C, patch.PACK
PINS = HERE / 'roadside-hashes.json'


def read(path):
    return json.loads(path.read_bytes())


def survey():
    streets = read(HERE.parents[1] / 'pipeline/observed_road_widths.json')['streets']
    return geo.LineString(next(r['line'] for r in streets if r['name'] == 'Reeves Street'))


def local(line, points):
    stations = geo.line_locate_point(line, points)
    feet = geo.line_interpolate_point(line, stations)
    sign = np.where(geo.get_y(points) > geo.get_y(feet), 1, -1)
    return stations, sign * geo.distance(points, feet)


def slabs():
    for plan in read(HERE / 'sidewalks/plan-pointtupper.json')['plans']:
        for row in plan['pieces']:
            yield row, geo.Polygon([row[i:i+2] for i in (8, 19, 21, 10)])


def barriers(roads, buildings, service=False):
    # Only the two successive sections of the hall track take lot paint.
    if service:
        roads = [r for r in roads if not (r['id'] in (759, 883) and r['kind'] == 4)]
    shapes = [geo.LineString(r['pts']).buffer(r['halfWidth']) for r in roads if len(r['pts']) > 1]
    shapes += [geo.Polygon(b['footprint']) for b in buildings if b.get('footprint')]
    shapes += [shape for _, shape in slabs()]
    # Planted beds at the two gasBar tree centres. Reserve the whole 2 m cell.
    for x, y in [(628465.39, 5052620.95), (628492.12, 5052608.49)]:
        shapes.append(geo.box(x-1, y-1, x+1, y+1).buffer(2))
    return geo.STRtree(shapes)


def paint(src, out, roads, buildings):
    from paved import tile_bounds, tile_bytes
    line = survey()
    blocked = barriers(roads, buildings, service=True)
    tracks = geo.STRtree([geo.LineString(r['pts']).buffer(r['halfWidth']) for r in roads if r['id'] in (759, 883)])
    lots = {name: geo.Polygon(vertices) for name, vertices in read(HERE / 'roadside.json').items()}
    planting = lots.pop('remove')
    counts = dict.fromkeys(lots, 0)
    index = read(src / 'paved/index.json')
    changes, removed = {}, {}
    for name in index['tiles']:
        bounds = tile_bounds(name, index['origin'])
        if line.distance(geo.box(*bounds)) > 60:
            continue
        dest = out / 'paved' / name
        cells = np.fromfile(dest if dest.exists() else src / 'paved' / name, np.uint8).reshape(128, 128)
        rows, cols = np.indices(cells.shape)
        pts = geo.points(bounds[0]+2*cols+1, bounds[3]-2*rows-1)
        near = geo.dwithin(pts, line, 60)
        pts, rows, cols = pts[near], rows[near], cols[near]
        station, offset = local(line, pts)
        available = cells[rows, cols] == 0
        clear = geo.intersects_xy(planting, station, offset) & (cells[rows, cols] == 1)
        if clear.any():
            removed[name] = (128*rows[clear]+cols[clear]).tolist()
            cells[rows[clear], cols[clear]] = 0
        empty = available.copy()
        available[blocked.query(pts, predicate='intersects')[0]] = False
        track = tracks.query(pts, predicate='intersects')[0]
        for label, polygon in lots.items():
            hit = available & geo.intersects_xy(polygon, station, offset)
            if label != 'service':
                hit[track] = False
            counts[label] += int(hit.sum()) * 4
            available[hit] = False
            cells[rows[hit], cols[hit]] = 1
        added = np.flatnonzero(empty & (cells[rows, cols] == 1))
        if len(added) or clear.any():
            changes[name] = (128*rows[added]+cols[added]).tolist()
            dest.parent.mkdir(exist_ok=True)
            dest.write_bytes(tile_bytes(cells))
    print('Added m²', counts)
    if sum(map(len, removed.values())) != 14:
        raise ValueError('Unexpected number of planting cells')
    return changes, removed


def lattice(src):
    manifest = read(src / 'manifest.json')
    return dict(origin=manifest['origin'], paved=manifest['paved'], index=C.sha((src / 'paved/index.json').read_bytes()))


def check_base(baked):
    if PINS.exists() and lattice(baked / PACK) != read(PINS)['lattice']:
        raise ValueError('Wrong pavement index or manifest lattice')
    plan = read(HERE / 'sidewalks/plan.json')
    for name in ('roads.json', 'buildings.json', 'props.json'):
        digest = C.sha((baked / PACK / name).read_bytes())
        if name == 'roads.json':
            rel = f'{PACK}/{name}'
            for later in reversed(patch.later_receipts()):
                entry = next((e for e in later.get('files', ()) if e['file'] == rel), None)
                if entry and digest == entry.get('sha256') and entry.get('before') is not None:
                    digest = entry['before']
        if digest != plan['inputs'][f'data/baked/{PACK}/{name}']:
            raise ValueError(f'Wrong base for roadside update: {name}')


def build(baked, output):
    C.assert_safe_stage_output(output, baked)
    check_base(baked)
    src = baked / PACK
    manifest = read(src / 'manifest.json')
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / 'delta'
        out = stage / PACK
        out.mkdir(parents=True)
        changes, removed = paint(src, out, read(src / 'roads.json')['roads'], read(src / 'buildings.json')['buildings'])
        for q, name in [('desktop', 'packed-pointtupper.json'), ('low', 'sidewalks-low.json')]:
            (out / f'sidewalks-{q}.json').write_bytes((HERE / 'sidewalks' / name).read_bytes())
        files = [dict(file=p.relative_to(stage).as_posix(), before=C.sha((src/p.relative_to(out)).read_bytes()),
                      sha256=C.sha(p.read_bytes()), bytes=p.stat().st_size) for p in sorted(out.rglob('*')) if p.is_file()]
        neutral = dict(props=manifest['props'])
        receipt = dict(version=1, area=patch.AREA, pack=PACK, manifestKeys=['props'],
                       beforeMid=manifest['mid'], afterMid=manifest['mid'], beforeManifest=neutral,
                       afterManifest=neutral, files=files, addedCells=changes, removedCells=removed, lattice=lattice(src),
                       counts=dict(replaced=len(files), added=0, removed=0, totalFiles=len(files),
                                   totalBytes=sum(e['bytes'] for e in files)))
        C.validate_receipt(receipt)
        if PINS.exists() and receipt != read(PINS):
            raise ValueError('Roadside rebuild differs from receipt')
        (out / 'manifest-patch.json').write_bytes(C.compact_json(neutral))
        (stage / 'hashes.json').write_bytes(C.pretty_json(receipt))
        stage.rename(output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['build', 'install', 'rollback', 'verify'])
    parser.add_argument('delta', type=Path)
    parser.add_argument('baked', type=Path)
    args = parser.parse_args()
    if args.action != 'build':
        check_base(args.baked)
    if args.action == 'build':
        build(args.baked, args.delta)
    elif args.action == 'verify':
        C.verify_delta(args.delta, read(PINS))
        state, details = C.land_state(args.baked, read(PINS))
        if state == 'mixed':
            raise ValueError(details)
        if state == 'after':
            for entry in read(PINS)['files']:
                backup = args.delta / 'before' / entry['file']
                C._assert_no_symlink_path(backup)
                if not backup.is_file() or C.sha(backup.read_bytes()) != entry['before']:
                    raise ValueError(f'Missing or mismatched backup for {entry["file"]}')
        print(state)
    else:
        getattr(C, args.action)(args.delta, args.baked, receipt_path=PINS, later=())
