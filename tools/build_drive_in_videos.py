#!/usr/bin/env python3
"""Encode drive-in cinema films for local dev (data/video/out) and public site (data/video/site).

Follows the data/audio/ pattern: films live outside git in data/video/src/ (or --src-dir).
Every output MP4 is H.264 (yuv420p) + AAC with +faststart (iPhone Safari inline streaming)
and strictly capped below maxSiteBytes (24 MB, safely under Cloudflare's 25 MiB asset limit).
Only films with "public": true are written to data/video/site/.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CATALOGUE = ROOT / "tools" / "drive_in_films.json"
DEFAULT_SRC = ROOT / "data" / "video" / "src"
DEFAULT_OUT = ROOT / "data" / "video" / "out"
DEFAULT_SITE = ROOT / "data" / "video" / "site"
CLOUDFLARE_HARD_LIMIT = 25 * 1024 * 1024
DEFAULT_MAX_BYTES = 24_000_000
ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
VALID_MODES = {"mail", "just"}


def validate_catalogue(data: dict) -> list[dict]:
    if not isinstance(data, dict):
        raise ValueError("drive_in_films.json must be a JSON object")
    max_bytes = data.get("maxSiteBytes", DEFAULT_MAX_BYTES)
    if isinstance(max_bytes, bool) or not isinstance(max_bytes, int) or max_bytes <= 0 or max_bytes >= CLOUDFLARE_HARD_LIMIT:
        raise ValueError(f"maxSiteBytes must be an integer between 1 and {CLOUDFLARE_HARD_LIMIT - 1}")
    films = data.get("films")
    if not isinstance(films, list) or not films:
        raise ValueError("films must be a non-empty list")
    seen_ids: set[str] = set()
    out: list[dict] = []
    for idx, f in enumerate(films):
        if not isinstance(f, dict):
            raise ValueError(f"films[{idx}] must be an object")
        fid = f.get("id")
        if not isinstance(fid, str) or not ID_RE.match(fid):
            raise ValueError(f"films[{idx}].id invalid: {fid!r}")
        if fid in seen_ids:
            raise ValueError(f"duplicate film id: {fid}")
        seen_ids.add(fid)
        src = f.get("source")
        if not isinstance(src, str) or not src.endswith(".mp4") or "/" in src or "\\" in src or ".." in src:
            raise ValueError(f"{fid}: invalid source filename {src!r}")
        title = f.get("title")
        if not isinstance(title, str) or not title.strip():
            raise ValueError(f"{fid}: title is required")
        subtitle = f.get("subtitle", "")
        if not isinstance(subtitle, str):
            raise ValueError(f"{fid}: subtitle must be a string")
        credit = f.get("credit")
        if not isinstance(credit, str) or not credit.strip():
            raise ValueError(f"{fid}: credit key is required")
        credit_text = f.get("creditText")
        if not isinstance(credit_text, str) or not credit_text.strip():
            raise ValueError(f"{fid}: creditText is required")
        modes = f.get("modes")
        if not isinstance(modes, list) or not modes or not all(isinstance(m, str) and m in VALID_MODES for m in modes):
            raise ValueError(f"{fid}: modes must be a non-empty subset of {sorted(VALID_MODES)}")
        public = f.get("public")
        if not isinstance(public, bool):
            raise ValueError(f"{fid}: public must be a JSON boolean")
        out.append({
            "id": fid,
            "source": src,
            "title": title.strip(),
            "subtitle": subtitle.strip(),
            "credit": credit.strip(),
            "creditText": credit_text.strip(),
            "modes": list(dict.fromkeys(modes)),
            "public": public,
        })
    return out


def ffprobe_info(path: Path) -> dict:
    cmd = [
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(path),
    ]
    res = subprocess.run(cmd, check=True, capture_output=True, text=True)
    return json.loads(res.stdout)


def extract_probe_metrics(info: dict) -> dict:
    fmt = info.get("format", {})
    streams = info.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if not v:
        raise ValueError("no video stream found")
    return {
        "duration": float(fmt.get("duration") or v.get("duration") or 0.0),
        "size": int(fmt.get("size") or 0),
        "videoCodec": v.get("codec_name", ""),
        "videoProfile": v.get("profile", ""),
        "pixFmt": v.get("pix_fmt", ""),
        "width": int(v.get("width") or 0),
        "height": int(v.get("height") or 0),
        "audioCodec": a.get("codec_name", "") if a else "",
    }


def has_faststart(path: Path) -> bool:
    """Verify moov atom precedes mdat atom in an ISO BMFF / MP4 file."""
    moov_pos = None
    mdat_pos = None
    with path.open("rb") as fh:
        pos = 0
        size_total = path.stat().st_size
        while pos + 8 <= size_total:
            fh.seek(pos)
            header = fh.read(8)
            if len(header) < 8:
                break
            box_size = int.from_bytes(header[:4], "big")
            box_type = header[4:8]
            if box_size == 1:
                ext = fh.read(8)
                if len(ext) < 8:
                    break
                box_size = int.from_bytes(ext, "big")
            elif box_size == 0:
                box_size = size_total - pos
            if box_size < 8:
                break
            if box_type == b"moov" and moov_pos is None:
                moov_pos = pos
            elif box_type == b"mdat" and mdat_pos is None:
                mdat_pos = pos
            if moov_pos is not None and mdat_pos is not None:
                break
            pos += box_size
    return moov_pos is not None and (mdat_pos is None or moov_pos < mdat_pos)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def encode_under_limit(src: Path, dst: Path, max_bytes: int) -> dict:
    """Transcode src -> dst (H.264 Main yuv420p + AAC + faststart) strictly under max_bytes."""
    probe = extract_probe_metrics(ffprobe_info(src))
    duration = probe["duration"]
    if duration <= 1.0:
        raise ValueError(f"{src}: invalid duration {duration}")

    # Leave ~8% container & bitrate-overshoot headroom so a single pass lands comfortably under max_bytes.
    # If the first attempt still exceeds max_bytes, retry once at a lower scale/bitrate.
    audio_kbps = 128
    attempts = [
        (0.90, 960, 540),
        (0.76, 854, 480),
        (0.64, 640, 360),
    ]
    tmp_dir = Path(tempfile.mkdtemp(prefix="drivein-enc-"))
    try:
        for safety, max_w, max_h in attempts:
            target_total_kbps = int((max_bytes * safety * 8.0) / (duration * 1000.0))
            video_kbps = max(220, min(1150, target_total_kbps - audio_kbps))
            maxrate_kbps = int(video_kbps * 1.15)
            bufsize_kbps = int(video_kbps * 2.0)
            tmp_out = tmp_dir / dst.name
            scale = f"scale='min({max_w},iw)':'min({max_h},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"
            cmd = [
                "ffmpeg", "-y", "-v", "error",
                "-i", str(src),
                "-map", "0:v:0", "-map", "0:a:0?",
                "-vf", scale,
                "-c:v", "libx264", "-profile:v", "main", "-level:v", "4.0",
                "-pix_fmt", "yuv420p", "-preset", "medium",
                "-b:v", f"{video_kbps}k", "-maxrate", f"{maxrate_kbps}k", "-bufsize", f"{bufsize_kbps}k",
                "-c:a", "aac", "-b:a", f"{audio_kbps}k", "-ac", "2", "-ar", "48000",
                "-map_metadata", "-1",
                "-movflags", "+faststart",
                str(tmp_out),
            ]
            subprocess.run(cmd, check=True)
            out_bytes = tmp_out.stat().st_size
            if out_bytes <= max_bytes:
                out_metrics = extract_probe_metrics(ffprobe_info(tmp_out))
                if out_metrics["videoCodec"] != "h264" or out_metrics["pixFmt"] != "yuv420p" or out_metrics["videoProfile"] != "Main":
                    raise ValueError(f"{dst.name}: unexpected video format {out_metrics}")
                if out_metrics["audioCodec"] and out_metrics["audioCodec"] != "aac":
                    raise ValueError(f"{dst.name}: unexpected audio codec {out_metrics['audioCodec']}")
                if not has_faststart(tmp_out):
                    raise ValueError(f"{dst.name}: missing faststart (moov must precede mdat)")
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(tmp_out), str(dst))
                return out_metrics
        raise ValueError(f"{src.name}: could not fit under {max_bytes} bytes")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def write_manifests(folder: Path, entries: list[dict], catalogue_hash: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    mail_films = [e for e in entries if "mail" in e["modes"]]
    just_films = [e for e in entries if "just" in e["modes"]]
    if mail_films or entries:
        (folder / "videos.json").write_text(
            json.dumps({"catalogueHash": catalogue_hash, "films": mail_films}, indent=2) + "\n",
            encoding="utf-8",
        )
    if just_films:
        (folder / "videos-just.json").write_text(
            json.dumps({"catalogueHash": catalogue_hash, "films": just_films}, indent=2) + "\n",
            encoding="utf-8",
        )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build drive-in cinema MP4 files and manifests.")
    ap.add_argument("--catalogue", type=Path, default=DEFAULT_CATALOGUE)
    ap.add_argument("--src-dir", type=Path, default=DEFAULT_SRC)
    ap.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--site-dir", type=Path, default=DEFAULT_SITE)
    ap.add_argument("--check-only", action="store_true", help="Validate catalogue JSON without encoding.")
    ap.add_argument("--force", action="store_true", help="Re-encode even if cached output matches source.")
    args = ap.parse_args(argv)

    raw = args.catalogue.read_text(encoding="utf-8")
    data = json.loads(raw)
    films = validate_catalogue(data)
    max_bytes = int(data.get("maxSiteBytes", DEFAULT_MAX_BYTES))
    cat_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]

    if args.check_only:
        print(f"OK drive_in_films.json: {len(films)} films ({sum(1 for f in films if f['public'])} public), maxSiteBytes={max_bytes}")
        return 0

    args.out_dir.mkdir(parents=True, exist_ok=True)
    cache_file = args.out_dir / ".encode-cache.json"
    cache: dict = json.loads(cache_file.read_text("utf-8")) if cache_file.exists() else {}

    built_entries: list[dict] = []
    public_entries: list[dict] = []
    keep_out: set[str] = {".encode-cache.json", "videos.json", "videos-just.json"}

    for f in films:
        src = args.src_dir / f["source"]
        if not src.is_file():
            raise FileNotFoundError(f"missing source film: {src}")
        out_name = f"{f['id']}.mp4"
        out_path = args.out_dir / out_name
        keep_out.add(out_name)
        src_sig = f"{src.stat().st_size}:{sha256_file(src)[:16]}:{max_bytes}"

        cached = cache.get(f["id"])
        if (
            not args.force
            and cached
            and cached.get("sig") == src_sig
            and out_path.is_file()
            and out_path.stat().st_size <= max_bytes
            and has_faststart(out_path)
        ):
            metrics = cached["metrics"]
            print(f"reuse  {out_name} ({out_path.stat().st_size / 1048576:.2f} MiB, {metrics['width']}x{metrics['height']}, {metrics['duration']:.1f}s)")
        else:
            print(f"encode {f['source']} -> {out_name} (cap {max_bytes / 1048576:.2f} MiB)...", flush=True)
            metrics = encode_under_limit(src, out_path, max_bytes)
            cache[f["id"]] = {"sig": src_sig, "metrics": metrics}
            print(f"done   {out_name} ({out_path.stat().st_size / 1048576:.2f} MiB, {metrics['width']}x{metrics['height']}, {metrics['duration']:.1f}s)")

        size = out_path.stat().st_size
        if size > max_bytes or size >= CLOUDFLARE_HARD_LIMIT:
            raise ValueError(f"{out_name}: {size} bytes exceeds limit {max_bytes}")

        entry = {
            "id": f["id"],
            "file": out_name,
            "title": f["title"],
            "subtitle": f["subtitle"],
            "seconds": round(metrics["duration"], 2),
            "width": metrics["width"],
            "height": metrics["height"],
            "bytes": size,
            "modes": f["modes"],
            "creditText": f["creditText"],
        }
        built_entries.append(entry)
        if f["public"]:
            public_entries.append(entry)

    # Prune only stale managed outputs (.mp4 / videos*.json) in dev folder
    for p in args.out_dir.iterdir():
        if p.is_file() and p.name not in keep_out and (p.suffix == ".mp4" or p.name in {"videos.json", "videos-just.json"}):
            p.unlink()
    cache_file.write_text(json.dumps(cache, indent=2) + "\n", encoding="utf-8")
    write_manifests(args.out_dir, built_entries, cat_hash)

    # Public site folder: strictly only public films; prune only managed .mp4 / videos*.json files.
    if args.site_dir.exists():
        for p in args.site_dir.iterdir():
            if p.is_file() and (p.suffix == ".mp4" or p.name in {"videos.json", "videos-just.json"}):
                p.unlink()
    if public_entries:
        args.site_dir.mkdir(parents=True, exist_ok=True)
        for e in public_entries:
            dst = args.site_dir / e["file"]
            try:
                os.link(args.out_dir / e["file"], dst)
            except OSError:
                shutil.copy2(args.out_dir / e["file"], dst)
        write_manifests(args.site_dir, public_entries, cat_hash)
        print(f"site: {len(public_entries)} public film(s) written to {args.site_dir}")
    else:
        print(f"site: 0 public films (all films held; {args.site_dir} kept empty)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
