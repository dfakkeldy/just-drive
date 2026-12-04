#!/usr/bin/env python3
"""Check the Port Hood corridor-shaping delta (#1556): synthetic make/install/rollback/refusals,
committed receipt schema, and real baked land state (all-before or all-after, never mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus building-foundations alignment when data/baked exists.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/porthood-corridor-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('porthood_corridor_patch', DELTA_DIR / 'patch.py')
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
    """Test stage path guards, make, verify, install, idempotence, rollback, multi-step chain, and all refusals."""
    with tempfile.TemporaryDirectory(prefix='porthood-corridor-check-') as tmp_str:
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
        (pack_before / 'building-foundations.json').write_bytes(b'{"source":"abc","rows":"AA=="}\n')
        (pack_after / 'building-foundations.json').write_bytes(b'{"source":"abc","rows":"AQ=="}\n')
        (pack_before / 'bridge-decks.bin').write_bytes(b'DECK_BEFORE')
        (pack_after / 'bridge-decks.bin').write_bytes(b'DECK_AFTER_')
        (pack_before / '8').mkdir()
        (pack_after / '8').mkdir()
        (pack_before / '8/80_150.png').write_bytes(b'tile-before')
        (pack_after / '8/80_150.png').write_bytes(b'tile-after')

        base_manifest = {
            'area': {'id': 'porthood', 'name': 'Port Hood'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5136100],
            'size': 65536,
            'mid': [607884.0, 5086948.0, 620172.0, 5103332.0],
            'keepKey': {'v': 7},
            'height': {'scale': 0.01, 'offset': -100},
            'levels': {'8': ['80_150']},
            'roads': {'file': 'roads.json'},
        }
        after_manifest = dict(
            base_manifest,
            height={'scale': 0.01, 'offset': -100, 'min': -4.0, 'max': 430.74},
        )
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 3 and receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'roads.json').exists(), 'unchanged files must not enter delta'

        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('separate from source', patch.assert_safe_stage_output, baked / 'new-out', baked)
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')
        refused('parent-directory component', patch.assert_safe_stage_output, data / 'baked/new/../../stage', baked)

        stage_parent_real = tmp / 'stage-parent-real'
        stage_parent_real.mkdir()
        stage_parent_link = tmp / 'stage-parent-link'
        stage_parent_link.symlink_to(stage_parent_real)
        refused('symlink', patch.assert_safe_stage_output, stage_parent_link / 'new-stage', baked)

        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm['keepKey'] = {'v': 99}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        sym_after = tmp / 'sym-after'
        shutil.copytree(after_src, sym_after)
        outside = tmp / 'outside-secret.txt'
        outside.write_bytes(b'outside')
        (sym_after / patch.PACK / '8/80_151.png').symlink_to(outside)
        refused('Refusing symlink in source pack', patch.make, baked, sym_after, tmp / 'sym-out', verify=False)

        # Receipt validation refusals
        bad_path_rec = json.loads(patch.pretty_json(receipt))
        bad_path_rec['files'][0]['file'] = 'areas/porthood/../mabou/bridge-decks.bin'
        refused('Non-canonical receipt path', patch.validate_receipt, bad_path_rec)

        bad_case_rec = json.loads(patch.pretty_json(receipt))
        dup = dict(bad_case_rec['files'][0], file='areas/porthood/BRIDGE-DECKS.BIN')
        bad_case_rec['files'].append(dup)
        refused('Duplicate or case-colliding', patch.validate_receipt, bad_case_rec)

        bad_hex_rec = json.loads(patch.pretty_json(receipt))
        bad_hex_rec['files'][0]['sha256'] = 'z' * 64
        refused('Invalid sha256 digest', patch.validate_receipt, bad_hex_rec)

        bad_cnt_rec = json.loads(patch.pretty_json(receipt))
        bad_cnt_rec['counts']['replaced'] += 1
        refused('Inconsistent receipt counts', patch.validate_receipt, bad_cnt_rec)

        bad_alias_rec = json.loads(patch.pretty_json(receipt))
        bad_alias_rec['files'][0]['file'] = 'areas/porthood/Manifest.json'
        refused('reserved manifest file', patch.validate_receipt, bad_alias_rec)

        bad_scope_rec = json.loads(patch.pretty_json(receipt))
        bad_scope_rec['manifestKeys'].append('roads')
        refused('outside declared ownership', patch.validate_receipt, bad_scope_rec)

        bad_mid_rec = json.loads(patch.pretty_json(receipt))
        bad_mid_rec['afterMid'] = [0, 0, 1, 1]
        refused('without owning mid', patch.validate_receipt, bad_mid_rec)

        missing_before_rec = json.loads(patch.pretty_json(receipt))
        del missing_before_rec['files'][0]['before']
        refused('explicitly include before and sha256', patch.validate_receipt, missing_before_rec)

        assert patch.land_state(baked, receipt) == ('before', [])

        # Tampered delta, foreign receipt, unknown live bytes refused without creating backups
        bad_delta = tmp / 'bad-delta'
        shutil.copytree(delta, bad_delta)
        (bad_delta / patch.PACK / '8/80_150.png').write_bytes(b'tampered')
        refused('Tampered delta file', patch.install, bad_delta, baked, receipt_path=receipt_file)

        bad_rec = tmp / 'bad-rec'
        shutil.copytree(delta, bad_rec)
        (bad_rec / 'hashes.json').write_text('{"version":1,"files":[]}\n')
        refused('does not match committed receipt', patch.install, bad_rec, baked, receipt_path=receipt_file)

        orig_tile = (pack_before / '8/80_150.png').read_bytes()
        (pack_before / '8/80_150.png').write_bytes(b'unknown-live')
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('Unknown live bytes', patch.install, delta, baked, receipt_path=receipt_file)
        assert not (delta / 'before').exists(), 'failed install must not write backups'
        (pack_before / '8/80_150.png').write_bytes(orig_tile)

        # Symlink parent refused on write, allowed on read-only land_state; inner symlink always refused
        wt_link = tmp / 'wt/data'
        wt_link.parent.mkdir(parents=True, exist_ok=True)
        wt_link.symlink_to(data)
        assert patch.land_state(wt_link / 'baked', receipt) == ('before', [])
        refused('symlink', patch.install, delta, wt_link / 'baked', receipt_path=receipt_file)

        sym_baked = tmp / 'sym-baked'
        shutil.copytree(baked, sym_baked)
        ext_tile = tmp / 'ext-tile.png'
        ext_tile.write_bytes(orig_tile)
        (sym_baked / patch.PACK / '8/80_150.png').unlink()
        (sym_baked / patch.PACK / '8/80_150.png').symlink_to(ext_tile)
        refused('symlink inside baked', patch.land_state, sym_baked, receipt)

        # Install, idempotence, backup check, rollback preserving unrelated manifest keys
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert (pack_before / 'roads.json').read_bytes() == b'{"roads":[1]}\n'
        assert json.loads((pack_before / 'manifest.json').read_text())['keepKey'] == {'v': 7}
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'already-installed'

        saved_bak = (delta / 'before' / patch.PACK / '8/80_150.png').read_bytes()
        (delta / 'before' / patch.PACK / '8/80_150.png').unlink()
        refused('Missing backup', patch.install, delta, baked, receipt_path=receipt_file)
        (delta / 'before' / patch.PACK / '8/80_150.png').write_bytes(saved_bak)

        refused('symlink', patch.rollback, delta, wt_link / 'baked', receipt_path=receipt_file)

        m = json.loads((pack_before / 'manifest.json').read_text())
        m['laterKey'] = 42
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(m))
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        restored_m = json.loads((pack_before / 'manifest.json').read_text())
        assert restored_m['keepKey'] == {'v': 7} and restored_m['laterKey'] == 42
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'already-before'

        # Interrupted install and rollback recovery
        real_write = patch._base._atomic_write

        def fail_on_manifest(target: Path, payload: bytes):
            if target.name == 'manifest.json':
                raise OSError('injected failure on manifest.json')
            return real_write(target, payload)

        patch._base._atomic_write = fail_on_manifest
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file)
                raise AssertionError('expected injected install failure')
            except OSError:
                pass
        finally:
            patch._base._atomic_write = real_write
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])

        def fail_on_tile(target: Path, payload: bytes):
            if target.name == '80_150.png' and target.parent == pack_before / '8':
                raise OSError('injected failure on tile')
            return real_write(target, payload)

        patch._base._atomic_write = fail_on_tile
        try:
            try:
                patch.rollback(delta, baked, receipt_path=receipt_file)
                raise AssertionError('expected injected rollback failure')
            except OSError:
                pass
        finally:
            patch._base._atomic_write = real_write
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])

        # Later-delta chaining: clean successor passes verification; out-of-order install/rollback refused while successor is installed
        later_after = tmp / 'later-after'
        shutil.copytree(after_src, later_after)
        (later_after / patch.PACK / '8/80_152.png').write_bytes(b'tile-step-2')
        later_rec = patch.make(after_src, later_after, tmp / 'later-delta', verify=False, issue=None)
        assert patch.land_state(after_src, receipt, later=[later_rec]) == ('after', [])
        assert patch.land_state(later_after, receipt, later=[later_rec]) == ('after', [])
        # Install delta into baked, then apply disjoint successor tile on disk: rollback/install must refuse out-of-order mutation
        assert patch.install(delta, baked, receipt_path=receipt_file, later=[later_rec]) == 'installed'
        (baked / patch.PACK / '8/80_152.png').write_bytes(b'tile-step-2')
        refused('later delta is installed', patch.rollback, delta, baked, receipt_path=receipt_file, later=[later_rec])
        refused('later delta is installed', patch.install, delta, baked, receipt_path=receipt_file, later=[later_rec])
        (baked / patch.PACK / '8/80_152.png').unlink()
        assert patch.rollback(delta, baked, receipt_path=receipt_file, later=[later_rec]) == 'rolled-back'

        # Interrupted successor on shared files (successor restores one shared file back to S0 bytes, fails before second):
        # both predecessor install and rollback must refuse the ambiguous state without mutating disk.
        shared_after = tmp / 'shared-later-after'
        shutil.copytree(after_src, shared_after)
        (shared_after / patch.PACK / '8/80_150.png').write_bytes(b'tile-before')
        (shared_after / patch.PACK / 'bridge-decks.bin').write_bytes(b'DECK_STEP_2')
        shared_rec = patch.make(after_src, shared_after, tmp / 'shared-later-delta', verify=False, issue=None)
        assert patch.install(delta, baked, receipt_path=receipt_file, later=[shared_rec]) == 'installed'
        (baked / patch.PACK / '8/80_150.png').write_bytes(b'tile-before')
        refused('partially installed or ambiguous', patch.rollback, delta, baked, receipt_path=receipt_file, later=[shared_rec])
        refused('partially installed or ambiguous', patch.install, delta, baked, receipt_path=receipt_file, later=[shared_rec])
        assert (baked / patch.PACK / 'bridge-decks.bin').read_bytes() == b'DECK_AFTER_', 'refused mutation must not write disk'
        (baked / patch.PACK / '8/80_150.png').write_bytes(b'tile-after')
        assert patch.rollback(delta, baked, receipt_path=receipt_file, later=[shared_rec]) == 'rolled-back'

        # Interrupted 3rd delta whose partial writes happen to match clean S1 (or S0):
        # the in-progress marker must block predecessor rollback/install until the 3rd delta finishes or rolls back.
        s2_dir = tmp / 'chain3-s2'
        shutil.copytree(after_src, s2_dir)
        (s2_dir / patch.PACK / '8/80_150.png').write_bytes(b'tile-step-2')
        d2_dir = tmp / 'chain3-d2'
        d2_rec = patch.make(after_src, s2_dir, d2_dir, verify=False, issue=None)
        d2_rec_file = tmp / 'chain3-d2.json'
        d2_rec_file.write_bytes(patch.pretty_json(d2_rec))
        s3_dir = tmp / 'chain3-s3'
        shutil.copytree(s2_dir, s3_dir)
        (s3_dir / patch.PACK / '8/80_150.png').write_bytes(b'tile-after')
        (s3_dir / patch.PACK / '8/80_153.png').write_bytes(b'tile-step-3')
        d3_dir = tmp / 'chain3-d3'
        d3_rec = patch.make(s2_dir, s3_dir, d3_dir, verify=False, issue=None)
        d3_rec_file = tmp / 'chain3-d3.json'
        d3_rec_file.write_bytes(patch.pretty_json(d3_rec))
        assert patch.install(delta, baked, receipt_path=receipt_file, later=[d2_rec, d3_rec]) == 'installed'
        assert patch.install(d2_dir, baked, receipt_path=d2_rec_file, later=[d3_rec]) == 'installed'
        def fail_on_153(path: Path, data: bytes):
            if path.name == '80_153.png':
                raise OSError('simulated crash before adding 8/80_153.png')
            return real_write(path, data)
        patch._base._atomic_write = fail_on_153
        try:
            try:
                patch.install(d3_dir, baked, receipt_path=d3_rec_file)
                raise AssertionError('expected simulated crash in d3 install')
            except OSError:
                pass
        finally:
            patch._base._atomic_write = real_write
        # All tracked files now match clean S1, yet D3 was interrupted: D1 must refuse both rollback and install.
        assert patch.land_state(baked, receipt, later=[d2_rec, d3_rec])[0] == 'mixed'
        refused('another delta operation is in progress', patch.rollback, delta, baked, receipt_path=receipt_file, later=[d2_rec, d3_rec])
        refused('another delta operation is in progress', patch.install, delta, baked, receipt_path=receipt_file, later=[d2_rec, d3_rec])
        assert (baked / patch.PACK / '8/80_150.png').read_bytes() == b'tile-after'
        assert patch.rollback(d3_dir, baked, receipt_path=d3_rec_file) == 'rolled-back'
        assert patch.rollback(d2_dir, baked, receipt_path=d2_rec_file, later=[d3_rec]) == 'rolled-back'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, later=[d2_rec, d3_rec]) == 'rolled-back'

        # Interrupted D1 recovery when D2 adds a file and D3 removes that same file (file is still absent):
        # D1 retry and D1 rollback must both succeed.
        add_s2 = tmp / 'addrem-s2'
        shutil.copytree(after_src, add_s2)
        (add_s2 / patch.PACK / '8/80_154.png').write_bytes(b'ephemeral')
        add_d2_rec = patch.make(after_src, add_s2, tmp / 'addrem-d2', verify=False, issue=None)
        rem_s3 = tmp / 'addrem-s3'
        shutil.copytree(add_s2, rem_s3)
        (rem_s3 / patch.PACK / '8/80_154.png').unlink()
        rem_d3_rec = patch.make(add_s2, rem_s3, tmp / 'addrem-d3', verify=False, issue=None)
        def fail_on_deck(path: Path, data: bytes):
            if path.name == 'bridge-decks.bin' and path.is_relative_to(baked):
                raise OSError('simulated crash mid-D1 install')
            return real_write(path, data)
        patch._base._atomic_write = fail_on_deck
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file, later=[add_d2_rec, rem_d3_rec])
                raise AssertionError('expected simulated crash in D1 install')
            except OSError:
                pass
        finally:
            patch._base._atomic_write = real_write
        # Both retry (install) and recovery (rollback) of interrupted D1 must succeed.
        assert patch.rollback(delta, baked, receipt_path=receipt_file, later=[add_d2_rec, rem_d3_rec]) == 'rolled-back'
        patch._base._atomic_write = fail_on_deck
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file, later=[add_d2_rec, rem_d3_rec])
                raise AssertionError('expected simulated crash in D1 install')
            except OSError:
                pass
        finally:
            patch._base._atomic_write = real_write
        assert patch.install(delta, baked, receipt_path=receipt_file, later=[add_d2_rec, rem_d3_rec]) == 'installed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, later=[add_d2_rec, rem_d3_rec]) == 'rolled-back'

        # Missing pack skips cleanly on CI without data/; partial pack fails
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt)
        check_real_land(tmp / 'no-baked', receipt)
        print('PASS synthetic make/install/rollback lifecycle, interrupted-write recovery, later chain, and all refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1556
    assert receipt.get('area') == 'porthood' and receipt.get('pack') == 'areas/porthood'
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    assert receipt['beforeMid'] == receipt['afterMid'] == [607884.0, 5086948.0, 620172.0, 5103332.0]
    assert receipt['afterManifest']['height'] == {'scale': 0.01, 'offset': -100, 'min': -4.0, 'max': 430.74}
    files = receipt.get('files', [])
    seen = {f['file'] for f in files}
    for must_have in (
        'areas/porthood/building-foundations.json',
        'areas/porthood/bridge-decks.bin',
    ):
        assert must_have in seen, f'Missing expected file in receipt: {must_have}'
    for rel in seen:
        assert (
            rel in ('areas/porthood/building-foundations.json', 'areas/porthood/bridge-decks.bin')
            or (rel.startswith(('areas/porthood/7/', 'areas/porthood/8/')) and rel.endswith('.png') and not rel.endswith('.r.png'))
        ), f'Unexpected file outside corridor shaping scope: {rel}'
    assert receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
    print(f'PASS committed receipt schema ({len(files)} replaced files, {receipt["counts"]["totalBytes"]:,} bytes)')
    return receipt


def check_real_land(baked: Path, receipt: dict):
    ph = baked / patch.PACK
    if not (ph / 'manifest.json').is_file():
        if ph.exists() or ph.is_symlink():
            raise AssertionError(f'Port Hood land folder exists without manifest.json: {ph}')
        if baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing Port Hood pack in populated baked land root: {baked}')
        print('NO LAND: no baked land on this host; land state check skipped')
        return
    later = patch.load_later_receipts()
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'Port Hood corridor delta land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Port Hood corridor delta land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        foundations = json.loads((ph / 'building-foundations.json').read_text())
        buildings_sha = patch.sha((ph / 'buildings.json').read_bytes())
        assert foundations.get('source') == buildings_sha, (
            f'building-foundations.json source {foundations.get("source")} != buildings.json {buildings_sha}'
        )
        bta_spec = importlib.util.spec_from_file_location('bta', ROOT / 'tools/building-terrain-audit.py')
        bta = importlib.util.module_from_spec(bta_spec)
        bta_spec.loader.exec_module(bta)
        failures, count = bta.audit_pack(ph, area='porthood', verify=True)
        assert not failures, f'building-terrain-audit failed on porthood: {failures[:5]}'
        print(f'PASS Port Hood AFTER invariants: building-foundations verified (0 of {count} failures)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_install_and_refusals()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS porthood-corridor-delta')


if __name__ == '__main__':
    main()
