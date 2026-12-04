#!/usr/bin/env python3
"""Check the Canso Causeway corridor-shaping delta (#1556): synthetic make/install/rollback/refusals,
neighbour-seam keep box checks, committed receipt schema, and real baked land state (all-before or
all-after, never mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus building-foundations alignment when data/baked exists.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/cansocauseway-corridor-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('cansocauseway_corridor_patch', DELTA_DIR / 'patch.py')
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
    """Verify seam_keep_boxes protects Canso Causeway's West Bay, Point Tupper, and Judique seams."""
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    import road_ground
    cc_boxes = road_ground.seam_keep_boxes(areas.CANSOCAUSEWAY)
    assert any(x0 < 628364 < x1 and y0 <= 5058276 and y1 >= 5072612 for x0, y0, x1, y1 in cc_boxes), \
        f'Missing E=628364 West Bay seam keep box: {cc_boxes}'
    assert any(y0 < 5060324 < y1 and x0 <= 620172 and x1 >= 628364 for x0, y0, x1, y1 in cc_boxes), \
        f'Missing N=5060324 Point Tupper north seam keep box: {cc_boxes}'
    assert any(x0 < 620172 < x1 and y0 <= 5054180 and y1 >= 5060324 for x0, y0, x1, y1 in cc_boxes), \
        f'Missing E=620172 Point Tupper west seam keep box: {cc_boxes}'
    assert any(y0 < 5070564 < y1 and x0 <= 616076 and x1 >= 628364 for x0, y0, x1, y1 in cc_boxes), \
        f'Missing N=5070564 Judique south seam keep box: {cc_boxes}'
    assert any(y0 < 5072612 < y1 and x0 <= 616076 and x1 >= 628364 for x0, y0, x1, y1 in cc_boxes), \
        f'Missing N=5072612 Judique north overlap seam keep box: {cc_boxes}'
    # Inside seam box (on seam and 1 m inside for L7 halve) -> kept == 0; far interior -> kept == 1.
    for e, n in (
        (628364.0, 5065000.0), (628363.0, 5065000.0),
        (624000.0, 5060324.0), (624000.0, 5060325.0),
        (620172.0, 5057000.0), (620173.0, 5057000.0),
        (622000.0, 5070564.0), (622000.0, 5072612.0),
    ):
        assert float(road_ground.kept(e, n, cc_boxes)) == 0.0, f'Expected kept==0 at seam ({e}, {n})'
    assert float(road_ground.kept(623500.0, 5065000.0, cc_boxes)) == 1.0
    print(f'PASS seam_keep_boxes protects West Bay, Point Tupper (N & W), and Judique seams ({len(cc_boxes)} strips)')


