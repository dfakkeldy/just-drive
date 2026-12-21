#!/usr/bin/env python3
"""Add or update a drive-in theatre entry in web/src/drive-in-sites.json.

Easily repeatable helper for placing new 24/7 looping music-video drive-ins
(or on-demand cinemas) beside any road in any baked area.

Privacy rule: this repository is public. Pass road names only — never civic
numbers, real residents' names, emails, or private local paths.

Examples:
  python3 tools/add_drive_in.py \
    --area judique --id judique-shore-drive-in --name "Shore Road Drive-In" \
    --road "Shore Road" --lat 45.88123 --lon -61.49123 \
    --mode loop --radio-dial "99.1" --radio-name "Shore Rd Drive-In" \
    --playlist word-is-bond,put-it-in-writing,the-tide-in-the-mine,where-two-rivers-meet-beat,the-train-came-over-on-a-boat
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SITES = ROOT / "web" / "src" / "drive-in-sites.json"
BAKED = ROOT / "data" / "baked"
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CIVIC_NUM_RE = re.compile(
    r"\b(?:\d{1,5})\s+(?:\d+(?:st|nd|rd|th)|[A-Za-z][A-Za-z'-]*)(?:\s+[A-Za-z'-]+)*\s+"
    r"(?:Road|Rd|Street|St|Avenue|Ave|Drive|Dr|Lane|Ln|Court|Crt|Cres|Way|Trail|Blvd|Boulevard|Pkwy|Parkway|Place|Pl|Circle|Cir|Loop|Line)\b",
    re.IGNORECASE,
)
EMAIL_RE = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")
PRIVATE_PATH_RE = re.compile(r"/(?:Users|home)/[^/\s]+")


def wgs84_to_utm20n(lat_deg: float, lon_deg: float) -> tuple[float, float]:
    """Convert WGS84 latitude/longitude (degrees) to EPSG:2961 (UTM zone 20N, NAD83/WGS84 ~sub-metre)."""
    a = 6378137.0
    f = 1.0 / 298.257223563
    e2 = f * (2.0 - f)
    ep2 = e2 / (1.0 - e2)
    k0 = 0.9996
    lon0 = math.radians(-63.0)  # Zone 20 central meridian

    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    sin_lat = math.sin(lat)
    cos_lat = math.cos(lat)
    tan_lat = math.tan(lat)

    n = a / math.sqrt(1.0 - e2 * sin_lat * sin_lat)
    t = tan_lat * tan_lat
    c = ep2 * cos_lat * cos_lat
    aa = cos_lat * (lon - lon0)

    m = a * (
        (1.0 - e2 / 4.0 - 3.0 * e2**2 / 64.0 - 5.0 * e2**3 / 256.0) * lat
        - (3.0 * e2 / 8.0 + 3.0 * e2**2 / 32.0 + 45.0 * e2**3 / 1024.0) * math.sin(2.0 * lat)
        + (15.0 * e2**2 / 256.0 + 45.0 * e2**3 / 1024.0) * math.sin(4.0 * lat)
        - (35.0 * e2**3 / 3072.0) * math.sin(6.0 * lat)
    )

    easting = k0 * n * (
        aa
        + (1.0 - t + c) * aa**3 / 6.0
        + (5.0 - 18.0 * t + t**2 + 72.0 * c - 58.0 * ep2) * aa**5 / 120.0
    ) + 500000.0
    northing = k0 * (
        m
        + n * tan_lat * (
            aa**2 / 2.0
            + (5.0 - t + 9.0 * c + 4.0 * c**2) * aa**4 / 24.0
            + (61.0 - 58.0 * t + t**2 + 600.0 * c - 330.0 * ep2) * aa**6 / 720.0
        )
    )
    return easting, northing


def area_dir(area: str) -> Path:
    if area == "mabou":
        return BAKED / "terrain"
    return BAKED / "areas" / area


def closest_point_on_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> tuple[float, float, float]:
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2)) if l2 > 1e-9 else 0.0
    cx, cy = ax + t * dx, ay + t * dy
    return math.hypot(px - cx, py - cy), cx, cy


def sample_elevation(adir: Path, manifest: dict, e: float, n: float) -> float | None:
    if Image is None:
        return None
    ox, oy = manifest["origin"]
    size = float(manifest["size"])
    h_scale = float(manifest["height"]["scale"])
    h_offset = float(manifest["height"]["offset"])
    max_lvl = max(int(k) for k in manifest["levels"].keys())
    tiles_per_side = 1 << max_lvl
    tile_m = size / tiles_per_side
    fx = (e - ox) / tile_m
    fy = (oy - n) / tile_m
    tx, ty = int(math.floor(fx)), int(math.floor(fy))
    png = adir / str(max_lvl) / f"{tx}_{ty}.png"
    if not png.is_file():
        return None
    with Image.open(png) as img:
        w, h = img.size
        px = max(0, min(w - 1, int(round((fx - tx) * (w - 1)))))
        py = max(0, min(h - 1, int(round((fy - ty) * (h - 1)))))
        raw = img.getpixel((px, py))
        val = (raw[0] * 256 + raw[1]) if isinstance(raw, tuple) else raw
    return round(float(val) * h_scale + h_offset, 2)


def check_privacy(label: str, text: str) -> None:
    if CIVIC_NUM_RE.search(text):
        raise ValueError(f"{label} looks like a civic street address (public repo rule forbids civic numbers): {text!r}")
    if EMAIL_RE.search(text):
        raise ValueError(f"{label} contains an email address: {text!r}")
    if PRIVATE_PATH_RE.search(text):
        raise ValueError(f"{label} contains a private local path: {text!r}")


def find_nearest_road_point(roads: list[dict], village: list[float], road_name: str, target_e: float, target_n: float) -> tuple[float, float, float, float, float]:
    vx, vn = float(village[0]), float(village[1])
    matches = [r for r in roads if (r.get("name") or "").lower() == road_name.lower() and not r.get("bridge")]
    if not matches:
        available = sorted({r.get("name") or "" for r in roads if road_name.lower() in (r.get("name") or "").lower()})
        raise ValueError(f"road {road_name!r} not found in baked area (similar: {available[:8]})")
    best_d = float("inf")
    best = (0.0, 0.0, 1.0, 0.0)
    for r in matches:
        pts = r.get("pts") or []
        if len(pts) < 2:
            continue
        is_epsg = abs(pts[0][0]) > 100000
        for i in range(1, len(pts)):
            ae = pts[i - 1][0] if is_epsg else vx + pts[i - 1][0]
            an = pts[i - 1][1] if is_epsg else vn - pts[i - 1][1]
            be = pts[i][0] if is_epsg else vx + pts[i][0]
            bn = pts[i][1] if is_epsg else vn - pts[i][1]
            d, cx, cy = closest_point_on_seg(target_e, target_n, ae, an, be, bn)
            if d < best_d:
                seg_len = math.hypot(be - ae, bn - an)
                if seg_len > 1e-6:
                    best_d = d
                    best = (cx, cy, (be - ae) / seg_len, (bn - an) / seg_len)
    if not math.isfinite(best_d):
        raise ValueError(f"road {road_name!r} has no valid multi-point segments")
    return best_d, best[0], best[1], best[2], best[3]


def nearest_building_clearance(blds: list[dict], e: float, n: float) -> float:
    best = float("inf")
    for b in blds:
        r = max(float(b.get("length") or 12.0), float(b.get("width") or 12.0)) * 0.5
        best = min(best, math.hypot(float(b["x"]) - e, float(b["y"]) - n) - r)
    return best


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Add or update a drive-in theatre site in web/src/drive-in-sites.json.")
    ap.add_argument("--sites", type=Path, default=DEFAULT_SITES)
    ap.add_argument("--area", required=True, help="Baked area id (e.g. judique, mabou, pointtupper)")
    ap.add_argument("--id", required=True, help="Kebab-case site id (e.g. judique-shore-drive-in)")
    ap.add_argument("--name", required=True, help="Display name (no civic numbers)")
    ap.add_argument("--road", required=True, help="Road name matching baked roads.json (no civic numbers)")
    ap.add_argument("--note", default="", help="Places description (must state it is invented)")
    ap.add_argument("--lat", type=float, help="WGS84 latitude")
    ap.add_argument("--lon", type=float, help="WGS84 longitude")
    ap.add_argument("--east", type=float, help="EPSG:2961 easting")
    ap.add_argument("--north", type=float, help="EPSG:2961 northing")
    ap.add_argument("--offset", type=float, default=55.0, help="Lot centre distance from road centreline (m)")
    ap.add_argument("--side", choices=["auto", "left", "right"], default="auto", help="Which side of the road relative to segment direction")
    ap.add_argument("--slope-v", type=float, default=-0.012, help="Gentle amphitheatre slope along +v")
    ap.add_argument("--pad-elevation", type=float, default=None, help="Override lot elevation (raw m)")
    ap.add_argument("--road-elevation", type=float, default=None, help="Override road elevation (raw m)")
    ap.add_argument("--mode", choices=["demand", "loop"], default="loop")
    ap.add_argument("--radio-dial", default="99.1", help="Auto-tuned radio dial readout label")
    ap.add_argument("--radio-name", default="", help="Auto-tuned radio station name (defaults to --name)")
    ap.add_argument("--playlist", default="", help="Comma-separated film IDs in playback order")
    ap.add_argument("--clock-offset", type=float, default=0.0, help="24/7 loop clock phase offset (seconds)")
    ap.add_argument("--allow-near-building", action="store_true", help="Mark owner-approved exception to the 150 m building clearance rule")
    ap.add_argument("--write", action="store_true", help="Write the entry to web/src/drive-in-sites.json")
    ap.add_argument("--dry-run", action="store_true", help="Print the computed JSON entry without saving")
    args = ap.parse_args(argv)

    if not ID_RE.match(args.id):
        raise ValueError(f"--id must be kebab-case: {args.id!r}")
    if (args.lat is None) != (args.lon is None):
        raise ValueError("pass both --lat and --lon")
    if (args.east is None) != (args.north is None):
        raise ValueError("pass both --east and --north")
    if args.lat is None and args.east is None:
        raise ValueError("pass either --lat/--lon or --east/--north")

    if args.lat is not None and args.lon is not None:
        target_e, target_n = wgs84_to_utm20n(args.lat, args.lon)
    else:
        target_e, target_n = float(args.east), float(args.north)

    note = args.note.strip() or f"An invented drive-in theatre beside {args.road}. Drive in to watch looping music videos and auto-tune the radio."
    if "invented" not in note.lower():
        note = f"An invented drive-in theatre. {note}"
    for label, text in [("--name", args.name), ("--road", args.road), ("--note", note), ("--radio-name", args.radio_name), ("--radio-dial", args.radio_dial)]:
        check_privacy(label, text)

    adir = area_dir(args.area)
    manifest_path = adir / "manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"baked area manifest not found: {manifest_path}")
    manifest = json.loads(manifest_path.read_text("utf-8"))
    roads = json.loads((adir / "roads.json").read_text("utf-8"))["roads"]
    blds_path = adir / "buildings.json"
    blds = json.loads(blds_path.read_text("utf-8"))["buildings"] if blds_path.is_file() else []

    dist_to_road, road_e, road_n, tx, ty = find_nearest_road_point(roads, manifest["village"], args.road, target_e, target_n)
    left_e, left_n = -ty, tx
    right_e, right_n = ty, -tx
    if args.side == "left":
        in_e, in_n = left_e, left_n
    elif args.side == "right":
        in_e, in_n = right_e, right_n
    else:
        dot = (target_e - road_e) * left_e + (target_n - road_n) * left_n
        in_e, in_n = (left_e, left_n) if dot >= 0 else (right_e, right_n)

    center_e = road_e + in_e * args.offset
    center_n = road_n + in_n * args.offset
    pad_el = args.pad_elevation if args.pad_elevation is not None else sample_elevation(adir, manifest, center_e, center_n)
    road_el = args.road_elevation if args.road_elevation is not None else sample_elevation(adir, manifest, road_e, road_n)
    if pad_el is None or road_el is None:
        raise ValueError("could not sample baked elevation; pass --pad-elevation and --road-elevation (or install Pillow)")

    clearance = nearest_building_clearance(blds, center_e, center_n)
    entry: dict = {
        "id": args.id,
        "area": args.area,
        "name": args.name.strip(),
        "invented": True,
        "roadName": args.road.strip(),
        "note": note,
        "centerE": round(center_e, 2),
        "centerN": round(center_n, 2),
        "roadE": round(road_e, 2),
        "roadN": round(road_n, 2),
        "inE": round(in_e, 10),
        "inN": round(in_n, 10),
        "padElevation": round(pad_el, 2),
        "padSlopeV": round(args.slope_v, 4),
        "roadElevation": round(road_el, 2),
    }
    if args.mode == "loop":
        entry["playback"] = "loop"
        entry["radioDial"] = args.radio_dial.strip()
        entry["radioName"] = (args.radio_name or args.name).strip()
        if args.clock_offset:
            entry["clockOffsetSec"] = float(args.clock_offset)
    if args.allow_near_building:
        entry["allowNearBuilding"] = True
    playlist = [p.strip() for p in args.playlist.split(",") if p.strip()]
    if playlist:
        entry["playlist"] = playlist

    print(json.dumps(entry, indent=2))
    print(f"# pin-to-road={dist_to_road:.1f} m  nearest-building-clearance={clearance:.1f} m  elev={pad_el:.2f} m (road {road_el:.2f} m)", file=sys.stderr)
    if clearance < 150.0:
        print(f"# WARNING: nearest building is {clearance:.1f} m away (< 150 m rule for invented sites).", file=sys.stderr)

    if args.write and not args.dry_run:
        sites = json.loads(args.sites.read_text("utf-8"))
        replaced = False
        for i, existing in enumerate(sites):
            if existing.get("id") == args.id:
                sites[i] = entry
                replaced = True
                break
        if not replaced:
            sites.append(entry)
        args.sites.write_text(json.dumps(sites, indent=2) + "\n", encoding="utf-8")
        print(f"# {'updated' if replaced else 'added'} {args.id} in {args.sites}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
