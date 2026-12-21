#!/usr/bin/env python3
"""Stage the Granville Green track removal (NSTDB ROADSEGID 56732 on road 296)."""
import argparse
import importlib
import json
import os
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
RECEIPT = HERE / 'hashes.json'
REEVES_RECEIPT = HERE.parent / 'reeves-delta/hashes.json'
ROADSIDE_RECEIPT = HERE.parent / 'reeves-delta/roadside-hashes.json'
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parents[1] / 'pipeline'))
C = importlib.import_module('cleveland-delta.patch')
REEVES = importlib.import_module('reeves-delta.patch')
AREA, PACK = C.AREA_ID, C.PACK

ROAD_ID = 296
DROPPED_SEG_ID = 56732
KEPT_SEG_ID = 849035


def _load_nstdb_segment(r23, box, target_seg_id):
    """Read one raw NSTDB road segment by ROADSEGID, clipped to the area mid box."""
    from osgeo import ogr
    tr = r23.transform()
    path = f'{r23.RAW}/vectors/BASE_NSTDB_10k_Roads_WM84__05_bridges.geojson'
    ds = ogr.Open(path)
    if ds is None:
        raise FileNotFoundError(f'Missing raw road vectors: {path}')
    for feat in ds.GetLayer(0):
        props = dict(feat.items())
        if props.get('ROADSEGID') != target_seg_id:
            continue
        geom = feat.GetGeometryRef().Clone()
        geom.Transform(tr)
        parts = list(r23.lines(geom.Intersection(box)))
        if len(parts) != 1:
            raise ValueError(f'Expected 1 line part for ROADSEGID {target_seg_id}, got {len(parts)}')
        part = parts[0]
        pts = [(round(part.GetX(i), 3), round(part.GetY(i), 3)) for i in range(part.GetPointCount())]
        name = r23.canonical(props.get('STREET'))
        return (name, 4, r23.is_bridge(props), pts)
    raise ValueError(f'Missing ROADSEGID {target_seg_id} in {path}')


def trim_road_296(roads, manifest):
    """Replace road 296's merged polyline with ROADSEGID 849035 alone, keeping all road IDs unchanged."""
    os.environ['MMM_AREA'] = AREA
    r23 = importlib.import_module('23_bake_roads')
    if DROPPED_SEG_ID not in r23.AREA.dropped_roads:
        raise ValueError(f'Expected ROADSEGID {DROPPED_SEG_ID} in POINTTUPPER.dropped_roads')
    if KEPT_SEG_ID in r23.AREA.dropped_roads:
        raise ValueError(f'ROADSEGID {KEPT_SEG_ID} must not be dropped')

    box = r23.rectangle(manifest['mid'])
    kept_item = None
    for props, name, geom, rail in r23.source_roads():
        sid = props.get('ROADSEGID')
        if sid == DROPPED_SEG_ID:
            raise ValueError(f'23_bake_roads.source_roads() did not drop ROADSEGID {DROPPED_SEG_ID}')
        if sid == KEPT_SEG_ID:
            if rail:
                raise ValueError(f'Unexpected rail flag on ROADSEGID {KEPT_SEG_ID}')
            parts = list(r23.lines(geom.Intersection(box)))
            if len(parts) != 1:
                raise ValueError(f'Expected 1 line part for ROADSEGID {KEPT_SEG_ID}, got {len(parts)}')
            part = parts[0]
            pts = [(round(part.GetX(i), 3), round(part.GetY(i), 3)) for i in range(part.GetPointCount())]
            kept_item = (name, 4, r23.is_bridge(props), pts)
    if kept_item is None:
        raise ValueError(f'23_bake_roads.source_roads() did not yield ROADSEGID {KEPT_SEG_ID}')

    dropped_item = _load_nstdb_segment(r23, box, DROPPED_SEG_ID)
    merged_before = list(r23.merge([dropped_item, kept_item]))
    if len(merged_before) != 1:
        raise ValueError('Expected ROADSEGID 56732 and 849035 to merge into one road before drop')
    expected_before_pts = r23.drop_close(r23.smooth_line(merged_before[0]['pts']))

    merged_after = list(r23.merge([kept_item]))
    if len(merged_after) != 1:
        raise ValueError('Expected ROADSEGID 849035 alone to merge into one road')
    after_pts = r23.drop_close(r23.smooth_line(merged_after[0]['pts']))

    matches = [i for i, r in enumerate(roads) if r['id'] == ROAD_ID]
    if len(matches) != 1:
        raise ValueError(f'Expected one road {ROAD_ID}, found {len(matches)}')
    idx = matches[0]
    road = roads[idx]
    if road.get('kind') != 4 or road.get('name') is not None or road.get('bridge'):
        raise ValueError(f'Unexpected metadata on road {ROAD_ID}: {road}')
    if road['pts'] != expected_before_pts:
        raise ValueError(f'Installed road {ROAD_ID} does not match NSTDB 56732+849035 merge')

    updated = list(roads)
    updated[idx] = dict(road, pts=after_pts)
    return updated


