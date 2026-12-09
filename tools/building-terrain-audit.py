#!/usr/bin/env python3
"""Compare installed building footprints with the nearest baked terrain mesh.

This measures the terrain triangles before runtime site grading and road cuts.
Run with Pillow installed and pass the baked land directory.
"""
import argparse
import base64
import hashlib
from collections import defaultdict
from functools import lru_cache
import io
import json
import math
import os
from pathlib import Path
import struct
import tempfile

from PIL import Image


def terrain_sampler(root, read_bytes=None):
    read = read_bytes or (lambda rel: (root / rel).read_bytes())
    manifest = json.loads(read('manifest.json'))
    levels = sorted(((int(level), set(keys)) for level, keys in manifest['levels'].items()),
                    reverse=True)
    west, north = manifest['origin']
    scale, offset = (manifest['height'][key] for key in ('scale', 'offset'))

    @lru_cache(maxsize=64)
    def tile(level, key):
        with Image.open(io.BytesIO(read(f'{level}/{key}.png'))) as image:
            return image.convert('RGB').tobytes()

    def sample(x, y):
        for level, keys in levels:
            size = manifest['size'] / 2**level
            i, j = math.floor((x - west) / size), math.floor((north - y) / size)
            key = f'{i}_{j}'
            if key not in keys:
                continue
            segments = 128 if level >= 7 else 64
            a, b = ((x - west) / size - i) * segments, ((north - y) / size - j) * segments
            col, row = min(int(a), segments - 1), min(int(b), segments - 1)
            u, v = a - col, b - row
            step = 256 // segments
            pixels = tile(level, key)

            def height(dx, dy):
                k = 3 * step * ((row + dy) * 257 + col + dx)
                return (256 * pixels[k] + pixels[k + 1]) * scale + offset

            if u + v <= 1:
                h = height(0, 0)
                return h + (height(1, 0) - h) * u + (height(0, 1) - h) * v
            h = height(1, 1)
            return h + (height(0, 1) - h) * (1 - u) + (height(1, 0) - h) * (1 - v)
        raise ValueError(f'No baked tile covers {x}, {y}')

    spacing = manifest['size'] / (2**levels[0][0] * 128)
    return sample, (west, north, spacing)


def mesh_extents(points, sample, lattice):
    """The extrema of a clipped triangle lie at its corners."""
    west, north, spacing = lattice
    polygon = [((x - west) / spacing, (north - y) / spacing) for x, y in points]
    edges = list(zip(polygon, polygon[1:] + polygon[:1]))
    xs, ys = zip(*polygon)
    candidates = set(polygon)
    for (ax, ay), (bx, by) in edges:
        # Every possible live-tile mesh grid line and diagonal lies on this lattice.
        for start, end in ((ax, bx), (ay, by), (ax + ay, bx + by)):
            for line in range(math.floor(min(start, end)) + 1, math.ceil(max(start, end))):
                t = (line - start) / (end - start)
                candidates.add((ax + t * (bx - ax), ay + t * (by - ay)))
    for y in range(math.ceil(min(ys)), math.ceil(max(ys))):
        crossings = sorted(ax + (y - ay) * (bx - ax) / (by - ay)
                           for (ax, ay), (bx, by) in edges if (ay > y) != (by > y))
        for left, right in zip(crossings[::2], crossings[1::2]):
            candidates.update((x, y) for x in range(math.ceil(left), math.floor(right) + 1))
    heights = [sample(west + x * spacing, north - y * spacing) for x, y in candidates]
    return min(heights), max(heights)


def _building_group_key(building):
    # Wings of a single ordinary building must retain one shared floor.
    # Blocks and tanks represent separately measured structures.
    return building['id'] if building.get('shape') else building.get('buildingId', building['id'])


def _pack_extents(root, *, area=None, read_bytes=None, has_file=None):
    read = read_bytes or (lambda rel: (root / rel).read_bytes())
    exists = has_file or (lambda rel: (root / rel).is_file())
    if not exists('buildings.json'):
        return None
    area = area or ('mabou' if root.name == 'terrain' else root.name)
    sample, lattice = terrain_sampler(root, read_bytes=read)
    source_bytes = read('buildings.json')
    source_hash = hashlib.sha256(source_bytes).hexdigest()
    buildings = json.loads(source_bytes)['buildings']
    corners = {b['id']: [sample(x, y) for x, y in b['footprint']] for b in buildings}
    lows = defaultdict(lambda: math.inf)
    highs = defaultdict(lambda: -math.inf)
    min_grounds = defaultdict(lambda: math.inf)
    max_grounds = defaultdict(lambda: -math.inf)
    raised = set()
    anchors = {}
    for building in buildings:
        low, high = mesh_extents(building['footprint'], sample, lattice)
        key = _building_group_key(building)
        lows[key] = min(lows[key], low)
        highs[key] = max(highs[key], high, building['ground'])
        min_grounds[key] = min(min_grounds[key], building['ground'])
        max_grounds[key] = max(max_grounds[key], building['ground'])
        if high > building['ground'] + 0.15:
            raised.add(key)
        if key not in anchors or building['id'] == key:
            site = building.get('site', building)
            fp = site.get('footprint') or building['footprint']
            cx = site['x'] if 'x' in site else sum(p[0] for p in fp) / len(fp)
            cy = site['y'] if 'y' in site else sum(p[1] for p in fp) / len(fp)
            anchors[key] = (cx, cy, building.get('shape'), building['ground'])
    return dict(
        root=root, area=area, source_hash=source_hash, buildings=buildings,
        corners=corners, lows=dict(lows), highs=dict(highs),
        min_grounds=dict(min_grounds), max_grounds=dict(max_grounds),
        raised=raised, anchors=anchors,
    )


