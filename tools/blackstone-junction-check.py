#!/usr/bin/env python3
"""Check the Blackstone junction receipt, foundation guards, and active land state."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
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

if (ROOT / 'data/baked/terrain/manifest.json').is_file():
    state, details = patch.land_state(ROOT / 'data/baked', receipt)
    assert state in ('before', 'after'), details
    patch.verify_pack_foundations(ROOT / 'data/baked/terrain', area='mabou')
    print(f'PASS Blackstone junction receipt, foundations, and land state {state}')
else:
    print('PASS Blackstone junction receipt, foundations guards, and synthetic install/rollback')
