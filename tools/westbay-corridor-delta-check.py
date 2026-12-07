#!/usr/bin/env python3
"""Check the West Bay corridor-shaping delta (#1104): synthetic make/install/rollback/refusals,
neighbour-seam and quarry keep-box checks, committed receipt schema, and real baked land state
(all-before or all-after, never mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus building-foundations alignment and track 263 preservation when
data/baked exists.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/westbay-corridor-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
TRACK263_RECEIPT = ROOT / 'tools/westbay-track263-delta/hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('westbay_corridor_patch', DELTA_DIR / 'patch.py')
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
    """Verify seam_keep_boxes protects West Bay's Canso Causeway, Point Tupper, and Judique seams, plus the quarry keep box."""
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    import road_ground
    wb = areas.WESTBAY
    wb_boxes = road_ground.seam_keep_boxes(wb)
    assert any(x0 < 628364 < x1 and y0 <= 5058276 and y1 >= 5072612 for x0, y0, x1, y1 in wb_boxes), \
        f'Missing E=628364 Canso Causeway / Troy seam keep box: {wb_boxes}'
    assert any(y0 < 5060324 < y1 and x0 <= 628364 and x1 >= 640652 for x0, y0, x1, y1 in wb_boxes), \
        f'Missing N=5060324 Point Tupper north seam keep box: {wb_boxes}'
    assert any(x0 < 640652 < x1 and y0 <= 5058276 and y1 >= 5060324 for x0, y0, x1, y1 in wb_boxes), \
        f'Missing E=640652 Point Tupper east seam keep box: {wb_boxes}'
    assert any(y0 < 5070564 < y1 and x0 <= 628364 and x1 >= 632460 for x0, y0, x1, y1 in wb_boxes), \
        f'Missing N=5070564 Judique south seam keep box: {wb_boxes}'
    assert any(x0 < 632460 < x1 and y0 <= 5070564 and y1 >= 5078756 for x0, y0, x1, y1 in wb_boxes), \
        f'Missing E=632460 Judique east seam keep box: {wb_boxes}'
    # Inside seam keep boxes (on seam and 1 m inside for L7 halve) -> kept == 0.
    for e, n in (
        (628364.0, 5065000.0), (628365.0, 5065000.0),
        (635000.0, 5060324.0), (635000.0, 5060325.0),
        (640652.0, 5059000.0), (640651.0, 5059000.0),
        (630000.0, 5070564.0), (632460.0, 5075000.0),
    ):
        assert float(road_ground.kept(e, n, wb_boxes)) == 0.0, f'Expected kept==0 at seam ({e}, {n})'
    # Quarry keep box protects Sugar Camp quarry and track 263 trough (E=631608, N=5064399).
    quarry_box = (630200, 5061400, 633200, 5066500)
    assert quarry_box in wb.keep_roads, f'Missing quarry keep box in WESTBAY.keep_roads: {wb.keep_roads}'
    assert float(road_ground.kept(631608.0, 5064399.0, wb.keep_roads)) == 0.0
    # West Bay interior roads (West Bay village and Marble Mountain Road) stay completely outside keep boxes.
    all_keep = (*wb.keep_roads, *wb_boxes)
    assert float(road_ground.kept(642342.0, 5063327.0, all_keep)) == 1.0
    assert float(road_ground.kept(648084.0, 5073173.0, all_keep)) == 1.0
    print(f'PASS seam_keep_boxes and quarry keep box protect West Bay seams and Sugar Camp quarry ({len(wb_boxes)} strips)')


