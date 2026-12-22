#!/usr/bin/env python3
"""Check the Granville Green track removal (road 296 / ROADSEGID 56732) before or after install."""
import argparse
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile
from unittest.mock import MagicMock, patch as mock_patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
sys.path.insert(0, str(ROOT / 'pipeline'))
patch = importlib.import_module('granville-green-track-delta.patch')

EXPECTED_FILES = {
    Path('5/17_24.r.png'),
    Path('6/35_49.r.png'),
    Path('7/70_99.r.png'),
    Path('8/141_198.r.png'),
    Path('8/141_199.r.png'),
    Path('cemeteries.json'),
    Path('roads.json'),
}

# Granville Green lawn polygon from web/src/granville-green-data.ts (OSM way 581261046).
GRANVILLE_GREEN_LAWN = (
    (627669.7, 5052362.8),
    (627702.9, 5052386.1),
    (627716.8, 5052370.4),
    (627719.5, 5052372.7),
    (627771.1, 5052308.2),
    (627763.8, 5052300.6),
    (627759.9, 5052274.7),
    (627703.7, 5052319.5),
    (627665.4, 5052356.4),
)


def check_dropped_roads_rule():
    import areas
    pt = areas.POINTTUPPER
    assert patch.DROPPED_SEG_ID in pt.dropped_roads, pt.dropped_roads
    assert patch.KEPT_SEG_ID not in pt.dropped_roads, pt.dropped_roads

    # Use Mabou during module import so 21_bake_terrain does not call Area.bake_anchor
    # on raw pointtupper vectors (unavailable in clean-clone CI without data/).
    os.environ['MMM_AREA'] = 'mabou'
    try:
        import osgeo  # noqa: F401
    except ImportError:
        sys.modules['osgeo'] = MagicMock()
    r23 = importlib.import_module('23_bake_roads')

    class FakeGeom:
        def Clone(self):
            return self

        def Transform(self, _tr):
            return 0

    class FakeFeature:
        def __init__(self, props):
            self._props = props

        def items(self):
            return self._props.items()

        def GetGeometryRef(self):
            return FakeGeom()

    class FakeDS:
        def __init__(self, features):
            self._features = features

        def GetLayer(self, _idx):
            return iter(self._features)

    features = [
        FakeFeature({'ROADSEGID': 56732, 'STREET': ' ', 'ROADCLASS': 'DW',
                     'FEAT_CODE': 'RRRDLOY1', 'FEAT_DESC': 'ROAD - Local - 2 Lanes - Paved', 'TRAFFICDIR': 1}),
        FakeFeature({'ROADSEGID': 849035, 'STREET': 'Driveway', 'ROADCLASS': 'DR',
                     'FEAT_CODE': 'RRRDDR50', 'FEAT_DESC': 'DRIVEWAY', 'TRAFFICDIR': 0}),
    ]

    with mock_patch.object(r23, 'transform', return_value=object()), \
         mock_patch.object(r23.ogr, 'Open', side_effect=lambda _p: FakeDS(features)), \
         mock_patch.object(r23, 'AREA', pt):
        kept = [p['ROADSEGID'] for p, *_ in r23.source_roads()]
        assert kept == [849035], f'Expected only 849035 with dropped_roads, got {kept}'

    # Negative control: without dropped_roads, both segments are yielded.
    from dataclasses import replace
    pt_none = replace(pt, dropped_roads=())
    with mock_patch.object(r23, 'transform', return_value=object()), \
         mock_patch.object(r23.ogr, 'Open', side_effect=lambda _p: FakeDS(features)), \
         mock_patch.object(r23, 'AREA', pt_none):
        both = [p['ROADSEGID'] for p, *_ in r23.source_roads()]
        assert both == [56732, 849035], f'Negative control expected both segments, got {both}'

    print('PASS dropped_roads rule and negative control in 23_bake_roads.source_roads()')


def _tile_pixel(tile_path, origin, level, i, j, e, n):
    from PIL import Image
    size = 65536 / (2 ** level)
    step = size / 256.0
    x0 = origin[0] + i * size
    y1 = origin[1] - j * size
    col = round((e - x0) / step)
    row = round((y1 - n) / step)
    with Image.open(tile_path) as img:
        return img.getpixel((col, row))


