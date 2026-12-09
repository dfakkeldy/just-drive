#!/usr/bin/env python3
"""Build, verify, install or roll back the Canso Causeway streams deduplication delta.

Replaces areas/cansocauseway/streams.json (removing 70 duplicate/split-duplicate brook runs
and 22 duplicate culverts introduced during #226) and its derived areas/cansocauseway/bridge-decks.bin
(updated streamsHash header), updating only the `streams` key in areas/cansocauseway/manifest.json.

Reuses the exact receipt schema, atomic installer, backup verification, symlink guards, and rollback
logic of tools/troy-westbay-delta/patch.py.
"""
import argparse
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
LATER_RECEIPTS = (
    ROOT / 'tools/cansocauseway-corridor-delta/hashes.json',
    ROOT / 'tools/best-everywhere-delta/hashes.json',
)
AREA_ID = 'cansocauseway'
PACK = 'areas/cansocauseway'
OWNED_MANIFEST_KEYS = ('streams',)


def load_later_receipts(paths: tuple[Path, ...] = LATER_RECEIPTS) -> list[dict]:
    out = []
    for p in paths:
        if not p.is_file():
            raise ValueError(f'Missing configured later receipt: {p}')
        doc = json.loads(p.read_text())
        out.append(doc['packs'][AREA_ID] if isinstance(doc.get('packs'), dict) and AREA_ID in doc['packs'] else doc)
    return out

_spec = importlib.util.spec_from_file_location('troy_westbay_patch_base', ROOT / 'tools/troy-westbay-delta/patch.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

sha = _base.sha
compact_json = _base.compact_json
pretty_json = _base.pretty_json
assert_safe_stage_output = _base.assert_safe_stage_output
validate_receipt = _base.validate_receipt
verify_delta = _base.verify_delta
land_state = _base.land_state


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT) -> dict:
    """Stage changed areas/cansocauseway/ files into a NEW folder outside data/baked."""
    return _base.make(
        before_baked,
        after_baked,
        output,
        verify=verify,
        receipt_path=receipt_path,
        owned_manifest_keys=OWNED_MANIFEST_KEYS,
        issue=None,
    )


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Install verified Canso Causeway streams dedupe delta into baked, backing up replaced files."""
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    return _base.install(delta, baked, receipt_path=receipt_path, later=later_recs)


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Restore backed-up before files and restore the `streams` manifest key."""
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    return _base.rollback(delta, baked, receipt_path=receipt_path, later=later_recs)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help='Stage changed cansocauseway streams files into a NEW folder')
    p_make.add_argument('before', type=Path, help='Before baked land root (live data/baked)')
    p_make.add_argument('after', type=Path, help='After baked land root (rehearsed data/baked)')
    p_make.add_argument('output', type=Path, help='NEW output folder outside data/baked and data/site')
    p_make.add_argument('--record', action='store_true', help='Skip committed hashes.json comparison when recording')

    p_verify = sub.add_parser('verify', help='Verify a staged delta folder and optional baked land root')
    p_verify.add_argument('delta', type=Path)
    p_verify.add_argument('baked', type=Path, nargs='?')

    p_install = sub.add_parser('install', help='Install verified delta into a baked land root (main thread only)')
    p_install.add_argument('delta', type=Path)
    p_install.add_argument('baked', type=Path)

    p_rollback = sub.add_parser('rollback', help='Restore backed-up before files and manifest streams key')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        make(args.before, args.after, args.output, verify=not args.record)
    elif args.cmd == 'verify':
        receipt = json.loads(RECEIPT.read_text())
        verify_delta(args.delta, receipt)
        print(f'PASS delta verified: {args.delta}')
        if args.baked is not None:
            state, details = land_state(args.baked, receipt, later=load_later_receipts())
            print(f'land state: {state}')
            if state == 'mixed':
                raise SystemExit(f'FAIL mixed/unknown land: {details}')
    elif args.cmd == 'install':
        install(args.delta, args.baked)
    elif args.cmd == 'rollback':
        rollback(args.delta, args.baked)


if __name__ == '__main__':
    main()
