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
MARKER_NAME = '.best-everywhere-delta-in-progress.json'
LATER_RECEIPTS: tuple[Path, ...] = (
    ROOT / 'tools/shore-road-delta/hashes.json',
    ROOT / 'tools/road-junction-delta/hashes.json',
    ROOT / 'tools/reeves-delta/hashes.json',
    ROOT / 'tools/granville-green-track-delta/hashes.json',
)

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
    _base._assert_no_symlink_path(delta)
    top_receipt_path = delta / 'hashes.json'
    _base._assert_no_symlink_path(top_receipt_path)
    if not top_receipt_path.is_file():
        raise ValueError(f'Missing hashes.json in delta folder: {delta}')
    if json.loads(top_receipt_path.read_text()) != receipt:
        raise ValueError(f'Delta hashes.json does not match committed receipt: {top_receipt_path}')
    out = {}
    for area_id, pack, keys in PACKS:
        out[area_id] = _base.verify_delta(
            delta / area_id, receipt['packs'][area_id],
            area_id=area_id, pack=pack, allowed_manifest_keys=keys,
        )
    return out


def _read_marker(baked: Path, receipt_sha: str) -> dict | None:
    marker = baked / MARKER_NAME
    if marker.is_symlink():
        raise ValueError(f'Refusing symlink at transaction marker: {marker}')
    if not marker.exists():
        return None
    if not marker.is_file():
        raise ValueError(f'Invalid transaction marker (not a regular file): {marker}')
    try:
        doc = json.loads(marker.read_bytes())
    except Exception as exc:
        raise ValueError(f'Corrupt transaction marker {marker}: {exc}') from exc
    if not isinstance(doc, dict) or doc.get('op') not in ('install', 'rollback') or doc.get('receiptSha256') != receipt_sha:
        raise ValueError(f'Foreign or incompatible transaction marker {marker}')
    return doc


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


