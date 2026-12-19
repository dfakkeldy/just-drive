#!/usr/bin/env python3
"""Check Reeves Street on the old land or the complete delta."""
import argparse
import importlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

patch = importlib.import_module('reeves-delta.patch')
ROOT = Path(__file__).resolve().parents[1]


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

    os.environ['MMM_AREA'] = patch.AREA
    trees = importlib.import_module('28_bake_trees')
    info = json.loads((pack / 'manifest.json').read_bytes())['trees']
    source = stage or pack
    roads = json.loads((source / 'roads.json').read_bytes())['roads']
    pieces = [(LineString(r['pts']), r['halfWidth']) for r in roads
              if r.get('correction') == patch.TAG]
    assert pieces
    changed = set()
    bands = np.zeros(4, dtype=int)
    total = 0
    for name in info['tiles']:
        rel = Path('8') / (name + '.t.bin')
        raw = (pack / rel).read_bytes()
        records = np.frombuffer(raw, dtype=trees.RECORD)
        bounds = trees.f.corridor.bounds(8, *map(int, name.split('_')))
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
        print('Trees removed by edge distance', bands, 'total', bands.sum())


def check_foundations(pack, stage):
    # Run the game's loader against both source texts and the stale pairing.
    subprocess.run(['node', '--input-type=module', '-', str(pack.resolve()), str(stage.resolve())],
                   cwd=ROOT / 'web', check=True, text=True, input="""
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildSync} from 'esbuild';
const bundle = buildSync({entryPoints:['src/buildings.ts'], bundle:true, write:false, format:'esm'});
const {applyBuildingFoundations} = await import('data:text/javascript;base64,' +
    Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const [before, after] = process.argv.slice(2);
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
assert.ok(live.length > 0);
assert.deepEqual(await ids(after, fresh), live);
assert.deepEqual(await ids(after, old), []);
console.log('Matching foundation ids:', live.length, 'stale: 0');
""")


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
        copyfile(stage / files[0], land / files[0])
        try:
            patch.verify(land, receipt)
        except ValueError as error:
            assert 'Mixed Reeves' in str(error)
        else:
            raise AssertionError('Accepted a mixed install')
        copyfile(baked / files[0], land / files[0])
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
    assert receipt['manifestKeys'] == ['props', 'trees']
    assert all(e['before'] and e['sha256'] and e['before'] != e['sha256'] for e in receipt['files'])
    names = {Path(e['file']).relative_to(patch.PACK) for e in receipt['files']}
    tiles = names - {Path(n + '.json') for n in ('roads', 'props', 'buildings', 'building-foundations', 'sidewalks-low', 'sidewalks-desktop')}
    assert len(tiles) == len(names) - 6
    trees = {t for t in tiles if t.name.endswith('.t.bin')}
    assert trees and all(t.parent == Path('8') for t in trees)
    tiles -= trees
    assert all(t.name.endswith('.r.png') for t in tiles)
    assert {str(t.parent) for t in tiles} == set('5678')
    state = patch.verify(args.land_root, receipt)
    pack = args.land_root / patch.PACK
    samples(pack, state)
    if args.delta:
        check_foundations(pack, args.delta / patch.PACK)
        check_trees(pack, args.delta / patch.PACK)
        round_trip(args.land_root, receipt, args.delta)
    if state == 'after':
        check_trees(pack)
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
