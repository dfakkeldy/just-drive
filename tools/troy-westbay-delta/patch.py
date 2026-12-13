#!/usr/bin/env python3
"""Build, verify, install or roll back the Troy-to-West Bay land extension delta (#1475).

Extends areas/cansocauseway east by one 2048 m column (L5 tile column i=17, 9 new 8 m tiles
from E=626316 to E=628364) so it meets areas/westbay with zero gap, including LiDAR terrain,
roads, driveways, buildings, building styles, foundations, trees, props, streams, cemeteries,
open pavement, baked bridge decks, and tall.json mid box.

Only changed and added files under areas/cansocauseway/ enter the staged delta.
manifest.json is updated by owned keys only so unrelated manifest keys from other deltas
survive install and rollback. Never writes inside data/baked or data/site during make.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
# Later deltas that replace files/manifest keys of this one; used only by read-only verification.
LATER_RECEIPTS = (
    ROOT / 'tools/causeway-streams-dedupe/hashes.json',
    ROOT / 'tools/cansocauseway-corridor-delta/hashes.json',
    ROOT / 'tools/best-everywhere-delta/hashes.json',
    ROOT / 'tools/road-junction-delta/hashes.json',
)


def load_later_receipts(paths: tuple[Path, ...] = LATER_RECEIPTS) -> list[dict]:
    out = []
    for p in paths:
        if not p.is_file():
            raise ValueError(f'Missing configured later receipt: {p}')
        doc = json.loads(p.read_text())
        out.append(doc['packs'][AREA_ID] if isinstance(doc.get('packs'), dict) and AREA_ID in doc['packs'] else doc)
    return out

AREA_ID = 'cansocauseway'
PACK = 'areas/cansocauseway'
OWNED_MANIFEST_KEYS = (
    'buildingStyles',
    'buildings',
    'cemeteries',
    'cover',
    'height',
    'levels',
    'mid',
    'paved',
    'props',
    'roads',
    'streams',
    'trees',
)
_DARWIN_SYSTEM_SYMLINKS = {Path('/tmp'), Path('/var'), Path('/etc')}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compact_json(value) -> bytes:
    return (json.dumps(value, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def pretty_json(value) -> bytes:
    return (json.dumps(value, indent=2, allow_nan=False) + '\n').encode('utf-8')


def _is_system_symlink(path: Path) -> bool:
    return sys.platform == 'darwin' and path in _DARWIN_SYSTEM_SYMLINKS


def _assert_no_symlink_path(path: Path):
    """Refuse if path or any ancestor directory is a symlink."""
    base = Path(os.path.abspath(os.getcwd())) if not path.is_absolute() else Path(path.anchor)
    parts = list(base.parts[1:]) + [p for p in path.parts if p not in ('', path.anchor, '.')]
    cur = Path(base.anchor)
    for part in parts:
        cur = cur / part
        if cur.is_symlink() and not _is_system_symlink(cur):
            raise ValueError(f'Refusing to traverse or replace symlink: {cur}')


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
    """Refuse existing folders, source overlap, or any data/baked or data/site destination."""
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
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{target.name}.tmp-', dir=str(target.parent))
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, target)
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise


_HEX64 = re.compile(r'^[0-9a-f]{64}$')
_HEIGHT_TILE = re.compile(r'^\d+/-?\d+_-?\d+\.png$')
_HEIGHT_TILE_CI = re.compile(r'^\d+/-?\d+_-?\d+\.png$', re.IGNORECASE)
_FOUNDATION_FILES = frozenset({'buildings.json', 'building-foundations.json'})
_FOUNDATION_MANIFEST_KEYS = frozenset({'buildings', 'height', 'levels', 'origin', 'size'})
_CORRIDOR_MARKER = '.corridor-delta-in-progress.json'
_RESERVED_PACK_FILES = frozenset({'manifest.json', 'manifest-patch.json', _CORRIDOR_MARKER})
_ABSENT = object()
_BUILDING_AUDIT = None


def _is_foundation_pack_file(sub: str) -> bool:
    return sub.lower() in _FOUNDATION_FILES or bool(_HEIGHT_TILE_CI.fullmatch(sub))


def _validate_terrain_case(sub: str):
    if sub.lower() in _FOUNDATION_FILES and sub != sub.lower():
        raise ValueError(f'Non-canonical case for pack file: {sub!r}')
    if _HEIGHT_TILE_CI.fullmatch(sub) and not _HEIGHT_TILE.fullmatch(sub):
        raise ValueError(f'Non-canonical case for terrain tile: {sub!r}')


def _assert_no_pack_symlink(pack_dir: Path, rel: str):
    """Refuse symlinks at pack_dir or any component of rel inside pack_dir."""
    if pack_dir.is_symlink():
        raise ValueError(f'Refusing symlink in pack: {pack_dir}')
    cur = pack_dir
    for part in PurePosixPath(rel).parts:
        cur = cur / part
        if cur.is_symlink():
            raise ValueError(f'Refusing symlink in pack: {cur}')


def receipt_affects_foundations(receipt: dict) -> bool:
    """Return True when a delta touches buildings, foundations, or terrain mesh tiles/keys."""
    pack = receipt['pack']
    bm, am = receipt['beforeManifest'], receipt['afterManifest']
    if any(bm.get(k) != am.get(k) for k in _FOUNDATION_MANIFEST_KEYS):
        return True
    prefix = f'{pack}/'
    for entry in receipt['files']:
        rel = entry['file']
        if rel.startswith(prefix) and _is_foundation_pack_file(rel[len(prefix):]):
            return True
    return False


def _load_building_audit():
    global _BUILDING_AUDIT
    if _BUILDING_AUDIT is None:
        spec = importlib.util.spec_from_file_location('building_terrain_audit', ROOT / 'tools/building-terrain-audit.py')
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _BUILDING_AUDIT = mod
    return _BUILDING_AUDIT


def verify_pack_foundations(pack_dir: Path, *, area: str | None = None,
                            overlay: dict[str, bytes] | None = None,
                            removed: set[str] | None = None):
    """Require pack_dir/building-foundations.json to match buildings.json and the terrain mesh."""
    ov = overlay or {}
    rm = removed or set()

    def has_file(rel: str) -> bool:
        if rel in ov:
            return True
        if rel in rm:
            return False
        _assert_no_pack_symlink(pack_dir, rel)
        return (pack_dir / rel).is_file()

    def read_bytes(rel: str) -> bytes:
        if rel in ov:
            return ov[rel]
        if rel in rm:
            raise FileNotFoundError(rel)
        _assert_no_pack_symlink(pack_dir, rel)
        return (pack_dir / rel).read_bytes()

    manifest = json.loads(read_bytes('manifest.json')) if has_file('manifest.json') else {}
    b_decl = manifest.get('buildings')
    if b_decl is not None:
        if not isinstance(b_decl, dict) or b_decl.get('file') != 'buildings.json':
            raise ValueError(f'{area or AREA_ID}: manifest.buildings.file must be buildings.json, got {b_decl!r}')
    if not has_file('buildings.json'):
        if b_decl:
            raise ValueError(f'{area or AREA_ID}: manifest declares buildings but buildings.json is missing')
        return
    _load_building_audit().audit_pack(
        pack_dir,
        area=area or AREA_ID,
        verify=True,
        read_bytes=read_bytes,
        has_file=has_file,
    )


def verify_after_foundations(baked: Path, delta: Path, receipt: dict, *,
                             delta_bytes: dict[str, bytes] | None = None):
    """Verify after-state foundations against the after-state mesh without modifying baked.

    A mesh-only delta whose companion stays byte-identical still verifies the existing live
    building-foundations.json against the overlaid after-state mesh.
    """
    if not receipt_affects_foundations(receipt):
        return
    if delta_bytes is None:
        delta_bytes = verify_delta(delta, receipt)
    pack = receipt['pack']
    pack_dir = baked / pack
    _assert_no_pack_symlink(pack_dir, 'manifest.json')
    manifest_path = pack_dir / 'manifest.json'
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
    verify_pack_foundations(pack_dir, area=receipt['area'], overlay=overlay, removed=removed)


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
    sub_raw = rel[len(prefix):]
    if sub_raw.lower() in _RESERVED_PACK_FILES:
        raise ValueError(f'Receipt files list must not contain reserved manifest file: {rel!r}')


def validate_receipt(receipt: dict):
    """Validate receipt schema, canonical case-unique paths under pack, hex digests, and exact counts."""
    if not isinstance(receipt, dict):
        raise ValueError('Receipt must be a JSON object')
    if receipt.get('area') != AREA_ID:
        raise ValueError(f'Invalid receipt area (expected {AREA_ID!r}): {receipt.get("area")!r}')
    pack = receipt.get('pack')
    if pack != PACK:
        raise ValueError(f'Invalid receipt pack (expected {PACK!r}): {pack!r}')
    keys = receipt.get('manifestKeys')
    if not isinstance(keys, list) or not keys or len(keys) != len(set(keys)) or not all(isinstance(k, str) and k for k in keys):
        raise ValueError(f'Invalid receipt manifestKeys: {keys!r}')
    if not isinstance(receipt.get('beforeManifest'), dict) or not isinstance(receipt.get('afterManifest'), dict):
        raise ValueError('Receipt missing beforeManifest or afterManifest')
    for mid_field in ('beforeMid', 'afterMid'):
        mv = receipt.get(mid_field)
        if not isinstance(mv, list) or len(mv) != 4 or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in mv):
            raise ValueError(f'Invalid receipt {mid_field}: {mv!r}')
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
        _validate_terrain_case(rel[len(pack) + 1:])
        b_sha = entry.get('before')
        a_sha = entry.get('sha256')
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

    after_b_decl = receipt['afterManifest'].get('buildings')
    if after_b_decl is not None and (not isinstance(after_b_decl, dict) or after_b_decl.get('file') != 'buildings.json'):
        raise ValueError(f'afterManifest.buildings.file must be buildings.json, got {after_b_decl!r}')

    by_file = {e['file']: e for e in files}
    b_entry = by_file.get(f'{pack}/buildings.json')
    if b_entry is not None:
        if b_entry['sha256'] is not None:
            f_entry = by_file.get(f'{pack}/building-foundations.json')
            if f_entry is None or f_entry['sha256'] is None:
                raise ValueError(f'Receipt changes {pack}/buildings.json without {pack}/building-foundations.json')
        elif receipt['afterManifest'].get('buildings'):
            raise ValueError(f'Receipt removes {pack}/buildings.json while afterManifest still declares buildings')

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
                rel = fp.relative_to(pack_dir).as_posix()
                _validate_terrain_case(rel)
                out[rel] = fp
    return out


def _record_paved_area(paved_work: Path, after_baked: Path) -> dict:
    spec = importlib.util.spec_from_file_location('paved_open_patch', ROOT / 'tools/paved-open/patch.py')
    paved_patch = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(paved_patch)
    report = paved_patch.record(paved_work, after_baked, areas_=(AREA_ID,))
    assert len(report['areas']) == 1 and report['areas'][0]['area'] == AREA_ID
    return report['areas'][0]


def make(before_baked: Path, after_baked: Path, output: Path, *,
         paved_work: Path | None = None, verify: bool = True, receipt_path: Path = RECEIPT,
         owned_manifest_keys: tuple[str, ...] = OWNED_MANIFEST_KEYS, issue: int | None = 1475) -> dict:
    """Stage changed and added areas/cansocauseway/ files into a NEW folder outside data/baked."""
    before_baked, after_baked = before_baked.resolve(), after_baked.resolve()
    assert_safe_stage_output(output, before_baked, after_baked)

    before_pack = before_baked / PACK
    after_pack = after_baked / PACK
    before_files = _walk_pack(before_pack)
    after_files = _walk_pack(after_pack)

    if 'manifest.json' not in before_files or 'manifest.json' not in after_files:
        raise ValueError('Both before and after land must contain areas/cansocauseway/manifest.json')

    bm = json.loads(before_files['manifest.json'].read_bytes())
    am = json.loads(after_files['manifest.json'].read_bytes())
    unowned_diffs = sorted(k for k in (bm.keys() | am.keys())
                           if k not in owned_manifest_keys and bm.get(k) != am.get(k))
    if unowned_diffs:
        raise ValueError(f'Unexpected manifest changes outside owned keys: {unowned_diffs}')

    before_manifest = {k: bm[k] for k in owned_manifest_keys if k in bm}
    after_manifest = {k: am[k] for k in owned_manifest_keys if k in am}

    mesh_or_buildings_changed = any(
        before_manifest.get(k) != after_manifest.get(k) for k in _FOUNDATION_MANIFEST_KEYS
    )
    if not mesh_or_buildings_changed:
        for rel in (before_files.keys() | after_files.keys()) - {'manifest.json'}:
            if _is_foundation_pack_file(rel):
                b_p, a_p = before_files.get(rel), after_files.get(rel)
                if (b_p is None) != (a_p is None) or (b_p is not None and b_p.read_bytes() != a_p.read_bytes()):
                    mesh_or_buildings_changed = True
                    break
    if mesh_or_buildings_changed:
        verify_pack_foundations(after_pack, area=AREA_ID)

    output.mkdir(parents=True)
    entries = []
    replaced_count = 0
    added_count = 0
    removed_count = 0
    total_bytes = 0

    for rel in sorted((before_files.keys() | after_files.keys()) - {'manifest.json'}):
        full_rel = f'{PACK}/{rel}'
        b_path = before_files.get(rel)
        a_path = after_files.get(rel)
        b_bytes = b_path.read_bytes() if b_path is not None else None
        a_bytes = a_path.read_bytes() if a_path is not None else None
        if b_bytes == a_bytes:
            continue
        if a_bytes is not None:
            dest = output / full_rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(a_bytes)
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

    manifest_patch_path = output / PACK / 'manifest-patch.json'
    manifest_patch_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_patch_path.write_bytes(compact_json(after_manifest))

    report = dict(
        version=1,
        area=AREA_ID,
        pack=PACK,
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
    if paved_work is not None:
        report['pavedArea'] = _record_paved_area(paved_work.resolve(), after_baked)
    validate_receipt(report)

    (output / 'hashes.json').write_bytes(pretty_json(report))

    if verify:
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
        return 'both', []
    if states == {'before'}:
        return 'before', []
    if states == {'after'}:
        return 'after', []
    return 'mixed', details or [f'manifest.json: mixed keys ({sorted(states)})']


def _compose_later(receipt: dict, later_receipt: dict) -> dict | None:
    """Apply a cleanly installed later delta onto receipt's after-state, only if every overlapping pin chains."""
    validate_receipt(later_receipt)
    if later_receipt['pack'] != receipt['pack']:
        return None
    after_m = dict(receipt['afterManifest'])
    for k in later_receipt['manifestKeys']:
        if k in after_m:
            if k not in later_receipt['beforeManifest'] or later_receipt['beforeManifest'][k] != after_m[k]:
                return None
            if k in later_receipt['afterManifest']:
                after_m[k] = later_receipt['afterManifest'][k]
            else:
                after_m.pop(k, None)
    later_by_file = {e['file']: e for e in later_receipt['files']}
    new_files = []
    replaced = added = removed = total_bytes = 0
    for entry in receipt['files']:
        rel = entry['file']
        le = later_by_file.get(rel)
        if le is not None:
            if le['before'] != entry['sha256']:
                return None
            updated = dict(entry, sha256=le['sha256'], bytes=le['bytes'])
        else:
            updated = dict(entry)
        new_files.append(updated)
        if updated['sha256'] is None:
            removed += 1
        else:
            total_bytes += updated['bytes']
            if updated['before'] is None:
                added += 1
            else:
                replaced += 1
    return dict(
        receipt,
        afterManifest=after_m,
        counts=dict(replaced=replaced, added=added, removed=removed, totalFiles=len(new_files), totalBytes=total_bytes),
        files=new_files,
    )


