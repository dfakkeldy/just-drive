#!/usr/bin/env python3
"""Build, verify, install or roll back the Judique building styles land delta.

Runs pipeline step 30 (pipeline/30_bake_building_styles.py) for areas/judique against the
installed land and pipeline/observed_styles_judique.json. Updates only
areas/judique/building-styles.json and the buildingStyles key in areas/judique/manifest.json;
all other files and manifest keys stay untouched. Never writes inside data/baked during make.
"""
import argparse
import contextlib
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
AREA_ID = 'judique'
PACK = 'areas/judique'
STYLES_REL = f'{PACK}/building-styles.json'
OBSERVED_REL = 'pipeline/observed_styles_judique.json'
EXPECTED_INPUT_KEYS = frozenset({
    f'{PACK}/buildings.json',
    f'{PACK}/roads.json',
    OBSERVED_REL,
})
STEP30_PATH = ROOT / 'pipeline/30_bake_building_styles.py'
_HEX64 = re.compile(r'^[0-9a-f]{64}$')
_DARWIN_SYSTEM_SYMLINKS = {Path('/tmp'), Path('/var'), Path('/etc')}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compact_json(value) -> bytes:
    return (json.dumps(value, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def pretty_json(value) -> bytes:
    return (json.dumps(value, indent=2, allow_nan=False) + '\n').encode('utf-8')


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_hex64(value) -> bool:
    return isinstance(value, str) and bool(_HEX64.fullmatch(value))


def validate_receipt(receipt: dict):
    """Validate receipt schema, exact Judique paths, hashes, and style count invariants."""
    if not isinstance(receipt, dict):
        raise ValueError('Receipt must be a JSON object')
    if receipt.get('version') != 1 or receipt.get('area') != AREA_ID or receipt.get('pack') != PACK:
        raise ValueError(f'Receipt must target {AREA_ID} ({PACK}) v1, got {receipt.get("area")!r} / {receipt.get("pack")!r}')
    inputs = receipt.get('inputs')
    if not isinstance(inputs, dict) or set(inputs.keys()) != EXPECTED_INPUT_KEYS:
        raise ValueError(f'Receipt inputs must be exactly {sorted(EXPECTED_INPUT_KEYS)}, got {sorted(inputs) if isinstance(inputs, dict) else inputs!r}')
    for key, digest in inputs.items():
        if not _is_hex64(digest):
            raise ValueError(f'Invalid input sha256 for {key}: {digest!r}')

    for field in ('beforeManifestBuildingStyles', 'afterManifestBuildingStyles'):
        mkey = receipt.get(field)
        if not isinstance(mkey, dict) or set(mkey.keys()) != {'file', 'count'}:
            raise ValueError(f'Invalid {field}: {mkey!r}')
        if mkey['file'] != 'building-styles.json' or not _is_int(mkey['count']) or mkey['count'] < 0:
            raise ValueError(f'Invalid {field} values: {mkey!r}')
    if receipt['beforeManifestBuildingStyles']['count'] == receipt['afterManifestBuildingStyles']['count']:
        raise ValueError('Receipt before and after manifest buildingStyles counts must differ')

    files = receipt.get('files')
    if not isinstance(files, list) or len(files) != 1 or not isinstance(files[0], dict):
        raise ValueError('Receipt files must contain exactly one entry')
    entry = files[0]
    if entry.get('file') != STYLES_REL:
        raise ValueError(f'Receipt file must be {STYLES_REL!r}, got {entry.get("file")!r}')
    if not _is_hex64(entry.get('before')) or not _is_hex64(entry.get('sha256')):
        raise ValueError(f'Invalid file hash in receipt: {entry!r}')
    if entry['before'] == entry['sha256']:
        raise ValueError('Receipt before and after file hashes must differ')
    if not _is_int(entry.get('beforeBytes')) or entry['beforeBytes'] <= 0:
        raise ValueError(f'Invalid beforeBytes in receipt: {entry.get("beforeBytes")!r}')
    if not _is_int(entry.get('bytes')) or entry['bytes'] <= 0:
        raise ValueError(f'Invalid bytes in receipt: {entry.get("bytes")!r}')
    if not _is_int(entry.get('styleCount')) or entry['styleCount'] != receipt['afterManifestBuildingStyles']['count']:
        raise ValueError(
            f'Receipt styleCount {entry.get("styleCount")!r} disagrees with afterManifestBuildingStyles.count '
            f'{receipt["afterManifestBuildingStyles"]["count"]!r}'
        )
    if not _is_int(entry.get('houseCount')) or not (0 <= entry['houseCount'] <= entry['styleCount']):
        raise ValueError(f'Invalid houseCount in receipt: {entry.get("houseCount")!r}')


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


def _assert_no_inner_symlinks(root_resolved: Path, rel: str):
    """Allow an outer data/ symlink for read-only verification, but refuse any symlink inside the baked root."""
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


def assert_safe_stage_output(output: Path, source: Path):
    """Refuse symlinks, existing folders, source overlap, or any data/baked or data/site destination."""
    _assert_no_symlink_path(output)
    if output.exists() or output.is_symlink():
        raise ValueError(f'Stage output already exists; pass a new folder: {output}')
    out_r = output.resolve()
    src_r = source.resolve()
    if out_r == src_r or out_r.is_relative_to(src_r) or src_r.is_relative_to(out_r):
        raise ValueError(f'Stage output must be separate from source land: {output}')
    out_ancestors = _existing_ancestors(out_r)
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


@contextlib.contextmanager
def _land_install_lock(baked: Path, pack_dir: Path):
    """Serialize land writers via the shared repo lock protocol (land-install.lock + install.lock) and pack flock."""
    work = baked.parent / 'work'
    _assert_no_symlink_path(work)
    _assert_no_symlink_path(pack_dir)
    work.mkdir(exist_ok=True)
    lock_paths = (work / 'land-install.lock', work / 'install.lock')
    taken = []
    try:
        for lp in lock_paths:
            if lp.is_symlink():
                raise ValueError(f'Refusing symlink lock path: {lp}')
            try:
                lp.mkdir()
            except FileExistsError:
                raise ValueError(
                    f'Another land install holds lock: {lp} '
                    f'(if a prior run died hard, confirm no install is running and remove '
                    f'{work / "land-install.lock"} and {work / "install.lock"} before re-running install or rollback)'
                ) from None
            taken.append(lp)
        fd = os.open(str(pack_dir), os.O_RDONLY)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)
    finally:
        for lp in reversed(taken):
            lp.rmdir()


def _payload_style_count(raw: bytes, label: str) -> int:
    """Parse building-styles.json payload bytes and return the number of styles."""
    try:
        obj = json.loads(raw)
    except Exception as exc:
        raise ValueError(f'Malformed JSON in {label}: {exc}') from None
    if not isinstance(obj, dict) or not isinstance(obj.get('styles'), dict):
        raise ValueError(f'Malformed building-styles.json payload in {label}')
    return len(obj['styles'])


def _atomic_write(target: Path, data: bytes):
    _assert_no_symlink_path(target)
    mode = stat.S_IMODE(target.stat().st_mode) if target.exists() else 0o644
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{target.name}.tmp-', dir=str(target.parent))
    tmp = Path(tmp_name)
    try:
        os.fchmod(fd, mode)
        with os.fdopen(fd, 'wb') as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, target)
        dir_fd = os.open(str(target.parent), os.O_RDONLY)
        try:
            os.fsync(dir_fd)
        finally:
            os.close(dir_fd)
    except Exception:
        if tmp.exists():
            tmp.unlink()
        raise