def _encode_companion(source_hash, corrections):
    rows = bytearray()
    prev_id = 0
    for building_id, (raise_cm, depth_cm) in sorted(corrections.items()):
        rows.extend(struct.pack('<IHH', building_id - prev_id, raise_cm, depth_cm))
        prev_id = building_id
    return dict(source=source_hash, rows=base64.b64encode(rows).decode('ascii'))


def _build_corrections(pack, unified_by_key=None):
    corrections = {}
    for building in pack['buildings']:
        key = _building_group_key(building)
        if unified_by_key is not None and key in unified_by_key:
            low, high, is_raised = unified_by_key[key]
        else:
            low, high = pack['lows'][key], pack['highs'][key]
            is_raised = key in pack['raised']
        if is_raised:
            floor_cm = math.ceil(max(high, building['ground']) * 100)
            low_cm = math.floor(low * 100)
            raise_cm = floor_cm - round(building['ground'] * 100)
            depth_cm = floor_cm - low_cm
            if raise_cm < 0 or depth_cm < 0 or raise_cm > 65535 or depth_cm > 65535:
                raise ValueError(f"{pack['area']}:{building['id']} foundation out of uint16 range: raise={raise_cm}, depth={depth_cm}")
            corrections[building['id']] = (raise_cm, depth_cm)
    return corrections


