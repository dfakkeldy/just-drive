#!/usr/bin/env python3
"""Check the Judique building styles delta: synthetic lifecycle, refusals, receipt, land state, and remake.

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus byte-for-byte step-30 remake and hand-built site invariants when data/ exists.
"""
import argparse
import importlib.util
import json
import math
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/judique-styles-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts before or after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('judique_styles_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def _synthetic_building(bid: int, x: float, y: float, kind: str, length: float = 12.0, width: float = 8.0) -> dict:
    half = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    return {
        'id': bid,
        'x': x,
        'y': y,
        'ground': 15.0,
        'footprint': [[x + i * length / 2, y + j * width / 2] for i, j in half],
        'axisDeg': 90,
        'length': length,
        'width': width,
        'eave': 3.0,
        'ridge': 5.5,
        'roof': 'gable',
        'kind': kind,
        'confidence': 0.9,
        'nearRoad': 1,
        'roadDist': 12.0,
    }


def check_synthetic_lifecycle():
    """Verify synthetic make, stage guards, verify, install, idempotence, rollback, recovery, and all refusals."""
    with tempfile.TemporaryDirectory(prefix='judique-styles-check-') as tmp_str:
        tmp = Path(tmp_str)
        data = tmp / 'data'
        baked = data / 'baked'
        area = baked / 'areas/judique'
        area.mkdir(parents=True, exist_ok=True)

        buildings = [
            _synthetic_building(1, 617100.0, 5081400.0, 'house'),
            _synthetic_building(2, 617115.0, 5081405.0, 'shed', 6.0, 4.0),
            _synthetic_building(3, 617200.0, 5081500.0, 'barn', 18.0, 10.0),
        ]
        roads = [{'id': 1, 'pts': [[617000.0, 5081380.0], [617300.0, 5081380.0]]}]
        obs = json.loads((ROOT / patch.OBSERVED_REL).read_text())
        obs_path = tmp / 'observed.json'
        obs_path.write_bytes(patch.pretty_json(obs))

        before_styles = patch.compact_json({
            'version': 1, 'styles': {}, 'landmarks': [],
            'notes': 'No observed building styles for this area.',
        })
        before_manifest = {
            'crs': 'EPSG:2961',
            'buildingStyles': {'file': 'building-styles.json', 'count': 0},
            'paved': {'file': 'paved/index.json', 'tiles': 33},
            'tall': {'file': 'tall.json', 'turbines': 2},
            'keepKey': {'v': 9},
        }
        (area / 'buildings.json').write_bytes(patch.compact_json({'crs': 'EPSG:2961', 'buildings': buildings}))
        (area / 'roads.json').write_bytes(patch.compact_json({'roads': roads}))
        (area / 'building-styles.json').write_bytes(before_styles)
        (area / 'manifest.json').write_bytes(patch.compact_json(before_manifest))

        delta = tmp / 'stage'
        report = patch.make(baked, delta, verify=False, observed_path=obs_path)
        assert report['afterManifestBuildingStyles'] == {'file': 'building-styles.json', 'count': 3}
        assert report['files'][0]['styleCount'] == 3 and report['files'][0]['houseCount'] == 1
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(report))

        # Verify passes on clean stage and detects before land.
        patch.verify_delta(delta, report)
        assert patch.land_state(baked, report, observed_path=obs_path) == ('before', [])

        # Stage output guards (including symlinked parent and case-insensitive aliases like data/BAKED on APFS).
        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('separate from source', patch.assert_safe_stage_output, baked / 'new-out', baked)
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'BAKED/new-stage', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'SITE/new-stage', tmp / 'other-src')
        sym_parent = tmp / 'bakes-link'
        real_bakes = tmp / 'real-bakes'
        real_bakes.mkdir()
        sym_parent.symlink_to(real_bakes)
        refused('symlink', patch.assert_safe_stage_output, sym_parent / 'out', baked)
        patch.assert_safe_stage_output(real_bakes / 'out', baked)

        # Make with committed receipt passes byte-for-byte, and refuses mismatched receipt.
        delta2 = tmp / 'stage2'
        patch.make(baked, delta2, verify=True, receipt_path=receipt_file, observed_path=obs_path)
        bad_rec = tmp / 'bad-receipt.json'
        stale_rec = json.loads(patch.pretty_json(report))
        stale_rec['afterManifestBuildingStyles']['count'] = 99
        stale_rec['files'][0]['styleCount'] = 99
        bad_rec.write_bytes(patch.pretty_json(stale_rec))
        refused('STALE RECEIPT', patch.make, baked, tmp / 'stage-bad', verify=True, receipt_path=bad_rec, observed_path=obs_path)

        # Tampered delta / manifest-patch / SHA256SUMS / foreign receipt refusals.
        for label, needle, mutate in [
            ('tampered-styles', 'Tampered delta file', lambda d: (d / 'areas/judique/building-styles.json').write_bytes(b'{}')),
            ('tampered-patch', 'manifest-patch.json mismatch', lambda d: (d / 'areas/judique/manifest-patch.json').write_bytes(b'{"buildingStyles":{"count":0}}')),
            ('tampered-sums', 'SHA256SUMS mismatch', lambda d: (d / 'SHA256SUMS').write_bytes(b'0' * 64 + b'  hashes.json\n')),
            ('foreign-receipt', 'does not match committed receipt', lambda d: (d / 'hashes.json').write_bytes(b'{"version":1}\n')),
        ]:
            bad_d = tmp / f'bad-{label}'
            shutil.copytree(delta, bad_d)
            mutate(bad_d)
            refused(needle, patch.install, bad_d, baked, receipt_path=receipt_file, observed_path=obs_path)

        # Stale input refusals (buildings.json, roads.json, observed_styles).
        orig_buildings = (area / 'buildings.json').read_bytes()
        (area / 'buildings.json').write_bytes(b'{"crs":"EPSG:2961","buildings":[]}\n')
        assert patch.land_state(baked, report, observed_path=obs_path)[0] == 'mixed'
        refused('STALE LAND', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        assert not (delta / 'before').exists(), 'refused install must not write backup'
        (area / 'buildings.json').write_bytes(orig_buildings)

        orig_roads = (area / 'roads.json').read_bytes()
        (area / 'roads.json').write_bytes(b'{"roads":[]}\n')
        refused('STALE LAND', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        (area / 'roads.json').write_bytes(orig_roads)

        # Unknown live building-styles.json refusal.
        (area / 'building-styles.json').write_bytes(b'{"version":1,"styles":{"1":{}}}\n')
        refused('Unknown live bytes', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        (area / 'building-styles.json').write_bytes(before_styles)

        # Symlinked baked root refusal on install/rollback, while read-only land_state accepts outer symlink.
        wt_link = tmp / 'wt/data'
        wt_link.parent.mkdir(parents=True, exist_ok=True)
        wt_link.symlink_to(data)
        assert patch.land_state(wt_link / 'baked', report, observed_path=obs_path) == ('before', [])
        refused('symlink', patch.install, delta, wt_link / 'baked', receipt_path=receipt_file, observed_path=obs_path)

        # Clean install preserves unrelated manifest keys, preserves file permissions (0644), and is idempotent.
        os.chmod(area / 'building-styles.json', 0o644)
        os.chmod(area / 'manifest.json', 0o644)
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        assert stat.S_IMODE((area / 'building-styles.json').stat().st_mode) == 0o644, 'install must preserve 0644 mode'
        assert stat.S_IMODE((area / 'manifest.json').stat().st_mode) == 0o644, 'install must preserve manifest 0644 mode'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('after', [])
        m_after = json.loads((area / 'manifest.json').read_text())
        assert m_after['buildingStyles'] == {'file': 'building-styles.json', 'count': 3}
        assert m_after['paved'] == before_manifest['paved'] and m_after['keepKey'] == {'v': 9}
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'already-installed'

        # Repeat install refuses if backup was removed.
        saved_bk = (delta / 'before/areas/judique/building-styles.json').read_bytes()
        (delta / 'before/areas/judique/building-styles.json').unlink()
        refused('Missing backup', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        (delta / 'before/areas/judique/building-styles.json').write_bytes(saved_bk)

        # Rollback refuses symlinked root, preserves later unrelated manifest keys and 0644 mode, and is idempotent.
        refused('symlink', patch.rollback, delta, wt_link / 'baked', receipt_path=receipt_file, observed_path=obs_path)
        m_after['laterKey'] = 42
        (area / 'manifest.json').write_bytes(patch.compact_json(m_after))
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'
        assert stat.S_IMODE((area / 'building-styles.json').stat().st_mode) == 0o644, 'rollback must preserve 0644 mode'
        assert stat.S_IMODE((area / 'manifest.json').stat().st_mode) == 0o644, 'rollback must preserve manifest 0644 mode'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('before', [])
        m_restored = json.loads((area / 'manifest.json').read_text())
        assert m_restored['buildingStyles'] == {'file': 'building-styles.json', 'count': 0}
        assert m_restored['keepKey'] == {'v': 9} and m_restored['laterKey'] == 42
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'already-before'

        # Interrupted write recovery (between building-styles.json and manifest.json) for both install and rollback.
        real_write = patch._atomic_write

        def fail_on_manifest(target: Path, payload: bytes):
            if target.name == 'manifest.json':
                raise OSError('injected failure before manifest.json replace')
            return real_write(target, payload)

        # Half-install -> retry install recovers to after.
        shutil.rmtree(delta / 'before', ignore_errors=True)
        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                raise AssertionError('expected injected failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.land_state(baked, report, observed_path=obs_path)[0] == 'mixed'
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('after', [])

        # Half-rollback -> retry rollback recovers to before.
        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                raise AssertionError('expected injected failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.land_state(baked, report, observed_path=obs_path)[0] == 'mixed'
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('before', [])

        # Half-install -> rollback recovers to before; half-rollback -> install recovers to after.
        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                raise AssertionError('expected injected failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('before', [])

        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                raise AssertionError('expected injected failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('after', [])

        # Mismatched payload vs receipt style count (even when stage hashes.json and committed receipt agree!) must be refused.
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'
        bad_count_rec = json.loads(patch.pretty_json(report))
        bad_count_rec['afterManifestBuildingStyles']['count'] = 99
        bad_count_rec['files'][0]['styleCount'] = 99
        bad_count_stage = tmp / 'bad-count-stage'
        shutil.copytree(delta, bad_count_stage)
        bad_count_rec_bytes = patch.pretty_json(bad_count_rec)
        bad_count_patch_bytes = patch.compact_json({'buildingStyles': bad_count_rec['afterManifestBuildingStyles']})
        bad_count_styles_bytes = (bad_count_stage / patch.STYLES_REL).read_bytes()
        (bad_count_stage / 'hashes.json').write_bytes(bad_count_rec_bytes)
        (bad_count_stage / 'areas/judique/manifest-patch.json').write_bytes(bad_count_patch_bytes)
        (bad_count_stage / 'SHA256SUMS').write_bytes(patch._format_sha256sums([
            (patch.STYLES_REL, bad_count_styles_bytes),
            ('areas/judique/manifest-patch.json', bad_count_patch_bytes),
            ('hashes.json', bad_count_rec_bytes),
        ]))
        bad_count_file = tmp / 'bad-count-receipt.json'
        bad_count_file.write_bytes(bad_count_rec_bytes)
        refused('Payload style count', patch.verify_delta, bad_count_stage, bad_count_rec)
        refused('Payload style count', patch.install, bad_count_stage, baked, receipt_path=bad_count_file, observed_path=obs_path)

        # Foreign file or input paths in a receipt must be refused by validate_receipt / land_state / rollback.
        foreign_file_rec = json.loads(patch.pretty_json(report))
        foreign_file_rec['files'][0]['file'] = 'areas/porthood/building-styles.json'
        refused('Receipt file must be', patch.validate_receipt, foreign_file_rec)
        refused('Receipt file must be', patch.land_state, baked, foreign_file_rec, observed_path=obs_path)
        foreign_in_rec = json.loads(patch.pretty_json(report))
        foreign_in_rec['inputs']['areas/porthood/roads.json'] = '0' * 64
        refused('Receipt inputs must be exactly', patch.validate_receipt, foreign_in_rec)

        # Concurrent unrelated manifest update between styles write and manifest write must survive install and rollback.
        shutil.rmtree(delta / 'before', ignore_errors=True)
        def inject_unrelated_after_styles(target: Path, payload: bytes):
            real_write(target, payload)
            if target.name == 'building-styles.json' and target.parent == area:
                m_live = json.loads((area / 'manifest.json').read_text())
                m_live['concurrentKey'] = {'from': 'other-writer'}
                real_write(area / 'manifest.json', patch.compact_json(m_live))

        patch._atomic_write = inject_unrelated_after_styles
        try:
            assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        finally:
            patch._atomic_write = real_write
        assert json.loads((area / 'manifest.json').read_text()).get('concurrentKey') == {'from': 'other-writer'}

        def inject_unrelated_on_rollback(target: Path, payload: bytes):
            real_write(target, payload)
            if target.name == 'building-styles.json' and target.parent == area:
                m_live = json.loads((area / 'manifest.json').read_text())
                m_live['concurrentRollbackKey'] = 123
                real_write(area / 'manifest.json', patch.compact_json(m_live))

        patch._atomic_write = inject_unrelated_on_rollback
        try:
            assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'
        finally:
            patch._atomic_write = real_write
        m_post_rb = json.loads((area / 'manifest.json').read_text())
        assert m_post_rb.get('concurrentKey') == {'from': 'other-writer'} and m_post_rb.get('concurrentRollbackKey') == 123

        # Concurrent mutation of the owned buildingStyles key between styles write and manifest write must be refused.
        def clobber_owned_key(target: Path, payload: bytes):
            real_write(target, payload)
            if target.name == 'building-styles.json' and target.parent == area:
                m_live = json.loads((area / 'manifest.json').read_text())
                m_live['buildingStyles'] = {'file': 'building-styles.json', 'count': 777}
                real_write(area / 'manifest.json', patch.compact_json(m_live))

        patch._atomic_write = clobber_owned_key
        try:
            refused('changed concurrently', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        finally:
            patch._atomic_write = real_write

        # Forged beforeManifestBuildingStyles.count (99 vs genuine 0-style backup) must be refused by rollback and land_state.
        (area / 'building-styles.json').write_bytes(before_styles)
        m_reset = json.loads((area / 'manifest.json').read_text())
        m_reset['buildingStyles'] = report['beforeManifestBuildingStyles']
        (area / 'manifest.json').write_bytes(patch.compact_json(m_reset))
        shutil.rmtree(delta / 'before', ignore_errors=True)
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        bad_before_rec = json.loads(patch.pretty_json(report))
        bad_before_rec['beforeManifestBuildingStyles']['count'] = 99
        bad_before_file = tmp / 'bad-before-receipt.json'
        bad_before_file.write_bytes(patch.pretty_json(bad_before_rec))
        refused('Backup payload style count', patch.rollback, delta, baked, receipt_path=bad_before_file, observed_path=obs_path)
        assert patch.land_state(baked, report, observed_path=obs_path) == ('after', []), 'refused rollback must leave land untouched'
        # Even if manifest were already forced to count=99 with 0-style file, land_state rejects the mismatch.
        (area / 'building-styles.json').write_bytes(before_styles)
        m_bad_b = json.loads((area / 'manifest.json').read_text())
        m_bad_b['buildingStyles'] = {'file': 'building-styles.json', 'count': 99}
        (area / 'manifest.json').write_bytes(patch.compact_json(m_bad_b))
        assert patch.land_state(baked, bad_before_rec, observed_path=obs_path)[0] == 'mixed'
        # Restore clean before state for lock tests.
        m_bad_b['buildingStyles'] = report['beforeManifestBuildingStyles']
        (area / 'manifest.json').write_bytes(patch.compact_json(m_bad_b))
        shutil.rmtree(delta / 'before', ignore_errors=True)

        # Shared repo land-install lock (land-install.lock and install.lock) serializes install, rollback, judique_lots, guysborough, and far-promote.
        work_dir = data / 'work'
        work_dir.mkdir(exist_ok=True)
        judique_lots_spec = importlib.util.spec_from_file_location('judique_lots_lock_test', ROOT / 'tools/paved-open/judique_lots.py')
        judique_lots_mod = importlib.util.module_from_spec(judique_lots_spec)
        judique_lots_spec.loader.exec_module(judique_lots_mod)
        guysb_spec = importlib.util.spec_from_file_location('guysborough_lock_test', ROOT / 'tools/guysborough-turbines-delta/patch.py')
        guysb_mod = importlib.util.module_from_spec(guysb_spec)
        guysb_spec.loader.exec_module(guysb_mod)
        for lock_name in ('land-install.lock', 'install.lock'):
            lock_dir = work_dir / lock_name
            lock_dir.mkdir()
            try:
                refused('Another land install holds lock', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                refused('Another land install holds lock', patch.rollback, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
                refused('Another land install holds lock', judique_lots_mod.install, delta, baked, receipt=receipt_file)
                refused('Another land install holds lock', guysb_mod.install, delta, baked, receipt_path=receipt_file)
                refused('Another land install holds lock', guysb_mod.rollback, delta, baked, receipt_path=receipt_file)
                for far_target in (baked, wt_link / 'baked'):
                    far_res = subprocess.run(
                        ['node', '-e', f'import({json.dumps(str(ROOT / "tools/far-promote.mjs"))}).then(m=>m.applyPlan({{live:{json.dumps(str(far_target))}}}))'],
                        capture_output=True, text=True,
                    )
                    assert far_res.returncode != 0 and 'Another land install holds lock' in (far_res.stderr + far_res.stdout), far_res.stderr
            finally:
                lock_dir.rmdir()
        assert patch.land_state(baked, report, observed_path=obs_path) == ('before', [])

        # Hard-stop stale-lock recovery: half-install with surviving lock dirs blocks until cleared, then install recovers cleanly.
        shutil.rmtree(delta / 'before', ignore_errors=True)
        (delta / 'before/areas/judique').mkdir(parents=True, exist_ok=True)
        (delta / 'before/areas/judique/building-styles.json').write_bytes(before_styles)
        (area / 'building-styles.json').write_bytes((delta / patch.STYLES_REL).read_bytes())
        (work_dir / 'land-install.lock').mkdir()
        (work_dir / 'install.lock').mkdir()
        refused('Another land install holds lock', patch.install, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        refused('Another land install holds lock', patch.rollback, delta, baked, receipt_path=receipt_file, observed_path=obs_path)
        (work_dir / 'install.lock').rmdir()
        (work_dir / 'land-install.lock').rmdir()
        assert patch.install(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'installed'
        assert patch.land_state(baked, report, observed_path=obs_path) == ('after', [])
        assert patch.rollback(delta, baked, receipt_path=receipt_file, observed_path=obs_path) == 'rolled-back'

        # Incomplete Judique pack (populated folder with manifest.json missing) must fail check_real_land, not skip as NO LAND.
        incomplete_baked = tmp / 'incomplete-baked'
        inc_area = incomplete_baked / 'areas/judique'
        inc_area.mkdir(parents=True)
        (inc_area / 'buildings.json').write_bytes((area / 'buildings.json').read_bytes())
        refused('missing building-styles.json or manifest.json', check_real_land, incomplete_baked, report, do_remake=False)
        print('PASS synthetic Judique styles delta lifecycle: make, guards, verify, install, rollback, concurrent manifest preservation, interrupted-write recovery, and all refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    assert receipt.get('version') == 1 and receipt.get('area') == 'judique' and receipt.get('pack') == 'areas/judique'
    inputs = receipt.get('inputs', {})
    for key in ('areas/judique/buildings.json', 'areas/judique/roads.json', patch.OBSERVED_REL):
        assert isinstance(inputs.get(key), str) and len(inputs[key]) == 64, f'Bad input hash for {key}'
    obs_actual = patch.sha((ROOT / patch.OBSERVED_REL).read_bytes())
    assert inputs[patch.OBSERVED_REL] == obs_actual, 'Committed observed_styles_judique.json differs from receipt'
    assert receipt.get('beforeManifestBuildingStyles') == {'file': 'building-styles.json', 'count': 0}
    assert receipt.get('afterManifestBuildingStyles') == {'file': 'building-styles.json', 'count': 668}
    files = receipt.get('files', [])
    assert len(files) == 1
    f = files[0]
    assert f['file'] == 'areas/judique/building-styles.json'
    assert len(f['before']) == 64 and len(f['sha256']) == 64 and f['before'] != f['sha256']
    assert f['styleCount'] == 668 and f['houseCount'] == 360 and f['bytes'] > f['beforeBytes']
    print('PASS committed receipt schema (areas/judique/building-styles.json: 0 -> 668 styles, 360 houses)')
    return receipt


def check_hand_built_invariants(baked: Path):
    """Confirm D.R.'s Lane (#103), River Denys church (#104), and Judique village footprints stay intact."""
    buildings = json.loads((baked / 'areas/judique/buildings.json').read_text())['buildings']
    dr = [b for b in buildings if b['id'] == 273]
    assert len(dr) == 1, f'Expected D.R.\'s Lane building 273, got {len(dr)}'
    b273 = dr[0]
    assert b273['kind'] == 'house' and abs(b273['length'] - 24.05) < 0.01 and abs(b273['width'] - 11.83) < 0.01 and abs(b273['axisDeg'] - 145) < 0.1
    church_hits = [b for b in buildings if math.hypot((b.get('site', b))['x'] - 630844.2, (b.get('site', b))['y'] - 5080637.2) <= 8.0]
    assert len(church_hits) == 1, f'Expected 1 surveyed box at River Denys church, got {len(church_hits)}'
    village_spots = [
        (617126.6, 5081683.9),  # church
        (617075.0, 5081537.0),  # music centre
        (617029.3, 5081588.6),  # hall
        (617145.3, 5081641.7),  # mansard
        (617107.2, 5081472.6),  # store
        (617181.4, 5081286.0),  # garage
    ]
    for e, n in village_spots:
        hits = [b for b in buildings if math.hypot((b.get('site', b))['x'] - e, (b.get('site', b))['y'] - n) <= 6.0]
        assert hits, f'Missing replaced village building near ({e}, {n})'
    # Confirm main.ts still excludes D.R.'s Lane, ChurchSite, and JudiqueVillageSite from drawn buildings.
    main_ts = (ROOT / 'web/src/main.ts').read_text()
    assert 'drawnWithout(buildingList, porchBox, drLaneBox,' in main_ts
    assert 'churchSite ? churchSite.buildings(list) : list' in main_ts
    assert 'villageSite ? villageSite.buildings(kept) : kept' in main_ts
    print('PASS hand-built invariants: D.R.\'s Lane (#103, id 273), River Denys church (#104), and 6 Judique village sites stay excluded from baked styles')


def check_real_land(baked: Path, receipt: dict, *, do_remake: bool):
    judique_dir = baked / 'areas/judique'
    if not baked.exists() or not judique_dir.exists() or not any(judique_dir.iterdir()):
        print('NO LAND: no baked Judique land on this host; land state and remake skipped')
        return
    state, details = patch.land_state(baked, receipt)
    assert state in ('before', 'after'), f'Judique styles delta land state is {state}: {details}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Judique styles delta land state: {state} (EXPECT={EXPECT!r})')
    check_hand_built_invariants(baked)
    if not do_remake:
        return
    if state == 'before':
        out_dir = Path(os.environ['OUT']).resolve() if os.environ.get('OUT') else None
        with tempfile.TemporaryDirectory(dir=out_dir, prefix='judique-styles-remake-') as tmp_str:
            stage = Path(tmp_str).resolve() / 'stage'
            patch.make(baked, stage, verify=True, receipt_path=RECEIPT)
            raw = patch.verify_delta(stage, receipt)
            data = json.loads(raw)
            assert len(data['styles']) == 668 and data['landmarks'] == []
        print('PASS remade: patch.py make reproduced areas/judique/building-styles.json byte-for-byte (668 styles)')
    else:
        buildings = json.loads((baked / 'areas/judique/buildings.json').read_text())['buildings']
        roads = json.loads((baked / 'areas/judique/roads.json').read_text())['roads']
        observed = json.loads((ROOT / patch.OBSERVED_REL).read_text())
        data, raw = patch.bake_styles_bytes(buildings, roads, observed)
        assert patch.sha(raw) == receipt['files'][0]['sha256'] and len(data['styles']) == 668 and data['landmarks'] == []
        print('PASS remade on after land: in-memory step 30 matches installed building-styles.json byte-for-byte (668 styles)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state and byte-for-byte remake')
    parser.add_argument('--remake', action='store_true', help='Alias for --land remake verification')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_synthetic_lifecycle()
    receipt = check_receipt_schema()
    if args.land or args.remake:
        check_real_land(args.land_root, receipt, do_remake=True)
    print('PASS judique-styles-delta')


if __name__ == '__main__':
    main()
