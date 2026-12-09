#!/usr/bin/env python3
"""Stage, verify, install or roll back the Mabou Blackstone junction land delta."""
import argparse
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
LATER_RECEIPTS: tuple[Path, ...] = (ROOT / 'tools/best-everywhere-delta/hashes.json',)
OWNED_MANIFEST_KEYS = ('buildingStyles', 'buildings', 'height', 'levels', 'playableExtension', 'roads')

_spec = importlib.util.spec_from_file_location('troy_westbay_patch_base', ROOT / 'tools/troy-westbay-delta/patch.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)
_base.PACK = "terrain"
_base.AREA_ID = "mabou"

def load_later_receipts(baked: Path | None = None) -> list[dict]:
    out = []
    for p in LATER_RECEIPTS:
        if not p.is_file():
            continue
        doc = json.loads(p.read_text())
        if isinstance(doc.get('packs'), dict) and 'mabou' in doc['packs']:
            if baked is not None and p == ROOT / 'tools/best-everywhere-delta/hashes.json':
                be_spec = importlib.util.spec_from_file_location('best_everywhere_patch', p.with_name('patch.py'))
                be_mod = importlib.util.module_from_spec(be_spec)
                be_spec.loader.exec_module(be_mod)
                sub = be_mod.installed_pack_receipt(baked, 'mabou', p)
                if sub is not None:
                    out.append(sub)
            else:
                out.append(doc['packs']['mabou'])
        else:
            out.append(doc)
    return out


validate_receipt = _base.validate_receipt
verify_delta = _base.verify_delta
land_state = _base.land_state
receipt_affects_foundations = _base.receipt_affects_foundations
verify_pack_foundations = _base.verify_pack_foundations
verify_after_foundations = _base.verify_after_foundations


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT) -> dict:
    """Stage changed Mabou terrain files into a NEW folder outside data/baked."""
    return _base.make(
        before_baked,
        after_baked,
        output,
        verify=verify,
        receipt_path=receipt_path,
        owned_manifest_keys=OWNED_MANIFEST_KEYS,
        issue=None,
    )


def _assert_no_best_everywhere_active(baked: Path, op: str):
    """Refuse Blackstone install/rollback if the six-area best-everywhere delta is installed, partial, or in progress."""
    be_receipt = ROOT / 'tools/best-everywhere-delta/hashes.json'
    be_patch = be_receipt.with_name('patch.py')
    if not be_receipt.is_file() or not be_patch.is_file():
        return
    be_spec = importlib.util.spec_from_file_location('best_everywhere_patch', be_patch)
    be_mod = importlib.util.module_from_spec(be_spec)
    be_spec.loader.exec_module(be_mod)
    try:
        active = be_mod.installed_pack_receipt(baked, 'mabou', be_receipt)
    except AssertionError as err:
        raise ValueError(f'Refusing {op} while best-everywhere-delta is partial or in progress: {err}') from err
    if active is not None:
        raise ValueError(f'Refusing {op} while best-everywhere-delta is installed; roll back best-everywhere-delta first')


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Install verified Blackstone junction delta into baked, backing up replaced files."""
    if later is None and receipt_path == RECEIPT:
        _assert_no_best_everywhere_active(baked, 'install')
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    return _base.install(delta, baked, receipt_path=receipt_path, later=later_recs)


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Restore backed-up before files and restore the junction manifest keys."""
    if later is None and receipt_path == RECEIPT:
        _assert_no_best_everywhere_active(baked, 'rollback')
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    return _base.rollback(delta, baked, receipt_path=receipt_path, later=later_recs)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help='Stage the Blackstone junction files into a NEW folder')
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

    p_rollback = sub.add_parser('rollback', help='Restore the original files and junction manifest keys')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        make(args.before, args.after, args.output, verify=not args.record)
    elif args.cmd == 'verify':
        receipt = json.loads(RECEIPT.read_text())
        verify_delta(args.delta, receipt)
        if args.baked is None:
            if receipt_affects_foundations(receipt):
                print(f'PASS delta hashes verified only (pass baked root to verify foundations): {args.delta}')
            else:
                print(f'PASS delta verified: {args.delta}')
        else:
            print(f'PASS delta verified: {args.delta}')
            try:
                later_recs = load_later_receipts(args.baked)
            except AssertionError as err:
                raise SystemExit(f'FAIL mixed/unknown land: {err}')
            state, details = land_state(args.baked, receipt, later=later_recs)
            print(f'land state: {state}')
            if state == 'mixed':
                raise SystemExit(f'FAIL mixed/unknown land: {details}')
            if receipt_affects_foundations(receipt):
                if state == 'before':
                    verify_after_foundations(args.baked, args.delta, receipt)
                    print('PASS after-state foundations match after mesh')
                else:
                    verify_pack_foundations(args.baked / receipt['pack'], area=receipt['area'])
                    print('PASS installed foundations match current mesh')
    elif args.cmd == 'install':
        install(args.delta, args.baked)
    elif args.cmd == 'rollback':
        rollback(args.delta, args.baked)


if __name__ == '__main__':
    main()
