#!/usr/bin/env python3
"""Check the Canso Causeway streams deduplication delta and pipeline/31_bake_streams.py dedupe guards.

No land writes into data/baked. Runs in clean CI without data/ or GDAL (pipeline dedupe unit tests +
synthetic delta make/install/rollback/refusals + committed receipt schema), and checks baked land
state plus zero-duplicate stream/culvert invariants when data/baked exists.
"""
import argparse
import collections
import importlib.util
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DELTA_DIR = ROOT / 'tools/causeway-streams-dedupe'
RECEIPT = DELTA_DIR / 'hashes.json'
# None accepts all-before or all-after until the main thread installs the delta and flips this to 'after'.
EXPECT = None

spec = importlib.util.spec_from_file_location('causeway_streams_dedupe_patch', DELTA_DIR / 'patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)

sys.path.insert(0, str(ROOT / 'pipeline'))
s31_spec = importlib.util.spec_from_file_location('bake_streams_31', ROOT / 'pipeline/31_bake_streams.py')
s31 = importlib.util.module_from_spec(s31_spec)
s31_spec.loader.exec_module(s31)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted mutant/invalid case: {words}')


def check_pipeline_dedupe():
    """Verify pipeline/31_bake_streams.py dedupes OBJECTIDs, geometries, channels, pipes, and guards writes."""
    class IdentityTransform:
        def TransformPoint(self, x, y):
            return (x, y, 0.0)

    with tempfile.TemporaryDirectory(prefix='streams-dedupe-unit-') as tmp_str:
        tmp = Path(tmp_str)
        f1 = tmp / 'a.geojson'
        f2 = tmp / 'b.geojson'
        feat_main = {
            'type': 'Feature',
            'properties': {'OBJECTID': 101, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Lamey Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[625000.0, 5065000.0], [626000.0, 5065000.0]]},
        }
        # Same OBJECTID repeated (overlapping area raw files from the same snapshot).
        feat_same_oid = {
            'type': 'Feature',
            'properties': {'OBJECTID': 101, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Lamey Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[625000.0, 5065000.0], [626000.0, 5065000.0]]},
        }
        # Re-indexed OBJECTID with identical reversed geometry (concatenated newer server snapshot).
        feat_reindexed_rev = {
            'type': 'Feature',
            'properties': {'OBJECTID': 999, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Lamey Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[626000.04, 5065000.02], [625000.02, 5064999.98]]},
        }
        # Genuine distinct tributary.
        feat_trib = {
            'type': 'Feature',
            'properties': {'OBJECTID': 202, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': ''},
            'geometry': {'type': 'LineString', 'coordinates': [[625000.0, 5065500.0], [625000.0, 5065000.0]]},
        }
        f1.write_text(json.dumps({'type': 'FeatureCollection', 'features': [feat_main]}))
        f2.write_text(json.dumps({'type': 'FeatureCollection', 'features': [feat_same_oid, feat_reindexed_rev, feat_trib]}))

        stats = collections.Counter()
        lines = s31.read_lines([f1, f2], set(s31.BROOK), IdentityTransform(), stats=stats)
        assert len(lines) == 2, f'expected 2 unique brooks, got {len(lines)}'
        assert stats['duplicate source features (OBJECTID)'] == 1
        assert stats['duplicate source features (geometry)'] == 1

        # Resampled duplicate with different OBJECTID and an extra midpoint vertex is dropped before upstream_lengths().
        f_resamp = tmp / 'resamp.geojson'
        feat_resamp = {
            'type': 'Feature',
            'properties': {'OBJECTID': 998, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Lamey Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[625000.0, 5065000.0], [625500.0, 5065000.2], [626000.0, 5065000.0]]},
        }
        f_resamp.write_text(json.dumps({'type': 'FeatureCollection', 'features': [feat_resamp]}))
        r_stats = collections.Counter()
        resamped = s31.read_lines([f1, f_resamp], set(s31.BROOK), IdentityTransform(), stats=r_stats)
        assert len(resamped) == 1, f'expected resampled duplicate dropped, got {len(resamped)}'
        assert r_stats['duplicate source features (resampled)'] == 1

        # Conflicting OBJECTID with different geometry across snapshots must fail loudly instead of dropping silently.
        f_conflict = tmp / 'conflict.geojson'
        feat_conflict = {
            'type': 'Feature',
            'properties': {'OBJECTID': 101, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Other Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[627000.0, 5066000.0], [627500.0, 5066000.0]]},
        }
        f_conflict.write_text(json.dumps({'type': 'FeatureCollection', 'features': [feat_conflict]}))
        refused('Conflicting OBJECTID 101', s31.read_lines, [f1, f_conflict], set(s31.BROOK), IdentityTransform())

        # Supplemental line whose endpoints both lie outside fetch_box while its segment crosses the box is kept.
        f_cross = tmp / 'cross.geojson'
        box = (-61.50, 45.65, -61.34, 45.80)
        feat_cross = {
            'type': 'Feature',
            'properties': {'OBJECTID': 303, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Cross Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[-61.60, 45.70], [-61.20, 45.70]]},
        }
        feat_miss = {
            'type': 'Feature',
            'properties': {'OBJECTID': 304, 'FEAT_CODE': 'WARV50', 'RIVNAME_1': 'Far Brook'},
            'geometry': {'type': 'LineString', 'coordinates': [[-61.60, 45.90], [-61.20, 45.90]]},
        }
        f_cross.write_text(json.dumps({'type': 'FeatureCollection', 'features': [feat_cross, feat_miss]}))
        crossed = s31.read_lines([f1, f_cross], set(s31.BROOK), IdentityTransform(), extra_box=box)
        assert [x['name'] for x in crossed] == ['Lamey Brook', 'Cross Brook']

        # Same-channel stream dedupe: drops slight interior vertex drift (like 20/287), keeps distinct braided channel.
        existing = [{'id': 0, 'pts': [[626061, 5058727], [626060.5, 5058745], [626060, 5058764]]}]
        seen_geoms = {s31._geom_key(existing[0]['pts']): 0}
        near_same = [[626061, 5058727], [626061.2, 5058740], [626060.8, 5058752], [626060, 5058764]]
        split_braid = [[626061, 5058727], [626075.0, 5058745], [626060, 5058764]]
        assert s31._find_duplicate_stream(near_same, existing, seen_geoms) == 0
        assert s31._find_duplicate_stream(split_braid, existing, seen_geoms) is None

        # Symlink write guard refuses writes through a symlinked directory or symlinked streams.json,
        # and trial --out cannot point back at the read-only --baked pack.
        real_dir = tmp / 'real-baked'
        real_dir.mkdir()
        link_dir = tmp / 'wt-data'
        link_dir.symlink_to(real_dir)
        refused('Refusing to write through symlink', s31._assert_no_symlink_write, link_dir / 'streams.json')
        refused('parent-directory component', s31._assert_no_symlink_write, f'{link_dir}/../real-baked/streams.json')
        s31._assert_no_symlink_write(real_dir / 'streams.json')
        # Atomic replacement never truncates a hard-linked input file and preserves file permissions.
        src_streams = real_dir / 'streams.json'
        src_streams.write_text('ORIGINAL_INODE')
        src_streams.chmod(0o644)
        trial_out = tmp / 'trial-out'
        trial_out.mkdir()
        hl_target = trial_out / 'streams.json'
        hl_target.hardlink_to(src_streams)
        s31._atomic_write_text(hl_target, 'REPLACED_TRIAL')
        assert src_streams.read_text() == 'ORIGINAL_INODE', 'atomic write must not truncate hard-linked source'
        assert hl_target.read_text() == 'REPLACED_TRIAL'
        assert (hl_target.stat().st_mode & 0o777) == 0o644, f'expected mode 0644, got {oct(hl_target.stat().st_mode)}'
        new_file = trial_out / 'new-streams.json'
        old_umask = os.umask(0o022)
        try:
            s31._atomic_write_text(new_file, 'NEW_FILE')
        finally:
            os.umask(old_umask)
        assert (new_file.stat().st_mode & 0o777) == 0o644, f'expected mode 0644 under umask 022, got {oct(new_file.stat().st_mode)}'
        hl_target.unlink()
        new_file.unlink()
        (trial_out / 'streams.json').symlink_to(real_dir / 'streams.json')
        refused('Refusing to write through symlink', s31._validate_output_paths, trial_out, real_dir, is_trial=True)
        (trial_out / 'streams.json').unlink()
        refused('separate from read-only --baked', s31._validate_output_paths, real_dir, real_dir, is_trial=True)
        protected_baked = tmp / 'data/baked/areas/cansocauseway'
        protected_baked.mkdir(parents=True)
        refused('outside data/baked and data/site', s31._validate_output_paths, protected_baked, real_dir, is_trial=True)
        s31._validate_output_paths(trial_out, real_dir, is_trial=True)

        # tools/bake.sh + 31_bake_streams.py preserve READY on trials/empty-flag errors and reject empty --out= / --baked=.
        bake_probe = tmp / 'bake-probe'
        (bake_probe / 'tools').mkdir(parents=True)
        (bake_probe / 'tools/bake.sh').write_bytes((ROOT / 'tools/bake.sh').read_bytes())
        (bake_probe / 'pipeline').symlink_to(ROOT / 'pipeline')
        probe_pack = bake_probe / 'data/baked/areas/cansocauseway'
        probe_pack.mkdir(parents=True)
        ready_marker = probe_pack / 'READY'
        for script_arg, cli_args in (
            ('31_bake_streams.py', ['--baked', str(probe_pack), '--out', str(bake_probe / 'trial')]),
            ('./31_bake_streams.py', ['--out=' + str(bake_probe / 'trial')]),
            ('31_bake_streams.py', ['--out=']),
            ('31_bake_streams.py', ['--baked=']),
        ):
            ready_marker.write_text('ok\n')
            res = subprocess.run(
                ['bash', str(bake_probe / 'tools/bake.sh'), script_arg, *cli_args],
                env={**__import__('os').environ, 'AREA': 'cansocauseway', 'BAKE_IN': 'local'},
                capture_output=True, text=True,
            )
            assert ready_marker.is_file(), f'READY deleted for {script_arg} {cli_args}'
            if cli_args in (['--out='], ['--baked=']):
                assert res.returncode != 0 and 'must not be empty' in res.stderr, (cli_args, res.returncode, res.stderr)

        # CANSOCAUSEWAY configures westbay and pointtupper supplemental vector folders and fails if any is missing.
        assert s31.AREAS['cansocauseway'].extra_stream_vectors == ('westbay', 'pointtupper')
        fake_area = type('FakeArea', (), {'id': 'fake', 'raw': tmp / 'raw-fake', 'extra_stream_vectors': ('westbay',)})()
        orig_wb = s31.AREAS['westbay']
        s31.AREAS['westbay'] = type('FakeWB', (), {'raw': tmp / 'missing-wb'})()
        try:
            try:
                s31.default_vector_dirs(fake_area)
                raise AssertionError('accepted missing configured supplemental vectors')
            except FileNotFoundError as err:
                assert 'Missing configured supplemental vectors' in str(err)
        finally:
            s31.AREAS['westbay'] = orig_wb

        # Culvert dedupe: exact, reversed, and shifted (< 3 m) duplicates on same road dropped; distinct roads/positions kept.
        base = [{'stream': 0, 'road': 40, 'a': [627933, 5064341], 'b': [627993, 5064319], 'dia': 1.8, 'mapped': True}]
        assert s31._is_duplicate_culvert({'road': 40, 'a': [627933, 5064341], 'b': [627993, 5064319]}, base)
        assert s31._is_duplicate_culvert({'road': 40, 'a': [627993, 5064319], 'b': [627933, 5064341]}, base)
        assert s31._is_duplicate_culvert({'road': 40, 'a': [627934, 5064341], 'b': [627993, 5064319]}, base)
        assert not s31._is_duplicate_culvert({'road': 80, 'a': [627933, 5064341], 'b': [627993, 5064319]}, base)
        assert not s31._is_duplicate_culvert({'road': 40, 'a': [627900, 5064341], 'b': [627960, 5064319]}, base)
    print('PASS pipeline/31_bake_streams.py source OBJECTID, conflict, box crossing, channel, symlink, and culvert guards')


