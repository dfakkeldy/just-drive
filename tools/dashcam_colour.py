#!/usr/bin/env python3
"""Detect colour-card shots in dash-cam footage, fit per-camera corrections, and correct stills.

Primary card: X-Rite ColorChecker Passport Video, 2019 Edition (MSCCPPV1119).
  Layout follows X-Rite Quick Start Guide (MSCCPPVPR, L11-295): 4 rows x 6 cols in landscape
  (canonicalized to 6 rows x 4 cols portrait): 6 chromatic colours, 6 skin tones, 6 middle-grey
  ramp steps (25%-70%), and 6 highlight/shadow steps (white + 2 light greys, 2 dark greys + glossy black).
  X-Rite does not publish a factory CGATS CIE Lab table for the Video target, so the built-in table
  is marked nominal (verified_reference=False) and does not activate auto-default correction until a
  measured CGATS/JSON reference file is supplied (or SpyderCheckr 24 / Classic is used).
Fallback card: Datacolor SpyderCheckr 24 (exact Datacolor SpyderCheckr_Color_Data_V2 CIE Lab D50 values,
  verified_reference=True).
Also supports X-Rite ColorChecker Classic (post-Nov 2014, verified_reference=True) and custom CGATS/JSON
reference files (verified_reference=True).

Three cameras are profiled separately:
  garmin   forward Garmin Dash Cam
  piqo-fh  Nextbase Piqo side view, full-resolution (_FH) stream
  piqo-fl  Nextbase Piqo side view, low-resolution (_FL) stream

Per camera and lighting group (overcast, sun, low-sun), the fitter solves in linear light for:
  1. A smooth, strictly monotone 1D inverse tone curve (sRGB-spaced knots, linearizes S-curve and black lift)
  2. Per-channel white-balance gains
  3. A 3x3 colour correction matrix refined directly for CIEDE2000 through the exact [0, 1] output clip
     (optional 3D LUT mode with tetrahedral interpolation in bounded tiles)

Privacy rule: dash-cam clips, stills, GPS tracks, and before/after pairs are private and must stay under
data/ or outside the repository. Only fitted matrices, tone curves, and aggregate Delta E numbers belong in git.

Usage:
  python3 tools/dashcam_colour.py scan --camera garmin --out data/work/colour-scan/2026-12-01 CLIP.MP4 ...
  python3 tools/dashcam_colour.py fit --out tools/dashcam-colour-profiles.json data/work/colour-scan/*/observations.json
  python3 tools/dashcam_colour.py apply --camera garmin --in raw.jpg --out corrected.jpg
  python3 tools/dashcam_colour.py focus --camera garmin FRAME.jpg ...
  python3 tools/dashcam_colour.py info
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PROFILE_PATH = Path(__file__).resolve().parent / 'dashcam-colour-profiles.json'
HALIFAX = ZoneInfo('America/Halifax')

# Mabou, Nova Scotia (used only to compute solar elevation angle for lighting-group classification).
MABOU_LAT_DEG = 46.07
MABOU_LON_DEG = -61.39

PROFILE_SCHEMA_VERSION = 1
CAMERAS = ('garmin', 'piqo-fh', 'piqo-fl')
LIGHTING_GROUPS = ('overcast', 'sun', 'low-sun')
TONE_KNOTS = 17  # uniform sRGB knot count on [0, 1] for monotone 1D inverse tone curve
LUT_TILE_PIXELS = 65536  # bounded tile size for 3D LUT application (keeps 4K memory < 30 MB)
PRESENTATION_GAP_S = 8.0  # detections within 8 s belong to the same card presentation

# ---------- Colorimetry (CIE 1931 2 deg, sRGB IEC 61966-2-1, Bradford D65 <-> D50, CIEDE2000) ----------

WHITE_D65 = np.array([0.95047, 1.00000, 1.08883], dtype=np.float64)
WHITE_D50 = np.array([0.96422, 1.00000, 0.82521], dtype=np.float64)

M_SRGB_TO_XYZ_D65 = np.array([
    [0.4124564, 0.3575761, 0.1804375],
    [0.2126729, 0.7151522, 0.0721750],
    [0.0193339, 0.1191920, 0.9503041],
], dtype=np.float64)
M_XYZ_D65_TO_SRGB = np.linalg.inv(M_SRGB_TO_XYZ_D65)

_M_BRADFORD = np.array([
    [ 0.8951000,  0.2664000, -0.1614000],
    [-0.7502000,  1.7135000,  0.0367000],
    [ 0.0389000, -0.0685000,  1.0296000],
], dtype=np.float64)
_M_BRADFORD_INV = np.linalg.inv(_M_BRADFORD)
_CONE_D65 = _M_BRADFORD @ WHITE_D65
_CONE_D50 = _M_BRADFORD @ WHITE_D50
M_D65_TO_D50 = _M_BRADFORD_INV @ np.diag(_CONE_D50 / _CONE_D65) @ _M_BRADFORD
M_D50_TO_D65 = np.linalg.inv(M_D65_TO_D50)

M_SRGB_TO_XYZ_D50 = M_D65_TO_D50 @ M_SRGB_TO_XYZ_D65
M_XYZ_D50_TO_SRGB = np.linalg.inv(M_SRGB_TO_XYZ_D50)

_LAB_EPS = 216.0 / 24389.0
_LAB_KAPPA = 24389.0 / 27.0


def srgb_to_linear(rgb: np.ndarray) -> np.ndarray:
    """Decode sRGB in [0, 1] to linear light (IEC 61966-2-1)."""
    c = np.clip(np.asarray(rgb, dtype=np.float64), 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, np.power((c + 0.055) / 1.055, 2.4))


def linear_to_srgb(lin: np.ndarray) -> np.ndarray:
    """Encode linear sRGB in [0, 1] to sRGB (IEC 61966-2-1)."""
    v = np.clip(np.asarray(lin, dtype=np.float64), 0.0, 1.0)
    return np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(np.maximum(v, 0.0), 1.0 / 2.4) - 0.055)


def linear_srgb_to_xyz_d50(lin: np.ndarray) -> np.ndarray:
    arr = np.asarray(lin, dtype=np.float64)
    return arr @ M_SRGB_TO_XYZ_D50.T


def xyz_d50_to_linear_srgb(xyz: np.ndarray) -> np.ndarray:
    arr = np.asarray(xyz, dtype=np.float64)
    return arr @ M_XYZ_D50_TO_SRGB.T


def xyz_d50_to_lab(xyz: np.ndarray) -> np.ndarray:
    """Convert CIE XYZ (D50, Y in [0, 1]) to CIE L*a*b* (D50)."""
    arr = np.asarray(xyz, dtype=np.float64)
    scaled = arr / WHITE_D50
    f = np.where(scaled > _LAB_EPS, np.cbrt(np.maximum(scaled, 0.0)), (_LAB_KAPPA * scaled + 16.0) / 116.0)
    L = 116.0 * f[..., 1] - 16.0
    a = 500.0 * (f[..., 0] - f[..., 1])
    b = 200.0 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], axis=-1)


def lab_to_xyz_d50(lab: np.ndarray) -> np.ndarray:
    """Convert CIE L*a*b* (D50) to CIE XYZ (D50, Y in [0, 1])."""
    arr = np.asarray(lab, dtype=np.float64)
    L, a, b = arr[..., 0], arr[..., 1], arr[..., 2]
    fy = (L + 16.0) / 116.0
    fx = fy + a / 500.0
    fz = fy - b / 200.0
    fx3, fz3 = fx ** 3, fz ** 3
    xr = np.where(fx3 > _LAB_EPS, fx3, (116.0 * fx - 16.0) / _LAB_KAPPA)
    yr = np.where(L > _LAB_KAPPA * _LAB_EPS, ((L + 16.0) / 116.0) ** 3, L / _LAB_KAPPA)
    zr = np.where(fz3 > _LAB_EPS, fz3, (116.0 * fz - 16.0) / _LAB_KAPPA)
    return np.stack([xr * WHITE_D50[0], yr * WHITE_D50[1], zr * WHITE_D50[2]], axis=-1)


def linear_srgb_to_lab(lin: np.ndarray) -> np.ndarray:
    return xyz_d50_to_lab(linear_srgb_to_xyz_d50(lin))


def lab_to_linear_srgb(lab: np.ndarray) -> np.ndarray:
    return xyz_d50_to_linear_srgb(lab_to_xyz_d50(lab))


def srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    return linear_srgb_to_lab(srgb_to_linear(rgb))


def ciede2000(lab1: np.ndarray, lab2: np.ndarray, kL: float = 1.0, kC: float = 1.0, kH: float = 1.0) -> np.ndarray:
    """Exact CIEDE2000 colour difference per Sharma, Wu & Dalal (2005). Accepts (..., 3) arrays."""
    a1 = np.asarray(lab1, dtype=np.float64)
    a2 = np.asarray(lab2, dtype=np.float64)
    L1, a1s, b1s = a1[..., 0], a1[..., 1], a1[..., 2]
    L2, a2s, b2s = a2[..., 0], a2[..., 1], a2[..., 2]

    C1 = np.hypot(a1s, b1s)
    C2 = np.hypot(a2s, b2s)
    C_bar = 0.5 * (C1 + C2)
    C_bar7 = C_bar ** 7
    G = 0.5 * (1.0 - np.sqrt(C_bar7 / (C_bar7 + 25.0 ** 7)))

    a1p = (1.0 + G) * a1s
    a2p = (1.0 + G) * a2s
    C1p = np.hypot(a1p, b1s)
    C2p = np.hypot(a2p, b2s)

    h1p = np.where((b1s == 0.0) & (a1p == 0.0), 0.0, np.degrees(np.arctan2(b1s, a1p)) % 360.0)
    h2p = np.where((b2s == 0.0) & (a2p == 0.0), 0.0, np.degrees(np.arctan2(b2s, a2p)) % 360.0)

    dLp = L2 - L1
    dCp = C2p - C1p

    prod_zero = (C1p * C2p) == 0.0
    dh = h2p - h1p
    dhp = np.where(
        prod_zero,
        0.0,
        np.where(np.abs(dh) <= 180.0, dh, np.where(dh > 180.0, dh - 360.0, dh + 360.0)),
    )
    dHp = 2.0 * np.sqrt(np.maximum(C1p * C2p, 0.0)) * np.sin(np.radians(dhp * 0.5))

    L_bar_p = 0.5 * (L1 + L2)
    C_bar_p = 0.5 * (C1p + C2p)
    h_sum = h1p + h2p
    h_bar_p = np.where(
        prod_zero,
        h_sum,
        np.where(
            np.abs(h1p - h2p) <= 180.0,
            0.5 * h_sum,
            np.where(h_sum < 360.0, 0.5 * (h_sum + 360.0), 0.5 * (h_sum - 360.0)),
        ),
    )

    T = (
        1.0
        - 0.17 * np.cos(np.radians(h_bar_p - 30.0))
        + 0.24 * np.cos(np.radians(2.0 * h_bar_p))
        + 0.32 * np.cos(np.radians(3.0 * h_bar_p + 6.0))
        - 0.20 * np.cos(np.radians(4.0 * h_bar_p - 63.0))
    )
    d_theta = 30.0 * np.exp(-(((h_bar_p - 275.0) / 25.0) ** 2))
    C_bar_p7 = C_bar_p ** 7
    R_C = 2.0 * np.sqrt(C_bar_p7 / (C_bar_p7 + 25.0 ** 7))
    L_off = (L_bar_p - 50.0) ** 2
    S_L = 1.0 + (0.015 * L_off) / np.sqrt(20.0 + L_off)
    S_C = 1.0 + 0.045 * C_bar_p
    S_H = 1.0 + 0.015 * C_bar_p * T
    R_T = -np.sin(np.radians(2.0 * d_theta)) * R_C

    tL = dLp / (kL * S_L)
    tC = dCp / (kC * S_C)
    tH = dHp / (kH * S_H)
    return np.sqrt(np.maximum(tL * tL + tC * tC + tH * tH + R_T * tC * tH, 0.0))


# ---------- Reference card definitions (6 rows x 4 cols portrait canonical order) ----------
# Row-major index = r * 4 + c, where r in 0..5 (top to bottom) and c in 0..3 (left to right).
# A 4-row x 6-col landscape chart converts to this canonical 6x4 order via 90 deg CCW rotation (rot90 k=1).

def _ire_to_lab_l(ire_pct: float) -> float:
    """Convert nominal video waveform IRE level (0..100, Rec.709/sRGB luma) to CIE L*."""
    s = max(0.0, min(1.0, ire_pct / 100.0))
    y = float(srgb_to_linear(np.array([s]))[0])
    f = math.cbrt(y) if y > _LAB_EPS else (_LAB_KAPPA * y + 16.0) / 116.0
    return round(116.0 * f - 16.0, 2)


# 1) X-Rite ColorChecker Passport Video, 2019 Edition (MSCCPPV1119), 24-patch Video Color Target.
# Layout follows X-Rite Quick Start Guide (Part # MSCCPPVPR, L11-295), rotated 90 deg CCW into 6x4 portrait:
#   Col 0 (X-Rite Row 1): 6 chromatic video primaries/secondaries (Green, Cyan, Blue, Magenta, Red, Yellow)
#   Col 1 (X-Rite Row 2): 6 skin tones (lightest at top beside Green/White down to darkest beside Yellow/Black)
#   Col 2 (X-Rite Row 3): 6-step middle grey scale ramp from 70% down to 25% IRE (70, 61, 52, 43, 34, 25%)
#   Col 3 (X-Rite Row 4): Highlight & shadow evaluation — White + 2 light greys (95, 86, 78% IRE),
#                         then High-Gloss Black + 2 dark shadow greys (5, 12, 20% IRE) as printed on the physical 2019 card.
# Note: X-Rite does not publish factory CGATS CIE Lab tables for the Video target, so verified_reference=False
# here. Supply --reference-file with spectrophotometer measurements before activating default Passport fits.
_PASSPORT_VIDEO_2019_PATCHES = [
    # Row 0 (Green / Lightest Skin / Mid-Grey 70% / White 95%)
    ('V01', 'Green',             (54.4, -39.7,  32.3), False),
    ('V02', 'Skin Lightest',     (77.5,  11.8,  18.5), False),
    ('V03', 'Mid Grey 70%',      (_ire_to_lab_l(70.0), 0.0, 0.0), True),
    ('V04', 'Highlight White',   (_ire_to_lab_l(95.0), 0.0, 0.0), True),
    # Row 1 (Cyan / Light Skin / Mid-Grey 61% / Light Grey 1)
    ('V05', 'Cyan',              (51.8, -28.6, -28.0), False),
    ('V06', 'Skin Light',        (68.0,  14.2,  21.5), False),
    ('V07', 'Mid Grey 61%',      (_ire_to_lab_l(61.0), 0.0, 0.0), True),
    ('V08', 'Highlight Grey 1',  (_ire_to_lab_l(86.0), 0.0, 0.0), True),
    # Row 2 (Blue / Med-Light Skin / Mid-Grey 52% / Light Grey 2)
    ('V09', 'Blue',              (29.8,  16.5, -49.5), False),
    ('V10', 'Skin Med-Light',    (59.2,  15.6,  23.2), False),
    ('V11', 'Mid Grey 52%',      (_ire_to_lab_l(52.0), 0.0, 0.0), True),
    ('V12', 'Highlight Grey 2',  (_ire_to_lab_l(78.0), 0.0, 0.0), True),
    # Row 3 (Magenta / Med-Dark Skin / Mid-Grey 43% / High-Gloss Black)
    ('V13', 'Magenta',           (50.8,  51.3, -14.1), False),
    ('V14', 'Skin Med-Dark',     (49.5,  16.8,  22.5), False),
    ('V15', 'Mid Grey 43%',      (_ire_to_lab_l(43.0), 0.0, 0.0), True),
    ('V16', 'High Gloss Black',  (_ire_to_lab_l( 5.0), 0.0, 0.0), True),
    # Row 4 (Red / Dark Skin / Mid-Grey 34% / Shadow Grey 1)
    ('V17', 'Red',               (42.1,  53.4,  28.2), False),
    ('V18', 'Skin Dark',         (39.8,  15.4,  18.6), False),
    ('V19', 'Mid Grey 34%',      (_ire_to_lab_l(34.0), 0.0, 0.0), True),
    ('V20', 'Shadow Grey 1',     (_ire_to_lab_l(12.0), 0.0, 0.0), True),
    # Row 5 (Yellow / Deepest Skin / Mid-Grey 25% / Shadow Grey 2)
    ('V21', 'Yellow',            (81.8,   2.7,  80.4), False),
    ('V22', 'Skin Deepest',      (30.5,  12.2,  13.5), False),
    ('V23', 'Mid Grey 25%',      (_ire_to_lab_l(25.0), 0.0, 0.0), True),
    ('V24', 'Shadow Grey 2',     (_ire_to_lab_l(20.0), 0.0, 0.0), True),
]

# 2) Datacolor SpyderCheckr 24 — exact published CIE Lab (D50, 2 deg) transcribed directly from
# Datacolor SpyderCheckr_Color_Data_V2.pdf (columns E, F, G, H).
# Stored in logo-down orientation (top row: 6H brown, 6G yellow-orange, 6F blue, 6E black;
# right column: 6E black down to 1E white). Orientation matching checks all 4 rotations automatically.
_SPYDERCHECKR_24_PATCHES = [
    # Row 0 (6H, 6G, 6F, 6E)
    ('6H', 'Classic Dark Skin',  (36.13,  14.15,  15.78), False),
    ('6G', 'Sunflower',          (71.65,  23.74,  72.28), False),
    ('6F', 'Primary Blue',       (24.75,  13.78, -49.48), False),
    ('6E', 'Card Black',         (16.91,   1.43,  -0.81), True),
    # Row 1 (5H, 5G, 5F, 5E)
    ('5H', 'Classic Light Skin', (65.10,  18.14,  18.68), False),
    ('5G', 'Apple Green',        (72.45, -23.57,  60.47), False),
    ('5F', 'Primary Green',      (54.14, -40.76,  34.75), False),
    ('5E', '80% Gray',           (33.55,   0.35,   1.40), True),
    # Row 2 (4H, 4G, 4F, 4E)
    ('4H', 'Steel Blue',         (48.82,  -5.11, -23.08), False),
    ('4G', 'Violet',             (28.88,  19.36, -24.48), False),
    ('4F', 'Primary Red',        (41.05,  60.75,  31.17), False),
    ('4E', '60% Gray',           (49.62,   0.58,   1.56), True),
    # Row 3 (3H, 3G, 3F, 3E)
    ('3H', 'Evergreen',          (42.03, -15.78,  22.93), False),
    ('3G', 'Pink',               (49.81,  48.50,  15.76), False),
    ('3F', 'Primary Yellow',     (83.61,   3.36,  87.02), False),
    ('3E', '40% Gray',           (65.52,   0.69,   1.86), True),
    # Row 4 (2H, 2G, 2F, 2E)
    ('2H', 'Lavender',           (54.38,   8.84, -25.71), False),
    ('2G', 'Blueprint',          (37.80,   7.30, -43.04), False),
    ('2F', 'Primary Magenta',    (50.49,  53.45, -13.55), False),
    ('2E', '20% Gray',           (80.44,   1.17,   2.05), True),
    # Row 5 (1H, 1G, 1F, 1E)
    ('1H', 'Aqua',               (70.19, -31.85,   1.98), False),
    ('1G', 'Primary Orange',     (60.94,  38.21,  61.31), False),
    ('1F', 'Primary Cyan',       (47.12, -32.52, -28.75), False),
    ('1E', 'Card White',         (96.04,   2.16,   2.60), True),
]

# 3) X-Rite ColorChecker Classic 24 (post-Nov 2014 pigment formulation), CIE Lab (D50, 2 deg).
# Canonical portrait 6 rows x 4 cols obtained by rotating the physical 4x6 landscape chart 90 deg CCW
# (so Dark Skin is bottom-left, White 9.5 is bottom-right, and Black 2 is top-right).
_COLORCHECKER_CLASSIC_2014_PATCHES = [
    # Row 0 (A6 Bluish Green, B6 Orange Yellow, C6 Cyan, D6 Black 2)
    ('A6', 'Bluish Green',   (70.48, -32.26,  -0.37), False),
    ('B6', 'Orange Yellow',  (71.51,  18.24,  67.37), False),
    ('C6', 'Cyan',           (49.57, -29.71, -28.32), False),
    ('D6', 'Black 2',        (20.64,   0.07,  -0.46), True),
    # Row 1 (A5 Blue Flower, B5 Yellow Green, C5 Magenta, D5 Neutral 3.5)
    ('A5', 'Blue Flower',    (54.94,   9.61, -24.79), False),
    ('B5', 'Yellow Green',   (71.77, -24.13,  58.19), False),
    ('C5', 'Magenta',        (50.63,  51.28, -14.12), False),
    ('D5', 'Neutral 3.5',    (35.63,  -0.46,  -0.48), True),
    # Row 2 (A4 Foliage, B4 Purple, C4 Yellow, D4 Neutral 5)
    ('A4', 'Foliage',        (43.46, -12.74,  22.72), False),
    ('B4', 'Purple',         (30.10,  22.54, -20.87), False),
    ('C4', 'Yellow',         (81.80,   2.67,  80.41), False),
    ('D4', 'Neutral 5',      (50.76,  -0.13,   0.14), True),
    # Row 3 (A3 Blue Sky, B3 Moderate Red, C3 Red, D3 Neutral 6.5)
    ('A3', 'Blue Sky',       (49.32,  -3.82, -22.54), False),
    ('B3', 'Moderate Red',   (50.57,  48.64,  16.67), False),
    ('C3', 'Red',            (42.43,  51.05,  28.62), False),
    ('D3', 'Neutral 6.5',    (66.89,  -0.75,  -0.06), True),
    # Row 4 (A2 Light Skin, B2 Purplish Blue, C2 Green, D2 Neutral 8)
    ('A2', 'Light Skin',     (64.66,  19.27,  17.50), False),
    ('B2', 'Purplish Blue',  (39.43,  10.75, -45.17), False),
    ('C2', 'Green',          (54.38, -39.72,  32.27), False),
    ('D2', 'Neutral 8',      (81.29,  -0.57,   0.44), True),
    # Row 5 (A1 Dark Skin, B1 Orange, C1 Blue, D1 White 9.5)
    ('A1', 'Dark Skin',      (37.54,  14.37,  14.92), False),
    ('B1', 'Orange',         (62.73,  35.83,  56.50), False),
    ('C1', 'Blue',           (28.37,  15.42, -49.80), False),
    ('D1', 'White 9.5',      (95.19,  -1.03,   2.93), True),
]


def _build_card(
    card_id: str,
    title: str,
    source: str,
    patches: list,
    *,
    rows: int = 6,
    cols: int = 4,
    verified_reference: bool = True,
) -> dict:
    lab = np.array([p[2] for p in patches], dtype=np.float64)
    if lab.shape != (rows * cols, 3) or not np.all(np.isfinite(lab)):
        raise ValueError('reference Lab values must be finite and shape (rows*cols, 3)')
    lin = np.clip(lab_to_linear_srgb(lab), 0.0, 1.0)
    lab_in_gamut = linear_srgb_to_lab(lin)
    srgb = linear_to_srgb(lin)
    return {
        'id': card_id,
        'title': title,
        'reference_source': source,
        'verified_reference': bool(verified_reference),
        'rows': rows,
        'cols': cols,
        'patch_ids': [p[0] for p in patches],
        'patch_names': [p[1] for p in patches],
        'lab_d50': lab,
        'lab_in_gamut': lab_in_gamut,
        'linear_srgb': lin,
        'srgb': srgb,
        'neutral_indices': [i for i, p in enumerate(patches) if p[3]],
    }


CARDS: dict[str, dict] = {
    'passport-video-2019': _build_card(
        'passport-video-2019',
        'X-Rite ColorChecker Passport Video (2019 Edition, MSCCPPV1119)',
        'nominal-xrite-quickstart-rec709',
        _PASSPORT_VIDEO_2019_PATCHES,
        verified_reference=False,
    ),
    'spydercheckr-24': _build_card(
        'spydercheckr-24',
        'Datacolor SpyderCheckr 24',
        'Datacolor SpyderCheckr_Color_Data_V2 (CIE Lab D50 2 deg)',
        _SPYDERCHECKR_24_PATCHES,
        verified_reference=True,
    ),
    'colorchecker-classic-2014': _build_card(
        'colorchecker-classic-2014',
        'X-Rite ColorChecker Classic 24 (post-Nov 2014)',
        'X-Rite ColorChecker24_After_Nov2014 (CIE Lab D50 2 deg)',
        _COLORCHECKER_CLASSIC_2014_PATCHES,
        verified_reference=True,
    ),
}


def _lab_digest(lab: np.ndarray) -> str:
    """Short deterministic SHA-256 hex digest of normalized CIE Lab reference values (public-safe)."""
    rounded = np.round(np.asarray(lab, dtype=np.float64), 4)
    return hashlib.sha256(rounded.tobytes()).hexdigest()[:12]


def _canonicalize_24_grid(entries: list[tuple[tuple[float, float, float], bool]], rows: int, cols: int) -> list:
    """Validate geometry and canonicalize (6, 4) portrait or (4, 6) landscape into canonical 6x4 portrait order.

    A (4, 6) landscape row-major table is rotated 90 deg CCW (np.rot90 k=1) so row 0 col 5 becomes
    canonical portrait row 0 col 0, matching Passport Video and ColorChecker Classic conventions.
    """
    if (rows, cols) not in ((6, 4), (4, 6)):
        raise ValueError(f'unsupported reference grid ({rows}x{cols}); expected 6x4 (portrait) or 4x6 (landscape)')
    if len(entries) != 24:
        raise ValueError(f'expected 24 patches for {rows}x{cols} grid, got {len(entries)}')
    if (rows, cols) == (6, 4):
        return entries
    idx_grid = np.arange(24).reshape(4, 6)
    rot_idx = np.rot90(idx_grid, k=1).reshape(24)
    return [entries[int(i)] for i in rot_idx]


def load_reference_file(path: Path, base_card: str = 'passport-video-2019') -> dict:
    """Load custom 24-patch CIE Lab (D50) reference values from JSON or CGATS .txt.

    All metadata exposed in public profiles (card id, reference_source, patch labels) is sanitized to
    controlled public identifiers and a SHA-256 digest of the Lab values so private filenames or notes
    cannot leak into git.
    """
    p = Path(path)
    text = p.read_text(encoding='utf-8')
    if base_card not in CARDS:
        raise ValueError(f'unknown base_card: {base_card!r}')
    base = CARDS[base_card]

    raw_entries: list[tuple[tuple[float, float, float], bool]] = []
    if p.suffix.lower() == '.json':
        doc = json.loads(text)
        rows = int(doc.get('rows', 6))
        cols = int(doc.get('cols', 4))
        patches_in = doc.get('patches')
        if not isinstance(patches_in, list):
            raise ValueError('JSON reference must contain a "patches" list')
        for item in patches_in:
            lab_raw = item.get('lab_d50')
            if not isinstance(lab_raw, (list, tuple)) or len(lab_raw) != 3:
                raise ValueError('each patch must provide a 3-element lab_d50 list')
            lab = tuple(float(v) for v in lab_raw)
            if not all(math.isfinite(v) for v in lab):
                raise ValueError('non-finite Lab value in reference file')
            neutral = bool(item.get('neutral', abs(lab[1]) <= 3.0 and abs(lab[2]) <= 3.5))
            raw_entries.append((lab, neutral))
        canonical = _canonicalize_24_grid(raw_entries, rows, cols)
        fmt_tag = 'custom-json'
    else:
        # Standard CGATS parser (BEGIN_DATA_FORMAT ... BEGIN_DATA ... END_DATA)
        lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith('#')]
        fields: list[str] = []
        data_rows: list[list[str]] = []
        rows, cols = 6, 4
        mode = None
        for ln in lines:
            parts = ln.split()
            if not parts:
                continue
            kw = parts[0].upper()
            if kw == 'LGOROWLENGTH':
                if len(parts) < 2:
                    raise ValueError('malformed LGOROWLENGTH in CGATS file')
                try:
                    c_val = int(parts[1])
                except ValueError as exc:
                    raise ValueError(f'non-integer LGOROWLENGTH {parts[1]!r} in CGATS file') from exc
                if c_val not in (4, 6):
                    raise ValueError(f'unsupported CGATS LGOROWLENGTH {c_val}; expected 4 (portrait) or 6 (landscape)')
                cols = c_val
                rows = 24 // c_val
                continue
            if kw == 'NUMBER_OF_SETS':
                if len(parts) < 2:
                    raise ValueError('malformed NUMBER_OF_SETS in CGATS file')
                try:
                    n_sets = int(parts[1])
                except ValueError as exc:
                    raise ValueError(f'non-integer NUMBER_OF_SETS {parts[1]!r}') from exc
                if n_sets != 24:
                    raise ValueError(f'unsupported CGATS NUMBER_OF_SETS {n_sets}; expected 24')
                continue
            if kw == 'BEGIN_DATA_FORMAT':
                mode = 'fmt'
                continue
            if kw == 'END_DATA_FORMAT':
                mode = None
                continue
            if kw == 'BEGIN_DATA':
                mode = 'data'
                continue
            if kw == 'END_DATA':
                break
            if mode == 'fmt':
                fields.extend(parts)
            elif mode == 'data':
                data_rows.append(parts)
        upper = [f.upper() for f in fields]
        try:
            iL, iA, iB = upper.index('LAB_L'), upper.index('LAB_A'), upper.index('LAB_B')
        except ValueError as exc:
            raise ValueError('CGATS file must include LAB_L, LAB_A, LAB_B columns') from exc
        for cols_row in data_rows:
            if len(cols_row) <= max(iL, iA, iB):
                continue
            lab = (float(cols_row[iL]), float(cols_row[iA]), float(cols_row[iB]))
            if not all(math.isfinite(v) for v in lab):
                raise ValueError('non-finite Lab value in CGATS file')
            neutral = abs(lab[1]) <= 3.0 and abs(lab[2]) <= 3.5
            raw_entries.append((lab, neutral))
        canonical = _canonicalize_24_grid(raw_entries, rows, cols)
        fmt_tag = 'custom-cgats'

    lab_arr = np.array([e[0] for e in canonical], dtype=np.float64)
    digest = _lab_digest(lab_arr)
    # Use controlled public patch codes/labels from base card (never arbitrary strings from custom file)
    patches = [
        (base['patch_ids'][i], base['patch_names'][i], canonical[i][0], canonical[i][1])
        for i in range(24)
    ]
    return _build_card(
        base['id'],
        base['title'],
        f'{fmt_tag}:sha256:{digest}',
        patches,
        rows=6,
        cols=4,
        verified_reference=True,
    )


# ---------- Privacy guard & safe exclusive atomic file writers ----------

def inside(path: Path | str, folder: Path | str) -> bool:
    """True when path is folder or below it. Resolves symlinks and '..' safely."""
    p, f = Path(path).resolve(), Path(folder).resolve()
    rest: list[str] = []
    while not f.exists():
        rest.insert(0, f.name)
        f = f.parent
    for q in (p, *p.parents):
        if q.exists() and os.path.samefile(q, f):
            return list(p.relative_to(q).parts[:len(rest)]) == rest
    return False


def _guarded_repo_roots(repo_root: Path | None = None) -> list[Path]:
    """Return filesystem-resolved repository roots to guard (current checkout plus linked git worktree main root)."""
    base = (repo_root or REPO_ROOT).resolve()
    roots: list[Path] = [base]
    dot_git = base / '.git'
    if dot_git.is_file():
        try:
            text = dot_git.read_text(encoding='utf-8', errors='replace')
            for line in text.splitlines():
                if line.lower().startswith('gitdir:'):
                    gd = Path(line.split(':', 1)[1].strip())
                    if not gd.is_absolute():
                        gd = (base / gd).resolve()
                    else:
                        gd = gd.resolve()
                    cand: Path | None = None
                    commondir = gd / 'commondir'
                    if commondir.is_file():
                        rel = commondir.read_text(encoding='utf-8', errors='replace').strip()
                        c = (gd / rel).resolve()
                        if c.name == '.git' and c.parent.is_dir():
                            cand = c.parent.resolve()
                    elif gd.parent.name == 'worktrees' and gd.parent.parent.name == '.git':
                        cand = gd.parent.parent.parent.resolve()
                    if cand is not None and cand.exists():
                        if not any(r.exists() and os.path.samefile(r, cand) for r in roots):
                            roots.append(cand)
                    break
        except OSError:
            pass
    return roots


def _is_safe_data_dir(data_dir: Path, roots: list[Path]) -> bool:
    """True only when data_dir does not resolve into a tracked path of any guarded repository root."""
    if not data_dir.exists() and not data_dir.is_symlink():
        return True
    d_res = data_dir.resolve()
    for r in roots:
        if inside(d_res, r):
            real_data = r / 'data'
            if real_data.exists() and not real_data.is_symlink() and inside(d_res, real_data):
                continue
            return False
    return True


def assert_private_out_path(path: Path | str, label: str = '--out', *, repo_root: Path | None = None) -> None:
    """Refuse writing private stills/scans/comparisons inside any guarded checkout outside data/.

    Uses filesystem identity (os.path.samefile via inside()) for both the active checkout and
    a linked git worktree's main checkout, and verifies root/data is not itself a symlink into
    a tracked path so case aliases and symlinks cannot redirect private writes into tracked dirs.
    """
    p = Path(path)
    targets = [p]
    if p.is_symlink():
        targets.append(p.resolve())
    roots = _guarded_repo_roots(repo_root)
    for root in roots:
        data_dir = root / 'data'
        data_ok = _is_safe_data_dir(data_dir, roots)
        for cand in targets:
            if inside(cand, root) and not (data_ok and inside(cand, data_dir)):
                raise ValueError(f'{label} inside the repository must be under data/ (footage and stills are private)')


def _write_json_atomic(path: Path, obj: dict, *, require_private: bool = False, label: str = '--out') -> None:
    """Atomically write JSON using an exclusive unique temp file in the validated parent directory."""
    p = Path(path)
    if require_private:
        assert_private_out_path(p, label)
        assert_private_out_path(p.parent, label)
    p.parent.mkdir(parents=True, exist_ok=True)
    if require_private:
        assert_private_out_path(p.parent, label)
    fd, tmp_name = tempfile.mkstemp(dir=str(p.parent), prefix=f'.{p.name}.', suffix='.tmp')
    tmp_p = Path(tmp_name)
    try:
        if require_private:
            assert_private_out_path(tmp_p, label)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(json.dumps(obj, indent=2) + '\n')
        os.replace(tmp_p, p)
    except BaseException:
        try:
            tmp_p.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def write_json(path: Path, obj: dict) -> None:
    _write_json_atomic(path, obj, require_private=False)


def _save_image_atomic_private(im: Image.Image, dst: Path, *, label: str = '--out',
                               quality: int = 92, comment: bytes | None = None) -> None:
    """Save a private image atomically via an exclusive unique temp file in a validated directory."""
    p = Path(dst)
    assert_private_out_path(p, label)
    assert_private_out_path(p.parent, label)
    p.parent.mkdir(parents=True, exist_ok=True)
    assert_private_out_path(p.parent, label)
    fd, tmp_name = tempfile.mkstemp(dir=str(p.parent), prefix=f'.{p.stem}.', suffix=p.suffix or '.jpg')
    tmp_p = Path(tmp_name)
    try:
        os.close(fd)
        assert_private_out_path(tmp_p, label)
        if p.suffix.lower() in ('.jpg', '.jpeg'):
            kwargs = {'format': 'JPEG', 'quality': quality}
            if comment is not None:
                kwargs['comment'] = comment
            im.save(tmp_p, **kwargs)
        else:
            im.save(tmp_p)
        os.replace(tmp_p, p)
    except BaseException:
        try:
            tmp_p.unlink(missing_ok=True)
        except OSError:
            pass
        raise


# ---------- Camera & lighting helpers ----------

def resolve_camera_key(camera: str | None, clip_name: str | None = None, width: int | None = None) -> str:
    """Map camera flag / clip name / frame width to one of: garmin, piqo-fh, piqo-fl."""
    raw = (camera or '').strip().lower()
    if raw in ('garmin', 'piqo-fh', 'piqo-fl'):
        return raw
    if raw in ('piqo', 'piqo-side', 'piqo-forward', 'nextbase'):
        cname = (clip_name or '').upper()
        if '_FL' in cname or 'NEXTBASE-FL' in cname:
            return 'piqo-fl'
        if '_FH' in cname or 'NEXTBASE-FH' in cname:
            return 'piqo-fh'
        if width is not None and width > 0:
            return 'piqo-fl' if width <= 1280 else 'piqo-fh'
        return 'piqo-fh'
    raise ValueError(f'unknown camera: {camera!r}')


def solar_elevation_deg(when: dt.datetime, lat_deg: float = MABOU_LAT_DEG, lon_deg: float = MABOU_LON_DEG) -> float:
    """Approximate solar elevation angle in degrees (NOAA simplified formula, accurate to ~0.5 deg)."""
    if when.tzinfo is None:
        when = when.replace(tzinfo=HALIFAX)
    utc = when.astimezone(dt.timezone.utc)
    doy = utc.timetuple().tm_yday
    frac_hour = utc.hour + utc.minute / 60.0 + utc.second / 3600.0
    gamma = 2.0 * math.pi / 365.0 * (doy - 1 + (frac_hour - 12.0) / 24.0)
    eqtime = 229.18 * (
        0.000075
        + 0.001868 * math.cos(gamma)
        - 0.032077 * math.sin(gamma)
        - 0.014615 * math.cos(2 * gamma)
        - 0.040849 * math.sin(2 * gamma)
    )
    decl = (
        0.006918
        - 0.399912 * math.cos(gamma)
        + 0.070257 * math.sin(gamma)
        - 0.006758 * math.cos(2 * gamma)
        + 0.000907 * math.sin(2 * gamma)
        - 0.002697 * math.cos(3 * gamma)
        + 0.00148 * math.sin(3 * gamma)
    )
    tst = (frac_hour * 60.0 + eqtime + 4.0 * lon_deg) % 1440.0
    ha_rad = math.radians(tst / 4.0 - 180.0)
    lat_rad = math.radians(lat_deg)
    sin_alt = math.sin(lat_rad) * math.sin(decl) + math.cos(lat_rad) * math.cos(decl) * math.cos(ha_rad)
    return math.degrees(math.asin(max(-1.0, min(1.0, sin_alt))))


def parse_halifax_time(text: str | None) -> dt.datetime | None:
    if not text:
        return None
    s = str(text).strip()
    for fmt in ('%Y-%m-%d %H:%M:%S.%f', '%Y-%m-%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S.%f', '%Y-%m-%dT%H:%M:%S'):
        try:
            return dt.datetime.strptime(s, fmt).replace(tzinfo=HALIFAX)
        except ValueError:
            continue
    try:
        d = dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
        return d.astimezone(HALIFAX) if d.tzinfo else d.replace(tzinfo=HALIFAX)
    except ValueError:
        return None


def _is_low_solar(halifax: str | dt.datetime | None) -> bool:
    """True when halifax timestamp has solar elevation < 15 deg (eligible for 'low-sun' auto lighting)."""
    when = halifax if isinstance(halifax, dt.datetime) else parse_halifax_time(halifax)
    return bool(when is not None and solar_elevation_deg(when) < 15.0)


def classify_lighting(
    img_srgb: np.ndarray | None = None,
    halifax: str | dt.datetime | None = None,
    explicit: str | None = None,
    exclude_quad: np.ndarray | list | None = None,
) -> str:
    """Classify frame into 'low-sun', 'sun', or 'overcast'.

    Excludes the detected colour card region (exclude_quad) from scene luma statistics so a card's
    glossy black and white patches never bias contrast between scan time and still-apply time.
    Low solar elevation (< 15 deg) classifies as 'low-sun' when the scene shows directional contrast
    (or when no image is supplied), while flat low-contrast overcast scenes stay 'overcast'.
    """
    if explicit and explicit != 'auto':
        if explicit not in LIGHTING_GROUPS:
            raise ValueError(f'unknown lighting group: {explicit!r}')
        return explicit

    low_solar = _is_low_solar(halifax)

    if img_srgb is None:
        return 'low-sun' if low_solar else 'overcast'

    arr = np.asarray(img_srgb, dtype=np.float32)
    if arr.max() > 1.5:
        arr = arr / 255.0
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    h, w = luma.shape
    mask = np.ones((h, w), dtype=bool)
    if exclude_quad is not None:
        q = np.asarray(exclude_quad, dtype=np.float64).reshape(-1, 2)
        pad_x = max(2, int(round(0.02 * w)))
        pad_y = max(2, int(round(0.02 * h)))
        x0 = max(0, int(math.floor(float(np.min(q[:, 0])))) - pad_x)
        x1 = min(w, int(math.ceil(float(np.max(q[:, 0])))) + pad_x)
        y0 = max(0, int(math.floor(float(np.min(q[:, 1])))) - pad_y)
        y1 = min(h, int(math.ceil(float(np.max(q[:, 1])))) + pad_y)
        mask[y0:y1, x0:x1] = False

    scene_luma = luma[mask] if int(np.sum(mask)) >= max(64, int(0.05 * h * w)) else luma.reshape(-1)
    p10, p50, p95 = np.percentile(scene_luma, [10, 50, 95])
    hi_frac = float(np.mean(scene_luma > 0.88))
    contrast = float(p95 - p10)

    if low_solar:
        # Flat, diffuse low-contrast skies stay overcast even near dawn/dusk; directional sun -> low-sun.
        if contrast < 0.42 and hi_frac < 0.04:
            return 'overcast'
        return 'low-sun'
    if contrast >= 0.62 and (hi_frac >= 0.08 or (p95 - p50) >= 0.38):
        return 'sun'
    return 'overcast'


# ---------- Pure-numpy projective geometry & connected components for card detection ----------

def _order_quad_cw(pts: np.ndarray) -> np.ndarray:
    """Order 4 points clockwise starting from top-left."""
    p = np.asarray(pts, dtype=np.float64).reshape(4, 2)
    c = p.mean(axis=0)
    angles = np.arctan2(p[:, 1] - c[1], p[:, 0] - c[0])
    order = np.argsort(angles)
    p = p[order]
    start = int(np.argmin(p[:, 0] + p[:, 1]))
    p = np.roll(p, -start, axis=0)
    area2 = sum((p[(i + 1) % 4, 0] - p[i, 0]) * (p[(i + 1) % 4, 1] + p[i, 1]) for i in range(4))
    if area2 > 0:
        p = np.array([p[0], p[3], p[2], p[1]], dtype=np.float64)
    return p


def _convex_hull(points: np.ndarray) -> np.ndarray:
    """Andrew's monotone chain 2D convex hull on (N, 2) points."""
    pts = np.unique(np.asarray(points, dtype=np.float64).reshape(-1, 2), axis=0)
    if len(pts) <= 3:
        return pts
    pts = pts[np.lexsort((pts[:, 1], pts[:, 0]))]

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower: list[np.ndarray] = []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    upper: list[np.ndarray] = []
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return np.array(lower[:-1] + upper[:-1], dtype=np.float64)


