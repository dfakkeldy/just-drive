#!/usr/bin/env python3
"""Verify the cross-area best-everywhere land delta (#1634): synthetic make/verify/install/rollback
lifecycle, refusal checks, committed receipt schema, and real baked land state (all-before or all-after).

No land writes into data/baked. Runs in clean CI without data/, and verifies full cross-area mailbox
and building-foundation parity when data/baked is in the installed ('after') state.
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
PATCH_PATH = ROOT / 'tools/best-everywhere-delta/patch.py'
RECEIPT_PATH = ROOT / 'tools/best-everywhere-delta/hashes.json'
# Flipped to 'after' by the main thread once the staged delta is installed into live data/baked.
EXPECT: str | None = None

_spec = importlib.util.spec_from_file_location('best_everywhere_patch', PATCH_PATH)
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


def check_synthetic_lifecycle():
    with tempfile.TemporaryDirectory(prefix='mmm-be-check-') as tmp_s:
        tmp = Path(tmp_s)
        baked = tmp / 'baked'
        after = tmp / 'after'
        delta = tmp / 'delta'

        for idx, (area_id, pack, _) in enumerate(patch.PACKS):
            for root, is_after in ((baked, False), (after, True)):
                d = root / pack
                d.mkdir(parents=True, exist_ok=True)
                mb_count = 10 + idx + (1 if (is_after and area_id != 'mabou') else 0)
                manifest = {
                    'mid': [600000 + idx * 1000, 5050000, 610000 + idx * 1000, 5060000],
                    'props': {'file': 'props.json', 'mailboxes': mb_count, 'poles': 5, 'serviceDrops': 2},
                    'keepKey': {'v': idx + 7},
                }
                (d / 'manifest.json').write_bytes(patch.compact_json(manifest))
                bf_rows = 'AQ==' if is_after else 'AA=='
                (d / 'building-foundations.json').write_bytes(
                    patch.compact_json({'source': 'a' * 64, 'rows': bf_rows})
                )
                props_val = {'crs': 'EPSG:2961', 'mailboxes': [mb_count], 'communityBoxes': [], 'poles': [], 'serviceDrops': []}
                if area_id == 'mabou':
                    props_val = {'crs': 'EPSG:2961', 'mailboxes': [10], 'communityBoxes': [], 'poles': [], 'serviceDrops': []}
                (d / 'props.json').write_bytes(patch.compact_json(props_val))

        receipt = patch.make(baked, delta, after_baked=after, verify=False)
        patch.validate_receipt(receipt)
        rec_file = tmp / 'committed.json'
        rec_file.write_bytes(patch.pretty_json(receipt))

        assert patch.land_state(baked, receipt) == ('before', [])
        patch.verify_delta(delta, receipt)

        # Tampered staged file must be refused.
        tampered = tmp / 'tampered'
        shutil.copytree(delta, tampered)
        (tampered / 'mabou/terrain/building-foundations.json').write_text('{"tampered":true}\n')
        refused('tampered', patch.verify_delta, tampered, receipt)

        # Install, verify idempotency, verify unrelated manifest key survives, verify mixed-state refusal.
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert patch.install(delta, baked, receipt_path=rec_file) == 'already-installed'
        for idx, (area_id, pack, _) in enumerate(patch.PACKS):
            m = json.loads((baked / pack / 'manifest.json').read_text())
            assert m['keepKey'] == {'v': idx + 7}

        # Add a later unrelated key and verify rollback preserves it.
        pm = json.loads((baked / 'areas/porthood/manifest.json').read_text())
        pm['laterKey'] = 'keep-me'
        (baked / 'areas/porthood/manifest.json').write_bytes(patch.compact_json(pm))

        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'already-before'
        pm2 = json.loads((baked / 'areas/porthood/manifest.json').read_text())
        assert pm2['laterKey'] == 'keep-me' and pm2['keepKey'] == {'v': 8}

        # Partial state across areas WITHOUT marker must report mixed and refuse install, rollback, and installed_pack_receipt.
        shutil.copyfile(after / 'terrain/building-foundations.json', baked / 'terrain/building-foundations.json')
        st, _ = patch.land_state(baked, receipt)
        assert st == 'mixed'
        refused('mixed', patch.install, delta, baked, receipt_path=rec_file)
        refused('mixed', patch.rollback, delta, baked, receipt_path=rec_file)
        refused('mixed', patch.installed_pack_receipt, baked, 'porthood', rec_file)
        # Restore mabou to clean before.
        shutil.copyfile(delta / 'mabou/before/terrain/building-foundations.json', baked / 'terrain/building-foundations.json')
        assert patch.land_state(baked, receipt) == ('before', [])
        assert patch.installed_pack_receipt(baked, 'porthood', rec_file) is None

        # Preflight must refuse a bad backup in a later pack BEFORE touching earlier packs (install & rollback).
        bad_bak_delta = tmp / 'bad-bak-delta'
        shutil.copytree(delta, bad_bak_delta)
        shutil.rmtree(bad_bak_delta / 'mabou/before', ignore_errors=True)
        (bad_bak_delta / 'judique/before/areas/judique').mkdir(parents=True, exist_ok=True)
        (bad_bak_delta / 'judique/before/areas/judique/props.json').write_text('{"corrupt":true}\n')
        mabou_before_bytes = (baked / 'terrain/building-foundations.json').read_bytes()
        refused('wrong hash', patch.install, bad_bak_delta, baked, receipt_path=rec_file)
        assert (baked / 'terrain/building-foundations.json').read_bytes() == mabou_before_bytes
        assert not (baked / patch.MARKER_NAME).exists()

        # Install cleanly, then corrupt backup of an earlier pack (mabou) and verify rollback refuses BEFORE modifying westbay.
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.installed_pack_receipt(baked, 'porthood', rec_file) == receipt['packs']['porthood']
        bad_rb_delta = tmp / 'bad-rb-delta'
        shutil.copytree(delta, bad_rb_delta)
        (bad_rb_delta / 'mabou/before/terrain/building-foundations.json').write_text('{"corrupt":true}\n')
        westbay_after_bytes = (baked / 'areas/westbay/props.json').read_bytes()
        refused('wrong hash', patch.rollback, bad_rb_delta, baked, receipt_path=rec_file)
        assert (baked / 'areas/westbay/props.json').read_bytes() == westbay_after_bytes
        assert not (baked / patch.MARKER_NAME).exists()

        # Simulated interrupted install (marker present, first two packs at 'after', last four at 'before'):
        # land_state must report 'mixed', and both resume (install) and recovery (rollback) must succeed cleanly.
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
        receipt_sha = patch.sha(patch.pretty_json(receipt))
        def simulate_interrupted():
            shutil.copyfile(after / 'terrain/building-foundations.json', baked / 'terrain/building-foundations.json')
            shutil.copyfile(after / 'areas/porthood/building-foundations.json', baked / 'areas/porthood/building-foundations.json')
            shutil.copyfile(after / 'areas/porthood/props.json', baked / 'areas/porthood/props.json')
            shutil.copyfile(after / 'areas/porthood/manifest.json', baked / 'areas/porthood/manifest.json')
            (baked / patch.MARKER_NAME).write_bytes(patch.compact_json({'op': 'install', 'receiptSha256': receipt_sha}))

        simulate_interrupted()
        assert patch.land_state(baked, receipt)[0] == 'mixed'
        refused('mixed', patch.installed_pack_receipt, baked, 'porthood', rec_file)
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        assert patch.land_state(baked, receipt) == ('after', [])
        assert not (baked / patch.MARKER_NAME).exists()

        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
        simulate_interrupted()
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
        assert patch.land_state(baked, receipt) == ('before', [])
        assert not (baked / patch.MARKER_NAME).exists()

        # Foreign per-pack marker in a later pack must be refused by preflight BEFORE changing earlier packs.
        simulate_interrupted()
        foreign_pack_marker = baked / 'areas/judique' / patch._base.MARKER_NAME
        foreign_pack_marker.write_bytes(patch.compact_json({'op': 'install', 'receiptSha': '0' * 64}))
        judique_before = (baked / 'areas/judique/props.json').read_bytes()
        porthood_after = (baked / 'areas/porthood/props.json').read_bytes()
        refused('foreign or corrupt per-pack marker', patch.install, delta, baked, receipt_path=rec_file)
        refused('foreign or corrupt per-pack marker', patch.rollback, delta, baked, receipt_path=rec_file)
        assert (baked / 'areas/judique/props.json').read_bytes() == judique_before
        assert (baked / 'areas/porthood/props.json').read_bytes() == porthood_after
        foreign_pack_marker.unlink()
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'

        # A regular file blocking a backup directory in a later pack must be refused by preflight BEFORE changing mabou.
        bad_dir_delta = tmp / 'bad-dir-delta'
        shutil.copytree(delta, bad_dir_delta)
        shutil.rmtree(bad_dir_delta / 'judique/before', ignore_errors=True)
        (bad_dir_delta / 'judique/before').write_text('not-a-dir\n')
        mabou_clean = (baked / 'terrain/building-foundations.json').read_bytes()
        refused('not a directory', patch.install, bad_dir_delta, baked, receipt_path=rec_file)
        assert (baked / 'terrain/building-foundations.json').read_bytes() == mabou_clean
        assert not (baked / patch.MARKER_NAME).exists()

        # A missing manifest on otherwise installed land must raise AssertionError in installed_pack_receipt (never return None).
        assert patch.install(delta, baked, receipt_path=rec_file) == 'installed'
        wb_man = baked / 'areas/westbay/manifest.json'
        wb_man_bytes = wb_man.read_bytes()
        wb_man.unlink()
        refused('mixed', patch.installed_pack_receipt, baked, 'porthood', rec_file)
        wb_man.write_bytes(wb_man_bytes)
        assert patch.rollback(delta, baked, receipt_path=rec_file) == 'rolled-back'
    print('PASS best-everywhere synthetic lifecycle and refusals')


def check_receipt_schema() -> dict:
    assert RECEIPT_PATH.is_file(), f'Missing committed receipt: {RECEIPT_PATH}'
    receipt = patch.load_receipt(RECEIPT_PATH)
    patch.validate_receipt(receipt)
    assert len(receipt['packs']['mabou']['files']) == 1, 'mabou must only update building-foundations.json'
    assert receipt['packs']['mabou']['files'][0]['file'] == 'terrain/building-foundations.json'
    assert receipt['packs']['mabou']['beforeManifest'] == receipt['packs']['mabou']['afterManifest']
    for area_id in ('porthood', 'judique', 'cansocauseway', 'pointtupper', 'westbay'):
        files = {e['file'] for e in receipt['packs'][area_id]['files']}
        pack = patch.PACK_MAP[area_id][0]
        assert files == {f'{pack}/props.json', f'{pack}/building-foundations.json'}, (
            f'{area_id}: unexpected receipt files {files}'
        )
    print('PASS best-everywhere committed receipt schema (6 areas, 11 replaced files)')
    return receipt


def check_after_invariants(baked: Path):
    """Verify 100% cross-area mailbox parity, Port Hawkesbury exclusion, and 0.00 m floorGround/foundationGround parity."""
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    p29 = patch._load_pipeline_module('p29_verify', 'pipeline/29_bake_props.py')
    bta = patch._load_pipeline_module('bta_verify', 'tools/building-terrain-audit.py')

    no_box_sites = areas.all_no_box_sites()
    no_box_polys = p29.load_no_box_polygons(areas.all_no_mailbox_polygons())
    villages = areas.all_village_exclusions()

    loaded = {}
    for area_id, pack, _ in patch.PACKS:
        d = baked / pack
        m = json.loads((d / 'manifest.json').read_text())
        bs = json.loads((d / 'buildings.json').read_text())['buildings']
        props = json.loads((d / 'props.json').read_text())
        bf = json.loads((d / 'building-foundations.json').read_text())
        fnds = {}
        bid = 0
        for delta, rcm, dcm in struct.iter_unpack('<IHH', base64.b64decode(bf['rows'], validate=True)):
            bid += delta
            fnds[bid] = (rcm / 100.0, dcm / 100.0)
        # Verify zero mailboxes in Port Hawkesbury or hand-built no-box sites
        inside = p29.boxes_in_sites(props['mailboxes'], no_box_sites if area_id != 'mabou' else areas.AREAS['mabou'].no_box_sites, no_box_polys)
        assert not inside, f'{area_id}: {len(inside)} mailbox(es) inside no-box site or Port Hawkesbury'
        if area_id != 'mabou':
            for mb in props['mailboxes']:
                for v, rad in villages:
                    # Houses >= rad from village can have a driveway/road up to ~60 m closer to village.
                    assert math.hypot(mb['x'] - v[0], mb['y'] - v[1]) >= rad - 80, (
                        f'{area_id}: mailbox ({mb["x"]},{mb["y"]}) deep inside village exclusion {v}'
                    )
        loaded[area_id] = dict(mid=m['mid'], buildings=bs, mailboxes=props['mailboxes'], fnds=fnds)

    # Verify building-terrain-audit passes with 0 failures on all 6 packs.
    failures = bta.audit(baked, verify=True, unify=True)
    assert not failures, f'building-terrain-audit failures: {failures[:5]}'

    # 1. Foundation floorGround & foundationGround parity across all shared buildings.
    area_ids = [a for a, _, _ in patch.PACKS]
    shared_buildings = 0
    for i in range(len(area_ids)):
        for j in range(i + 1, len(area_ids)):
            a, b = area_ids[i], area_ids[j]
            ma, mb = loaded[a]['mid'], loaded[b]['mid']
            ox0, oy0, ox1, oy1 = max(ma[0], mb[0]), max(ma[1], mb[1]), min(ma[2], mb[2]), min(ma[3], mb[3])
            if ox0 >= ox1 or oy0 >= oy1:
                continue
            ba = [x for x in loaded[a]['buildings'] if x.get('buildingId', x['id']) == x['id']]
            bb = [x for x in loaded[b]['buildings'] if x.get('buildingId', x['id']) == x['id']]
            grid = collections.defaultdict(list)
            for x in bb:
                s = x.get('site', x)
                grid[int(s['x'] // 10), int(s['y'] // 10)].append(x)
            for x in ba:
                s = x.get('site', x)
                gx, gy = int(s['x'] // 10), int(s['y'] // 10)
                best, bd = None, 1.0
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        for y in grid.get((gx + dx, gy + dy), ()):
                            if y.get('shape') != x.get('shape'):
                                continue
                            sy = y.get('site', y)
                            d = math.hypot(s['x'] - sy['x'], s['y'] - sy['y'])
                            if d <= bd:
                                bd, best = d, y
                if best is None:
                    continue
                shared_buildings += 1
                ra, da = loaded[a]['fnds'].get(x['id'], (0.0, 0.0))
                rb, db = loaded[b]['fnds'].get(best['id'], (0.0, 0.0))
                fga, fgb = x['ground'] + ra, best['ground'] + rb
                fnda = fga - da if x['id'] in loaded[a]['fnds'] else x['ground']
                fndb = fgb - db if best['id'] in loaded[b]['fnds'] else best['ground']
                assert abs(fga - fgb) <= 1e-6, f'floorGround mismatch {a}:{x["id"]} ({fga}) vs {b}:{best["id"]} ({fgb})'
                assert abs(fnda - fndb) <= 1e-6, f'foundationGround mismatch {a}:{x["id"]} ({fnda}) vs {b}:{best["id"]} ({fndb})'

    # 2. Mailbox parity across all 5 overlapping area pairs.
    # For the 4 southern pairs: exact bit-for-bit (x, y, heading, style, tilt, parcelBox) and group size match.
    # For mabou <-> porthood: exact 1-to-1 match in count, style, tilt, parcelBox, group size (with up to 5m road-bed shoulder projection).
    for a, b, exact_pos in (
        ('mabou', 'porthood', False),
        ('judique', 'cansocauseway', True),
        ('judique', 'westbay', True),
        ('cansocauseway', 'pointtupper', True),
        ('pointtupper', 'westbay', True),
    ):
        ma, mb = loaded[a]['mid'], loaded[b]['mid']
        ox0, oy0, ox1, oy1 = max(ma[0], mb[0]), max(ma[1], mb[1]), min(ma[2], mb[2]), min(ma[3], mb[3])
        mbs_a = [m for m in loaded[a]['mailboxes'] if ox0 <= m['x'] <= ox1 and oy0 <= m['y'] <= oy1]
        mbs_b = [m for m in loaded[b]['mailboxes'] if ox0 <= m['x'] <= ox1 and oy0 <= m['y'] <= oy1]
        assert len(mbs_a) == len(mbs_b), f'{a}<->{b} overlap mailbox count mismatch: {len(mbs_a)} vs {len(mbs_b)}'
        cnt_a = collections.Counter(m['group'] for m in loaded[a]['mailboxes'] if m['group'] is not None)
        cnt_b = collections.Counter(m['group'] for m in loaded[b]['mailboxes'] if m['group'] is not None)
        sig = lambda m, cnt: (m['style'], m['tilt'], m['parcelBox'], cnt[m['group']] if m['group'] is not None else 0)
        if exact_pos:
            key_a = sorted((m['x'], m['y'], m['heading'], *sig(m, cnt_a)) for m in mbs_a)
            key_b = sorted((m['x'], m['y'], m['heading'], *sig(m, cnt_b)) for m in mbs_b)
            assert key_a == key_b, f'{a}<->{b} southern overlap mailbox mismatch'
        else:
            # Match each Mabou box to its Port Hood twin by exact signature within 6 m.
            used = set()
            for m1 in mbs_a:
                s1 = sig(m1, cnt_a)
                best, bd = None, 6.0
                for idx, m2 in enumerate(mbs_b):
                    if idx in used or sig(m2, cnt_b) != s1:
                        continue
                    d = math.hypot(m1['x'] - m2['x'], m1['y'] - m2['y'])
                    if d < bd:
                        bd, best = d, idx
                assert best is not None, f'{a}<->{b}: unmatched Mabou box {m1}'
                used.add(best)
    assert shared_buildings >= 1020, f'Expected >= 1020 shared buildings, got {shared_buildings}'
    print(f'PASS best-everywhere AFTER invariants: {shared_buildings} shared buildings (0 floorGround diffs) and all 5 mailbox overlaps match')


def check_real_land(baked: Path, receipt: dict):
    if not (baked / 'terrain/manifest.json').is_file():
        print('NO LAND: no baked land on this host; land state check skipped')
        return
    later = {aid: patch.load_later_receipts(aid) for aid, _, _ in patch.PACKS}
    state, details = patch.land_state(baked, receipt, later_by_area=later)
    assert state in ('before', 'after'), f'Best-everywhere land state is {state}: {details[:8]}'
    if EXPECT is not None:
        assert state == EXPECT, f'Land state is {state}, expected {EXPECT}'
    print(f'PASS best-everywhere land state: {state} (EXPECT={EXPECT!r})')
    if state == 'after':
        check_after_invariants(baked)


def check_unit_rules():
    """Clean-clone unit tests for UTM-seeded mailboxes, Port Hawkesbury / village / railroad exclusions, and unified foundations."""
    sys.path.insert(0, str(ROOT / 'pipeline'))
    import areas
    p29 = patch._load_pipeline_module('p29_unit', 'pipeline/29_bake_props.py')
    bta = patch._load_pipeline_module('bta_unit', 'tools/building-terrain-audit.py')

    # 1. Port Hawkesbury municipal polygon must be listed on both pointtupper and cansocauseway.
    assert 'web/src/port-hawkesbury-boundary.json' in areas.AREAS['pointtupper'].no_mailbox_polygons
    assert 'web/src/port-hawkesbury-boundary.json' in areas.AREAS['cansocauseway'].no_mailbox_polygons

    # 2. UTM-seeded place_mailboxes produces identical style/tilt/parcelBox regardless of per-area building IDs,
    #    skips Railroad, enforces extra_villages, and drops Port Hawkesbury houses before clustering.
    pub_road = dict(id=1, name='Highway 19', kind=1, halfWidth=3.6, bridge=False, pts=[[625000.0, 5056000.0], [625400.0, 5056000.0]])
    rail_road = dict(id=2, name='Railroad', kind=3, halfWidth=2.6, bridge=False, pts=[[625000.0, 5057000.0], [625400.0, 5057000.0]])
    net = p29.Network([pub_road, rail_road])
    safe = lambda p, bridge=True, on=None: True
    h_a = [dict(id=101, x=625100.2, y=5056020.4, kind='house'), dict(id=102, x=625100.2, y=5057020.4, kind='house')]
    h_b = [dict(id=9999, x=625100.2, y=5056020.4, kind='house'), dict(id=8888, x=625100.2, y=5057020.4, kind='house')]
    far = (500000.0, 5000000.0)
    boxes_a, _ = p29.place_mailboxes(net, net, h_a, [], [], safe, far, 550, utm_seed=True, skip_railroads=True)
    boxes_b, _ = p29.place_mailboxes(net, net, h_b, [], [], safe, far, 550, utm_seed=True, skip_railroads=True)
    assert len(boxes_a) == 1 and boxes_a == boxes_b, f'UTM-seeded boxes must match and skip Railroad: {boxes_a} vs {boxes_b}'

    # Extra village exclusion removes a house inside a neighbour area's village circle.
    boxes_ex, _ = p29.place_mailboxes(net, net, h_a, [], [], safe, far, 550, extra_villages=[((625100.0, 5056000.0), 550)], utm_seed=True, skip_railroads=True)
    assert boxes_ex == [], 'extra_villages must suppress mailboxes inside neighbour village exclusion'

    # No-mailbox polygon pre-filters houses BEFORE clustering so an inside house never pulls an outside neighbour into a frame.
    ph_ring = [(625050.0, 5055900.0), (625200.0, 5055900.0), (625200.0, 5055995.0), (625050.0, 5055995.0)]
    polys = [(625050.0, 5055900.0, 625200.0, 5055995.0, ph_ring)]
    pair_houses = [dict(id=1, x=625100.0, y=5056020.0, kind='house'), dict(id=2, x=625110.0, y=5055980.0, kind='house')]
    boxes_poly, _ = p29.place_mailboxes(net, net, pair_houses, [], [], safe, far, 550, no_box_polys=polys, utm_seed=True)
    assert len(boxes_poly) == 1 and boxes_poly[0]['group'] is None, f'inside-polygon house must not pull outside house into a frame: {boxes_poly}'

    # A municipal exclusion cutting through the middle of a 3-box frame must never leave a malformed 1.2 m gap frame;
    # frame placement checks no_box_polys inside safe() so it shifts or falls back to valid solo boxes.
    trio_houses = [
        dict(id=11, x=625119.0, y=5056020.0, kind='house'),
        dict(id=12, x=625120.0, y=5056020.0, kind='house'),
        dict(id=13, x=625121.0, y=5056020.0, kind='house'),
    ]
    trio_plain, _ = p29.place_mailboxes(net, net, trio_houses, [], [], safe, far, 550, utm_seed=True)
    assert len(trio_plain) == 3 and len({b['group'] for b in trio_plain}) == 1 and trio_plain[0]['group'] is not None, (
        f'trio fixture must form one 3-box frame without exclusion: {trio_plain}'
    )
    mid_box = sorted(trio_plain, key=lambda b: b['x'])[1]
    mx, my = mid_box['x'], mid_box['y']
    mid_ring = [(mx - 0.15, my - 0.5), (mx + 0.15, my - 0.5), (mx + 0.15, my + 0.5), (mx - 0.15, my + 0.5)]
    mid_polys = [(mx - 0.15, my - 0.5, mx + 0.15, my + 0.5, mid_ring)]
    assert p29.in_no_box_polygon((mx, my), mid_polys)
    trio_boxes, _ = p29.place_mailboxes(net, net, trio_houses, [], [], safe, far, 550, no_box_polys=mid_polys, utm_seed=True)
    assert len(trio_boxes) == 3, f'trio frame must shift clear of middle polygon: {trio_boxes}'
    p29._validate_mailboxes(trio_boxes, (), mid_polys)

    # _write_unified_outputs must refuse a symlinked inner area directory or symlinked props.json before writing anything.
    with tempfile.TemporaryDirectory(prefix='mmm-p29-sym-') as sym_tmp_s:
        sym_tmp = Path(sym_tmp_s)
        fake_baked = sym_tmp / 'baked'
        fake_out = sym_tmp / 'out'
        (fake_baked / 'areas/porthood').mkdir(parents=True)
        sentinel = fake_baked / 'areas/porthood/props.json'
        sentinel.write_text('{"keep":true}\n')
        (fake_out / 'areas').mkdir(parents=True)
        (fake_out / 'areas/porthood').symlink_to(fake_baked / 'areas/porthood')
        fake_ctx = {'porthood': {'props': {'mailboxes': []}, 'manifest': {'props': {'mailboxes': 0}}}}
        refused('symlink', p29._write_unified_outputs, fake_baked, fake_out, {'porthood': []}, fake_ctx)
        assert sentinel.read_text() == '{"keep":true}\n'

    # 3. Cross-area foundation unification takes max high and min low across sibling areas,
    #    raises differing base grounds (< 0.15 m apart) to one shared floor, and preserves group-wide single-pack wing raises.
    pA = dict(area='mabou', anchors={10: (619537.1, 5103000.5, None, 37.73)}, lows={10: 37.05}, highs={10: 38.08},
              min_grounds={10: 37.73}, max_grounds={10: 37.73}, raised={10})
    pB = dict(area='porthood', anchors={1345: (619537.1, 5103000.5, None, 37.73)}, lows={1345: 37.11}, highs={1345: 38.87},
              min_grounds={1345: 37.73}, max_grounds={1345: 37.73}, raised={1345})
    u = bta._unify_pack_extents([pA, pB])
    assert u['mabou'][10] == u['porthood'][1345] == (37.05, 38.87, True)

    # Differing base grounds (10.00 vs 10.10, both <= ground + 0.15) must still unify to identical floorGround 10.10.
    pG1 = dict(area='a', anchors={1: (620000.0, 5060000.0, None, 10.00)}, lows={1: 9.95}, highs={1: 10.10},
               min_grounds={1: 10.00}, max_grounds={1: 10.00}, raised=set(),
               buildings=[dict(id=1, ground=10.00)])
    pG2 = dict(area='b', anchors={2: (620000.0, 5060000.0, None, 10.10)}, lows={2: 9.95}, highs={2: 10.10},
               min_grounds={2: 10.10}, max_grounds={2: 10.10}, raised=set(),
               buildings=[dict(id=2, ground=10.10)])
    uG = bta._unify_pack_extents([pG1, pG2])
    cG1 = bta._build_corrections(pG1, unified_by_key=uG['a'])
    cG2 = bta._build_corrections(pG2, unified_by_key=uG['b'])
    fg1 = 10.00 + cG1.get(1, (0, 0))[0] / 100.0
    fg2 = 10.10 + cG2.get(2, (0, 0))[0] / 100.0
    assert abs(fg1 - fg2) <= 1e-6 and abs(fg1 - 10.10) <= 1e-6, f'differing base grounds must match: {fg1} vs {fg2}'

    # Single-pack wing group: if a wing triggers > 0.15 m raise, both root and wing get raised to the group high.
    pW = dict(area='a', lows={100: 9.80}, highs={100: 10.25}, raised={100},
              buildings=[dict(id=100, ground=10.00), dict(id=101, buildingId=100, ground=10.15)])
    cW = bta._build_corrections(pW)
    assert 100 in cW and 101 in cW, f'both root and wing must be raised together: {cW}'
    assert abs((10.00 + cW[100][0] / 100.0) - (10.15 + cW[101][0] / 100.0)) <= 1e-6
    print('PASS best-everywhere unit rules (UTM mailboxes, exclusions, unified foundations)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--land', action='store_true', help='Also verify baked land state and invariants')
    parser.add_argument('--land-root', type=Path, default=ROOT / 'data/baked')
    args = parser.parse_args()

    check_unit_rules()
    check_synthetic_lifecycle()
    receipt = check_receipt_schema()
    if args.land:
        check_real_land(args.land_root, receipt)
    print('PASS best-everywhere-delta')


if __name__ == '__main__':
    main()
