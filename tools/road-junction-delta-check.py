#!/usr/bin/env python3
"""Verify the 7-area road-junction field delta (#1705): pipeline priority rules,
synthetic make/verify/install/rollback lifecycle, refusal checks, committed
receipt schema, and (with --land) baked land state (clean before or clean after)
plus shared-edge and carriageway invariants.

Never writes into data/baked. Runs in clean CI without data/.
"""
import argparse
import importlib.util
import json
import math
from pathlib import Path
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PATCH_PATH = ROOT / 'tools/road-junction-delta/patch.py'
RECEIPT_PATH = ROOT / 'tools/road-junction-delta/hashes.json'
# Flipped to 'after' by the main thread once the staged delta is installed into live data/baked.
EXPECT: str | None = None

_spec = importlib.util.spec_from_file_location('road_junction_patch', PATCH_PATH)
patch = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except Exception as exc:
        if words.lower() not in str(exc).lower():
            raise AssertionError(f'Expected error containing {words!r}, got: {exc}') from exc
        return
    raise AssertionError(f'Expected refusal containing {words!r}, but call succeeded')


def _load_field_class():
    import ast
    import collections
    import numpy as np
    field_path = ROOT / 'pipeline/25_bake_road_fields.py'
    tree = ast.parse(field_path.read_text())
    selected = [
        n for n in tree.body
        if (isinstance(n, ast.ClassDef) and n.name == 'Field')
        or (isinstance(n, ast.FunctionDef) and n.name == 'bridge_network')
    ]
    ns = {'np': np, 'math': math, 'collections': collections}
    exec(compile(ast.Module(body=selected, type_ignores=[]), str(field_path), 'exec'), ns)
    return ns['Field']