def _hull_to_quad(hull: np.ndarray) -> np.ndarray | None:
    """Reduce a convex hull to 4 corners by iteratively dropping the smallest-area vertex."""
    pts = list(np.asarray(hull, dtype=np.float64))
    if len(pts) < 4:
        return None
    while len(pts) > 4:
        n = len(pts)
        best_i, best_a = 0, float('inf')
        for i in range(n):
            a, b, c = pts[(i - 1) % n], pts[i], pts[(i + 1) % n]
            tri = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
            if tri < best_a:
                best_a, best_i = tri, i
        pts.pop(best_i)
    return _order_quad_cw(np.array(pts, dtype=np.float64))


def _min_area_rect(hull: np.ndarray) -> np.ndarray | None:
    """Oriented minimum-area bounding rectangle of a 2D convex hull (reconstructs missing dark corners)."""
    pts = np.asarray(hull, dtype=np.float64)
    n = len(pts)
    if n < 3:
        return None
    best_area = float('inf')
    best_quad = None
    for i in range(n):
        e = pts[(i + 1) % n] - pts[i]
        length = float(np.hypot(e[0], e[1]))
        if length < 1e-6:
            continue
        ux, uy = e[0] / length, e[1] / length
        vx, vy = -uy, ux
        pu = pts[:, 0] * ux + pts[:, 1] * uy
        pv = pts[:, 0] * vx + pts[:, 1] * vy
        u0, u1 = float(pu.min()), float(pu.max())
        v0, v1 = float(pv.min()), float(pv.max())
        area = (u1 - u0) * (v1 - v0)
        if area < best_area:
            best_area = area
            corners = np.array([
                [u0 * ux + v0 * vx, u0 * uy + v0 * vy],
                [u1 * ux + v0 * vx, u1 * uy + v0 * vy],
                [u1 * ux + v1 * vx, u1 * uy + v1 * vy],
                [u0 * ux + v1 * vx, u0 * uy + v1 * vy],
            ], dtype=np.float64)
            best_quad = _order_quad_cw(corners)
    return best_quad


