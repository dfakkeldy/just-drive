#!/usr/bin/env python3
"""Build, verify, install or roll back the cross-area best-everywhere land delta (#1634).

Unifies two baked-land leftovers across overlapping areas:
- Roadside mailboxes (`areas/{porthood,judique,cansocauseway,pointtupper,westbay}/props.json` and
  each area's `manifest.json` `props` key): keyed by rounded UTM anchor, respecting every area's
  village exclusion, hand-built no-box sites, and the Port Hawkesbury municipal boundary; Mabou
  (`terrain/props.json`) stays untouched as the authoritative mail-game area.
- Building foundations (`terrain/building-foundations.json` and
  `areas/{porthood,judique,cansocauseway,pointtupper,westbay}/building-foundations.json`): shared
  buildings matched by UTM anchor (<= 1.0 m) take the unified cross-area floor height and depth.

Owns only the `props` key in each area's `manifest.json` (unchanged on `mabou` and `judique`),
so unrelated manifest keys from other deltas survive install and rollback.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
ISSUE = 1634

PACKS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ('mabou', 'terrain', ('props',)),
    ('porthood', 'areas/porthood', ('props',)),
    ('judique', 'areas/judique', ('props',)),
    ('cansocauseway', 'areas/cansocauseway', ('props',)),
    ('pointtupper', 'areas/pointtupper', ('props',)),
    ('westbay', 'areas/westbay', ('props',)),
)
PACK_MAP = {area_id: (pack, keys) for area_id, pack, keys in PACKS}

_spec = importlib.util.spec_from_file_location('corridor_delta_base', ROOT / 'tools/corridor-delta/base.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

sha = _base.sha
compact_json = _base.compact_json
pretty_json = _base.pretty_json


def _load_pipeline_module(name: str, rel: str):
    if str(ROOT / 'pipeline') not in sys.path:
        sys.path.insert(0, str(ROOT / 'pipeline'))
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def load_receipt(receipt_path: Path = RECEIPT) -> dict:
    return json.loads(receipt_path.read_text())


def pack_receipt(area_id: str, receipt_path: Path = RECEIPT) -> dict | None:
    if not receipt_path.is_file():
        return None
    doc = load_receipt(receipt_path)
    return doc.get('packs', {}).get(area_id)


def validate_receipt(receipt: dict):
    if not isinstance(receipt, dict):
        raise ValueError('Multi-area receipt must be a JSON object')
    if receipt.get('version') != 1 or isinstance(receipt.get('version'), bool):
        raise ValueError(f'Invalid receipt version: {receipt.get("version")!r}')
    packs = receipt.get('packs')
    if not isinstance(packs, dict) or set(packs) != set(PACK_MAP):
        raise ValueError(f'Receipt packs mismatch: expected {sorted(PACK_MAP)}, got {sorted(packs or ())}')
    for area_id, pack, keys in PACKS:
        sub = packs[area_id]
        _base.validate_receipt(sub, area_id=area_id, pack=pack, allowed_manifest_keys=keys)
        allowed_files = {f'{pack}/building-foundations.json'}
        if area_id != 'mabou':
            allowed_files.add(f'{pack}/props.json')
        for entry in sub['files']:
            if entry['file'] not in allowed_files:
                raise ValueError(f'Unexpected file in {area_id} receipt: {entry["file"]!r}')
            if entry['before'] is None or entry['sha256'] is None:
                raise ValueError(f'Delta must only replace existing files in {area_id}: {entry["file"]!r}')


def _clone_pack(src: Path, dst: Path):
    """Clone src pack to dst without symlinks (APFS copy-on-write on macOS, plain copytree elsewhere)."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if sys.platform == 'darwin':
        res = subprocess.run(['cp', '-cR', str(src), str(dst)], capture_output=True)
        if res.returncode == 0:
            return
    shutil.copytree(src, dst)


def _make_after_overlay(before_baked: Path, after_dir: Path):
    """Build a complete after-land directory by cloning before_baked and running unified mailboxes + foundations."""
    p29 = _load_pipeline_module('bake_props_unify', 'pipeline/29_bake_props.py')
    bta = _load_pipeline_module('building_terrain_audit_unify', 'tools/building-terrain-audit.py')
    for area_id, pack, _ in PACKS:
        _clone_pack(before_baked / pack, after_dir / pack)
    p29.unify_area_mailboxes(before_baked, after_dir)
    bta.audit(before_baked, output=after_dir, verify=False, unify=True)