def _build_chain_prefixes(chain: list[dict]) -> list[tuple[dict, dict[str, str | None]]]:
    """Build chronological (manifest_map, file_map) snapshots [S0, S1, ..., Sm] for chaining steps."""
    s0_m: dict = {}
    s0_f: dict[str, str | None] = {}
    r0 = chain[0]
    for k in r0['manifestKeys']:
        s0_m[k] = r0['beforeManifest'][k] if k in r0['beforeManifest'] else _ABSENT
    if 'mid' not in r0['manifestKeys'] and r0.get('beforeMid') is not None:
        s0_m['mid'] = r0['beforeMid']
    for entry in r0['files']:
        s0_f[entry['file']] = entry['before']

    s1_m = dict(s0_m)
    s1_f = dict(s0_f)
    for k in r0['manifestKeys']:
        s1_m[k] = r0['afterManifest'][k] if k in r0['afterManifest'] else _ABSENT
    if 'mid' not in r0['manifestKeys'] and r0.get('afterMid') is not None:
        s1_m['mid'] = r0['afterMid']
    for entry in r0['files']:
        s1_f[entry['file']] = entry['sha256']

    prefixes: list[tuple[dict, dict[str, str | None]]] = [(s0_m, s0_f), (s1_m, s1_f)]
    for step_idx, later_rec in enumerate(chain[1:], start=1):
        if later_rec.get('pack') != r0['pack']:
            raise ValueError(f'Incompatible receipt chain at step {step_idx}: pack {later_rec.get("pack")!r} != {r0["pack"]!r}')
        prev_m, prev_f = prefixes[-1]
        if 'mid' not in later_rec['manifestKeys'] and later_rec.get('beforeMid') is not None:
            if 'mid' in prev_m and prev_m['mid'] != later_rec['beforeMid']:
                raise ValueError(f'Incompatible receipt chain at step {step_idx}: mid mismatch')
        for k in later_rec['manifestKeys']:
            want_b = later_rec['beforeManifest'][k] if k in later_rec['beforeManifest'] else _ABSENT
            if k in prev_m and prev_m[k] != want_b:
                raise ValueError(f'Incompatible receipt chain at step {step_idx}: manifest[{k}] before mismatch')
        for entry in later_rec['files']:
            rel = entry['file']
            if rel in prev_f and prev_f[rel] != entry['before']:
                raise ValueError(f'Incompatible receipt chain at step {step_idx}: file {rel} before mismatch')
        # Back-fill newly introduced files/keys into all earlier prefixes at their pre-step state.
        if 'mid' not in later_rec['manifestKeys'] and later_rec.get('beforeMid') is not None:
            for pm, _ in prefixes:
                pm.setdefault('mid', later_rec['beforeMid'])
        for k in later_rec['manifestKeys']:
            want_b = later_rec['beforeManifest'][k] if k in later_rec['beforeManifest'] else _ABSENT
            for pm, _ in prefixes:
                if k not in pm:
                    pm[k] = want_b
        for entry in later_rec['files']:
            rel = entry['file']
            for _, pf in prefixes:
                if rel not in pf:
                    pf[rel] = entry['before']
        next_m = dict(prefixes[-1][0])
        next_f = dict(prefixes[-1][1])
        if 'mid' not in later_rec['manifestKeys'] and later_rec.get('afterMid') is not None:
            next_m['mid'] = later_rec['afterMid']
        for k in later_rec['manifestKeys']:
            next_m[k] = later_rec['afterManifest'][k] if k in later_rec['afterManifest'] else _ABSENT
        for entry in later_rec['files']:
            next_f[entry['file']] = entry['sha256']
        prefixes.append((next_m, next_f))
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


