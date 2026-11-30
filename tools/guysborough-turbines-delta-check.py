#!/usr/bin/env python3
"""Check the Guysborough turbines far-data delta: synthetic build/install/rollback/refusals, receipt, land state, and remake.

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + mutants + schema),
and checks live/rehearsal land plus byte-for-byte remake when data/ and GDAL exist.
"""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/guysborough-turbines-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = 'after'

spec = importlib.util.spec_from_file_location('guysborough_turbines_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def check_build_logic():
    """Verify synthetic status tagging, c02-24 placement, and invalid-status refusal."""
    class FakeDem:
        def at(self, e, n):
            return 175.432

    root_box = lambda m: [m['origin'][0], m['origin'][1] - m['size'], m['origin'][0] + m['size'], m['origin'][1]]
    inside = lambda e, n, b: b[0] <= e <= b[2] and b[1] <= n <= b[3]
    dist_box = lambda e, n, b: ((max(b[0] - e, 0, e - b[2])) ** 2 + (max(b[1] - n, 0, n - b[3])) ** 2) ** 0.5

    manifest = {'origin': [591500, 5103332], 'size': 65536}
    base_tall = {
        'version': 2,
        'crs': 'EPSG:2961',
        'root': root_box(manifest),
        'turbines': [
            {'id': 'nrcan-1', 'e': 628000, 'n': 5052000, 'hub': 50, 'diameter': 48, 'farm': 'n068', 'source': 'NRCan', 'ground': 40},
            {'id': 'c02-01', 'e': 618355, 'n': 5049785, 'hub': 118, 'diameter': 163, 'farm': 'c02', 'source': 'Sentinel-2 L2A', 'ground': 170},
        ],
        'far': [
            {'id': 'c01-01', 'e': 562295, 'n': 5043505, 'hub': 125, 'diameter': 163, 'farm': 'c01', 'source': 'Sentinel-2 L2A', 'ground': 210},
        ],
        'towers': [],
        'lines': [],
        'omitted': {'turbines': [{'id': 'c02-08', 'e': 622595.0, 'n': 5047275.0}]},
    }
    pts_by_id = {
        'c01-01': {'id': 'c01-01', 'farm': 'c01', 'status': 'operating', 'statusSource': 'observed operating, 26 Nov 2026'},
        'c02-01': {'id': 'c02-01', 'farm': 'c02', 'status': 'operating', 'statusSource': 'observed operating, 26 Nov 2026'},
    }
    extra = [{'id': 'c02-08', 'farm': 'c02', 'e': 622595.0, 'n': 5047275.0, 'hub': 118, 'diameter': 163,
              'status': 'operating', 'statusSource': 'observed operating, 26 Nov 2026', 'source': 'Sentinel-2 L2A', 'date': '2026-10-26', 'dateKind': 'acquired',
              'confidence': 'medium', 'uncertainty': 30, 'dimensions': 'assumed-modern-era',
              'dimensionsSource': 'assumption-c02', 'tower': 'not-resolved'}]

    updated, tall_key = patch.build_area_tall(base_tall, manifest, pts_by_id, extra, FakeDem(), inside, dist_box, root_box)
    assert len(updated['turbines']) == 3 and updated['turbines'][2]['id'] == 'c02-08'
    assert updated['turbines'][0]['status'] == 'operating'
    assert updated['turbines'][1]['status'] == 'operating'
    assert updated['turbines'][1]['statusSource'] == 'observed operating, 26 Nov 2026'
    assert updated['turbines'][2]['status'] == 'operating'
    assert updated['turbines'][2]['statusSource'] == 'observed operating, 26 Nov 2026'
    assert updated['turbines'][2]['ground'] == 175.43
    assert updated['far'][0]['status'] == 'operating'
    assert updated['far'][0]['statusSource'] == 'observed operating, 26 Nov 2026'
    assert updated['omitted']['turbines'] == [], 'placed c02-08 must be removed from omitted.turbines'
    assert tall_key == {'file': 'tall.json', 'turbines': 3, 'far': 1, 'towers': 0, 'lines': 0}

    # Far placement check when root is Mabou (north of c02-08).
    mabou_manifest = {'origin': [591500, 5136100], 'size': 65536}
    mabou_tall = {**base_tall, 'root': root_box(mabou_manifest), 'turbines': [], 'far': base_tall['turbines'] + base_tall['far']}
    m_up, m_key = patch.build_area_tall(mabou_tall, mabou_manifest, pts_by_id, extra, FakeDem(), inside, dist_box, root_box)
    assert m_key['turbines'] == 0 and m_key['far'] == 4 and any(p['id'] == 'c02-08' for p in m_up['far'])
    assert m_up['omitted']['turbines'] == []

    # Invalid status mutant refused.
    bad_pts = {**pts_by_id, 'c01-01': {'id': 'c01-01', 'farm': 'c01', 'status': 'planned'}}
    refused('Invalid status', patch.build_area_tall, base_tall, manifest, bad_pts, extra, FakeDem(), inside, dist_box, root_box)
    # Wrong tall version refused.
    refused('version 2', patch.build_area_tall, {**base_tall, 'version': 1}, manifest, pts_by_id, extra, FakeDem(), inside, dist_box, root_box)
    print('PASS synthetic build logic: operating status tagging, near/far c02-08 placement, un-omission, and invalid-status/version refusals')


def check_install_and_refusals():
    """Test stage path guards, verify, install, idempotence, rollback, manifest preservation, and all refusals."""
    with tempfile.TemporaryDirectory(prefix='guysborough-delta-check-') as tmp_str:
        tmp = Path(tmp_str)
        data = tmp / 'data'
        baked = data / 'baked'
        delta = tmp / 'delta'

        files = []
        for area_id, pack in (('mabou', 'terrain'), ('pointtupper', 'areas/pointtupper')):
            rel = f'{pack}/tall.json'
            b0 = patch.compact_json({'version': 2, 'area': area_id, 'n': 1})
            b1 = patch.compact_json({'version': 2, 'area': area_id, 'n': 2, 'status': 'operating'})
            before_tall = {'file': 'tall.json', 'turbines': 2, 'far': 162, 'towers': 0, 'lines': 0}
            after_tall = {'file': 'tall.json', 'turbines': 2, 'far': 163, 'towers': 0, 'lines': 0}
            live_dir = baked / pack
            live_dir.mkdir(parents=True, exist_ok=True)
            (live_dir / 'tall.json').write_bytes(b0)
            manifest_obj = {
                'crs': 'EPSG:2961', 'tall': before_tall, 'farLand': {'file': 'far-land.json'}, 'keepKey': {'v': 7},
            }
            if area_id == 'pointtupper':
                manifest_obj['mid'] = [620172, 5045988, 632460, 5058276]
            (live_dir / 'manifest.json').write_bytes(patch.compact_json(manifest_obj))
            delta_dir = delta / pack
            delta_dir.mkdir(parents=True, exist_ok=True)
            (delta_dir / 'tall.json').write_bytes(b1)
            (delta_dir / 'manifest-patch.json').write_bytes(patch.compact_json({'tall': after_tall, 'farLand': {'file': 'far-land.json'}}))
            files.append({
                'area': area_id, 'pack': pack, 'file': rel,
                'before': patch.sha(b0), 'sha256': patch.sha(b1), 'bytes': len(b1),
                'beforeManifestTall': before_tall, 'afterManifestTall': after_tall,
            })

        receipt = {'version': 1, 'issue': 1430, 'addedPoints': ['c02-24'], 'files': files}
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))
        (delta / 'hashes.json').write_bytes(patch.pretty_json(receipt))

        # Stage output guards (including case-insensitive aliases like data/BAKED on macOS APFS).
        refused('already exists', patch.assert_safe_stage_output, delta, baked)
        refused('separate from source', patch.assert_safe_stage_output, baked / 'new-out', baked)
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'baked/sub', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'BAKED/new-stage', tmp / 'other-src')
        refused('outside data/baked', patch.assert_safe_stage_output, data / 'BAKED/nested/new-stage', tmp / 'other-src')
        # Case-alias against source directory itself (when running on a case-insensitive volume like macOS APFS),
        # including symlink + .. + uppercase traversal.
        if (data / 'BAKED').exists():
            refused('separate from source', patch.assert_safe_stage_output, data / 'BAKED/new-stage', baked)
            sub_dir = data / 'work/sub'
            sub_dir.mkdir(parents=True, exist_ok=True)
            sym_sub = tmp / 'sym-sub'
            sym_sub.symlink_to(sub_dir)
            refused('separate from source', patch.assert_safe_stage_output, sym_sub / '../../BAKED/new-stage', baked)
            sym_sub.unlink()
        refused('outside data/site', patch.assert_safe_stage_output, data / 'site/sub', tmp / 'other-src')
        refused('outside data/site', patch.assert_safe_stage_output, data / 'SITE/new-stage', tmp / 'other-src')
        patch.assert_safe_stage_output(tmp / 'brand-new-stage', baked)

        assert patch.land_state(baked, receipt) == ('before', [])

        # Tampered delta refusal.
        bad_delta = tmp / 'bad-delta'
        shutil.copytree(delta, bad_delta)
        (bad_delta / 'terrain/tall.json').write_bytes(b'tampered')
        refused('Tampered delta file', patch.install, bad_delta, baked, receipt_path=receipt_file)

        # Foreign receipt refusal.
        bad_rec = tmp / 'bad-rec'
        shutil.copytree(delta, bad_rec)
        (bad_rec / 'hashes.json').write_text('{"version":1,"files":[]}\n')
        refused('does not match committed receipt', patch.install, bad_rec, baked, receipt_path=receipt_file)

        # Unknown live bytes refusal.
        orig = (baked / 'terrain/tall.json').read_bytes()
        (baked / 'terrain/tall.json').write_bytes(b'{"version":2}')
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('Unknown live bytes', patch.install, delta, baked, receipt_path=receipt_file)
        assert not (delta / 'before').exists(), 'failed install must not write backups'
        (baked / 'terrain/tall.json').write_bytes(orig)

        # Symlinked parent directory refusal.
        wt_link = tmp / 'wt/data'
        wt_link.parent.mkdir(parents=True, exist_ok=True)
        wt_link.symlink_to(data)
        refused('symlink', patch.install, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Clean install preserves unrelated manifest keys (keepKey).
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert json.loads((baked / 'terrain/manifest.json').read_text())['keepKey'] == {'v': 7}
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'already-installed'

        # All-after repeat install with a missing rollback backup must refuse (not return already-installed).
        saved_backup = (delta / 'before/terrain/tall.json').read_bytes()
        (delta / 'before/terrain/tall.json').unlink()
        refused('Missing backup', patch.install, delta, baked, receipt_path=receipt_file)
        (delta / 'before/terrain/tall.json').write_bytes(saved_backup)

        # Rollback through symlinked parent refused.
        refused('symlink', patch.rollback, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Rollback preserves unrelated manifest keys added after install.
        m = json.loads((baked / 'terrain/manifest.json').read_text())
        m['laterKey'] = 42
        (baked / 'terrain/manifest.json').write_bytes(patch.compact_json(m))
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        restored_m = json.loads((baked / 'terrain/manifest.json').read_text())
        assert restored_m['keepKey'] == {'v': 7} and restored_m['laterKey'] == 42
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'already-before'

        # Interrupted install between tall.json and manifest.json: both retry install and rollback must recover cleanly.
        real_write = patch._atomic_write
        def fail_on_manifest(target: Path, payload: bytes):
            if target.name == 'manifest.json' and target.parent.name == 'terrain':
                raise OSError('injected failure between tall.json and manifest.json')
            return real_write(target, payload)

        # Case A: interrupted install -> retry install recovers to clean after.
        shutil.rmtree(delta / 'before', ignore_errors=True)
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

        # Case B: interrupted rollback -> retry rollback recovers to clean before.
        patch._atomic_write = fail_on_manifest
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

        # Case C: interrupted install -> rollback recovers to clean before; interrupted rollback -> install recovers to clean after.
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
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])

        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        patch._atomic_write = fail_on_manifest
        try:
            try:
                patch.rollback(delta, baked, receipt_path=receipt_file)
                raise AssertionError('expected injected rollback failure')
            except OSError:
                pass
        finally:
            patch._atomic_write = real_write
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])

        # Canso Causeway tall.json digest must stay strictly bound to manifest.mid (beforeMid vs afterMid).
        if patch.TROY_RECEIPT.is_file():
            troy = json.loads(patch.TROY_RECEIPT.read_text())
            troy_tall_entry = next(f for f in troy['files'] if f['file'] == 'areas/cansocauseway/tall.json')
            cc_dir = tmp / 'cc-bind/areas/cansocauseway'
            cc_dir.mkdir(parents=True, exist_ok=True)
            b_tall = b'{"version":2,"mid":"before"}\n'
            a_tall = b'{"version":2,"mid":"after"}\n'
            t_tall = b'{"version":2,"mid":"troy"}\n'
            fake_troy = tmp / 'fake-troy.json'
            fake_troy.write_text(json.dumps({
                'beforeMid': troy['beforeMid'],
                'afterMid': troy['afterMid'],
                'files': [{'file': 'areas/cansocauseway/tall.json', 'sha256': patch.sha(t_tall)}],
            }))
            cc_receipt = {'files': [{
                'pack': 'areas/cansocauseway', 'file': 'areas/cansocauseway/tall.json',
                'before': patch.sha(b_tall), 'sha256': patch.sha(a_tall),
                'beforeManifestTall': {'file': 'tall.json', 'turbines': 41, 'far': 127, 'towers': 6, 'lines': 18},
                'afterManifestTall': {'file': 'tall.json', 'turbines': 41, 'far': 128, 'towers': 6, 'lines': 18},
            }]}
            orig_troy = patch.TROY_RECEIPT
            patch.TROY_RECEIPT = fake_troy
            try:
                (cc_dir / 'tall.json').write_bytes(a_tall)
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': troy['beforeMid'], 'tall': cc_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt) == ('after', [])
                # Mismatch 1: pre-Troy tall.json with AFTER manifest.mid must be rejected.
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': troy['afterMid'], 'tall': cc_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt)[0] == 'mixed'
                # Matching Troy AFTER tall.json + AFTER manifest.mid accepted.
                (cc_dir / 'tall.json').write_bytes(t_tall)
                assert patch.land_state(tmp / 'cc-bind', cc_receipt) == ('after', [])
                # Mismatch 2: Troy AFTER tall.json with BEFORE manifest.mid must be rejected.
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': troy['beforeMid'], 'tall': cc_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt)[0] == 'mixed'
                # Mismatch 3: missing manifest.mid must be rejected for both after and before digests.
                (cc_dir / 'tall.json').write_bytes(a_tall)
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'tall': cc_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt)[0] == 'mixed'
                (cc_dir / 'tall.json').write_bytes(b_tall)
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'tall': cc_receipt['files'][0]['beforeManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt)[0] == 'mixed'
                # Mismatch 4: before digest with AFTER manifest.mid must be rejected; with BEFORE manifest.mid accepted.
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': troy['afterMid'], 'tall': cc_receipt['files'][0]['beforeManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt)[0] == 'mixed'
                (cc_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': troy['beforeMid'], 'tall': cc_receipt['files'][0]['beforeManifestTall']}))
                assert patch.land_state(tmp / 'cc-bind', cc_receipt) == ('before', [])

                # Install & rollback preflight must refuse missing/wrong manifest.mid BEFORE writing backups or live files.
                cc_delta = tmp / 'cc-delta'
                (cc_delta / 'areas/cansocauseway').mkdir(parents=True, exist_ok=True)
                (cc_delta / 'areas/cansocauseway/tall.json').write_bytes(a_tall)
                (cc_delta / 'areas/cansocauseway/manifest-patch.json').write_bytes(patch.compact_json({'tall': cc_receipt['files'][0]['afterManifestTall']}))
                cc_full_rec = {
                    'version': 2,
                    'files': [{
                        **cc_receipt['files'][0],
                        'area': 'cansocauseway',
                        'bytes': len(a_tall),
                    }],
                }
                cc_rec_path = tmp / 'cc-rec.json'
                cc_rec_path.write_bytes(patch.pretty_json(cc_full_rec))
                (cc_delta / 'hashes.json').write_bytes(patch.pretty_json(cc_full_rec))
                # Missing mid on install: refuses with zero writes and no backup created.
                (cc_dir / 'tall.json').write_bytes(b_tall)
                m_missing = patch.compact_json({'farLand': {'file': 'far-land.json'}, 'tall': cc_receipt['files'][0]['beforeManifestTall']})
                (cc_dir / 'manifest.json').write_bytes(m_missing)
                refused('does not match expected Guysborough delta bounds', patch.install, cc_delta, tmp / 'cc-bind', receipt_path=cc_rec_path)
                assert (cc_dir / 'tall.json').read_bytes() == b_tall and (cc_dir / 'manifest.json').read_bytes() == m_missing
                assert not (cc_delta / 'before').exists(), 'preflight refusal must not create backups'
                # Missing mid on rollback (even when tall/manifest match after): refuses without writing or returning early success.
                (cc_dir / 'tall.json').write_bytes(a_tall)
                m_after_missing = patch.compact_json({'farLand': {'file': 'far-land.json'}, 'tall': cc_receipt['files'][0]['afterManifestTall']})
                (cc_dir / 'manifest.json').write_bytes(m_after_missing)
                refused('does not match expected Guysborough delta bounds', patch.rollback, cc_delta, tmp / 'cc-bind', receipt_path=cc_rec_path)
                assert (cc_dir / 'tall.json').read_bytes() == a_tall and (cc_dir / 'manifest.json').read_bytes() == m_after_missing
                # Missing mid even when tall/manifest already look like 'after' on install or 'before' on rollback must still refuse.
                refused('does not match expected Guysborough delta bounds', patch.install, cc_delta, tmp / 'cc-bind', receipt_path=cc_rec_path)
                (cc_dir / 'tall.json').write_bytes(b_tall)
                (cc_dir / 'manifest.json').write_bytes(m_missing)
                refused('does not match expected Guysborough delta bounds', patch.rollback, cc_delta, tmp / 'cc-bind', receipt_path=cc_rec_path)
            finally:
                patch.TROY_RECEIPT = orig_troy
            assert len(troy_tall_entry['sha256']) == 64

        # Point Tupper tall.json digest must stay strictly bound to manifest.mid (Cleveland beforeMid vs afterMid).
        if patch.CLEVELAND_RECEIPT.is_file():
            clev = json.loads(patch.CLEVELAND_RECEIPT.read_text())
            clev_tall_entry = next(f for f in clev['files'] if f['file'] == 'areas/pointtupper/tall.json')
            pt_dir = tmp / 'pt-bind/areas/pointtupper'
            pt_dir.mkdir(parents=True, exist_ok=True)
            b_tall = b'{"version":2,"mid":"pt-before"}\n'
            a_tall = b'{"version":2,"mid":"pt-after"}\n'
            c_tall = b'{"version":2,"mid":"pt-clev"}\n'
            fake_clev = tmp / 'fake-clev.json'
            fake_clev.write_text(json.dumps({
                'beforeMid': clev['beforeMid'],
                'afterMid': clev['afterMid'],
                'files': [{'file': 'areas/pointtupper/tall.json', 'sha256': patch.sha(c_tall)}],
            }))
            pt_receipt = {'files': [{
                'pack': 'areas/pointtupper', 'file': 'areas/pointtupper/tall.json',
                'before': patch.sha(b_tall), 'sha256': patch.sha(a_tall),
                'beforeManifestTall': {'file': 'tall.json', 'turbines': 40, 'far': 128, 'towers': 15, 'lines': 32},
                'afterManifestTall': {'file': 'tall.json', 'turbines': 41, 'far': 128, 'towers': 15, 'lines': 32},
            }]}
            orig_clev = patch.CLEVELAND_RECEIPT
            patch.CLEVELAND_RECEIPT = fake_clev
            try:
                (pt_dir / 'tall.json').write_bytes(a_tall)
                (pt_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': clev['beforeMid'], 'tall': pt_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'pt-bind', pt_receipt) == ('after', [])
                (pt_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': clev['afterMid'], 'tall': pt_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'pt-bind', pt_receipt)[0] == 'mixed'
                (pt_dir / 'tall.json').write_bytes(c_tall)
                assert patch.land_state(tmp / 'pt-bind', pt_receipt) == ('after', [])
                (pt_dir / 'manifest.json').write_bytes(patch.compact_json({'mid': clev['beforeMid'], 'tall': pt_receipt['files'][0]['afterManifestTall']}))
                assert patch.land_state(tmp / 'pt-bind', pt_receipt)[0] == 'mixed'
            finally:
                patch.CLEVELAND_RECEIPT = orig_clev
            assert len(clev_tall_entry['sha256']) == 64
        print('PASS synthetic install/rollback lifecycle, interrupted-write recovery, case-alias guard, mid-binding, and all refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    assert receipt.get('version') == 2 and receipt.get('issue') == 1430
    assert receipt.get('addedPoints') == ['c02-08'], f'Unexpected addedPoints: {receipt.get("addedPoints")}'
    status_changed = receipt.get('statusChanged', [])
    assert len(status_changed) == 39, f'Expected 39 previously placed c01/c02 turbines changed to operating, got {len(status_changed)}'
    assert all(pid.startswith(('c01-', 'c02-')) for pid in status_changed) and 'c02-08' not in status_changed
    packs = [f['pack'] for f in receipt.get('files', [])]
    assert packs == [p for _, p in patch.PACKS], f'Unexpected packs: {packs}'
    for f in receipt['files']:
        for k in ('before', 'sha256'):
            assert isinstance(f[k], str) and len(f[k]) == 64, f'Bad hash in {f}'
        assert f['before'] != f['sha256'], f'No-op hash in {f}'
        assert f['bytes'] > 0
        bm, am = f['beforeManifestTall'], f['afterManifestTall']
        assert bm['towers'] == am['towers'] and bm['lines'] == am['lines']
        assert (am['turbines'] + am['far']) - (bm['turbines'] + bm['far']) == 1, f'Expected +1 turbine in {f["pack"]}'
    print(f'PASS committed receipt schema ({len(packs)} areas, +1 turbine c02-08, 39 status upgrades)')
    return receipt


def check_real_land(baked: Path, raw: Path, receipt: dict, *, do_remake: bool):
    if not (baked / 'terrain/manifest.json').is_file():
        print('NO LAND: no baked land on this host; land state and remake skipped')
        return
    state, details = patch.land_state(baked, receipt)
    assert state in ('before', 'after'), f'Guysborough delta land state is {state}: {details}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Guysborough delta land state: {state} (EXPECT={EXPECT!r})')
    if not do_remake or state != 'before':
        if state == 'after':
            print('PASS remake skipped (land already at after state)')
        return
    try:
        from osgeo import gdal  # noqa: F401
    except ImportError:
        print('NOT REMADE: GDAL (osgeo) is missing')
        return
    if not (raw / 'far-views/regional-240m.tif').is_file():
        print('NOT REMADE: missing raw/far-views/regional-240m.tif')
        return
    with tempfile.TemporaryDirectory(dir=os.environ.get('OUT') or None, prefix='guysborough-remake-') as tmp_str:
        stage = Path(tmp_str) / 'stage'
        patch.make(baked, raw, stage, verify=True, receipt_path=RECEIPT)
        patch.verify_delta(stage, receipt)
    print('PASS remade: patch.py make reproduced all 6 tall.json packs byte-for-byte')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--remake', action='store_true', help='Also remake from baked + MRDEM when available')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    parser.add_argument('--raw-root', type=Path, default=ROOT / 'data/raw')
    args = parser.parse_args()

    check_build_logic()
    check_install_and_refusals()
    receipt = check_receipt_schema()
    if args.land or args.remake:
        check_real_land(args.land_root, args.raw_root, receipt, do_remake=True)
    print('PASS guysborough-turbines-delta')


if __name__ == '__main__':
    main()