def check_install_and_refusals():
    """Test stage path guards, make, verify, install, idempotence, rollback, manifest preservation, and refusals."""
    with tempfile.TemporaryDirectory(prefix='cansocauseway-corridor-check-') as tmp_str:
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
        (pack_before / '8/130_170.png').write_bytes(b'tile-before')
        (pack_after / '8/130_170.png').write_bytes(b'tile-after')
        (pack_before / 'bridge-decks.bin').write_bytes(b'DECK_BEFORE')
        (pack_after / 'bridge-decks.bin').write_bytes(b'DECK_AFTER_')
        (pack_before / 'building-foundations.json').write_bytes(b'{"source":"abc","foundations":{}}\n')
        (pack_after / 'building-foundations.json').write_bytes(b'{"source":"abc","foundations":{"1":12.3}}\n')

        base_manifest = {
            'area': {'id': 'cansocauseway', 'name': 'Canso Causeway and Troy'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5103332],
            'size': 65536,
            'mid': [616076.0, 5054180.0, 628364.0, 5072612.0],
            'keepKey': {'v': 99},
            'height': {'scale': 0.01, 'offset': -100, 'min': -4.0, 'max': 334.72},
            'levels': {'8': ['130_170']},
            'streams': {'file': 'streams.json', 'count': 248},
        }
        after_manifest = dict(base_manifest)
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 3 and receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'roads.json').exists(), 'unchanged files must not enter delta'

        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('parent-directory component', patch.assert_safe_stage_output, data / 'baked/new/../../escaped-stage', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')

        # Unowned manifest change refused by make()
        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm['streams'] = {'file': 'streams.json', 'count': 999}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        # Install, idempotence, rollback, idempotence; unrelated manifest key survives
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'installed'
        assert patch.land_state(baked, receipt, predecessors=()) == ('after', [])
        assert json.loads((pack_before / 'manifest.json').read_text())['keepKey'] == {'v': 99}
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-installed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'rolled-back'
        assert patch.land_state(baked, receipt, predecessors=()) == ('before', [])
        assert json.loads((pack_before / 'manifest.json').read_text())['keepKey'] == {'v': 99}
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=()) == 'already-before'

        # Predecessor enforcement (e.g. causeway-streams-dedupe): out-of-order streams.json or manifest['streams']
        # must report mixed and refuse install/rollback without mutating disk.
        pred_before = tmp / 'pred-before'
        shutil.copytree(baked, pred_before)
        (pred_before / patch.PACK / 'streams.json').write_bytes(b'{"streams":[1,2]}\n')
        (pred_before / patch.PACK / 'bridge-decks.bin').write_bytes(b'DECK_PRE_DD')
        pm = json.loads((pred_before / patch.PACK / 'manifest.json').read_text())
        pm['streams'] = {'file': 'streams.json', 'count': 318}
        (pred_before / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(pm))
        (pack_before / 'streams.json').write_bytes(b'{"streams":[1]}\n')
        (pack_after / 'streams.json').write_bytes(b'{"streams":[1]}\n')
        pred_rec = patch.make(pred_before, baked, tmp / 'pred-delta', verify=False,
                              owned_manifest_keys=('streams',), issue=None)
        assert patch.land_state(baked, receipt, predecessors=[pred_rec]) == ('before', [])
        assert patch.install(delta, baked, receipt_path=receipt_file, predecessors=[pred_rec]) == 'installed'
        assert patch.land_state(baked, receipt, predecessors=[pred_rec]) == ('after', [])
        # Corrupting predecessor streams.json back to pre-dedupe bytes must yield mixed and refuse rollback/install.
        (pack_before / 'streams.json').write_bytes(b'{"streams":[1,2]}\n')
        assert patch.land_state(baked, receipt, predecessors=[pred_rec])[0] == 'mixed'
        refused('required predecessor delta is not cleanly installed', patch.rollback, delta, baked,
                receipt_path=receipt_file, predecessors=[pred_rec])
        refused('required predecessor delta is not cleanly installed', patch.install, delta, baked,
                receipt_path=receipt_file, predecessors=[pred_rec])
        assert (pack_before / '8/130_170.png').read_bytes() == b'tile-after'
        # Restore deduped streams.json, then corrupt manifest['streams'] -> must also yield mixed and refuse.
        (pack_before / 'streams.json').write_bytes(b'{"streams":[1]}\n')
        m_cur = json.loads((pack_before / 'manifest.json').read_text())
        m_saved = dict(m_cur)
        m_cur['streams'] = {'file': 'streams.json', 'count': 318}
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(m_cur))
        assert patch.land_state(baked, receipt, predecessors=[pred_rec])[0] == 'mixed'
        refused('required predecessor delta is not cleanly installed', patch.rollback, delta, baked,
                receipt_path=receipt_file, predecessors=[pred_rec])
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(m_saved))
        assert patch.rollback(delta, baked, receipt_path=receipt_file, predecessors=[pred_rec]) == 'rolled-back'
        # Missing configured predecessor receipt must fail loudly rather than silently skipping checks.
        refused('Missing required predecessor receipt', patch.load_predecessor_receipts, (tmp / 'no-such-pred.json',))

        # Partial/orphaned pack fails; missing pack skips cleanly
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt)
        check_real_land(tmp / 'no-baked', receipt)
        print('PASS synthetic make/install/rollback lifecycle and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1556
    assert receipt.get('area') == 'cansocauseway' and receipt.get('pack') == 'areas/cansocauseway'
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    assert receipt['beforeMid'] == receipt['afterMid'] == [616076.0, 5054180.0, 628364.0, 5072612.0]
    files = {f['file']: f for f in receipt['files']}
    assert receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
    assert receipt['counts']['replaced'] == len(files) >= 700
    for must_have in (
        'areas/cansocauseway/building-foundations.json',
        'areas/cansocauseway/bridge-decks.bin',
    ):
        assert must_have in files, f'Missing expected file in receipt: {must_have}'
    # Must chain cleanly from causeway-streams-dedupe on bridge-decks.bin.
    dedupe = json.loads((ROOT / 'tools/causeway-streams-dedupe/hashes.json').read_text())
    dedupe_files = {f['file']: f for f in dedupe['files']}
    assert files['areas/cansocauseway/bridge-decks.bin']['before'] == dedupe_files['areas/cansocauseway/bridge-decks.bin']['sha256'], \
        'bridge-decks.bin before sha256 does not chain from causeway-streams-dedupe'
    # Only L7/L8 height tiles, building-foundations.json, and bridge-decks.bin may change.
    for rel in files:
        sub = rel[len(patch.PACK) + 1:]
        ok = (
            sub in ('building-foundations.json', 'bridge-decks.bin')
            or (sub.startswith(('7/', '8/')) and sub.endswith('.png') and not sub.endswith('.r.png'))
        )
        assert ok, f'Unexpected file in Canso Causeway corridor delta: {rel}'
    print(f'PASS committed receipt schema ({len(files)} replaced files, {receipt["counts"]["totalBytes"]:,} bytes, chains from causeway-streams-dedupe)')
    return receipt


def check_real_land(baked: Path, receipt: dict):
    cc = baked / patch.PACK
    if not (cc / 'manifest.json').is_file():
        if cc.exists() or cc.is_symlink():
            raise AssertionError(f'Canso Causeway land folder exists without manifest.json: {cc}')
        if baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing Canso Causeway pack in populated baked land root: {baked}')
        print('NO LAND: no baked cansocauseway land on this host; land state check skipped')
        return
    later = patch.load_later_receipts()
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'Canso Causeway corridor delta land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Canso Causeway corridor delta land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        foundations = json.loads((cc / 'building-foundations.json').read_text())
        buildings_sha = patch.sha((cc / 'buildings.json').read_bytes())
        assert foundations.get('source') == buildings_sha, (
            f'building-foundations.json source {foundations.get("source")} != buildings.json {buildings_sha}'
        )
        audit_spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
        audit = importlib.util.module_from_spec(audit_spec)
        audit_spec.loader.exec_module(audit)
        failures, count = audit.audit_pack(cc, area='cansocauseway', verify=True)
        assert not failures, f'building-terrain-audit failed on cansocauseway: {failures[:5]}'
        print(f'PASS Canso Causeway AFTER invariants: building-foundations verified (0 of {count} failures)')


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
    print('PASS cansocauseway-corridor-delta')


if __name__ == '__main__':
    main()