def _check_corridor_marker(baked: Path, pack: str) -> str | None:
    marker = baked / pack / _CORRIDOR_MARKER
    if marker.is_symlink() or marker.exists():
        return f'{pack}/{_CORRIDOR_MARKER}: interrupted delta operation in progress'
    return None


def _assert_no_later_active(baked: Path, receipt: dict, later: tuple[dict, ...] | list[dict], op: str):
    marker_err = _check_corridor_marker(baked, receipt['pack'])
    if marker_err:
        raise ValueError(f'Refusing {op} while a later delta operation is in progress ({marker_err}); finish or roll back that delta first')
    if not later:
        return
    for later_rec in later:
        validate_receipt(later_rec)
    manifest_path = baked / receipt['pack'] / 'manifest.json'
    if not manifest_path.is_file():
        return
    disk_manifest = json.loads(manifest_path.read_bytes())
    chain = [receipt, *later]
    prefixes = _build_chain_prefixes(chain)
    all_rels = {rel for _, pf in prefixes for rel in pf}
    disk_files: dict[str, str | None] = {}
    for rel in sorted(all_rels):
        p = baked / rel
        if not p.exists():
            disk_files[rel] = None
        elif p.is_file():
            disk_files[rel] = sha(p.read_bytes())
        else:
            raise ValueError(f'Refusing {op}: {rel} is not a regular file')
    for k, (exp_m, exp_f) in enumerate(prefixes):
        if _matches_prefix(disk_manifest, disk_files, exp_m, exp_f):
            if k >= 2:
                raise ValueError(f'Refusing {op} while a later delta is installed; roll back later deltas first')
            return
    s0_m, s0_f = prefixes[0]
    s1_m, s1_f = prefixes[1]
    own_files = {e['file'] for e in receipt['files']}
    own_keys = set(receipt['manifestKeys'])
    for step_idx in range(1, len(prefixes) - 1):
        later_rec = chain[step_idx]
        prev_m, prev_f = prefixes[step_idx]
        next_m, next_f = prefixes[step_idx + 1]
        for entry in later_rec['files']:
            rel = entry['file']
            cur_val = disk_files.get(rel)
            if rel not in own_files:
                if cur_val != s1_f.get(rel):
                    raise ValueError(f'Refusing {op} while a later delta file {rel} is modified; roll back later deltas first')
            else:
                if cur_val not in (s0_f.get(rel), s1_f.get(rel)):
                    raise ValueError(f'Refusing {op} while a later delta file {rel} is modified; roll back later deltas first')
                if cur_val != s1_f.get(rel) and cur_val == next_f.get(rel) and next_f.get(rel) != prev_f.get(rel):
                    raise ValueError(f'Refusing {op} while a later delta is partially installed or ambiguous on {rel}; roll back later deltas first')
        for k in later_rec['manifestKeys']:
            cur_m = disk_manifest.get(k, _ABSENT)
            if k not in own_keys:
                if cur_m != s1_m.get(k, _ABSENT):
                    raise ValueError(f'Refusing {op} while a later delta manifest key {k} is modified; roll back later deltas first')
            else:
                if cur_m not in (s0_m.get(k, _ABSENT), s1_m.get(k, _ABSENT)):
                    raise ValueError(f'Refusing {op} while a later delta manifest key {k} is modified; roll back later deltas first')
                if cur_m != s1_m.get(k, _ABSENT) and cur_m == next_m.get(k, _ABSENT) and next_m.get(k, _ABSENT) != prev_m.get(k, _ABSENT):
                    raise ValueError(f'Refusing {op} while a later delta is partially installed or ambiguous on manifest[{k}]; roll back later deltas first')


