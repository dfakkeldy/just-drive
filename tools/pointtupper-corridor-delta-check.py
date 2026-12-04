#!/usr/bin/env python3
"""Check the Point Tupper corridor-shaping delta (#1556): synthetic make/install/rollback/refusals,
predecessor enforcement, neighbour-seam keep box checks, committed receipt schema, and real baked
land state (all-before or all-after, never mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus building-foundations alignment and Industrial Park Road utility-pole
clearance when data/baked exists.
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
DELTA_DIR = ROOT / 'tools/pointtupper-corridor-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('pointtupper_corridor_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def check_seam_keep_boxes():
    """Verify seam_keep_boxes protects Point Tupper's N=5060324, E=640652, and E=620172 seams."""
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    import road_ground
    pt_boxes = road_ground.seam_keep_boxes(areas.POINTTUPPER)
    assert any(y0 < 5060324 < y1 and x0 <= 628364 and x1 >= 640652 for x0, y0, x1, y1 in pt_boxes), \
        f'Missing N=5060324 West Bay seam keep box: {pt_boxes}'
    assert any(y0 < 5060324 < y1 and x0 <= 620172 and x1 >= 628364 for x0, y0, x1, y1 in pt_boxes), \
        f'Missing N=5060324 Canso Causeway seam keep box: {pt_boxes}'
    assert any(x0 < 640652 < x1 and y0 <= 5058276 and y1 >= 5060324 for x0, y0, x1, y1 in pt_boxes), \
        f'Missing E=640652 West Bay seam keep box: {pt_boxes}'
    assert any(x0 < 620172 < x1 and y0 <= 5054180 and y1 >= 5060324 for x0, y0, x1, y1 in pt_boxes), \
        f'Missing E=620172 Canso Causeway seam keep box: {pt_boxes}'
    for e, n in (
        (635000.0, 5060324.0), (635000.0, 5060323.0),
        (624000.0, 5060324.0), (640652.0, 5059000.0), (620172.0, 5057000.0),
    ):
        assert float(road_ground.kept(e, n, pt_boxes)) == 0.0, f'Expected kept==0 at seam ({e}, {n})'
    # Industrial Park Road (road 107) and Port Hawkesbury interior stay completely outside seam keep strips.
    assert float(road_ground.kept(629116.0, 5049450.0, pt_boxes)) == 1.0
    assert float(road_ground.kept(628408.0, 5051575.0, pt_boxes)) == 1.0
    print(f'PASS seam_keep_boxes protects Point Tupper neighbour seams ({len(pt_boxes)} strips)')


