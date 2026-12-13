#!/usr/bin/env python3
"""Stage, verify, install or roll back the Mabou Blackstone junction land delta."""
import argparse
import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
LATER_RECEIPTS: tuple[Path, ...] = (
    ROOT / 'tools/best-everywhere-delta/hashes.json',
    ROOT / 'tools/road-junction-delta/hashes.json',
)
OWNED_MANIFEST_KEYS = ('buildingStyles', 'buildings', 'height', 'levels', 'playableExtension', 'roads')

_spec = importlib.util.spec_from_file_location('troy_westbay_patch_base', ROOT / 'tools/troy-westbay-delta/patch.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)
_base.PACK = "terrain"
_base.AREA_ID = "mabou"

def _check_best_everywhere_state(baked: Path, be_path: Path) -> str:
    """Return 'absent' | 'before' | 'after' for best-everywhere-delta on baked; raise AssertionError on partial/mixed.

    Unlike installed_pack_receipt(), tolerates Mabou being at Blackstone's pre-install state when all five
    other packs are cleanly at best-everywhere's before state and no transaction marker is present.
    """
    be_patch = ROOT / 'tools/best-everywhere-delta/patch.py'
    if not be_path.is_file() or not be_patch.is_file():
        return 'absent'
    be_spec = importlib.util.spec_from_file_location('best_everywhere_patch', be_patch)
    be_mod = importlib.util.module_from_spec(be_spec)
    be_spec.loader.exec_module(be_mod)
    marker = baked / be_mod.MARKER_NAME
    if marker.is_symlink() or marker.exists():
        raise AssertionError(f'{be_mod.MARKER_NAME}: interrupted best-everywhere delta operation in progress')
    has_any_land = (baked / 'terrain').exists() or (baked / 'areas').exists()
    if not has_any_land:
        return 'absent'
    be_receipt = be_mod.load_receipt(be_path)
    # Later deltas (e.g. shore-road) chain on top of the real best-everywhere receipt only; a synthetic test receipt has no later steps.
    real = Path(be_path).resolve() == be_mod.RECEIPT.resolve()

    def later_for(area_id: str) -> list[dict]:
        return be_mod.load_later_receipts(area_id) if real else []

    mabou_sub = be_receipt['packs']['mabou']
    mabou_st, _ = be_mod._base.land_state(
        baked, mabou_sub, area_id='mabou', pack='terrain', allowed_manifest_keys=('props',),
        later=later_for('mabou'),
    )
    other_states = {}
    for area_id, pack, keys in be_mod.PACKS:
        if area_id == 'mabou':
            continue
        st, errs = be_mod._base.land_state(
            baked, be_receipt['packs'][area_id], area_id=area_id, pack=pack, allowed_manifest_keys=keys,
            later=later_for(area_id),
        )
        other_states[area_id] = (st, errs)
    if all(st == 'after' for st, _ in other_states.values()) and mabou_st == 'after':
        return 'after'
    if all(st == 'before' for st, _ in other_states.values()) and mabou_st != 'after':
        return 'before'
    summary = [f'mabou={mabou_st}'] + [f'{aid}={st}' for aid, (st, _) in other_states.items()]
    raise AssertionError(f'Mixed or partial best-everywhere delta state in {baked}: {summary}')


def load_later_receipts(baked: Path | None = None) -> list[dict]:
    out = []
    for p in LATER_RECEIPTS:
        if not p.is_file():
            continue
        doc = json.loads(p.read_text())
        if isinstance(doc.get('packs'), dict) and 'mabou' in doc['packs']:
            if baked is not None and p == ROOT / 'tools/best-everywhere-delta/hashes.json':
                state = _check_best_everywhere_state(baked, p)
                if state in ('before', 'after'):
                    out.append(doc['packs']['mabou'])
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
    """Refuse Blackstone install/rollback if best-everywhere-delta is installed, partial, or in progress."""
    be_receipt = ROOT / 'tools/best-everywhere-delta/hashes.json'
    try:
        state = _check_best_everywhere_state(baked, be_receipt)
    except AssertionError as err:
        raise ValueError(f'Refusing {op} while best-everywhere-delta is partial or in progress: {err}') from err
    if state == 'after':
        raise ValueError(f'Refusing {op} while best-everywhere-delta is installed; roll back best-everywhere-delta first')


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Install verified Blackstone junction delta into baked, backing up replaced files."""
    if receipt_path == RECEIPT:
        _assert_no_best_everywhere_active(baked, 'install')
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    return _base.install(delta, baked, receipt_path=receipt_path, later=later_recs)


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Restore backed-up before files and restore the junction manifest keys."""
    if receipt_path == RECEIPT:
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
