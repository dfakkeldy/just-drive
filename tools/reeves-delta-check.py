#!/usr/bin/env python3
"""Check Reeves Street on the old land or the complete delta."""
import argparse
import importlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import sys
from unittest.mock import MagicMock, patch as mock_patch

patch = importlib.import_module('reeves-delta.patch')
roadside = importlib.import_module('reeves-delta.roadside')
ROOT = Path(__file__).resolve().parents[1]


def check_tree_rule():
    from dashcam_corrections import correct_road_widths
    # Field uses NumPy only. The raster imports need GDAL on a bake host.
    os.environ['MMM_AREA'] = 'mabou'
    try:
        import osgeo
    except ImportError:
        sys.modules['osgeo'] = MagicMock()
    trees = importlib.import_module('28_bake_trees')
    road = dict(id=1, name='Test', pts=[[0, 0], [20, 0], [120, 0]],
                kind=1, bridge=False, halfWidth=3)
    rule = dict(name='Test', area='test', line=[[50, 0], [60, 0], [90, 0]],
                halfWidth=5, taper=20)
    split = correct_road_widths([road], 'test', {'streets': [rule]})
    reverse = dict(rule, line=rule['line'][::-1])
    assert correct_road_widths([road], 'test', {'streets': [reverse]}) == split
    assert len(split) > 5 and all(r['correction'] == 'width:Test' for r in split)
    assert split[0]['pts'] == [[0, 0], [20, 0], [30., 0.]]
    assert split[-1]['pts'] == [[110., 0.], [120, 0]]
    whole = dict(rule, name='Whole', line=[[0, 0], [60, 1], [120, 0]], halfWidth=3)
    full = correct_road_widths([dict(road, name='Whole')], 'test', {'streets': [whole]})
    assert len(full) == 1
    cases = [(road, .7), (dict(road, correction='other'), .7),
             (split[0], .7), (split[-1], .7), (full[0], 2.)]
    cases.append((dict(full[0], pts=whole['line'][::-1]), 2.))
    cases.extend((part, 2.) for part in split[1:-1])
    with mock_patch.dict(trees.WIDTHS, streets=[rule, whole]):
        for part, margin in cases:
            expected = part['halfWidth'] + margin
            assert trees.tree_limit(part) == expected, part
            assert (trees.tree_field([part]).a[:, 4] == expected).all(), part
    print('Tree margins passed on plain, corrected, outer, taper and surveyed roads')


def samples(pack, state):
    from PIL import Image
    with Image.open(pack / '8/144_198.r.png') as tile:
        # Nearest L8 pixels at 400 m and at the old line beside it.
        pair = tile.getpixel((125, 57)), tile.getpixel((124, 59))
        assert pair == (((128, 151, 65), (150, 151, 65)) if state == 'after'
                        else ((106, 72, 1), (129, 72, 1))), pair
    with Image.open(pack / '8/141_195.r.png') as tile:
        assert tile.getpixel((187, 201)) == (126, 72, 1)
    print(state, pair)


def check_trees(pack, stage=None):
    import numpy as np
    from shapely import LineString, box, distance, points

    trees = importlib.import_module('28_bake_trees')
    manifest = json.loads((pack / 'manifest.json').read_bytes())
    info = manifest['trees']
    ox, oy = manifest['origin']
    source = stage or pack
    roads = json.loads((source / 'roads.json').read_bytes())['roads']
    # The original west piece keeps its old line and width.
    tagged = [r for r in roads if r.get('correction') == patch.TAG]
    for road in tagged:
        expected = .7 if road['id'] == 236 else 2.
        assert trees.tree_limit(road) == road['halfWidth'] + expected, road['id']
    pieces = [(LineString(r['pts']), r['halfWidth']) for r in tagged if r['id'] != 236]
    assert pieces
    changed = set()
    bands = np.zeros(4, dtype=int)
    total = 0
    for name in info['tiles']:
        rel = Path('8') / (name + '.t.bin')
        raw = (pack / rel).read_bytes()
        records = np.frombuffer(raw, dtype=trees.RECORD)
        i, j = map(int, name.split('_'))
        bounds = ox + i*256, oy - (j+1)*256, ox + (i+1)*256, oy - j*256
        tile = box(*bounds)
        near = [(line, width) for line, width in pieces if tile.distance(line) <= width + 2]
        if near:
            pts = points(bounds[0] + records['x'] / 256, bounds[3] - records['y'] / 256)
            edge = np.minimum.reduce([distance(pts, line) - width for line, width in near])
            bands += np.bincount(np.searchsorted([0, .7, 1.5, 2], edge), minlength=5)[:4]
            if (edge <= 2).any():
                assert stage, f'Tree in clear strip in {name}'
                changed.add(rel)
                expected = records[edge > 2].tobytes()
                assert expected and (stage / rel).read_bytes() == expected, name
        total += len(records)
    assert total == info['count']
    if stage:
        assert {p.relative_to(stage) for p in stage.rglob('*.t.bin')} == changed
        after = json.loads((stage / 'manifest-patch.json').read_bytes())['trees']
        assert after == dict(info, count=total - int(bands.sum())), 'Wrong tree manifest'
        assert bands.sum() == 107
        print('Trees removed by edge distance', bands, 'total', bands.sum())