def _update_manifest_key(manifest_target: Path, expected_before_key: dict, new_key: dict):
    """Re-read manifest.json immediately before write, verify owned key, and preserve all unrelated keys."""
    _assert_no_symlink_path(manifest_target)
    fresh = json.loads(manifest_target.read_text())
    current_key = fresh.get('buildingStyles')
    if current_key != expected_before_key:
        raise ValueError(
            f'Manifest buildingStyles changed concurrently before update: '
            f'expected {expected_before_key!r}, found {current_key!r}'
        )
    updated = dict(fresh)
    updated['buildingStyles'] = new_key
    _atomic_write(manifest_target, compact_json(updated))


def _load_step30():
    pipeline_dir = str(ROOT / 'pipeline')
    if pipeline_dir not in sys.path:
        sys.path.insert(0, pipeline_dir)
    prev = os.environ.get('MMM_AREA')
    os.environ['MMM_AREA'] = AREA_ID
    try:
        spec = importlib.util.spec_from_file_location('judique_step30_bake', STEP30_PATH)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod
    finally:
        if prev is None:
            os.environ.pop('MMM_AREA', None)
        else:
            os.environ['MMM_AREA'] = prev


def bake_styles_bytes(buildings: list[dict], roads: list[dict], observed: dict) -> tuple[dict, bytes]:
    """Run pipeline step 30 in memory for Judique and verify order independence."""
    step30 = _load_step30()
    data = step30.bake(buildings, roads, observed)
    if data != step30.bake(list(reversed(buildings)), list(reversed(roads)), observed):
        raise ValueError('Step 30 bake failed order-independence check')
    return data, compact_json(data)