def land_state(baked: Path, receipt: dict, later: tuple[dict, ...] | list[dict] = ()) -> tuple[str, list[str]]:
    """Return ('before' | 'after' | 'mixed', details) for areas/cansocauseway in baked."""
    validate_receipt(receipt)
    marker_err = _check_corridor_marker(baked, receipt['pack'])
    if marker_err:
        return 'mixed', [marker_err]
    for later_rec in later:
        validate_receipt(later_rec)
    manifest_path = baked / receipt['pack'] / 'manifest.json'
    if not manifest_path.is_file():
        return 'mixed', [f'missing {manifest_path}']
    manifest = json.loads(manifest_path.read_bytes())

    if later:
        chain = [receipt, *later]
        try:
            prefixes = _build_chain_prefixes(chain)
        except ValueError as err:
            return 'mixed', [str(err)]
        all_rels = {rel for _, pf in prefixes for rel in pf}
        disk_files: dict[str, str | None] = {}
        for rel in sorted(all_rels):
            p = baked / rel
            if not p.exists():
                disk_files[rel] = None
            elif not p.is_file():
                return 'mixed', [f'{rel}: not a regular file']
            else:
                disk_files[rel] = sha(p.read_bytes())
        for k, (exp_m, exp_f) in enumerate(prefixes):
            if _matches_prefix(manifest, disk_files, exp_m, exp_f):
                return ('before', []) if k == 0 else ('after', [])
        _, base_details = land_state(baked, receipt, later=())
        return 'mixed', base_details or ['land state does not match any valid chronological prefix in receipt chain']

    m_state, m_details = _manifest_state(manifest, receipt)

    seen = set()
    details = list(m_details)
    if m_state == 'mixed':
        seen.add('mixed')
    elif m_state != 'both':
        seen.add(m_state)

    for entry in receipt['files']:
        rel = entry['file']
        p = baked / rel
        b_sha = entry['before']
        a_sha = entry['sha256']
        if not p.exists():
            if b_sha is None:
                seen.add('before')
            elif a_sha is None:
                seen.add('after')
            else:
                seen.add('unknown')
                details.append(f'{rel}: missing')
            continue
        if not p.is_file():
            seen.add('unknown')
            details.append(f'{rel}: not a regular file')
            continue
        digest = sha(p.read_bytes())
        if b_sha is not None and digest == b_sha:
            seen.add('before')
        elif a_sha is not None and digest == a_sha:
            seen.add('after')
        else:
            seen.add('unknown')
            details.append(f'{rel}: unknown sha256 {digest}')

    if not seen:
        return 'before', []
    if seen == {'before'}:
        return 'before', []
    if seen == {'after'}:
        return 'after', []
    if not details:
        details = [f'mixed states: {sorted(seen)}']
    return 'mixed', details