def check_pavement(pack, stage=None):
    import numpy as np
    from shapely import LineString, box, distance, points
    from paved import tile_bounds

    old = {r['id']: r for r in json.loads((pack / 'roads.json').read_bytes())['roads']}
    roads = json.loads(((stage or pack) / 'roads.json').read_bytes())['roads']
    lines = [(LineString(r['pts']), r['halfWidth']) for r in roads
             if r.get('correction') == patch.TAG or r != old.get(r['id'])]
    assert lines
    index = json.loads((pack / 'paved/index.json').read_bytes())
    added = roadside.read(roadside.PINS)['addedCells']
    cuts, removed, kept = {}, set(), set()
    for name in index['tiles']:
        bounds = tile_bounds(name, index['origin'])
        near = [(line, width) for line, width in lines if box(*bounds).distance(line) <= width + 3]
        if not near:
            continue
        rel = Path('paved') / name
        before = np.fromfile(pack / rel, np.uint8).reshape(128, 128)
        rows, cols = before.nonzero()
        x, y = bounds[0] + 2 * cols + 1, bounds[3] - 2 * rows - 1
        centres = points(x, y)
        edge = np.minimum.reduce([distance(centres, line) - width for line, width in near])
        inside = edge < 0
        if inside.any():
            assert stage, f'Pavement inside road in {name}'
            expected = before.copy()
            expected[rows[inside], cols[inside]] = 0
            expected.flat[added[name]] = 1
            expected.flat[roadside.read(roadside.PINS)['removedCells'].get(name, [])] = 0
            assert (stage / rel).read_bytes() == expected.tobytes(), name
            cuts[name] = (int((edge < -.1).sum()), int(inside.sum()))
        removed.update(zip(x[inside], y[inside]))
        border = (~inside) & (edge < 3)
        kept.update(zip(x[border], y[border]))
    if not stage:
        return
    assert {p.name for p in (stage / 'paved').iterdir()} == cuts.keys() | added.keys()
    assert cuts == {'143_197.r8': (8, 11), '144_197.r8': (20, 20),
                    '144_198.r8': (154, 159), '145_198.r8': (47, 48)}, cuts
    # Each connected cut must still have a neighbouring lot cell touching
    # the road or within half a metre. Include neighbours across tile seams.
    gaps = []
    while removed:
        group = [removed.pop()]
        neighbours = set()
        for x, y in group:
            for i in (-2, 0, 2):
                for j in (-2, 0, 2):
                    pt = x + i, y + j
                    if pt in removed:
                        removed.remove(pt)
                        group.append(pt)
                    if pt in kept:
                        neighbours.add(pt)
        assert neighbours, group[0]
        cells = [box(x-1, y-1, x+1, y+1) for x, y in neighbours]
        gap = min(distance(cells, line).min() - width for line, width in lines)
        assert gap <= .5, (group[0], gap)
        gaps.append(max(0., float(gap)))
    print('Pavement cuts (>10 cm, total)', cuts, 'contact gaps (m)', gaps)