def check_samples(pack, state, origin, stage=None):
    src = stage or pack
    # Sample on Granville Green lawn >12.7 m from Granville Street where ROADSEGID 56732 ran (L8 141_199).
    mid_lawn_px = _tile_pixel(src / '8/141_199.r.png', origin, 8, 141, 199, 627730.0, 5052336.0)
    # Sample closer to Granville Street (10.5 m off Granville St, still off-road after removal) on 56732 (L8 141_199).
    upper_lawn_px = _tile_pixel(src / '8/141_199.r.png', origin, 8, 141, 199, 627726.0, 5052350.0)
    # Sample on the kept driveway ROADSEGID 849035 east of Granville Street (L8 141_198).
    drive_px = _tile_pixel(src / '8/141_198.r.png', origin, 8, 141, 198, 627764.0, 5052391.0)
    if state == 'after':
        assert mid_lawn_px == (255, 0, 0), f'Expected clear mid-lawn pixel, got {mid_lawn_px}'
        assert upper_lawn_px == (233, 60, 2), f'Expected Granville St outer field on upper lawn, got {upper_lawn_px}'
    else:
        assert (mid_lawn_px[2] & 15) == 4 and abs(mid_lawn_px[0] - 128) * 0.1 <= mid_lawn_px[1] * 0.05, mid_lawn_px
        assert (upper_lawn_px[2] & 15) == 4 and abs(upper_lawn_px[0] - 128) * 0.1 <= upper_lawn_px[1] * 0.05, upper_lawn_px
    assert (drive_px[2] & 15) == 4 and abs(drive_px[0] - 128) * 0.1 <= drive_px[1] * 0.05, drive_px
    print(f'PASS road-field samples ({state}): mid_lawn={mid_lawn_px} upper_lawn={upper_lawn_px} driveway={drive_px}')


def check_roads(pack, state, stage=None):
    from shapely.geometry import LineString, Polygon

    lawn = Polygon(GRANVILLE_GREEN_LAWN)
    before_roads = json.loads((pack / 'roads.json').read_bytes())['roads']
    after_roads = json.loads(((stage or pack) / 'roads.json').read_bytes())['roads']
    assert len(after_roads) == 1537
    assert sorted(r['id'] for r in after_roads) == list(range(1, 1538))
    assert [r['id'] for r in after_roads] == [r['id'] for r in before_roads]
    r296 = next(r for r in after_roads if r['id'] == patch.ROAD_ID)
    line = LineString(r296['pts'])
    if state == 'after':
        assert not line.intersects(lawn), f'Road 296 still crosses Granville Green ({line.intersection(lawn).length:.1f} m)'
        assert r296['pts'][0] == [627808.61, 5052379.24], r296['pts'][0]
        assert r296['pts'][-1] == [627729.91, 5052361.74], r296['pts'][-1]
    else:
        assert line.intersects(lawn), 'Expected before road 296 to cross Granville Green'
    if stage is not None:
        changed = [b['id'] for b, a in zip(before_roads, after_roads) if b != a]
        assert changed == [patch.ROAD_ID], f'Expected only road {patch.ROAD_ID} to change, got {changed}'
    print(f'PASS roads.json ({state}): road 296 len={line.length:.2f} m, intersects_lawn={line.intersects(lawn)}')


def check_cemeteries(pack, stage=None):
    src = stage or pack
    old = json.loads((pack / 'cemeteries.json').read_bytes())
    new = json.loads((src / 'cemeteries.json').read_bytes())
    assert new['roadsSha256'] == patch.C.sha((src / 'roads.json').read_bytes()), 'Stale cemetery road hash'
    assert dict(old, roadsSha256='') == dict(new, roadsSha256='') and len(new['cemeteries']) == 15
    print('PASS cemeteries.json: 15 rows unchanged, roadsSha256 current')


def check_edges(pack, manifest, stage=None):
    import numpy as np
    from PIL import Image

    def read_tile(level, name):
        rel = Path(level) / f'{name}.r.png'
        path = (stage / rel) if (stage is not None and (stage / rel).is_file()) else (pack / rel)
        with Image.open(path) as img:
            return np.asarray(img)

    checked = 0
    for rel in sorted(EXPECTED_FILES):
        if rel.suffix != '.png':
            continue
        level = rel.parent.name
        name = rel.name[:-6]
        i, j = map(int, name.split('_'))
        present = {tuple(map(int, n.split('_'))): n for n in manifest['roads']['levels'][level]}
        a = read_tile(level, name)
        for (di, dj), mine, theirs in (
            ((-1, 0), a[:, 0, :], (slice(None), -1, slice(None))),
            ((1, 0), a[:, -1, :], (slice(None), 0, slice(None))),
            ((0, -1), a[0, :, :], (-1, slice(None), slice(None))),
            ((0, 1), a[-1, :, :], (0, slice(None), slice(None))),
        ):
            nb = present.get((i + di, j + dj))
            if nb is not None:
                assert np.array_equal(mine, read_tile(level, nb)[theirs]), f'Edge mismatch L{level} {name} vs {nb}'
                checked += 1
    assert checked >= 15, checked
    print(f'PASS road-field tile seams: {checked} shared edges byte-identical')


