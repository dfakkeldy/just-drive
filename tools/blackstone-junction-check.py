#!/usr/bin/env python3
"""Check the Blackstone junction receipt, foundation guards, and active land state."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('junction_patch', ROOT / 'tools/blackstone-junction/patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)

audit_spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
audit_mod = importlib.util.module_from_spec(audit_spec)
audit_spec.loader.exec_module(audit_mod)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except (ValueError, AssertionError, SystemExit) as err:
        assert words in str(err), f'expected {words!r} in error, got: {err}'
        return
    raise AssertionError(f'accepted invalid case: {words}')


def write_height_tile(path: Path, height_m: float, *, scale: float = 0.01, offset: float = -100.0):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = round((height_m - offset) / scale)
    img = Image.new('RGB', (257, 257), ((raw >> 8) & 0xFF, raw & 0xFF, 0))
    img.save(path, format='PNG')


def write_valid_foundations(pack_dir: Path, tmp_dir: Path):
    out_file = tmp_dir / f'{pack_dir.parent.name}-foundations.json'
    audit_mod.audit_pack(pack_dir, area='mabou', output_dest=out_file)
    shutil.copyfile(out_file, pack_dir / 'building-foundations.json')


receipt = json.loads(patch.RECEIPT.read_text())
patch.validate_receipt(receipt)
assert receipt['beforeMid'] == receipt['afterMid']
assert set(receipt['afterManifest']['levels']['5']) - set(receipt['beforeManifest']['levels']['5']) == {'19_11', '20_11'}
files_by_name = {entry['file']: entry for entry in receipt['files']}
assert 'terrain/buildings.json' in files_by_name and files_by_name['terrain/buildings.json']['sha256']
bf_entry = files_by_name.get('terrain/building-foundations.json')
assert bf_entry is not None and bf_entry['before'] and bf_entry['sha256'], 'receipt must replace terrain/building-foundations.json'

# Reject a receipt that changes buildings.json without building-foundations.json.
missing_bf_files = [e for e in receipt['files'] if e['file'] != 'terrain/building-foundations.json']
missing_bf_receipt = dict(
    receipt,
    files=missing_bf_files,
    counts=dict(
        receipt['counts'],
        replaced=receipt['counts']['replaced'] - 1,
        totalFiles=receipt['counts']['totalFiles'] - 1,
        totalBytes=receipt['counts']['totalBytes'] - bf_entry['bytes'],
    ),
)
refused('building-foundations.json', patch.validate_receipt, missing_bf_receipt)

with TemporaryDirectory(prefix='blackstone-junction-check-') as tmp:
    work = Path(tmp)
    before, after = work / 'before', work / 'after'
    base_manifest = {
        'origin': [600000.0, 5120000.0],
        'size': 65536.0,
        'mid': receipt['beforeMid'],
        'height': {'scale': 0.01, 'offset': -100.0, 'min': 0.0, 'max': 100.0},
        'levels': {'7': ['0_0']},
        'buildings': {'file': 'buildings.json', 'count': 1},
    }
    b1 = {
        'id': 1,
        'ground': 10.0,
        'footprint': [[600010.0, 5119990.0], [600020.0, 5119990.0], [600020.0, 5119980.0], [600010.0, 5119980.0]],
    }
    b2 = {
        'id': 2,
        'ground': 10.0,
        'footprint': [[600040.0, 5119990.0], [600050.0, 5119990.0], [600050.0, 5119980.0], [600040.0, 5119980.0]],
    }

    for pack, height_m, b_list, roads in (
        (before, 10.0, [b1], []),
        (after, 12.0, [b1, b2], [{'id': 1}]),
    ):
        terrain = pack / 'terrain'
        terrain.mkdir(parents=True)
        m = dict(base_manifest)
        if pack == after:
            m['height'] = dict(base_manifest['height'], max=101.0)
            m['buildings'] = {'file': 'buildings.json', 'count': len(b_list)}
        (terrain / 'manifest.json').write_text(json.dumps(m))
        (terrain / 'roads.json').write_text(json.dumps({'roads': roads}))
        (terrain / 'buildings.json').write_text(json.dumps({'buildings': b_list}))
        write_height_tile(terrain / '7/0_0.png', height_m)
        write_valid_foundations(terrain, work)

    recorded = work / 'hashes.json'
    delta = work / 'delta'
    report = patch.make(before, after, delta, verify=False)
    assert any(e['file'] == 'terrain/building-foundations.json' for e in report['files'])
    recorded.write_text(json.dumps(report))
    patch.verify_delta(delta, report)
    patch.verify_after_foundations(before, delta, report)
    patch.install(delta, before, receipt_path=recorded)
    assert patch.land_state(before, report)[0] == 'after'
    patch.verify_pack_foundations(before / 'terrain', area='mabou')
    assert (delta / 'before/terrain/building-foundations.json').is_file()
    patch.rollback(delta, before, receipt_path=recorded)
    assert patch.land_state(before, report)[0] == 'before'
    patch.verify_pack_foundations(before / 'terrain', area='mabou')

    # make() refuses missing or stale after-state foundations (buildings changed or mesh-only change).
    no_bf_after = work / 'after-no-bf'
    shutil.copytree(after, no_bf_after)
    (no_bf_after / 'terrain/building-foundations.json').unlink()
    refused('foundation data is missing or differs', patch.make, before, no_bf_after, work / 'delta-no-bf', verify=False)
    assert not (work / 'delta-no-bf').exists()

    stale_bf_after = work / 'after-stale-bf'
    shutil.copytree(after, stale_bf_after)
    shutil.copyfile(before / 'terrain/building-foundations.json', stale_bf_after / 'terrain/building-foundations.json')
    refused('foundation data is missing or differs', patch.make, before, stale_bf_after, work / 'delta-stale-bf', verify=False)

    mesh_only_after = work / 'after-mesh-only'
    shutil.copytree(before, mesh_only_after)
    write_height_tile(mesh_only_after / 'terrain/7/0_0.png', 12.0)
    refused('foundation data is missing or differs', patch.make, before, mesh_only_after, work / 'delta-mesh-only', verify=False)

    # Positive mesh-only delta with unchanged manifest: make, verify, install, repeat install, rollback, repeat rollback.
    write_valid_foundations(mesh_only_after / 'terrain', work)
    mesh_only_delta = work / 'delta-mesh-only-ok'
    mesh_only_report = patch.make(before, mesh_only_after, mesh_only_delta, verify=False)
    mesh_only_rec = work / 'mesh-only-hashes.json'
    mesh_only_rec.write_text(json.dumps(mesh_only_report, indent=2) + '\n')
    patch.verify_delta(mesh_only_delta, mesh_only_report)
    patch.verify_after_foundations(before, mesh_only_delta, mesh_only_report)
    assert patch.install(mesh_only_delta, before, receipt_path=mesh_only_rec) == 'installed'
    assert patch.land_state(before, mesh_only_report)[0] == 'after'
    patch.verify_pack_foundations(before / 'terrain', area='mabou')
    assert patch.install(mesh_only_delta, before, receipt_path=mesh_only_rec) == 'already-installed'
    assert patch.rollback(mesh_only_delta, before, receipt_path=mesh_only_rec) == 'rolled-back'
    assert patch.land_state(before, mesh_only_report)[0] == 'before'
    assert patch.rollback(mesh_only_delta, before, receipt_path=mesh_only_rec) == 'already-before'

    # Removing buildings.json while manifest still declares buildings is refused by make, validate_receipt, and overlay audit.
    drop_b_after = work / 'after-drop-buildings'
    shutil.copytree(before, drop_b_after)
    (drop_b_after / 'terrain/buildings.json').unlink()
    (drop_b_after / 'terrain/building-foundations.json').unlink()
    refused('buildings.json is missing', patch.make, before, drop_b_after, work / 'delta-drop-b', verify=False)
    b_before_sha = hashlib.sha256((before / 'terrain/buildings.json').read_bytes()).hexdigest()
    f_before_sha = hashlib.sha256((before / 'terrain/building-foundations.json').read_bytes()).hexdigest()
    drop_b_receipt = dict(
        mesh_only_report,
        files=[
            {'file': 'terrain/buildings.json', 'before': b_before_sha, 'sha256': None, 'bytes': 0},
            {'file': 'terrain/building-foundations.json', 'before': f_before_sha, 'sha256': None, 'bytes': 0},
        ],
        counts={'replaced': 0, 'added': 0, 'removed': 2, 'totalFiles': 2, 'totalBytes': 0},
    )
    refused('afterManifest still declares buildings', patch.validate_receipt, drop_b_receipt)
    drop_b_unowned = dict(
        drop_b_receipt,
        manifestKeys=['height'],
        beforeManifest={'height': mesh_only_report['beforeManifest']['height']},
        afterManifest={'height': mesh_only_report['afterManifest']['height']},
    )
    drop_b_delta = work / 'delta-drop-b-manual'
    (drop_b_delta / 'terrain').mkdir(parents=True)
    (drop_b_delta / 'terrain/manifest-patch.json').write_text(json.dumps(drop_b_unowned['afterManifest']))
    (drop_b_delta / 'hashes.json').write_text(json.dumps(drop_b_unowned))
    refused('buildings.json is missing', patch.verify_after_foundations, before, drop_b_delta, drop_b_unowned)

    # Manifest-only delta declaring buildings on a pack without buildings.json is refused by make, overlay audit, and install.
    no_b_before = work / 'no-b-before'
    no_b_after = work / 'no-b-after'
    for pack, with_b in ((no_b_before, False), (no_b_after, True)):
        t = pack / 'terrain'
        t.mkdir(parents=True)
        m = {k: v for k, v in base_manifest.items() if k != 'buildings'}
        if with_b:
            m['buildings'] = {'file': 'buildings.json', 'count': 1}
        (t / 'manifest.json').write_text(json.dumps(m))
        write_height_tile(t / '7/0_0.png', 10.0)
    refused('buildings.json is missing', patch.make, no_b_before, no_b_after, work / 'delta-no-b', verify=False)
    manifest_only_rec = {
        'version': 1,
        'area': 'mabou',
        'pack': 'terrain',
        'beforeMid': receipt['beforeMid'],
        'afterMid': receipt['beforeMid'],
        'manifestKeys': ['buildings'],
        'beforeManifest': {},
        'afterManifest': {'buildings': {'file': 'buildings.json', 'count': 1}},
        'counts': {'replaced': 0, 'added': 0, 'removed': 0, 'totalFiles': 0, 'totalBytes': 0},
        'files': [],
    }
    manifest_only_delta = work / 'delta-manifest-only-b'
    (manifest_only_delta / 'terrain').mkdir(parents=True)
    (manifest_only_delta / 'terrain/manifest-patch.json').write_text(json.dumps(manifest_only_rec['afterManifest']))
    (manifest_only_delta / 'hashes.json').write_text(json.dumps(manifest_only_rec))
    manifest_only_rec_file = work / 'manifest-only-b.json'
    manifest_only_rec_file.write_text(json.dumps(manifest_only_rec))
    refused('buildings.json is missing', patch.verify_after_foundations, no_b_before, manifest_only_delta, manifest_only_rec)
    refused('buildings.json is missing', patch.install, manifest_only_delta, no_b_before, receipt_path=manifest_only_rec_file)

    # Manifest-only delta pointing manifest.buildings.file to another file while buildings.json stays on disk is refused.
    alt_b_after = work / 'alt-b-after'
    shutil.copytree(before, alt_b_after)
    alt_m = json.loads((alt_b_after / 'terrain/manifest.json').read_text())
    alt_m['buildings'] = {'file': 'other-buildings.json', 'count': 1}
    (alt_b_after / 'terrain/manifest.json').write_text(json.dumps(alt_m))
    refused('manifest.buildings.file must be buildings.json', patch.make, before, alt_b_after, work / 'delta-alt-b', verify=False)
    alt_b_rec = {
        'version': 1,
        'area': 'mabou',
        'pack': 'terrain',
        'beforeMid': receipt['beforeMid'],
        'afterMid': receipt['beforeMid'],
        'manifestKeys': ['buildings'],
        'beforeManifest': {'buildings': {'file': 'buildings.json', 'count': 1}},
        'afterManifest': {'buildings': {'file': 'other-buildings.json', 'count': 1}},
        'counts': {'replaced': 0, 'added': 0, 'removed': 0, 'totalFiles': 0, 'totalBytes': 0},
        'files': [],
    }
    refused('buildings.file must be buildings.json', patch.validate_receipt, alt_b_rec)
    alt_b_delta = work / 'delta-alt-b-manual'
    (alt_b_delta / 'terrain').mkdir(parents=True)
    (alt_b_delta / 'terrain/manifest-patch.json').write_text(json.dumps(alt_b_rec['afterManifest']))
    (alt_b_delta / 'hashes.json').write_text(json.dumps(alt_b_rec))
    alt_b_rec_file = work / 'alt-b.json'
    alt_b_rec_file.write_text(json.dumps(alt_b_rec))
    refused('buildings.file must be buildings.json', patch.verify_after_foundations, before, alt_b_delta, alt_b_rec)
    refused('buildings.file must be buildings.json', patch.install, alt_b_delta, before, receipt_path=alt_b_rec_file)

    # Non-canonical case for terrain tiles or building files (e.g. .PNG on case-insensitive APFS) is refused.
    upper_after = work / 'after-upper-png'
    shutil.copytree(before, upper_after)
    (upper_after / 'terrain/7/0_0.png').unlink()
    write_height_tile(upper_after / 'terrain/7/0_0.PNG', 12.0)
    refused('Non-canonical case', patch.make, before, upper_after, work / 'delta-upper-png', verify=False)
    upper_receipt = json.loads(json.dumps(mesh_only_report))
    for entry in upper_receipt['files']:
        if entry['file'] == 'terrain/7/0_0.png':
            entry['file'] = 'terrain/7/0_0.PNG'
    refused('Non-canonical case', patch.validate_receipt, upper_receipt)
    upper_b_receipt = json.loads(json.dumps(report))
    for entry in upper_b_receipt['files']:
        if entry['file'] == 'terrain/buildings.json':
            entry['file'] = 'terrain/BUILDINGS.JSON'
    refused('Non-canonical case', patch.validate_receipt, upper_b_receipt)

    # CLI `verify <delta>` without a baked root explicitly states hashes were verified only.
    old_receipt, old_argv = patch.RECEIPT, sys.argv
    buf = io.StringIO()
    try:
        patch.RECEIPT = recorded
        sys.argv = ['patch.py', 'verify', str(delta)]
        with contextlib.redirect_stdout(buf):
            patch.main()
    finally:
        patch.RECEIPT, sys.argv = old_receipt, old_argv
    assert 'hashes verified only' in buf.getvalue(), buf.getvalue()

    # Overlay audit refuses symlinked unchanged files inside the pack.
    sym_before = work / 'before-symlink'
    shutil.copytree(before, sym_before)
    outside_tile = work / 'outside.png'
    shutil.copyfile(sym_before / 'terrain/7/0_0.png', outside_tile)
    (sym_before / 'terrain/7/0_0.png').unlink()
    (sym_before / 'terrain/7/0_0.png').symlink_to(outside_tile)
    sym_after = work / 'after-for-sym'
    shutil.copytree(before, sym_after)
    (sym_after / 'terrain/buildings.json').write_text(json.dumps({'buildings': [b1, b2]}))
    write_valid_foundations(sym_after / 'terrain', work)
    sym_delta = work / 'delta-for-sym'
    sym_report = patch.make(before, sym_after, sym_delta, verify=False)
    refused('Refusing symlink in pack', patch.verify_after_foundations, sym_before, sym_delta, sym_report)

    # audit_pack refuses malformed JSON array companions and does not follow .tmp or target symlinks.
    bad_json_pack = work / 'bad-json-pack/terrain'
    shutil.copytree(before / 'terrain', bad_json_pack)
    (bad_json_pack / 'building-foundations.json').write_text('[]\n')
    refused('JSON object', audit_mod.audit_pack, bad_json_pack, area='mabou', verify=False)
    refused('JSON object', audit_mod.audit_pack, bad_json_pack, area='mabou', verify=True)

    sentinel = work / 'sentinel.txt'
    sentinel.write_text('keep')
    out_target = work / 'safe-out/building-foundations.json'
    out_target.parent.mkdir(parents=True)
    out_target.with_suffix('.tmp').symlink_to(sentinel)
    audit_mod.audit_pack(before / 'terrain', area='mabou', output_dest=out_target)
    assert sentinel.read_text() == 'keep'
    assert out_target.is_file()
    sym_out = work / 'safe-out/sym-foundations.json'
    sym_out.symlink_to(sentinel)
    refused('symlink', audit_mod.audit_pack, before / 'terrain', area='mabou', output_dest=sym_out)

    # verify_after_foundations() and install() refuse a delta whose foundations disagree with the after mesh,
    # even when the receipt hashes match the stale foundations file.
    bad_delta = work / 'bad-delta'
    shutil.copytree(delta, bad_delta)
    shutil.rmtree(bad_delta / 'before')
    bad_bf_bytes = (json.dumps({'source': hashlib.sha256((after / 'terrain/buildings.json').read_bytes()).hexdigest(), 'rows': ''}) + '\n').encode('utf-8')
    (bad_delta / 'terrain/building-foundations.json').write_bytes(bad_bf_bytes)
    bad_report = json.loads(json.dumps(report))
    old_bytes = 0
    for entry in bad_report['files']:
        if entry['file'] == 'terrain/building-foundations.json':
            old_bytes = entry['bytes']
            entry['sha256'] = hashlib.sha256(bad_bf_bytes).hexdigest()
            entry['bytes'] = len(bad_bf_bytes)
    bad_report['counts']['totalBytes'] += len(bad_bf_bytes) - old_bytes
    (bad_delta / 'hashes.json').write_text(json.dumps(bad_report, indent=2) + '\n')
    bad_recorded = work / 'bad-hashes.json'
    bad_recorded.write_text(json.dumps(bad_report, indent=2) + '\n')
    patch.verify_delta(bad_delta, bad_report)
    refused('foundation data is missing or differs', patch.verify_after_foundations, before, bad_delta, bad_report)
    refused('foundation data is missing or differs', patch.install, bad_delta, before, receipt_path=bad_recorded)
    assert patch.land_state(before, report)[0] == 'before'
    assert not (bad_delta / 'before').exists()

    (delta / 'terrain/roads.json').write_text('{"roads":[{"id":2}]}')
    refused('Tampered delta file', patch.verify_delta, delta, report)

    # Top-level best-everywhere transaction marker must block Blackstone install/rollback even when later=[] is passed.
    marker_baked = work / 'marker-baked'
    (marker_baked / 'terrain').mkdir(parents=True)
    (marker_baked / '.best-everywhere-delta-in-progress.json').write_text('{"op":"install"}\n')
    refused('best-everywhere-delta is partial or in progress', patch.install, delta, marker_baked, receipt_path=patch.RECEIPT, later=[])
    refused('best-everywhere-delta is partial or in progress', patch.rollback, delta, marker_baked, receipt_path=patch.RECEIPT, later=[])

    # Clean Blackstone-before land (Mabou at Blackstone's before hash while the 5 other areas are at best-everywhere's before)
    # must classify as 'before' (allowing a clean Blackstone install or repeated rollback), whereas a partial 6-area state must fail.
    be_spec = importlib.util.spec_from_file_location('be_patch_for_bs', ROOT / 'tools/best-everywhere-delta/patch.py')
    be_mod = importlib.util.module_from_spec(be_spec)
    be_spec.loader.exec_module(be_mod)
    bs_pre_baked = work / 'bs-pre-baked'
    be_synth = {'version': 1, 'issue': 1634, 'packs': {}}
    for idx, (aid, pack, keys) in enumerate(be_mod.PACKS):
        d = bs_pre_baked / pack
        d.mkdir(parents=True, exist_ok=True)
        man = {'mid': [0, 0, 1, 1], 'props': {'file': 'props.json', 'mailboxes': 1}}
        (d / 'manifest.json').write_bytes(be_mod.compact_json(man))
        b_bytes = b'before-' + aid.encode()
        a_bytes = b'after-' + aid.encode()
        # Simulate Mabou still at Blackstone's pre-install foundation bytes (neither BE before nor BE after).
        (d / 'building-foundations.json').write_bytes(b'blackstone-pre' if aid == 'mabou' else b_bytes)
        be_synth['packs'][aid] = {
            'version': 1, 'area': aid, 'pack': pack, 'beforeMid': [0, 0, 1, 1], 'afterMid': [0, 0, 1, 1],
            'manifestKeys': list(keys), 'beforeManifest': {'props': man['props']}, 'afterManifest': {'props': man['props']},
            'counts': {'replaced': 1, 'added': 0, 'removed': 0, 'totalFiles': 1, 'totalBytes': len(a_bytes)},
            'files': [{'file': f'{pack}/building-foundations.json', 'before': be_mod.sha(b_bytes), 'sha256': be_mod.sha(a_bytes), 'bytes': len(a_bytes)}],
        }
    be_synth_path = work / 'be-synth.json'
    be_synth_path.write_bytes(be_mod.pretty_json(be_synth))
    assert patch._check_best_everywhere_state(bs_pre_baked, be_synth_path) == 'before'
    # Moving one sibling pack to best-everywhere 'after' while Mabou is pre-Blackstone must raise AssertionError.
    (bs_pre_baked / 'areas/porthood/building-foundations.json').write_bytes(b'after-porthood')
    refused('Mixed or partial', patch._check_best_everywhere_state, bs_pre_baked, be_synth_path)

if (ROOT / 'data/baked/terrain/manifest.json').is_file():
    state, details = patch.land_state(ROOT / 'data/baked', receipt, later=patch.load_later_receipts(ROOT / 'data/baked'))
    assert state in ('before', 'after'), details
    patch.verify_pack_foundations(ROOT / 'data/baked/terrain', area='mabou')
    data_root = (ROOT / 'data').resolve() if (ROOT / 'data').is_symlink() else (ROOT / 'data')
    staged = data_root / 'work/bakes/blackstone-junction-1453/delta'
    if state == 'before' and (staged / 'hashes.json').is_file():
        patch.verify_after_foundations(ROOT / 'data/baked', staged, receipt)
    print(f'PASS Blackstone junction receipt, foundations, and land state {state}')
else:
    print('PASS Blackstone junction receipt, foundations guards, and synthetic install/rollback')