def check_foundations(pack, stage=None):
    # Run the game's loader against both source texts and the stale pairing.
    original = next(f['before'] for f in json.loads(patch.RECEIPT.read_bytes())['files']
                    if f['file'].endswith('/buildings.json'))
    subprocess.run(['node', '--input-type=module', '-', str(pack.resolve()),
                    str((stage or pack).resolve()), original],
                   cwd=ROOT / 'web', check=True, text=True, input="""
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSync} from 'esbuild';
const bundle = buildSync({entryPoints:['src/buildings.ts'], bundle:true, write:false, format:'esm'});
const {applyBuildingFoundations} = await import('data:text/javascript;base64,' +
    Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const [before, after, original] = process.argv.slice(2);
const read = (dir, name) => readFileSync(dir + '/' + name + '.json', 'utf8');
const old = JSON.parse(read(before, 'building-foundations'));
const fresh = JSON.parse(read(after, 'building-foundations'));
assert.equal(read(after, 'building-foundations'),
    read(before, 'building-foundations').replace(old.source, fresh.source));
async function ids(dir, companion) {
    const source = read(dir, 'buildings');
    const {buildings} = JSON.parse(source);
    await applyBuildingFoundations(buildings, source, companion);
    return buildings.filter(b => b.foundationGround !== undefined).map(b => b.id);
}
const live = await ids(before, old);
assert.equal(live.length, 2623);
assert.deepEqual(await ids(after, fresh), live);
assert.deepEqual(await ids(after, {...old, source: original}), []);
console.log('Matching foundation ids:', live.length, 'stale: 0');
""")


def check_cemeteries(pack, stage=None):
    """The cemetery file names the road file it was made from. Only that hash may change."""
    stage = stage or pack
    old, new = (json.loads((folder / 'cemeteries.json').read_bytes()) for folder in (pack, stage))
    assert new['roadsSha256'] == patch.C.sha((stage / 'roads.json').read_bytes()), 'Stale cemetery road hash'
    assert dict(old, roadsSha256='') == dict(new, roadsSha256='') and len(new['cemeteries']) == 15
    print('Cemeteries kept', len(new['cemeteries']))


def check_cemetery_rule(pack):
    """A road through a cemetery, or a changed row, must stop the build."""
    from copy import deepcopy
    data, network = (json.loads((pack / name).read_bytes()) for name in ('cemeteries.json', 'roads.json'))
    roads = network['roads']
    row = next(c for c in data['cemeteries'] if c['road'])
    hit = deepcopy(next(r for r in roads if r['id'] == row['road']['id']))
    hit.update(id=999999, name='Test Road', pts=[[p[0] + 1, p[1] + 1] for p in row['ring'][:2]])
    changed = deepcopy(data)
    next(c for c in changed['cemeteries'] if c['id'] == row['id'])['road']['distance'] += .01
    for table, network in ((data, roads + [hit]), (changed, roads)):
        try:
            patch.cemeteries(table, roads, network, b'')
        except ValueError as error:
            assert row['id'] in str(error), error
        else:
            raise AssertionError('A moved cemetery passed')


def round_trip(baked, receipt, delta):
    from shutil import copyfile
    patch.C.verify_delta(delta, receipt)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        land, stage = root / 'land', root / 'stage'
        files = [e['file'] for e in receipt['files']]
        manifest = patch.PACK + '/manifest.json'
        for rel in files + [manifest]:
            (land / rel).parent.mkdir(parents=True, exist_ok=True)
            copyfile(baked / rel, land / rel)
        for rel in files + ['hashes.json', patch.PACK + '/manifest-patch.json']:
            (stage / rel).parent.mkdir(parents=True, exist_ok=True)
            copyfile(delta / rel, stage / rel)
        assert patch.verify(land, receipt, later=()) == 'before'
        tile = next(f for f in files if f.endswith('.r8'))
        copyfile(stage / tile, land / tile)
        try:
            patch.verify(land, receipt, later=())
        except ValueError as error:
            assert 'Mixed Reeves' in str(error)
        else:
            raise AssertionError('Accepted a mixed install')
        copyfile(baked / tile, land / tile)
        patch.C.install(stage, land, receipt_path=patch.RECEIPT, later=())
        assert patch.verify(land, receipt, later=()) == 'after'
        patch.C.rollback(stage, land, receipt_path=patch.RECEIPT, later=())
        assert all((land / f).read_bytes() == (baked / f).read_bytes() for f in files + [manifest])
        print('Mixed land refused and rollback restored every byte')


