#!/usr/bin/env python3
"""Verify the Shore Road area land delta (#1669): pipeline config, synthetic
make/verify/install/rollback lifecycle, refusal checks, committed receipt schema,
and (with --land) baked land state (clean before or clean after) plus Shore Road
drivability and overlap parity invariants.

Never writes into data/baked. Runs in clean CI without data/.
"""
import argparse
import base64
import collections
import importlib.util
import json
import math
from pathlib import Path
import shutil
import struct
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
PATCH_PATH = ROOT / 'tools/shore-road-delta/patch.py'
RECEIPT_PATH = ROOT / 'tools/shore-road-delta/hashes.json'
# Flipped to 'after' by the main thread once the staged delta is installed into live data/baked.
EXPECT: str | None = None

_spec = importlib.util.spec_from_file_location('shore_road_patch', PATCH_PATH)
patch = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(patch)


def refused(words: str, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except Exception as exc:
        if words.lower() not in str(exc).lower():
            raise AssertionError(f'Expected error containing {words!r}, got: {exc}') from exc
        return
    raise AssertionError(f'Expected refusal containing {words!r}, but call succeeded')


def check_pipeline_config():
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    ph = areas.AREAS['porthood']
    assert ph.mid_tiles == (8, 16, 14, 26), f'unexpected PORTHOOD mid_tiles: {ph.mid_tiles}'
    assert ph.mid == (607884.0, 5082852.0, 620172.0, 5103332.0), f'unexpected PORTHOOD mid: {ph.mid}'
    assert set(ph.placeholder_roads) == {1481556, 1483662}, f'unexpected placeholder_roads: {ph.placeholder_roads}'
    for name in ('Big Rory Road', 'Forge Drive', 'Blue Goose Drive', 'Livingstone Road', 'Hideaway Drive', 'Stoney Brook Road'):
        assert name in ph.extra_corridor, f'missing {name} in PORTHOOD.extra_corridor'
    assert 'judique' in ph.extra_stream_vectors, 'PORTHOOD must read judique stream vectors'
    print('PASS shore-road pipeline config (PORTHOOD mid_tiles, placeholder_roads, side-road corridors)')


def check_synthetic_lifecycle():
    with tempfile.TemporaryDirectory(prefix='mmm-shore-check-') as tmp_s:
        tmp = Path(tmp_s)
        baked = tmp / 'baked'
        after = tmp / 'after'
        delta = tmp / 'delta'

        for root, is_after in ((baked, False), (after, True)):
            ph = root / 'areas/porthood'
            jq = root / 'areas/judique'
            (ph / 'paved').mkdir(parents=True, exist_ok=True)
            jq.mkdir(parents=True, exist_ok=True)

            ph_manifest = {
                'origin': [591500, 5136100],
                'size': 65536,
                'tile': 128,
                'village': [613690, 5096270],
                'mid': [607884, 5082852, 620172, 5103332] if is_after else [607884, 5086948, 620172, 5103332],
                'levels': {'5': ['8_16', '11_24'] if is_after else ['8_16']},
                'roads': {'file': 'roads.json', 'count': 832 if is_after else 712},
                'buildings': {'file': 'buildings.json', 'count': 1299 if is_after else 1173},
                'buildingStyles': {'file': 'building-styles.json', 'count': 1271 if is_after else 1145},
                'cover': {'file': 'cover.png', 'xmin': 607884, 'ymin': 5082852 if is_after else 5086948, 'xmax': 620172, 'ymax': 5103332, 'res': 5},
                'props': {'file': 'props.json', 'mailboxes': 607 if is_after else 526, 'poles': 2223 if is_after else 1904},
                'streams': {'file': 'streams.json', 'count': 339 if is_after else 258},
                'trees': {'level': 8, 'record': 8, 'tiles': ['100_190'] if is_after else [], 'count': 10 if is_after else 0},
                'paved': {'file': 'paved/index.json', 'tiles': 2 if is_after else 1, 'source': 'nstdb-designated-open-v1'},
                'keepKey': {'v': 42},
            }
            (ph / 'manifest.json').write_bytes(patch.compact_json(ph_manifest))
            (ph / 'roads.json').write_bytes(patch.compact_json({'roads': [1, 2] if is_after else [1]}))
            (ph / 'buildings.json').write_bytes(patch.compact_json({'buildings': [1, 2] if is_after else [1]}))
            (ph / 'props.json').write_bytes(patch.compact_json({'mailboxes': [1, 2] if is_after else [1]}))
            (ph / 'building-foundations.json').write_bytes(patch.compact_json({'source': 'a' * 64, 'rows': 'AQ==' if is_after else 'AA=='}))
            (ph / 'paved/1_1.r8').write_bytes(b'\x00' * 16)
            if is_after:
                (ph / 'paved/2_2.r8').write_bytes(b'\x01' * 16)
                (ph / 'paved/index.json').write_bytes(patch.compact_json({'area': 'porthood', 'tiles': ['1_1.r8', '2_2.r8']}))
            else:
                (ph / 'paved/index.json').write_bytes(patch.compact_json({'area': 'porthood', 'tiles': ['1_1.r8']}))

            jq_manifest = {
                'mid': [614028, 5070564, 632460, 5086948],
                'props': {'file': 'props.json', 'mailboxes': 498},
                'keepJq': {'v': 99},
            }
            (jq / 'manifest.json').write_bytes(patch.compact_json(jq_manifest))
            (jq / 'building-foundations.json').write_bytes(patch.compact_json({'source': 'b' * 64, 'rows': 'Ag==' if is_after else 'AA=='}))

        receipt = patch.make(baked, after, delta, verify=False)
        patch.validate_receipt(receipt)
        rec_file = tmp / 'committed.json'
        rec_file.write_bytes(patch.pretty_json(receipt))

        assert patch.land_state(baked, receipt, later_by_area={'porthood': [], 'judique': []}) == ('before', [])
        patch.verify_delta(delta, receipt)

        # Tampered staged file must be refused.
        tampered = tmp / 'tampered'
        shutil.copytree(delta, tampered)
        (tampered / 'porthood/areas/porthood/roads.json').write_text('{"tampered":true}\n')
        refused('tampered', patch.verify_delta, tampered, receipt)

        # Install, verify idempotency and unrelated manifest key preservation.
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.land_state(baked, receipt, later_by_area={'porthood': [], 'judique': []}) == ('after', [])
        assert patch.install(delta, baked, receipt_path=rec_file) == 'already installed'
        pm = json.loads((baked / 'areas/porthood/manifest.json').read_text())
        jm = json.loads((baked / 'areas/judique/manifest.json').read_text())
        assert pm['keepKey'] == {'v': 42} and jm['keepJq'] == {'v': 99}

        # Add a later unrelated key and verify rollback preserves it and removes added files.
        pm['laterKey'] = 'keep-me'
        (baked / 'areas/porthood/manifest.json').write_bytes(patch.compact_json(pm))
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled back'
        assert patch.land_state(baked, receipt, later_by_area={'porthood': [], 'judique': []}) == ('before', [])
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'already rolled back'
        assert not (baked / 'areas/porthood/paved/2_2.r8').exists()
        pm2 = json.loads((baked / 'areas/porthood/manifest.json').read_text())
        assert pm2['laterKey'] == 'keep-me' and pm2['keepKey'] == {'v': 42}

        # Mixed pack state (judique after, porthood before) without marker must be refused.
        shutil.copyfile(after / 'areas/judique/building-foundations.json', baked / 'areas/judique/building-foundations.json')
        st, _ = patch.land_state(baked, receipt, later_by_area={'porthood': [], 'judique': []})
        assert st == 'partial'
        refused('partial', patch.install, delta, baked, receipt_path=rec_file)
        refused('partial', patch.rollback, delta, baked, receipt_path=rec_file)
        refused('invalid state', patch.installed_receipt, baked, rec_file)
        shutil.copyfile(delta / 'judique/before/areas/judique/building-foundations.json', baked / 'areas/judique/building-foundations.json')
        assert patch.land_state(baked, receipt, later_by_area={'porthood': [], 'judique': []}) == ('before', [])

        # Foreign marker must be refused.
        marker = baked / patch.MARKER_NAME
        marker.write_bytes(patch.compact_json({'op': 'install', 'receiptSha256': '0' * 64}))
        refused('foreign or incompatible', patch.install, delta, baked, receipt_path=rec_file)
        marker.unlink()

        # Symlink target must be refused.
        sym_baked = tmp / 'sym-baked'
        sym_baked.symlink_to(baked)
        refused('symlink', patch.install, delta, sym_baked, receipt_path=rec_file)
        refused('symlink', patch.rollback, delta, sym_baked, receipt_path=rec_file)

    print('PASS shore-road synthetic lifecycle and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT_PATH.is_file(), f'Missing committed receipt: {RECEIPT_PATH}'
    receipt = patch.load_receipt(RECEIPT_PATH)
    patch.validate_receipt(receipt)
    assert receipt.get('issue') == 1669
    ph = receipt['packs']['porthood']
    jq = receipt['packs']['judique']
    assert ph['beforeManifest']['mid'] == [607884, 5086948, 620172, 5103332]
    assert ph['afterManifest']['mid'] == [607884.0, 5082852.0, 620172.0, 5103332.0]
    assert ph['counts']['removed'] == 0
    ph_files = {e['file'] for e in ph['files']}
    for req in (
        'areas/porthood/roads.json',
        'areas/porthood/buildings.json',
        'areas/porthood/building-styles.json',
        'areas/porthood/building-foundations.json',
        'areas/porthood/props.json',
        'areas/porthood/streams.json',
        'areas/porthood/tall.json',
        'areas/porthood/bridge-decks.bin',
        'areas/porthood/paved/index.json',
    ):
        assert req in ph_files, f'missing expected file in porthood receipt: {req}'
    assert [e['file'] for e in jq['files']] == ['areas/judique/building-foundations.json']
    assert jq['beforeManifest'] == jq['afterManifest']
    assert receipt.get('pavedArea', {}).get('area') == 'porthood'
    assert receipt['pavedArea']['manifestKey'] == ph['afterManifest']['paved']
    print(f'PASS shore-road committed receipt schema (porthood: {ph["counts"]["totalFiles"]} files, judique: 1 file)')
    return receipt


def check_after_invariants(baked: Path):
    ph_dir = baked / 'areas/porthood'
    jq_dir = baked / 'areas/judique'
    ph_man = json.loads((ph_dir / 'manifest.json').read_text())
    jq_man = json.loads((jq_dir / 'manifest.json').read_text())
    assert ph_man['mid'] == [607884.0, 5082852.0, 620172.0, 5103332.0]

    ph_roads = json.loads((ph_dir / 'roads.json').read_text())['roads']
    by_name = collections.defaultdict(list)
    for r in ph_roads:
        if r.get('name'):
            by_name[r['name']].append(r)

    required_roads = (
        'Shore Road',
        'Lower Shore Road',
        'Maryville Station Road',
        'Joe Effie Road',
        'Blue Goose Drive',
        'Forge Drive',
        'Big Rory Road',
        'Livingstone Road',
        'Hideaway Drive',
        'Stoney Brook Road',
    )
    for name in required_roads:
        assert name in by_name, f'missing required road {name!r} in porthood/roads.json'

    # Shore Road spans continuously across the old seam (N=5086828..5087068) inside porthood playable bounds.
    shore_ns = [p[1] for r in by_name['Shore Road'] for p in r['pts']]
    assert min(shore_ns) < 5084600 and max(shore_ns) > 5093500, f'unexpected Shore Road N range: {min(shore_ns)}..{max(shore_ns)}'
    assert any(5086850 <= p[1] <= 5087050 for r in by_name['Shore Road'] for p in r['pts']), 'Shore Road must cross the old dead-zone band'

    # Blue Goose Drive (>= 400 m) and outer Forge Drive (>= 700 m total).
    def road_len(recs):
        return sum(
            math.hypot(b[0] - a[0], b[1] - a[1])
            for r in recs for a, b in zip(r['pts'], r['pts'][1:])
        )
    assert road_len(by_name['Blue Goose Drive']) >= 400.0, 'Blue Goose Drive too short'
    assert road_len(by_name['Forge Drive']) >= 700.0, 'Forge Drive missing outer RDTMP extension'

    # Cross-area overlap parity between porthood and judique (N 5082852..5086948): mailboxes and foundations.
    ma, mb = ph_man['mid'], jq_man['mid']
    ox0, oy0, ox1, oy1 = max(ma[0], mb[0]), max(ma[1], mb[1]), min(ma[2], mb[2]), min(ma[3], mb[3])
    assert ox0 < ox1 and oy0 < oy1, 'porthood and judique must overlap'

    ph_props = json.loads((ph_dir / 'props.json').read_text())
    jq_props = json.loads((jq_dir / 'props.json').read_text())
    mbs_ph = [m for m in ph_props['mailboxes'] if ox0 <= m['x'] <= ox1 and oy0 <= m['y'] <= oy1]
    mbs_jq = [m for m in jq_props['mailboxes'] if ox0 <= m['x'] <= ox1 and oy0 <= m['y'] <= oy1]
    assert len(mbs_ph) == len(mbs_jq) and len(mbs_ph) >= 80, f'porthood<->judique mailbox overlap mismatch: {len(mbs_ph)} vs {len(mbs_jq)}'
    cnt_ph = collections.Counter(m['group'] for m in ph_props['mailboxes'] if m['group'] is not None)
    cnt_jq = collections.Counter(m['group'] for m in jq_props['mailboxes'] if m['group'] is not None)
    key_ph = sorted((m['x'], m['y'], m['heading'], m['style'], m['tilt'], m['parcelBox'], cnt_ph[m['group']] if m['group'] is not None else 0) for m in mbs_ph)
    key_jq = sorted((m['x'], m['y'], m['heading'], m['style'], m['tilt'], m['parcelBox'], cnt_jq[m['group']] if m['group'] is not None else 0) for m in mbs_jq)
    assert key_ph == key_jq, 'porthood<->judique overlap mailboxes differ'

    # Unified building foundations verification across all six areas.
    spec = importlib.util.spec_from_file_location('bta_shore', ROOT / 'tools/building-terrain-audit.py')
    bta = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(bta)
    failures = bta.audit(baked, verify=True, unify=True)
    assert not failures, f'building-terrain-audit failures: {failures[:5]}'

    print(f'PASS shore-road AFTER invariants: all {len(required_roads)} roads present, {len(mbs_ph)} overlap mailboxes exact match, 0 foundation audit failures')


def check_real_land(baked: Path, receipt: dict):
    if not (baked / 'areas/porthood/manifest.json').is_file():
        print('NO LAND: no baked land on this host; land state check skipped')
        return
    state, details = patch.land_state(baked, receipt)
    assert state in ('before', 'after'), f'Shore Road land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS shore-road land state: {state} (EXPECT={EXPECT!r})')
    if state == 'after':
        check_after_invariants(baked)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state and invariants')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_pipeline_config()
    check_synthetic_lifecycle()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS shore-road-delta')


if __name__ == '__main__':
    main()
