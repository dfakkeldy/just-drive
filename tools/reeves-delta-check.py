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
            assert (stage / rel).read_bytes() == expected.tobytes(), name
            cuts[name] = (int((edge < -.1).sum()), int(inside.sum()))
        removed.update(zip(x[inside], y[inside]))
        border = (~inside) & (edge < 3)
        kept.update(zip(x[border], y[border]))
    if not stage:
        return
    assert {p.name for p in (stage / 'paved').iterdir()} == cuts.keys()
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
        assert patch.verify(land, receipt) == 'before'
        tile = next(f for f in files if f.endswith('.r8'))
        copyfile(stage / tile, land / tile)
        try:
            patch.verify(land, receipt)
        except ValueError as error:
            assert 'Mixed Reeves' in str(error)
        else:
            raise AssertionError('Accepted a mixed install')
        copyfile(baked / tile, land / tile)
        patch.C.install(stage, land, receipt_path=patch.RECEIPT, later=())
        assert patch.verify(land, receipt) == 'after'
        patch.C.rollback(stage, land, receipt_path=patch.RECEIPT, later=())
        assert all((land / f).read_bytes() == (baked / f).read_bytes() for f in files + [manifest])
        print('Mixed land refused and rollback restored every byte')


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
    assert len(paved) == 4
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
        props = json.loads((pack / 'props.json').read_bytes())
        plan = json.loads((patch.HERE / 'sidewalks/plan-pointtupper.json').read_bytes())
        for quality in plan['plans']:
            assert all(props['poles'][m['index']]['road'] != 1530 for m in quality['poleMoves'])
            assert all(gap['reason'].startswith('road-') for gap in quality['skipped'])
        poles = {(p['road'], p['n']) for p in props['poles']}
        assert len(poles) == len(props['poles'])
        assert {n for road, n in poles if road == 1530} == set(range(18))
        # Two guessed poles stand too near real ones: the first on Sydney Road and the last on the old west piece.
        assert (260, 0) not in poles and (236, 16) not in poles
        assert all((d['road'], d['n']) in poles for d in props['serviceDrops'])


if __name__ == '__main__':
    main()