def _format_sha256sums(entries: list[tuple[str, bytes]]) -> bytes:
    lines = [f'{sha(payload)}  {rel}' for rel, payload in sorted(entries, key=lambda item: item[0])]
    return ('\n'.join(lines) + '\n').encode('utf-8')


def make(source: Path, output: Path, *, verify: bool = True,
         receipt_path: Path = RECEIPT, observed_path: Path | None = None) -> dict:
    """Bake Judique building styles from source baked land into a NEW staging folder."""
    assert_safe_stage_output(output, source)
    src_r = source.resolve()
    for rel in (f'{PACK}/manifest.json', f'{PACK}/buildings.json', f'{PACK}/roads.json', STYLES_REL):
        _assert_no_inner_symlinks(src_r, rel)
    area_dir = src_r / PACK
    manifest_path = area_dir / 'manifest.json'
    buildings_path = area_dir / 'buildings.json'
    roads_path = area_dir / 'roads.json'
    styles_path = area_dir / 'building-styles.json'
    obs_path = observed_path if observed_path is not None else (ROOT / OBSERVED_REL)
    for required in (manifest_path, buildings_path, roads_path, styles_path, obs_path):
        if not required.is_file():
            raise ValueError(f'Missing required input: {required}')

    manifest = json.loads(manifest_path.read_text())
    if 'buildingStyles' not in manifest:
        raise ValueError(f'{PACK}/manifest.json has no buildingStyles key')
    buildings_bytes = buildings_path.read_bytes()
    roads_bytes = roads_path.read_bytes()
    before_bytes = styles_path.read_bytes()
    obs_bytes = obs_path.read_bytes()

    buildings = json.loads(buildings_bytes)['buildings']
    roads = json.loads(roads_bytes)['roads']
    observed = json.loads(obs_bytes)

    data, after_bytes = bake_styles_bytes(buildings, roads, observed)
    if after_bytes == before_bytes:
        raise ValueError('No building-styles.json changes relative to source land; is source already at after state?')

    before_key = manifest['buildingStyles']
    before_count = _payload_style_count(before_bytes, STYLES_REL)
    if not isinstance(before_key, dict) or before_key.get('file') != 'building-styles.json' or before_key.get('count') != before_count:
        raise ValueError(
            f'Source manifest.buildingStyles ({before_key!r}) disagrees with {STYLES_REL} count ({before_count})'
        )
    after_key = {'file': 'building-styles.json', 'count': len(data['styles'])}
    houses = [b.get('site', b) for b in buildings
              if b.get('source') != 'hand' and b.get('buildingId', b['id']) == b['id']
              and b.get('site', b)['kind'] == 'house']

    report = {
        'version': 1,
        'area': AREA_ID,
        'pack': PACK,
        'inputs': {
            f'{PACK}/buildings.json': sha(buildings_bytes),
            f'{PACK}/roads.json': sha(roads_bytes),
            OBSERVED_REL: sha(obs_bytes),
        },
        'beforeManifestBuildingStyles': before_key,
        'afterManifestBuildingStyles': after_key,
        'files': [
            {
                'file': STYLES_REL,
                'before': sha(before_bytes),
                'beforeBytes': len(before_bytes),
                'sha256': sha(after_bytes),
                'bytes': len(after_bytes),
                'styleCount': len(data['styles']),
                'houseCount': len(houses),
            },
        ],
    }
    validate_receipt(report)
    if verify:
        committed = json.loads(receipt_path.read_text())
        validate_receipt(committed)
        if report != committed:
            raise ValueError('STALE RECEIPT: generated delta differs from committed hashes.json; do not install')

    patch_bytes = compact_json({'buildingStyles': after_key})
    report_bytes = pretty_json(report)
    sums_bytes = _format_sha256sums([
        (STYLES_REL, after_bytes),
        (f'{PACK}/manifest-patch.json', patch_bytes),
        ('hashes.json', report_bytes),
    ])

    output.mkdir(parents=True, exist_ok=False)
    out_area = output / PACK
    out_area.mkdir(parents=True, exist_ok=True)
    (out_area / 'building-styles.json').write_bytes(after_bytes)
    (out_area / 'manifest-patch.json').write_bytes(patch_bytes)
    (output / 'hashes.json').write_bytes(report_bytes)
    (output / 'SHA256SUMS').write_bytes(sums_bytes)

    print(f'Judique building styles staged ({len(data["styles"])} styles, {len(after_bytes):,} bytes) in {output}')
    return report