def _assert_unchanged_dependents(src, manifest, old_roads, new_roads):
    """Prove that buildings, props, streams, trees and paved tiles need no change."""
    import numpy as np
    from shapely import LineString, box, distance, points
    import paved

    buildings = json.loads((src / 'buildings.json').read_bytes())['buildings']
    if any(b.get('nearRoad') == ROAD_ID or (b.get('site') or {}).get('nearRoad') == ROAD_ID for b in buildings):
        raise ValueError(f'A building references road {ROAD_ID}')

    props = json.loads((src / 'props.json').read_bytes())
    for key in ('mailboxes', 'communityBoxes', 'poles', 'serviceDrops'):
        if any(item.get('road') == ROAD_ID or item.get('roadId') == ROAD_ID for item in props.get(key, ())):
            raise ValueError(f'props.{key} references road {ROAD_ID}')

    streams = json.loads((src / 'streams.json').read_bytes())
    if any(c.get('road') == ROAD_ID for c in streams.get('culverts', ())):
        raise ValueError(f'A culvert references road {ROAD_ID}')

    added = REEVES.segments(new_roads) - REEVES.segments(old_roads)
    added_lines = [(LineString([a, b]), w) for a, b, w, _ in added]
    index = json.loads((src / 'paved/index.json').read_bytes())
    for name in index['tiles']:
        bounds = paved.tile_bounds(name, index['origin'])
        near = [(line, w) for line, w in added_lines if box(*bounds).distance(line) <= w]
        if not near:
            continue
        cells = np.fromfile(src / 'paved' / name, np.uint8).reshape(paved.SIDE, paved.SIDE)
        rows, cols = cells.nonzero()
        if not len(rows):
            continue
        centres = points(bounds[0] + (cols + 0.5) * paved.RES, bounds[3] - (rows + 0.5) * paved.RES)
        if np.logical_or.reduce([distance(centres, line) < w for line, w in near]).any():
            raise ValueError(f'Paved tile {name} overlaps updated road {ROAD_ID}')

    trees = importlib.import_module('28_bake_trees')
    new_road = next(r for r in new_roads if r['id'] == ROAD_ID)
    tfield = trees.tree_field([new_road])
    radius = float(tfield.a[:, 4].max())
    for name in manifest['trees']['tiles']:
        west, south, east, north = trees.f.corridor.bounds(8, *map(int, name.split('_')))
        ids = tfield.query(west - radius, south - radius, east + radius, north + radius)
        if not len(ids):
            continue
        records = np.frombuffer((src / '8' / f'{name}.t.bin').read_bytes(), dtype=trees.RECORD)
        x = west + records['x'] / 256
        y = north - records['y'] / 256
        for n in ids:
            if not (tfield.d2(x, y, n) > tfield.a[n, 4] ** 2).all():
                raise ValueError(f'Tree tile {name} intersects updated road {ROAD_ID}')


