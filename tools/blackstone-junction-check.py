#!/usr/bin/env python3
"""Check the Blackstone junction receipt and rehearse a small delta."""
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('junction_patch', ROOT / 'tools/blackstone-junction/patch.py')
patch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(patch)
receipt = json.loads(patch.RECEIPT.read_text())
patch.validate_receipt(receipt)
assert receipt['beforeMid'] == receipt['afterMid']
assert set(receipt['afterManifest']['levels']['5']) - set(receipt['beforeManifest']['levels']['5']) == {'19_11', '20_11'}

with TemporaryDirectory(prefix='blackstone-junction-check-') as tmp:
    work = Path(tmp)
    before, after = work / 'before', work / 'after'
    for pack in (before, after):
        terrain = pack / 'terrain'
        terrain.mkdir(parents=True)
        (terrain / 'manifest.json').write_text(json.dumps({'mid': receipt['beforeMid'], 'height': {'max': 100 if pack == before else 101}}))
        (terrain / 'roads.json').write_text('{"roads":[]}')
    (after / 'terrain/roads.json').write_text('{"roads":[{"id":1}]}')
    recorded = work / 'hashes.json'
    delta = work / 'delta'
    report = patch.make(before, after, delta, verify=False)
    recorded.write_text(json.dumps(report))
    patch.verify_delta(delta, report)
    patch.install(delta, before, receipt_path=recorded)
    assert patch.land_state(before, report)[0] == 'after'
    patch.rollback(delta, before, receipt_path=recorded)
    assert patch.land_state(before, report)[0] == 'before'
    (delta / 'terrain/roads.json').write_text('{"roads":[{"id":2}]}')
    try:
        patch.verify_delta(delta, report)
    except ValueError:
        pass
    else:
        raise AssertionError('modified staged file was accepted')

if (ROOT / 'data/baked/terrain/manifest.json').is_file():
    state, details = patch.land_state(ROOT / 'data/baked', receipt)
    assert state in ('before', 'after'), details
    print(f'PASS Blackstone junction receipt and land state {state}')
else:
    print('PASS Blackstone junction receipt and synthetic install/rollback')
