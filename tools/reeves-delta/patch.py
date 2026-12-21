#!/usr/bin/env python3
"""Stage the Reeves Street road fields and power lines."""
import argparse
import importlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
RECEIPT = HERE / 'hashes.json'
LATER_RECEIPTS = (HERE.parent / 'granville-green-track-delta/hashes.json',)
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parents[1] / 'pipeline'))
C = importlib.import_module('cleveland-delta.patch')
AREA, PACK = C.AREA_ID, C.PACK
TAG = 'width:Reeves Street'


def segments(roads):
    return {(tuple(a), tuple(b), r['halfWidth'], r.get('pavement'))
            for r in roads for a, b in zip(r['pts'], r['pts'][1:])}


def fields(src, out, manifest, old, data):
    import numpy as np
    from osgeo import gdal
    from shapely import LineString, STRtree, box, points

    f = importlib.import_module('25_bake_road_fields')
    field = f.Field(f.bridge_network(data))
    changes = segments(old) ^ segments(data['roads'])
    tree = STRtree([LineString([a, b]) for a, b, _, _ in changes])
    for level, names in manifest['roads']['levels'].items():
        step = f.b.res(int(level))
        radius = 12.7 + step / 2
        for name in names:
            bounds = f.corridor.bounds(int(level), *map(int, name.split('_')))
            if not tree.query(box(*bounds), 'dwithin', distance=radius).size:
                continue
            xs = bounds[0] + np.arange(257) * float(step)
            ys = bounds[3] - np.arange(257) * float(step)
            grid = points(*np.meshgrid(xs, ys)).ravel()
            hits, _ = tree.query(grid, 'dwithin', distance=radius)
            rel = Path(level) / (name + '.r.png')
            rgb = gdal.Open(str(src / rel)).ReadAsArray()
            rows, cols = np.unravel_index(np.unique(hits), rgb.shape[1:])
            fresh = field.raster(xs, ys)
            if np.any(rgb[:, rows, cols] != fresh[:, rows, cols]):
                rgb[:, rows, cols] = fresh[:, rows, cols]
                (out / level).mkdir(exist_ok=True)
                f.b.write_png(str(out / rel), rgb)


def power(roads, buildings, props, manifest, styles):
    from shapely import LineString, Point
    p = importlib.import_module('29_bake_props')
    pieces = {r['id']: LineString(r['pts']) for r in roads if r.get('correction') == TAG}
    original = next(iter(pieces))

    def nearest(item):
        point = Point(item['x'], item['y'])
        return min(pieces, key=lambda rid: point.distance(pieces[rid]))

    for building in buildings:
        for part in (building, building.get('site', {})):
            if part.get('nearRoad') == original:
                part['nearRoad'] = nearest(part)
    for pole in props['poles']:
        if pole['road'] == original:
            pole['road'] = nearest(pole)

    view = p.props_view([dict(r) for r in roads], p.AREA.props_driveways)
    net = p.Network(view)
    safe = p.prop_safety(manifest['mid'], view, buildings, net)
    poles = p.observed_street_poles(view, props['poles'], AREA, safe)
    if len({(q['road'], q['n']) for q in poles}) != len(poles):
        raise ValueError('Duplicate pole id')
    drops = p.service_drops(net, poles, buildings, AREA, styles)
    props.update(poles=poles, serviceDrops=drops)
    return dict(manifest['props'], poles=len(poles), serviceDrops=len(drops))


def trim_trees(src, out, info, roads):
    import numpy as np
    trees = importlib.import_module('28_bake_trees')
    field = trees.tree_field([r for r in roads if r.get('correction') == TAG])
    radius = field.a[:, 4].max()
    count = info['count']
    for name in info['tiles']:
        west, south, east, north = trees.f.corridor.bounds(8, *map(int, name.split('_')))
        ids = field.query(west-radius, south-radius, east+radius, north+radius)
        if not len(ids):
            continue
        rel = Path('8') / (name + '.t.bin')
        records = np.frombuffer((src / rel).read_bytes(), dtype=trees.RECORD)
        x = west + records['x'] / 256
        y = north - records['y'] / 256
        keep = np.ones(len(records), dtype=bool)
        for n in ids:
            keep &= field.d2(x, y, n) > field.a[n, 4] ** 2
        if not keep.any():
            raise ValueError(f'Cannot remove empty tree tile {name}')
        if not keep.all():
            count -= int((~keep).sum())
            (out / '8').mkdir(exist_ok=True)
            (out / rel).write_bytes(records[keep].tobytes())
    return dict(info, count=count)


