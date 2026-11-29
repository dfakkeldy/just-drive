#!/usr/bin/env python3
"""Bake the brooks: single-line streams of the provincial map, moved onto the channel the LiDAR shows.

The map's brook lines are drawn at 1:10,000 and lie several metres beside the real channel about half of the time.
The 1 m ground model shows the channel itself. So each mapped brook is traced again as the cheapest path through
low ground, inside a band 16 m to each side of the mapped line. A road is a wall in the ground model (the water goes
under it in a pipe), so the path may cross a road only at a mapped culvert line, or else at a high cost: that crossing
becomes a culvert record with its two mouths.

Reads:  data/raw/vectors/BASE_NSTDB_10k_Water_WM84__04_wet_features.geojson      brook lines (OGL-NS)
        data/raw/vectors/BASE_NSTDB_10k_Roads_WM84__10_non_vehicle_features.geojson   culvert lines (OGL-NS)
        data/baked/terrain: manifest.json, roads.json, 8/*.png (the 1 m ground)
Writes: data/baked/terrain/streams.json and the "streams" key of manifest.json
          {"crs": "EPSG:2961",
           "streams":  [{"id", "name", "half" (half width of the water, m), "pts": [[east, north], ...] downstream}],
           "culverts": [{"stream", "road", "a": [e, n], "b": [e, n] (the two mouths), "dia" (m), "mapped": bool}]}
Only where the 1 m ground exists (the village and the route corridors). Run after 23 and 24.
  --out DIR   write streams.json to DIR and leave the manifest alone (for a trial)
  --only N    trace only the first N brooks (for a quick trial; needs --out)
No network access. Needs GDAL (for coordinates) and numpy. Run in the GDAL container or with a local GDAL.
"""
import argparse
import collections
import heapq
import json
import math
import os
import stat
import sys
import tempfile

try:
    import numpy as np
except ImportError:
    np = None
try:
    from osgeo import gdal, osr
except ImportError:  # Allow importing pure dedupe/geometry helpers in GDAL-free CI tests.
    gdal = osr = None

_PIPE_DIR = os.path.dirname(os.path.abspath(__file__))
if _PIPE_DIR not in sys.path:
    sys.path.insert(0, _PIPE_DIR)
from areas import AREAS, current as _current_area  # noqa: E402

AREA = _current_area()
OUT, RAW, OVERVIEW = str(AREA.output), str(AREA.raw), str(AREA.overview)
_DARWIN_SYSTEM_SYMLINKS = {'/tmp', '/var', '/etc'}

BAND = 16.0          # metres to each side of the mapped line that the traced brook may use
HOLLOW_RADIUS = 6    # metres: a cell is in a hollow when it is lower than the mean ground this near
STEP = 2.0           # metres between points of a mapped line when it is tested against the tiles
BROOK = {'WARV50': 'brook', 'WARV55': 'faint', 'WARVSP50': 'brook'}   # single line, indefinite single line, split
TILE = 256           # metres and samples: a level 8 tile is 256 m with 257 samples


