#!/usr/bin/env python3
"""Build, verify, install or roll back the Judique building styles land delta.

Runs pipeline step 30 (pipeline/30_bake_building_styles.py) for areas/judique against the
installed land and pipeline/observed_styles_judique.json. Updates only
areas/judique/building-styles.json and the buildingStyles key in areas/judique/manifest.json;
all other files and manifest keys stay untouched. Never writes inside data/baked during make.
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RECEIPT = HERE / 'hashes.json'
AREA_ID = 'judique'
PACK = 'areas/judique'
OBSERVED_REL = 'pipeline/observed_styles_judique.json'
STEP30_PATH = ROOT / 'pipeline/30_bake_building_styles.py'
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
    for rel in (f'{PACK}/manifest.json', f'{PACK}/buildings.json', f'{PACK}/roads.json', f'{PACK}/building-styles.json'):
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
                'file': f'{PACK}/building-styles.json',
                'before': sha(before_bytes),
                'beforeBytes': len(before_bytes),
                'sha256': sha(after_bytes),
                'bytes': len(after_bytes),
                'styleCount': len(data['styles']),
                'houseCount': len(houses),
            },
        ],
    }
    if verify:
        committed = json.loads(receipt_path.read_text())
        if report != committed:
            raise ValueError('STALE RECEIPT: generated delta differs from committed hashes.json; do not install')

    patch_bytes = compact_json({'buildingStyles': after_key})
    report_bytes = pretty_json(report)
    sums_bytes = _format_sha256sums([
        (f'{PACK}/building-styles.json', after_bytes),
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
    inputs = receipt.get('inputs', {})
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
    baked_r = baked.resolve()
    entry = receipt['files'][0]
    rel = entry['file']
    manifest_rel = f'{receipt["pack"]}/manifest.json'
    _assert_no_inner_symlinks(baked_r, rel)
    _assert_no_inner_symlinks(baked_r, manifest_rel)
    styles_path = baked_r / rel
    manifest_path = baked_r / manifest_rel
    if not styles_path.is_file() or not manifest_path.is_file():
        return 'mixed', [f'{receipt["pack"]}: missing building-styles.json or manifest.json']

    stale = _check_inputs(baked_r, receipt, observed_path=observed_path)
    if stale:
        return 'mixed', stale

    digest = sha(styles_path.read_bytes())
    manifest = json.loads(manifest_path.read_text())
    m_key = manifest.get('buildingStyles')
    if digest == entry['before'] and m_key == receipt['beforeManifestBuildingStyles']:
        return 'before', []
    if digest == entry['sha256'] and m_key == receipt['afterManifestBuildingStyles']:
        return 'after', []
    return 'mixed', [f'{rel}={digest[:12]} manifest.buildingStyles={m_key}']


def verify_delta(delta: Path, receipt: dict) -> bytes:
    """Verify staged hashes.json, building-styles.json, manifest-patch.json, and SHA256SUMS."""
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

    patch_path = delta / receipt['pack'] / 'manifest-patch.json'
    _assert_no_symlink_path(patch_path)
    if not patch_path.is_file():
        raise ValueError(f'Missing manifest-patch.json: {patch_path}')
    patch_bytes = patch_path.read_bytes()
    patch_obj = json.loads(patch_bytes)
    if patch_obj != {'buildingStyles': receipt['afterManifestBuildingStyles']}:
        raise ValueError(f'manifest-patch.json mismatch in {receipt["pack"]}')

    sums_path = delta / 'SHA256SUMS'
    _assert_no_symlink_path(sums_path)
    if not sums_path.is_file():
        raise ValueError(f'Missing SHA256SUMS in delta folder: {delta}')
    expected_sums = _format_sha256sums([
        (rel, styles_bytes),
        (f'{receipt["pack"]}/manifest-patch.json', patch_bytes),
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
    pack = receipt['pack']
    rel = entry['file']
    styles_target = baked / rel
    manifest_target = baked / pack / 'manifest.json'
    backup_root = delta / 'before'
    backup = backup_root / rel
    for p in (styles_target, manifest_target, backup):
        _assert_no_symlink_path(p)
    if not styles_target.is_file() or not manifest_target.is_file():
        raise ValueError(f'Missing live file in {pack}')

    stale = _check_inputs(baked.resolve(), receipt, observed_path=observed_path)
    if stale:
        raise ValueError(f'STALE LAND: {", ".join(stale)}')

    live_bytes = styles_target.read_bytes()
    digest = sha(live_bytes)
    manifest = json.loads(manifest_target.read_text())
    m_key = manifest.get('buildingStyles')

    if digest == entry['before'] and m_key == receipt['beforeManifestBuildingStyles']:
        state = 'before'
    elif digest == entry['sha256'] and m_key == receipt['afterManifestBuildingStyles']:
        state = 'after'
    elif digest == entry['sha256'] and m_key == receipt['beforeManifestBuildingStyles']:
        state = 'half-install'
    elif digest == entry['before'] and m_key == receipt['afterManifestBuildingStyles']:
        state = 'half-rollback'
    else:
        raise ValueError(f'Unknown live bytes in {pack}: building-styles={digest} manifest.buildingStyles={m_key}')

    backup_present = False
    if backup.exists():
        if not backup.is_file() or sha(backup.read_bytes()) != entry['before']:
            raise ValueError(f'Existing backup has wrong hash: {backup}')
        backup_present = True

    if state in ('after', 'half-install') and not backup_present:
        raise ValueError(f'Missing backup for already-installed {pack}: {backup}')

    if state == 'after':
        print(f'already installed ({entry["styleCount"]} styles match after receipt) in {baked}')
        return 'already-installed'

    if state in ('before', 'half-rollback') and not backup_present:
        _atomic_write(backup, live_bytes)

    if state in ('before', 'half-rollback'):
        _atomic_write(styles_target, after_bytes)
    if state in ('before', 'half-install'):
        updated_manifest = dict(manifest)
        updated_manifest['buildingStyles'] = receipt['afterManifestBuildingStyles']
        _atomic_write(manifest_target, compact_json(updated_manifest))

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
    entry = receipt['files'][0]
    pack = receipt['pack']
    rel = entry['file']
    styles_target = baked / rel
    manifest_target = baked / pack / 'manifest.json'
    backup = delta / 'before' / rel
    for p in (styles_target, manifest_target, backup):
        _assert_no_symlink_path(p)
    if not styles_target.is_file() or not manifest_target.is_file():
        raise ValueError(f'Missing live file in {pack}')

    stale = _check_inputs(baked.resolve(), receipt, observed_path=observed_path)
    if stale:
        raise ValueError(f'STALE LAND: {", ".join(stale)}')

    digest = sha(styles_target.read_bytes())
    manifest = json.loads(manifest_target.read_text())
    m_key = manifest.get('buildingStyles')

    if digest == entry['before'] and m_key == receipt['beforeManifestBuildingStyles']:
        print(f'already at before state in {baked}')
        return 'already-before'
    elif digest == entry['sha256'] and m_key == receipt['afterManifestBuildingStyles']:
        state = 'after'
    elif digest == entry['sha256'] and m_key == receipt['beforeManifestBuildingStyles']:
        state = 'half-install'
    elif digest == entry['before'] and m_key == receipt['afterManifestBuildingStyles']:
        state = 'half-rollback'
    else:
        raise ValueError(f'Refusing rollback over unknown live bytes in {pack}: {digest}')

    backup_bytes = None
    if state in ('after', 'half-install'):
        if not backup.is_file():
            raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')
        backup_bytes = backup.read_bytes()
        if sha(backup_bytes) != entry['before']:
            raise ValueError(f'Missing or mismatched backup for {rel}: {backup}')

    if state in ('after', 'half-install'):
        _atomic_write(styles_target, backup_bytes)
    if state in ('after', 'half-rollback'):
        restored_manifest = dict(manifest)
        restored_manifest['buildingStyles'] = receipt['beforeManifestBuildingStyles']
        _atomic_write(manifest_target, compact_json(restored_manifest))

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
