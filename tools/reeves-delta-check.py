#!/usr/bin/env python3
"""Check Reeves Street on the old land or the complete delta."""
import argparse
import importlib
import json
from pathlib import Path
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
    assert receipt['manifestKeys'] == ['props']
    assert all(e['before'] and e['sha256'] and e['before'] != e['sha256'] for e in receipt['files'])
    names = {Path(e['file']).relative_to(patch.PACK) for e in receipt['files']}
    tiles = names - {Path(n + '.json') for n in ('roads', 'props', 'buildings')}
    assert len(tiles) == len(names) - 3
    assert all(t.name.endswith('.r.png') for t in tiles)
    assert {str(t.parent) for t in tiles} == set('5678')
    state = patch.verify(args.land_root, receipt)
    pack = args.land_root / patch.PACK
    samples(pack, state)
    if args.delta:
        round_trip(args.land_root, receipt, args.delta)
    if state == 'after':
        props = json.loads((pack / 'props.json').read_bytes())
        poles = {(p['road'], p['n']) for p in props['poles']}
        assert len(poles) == len(props['poles'])
        assert {n for road, n in poles if road == 1530} == set(range(18))
        assert (260, 0) in poles
        assert all((d['road'], d['n']) in poles for d in props['serviceDrops'])


if __name__ == '__main__':
    main()
