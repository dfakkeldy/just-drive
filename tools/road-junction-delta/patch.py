#!/usr/bin/env python3
"""Build, verify, install or roll back the 7-area road-junction field delta (#1705).

Repairs L5..L8 `.r.png` road-field tiles at junctions where a lower-class road
(such as a farm track) meets a higher-class road (highway > paved > gravel >
rail trail > track). Inside `halfWidth + 0.75 m` of the higher-class road, the
better class wins, stopping grass and ruts from being painted over the better
carriageway and keeping wheel grip even across junctions.

Only `.r.png` files change, and only at junctions of different road classes.
Existing bridge pixels, same-class junctions, border-stitched edge pixels,
manifest files, and all non-`.r.png` files stay byte-identical.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
ISSUE = 1705
MARKER_NAME = '.road-junction-delta-in-progress.json'

PACKS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ('mabou', 'terrain', ('height',)),
    ('judique', 'areas/judique', ('height',)),
    ('porthood', 'areas/porthood', ('height',)),
    ('pointtupper', 'areas/pointtupper', ('height',)),
    ('westbay', 'areas/westbay', ('height',)),
    ('cansocauseway', 'areas/cansocauseway', ('height',)),
    ('glencoe', 'areas/glencoe', ('height',)),
)
PACK_MAP = {area_id: (pack, keys) for area_id, pack, keys in PACKS}
LATER_RECEIPTS: tuple[Path, ...] = (
    ROOT / 'tools/reeves-delta/hashes.json',
    ROOT / 'tools/granville-green-track-delta/hashes.json',
)

_ROAD_FIELD_RE = re.compile(r'^[5678]/\d+_\d+\.r\.png$')

_spec = importlib.util.spec_from_file_location('corridor_delta_base', ROOT / 'tools/corridor-delta/base.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

sha = _base.sha
compact_json = _base.compact_json
pretty_json = _base.pretty_json


def load_receipt(receipt_path: Path = RECEIPT) -> dict:
    return json.loads(receipt_path.read_text())


def pack_receipt(area_id: str, receipt_path: Path = RECEIPT) -> dict | None:
    if not receipt_path.is_file():
        return None
    doc = load_receipt(receipt_path)
    return doc.get('packs', {}).get(area_id)


def load_later_receipts(area_id: str) -> list[dict]:
    out = []
    for p in LATER_RECEIPTS:
        if not p.is_file():
            continue
        doc = json.loads(p.read_text())
        if isinstance(doc.get('packs'), dict) and area_id in doc['packs']:
            out.append(doc['packs'][area_id])
        elif doc.get('area') == area_id:
            out.append(doc)
    return out


def validate_receipt(receipt: dict):
    if not isinstance(receipt, dict):
        raise ValueError('Road-junction delta receipt must be a JSON object')
    if receipt.get('version') != 1 or isinstance(receipt.get('version'), bool):
        raise ValueError(f'Invalid receipt version: {receipt.get("version")!r}')
    packs = receipt.get('packs')
    if not isinstance(packs, dict) or set(packs) != set(PACK_MAP):
        raise ValueError(f'Receipt packs mismatch: expected {sorted(PACK_MAP)}, got {sorted(packs or ())}')
    for area_id, pack, keys in PACKS:
        sub = packs[area_id]
        _base.validate_receipt(sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys)
        if sub['beforeManifest'] != sub['afterManifest'] or sub['beforeMid'] != sub['afterMid']:
            raise ValueError(f'{area_id} receipt must not alter manifest keys or mid')
        prefix = f'{pack}/'
        for entry in sub['files']:
            rel = entry['file']
            sub_rel = rel[len(prefix):]
            if not _ROAD_FIELD_RE.fullmatch(sub_rel):
                raise ValueError(f'Only L5..L8 .r.png files may change in {area_id}: {rel!r}')
            if entry['before'] is None or entry['sha256'] is None:
                raise ValueError(f'Delta must only replace existing .r.png files in {area_id}: {rel!r}')


def _marker_path(baked: Path) -> Path:
    return baked / MARKER_NAME


def _load_fields_module():
    if str(ROOT / 'pipeline') not in sys.path:
        sys.path.insert(0, str(ROOT / 'pipeline'))
    spec = importlib.util.spec_from_file_location('fields_1705', ROOT / 'pipeline/25_bake_road_fields.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _junction_boxes(field) -> 'np.ndarray':
    import numpy as np
    boxes = []
    hi_ids = np.where((field.ranks > 1) & (~field.bridges))[0]
    for n in hi_ids:
        claim = float(field.a[n, 4]) + field.CLAIM_MARGIN
        # A lower-rank segment L can lose to H only if some pixel lies within claim of H and closer to L,
        # so by triangle inequality L must lie within 2 * claim of H.
        reach = 2.0 * claim + 0.1
        cands = field.query(
            float(field.lo[n, 0] - reach), float(field.lo[n, 1] - reach),
            float(field.hi[n, 0] + reach), float(field.hi[n, 1] + reach),
        )
        if any(field.ranks[c] < field.ranks[n] for c in cands):
            boxes.append((
                float(field.lo[n, 0] - claim), float(field.lo[n, 1] - claim),
                float(field.hi[n, 0] + claim), float(field.hi[n, 1] + claim),
            ))
    return np.array(boxes, dtype=np.float64) if boxes else np.zeros((0, 4), dtype=np.float64)


def _patch_area(before_baked: Path, pack: str, output_pack: Path, fmod) -> dict:
    """Compute patched `.r.png` files for one area without touching `before_baked`."""
    import numpy as np
    from osgeo import gdal
    gdal.UseExceptions()

    src_dir = before_baked / pack
    manifest = json.loads((src_dir / 'manifest.json').read_bytes())
    rdata = json.loads((src_dir / 'roads.json').read_bytes())
    field = fmod.Field(fmod.bridge_network(rdata))
    jboxes = _junction_boxes(field)
    origin, size = manifest['origin'], manifest['size']
    rank_lut = np.array(field.CLASS_RANK, dtype=np.int64)

    changed_tiles = 0
    changed_pixels = 0
    per_level = {}
    for level in (5, 6, 7, 8):
        tsize = size / (2 ** level)
        res = tsize / 256.0
        l_count = 0
        for name in manifest['roads']['levels'][str(level)]:
            i, j = map(int, name.split('_'))
            x0, y1 = origin[0] + i * tsize, origin[1] - j * tsize
            x1, y0 = x0 + tsize, y1 - tsize
            if not len(jboxes) or not (
                (jboxes[:, 2] >= x0) & (jboxes[:, 0] <= x1)
                & (jboxes[:, 3] >= y0) & (jboxes[:, 1] <= y1)
            ).any():
                continue
            xs = x0 + np.arange(257, dtype=np.float64) * res
            ys = y1 - np.arange(257, dtype=np.float64) * res
            prior = field.raster(xs, ys, priority=False)
            after = field.raster(xs, ys, priority=True)
            diff = np.any(prior != after, axis=0)
            if not diff.any():
                continue
            src_tile = src_dir / f'{level}/{name}.r.png'
            disk = gdal.Open(str(src_tile)).ReadAsArray()
            # Only patch pixels that still match the prior bake (keeping border stitches and
            # pre-existing extra bridge pixels intact) and never touch bridge pixels (bit 16).
            mask = diff & np.all(disk == prior, axis=0) & ((disk[2] & 16) == 0) & ((after[2] & 16) == 0)
            if not mask.any():
                continue
            before_ranks = rank_lut[disk[2, mask] & 15]
            after_ranks = rank_lut[after[2, mask] & 15]
            if not (after_ranks > before_ranks).all():
                raise ValueError(f'{pack}/{level}/{name}.r.png: non-improving class transition detected')
            if not fmod.flags_valid(after[2, mask]).all():
                raise ValueError(f'{pack}/{level}/{name}.r.png: invalid flag byte produced')
            patched = disk.copy()
            patched[:, mask] = after[:, mask]
            dst_tile = output_pack / f'{level}/{name}.r.png'
            dst_tile.parent.mkdir(parents=True, exist_ok=True)
            fmod.b.write_png(str(dst_tile), patched)
            verified = gdal.Open(str(dst_tile)).ReadAsArray()
            if not np.array_equal(verified, patched):
                raise ValueError(f'{pack}/{level}/{name}.r.png: written PNG did not round-trip')
            if not np.array_equal(verified[:, ~mask], disk[:, ~mask]):
                raise ValueError(f'{pack}/{level}/{name}.r.png: pixels changed outside junction mask')
            l_count += 1
            changed_tiles += 1
            changed_pixels += int(mask.sum())
        per_level[str(level)] = l_count
    return dict(tiles=changed_tiles, pixels=changed_pixels, levels=per_level)


def stage(before_baked: Path, output: Path, *,
          verify: bool = True, receipt_path: Path = RECEIPT, issue: int = ISSUE) -> dict:
    """Compute junction `.r.png` repairs from `before_baked` and stage a verified 7-area delta."""
    before_baked = before_baked.resolve()
    _base.assert_safe_stage_output(output, before_baked)
    if output.exists():
        raise ValueError(f'Refusing to overwrite existing output directory: {output}')
    expected = load_receipt(receipt_path) if verify else None
    if expected is not None:
        validate_receipt(expected)

    fmod = _load_fields_module()
    output.mkdir(parents=True, exist_ok=False)
    try:
        packs_out = {}
        for area_id, pack, keys in PACKS:
            sub_dir = output / area_id
            src_pack = before_baked / pack
            bm = json.loads((src_pack / 'manifest.json').read_bytes())
            before_manifest = {k: bm[k] for k in keys if k in bm}
            with tempfile.TemporaryDirectory(prefix=f'mmm-rj-{area_id}-') as tmp_s:
                patched_pack = Path(tmp_s) / pack
                patched_pack.mkdir(parents=True, exist_ok=True)
                stats = _patch_area(before_baked, pack, patched_pack, fmod)
                entries = []
                total_bytes = 0
                sub_dir.mkdir(parents=True, exist_ok=False)
                for p in sorted(patched_pack.rglob('*.r.png')):
                    rel_in_pack = p.relative_to(patched_pack).as_posix()
                    full_rel = f'{pack}/{rel_in_pack}'
                    b_bytes = (src_pack / rel_in_pack).read_bytes()
                    a_bytes = p.read_bytes()
                    if b_bytes == a_bytes:
                        continue
                    dest = sub_dir / full_rel
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    dest.write_bytes(a_bytes)
                    total_bytes += len(a_bytes)
                    entries.append(dict(
                        file=full_rel,
                        before=sha(b_bytes),
                        sha256=sha(a_bytes),
                        bytes=len(a_bytes),
                    ))
                mp_path = sub_dir / pack / 'manifest-patch.json'
                mp_path.parent.mkdir(parents=True, exist_ok=True)
                mp_path.write_bytes(compact_json(before_manifest))
                sub_report = dict(
                    version=1,
                    issue=issue,
                    area=area_id,
                    pack=pack,
                    beforeMid=bm['mid'],
                    afterMid=bm['mid'],
                    manifestKeys=list(keys),
                    beforeManifest=before_manifest,
                    afterManifest=before_manifest,
                    counts=dict(
                        replaced=len(entries),
                        added=0,
                        removed=0,
                        totalFiles=len(entries),
                        totalBytes=total_bytes,
                    ),
                    files=entries,
                )
                _base.validate_receipt(sub_report, area_id=area_id, pack=pack, allowed_manifest_keys=keys)
                (sub_dir / 'hashes.json').write_bytes(pretty_json(sub_report))
                packs_out[area_id] = sub_report
                print(
                    f'{area_id:14s}: {len(entries):4d} files ({stats["levels"]}), '
                    f'{total_bytes:,} bytes, {stats["pixels"]:,} px',
                    flush=True,
                )
        combined = dict(version=1, issue=issue, packs=packs_out)
        validate_receipt(combined)
        if expected is not None and combined != expected:
            raise ValueError(f'Staged receipt differs from committed {receipt_path}')
        (output / 'hashes.json').write_bytes(pretty_json(combined))
        return combined
    except Exception:
        shutil.rmtree(output, ignore_errors=True)
        raise


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT, issue: int = ISSUE) -> dict:
    """Stage the 7-area delta from explicit before and after baked directories."""
    _base.assert_safe_stage_output(output, before_baked, after_baked)
    if output.exists():
        raise ValueError(f'Refusing to overwrite existing output directory: {output}')
    expected = load_receipt(receipt_path) if verify else None
    if expected is not None:
        validate_receipt(expected)

    output.mkdir(parents=True, exist_ok=False)
    try:
        packs_out = {}
        for area_id, pack, keys in PACKS:
            sub_dir = output / area_id
            sub = _base.make(
                before_baked, after_baked, sub_dir,
                area_id=area_id, pack=pack, owned_manifest_keys=keys,
                verify=False, receipt_path=receipt_path, issue=issue,
            )
            packs_out[area_id] = sub
        combined = dict(version=1, issue=issue, packs=packs_out)
        validate_receipt(combined)
        if expected is not None and combined != expected:
            raise ValueError(f'Staged receipt differs from committed {receipt_path}')
        (output / 'hashes.json').write_bytes(pretty_json(combined))
        return combined
    except Exception:
        shutil.rmtree(output, ignore_errors=True)
        raise


def verify_delta(delta: Path, receipt: dict) -> dict[str, dict[str, bytes]]:
    validate_receipt(receipt)
    stage_receipt_path = delta / 'hashes.json'
    if not stage_receipt_path.is_file():
        raise ValueError(f'Missing staged receipt: {stage_receipt_path}')
    if json.loads(stage_receipt_path.read_text()) != receipt:
        raise ValueError(f'Staged {stage_receipt_path} differs from expected receipt')
    verified = {}
    for area_id, pack, keys in PACKS:
        sub = receipt['packs'][area_id]
        verified[area_id] = _base.verify_delta(
            delta / area_id, sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys,
        )
    return verified


def land_state(baked: Path, receipt: dict, later_by_area: dict[str, list[dict]] | None = None) -> tuple[str, list[str]]:
    validate_receipt(receipt)
    marker = _marker_path(baked)
    if marker.exists() or marker.is_symlink():
        return 'partial', [f'{MARKER_NAME}: interrupted road-junction delta operation in progress']
    states = {}
    details = []
    for area_id, pack, keys in PACKS:
        sub = receipt['packs'][area_id]
        later = later_by_area.get(area_id, []) if later_by_area is not None else load_later_receipts(area_id)
        st, issues = _base.land_state(
            baked, sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=later,
        )
        states[area_id] = st
        for msg in issues:
            details.append(f'{area_id}: {msg}')
    unique = set(states.values())
    if unique == {'before'}:
        return 'before', []
    if unique == {'after'}:
        return 'after', []
    if unique == {'absent'}:
        return 'absent', details
    summary = ', '.join(f'{k}={v}' for k, v in states.items())
    return 'partial', [f'mixed pack states ({summary})', *details]


def installed_receipt(baked: Path, receipt_path: Path = RECEIPT, *, require_pack: bool = False) -> dict | None:
    if not receipt_path.is_file():
        return None
    receipt = load_receipt(receipt_path)
    later_map = None if receipt_path == RECEIPT else {aid: [] for aid, _, _ in PACKS}
    st, issues = land_state(baked, receipt, later_by_area=later_map)
    if st == 'after':
        return receipt
    if st == 'before':
        return None
    if st == 'absent' and not require_pack:
        return None
    raise AssertionError(f'Road-junction delta is in an invalid state ({st}): {"; ".join(issues[:6])}')


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    _base._assert_no_symlink_path(delta)
    _base._assert_no_symlink_path(baked)
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    receipt_sha = sha(pretty_json(receipt))
    marker = _marker_path(baked)
    if marker.is_symlink():
        raise ValueError(f'Refusing symlink at marker: {marker}')
    later_map = None if receipt_path == RECEIPT else {aid: [] for aid, _, _ in PACKS}
    if marker.exists():
        rec = json.loads(marker.read_text()) if marker.is_file() else {}
        if rec.get('op') != 'install' or rec.get('receiptSha256') != receipt_sha:
            raise ValueError(f'Foreign or incompatible marker ({marker}); finish or roll back first')
    else:
        st, issues = land_state(baked, receipt, later_by_area=later_map)
        if st == 'after':
            return 'already installed'
        if st != 'before':
            raise ValueError(f'Refusing install on {st} land: {"; ".join(issues[:6])}')
        _base._atomic_write(marker, compact_json({'op': 'install', 'issue': ISSUE, 'receiptSha256': receipt_sha}))

    for area_id, pack, keys in PACKS:
        sub = receipt['packs'][area_id]
        sub_later = load_later_receipts(area_id) if receipt_path == RECEIPT else []
        st, _ = _base.land_state(baked, sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=sub_later)
        if st == 'after':
            continue
        _base.install(
            delta / area_id, baked,
            receipt_path=delta / area_id / 'hashes.json',
            area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=sub_later,
        )
    marker.unlink(missing_ok=True)
    st, issues = land_state(baked, receipt, later_by_area=later_map)
    if st != 'after':
        raise RuntimeError(f'Post-install verification failed ({st}): {"; ".join(issues[:6])}')
    return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    _base._assert_no_symlink_path(delta)
    _base._assert_no_symlink_path(baked)
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    receipt_sha = sha(pretty_json(receipt))
    marker = _marker_path(baked)
    if marker.is_symlink():
        raise ValueError(f'Refusing symlink at marker: {marker}')
    later_map = None if receipt_path == RECEIPT else {aid: [] for aid, _, _ in PACKS}
    if marker.exists():
        rec = json.loads(marker.read_text()) if marker.is_file() else {}
        if rec.get('op') != 'rollback' or rec.get('receiptSha256') != receipt_sha:
            raise ValueError(f'Foreign or incompatible marker ({marker})')
    else:
        st, issues = land_state(baked, receipt, later_by_area=later_map)
        if st == 'before':
            return 'already rolled back'
        if st != 'after':
            raise ValueError(f'Refusing rollback on {st} land: {"; ".join(issues[:6])}')
        _base._atomic_write(marker, compact_json({'op': 'rollback', 'issue': ISSUE, 'receiptSha256': receipt_sha}))

    for area_id, pack, keys in reversed(PACKS):
        sub = receipt['packs'][area_id]
        sub_later = load_later_receipts(area_id) if receipt_path == RECEIPT else []
        st, _ = _base.land_state(baked, sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=sub_later)
        if st == 'before':
            continue
        _base.rollback(
            delta / area_id, baked,
            receipt_path=delta / area_id / 'hashes.json',
            area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=sub_later,
        )
    marker.unlink(missing_ok=True)
    st, issues = land_state(baked, receipt, later_by_area=later_map)
    if st != 'before':
        raise RuntimeError(f'Post-rollback verification failed ({st}): {"; ".join(issues[:6])}')
    return 'rolled back'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_stage = sub.add_parser('stage', help='Compute patched .r.png tiles from live land and stage the 7-area delta')
    p_stage.add_argument('before_baked', type=Path)
    p_stage.add_argument('output', type=Path)
    p_stage.add_argument('--write-receipt', action='store_true', help='Write committed hashes.json from this stage')

    p_make = sub.add_parser('make', help='Stage delta from before and after baked directories')
    p_make.add_argument('before_baked', type=Path)
    p_make.add_argument('after_baked', type=Path)
    p_make.add_argument('output', type=Path)
    p_make.add_argument('--write-receipt', action='store_true', help='Write committed hashes.json from this stage')

    p_ver = sub.add_parser('verify', help='Verify staged delta and target baked land state')
    p_ver.add_argument('delta', type=Path)
    p_ver.add_argument('baked', type=Path)

    p_ins = sub.add_parser('install', help='Install verified delta into target baked directory')
    p_ins.add_argument('delta', type=Path)
    p_ins.add_argument('baked', type=Path)

    p_rb = sub.add_parser('rollback', help='Roll back installed delta to exact before state')
    p_rb.add_argument('delta', type=Path)
    p_rb.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'stage':
        receipt = stage(args.before_baked, args.output, verify=not args.write_receipt)
        if args.write_receipt:
            RECEIPT.write_bytes(pretty_json(receipt))
            print(f'Wrote {RECEIPT}')
        print(f'Staged road-junction delta into {args.output}')
    elif args.cmd == 'make':
        receipt = make(args.before_baked, args.after_baked, args.output, verify=not args.write_receipt)
        if args.write_receipt:
            RECEIPT.write_bytes(pretty_json(receipt))
            print(f'Wrote {RECEIPT}')
        print(f'Staged road-junction delta into {args.output}')
    elif args.cmd == 'verify':
        receipt = load_receipt(RECEIPT)
        verify_delta(args.delta, receipt)
        st, issues = land_state(args.baked, receipt)
        if st not in ('before', 'after'):
            raise SystemExit(f'FAIL land state: {st} ({"; ".join(issues[:6])})')
        print(f'PASS delta verified; land state: {st}')
    elif args.cmd == 'install':
        print(f'PASS {install(args.delta, args.baked)}')
    elif args.cmd == 'rollback':
        print(f'PASS {rollback(args.delta, args.baked)}')


if __name__ == '__main__':
    main()
