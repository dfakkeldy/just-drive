#!/usr/bin/env python3
"""Check the Troy-to-West Bay land extension delta (#1475): synthetic make/install/rollback/refusals,
committed receipt schema, and real baked land state (installed 'after', never before or mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus West Bay boundary continuity when data/baked exists.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/troy-westbay-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# Installed in data/baked (28 Nov 2026); require 'after' (all-before or mixed fails).
EXPECT = 'after'

spec = importlib.util.spec_from_file_location('troy_westbay_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def check_install_and_refusals():
    """Test stage path guards, make, verify, install, idempotence, rollback, manifest preservation, and all refusals."""
    with tempfile.TemporaryDirectory(prefix='troy-westbay-check-') as tmp_str:
        tmp = Path(tmp_str)
        data = tmp / 'data'
        baked = data / 'baked'
        after_src = tmp / 'after-baked'
        delta = tmp / 'delta'

        pack_before = baked / patch.PACK
        pack_after = after_src / patch.PACK
        pack_before.mkdir(parents=True, exist_ok=True)
        pack_after.mkdir(parents=True, exist_ok=True)

        # Synthetic files: 1 unchanged, 2 replaced, 2 added.
        (pack_before / 'unchanged.bin').write_bytes(b'same-bytes')
        (pack_after / 'unchanged.bin').write_bytes(b'same-bytes')
        (pack_before / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (pack_after / 'roads.json').write_bytes(b'{"roads":[1,2]}\n')
        (pack_before / '5').mkdir()
        (pack_after / '5').mkdir()
        (pack_before / '5/16_15.png').write_bytes(b'tile-16-before')
        (pack_after / '5/16_15.png').write_bytes(b'tile-16-after')
        (pack_after / '5/17_15.png').write_bytes(b'tile-17-added')
        (pack_after / 'paved').mkdir()
        (pack_after / 'paved/136_120.r8').write_bytes(b'\x01' * 16)

        base_manifest = {
            'area': {'id': 'cansocauseway', 'name': 'Canso Causeway and Troy'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5103332],
            'size': 65536,
            'keepKey': {'v': 99},
            'buildingStyles': {'file': 'building-styles.json', 'count': 10},
            'cemeteries': {'file': 'cemeteries.json', 'count': 1},
            'cover': {'file': 'cover.png', 'xmax': 626316},
            'height': {'scale': 0.01, 'offset': -100},
            'levels': {'5': ['16_15']},
            'mid': [616076, 5054180, 626316, 5072612],
            'paved': {'file': 'paved/index.json', 'tiles': 1},
            'props': {'file': 'props.json', 'mailboxes': 10},
            'roads': {'file': 'roads.json', 'levels': {'5': ['16_15']}},
            'streams': {'file': 'streams.json', 'runs': 5},
            'trees': {'levels': {'8': ['135_120']}, 'count': 100},
        }
        after_manifest = dict(
            base_manifest,
            levels={'5': ['16_15', '17_15']},
            mid=[616076.0, 5054180.0, 628364.0, 5072612.0],
            paved={'file': 'paved/index.json', 'tiles': 2},
            roads={'file': 'roads.json', 'levels': {'5': ['16_15', '17_15']}},
        )
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        # Stage output guards (existing, source overlap, data/baked, data/site, case-insensitive APFS aliases).
        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 2 and receipt['counts']['added'] == 2 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'unchanged.bin').exists(), 'unchanged files must not enter delta'

        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('separate from source', patch.assert_safe_stage_output, baked / 'new-out', baked)
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'BAKED/new-stage', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'SITE/new-stage', tmp / 'other-src')
        if (data / 'BAKED').exists():
            refused('separate from source', patch.assert_safe_stage_output, data / 'BAKED/new-stage', baked)
        patch.assert_safe_stage_output(tmp / 'brand-new-stage', baked, after_src)

        # Unowned manifest change refused by make().
        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm['village'] = [1, 2]
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        # Source-pack symlink refused by make() (cannot exfiltrate files outside source pack).
        sym_after = tmp / 'sym-after'
        shutil.copytree(after_src, sym_after)
        outside = tmp / 'outside-secret.txt'
        outside.write_bytes(b'outside')
        (sym_after / patch.PACK / '5/17_16.png').symlink_to(outside)
        refused('Refusing symlink in source pack', patch.make, baked, sym_after, tmp / 'sym-out', verify=False)

        # Receipt validator refusals: traversal path, case-colliding path, non-hex digest, inconsistent counts.
        bad_path_rec = json.loads(patch.pretty_json(receipt))
        bad_path_rec['files'][0]['file'] = 'areas/cansocauseway/../westbay/roads.json'
        refused('Non-canonical receipt path', patch.validate_receipt, bad_path_rec)

        bad_case_rec = json.loads(patch.pretty_json(receipt))
        dup = dict(bad_case_rec['files'][0], file=bad_case_rec['files'][0]['file'].upper().replace('AREAS/CANSOCAUSEWAY/', 'areas/cansocauseway/'))
        bad_case_rec['files'].append(dup)
        refused('Duplicate or case-colliding', patch.validate_receipt, bad_case_rec)

        bad_hex_rec = json.loads(patch.pretty_json(receipt))
        bad_hex_rec['files'][0]['sha256'] = 'z' * 64
        refused('Invalid sha256 digest', patch.validate_receipt, bad_hex_rec)

        bad_cnt_rec = json.loads(patch.pretty_json(receipt))
        bad_cnt_rec['counts']['added'] += 1
        refused('Inconsistent receipt counts', patch.validate_receipt, bad_cnt_rec)

        bad_alias_rec = json.loads(patch.pretty_json(receipt))
        bad_alias_rec['files'][0]['file'] = 'areas/cansocauseway/Manifest.json'
        refused('reserved manifest file', patch.validate_receipt, bad_alias_rec)

        bad_patch_alias = json.loads(patch.pretty_json(receipt))
        bad_patch_alias['files'][0]['file'] = 'areas/cansocauseway/MANIFEST-PATCH.JSON'
        refused('reserved manifest file', patch.validate_receipt, bad_patch_alias)

        bad_pack_rec = json.loads(patch.pretty_json(receipt))
        bad_pack_rec['pack'] = 'areas/westbay'
        refused('Invalid receipt pack', patch.validate_receipt, bad_pack_rec)

        assert patch.land_state(baked, receipt) == ('before', [])

        # Tampered delta file refused.
        bad_delta = tmp / 'bad-delta'
        shutil.copytree(delta, bad_delta)
        (bad_delta / patch.PACK / '5/17_15.png').write_bytes(b'tampered')
        refused('Tampered delta file', patch.install, bad_delta, baked, receipt_path=receipt_file)

        # Foreign receipt refused.
        bad_rec = tmp / 'bad-rec'
        shutil.copytree(delta, bad_rec)
        (bad_rec / 'hashes.json').write_text('{"version":1,"files":[]}\n')
        refused('does not match committed receipt', patch.install, bad_rec, baked, receipt_path=receipt_file)

        # Unknown live bytes refused without writing backups.
        orig_roads = (pack_before / 'roads.json').read_bytes()
        (pack_before / 'roads.json').write_bytes(b'{"roads":[999]}\n')
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('Unknown live bytes', patch.install, delta, baked, receipt_path=receipt_file)
        assert not (delta / 'before').exists(), 'failed install must not write backups'
        (pack_before / 'roads.json').write_bytes(orig_roads)

        # Symlinked parent directory refusal (`wt/data -> data`).
        wt_link = tmp / 'wt/data'
        wt_link.parent.mkdir(parents=True, exist_ok=True)
        wt_link.symlink_to(data)
        refused('symlink', patch.install, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Clean install preserves unrelated manifest key (keepKey) and unchanged files.
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert (pack_before / 'unchanged.bin').read_bytes() == b'same-bytes'
        assert json.loads((pack_before / 'manifest.json').read_text())['keepKey'] == {'v': 99}
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'already-installed'

        # All-after repeat install with a missing rollback backup must refuse.
        saved_bak = (delta / 'before' / patch.PACK / 'roads.json').read_bytes()
        (delta / 'before' / patch.PACK / 'roads.json').unlink()
        refused('Missing backup', patch.install, delta, baked, receipt_path=receipt_file)
        (delta / 'before' / patch.PACK / 'roads.json').write_bytes(saved_bak)

        # Rollback through symlinked parent refused.
        refused('symlink', patch.rollback, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Rollback preserves unrelated manifest keys added after install and deletes added files.
        m = json.loads((pack_before / 'manifest.json').read_text())
        m['laterKey'] = 42
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(m))
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        assert not (pack_before / '5/17_15.png').exists(), 'added tile must be removed on rollback'
        assert not (pack_before / 'paved/136_120.r8').exists(), 'added paved tile must be removed on rollback'
        restored_m = json.loads((pack_before / 'manifest.json').read_text())
        assert restored_m['keepKey'] == {'v': 99} and restored_m['laterKey'] == 42
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'already-before'

        # Interrupted install between files and manifest.json: both retry install and rollback recover cleanly.
        real_write = patch._atomic_write

        def fail_on_manifest(target: Path, payload: bytes):
            if target.name == 'manifest.json':
                raise OSError('injected failure on manifest.json')
            return real_write(target, payload)

        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file)
                raise AssertionError('expected injected install failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])

        # Interrupted rollback -> retry rollback recovers to clean before.
        def fail_on_roads(target: Path, payload: bytes):
            if target.name == 'roads.json' and target.parent == pack_before:
                raise OSError('injected failure on roads.json')
            return real_write(target, payload)

        patch._atomic_write = fail_on_roads
        try:
            try:
                patch.rollback(delta, baked, receipt_path=receipt_file)
                raise AssertionError('expected injected rollback failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        if EXPECT is not None:
            refused(f'expected {EXPECT}', check_real_land, baked, receipt, later=())
        # Partial/orphaned Canso pack without manifest.json must fail instead of skipping as NO LAND.
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt, later=())
        # Missing pack still skips cleanly on clean-clone CI without data/.
        check_real_land(tmp / 'no-baked', receipt, later=())
        # AFTER land check must refuse when West Bay manifest is missing (never silently skip seam checks).
        refused('Missing West Bay manifest', check_real_land, after_src, receipt, later=())

        # Later-delta composition: cleanly installed later receipt accepted; half-installed or non-chaining refused.
        later_after = tmp / 'later-after'
        shutil.copytree(after_src, later_after)
        (later_after / patch.PACK / 'roads.json').write_bytes(b'{"roads":[1,2,3]}\n')
        lm = json.loads((later_after / patch.PACK / 'manifest.json').read_text())
        lm['streams'] = {'file': 'streams.json', 'runs': 4}
        (later_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(lm))
        later_rec = patch.make(after_src, later_after, tmp / 'later-delta', verify=False,
                               owned_manifest_keys=('streams',), issue=None)
        assert patch.land_state(after_src, receipt, later=(later_rec,)) == ('after', [])
        assert patch.land_state(later_after, receipt, later=(later_rec,)) == ('after', [])
        # Half-installed later delta (file updated, manifest not updated) must stay mixed.
        half_later = tmp / 'half-later'
        shutil.copytree(after_src, half_later)
        (half_later / patch.PACK / 'roads.json').write_bytes(b'{"roads":[1,2,3]}\n')
        assert patch.land_state(half_later, receipt, later=(later_rec,))[0] == 'mixed'
        # Non-chaining later receipt (wrong before sha) must not compose.
        bad_later = json.loads(patch.pretty_json(later_rec))
        bad_later['files'][0]['before'] = '0' * 64
        assert patch.land_state(later_after, receipt, later=(bad_later,))[0] == 'mixed'
        # Two-step later chain touching the same file (like streams-dedupe -> corridor-delta on bridge-decks.bin):
        # clean 2-step chain passes; half-installed 2nd step stays mixed.
        later2_after = tmp / 'later2-after'
        shutil.copytree(later_after, later2_after)
        (later2_after / patch.PACK / 'roads.json').write_bytes(b'{"roads":[1,2,3,4]}\n')
        (later2_after / patch.PACK / '5/16_15.png').write_bytes(b'tile-16-step2')
        later2_rec = patch.make(later_after, later2_after, tmp / 'later2-delta', verify=False,
                                owned_manifest_keys=('height',), issue=None)
        assert patch.land_state(later2_after, receipt, later=(later_rec, later2_rec)) == ('after', [])
        half_later2 = tmp / 'half-later2'
        shutil.copytree(later_after, half_later2)
        (half_later2 / patch.PACK / 'roads.json').write_bytes(b'{"roads":[1,2,3,4]}\n')
        assert patch.land_state(half_later2, receipt, later=(later_rec, later2_rec))[0] == 'mixed'
        # Successor-only file replaced on its own (neither troy nor dedupe owns it): both verifiers must report mixed.
        disjoint_after = tmp / 'disjoint-after'
        shutil.copytree(later_after, disjoint_after)
        (disjoint_after / patch.PACK / '5/18_15.png').write_bytes(b'tile-disjoint-after')
        (disjoint_after / patch.PACK / '5/19_15.png').write_bytes(b'tile-disjoint-after-2')
        disjoint_rec = patch.make(later_after, disjoint_after, tmp / 'disjoint-delta', verify=False,
                                  owned_manifest_keys=('height',), issue=None)
        part_disjoint = tmp / 'part-disjoint'
        shutil.copytree(later_after, part_disjoint)
        (part_disjoint / patch.PACK / '5/18_15.png').write_bytes(b'tile-disjoint-after')
        assert patch.land_state(part_disjoint, receipt, later=(later_rec, disjoint_rec))[0] == 'mixed'
        assert patch.land_state(part_disjoint, later_rec, later=(disjoint_rec,))[0] == 'mixed'
        # Incompatible successor receipt (stale before hash on an overlapping file) must return mixed in land_state
        # and refuse install/rollback instead of silently ignoring the successor.
        stale_succ = json.loads(patch.pretty_json(disjoint_rec))
        stale_succ['files'].append({'file': f'{patch.PACK}/roads.json', 'before': '0' * 64, 'sha256': '1' * 64, 'bytes': 10})
        stale_succ['counts']['replaced'] += 1
        stale_succ['counts']['totalFiles'] += 1
        stale_succ['counts']['totalBytes'] += 10
        assert patch.land_state(part_disjoint, receipt, later=(later_rec, stale_succ))[0] == 'mixed'
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        refused('Incompatible receipt chain', patch.rollback, delta, baked, receipt_path=receipt_file, later=(bad_later,))
        refused('Incompatible receipt chain', patch.install, delta, baked, receipt_path=receipt_file, later=(bad_later,))
        refused('Missing configured later receipt', patch.load_later_receipts, (tmp / 'no-such-later.json',))
        # Interrupted corridor operation marker blocks older install, rollback, and land_state.
        marker = baked / patch.PACK / patch._CORRIDOR_MARKER
        marker.write_bytes(b'{"op":"install","receiptSha":"deadbeef"}\n')
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('later delta operation is in progress', patch.rollback, delta, baked, receipt_path=receipt_file)
        refused('later delta operation is in progress', patch.install, delta, baked, receipt_path=receipt_file)
        marker.unlink()
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        print('PASS synthetic make/install/rollback lifecycle, interrupted-write recovery, manifest preservation, later composition, and all refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1475
    assert receipt.get('area') == 'cansocauseway' and receipt.get('pack') == 'areas/cansocauseway'
    assert receipt.get('beforeMid') == [616076, 5054180, 626316, 5072612]
    assert receipt.get('afterMid') == [616076.0, 5054180.0, 628364.0, 5072612.0]
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    l5_before = set(receipt['beforeManifest']['levels']['5'])
    l5_after = set(receipt['afterManifest']['levels']['5'])
    added_l5 = sorted(l5_after - l5_before)
    assert added_l5 == [f'17_{j}' for j in range(15, 24)], f'Expected 9 L5 tiles 17_15..17_23, got {added_l5}'
    assert not (l5_before - l5_after), 'Existing L5 tiles must not be dropped'
    files = receipt.get('files', [])
    seen = {f['file'] for f in files}
    for must_have in (
        'areas/cansocauseway/roads.json',
        'areas/cansocauseway/buildings.json',
        'areas/cansocauseway/tall.json',
        'areas/cansocauseway/bridge-decks.bin',
        'areas/cansocauseway/paved/index.json',
    ):
        assert must_have in seen, f'Missing expected file in receipt: {must_have}'
    assert receipt.get('pavedArea', {}).get('area') == 'cansocauseway'
    assert receipt['pavedArea']['manifestKey'] == receipt['afterManifest']['paved']
    print(f'PASS committed receipt schema ({len(files)} files: {receipt["counts"]["replaced"]} replaced, '
          f'{receipt["counts"]["added"]} added, 9 new L5 tiles 17_15..17_23)')
    return receipt


def _check_westbay_shared_edges(cc: Path, wb: Path):
    """Verify every shared terrain PNG and road-field .r.png edge at E=628364 agrees byte-for-byte with West Bay."""
    import numpy as np
    from PIL import Image

    height_edges = 0
    road_edges = 0
    for lv, ci, wi in ((5, 17, 18), (6, 35, 36), (7, 71, 72), (8, 143, 144)):
        cc_dir, wb_dir = cc / str(lv), wb / str(lv)
        cc_h = {int(p.stem.split('_')[1]): p for p in cc_dir.glob(f'{ci}_*.png') if '.' not in p.stem}
        wb_h = {int(p.stem.split('_')[1]): p for p in wb_dir.glob(f'{wi}_*.png') if '.' not in p.stem}
        for j in sorted(cc_h.keys() & wb_h.keys()):
            a = np.asarray(Image.open(cc_h[j]))
            b = np.asarray(Image.open(wb_h[j]))
            assert np.array_equal(a[:, -1, :], b[:, 0, :]), f'L{lv} terrain edge mismatch at E=628364: {ci}_{j}.png vs {wi}_{j}.png'
            height_edges += 1
        cc_r = {int(p.name.split('_')[1].split('.')[0]): p for p in cc_dir.glob(f'{ci}_*.r.png')}
        wb_r = {int(p.name.split('_')[1].split('.')[0]): p for p in wb_dir.glob(f'{wi}_*.r.png')}
        for j in sorted(cc_r.keys() & wb_r.keys()):
            a = np.asarray(Image.open(cc_r[j]))
            b = np.asarray(Image.open(wb_r[j]))
            assert np.array_equal(a[:, -1, :], b[:, 0, :]), f'L{lv} road-field edge mismatch at E=628364: {ci}_{j}.r.png vs {wi}_{j}.r.png'
            road_edges += 1
    assert height_edges >= 50 and road_edges >= 40, f'Unexpectedly few shared West Bay edges: {height_edges} height, {road_edges} road'
    print(f'PASS West Bay shared edges at E=628364: {height_edges} terrain PNG edges and {road_edges} road-field edges byte-identical across L5-L8')


def check_real_land(baked: Path, receipt: dict, *, later=None):
    cc = baked / patch.PACK
    if not (cc / 'manifest.json').is_file():
        if cc.exists() or cc.is_symlink():
            raise AssertionError(f'Canso Causeway land folder exists without manifest.json: {cc}')
        print('NO LAND: no baked cansocauseway land on this host; land state check skipped')
        return
    later = patch.load_later_receipts() if later is None else later
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'Troy-to-West Bay land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Troy-to-West Bay land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        # Confirm zero gap between cansocauseway east edge and westbay west edge, shared edges agree, and linking roads meet at E=628364.
        wb = baked / 'areas/westbay'
        wb_m_path = wb / 'manifest.json'
        assert wb_m_path.is_file(), f'Missing West Bay manifest for AFTER seam verification: {wb_m_path}'
        cc_m = json.loads((cc / 'manifest.json').read_text())
        wb_m = json.loads(wb_m_path.read_text())
        assert cc_m['mid'][2] == wb_m['mid'][0] == 628364, \
            f'Expected cansocauseway east edge to meet westbay west edge at 628364, got {cc_m["mid"][2]} vs {wb_m["mid"][0]}'
        _check_westbay_shared_edges(cc, wb)
        cc_roads = json.loads((cc / 'roads.json').read_text())['roads']
        wb_roads = json.loads((wb / 'roads.json').read_text())['roads']
        linking = [
            'Highway 105',
            'Long Stretch Road',
            'MacGregor Lane',
            'MacIntyre Mountain Road',
            'MacIntyre Road',
            'MacMaster Road',
        ]
        for name in linking:
            cc_pts = [p for r in cc_roads if r.get('name') == name for p in r['pts'] if abs(p[0] - 628364) <= 2.0]
            wb_pts = [p for r in wb_roads if r.get('name') == name for p in r['pts'] if abs(p[0] - 628364) <= 2.0]
            assert cc_pts and wb_pts, f'{name} missing boundary point at E=628364'
            gap = min(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5 for a in cc_pts for b in wb_pts)
            assert gap < 1.0, f'{name} boundary gap at E=628364 is {gap:.2f} m'
        print(f'PASS zero gap at E=628364; all {len(linking)} named linking roads meet West Bay (<1 m)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_install_and_refusals()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS troy-westbay-delta')


if __name__ == '__main__':
    main()