def check_install_and_refusals():
    """Test stage path guards, make, verify, install, idempotence, rollback, predecessor enforcement, and refusals."""
    with tempfile.TemporaryDirectory(prefix='pointtupper-corridor-check-') as tmp_str:
        tmp = Path(tmp_str)
        data = tmp / 'data'
        baked = data / 'baked'
        after_src = tmp / 'after-baked'
        delta = tmp / 'delta'

        pack_before = baked / patch.PACK
        pack_after = after_src / patch.PACK
        pack_before.mkdir(parents=True, exist_ok=True)
        pack_after.mkdir(parents=True, exist_ok=True)

        (pack_before / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (pack_after / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (pack_before / '8').mkdir()
        (pack_after / '8').mkdir()
        (pack_before / '8/148_213.png').write_bytes(b'tile-before')
        (pack_after / '8/148_213.png').write_bytes(b'tile-after')
        (pack_after / '8/148_214.png').write_bytes(b'tile-added')
        (pack_after / '8/148_214.r.png').write_bytes(b'rfield-added')
        (pack_before / 'bridge-decks.bin').write_bytes(b'DECK_BEFORE')
        (pack_after / 'bridge-decks.bin').write_bytes(b'DECK_AFTER_')
        (pack_before / 'props.json').write_bytes(b'{"poles":[{"x":1,"y":2}]}\n')
        (pack_after / 'props.json').write_bytes(b'{"poles":[{"x":3,"y":4}]}\n')

        base_manifest = {
            'area': {'id': 'pointtupper', 'name': 'Point Tupper and Port Hawkesbury'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5103332],
            'size': 65536,
            'mid': [620172.0, 5045988.0, 640652.0, 5060324.0],
            'stockpiles': {'file': 'stockpiles.json', 'count': 2},
            'height': {'scale': 0.01, 'offset': -100, 'min': -4.0, 'max': 249.68},
            'levels': {'8': ['148_213']},
            'roads': {'file': 'roads.json', 'levels': {'8': ['148_213']}},
            'buildings': {'file': 'buildings.json', 'count': 3412},
        }
        after_manifest = dict(
            base_manifest,
            levels={'8': ['148_213', '148_214']},
            roads={'file': 'roads.json', 'levels': {'8': ['148_213', '148_214']}},
        )
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 3 and receipt['counts']['added'] == 2 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'roads.json').exists(), 'unchanged files must not enter delta'

        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('parent-directory component', patch.assert_safe_stage_output, data / 'baked/new/../../escaped', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')

        # Unowned manifest change refused by make()
        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm['stockpiles'] = {'file': 'stockpiles.json', 'count': 99}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        # Install, idempotence, rollback, idempotence; unrelated manifest key survives
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'installed'
        assert patch.land_state(baked, receipt, predecessors=()) == ('after', [])
        assert json.loads((pack_before / 'manifest.json').read_text())['stockpiles'] == {'file': 'stockpiles.json', 'count': 2}
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-installed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'rolled-back'
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        assert not (pack_before / '8/148_214.png').exists()
        assert not (pack_before / '8/148_214.r.png').exists()
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-before'

        # Predecessor enforcement (Cleveland delta) + missing predecessor refusal.
        pred_before = tmp / 'pred-before'
        shutil.copytree(baked, pred_before)
        (pred_before / patch.PACK / 'roads.json').write_bytes(b'{"roads":[0]}\n')
        pm = json.loads((pred_before / patch.PACK / 'manifest.json').read_text())
        pm['buildings'] = {'file': 'buildings.json', 'count': 2000}
        (pred_before / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(pm))
        pred_rec = patch.make(pred_before, baked, tmp / 'pred-delta', verify=False,
                              owned_manifest_keys=('buildings',), issue=None)
        assert patch.land_state(baked, receipt, predecessors=[pred_rec]) == ('before', [])
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=[pred_rec]) == 'installed'
        assert patch.land_state(baked, receipt, predecessors=[pred_rec]) == ('after', [])
        (pack_before / 'roads.json').write_bytes(b'{"roads":[0]}\n')
        assert patch.land_state(baked, receipt, predecessors=[pred_rec])[0] == 'mixed'
        refused('required predecessor delta is not cleanly installed', patch.rollback, delta, baked,
                receipt_path=receipt_file, predecessors=[pred_rec])
        (pack_before / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=[pred_rec]) == 'rolled-back'
        refused('Missing required predecessor receipt', patch.load_predecessor_receipts, (tmp / 'no-such-pred.json',))

        # Partial/orphaned pack fails; missing pack skips cleanly
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt)
        check_real_land(tmp / 'no-baked', receipt)
        print('PASS synthetic make/install/rollback lifecycle, predecessor enforcement, and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1556
    assert receipt.get('area') == 'pointtupper' and receipt.get('pack') == 'areas/pointtupper'
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    assert receipt['beforeMid'] == receipt['afterMid'] == [620172.0, 5045988.0, 640652.0, 5060324.0]
    files = {f['file']: f for f in receipt['files']}
    assert receipt['counts']['removed'] == 0
    assert receipt['counts']['added'] == 9
    assert receipt['counts']['replaced'] >= 1300
    for must_have in (
        'areas/pointtupper/building-foundations.json',
        'areas/pointtupper/bridge-decks.bin',
        'areas/pointtupper/props.json',
        'areas/pointtupper/8/148_214.png',
        'areas/pointtupper/8/148_214.r.png',
    ):
        assert must_have in files, f'Missing expected file in receipt: {must_have}'
    # Must chain cleanly from cleveland-delta on overlapping files and manifest keys.
    clev = json.loads((ROOT / 'tools/cleveland-delta/hashes.json').read_text())
    clev_files = {f['file']: f for f in clev['files']}
    for rel in ('areas/pointtupper/building-foundations.json', 'areas/pointtupper/bridge-decks.bin', 'areas/pointtupper/props.json'):
        assert files[rel]['before'] == clev_files[rel]['sha256'], f'{rel} before sha256 does not chain from cleveland-delta'
    for k in patch.OWNED_MANIFEST_KEYS:
        assert receipt['beforeManifest'][k] == clev['afterManifest'][k], f'manifest[{k}] does not chain from cleveland-delta'
    # Only L7/L8 height PNGs, added L8 .r.png tiles, building-foundations.json, bridge-decks.bin, and props.json may change.
    for rel, entry in files.items():
        sub = rel[len(patch.PACK) + 1:]
        ok = (
            sub in ('building-foundations.json', 'bridge-decks.bin', 'props.json')
            or (sub.startswith(('7/', '8/')) and sub.endswith('.png') and not sub.endswith('.r.png'))
            or (sub.startswith('8/') and sub.endswith('.r.png') and entry['before'] is None)
        )
        assert ok, f'Unexpected file in Point Tupper corridor delta: {rel}'
    print(f'PASS committed receipt schema ({len(files)} files: {receipt["counts"]["replaced"]} replaced, '
          f'{receipt["counts"]["added"]} added, {receipt["counts"]["totalBytes"]:,} bytes, chains from cleveland-delta)')
    return receipt


def _road_dist(pt_xy, road):
    best = float('inf')
    for a, b in zip(road['pts'], road['pts'][1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        l2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((pt_xy[0] - a[0]) * dx + (pt_xy[1] - a[1]) * dy) / l2)) if l2 else 0.0
        best = min(best, math.hypot(pt_xy[0] - (a[0] + t * dx), pt_xy[1] - (a[1] + t * dy)))
    return best


def check_real_land(baked: Path, receipt: dict):
    pt = baked / patch.PACK
    if not (pt / 'manifest.json').is_file():
        if pt.exists() or pt.is_symlink():
            raise AssertionError(f'Point Tupper land folder exists without manifest.json: {pt}')
        if baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing Point Tupper pack in populated baked land root: {baked}')
        print('NO LAND: no baked pointtupper land on this host; land state check skipped')
        return
    later = patch.load_later_receipts()
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'Point Tupper corridor delta land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Point Tupper corridor delta land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        foundations = json.loads((pt / 'building-foundations.json').read_text())
        buildings_sha = patch.sha((pt / 'buildings.json').read_bytes())
        assert foundations.get('source') == buildings_sha, (
            f'building-foundations.json source {foundations.get("source")} != buildings.json {buildings_sha}'
        )
        audit_spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
        audit = importlib.util.module_from_spec(audit_spec)
        audit_spec.loader.exec_module(audit)
        failures, count = audit.audit_pack(pt, area='pointtupper', verify=True)
        assert not failures, f'building-terrain-audit failed on pointtupper: {failures[:5]}'
        # Verify zero utility poles stand within Road 107's 4.6 m clearance envelope (halfWidth 3.6 m + 1.0 m).
        roads = {r['id']: r for r in json.loads((pt / 'roads.json').read_text())['roads']}
        r107 = roads[107]
        props = json.loads((pt / 'props.json').read_text())
        too_close = [p for p in props['poles'] if _road_dist((p['x'], p['y']), r107) < r107['halfWidth'] + 1.0]
        assert not too_close, f'Utility pole(s) encroach on Industrial Park Road (road 107): {too_close}'
        print(f'PASS Point Tupper AFTER invariants: building-foundations verified (0 of {count} failures), 0 poles encroaching on Road 107')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_seam_keep_boxes()
    check_install_and_refusals()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS pointtupper-corridor-delta')


if __name__ == '__main__':
    main()