class Ground:
    """The 1 m ground from the level 8 tiles, as windows cut on demand."""

    def __init__(self, manifest, baked_dir=OUT):
        self.baked_dir = baked_dir
        self.x0, self.y1 = manifest['origin']
        self.scale, self.offset = manifest['height']['scale'], manifest['height']['offset']
        self.have = set(manifest['levels']['8'])
        self.cache = collections.OrderedDict()

    def tile(self, i, j):
        key = f'{i}_{j}'
        if key not in self.have:
            return None
        if key not in self.cache:
            a = gdal.Open(f'{self.baked_dir}/8/{key}.png').ReadAsArray().astype(np.float32)   # bands R, G, B
            self.cache[key] = (a[0] * 256 + a[1]) * self.scale + self.offset
            if len(self.cache) > 400:
                self.cache.popitem(last=False)
        self.cache.move_to_end(key)
        return self.cache[key]

    def covered(self, e, n):
        return f'{int((e - self.x0) // TILE)}_{int((self.y1 - n) // TILE)}' in self.have

    def window(self, emin, nmin, emax, nmax):
        """Heights on whole metres for a box; NaN where no tile exists. Row 0 is north. Returns (array, east0, north0)."""
        c0, c1 = int(math.floor(emin - self.x0)), int(math.ceil(emax - self.x0))
        r0, r1 = int(math.floor(self.y1 - nmax)), int(math.ceil(self.y1 - nmin))
        out = np.full((r1 - r0 + 1, c1 - c0 + 1), np.nan, np.float32)
        for j in range(r0 // TILE, r1 // TILE + 1):
            for i in range(c0 // TILE, c1 // TILE + 1):
                t = self.tile(i, j)
                if t is None:
                    continue
                # Tile sample (a, b) sits at column i*256 + a, row j*256 + b; neighbours share their edge samples.
                ca, cb = max(c0, i * TILE), min(c1, i * TILE + TILE)
                ra, rb = max(r0, j * TILE), min(r1, j * TILE + TILE)
                if ca > cb or ra > rb:
                    continue
                out[ra - r0:rb - r0 + 1, ca - c0:cb - c0 + 1] = t[ra - j * TILE:rb - j * TILE + 1, ca - i * TILE:cb - i * TILE + 1]
        return out, self.x0 + c0, self.y1 - r0


def to_utm():
    src = osr.SpatialReference(); src.ImportFromEPSG(4326); src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    dst = osr.SpatialReference(); dst.ImportFromEPSG(2961)
    return osr.CoordinateTransformation(src, dst)


def _assert_no_symlink_write(path):
    """Refuse '..' traversal or writing through any symlinked path component."""
    raw = os.fspath(path)
    raw_parts = raw.split(os.path.sep)
    if '..' in raw_parts:
        raise ValueError(f'Refusing parent-directory component in output path: {raw}')
    if os.path.isabs(raw):
        parts = [p for p in raw_parts if p and p != '.']
    else:
        cwd = os.getcwd()
        parts = [p for p in cwd.split(os.path.sep) if p] + [p for p in raw_parts if p and p != '.']
    cur = os.path.sep
    for part in parts:
        cur = os.path.join(cur, part)
        if os.path.islink(cur) and not (sys.platform == 'darwin' and cur in _DARWIN_SYSTEM_SYMLINKS):
            raise ValueError(f'Refusing to write through symlink: {cur}')


def _atomic_write_text(path, text):
    """Write via a sibling temporary file and os.replace so hard-linked inputs are never truncated."""
    _assert_no_symlink_write(path)
    parent = os.path.dirname(os.path.abspath(os.fspath(path)))
    os.makedirs(parent, exist_ok=True)
    if os.path.exists(path):
        mode = stat.S_IMODE(os.lstat(path).st_mode)
    else:
        mask = os.umask(0)
        os.umask(mask)
        mode = 0o666 & ~mask
    fd, tmp_name = tempfile.mkstemp(prefix=f'.{os.path.basename(path)}.tmp-', dir=parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp_name, mode)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def _geom_key(pts):
    """Canonical direction-independent polyline key quantized to 0.1 m."""
    q = tuple((round(e, 1), round(n, 1)) for e, n in pts)
    r = q[::-1]
    return q if q <= r else r


def _seg_intersects_box(x0, y0, x1, y1, lon0, lat0, lon1, lat1):
    """True when segment (x0, y0)-(x1, y1) intersects closed box [lon0, lon1] x [lat0, lat1] (Liang-Barsky)."""
    dx, dy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - lon0), (dx, lon1 - x0), (-dy, y0 - lat0), (dy, lat1 - y0)):
        if p == 0.0:
            if q < 0.0:
                return False
        else:
            t = q / p
            if p < 0.0:
                if t > t1:
                    return False
                if t > t0:
                    t0 = t
            else:
                if t < t0:
                    return False
                if t < t1:
                    t1 = t
    return t0 <= t1


def _feature_in_box(geom, box):
    parts = [geom['coordinates']] if geom['type'] == 'LineString' else geom['coordinates'] if geom['type'] == 'MultiLineString' else []
    lon0, lat0, lon1, lat1 = box
    for part in parts:
        if len(part) == 1:
            c = part[0]
            if lon0 <= c[0] <= lon1 and lat0 <= c[1] <= lat1:
                return True
        for a, b in zip(part, part[1:]):
            if _seg_intersects_box(a[0], a[1], b[0], b[1], lon0, lat0, lon1, lat1):
                return True
    return False


