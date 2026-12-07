#!/usr/bin/env python3
"""Build, verify, install or roll back the West Bay corridor-shaping delta (#1104).

Replaces L7/L8 height tiles shaped by `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`
(with aligned-grid neighbour-seam keep strips at E=628364, N=5060324, E=640652,
N=5070564, and E=632460, plus the untouched quarry keep box and track 263 trough fix),
and updates `building-foundations.json` and `bridge-decks.bin` under `areas/westbay/`.
Owns only the `height` key in `areas/westbay/manifest.json` so unrelated manifest keys
from other deltas survive install and rollback.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
TRACK263_RECEIPT = ROOT / 'tools/westbay-track263-delta/hashes.json'
PREDECESSOR_RECEIPTS: tuple[Path, ...] = ()
LATER_RECEIPTS: tuple[Path, ...] = ()

AREA_ID = 'westbay'
PACK = 'areas/westbay'
OWNED_MANIFEST_KEYS = ('height',)
TRACK263_FILES: tuple[str, ...] = (
    'areas/westbay/7/78_76.png',
    'areas/westbay/8/156_152.png',
)
_TRACK263_LOWER = frozenset(p.lower() for p in TRACK263_FILES)
_ALLOWED_COMPANIONS = frozenset({'building-foundations.json', 'bridge-decks.bin'})
_HEIGHT_TILE_RE = re.compile(r'^[78]/[0-9]+_[0-9]+\.png$')
_HEX64 = re.compile(r'^[0-9a-f]{64}$')
_BUILDING_AUDIT = None

_spec = importlib.util.spec_from_file_location('corridor_delta_base', ROOT / 'tools/corridor-delta/base.py')
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

sha = _base.sha
compact_json = _base.compact_json
pretty_json = _base.pretty_json
assert_safe_stage_output = _base.assert_safe_stage_output


def load_predecessor_receipts(paths: tuple[Path, ...] = PREDECESSOR_RECEIPTS) -> list[dict]:
    out = []
    for p in paths:
        if not p.is_file():
            raise ValueError(f'Missing required predecessor receipt: {p}')
        out.append(json.loads(p.read_text()))
    return out


def load_later_receipts(paths: tuple[Path, ...] = LATER_RECEIPTS) -> list[dict]:
    out = []
    for p in paths:
        if not p.is_file():
            raise ValueError(f'Missing configured later receipt: {p}')
        out.append(json.loads(p.read_text()))
    return out


def validate_track263_receipt(rec: dict, label: str = 'track 263 receipt') -> dict:
    if not isinstance(rec, dict) or rec.get('version') != 1 or isinstance(rec.get('version'), bool) or rec.get('area') != AREA_ID:
        raise ValueError(f'Invalid track 263 receipt schema: {label}')
    files = rec.get('files')
    if not isinstance(files, list) or not files:
        raise ValueError(f'Track 263 receipt has no files: {label}')
    seen = []
    for entry in files:
        if not isinstance(entry, dict):
            raise ValueError(f'Invalid track 263 file entry: {label}')
        rel = entry.get('file')
        digest = entry.get('sha256')
        _base._validate_rel_path(rel, PACK)
        if not isinstance(digest, str) or not _HEX64.fullmatch(digest):
            raise ValueError(f'Invalid track 263 sha256 in {rel}: {digest!r}')
        seen.append(rel)
    if len(seen) != len(set(seen)) or tuple(sorted(seen)) != tuple(sorted(TRACK263_FILES)):
        raise ValueError(
            f'Incomplete or unexpected track 263 receipt files ({seen!r}); expected exactly {list(TRACK263_FILES)!r}'
        )
    return rec


def load_track263_receipt(path: Path = TRACK263_RECEIPT) -> dict:
    if not path.is_file():
        raise ValueError(f'Missing required track 263 receipt: {path}')
    return validate_track263_receipt(json.loads(path.read_text()), str(path))


def _check_track263(baked: Path, track263: dict | None) -> list[str]:
    """Verify both installed westbay-track263-delta tiles match their committed after hashes."""
    if track263 is None:
        track263 = load_track263_receipt()
    else:
        validate_track263_receipt(track263)
    baked_root = baked.resolve()
    errors = []
    for entry in track263['files']:
        rel = entry['file']
        want_sha = entry['sha256']
        _base._assert_no_inner_symlinks(baked_root, rel)
        p = baked_root / rel
        if not p.exists():
            errors.append(f'track 263 {rel}: missing')
        elif not p.is_file():
            errors.append(f'track 263 {rel}: not a regular file')
        else:
            got_sha = sha(p.read_bytes())
            if got_sha != want_sha:
                errors.append(f'track 263 {rel}: sha256 mismatch (got {got_sha}, expected {want_sha})')
    return errors


def _load_building_audit():
    global _BUILDING_AUDIT
    if _BUILDING_AUDIT is None:
        spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _BUILDING_AUDIT = mod
    return _BUILDING_AUDIT


def verify_after_foundations(baked: Path, delta: Path, receipt: dict, *,
                             delta_bytes: dict[str, bytes] | None = None):
    """Verify after-state building-foundations.json against live buildings.json and staged terrain without writing."""
    validate_receipt(receipt)
    if delta_bytes is None:
        delta_bytes = verify_delta(delta, receipt)
    baked_root = baked.resolve()
    pack = receipt['pack']
    pack_dir = baked_root / pack
    manifest_rel = f'{pack}/manifest.json'
    _base._assert_no_inner_symlinks(baked_root, manifest_rel)
    manifest_path = baked_root / manifest_rel
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    live_m = json.loads(manifest_path.read_bytes())
    for k in receipt['manifestKeys']:
        if k in receipt['afterManifest']:
            live_m[k] = receipt['afterManifest'][k]
        else:
            live_m.pop(k, None)

    prefix = f'{pack}/'
    overlay = {'manifest.json': compact_json(live_m)}
    removed = set()
    for entry in receipt['files']:
        rel = entry['file']
        sub = rel[len(prefix):]
        if entry['sha256'] is not None:
            overlay[sub] = delta_bytes[rel]
        else:
            removed.add(sub)

    def has_file(sub: str) -> bool:
        if sub in overlay:
            return True
        if sub in removed:
            return False
        _base._assert_no_inner_symlinks(baked_root, f'{pack}/{sub}')
        return (pack_dir / sub).is_file()

    def read_bytes(sub: str) -> bytes:
        if sub in overlay:
            return overlay[sub]
        if sub in removed:
            raise FileNotFoundError(sub)
        _base._assert_no_inner_symlinks(baked_root, f'{pack}/{sub}')
        return (pack_dir / sub).read_bytes()

    overlay_lower = {k.lower() for k in overlay}
    removed_lower = {k.lower() for k in removed}
    ships_foundations = 'building-foundations.json' in overlay_lower
    b_decl = live_m.get('buildings')
    if b_decl is not None:
        if not isinstance(b_decl, dict) or b_decl.get('file') != 'buildings.json':
            raise ValueError(f'{AREA_ID}: manifest.buildings.file must be buildings.json, got {b_decl!r}')
    if ships_foundations:
        if not isinstance(b_decl, dict) or b_decl.get('file') != 'buildings.json':
            raise ValueError(f'{AREA_ID}: manifest.buildings must declare buildings.json when delta ships building-foundations.json')
        _base._assert_no_inner_symlinks(baked_root, f'{pack}/buildings.json')
        if not (pack_dir / 'buildings.json').is_file():
            raise ValueError(f'{AREA_ID}: missing live buildings.json required to verify building-foundations.json')
        if 'buildings.json' in overlay_lower or 'buildings.json' in removed_lower:
            raise ValueError(f'{AREA_ID}: corridor delta must not add, replace, or remove buildings.json')
    if not has_file('buildings.json'):
        if b_decl:
            raise ValueError(f'{AREA_ID}: manifest declares buildings but buildings.json is missing')
        return
    _load_building_audit().audit_pack(
        pack_dir,
        area=AREA_ID,
        verify=True,
        read_bytes=read_bytes,
        has_file=has_file,
    )


def _validate_westbay_path(rel: str):
    prefix = f'{PACK}/'
    if not rel.startswith(prefix):
        raise ValueError(f'Receipt path outside {PACK}: {rel!r}')
    sub = rel[len(prefix):]
    if rel.lower() in _TRACK263_LOWER:
        raise ValueError(f'Corridor receipt must not touch track 263 tile: {rel!r}')
    if sub not in _ALLOWED_COMPANIONS and not _HEIGHT_TILE_RE.fullmatch(sub):
        raise ValueError(f'Disallowed or non-canonical West Bay corridor path: {rel!r}')


def validate_receipt(receipt: dict):
    _base.validate_receipt(receipt, area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS)
    for entry in receipt['files']:
        _validate_westbay_path(entry['file'])


def make(before_baked: Path, after_baked: Path, output: Path, *,
         verify: bool = True, receipt_path: Path = RECEIPT,
         owned_manifest_keys: tuple[str, ...] = OWNED_MANIFEST_KEYS, issue: int | None = 1104) -> dict:
    before_r, after_r = before_baked.resolve(), after_baked.resolve()
    assert_safe_stage_output(output, before_r, after_r)
    before_files = _base._walk_pack(before_r / PACK)
    after_files = _base._walk_pack(after_r / PACK)
    for sub in sorted((before_files.keys() | after_files.keys()) - {'manifest.json'}):
        bp, ap = before_files.get(sub), after_files.get(sub)
        b_bytes = bp.read_bytes() if bp is not None else None
        a_bytes = ap.read_bytes() if ap is not None else None
        if b_bytes != a_bytes:
            _validate_westbay_path(f'{PACK}/{sub}')
    report = _base.make(
        before_baked, after_baked, output,
        area_id=AREA_ID, pack=PACK, owned_manifest_keys=owned_manifest_keys,
        verify=verify, receipt_path=receipt_path, issue=issue,
    )
    validate_receipt(report)
    return report


def land_state(baked: Path, receipt: dict, later: tuple[dict, ...] | list[dict] = (),
               predecessors: tuple[dict, ...] | list[dict] | None = None,
               track263: dict | None = None) -> tuple[str, list[str]]:
    validate_receipt(receipt)
    state, details = _base.land_state(
        baked, receipt, area_id=AREA_ID, pack=PACK,
        allowed_manifest_keys=OWNED_MANIFEST_KEYS, later=later,
        predecessors=load_predecessor_receipts() if predecessors is None else predecessors,
    )
    t263_errors = _check_track263(baked, track263)
    if t263_errors:
        return 'mixed', t263_errors if state != 'mixed' else (t263_errors + details)
    return state, details


def installed_receipt(baked: Path, receipt_path: Path = RECEIPT, *, require_pack: bool = False,
                      track263: dict | None = None) -> dict | None:
    baked = Path(baked)
    pack_dir = baked / PACK
    if not (pack_dir / 'manifest.json').is_file():
        if pack_dir.exists() or pack_dir.is_symlink():
            raise AssertionError(f'{AREA_ID} land folder exists without manifest.json: {pack_dir}')
        if require_pack and baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing {AREA_ID} pack in populated baked land root: {baked}')
        return None
    if not receipt_path.is_file():
        return None
    receipt = json.loads(receipt_path.read_text())
    state, details = land_state(
        baked, receipt, later=load_later_receipts(),
        predecessors=load_predecessor_receipts(), track263=track263,
    )
    if state == 'before':
        return None
    if state == 'after':
        return receipt
    raise AssertionError(f'Mixed or partial {AREA_ID} corridor delta state in {baked}: {details[:8]}')


def verify_delta(delta: Path, receipt: dict) -> dict[str, bytes]:
    validate_receipt(receipt)
    return _base.verify_delta(
        delta, receipt, area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
    )


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None,
            predecessors: tuple[dict, ...] | list[dict] | None = None,
            track263: dict | None = None) -> str:
    receipt = json.loads(receipt_path.read_text())
    delta_bytes = verify_delta(delta, receipt)
    _base._assert_no_symlink_path(baked)
    t263_errors = _check_track263(baked, track263)
    if t263_errors:
        raise ValueError(
            f'Refusing install: required predecessor westbay-track263-delta is not cleanly installed ({t263_errors[:4]})'
        )
    verify_after_foundations(baked, delta, receipt, delta_bytes=delta_bytes)
    return _base.install(
        delta, baked, receipt_path=receipt_path,
        area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
        later=load_later_receipts() if later is None else later,
        predecessors=load_predecessor_receipts() if predecessors is None else predecessors,
    )


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None,
             predecessors: tuple[dict, ...] | list[dict] | None = None,
             track263: dict | None = None) -> str:
    _base._assert_no_symlink_path(delta)
    _base._assert_no_symlink_path(baked)
    validate_receipt(json.loads(receipt_path.read_text()))
    t263_errors = _check_track263(baked, track263)
    if t263_errors:
        raise ValueError(
            f'Refusing rollback: required predecessor westbay-track263-delta is not cleanly installed ({t263_errors[:4]})'
        )
    return _base.rollback(
        delta, baked, receipt_path=receipt_path,
        area_id=AREA_ID, pack=PACK, allowed_manifest_keys=OWNED_MANIFEST_KEYS,
        later=load_later_receipts() if later is None else later,
        predecessors=load_predecessor_receipts() if predecessors is None else predecessors,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help=f'Stage changed {AREA_ID} files into a NEW folder')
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

    p_rollback = sub.add_parser('rollback', help='Restore backed-up before files and manifest keys')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        make(
            args.before, args.after, args.output,
            verify=not args.record, receipt_path=RECEIPT, issue=1104,
        )
    elif args.cmd == 'verify':
        receipt = json.loads(RECEIPT.read_text())
        delta_bytes = verify_delta(args.delta, receipt)
        print(f'PASS delta verified: {args.delta}')
        if args.baked is not None:
            state, details = land_state(
                args.baked, receipt, later=load_later_receipts(),
                predecessors=load_predecessor_receipts(),
            )
            print(f'land state: {state}')
            if state == 'mixed':
                raise SystemExit(f'FAIL mixed/unknown land: {details}')
            verify_after_foundations(args.baked, args.delta, receipt, delta_bytes=delta_bytes)
            print('PASS foundations verified against live buildings and staged terrain')
    elif args.cmd == 'install':
        install(args.delta, args.baked, receipt_path=RECEIPT)
    elif args.cmd == 'rollback':
        rollback(args.delta, args.baked, receipt_path=RECEIPT)


if __name__ == '__main__':
    main()