def check_delta_lifecycle():
    """Synthetic make/verify/install/idempotence/rollback/refusals for causeway-streams-dedupe/patch.py."""
    with tempfile.TemporaryDirectory(prefix='causeway-streams-dedupe-') as tmp_str:
        tmp = Path(tmp_str)
        baked = tmp / 'data/baked'
        after_src = tmp / 'after-baked'
        delta = tmp / 'delta'

        p_before = baked / patch.PACK
        p_after = after_src / patch.PACK
        p_before.mkdir(parents=True)
        p_after.mkdir(parents=True)

        (p_before / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (p_after / 'roads.json').write_bytes(b'{"roads":[1]}\n')
        (p_before / 'streams.json').write_bytes(b'{"crs":"EPSG:2961","streams":[1,2],"culverts":[1,1]}\n')
        (p_after / 'streams.json').write_bytes(b'{"crs":"EPSG:2961","streams":[1],"culverts":[1]}\n')
        (p_before / 'bridge-decks.bin').write_bytes(b'DECK_BEFORE')
        (p_after / 'bridge-decks.bin').write_bytes(b'DECK_AFTER_')

        bm = {
            'area': {'id': 'cansocauseway'},
            'mid': [616076.0, 5054180.0, 628364.0, 5072612.0],
            'roads': {'file': 'roads.json'},
            'streams': {'file': 'streams.json', 'count': 2, 'culverts': 2, 'km': 2.0},
        }
        am = dict(bm, streams={'file': 'streams.json', 'count': 1, 'culverts': 1, 'km': 1.0})
        (p_before / 'manifest.json').write_bytes(patch.compact_json(bm))
        (p_after / 'manifest.json').write_bytes(patch.compact_json(am))

        receipt = patch.make(baked, after_src, delta, verify=False)
        rec_file = tmp / 'receipt.json'
        rec_file.write_bytes(patch.pretty_json(receipt))

        assert receipt['manifestKeys'] == ['streams']
        assert receipt['counts']['replaced'] == 2 and receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
        assert not (delta / patch.PACK / 'roads.json').exists()

        # Unowned manifest change refused.
        bad_after = tmp / 'bad-after'
        shutil.copytree(after_src, bad_after)
        bm2 = json.loads((bad_after / patch.PACK / 'manifest.json').read_text())
        bm2['roads'] = {'file': 'other.json'}
        (bad_after / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(bm2))
        refused('outside owned keys', patch.make, baked, bad_after, tmp / 'bad-out', verify=False)

        assert patch.land_state(baked, receipt) == ('before', [])
        # Wrong land bounds (old pre-#226 east edge 626316) must be refused on land_state, install, and rollback.
        wrong_mid = tmp / 'wrong-mid-baked'
        shutil.copytree(baked, wrong_mid)
        wm = json.loads((wrong_mid / patch.PACK / 'manifest.json').read_text())
        wm['mid'] = [616076, 5054180, 626316, 5072612]
        (wrong_mid / patch.PACK / 'manifest.json').write_bytes(patch.compact_json(wm))
        assert patch.land_state(wrong_mid, receipt)[0] == 'mixed'
        refused('manifest.json[mid]', patch.install, delta, wrong_mid, receipt_path=rec_file)
        refused('manifest.json[mid]', patch.rollback, delta, wrong_mid, receipt_path=rec_file)

        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert patch.install(delta, baked, receipt_path=rec_file) == 'already-installed'
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'already-before'

        # Verified pre-Troy before land is recognized as not-applicable when EXPECT is None,
        # while tampered pre-Troy land is still rejected.
        pre_troy_rec = {
            'version': 1, 'area': 'cansocauseway', 'pack': patch.PACK,
            'beforeMid': [616076, 5054180, 626316, 5072612],
            'afterMid': [616076.0, 5054180.0, 628364.0, 5072612.0],
            'manifestKeys': ['mid', 'streams'],
            'beforeManifest': {'mid': [616076, 5054180, 626316, 5072612], 'streams': bm['streams']},
            'afterManifest': {'mid': [616076.0, 5054180.0, 628364.0, 5072612.0], 'streams': bm['streams']},
            'counts': {'replaced': 1, 'added': 0, 'removed': 0, 'totalFiles': 1, 'totalBytes': len(b'{"crs":"EPSG:2961","streams":[1,2],"culverts":[1,1]}\n')},
            'files': [{'file': f'{patch.PACK}/streams.json', 'before': patch.sha(b'PRE_TROY_STREAMS'),
                       'sha256': patch.sha(b'{"crs":"EPSG:2961","streams":[1,2],"culverts":[1,1]}\n'),
                       'bytes': len(b'{"crs":"EPSG:2961","streams":[1,2],"culverts":[1,1]}\n')}],
        }
        pre_troy_land = tmp / 'pre-troy-land'
        shutil.copytree(wrong_mid, pre_troy_land)
        (pre_troy_land / patch.PACK / 'streams.json').write_bytes(b'PRE_TROY_STREAMS')
        check_real_land(pre_troy_land, receipt, troy_receipt=pre_troy_rec)
        # Tampered pre-Troy streams.json must still fail.
        (pre_troy_land / patch.PACK / 'streams.json').write_bytes(b'TAMPERED')
        refused('state is mixed', check_real_land, pre_troy_land, receipt, troy_receipt=pre_troy_rec)

        # Partial Canso folder without manifest.json must fail instead of skipping as NO LAND.
        partial = tmp / 'partial-baked'
        (partial / patch.PACK).mkdir(parents=True)
        (partial / patch.PACK / 'streams.json').write_bytes(b'{}\n')
        refused('without manifest.json', check_real_land, partial, receipt)
        check_real_land(tmp / 'no-baked', receipt)
    print('PASS synthetic delta make/verify/install/rollback/refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT.is_file(), f'Missing committed receipt: {RECEIPT}'
    receipt = json.loads(RECEIPT.read_text())
    patch.validate_receipt(receipt)
    assert receipt.get('version') == 1
    assert receipt.get('area') == 'cansocauseway' and receipt.get('pack') == 'areas/cansocauseway'
    assert receipt.get('manifestKeys') == ['streams']
    assert receipt['beforeMid'] == receipt['afterMid'] == [616076.0, 5054180.0, 628364.0, 5072612.0]
    assert receipt['beforeManifest']['streams'] == {'file': 'streams.json', 'count': 318, 'culverts': 117, 'km': 92.3}
    assert receipt['afterManifest']['streams'] == {'file': 'streams.json', 'count': 248, 'culverts': 95, 'km': 66.4}
    files = {f['file']: f for f in receipt['files']}
    assert set(files) == {'areas/cansocauseway/streams.json', 'areas/cansocauseway/bridge-decks.bin'}
    assert receipt['counts']['replaced'] == 2 and receipt['counts']['added'] == 0 and receipt['counts']['removed'] == 0
    # Must chain cleanly from tools/troy-westbay-delta/hashes.json.
    troy = json.loads((ROOT / 'tools/troy-westbay-delta/hashes.json').read_text())
    troy_files = {f['file']: f for f in troy['files']}
    for rel, entry in files.items():
        assert entry['before'] == troy_files[rel]['sha256'], f'{rel} before sha does not chain from troy-westbay-delta'
    assert receipt['beforeManifest']['streams'] == troy['afterManifest']['streams']
    print('PASS committed receipt schema and troy-westbay-delta chaining (2 replaced files, 0 added, 0 removed)')
    return receipt


def check_zero_duplicates(streams_path: Path):
    doc = json.loads(streams_path.read_text())
    streams = doc['streams']
    culverts = doc['culverts']
    assert len(streams) == 248, f'expected 248 streams, got {len(streams)}'
    assert len(culverts) == 95, f'expected 95 culverts, got {len(culverts)}'
    seen_pts = set()
    seen_ends = set()
    for s in streams:
        gkey = s31._geom_key(s['pts'])
        assert gkey not in seen_pts, f'duplicate stream polyline: {s["id"]}'
        seen_pts.add(gkey)
        p0, p1 = tuple(s['pts'][0]), tuple(s['pts'][-1])
        ek = (min(p0, p1), max(p0, p1))
        assert ek not in seen_ends, f'duplicate stream endpoints: {s["id"]} {ek}'
        seen_ends.add(ek)
    for i in range(len(culverts)):
        c = culverts[i]
        assert not s31._is_duplicate_culvert(c, culverts[:i], tol=10.0), f'duplicate/overlapping culvert at idx {i}: {c}'
    km = sum(math.dist(s['pts'][k], s['pts'][k + 1]) for s in streams for k in range(len(s['pts']) - 1)) / 1000
    assert abs(round(km, 1) - 66.4) < 1e-9, f'expected 66.4 km, got {km:.2f}'
    print(f'PASS zero duplicates in {streams_path.name}: {len(streams)} streams ({km:.1f} km), {len(culverts)} culverts')


def check_real_land(baked: Path, receipt: dict, *, troy_receipt: dict | None = None):
    cc = baked / patch.PACK
    if not (cc / 'manifest.json').is_file():
        if cc.exists() or cc.is_symlink():
            raise AssertionError(f'Canso Causeway land folder exists without manifest.json: {cc}')
        print('NO LAND: no baked cansocauseway land on this host; land state check skipped')
        return
    later = patch.load_later_receipts()
    state, details = patch.land_state(baked, receipt, later=later)
    if state == 'mixed' and EXPECT is None:
        if troy_receipt is None:
            troy_path = ROOT / 'tools/troy-westbay-delta/hashes.json'
            troy_receipt = json.loads(troy_path.read_text()) if troy_path.is_file() else None
        if troy_receipt is not None and patch.land_state(baked, troy_receipt) == ('before', []):
            print('PASS Canso Causeway land is at verified pre-Troy before state (dedupe not applicable until Troy-to-West Bay is installed)')
            return
    assert state in ('before', 'after'), f'Canso Causeway streams dedupe state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS Canso Causeway streams dedupe land state: {state} (EXPECT={EXPECT!r})')
    if state == 'after':
        check_zero_duplicates(cc / 'streams.json')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_pipeline_dedupe()
    check_delta_lifecycle()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS causeway-streams-dedupe')


if __name__ == '__main__':
    main()