def read_lines(paths, codes, tr, *, extra_box=None, stats=None):
    """Read line features from one path or a sequence of paths, deduping by OBJECTID and channel geometry."""
    if isinstance(paths, (str, os.PathLike)):
        paths = [paths]
    out = []
    seen_oids = {}
    seen_geoms = {}
    by_end = collections.defaultdict(list)

    def _end_buckets(pts):
        buckets = set()
        for p in (pts[0], pts[-1]):
            bx, by = int(p[0] // 5), int(p[1] // 5)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    buckets.add((bx + dx, by + dy))
        return buckets

    for idx, path in enumerate(paths):
        with open(path) as handle:
            features = json.load(handle)['features']
        for f in features:
            g, p = f.get('geometry'), f['properties']
            if not g or p.get('FEAT_CODE') not in codes:
                continue
            if extra_box is not None and idx > 0 and not _feature_in_box(g, extra_box):
                continue
            parts = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []
            part_pts = []
            for part in parts:
                pts = [tr.TransformPoint(c[0], c[1])[:2] for c in part]
                if len(pts) > 1:
                    part_pts.append(pts)
            if not part_pts:
                continue
            part_gkeys = tuple(sorted(_geom_key(pts) for pts in part_pts))
            oid = p.get('OBJECTID')
            if oid is not None:
                if oid in seen_oids:
                    if seen_oids[oid] != part_gkeys:
                        raise ValueError(f'Conflicting OBJECTID {oid} across vector snapshots (different geometry); use one consistent snapshot')
                    if stats is not None:
                        stats['duplicate source features (OBJECTID)'] += 1
                    continue
                seen_oids[oid] = part_gkeys
            for pts in part_pts:
                gkey = _geom_key(pts)
                if gkey in seen_geoms:
                    if stats is not None:
                        stats['duplicate source features (geometry)'] += 1
                    continue
                near_ids = set()
                for b in _end_buckets(pts):
                    near_ids.update(by_end.get(b, ()))
                candidates = [out[i] for i in near_ids]
                if _find_duplicate_stream(pts, candidates, seen_geoms) is not None:
                    if stats is not None:
                        stats['duplicate source features (resampled)'] += 1
                    continue
                item_idx = len(out)
                seen_geoms[gkey] = item_idx
                out.append({'id': item_idx, 'code': p['FEAT_CODE'], 'name': (p.get('RIVNAME_1') or '').strip(), 'pts': pts})
                for p_end in (pts[0], pts[-1]):
                    by_end[(int(p_end[0] // 5), int(p_end[1] // 5))].append(item_idx)
    return out


def _point_to_polyline_dist(pt, poly):
    px, py = pt
    best = float('inf')
    for a, b in zip(poly, poly[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        ll = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((px - a[0]) * dx + (py - a[1]) * dy) / ll)) if ll > 0 else 0.0
        d = math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
        if d < best:
            best = d
    return best


def _find_duplicate_stream(pts, existing_streams, seen_stream_geoms, *, end_tol=2.5, channel_tol=3.0):
    """Return existing stream id if pts traces the same channel (exact or matching endpoints within channel_tol m)."""
    skey = _geom_key(pts)
    if skey in seen_stream_geoms:
        return seen_stream_geoms[skey]
    p0, p1 = pts[0], pts[-1]
    for prev in existing_streams:
        q = prev['pts']
        same_ends = (math.dist(p0, q[0]) <= end_tol and math.dist(p1, q[-1]) <= end_tol) or (
            math.dist(p0, q[-1]) <= end_tol and math.dist(p1, q[0]) <= end_tol)
        if not same_ends:
            continue
        if all(_point_to_polyline_dist(pt, q) <= channel_tol for pt in pts) and all(
            _point_to_polyline_dist(pt, pts) <= channel_tol for pt in q
        ):
            return prev['id']
    return None


def _is_duplicate_culvert(candidate, existing, *, tol=3.0):
    """True when candidate matches an existing culvert on the same road (same endpoints or midpoint within tol m)."""
    rid = candidate['road']
    a0, b0 = tuple(candidate['a']), tuple(candidate['b'])
    ek = (min(a0, b0), max(a0, b0))
    mx, my = (a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2
    for prev in existing:
        if prev['road'] != rid:
            continue
        pa, pb = tuple(prev['a']), tuple(prev['b'])
        if (min(pa, pb), max(pa, pb)) == ek:
            return True
        pmx, pmy = (pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2
        if math.hypot(mx - pmx, my - pmy) <= tol:
            return True
    return False


def length(pts):
    return sum(math.dist(pts[k], pts[k + 1]) for k in range(len(pts) - 1))


def densify(pts, step):
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.ceil(math.dist(a, b) / step)))
        out.extend((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n + 1))
    return out


def seg_distance(shape, east0, north0, segs, reach):
    """Distance in metres from each cell to the nearest of `segs` ((ax, ay, bx, by) in map metres), capped at `reach`."""
    d = np.full(shape, reach, np.float32)
    rows, cols = shape
    for ax, ay, bx, by in segs:
        c0 = max(0, int(math.floor(min(ax, bx) - reach - east0))); c1 = min(cols - 1, int(math.ceil(max(ax, bx) + reach - east0)))
        r0 = max(0, int(math.floor(north0 - max(ay, by) - reach))); r1 = min(rows - 1, int(math.ceil(north0 - min(ay, by) + reach)))
        if c0 > c1 or r0 > r1:
            continue
        x = east0 + np.arange(c0, c1 + 1, dtype=np.float32)[None, :]
        y = north0 - np.arange(r0, r1 + 1, dtype=np.float32)[:, None]
        dx, dy = bx - ax, by - ay
        ll = dx * dx + dy * dy
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / ll, 0, 1) if ll > 0 else 0
        dist = np.hypot(x - (ax + t * dx), y - (ay + t * dy))
        view = d[r0:r1 + 1, c0:c1 + 1]
        np.minimum(view, dist, out=view)
    return d


def hollow(h, radius):
    """How far each cell lies below (negative) or above (positive) the mean ground within `radius` cells.

    A channel is a hollow whichever way the land slopes. (Height above the lowest ground near by does not work on a
    slope: the lowest ground is always further down the hill, also for a cell that is in the channel.)
    """
    ok = ~np.isnan(h)
    total, count = np.where(ok, h, 0).astype(np.float64), ok.astype(np.float64)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]; pad[axis] = (radius, radius)
        total = np.lib.stride_tricks.sliding_window_view(np.pad(total, pad), 2 * radius + 1, axis=axis).sum(axis=-1)
        count = np.lib.stride_tricks.sliding_window_view(np.pad(count, pad), 2 * radius + 1, axis=axis).sum(axis=-1)
    return (h - total / np.maximum(count, 1)).astype(np.float32)


NEIGHBOURS = [(-1, -1, 1.4142), (-1, 0, 1.0), (-1, 1, 1.4142), (0, -1, 1.0), (0, 1, 1.0), (1, -1, 1.4142), (1, 0, 1.0), (1, 1, 1.4142)]


def trace(h, cost, start, goal):
    """Cheapest path of cells from start to goal over `cost` (inf = closed). Going uphill costs extra. None if cut off."""
    rows, cols = h.shape
    inf = float('inf')
    hl, kl = h.ravel().tolist(), cost.ravel().tolist()   # plain lists: this loop runs millions of times
    best = [inf] * (rows * cols)
    prev = [-1] * (rows * cols)
    s, g = start[0] * cols + start[1], goal[0] * cols + goal[1]
    best[s] = 0.0
    heap = [(0.0, s)]
    steps = [(dr * cols + dc, dr, dc, w) for dr, dc, w in NEIGHBOURS]
    while heap:
        d, at = heapq.heappop(heap)
        if d > best[at]:
            continue
        if at == g:
            break
        r, c = divmod(at, cols)
        hr = hl[at]
        for off, dr, dc, w in steps:
            rr, cc = r + dr, c + dc
            if rr < 0 or cc < 0 or rr >= rows or cc >= cols:
                continue
            to = at + off
            k = kl[to]
            if k == inf:
                continue
            up = hl[to] - hr
            nd = d + w * k + (3.0 * up if up > 0 else 0.0)
            if nd < best[to]:
                best[to] = nd
                prev[to] = at
                heapq.heappush(heap, (nd, to))
    if best[g] == inf:
        return None
    path = [g]
    while path[-1] != s:
        path.append(prev[path[-1]])
    return [divmod(p, cols) for p in reversed(path)]


def simplify(pts, tol):
    """Douglas-Peucker."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay; ll = dx * dx + dy * dy
        worst, at = 0.0, -1
        for k in range(a + 1, b):
            px, py = pts[k]
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / ll)) if ll > 0 else 0.0
            d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if d > worst:
                worst, at = d, k
        if worst > tol:
            keep[at] = True
            stack.extend(((a, at), (at, b)))
    return [p for p, k in zip(pts, keep) if k]


def smooth(pts, passes=2):
    """Round the staircase of a path of cells; the two ends stay where they are."""
    for _ in range(passes):
        if len(pts) < 3:
            break
        pts = [pts[0]] + [((pts[k - 1][0] + 2 * pts[k][0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * pts[k][1] + pts[k + 1][1]) / 4)
                          for k in range(1, len(pts) - 1)] + [pts[-1]]
    return pts


def upstream_lengths(lines, *, wide_dtm=None):
    """Kilometres of mapped brook that drain through each line: its own length plus every line joined to its upper end.

    Lines that share an end point form the network. The map does not say which way a line flows, so the upper end is
    the higher one in the 16 m ground model. Only single-line brooks count: a brook that leaves a lake starts again
    at zero, which suits a measure whose only job is to choose a width.
    """
    key = lambda p: (round(p[0] / 3), round(p[1] / 3))
    wide_path = str(wide_dtm or AREA.bake_wide("dtm"))
    wide = gdal.Open(wide_path)
    if wide is None:
        raise RuntimeError(f'Cannot open wide DTM: {wide_path}')
    gt = wide.GetGeoTransform()
    dtm = wide.GetRasterBand(1).ReadAsArray()
    high = lambda p: float(dtm[min(max(int((p[1] - gt[3]) / gt[5]), 0), dtm.shape[0] - 1), min(max(int((p[0] - gt[0]) / gt[1]), 0), dtm.shape[1] - 1)])
    ends = collections.defaultdict(list)
    for k, line in enumerate(lines):
        ends[key(line['pts'][0])].append(k); ends[key(line['pts'][-1])].append(k)
    lens = [length(line['pts']) / 1000 for line in lines]
    size = []
    for k, line in enumerate(lines):
        a, b = line['pts'][0], line['pts'][-1]
        top = key(a) if high(a) >= high(b) else key(b)
        # Everything reached through the upper end, without passing through this line again.
        seen, queue, total = {k}, [top], 0.0
        while queue:
            node = queue.pop()
            for other in ends[node]:
                if other in seen:
                    continue
                seen.add(other); total += lens[other]
                p0, p1 = key(lines[other]['pts'][0]), key(lines[other]['pts'][-1])
                queue.append(p1 if p0 == node else p0)
        size.append(lens[k] + total)
    return size


def half_width(km, kind):
    """Half the width of the water, from the length of brook above. A faint line on the map is a trickle."""
    w = 0.45 + 0.5 * math.sqrt(max(km, 0.0))
    if kind == 'faint':
        w = min(w, 0.6)
    return round(min(max(w, 0.45), 4.0) / 2, 2)


def _is_in_protected_land(path):
    """True when path lies inside any data/baked or data/site tree (case-insensitive for APFS)."""
    parts = [p.lower() for p in os.path.realpath(os.fspath(path)).split(os.path.sep) if p]
    for i in range(len(parts) - 1):
        if parts[i] == 'data' and parts[i + 1] in ('baked', 'site'):
            return True
    return False


def _validate_output_paths(out_dir, baked_dir, *, is_trial):
    """Reject symlinked output paths/files and reject trial writes onto protected land or the read-only input pack."""
    _assert_no_symlink_write(out_dir)
    _assert_no_symlink_write(os.path.join(out_dir, 'streams.json'))
    if is_trial:
        if _is_in_protected_land(out_dir):
            raise ValueError(f'Trial --out must stay outside data/baked and data/site: {out_dir}')
        if os.path.realpath(out_dir) == os.path.realpath(baked_dir):
            raise ValueError(f'Trial --out must be separate from read-only --baked pack: {out_dir}')
        if os.path.exists(out_dir) and os.path.exists(baked_dir) and os.path.samefile(out_dir, baked_dir):
            raise ValueError(f'Trial --out must be separate from read-only --baked pack: {out_dir}')
    else:
        _assert_no_symlink_write(os.path.join(out_dir, 'manifest.json'))
        _assert_no_symlink_write(os.path.join(OVERVIEW, 'streams-report.json'))


def default_vector_dirs(area=AREA, extra_vectors=()):
    """Return the area's primary vectors/ folder plus configured and CLI supplemental vectors/ folders."""
    dirs = [str(area.raw / 'vectors')]
    for area_id in area.extra_stream_vectors:
        candidate = str(AREAS[area_id].raw / 'vectors')
        if not os.path.isdir(candidate):
            raise FileNotFoundError(f'Missing configured supplemental vectors folder for {area.id} ({area_id}): {candidate}')
        if candidate not in dirs:
            dirs.append(candidate)
    for d in extra_vectors:
        if d not in dirs:
            dirs.append(d)
    return dirs


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], allow_abbrev=False)
    ap.add_argument('--out'); ap.add_argument('--only', type=int, default=0)
    ap.add_argument('--baked', help='Read manifest.json, roads.json, and 8/*.png from DIR (read-only; requires --out)')
    ap.add_argument('--extra-vectors', action='append', default=[],
                    help='Additional vectors/ folders merged into the area inputs (filtered to fetch_box and deduplicated)')
    ap.add_argument('--wide-dtm', help='Override 16 m wide DTM raster/VRT path for upstream flow direction')
    args = ap.parse_args()
    if args.out is not None and not args.out.strip():
        ap.error('--out must not be empty')
    if args.baked is not None and not args.baked.strip():
        ap.error('--baked must not be empty')
    if args.only and not args.out:
        ap.error('--only is a trial: give --out DIR too, so the real streams.json is not replaced by a part of it')
    if args.baked and not args.out:
        ap.error('--baked is read-only: pass --out DIR so inputs are never overwritten')
    is_trial = bool(args.baked or args.out)
    out_dir = args.out or OUT
    baked_dir = args.baked or OUT
    _validate_output_paths(out_dir, baked_dir, is_trial=is_trial)
    if not is_trial and AREA.id != 'mabou':
        ready_path = os.path.join(OUT, 'READY')
        _assert_no_symlink_write(ready_path)
        if os.path.exists(ready_path):
            os.unlink(ready_path)
    manifest = json.load(open(f'{baked_dir}/manifest.json'))
    ground = Ground(manifest, baked_dir=baked_dir)
    tr = to_utm()
    stats = collections.Counter()
    vector_dirs = default_vector_dirs(AREA, args.extra_vectors)
    extra_box = AREA.fetch_box if len(vector_dirs) > 1 else None
    brooks = read_lines([f'{d}/BASE_NSTDB_10k_Water_WM84__04_wet_features.geojson' for d in vector_dirs],
                        set(BROOK), tr, extra_box=extra_box, stats=stats)
    mapped_culverts = [c['pts'] for c in read_lines(
        [f'{d}/BASE_NSTDB_10k_Roads_WM84__10_non_vehicle_features.geojson' for d in vector_dirs],
        {'RRCL50'}, tr, extra_box=extra_box, stats=stats)]
    roads = json.load(open(f'{baked_dir}/roads.json'))['roads']
    sizes = upstream_lengths(brooks, wide_dtm=args.wide_dtm)

    # Road segments in a grid of 64 m cells, to find the ones near a window fast.
    grid = collections.defaultdict(list)
    for road in roads:
        if road.get('bridge'):
            continue   # under a bridge the channel is open
        reach = road['halfWidth'] + 1.5
        for a, b in zip(road['pts'], road['pts'][1:]):
            for gx in range(int((min(a[0], b[0]) - reach) // 64), int((max(a[0], b[0]) + reach) // 64) + 1):
                for gy in range(int((min(a[1], b[1]) - reach) // 64), int((max(a[1], b[1]) + reach) // 64) + 1):
                    grid[(gx, gy)].append((a[0], a[1], b[0], b[1], road['id'], reach))
    culvert_grid = collections.defaultdict(list)
    for pts in mapped_culverts:
        for a, b in zip(pts, pts[1:]):
            for gx in range(int(min(a[0], b[0]) // 64) - 1, int(max(a[0], b[0]) // 64) + 2):
                for gy in range(int(min(a[1], b[1]) // 64) - 1, int(max(a[1], b[1]) // 64) + 2):
                    culvert_grid[(gx, gy)].append((a[0], a[1], b[0], b[1]))

    streams, culverts = [], []
    seen_stream_geoms = {}   # canonical pts tuple -> emitted stream id
    nodes = {}   # mapped end point (whole metres) -> where that end really is, shared by the brooks that meet there
    before, after = [], []
    todo = brooks[:args.only] if args.only else brooks
    for n, line in enumerate(todo):
        kind = BROOK[line['code']]
        dense = densify(line['pts'], STEP)
        inside = [ground.covered(e, nn) for e, nn in dense]
        # Maximal runs of the mapped line that lie on the 1 m ground.
        k = 0
        while k < len(dense):
            if not inside[k]:
                k += 1; continue
            j = k
            while j + 1 < len(dense) and inside[j + 1]:
                j += 1
            run = dense[k:j + 1]
            k = j + 1
            if length(run) < 12:
                stats['short runs left out'] += 1; continue
            es = [p[0] for p in run]; ns = [p[1] for p in run]
            h, east0, north0 = ground.window(min(es) - BAND - 2, min(ns) - BAND - 2, max(es) + BAND + 2, max(ns) + BAND + 2)
            segs = [(a[0], a[1], b[0], b[1]) for a, b in zip(run, run[1:])]
            away = seg_distance(h.shape, east0, north0, segs, BAND + 1)
            band = (away <= BAND) & ~np.isnan(h)
            rel = np.clip(hollow(h, HOLLOW_RADIUS), -1.5, 1.5)
            # Cost of a metre of path: cheap in a hollow, dear on a bank or a ridge, plus a little for leaving the
            # mapped line (so a flat field does not let the path wander).
            cost = np.where(band, np.exp(2.5 * rel) + 0.03 * away, np.inf).astype(np.float32)
            # Roads: a wall, except along a mapped culvert line.
            near, seen = [], set()
            for gx in range(int((min(es) - BAND) // 64), int((max(es) + BAND) // 64) + 1):
                for gy in range(int((min(ns) - BAND) // 64), int((max(ns) + BAND) // 64) + 1):
                    for s in grid.get((gx, gy), ()):
                        if s not in seen:
                            seen.add(s); near.append(s)
            road_id = np.full(h.shape, -1, np.int32)
            if near:
                on_road = np.zeros(h.shape, bool)
                for reach in sorted({s[5] for s in near}):
                    group = [s for s in near if s[5] == reach]
                    d = seg_distance(h.shape, east0, north0, [s[:4] for s in group], reach + 1)
                    hit = d <= reach
                    on_road |= hit
                    for rid in sorted({s[4] for s in group}):
                        one = seg_distance(h.shape, east0, north0, [s[:4] for s in group if s[4] == rid], reach + 1) <= reach
                        road_id[one & (road_id < 0)] = rid
                pipes, pseen = [], set()
                for gx in range(int((min(es) - BAND) // 64), int((max(es) + BAND) // 64) + 1):
                    for gy in range(int((min(ns) - BAND) // 64), int((max(ns) + BAND) // 64) + 1):
                        for s in culvert_grid.get((gx, gy), ()):
                            if s not in pseen:
                                pseen.add(s); pipes.append(s)
                in_pipe = seg_distance(h.shape, east0, north0, pipes, 4.0) <= 1.6 if pipes else np.zeros(h.shape, bool)
                cost = np.where(on_road & band & ~in_pipe, cost + 25.0, cost)
                cost = np.where(in_pipe & band, 0.3, cost)   # the pipe is the way through, whatever the fill above it
            else:
                on_road = np.zeros(h.shape, bool); in_pipe = on_road
            cell = lambda p: (int(round(north0 - p[1])), int(round(p[0] - east0)))
            if any(not band[cell(p)] for p in (run[0], run[-1])):
                stats['runs with an end off the ground model'] += 1; continue

            def settle(p):
                """An end of a run, moved to the best hollow within 8 m. Brooks that meet share one such point."""
                key = (round(p[0]), round(p[1]))
                if key not in nodes:
                    r, c = cell(p)
                    r0, r1, c0, c1 = max(r - 8, 0), min(r + 9, h.shape[0]), max(c - 8, 0), min(c + 9, h.shape[1])
                    yy, xx = np.mgrid[r0:r1, c0:c1]
                    far = np.hypot(yy - r, xx - c)
                    score = np.where(band[r0:r1, c0:c1] & ~on_road[r0:r1, c0:c1] & (far <= 8), rel[r0:r1, c0:c1] + 0.04 * far, np.inf)
                    if np.isfinite(score).any():
                        br, bc = np.unravel_index(int(np.argmin(score)), score.shape)
                        nodes[key] = (east0 + c0 + int(bc), north0 - (r0 + int(br)))
                    else:
                        nodes[key] = (east0 + c, north0 - r)
                return cell(nodes[key])

            # Downstream is toward the lower end.
            ends = [settle(run[0]), settle(run[-1])]
            if any(not band[e] for e in ends) or ends[0] == ends[1]:
                stats['runs with an end off the ground model'] += 1; continue
            if h[ends[0]] < h[ends[1]]:
                ends.reverse()
            path = trace(h, cost, ends[0], ends[1])
            if path is None:
                stats['runs with no way through'] += 1; continue
            rr = np.array([p[0] for p in path]); cc = np.array([p[1] for p in path])
            after.extend(rel[rr, cc][~on_road[rr, cc]].tolist())
            mr = np.clip(np.round(north0 - np.array(ns)).astype(int), 0, h.shape[0] - 1); mc = np.clip(np.round(np.array(es) - east0).astype(int), 0, h.shape[1] - 1)
            before.extend(rel[mr, mc][~on_road[mr, mc]].tolist())
            pts = [(east0 + c, north0 - r) for r, c in path]
            hw = half_width(sizes[n], kind)
            # Culverts: each stretch of the path that lies under a road. A mapped culvert line gives the true length
            # of the pipe (it reaches the foot of the road's fill on both sides). Without one, the pipe is taken to
            # the foot of the fill: as far as the ground still falls away steeply.
            under = [bool(on_road[c] or in_pipe[c]) for c in path]
            cuts = []   # (first cell in the pipe, last cell in the pipe)
            a = 0
            while a < len(path):
                if not under[a]:
                    a += 1; continue
                b = a
                while b + 1 < len(path) and under[b + 1]:
                    b += 1
                stretch = range(a, b + 1)
                a_next = b + 1
                if any(on_road[path[q]] for q in stretch) and 0 < a and b < len(path) - 1:
                    ids = [int(road_id[path[q]]) for q in stretch if road_id[path[q]] >= 0]
                    rid = collections.Counter(ids).most_common(1)[0][0] if ids else -1
                    rkind = next((r['kind'] for r in roads if r['id'] == rid), 0)
                    piped = any(in_pipe[path[q]] for q in stretch)
                    # A farm track gets a culvert only where the map shows one; elsewhere the track simply hides the water.
                    if rkind != 4 or piped:
                        if not piped:
                            for _ in range(6):
                                if a > 1 and abs(float(h[path[a - 1]]) - float(h[path[a - 2]])) > 0.25: a -= 1
                                if b < len(path) - 2 and abs(float(h[path[b + 1]]) - float(h[path[b + 2]])) > 0.25: b += 1
                        if math.dist(pts[a - 1], pts[b + 1]) >= 3:
                            cuts.append((a, b, rid, piped))
                a = a_next
            # Two pipes that reach into each other (two roads side by side, each taken to the foot of its fill) are one
            # pipe: otherwise each would have a mouth inside the other.
            merged = []
            for cut in sorted(cuts):
                if merged and cut[0] <= merged[-1][1] + 1:
                    last = merged[-1]
                    merged[-1] = (last[0], max(last[1], cut[1]), last[2], last[3] or cut[3])
                else:
                    merged.append(cut)
            cuts = merged
            # The brook is cut at each pipe: no open water is drawn between the two mouths.
            pieces, start = [], 0
            for a, b, rid, piped in cuts:
                pieces.append((pts[start:a], (pts[a - 1], pts[b + 1], rid, piped)))
                start = b + 1
            pieces.append((pts[start:], None))
            for piece, pipe in pieces:
                sid = -1
                if len(piece) >= 2:
                    piece = simplify(smooth(piece), 0.35) if len(piece) > 2 else piece
                    out_pts = [[round(e, 1), round(nn, 1)] for e, nn in piece]
                    dup_sid = _find_duplicate_stream(out_pts, streams, seen_stream_geoms)
                    if dup_sid is not None:
                        sid = dup_sid
                        stats['duplicate streams dropped'] += 1
                    else:
                        sid = len(streams)
                        seen_stream_geoms[_geom_key(out_pts)] = sid
                        streams.append({'id': sid, 'name': line['name'], 'half': hw, 'pts': out_pts})
                if pipe:
                    m0, m1, rid, piped = pipe
                    # `stream` is the open brook that runs into the pipe (-1 when the pipe starts at the very end of a run).
                    cand = {'stream': sid, 'road': rid, 'a': [round(m0[0], 1), round(m0[1], 1)], 'b': [round(m1[0], 1), round(m1[1], 1)],
                            'dia': 0.6 if hw < 0.5 else 0.9 if hw < 0.9 else 1.2 if hw < 1.4 else 1.8, 'mapped': piped}
                    if _is_duplicate_culvert(cand, culverts):
                        stats['duplicate culverts dropped'] += 1
                    else:
                        culverts.append(cand)
                        stats['culverts at a mapped culvert line' if piped else 'culverts where a brook meets a road'] += 1
            stats['runs traced'] += 1
        if n % 100 == 0:
            print(f'Brook {n + 1}/{len(todo)}: {len(streams)} runs, {sum(length(s["pts"]) for s in streams) / 1000:.1f} km, {len(culverts)} culverts', flush=True)

    km = sum(length(s['pts']) for s in streams) / 1000
    report = {
        'mappedBrookLines': len(brooks), 'runs': len(streams), 'km': round(km, 1), 'culverts': len(culverts),
        'points': sum(len(s['pts']) for s in streams), 'notes': dict(stats),
        'hollow': {
            'what': f'metres below (-) or above (+) the mean ground within {HOLLOW_RADIUS} m, off the roads: the mapped line, then the traced line',
            'mappedMedian': round(float(np.median(before)), 2) if before else None, 'mapped90': round(float(np.percentile(before, 90)), 2) if before else None,
            'tracedMedian': round(float(np.median(after)), 2) if after else None, 'traced90': round(float(np.percentile(after, 90)), 2) if after else None},
        'halfWidths': dict(collections.Counter(s['half'] for s in streams).most_common(8)),
    }
    os.makedirs(out_dir, exist_ok=True)
    streams_path = os.path.join(out_dir, 'streams.json')
    _atomic_write_text(streams_path, json.dumps({'crs': 'EPSG:2961', 'streams': streams, 'culverts': culverts}, separators=(',', ':')))
    print(json.dumps(report, indent=2))
    print(f'streams.json: {os.path.getsize(streams_path):,} bytes')
    if not args.out:
        manifest['streams'] = {'file': 'streams.json', 'count': len(streams), 'culverts': len(culverts), 'km': round(km, 1)}
        _atomic_write_text(f'{OUT}/manifest.json', json.dumps(manifest))
        os.makedirs(OVERVIEW, exist_ok=True)
        _atomic_write_text(f'{OVERVIEW}/streams-report.json', json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