def _check_road_field_edges(src, out, manifest):
    """Check every shared edge of every staged .r.png tile against its neighbours."""
    import numpy as np
    from osgeo import gdal

    def read_tile(level, name):
        rel = Path(level) / f'{name}.r.png'
        path = out / rel if (out / rel).is_file() else src / rel
        return gdal.Open(str(path)).ReadAsArray()

    for level, names in manifest['roads']['levels'].items():
        level_dir = out / level
        if not level_dir.is_dir():
            continue
        present = {tuple(map(int, n.split('_'))): n for n in names}
        for path in sorted(level_dir.glob('*.r.png')):
            name = path.name[:-6]
            i, j = map(int, name.split('_'))
            a = read_tile(level, name)
            for (di, dj), mine, theirs in (
                ((-1, 0), a[:, :, 0], (slice(None), slice(None), -1)),
                ((1, 0), a[:, :, -1], (slice(None), slice(None), 0)),
                ((0, -1), a[:, 0, :], (slice(None), -1, slice(None))),
                ((0, 1), a[:, -1, :], (slice(None), 0, slice(None))),
            ):
                nb = present.get((i + di, j + dj))
                if nb is not None and not np.array_equal(mine, read_tile(level, nb)[theirs]):
                    raise ValueError(f'Road field edge mismatch at L{level} {name} vs {nb}')


def require_predecessor(baked, receipt):
    """Require Reeves Street land cleanly installed (pre- or post-roadside, never mixed)."""
    baked_root = baked.resolve()
    reeves_receipt = json.loads(REEVES_RECEIPT.read_bytes())
    C.validate_receipt(reeves_receipt)
    roadside_files = {}
    if ROADSIDE_RECEIPT.is_file():
        roadside_receipt = json.loads(ROADSIDE_RECEIPT.read_bytes())
        C.validate_receipt(roadside_receipt)
        roadside_files = {e['file']: e for e in roadside_receipt['files']}
    marker_err = C._check_corridor_marker(baked_root, PACK)
    if marker_err:
        raise ValueError(f'Predecessor check failed: {marker_err}')
    manifest_rel = f'{PACK}/manifest.json'
    C._assert_no_inner_symlinks(baked_root, manifest_rel)
    manifest_path = baked_root / manifest_rel
    if not manifest_path.is_file():
        raise ValueError(f'Missing live manifest: {manifest_path}')
    manifest = json.loads(manifest_path.read_bytes())
    if manifest.get('mid') != reeves_receipt['afterMid']:
        raise ValueError('Predecessor Reeves Street mid mismatch')
    for key in reeves_receipt['manifestKeys']:
        if manifest.get(key) != reeves_receipt['afterManifest'].get(key):
            raise ValueError(f'Incomplete Reeves Street predecessor: manifest[{key}] is not installed')
    gg_files = {e['file']: e for e in receipt.get('files', ())}
    roadside_states = set()
    for entry in reeves_receipt['files']:
        rel = entry['file']
        C._assert_no_inner_symlinks(baked_root, rel)
        path = baked_root / rel
        if not path.is_file():
            raise ValueError(f'Incomplete Reeves Street predecessor: missing {rel}')
        digest = C.sha(path.read_bytes())
        if rel in gg_files:
            allowed = (gg_files[rel]['before'], gg_files[rel]['sha256'])
            if digest not in allowed:
                raise ValueError(f'Incomplete Reeves Street predecessor: {rel} has unexpected hash {digest}')
        elif rel in roadside_files:
            if digest == roadside_files[rel]['sha256']:
                roadside_states.add('after')
            elif digest == roadside_files[rel]['before']:
                roadside_states.add('before')
            else:
                raise ValueError(f'Incomplete Reeves Street predecessor: {rel} is not at Reeves after-state')
        elif digest != entry['sha256']:
            raise ValueError(f'Incomplete Reeves Street predecessor: {rel} is not at Reeves after-state')
    if len(roadside_states) > 1:
        raise ValueError('Incomplete Reeves Street predecessor: mixed roadside files')


def verify(baked, receipt):
    require_predecessor(baked, receipt)
    state, details = C.land_state(baked, receipt)
    if state == 'mixed':
        raise ValueError(f'Mixed Granville Green track land: {details[:5]}')
    return state