def check_pipeline_priority():
    import numpy as np
    Field = _load_field_class()
    assert Field.CLASS_RANK == (0, 5, 4, 3, 1, 2), Field.CLASS_RANK
    assert Field.CLAIM_MARGIN >= math.hypot(0.5, 0.5), Field.CLAIM_MARGIN

    # 45-degree diagonal gravel road (halfWidth=2.6) met by a perpendicular track (kind=4):
    # every sub-pixel point inside the gravel carriageway must snap to a gravel texel.
    diag = [
        dict(id=1, kind=3, halfWidth=2.6, bridge=False, pts=[[-20.0, -20.0], [20.0, 20.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [-20.0, 20.0]]),
    ]
    f = Field(diag)
    xs = np.arange(-8.0, 9.0, 1.0)
    ys = np.arange(8.0, -9.0, -1.0)
    rgb = f.raster(xs, ys, priority=True)
    sx = np.linspace(-6.0, 6.0, 121)
    sy = np.linspace(6.0, -6.0, 121)
    SX, SY = np.meshgrid(sx, sy)
    d_gravel = np.abs(SX - SY) / math.sqrt(2.0)
    ix = np.rint(SX - xs[0]).astype(int)
    iy = np.rint(ys[0] - SY).astype(int)
    sampled_kind = rgb[2, iy, ix] & 15
    leaks = int(((d_gravel <= 2.6 - 0.05) & (sampled_kind == 4)).sum())
    assert leaks == 0, f'45-degree diagonal gravel road leaked {leaks} track sub-pixels'
    # Outside the gravel claim radius on the track centreline, track wins cleanly.
    far_track = f.raster(np.array([-5.0]), np.array([5.0]), priority=True)[:, 0, 0]
    assert (far_track[2] & 15) == 4, f'track did not win outside gravel claim zone: {far_track}'

    # Same-class roads with different half-widths stay byte-identical to priority=False.
    same = Field([
        dict(id=1, kind=3, halfWidth=3.5, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=3, halfWidth=2.0, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    assert np.array_equal(same.raster(xs, ys, priority=True), same.raster(xs, ys, priority=False))

    # Bridge pixel stays untouched, and a higher-class bridge never expands onto a non-bridge track pixel.
    br_over = Field([
        dict(id=1, kind=1, halfWidth=3.6, bridge=True, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    assert np.array_equal(br_over.raster(xs, ys, priority=True), br_over.raster(xs, ys, priority=False))
    br_under = Field([
        dict(id=1, kind=1, halfWidth=3.6, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=True, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    on_br = br_under.raster(np.array([0.0]), np.array([2.0]), priority=True)[:, 0, 0]
    assert on_br[2] == (16 | 4), f'bridge pixel overwritten by highway: {on_br}'

    # Washboard bit (32) survives and beats track inside its claim zone.
    wash = Field([
        dict(id=1, kind=3, halfWidth=2.6, bridge=False, washboard=True, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    on_w = wash.raster(np.array([0.0]), np.array([2.5]), priority=True)[:, 0, 0]
    assert on_w[2] == (32 | 3), f'washboard bit lost: {on_w}'

    # An unclaiming third higher-class road must never steal a pixel claimed by a lower-class road.
    third = Field([
        dict(id=1, kind=3, halfWidth=2.6, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
        dict(id=3, kind=2, halfWidth=1.5, bridge=False, pts=[[-20.0, 4.8], [20.0, 4.8]]),
    ])
    on_third = third.raster(np.array([0.0]), np.array([2.5]), priority=True)[:, 0, 0]
    assert (on_third[2] & 15) == 3 and on_third[1] == 52, f'unclaiming paved road stole gravel pixel: {on_third}'
    print('PASS road-junction pipeline priority, diagonal 0-leak, same-class, bridge, washboard and unclaiming-road rules')


def check_synthetic_lifecycle():
    with tempfile.TemporaryDirectory(prefix='mmm-rj-check-') as tmp_s:
        tmp = Path(tmp_s)
        baked = tmp / 'baked'
        after = tmp / 'after'
        delta = tmp / 'delta'

        for root, is_after in ((baked, False), (after, True)):
            for idx, (area_id, pack, _) in enumerate(patch.PACKS):
                pdir = root / pack
                (pdir / '8').mkdir(parents=True, exist_ok=True)
                manifest = {
                    'origin': [591500, 5136100],
                    'size': 65536,
                    'tile': 256,
                    'height': {'scale': 0.01, 'offset': -100},
                    'mid': [600000 + idx * 1000, 5050000, 610000 + idx * 1000, 5060000],
                    'keepKey': {'v': idx + 1},
                }
                (pdir / 'manifest.json').write_bytes(patch.compact_json(manifest))
                (pdir / '8/10_10.r.png').write_bytes(
                    f'after-{area_id}'.encode() if is_after else f'before-{area_id}'.encode()
                )
                (pdir / '8/10_10.png').write_bytes(b'unchanged-height')

        receipt = patch.make(baked, after, delta, verify=False)
        patch.validate_receipt(receipt)
        rec_file = tmp / 'committed.json'
        rec_file.write_bytes(patch.pretty_json(receipt))

        empty_later = {aid: [] for aid, _, _ in patch.PACKS}
        assert patch.land_state(baked, receipt, later_by_area=empty_later) == ('before', [])
        patch.verify_delta(delta, receipt)

        # Tampered staged file must be refused.
        tampered = tmp / 'tampered'
        shutil.copytree(delta, tampered)
        (tampered / 'glencoe/areas/glencoe/8/10_10.r.png').write_bytes(b'tampered')
        refused('tampered', patch.verify_delta, tampered, receipt)

        # Non-.r.png file in receipt must be refused by validate_receipt.
        bad_rec = json.loads(patch.pretty_json(receipt))
        bad_rec['packs']['glencoe']['files'][0]['file'] = 'areas/glencoe/8/10_10.png'
        refused('only l5..l8 .r.png', patch.validate_receipt, bad_rec)

        # Manifest change in receipt must be refused by validate_receipt.
        bad_man = json.loads(patch.pretty_json(receipt))
        bad_man['packs']['glencoe']['afterManifest'] = {'height': {'scale': 0.02, 'offset': -100}}
        refused('must not alter manifest', patch.validate_receipt, bad_man)

        # Install, verify idempotency and exact manifest byte preservation.
        man_before = {aid: (baked / pack / 'manifest.json').read_bytes() for aid, pack, _ in patch.PACKS}
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.land_state(baked, receipt, later_by_area=empty_later) == ('after', [])
        assert patch.install(delta, baked, receipt_path=rec_file) == 'already installed'
        for aid, pack, _ in patch.PACKS:
            assert (baked / pack / 'manifest.json').read_bytes() == man_before[aid]

        # Interrupted rollback recovery: simulate marker + half rolled back.
        receipt_sha = patch.sha(patch.pretty_json(receipt))
        marker = baked / patch.MARKER_NAME
        shutil.copyfile(delta / 'glencoe/before/areas/glencoe/8/10_10.r.png', baked / 'areas/glencoe/8/10_10.r.png')
        marker.write_bytes(patch.compact_json({'op': 'rollback', 'issue': patch.ISSUE, 'receiptSha256': receipt_sha}))
        assert patch.land_state(baked, receipt, later_by_area=empty_later)[0] == 'partial'
        refused('foreign or incompatible', patch.install, delta, baked, receipt_path=rec_file)
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled back'
        assert not marker.exists()
        assert patch.land_state(baked, receipt, later_by_area=empty_later) == ('before', [])
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'already rolled back'

        # Interrupted install recovery: simulate marker + half installed.
        shutil.copyfile(after / 'terrain/8/10_10.r.png', baked / 'terrain/8/10_10.r.png')
        marker.write_bytes(patch.compact_json({'op': 'install', 'issue': patch.ISSUE, 'receiptSha256': receipt_sha}))
        refused('foreign or incompatible', patch.rollback, delta, baked, receipt_path=rec_file)
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled back'

        # Mixed pack state without marker must be refused.
        shutil.copyfile(after / 'areas/glencoe/8/10_10.r.png', baked / 'areas/glencoe/8/10_10.r.png')
        assert patch.land_state(baked, receipt, later_by_area=empty_later)[0] == 'partial'
        refused('partial', patch.install, delta, baked, receipt_path=rec_file)
        refused('partial', patch.rollback, delta, baked, receipt_path=rec_file)
        refused('invalid state', patch.installed_receipt, baked, rec_file)
        shutil.copyfile(delta / 'glencoe/before/areas/glencoe/8/10_10.r.png', baked / 'areas/glencoe/8/10_10.r.png')

        # Symlink target must be refused.
        sym_baked = tmp / 'sym-baked'
        sym_baked.symlink_to(baked)
        refused('symlink', patch.install, delta, sym_baked, receipt_path=rec_file)
        refused('symlink', patch.rollback, delta, sym_baked, receipt_path=rec_file)

    print('PASS road-junction synthetic lifecycle, crash recovery and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT_PATH.is_file(), f'Missing committed receipt: {RECEIPT_PATH}'
    receipt = patch.load_receipt(RECEIPT_PATH)
    patch.validate_receipt(receipt)
    assert receipt.get('issue') == patch.ISSUE
    total_files = 0
    total_bytes = 0
    for aid, _, _ in patch.PACKS:
        sub = receipt['packs'][aid]
        assert sub['counts']['replaced'] > 0, f'{aid} has 0 replaced files'
        assert sub['counts']['added'] == 0 and sub['counts']['removed'] == 0
        total_files += sub['counts']['totalFiles']
        total_bytes += sub['counts']['totalBytes']
    print(f'PASS road-junction committed receipt schema (7 areas, {total_files} .r.png files, {total_bytes:,} bytes)')
    return receipt


def _read_png(path: Path):
    import numpy as np
    from PIL import Image
    arr = np.asarray(Image.open(path))
    assert arr.shape == (257, 257, 3) and arr.dtype == np.uint8, (path, arr.shape, arr.dtype)
    return arr


def check_after_invariants(baked: Path):
    import numpy as np
    # 1. Every internal L5..L8 .r.png shared edge across all 7 areas must remain byte-identical.
    internal_edges = 0
    for area_id, pack, _ in patch.PACKS:
        pdir = baked / pack
        manifest = json.loads((pdir / 'manifest.json').read_bytes())
        for level in (5, 6, 7, 8):
            names = manifest['roads']['levels'][str(level)]
            tiles = {tuple(map(int, n.split('_'))): n for n in names}
            edges = {}
            for pos, name in tiles.items():
                a = _read_png(pdir / f'{level}/{name}.r.png')
                edges[pos] = (a[:, 0, :].copy(), a[:, -1, :].copy(), a[0, :, :].copy(), a[-1, :, :].copy())
            for (i, j) in tiles:
                for step, one, two in [((1, 0), 1, 0), ((0, 1), 3, 2)]:
                    nb = (i + step[0], j + step[1])
                    if nb in tiles:
                        internal_edges += 1
                        assert np.array_equal(edges[(i, j)][one], edges[nb][two]), (
                            f'{area_id} L{level} shared .r.png edge mismatch: {tiles[(i, j)]} vs {tiles[nb]}'
                        )

    # 2. Cross-area shared borders must remain byte-identical.
    cross_edges = 0
    for pack_a, pack_b, axis, coord in (
        ('areas/cansocauseway', 'areas/westbay', 'x', 628364.0),
        ('areas/pointtupper', 'areas/cansocauseway', 'y', 5060324.0),
        ('areas/pointtupper', 'areas/westbay', 'y', 5060324.0),
        ('areas/pointtupper', 'areas/westbay', 'x', 640652.0),
    ):
        d_a, d_b = baked / pack_a, baked / pack_b
        m_a = json.loads((d_a / 'manifest.json').read_bytes())
        m_b = json.loads((d_b / 'manifest.json').read_bytes())
        for level in (5, 6, 7, 8):
            tsize = m_a['size'] / (2 ** level)
            if axis == 'x':
                i_a = round((coord - m_a['origin'][0]) / tsize) - 1
                i_b = round((coord - m_b['origin'][0]) / tsize)
                ta = {int(n.split('_')[1]): n for n in m_a['roads']['levels'][str(level)] if int(n.split('_')[0]) == i_a}
                tb = {int(n.split('_')[1]): n for n in m_b['roads']['levels'][str(level)] if int(n.split('_')[0]) == i_b}
                for j in sorted(set(ta) & set(tb)):
                    a = _read_png(d_a / f'{level}/{ta[j]}.r.png')
                    b = _read_png(d_b / f'{level}/{tb[j]}.r.png')
                    assert np.array_equal(a[:, -1, :], b[:, 0, :]), f'Cross-area edge mismatch {pack_a}/{pack_b} L{level} j={j}'
                    cross_edges += 1
            else:
                j_a = round((m_a['origin'][1] - coord) / tsize)
                j_b = round((m_b['origin'][1] - coord) / tsize) - 1
                ta = {int(n.split('_')[0]): n for n in m_a['roads']['levels'][str(level)] if int(n.split('_')[1]) == j_a}
                tb = {int(n.split('_')[0]): n for n in m_b['roads']['levels'][str(level)] if int(n.split('_')[1]) == j_b}
                for i in sorted(set(ta) & set(tb)):
                    a = _read_png(d_a / f'{level}/{ta[i]}.r.png')
                    b = _read_png(d_b / f'{level}/{tb[i]}.r.png')
                    assert np.array_equal(a[0, :, :], b[-1, :, :]), f'Cross-area edge mismatch {pack_a}/{pack_b} L{level} i={i}'
                    cross_edges += 1

    # 3. Spot-check Glencoe crossroads (Glencoe Road + Upper Southwest Mabou Road) and Mabou Hwy 252 + track 341:
    #    centreline texel and adjacent carriageway texels must belong to the better road, never kind 4.
    for pack, east, north, want_kind in (
        ('areas/glencoe', 626049.81, 5090248.44, 3),
        ('terrain', 630322.91, 5100517.85, 1),
    ):
        pdir = baked / pack
        m = json.loads((pdir / 'manifest.json').read_bytes())
        tsize = m['size'] / 256.0
        ti = int((east - m['origin'][0]) // tsize)
        tj = int((m['origin'][1] - north) // tsize)
        arr = _read_png(pdir / f'8/{ti}_{tj}.r.png')
        cx = int(round(east - (m['origin'][0] + ti * tsize)))
        cy = int(round((m['origin'][1] - tj * tsize) - north))
        patch3 = arr[max(0, cy - 1):cy + 2, max(0, cx - 1):cx + 2, 2] & 15
        assert (patch3 == want_kind).all(), f'{pack} junction ({east}, {north}) still has non-{want_kind} texels: {patch3.tolist()}'

    print(f'PASS road-junction AFTER invariants: {internal_edges} internal edges, {cross_edges} cross-area edges byte-identical, junctions clean')


def check_real_land(baked: Path, receipt: dict):
    if not (baked / 'terrain/manifest.json').is_file():
        print('NO LAND: no baked land on this host; land state check skipped')
        return
    state, details = patch.land_state(baked, receipt)
    assert state in ('before', 'after'), f'Road-junction land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS road-junction land state: {state} (EXPECT={EXPECT!r})')
    if state == 'after':
        check_after_invariants(baked)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state and invariants')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_pipeline_priority()
    check_synthetic_lifecycle()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS road-junction-delta')


if __name__ == '__main__':
    main()