def verify_delta(delta: Path, receipt: dict) -> dict[str, bytes]:
    """Verify hashes.json, manifest-patch.json, and every staged file in delta matches receipt."""
    validate_receipt(receipt)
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


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Install verified Troy-to-West Bay delta into baked, backing up replaced files in <delta>/before/."""
    receipt = json.loads(receipt_path.read_text())
    delta_bytes = verify_delta(delta, receipt)
    backup_root = delta / 'before'
    _assert_no_symlink_path(baked)
    _assert_no_symlink_path(backup_root)
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    _assert_no_later_active(baked, receipt, later_recs, 'install')

    manifest_path = baked / receipt['pack'] / 'manifest.json'
    _assert_no_symlink_path(manifest_path)
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
    m_state, m_details = _manifest_state(manifest, receipt)
    if m_state == 'mixed':
        raise ValueError(f'Unknown or mixed live manifest keys: {m_details}')

    # Phase 1: validate every live file, symlink path, and existing backup before writing anything.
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

    # Every already-replaced/removed file must have a valid backup so rollback stays complete (even on all-after).
    for entry in receipt['files']:
        rel = entry['file']
        if entry['before'] is not None and live_states[rel] == 'after' and not backup_present[rel]:
            raise ValueError(f'Missing backup for already-installed file {rel}: {backup_root / rel}')

    verify_after_foundations(baked, delta, receipt, delta_bytes=delta_bytes)

    if m_state in ('after', 'both') and all(v == 'after' for v in live_states.values()) and (m_state == 'after' or live_states):
        print(f'already installed ({len(receipt["files"])} files match after receipt) in {baked}')
        return 'already-installed'

    # Phase 2: write all missing backups before modifying live land.
    for entry in receipt['files']:
        rel = entry['file']
        if entry['before'] is not None and live_states[rel] == 'before' and not backup_present[rel]:
            _atomic_write(backup_root / rel, live_before_bytes[rel])

    # Phase 3: atomically install added/replaced files, unlink removed files, then patch owned manifest keys.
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

    if m_state not in ('after', 'both'):
        live_m = json.loads(manifest_path.read_bytes())
        for k in receipt['manifestKeys']:
            if k in receipt['afterManifest']:
                live_m[k] = receipt['afterManifest'][k]
            else:
                live_m.pop(k, None)
        _atomic_write(manifest_path, compact_json(live_m))

    state, details = land_state(baked, receipt)
    if state != 'after':
        raise ValueError(f'Post-install verification failed ({state}): {details}')
    print(f'installed {len(receipt["files"])} files into {baked}; backup in {backup_root}')
    return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             later: tuple[dict, ...] | list[dict] | None = None) -> str:
    """Restore before-files from <delta>/before/, remove added files, and restore owned manifest keys."""
    _assert_no_symlink_path(delta)
    _assert_no_symlink_path(baked)
    receipt = json.loads(receipt_path.read_text())
    validate_receipt(receipt)
    backup_root = delta / 'before'
    _assert_no_symlink_path(backup_root)
    later_recs = load_later_receipts() if (later is None and receipt_path == RECEIPT) else list(later or ())
    _assert_no_later_active(baked, receipt, later_recs, 'rollback')

    manifest_path = baked / receipt['pack'] / 'manifest.json'
    _assert_no_symlink_path(manifest_path)
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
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

    if m_state in ('before', 'both') and all(v == 'before' for v in live_states.values()):
        print(f'already at before state in {baked}')
        return 'already-before'

    # Restore manifest keys first so readers never see missing tiles listed in manifest.json.
    if m_state not in ('before', 'both'):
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

    state, details = land_state(baked, receipt)
    if state != 'before':
        raise ValueError(f'Post-rollback verification failed ({state}): {details}')
    print(f'rolled back {len(receipt["files"])} files in {baked}')
    return 'rolled-back'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help='Stage changed and added cansocauseway files into a NEW folder')
    p_make.add_argument('before', type=Path, help='Before baked land root (live data/baked)')
    p_make.add_argument('after', type=Path, help='After baked land root (rehearsed data/baked)')
    p_make.add_argument('output', type=Path, help='NEW output folder outside data/baked and data/site')
    p_make.add_argument('--paved-work', type=Path, default=None, help='Work output dir of 32_bake_paved.py to pin pavedArea')
    p_make.add_argument('--record', action='store_true', help='Skip committed hashes.json comparison when recording')

    p_verify = sub.add_parser('verify', help='Verify a staged delta folder and optional baked land root')
    p_verify.add_argument('delta', type=Path)
    p_verify.add_argument('baked', type=Path, nargs='?')

    p_install = sub.add_parser('install', help='Install verified delta into a baked land root (main thread only)')
    p_install.add_argument('delta', type=Path)
    p_install.add_argument('baked', type=Path)

    p_rollback = sub.add_parser('rollback', help='Restore backed-up before files and remove added files')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        make(args.before, args.after, args.output, paved_work=args.paved_work, verify=not args.record)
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
            state, details = land_state(args.baked, receipt, later=load_later_receipts())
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