def _check_inputs(baked_resolved: Path, receipt: dict, *, observed_path: Path | None = None) -> list[str]:
    problems = []
    inputs = receipt['inputs']
    for rel, expected in sorted(inputs.items()):
        if rel == OBSERVED_REL:
            path = observed_path if observed_path is not None else (ROOT / OBSERVED_REL)
        else:
            _assert_no_inner_symlinks(baked_resolved, rel)
            path = baked_resolved / rel
        if not path.is_file():
            problems.append(f'missing input {rel}')
        else:
            actual = sha(path.read_bytes())
            if actual != expected:
                problems.append(f'stale input {rel}: {actual[:12]} != {expected[:12]}')
    return problems


def land_state(baked: Path, receipt: dict, *, observed_path: Path | None = None) -> tuple[str, list[str]]:
    """Return ('before' | 'after' | 'mixed', details) for areas/judique in baked."""
    validate_receipt(receipt)
    baked_r = baked.resolve()
    entry = receipt['files'][0]
    rel = entry['file']
    manifest_rel = f'{PACK}/manifest.json'
    _assert_no_inner_symlinks(baked_r, rel)
    _assert_no_inner_symlinks(baked_r, manifest_rel)
    styles_path = baked_r / rel
    manifest_path = baked_r / manifest_rel
    if not styles_path.is_file() or not manifest_path.is_file():
        return 'mixed', [f'{PACK}: missing building-styles.json or manifest.json']

    stale = _check_inputs(baked_r, receipt, observed_path=observed_path)
    if stale:
        return 'mixed', stale

    raw_styles = styles_path.read_bytes()
    digest = sha(raw_styles)
    try:
        actual_count = _payload_style_count(raw_styles, rel)
    except ValueError as exc:
        return 'mixed', [str(exc)]
    manifest = json.loads(manifest_path.read_text())
    m_key = manifest.get('buildingStyles')
    before_key = receipt['beforeManifestBuildingStyles']
    after_key = receipt['afterManifestBuildingStyles']
    if digest == entry['before'] and m_key == before_key and actual_count == before_key['count']:
        return 'before', []
    if digest == entry['sha256'] and m_key == after_key and actual_count == after_key['count']:
        return 'after', []
    return 'mixed', [f'{rel}={digest[:12]} count={actual_count} manifest.buildingStyles={m_key}']


def verify_delta(delta: Path, receipt: dict) -> bytes:
    """Verify staged hashes.json, building-styles.json payload/count, manifest-patch.json, and SHA256SUMS."""
    validate_receipt(receipt)
    _assert_no_symlink_path(delta)
    staged_path = delta / 'hashes.json'
    _assert_no_symlink_path(staged_path)
    if not staged_path.is_file():
        raise ValueError(f'Missing hashes.json in delta folder: {delta}')
    staged_bytes = staged_path.read_bytes()
    if json.loads(staged_bytes) != receipt:
        raise ValueError('Delta hashes.json does not match committed receipt')

    entry = receipt['files'][0]
    rel = entry['file']
    styles_path = delta / rel
    _assert_no_symlink_path(styles_path)
    if not styles_path.is_file():
        raise ValueError(f'Missing delta file: {styles_path}')
    styles_bytes = styles_path.read_bytes()
    if sha(styles_bytes) != entry['sha256'] or len(styles_bytes) != entry['bytes']:
        raise ValueError(f'Tampered delta file {rel}: sha256 {sha(styles_bytes)} bytes {len(styles_bytes)}')

    actual_count = _payload_style_count(styles_bytes, rel)
    if actual_count != entry['styleCount'] or actual_count != receipt['afterManifestBuildingStyles']['count']:
        raise ValueError(
            f'Payload style count ({actual_count}) disagrees with receipt ({entry["styleCount"]}) '
            f'or manifest key ({receipt["afterManifestBuildingStyles"]["count"]})'
        )

    patch_path = delta / PACK / 'manifest-patch.json'
    _assert_no_symlink_path(patch_path)
    if not patch_path.is_file():
        raise ValueError(f'Missing manifest-patch.json: {patch_path}')
    patch_bytes = patch_path.read_bytes()
    patch_obj = json.loads(patch_bytes)
    if patch_obj != {'buildingStyles': receipt['afterManifestBuildingStyles']}:
        raise ValueError(f'manifest-patch.json mismatch in {PACK}')

    sums_path = delta / 'SHA256SUMS'
    _assert_no_symlink_path(sums_path)
    if not sums_path.is_file():
        raise ValueError(f'Missing SHA256SUMS in delta folder: {delta}')
    expected_sums = _format_sha256sums([
        (rel, styles_bytes),
        (f'{PACK}/manifest-patch.json', patch_bytes),
        ('hashes.json', staged_bytes),
    ])
    if sums_path.read_bytes() != expected_sums:
        raise ValueError('SHA256SUMS mismatch in delta folder')

    return styles_bytes