def clip_pavement(src, out, old, roads):
    """Keep the installed lot classes except centres inside changed road ribbons."""
    import numpy as np
    from shapely import LineString, box, distance, points
    import paved

    changed = [(LineString([a, b]), width)
               for a, b, width, _ in segments(roads) - segments(old)]
    index = json.loads((src / 'paved/index.json').read_bytes())
    for name in index['tiles']:
        bounds = paved.tile_bounds(name, index['origin'])
        tile = box(*bounds)
        near = [(line, width) for line, width in changed if tile.distance(line) <= width]
        if not near:
            continue
        rel = Path('paved') / name
        cells = np.fromfile(src / rel, np.uint8).reshape(paved.SIDE, paved.SIDE)
        rows, cols = cells.nonzero()
        centres = points(bounds[0] + (cols + .5) * paved.RES,
                         bounds[3] - (rows + .5) * paved.RES)
        inside = np.logical_or.reduce([distance(centres, line) < width for line, width in near])
        if inside.any():
            cells[rows[inside], cols[inside]] = 0
            if not cells.any():
                raise ValueError(f'Empty paved tile {name} needs an index change')
            (out / 'paved').mkdir(exist_ok=True)
            (out / rel).write_bytes(paved.tile_bytes(cells))
            print(name, int(inside.sum()), 'paved cells removed')


def cemeteries(data, old, roads, road_bytes):
    """Renew the road stamp after proving that no cemetery gate, wall or road link moves.

    A full bake needs the survey files of both area deltas and would lose rows. Keep the rows instead.
    """
    import math
    bake = importlib.import_module('32_bake_cemeteries')

    def on(network, row):
        ring = row['ring']
        dist, road, point, _ = bake.nearest_road(ring, network)
        name = (road.get('name') or '').strip()
        gate = min((bake.projection(point, a, b) for a, b in zip(ring, ring[1:])),
                   key=lambda q: math.dist(q, point))
        fresh = dict(id=row['id'], ring=ring, area=row['area'],
                     road=dict(id=road['id'], name=name, point=[round(v, 2) for v in point],
                               distance=round(dist, 2)) if name else None,
                     gate=dict(point=gate, heading=math.atan2(point[0] - gate[0], point[1] - gate[1])))
        bake.build_wall(fresh, network)
        return json.loads(json.dumps(fresh))

    for label, network in (('old', old), ('new', roads)):
        moved = [row['id'] for row in data['cemeteries'] if on(network, row) != row]
        if moved:
            raise ValueError(f'Cemeteries differ on the {label} roads: {moved}')
    return dict(data, roadsSha256=C.sha(road_bytes))


def bridge_decks(baked, out):
    """Bake the decks again. A deck names the roads beside it, so the old file makes the game solve one at start-up.

    The baker reads a whole checkout. Give it links to this one, with the new files laid over the installed land.
    """
    root = HERE.parents[1]
    with tempfile.TemporaryDirectory() as tmp:
        source, work = Path(tmp) / 'source', Path(tmp) / 'work'
        land = source / 'data/baked'
        pack = land / PACK
        pack.mkdir(parents=True)
        for name in ('web', 'tools', 'pipeline'):
            (source / name).symlink_to(root / name)
        (land / 'terrain').symlink_to((baked / 'terrain').resolve())
        for area in (baked / 'areas').iterdir():
            if area.name != AREA:
                (land / 'areas' / area.name).symlink_to(area.resolve())
        for item in (baked / PACK).iterdir():
            staged = out / item.name
            if item.is_dir() and staged.is_dir():
                (pack / item.name).mkdir()
                for child in item.iterdir():
                    fresh = staged / child.name
                    (pack / item.name / child.name).symlink_to((fresh if fresh.exists() else child).resolve())
            else:
                (pack / item.name).symlink_to((staged if staged.exists() else item).resolve())
        subprocess.run(['node', str(root / 'tools/bridge-decks-bake.mjs'), '--source-root', str(source),
                        '--work-root', str(work)], check=True, stdout=subprocess.DEVNULL)
        for path in sorted((work / 'data/baked').rglob('bridge-decks.bin')):
            rel = path.relative_to(work / 'data/baked')
            if rel == Path(PACK) / 'bridge-decks.bin':
                (out / 'bridge-decks.bin').write_bytes(path.read_bytes())
            elif path.read_bytes() != (baked / rel).read_bytes():
                raise ValueError(f'Another area would change its bridge decks: {rel}')


def later_receipts():
    return [json.loads(p.read_bytes()) for p in LATER_RECEIPTS if p.is_file()]


def verify(baked, receipt, later=None):
    state, details = C.land_state(baked, receipt, later=later_receipts() if later is None else later)
    if state == 'mixed':
        raise ValueError(f'Mixed Reeves Street land: {details[:5]}')
    if state == 'before':
        paving = importlib.import_module('paved-open.patch')
        inputs = json.loads(C.RECEIPT.read_bytes())['pavedArea']['inputs']
        pin = next(e for e in inputs if e['file'] == PACK + '/manifest.json' and e['lattice'])
        if paving.lattice((baked / PACK / 'manifest.json').read_bytes()) != pin['sha256']:
            raise ValueError('Wrong pavement lattice on the old land')
    return state