def land_state(baked: Path, receipt: dict, later_by_area: dict[str, list[dict]] | None = None) -> tuple[str, list[str]]:
    validate_receipt(receipt)
    marker = baked / MARKER_NAME
    if marker.is_symlink() or marker.exists():
        return 'mixed', [f'{MARKER_NAME}: interrupted best-everywhere delta operation in progress']
    states = {}
    details = []
    for area_id, pack, keys in PACKS:
        later = later_by_area.get(area_id, []) if later_by_area is not None else ()
        st, errs = _base.land_state(
            baked, receipt['packs'][area_id],
            area_id=area_id, pack=pack, allowed_manifest_keys=keys, later=later,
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


def installed_pack_receipt(baked: Path, area_id: str, receipt_path: Path = RECEIPT) -> dict | None:
    """Return the sub-receipt for area_id ONLY when all six areas are cleanly installed; None on clean before or empty root; raise on partial/mixed."""
    baked = Path(baked)
    if not receipt_path.is_file():
        return None
    has_any_land = (
        (baked / MARKER_NAME).exists()
        or (baked / MARKER_NAME).is_symlink()
        or (baked / 'terrain').exists()
        or (baked / 'areas').exists()
    )
    if not has_any_land:
        return None
    receipt = load_receipt(receipt_path)
    later = {aid: load_later_receipts(aid) for aid, _, _ in PACKS} if receipt_path == RECEIPT else None
    state, details = land_state(baked, receipt, later_by_area=later)
    if state == 'before':
        return None
    if state == 'after':
        return receipt['packs'][area_id]
    raise AssertionError(f'Mixed or partial best-everywhere delta state in {baked}: {details[:8]}')


def _preflight_pack(delta_sub: Path, baked: Path, sub_receipt: dict, area_id: str, pack: str, keys: tuple[str, ...], op: str) -> tuple[str, bool]:
    """Validate symlinks, live file hashes, manifest keys, marker ownership, and backup paths for one pack without writing."""
    _base._assert_no_symlink_path(delta_sub)
    backup_root = delta_sub / 'before'
    _base._assert_no_symlink_path(backup_root)
    if backup_root.exists() and not backup_root.is_dir():
        raise ValueError(f'{area_id}: backup root is not a directory: {backup_root}')
    manifest_rel = f'{pack}/manifest.json'
    _base._assert_no_inner_symlinks(baked.resolve(), manifest_rel)
    manifest_path = baked / manifest_rel
    if not manifest_path.is_file():
        raise ValueError(f'{area_id}: missing live manifest {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
    m_state, m_details = _base._manifest_state(manifest, sub_receipt)
    if m_state == 'mixed':
        raise ValueError(f'{area_id}: unknown or mixed live manifest keys: {m_details}')
    pack_marker = baked / pack / _base.MARKER_NAME
    if pack_marker.is_symlink():
        raise ValueError(f'{area_id}: symlink at per-pack marker {pack_marker}')
    has_pack_marker, pack_marker_data = _base._read_marker(baked.resolve(), pack)
    if has_pack_marker:
        if pack_marker_data is None or pack_marker_data.get('receiptSha') != _base._receipt_id(sub_receipt):
            raise ValueError(f'{area_id}: foreign or corrupt per-pack marker {pack_marker}')

    file_states = set()
    for entry in sub_receipt['files']:
        rel = entry['file']
        target = baked / rel
        backup = backup_root / rel
        _base._assert_no_inner_symlinks(baked.resolve(), rel)
        _base._assert_no_symlink_path(backup)
        # Ensure no existing ancestor under backup_root is a non-directory file that would fail mkdir during install.
        cur = backup_root
        for part in Path(rel).parent.parts:
            cur = cur / part
            if cur.exists() and not cur.is_dir():
                raise ValueError(f'{area_id}: backup parent path is not a directory: {cur}')
        b_sha = entry['before']
        a_sha = entry['sha256']
        if not target.is_file():
            raise ValueError(f'{area_id}: missing or non-regular live file {target}')
        digest = sha(target.read_bytes())
        if digest == b_sha:
            st = 'before'
        elif digest == a_sha:
            st = 'after'
        else:
            raise ValueError(f'{area_id}: unknown live bytes in {rel}: {digest}')
        file_states.add(st)

        if backup.exists():
            if not backup.is_file() or sha(backup.read_bytes()) != b_sha:
                raise ValueError(f'{area_id}: existing backup has wrong hash: {backup}')
            has_backup = True
        else:
            has_backup = False

        if st == 'after' and not has_backup:
            raise ValueError(f'{area_id}: missing backup for {op} of {rel}: {backup}')

    if m_state in ('before', 'neutral') and file_states == {'before'} and not has_pack_marker:
        return 'before', False
    if m_state in ('after', 'neutral') and file_states == {'after'} and not has_pack_marker:
        return 'after', False
    return 'partial', has_pack_marker


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    _base._assert_no_symlink_path(delta)
    _base._assert_no_symlink_path(baked)
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    receipt_sha = sha(pretty_json(receipt))
    marker = _read_marker(baked, receipt_sha)

    pack_states = {}
    for area_id, pack, keys in PACKS:
        pack_states[area_id] = _preflight_pack(delta / area_id, baked, receipt['packs'][area_id], area_id, pack, keys, 'install')

    states_only = {st for st, _ in pack_states.values()}
    if marker is None:
        if states_only == {'after'}:
            return 'already-installed'
        if states_only != {'before'}:
            summary = [f'{aid}={st}' for aid, (st, _) in pack_states.items()]
            raise ValueError(f'Refusing install on mixed/unknown land state without recovery marker: {summary}')

    marker_path = baked / MARKER_NAME
    _base._atomic_write(marker_path, compact_json({'op': 'install', 'receiptSha256': receipt_sha}))
    with tempfile.TemporaryDirectory(prefix='mmm-be-receipt-') as tmp:
        for area_id, pack, keys in PACKS:
            rp = Path(tmp) / f'{area_id}.json'
            rp.write_bytes(pretty_json(receipt['packs'][area_id]))
            _base.install(
                delta / area_id, baked, receipt_path=rp,
                area_id=area_id, pack=pack, allowed_manifest_keys=keys,
            )
    if marker_path.exists():
        marker_path.unlink()
    final_state, final_details = land_state(baked, receipt)
    if final_state != 'after':
        raise ValueError(f'Post-install verification failed ({final_state}): {final_details}')
    return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT) -> str:
    _base._assert_no_symlink_path(delta)
    _base._assert_no_symlink_path(baked)
    receipt = load_receipt(receipt_path)
    verify_delta(delta, receipt)
    receipt_sha = sha(pretty_json(receipt))
    marker = _read_marker(baked, receipt_sha)

    pack_states = {}
    for area_id, pack, keys in PACKS:
        pack_states[area_id] = _preflight_pack(delta / area_id, baked, receipt['packs'][area_id], area_id, pack, keys, 'rollback')

    states_only = {st for st, _ in pack_states.values()}
    if marker is None:
        if states_only == {'before'}:
            return 'already-before'
        if states_only != {'after'}:
            summary = [f'{aid}={st}' for aid, (st, _) in pack_states.items()]
            raise ValueError(f'Refusing rollback on mixed/unknown land state without recovery marker: {summary}')

    marker_path = baked / MARKER_NAME
    _base._atomic_write(marker_path, compact_json({'op': 'rollback', 'receiptSha256': receipt_sha}))
    with tempfile.TemporaryDirectory(prefix='mmm-be-receipt-') as tmp:
        for area_id, pack, keys in reversed(PACKS):
            rp = Path(tmp) / f'{area_id}.json'
            rp.write_bytes(pretty_json(receipt['packs'][area_id]))
            _base.rollback(
                delta / area_id, baked, receipt_path=rp,
                area_id=area_id, pack=pack, allowed_manifest_keys=keys,
            )
    if marker_path.exists():
        marker_path.unlink()
    final_state, final_details = land_state(baked, receipt)
    if final_state != 'before':
        raise ValueError(f'Post-rollback verification failed ({final_state}): {final_details}')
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
            later = {aid: load_later_receipts(aid) for aid, _, _ in PACKS}
            st, details = land_state(args.baked, receipt, later_by_area=later)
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