def check_roadside(pack):
    import numpy as np
    import shapely as g
    from paved import tile_bounds
    from unittest import TestCase
    line = roadside.survey()
    receipt = roadside.read(roadside.PINS)
    roads = roadside.read(pack / 'roads.json')['roads']
    buildings = roadside.read(pack / 'buildings.json')['buildings']
    roadside.check_base(pack.parent.parent)
    with tempfile.TemporaryDirectory() as tmp:
        copy = Path(tmp) / patch.PACK
        (copy / 'paved').mkdir(parents=True)
        for name in ('manifest.json', 'paved/index.json'):
            (copy / name).write_bytes((pack / name).read_bytes())
        for file, key in [('manifest.json', 'origin'), ('manifest.json', 'paved'), ('paved/index.json', 'tiles')]:
            doc = roadside.read(pack / file)
            if key == 'origin':
                doc[key][0] += 2
            elif key == 'paved':
                doc[key]['tiles'] -= 1
            else:
                doc[key].remove('143_197.r8')
            (copy / file).write_text(json.dumps(doc))
            with TestCase().assertRaisesRegex(ValueError, 'manifest lattice'):
                roadside.check_base(Path(tmp))
            (copy / file).write_bytes((pack / file).read_bytes())
    blocked = roadside.barriers(roads, buildings)
    polygons = roadside.read(roadside.HERE / 'roadside.json')
    removal = g.Polygon(polygons.pop('remove'))
    service = g.Polygon(polygons['service'])
    lots = g.unary_union([g.Polygon(v) for v in polygons.values()])
    drive = roadside.barriers(roads, buildings, service=True)
    runs = roadside.read(ROOT / 'web/src/sidewalks-data.json')['runs']

    def check_centres(points):
        s, d = roadside.local(line, points)
        track = g.intersects_xy(service, s, d)
        assert not drive.query(points, predicate='intersects').size, 'road, slab or building'
        assert not blocked.query(g.points(g.get_coordinates(points)[~track]), predicate='intersects').size, 'road'
        assert not ((s < 340) & ~track).any(), 'hall lawn'
        assert not (((s >= 600) & (s <= 650) & (d > 0)) | ((s < 350) & (d < 0))).any(), 'park or verge'
        assert g.intersects_xy(lots, s, d).all(), 'outside lot'

    def check_mouth(row, polygon):
        run = runs[row[0]]
        stations, _ = roadside.local(line, g.points(polygon.exterior.coords))
        for kind in ('gaps', 'flush'):
            for lo, hi in run[kind]:
                if stations.max() > lo and stations.min() < hi:
                    assert kind == 'flush' and not (row[12] or row[23] or row[2]), 'blocked mouth'

    # Coverage is separate from clearance. A missing mouth must not pass by default.
    assert runs[4]['flush'] == [[341,355],[468,476],[523,535],[579,591]]
    assert runs[5]['flush'] == [[165,179],[460,471],[472,483],[529,537],[656,667],[726,735]]

    def coverage(plan):
        for index, run in enumerate(runs):
            if not run.get('flush'):
                continue
            spans = sorted((line.project(g.Point(r[4:6])), line.project(g.Point(r[15:17])))
                           for r in plan if r[0] == index and not (r[2] or r[12] or r[23]))
            for start, end in run['flush']:
                cursor = start
                for a, b in spans:
                    if a <= cursor + .001:
                        cursor = max(cursor, b)
                assert cursor >= end, f'Missing apron on {run["id"]} at {start}'

    for plan in roadside.read(roadside.HERE / 'sidewalks/plan-pointtupper.json')['plans']:
        rows = plan['pieces']
        coverage(rows)
        ne = [r for r in rows if r[0] == 4]
        gaps = [(line.project(g.Point(a[15:17])), line.project(g.Point(b[4:6])))
                for a, b in zip(ne, ne[1:]) if a[24]+.01 < b[13]]
        assert [(round(a), round(b)) for a, b in gaps if 600 < a < 700] == [(626, 636)]
        with TestCase().assertRaisesRegex(AssertionError, 'Missing apron'):
            coverage([r for r in rows if not (r[0] == 4 and 340 < line.project(g.Point(r[4:6])) < 355)])

    for row, polygon in roadside.slabs():
        if row[3] == 1530:
            check_mouth(row, polygon)
            if runs[row[0]]['id'] == 'reeves-ne' and 341 < line.project(polygon.centroid) < 355:
                apron = row, polygon
    origin = roadside.read(pack / 'paved/index.json')['origin']
    assert sum(map(len, receipt['removedCells'].values())) == 14
    for name, indices in receipt['addedCells'].items():
        x, _, _, y = tile_bounds(name, origin)
        check_centres(g.points([(x + i%128*2 + 1, y - i//128*2 - 1) for i in indices]))
        tile = np.fromfile(pack / 'paved' / name, np.uint8)
        assert (tile[indices] == 1).all()
        tile[indices] = 0
        removed = receipt['removedCells'].get(name, [])
        if removed:
            gone = g.points([(x + i%128*2 + 1, y - i//128*2 - 1) for i in removed])
            stations, offsets = roadside.local(line, gone)
            assert g.intersects_xy(removal, stations, offsets).all()
            assert ((stations >= 435) & (stations <= 455)).all()
            assert ((offsets >= np.where(stations < 445, 11, 11.6)) &
                    (offsets <= np.where(stations < 445, 14, 15))).all()
            assert not tile[removed].any()
            tile[removed] = 1
        entry = next(e for e in receipt['files'] if e['file'].endswith('/'+name))
        assert patch.C.sha(tile.tobytes()) == entry['before'], name
    bad, polygon = apron
    bad = bad.copy()
    bad[12] = .15
    with TestCase().assertRaisesRegex(AssertionError, 'blocked mouth'):
        check_mouth(bad, polygon)
    with TestCase().assertRaisesRegex(AssertionError, 'road, slab or building'):
        check_centres([line.interpolate(380)])
    with TestCase().assertRaisesRegex(AssertionError, 'hall lawn'):
        check_centres([g.Point(628270, 5052713)])
    print('Roadside centres and mouths passed. Rejected raised apron, road cell and hall lawn cell.')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    parser.add_argument('--delta', type=Path)
    args = parser.parse_args()
    receipt = json.loads(patch.RECEIPT.read_bytes())
    patch.C.validate_receipt(receipt)
    assert receipt['pavedLattice']
    assert receipt['manifestKeys'] == ['props', 'trees']
    assert all(e['before'] and e['sha256'] and e['before'] != e['sha256'] for e in receipt['files'])
    names = {Path(e['file']).relative_to(patch.PACK) for e in receipt['files']}
    tiles = names - {Path(n + '.json') for n in ('roads', 'props', 'buildings', 'building-foundations', 'cemeteries', 'sidewalks-low', 'sidewalks-desktop')}
    tiles -= {Path('bridge-decks.bin')}
    assert len(tiles) == len(names) - 8
    trees = {t for t in tiles if t.name.endswith('.t.bin')}
    assert len(trees) == 8 and all(t.parent == Path('8') for t in trees)
    tiles -= trees
    paved = {t for t in tiles if t.parent == Path('paved') and t.suffix == '.r8'}
    assert {t.name for t in paved} == set(roadside.read(roadside.PINS)['addedCells'])
    tiles -= paved
    assert len(tiles) == 18 and all(t.name.endswith('.r.png') for t in tiles)
    assert {str(t.parent) for t in tiles} == set('5678')
    assert Path('8/142_196.t.bin') not in trees
    assert receipt['beforeManifest']['trees']['count'] - receipt['afterManifest']['trees']['count'] == 107
    check_tree_rule()
    if not args.delta and args.land_root == ROOT / 'data/baked' and not (args.land_root / patch.PACK).exists():
        print('No baked land. Checked tree rules and receipt only.')
        return
    state = patch.verify(args.land_root, receipt)
    pack = args.land_root / patch.PACK
    samples(pack, state)
    if args.delta:
        check_pavement(pack, args.delta / patch.PACK)
        check_foundations(pack, args.delta / patch.PACK)
        check_trees(pack, args.delta / patch.PACK)
        check_cemeteries(pack, args.delta / patch.PACK)
        check_cemetery_rule(pack)
        round_trip(args.land_root, receipt, args.delta)
    if state == 'after':
        check_foundations(pack)
        check_trees(pack)
        check_cemeteries(pack)
        check_pavement(pack)
        check_roadside(pack)
        props = json.loads((pack / 'props.json').read_bytes())
        plan = json.loads((patch.HERE / 'sidewalks/plan-pointtupper.json').read_bytes())
        for quality in plan['plans']:
            assert all(props['poles'][m['index']]['road'] != 1530 for m in quality['poleMoves'])
            assert [gap for gap in quality['skipped'] if not gap['reason'].startswith('road-')] == [
                dict(run='reeves-ne', reason='short-section', metres=1.1468411794385815)]
        poles = {(p['road'], p['n']) for p in props['poles']}
        assert len(poles) == len(props['poles'])
        assert {n for road, n in poles if road == 1530} == set(range(18))
        # Two guessed poles stand too near real ones: the first on Sydney Road and the last on the old west piece.
        assert (260, 0) not in poles and (236, 16) not in poles
        assert all((d['road'], d['n']) in poles for d in props['serviceDrops'])


if __name__ == '__main__':
    main()
