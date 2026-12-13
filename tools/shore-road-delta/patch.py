#!/usr/bin/env python3
"""Build, verify, install or roll back the Shore Road area land delta (#1669).

Extends `areas/porthood` south by two L5 rows (`mid_tiles=(8, 16, 14, 26)`,
`mid=[607884, 5082852, 620172, 5103332]`) so Shore Road (11.18 km) is
continuously drivable end to end without the 240 m `porthood`/`judique` seam
dead zone, restores the two dropped RDTMP local roads (`Blue Goose Drive`,
outer `Forge Drive`), adds 1 m L8 ground/road fields/shaping for the Shore Road
area's named private/dry-weather side roads and coastal lanes, and keeps
`areas/judique/building-foundations.json` unified across the overlap.

Owns 10 keys in `areas/porthood/manifest.json` (`buildingStyles`, `buildings`,
`cover`, `levels`, `mid`, `paved`, `props`, `roads`, `streams`, `trees`) and
pins `props` unchanged in `areas/judique/manifest.json` (required by
`corridor-delta/base.py`, matching `best-everywhere-delta`). Unrelated manifest
keys survive install and rollback.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
ISSUE = 1669
MARKER_NAME = '.shore-road-delta-in-progress.json'

PACKS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ('porthood', 'areas/porthood', (
        'buildingStyles', 'buildings', 'cover', 'levels', 'mid',
        'paved', 'props', 'roads', 'streams', 'trees',
    )),
    ('judique', 'areas/judique', ('props',)),
)
PACK_MAP = {area_id: (pack, keys) for area_id, pack, keys in PACKS}
LATER_RECEIPTS: tuple[Path, ...] = (ROOT / 'tools/road-junction-delta/hashes.json',)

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


def _paved_lattice(manifest_bytes: bytes) -> str:
    doc = json.loads(manifest_bytes)
    keys = ('origin', 'mid', 'size', 'tile', 'village', 'buildings', 'trees')
    return sha(json.dumps({k: doc.get(k) for k in keys}, sort_keys=True).encode())


def _build_paved_area(after_baked: Path) -> dict | None:
    ph_dir = after_baked / 'areas/porthood'
    idx_path = ph_dir / 'paved/index.json'
    if not idx_path.is_file():
        return None
    idx = json.loads(idx_path.read_bytes())
    names = sorted(['index.json', *idx['tiles']])
    files = []
    for name in names:
        p = ph_dir / 'paved' / name
        data = p.read_bytes()
        files.append(dict(file=f'areas/porthood/paved/{name}', bytes=len(data), sha256=sha(data)))
    inputs = []
    for tile in sorted(idx['tiles']):
        stem = tile.removesuffix('.r8')
        t_rel = f'areas/porthood/8/{stem}.t.bin'
        t_path = after_baked / t_rel
        if t_path.is_file():
            inputs.append(dict(file=t_rel, sha256=sha(t_path.read_bytes())))
    for rel, is_lat in (
        ('areas/porthood/buildings.json', False),
        ('areas/porthood/manifest.json', True),
        ('areas/porthood/roads.json', False),
        ('terrain/buildings.json', False),
        ('terrain/manifest.json', True),
        ('terrain/roads.json', False),
    ):
        p = after_baked / rel
        if p.is_file():
            data = p.read_bytes()
            entry = dict(file=rel, sha256=_paved_lattice(data) if is_lat else sha(data))
            if is_lat:
                entry['lattice'] = True
            inputs.append(entry)
    inputs.sort(key=lambda e: e['file'])
    manifest_key = json.loads((ph_dir / 'manifest.json').read_bytes())['paved']
    return dict(
        area='porthood',
        folder='areas/porthood',
        manifestKey=manifest_key,
        files=files,
        inputs=inputs,
    )


def validate_receipt(receipt: dict):
    if not isinstance(receipt, dict):
        raise ValueError('Shore Road delta receipt must be a JSON object')
    if receipt.get('version') != 1 or isinstance(receipt.get('version'), bool):
        raise ValueError(f'Invalid receipt version: {receipt.get("version")!r}')
    packs = receipt.get('packs')
    if not isinstance(packs, dict) or set(packs) != set(PACK_MAP):
        raise ValueError(f'Receipt packs mismatch: expected {sorted(PACK_MAP)}, got {sorted(packs or ())}')
    for area_id, pack, keys in PACKS:
        sub = packs[area_id]
        _base.validate_receipt(sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys)
        if area_id == 'judique':
            for entry in sub['files']:
                if entry['file'] != 'areas/judique/building-foundations.json':
                    raise ValueError(f'Unexpected file in judique receipt: {entry["file"]!r}')
                if entry['before'] is None or entry['sha256'] is None:
                    raise ValueError(f'judique receipt must only replace building-foundations.json: {entry}')
    if 'pavedArea' in receipt:
        pa = receipt['pavedArea']
        if not isinstance(pa, dict) or pa.get('area') != 'porthood' or pa.get('folder') != 'areas/porthood':
            raise ValueError('Invalid pavedArea metadata in Shore Road receipt')
        if pa.get('manifestKey') != packs['porthood']['afterManifest'].get('paved'):
            raise ValueError('pavedArea.manifestKey does not match porthood afterManifest.paved')


def _check_safe_target(path: Path, label: str):
    if path.is_symlink():
        raise ValueError(f'Refusing symlinked {label}: {path}')


def _marker_path(baked: Path) -> Path:
    return baked / MARKER_NAME


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT, issue: int = ISSUE) -> dict:
    """Stage the two-pack delta into a new directory outside data/baked and data/site."""
    _base.assert_safe_stage_output(output, before_baked)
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
        paved_area = _build_paved_area(after_baked)
        if paved_area is not None:
            combined['pavedArea'] = paved_area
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
        return 'partial', [f'{MARKER_NAME}: interrupted Shore Road delta operation in progress']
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
    st, issues = land_state(baked, receipt)
    if st == 'after':
        return receipt
    if st == 'before':
        return None
    if st == 'absent' and not require_pack:
        return None
    raise AssertionError(f'Shore Road delta is in an invalid state ({st}): {"; ".join(issues[:6])}')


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
    if args.cmd == 'make':
        receipt = make(args.before_baked, args.after_baked, args.output, verify=not args.write_receipt)
        if args.write_receipt:
            RECEIPT.write_bytes(pretty_json(receipt))
            print(f'Wrote {RECEIPT}')
        print(f'Staged Shore Road delta into {args.output}')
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