def install(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
            observed_path: Path | None = None) -> str:
    """Install verified Judique styles delta into baked, backing up before file into <delta>/before/."""
    _assert_no_symlink_path(baked)
    receipt = json.loads(receipt_path.read_text())
    after_bytes = verify_delta(delta, receipt)
    entry = receipt['files'][0]
    rel = entry['file']
    pack_dir = baked / PACK
    styles_target = baked / rel
    manifest_target = pack_dir / 'manifest.json'
    backup_root = delta / 'before'
    backup = backup_root / rel
    for p in (pack_dir, styles_target, manifest_target, backup):
        _assert_no_symlink_path(p)
    if not pack_dir.is_dir() or not styles_target.is_file() or not manifest_target.is_file():
        raise ValueError(f'Missing live file in {PACK}')

    with _land_install_lock(baked, pack_dir):
        stale = _check_inputs(baked.resolve(), receipt, observed_path=observed_path)
        if stale:
            raise ValueError(f'STALE LAND: {", ".join(stale)}')

        live_bytes = styles_target.read_bytes()
        digest = sha(live_bytes)
        live_count = _payload_style_count(live_bytes, rel)
        manifest = json.loads(manifest_target.read_text())
        m_key = manifest.get('buildingStyles')
        before_key = receipt['beforeManifestBuildingStyles']
        after_key = receipt['afterManifestBuildingStyles']

        if digest == entry['before'] and m_key == before_key and live_count == before_key['count']:
            state = 'before'
        elif digest == entry['sha256'] and m_key == after_key and live_count == after_key['count']:
            state = 'after'
        elif digest == entry['sha256'] and m_key == before_key and live_count == after_key['count']:
            state = 'half-install'
        elif digest == entry['before'] and m_key == after_key and live_count == before_key['count']:
            state = 'half-rollback'
        else:
            raise ValueError(
                f'Unknown live bytes in {PACK}: building-styles={digest} count={live_count} manifest.buildingStyles={m_key}'
            )

        backup_present = False
        if backup.exists():
            if not backup.is_file():
                raise ValueError(f'Existing backup has wrong hash: {backup}')
            bk_bytes = backup.read_bytes()
            if sha(bk_bytes) != entry['before'] or _payload_style_count(bk_bytes, str(backup)) != before_key['count']:
                raise ValueError(f'Existing backup has wrong hash or style count: {backup}')
            backup_present = True

        if state in ('after', 'half-install') and not backup_present:
            raise ValueError(f'Missing backup for already-installed {PACK}: {backup}')

        if state == 'after':
            print(f'already installed ({entry["styleCount"]} styles match after receipt) in {baked}')
            return 'already-installed'

        if state in ('before', 'half-rollback') and not backup_present:
            _atomic_write(backup, live_bytes)

        if state in ('before', 'half-rollback'):
            _atomic_write(styles_target, after_bytes)
        if state in ('before', 'half-install'):
            _update_manifest_key(
                manifest_target,
                receipt['beforeManifestBuildingStyles'],
                receipt['afterManifestBuildingStyles'],
            )

        final_state, details = land_state(baked, receipt, observed_path=observed_path)
        if final_state != 'after':
            raise ValueError(f'Post-install verification failed ({final_state}): {details}')
        print(f'installed Judique building styles ({entry["styleCount"]} styles) into {baked}; backup in {backup_root}')
        return 'installed'