def _quad_area(q: np.ndarray) -> float:
    x, y = q[:, 0], q[:, 1]
    return 0.5 * float(abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))))


def compute_homography(src: np.ndarray, dst: np.ndarray) -> np.ndarray:
    """3x3 projective homography H mapping 4 src (x, y) points to 4 dst (x, y) points via DLT."""
    A = []
    for (x, y), (u, v) in zip(src, dst):
        A.append([-x, -y, -1.0, 0.0, 0.0, 0.0, u * x, u * y, u])
        A.append([0.0, 0.0, 0.0, -x, -y, -1.0, v * x, v * y, v])
    _, _, Vt = np.linalg.svd(np.asarray(A, dtype=np.float64))
    H = Vt[-1].reshape(3, 3)
    if abs(H[2, 2]) > 1e-12:
        H = H / H[2, 2]
    return H


def warp_quad(img: np.ndarray, quad_xy: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """Bilinearly warp quad_xy (TL, TR, BR, BL in pixel x,y) from img to (out_h, out_w, C)."""
    dst_corners = np.array([[0.0, 0.0], [out_w - 1.0, 0.0], [out_w - 1.0, out_h - 1.0], [0.0, out_h - 1.0]])
    H_inv = compute_homography(dst_corners, quad_xy)
    xs = np.arange(out_w, dtype=np.float64)
    ys = np.arange(out_h, dtype=np.float64)
    gx, gy = np.meshgrid(xs, ys)
    denom = H_inv[2, 0] * gx + H_inv[2, 1] * gy + H_inv[2, 2]
    denom = np.where(np.abs(denom) < 1e-12, 1e-12, denom)
    sx = (H_inv[0, 0] * gx + H_inv[0, 1] * gy + H_inv[0, 2]) / denom
    sy = (H_inv[1, 0] * gx + H_inv[1, 1] * gy + H_inv[1, 2]) / denom

    h, w = img.shape[:2]
    x0 = np.clip(np.floor(sx).astype(np.int32), 0, w - 1)
    y0 = np.clip(np.floor(sy).astype(np.int32), 0, h - 1)
    x1 = np.clip(x0 + 1, 0, w - 1)
    y1 = np.clip(y0 + 1, 0, h - 1)
    fx = np.clip(sx - x0, 0.0, 1.0)[..., None]
    fy = np.clip(sy - y0, 0.0, 1.0)[..., None]
    top = img[y0, x0] * (1.0 - fx) + img[y0, x1] * fx
    bot = img[y1, x0] * (1.0 - fx) + img[y1, x1] * fx
    return top * (1.0 - fy) + bot * fy


def _rle_components(mask: np.ndarray, min_area: int = 20) -> list[dict]:
    """Fast scanline run-length 4-connected components in pure numpy + Python."""
    h, w = mask.shape
    padded = np.zeros((h, w + 2), dtype=np.int8)
    padded[:, 1:-1] = mask.astype(np.int8)
    diff = np.diff(padded, axis=1)
    starts_r, starts_c = np.nonzero(diff == 1)
    ends_r, ends_c = np.nonzero(diff == -1)
    n_runs = len(starts_r)
    if n_runs == 0:
        return []

    parent = list(range(n_runs))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    row_ranges: list[tuple[int, int]] = [(0, 0)] * h
    idx = 0
    while idx < n_runs:
        r = int(starts_r[idx])
        j = idx + 1
        while j < n_runs and int(starts_r[j]) == r:
            j += 1
        row_ranges[r] = (idx, j)
        idx = j

    sc = starts_c.tolist()
    ec = ends_c.tolist()
    for r in range(1, h):
        p0, p1 = row_ranges[r - 1]
        c0, c1 = row_ranges[r]
        if p0 == p1 or c0 == c1:
            continue
        i, j = p0, c0
        while i < p1 and j < c1:
            if sc[i] < ec[j] and sc[j] < ec[i]:
                union(i, j)
            if ec[i] < ec[j]:
                i += 1
            else:
                j += 1

    comps: dict[int, dict] = {}
    sr = starts_r.tolist()
    for k in range(n_runs):
        root = find(k)
        r = sr[k]
        x0, x1 = sc[k], ec[k] - 1
        length = x1 - x0 + 1
        c = comps.get(root)
        if c is None:
            comps[root] = {
                'area': length,
                'xmin': x0, 'xmax': x1, 'ymin': r, 'ymax': r,
                'sum_x': 0.5 * (x0 + x1) * length,
                'sum_y': float(r) * length,
                'row_ext': {r: [x0, x1]},
            }
        else:
            c['area'] += length
            if x0 < c['xmin']:
                c['xmin'] = x0
            if x1 > c['xmax']:
                c['xmax'] = x1
            if r < c['ymin']:
                c['ymin'] = r
            if r > c['ymax']:
                c['ymax'] = r
            c['sum_x'] += 0.5 * (x0 + x1) * length
            c['sum_y'] += float(r) * length
            ext = c['row_ext'].get(r)
            if ext is None:
                c['row_ext'][r] = [x0, x1]
            else:
                if x0 < ext[0]:
                    ext[0] = x0
                if x1 > ext[1]:
                    ext[1] = x1

    out = []
    for c in comps.values():
        if c['area'] < min_area:
            continue
        c['cx'] = c['sum_x'] / c['area']
        c['cy'] = c['sum_y'] / c['area']
        pts = []
        for r, (x0, x1) in c['row_ext'].items():
            pts.append((float(x0), float(r)))
            if x1 != x0:
                pts.append((float(x1), float(r)))
        c['boundary'] = np.array(pts, dtype=np.float64)
        del c['row_ext']
        out.append(c)
    return out


def _box_mean(arr: np.ndarray, radius: int) -> np.ndarray:
    """Fast 2D separable box mean using cumulative sums (pure numpy)."""
    k = 2 * radius + 1
    pad = np.pad(arr, ((radius, radius), (radius, radius)), mode='edge')
    cs = np.cumsum(pad, axis=0)
    v = np.empty((arr.shape[0], pad.shape[1]), dtype=np.float64)
    v[0] = cs[k - 1]
    v[1:] = cs[k:] - cs[:-k]
    cs2 = np.cumsum(v, axis=1)
    out = np.empty_like(arr, dtype=np.float64)
    out[:, 0] = cs2[:, k - 1]
    out[:, 1:] = cs2[:, k:] - cs2[:, :-k]
    return out / (k * k)


def _cluster_blobs(blobs: list[dict], *, link_mult: float, size_ratio: float) -> list[list[dict]]:
    """Connected-component clustering of patch blobs via a scale-bucketed spatial grid."""
    n = len(blobs)
    if n == 0:
        return []
    scale_bins = [int(math.floor(math.log2(max(1.0, b['diag'])))) for b in blobs]
    diags = [b['diag'] for b in blobs]
    cxs = [b['cx'] for b in blobs]
    cys = [b['cy'] for b in blobs]
    cell_sizes: dict[int, float] = {}
    grids: dict[int, dict[tuple[int, int], list[int]]] = {}
    for idx in range(n):
        s = scale_bins[idx]
        cell = cell_sizes.get(s)
        if cell is None:
            cell = max(4.0, link_mult * float(2 ** (s + 1)))
            cell_sizes[s] = cell
            grids[s] = {}
        gx = int(cxs[idx] // cell)
        gy = int(cys[idx] // cell)
        grid_s = grids[s]
        key = (gx, gy)
        bucket = grid_s.get(key)
        if bucket is None:
            grid_s[key] = [idx]
        else:
            bucket.append(idx)

    s_span = int(math.ceil(math.log2(max(1.0001, size_ratio)))) + 1
    active_scales = sorted(grids.keys())
    scale_nbrs: dict[int, list[tuple[dict[tuple[int, int], list[int]], float, float, float, float]]] = {}
    for s in active_scales:
        nbrs = []
        for s2 in active_scales:
            if abs(s2 - s) <= s_span:
                cell = cell_sizes[s2]
                nbrs.append((grids[s2], cell, 1.0 / cell, float(2 ** s2) if s2 >= 0 else 0.0, float(2 ** (s2 + 1))))
        scale_nbrs[s] = nbrs

    inv_sr = 1.0 / size_ratio
    used = [False] * n
    clusters: list[list[dict]] = []
    for i in range(n):
        if used[i]:
            continue
        used[i] = True
        queue = [i]
        cluster = [blobs[i]]
        while queue:
            ci = queue.pop()
            cur_d = diags[ci]
            cur_x = cxs[ci]
            cur_y = cys[ci]
            min_d = cur_d * inv_sr
            max_d = cur_d * size_ratio
            for grid_s2, cell, inv_cell, bin_lo, bin_hi in scale_nbrs[scale_bins[ci]]:
                if not grid_s2 or bin_hi <= min_d or bin_lo > max_d:
                    continue
                hi_d = cur_d if cur_d >= bin_hi else bin_hi
                if hi_d > max_d:
                    hi_d = max_d
                max_reach = link_mult * hi_d
                gx0 = max(0, int((cur_x - max_reach) * inv_cell))
                gx1 = int((cur_x + max_reach) * inv_cell)
                gy0 = max(0, int((cur_y - max_reach) * inv_cell))
                gy1 = int((cur_y + max_reach) * inv_cell)
                for gx in range(gx0, gx1 + 1):
                    for gy in range(gy0, gy1 + 1):
                        key = (gx, gy)
                        bucket = grid_s2.get(key)
                        if bucket is None:
                            continue
                        rem: list[int] = []
                        for j in bucket:
                            if used[j]:
                                continue
                            cd = diags[j]
                            lo = cur_d if cur_d <= cd else cd
                            hi = cd if cur_d <= cd else cur_d
                            if hi > size_ratio * (lo if lo >= 1.0 else 1.0):
                                rem.append(j)
                                continue
                            lim = link_mult * hi
                            dx = cur_x - cxs[j]
                            dy = cur_y - cys[j]
                            if dx * dx + dy * dy <= lim * lim:
                                used[j] = True
                                queue.append(j)
                                cluster.append(blobs[j])
                            else:
                                rem.append(j)
                        if rem:
                            grid_s2[key] = rem
                        else:
                            del grid_s2[key]
        clusters.append(cluster)
    return clusters


def _propose_card_quads(img_rgb: np.ndarray, *, _allow_roi: bool = True) -> list[np.ndarray]:
    """Propose candidate 4-corner card quadrilaterals in pixel coordinates of img_rgb."""
    h, w = img_rgb.shape[:2]
    max_side = 360.0
    scale = min(1.0, max_side / max(h, w))
    sw, sh = max(32, int(round(w * scale))), max(32, int(round(h * scale)))
    pil_src = None
    if scale < 1.0:
        pil_src = Image.fromarray(np.clip(img_rgb * 255.0 + 0.5, 0, 255).astype(np.uint8))
        small = np.asarray(pil_src.resize((sw, sh), Image.Resampling.BILINEAR), dtype=np.float64) / 255.0
    else:
        small = img_rgb.astype(np.float64)

    luma = 0.2126 * small[..., 0] + 0.7152 * small[..., 1] + 0.0722 * small[..., 2]
    img_area = float(sw * sh)
    quads: list[np.ndarray] = []

    def add_quad(
        q_scaled: np.ndarray | None,
        *,
        q_scale: float = scale,
        q_img_area: float = img_area,
        min_area_frac: float = 0.012,
        min_edge: float = 18.0,
    ) -> None:
        if q_scaled is None:
            return
        area = _quad_area(q_scaled)
        if area < min_area_frac * q_img_area or area > 0.92 * q_img_area:
            return
        edges = [float(np.hypot(*(q_scaled[(i + 1) % 4] - q_scaled[i]))) for i in range(4)]
        if min(edges) < min_edge:
            return
        asp = max(edges) / max(min(edges), 1.0)
        if asp > 3.2:
            return
        q_full = q_scaled / q_scale
        dedup_tol = max(0.010 * max(w, h), 0.12 * min(edges) / q_scale)
        for prev in quads:
            if float(np.mean(np.hypot(*(q_full - prev).T))) < dedup_tol:
                return
        quads.append(q_full)

    # Path 1: Dark card frame connected components (works well on bright/cluttered scenes).
    for pct in (18.0, 28.0, 38.0):
        thr = min(0.36, max(0.08, float(np.percentile(luma, pct))))
        dark = luma <= thr
        for c in _rle_components(dark, min_area=max(60, int(0.005 * img_area))):
            bw = c['xmax'] - c['xmin'] + 1
            bh = c['ymax'] - c['ymin'] + 1
            box_area = float(bw * bh)
            if box_area < 0.015 * img_area or box_area > 0.92 * img_area:
                continue
            fill = c['area'] / box_area
            if not (0.12 <= fill <= 0.88):
                continue
            hull = _convex_hull(c['boundary'])
            add_quad(_hull_to_quad(hull))

    # Path 2: Interior uniform patch blobs clustered into a 4x6 grid (works on black dashboards,
    # hinged booklets, and pocket cards held outside the windshield; uses both convex-hull quad
    # and oriented min-area rect so dark corners like Passport Video's High-Gloss Black stay intact).
    p2_scale = min(1.0, 960.0 / max(h, w))
    p2_w, p2_h = max(32, int(round(w * p2_scale))), max(32, int(round(h * p2_scale)))
    if p2_scale == scale:
        p2_img = small
    elif p2_scale < 1.0:
        if pil_src is None:
            pil_src = Image.fromarray(np.clip(img_rgb * 255.0 + 0.5, 0, 255).astype(np.uint8))
        p2_img = np.asarray(pil_src.resize((p2_w, p2_h), Image.Resampling.BILINEAR), dtype=np.float64) / 255.0
    else:
        p2_img = img_rgb.astype(np.float64)

    p2_area = float(p2_w * p2_h)
    p2_luma = 0.2126 * p2_img[..., 0] + 0.7152 * p2_img[..., 1] + 0.0722 * p2_img[..., 2]
    gy = np.abs(np.diff(p2_luma, axis=0, prepend=p2_luma[:1, :]))
    gx = np.abs(np.diff(p2_luma, axis=1, prepend=p2_luma[:, :1]))
    grad = gx + gy
    local_mean = _box_mean(p2_luma, max(6, min(14, min(p2_w, p2_h) // 26)))
    chroma = np.max(p2_img, axis=-1) - np.min(p2_img, axis=-1)

    def _emit_cluster_quads(cluster_blobs: list[dict]) -> None:
        pts = np.vstack([b['boundary'] for b in cluster_blobs])
        hull = _convex_hull(pts)
        for q in (_hull_to_quad(hull), _min_area_rect(hull)):
            if q is not None:
                add_quad(q, q_scale=p2_scale, q_img_area=p2_area, min_area_frac=0.0007, min_edge=12.0)
                center = q.mean(axis=0)
                add_quad(
                    center + 1.12 * (q - center),
                    q_scale=p2_scale, q_img_area=p2_area, min_area_frac=0.0007, min_edge=12.0,
                )

    for delta, grad_max, link_mult, size_ratio in (
        (0.04, 0.10, 1.85, 1.55),
        (0.08, 0.15, 2.35, 1.80),
    ):
        patch_mask = (((p2_luma > local_mean + delta) | (chroma > 0.15)) & (grad < grad_max))
        blobs = []
        min_blob = max(4, int(0.000012 * p2_area))
        max_blob = int(0.045 * p2_area)
        for c in _rle_components(patch_mask, min_area=min_blob):
            if c['area'] > max_blob:
                continue
            bw = c['xmax'] - c['xmin'] + 1
            bh = c['ymax'] - c['ymin'] + 1
            if max(bw, bh) / max(1, min(bw, bh)) > 2.4:
                continue
            if c['area'] / float(bw * bh) < 0.42:
                continue
            c['diag'] = math.hypot(bw, bh)
            c['chr'] = float(chroma[min(p2_h - 1, int(c['cy'])), min(p2_w - 1, int(c['cx']))])
            blobs.append(c)
        if len(blobs) < 8:
            continue
        for cluster in _cluster_blobs(blobs, link_mult=link_mult, size_ratio=size_ratio):
            if len(cluster) >= 10:
                chrom_blobs = [b for b in cluster if b['chr'] > 0.10]
                if len(chrom_blobs) < 2:
                    continue
                if len(cluster) <= 250:
                    _emit_cluster_quads(cluster)
                # If a background object (fence gaps, twigs, hinge bars, textured walls) chained onto
                # the card, also propose the chromatic-seeded core around matching-size patch blobs.
                if len(cluster) > 16 and 4 <= len(chrom_blobs) <= 250:
                    cx0 = float(np.median([b['cx'] for b in chrom_blobs]))
                    cy0 = float(np.median([b['cy'] for b in chrom_blobs]))
                    med_d = float(np.median([b['diag'] for b in chrom_blobs]))
                    for rad_mult in (5.2, 4.2):
                        core = [
                            b for b in cluster
                            if math.hypot(b['cx'] - cx0, b['cy'] - cy0) <= rad_mult * med_d
                            and max(b['diag'], med_d) / max(1.0, min(b['diag'], med_d)) <= 1.65
                        ]
                        if 10 <= len(core) < len(cluster) and len(core) <= 250:
                            _emit_cluster_quads(core)

    # Path 2b: Small-card native-resolution refinement around compact clusters of >=4 saturated
    # uniform patches (catches pocket cards ~60-100 px wide whose 1-2 px gutters blur when downscaled).
    if _allow_roi and p2_scale < 0.99:
        c_mask = (chroma > 0.16) & (grad < 0.22)
        c_blobs = []
        min_cb = max(3, int(0.000008 * p2_area))
        max_cb = int(0.015 * p2_area)
        for c in _rle_components(c_mask, min_area=min_cb):
            if c['area'] > max_cb:
                continue
            bw = c['xmax'] - c['xmin'] + 1
            bh = c['ymax'] - c['ymin'] + 1
            if max(bw, bh) / max(1, min(bw, bh)) > 2.4 or c['area'] / float(bw * bh) < 0.40:
                continue
            c['diag'] = math.hypot(bw, bh)
            c_blobs.append(c)
        roi_cands: list[tuple[int, tuple[int, int, int, int]]] = []
        for cl in _cluster_blobs(c_blobs, link_mult=3.2, size_ratio=2.2):
            if 4 <= len(cl) <= 24:
                xs = [b['cx'] / p2_scale for b in cl]
                ys = [b['cy'] / p2_scale for b in cl]
                span = max(max(xs) - min(xs), max(ys) - min(ys), float(np.median([b['diag'] for b in cl])) / p2_scale * 4.0)
                pad_px = int(round(max(90.0, span * 1.5)))
                rx0 = max(0, int(round(min(xs))) - pad_px)
                ry0 = max(0, int(round(min(ys))) - pad_px)
                rx1 = min(w, int(round(max(xs))) + pad_px)
                ry1 = min(h, int(round(max(ys))) + pad_px)
                if 60 <= (rx1 - rx0) <= 680 and 60 <= (ry1 - ry0) <= 680:
                    roi_cands.append((len(cl), (rx0, ry0, rx1, ry1)))
        roi_cands.sort(key=lambda t: t[0], reverse=True)
        for _, (rx0, ry0, rx1, ry1) in roi_cands[:4]:
            sub_quads = _propose_card_quads(img_rgb[ry0:ry1, rx0:rx1], _allow_roi=False)
            offset = np.array([float(rx0), float(ry0)], dtype=np.float64)
            for sq in sub_quads:
                add_quad(sq + offset, q_scale=1.0, q_img_area=float(h * w), min_area_frac=0.0007, min_edge=22.0)

    return quads


def _align_1d_grid(profile: np.ndarray, n_cells: int) -> tuple[float, float, float]:
    """Find [lo, hi] fraction inside a 1D luminance/patch profile that best matches n_cells patches + dark gutters."""
    n = len(profile)
    best_score = -1e9
    best_lo, best_hi = 0.0, 1.0
    xs = np.linspace(0.0, 1.0, n, endpoint=False) + 0.5 / n
    p = profile - float(np.median(profile))
    p_std = float(np.std(p)) + 1e-6
    pn = p / p_std
    for lo in np.linspace(0.0, 0.22, 23):
        for hi in np.linspace(0.78, 1.0, 23):
            span = hi - lo
            if span < 0.58:
                continue
            pos = (xs - lo) / span * n_cells
            inside_mask = (pos >= 0.0) & (pos < n_cells)
            frac = pos - np.floor(pos)
            tmpl = np.where(~inside_mask, -0.35, np.where((frac >= 0.16) & (frac <= 0.84), 1.0, -1.6))
            score = float(np.dot(pn, tmpl)) / max(1.0, float(np.sum(inside_mask)))
            if score > best_score:
                best_score = score
                best_lo, best_hi = float(lo), float(hi)
    return best_lo, best_hi, best_score


def _score_passport_border_marks(warped: np.ndarray, bounds: tuple[float, float, float, float]) -> float:
    """Measure presence of Passport Video white corner crop marks and border label on the dark frame.

    Returns a score in [0, 1] combining bright white pixels in the 4 outer corners and high-contrast
    border label markings outside the 4x6 patch grid.
    """
    h, w = warped.shape[:2]
    luma = 0.2126 * warped[..., 0] + 0.7152 * warped[..., 1] + 0.0722 * warped[..., 2]
    x0, x1, y0, y1 = bounds
    # Check 4 outer corner squares (top/bottom/left/right 7% of warped card)
    cw, ch = max(4, int(round(0.08 * w))), max(4, int(round(0.08 * h)))
    corners = [
        luma[:ch, :cw],
        luma[:ch, w - cw:],
        luma[h - ch:, :cw],
        luma[h - ch:, w - cw:],
    ]
    corner_hits = 0
    for c_roi in corners:
        # Corner mark has both dark frame background (p25 low) and bright white L-mark pixels (p98 high)
        if float(np.percentile(c_roi, 98)) - float(np.percentile(c_roi, 25)) >= 0.22:
            corner_hits += 1
    corner_score = corner_hits / 4.0

    # Check border margin strips outside [x0..x1, y0..y1] for printed label strokes ('colorchecker VIDEO')
    strips = []
    if y0 >= 0.06:
        strips.append(luma[:max(2, int(y0 * h)), :])
    if y1 <= 0.94:
        strips.append(luma[min(h - 2, int(y1 * h)):, :])
    if x0 >= 0.06:
        strips.append(luma[:, :max(2, int(x0 * w))])
    if x1 <= 0.94:
        strips.append(luma[:, min(w - 2, int(x1 * w)):])
    label_score = 0.0
    for st in strips:
        if st.size < 16:
            continue
        # Printed text on black border creates high-frequency horizontal/vertical transitions and bright flecks
        bright_frac = float(np.mean(st > (float(np.median(st)) + 0.20)))
        if 0.01 <= bright_frac <= 0.45:
            label_score = max(label_score, min(1.0, bright_frac / 0.06))
    return round(0.65 * corner_score + 0.35 * label_score, 4)


def _extract_grid_patches(warped: np.ndarray, rows: int, cols: int) -> tuple[np.ndarray, float, float, tuple]:
    """Align a (rows x cols) patch grid inside warped sRGB card image and sample inner patch medians."""
    h, w = warped.shape[:2]
    luma = 0.2126 * warped[..., 0] + 0.7152 * warped[..., 1] + 0.0722 * warped[..., 2]
    chroma = np.max(warped, axis=-1) - np.min(warped, axis=-1)
    sig = np.maximum(luma, chroma * 0.85)
    prof_x = np.percentile(sig, 80, axis=0)
    prof_y = np.percentile(sig, 80, axis=1)
    x0, x1, _ = _align_1d_grid(prof_x, cols)
    y0, y1, _ = _align_1d_grid(prof_y, rows)

    cell_w = (x1 - x0) * w / cols
    cell_h = (y1 - y0) * h / rows
    patches = np.zeros((rows * cols, 3), dtype=np.float64)
    stds = []
    gutter_vals = []
    patch_lumas = []
    for r in range(rows):
        cy0 = y0 * h + r * cell_h
        for c in range(cols):
            cx0 = x0 * w + c * cell_w
            ix0 = max(0, int(round(cx0 + 0.27 * cell_w)))
            ix1 = min(w, int(round(cx0 + 0.73 * cell_w)))
            iy0 = max(0, int(round(cy0 + 0.27 * cell_h)))
            iy1 = min(h, int(round(cy0 + 0.73 * cell_h)))
            if ix1 <= ix0 or iy1 <= iy0:
                return patches, 1.0, 0.0, (x0, x1, y0, y1)
            roi = warped[iy0:iy1, ix0:ix1]
            med = np.median(roi.reshape(-1, 3), axis=0)
            patches[r * cols + c] = med
            stds.append(float(np.mean(np.std(roi.reshape(-1, 3), axis=0))))
            patch_lumas.append(float(0.2126 * med[0] + 0.7152 * med[1] + 0.0722 * med[2]))
            if c < cols - 1:
                gx = min(w - 1, max(0, int(round(cx0 + cell_w))))
                gutter_vals.append(float(np.median(luma[iy0:iy1, max(0, gx - 1):min(w, gx + 2)])))
            if r < rows - 1:
                gy = min(h - 1, max(0, int(round(cy0 + cell_h))))
                gutter_vals.append(float(np.median(luma[max(0, gy - 1):min(h, gy + 2), ix0:ix1])))

    median_std = float(np.median(stds))
    gutter_med = float(np.median(gutter_vals)) if gutter_vals else 1.0
    bright_med = float(np.percentile(patch_lumas, 75))
    gutter_contrast = bright_med - gutter_med
    return patches, median_std, gutter_contrast, (x0, x1, y0, y1)


def _rotate_grid_indices(rows: int, cols: int, rot_idx: int) -> np.ndarray:
    grid = np.arange(rows * cols).reshape(rows, cols)
    if rot_idx == 1:
        grid = grid[::-1, ::-1]
    return grid.reshape(-1)


def _score_card_match(measured_srgb: np.ndarray, card: dict) -> tuple[float, float, float]:
    """Score how well 24 sampled sRGB patches match a reference card in canonical orientation."""
    lin_m = srgb_to_linear(measured_srgb)
    ref_lin = card['linear_srgb']
    ref_lab = card['lab_in_gamut']
    neutrals = card['neutral_indices']
    non_neutrals = [i for i in range(len(ref_lin)) if i not in neutrals]

    m_y = 0.2126 * lin_m[neutrals, 0] + 0.7152 * lin_m[neutrals, 1] + 0.0722 * lin_m[neutrals, 2]
    r_y = 0.2126 * ref_lin[neutrals, 0] + 0.7152 * ref_lin[neutrals, 1] + 0.0722 * ref_lin[neutrals, 2]
    if float(np.std(m_y)) < 1e-4 or float(np.std(r_y)) < 1e-4:
        return 99.0, 0.0, -1e6
    neutral_corr = float(np.corrcoef(m_y, r_y)[0, 1])
    if neutral_corr < 0.78:
        return 99.0, neutral_corr, -1e6

    m_norm = np.clip(m_y / max(float(np.max(m_y)), 1e-4), 1e-3, 1.0)
    r_norm = np.clip(r_y / max(float(np.max(r_y)), 1e-4), 1e-3, 1.0)
    valid = (m_norm > 0.03) & (r_norm > 0.03) & (m_norm < 0.96)
    gamma = 1.0
    if int(np.sum(valid)) >= 3:
        lm = np.log(m_norm[valid])
        lr = np.log(r_norm[valid])
        denom = float(np.dot(lm, lm))
        if denom > 1e-6:
            gamma = float(np.clip(np.dot(lm, lr) / denom, 0.45, 2.4))

    lin_g = np.power(np.clip(lin_m, 1e-6, 1.0), gamma)
    wb = np.mean(ref_lin[neutrals], axis=0) / np.maximum(np.mean(lin_g[neutrals], axis=0), 1e-4)
    wb_lin = np.clip(lin_g * wb[None, :], 0.0, 1.0)
    wb_lab = linear_srgb_to_lab(wb_lin)
    neutral_chroma = float(np.median(np.hypot(wb_lab[neutrals, 1], wb_lab[neutrals, 2])))
    colour_chroma = float(np.median(np.hypot(wb_lab[non_neutrals, 1], wb_lab[non_neutrals, 2])))
    if colour_chroma < 10.0 or neutral_chroma > colour_chroma * 0.72:
        return 99.0, neutral_corr, -1e6

    X = np.hstack([lin_g, np.ones((len(lin_g), 1), dtype=np.float64)])
    reg = np.diag([1e-3, 1e-3, 1e-3, 1e-2])
    W = np.linalg.solve(X.T @ X + reg, X.T @ ref_lin)
    pred_lin = np.clip(X @ W, 0.0, 1.0)
    M3 = W[:3, :].T
    if float(np.linalg.det(M3)) <= 0.02 or float(np.max(np.abs(M3))) > 6.5:
        return 99.0, neutral_corr, -1e6

    de = ciede2000(linear_srgb_to_lab(pred_lin), ref_lab)
    mean_de = float(np.mean(de))
    p90_de = float(np.percentile(de, 90))
    sep = max(0.0, colour_chroma - neutral_chroma)
    score = 100.0 - mean_de * 2.4 - p90_de * 0.6 + neutral_corr * 15.0 + min(sep, 25.0) * 0.35
    return mean_de, neutral_corr, score


def detect_card(
    img_rgb: np.ndarray,
    cards: dict[str, dict] | None = None,
    min_confidence: float = 0.55,
    expected_card: str | None = None,
) -> dict | None:
    """Detect a 4x6 colour card in an RGB image (uint8 [0..255] or float [0..1]).

    Returns a dict with card_id, rotation_deg, quad_xy, patches_srgb (24x3), patches_linear (24x3),
    quick_de2000, neutral_corr, uniformity_std, gutter_contrast, passport_marks_score, confidence;
    or None if no card is found.
    """
    if not (0.0 < min_confidence <= 1.0):
        raise ValueError('min_confidence must be in (0, 1]')
    arr = np.asarray(img_rgb, dtype=np.float64)
    if arr.ndim != 3 or arr.shape[2] < 3:
        raise ValueError('img_rgb must have shape (H, W, 3)')
    arr = arr[..., :3]
    if arr.max() > 1.5:
        arr = arr / 255.0
    arr = np.clip(arr, 0.0, 1.0)

    catalogue = cards or CARDS
    if expected_card is not None:
        if expected_card not in catalogue:
            raise ValueError(f'unknown card: {expected_card!r}')
        card_items = [(expected_card, catalogue[expected_card])]
    else:
        card_items = list(catalogue.items())

    quads = _propose_card_quads(arr)
    h, w = arr.shape[:2]
    quads.append(np.array([[0.0, 0.0], [w - 1.0, 0.0], [w - 1.0, h - 1.0], [0.0, h - 1.0]], dtype=np.float64))

    best = None
    for q in quads:
        top_len = float(np.hypot(*(q[1] - q[0])))
        left_len = float(np.hypot(*(q[3] - q[0])))
        orientations = []
        if top_len <= left_len * 1.15:
            orientations.append(('portrait', 240, 360, 6, 4))
        if top_len >= left_len * 0.85:
            orientations.append(('landscape', 360, 240, 4, 6))

        for kind, ow, oh, rows, cols in orientations:
            warped = warp_quad(arr, q, ow, oh)
            raw_patches, med_std, gutter_contrast, bounds = _extract_grid_patches(warped, rows, cols)
            if med_std > 0.095 or gutter_contrast < 0.04:
                continue
            marks_score = _score_passport_border_marks(warped, bounds)
            if kind == 'portrait':
                cand_rotations = [
                    (0, raw_patches),
                    (180, raw_patches[_rotate_grid_indices(6, 4, 1)]),
                ]
            else:
                g46 = raw_patches.reshape(4, 6, 3)
                rot90 = np.rot90(g46, k=1).reshape(24, 3)
                rot270 = np.rot90(g46, k=-1).reshape(24, 3)
                cand_rotations = [(90, rot90), (270, rot270)]

            for rot_deg, p24 in cand_rotations:
                for cid, card in card_items:
                    quick_de, n_corr, score = _score_card_match(p24, card)
                    if quick_de > 18.0:
                        continue
                    # Mild bonus when Passport Video corner crop marks + label border are visible
                    if cid == 'passport-video-2019':
                        score += marks_score * 4.0
                    c_de = max(0.0, min(1.0, (16.0 - quick_de) / 13.0))
                    c_flat = max(0.0, min(1.0, (0.09 - med_std) / 0.07))
                    c_gut = max(0.0, min(1.0, (gutter_contrast - 0.04) / 0.18))
                    c_neu = max(0.0, min(1.0, (n_corr - 0.78) / 0.20))
                    conf = 0.50 * c_de + 0.20 * c_neu + 0.15 * c_flat + 0.15 * c_gut
                    if best is None or (conf, score) > (best['confidence'], best['_score']):
                        best = {
                            'card_id': cid,
                            'rotation_deg': rot_deg,
                            'quad_xy': [[round(float(x), 2), round(float(y), 2)] for x, y in q],
                            'grid_bounds': [round(float(v), 4) for v in bounds],
                            'patches_srgb': p24,
                            'patches_linear': srgb_to_linear(p24),
                            'quick_de2000': round(quick_de, 3),
                            'neutral_corr': round(n_corr, 4),
                            'uniformity_std': round(med_std, 4),
                            'gutter_contrast': round(gutter_contrast, 4),
                            'passport_marks_score': marks_score,
                            'confidence': round(conf, 4),
                            '_score': score,
                        }

    if best is None or best['confidence'] < min_confidence:
        return None
    best.pop('_score', None)
    return best


# ---------- Passport Video auxiliary targets (pages 2, 3, and 4) ----------

def estimate_wb_from_panel(img_rgb: np.ndarray, roi_frac: tuple[float, float, float, float] = (0.3, 0.3, 0.7, 0.7)) -> dict:
    """Estimate white-balance gains from Passport Video Page 3 (plain light-grey white balance card)."""
    arr = np.asarray(img_rgb, dtype=np.float64)[..., :3]
    if arr.max() > 1.5:
        arr = arr / 255.0
    h, w = arr.shape[:2]
    x0, y0, x1, y1 = int(w * roi_frac[0]), int(h * roi_frac[1]), int(w * roi_frac[2]), int(h * roi_frac[3])
    roi = arr[y0:y1, x0:x1]
    med_srgb = np.median(roi.reshape(-1, 3), axis=0)
    lin = np.maximum(srgb_to_linear(med_srgb), 1e-5)
    g = float(lin[1])
    wb = g / lin
    return {
        'median_srgb': [round(float(v), 5) for v in med_srgb],
        'wb_gains': [round(float(v), 5) for v in wb],
        'uniformity_std': round(float(np.mean(np.std(roi.reshape(-1, 3), axis=0))), 5),
    }


def detect_grey_balance_bars(img_rgb: np.ndarray) -> dict:
    """Measure white / mid-grey / black bars on Passport Video Page 2 (auto-selects vertical or horizontal bars)."""
    arr = np.asarray(img_rgb, dtype=np.float64)[..., :3]
    if arr.max() > 1.5:
        arr = arr / 255.0
    h, w = arr.shape[:2]

    def sample_axis(vertical: bool) -> tuple[float, list]:
        bars = []
        for i in range(3):
            if vertical:
                y0, y1 = int(h * 0.25), int(h * 0.75)
                x0, x1 = int(w * (0.10 + i * 0.30)), int(w * (0.30 + i * 0.30))
            else:
                x0, x1 = int(w * 0.25), int(w * 0.75)
                y0, y1 = int(h * (0.10 + i * 0.30)), int(h * (0.30 + i * 0.30))
            roi = arr[y0:y1, x0:x1]
            med = np.median(roi.reshape(-1, 3), axis=0)
            lin = srgb_to_linear(med)
            luma = float(0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2])
            bars.append((luma, med, lin))
        bars.sort(key=lambda t: t[0], reverse=True)
        return bars[0][0] - bars[2][0], bars

    span_v, bars_v = sample_axis(True)
    span_h, bars_h = sample_axis(False)
    bars = bars_v if span_v >= span_h else bars_h
    names = ('white', 'mid_grey', 'black')
    mid_lin = np.maximum(bars[1][2], 1e-5)
    wb = float(mid_lin[1]) / mid_lin
    return {
        'bars': {n: {'luma_linear': round(b[0], 5), 'srgb': [round(float(v), 5) for v in b[1]]}
                 for n, b in zip(names, bars)},
        'wb_gains_from_mid_grey': [round(float(v), 5) for v in wb],
        'contrast_ratio': round(bars[0][0] / max(bars[2][0], 1e-4), 2),
    }


def measure_focus_target_sharpness(img_rgb: np.ndarray) -> dict:
    """Measure sharpness/blur on Passport Video Page 4 (black-and-white sunburst focus target)."""
    arr = np.asarray(img_rgb, dtype=np.float64)[..., :3]
    if arr.max() > 1.5:
        arr = arr / 255.0
    luma = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]
    h, w = luma.shape
    roi = luma[int(h * 0.15):int(h * 0.85), int(w * 0.15):int(w * 0.85)]
    p5, p95 = np.percentile(roi, [5, 95])
    contrast = max(float(p95 - p5), 1e-4)
    norm = (roi - p5) / contrast
    lap = (
        -4.0 * norm[1:-1, 1:-1]
        + norm[:-2, 1:-1] + norm[2:, 1:-1]
        + norm[1:-1, :-2] + norm[1:-1, 2:]
    )
    gx = norm[1:-1, 2:] - norm[1:-1, :-2]
    gy = norm[2:, 1:-1] - norm[:-2, 1:-1]
    lap_var = float(np.var(lap))
    tenengrad = float(np.mean(gx * gx + gy * gy))
    f = np.abs(np.fft.fftshift(np.fft.fft2(norm - np.mean(norm)))) ** 2
    cy, cx = f.shape[0] // 2, f.shape[1] // 2
    yy, xx = np.ogrid[:f.shape[0], :f.shape[1]]
    rr = np.hypot((yy - cy) / max(cy, 1), (xx - cx) / max(cx, 1))
    hf_ratio = float(np.sum(f[(rr >= 0.18) & (rr <= 0.65)]) / max(float(np.sum(f[rr >= 0.02])), 1e-12))
    return {
        'laplacian_var': round(lap_var, 6),
        'tenengrad': round(tenengrad, 6),
        'high_freq_ratio': round(hf_ratio, 6),
        'contrast': round(contrast, 4),
    }


# ---------- Linear-light tone curve + WB + 3x3 matrix + optional 3D LUT fitter ----------

def _eval_tone_curve(lin_x: np.ndarray, knots_y: np.ndarray) -> np.ndarray:
    """Evaluate monotone 1D inverse tone curve (parameterized on uniform sRGB knots) returning linear light."""
    ky = np.asarray(knots_y, dtype=np.float64)
    kx = np.linspace(0.0, 1.0, len(ky), dtype=np.float64)
    s_in = linear_to_srgb(np.clip(np.asarray(lin_x, dtype=np.float64), 0.0, 1.0))
    s_out = np.clip(np.interp(s_in, kx, ky), 0.0, 1.0)
    return srgb_to_linear(s_out)


def _solve_monotone_tone_curve(
    xs_srgb: np.ndarray,
    ys_srgb: np.ndarray,
    n_knots: int = TONE_KNOTS,
    smooth_lambda: float = 0.012,
    min_slope: float = 0.05,
) -> np.ndarray:
    """Fit a smooth, strictly monotone 1D inverse tone curve T_srgb(s_in) ~= s_out on uniform [0, 1] knots."""
    xs = np.clip(np.asarray(xs_srgb, dtype=np.float64).reshape(-1), 0.0, 1.0)
    ys = np.clip(np.asarray(ys_srgb, dtype=np.float64).reshape(-1), 0.0, 1.2)
    m = n_knots - 1
    h = 1.0 / m
    min_d = min_slope * h

    A = np.zeros((len(xs), n_knots), dtype=np.float64)
    A[:, 0] = 1.0
    pos = xs * m
    idx = np.minimum(np.floor(pos).astype(np.int32), m - 1)
    frac = pos - idx
    for i in range(len(xs)):
        k = int(idx[i])
        if k > 0:
            A[i, 1:k + 1] = 1.0
        A[i, k + 1] = frac[i]

    reg_rows = []
    reg_rhs = []
    s_w = math.sqrt(smooth_lambda * max(len(xs), 1))
    for k in range(m - 1):
        row = np.zeros(n_knots, dtype=np.float64)
        row[1 + k] = -s_w
        row[2 + k] = s_w
        reg_rows.append(row)
        reg_rhs.append(0.0)
    p_w = math.sqrt(0.0015 * max(len(xs), 1))
    for k in range(m):
        row = np.zeros(n_knots, dtype=np.float64)
        row[1 + k] = p_w
        reg_rows.append(row)
        reg_rhs.append(p_w * h)

    M = np.vstack([A, np.array(reg_rows, dtype=np.float64)])
    rhs = np.concatenate([ys, np.array(reg_rhs, dtype=np.float64)])
    H = M.T @ M
    g = M.T @ rhs

    try:
        theta = np.linalg.solve(H + 1e-8 * np.eye(n_knots), g)
    except np.linalg.LinAlgError:
        theta = np.concatenate([[0.0], np.full(m, h)])
    lo = np.concatenate([[-0.35], np.full(m, min_d)])
    hi = np.concatenate([[0.20], np.full(m, 4.0 * h)])
    theta = np.clip(theta, lo, hi)

    diag = np.maximum(np.diag(H), 1e-12)
    for _ in range(120):
        prev = theta.copy()
        for j in range(n_knots):
            r_j = g[j] - float(np.dot(H[j], theta)) + H[j, j] * theta[j]
            theta[j] = float(np.clip(r_j / diag[j], lo[j], hi[j]))
        if float(np.max(np.abs(theta - prev))) < 1e-9:
            break

    knots_y = np.empty(n_knots, dtype=np.float64)
    knots_y[0] = theta[0]
    knots_y[1:] = theta[0] + np.cumsum(theta[1:])
    return knots_y


def _fit_tone_and_wb(
    meas_lin: np.ndarray,
    ref_lin: np.ndarray,
    neutral_indices: list[int],
    fit_tone: bool = True,
) -> tuple[np.ndarray, np.ndarray]:
    """Jointly fit a shared monotone 1D inverse tone curve + per-channel WB gains from neutral patches."""
    m_neu = meas_lin[:, neutral_indices, :]
    r_neu = ref_lin[:, neutral_indices, :]
    r_y = np.mean(r_neu, axis=-1)

    if not fit_tone:
        knots = np.linspace(0.0, 1.0, TONE_KNOTS, dtype=np.float64)
        wb = np.ones(3, dtype=np.float64)
        for c in range(3):
            u = m_neu[..., c].reshape(-1)
            y = r_y.reshape(-1)
            wb[c] = float(np.dot(u, y) / max(float(np.dot(u, u)), 1e-8))
        return knots, np.clip(wb, 0.2, 5.0)

    wb = np.ones(3, dtype=np.float64)
    mid_mask = (r_y >= 0.08) & (r_y <= 0.85)
    if not np.any(mid_mask):
        mid_mask = np.ones_like(r_y, dtype=bool)
    for c in range(3):
        ratios = r_y[mid_mask] / np.maximum(m_neu[..., c][mid_mask], 1e-4)
        wb[c] = float(np.median(ratios))
    wb = wb / max(float(np.min(wb)), 1e-6)
    wb = np.clip(wb, 1.0, 4.0)

    m_neu_srgb = linear_to_srgb(np.clip(m_neu, 0.0, 1.0))
    knots = np.linspace(0.0, 1.0, TONE_KNOTS, dtype=np.float64)
    for _ in range(12):
        xs_list, ys_list = [], []
        for c in range(3):
            target_lin = r_y / wb[c]
            ok = (target_lin <= 1.0) & (m_neu[..., c] < 0.985)
            if not np.any(ok):
                ok = np.ones_like(target_lin, dtype=bool)
            xs_list.append(m_neu_srgb[..., c][ok].reshape(-1))
            ys_list.append(linear_to_srgb(np.clip(target_lin[ok], 0.0, 1.0)).reshape(-1))
        knots = _solve_monotone_tone_curve(np.concatenate(xs_list), np.concatenate(ys_list))
        new_wb = np.ones(3, dtype=np.float64)
        for c in range(3):
            tu = _eval_tone_curve(m_neu[..., c].reshape(-1), knots)
            y = r_y.reshape(-1)
            w = 1.0 / np.maximum(np.sqrt(y + 0.04), 0.22)
            new_wb[c] = float(np.dot(tu * w, y * w) / max(float(np.dot(tu * w, tu * w)), 1e-8))
        wb = np.clip(new_wb / max(float(np.min(new_wb)), 1e-6), 1.0, 4.0)

    final_wb = np.ones(3, dtype=np.float64)
    for c in range(3):
        tu = _eval_tone_curve(m_neu[..., c].reshape(-1), knots)
        y = r_y.reshape(-1)
        w = 1.0 / np.maximum(np.sqrt(y + 0.04), 0.22)
        final_wb[c] = float(np.dot(tu * w, y * w) / max(float(np.dot(tu * w, tu * w)), 1e-8))
    return knots, np.clip(final_wb, 0.2, 5.0)


def _fit_matrix_3x3(
    wb_lin: np.ndarray,
    ref_lin: np.ndarray,
    ref_lab_in_gamut: np.ndarray,
    ridge: float = 2e-4,
    refine_de2000: bool = True,
) -> np.ndarray:
    """Fit 3x3 colour correction matrix M in linear light, refined for CIEDE2000 through exact [0, 1] clip."""
    X = wb_lin.reshape(-1, 3)
    Y = ref_lin.reshape(-1, 3)
    Lab_target = ref_lab_in_gamut.reshape(-1, 3)

    w = 1.0 / np.maximum(np.sqrt(np.mean(Y, axis=1) + 0.08), 0.28)
    Xw = X * w[:, None]
    Yw = Y * w[:, None]
    reg = ridge * len(X)
    M_T = np.linalg.solve(Xw.T @ Xw + reg * np.eye(3), Xw.T @ Yw + reg * np.eye(3))
    M = M_T.T

    if not refine_de2000:
        return M

    reg_w = math.sqrt(1e-3 * len(X))
    eye9 = np.eye(3).reshape(9)

    def residuals(p9: np.ndarray) -> np.ndarray:
        Mp = p9.reshape(3, 3)
        # Match exact still-writer output clip [0.0, 1.0] so refinement only accepts real improvements.
        pred_lin = np.clip(X @ Mp.T, 0.0, 1.0)
        de = ciede2000(linear_srgb_to_lab(pred_lin), Lab_target)
        return np.concatenate([de, reg_w * (p9 - eye9)])

    p = M.reshape(9).copy()
    r = residuals(p)
    cost = 0.5 * float(np.dot(r, r))
    lam = 1e-2
    eps = 1e-4

    for _ in range(18):
        J = np.empty((len(r), 9), dtype=np.float64)
        for j in range(9):
            dp = np.zeros(9, dtype=np.float64)
            dp[j] = eps
            J[:, j] = (residuals(p + dp) - r) / eps
        H = J.T @ J
        g = J.T @ r
        try:
            step = -np.linalg.solve(H + lam * (np.diag(np.diag(H)) + 1e-6 * np.eye(9)), g)
        except np.linalg.LinAlgError:
            break
        if float(np.linalg.norm(step)) < 1e-5:
            break
        p_new = p + step
        if float(np.linalg.det(p_new.reshape(3, 3))) <= 0.05:
            lam *= 5.0
            continue
        r_new = residuals(p_new)
        cost_new = 0.5 * float(np.dot(r_new, r_new))
        if cost_new < cost:
            p, r, cost = p_new, r_new, cost_new
            lam = max(lam * 0.4, 1e-5)
        else:
            lam = min(lam * 4.0, 1e4)

    return p.reshape(3, 3)


def _validate_lut_size(size: int) -> int:
    if not isinstance(size, int) or isinstance(size, bool) or not (5 <= size <= 33):
        raise ValueError(f'lut_size must be an integer between 5 and 33, got {size!r}')
    return size


def build_lut3d(
    tone_knots: np.ndarray,
    wb: np.ndarray,
    matrix: np.ndarray,
    train_meas_lin: np.ndarray | None = None,
    train_ref_lin: np.ndarray | None = None,
    size: int = 17,
    rbf_sigma: float = 0.25,
    rbf_reg: float = 0.12,
) -> np.ndarray:
    """Build a compact (size, size, size, 3) 3D LUT indexed on a perceptual sRGB shaper grid."""
    _validate_lut_size(size)
    grid_1d = np.linspace(0.0, 1.0, size, dtype=np.float64)
    rr, gg, bb = np.meshgrid(grid_1d, grid_1d, grid_1d, indexing='ij')
    pts_srgb = np.stack([rr, gg, bb], axis=-1).reshape(-1, 3)
    pts_lin = srgb_to_linear(pts_srgb)

    base = apply_matrix_linear(pts_lin, tone_knots, wb, matrix)
    if train_meas_lin is not None and train_ref_lin is not None:
        m_arr = np.asarray(train_meas_lin, dtype=np.float64)
        r_arr = np.asarray(train_ref_lin, dtype=np.float64)
        X_lin = np.mean(m_arr, axis=0) if m_arr.ndim == 3 else m_arr.reshape(-1, 3)
        Y_ref = np.mean(r_arr, axis=0) if r_arr.ndim == 3 else r_arr.reshape(-1, 3)
        X_srgb = linear_to_srgb(np.clip(X_lin, 0.0, 1.0))
        Y_base = apply_matrix_linear(X_lin, tone_knots, wb, matrix)
        resid = Y_ref - Y_base
        d2 = np.sum((X_srgb[:, None, :] - X_srgb[None, :, :]) ** 2, axis=-1)
        K = np.exp(-d2 / (2.0 * rbf_sigma * rbf_sigma))
        alpha = np.linalg.solve(K + rbf_reg * np.eye(len(X_srgb)), resid)
        d2_q = np.sum((pts_srgb[:, None, :] - X_srgb[None, :, :]) ** 2, axis=-1)
        K_q = np.exp(-d2_q / (2.0 * rbf_sigma * rbf_sigma))
        base = base + K_q @ alpha

    return np.clip(base, 0.0, 1.0).reshape(size, size, size, 3)


def _apply_lut3d_srgb_chunk(pts_srgb: np.ndarray, lut: np.ndarray) -> np.ndarray:
    """Apply (N, N, N, 3) sRGB-shaper 3D LUT to one flat (M, 3) chunk via exact tetrahedral interpolation."""
    n = lut.shape[0]
    scaled = np.clip(pts_srgb, 0.0, 1.0) * (n - 1)
    idx0 = np.minimum(np.floor(scaled).astype(np.int32), n - 2)
    idx1 = idx0 + 1
    f = scaled - idx0
    r0, g0, b0 = idx0[:, 0], idx0[:, 1], idx0[:, 2]
    r1, g1, b1 = idx1[:, 0], idx1[:, 1], idx1[:, 2]
    dr, dg, db = f[:, 0:1], f[:, 1:2], f[:, 2:3]

    c000 = lut[r0, g0, b0]
    c111 = lut[r1, g1, b1]
    c100 = lut[r1, g0, b0]
    c010 = lut[r0, g1, b0]
    c001 = lut[r0, g0, b1]
    c110 = lut[r1, g1, b0]
    c101 = lut[r1, g0, b1]
    c011 = lut[r0, g1, b1]

    out = np.empty_like(pts_srgb)
    m1 = (dr >= dg) & (dg >= db)
    m2 = (dr >= db) & (db > dg)
    m3 = (db > dr) & (dr >= dg)
    m4 = (dg > dr) & (dr >= db)
    m5 = (dg >= db) & (db > dr)
    m6 = ~(m1 | m2 | m3 | m4 | m5)

    out[m1[:, 0]] = (c000 + dr * (c100 - c000) + dg * (c110 - c100) + db * (c111 - c110))[m1[:, 0]]
    out[m2[:, 0]] = (c000 + dr * (c100 - c000) + db * (c101 - c100) + dg * (c111 - c101))[m2[:, 0]]
    out[m3[:, 0]] = (c000 + db * (c001 - c000) + dr * (c101 - c001) + dg * (c111 - c101))[m3[:, 0]]
    out[m4[:, 0]] = (c000 + dg * (c010 - c000) + dr * (c110 - c010) + db * (c111 - c110))[m4[:, 0]]
    out[m5[:, 0]] = (c000 + dg * (c010 - c000) + db * (c011 - c010) + dr * (c111 - c011))[m5[:, 0]]
    out[m6[:, 0]] = (c000 + db * (c001 - c000) + dg * (c011 - c001) + dr * (c111 - c011))[m6[:, 0]]
    return np.clip(out, 0.0, 1.0)


def apply_lut3d_linear(lin_rgb: np.ndarray, lut: np.ndarray, *, tile_pixels: int = LUT_TILE_PIXELS) -> np.ndarray:
    """Apply a (N, N, N, 3) sRGB-shaper 3D LUT to linear RGB in bounded pixel tiles (low peak RAM)."""
    if lut.ndim != 4 or lut.shape[0] < 2 or lut.shape[0] != lut.shape[1] or lut.shape[0] != lut.shape[2] or lut.shape[3] != 3:
        raise ValueError(f'invalid 3D LUT shape: {lut.shape}')
    arr = np.clip(np.asarray(lin_rgb, dtype=np.float64), 0.0, 1.0)
    orig_shape = arr.shape
    flat = arr.reshape(-1, 3)
    out = np.empty_like(flat)
    step = max(1, int(tile_pixels))
    for start in range(0, len(flat), step):
        end = min(len(flat), start + step)
        pts_srgb = linear_to_srgb(flat[start:end])
        out[start:end] = _apply_lut3d_srgb_chunk(pts_srgb, lut)
    return out.reshape(orig_shape)


def export_cube_lut(path: Path, lut: np.ndarray, title: str = 'Dashcam Colour Correction') -> None:
    """Export an sRGB-shaper 3D LUT as an sRGB-encoded Adobe/DaVinci .cube file (atomic, private-guarded)."""
    assert_private_out_path(path, '--export-cube-dir')
    n = lut.shape[0]
    lines = [f'TITLE "{title}"', f'LUT_3D_SIZE {n}', 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0']
    out_srgb = linear_to_srgb(lut)
    for bi in range(n):
        for gi in range(n):
            for ri in range(n):
                r, g, b = out_srgb[ri, gi, bi]
                lines.append(f'{r:.6f} {g:.6f} {b:.6f}')
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=f'.{path.stem}.', suffix='.cube.tmp')
    tmp_p = Path(tmp_name)
    try:
        assert_private_out_path(tmp_p, '--export-cube-dir')
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write('\n'.join(lines) + '\n')
        os.replace(tmp_p, path)
    except BaseException:
        tmp_p.unlink(missing_ok=True)
        raise


def apply_matrix_linear(lin_rgb: np.ndarray, tone_knots: np.ndarray, wb: np.ndarray, matrix: np.ndarray) -> np.ndarray:
    """Apply tone_knots -> wb -> 3x3 matrix in linear light."""
    arr = np.asarray(lin_rgb, dtype=np.float64)
    t = _eval_tone_curve(arr, tone_knots)
    w = t * np.asarray(wb, dtype=np.float64)
    out = w @ np.asarray(matrix, dtype=np.float64).T
    return np.clip(out, 0.0, 1.0)


def apply_profile_linear(lin_rgb: np.ndarray, profile: dict) -> np.ndarray:
    """Apply a fitted camera/lighting profile in linear light (matrix or 3D LUT)."""
    if profile.get('mode') == 'lut3d' and 'lut3d' in profile:
        lut = np.asarray(profile['lut3d'], dtype=np.float64)
        return apply_lut3d_linear(lin_rgb, lut)
    return apply_matrix_linear(
        lin_rgb,
        np.asarray(profile['tone_curve_knots'], dtype=np.float64),
        np.asarray(profile['wb_gains'], dtype=np.float64),
        np.asarray(profile['matrix_3x3'], dtype=np.float64),
    )


def apply_profile_srgb(srgb: np.ndarray, profile: dict) -> np.ndarray:
    """Apply a fitted profile to sRGB float array in [0, 1]."""
    return linear_to_srgb(apply_profile_linear(srgb_to_linear(srgb), profile))


_LIN_TO_U8_SIZE = 4096
_LIN_TO_U8_LUT = np.clip(
    np.round(linear_to_srgb(np.linspace(0.0, 1.0, _LIN_TO_U8_SIZE, dtype=np.float64)) * 255.0),
    0, 255,
).astype(np.uint8)
_U8_TO_LIN = srgb_to_linear(np.arange(256, dtype=np.float64) / 255.0)


def correct_image(img_u8: np.ndarray, profile: dict) -> np.ndarray:
    """Apply a fitted colour profile to an RGB uint8 image (H, W, 3) in bounded memory."""
    arr = np.asarray(img_u8, dtype=np.uint8)
    if arr.ndim != 3 or arr.shape[2] != 3:
        raise ValueError('img_u8 must have shape (H, W, 3)')
    if profile.get('mode') == 'lut3d' and 'lut3d' in profile:
        lut = np.asarray(profile['lut3d'], dtype=np.float32)
        flat = arr.reshape(-1, 3)
        out = np.empty_like(flat)
        for start in range(0, len(flat), LUT_TILE_PIXELS):
            end = min(len(flat), start + LUT_TILE_PIXELS)
            pts_srgb = flat[start:end].astype(np.float32) / np.float32(255.0)
            corr = _apply_lut3d_srgb_chunk(pts_srgb, lut)
            idx = np.clip((corr * (_LIN_TO_U8_SIZE - 1) + 0.5).astype(np.int32), 0, _LIN_TO_U8_SIZE - 1)
            out[start:end] = _LIN_TO_U8_LUT[idx]
        return out.reshape(arr.shape)

    tone_knots = np.asarray(profile['tone_curve_knots'], dtype=np.float64)
    wb = np.asarray(profile['wb_gains'], dtype=np.float64)
    M = np.asarray(profile['matrix_3x3'], dtype=np.float32)
    t_u8 = _eval_tone_curve(_U8_TO_LIN, tone_knots)
    lut_ch = (t_u8[:, None] * wb[None, :]).astype(np.float32)

    lin = np.empty(arr.shape, dtype=np.float32)
    lin[..., 0] = lut_ch[arr[..., 0], 0]
    lin[..., 1] = lut_ch[arr[..., 1], 1]
    lin[..., 2] = lut_ch[arr[..., 2], 2]
    corr = lin @ M.T
    np.clip(corr, 0.0, 1.0, out=corr)
    idx = (corr * (_LIN_TO_U8_SIZE - 1) + 0.5).astype(np.int32)
    return _LIN_TO_U8_LUT[idx]


# ---------- Input validation, hold-out validation, and per-camera/per-lighting fitting ----------

def _validate_observations(all_lin: np.ndarray, card: dict) -> None:
    """Reject degenerate, non-finite, flat, or rank-deficient observations individually before fitting."""
    if all_lin.ndim != 3 or all_lin.shape[1:] != (24, 3) or all_lin.shape[0] < 1:
        raise ValueError(f'observations must have shape (N, 24, 3), got {all_lin.shape}')
    if not np.all(np.isfinite(all_lin)):
        raise ValueError('observations contain NaN or infinite values')
    if float(np.min(all_lin)) < -1e-4 or float(np.max(all_lin)) > 1.0001:
        raise ValueError('observation linear RGB values must lie in [0, 1]')

    neutrals = card['neutral_indices']
    for i in range(all_lin.shape[0]):
        patches = all_lin[i]
        neu_luma = (
            0.2126 * patches[neutrals, 0]
            + 0.7152 * patches[neutrals, 1]
            + 0.0722 * patches[neutrals, 2]
        )
        if float(np.max(neu_luma) - np.min(neu_luma)) < 0.08:
            raise ValueError(f'observation {i} has degenerate neutral span (< 0.08 linear luminance)')
        centered = patches - np.mean(patches, axis=0, keepdims=True)
        svals = np.linalg.svd(centered, compute_uv=False)
        if len(svals) < 3 or float(svals[2]) < 5e-3:
            raise ValueError(f'observation {i} has degenerate colour-patch rank (min singular value {svals[-1]:.5f})')
        hi_sat = int(np.sum(patches >= 0.988))   # sRGB >= ~0.995 (uint8 >= 254)
        lo_sat = int(np.sum(patches <= 0.0002))  # sRGB <= ~0.0025 (uint8 == 0)
        if hi_sat > 18 or lo_sat > 18 or (hi_sat + lo_sat) > 24:
            raise ValueError(
                f'observation {i} has too many saturated/crushed channels '
                f'(high={hi_sat}/72, low={lo_sat}/72)'
            )


def _summarize_de(
    de_before: np.ndarray,
    de_after: np.ndarray,
    de_after_in_gamut: np.ndarray,
    card: dict,
) -> dict:
    """Summarize before/after CIEDE2000 overall and per patch (vs published Lab and vs sRGB-in-gamut Lab)."""
    b_flat = de_before.reshape(-1)
    a_flat = de_after.reshape(-1)
    g_flat = de_after_in_gamut.reshape(-1)
    per_patch = []
    for i, (pid, pname) in enumerate(zip(card['patch_ids'], card['patch_names'])):
        per_patch.append({
            'id': pid,
            'name': pname,
            'neutral': i in card['neutral_indices'],
            'before_mean': round(float(np.mean(de_before[:, i])), 3),
            'after_mean': round(float(np.mean(de_after[:, i])), 3),
            'after_in_gamut_mean': round(float(np.mean(de_after_in_gamut[:, i])), 3),
        })
    return {
        'frames': int(de_before.shape[0]),
        'before': {
            'mean': round(float(np.mean(b_flat)), 3),
            'median': round(float(np.median(b_flat)), 3),
            'p95': round(float(np.percentile(b_flat, 95)), 3),
            'max': round(float(np.max(b_flat)), 3),
        },
        'after': {
            'mean': round(float(np.mean(a_flat)), 3),
            'median': round(float(np.median(a_flat)), 3),
            'p95': round(float(np.percentile(a_flat, 95)), 3),
            'max': round(float(np.max(a_flat)), 3),
        },
        'after_in_gamut': {
            'mean': round(float(np.mean(g_flat)), 3),
            'median': round(float(np.median(g_flat)), 3),
            'p95': round(float(np.percentile(g_flat, 95)), 3),
            'max': round(float(np.max(g_flat)), 3),
        },
        'per_patch': per_patch,
    }


def _split_train_holdout(observations: list[dict], holdout_frac: float = 0.25) -> tuple[list[int], list[int], str]:
    """Deterministic train/holdout split strictly by independent presentation (shot_id).

    Never splits frames from the same card presentation across train and hold-out: when only one
    independent presentation exists, reports 'unavailable_single_presentation' with no hold-out set.
    """
    if not (isinstance(holdout_frac, (int, float)) and math.isfinite(holdout_frac) and 0.0 < holdout_frac <= 0.5):
        raise ValueError(f'holdout_frac must be a finite number in (0, 0.5], got {holdout_frac!r}')
    n = len(observations)
    if n < 2:
        return list(range(n)), [], 'unavailable_single_presentation'
    groups: dict[str, list[int]] = {}
    for i, obs in enumerate(observations):
        gid = str(obs.get('shot_id') or obs.get('clip') or 'single_shot')
        groups.setdefault(gid, []).append(i)
    group_keys = sorted(groups)
    if len(group_keys) < 2:
        return list(range(n)), [], 'unavailable_single_presentation'
    n_hold = max(1, int(round(len(group_keys) * holdout_frac)))
    if n_hold >= len(group_keys):
        n_hold = 1
    step = len(group_keys) / n_hold
    hold_keys = {group_keys[int((k + 0.5) * step)] for k in range(n_hold)}
    train = [i for k in group_keys if k not in hold_keys for i in groups[k]]
    hold = [i for k in group_keys if k in hold_keys for i in groups[k]]
    return train, hold, 'shot'


def _fit_one_model(
    train_lin: np.ndarray,
    card: dict,
    *,
    mode: str = 'matrix',
    fit_tone: bool = True,
    lut_size: int = 17,
) -> dict:
    if mode not in ('matrix', 'lut3d'):
        raise ValueError(f'unknown fit mode: {mode!r}')
    if mode == 'lut3d':
        _validate_lut_size(lut_size)
    n_frames = train_lin.shape[0]
    ref_lin = np.broadcast_to(card['linear_srgb'][None, :, :], (n_frames, 24, 3)).copy()
    ref_lab_gamut = np.broadcast_to(card['lab_in_gamut'][None, :, :], (n_frames, 24, 3)).copy()

    tone_knots, wb = _fit_tone_and_wb(train_lin, ref_lin, card['neutral_indices'], fit_tone=fit_tone)
    wb_lin = _eval_tone_curve(train_lin, tone_knots) * wb[None, None, :]
    M = _fit_matrix_3x3(wb_lin, ref_lin, ref_lab_gamut)
    model = {
        'mode': mode,
        'card_id': card['id'],
        'reference_source': card['reference_source'],
        'verified_reference': bool(card.get('verified_reference', False)),
        'tone_curve_knots': [round(float(v), 6) for v in tone_knots],
        'wb_gains': [round(float(v), 6) for v in wb],
        'matrix_3x3': [[round(float(v), 6) for v in row] for row in M],
    }
    if mode == 'lut3d':
        lut = build_lut3d(tone_knots, wb, M, train_meas_lin=train_lin, train_ref_lin=ref_lin, size=lut_size)
        model['lut3d_size'] = int(lut_size)
        model['lut3d'] = np.round(lut, 6).tolist()
    return model


def _eval_model(meas_lin: np.ndarray, card: dict, model: dict) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    ref_lab = card['lab_d50'][None, :, :]
    ref_lab_gamut = card['lab_in_gamut'][None, :, :]
    before = ciede2000(linear_srgb_to_lab(meas_lin), ref_lab)
    corr_lin = apply_profile_linear(meas_lin, model)
    corr_lab = linear_srgb_to_lab(corr_lin)
    after = ciede2000(corr_lab, ref_lab)
    after_in_gamut = ciede2000(corr_lab, ref_lab_gamut)
    return before, after, after_in_gamut


def fit_group(
    observations: list[dict],
    cards: dict[str, dict] | None = None,
    *,
    mode: str = 'matrix',
    fit_tone: bool = True,
    lut_size: int = 17,
    holdout_frac: float = 0.25,
    allow_nominal_default: bool = False,
    allow_default_active: bool = True,
) -> dict:
    """Fit one (camera, lighting) correction profile with presentation-grouped hold-out validation.

    Returns a clean public dict (no clip filenames, file paths, or GPS coordinates).
    """
    if not observations:
        raise ValueError('at least one card observation is required')
    if mode == 'lut3d':
        _validate_lut_size(lut_size)
    catalogue = cards or CARDS
    card_ids = {obs['card_id'] for obs in observations}
    if len(card_ids) != 1:
        card_id = max(card_ids, key=lambda c: sum(1 for o in observations if o['card_id'] == c))
        observations = [o for o in observations if o['card_id'] == card_id]
    else:
        card_id = next(iter(card_ids))
    if card_id not in catalogue:
        raise ValueError(f'unknown card_id: {card_id!r}')
    card = catalogue[card_id]

    rows_lin = []
    for o in observations:
        if 'patches_linear' in o:
            arr = np.asarray(o['patches_linear'], dtype=np.float64)
        elif 'patches_srgb' in o:
            s = np.asarray(o['patches_srgb'], dtype=np.float64)
            if s.shape != (24, 3) or not np.all(np.isfinite(s)):
                raise ValueError('patches_srgb must be finite shape (24, 3)')
            if float(np.min(s)) < -1e-4 or float(np.max(s)) > 1.0001:
                raise ValueError('patches_srgb values must lie in [0, 1]')
            arr = srgb_to_linear(s)
        else:
            raise ValueError('observation missing patches_linear / patches_srgb')
        if arr.shape != (24, 3):
            raise ValueError(f'expected patch array shape (24, 3), got {arr.shape}')
        rows_lin.append(arr)
    all_lin = np.stack(rows_lin, axis=0)
    _validate_observations(all_lin, card)

    train_idx, hold_idx, hold_level = _split_train_holdout(observations, holdout_frac=holdout_frac)

    holdout_metrics = None
    if hold_idx:
        val_model = _fit_one_model(all_lin[train_idx], card, mode=mode, fit_tone=fit_tone, lut_size=lut_size)
        b_hold, a_hold, g_hold = _eval_model(all_lin[hold_idx], card, val_model)
        holdout_metrics = _summarize_de(b_hold, a_hold, g_hold, card)
        holdout_metrics['split_level'] = hold_level
        holdout_metrics['train_frames'] = len(train_idx)

    final_model = _fit_one_model(all_lin, card, mode=mode, fit_tone=fit_tone, lut_size=lut_size)
    b_all, a_all, g_all = _eval_model(all_lin, card, final_model)
    final_model['frames_total'] = int(len(observations))
    final_model['presentations_total'] = int(len({str(o.get('shot_id') or o.get('clip') or 'single_shot') for o in observations}))
    holdout_improved = (
        holdout_metrics is None
        or float(holdout_metrics['after']['mean']) < float(holdout_metrics['before']['mean'])
    )
    ref_ok = bool(final_model['verified_reference'] or allow_nominal_default)
    final_model['default_active'] = bool(allow_default_active and ref_ok and holdout_improved)
    if not final_model['default_active']:
        if not ref_ok:
            final_model['default_active_reason'] = 'unverified_nominal_reference'
        elif not holdout_improved:
            final_model['default_active_reason'] = 'holdout_did_not_improve'
        else:
            final_model['default_active_reason'] = 'disabled_by_flag'
    final_model['holdout_status'] = hold_level
    final_model['train_error_de2000'] = _summarize_de(b_all, a_all, g_all, card)
    final_model['holdout_error_de2000'] = holdout_metrics
    return final_model


def profile_fingerprint(profile: dict) -> str:
    """Short deterministic SHA-256 fingerprint of a fitted profile's math parameters (for still cache validity)."""
    payload = {
        'mode': profile.get('mode'),
        'tone_curve_knots': profile.get('tone_curve_knots'),
        'wb_gains': profile.get('wb_gains'),
        'matrix_3x3': profile.get('matrix_3x3'),
        'lut3d_size': profile.get('lut3d_size'),
        'lut3d': profile.get('lut3d'),
    }
    raw = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()[:12]


def fit_profiles(
    observations: list[dict],
    cards: dict[str, dict] | None = None,
    *,
    mode: str = 'matrix',
    fit_tone: bool = True,
    lut_size: int = 17,
    holdout_frac: float = 0.25,
    allow_nominal_default: bool = False,
    allow_default_active: bool = True,
    note: str | None = None,
) -> dict:
    """Fit per-camera and per-lighting profiles from detected card observations.

    Produces a commit-safe JSON document containing only matrices, tone curves, card IDs, and Delta E metrics.
    """
    grouped: dict[str, dict[str, list[dict]]] = {}
    for obs in observations:
        cam = resolve_camera_key(obs['camera'])
        light = obs.get('lighting') or 'overcast'
        if light not in LIGHTING_GROUPS:
            raise ValueError(f'invalid lighting group: {light!r}')
        grouped.setdefault(cam, {}).setdefault(light, []).append(obs)

    profiles: dict[str, dict] = {}
    any_default_active = False
    for cam in sorted(grouped):
        cam_lights: dict[str, dict] = {}
        all_cam_obs: list[dict] = []
        for light in LIGHTING_GROUPS:
            obs_list = grouped[cam].get(light)
            if not obs_list:
                continue
            prof = fit_group(
                obs_list, cards=cards, mode=mode, fit_tone=fit_tone,
                lut_size=lut_size, holdout_frac=holdout_frac,
                allow_nominal_default=allow_nominal_default,
                allow_default_active=allow_default_active,
            )
            prof['fingerprint'] = profile_fingerprint(prof)
            if prof.get('default_active'):
                any_default_active = True
            cam_lights[light] = prof
            all_cam_obs.extend(obs_list)
        default_light = 'overcast' if 'overcast' in cam_lights else max(
            cam_lights, key=lambda lg: cam_lights[lg]['frames_total']
        )
        profiles[cam] = {
            'default_lighting': default_light,
            'lighting': cam_lights,
            'frames_total': len(all_cam_obs),
        }

    out = {
        'schema_version': PROFILE_SCHEMA_VERSION,
        'fitted': bool(profiles),
        'default_active': any_default_active,
        'mode': mode,
        'tone_curve_enabled': bool(fit_tone),
        'fitted_at_halifax': dt.datetime.now(HALIFAX).strftime('%Y-%m-%d %H:%M:%S %Z'),
        'profiles': profiles,
    }
    if note:
        out['note'] = note
    return out


# ---------- Profile loading & still-extraction integration helpers ----------

def load_profiles(profile_path: Path | str | None = None) -> dict:
    """Load colour profile JSON; returns an unfitted empty store if the file does not exist."""
    p = Path(profile_path) if profile_path else DEFAULT_PROFILE_PATH
    if not p.is_file():
        return {'schema_version': PROFILE_SCHEMA_VERSION, 'fitted': False, 'default_active': False, 'profiles': {}}
    return json.loads(p.read_text(encoding='utf-8'))


def select_profile(
    store: dict,
    camera: str,
    lighting: str = 'auto',
    *,
    clip_name: str | None = None,
    width: int | None = None,
    halifax: str | dt.datetime | None = None,
    img_srgb: np.ndarray | None = None,
    require_default_active: bool = False,
) -> tuple[str, str, dict] | None:
    """Select (camera_key, lighting_key, profile_dict) from a profile store, or None if unavailable."""
    if not store or not store.get('fitted'):
        return None
    cam_key = resolve_camera_key(camera, clip_name=clip_name, width=width)
    cam_entry = (store.get('profiles') or {}).get(cam_key)
    if not cam_entry:
        return None
    lights = cam_entry.get('lighting') or {}
    if not lights:
        return None
    wanted = classify_lighting(img_srgb=img_srgb, halifax=halifax, explicit=lighting)
    if wanted in lights:
        chosen_light, prof = wanted, lights[wanted]
    else:
        chosen_light = cam_entry.get('default_lighting') or next(iter(lights))
        prof = lights[chosen_light]
    if require_default_active and not prof.get('default_active', prof.get('verified_reference', False)):
        return None
    return cam_key, chosen_light, prof


def _profile_is_default_active(prof: dict) -> bool:
    return bool(prof.get('default_active', prof.get('verified_reference', False)))


def should_correct(
    camera: str,
    *,
    enabled: bool | None = None,
    profile_path: Path | str | None = None,
    clip_name: str | None = None,
    width: int | None = None,
) -> bool:
    """Decide whether to apply colour correction.

    enabled=None (default): ON automatically once a verified fitted profile exists for this camera; OFF otherwise.
    enabled=False: always OFF.
    enabled=True: ON (raises ValueError during correction if no fitted profile exists).
    """
    if enabled is False:
        return False
    store = load_profiles(profile_path)
    if enabled is True:
        return True
    if not store or not store.get('fitted'):
        return False
    cam_key = resolve_camera_key(camera, clip_name=clip_name, width=width)
    lights = ((store.get('profiles') or {}).get(cam_key) or {}).get('lighting') or {}
    return any(_profile_is_default_active(p) for p in lights.values())


def camera_store_fingerprint(store: dict, camera_key: str) -> str | None:
    """Short deterministic SHA-256 over all live lighting profile coefficients of one camera."""
    cam_entry = (store.get('profiles') or {}).get(camera_key)
    if not cam_entry:
        return None
    lights = cam_entry.get('lighting') or {}
    payload = {
        'default_lighting': cam_entry.get('default_lighting'),
        'lighting': {
            lg: {
                'fp': profile_fingerprint(prof),
                'default_active': _profile_is_default_active(prof),
            }
            for lg, prof in sorted(lights.items())
        },
    }
    raw = json.dumps(payload, sort_keys=True, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()[:12]


def still_cache_tag(
    camera: str,
    *,
    lighting: str = 'auto',
    halifax: str | dt.datetime | None = None,
    clip_name: str | None = None,
    width: int | None = None,
    profile_path: Path | str | None = None,
    enabled: bool | None = None,
) -> dict:
    """Expected cache tag for a still extraction (live coefficients, eligibility policy, and solar bucket)."""
    low_solar = _is_low_solar(halifax)
    raw_tag = {
        'v': 2,
        'mode': 'raw',
        'camera': camera,
        'lighting_arg': lighting,
        'low_solar': low_solar,
        'profile_fp': None,
        'camera_store_fp': None,
    }
    if enabled is False:
        return raw_tag
    store = load_profiles(profile_path)
    if not store or not store.get('fitted'):
        if enabled is True:
            raise ValueError(f'colour correction requested for {camera!r} but no fitted profile is available')
        return raw_tag
    cam_key = resolve_camera_key(camera, clip_name=clip_name, width=width)
    cam_entry = (store.get('profiles') or {}).get(cam_key)
    lights = (cam_entry or {}).get('lighting') or {}
    if not lights:
        if enabled is True:
            raise ValueError(f'colour correction requested for {camera!r} but no fitted profile is available')
        return raw_tag

    require_default = (enabled is None)
    cam_fp = camera_store_fingerprint(store, cam_key)
    default_light = cam_entry.get('default_lighting') or next(iter(lights))

    if lighting != 'auto':
        picked = select_profile(
            store, camera, lighting=lighting, clip_name=clip_name, width=width,
            halifax=halifax, require_default_active=require_default,
        )
        if picked is None:
            if enabled is True:
                raise ValueError(f'colour correction requested for {camera!r} but no fitted profile is available')
            return raw_tag
        _, light_key, prof = picked
        fp = profile_fingerprint(prof)
        return {
            'v': 2,
            'mode': 'corrected',
            'camera': cam_key,
            'lighting_arg': lighting,
            'lighting_hint': light_key,
            'low_solar': low_solar,
            'profile_fp': fp,
            'camera_store_fp': cam_fp,
            'light_fps': {light_key: fp},
        }

    # Auto lighting: separate reachable lighting outcomes into eligible (will correct) vs ineligible (stays raw)
    possible_wanted = ('low-sun', 'overcast') if low_solar else ('sun', 'overcast')
    reachable_eligible_fps: dict[str, str] = {}
    ineligible_lights: set[str] = set()
    for w in possible_wanted:
        chosen = w if w in lights else default_light
        prof = lights[chosen]
        if not require_default or _profile_is_default_active(prof):
            reachable_eligible_fps[chosen] = profile_fingerprint(prof)
        else:
            ineligible_lights.add(chosen)
    if not reachable_eligible_fps:
        return raw_tag
    return {
        'v': 2,
        'mode': 'corrected',
        'camera': cam_key,
        'lighting_arg': 'auto',
        'low_solar': low_solar,
        'camera_store_fp': cam_fp,
        'light_fps': reachable_eligible_fps,
        'ineligible_lights': sorted(ineligible_lights),
    }


def read_still_width(path: Path | str) -> int | None:
    """Read pixel width from an image file header without decoding pixels, or None if unreadable."""
    p = Path(path)
    if not p.is_file():
        return None
    try:
        with Image.open(p) as im:
            return int(im.size[0])
    except OSError:
        return None


def read_still_cache_meta(path: Path) -> dict | None:
    """Read embedded JPEG COM cache metadata written by dashcam_colour/dashcam_frames, if present."""
    p = Path(path)
    if not p.is_file():
        return None
    try:
        with Image.open(p) as im:
            raw = im.info.get('comment')
        if not raw:
            return None
        text = raw.decode('utf-8', errors='strict') if isinstance(raw, bytes) else str(raw)
        doc = json.loads(text)
        if isinstance(doc, dict) and doc.get('mmm_cc') == 1:
            return doc
    except (OSError, ValueError, UnicodeDecodeError):
        return None
    return None


def stamp_raw_still_cache_meta(
    path: Path | str,
    *,
    stream: str = '0:v:0',
    auto_raw_info: dict | None = None,
) -> None:
    """Losslessly inject v2 raw-extraction COM metadata into a JPEG without re-encoding DCT pixels."""
    p = Path(path)
    assert_private_out_path(p, 'still output')
    data = p.read_bytes()
    if len(data) < 4 or data[:2] != b'\xff\xd8':
        return
    meta = {'mmm_cc': 1, 'v': 2, 'mode': 'raw', 'stream': stream, 'applied': False}
    if auto_raw_info and auto_raw_info.get('camera_store_fp') and auto_raw_info.get('lighting'):
        meta.update({
            'camera': auto_raw_info.get('camera'),
            'lighting_arg': auto_raw_info.get('lighting_arg'),
            'lighting': auto_raw_info.get('lighting'),
            'low_solar': bool(auto_raw_info.get('low_solar')),
            'camera_store_fp': auto_raw_info.get('camera_store_fp'),
        })
    comment = json.dumps(meta, separators=(',', ':')).encode('utf-8')
    com_seg = b'\xff\xfe' + (len(comment) + 2).to_bytes(2, 'big') + comment
    out = bytearray(b'\xff\xd8')
    pos = 2
    inserted = False
    n = len(data)
    while pos < n:
        if data[pos] != 0xFF:
            out.extend(data[pos:])
            break
        while pos + 1 < n and data[pos + 1] == 0xFF:
            pos += 1
        if pos + 1 >= n:
            out.extend(data[pos:])
            break
        marker = data[pos + 1]
        if marker == 0xDA:  # SOS: entropy-coded scan follows
            if not inserted:
                out.extend(com_seg)
                inserted = True
            out.extend(data[pos:])
            break
        if marker in (0xD8, 0xD9, 0x01) or (0xD0 <= marker <= 0xD7):
            out.extend(data[pos:pos + 2])
            pos += 2
            continue
        if pos + 4 > n:
            out.extend(data[pos:])
            break
        seg_len = int.from_bytes(data[pos + 2:pos + 4], 'big')
        seg_end = pos + 2 + seg_len
        if seg_len < 2 or seg_end > n:
            out.extend(data[pos:])
            break
        if marker == 0xFE:  # replace any existing COM segment (e.g. Lavc)
            pos = seg_end
            continue
        out.extend(data[pos:seg_end])
        if not inserted and marker in (0xE0, 0xE1):
            out.extend(com_seg)
            inserted = True
        pos = seg_end
    if not inserted:
        out[2:2] = com_seg
    fd, tmp_name = tempfile.mkstemp(dir=str(p.parent), prefix=f'.{p.stem}.', suffix=p.suffix or '.jpg')
    tmp_p = Path(tmp_name)
    try:
        assert_private_out_path(tmp_p, 'still output')
        with os.fdopen(fd, 'wb') as f:
            f.write(out)
        os.replace(tmp_p, p)
    except BaseException:
        tmp_p.unlink(missing_ok=True)
        raise


def cache_meta_matches(existing: dict | None, expected: dict) -> bool:
    """True when an existing still's embedded cache metadata matches the current extraction settings.

    Requires v==2 metadata for both raw (stream=='0:v:0') and corrected stills so untagged legacy
    stills extracted before explicit -map 0:v:0 are refreshed once. For lighting='auto', validates
    either an eligible corrected result OR a recorded ineligible-lighting raw result (e.g. nominal
    sun paired with verified overcast) against live camera_store_fp and solar bucket (low_solar).
    """
    if not existing or existing.get('v') != 2:
        return False
    if expected.get('mode') == 'raw':
        return existing.get('mode') == 'raw' and existing.get('stream') == '0:v:0'
    if (
        existing.get('mode') == 'raw'
        and existing.get('stream') == '0:v:0'
        and expected.get('lighting_arg') == 'auto'
    ):
        ineligible = expected.get('ineligible_lights') or ()
        return (
            existing.get('camera') == expected.get('camera')
            and existing.get('lighting_arg') == 'auto'
            and existing.get('camera_store_fp') == expected.get('camera_store_fp')
            and existing.get('low_solar') == expected.get('low_solar')
            and existing.get('lighting') in ineligible
        )
    if existing.get('mode') != 'corrected':
        return False
    if existing.get('camera') != expected.get('camera'):
        return False
    if existing.get('lighting_arg') != expected.get('lighting_arg'):
        return False
    if existing.get('camera_store_fp') != expected.get('camera_store_fp'):
        return False
    if expected.get('lighting_arg') == 'auto':
        if existing.get('low_solar') != expected.get('low_solar'):
            return False
        stored_lg = existing.get('lighting')
        light_fps = expected.get('light_fps') or {}
        return stored_lg in light_fps and existing.get('profile_fp') == light_fps[stored_lg]
    return existing.get('lighting') == expected.get('lighting_hint') and existing.get('profile_fp') == expected.get('profile_fp')


def _copy_file_atomic_private(src: Path, dst: Path, *, label: str = 'still output') -> None:
    """Copy raw bytes atomically without re-encoding, enforcing private-path & symlink guards."""
    src_p, dst_p = Path(src), Path(dst)
    assert_private_out_path(dst_p, label)
    assert_private_out_path(dst_p.parent, label)
    if src_p.resolve() == dst_p.resolve():
        return
    dst_p.parent.mkdir(parents=True, exist_ok=True)
    assert_private_out_path(dst_p.parent, label)
    fd, tmp_name = tempfile.mkstemp(dir=str(dst_p.parent), prefix=f'.{dst_p.stem}.', suffix=dst_p.suffix or '.jpg')
    tmp_p = Path(tmp_name)
    try:
        os.close(fd)
        assert_private_out_path(tmp_p, label)
        shutil.copyfile(src_p, tmp_p)
        os.replace(tmp_p, dst_p)
    except BaseException:
        tmp_p.unlink(missing_ok=True)
        raise


def correct_still_file(
    src: Path | str,
    dst: Path | str | None = None,
    *,
    camera: str,
    lighting: str = 'auto',
    halifax: str | dt.datetime | None = None,
    clip_name: str | None = None,
    profile_path: Path | str | None = None,
    enabled: bool | None = None,
    quality: int = 92,
) -> dict:
    """Apply camera colour correction to a still JPEG/PNG file (atomic, symlink-safe, cache-stamped).

    When disabled or unfitted, preserves raw input bytes untouched (no JPEG re-encoding).
    """
    src_p = Path(src)
    dst_p = Path(dst) if dst is not None else src_p
    assert_private_out_path(dst_p, 'still output')

    if enabled is False:
        _copy_file_atomic_private(src_p, dst_p, label='still output')
        return {'applied': False, 'camera': camera, 'lighting': None, 'reason': 'disabled'}

    store = load_profiles(profile_path)
    with Image.open(src_p) as im:
        rgb = np.asarray(im.convert('RGB'), dtype=np.uint8)
    w = int(rgb.shape[1])
    picked = select_profile(
        store, camera, lighting=lighting, clip_name=clip_name, width=w,
        halifax=halifax, img_srgb=rgb, require_default_active=(enabled is None),
    )
    if picked is None:
        if enabled is True:
            raise ValueError(f'colour correction requested for {camera!r} but no fitted profile is available')
        _copy_file_atomic_private(src_p, dst_p, label='still output')
        picked_any = select_profile(
            store, camera, lighting=lighting, clip_name=clip_name, width=w,
            halifax=halifax, img_srgb=rgb, require_default_active=False,
        )
        if picked_any is not None and lighting == 'auto':
            ck_any, lg_any, _ = picked_any
            return {
                'applied': False,
                'camera': ck_any,
                'lighting': lg_any,
                'lighting_arg': lighting,
                'low_solar': _is_low_solar(halifax),
                'camera_store_fp': camera_store_fingerprint(store, ck_any),
                'reason': 'unfitted',
            }
        return {'applied': False, 'camera': camera, 'lighting': None, 'reason': 'unfitted'}

    cam_key, light_key, prof = picked
    fp = profile_fingerprint(prof)
    cam_fp = camera_store_fingerprint(store, cam_key)
    low_solar = _is_low_solar(halifax)
    corr = correct_image(rgb, prof)
    meta = {
        'mmm_cc': 1,
        'v': 2,
        'mode': 'corrected',
        'camera': cam_key,
        'lighting_arg': lighting,
        'lighting': light_key,
        'low_solar': low_solar,
        'profile_fp': fp,
        'camera_store_fp': cam_fp,
        'applied': True,
    }
    comment = json.dumps(meta, separators=(',', ':')).encode('utf-8')
    _save_image_atomic_private(Image.fromarray(corr, mode='RGB'), dst_p, label='still output', quality=quality, comment=comment)
    return {'applied': True, 'camera': cam_key, 'lighting': light_key, 'profile_fp': fp, 'reason': 'ok'}


def make_before_after_pair(before_u8: np.ndarray, after_u8: np.ndarray, dst: Path) -> Path:
    """Save a local-only side-by-side before/after image (atomic, refuses tracked repository paths)."""
    assert_private_out_path(dst, '--before-after')
    h, w = before_u8.shape[:2]
    gap = 6
    canvas = np.full((h, w * 2 + gap, 3), 24, dtype=np.uint8)
    canvas[:, :w] = before_u8
    canvas[:, w + gap:] = after_u8
    _save_image_atomic_private(Image.fromarray(canvas, mode='RGB'), Path(dst), label='--before-after')
    return Path(dst)


# ---------- Exact video frame selection & presentation grouping ----------

def select_sample_frame_indices(
    pts: list[float],
    fps: float = 1.0,
    windows: list[tuple[float, float]] | None = None,
) -> list[tuple[int, float]]:
    """Choose exact (frame_index, pts_seconds) targets spaced by >= 1/fps inside optional clip-time windows."""
    if not (isinstance(fps, (int, float)) and math.isfinite(fps) and fps > 0.0):
        raise ValueError(f'fps must be a finite number > 0, got {fps!r}')
    if not pts:
        return []
    step = 1.0 / fps
    selected: list[tuple[int, float]] = []
    last_t = -1e18
    for idx, t in enumerate(pts):
        if windows is not None and not any(a <= t <= b for a, b in windows):
            continue
        if t - last_t >= step - 1e-6:
            selected.append((idx, float(t)))
            last_t = float(t)
    return selected


def _source_file_id(path: Path) -> str:
    """Stable private source file digest keyed by filesystem identity (dev, ino, size, mtime_ns).

    Case aliases, symlinks, and hard links to the same source clip/image produce the exact same ID.
    Never written into public fitted profiles.
    """
    st = Path(path).resolve().stat()
    payload = f'{st.st_dev}|{st.st_ino}|{st.st_size}|{st.st_mtime_ns}'.encode('utf-8')
    return hashlib.sha256(payload).hexdigest()[:16]


def assign_presentation_ids(
    detections: list[dict],
    gap_s: float = PRESENTATION_GAP_S,
    prefix: str = 'pres',
) -> list[dict]:
    """Group contiguous detections from the same (camera, card_id) into independent presentation shot_ids.

    Uses order-independent connected components (union-find): two detections of the same (camera, card_id)
    join one presentation when EITHER their UTC timestamps are within gap_s OR they come from the same
    clip/source_id with clip timestamps within gap_s. This keeps mixed GPS/non-GPS rescans and cross-clip
    presentations unified regardless of input order, while keeping independent scans distinct.
    """
    out = [dict(d) for d in detections]
    n = len(out)
    if n == 0:
        return out

    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    def _utc_of(d: dict) -> float | None:
        raw = d.get('_utc') if d.get('_utc') is not None else d.get('presentation_utc')
        return None if raw is None else float(raw)

    def _clip_of(d: dict) -> str:
        return str(d.get('_clip') or d.get('source_id') or '')

    def _clip_t_of(d: dict) -> float:
        raw = d.get('_clip_t')
        if raw is None:
            raw = d.get('clip_pts_s', 0.0)
        return float(raw)

    by_ck: dict[tuple[str, str], list[int]] = {}
    for i, d in enumerate(out):
        ck = (str(d.get('camera', '')), str(d.get('card_id', '')))
        by_ck.setdefault(ck, []).append(i)

    for idxs in by_ck.values():
        # Edge rule 1: UTC proximity across clips/scans
        utc_idxs = sorted((i for i in idxs if _utc_of(out[i]) is not None), key=lambda i: _utc_of(out[i]))
        for a, b in zip(utc_idxs, utc_idxs[1:]):
            if (_utc_of(out[b]) - _utc_of(out[a])) <= gap_s:
                union(a, b)
        # Edge rule 2: same source_id/_clip proximity (unifies GPS and GPS-free rescans of the same clip!)
        by_clip: dict[str, list[int]] = {}
        for i in idxs:
            ctag = _clip_of(out[i])
            if ctag:
                by_clip.setdefault(ctag, []).append(i)
        for c_idxs in by_clip.values():
            c_sorted = sorted(c_idxs, key=lambda i: _clip_t_of(out[i]))
            for a, b in zip(c_sorted, c_sorted[1:]):
                if (_clip_t_of(out[b]) - _clip_t_of(out[a])) <= gap_s:
                    union(a, b)

    comps: dict[int, list[int]] = {}
    for i in range(n):
        comps.setdefault(find(i), []).append(i)

    def _comp_sort_key(members: list[int]) -> tuple:
        d0 = out[members[0]]
        ck = (str(d0.get('camera', '')), str(d0.get('card_id', '')))
        utcs = [_utc_of(out[m]) for m in members if _utc_of(out[m]) is not None]
        clips = sorted(_clip_of(out[m]) for m in members if _clip_of(out[m]))
        min_t = min(_clip_t_of(out[m]) for m in members)
        return (ck, 0 if utcs else 1, min(utcs) if utcs else 0.0, clips[0] if clips else '', min_t)

    counter = 0
    for members in sorted(comps.values(), key=_comp_sort_key):
        counter += 1
        shot_id = f'{prefix}_{counter:04d}'
        for m in members:
            d = out[m]
            d['shot_id'] = shot_id
            u = _utc_of(d)
            if u is not None:
                d['presentation_utc'] = round(u, 3)

    for d in out:
        d.pop('_utc', None)
        d.pop('_clip', None)
        d.pop('_clip_t', None)
    return out


def _obs_dedup_key(obs: dict) -> tuple:
    """Stable private deduplication key so duplicate/copied/overlapping scan JSONs never inflate hold-out."""
    cam = str(obs.get('camera', ''))
    card = str(obs.get('card_id', ''))
    src_id = obs.get('source_id')
    if src_id:
        return (
            'src',
            cam,
            card,
            str(src_id),
            int(obs.get('frame_index', 0)),
            round(float(obs.get('clip_pts_s', 0.0)), 3),
        )
    raw_patches = obs.get('patches_linear') if obs.get('patches_linear') is not None else obs.get('patches_srgb')
    flat = tuple(round(float(v), 5) for row in (raw_patches or []) for v in row)
    return ('val', cam, card, str(obs.get('lighting', '')), flat)


def merge_observation_files(paths: list[Path]) -> list[dict]:
    """Merge observations from one or more private scan JSONs without colliding or duplicating presentations.

    - Deduplicates repeated input files by filesystem identity (dev, ino) and duplicate observations by key,
      retaining presentation_utc regardless of input order when GPS and GPS-free scans overlap.
    - Groups all observations carrying presentation_utc and/or source_id in one order-independent pass so
      overlapping GPS and GPS-free rescans of one clip unify cleanly while distinct scans stay distinct.
    """
    by_key: dict[tuple, dict] = {}
    seen_files: set[tuple[int, int]] = set()
    for file_idx, p in enumerate(paths):
        st = Path(p).resolve().stat()
        fkey = (st.st_dev, st.st_ino)
        if fkey in seen_files:
            continue
        seen_files.add(fkey)
        doc = json.loads(Path(p).read_text(encoding='utf-8'))
        rows = doc if isinstance(doc, list) else (doc.get('observations') or [])
        for row in rows:
            obs = dict(row)
            key = _obs_dedup_key(obs)
            if key in by_key:
                # Prefer the GPS-backed observation (keeps both UTC and solar-aware lighting) regardless of input order
                if by_key[key].get('presentation_utc') is None and obs.get('presentation_utc') is not None:
                    obs['shot_id'] = by_key[key]['shot_id']
                    by_key[key] = obs
                continue
            base_shot = str(obs.get('shot_id') or obs.get('clip') or 'shot')
            obs['shot_id'] = f's{file_idx:03d}_{base_shot}'
            by_key[key] = obs

    merged = list(by_key.values())
    linkable = [o for o in merged if o.get('presentation_utc') is not None or o.get('source_id')]
    other_rows = [o for o in merged if o.get('presentation_utc') is None and not o.get('source_id')]

    result: list[dict] = list(other_rows)
    if linkable:
        result.extend(assign_presentation_ids(linkable, prefix='pres'))
    return result


def _stopped_windows_for_clip(gps_fixes: list, max_speed_kmh: float = 5.0) -> list[tuple[float, float]]:
    """Return clip-time (t0, t1) intervals where the car is stopped or crawling."""
    if len(gps_fixes) < 2:
        return []
    import dashcam_frames as df

    windows: list[list[float]] = []
    for (t0, u0, la0, lo0), (t1, u1, la1, lo1) in zip(gps_fixes, gps_fixes[1:]):
        dt_s = u1 - u0
        if dt_s <= 0 or dt_s > 5.0:
            continue
        spd = math.hypot(*df.metres(la0, lo0, la1, lo1)) / dt_s * 3.6
        if spd <= max_speed_kmh:
            a, b = max(0.0, t0 - 1.0), t1 + 1.0
            if windows and a <= windows[-1][1] + 2.0:
                windows[-1][1] = max(windows[-1][1], b)
            else:
                windows.append([a, b])
    return [(w[0], w[1]) for w in windows]


_FFMPEG_OPTION_CACHE: dict[tuple[str, int, int], frozenset[str]] = {}


def _ffmpeg_supported_options(ffmpeg_bin: str | None = None) -> frozenset[str]:
    """Probe the resolved ffmpeg binary for top-level CLI options (e.g. -fps_mode, -vsync, -display_rotation)."""
    exe = ffmpeg_bin or shutil.which('ffmpeg') or 'ffmpeg'
    try:
        resolved = str(Path(exe).resolve())
        st = os.stat(resolved)
        cache_key = (resolved, st.st_mtime_ns, st.st_size)
    except OSError:
        cache_key = (exe, 0, 0)
    cached = _FFMPEG_OPTION_CACHE.get(cache_key)
    if cached is not None:
        return cached
    opts: set[str] = set()
    ok = False
    for flag in ('long', 'full'):
        try:
            probe = subprocess.run(
                [exe, '-hide_banner', '-h', flag],
                capture_output=True, text=True, timeout=15,
            )
        except (OSError, subprocess.SubprocessError):
            break
        help_text = (probe.stdout or '') + '\n' + (probe.stderr or '')
        if probe.returncode == 0 and help_text.strip():
            ok = True
            for line in help_text.splitlines():
                tok = line.lstrip()
                if tok.startswith('-'):
                    name = tok.split()[0].split('[', 1)[0].split(':', 1)[0]
                    if len(name) > 1 and name[1].isalpha():
                        opts.add(name)
            if '-fps_mode' in opts or '-vsync' in opts:
                break
    found = frozenset(opts)
    if ok:
        _FFMPEG_OPTION_CACHE[cache_key] = found
    return found


def _ffmpeg_passthrough_args(ffmpeg_bin: str | None = None) -> list[str]:
    """Return passthrough frame-sync flags: -fps_mode passthrough on FFmpeg 5.1+, -vsync 0 on 4.x."""
    opts = _ffmpeg_supported_options(ffmpeg_bin)
    if '-fps_mode' in opts:
        return ['-fps_mode', 'passthrough']
    return ['-vsync', '0']


def _timestamps_strictly_monotonic(pts: list[float], min_step_s: float = 1e-4) -> bool:
    """True when decoded timestamps are strictly increasing with enough spacing for -ss midpoint seeks."""
    return bool(pts) and all((b - a) >= min_step_s for a, b in zip(pts, pts[1:]))


def _decode_exact_frame(clip_path: Path, pts: list[float], idx: int, offset: float, width: int, height: int) -> np.ndarray | None:
    """Decode exact source frame idx from stream 0:v:0 at full coded resolution (noautorotate matches ffprobe).

    Uses fast -ss timestamp seek only when decoded timestamps are strictly increasing and non-negative;
    otherwise selects by decoded frame index (`select=eq(n,idx)`) so non-monotonic or tied timestamps
    never decode a neighbouring frame.
    """
    if not (0 <= idx < len(pts)):
        return None
    ffmpeg_bin = shutil.which('ffmpeg') or 'ffmpeg'
    need = width * height * 3
    seek = offset + (max(0.0, pts[0] - 1e-3) if idx == 0 else (pts[idx - 1] + pts[idx]) / 2.0)
    can_seek = (
        _timestamps_strictly_monotonic(pts)
        and (offset + pts[0]) >= -1e-6
        and seek >= -1e-6
    )
    if can_seek:
        cmd = [
            'nice', '-n', '15', ffmpeg_bin, '-v', 'error', '-noautorotate', '-ss', f'{max(0.0, seek):.6f}',
            '-i', str(clip_path), '-map', '0:v:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
        ]
    else:
        sync_args = _ffmpeg_passthrough_args(ffmpeg_bin)
        cmd = [
            'nice', '-n', '15', ffmpeg_bin, '-v', 'error', '-noautorotate', '-i', str(clip_path),
            '-map', '0:v:0', '-vf', f"select='eq(n\\,{idx})'", *sync_args, '-frames:v', '1',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
        ]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0 or len(r.stdout) != need:
        return None
    return np.frombuffer(r.stdout, dtype=np.uint8).reshape(height, width, 3).copy()


def _parse_optional_float(value: object, default: float) -> float:
    try:
        v = float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default
    return v if math.isfinite(v) else default


def _balanced_select_expr(indices: list[int]) -> str:
    """Build a balanced binary '+' tree of eq(n,idx) terms so ffmpeg's av_expr_parse stays shallow."""
    terms = [f'eq(n\\,{idx})' for idx in indices]
    if not terms:
        return '0'
    while len(terms) > 1:
        nxt: list[str] = []
        for i in range(0, len(terms), 2):
            if i + 1 < len(terms):
                nxt.append(f'({terms[i]}+{terms[i + 1]})')
            else:
                nxt.append(terms[i])
        terms = nxt
    return terms[0]


def _sample_clip_exact_frames(
    clip_path: Path,
    fps: float = 1.0,
    windows: list[tuple[float, float]] | None = None,
    max_w: int = 1920,
):
    """Yield (frame_idx, frame_pts_s, lowres_rgb, full_w, full_h, pts_list, offset) from stream 0:v:0.

    Uses decoded-frame timestamps from ffprobe so frame indices match ffmpeg's `select=eq(n,idx)` filter
    even on edit-list / stream-copy trimmed MP4s where raw packet counts exceed decoded frame counts.
    """
    ffprobe_bin = shutil.which('ffprobe') or 'ffprobe'
    ffmpeg_bin = shutil.which('ffmpeg') or 'ffmpeg'

    pr = subprocess.run(
        [ffprobe_bin, '-v', 'error', '-select_streams', 'v:0',
         '-show_entries', 'stream=width,height,start_time:format=start_time',
         '-of', 'json', str(clip_path)],
        capture_output=True, text=True,
    )
    pr_err = (pr.stderr or '').strip()
    if pr.returncode != 0 or pr_err:
        raise RuntimeError(
            f'ffprobe failed for {clip_path.name} (exit {pr.returncode}): {pr_err or "unknown error"}'
        )
    try:
        info = json.loads(pr.stdout or '{}')
    except ValueError as exc:
        raise RuntimeError(f'ffprobe returned invalid JSON for {clip_path.name}') from exc
    streams = info.get('streams') or []
    if not streams:
        return  # valid container with no video stream
    stream = streams[0]
    src_w = int(stream.get('width') or 0)
    src_h = int(stream.get('height') or 0)
    if src_w <= 0 or src_h <= 0:
        raise RuntimeError(f'ffprobe reported invalid video dimensions ({src_w}x{src_h}) for {clip_path.name}')

    fr_pr = subprocess.run(
        [ffprobe_bin, '-v', 'error', '-select_streams', 'v:0',
         '-show_entries', 'frame=best_effort_timestamp_time',
         '-of', 'csv=p=0', str(clip_path)],
        capture_output=True, text=True,
    )
    fr_err = (fr_pr.stderr or '').strip()
    if fr_pr.returncode != 0 or fr_err:
        raise RuntimeError(
            f'ffprobe frame probe failed for {clip_path.name} (exit {fr_pr.returncode}): {fr_err or "unknown error"}'
        )
    raw_pts: list[float] = []
    for line in (fr_pr.stdout or '').splitlines():
        tok = line.strip().strip(',')
        if not tok:
            continue
        try:
            val = float(tok)
        except ValueError as exc:
            raise RuntimeError(
                f'ffprobe reported non-numeric frame timestamp {tok!r} for {clip_path.name}'
            ) from exc
        if not math.isfinite(val):
            raise RuntimeError(f'ffprobe reported non-finite frame timestamp for {clip_path.name}')
        raw_pts.append(val)
    if not raw_pts:
        return

    start = _parse_optional_float(stream.get('start_time'), raw_pts[0])
    fmt_start = _parse_optional_float((info.get('format') or {}).get('start_time'), start)
    offset = start - fmt_start
    pts = [round(t - start, 6) for t in raw_pts]

    selected = select_sample_frame_indices(pts, fps=fps, windows=windows)
    if not selected:
        return

    scale = min(1.0, max_w / src_w)
    out_w = max(2, int(round(src_w * scale)) // 2 * 2)
    out_h = max(2, int(round(src_h * scale)) // 2 * 2)
    frame_bytes = out_w * out_h * 3
    sync_args = _ffmpeg_passthrough_args(ffmpeg_bin)

    for b0 in range(0, len(selected), 40):
        batch = selected[b0:b0 + 40]
        expr = _balanced_select_expr([idx for idx, _ in batch])
        cmd = [
            'nice', '-n', '15', ffmpeg_bin, '-v', 'error', '-noautorotate', '-i', str(clip_path),
            '-map', '0:v:0', '-vf', f"select='{expr}',scale={out_w}:{out_h}", *sync_args,
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
        ]
        res = subprocess.run(cmd, capture_output=True)
        if res.returncode != 0:
            err = (res.stderr or b'').decode('utf-8', errors='replace').strip()
            raise RuntimeError(
                f'ffmpeg frame sampling failed for {clip_path.name} (exit {res.returncode}): {err or "unknown error"}'
            )
        raw = res.stdout
        expected_bytes = len(batch) * frame_bytes
        if len(raw) != expected_bytes:
            raise RuntimeError(
                f'ffmpeg frame sampling byte mismatch for {clip_path.name}: '
                f'got {len(raw)} bytes, expected {expected_bytes} ({len(batch)} frames)'
            )
        for k, (idx, t_s) in enumerate(batch):
            chunk = raw[k * frame_bytes:(k + 1) * frame_bytes]
            frame = np.frombuffer(chunk, dtype=np.uint8).reshape(out_h, out_w, 3).copy()
            yield idx, t_s, frame, src_w, src_h, pts, offset


# ---------- CLI ----------

def _cmd_scan(a: argparse.Namespace) -> int:
    if not (math.isfinite(a.fps) and a.fps > 0):
        raise ValueError('--fps must be a finite number > 0')
    if not (math.isfinite(a.max_speed_kmh) and a.max_speed_kmh >= 0):
        raise ValueError('--max-speed-kmh must be a finite number >= 0')
    if not (math.isfinite(a.min_confidence) and 0.0 < a.min_confidence <= 1.0):
        raise ValueError('--min-confidence must be a finite number in (0, 1]')

    assert_private_out_path(a.out, '--out')
    assert_private_out_path(a.out / 'observations.json', '--out')
    assert_private_out_path(a.out / 'gps-cache', '--out')

    cards = dict(CARDS)
    if a.reference_file:
        custom = load_reference_file(a.reference_file, base_card=a.card or 'passport-video-2019')
        cards[custom['id']] = custom

    inputs = [p.resolve() for p in a.inputs]
    image_exts = {'.jpg', '.jpeg', '.png', '.bmp', '.tif', '.tiff'}
    video_exts = {'.mp4', '.mov'}
    files: list[Path] = []
    for p in inputs:
        if p.is_dir():
            for f in sorted(p.rglob('*')):
                if f.is_file() and f.suffix.lower() in (image_exts | video_exts):
                    files.append(f)
        elif p.is_file():
            files.append(p)
        else:
            sys.exit(f'no such input: {p}')

    a.out.mkdir(parents=True, exist_ok=True)
    raw_observations: list[dict] = []
    unidentified = 0
    full_res_decode_failures = 0
    seen_videos = [f for f in files if f.suffix.lower() in video_exts]
    gps_map: dict[Path, list] = {}
    if seen_videos and shutil.which('exiftool'):
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import dashcam_frames as df
        gps_cache_dir = a.out / 'gps-cache'
        assert_private_out_path(gps_cache_dir, 'gps-cache')
        names = df.clip_names(seen_videos)
        gps_map = df.read_gps(seen_videos, gps_cache_dir, names)

    for idx_file, f in enumerate(files):
        ext = f.suffix.lower()
        src_id = _source_file_id(f)
        if ext in image_exts:
            with Image.open(f) as im:
                rgb = np.asarray(im.convert('RGB'), dtype=np.uint8)
            det = detect_card(rgb, cards=cards, min_confidence=a.min_confidence, expected_card=a.card)
            if det is None:
                continue
            cam_key = resolve_camera_key(a.camera, clip_name=f.name, width=int(rgb.shape[1]))
            light = classify_lighting(img_srgb=rgb, explicit=a.lighting, exclude_quad=det['quad_xy'])
            raw_observations.append({
                'shot_id': f'img_{idx_file:04d}',
                'source_id': src_id,
                'frame_index': 0,
                'clip_pts_s': 0.0,
                '_utc': None,
                '_clip': src_id,
                '_clip_t': 0.0,
                'camera': cam_key,
                'lighting': light,
                'card_id': det['card_id'],
                'rotation_deg': det['rotation_deg'],
                'confidence': det['confidence'],
                'quick_de2000': det['quick_de2000'],
                'passport_marks_score': det['passport_marks_score'],
                'patches_srgb': np.round(det['patches_srgb'], 6).tolist(),
                'patches_linear': np.round(det['patches_linear'], 6).tolist(),
            })
        elif ext in video_exts:
            if not shutil.which('ffmpeg') or not shutil.which('ffprobe'):
                sys.exit('scanning video clips requires ffmpeg and ffprobe')
            windows = None
            fixes = gps_map.get(f) or []
            if fixes and not a.all_frames:
                windows = _stopped_windows_for_clip(fixes, max_speed_kmh=a.max_speed_kmh)
                if not windows:
                    continue
            for f_idx, t_s, frame, src_w, src_h, pts_list, offset in _sample_clip_exact_frames(
                f, fps=a.fps, windows=windows
            ):
                det_low = detect_card(frame, cards=cards, min_confidence=a.min_confidence, expected_card=a.card)
                if det_low is None:
                    continue
                full = _decode_exact_frame(f, pts_list, f_idx, offset, src_w, src_h)
                if full is None:
                    full_res_decode_failures += 1
                    print(f'WARN: full-resolution decode failed for {f.name} frame {f_idx}; skipping', file=sys.stderr)
                    continue
                det = detect_card(full, cards=cards, min_confidence=a.min_confidence, expected_card=a.card)
                if det is None:
                    unidentified += 1
                    continue
                cam_key = resolve_camera_key(a.camera, clip_name=f.name, width=src_w)
                halifax_str = None
                utc_s = None
                if fixes:
                    import dashcam_frames as df
                    utc_s = df.clip_start(fixes) + t_s
                    halifax_str = dt.datetime.fromtimestamp(utc_s, dt.timezone.utc).astimezone(HALIFAX).strftime('%Y-%m-%d %H:%M:%S')
                light = classify_lighting(img_srgb=full, halifax=halifax_str, explicit=a.lighting, exclude_quad=det['quad_xy'])
                raw_observations.append({
                    'source_id': src_id,
                    'frame_index': int(f_idx),
                    'clip_pts_s': round(float(t_s), 4),
                    '_utc': utc_s,
                    '_clip': src_id,
                    '_clip_t': float(t_s),
                    'camera': cam_key,
                    'lighting': light,
                    'card_id': det['card_id'],
                    'rotation_deg': det['rotation_deg'],
                    'confidence': det['confidence'],
                    'quick_de2000': det['quick_de2000'],
                    'passport_marks_score': det['passport_marks_score'],
                    'patches_srgb': np.round(det['patches_srgb'], 6).tolist(),
                    'patches_linear': np.round(det['patches_linear'], 6).tolist(),
                })

    observations = assign_presentation_ids(raw_observations)
    out_doc = {
        'schema_version': PROFILE_SCHEMA_VERSION,
        'scanned_files': len(files),
        'detected_frames': len(observations),
        'presentations': len({o['shot_id'] for o in observations}),
        'unidentified_candidates': unidentified,
        'full_res_decode_failures': full_res_decode_failures,
        'observations': observations,
    }
    _write_json_atomic(a.out / 'observations.json', out_doc, require_private=True, label='--out')
    print(json.dumps({
        'scanned_files': len(files),
        'detected_frames': len(observations),
        'presentations': out_doc['presentations'],
        'full_res_decode_failures': full_res_decode_failures,
        'cards': sorted({o['card_id'] for o in observations}),
        'out': str(a.out / 'observations.json'),
    }, indent=2))
    return 0


def _cmd_fit(a: argparse.Namespace) -> int:
    _validate_lut_size(a.lut_size)
    if not (math.isfinite(a.holdout_frac) and 0.0 < a.holdout_frac <= 0.5):
        raise ValueError('--holdout-frac must be a finite number in (0, 0.5]')
    cards = dict(CARDS)
    if a.reference_file:
        custom = load_reference_file(a.reference_file, base_card=a.card or 'passport-video-2019')
        cards[custom['id']] = custom
    obs = merge_observation_files(a.observations)
    if not obs:
        sys.exit('no card observations found')
    store = fit_profiles(
        obs,
        cards=cards,
        mode=a.mode,
        fit_tone=not a.no_tone_curve,
        lut_size=a.lut_size,
        holdout_frac=a.holdout_frac,
        allow_nominal_default=a.allow_nominal_default,
        allow_default_active=not a.no_default_active,
        note=a.note,
    )
    write_json(a.out, store)

    print('Camera    Lighting  Card                 Ref       Frames  Holdout  DE00 before -> after (in-gamut)')
    print('--------  --------  -------------------  --------  ------  -------  ---------------------------------')
    for cam, centry in store['profiles'].items():
        for light, prof in centry['lighting'].items():
            tr = prof['train_error_de2000']
            ho = prof['holdout_error_de2000']
            ref_tag = 'verified' if prof.get('verified_reference') else 'nominal'
            if ho:
                de_str = f"{ho['before']['mean']:.2f} -> {ho['after']['mean']:.2f} ({ho['after_in_gamut']['mean']:.2f}, max {ho['after']['max']:.2f})"
                ho_n = str(ho['frames'])
            else:
                de_str = f"{tr['before']['mean']:.2f} -> {tr['after']['mean']:.2f} (train only; 1 shot)"
                ho_n = '0'
            print(f"{cam:8s}  {light:8s}  {prof['card_id']:19s}  {ref_tag:8s}  {prof['frames_total']:6d}  {ho_n:7s}  {de_str}")
    if a.export_cube_dir:
        assert_private_out_path(a.export_cube_dir, '--export-cube-dir')
        for cam, centry in store['profiles'].items():
            for light, prof in centry['lighting'].items():
                if prof.get('mode') == 'lut3d':
                    lut = np.asarray(prof['lut3d'], dtype=np.float64)
                else:
                    lut = build_lut3d(
                        np.asarray(prof['tone_curve_knots']),
                        np.asarray(prof['wb_gains']),
                        np.asarray(prof['matrix_3x3']),
                        size=a.lut_size,
                    )
                export_cube_lut(a.export_cube_dir / f'{cam}-{light}.cube', lut, title=f'{cam} {light}')
    return 0


def _cmd_apply(a: argparse.Namespace) -> int:
    assert_private_out_path(a.out, '--out')
    res = correct_still_file(
        a.input,
        a.out,
        camera=a.camera,
        lighting=a.lighting,
        halifax=a.halifax,
        clip_name=a.input.name,
        profile_path=a.profile,
        enabled=True,
    )
    if a.before_after:
        assert_private_out_path(a.before_after, '--before-after')
        with Image.open(a.input) as im0, Image.open(a.out) as im1:
            make_before_after_pair(
                np.asarray(im0.convert('RGB'), dtype=np.uint8),
                np.asarray(im1.convert('RGB'), dtype=np.uint8),
                a.before_after,
            )
    print(json.dumps(res, indent=2))
    return 0


def _cmd_focus(a: argparse.Namespace) -> int:
    rows = []
    for p in a.frames:
        with Image.open(p) as im:
            rgb = np.asarray(im.convert('RGB'), dtype=np.uint8)
        m = measure_focus_target_sharpness(rgb)
        m['frame'] = p.name
        rows.append(m)
    summary = {
        'camera': resolve_camera_key(a.camera),
        'frames': len(rows),
        'median_laplacian_var': round(float(np.median([r['laplacian_var'] for r in rows])), 6) if rows else None,
        'median_tenengrad': round(float(np.median([r['tenengrad'] for r in rows])), 6) if rows else None,
        'median_high_freq_ratio': round(float(np.median([r['high_freq_ratio'] for r in rows])), 6) if rows else None,
        'rows': rows,
    }
    print(json.dumps(summary, indent=2))
    return 0


def _cmd_info(a: argparse.Namespace) -> int:
    store = load_profiles(a.profile)
    summary = {
        'profile_path': str(a.profile),
        'fitted': bool(store.get('fitted')),
        'default_active': bool(store.get('default_active')),
        'mode': store.get('mode'),
        'fitted_at_halifax': store.get('fitted_at_halifax'),
        'cameras': {
            cam: {
                'default_lighting': ce.get('default_lighting'),
                'lighting': sorted((ce.get('lighting') or {}).keys()),
                'frames_total': ce.get('frames_total', 0),
            }
            for cam, ce in (store.get('profiles') or {}).items()
        },
    }
    print(json.dumps(summary, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)

    sp = sub.add_parser('scan', help='scan clips or still frames for colour-card shots')
    sp.add_argument('inputs', nargs='+', type=Path, help='video clips, still images, or day folders')
    sp.add_argument('--camera', required=True, help='camera name: garmin, piqo-fh, piqo-fl, or piqo-side')
    sp.add_argument('--out', required=True, type=Path, help='private output folder (under data/ or outside repo)')
    sp.add_argument('--lighting', default='auto', choices=('auto', *LIGHTING_GROUPS))
    sp.add_argument('--card', choices=sorted(CARDS), help='restrict detection to one card model')
    sp.add_argument('--reference-file', type=Path, help='custom JSON or CGATS Lab reference file')
    sp.add_argument('--fps', type=float, default=1.0, help='video sampling rate (default 1.0 fps)')
    sp.add_argument('--max-speed-kmh', type=float, default=5.0, help='GPS speed ceiling for stopped segments')
    sp.add_argument('--all-frames', action='store_true', help='scan entire clip instead of GPS-stopped windows')
    sp.add_argument('--min-confidence', type=float, default=0.55)
    sp.set_defaults(func=_cmd_scan)

    fp = sub.add_parser('fit', help='fit per-camera colour profiles from scanned card observations')
    fp.add_argument('observations', nargs='+', type=Path, help='observations.json files from scan')
    fp.add_argument('--out', type=Path, default=DEFAULT_PROFILE_PATH, help='output profile JSON path')
    fp.add_argument('--mode', default='matrix', choices=('matrix', 'lut3d'))
    fp.add_argument('--lut-size', type=int, default=17, help='3D LUT grid size, 5..33 (default 17)')
    fp.add_argument('--no-tone-curve', action='store_true', help='fit WB + 3x3 matrix only (skip 1D tone curve)')
    fp.add_argument('--holdout-frac', type=float, default=0.25, help='held-out presentation fraction in (0, 0.5]')
    fp.add_argument('--card', choices=sorted(CARDS))
    fp.add_argument('--reference-file', type=Path, help='custom JSON or CGATS Lab reference file')
    fp.add_argument('--allow-nominal-default', action='store_true',
                    help='allow unverified nominal reference tables to activate auto-default correction')
    fp.add_argument('--no-default-active', action='store_true',
                    help='save fitted profiles with default_active=false (diagnostic fit only)')
    fp.add_argument('--note', help='optional plain-language public note stored in the profile JSON')
    fp.add_argument('--export-cube-dir', type=Path, help='optional private folder to write .cube 3D LUTs')
    fp.set_defaults(func=_cmd_fit)

    ap_apply = sub.add_parser('apply', help='apply fitted colour correction to one still image')
    ap_apply.add_argument('--camera', required=True)
    ap_apply.add_argument('--in', dest='input', required=True, type=Path)
    ap_apply.add_argument('--out', required=True, type=Path)
    ap_apply.add_argument('--lighting', default='auto', choices=('auto', *LIGHTING_GROUPS))
    ap_apply.add_argument('--halifax', help='Halifax timestamp for auto lighting selection')
    ap_apply.add_argument('--profile', type=Path, default=DEFAULT_PROFILE_PATH)
    ap_apply.add_argument('--before-after', type=Path, help='optional private path for side-by-side pair')
    ap_apply.set_defaults(func=_cmd_apply)

    ap_focus = sub.add_parser('focus', help='measure blur/sharpness on Passport Video focus-target stills')
    ap_focus.add_argument('--camera', required=True)
    ap_focus.add_argument('frames', nargs='+', type=Path)
    ap_focus.set_defaults(func=_cmd_focus)

    ap_info = sub.add_parser('info', help='print fitted profile summary')
    ap_info.add_argument('--profile', type=Path, default=DEFAULT_PROFILE_PATH)
    ap_info.set_defaults(func=_cmd_info)

    args = ap.parse_args(argv)
    try:
        return int(args.func(args))
    except ValueError as exc:
        ap.error(str(exc))
        return 2
    except RuntimeError as exc:
        print(f'error: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