def build(baked, output):
    C.assert_safe_stage_output(output, baked)
    src = baked / PACK
    foundations = json.loads((src / 'building-foundations.json').read_bytes())
    if foundations['source'] != C.sha((src / 'buildings.json').read_bytes()):
        raise ValueError('Stale building foundations')
    expected = json.loads(RECEIPT.read_bytes()) if RECEIPT.exists() else None
    if expected and verify(baked, expected) != 'before':
        raise ValueError('Build needs the old land')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / 'delta'
        build_files(baked, stage, foundations, expected)
        stage.rename(output)


def build_files(baked, output, foundations, expected):
    os.environ['MMM_AREA'] = AREA
    from dashcam_corrections import correct_road_widths
    src, out = baked / PACK, output / PACK

    def read(name):
        return json.loads((src / name).read_bytes())

    manifest = read('manifest.json')
    data = read('roads.json')
    old = data['roads']
    data['roads'] = correct_road_widths(old, AREA)
    buildings = read('buildings.json')
    props = read('props.json')
    counts = power(data['roads'], buildings['buildings'], props, manifest,
                   read('building-styles.json')['styles'])
    out.mkdir(parents=True)
    (out / 'roads.json').write_bytes(C.compact_json(data).rstrip(b'\n'))
    (out / 'buildings.json').write_bytes(C.compact_json(buildings))
    (out / 'cemeteries.json').write_bytes(C.compact_json(
        cemeteries(read('cemeteries.json'), old, data['roads'], (out / 'roads.json').read_bytes())))
    # Only nearRoad changed. Keep the surveyed floor and depth rows intact.
    foundations['source'] = C.sha((out / 'buildings.json').read_bytes())
    (out / 'building-foundations.json').write_bytes(C.compact_json(foundations))
    (out / 'props.json').write_bytes(C.compact_json(props))
    fields(src, out, manifest, old, data)
    trees = trim_trees(src, out, manifest['trees'], data['roads'])
    clip_pavement(src, out, old, data['roads'])
    importlib.import_module('reeves-delta.roadside').paint(src, out, data['roads'], buildings['buildings'])
    for quality, name in [('desktop', 'packed-pointtupper.json'), ('low', 'sidewalks-low.json')]:
        dest = out / f'sidewalks-{quality}.json'
        dest.write_bytes((HERE / 'sidewalks' / name).read_bytes())
        if dest.stat().st_size > 1.02 * (src / dest.name).stat().st_size:
            raise ValueError('Sidewalk download exceeds budget')
    bridge_decks(baked, out)
    files = []
    for path in sorted(out.rglob('*')):
        if path.is_file():
            rel = path.relative_to(output).as_posix()
            files.append(dict(file=rel, before=C.sha((baked / rel).read_bytes()),
                              sha256=C.sha(path.read_bytes()), bytes=path.stat().st_size))
    receipt = dict(version=1, area=AREA, pack=PACK, manifestKeys=['props', 'trees'],
                   beforeMid=manifest['mid'], afterMid=manifest['mid'],
                   beforeManifest=dict(props=manifest['props'], trees=manifest['trees']),
                   afterManifest=dict(props=counts, trees=trees),
                   files=files, counts=dict(replaced=len(files), added=0, removed=0,
                                           totalFiles=len(files), totalBytes=sum(e['bytes'] for e in files)))
    paving = importlib.import_module('paved-open.patch')
    receipt['pavedLattice'] = paving.lattice(C.compact_json(dict(manifest, **receipt['afterManifest'])))
    C.validate_receipt(receipt)
    if expected and receipt != expected:
        raise ValueError('Rebuilt files differ from the committed hashes')
    (out / 'manifest-patch.json').write_bytes(C.compact_json(receipt['afterManifest']))
    (output / 'hashes.json').write_bytes(C.pretty_json(receipt))
    print(receipt['counts'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    build_cmd = commands.add_parser('build')
    build_cmd.add_argument('baked', type=Path)
    build_cmd.add_argument('output', type=Path)
    for name in ('verify', 'install', 'rollback'):
        cmd = commands.add_parser(name)
        cmd.add_argument('delta', type=Path, **({'nargs': '?'} if name == 'verify' else {}))
        cmd.add_argument('baked', type=Path)
    args = parser.parse_args()
    if args.command == 'build':
        return build(args.baked, args.output)
    receipt = json.loads(RECEIPT.read_bytes())
    if args.command == 'verify':
        if args.delta:
            C.verify_delta(args.delta, receipt)
        print(verify(args.baked, receipt))
    else:
        action = C.install if args.command == 'install' else C.rollback
        action(args.delta, args.baked, receipt_path=RECEIPT, later=later_receipts())


if __name__ == '__main__':
    main()