def _unify_pack_extents(packs):
    """Unify (low, high, raised) across sibling areas for shared buildings matched by UTM anchor (<= 1.0 m)."""
    clusters = []
    grid = defaultdict(list)
    for pack in packs:
        for key, (x, y, shape, _ground) in pack['anchors'].items():
            low, high = pack['lows'][key], pack['highs'][key]
            min_g, max_g = pack['min_grounds'][key], pack['max_grounds'][key]
            is_raised = key in pack['raised']
            gx, gy = int(x // 10), int(y // 10)
            found = None
            best_d = 1.0
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for ci in grid.get((gx + dx, gy + dy), ()):
                        c = clusters[ci]
                        if c['shape'] != shape:
                            continue
                        d = math.hypot(x - c['x'], y - c['y'])
                        if d <= best_d:
                            best_d = d
                            found = ci
            if found is None:
                ci = len(clusters)
                clusters.append(dict(
                    x=x, y=y, shape=shape,
                    low=low, high=high, min_ground=min_g, max_ground=max_g,
                    raised=is_raised,
                    members=[(pack['area'], key)],
                ))
                grid[gx, gy].append(ci)
            else:
                c = clusters[found]
                c['low'] = min(c['low'], low)
                c['high'] = max(c['high'], high)
                c['min_ground'] = min(c['min_ground'], min_g)
                c['max_ground'] = max(c['max_ground'], max_g)
                c['raised'] = c['raised'] or is_raised
                c['members'].append((pack['area'], key))
    unified = defaultdict(dict)
    for c in clusters:
        cross_area = len(c['members']) > 1
        ground_differs = cross_area and round(c['max_ground'] * 100) != round(c['min_ground'] * 100)
        cluster_raised = c['raised'] or (cross_area and c['high'] > c['min_ground'] + 0.15) or ground_differs
        entry = (c['low'], c['high'], cluster_raised)
        for area, key in c['members']:
            unified[area][key] = entry
    return unified


def _baked_root_for(pack_root):
    if pack_root.name == 'terrain':
        baked = pack_root.parent
    elif pack_root.parent.name == 'areas':
        baked = pack_root.parent.parent
    else:
        return None
    if (baked / 'terrain' / 'buildings.json').is_file() or (baked / 'areas').is_dir():
        return baked
    return None


def _discover_pack_roots(baked):
    roots = []
    if (baked / 'terrain' / 'buildings.json').is_file():
        roots.append(baked / 'terrain')
    areas_dir = baked / 'areas'
    if areas_dir.is_dir():
        for child in sorted(areas_dir.iterdir()):
            if (child / 'buildings.json').is_file():
                roots.append(child)
    return roots


def _write_companion(output_dest, companion_ref, companion_data):
    if output_dest.is_symlink():
        raise ValueError(f'Refusing to write through symlink: {output_dest}')
    if companion_ref is not None and output_dest.resolve() == companion_ref.resolve():
        raise ValueError('Output must be separate from the installed land')
    output_dest.parent.mkdir(parents=True, exist_ok=True)
    payload = (json.dumps(companion_data, separators=(',', ':')) + '\n').encode('utf-8')
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{output_dest.name}.tmp-', dir=str(output_dest.parent))
    temporary = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as handle:
            handle.write(payload)
        os.replace(temporary, output_dest)
    except Exception:
        if temporary.exists():
            temporary.unlink()
        raise


def audit_pack(root, *, area=None, output_dest=None, verify=False, read_bytes=None, has_file=None, unified_by_key=None, pack=None):
    read = read_bytes or (lambda rel: (root / rel).read_bytes())
    exists = has_file or (lambda rel: (root / rel).is_file())
    if not exists('buildings.json'):
        return [], 0
    area = area or ('mabou' if root.name == 'terrain' else root.name)
    if pack is None:
        pack = _pack_extents(root, area=area, read_bytes=read, has_file=exists)
    companion = root / 'building-foundations.json'
    installed = json.loads(read('building-foundations.json')) if exists('building-foundations.json') else {}
    if not isinstance(installed, dict):
        raise ValueError(f'{area}: foundation data must be a JSON object')
    installed_floors = {}
    if installed.get('source') == pack['source_hash']:
        building_id = 0
        for delta, raise_cm, depth_cm in struct.iter_unpack('<IHH', base64.b64decode(installed['rows'], validate=True)):
            building_id += delta
            installed_floors[building_id] = raise_cm

    corrections = _build_corrections(pack, unified_by_key=unified_by_key)
    failures = []
    for building in pack['buildings']:
        heights = pack['corners'][building['id']]
        raise_cm = corrections.get(building['id'], (0, 0))[0] if output_dest else installed_floors.get(building['id'], 0)
        floor = building['ground'] + raise_cm / 100
        excess = max(heights) - floor
        if excess > 0.5:
            failures.append(dict(area=area, id=building['id'], ground=building['ground'],
                                 heights=heights, excess=excess))
    companion_data = _encode_companion(pack['source_hash'], corrections)
    if verify:
        matched = (installed == companion_data)
        # Accept cross-area unified foundations when verifying a single pack inside a multi-area baked root.
        if not matched and unified_by_key is None:
            baked = _baked_root_for(root)
            if baked is not None:
                siblings = _discover_pack_roots(baked)
                if len(siblings) > 1:
                    all_packs = [
                        pack if r.resolve() == root.resolve() else _pack_extents(r)
                        for r in siblings
                    ]
                    unified_map = _unify_pack_extents([p for p in all_packs if p is not None])
                    u_corr = _build_corrections(pack, unified_by_key=unified_map.get(pack['area']))
                    matched = (installed == _encode_companion(pack['source_hash'], u_corr))
        if not matched:
            raise ValueError(f'{area}: foundation data is missing or differs from the current mesh')
    if verify and failures:
        raise ValueError(f'{area}: {len(failures)} building(s) exceed foundation threshold')
    if output_dest:
        _write_companion(output_dest, companion, companion_data)
    return failures, len(pack['buildings'])


def audit(baked, output=None, verify=False, unify=True):
    roots = _discover_pack_roots(baked)
    packs_by_area = {}
    unified_map = {}
    if unify and len(roots) > 1:
        packs = [p for p in (_pack_extents(r) for r in roots) if p is not None]
        packs_by_area = {p['area']: p for p in packs}
        unified_map = _unify_pack_extents(packs)
    failures = []
    for root in roots:
        area = 'mabou' if root.name == 'terrain' else root.name
        output_dest = (output / root.relative_to(baked) / 'building-foundations.json') if output else None
        pack_failures, count = audit_pack(
            root, area=area, output_dest=output_dest, verify=verify,
            unified_by_key=unified_map.get(area) if (unify and len(roots) > 1 and output is not None) else None,
            pack=packs_by_area.get(area),
        )
        failures.extend(pack_failures)
        print(f'{area}: {len(pack_failures)} of {count}', flush=True)
    return sorted(failures, key=lambda row: -row['excess'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baked', type=Path)
    parser.add_argument('--report', type=Path, help='Write the full list as JSON')
    parser.add_argument('--output', type=Path, help='Write building foundation companions to a separate land directory')
    parser.add_argument('--verify', action='store_true', help='Require installed companions to match the current mesh')
    parser.add_argument('--no-unify', action='store_true', help='Compute per-area foundations without cross-area unification')
    args = parser.parse_args()
    failures = audit(args.baked, args.output, args.verify, unify=not args.no_unify)
    print(f'Total: {len(failures)}')
    for row in failures[:20]:
        print(f"{row['area']} {row['id']}: +{row['excess']:.2f} m")
    if args.report:
        args.report.write_text(json.dumps(failures, indent=2) + '\n')
