#!/usr/bin/env python3
"""Check the Cleveland land extension delta (#1476): synthetic make/install/rollback/refusals,
committed receipt schema, and real baked land state (all-before or all-after, never mixed).

No land writes into data/baked. Runs in clean CI without data/ (synthetic fixture + refusals + schema),
and checks live/rehearsal land plus West Bay and Canso Causeway boundary continuity, zero Port Hawkesbury
mailboxes, and existing road/building ID preservation when data/baked exists.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/cleveland-delta'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('cleveland_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def _in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


def check_install_and_refusals():
    """Test stage path guards, make, verify, install, idempotence, rollback, manifest preservation, and all refusals."""
    with tempfile.TemporaryDirectory(prefix='cleveland-check-') as tmp_str:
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
        (pack_before / 'stockpiles.json').write_bytes(b'{"piles":[1,2]}\n')
        (pack_after / 'stockpiles.json').write_bytes(b'{"piles":[1,2]}\n')
        (pack_before / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (pack_after / 'roads.json').write_bytes(b'{"roads":[1,2]}\n')
        (pack_before / '5').mkdir()
        (pack_after / '5').mkdir()
        (pack_before / '5/19_22.png').write_bytes(b'tile-19-before')
        (pack_after / '5/19_22.png').write_bytes(b'tile-19-after')
        (pack_after / '5/22_21.png').write_bytes(b'tile-22-added')
        (pack_after / 'paved').mkdir()
        (pack_after / 'paved/176_168.r8').write_bytes(b'\x01' * 16)

        base_manifest = {
            'area': {'id': 'pointtupper', 'name': 'Point Tupper and Port Hawkesbury'},
            'crs': 'EPSG:2961',
            'origin': [591500, 5103332],
            'size': 65536,
            'stockpiles': {'file': 'stockpiles.json', 'count': 2},
            'farLand': {'file': 'far-land.json'},
            'tall': {'file': 'tall.json', 'turbines': 41, 'far': 128, 'towers': 15, 'lines': 32},
            'buildingStyles': {'file': 'building-styles.json', 'count': 10},
            'buildings': {'file': 'buildings.json', 'count': 10},
            'cemeteries': {'file': 'cemeteries.json', 'count': 1},
            'cover': {'file': 'cover.png', 'xmax': 632460},
            'height': {'scale': 0.01, 'offset': -100},
            'levels': {'5': ['19_22']},
            'mid': [620172, 5045988, 632460, 5058276],
            'paved': {'file': 'paved/index.json', 'tiles': 1},
            'props': {'file': 'props.json', 'mailboxes': 10},
            'roads': {'file': 'roads.json', 'levels': {'5': ['19_22']}},
            'streams': {'file': 'streams.json', 'count': 5},
            'trees': {'level': 8, 'record': 8, 'tiles': ['152_176'], 'count': 100},
        }
        after_manifest = dict(
            base_manifest,
            buildings={'file': 'buildings.json', 'count': 20},
            levels={'5': ['19_22', '22_21']},
            mid=[620172.0, 5045988.0, 640652.0, 5060324.0],
            paved={'file': 'paved/index.json', 'tiles': 2},
            roads={'file': 'roads.json', 'levels': {'5': ['19_22', '22_21']}},
        )
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(base_manifest))
        (pack_after / 'manifest.json').write_bytes(patch.compact_json(after_manifest))

        receipt = patch.make(baked, after_src, delta, verify=False)
        receipt_file = tmp / 'committed-hashes.json'
        receipt_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['counts']['replaced'] == 2 and receipt['counts']['added'] == 2 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'stockpiles.json').exists(), 'unchanged files must not enter delta'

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
        bm['stockpiles'] = {'file': 'stockpiles.json', 'count': 9}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        # Source-pack symlink refused by make().
        sym_after = tmp / 'sym-after'
        shutil.copytree(after_src, sym_after)
        outside = tmp / 'outside-secret.txt'
        outside.write_bytes(b'outside')
        (sym_after / patch.PACK / '5/23_21.png').symlink_to(outside)
        refused('Refusing symlink in source pack', patch.make, baked, sym_after, tmp / 'sym-out', verify=False)

        # Receipt validator refusals.
        bad_path_rec = json.loads(patch.pretty_json(receipt))
        bad_path_rec['files'][0]['file'] = 'areas/pointtupper/../westbay/roads.json'
        refused('Non-canonical receipt path', patch.validate_receipt, bad_path_rec)

        bad_case_rec = json.loads(patch.pretty_json(receipt))
        dup = dict(bad_case_rec['files'][0], file=bad_case_rec['files'][0]['file'].upper().replace('AREAS/POINTTUPPER/', 'areas/pointtupper/'))
        bad_case_rec['files'].append(dup)
        refused('Duplicate or case-colliding', patch.validate_receipt, bad_case_rec)

        bad_hex_rec = json.loads(patch.pretty_json(receipt))
        bad_hex_rec['files'][0]['sha256'] = 'z' * 64
        refused('Invalid sha256 digest', patch.validate_receipt, bad_hex_rec)

        bad_cnt_rec = json.loads(patch.pretty_json(receipt))
        bad_cnt_rec['counts']['added'] += 1
        refused('Inconsistent receipt counts', patch.validate_receipt, bad_cnt_rec)

        bad_alias_rec = json.loads(patch.pretty_json(receipt))
        bad_alias_rec['files'][0]['file'] = 'areas/pointtupper/Manifest.json'
        refused('reserved manifest file', patch.validate_receipt, bad_alias_rec)

        bad_pack_rec = json.loads(patch.pretty_json(receipt))
        bad_pack_rec['pack'] = 'areas/westbay'
        refused('Invalid receipt pack', patch.validate_receipt, bad_pack_rec)

        # Finding 4: reject wrong version, out-of-scope manifestKeys, and mid mismatches.
        bad_ver_rec = json.loads(patch.pretty_json(receipt))
        bad_ver_rec['version'] = 99
        refused('Invalid receipt version', patch.validate_receipt, bad_ver_rec)

        bad_scope_rec = json.loads(patch.pretty_json(receipt))
        bad_scope_rec['manifestKeys'].append('stockpiles')
        refused('outside declared ownership', patch.validate_receipt, bad_scope_rec)

        bad_bmid_rec = json.loads(patch.pretty_json(receipt))
        bad_bmid_rec['beforeMid'] = [0, 0, 1, 1]
        refused('does not match beforeManifest.mid', patch.validate_receipt, bad_bmid_rec)

        bad_amid_rec = json.loads(patch.pretty_json(receipt))
        bad_amid_rec['afterMid'] = [0, 0, 1, 1]
        refused('does not match afterManifest.mid', patch.validate_receipt, bad_amid_rec)

        # Round 2 #3: receipt declaring mid change without owning mid in manifestKeys refused before any write.
        bad_unowned_mid = json.loads(patch.pretty_json(receipt))
        bad_unowned_mid['manifestKeys'] = [k for k in bad_unowned_mid['manifestKeys'] if k != 'mid']
        bad_unowned_mid['beforeManifest'].pop('mid', None)
        bad_unowned_mid['afterManifest'].pop('mid', None)
        refused('without owning mid', patch.validate_receipt, bad_unowned_mid)
        bad_mid_delta = tmp / 'bad-mid-delta'
        shutil.copytree(delta, bad_mid_delta)
        bad_mid_rec_file = tmp / 'bad-mid-hashes.json'
        bad_mid_rec_file.write_bytes(patch.pretty_json(bad_unowned_mid))
        (bad_mid_delta / 'hashes.json').write_bytes(patch.pretty_json(bad_unowned_mid))
        (bad_mid_delta / patch.PACK / 'manifest-patch.json').write_bytes(patch.compact_json(bad_unowned_mid['afterManifest']))
        orig_roads_before = (pack_before / 'roads.json').read_bytes()
        refused('without owning mid', patch.install, bad_mid_delta, baked, receipt_path=bad_mid_rec_file)
        assert (pack_before / 'roads.json').read_bytes() == orig_roads_before and not (bad_mid_delta / 'before').exists()

        # Finding 5: symlinked output parent refused by assert_safe_stage_output / make.
        stage_parent_real = tmp / 'stage-parent-real'
        stage_parent_real.mkdir()
        stage_parent_link = tmp / 'stage-parent-link'
        stage_parent_link.symlink_to(stage_parent_real)
        refused('symlink', patch.assert_safe_stage_output, stage_parent_link / 'new-stage', baked)

        assert patch.land_state(baked, receipt) == ('before', [])

        # Tampered delta file refused.
        bad_delta = tmp / 'bad-delta'
        shutil.copytree(delta, bad_delta)
        (bad_delta / patch.PACK / '5/22_21.png').write_bytes(b'tampered')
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

        # Symlinked parent directory refusal (`wt/data -> data`) on write, allowed on read-only land_state.
        wt_link = tmp / 'wt/data'
        wt_link.parent.mkdir(parents=True, exist_ok=True)
        wt_link.symlink_to(data)
        assert patch.land_state(wt_link / 'baked', receipt) == ('before', [])
        refused('symlink', patch.install, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Finding 5: symlink inside resolved baked root refused even on read-only land_state.
        sym_baked = tmp / 'sym-baked'
        shutil.copytree(baked, sym_baked)
        ext_manifest = tmp / 'ext-manifest.json'
        ext_manifest.write_bytes((sym_baked / patch.PACK / 'manifest.json').read_bytes())
        (sym_baked / patch.PACK / 'manifest.json').unlink()
        (sym_baked / patch.PACK / 'manifest.json').symlink_to(ext_manifest)
        refused('symlink inside baked', patch.land_state, sym_baked, receipt)

        sym_tile_baked = tmp / 'sym-tile-baked'
        shutil.copytree(baked, sym_tile_baked)
        ext_tile = tmp / 'ext-tile.png'
        ext_tile.write_bytes((sym_tile_baked / patch.PACK / '5/19_22.png').read_bytes())
        (sym_tile_baked / patch.PACK / '5/19_22.png').unlink()
        (sym_tile_baked / patch.PACK / '5/19_22.png').symlink_to(ext_tile)
        refused('symlink inside baked', patch.land_state, sym_tile_baked, receipt)

        # Clean install preserves unrelated manifest keys and unchanged files.
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert (pack_before / 'stockpiles.json').read_bytes() == b'{"piles":[1,2]}\n'
        assert json.loads((pack_before / 'manifest.json').read_text())['stockpiles'] == {'file': 'stockpiles.json', 'count': 2}
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'already-installed'

        # All-after repeat install with missing backup must refuse.
        saved_bak = (delta / 'before' / patch.PACK / 'roads.json').read_bytes()
        (delta / 'before' / patch.PACK / 'roads.json').unlink()
        refused('Missing backup', patch.install, delta, baked, receipt_path=receipt_file)
        (delta / 'before' / patch.PACK / 'roads.json').write_bytes(saved_bak)

        # Rollback through symlinked parent refused.
        refused('symlink', patch.rollback, delta, wt_link / 'baked', receipt_path=receipt_file)

        # Rollback preserves unrelated manifest keys added after install and removes added files.
        m = json.loads((pack_before / 'manifest.json').read_text())
        m['laterKey'] = 42
        (pack_before / 'manifest.json').write_bytes(patch.compact_json(m))
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        assert not (pack_before / '5/22_21.png').exists(), 'added tile must be removed on rollback'
        assert not (pack_before / 'paved/176_168.r8').exists(), 'added paved tile must be removed on rollback'
        restored_m = json.loads((pack_before / 'manifest.json').read_text())
        assert restored_m['stockpiles'] == {'file': 'stockpiles.json', 'count': 2} and restored_m['laterKey'] == 42
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'already-before'

        # Interrupted install / rollback recovery.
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

        # Round 2 #5: multi-step later-receipt chain A -> B -> C -> D (all 4 clean states, skipped disjoint C, half-installed, and files-only successor).
        chain_c = tmp / 'chain-c'
        shutil.copytree(after_src, chain_c)
        (chain_c / patch.PACK / 'roads.json').write_bytes(b'{"roads":[1,2,3]}\n')
        cm = json.loads((chain_c / patch.PACK / 'manifest.json').read_text())
        cm['buildings'] = {'file': 'buildings.json', 'count': 25}
        (chain_c / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(cm))
        rec_bc = patch.make(after_src, chain_c, tmp / 'delta-bc', verify=False, owned_manifest_keys=('buildings',), issue=None)

        chain_d = tmp / 'chain-d'
        shutil.copytree(chain_c, chain_d)
        (chain_d / patch.PACK / '5/22_21.png').write_bytes(b'tile-22-step-d')
        dm = json.loads((chain_d / patch.PACK / 'manifest.json').read_text())
        dm['roads'] = {'file': 'roads.json', 'levels': {'5': ['19_22', '22_21'], '6': ['44_42']}}
        (chain_d / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(dm))
        rec_cd = patch.make(chain_c, chain_d, tmp / 'delta-cd', verify=False, owned_manifest_keys=('roads',), issue=None)

        # All four clean states A, B, C, D verified against the full [A->B, B->C, C->D] chain.
        assert patch.land_state(baked, receipt, later=[rec_bc, rec_cd]) == ('before', [])
        assert patch.land_state(after_src, receipt, later=[rec_bc, rec_cd]) == ('after', [])
        assert patch.land_state(chain_c, receipt, later=[rec_bc, rec_cd]) == ('after', [])
        assert patch.land_state(chain_d, receipt, later=[rec_bc, rec_cd]) == ('after', [])
        # Skipped disjoint C (D applied on top of B without C) must return mixed.
        chain_skip_c = tmp / 'chain-skip-c'
        shutil.copytree(after_src, chain_skip_c)
        (chain_skip_c / patch.PACK / '5/22_21.png').write_bytes(b'tile-22-step-d')
        sm = json.loads((chain_skip_c / patch.PACK / 'manifest.json').read_text())
        sm['roads'] = dm['roads']
        (chain_skip_c / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(sm))
        assert patch.land_state(chain_skip_c, receipt, later=[rec_bc, rec_cd])[0] == 'mixed'
        # Half-installed C -> D (manifest at D, tile still at C) must report mixed.
        chain_mixed = tmp / 'chain-mixed'
        shutil.copytree(chain_d, chain_mixed)
        (chain_mixed / patch.PACK / '5/22_21.png').write_bytes(b'tile-22-added')
        assert patch.land_state(chain_mixed, receipt, later=[rec_bc, rec_cd])[0] == 'mixed'
        # Files-only successor (manifest keys unchanged -> neutral) must pass as after.
        chain_files_only = tmp / 'chain-files-only'
        shutil.copytree(chain_d, chain_files_only)
        (chain_files_only / patch.PACK / '5/19_22.png').write_bytes(b'tile-19-files-only')
        rec_de = patch.make(chain_d, chain_files_only, tmp / 'delta-de', verify=False, owned_manifest_keys=('roads',), issue=None)
        assert patch.land_state(chain_files_only, receipt, later=[rec_bc, rec_cd, rec_de]) == ('after', [])

        # Partial/orphaned pack without manifest.json and populated bake missing pointtupper must fail instead of skipping as NO LAND.
        partial_baked = tmp / 'partial-baked'
        (partial_baked / patch.PACK).mkdir(parents=True)
        (partial_baked / patch.PACK / 'roads.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial_baked, receipt, later=())
        refused('without manifest.json', patch.installed_receipt, partial_baked, receipt_file, require_pack=True)
        populated_no_pt = tmp / 'populated-no-pt'
        (populated_no_pt / 'terrain').mkdir(parents=True)
        (populated_no_pt / 'terrain/manifest.json').write_bytes(b'{}\n')
        refused('Missing Point Tupper pack', check_real_land, populated_no_pt, receipt, later=())
        refused('Missing Point Tupper pack', patch.installed_receipt, populated_no_pt, receipt_file, require_pack=True)
        check_real_land(tmp / 'no-baked', receipt, later=())
        assert patch.installed_receipt(tmp / 'no-baked', receipt_file, require_pack=True) is None
        refused('Missing West Bay manifest', check_real_land, after_src, receipt, later=())
        # Marker and later-chain mutation guards on install/rollback + missing receipt refusal.
        assert patch.install(delta, baked, receipt_path=receipt_file) == 'installed'
        marker = baked / patch.PACK / patch._CORRIDOR_MARKER
        marker.write_bytes(b'{"op":"install","receiptSha":"deadbeef"}\n')
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('later delta operation is in progress', patch.rollback, delta, baked, receipt_path=receipt_file)
        refused('later delta operation is in progress', patch.install, delta, baked, receipt_path=receipt_file)
        marker.unlink()
        refused('Missing configured later receipt', patch.load_later_receipts, (tmp / 'no-such-later.json',))
        assert patch.rollback(delta, baked, receipt_path=receipt_file) == 'rolled-back'
        print('PASS synthetic make/install/rollback lifecycle, interrupted-write recovery, multi-step later chain, manifest preservation, and all refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1 and receipt.get('issue') == 1476
    assert receipt.get('area') == 'pointtupper' and receipt.get('pack') == 'areas/pointtupper'
    assert receipt.get('beforeMid') == [620172, 5045988, 632460, 5058276]
    assert receipt.get('afterMid') == [620172.0, 5045988.0, 640652.0, 5060324.0]
    assert tuple(receipt.get('manifestKeys', [])) == patch.OWNED_MANIFEST_KEYS
    l5_before = set(receipt['beforeManifest']['levels']['5'])
    l5_after = set(receipt['afterManifest']['levels']['5'])
    added_l5 = sorted(l5_after - l5_before)
    expected_added = sorted(
        {f'{i}_{j}' for i in range(14, 24) for j in range(21, 28)}
        - {f'{i}_{j}' for i in range(14, 20) for j in range(22, 28)}
    )
    assert added_l5 == expected_added, f'Expected 34 new L5 tiles, got {len(added_l5)}: {added_l5[:8]}'
    assert not (l5_before - l5_after), 'Existing L5 tiles must not be dropped'
    assert len(l5_before) == 36 and len(l5_after) == 70
    files = receipt.get('files', [])
    seen = {f['file'] for f in files}
    for must_have in (
        'areas/pointtupper/roads.json',
        'areas/pointtupper/buildings.json',
        'areas/pointtupper/building-styles.json',
        'areas/pointtupper/building-foundations.json',
        'areas/pointtupper/props.json',
        'areas/pointtupper/streams.json',
        'areas/pointtupper/cemeteries.json',
        'areas/pointtupper/tall.json',
        'areas/pointtupper/bridge-decks.bin',
        'areas/pointtupper/sidewalks-desktop.json',
        'areas/pointtupper/sidewalks-low.json',
        'areas/pointtupper/paved/index.json',
    ):
        assert must_have in seen, f'Missing expected file in receipt: {must_have}'
    assert receipt.get('pavedArea', {}).get('area') == 'pointtupper'
    assert receipt['pavedArea']['manifestKey'] == receipt['afterManifest']['paved']
    print(f'PASS committed receipt schema ({len(files)} files: {receipt["counts"]["replaced"]} replaced, '
          f'{receipt["counts"]["added"]} added, 34 new L5 tiles, 36 -> 70 total)')
    return receipt


def _check_neighbour_shared_edges(pt: Path, wb: Path, cc: Path):
    """Verify shared terrain PNG and road-field .r.png edges at N=5060324 (WB/CC) and E=640652 (WB)."""
    import numpy as np
    from PIL import Image

    height_edges = 0
    road_edges = 0
    # North seam at N=5060324: PT row j_pt top (row 0) vs WB/CC row j_nb bottom (row -1)
    for lv, j_nb, j_pt in ((5, 20, 21), (6, 41, 42), (7, 83, 84), (8, 167, 168)):
        pt_dir = pt / str(lv)
        for nb_name, nb_dir in (('westbay', wb / str(lv)), ('cansocauseway', cc / str(lv))):
            pt_h = {int(p.stem.split('_')[0]): p for p in pt_dir.glob(f'*_{j_pt}.png') if '.' not in p.stem}
            nb_h = {int(p.stem.split('_')[0]): p for p in nb_dir.glob(f'*_{j_nb}.png') if '.' not in p.stem}
            for i in sorted(pt_h.keys() & nb_h.keys()):
                a = np.asarray(Image.open(pt_h[i]))
                b = np.asarray(Image.open(nb_h[i]))
                assert np.array_equal(a[0, :, :], b[-1, :, :]), f'L{lv} terrain edge mismatch at N=5060324 ({nb_name}): {i}_{j_pt} vs {i}_{j_nb}'
                height_edges += 1
            pt_r = {int(p.name.split('_')[0]): p for p in pt_dir.glob(f'*_{j_pt}.r.png')}
            nb_r = {int(p.name.split('_')[0]): p for p in nb_dir.glob(f'*_{j_nb}.r.png')}
            for i in sorted(pt_r.keys() & nb_r.keys()):
                a = np.asarray(Image.open(pt_r[i]))
                b = np.asarray(Image.open(nb_r[i]))
                assert np.array_equal(a[0, :, :], b[-1, :, :]), f'L{lv} road-field edge mismatch at N=5060324 ({nb_name}): {i}_{j_pt} vs {i}_{j_nb}'
                road_edges += 1
    # East seam at E=640652 (overlapping WB strip j=21): PT col i_pt right (col -1) vs WB col i_wb left (col 0)
    for lv, i_pt, i_wb in ((5, 23, 24), (6, 47, 48), (7, 95, 96), (8, 191, 192)):
        pt_dir, wb_dir = pt / str(lv), wb / str(lv)
        pt_h = {int(p.stem.split('_')[1]): p for p in pt_dir.glob(f'{i_pt}_*.png') if '.' not in p.stem}
        wb_h = {int(p.stem.split('_')[1]): p for p in wb_dir.glob(f'{i_wb}_*.png') if '.' not in p.stem}
        for j in sorted(pt_h.keys() & wb_h.keys()):
            a = np.asarray(Image.open(pt_h[j]))
            b = np.asarray(Image.open(wb_h[j]))
            assert np.array_equal(a[:, -1, :], b[:, 0, :]), f'L{lv} terrain edge mismatch at E=640652 (westbay): {i_pt}_{j} vs {i_wb}_{j}'
            height_edges += 1
        pt_r = {int(p.name.split('_')[1].split('.')[0]): p for p in pt_dir.glob(f'{i_pt}_*.r.png')}
        wb_r = {int(p.name.split('_')[1].split('.')[0]): p for p in wb_dir.glob(f'{i_wb}_*.r.png')}
        for j in sorted(pt_r.keys() & wb_r.keys()):
            a = np.asarray(Image.open(pt_r[j]))
            b = np.asarray(Image.open(wb_r[j]))
            assert np.array_equal(a[:, -1, :], b[:, 0, :]), f'L{lv} road-field edge mismatch at E=640652 (westbay): {i_pt}_{j} vs {i_wb}_{j}'
            road_edges += 1
    assert height_edges >= 70 and road_edges >= 60, f'Unexpectedly few shared neighbour edges: {height_edges} height, {road_edges} road'
    print(f'PASS neighbour shared edges (N=5060324 WB/CC, E=640652 WB): {height_edges} terrain PNG edges and {road_edges} road-field edges byte-identical across L5-L8')


def check_real_land(baked: Path, receipt: dict, *, later=None):
    pt = baked / patch.PACK
    if not (pt / 'manifest.json').is_file():
        if pt.exists() or pt.is_symlink():
            raise AssertionError(f'Point Tupper land folder exists without manifest.json: {pt}')
        if baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing Point Tupper pack in populated baked land root: {baked}')
        print('NO LAND: no baked land on this host; land state check skipped')
        return
    later = patch.load_later_receipts() if later is None else later
    state, details = patch.land_state(baked, receipt, later=later)
    assert state in ('before', 'after'), f'Cleveland land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Cleveland land state: {state} (EXPECT={EXPECT!r})')

    if state == 'after':
        wb = baked / 'areas/westbay'
        cc = baked / 'areas/cansocauseway'
        assert (wb / 'manifest.json').is_file(), f'Missing West Bay manifest for AFTER seam verification: {wb / "manifest.json"}'
        assert (cc / 'manifest.json').is_file(), f'Missing Canso Causeway manifest for AFTER seam verification: {cc / "manifest.json"}'
        pt_m = json.loads((pt / 'manifest.json').read_text())
        assert pt_m['mid'] == [620172.0, 5045988.0, 640652.0, 5060324.0], f'Unexpected pointtupper mid: {pt_m["mid"]}'
        _check_neighbour_shared_edges(pt, wb, cc)

        # Verify Cleveland & connecting roads exist and meet West Bay / Canso Causeway (<1 m gap).
        pt_roads = json.loads((pt / 'roads.json').read_text())['roads']
        wb_roads = json.loads((wb / 'roads.json').read_text())['roads']
        cc_roads = json.loads((cc / 'roads.json').read_text())['roads']
        pt_names = {r.get('name') for r in pt_roads}
        for must_road in ('Highway 4', 'Highway 104', 'Highway 104 Exit 44 Off Exit', 'Highway 104 Exit 44 On Exit', 'Lower River Road', 'Evanston Road', 'Port Malcolm Road', 'Barberton Road', 'Riverside Road', 'Walkerville Road'):
            assert must_road in pt_names, f'Missing expected Cleveland/connecting road: {must_road}'
        def _seg_dist(p, a, b):
            dx, dy = b[0] - a[0], b[1] - a[1]
            l2 = dx * dx + dy * dy
            t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) if l2 else 0.0
            return ((p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2) ** 0.5

        for nb_name, nb_roads, linking in (
            ('westbay', wb_roads, ['Barberton Road', 'County Line Road', 'Crandall Road', 'Long Stretch Road', 'Riverside Road']),
            ('cansocauseway', cc_roads, ['Ceilidh Coastal Trail', 'Highway 105', 'Highway 19', 'Mountainview Drive', 'WW Maclean Road']),
        ):
            for name in linking:
                pt_pts = [p for r in pt_roads if r.get('name') == name for p in r['pts'] if abs(p[1] - 5060324) <= 2.0]
                nb_segs = [(a, b) for r in nb_roads if r.get('name') == name for a, b in zip(r['pts'], r['pts'][1:])]
                assert pt_pts and nb_segs, f'{name} missing boundary point/segment at N=5060324 ({nb_name})'
                gap = min(_seg_dist(p, a, b) for p in pt_pts for a, b in nb_segs)
                assert gap < 0.1, f'{name} boundary gap at N=5060324 ({nb_name}) is {gap:.4f} m'

        # Verify zero roadside mailboxes inside Town of Port Hawkesbury boundary.
        ph_ring = json.loads((ROOT / 'web/src/port-hawkesbury-boundary.json').read_text())['ring']
        props = json.loads((pt / 'props.json').read_text())
        in_ph = [m for m in props.get('mailboxes', []) if _in_ring(m['x'], m['y'], ph_ring)]
        assert not in_ph, f'Found {len(in_ph)} mailbox(es) inside Town of Port Hawkesbury boundary'

        # Verify road 107 width/paint, existing road IDs 1..937, and building-foundations.json source match.
        by_id = {r['id']: r for r in pt_roads}
        assert set(range(1, 938)) <= set(by_id), 'Existing Point Tupper road IDs 1..937 must be preserved'
        r107 = by_id[107]
        assert r107['kind'] == 2 and r107['halfWidth'] == 3.6 and r107.get('pavement') == 'double-yellow'
        foundations = json.loads((pt / 'building-foundations.json').read_text())
        buildings_sha = patch.sha((pt / 'buildings.json').read_bytes())
        assert foundations.get('source') == buildings_sha, (
            f'building-foundations.json source {foundations.get("source")} != buildings.json {buildings_sha}'
        )
        print(f'PASS Cleveland AFTER invariants: {len(pt_roads)} roads, all 10 WB/CC linking roads meet at N=5060324 (<0.1 m), 0 PH mailboxes, road 107 preserved, building-foundations source matched')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_install_and_refusals()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS cleveland-delta')


if __name__ == '__main__':
    main()