def round_trip(baked, receipt, delta):
    from shutil import copyfile

    patch.C.verify_delta(delta, receipt)
    reeves_receipt = json.loads(patch.REEVES_RECEIPT.read_bytes())
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        land, stage = root / 'land', root / 'stage'
        files = [e['file'] for e in receipt['files']]
        reeves_files = [e['file'] for e in reeves_receipt['files']]
        manifest = patch.PACK + '/manifest.json'
        for rel in sorted(set(files + reeves_files + [manifest])):
            (land / rel).parent.mkdir(parents=True, exist_ok=True)
            copyfile(baked / rel, land / rel)
        for rel in files + ['hashes.json', patch.PACK + '/manifest-patch.json']:
            (stage / rel).parent.mkdir(parents=True, exist_ok=True)
            copyfile(delta / rel, stage / rel)

        assert patch.verify(land, receipt) == 'before'

        # Interrupted Reeves predecessor (files replaced, manifest props still at before): refused before any write.
        orig_manifest = (land / manifest).read_bytes()
        m_doc = json.loads(orig_manifest)
        m_doc['props'] = reeves_receipt['beforeManifest']['props']
        (land / manifest).write_bytes(patch.C.compact_json(m_doc))
        for label, fn in (('verify', lambda: patch.verify(land, receipt)),
                          ('install', lambda: patch.install(stage, land))):
            try:
                fn()
            except ValueError as error:
                assert 'Incomplete Reeves Street predecessor' in str(error), error
            else:
                raise AssertionError(f'{label} accepted an incomplete Reeves predecessor')
        assert not (stage / 'before').exists(), 'Refused install wrote backup files'
        (land / manifest).write_bytes(orig_manifest)

        # Mixed Granville state: refused.
        tile = next(f for f in files if f.endswith('.r.png'))
        copyfile(stage / tile, land / tile)
        try:
            patch.verify(land, receipt)
        except ValueError as error:
            assert 'Mixed Granville Green' in str(error), error
        else:
            raise AssertionError('Accepted a mixed install')
        copyfile(baked / tile, land / tile)

        # Recovery of Granville's own interrupted install (one file replaced with valid backup).
        (stage / 'before' / patch.PACK).mkdir(parents=True, exist_ok=True)
        roads_rel = patch.PACK + '/roads.json'
        copyfile(baked / roads_rel, stage / 'before' / roads_rel)
        copyfile(stage / roads_rel, land / roads_rel)
        patch.install(stage, land)
        assert patch.verify(land, receipt) == 'after'
        assert (land / manifest).read_bytes() == orig_manifest
        patch.rollback(stage, land)
        assert patch.verify(land, receipt) == 'before'
        assert all((land / f).read_bytes() == (baked / f).read_bytes() for f in files + [manifest])
        print('PASS install, partial-Reeves refusal, interrupted-install recovery and byte-identical rollback')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    parser.add_argument('--delta', type=Path)
    args = parser.parse_args()

    check_dropped_roads_rule()
    receipt = json.loads(patch.RECEIPT.read_bytes())
    patch.C.validate_receipt(receipt)
    assert receipt['manifestKeys'] == ['height']
    assert receipt['beforeManifest'] == receipt['afterManifest']
    assert receipt['beforeMid'] == receipt['afterMid']
    assert receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
    names = {Path(e['file']).relative_to(patch.PACK) for e in receipt['files']}
    assert names == EXPECTED_FILES, (names ^ EXPECTED_FILES)
    assert all(e['before'] and e['sha256'] and e['before'] != e['sha256'] for e in receipt['files'])
    print(f'PASS receipt schema ({len(names)} files, {receipt["counts"]["totalBytes"]:,} bytes)')

    if not args.delta and args.land_root == ROOT / 'data/baked' and not (args.land_root / patch.PACK).exists():
        print('No baked land. Checked dropped_roads rule and receipt only.')
        return

    state = patch.verify(args.land_root, receipt)
    pack = args.land_root / patch.PACK
    manifest = json.loads((pack / 'manifest.json').read_bytes())
    origin = manifest['origin']
    check_samples(pack, state, origin)
    check_roads(pack, state)
    check_cemeteries(pack)
    check_edges(pack, manifest)
    if args.delta:
        stage = args.delta / patch.PACK
        check_samples(pack, 'after', origin, stage)
        check_roads(pack, 'after', stage)
        check_cemeteries(pack, stage)
        check_edges(pack, manifest, stage)
        round_trip(args.land_root, receipt, args.delta)


if __name__ == '__main__':
    main()
