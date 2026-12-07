#!/usr/bin/env python3
"""Shared engine for corridor-shaping land deltas (make, verify, install, rollback).

Stages only changed/added/removed files under a single area pack and updates manifest.json
by owned keys only so unrelated manifest keys from other deltas survive install and rollback.
Never writes inside data/baked or data/site during make, and refuses symlinked write paths.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
_DARWIN_SYSTEM_SYMLINKS = {Path('/tmp'), Path('/var'), Path('/etc')}
_HEX64 = re.compile(r'^[0-9a-f]{64}$')
MARKER_NAME = '.corridor-delta-in-progress.json'
_RESERVED_PACK_FILES = frozenset({'manifest.json', 'manifest-patch.json', MARKER_NAME})
_ABSENT = object()


def _receipt_id(receipt: dict) -> str:
    return sha(json.dumps(receipt, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8'))


def _read_marker(baked_root: Path, pack: str) -> tuple[bool, dict | None]:
    rel = f'{pack}/{MARKER_NAME}'
    _assert_no_inner_symlinks(baked_root, rel)
    p = baked_root / rel
    if not p.exists():
        return False, None
    if not p.is_file():
        return True, None
    try:
        data = json.loads(p.read_bytes())
    except Exception:
        return True, None
    if not isinstance(data, dict) or not isinstance(data.get('receiptSha'), str):
        return True, None
    return True, data


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compact_json(value) -> bytes:
    return (json.dumps(value, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def pretty_json(value) -> bytes:
    return (json.dumps(value, indent=2, allow_nan=False) + '\n').encode('utf-8')


def _is_system_symlink(path: Path) -> bool:
    return sys.platform == 'darwin' and path in _DARWIN_SYSTEM_SYMLINKS


def _assert_no_symlink_path(path: Path):
    """Refuse if path contains '..' or if path or any ancestor directory is a symlink."""
    if '..' in path.parts:
        raise ValueError(f'Refusing parent-directory component in path: {path}')
    base = Path(os.path.abspath(os.getcwd())) if not path.is_absolute() else Path(path.anchor)
    parts = list(base.parts[1:]) + [p for p in path.parts if p not in ('', path.anchor, '.')]
    cur = Path(base.anchor)
    for part in parts:
        cur = cur / part
        if cur.is_symlink() and not _is_system_symlink(cur):
            raise ValueError(f'Refusing to traverse or replace symlink: {cur}')


def _assert_no_inner_symlinks(root_resolved: Path, rel: str):
    """Allow an outer data/ symlink for read-only verification, but refuse any symlink inside the resolved bake root."""
    cur = root_resolved
    for part in PurePosixPath(rel).parts:
        cur = cur / part
        if cur.is_symlink():
            raise ValueError(f'Refusing symlink inside baked land root: {cur}')


def _existing_ancestors(path: Path) -> list[Path]:
    cur = path.resolve()
    found = []
    while True:
        if cur.exists():
            found.append(cur)
        parent = cur.parent
        if parent == cur:
            break
        cur = parent
    return found


def _git_primary_root(start: Path) -> Path | None:
    try:
        out = subprocess.check_output(
            ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'],
            cwd=str(start), text=True, stderr=subprocess.DEVNULL,
        ).strip()
        return Path(out).resolve().parent
    except Exception:
        return None


def assert_safe_stage_output(output: Path, *sources: Path):
    """Refuse existing folders, symlinked output ancestors, source overlap, or any data/baked or data/site destination."""
    _assert_no_symlink_path(output)
    if output.exists() or output.is_symlink():
        raise ValueError(f'Stage output already exists; pass a new folder: {output}')
    out_r = output.resolve()
    out_ancestors = _existing_ancestors(out_r)
    for source in sources:
        src_r = source.resolve()
        if out_r == src_r or out_r.is_relative_to(src_r) or src_r.is_relative_to(out_r):
            raise ValueError(f'Stage output must be separate from source land: {output}')
        for anc in out_ancestors:
            if src_r.exists() and os.path.samefile(anc, src_r):
                raise ValueError(f'Stage output must be separate from source land: {output}')
    protected_bases = [b for b in (ROOT, _git_primary_root(ROOT)) if b is not None]
    for forbidden_name in ('baked', 'site'):
        for base in protected_bases:
            live_dir = base / 'data' / forbidden_name
            if live_dir.exists():
                for anc in out_ancestors:
                    if os.path.samefile(anc, live_dir):
                        raise ValueError(f'Stage output must stay outside data/{forbidden_name}: {output}')
        for i, part in enumerate(out_r.parts):
            if part.lower() == 'data' and i + 1 < len(out_r.parts) and out_r.parts[i + 1].lower() == forbidden_name:
                raise ValueError(f'Stage output must stay outside data/{forbidden_name}: {output}')


def _atomic_write(target: Path, data: bytes):
    _assert_no_symlink_path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    mode = (target.stat().st_mode & 0o777) if target.exists() else 0o644
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{target.name}.tmp-', dir=str(target.parent))
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, target)
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise


def _validate_rel_path(rel: str, pack: str):
    if not isinstance(rel, str) or not rel or '\\' in rel or rel.startswith('/') or rel.endswith('/'):
        raise ValueError(f'Invalid receipt file path: {rel!r}')
    prefix = f'{pack}/'
    if not rel.startswith(prefix):
        raise ValueError(f'Receipt path outside {pack}: {rel!r}')
    parts = rel.split('/')
    if any(p in ('', '.', '..') for p in parts):
        raise ValueError(f'Non-canonical receipt path: {rel!r}')
    if PurePosixPath(rel).as_posix() != rel:
        raise ValueError(f'Non-canonical receipt path: {rel!r}')
    sub = rel[len(prefix):].lower()
    if sub in _RESERVED_PACK_FILES:
        raise ValueError(f'Receipt files list must not contain reserved manifest file: {rel!r}')


def validate_receipt(receipt: dict, *, area_id: str, pack: str, allowed_manifest_keys: tuple[str, ...]):
    """Validate receipt schema, canonical case-unique paths under pack, owned manifest keys, mid bindings, hex digests, and exact counts."""
    if not isinstance(receipt, dict):
        raise ValueError('Receipt must be a JSON object')
    version = receipt.get('version')
    if version != 1 or isinstance(version, bool):
        raise ValueError(f'Invalid receipt version (expected 1): {version!r}')
    if receipt.get('area') != area_id:
        raise ValueError(f'Invalid receipt area (expected {area_id!r}): {receipt.get("area")!r}')
    if receipt.get('pack') != pack:
        raise ValueError(f'Invalid receipt pack (expected {pack!r}): {receipt.get("pack")!r}')
    keys = receipt.get('manifestKeys')
    if not isinstance(keys, list) or not keys or len(keys) != len(set(keys)) or not all(isinstance(k, str) and k for k in keys):
        raise ValueError(f'Invalid receipt manifestKeys: {keys!r}')
    unowned_keys = sorted(set(keys) - set(allowed_manifest_keys))
    if unowned_keys:
        raise ValueError(f'Manifest keys outside declared ownership: {unowned_keys}')
    if not isinstance(receipt.get('beforeManifest'), dict) or not isinstance(receipt.get('afterManifest'), dict):
        raise ValueError('Receipt missing beforeManifest or afterManifest')
    for mid_field, snap_field in (('beforeMid', 'beforeManifest'), ('afterMid', 'afterManifest')):
        mv = receipt.get(mid_field)
        if not isinstance(mv, list) or len(mv) != 4 or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in mv):
            raise ValueError(f'Invalid receipt {mid_field}: {mv!r}')
        snap = receipt[snap_field]
        if 'mid' in keys or 'mid' in snap:
            if snap.get('mid') != mv:
                raise ValueError(f'Receipt {mid_field} {mv!r} does not match {snap_field}.mid {snap.get("mid")!r}')
    if 'mid' not in keys and receipt['beforeMid'] != receipt['afterMid']:
        raise ValueError(
            f'Receipt declares mid change ({receipt["beforeMid"]!r} -> {receipt["afterMid"]!r}) '
            'without owning mid in manifestKeys'
        )
    extra_keys = (set(receipt['beforeManifest']) | set(receipt['afterManifest'])) - set(keys)
    if extra_keys:
        raise ValueError(f'Manifest keys outside manifestKeys: {sorted(extra_keys)}')

    files = receipt.get('files')
    if not isinstance(files, list):
        raise ValueError('Receipt files must be a list')
    seen_lower = set()
    replaced = added = removed = total_bytes = 0
    for entry in files:
        if not isinstance(entry, dict):
            raise ValueError(f'Invalid receipt file entry: {entry!r}')
        rel = entry.get('file')
        _validate_rel_path(rel, pack)
        key_lower = rel.lower()
        if key_lower in seen_lower:
            raise ValueError(f'Duplicate or case-colliding receipt path: {rel!r}')
        seen_lower.add(key_lower)
        if 'before' not in entry or 'sha256' not in entry:
            raise ValueError(f'Receipt entry must explicitly include before and sha256 keys: {rel}')
        b_sha = entry['before']
        a_sha = entry['sha256']
        nbytes = entry.get('bytes')
        if b_sha is None and a_sha is None:
            raise ValueError(f'Receipt entry has neither before nor sha256: {rel}')
        if b_sha is not None and (not isinstance(b_sha, str) or not _HEX64.fullmatch(b_sha)):
            raise ValueError(f'Invalid before digest in {rel}: {b_sha!r}')
        if a_sha is not None and (not isinstance(a_sha, str) or not _HEX64.fullmatch(a_sha)):
            raise ValueError(f'Invalid sha256 digest in {rel}: {a_sha!r}')
        if b_sha == a_sha:
            raise ValueError(f'No-op receipt entry: {rel}')
        if not isinstance(nbytes, int) or isinstance(nbytes, bool):
            raise ValueError(f'Invalid bytes in {rel}: {nbytes!r}')
        if a_sha is None:
            if nbytes != 0:
                raise ValueError(f'Removed file must have bytes=0: {rel}')
            removed += 1
        else:
            if nbytes <= 0:
                raise ValueError(f'Added/replaced file must have bytes>0: {rel}')
            total_bytes += nbytes
            if b_sha is None:
                added += 1
            else:
                replaced += 1

    counts = receipt.get('counts')
    expected_counts = dict(
        replaced=replaced,
        added=added,
        removed=removed,
        totalFiles=len(files),
        totalBytes=total_bytes,
    )
    if counts != expected_counts:
        raise ValueError(f'Inconsistent receipt counts: got {counts}, expected {expected_counts}')


def _walk_pack(pack_dir: Path) -> dict[str, Path]:
    _assert_no_symlink_path(pack_dir)
    if not pack_dir.is_dir():
        raise ValueError(f'Missing area folder: {pack_dir}')
    marker = pack_dir / MARKER_NAME
    if marker.exists() or marker.is_symlink():
        raise ValueError(f'Refusing source pack with interrupted delta marker: {marker}')
    out = {}
    for root_str, dirs, files in os.walk(pack_dir, followlinks=False):
        root_p = Path(root_str)
        kept_dirs = []
        for d in sorted(dirs):
            dp = root_p / d
            if dp.is_symlink():
                raise ValueError(f'Refusing symlink in source pack: {dp}')
            if d.startswith('.'):
                continue
            kept_dirs.append(d)
        dirs[:] = kept_dirs
        for name in sorted(files):
            fp = root_p / name
            if fp.is_symlink():
                raise ValueError(f'Refusing symlink in source pack: {fp}')
            if name.startswith('.'):
                continue
            if fp.is_file():
                out[fp.relative_to(pack_dir).as_posix()] = fp
    return out


def make(before_baked: Path, after_baked: Path, output: Path, *,
         area_id: str, pack: str, owned_manifest_keys: tuple[str, ...],
         verify: bool = True, receipt_path: Path | None = None,
         issue: int | None = 1556, validate=None) -> dict:
    """Stage changed/added/removed files under pack into a NEW folder outside data/baked and data/site."""
    before_baked, after_baked = before_baked.resolve(), after_baked.resolve()
    assert_safe_stage_output(output, before_baked, after_baked)

    before_pack = before_baked / pack
    after_pack = after_baked / pack
    before_files = _walk_pack(before_pack)
    after_files = _walk_pack(after_pack)

    if 'manifest.json' not in before_files or 'manifest.json' not in after_files:
        raise ValueError(f'Both before and after land must contain {pack}/manifest.json')

    bm = json.loads(before_files['manifest.json'].read_bytes())
    am = json.loads(after_files['manifest.json'].read_bytes())
    unowned_diffs = sorted(k for k in (bm.keys() | am.keys())
                           if k not in owned_manifest_keys and bm.get(k) != am.get(k))
    if unowned_diffs:
        raise ValueError(f'Unexpected manifest changes outside owned keys: {unowned_diffs}')

    before_manifest = {k: bm[k] for k in owned_manifest_keys if k in bm}
    after_manifest = {k: am[k] for k in owned_manifest_keys if k in am}

    entries = []
    staged_payloads = []
    replaced_count = added_count = removed_count = total_bytes = 0

    for rel in sorted((before_files.keys() | after_files.keys()) - {'manifest.json'}):
        full_rel = f'{pack}/{rel}'
        b_path = before_files.get(rel)
        a_path = after_files.get(rel)
        b_bytes = b_path.read_bytes() if b_path is not None else None
        a_bytes = a_path.read_bytes() if a_path is not None else None
        if b_bytes == a_bytes:
            continue
        if a_bytes is not None:
            staged_payloads.append((full_rel, a_bytes))
            total_bytes += len(a_bytes)
            if b_bytes is None:
                added_count += 1
            else:
                replaced_count += 1
            entries.append(dict(
                file=full_rel,
                before=sha(b_bytes) if b_bytes is not None else None,
                sha256=sha(a_bytes),
                bytes=len(a_bytes),
            ))
        else:
            removed_count += 1
            entries.append(dict(
                file=full_rel,
                before=sha(b_bytes),
                sha256=None,
                bytes=0,
            ))

    report = dict(
        version=1,
        area=area_id,
        pack=pack,
        beforeMid=bm['mid'],
        afterMid=am['mid'],
        manifestKeys=list(owned_manifest_keys),
        beforeManifest=before_manifest,
        afterManifest=after_manifest,
        counts=dict(
            replaced=replaced_count,
            added=added_count,
            removed=removed_count,
            totalFiles=len(entries),
            totalBytes=total_bytes,
        ),
        files=entries,
    )
    if issue is not None:
        report = {'version': 1, 'issue': issue, **{k: v for k, v in report.items() if k != 'version'}}

    validate_receipt(report, area_id=area_id, pack=pack, allowed_manifest_keys=owned_manifest_keys)
    if validate is not None:
        validate(report)

    output.mkdir(parents=True)
    for full_rel, a_bytes in staged_payloads:
        dest = output / full_rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(a_bytes)

    manifest_patch_path = output / pack / 'manifest-patch.json'
    manifest_patch_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_patch_path.write_bytes(compact_json(after_manifest))
    (output / 'hashes.json').write_bytes(pretty_json(report))

    if verify:
        if receipt_path is None:
            raise ValueError('verify=True requires receipt_path')
        committed = json.loads(receipt_path.read_text())
        if report != committed:
            raise ValueError('STALE RECEIPT: generated delta differs from committed hashes.json; do not install')

    print(f'{len(entries)} files ({replaced_count} replaced, {added_count} added, {removed_count} removed), '
          f'{total_bytes:,} bytes in {output}')
    return report


def _manifest_state(manifest: dict, receipt: dict) -> tuple[str, list[str]]:
    before_m = receipt['beforeManifest']
    after_m = receipt['afterManifest']
    keys = receipt['manifestKeys']
    states = set()
    details = []
    if 'mid' not in keys:
        live_mid = manifest.get('mid')
        b_mid = receipt.get('beforeMid')
        a_mid = receipt.get('afterMid')
        if b_mid == a_mid:
            if live_mid != b_mid:
                return 'mixed', [f'manifest.json[mid]: expected {b_mid}, got {live_mid}']
        else:
            if live_mid == b_mid:
                states.add('before')
            elif live_mid == a_mid:
                states.add('after')
            else:
                states.add('unknown')
                details.append(f'manifest.json[mid]: unknown value {live_mid}')
    for k in keys:
        has_k = k in manifest
        val = manifest.get(k)
        b_has = k in before_m
        a_has = k in after_m
        is_before = (has_k == b_has) and (not b_has or val == before_m[k])
        is_after = (has_k == a_has) and (not a_has or val == after_m[k])
        if is_before and is_after:
            continue
        elif is_before:
            states.add('before')
        elif is_after:
            states.add('after')
        else:
            states.add('unknown')
            details.append(f'manifest.json[{k}]: unknown value')
    if not states:
        return 'neutral', []
    if states == {'before'}:
        return 'before', []
    if states == {'after'}:
        return 'after', []
    return 'mixed', details or [f'manifest.json: mixed keys ({sorted(states)})']


def _virtual_receipt_state(v_manifest: dict, v_files: dict[str, str | None], receipt: dict) -> tuple[str, list[str]]:
    m_state, m_details = _manifest_state(v_manifest, receipt)
    seen = set() if m_state == 'neutral' else {m_state}
    details = list(m_details)

    for entry in receipt['files']:
        rel = entry['file']
        digest = v_files.get(rel)
        b_sha = entry['before']
        a_sha = entry['sha256']
        if digest is None:
            if b_sha is None:
                seen.add('before')
            elif a_sha is None:
                seen.add('after')
            else:
                seen.add('unknown')
                details.append(f'{rel}: missing')
            continue
        if b_sha is not None and digest == b_sha:
            seen.add('before')
        elif a_sha is not None and digest == a_sha:
            seen.add('after')
        else:
            seen.add('unknown')
            details.append(f'{rel}: unknown sha256 {digest}')

    if seen == {'before'}:
        return 'before', []
    if seen == {'after'}:
        return 'after', []
    if not details:
        details = [f'mixed states: {sorted(seen)}']
    return 'mixed', details


def _build_chain_prefixes(chain: list[dict]) -> list[tuple[dict, dict[str, str | None]]]:
    s0_manifest: dict = {}
    s0_files: dict[str, str | None] = {}
    for rec in reversed(chain):
        bm = rec['beforeManifest']
        for k in rec['manifestKeys']:
            s0_manifest[k] = bm[k] if k in bm else _ABSENT
        if 'mid' not in rec['manifestKeys']:
            s0_manifest['mid'] = rec['beforeMid']
        for entry in rec['files']:
            s0_files[entry['file']] = entry['before']

    prefixes: list[tuple[dict, dict[str, str | None]]] = [(dict(s0_manifest), dict(s0_files))]
    cur_m = dict(s0_manifest)
    cur_f = dict(s0_files)
    for idx, rec in enumerate(chain):
        bm, am = rec['beforeManifest'], rec['afterManifest']
        if 'mid' not in rec['manifestKeys']:
            if cur_m.get('mid', _ABSENT) != rec['beforeMid']:
                raise ValueError(f'Chain step {idx} mid before {rec["beforeMid"]!r} != expected {cur_m.get("mid")!r}')
        for k in rec['manifestKeys']:
            want_b = bm[k] if k in bm else _ABSENT
            if cur_m.get(k, _ABSENT) != want_b:
                raise ValueError(f'Chain step {idx} manifest[{k}] before mismatch')
            cur_m[k] = am[k] if k in am else _ABSENT
        for entry in rec['files']:
            rel = entry['file']
            if cur_f.get(rel) != entry['before']:
                raise ValueError(f'Chain step {idx} file {rel} before mismatch')
            cur_f[rel] = entry['sha256']
        prefixes.append((dict(cur_m), dict(cur_f)))
    return prefixes


def _matches_prefix(disk_manifest: dict, disk_files: dict[str, str | None], exp_m: dict, exp_f: dict[str, str | None]) -> bool:
    for k, want in exp_m.items():
        if want is _ABSENT:
            if k in disk_manifest:
                return False
        elif k not in disk_manifest or disk_manifest[k] != want:
            return False
    for rel, want_sha in exp_f.items():
        if disk_files.get(rel) != want_sha:
            return False
    return True


def _check_predecessors(baked_root: Path, disk_manifest: dict, receipt: dict, *,
                        area_id: str, pack: str,
                        later: tuple[dict, ...] | list[dict],
                        predecessors: tuple[dict, ...] | list[dict]) -> list[str]:
    """Verify required predecessor deltas are cleanly installed on disk (files and manifest keys)."""
    if not predecessors:
        return []
    chain = [receipt, *later]
    chain_files = {e['file'] for rec in chain for e in rec['files']}
    chain_keys = {k for rec in chain for k in rec['manifestKeys']}
    own_by_file = {e['file']: e for e in receipt['files']}
    errors = []
    for pred in predecessors:
        if pred.get('pack') != receipt['pack']:
            raise ValueError(f'Predecessor receipt pack mismatch: {pred.get("pack")!r} != {receipt["pack"]!r}')
        pred_keys = tuple(pred.get('manifestKeys', ()))
        validate_receipt(pred, area_id=area_id, pack=pack, allowed_manifest_keys=pred_keys)
        pred_after_m = pred['afterManifest']
        for pk in pred_keys:
            want_m = pred_after_m[pk] if pk in pred_after_m else _ABSENT
            if pk in receipt['manifestKeys']:
                rec_b = receipt['beforeManifest'][pk] if pk in receipt['beforeManifest'] else _ABSENT
                if rec_b != want_m:
                    errors.append(f'predecessor manifest[{pk}] does not chain to receipt beforeManifest')
            if pk not in chain_keys:
                cur_m = disk_manifest[pk] if pk in disk_manifest else _ABSENT
                if cur_m != want_m:
                    errors.append(f'predecessor manifest[{pk}] mismatch on disk')
        for pe in pred['files']:
            rel = pe['file']
            want_sha = pe['sha256']
            if rel in own_by_file and own_by_file[rel]['before'] != want_sha:
                errors.append(f'predecessor {rel} does not chain to receipt before sha256')
            if rel not in chain_files:
                _assert_no_inner_symlinks(baked_root, rel)
                p = baked_root / rel
                if not p.exists():
                    cur_sha = None
                elif not p.is_file():
                    errors.append(f'predecessor {rel}: not a regular file')
                    continue
                else:
                    cur_sha = sha(p.read_bytes())
                if cur_sha != want_sha:
                    errors.append(f'predecessor {rel} sha256 mismatch on disk: got {cur_sha}, expected {want_sha}')
    return errors


def land_state(baked: Path, receipt: dict, *, area_id: str, pack: str,
               allowed_manifest_keys: tuple[str, ...],
               later: tuple[dict, ...] | list[dict] = (),
               predecessors: tuple[dict, ...] | list[dict] = ()) -> tuple[str, list[str]]:
    """Return ('before' | 'after' | 'mixed', details) for pack in baked."""
    validate_receipt(receipt, area_id=area_id, pack=pack, allowed_manifest_keys=allowed_manifest_keys)
    for later_rec in later:
        if later_rec.get('pack') != receipt['pack']:
            raise ValueError(f'Later receipt pack mismatch: {later_rec.get("pack")!r} != {receipt["pack"]!r}')
        later_keys = tuple(later_rec.get('manifestKeys', ()))
        validate_receipt(later_rec, area_id=area_id, pack=pack, allowed_manifest_keys=later_keys)

    baked_root = baked.resolve()
    manifest_rel = f"{receipt['pack']}/manifest.json"
    _assert_no_inner_symlinks(baked_root, manifest_rel)
    manifest_path = baked_root / manifest_rel
    if not manifest_path.is_file():
        return 'mixed', [f'missing {manifest_path}']
    has_marker, _ = _read_marker(baked_root, receipt['pack'])
    if has_marker:
        return 'mixed', [f"{receipt['pack']}/{MARKER_NAME}: interrupted delta operation in progress"]
    disk_manifest = json.loads(manifest_path.read_bytes())

    pred_errors = _check_predecessors(
        baked_root, disk_manifest, receipt,
        area_id=area_id, pack=pack, later=later, predecessors=predecessors,
    )
    if pred_errors:
        return 'mixed', pred_errors

    chain = [receipt, *later]
    all_rels = {e['file'] for rec in chain for e in rec['files']}

    disk_files: dict[str, str | None] = {}
    for rel in sorted(all_rels):
        _assert_no_inner_symlinks(baked_root, rel)
        p = baked_root / rel
        if not p.exists():
            disk_files[rel] = None
        elif not p.is_file():
            return 'mixed', [f'{rel}: not a regular file']
        else:
            disk_files[rel] = sha(p.read_bytes())

    if not later:
        return _virtual_receipt_state(disk_manifest, disk_files, receipt)

    prefixes = _build_chain_prefixes(chain)
    for k, (exp_m, exp_f) in enumerate(prefixes):
        if _matches_prefix(disk_manifest, disk_files, exp_m, exp_f):
            return ('before', []) if k == 0 else ('after', [])
    _, base_details = _virtual_receipt_state(disk_manifest, disk_files, receipt)
    return 'mixed', base_details or ['land state does not match any valid chronological prefix in receipt chain']


def installed_receipt(baked: Path, receipt_path: Path, *, area_id: str, pack: str,
                      allowed_manifest_keys: tuple[str, ...],
                      later: tuple[dict, ...] | list[dict] = (),
                      predecessors: tuple[dict, ...] | list[dict] = (),
                      require_pack: bool = False) -> dict | None:
    baked = Path(baked)
    pack_dir = baked / pack
    if not (pack_dir / 'manifest.json').is_file():
        if pack_dir.exists() or pack_dir.is_symlink():
            raise AssertionError(f'{area_id} land folder exists without manifest.json: {pack_dir}')
        if require_pack and baked.exists() and ((baked / 'terrain').exists() or (baked / 'areas').exists()):
            raise AssertionError(f'Missing {area_id} pack in populated baked land root: {baked}')
        return None
    if not receipt_path.is_file():
        return None
    receipt = json.loads(receipt_path.read_text())
    state, details = land_state(
        baked, receipt, area_id=area_id, pack=pack,
        allowed_manifest_keys=allowed_manifest_keys, later=later, predecessors=predecessors,
    )
    if state == 'before':
        return None
    if state == 'after':
        return receipt
    raise AssertionError(f'Mixed or partial {area_id} corridor delta state in {baked}: {details[:8]}')


def verify_delta(delta: Path, receipt: dict, *, area_id: str, pack: str,
                 allowed_manifest_keys: tuple[str, ...]) -> dict[str, bytes]:
    validate_receipt(receipt, area_id=area_id, pack=pack, allowed_manifest_keys=allowed_manifest_keys)
    _assert_no_symlink_path(delta)
    staged_receipt_path = delta / 'hashes.json'
    _assert_no_symlink_path(staged_receipt_path)
    if not staged_receipt_path.is_file():
        raise ValueError(f'Missing hashes.json in delta folder: {delta}')
    staged_receipt = json.loads(staged_receipt_path.read_text())
    if staged_receipt != receipt:
        raise ValueError('Delta hashes.json does not match committed receipt')

    mp_path = delta / receipt['pack'] / 'manifest-patch.json'
    _assert_no_symlink_path(mp_path)
    if not mp_path.is_file() or json.loads(mp_path.read_bytes()) != receipt['afterManifest']:
        raise ValueError(f'Delta manifest-patch.json missing or tampered: {mp_path}')

    delta_bytes = {}
    for entry in receipt['files']:
        rel = entry['file']
        if entry['sha256'] is None:
            continue
        p = delta / rel
        _assert_no_symlink_path(p)
        if not p.is_file():
            raise ValueError(f'Missing delta file: {p}')
        raw = p.read_bytes()
        if sha(raw) != entry['sha256'] or len(raw) != entry['bytes']:
            raise ValueError(f'Tampered delta file {rel}: sha256 {sha(raw)} bytes {len(raw)}')
        delta_bytes[rel] = raw
    return delta_bytes


def _assert_no_installed_later(baked: Path, receipt: dict, *, area_id: str, pack: str,
                               allowed_manifest_keys: tuple[str, ...],
                               later: tuple[dict, ...] | list[dict], op: str):
    """Refuse install/rollback when another delta is in progress or any successor delta is installed/partial."""
    baked_root = baked.resolve()
    pack_dir = baked_root / receipt['pack']
    own_interrupted = False
    if pack_dir.is_dir():
        has_marker, marker_data = _read_marker(baked_root, receipt['pack'])
        if has_marker:
            if marker_data is None or marker_data.get('receiptSha') != _receipt_id(receipt):
                raise ValueError(
                    f'Refusing {op} while another delta operation is in progress ({receipt["pack"]}/{MARKER_NAME}); '
                    'finish or roll back that delta first'
                )
            own_interrupted = True
    if not later:
        return
    chain = [receipt, *later]
    for later_rec in later:
        if later_rec.get('pack') != receipt['pack']:
            raise ValueError(f'Later receipt pack mismatch: {later_rec.get("pack")!r} != {receipt["pack"]!r}')
        validate_receipt(later_rec, area_id=area_id, pack=pack, allowed_manifest_keys=tuple(later_rec.get('manifestKeys', ())))
    manifest_rel = f"{receipt['pack']}/manifest.json"
    _assert_no_inner_symlinks(baked_root, manifest_rel)
    manifest_path = baked_root / manifest_rel
    if not manifest_path.is_file():
        return
    disk_manifest = json.loads(manifest_path.read_bytes())
    all_rels = {e['file'] for rec in chain for e in rec['files']}
    disk_files: dict[str, str | None] = {}
    for rel in sorted(all_rels):
        _assert_no_inner_symlinks(baked_root, rel)
        p = baked_root / rel
        if not p.exists():
            disk_files[rel] = None
        elif p.is_file():
            disk_files[rel] = sha(p.read_bytes())
        else:
            raise ValueError(f'Refusing {op}: {rel} is not a regular file')
    prefixes = _build_chain_prefixes(chain)
    # Prefix 0 is clean before, prefix 1 is clean after this delta with no successor applied.
    if not own_interrupted:
        for k, (exp_m, exp_f) in enumerate(prefixes):
            if _matches_prefix(disk_manifest, disk_files, exp_m, exp_f):
                if k >= 2:
                    raise ValueError(f'Refusing {op} while a later delta is installed; roll back later deltas first')
                return
    # Disk is not at clean S0 or S1 (or this delta's own marker is present).
    # Files/keys not owned by this delta must still equal S1 (== S0); files/keys owned by this delta
    # must lie in {S0, S1}, and if no marker proves this delta was interrupted, any shared file/key
    # matching a successor's post-step value (other than S1) is refused as ambiguous.
    s0_m, s0_f = prefixes[0]
    s1_m, s1_f = prefixes[1]
    own_files = {x['file'] for x in receipt['files']}
    own_keys = set(receipt['manifestKeys'])
    for step_idx, later_rec in enumerate(later, start=1):
        prev_m, prev_f = prefixes[step_idx]
        next_m, next_f = prefixes[step_idx + 1]
        for entry in later_rec['files']:
            rel = entry['file']
            cur_val = disk_files.get(rel)
            if rel not in own_files:
                if cur_val != s1_f.get(rel):
                    raise ValueError(
                        f'Refusing {op} while a later delta file {rel} is modified; roll back later deltas first'
                    )
            else:
                if cur_val not in (s0_f.get(rel), s1_f.get(rel)):
                    raise ValueError(
                        f'Refusing {op} while a later delta file {rel} is modified; roll back later deltas first'
                    )
                if not own_interrupted and cur_val != s1_f.get(rel) and cur_val == next_f.get(rel) and next_f.get(rel) != prev_f.get(rel):
                    raise ValueError(
                        f'Refusing {op} while a later delta is partially installed or ambiguous on {rel}; '
                        'roll back later deltas first'
                    )
        for k in later_rec['manifestKeys']:
            cur_m = disk_manifest.get(k, _ABSENT)
            if k not in own_keys:
                if cur_m != s1_m.get(k, _ABSENT):
                    raise ValueError(
                        f'Refusing {op} while a later delta manifest key {k} is modified; roll back later deltas first'
                    )
            else:
                if cur_m not in (s0_m.get(k, _ABSENT), s1_m.get(k, _ABSENT)):
                    raise ValueError(
                        f'Refusing {op} while a later delta manifest key {k} is modified; roll back later deltas first'
                    )
                if not own_interrupted and cur_m != s1_m.get(k, _ABSENT) and cur_m == next_m.get(k, _ABSENT) and next_m.get(k, _ABSENT) != prev_m.get(k, _ABSENT):
                    raise ValueError(
                        f'Refusing {op} while a later delta is partially installed or ambiguous on manifest[{k}]; '
                        'roll back later deltas first'
                    )


def install(delta: Path, baked: Path, *, receipt_path: Path, area_id: str, pack: str,
            allowed_manifest_keys: tuple[str, ...],
            later: tuple[dict, ...] | list[dict] = (),
            predecessors: tuple[dict, ...] | list[dict] = ()) -> str:
    receipt = json.loads(receipt_path.read_text())
    delta_bytes = verify_delta(delta, receipt, area_id=area_id, pack=pack, allowed_manifest_keys=allowed_manifest_keys)
    backup_root = delta / 'before'
    _assert_no_symlink_path(baked)
    _assert_no_symlink_path(backup_root)
    _assert_no_installed_later(
        baked, receipt, area_id=area_id, pack=pack,
        allowed_manifest_keys=allowed_manifest_keys, later=later, op='install',
    )

    manifest_path = baked / receipt['pack'] / 'manifest.json'
    _assert_no_symlink_path(manifest_path)
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
    pred_errors = _check_predecessors(
        baked.resolve(), manifest, receipt,
        area_id=area_id, pack=pack, later=later, predecessors=predecessors,
    )
    if pred_errors:
        raise ValueError(f'Refusing install: required predecessor delta is not cleanly installed ({pred_errors[:4]})')
    m_state, m_details = _manifest_state(manifest, receipt)
    if m_state == 'mixed':
        raise ValueError(f'Unknown or mixed live manifest keys: {m_details}')

    live_states = {}
    live_before_bytes = {}
    backup_present = {}
    for entry in receipt['files']:
        rel = entry['file']
        target = baked / rel
        backup = backup_root / rel
        _assert_no_symlink_path(target)
        _assert_no_symlink_path(backup)
        b_sha = entry['before']
        a_sha = entry['sha256']

        if not target.exists():
            if b_sha is None:
                live_states[rel] = 'before'
            elif a_sha is None:
                live_states[rel] = 'after'
            else:
                raise ValueError(f'Missing live file: {target}')
        else:
            if not target.is_file():
                raise ValueError(f'Live target is not a regular file: {target}')
            raw = target.read_bytes()
            digest = sha(raw)
            if b_sha is not None and digest == b_sha:
                live_states[rel] = 'before'
                live_before_bytes[rel] = raw
            elif a_sha is not None and digest == a_sha:
                live_states[rel] = 'after'
            else:
                raise ValueError(f'Unknown live bytes in {rel}: {digest}')

        if b_sha is not None:
            if backup.exists():
                if not backup.is_file() or sha(backup.read_bytes()) != b_sha:
                    raise ValueError(f'Existing backup has wrong hash: {backup}')
                backup_present[rel] = True
            else:
                backup_present[rel] = False

    for entry in receipt['files']:
        rel = entry['file']
        if entry['before'] is not None and live_states[rel] == 'after' and not backup_present[rel]:
            raise ValueError(f'Missing backup for already-installed file {rel}: {backup_root / rel}')

    marker_path = baked / receipt['pack'] / MARKER_NAME
    _assert_no_symlink_path(marker_path)
    if m_state in ('after', 'neutral') and all(v == 'after' for v in live_states.values()):
        if marker_path.exists():
            marker_path.unlink()
        print(f'already installed ({len(receipt["files"])} files match after receipt) in {baked}')
        return 'already-installed'

    for entry in receipt['files']:
        rel = entry['file']
        if entry['before'] is not None and live_states[rel] == 'before' and not backup_present[rel]:
            _atomic_write(backup_root / rel, live_before_bytes[rel])

    _atomic_write(marker_path, compact_json({'op': 'install', 'receiptSha': _receipt_id(receipt)}))

    for entry in receipt['files']:
        rel = entry['file']
        if live_states[rel] == 'before':
            if entry['sha256'] is not None:
                _atomic_write(baked / rel, delta_bytes[rel])
            else:
                target = baked / rel
                _assert_no_symlink_path(target)
                if target.exists():
                    target.unlink()

    if m_state not in ('after', 'neutral'):
        live_m = json.loads(manifest_path.read_bytes())
        for k in receipt['manifestKeys']:
            if k in receipt['afterManifest']:
                live_m[k] = receipt['afterManifest'][k]
            else:
                live_m.pop(k, None)
        _atomic_write(manifest_path, compact_json(live_m))

    if marker_path.exists():
        marker_path.unlink()

    state, details = land_state(
        baked, receipt, area_id=area_id, pack=pack,
        allowed_manifest_keys=allowed_manifest_keys, predecessors=predecessors,
    )
    if state != 'after':
        raise ValueError(f'Post-install verification failed ({state}): {details}')
    print(f'installed {len(receipt["files"])} files into {baked}; backup in {backup_root}')
    return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path, area_id: str, pack: str,
             allowed_manifest_keys: tuple[str, ...],
             later: tuple[dict, ...] | list[dict] = (),
             predecessors: tuple[dict, ...] | list[dict] = ()) -> str:
    _assert_no_symlink_path(delta)
    _assert_no_symlink_path(baked)
    receipt = json.loads(receipt_path.read_text())
    validate_receipt(receipt, area_id=area_id, pack=pack, allowed_manifest_keys=allowed_manifest_keys)
    backup_root = delta / 'before'
    _assert_no_symlink_path(backup_root)
    _assert_no_installed_later(
        baked, receipt, area_id=area_id, pack=pack,
        allowed_manifest_keys=allowed_manifest_keys, later=later, op='rollback',
    )

    manifest_path = baked / receipt['pack'] / 'manifest.json'
    _assert_no_symlink_path(manifest_path)
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
    pred_errors = _check_predecessors(
        baked.resolve(), manifest, receipt,
        area_id=area_id, pack=pack, later=later, predecessors=predecessors,
    )
    if pred_errors:
        raise ValueError(f'Refusing rollback: required predecessor delta is not cleanly installed ({pred_errors[:4]})')
    m_state, m_details = _manifest_state(manifest, receipt)
    if m_state == 'mixed':
        raise ValueError(f'Refusing rollback over unknown or mixed manifest keys: {m_details}')

    live_states = {}
    backup_bytes = {}
    for entry in receipt['files']:
        rel = entry['file']
        target = baked / rel
        backup = backup_root / rel
        _assert_no_symlink_path(target)
        _assert_no_symlink_path(backup)
        b_sha = entry['before']
        a_sha = entry['sha256']

        if not target.exists():
            if b_sha is None:
                live_states[rel] = 'before'
            elif a_sha is None:
                live_states[rel] = 'after'
            else:
                raise ValueError(f'Missing live file: {target}')
        else:
            if not target.is_file():
                raise ValueError(f'Live target is not a regular file: {target}')
            digest = sha(target.read_bytes())
            if b_sha is not None and digest == b_sha:
                live_states[rel] = 'before'
            elif a_sha is not None and digest == a_sha:
                live_states[rel] = 'after'
            else:
                raise ValueError(f'Refusing rollback over unknown live bytes in {rel}: {digest}')

        if live_states[rel] == 'after' and b_sha is not None:
            if not backup.is_file():
                raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')
            raw = backup.read_bytes()
            if sha(raw) != b_sha:
                raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')
            backup_bytes[rel] = raw

    marker_path = baked / receipt['pack'] / MARKER_NAME
    _assert_no_symlink_path(marker_path)
    if m_state in ('before', 'neutral') and all(v == 'before' for v in live_states.values()):
        if marker_path.exists():
            marker_path.unlink()
        print(f'already at before state in {baked}')
        return 'already-before'

    _atomic_write(marker_path, compact_json({'op': 'rollback', 'receiptSha': _receipt_id(receipt)}))

    if m_state not in ('before', 'neutral'):
        live_m = json.loads(manifest_path.read_bytes())
        for k in receipt['manifestKeys']:
            if k in receipt['beforeManifest']:
                live_m[k] = receipt['beforeManifest'][k]
            else:
                live_m.pop(k, None)
        _atomic_write(manifest_path, compact_json(live_m))

    for entry in receipt['files']:
        rel = entry['file']
        if live_states[rel] == 'after':
            if entry['before'] is not None:
                _atomic_write(baked / rel, backup_bytes[rel])
            else:
                target = baked / rel
                _assert_no_symlink_path(target)
                if target.exists():
                    target.unlink()

    if marker_path.exists():
        marker_path.unlink()

    state, details = land_state(
        baked, receipt, area_id=area_id, pack=pack,
        allowed_manifest_keys=allowed_manifest_keys, predecessors=predecessors,
    )
    if state != 'before':
        raise ValueError(f'Post-rollback verification failed ({state}): {details}')
    print(f'rolled back {len(receipt["files"])} files in {baked}')
    return 'rolled-back'


def run_cli(*, doc: str, area_id: str, pack: str, owned_manifest_keys: tuple[str, ...],
            receipt_path: Path, load_later_receipts, load_predecessor_receipts=None,
            issue: int | None = 1556):
    parser = argparse.ArgumentParser(description=doc, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help=f'Stage changed {area_id} files into a NEW folder')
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

    preds = load_predecessor_receipts() if load_predecessor_receipts is not None else ()
    args = parser.parse_args()
    if args.cmd == 'make':
        make(
            args.before, args.after, args.output,
            area_id=area_id, pack=pack, owned_manifest_keys=owned_manifest_keys,
            verify=not args.record, receipt_path=receipt_path, issue=issue,
        )
    elif args.cmd == 'verify':
        receipt = json.loads(receipt_path.read_text())
        verify_delta(args.delta, receipt, area_id=area_id, pack=pack, allowed_manifest_keys=owned_manifest_keys)
        print(f'PASS delta verified: {args.delta}')
        if args.baked is not None:
            state, details = land_state(
                args.baked, receipt, area_id=area_id, pack=pack,
                allowed_manifest_keys=owned_manifest_keys, later=load_later_receipts(),
                predecessors=preds,
            )
            print(f'land state: {state}')
            if state == 'mixed':
                raise SystemExit(f'FAIL mixed/unknown land: {details}')
    elif args.cmd == 'install':
        install(
            args.delta, args.baked, receipt_path=receipt_path,
            area_id=area_id, pack=pack, allowed_manifest_keys=owned_manifest_keys,
            later=load_later_receipts(), predecessors=preds,
        )
    elif args.cmd == 'rollback':
        rollback(
            args.delta, args.baked, receipt_path=receipt_path,
            area_id=area_id, pack=pack, allowed_manifest_keys=owned_manifest_keys,
            later=load_later_receipts(), predecessors=preds,
        )