def make(before_baked: Path, output: Path, *, after_baked: Path | None = None,
         verify: bool = True, receipt_path: Path = RECEIPT) -> dict:
    """Stage the six-area delta into a NEW folder outside data/baked and data/site."""
    _base.assert_safe_stage_output(output, before_baked)
    if output.exists():
        raise ValueError(f'Refusing to overwrite existing output directory: {output}')
    expected = load_receipt(receipt_path) if verify else None
    if expected is not None:
        validate_receipt(expected)

    tmp_ctx = tempfile.TemporaryDirectory(prefix='mmm-best-everywhere-') if after_baked is None else None
    try:
        if after_baked is None:
            after_root = Path(tmp_ctx.name) / 'after'
            _make_after_overlay(before_baked, after_root)
        else:
            after_root = after_baked
        output.mkdir(parents=True, exist_ok=False)
        packs_out = {}
        try:
            for area_id, pack, keys in PACKS:
                sub_out = output / area_id
                sub_expected = expected['packs'][area_id] if expected is not None else None
                sub_receipt_file = None
                if sub_expected is not None:
                    sub_receipt_file = Path(tmp_ctx.name if tmp_ctx else output) / f'.expected-{area_id}.json'
                    sub_receipt_file.write_bytes(pretty_json(sub_expected))
                try:
                    sub_report = _base.make(
                        before_baked, after_root, sub_out,
                        area_id=area_id, pack=pack, owned_manifest_keys=keys,
                        verify=verify, receipt_path=sub_receipt_file, issue=ISSUE,
                    )
                finally:
                    if sub_receipt_file is not None and sub_receipt_file.exists():
                        sub_receipt_file.unlink()
                packs_out[area_id] = sub_report
            combined = dict(version=1, issue=ISSUE, packs=packs_out)
            validate_receipt(combined)
            if expected is not None and combined != expected:
                raise ValueError('Combined staged receipt differs from committed hashes.json')
            (output / 'hashes.json').write_bytes(pretty_json(combined))
            return combined
        except Exception:
            if output.exists():
                shutil.rmtree(output, ignore_errors=True)
            raise
    finally:
        if tmp_ctx is not None:
            tmp_ctx.cleanup()


def verify_delta(delta: Path, receipt: dict) -> dict[str, dict[str, bytes]]:
    validate_receipt(receipt)
    out = {}
    for area_id, pack, keys in PACKS:
        out[area_id] = _base.verify_delta(
            delta / area_id, receipt['packs'][area_id],
            area_id=area_id, pack=pack, allowed_manifest_keys=keys,
        )
    return out


def land_state(baked: Path, receipt: dict) -> tuple[str, list[str]]:
    validate_receipt(receipt)
    states = {}
    details = []
    for area_id, pack, keys in PACKS:
        st, errs = _base.land_state(
            baked, receipt['packs'][area_id],
            area_id=area_id, pack=pack, allowed_manifest_keys=keys,
        )
        states[area_id] = st
        for e in errs:
            details.append(f'{area_id}: {e}')
    unique = set(states.values())
    if unique == {'before'}:
        return 'before', []
    if unique == {'after'}:
        return 'after', []
    if not details:
        details = [f'{aid}={st}' for aid, st in states.items()]
    return 'mixed', details


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    state, details = land_state(baked, receipt)
    if state == 'after':
        return 'already-installed'
    if state != 'before':
        raise ValueError(f'Refusing install on mixed/unknown land state: {details[:8]}')
    with tempfile.TemporaryDirectory(prefix='mmm-be-receipt-') as tmp:
        for area_id, pack, keys in PACKS:
            rp = Path(tmp) / f'{area_id}.json'
            rp.write_bytes(pretty_json(receipt['packs'][area_id]))
            _base.install(
                delta / area_id, baked, receipt_path=rp,
                area_id=area_id, pack=pack, allowed_manifest_keys=keys,
            )
    return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    state, details = land_state(baked, receipt)
    if state == 'before':
        return 'already-before'
    if state != 'after':
        raise ValueError(f'Refusing rollback on mixed/unknown land state: {details[:8]}')
    with tempfile.TemporaryDirectory(prefix='mmm-be-receipt-') as tmp:
        for area_id, pack, keys in reversed(PACKS):
            rp = Path(tmp) / f'{area_id}.json'
            rp.write_bytes(pretty_json(receipt['packs'][area_id]))
            _base.rollback(
                delta / area_id, baked, receipt_path=rp,
                area_id=area_id, pack=pack, allowed_manifest_keys=keys,
            )
    return 'rolled-back'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help='Build and stage the six-area delta into a NEW folder')
    p_make.add_argument('before', type=Path, help='Before baked land root (e.g. live data/baked)')
    p_make.add_argument('output', type=Path, help='NEW staging folder outside data/baked and data/site')
    p_make.add_argument('--after', type=Path, default=None, help='Optional pre-built after baked land root')
    p_make.add_argument('--record', action='store_true', help='Skip committed hashes.json comparison and print summary')

    p_verify = sub.add_parser('verify', help='Verify a staged delta folder and optional baked land root')
    p_verify.add_argument('delta', type=Path)
    p_verify.add_argument('baked', type=Path, nargs='?')

    p_install = sub.add_parser('install', help='Install verified delta into a baked land root (main thread only)')
    p_install.add_argument('delta', type=Path)
    p_install.add_argument('baked', type=Path)

    p_rollback = sub.add_parser('rollback', help='Restore the backed-up before files and manifest props keys')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        report = make(args.before, args.output, after_baked=args.after, verify=not args.record)
        for aid, sub_r in report['packs'].items():
            print(f"{aid}: {sub_r['counts']['totalFiles']} files, {sub_r['counts']['totalBytes']} bytes")
    elif args.cmd == 'verify':
        receipt = load_receipt()
        verify_delta(args.delta, receipt)
        if args.baked is not None:
            st, details = land_state(args.baked, receipt)
            print(f'Verified staged delta; land state: {st}')
            if st == 'mixed':
                raise SystemExit(f'Mixed land state: {details[:8]}')
        else:
            print('Verified staged delta')
    elif args.cmd == 'install':
        print(install(args.delta, args.baked))
    elif args.cmd == 'rollback':
        print(rollback(args.delta, args.baked))


if __name__ == '__main__':
    main()