def check_install_and_refusals():
    """Test stage path guards, make, verify, install, idempotence, rollback, manifest preservation, and refusals."""
    with tempfile.TemporaryDirectory(prefix='westbay-corridor-check-') as tmp_str:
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
        (pack_before / 'READY').write_bytes(b'')
        (pack_after / 'READY').write_bytes(b'')
        (pack_before / '8').mkdir()
        (pack_after / '8').mkdir()
        (pack_before / '8/190_140.png').write_bytes(b'tile-before')
        (pack_after / '8/190_140.png').write_bytes(b'tile-after')
        (pack_before / 'bridge-decks.bin').write_bytes(b'DECK_BEFORE')
        (pack_after / 'bridge-decks.bin').write_bytes(b'DECK_AFTER_')
        (pack_before / 'building-foundations.json').write_bytes(b'{"source":"abc","rows":""}\n')
        (pack_after / 'building-foundations.json').write_bytes(b'{"source":"abc","rows":"AQAAAA=="}\n')

        base_manifest = {
            'area': {'id': 'westbay', 'name': 'West Bay'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5103332],
            'size': 65536,
            'mid': [628364.0, 5058276.0, 654988.0, 5078756.0],
            'tall': {'file': 'tall.json', 'turbines': 41},
            'paved': {'index': 'paved/index.json', 'tiles': 38},
            'height': {'scale': 0.01, 'offset': -100},
            'levels': {'8': ['190_140']},
            'props': {'file': 'props.json', 'mailboxes': 673},
        }
        after_manifest = dict(
            base_manifest,
            height={'scale': 0.01, 'offset': -100, 'min': -4.510000000000005, 'max': 329.51},
        )
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 3 and receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'roads.json').exists(), 'unchanged files must not enter delta'
        assert not (delta / patch.PACK / 'READY').exists(), 'unchanged READY marker must not enter delta'

        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('parent-directory component', patch.assert_safe_stage_output, data / 'baked/new/../../escaped-stage', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')

        # Unowned manifest change refused by make()
        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm['tall'] = {'file': 'tall.json', 'turbines': 99}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        # Install, idempotence, rollback, idempotence; unrelated manifest keys survive
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'installed'
        assert patch.land_state(baked, receipt, predecessors=()) == ('after', [])
        live_m = json.loads((pack_before / 'manifest.json').read_text())
        assert live_m['tall'] == {'file': 'tall.json', 'turbines': 41}
        assert live_m['paved'] == {'index': 'paved/index.json', 'tiles': 38}
        assert live_m['height']['max'] == 329.51
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-installed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'rolled-back'
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        live_m_rb = json.loads((pack_before / 'manifest.json').read_text())
        assert live_m_rb['tall'] == {'file': 'tall.json', 'turbines': 41}
        assert live_m_rb['height'] == {'scale': 0.01, 'offset': -100}
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-before'

        # Partial/orphaned pack fails; missing pack skips cleanly
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt)
        check_real_land(tmp / 'no-baked', receipt)
        print('PASS synthetic make/install/rollback lifecycle, manifest preservation, and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1104
    assert receipt.get('area') == 'westbay' and receipt.get('pack') == 'areas/westbay'
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    assert receipt['beforeMid'] == receipt['afterMid'] == [628364.0, 5058276.0, 654988.0, 5078756.0]
    files = {f['file']: f for f in receipt['files']}
    assert receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
    assert receipt['counts']['replaced'] == len(files) >= 1400
    for must_have in (
        'areas/westbay/building-foundations.json',
        'areas/westbay/bridge-decks.bin',
    ):
        assert must_have in files, f'Missing expected file in receipt: {must_have}'
    # Must never overwrite the installed westbay-track263-delta tiles inside the quarry keep box.
    assert TRACK263_RECEIPT.is_file(), f'Missing track 263 receipt: {TRACK263_RECEIPT}'
    t263 = json.loads(TRACK263_RECEIPT.read_text())
    t263_files = {f['file'] for f in t263['files']}
    overlap = sorted(t263_files & set(files))
    assert not overlap, f'West Bay corridor delta must not overlap track 263 tiles: {overlap}'
    # Only L7/L8 height tiles, building-foundations.json, and bridge-decks.bin may change.
    for rel in files:
        sub = rel[len(patch.PACK) + 1:]
        ok = (
            sub in ('building-foundations.json', 'bridge-decks.bin')
            or (sub.startswith(('7/', '8/')) and sub.endswith('.png') and not sub.endswith('.r.png'))
        )
        assert ok, f'Unexpected file in West Bay corridor delta: {rel}'
    print(f'PASS committed receipt schema ({len(files)} replaced files, {receipt["counts"]["totalBytes"]:,} bytes, '
          'disjoint from westbay-track263-delta)')
    return receipt


def check_real_land(baked: Path, receipt: dict):
    wb = baked / patch.PACK
    if not (wb / 'manifest.json').is_file():
        if wb.exists() or wb.is_symlink():
            raise AssertionError(f'West Bay land folder exists without manifest.json: {wb}')
        if baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing West Bay pack in populated baked land root: {baked}')
        print('NO LAND: no baked westbay land on this host; land state check skipped')
        return
    later = patch.load_later_receipts()
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'West Bay corridor delta land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS West Bay corridor delta land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        foundations = json.loads((wb / 'building-foundations.json').read_text())
        buildings_sha = patch.sha((wb / 'buildings.json').read_bytes())
        assert foundations.get('source') == buildings_sha, (
            f'building-foundations.json source {foundations.get("source")} != buildings.json {buildings_sha}'
        )
        audit_spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
        audit = importlib.util.module_from_spec(audit_spec)
        audit_spec.loader.exec_module(audit)
        failures, count = audit.audit_pack(wb, area='westbay', verify=True)
        assert not failures, f'building-terrain-audit failed on westbay: {failures[:5]}'
        # Verify track 263 trough delta tiles remain cleanly installed (after).
        t263_spec = importlib.util.spec_from_file_location('westbay_track263_patch', ROOT / 'tools/westbay-track263-delta/patch.py')
        t263_mod = importlib.util.module_from_spec(t263_spec)
        t263_spec.loader.exec_module(t263_mod)
        t263_rec = json.loads(TRACK263_RECEIPT.read_text())
        t263_state, t263_details = t263_mod.land_state(baked, t263_rec)
        assert t263_state == 'after', f'westbay-track263-delta must stay after: {t263_state} {t263_details}'
        print(f'PASS West Bay AFTER invariants: building-foundations verified (0 of {count} failures), '
              'westbay-track263-delta intact (after)')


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
    print('PASS westbay-corridor-delta')


if __name__ == '__main__':
    main()