def install(delta, baked, *, receipt_path=RECEIPT):
    receipt = json.loads(Path(receipt_path).read_bytes())
    require_predecessor(baked, receipt)
    return C.install(delta, baked, receipt_path=receipt_path, later=())


def rollback(delta, baked, *, receipt_path=RECEIPT):
    receipt = json.loads(Path(receipt_path).read_bytes())
    require_predecessor(baked, receipt)
    return C.rollback(delta, baked, receipt_path=receipt_path, later=())


def build(baked, output, *, record=False):
    C.assert_safe_stage_output(output, baked)
    expected = None if record or not RECEIPT.exists() else json.loads(RECEIPT.read_bytes())
    if expected is not None:
        if verify(baked, expected) != 'before':
            raise ValueError('Build needs the pre-removal (post-Reeves) land')
    else:
        require_predecessor(baked, dict(files=[]))
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        stage = Path(tmp) / 'delta'
        receipt = build_files(baked, stage, expected)
        stage.rename(output)
        return receipt


def build_files(baked, output, expected):
    os.environ['MMM_AREA'] = AREA
    src, out = baked / PACK, output / PACK

    def read(name):
        return json.loads((src / name).read_bytes())

    manifest = read('manifest.json')
    data = read('roads.json')
    old = data['roads']
    data['roads'] = trim_road_296(old, manifest)
    _assert_unchanged_dependents(src, manifest, old, data['roads'])

    out.mkdir(parents=True)
    road_bytes = C.compact_json(data).rstrip(b'\n')
    (out / 'roads.json').write_bytes(road_bytes)
    (out / 'cemeteries.json').write_bytes(C.compact_json(
        REEVES.cemeteries(read('cemeteries.json'), old, data['roads'], road_bytes)))
    REEVES.fields(src, out, manifest, old, data)
    _check_road_field_edges(src, out, manifest)

    files = []
    for path in sorted(out.rglob('*')):
        if path.is_file():
            rel = path.relative_to(output).as_posix()
            files.append(dict(
                file=rel,
                before=C.sha((baked / rel).read_bytes()),
                sha256=C.sha(path.read_bytes()),
                bytes=path.stat().st_size,
            ))

    receipt = dict(
        version=1,
        area=AREA,
        pack=PACK,
        manifestKeys=['height'],
        beforeMid=manifest['mid'],
        afterMid=manifest['mid'],
        beforeManifest=dict(height=manifest['height']),
        afterManifest=dict(height=manifest['height']),
        files=files,
        counts=dict(
            replaced=len(files),
            added=0,
            removed=0,
            totalFiles=len(files),
            totalBytes=sum(e['bytes'] for e in files),
        ),
    )
    C.validate_receipt(receipt)
    if expected is not None and receipt != expected:
        raise ValueError('Rebuilt files differ from the committed hashes')
    (out / 'manifest-patch.json').write_bytes(C.compact_json(receipt['afterManifest']))
    (output / 'hashes.json').write_bytes(C.pretty_json(receipt))
    print(receipt['counts'])
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    build_cmd = commands.add_parser('build')
    build_cmd.add_argument('baked', type=Path)
    build_cmd.add_argument('output', type=Path)
    build_cmd.add_argument('--record', action='store_true')
    for name in ('verify', 'install', 'rollback'):
        cmd = commands.add_parser(name)
        cmd.add_argument('delta', type=Path, **({'nargs': '?'} if name == 'verify' else {}))
        cmd.add_argument('baked', type=Path)
    args = parser.parse_args()
    if args.command == 'build':
        build(args.baked, args.output, record=args.record)
        return
    receipt = json.loads(RECEIPT.read_bytes())
    if args.command == 'verify':
        if args.delta:
            C.verify_delta(args.delta, receipt)
        print(verify(args.baked, receipt))
    else:
        action = install if args.command == 'install' else rollback
        action(args.delta, args.baked, receipt_path=RECEIPT)


if __name__ == '__main__':
    main()