def rollback(delta: Path, baked: Path, *, receipt_path: Path = RECEIPT,
             observed_path: Path | None = None) -> str:
    """Restore backed-up before building-styles.json and manifest buildingStyles key in baked."""
    _assert_no_symlink_path(delta)
    _assert_no_symlink_path(baked)
    receipt = json.loads(receipt_path.read_text())
    validate_receipt(receipt)
    entry = receipt['files'][0]
    rel = entry['file']
    pack_dir = baked / PACK
    styles_target = baked / rel
    manifest_target = pack_dir / 'manifest.json'
    backup = delta / 'before' / rel
    for p in (pack_dir, styles_target, manifest_target, backup):
        _assert_no_symlink_path(p)
    if not pack_dir.is_dir() or not styles_target.is_file() or not manifest_target.is_file():
        raise ValueError(f'Missing live file in {PACK}')

    with _land_install_lock(baked, pack_dir):
        stale = _check_inputs(baked.resolve(), receipt, observed_path=observed_path)
        if stale:
            raise ValueError(f'STALE LAND: {", ".join(stale)}')

        live_bytes = styles_target.read_bytes()
        digest = sha(live_bytes)
        live_count = _payload_style_count(live_bytes, rel)
        manifest = json.loads(manifest_target.read_text())
        m_key = manifest.get('buildingStyles')
        before_key = receipt['beforeManifestBuildingStyles']
        after_key = receipt['afterManifestBuildingStyles']

        if digest == entry['before'] and m_key == before_key and live_count == before_key['count']:
            print(f'already at before state in {baked}')
            return 'already-before'
        elif digest == entry['sha256'] and m_key == after_key and live_count == after_key['count']:
            state = 'after'
        elif digest == entry['sha256'] and m_key == before_key and live_count == after_key['count']:
            state = 'half-install'
        elif digest == entry['before'] and m_key == after_key and live_count == before_key['count']:
            state = 'half-rollback'
        else:
            raise ValueError(f'Refusing rollback over unknown live bytes in {PACK}: {digest} count={live_count}')

        backup_bytes = None
        if state in ('after', 'half-install'):
            if not backup.is_file():
                raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')
            backup_bytes = backup.read_bytes()
            if sha(backup_bytes) != entry['before']:
                raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')
            bk_count = _payload_style_count(backup_bytes, str(backup))
            if bk_count != before_key['count']:
                raise ValueError(
                    f'Backup payload style count ({bk_count}) disagrees with receipt beforeManifestBuildingStyles.count ({before_key["count"]})'
                )

        if state in ('after', 'half-install'):
            _atomic_write(styles_target, backup_bytes)
        if state in ('after', 'half-rollback'):
            _update_manifest_key(
                manifest_target,
                receipt['afterManifestBuildingStyles'],
                receipt['beforeManifestBuildingStyles'],
            )

        final_state, details = land_state(baked, receipt, observed_path=observed_path)
        if final_state != 'before':
            raise ValueError(f'Post-rollback verification failed ({final_state}): {details}')
        print(f'rolled back Judique building styles in {baked}')
        return 'rolled-back'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='cmd', required=True)

    p_make = sub.add_parser('make', help='Bake Judique building styles into a NEW staging folder outside data/baked')
    p_make.add_argument('source', type=Path, help='Baked land root containing live areas/judique')
    p_make.add_argument('output', type=Path, help='NEW staging folder outside data/baked and data/site (real path, no symlink)')
    p_make.add_argument('--record', action='store_true', help='Skip committed hashes.json comparison when recording')

    p_verify = sub.add_parser('verify', help='Verify a staged delta folder and optional baked land root')
    p_verify.add_argument('delta', type=Path)
    p_verify.add_argument('baked', type=Path, nargs='?')

    p_install = sub.add_parser('install', help='Install verified delta into a baked land root (main thread only)')
    p_install.add_argument('delta', type=Path)
    p_install.add_argument('baked', type=Path)

    p_rollback = sub.add_parser('rollback', help='Restore backed-up before building-styles.json and manifest key')
    p_rollback.add_argument('delta', type=Path)
    p_rollback.add_argument('baked', type=Path)

    args = parser.parse_args()
    if args.cmd == 'make':
        make(args.source, args.output, verify=not args.record)
    elif args.cmd == 'verify':
        receipt = json.loads(RECEIPT.read_text())
        verify_delta(args.delta, receipt)
        print(f'PASS delta verified: {args.delta}')
        if args.baked is not None:
            state, details = land_state(args.baked, receipt)
            print(f'land state: {state}')
            if state == 'mixed':
                raise SystemExit(f'FAIL mixed/unknown land: {details}')
    elif args.cmd == 'install':
        install(args.delta, args.baked)
    elif args.cmd == 'rollback':
        rollback(args.delta, args.baked)


if __name__ == '__main__':
    main()
