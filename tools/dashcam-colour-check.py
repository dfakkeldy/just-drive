#!/usr/bin/env python3
"""Synthetic-fixture checks for tools/dashcam_colour.py. No private footage, no network."""
import importlib.util
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('dashcam_colour', ROOT / 'tools' / 'dashcam_colour.py')
dc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dc)

FAILS: list[str] = []


def check(name: str, ok: bool, detail: str = '') -> None:
    print(('PASS ' if ok else 'FAIL ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        FAILS.append(name)


def near(a: float, b: float, tol: float) -> bool:
    return abs(float(a) - float(b)) <= tol


# ---------- Synthetic camera distortion & card rendering helpers ----------

def apply_synthetic_camera(lin_rgb: np.ndarray, *, wb_cast, ccm, gamma: float, black_lift: float,
                           s_strength: float, white_roll: float = 0.96, exposure: float = 1.0) -> np.ndarray:
    """Simulate a realistic dash cam ISP in linear light: crosstalk -> WB cast -> exposure -> S-curve + black lift."""
    x = np.asarray(lin_rgb, dtype=np.float64) * float(exposure)
    x = (x @ np.asarray(ccm, dtype=np.float64).T) * np.asarray(wb_cast, dtype=np.float64)
    x = np.clip(x, 0.0, 1.4)
    u = x / (1.0 + 0.12 * np.maximum(x - 0.8, 0.0))
    u = np.clip(u, 0.0, 1.0)
    u = np.power(u, gamma)
    u = u + s_strength * u * (1.0 - u) * (u - 0.5)
    u = black_lift + (white_roll - black_lift) * np.clip(u, 0.0, 1.0)
    return np.clip(u, 0.0, 1.0)


def render_card_from_srgb_grid(srgb_grid: np.ndarray, *, rot_deg: int = 0, card_w: int = 240, card_h: int = 360,
                               add_passport_marks: bool = False) -> np.ndarray:
    """Render an sRGB [0, 1] synthetic card from any (rows, cols, 3) grid on a matte black frame."""
    rows, cols = srgb_grid.shape[:2]
    img = np.full((card_h, card_w, 3), 0.035, dtype=np.float64)
    margin_x = int(round(card_w * 0.08))
    margin_top = int(round(card_h * (0.11 if add_passport_marks else 0.07)))
    margin_bot = int(round(card_h * 0.07))
    grid_w = card_w - 2 * margin_x
    grid_h = card_h - margin_top - margin_bot
    cw = grid_w / cols
    ch = grid_h / rows
    pad_x = max(2, int(round(cw * 0.11)))
    pad_y = max(2, int(round(ch * 0.11)))

    for r in range(rows):
        for c in range(cols):
            x0 = margin_x + int(round(c * cw)) + pad_x
            x1 = margin_x + int(round((c + 1) * cw)) - pad_x
            y0 = margin_top + int(round(r * ch)) + pad_y
            y1 = margin_top + int(round((r + 1) * ch)) - pad_y
            img[y0:y1, x0:x1] = srgb_grid[r, c]

    if add_passport_marks:
        m = 10
        img[4:7, 4:4 + m] = 0.88
        img[4:4 + m, 4:7] = 0.88
        img[4:7, card_w - 4 - m:card_w - 4] = 0.88
        img[4:4 + m, card_w - 7:card_w - 4] = 0.88
        img[card_h - 7:card_h - 4, 4:4 + m] = 0.88
        img[card_h - 4 - m:card_h - 4, 4:7] = 0.88
        img[card_h - 7:card_h - 4, card_w - 4 - m:card_w - 4] = 0.88
        img[card_h - 4 - m:card_h - 4, card_w - 7:card_w - 4] = 0.88
        img[14:19, card_w // 4:card_w * 3 // 4:3] = 0.72

    if rot_deg == 90:
        img = np.rot90(img, k=-1)
    elif rot_deg == 180:
        img = np.rot90(img, k=2)
    elif rot_deg == 270:
        img = np.rot90(img, k=1)
    return img


def render_card_bitmap(card_id: str, *, rot_deg: int = 0, card_w: int = 240, card_h: int = 360,
                       add_passport_marks: bool = True) -> np.ndarray:
    card = dc.CARDS[card_id]
    grid = card['srgb'].reshape(card['rows'], card['cols'], 3)
    return render_card_from_srgb_grid(
        grid, rot_deg=rot_deg, card_w=card_w, card_h=card_h,
        add_passport_marks=(card_id == 'passport-video-2019' and add_passport_marks),
    )


def composite_card_in_scene(
    card_srgb: np.ndarray,
    *,
    scene_w: int = 640,
    scene_h: int = 420,
    dst_quad: np.ndarray,
    bg_mode: str = 'outdoor',
    camera_fn=None,
    noise_std: float = 0.008,
    seed: int = 7,
) -> np.ndarray:
    """Project a synthetic card into a cluttered or dark scene, apply camera distortion + noise."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:scene_h, 0:scene_w]
    if bg_mode == 'outdoor':
        sky = np.stack([
            0.55 + 0.18 * (1.0 - yy / scene_h),
            0.66 + 0.14 * (1.0 - yy / scene_h),
            0.80 + 0.10 * (1.0 - yy / scene_h),
        ], axis=-1)
        ground = np.stack([
            0.34 + 0.08 * np.sin(xx / 29.0),
            0.40 + 0.09 * np.cos(yy / 23.0),
            0.32 + 0.06 * np.sin((xx + yy) / 41.0),
        ], axis=-1)
        scene = np.where((yy < scene_h * 0.45)[..., None], sky, ground)
    else:
        scene = np.full((scene_h, scene_w, 3), 0.045, dtype=np.float64)
        scene += 0.015 * np.sin(xx / 45.0)[..., None]

    ch, cw = card_srgb.shape[:2]
    src_q = np.array([[0.0, 0.0], [cw - 1.0, 0.0], [cw - 1.0, ch - 1.0], [0.0, ch - 1.0]])
    H_inv = dc.compute_homography(dst_quad, src_q)
    denom = H_inv[2, 0] * xx + H_inv[2, 1] * yy + H_inv[2, 2]
    sx = (H_inv[0, 0] * xx + H_inv[0, 1] * yy + H_inv[0, 2]) / denom
    sy = (H_inv[1, 0] * xx + H_inv[1, 1] * yy + H_inv[1, 2]) / denom
    inside = (sx >= 0.0) & (sx <= cw - 1.0) & (sy >= 0.0) & (sy <= ch - 1.0)

    ix = np.clip(np.round(sx).astype(np.int32), 0, cw - 1)
    iy = np.clip(np.round(sy).astype(np.int32), 0, ch - 1)
    scene = np.where(inside[..., None], card_srgb[iy, ix], scene)

    lin = dc.srgb_to_linear(scene)
    if camera_fn is not None:
        lin = camera_fn(lin)
    srgb = dc.linear_to_srgb(lin)
    if noise_std > 0:
        srgb = np.clip(srgb + rng.normal(0.0, noise_std, size=srgb.shape), 0.0, 1.0)
    return np.clip(np.round(srgb * 255.0), 0, 255).astype(np.uint8)


# ---------- 1. Exact CIEDE2000 & colorimetry round-trip ----------

SHARMA_PAIRS = [
    ((50.0000,   2.6772, -79.7751), (50.0000,   0.0000, -82.7485), 2.0425),
    ((50.0000,   3.1571, -77.2803), (50.0000,   0.0000, -82.7485), 2.8615),
    ((50.0000,  -1.3802, -84.2814), (50.0000,   0.0000, -82.7485), 1.0000),
    ((50.0000,   0.0000,   0.0000), (50.0000,  -1.0000,   2.0000), 2.3669),
    ((50.0000,   2.5000,   0.0000), (73.0000,  25.0000, -18.0000), 27.1492),
    ((60.2574, -34.0099,  36.2677), (60.4626, -34.1751,  39.4387), 1.2644),
    (( 2.0776,   0.0795,  -1.1350), ( 0.9033,  -0.0636,  -0.5514), 0.9082),
]
check('CIEDE2000 matches Sharma et al. (2005) Table 1 pairs',
      all(near(dc.ciede2000(np.array(a), np.array(b)), exp, 2e-4) for a, b, exp in SHARMA_PAIRS))

test_srgb = np.array([[0.0, 0.0, 0.0], [0.02, 0.04, 0.06], [0.5, 0.25, 0.75], [1.0, 1.0, 1.0]])
rt_srgb = dc.linear_to_srgb(dc.lab_to_linear_srgb(dc.srgb_to_lab(test_srgb)))
check('sRGB <-> linear <-> XYZ(D50) <-> Lab round-trip exact', float(np.max(np.abs(rt_srgb - test_srgb))) < 1e-6)


# ---------- 2. Card catalogues, Datacolor transcription pins, custom reference sanitization & geometry ----------

for cid in ('passport-video-2019', 'spydercheckr-24', 'colorchecker-classic-2014'):
    c = dc.CARDS[cid]
    check(f'card {cid}: 24 finite patches', c['lab_d50'].shape == (24, 3) and bool(np.all(np.isfinite(c['lab_d50']))))

pv = dc.CARDS['passport-video-2019']
check('passport-video-2019 layout matches physical 2019 card (nominal, verified_reference=False)',
      pv['patch_names'][0] == 'Green' and pv['patch_names'][20] == 'Yellow'
      and pv['patch_names'][15] == 'High Gloss Black'
      and pv['patch_names'][19] == 'Shadow Grey 1'
      and pv['patch_names'][23] == 'Shadow Grey 2'
      and pv['verified_reference'] is False
      and len(pv['neutral_indices']) == 12
      and 70.0 < pv['lab_d50'][2, 0] < 76.0   # Row 3 70% IRE mid-grey top
      and 24.0 < pv['lab_d50'][22, 0] < 32.0  # Row 3 25% IRE mid-grey bottom
      and pv['lab_d50'][3, 0] > 94.0 and pv['lab_d50'][15, 0] < 6.0)

sc = dc.CARDS['spydercheckr-24']
sc_by_id = {pid: tuple(lab.tolist()) for pid, lab in zip(sc['patch_ids'], sc['lab_d50'])}
check('spydercheckr-24 matches Datacolor SpyderCheckr_Color_Data_V2 exact Lab pins',
      sc['verified_reference'] is True
      and sc['patch_ids'][:4] == ['6H', '6G', '6F', '6E']
      and sc_by_id['1F'] == (47.12, -32.52, -28.75)
      and sc_by_id['5F'] == (54.14, -40.76, 34.75)
      and sc_by_id['5G'] == (72.45, -23.57, 60.47)
      and sc_by_id['1H'] == (70.19, -31.85, 1.98)
      and sc_by_id['3H'] == (42.03, -15.78, 22.93))

# Finding #2 & #11: custom CGATS/JSON sanitize private filenames/strings + canonicalize 4x6 landscape geometry
with tempfile.TemporaryDirectory() as tmp:
    tdir = Path(tmp)
    cgats_path = tdir / '123-Main-St-John-Doe-Private.txt'
    lines = ['BEGIN_DATA_FORMAT', 'SAMPLE_ID SAMPLE_NAME LAB_L LAB_A LAB_B', 'END_DATA_FORMAT', 'BEGIN_DATA']
    for pid, name, lab in zip(pv['patch_ids'], pv['patch_names'], pv['lab_d50']):
        lines.append(f'{pid} Private_Civic_999_{name.replace(" ", "_")} {lab[0]:.3f} {lab[1]:.3f} {lab[2]:.3f}')
    lines.append('END_DATA')
    cgats_path.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    loaded_cgats = dc.load_reference_file(cgats_path)
    check('CGATS loader marks verified, strips filename/private labels, uses Lab SHA-256',
          loaded_cgats['verified_reference'] is True
          and loaded_cgats['reference_source'].startswith('custom-cgats:sha256:')
          and 'Main-St' not in json.dumps(loaded_cgats['reference_source'])
          and all('Civic' not in nm for nm in loaded_cgats['patch_names']))

    # Landscape 4x6 JSON with private metadata + independently labeled corners:
    # Build landscape 4x6 by rotating canonical 6x4 90 deg CW (rot90 k=-1), so loader's 90 deg CCW restores exact 6x4!
    pv_land_lab = np.rot90(pv['lab_d50'].reshape(6, 4, 3), k=-1).reshape(24, 3)
    json_land = tdir / 'Private_Owner_Video_Ref.json'
    json_land.write_text(json.dumps({
        'id': 'private-card-name',
        'title': 'Secret Street Name',
        'reference_source': '/Users/private/secret.cxf',
        'rows': 4,
        'cols': 6,
        'patches': [{'id': f'L{i}', 'name': f'SecretPatch{i}', 'lab_d50': lab.tolist()} for i, lab in enumerate(pv_land_lab)],
    }), encoding='utf-8')
    loaded_land = dc.load_reference_file(json_land, base_card='passport-video-2019')
    check('JSON 4x6 landscape reference canonicalizes to 6x4 portrait and strips private metadata',
          loaded_land['id'] == 'passport-video-2019'
          and loaded_land['verified_reference'] is True
          and 'Secret' not in json.dumps(loaded_land['patch_names'])
          and 'private' not in loaded_land['reference_source'].lower()
          and float(np.max(np.abs(loaded_land['lab_d50'] - pv['lab_d50']))) < 1e-6)

    # Unsupported geometry (3x8) and tab-delimited CGATS headers must be rejected
    bad_geom = tdir / 'bad_geom.json'
    bad_geom.write_text(json.dumps({
        'rows': 3, 'cols': 8,
        'patches': [{'lab_d50': [50.0, 0.0, 0.0]} for _ in range(24)],
    }), encoding='utf-8')
    bad_cgats = tdir / 'bad_cgats.txt'
    bad_cgats.write_text('\n'.join([
        'LGOROWLENGTH 8', 'BEGIN_DATA_FORMAT', 'LAB_L LAB_A LAB_B', 'END_DATA_FORMAT',
        'BEGIN_DATA', *(['50.0 0.0 0.0'] * 24), 'END_DATA',
    ]) + '\n', encoding='utf-8')
    bad_cgats_tab_row = tdir / 'bad_cgats_tab_row.txt'
    bad_cgats_tab_row.write_text('\n'.join([
        'LGOROWLENGTH\t8', 'BEGIN_DATA_FORMAT', 'LAB_L\tLAB_A\tLAB_B', 'END_DATA_FORMAT',
        'BEGIN_DATA', *(['50.0\t0.0\t0.0'] * 24), 'END_DATA',
    ]) + '\n', encoding='utf-8')
    bad_cgats_tab_sets = tdir / 'bad_cgats_tab_sets.txt'
    bad_cgats_tab_sets.write_text('\n'.join([
        'NUMBER_OF_SETS\t23', 'BEGIN_DATA_FORMAT', 'LAB_L\tLAB_A\tLAB_B', 'END_DATA_FORMAT',
        'BEGIN_DATA', *(['50.0\t0.0\t0.0'] * 24), 'END_DATA',
    ]) + '\n', encoding='utf-8')
    geom_rejected = True
    for bad_p in (bad_geom, bad_cgats, bad_cgats_tab_row, bad_cgats_tab_sets):
        try:
            dc.load_reference_file(bad_p)
            geom_rejected = False
        except ValueError:
            pass
    check('rejects unsupported custom reference geometry in JSON (3x8) and space/tab CGATS headers', geom_rejected)


# ---------- 3. Synthetic card detection, independent X-Rite landscape fixture, corner marks, distractors ----------

garmin_cast = lambda lin: apply_synthetic_camera(
    lin,
    wb_cast=[1.16, 1.03, 0.72],
    ccm=[[0.92, 0.10, -0.02], [-0.04, 0.96, 0.08], [0.02, -0.06, 1.04]],
    gamma=0.86, black_lift=0.045, s_strength=0.45, white_roll=0.94,
)

# Finding #6: independent manufacturer-layout landscape 4x6 fixture (NOT reading dc.CARDS!)
# Directly from X-Rite Quick Start Guide MSCCPPVPR photo (Row 1: Y,R,M,B,C,G; Row 2: dark->light skin;
# Row 3: 25%..70% mid grey; Row 4: glossy black, 2 dark greys, 2 light greys, white)
indep_land_srgb = np.array([
    # Row 1: Yellow, Red, Magenta, Blue, Cyan, Green
    [[0.89, 0.76, 0.08], [0.70, 0.18, 0.21], [0.72, 0.27, 0.56], [0.16, 0.25, 0.62], [0.08, 0.54, 0.66], [0.22, 0.58, 0.28]],
    # Row 2: Skin tones darkest -> lightest
    [[0.36, 0.24, 0.19], [0.48, 0.32, 0.24], [0.58, 0.41, 0.31], [0.69, 0.50, 0.39], [0.77, 0.60, 0.49], [0.85, 0.71, 0.61]],
    # Row 3: Middle grey ramp 25% -> 70% IRE
    [[0.25, 0.25, 0.25], [0.34, 0.34, 0.34], [0.43, 0.43, 0.43], [0.52, 0.52, 0.52], [0.61, 0.61, 0.61], [0.70, 0.70, 0.70]],
    # Row 4: High-gloss black + 2 dark greys + 2 light greys + White
    [[0.05, 0.05, 0.05], [0.12, 0.12, 0.12], [0.20, 0.20, 0.20], [0.78, 0.78, 0.78], [0.86, 0.86, 0.86], [0.95, 0.95, 0.95]],
], dtype=np.float64)
indep_bmp = render_card_from_srgb_grid(indep_land_srgb, rot_deg=0, card_w=360, card_h=240, add_passport_marks=True)
indep_frame = composite_card_in_scene(
    indep_bmp, dst_quad=np.array([[132.0, 84.0], [504.0, 78.0], [512.0, 326.0], [126.0, 334.0]]),
    bg_mode='outdoor', camera_fn=garmin_cast, seed=19,
)
det_indep = dc.detect_card(indep_frame)
check('detects independently-constructed X-Rite Quick Start landscape fixture + corner marks',
      det_indep is not None and det_indep['card_id'] == 'passport-video-2019'
      and det_indep['rotation_deg'] == 90 and det_indep['passport_marks_score'] > 0.3,
      str(det_indep and {k: det_indep[k] for k in ('card_id', 'rotation_deg', 'confidence', 'passport_marks_score')}))

for rot in (0, 180):
    bmp = render_card_bitmap('passport-video-2019', rot_deg=rot)
    quad = np.array([[185.0, 52.0], [412.0, 66.0], [428.0, 368.0], [174.0, 354.0]])
    frame = composite_card_in_scene(bmp, dst_quad=quad, bg_mode='outdoor', camera_fn=garmin_cast, seed=10 + rot)
    det = dc.detect_card(frame)
    check(f'detect passport-video-2019 (rot={rot}, perspective tilt, strong cast)',
          det is not None and det['card_id'] == 'passport-video-2019' and det['rotation_deg'] == rot,
          str(det and {k: det[k] for k in ('card_id', 'rotation_deg', 'confidence', 'quick_de2000')}))

bmp_90 = render_card_bitmap('passport-video-2019', rot_deg=90)
quad_land = np.array([[130.0, 88.0], [505.0, 76.0], [516.0, 326.0], [122.0, 338.0]])
frame_dash = composite_card_in_scene(bmp_90, dst_quad=quad_land, bg_mode='dark', camera_fn=garmin_cast, seed=42)
det_dash = dc.detect_card(frame_dash)
check('detect passport-video-2019 on dark dashboard (rot=90, patch-blob path)',
      det_dash is not None and det_dash['card_id'] == 'passport-video-2019' and det_dash['rotation_deg'] == 90,
      str(det_dash and {k: det_dash[k] for k in ('card_id', 'rotation_deg', 'confidence', 'quick_de2000')}))

for rot in (0, 180):
    bmp_sc = render_card_bitmap('spydercheckr-24', rot_deg=rot)
    quad_sc = np.array([[190.0, 48.0], [415.0, 56.0], [420.0, 362.0], [182.0, 355.0]])
    frame_sc = composite_card_in_scene(bmp_sc, dst_quad=quad_sc, bg_mode='outdoor', camera_fn=garmin_cast, seed=70 + rot)
    det_sc = dc.detect_card(frame_sc)
    check(f'detect fallback spydercheckr-24 (rot={rot}, auto-identified)',
          det_sc is not None and det_sc['card_id'] == 'spydercheckr-24' and det_sc['rotation_deg'] == rot,
          str(det_sc and {k: det_sc[k] for k in ('card_id', 'rotation_deg', 'confidence', 'quick_de2000')}))

# Finding #7: independent physical X-Rite ColorChecker Classic 24 4x6 landscape fixture (Dark Skin top-left, White bottom-left)
classic_land_lab = np.array([
    [(37.54, 14.37, 14.92), (64.66, 19.27, 17.50), (49.32, -3.82, -22.54), (43.46, -12.74, 22.72), (54.94, 9.61, -24.79), (70.48, -32.26, -0.37)],
    [(62.73, 35.83, 56.50), (39.43, 10.75, -45.17), (50.57, 48.64, 16.67), (30.10, 22.54, -20.87), (71.77, -24.13, 58.19), (71.51, 18.24, 67.37)],
    [(28.37, 15.42, -49.80), (54.38, -39.72, 32.27), (42.43, 51.05, 28.62), (81.80, 2.67, 80.41), (50.63, 51.28, -14.12), (49.57, -29.71, -28.32)],
    [(95.19, -1.03, 2.93), (81.29, -0.57, 0.44), (66.89, -0.75, -0.06), (50.76, -0.13, 0.14), (35.63, -0.46, -0.48), (20.64, 0.07, -0.46)],
], dtype=np.float64)
classic_land_srgb = dc.linear_to_srgb(np.clip(dc.lab_to_linear_srgb(classic_land_lab), 0.0, 1.0))
classic_bmp = render_card_from_srgb_grid(classic_land_srgb, rot_deg=0, card_w=360, card_h=240, add_passport_marks=False)
classic_frame = composite_card_in_scene(
    classic_bmp, dst_quad=np.array([[132.0, 84.0], [504.0, 78.0], [512.0, 326.0], [126.0, 334.0]]),
    bg_mode='outdoor', camera_fn=garmin_cast, seed=91,
)
det_classic = dc.detect_card(classic_frame)
check('detects independent physical 4x6 ColorChecker Classic 2014 landscape layout (not mirrored)',
      det_classic is not None and det_classic['card_id'] == 'colorchecker-classic-2014' and det_classic['rotation_deg'] == 90,
      str(det_classic and {k: det_classic[k] for k in ('card_id', 'rotation_deg', 'confidence')}))

rng = np.random.default_rng(123)
blank = np.full((360, 640, 3), 120, dtype=np.uint8)
noise_img = rng.integers(0, 256, size=(360, 640, 3), dtype=np.uint8)
fake_grey = np.full((360, 240, 3), 10, dtype=np.uint8)
for r in range(6):
    for c in range(4):
        fake_grey[24 + r * 52:68 + r * 52, 20 + c * 50:62 + c * 50] = int(40 + r * 32)
check('rejects blank, random noise, and grey-only grid distractors',
      dc.detect_card(blank) is None and dc.detect_card(noise_img) is None and dc.detect_card(fake_grey) is None)


# ---------- 4. Per-camera x per-lighting fit, hold-out Delta E 2000, gamut-limited report, 3D LUT tiling ----------

CAMERA_SIMS = {
    'garmin': {
        'overcast': dict(wb_cast=[1.15, 1.04, 0.74], ccm=[[0.90, 0.12, -0.02], [-0.05, 0.96, 0.09], [0.02, -0.07, 1.05]], gamma=0.85, black_lift=0.04, s_strength=0.45),
        'sun':      dict(wb_cast=[1.08, 1.02, 0.82], ccm=[[0.92, 0.10, -0.02], [-0.04, 0.97, 0.07], [0.01, -0.05, 1.04]], gamma=0.92, black_lift=0.03, s_strength=0.55),
        'low-sun':  dict(wb_cast=[1.26, 1.00, 0.62], ccm=[[0.88, 0.14, -0.02], [-0.05, 0.95, 0.10], [0.03, -0.08, 1.05]], gamma=0.88, black_lift=0.05, s_strength=0.40),
    },
    'piqo-fh': {
        'overcast': dict(wb_cast=[0.78, 1.02, 1.22], ccm=[[1.04, -0.06, 0.02], [0.05, 0.93, 0.02], [-0.03, 0.11, 0.92]], gamma=1.12, black_lift=0.035, s_strength=0.60),
        'sun':      dict(wb_cast=[0.84, 1.01, 1.16], ccm=[[1.03, -0.05, 0.02], [0.04, 0.95, 0.01], [-0.02, 0.09, 0.93]], gamma=1.08, black_lift=0.025, s_strength=0.50),
        'low-sun':  dict(wb_cast=[0.90, 0.96, 1.15], ccm=[[1.02, -0.04, 0.02], [0.04, 0.94, 0.02], [-0.02, 0.08, 0.94]], gamma=1.15, black_lift=0.045, s_strength=0.50),
    },
    'piqo-fl': {
        'overcast': dict(wb_cast=[1.12, 0.84, 1.14], ccm=[[0.96, 0.06, -0.02], [0.06, 0.90, 0.04], [-0.04, 0.09, 0.95]], gamma=1.18, black_lift=0.05, s_strength=0.50),
        'sun':      dict(wb_cast=[1.08, 0.88, 1.10], ccm=[[0.97, 0.05, -0.02], [0.05, 0.92, 0.03], [-0.03, 0.07, 0.96]], gamma=1.10, black_lift=0.035, s_strength=0.45),
        'low-sun':  dict(wb_cast=[1.22, 0.86, 0.96], ccm=[[0.95, 0.07, -0.02], [0.05, 0.91, 0.04], [-0.02, 0.08, 0.94]], gamma=1.16, black_lift=0.055, s_strength=0.45),
    },
}

obs_all = []
rng_sim = np.random.default_rng(20261201)
for cam, lights in CAMERA_SIMS.items():
    for light, params in lights.items():
        for shot_i in range(6):
            exp_jitter = float(rng_sim.normal(1.0, 0.015))
            for fr_i in range(2):
                lin_meas = apply_synthetic_camera(pv['linear_srgb'], exposure=exp_jitter, **params)
                srgb_meas = np.clip(dc.linear_to_srgb(lin_meas) + rng_sim.normal(0.0, 0.003, size=lin_meas.shape), 0.0, 1.0)
                obs_all.append({
                    'shot_id': f'{cam}_{light}_shot{shot_i:02d}',
                    'camera': cam,
                    'lighting': light,
                    'card_id': 'passport-video-2019',
                    'patches_srgb': srgb_meas.tolist(),
                })

fitted_nominal = dc.fit_profiles(obs_all, mode='matrix', fit_tone=True, holdout_frac=0.25)
all_groups_ok = True
worst_holdout_mean = 0.0
for cam in dc.CAMERAS:
    for light in dc.LIGHTING_GROUPS:
        prof = fitted_nominal['profiles'][cam]['lighting'][light]
        ho = prof['holdout_error_de2000']
        before_m = ho['before']['mean']
        after_m = ho['after']['mean']
        worst_holdout_mean = max(worst_holdout_mean, after_m)
        ok_group = (
            ho['split_level'] == 'shot'
            and ho['frames'] >= 2
            and len(ho['per_patch']) == 24
            and before_m > 4.5
            and after_m < 2.2
            and after_m < before_m * 0.30
            and prof['verified_reference'] is False
            and prof['default_active'] is False
        )
        if not ok_group:
            all_groups_ok = False
check('all 3 cameras x 3 lighting groups: shot hold-out DE00 < 2.2 & nominal ref keeps default_active=False',
      all_groups_ok and fitted_nominal['default_active'] is False, f'worst hold-out DE00={worst_holdout_mean:.3f}')

# Exact unclipped noiseless recovery (< 0.75 DE00)
clean_params = dict(wb_cast=[0.98, 0.80, 0.55], ccm=[[0.90, 0.12, -0.02], [-0.04, 0.96, 0.08], [0.02, -0.07, 1.05]],
                    gamma=0.86, black_lift=0.04, s_strength=0.45, white_roll=0.95)
clean_obs = [
    {'shot_id': f'clean_{i}', 'camera': 'garmin', 'lighting': 'overcast',
     'card_id': 'passport-video-2019',
     'patches_linear': apply_synthetic_camera(pv['linear_srgb'], **clean_params).tolist()}
    for i in range(4)
]
clean_fit = dc.fit_group(clean_obs)
check('exact unclipped noiseless recovery: hold-out DE00 < 0.75',
      clean_fit['holdout_error_de2000']['after']['mean'] < 0.75
      and clean_fit['holdout_error_de2000']['before']['mean'] > 7.5,
      f"{clean_fit['holdout_error_de2000']['before']['mean']} -> {clean_fit['holdout_error_de2000']['after']['mean']}")

# SpyderCheckr 24 (verified reference) activates default_active=True and reports gamut-limited error (Finding #8)
sc_obs = []
for shot_i in range(5):
    lin_meas = apply_synthetic_camera(sc['linear_srgb'], **CAMERA_SIMS['piqo-fh']['overcast'])
    srgb_meas = np.clip(dc.linear_to_srgb(lin_meas) + rng_sim.normal(0.0, 0.003, size=lin_meas.shape), 0.0, 1.0)
    sc_obs.append({'shot_id': f'sc_shot{shot_i}', 'camera': 'piqo-fh', 'lighting': 'overcast',
                   'card_id': 'spydercheckr-24', 'patches_srgb': srgb_meas.tolist()})
fitted_verified = dc.fit_profiles(sc_obs)
sc_fit = fitted_verified['profiles']['piqo-fh']['lighting']['overcast']
cyan_row = next(r for r in sc_fit['holdout_error_de2000']['per_patch'] if r['id'] == '1F')
check('verified SpyderCheckr 24 sets default_active=True & reports lower in-gamut DE00 on clipped Cyan 1F',
      sc_fit['verified_reference'] is True and sc_fit['default_active'] is True
      and sc_fit['holdout_error_de2000']['after']['mean'] < 1.5
      and cyan_row['after_in_gamut_mean'] < cyan_row['after_mean'],
      f"after={sc_fit['holdout_error_de2000']['after']['mean']} cyan={cyan_row}")

# Ablation: tone curve beats matrix-only on S-curve + black lift
garmin_overcast = [o for o in obs_all if o['camera'] == 'garmin' and o['lighting'] == 'overcast']
with_tone = dc.fit_group(garmin_overcast, fit_tone=True)
without_tone = dc.fit_group(garmin_overcast, fit_tone=False)
check('ablation: fitting 1D tone curve beats matrix-only on S-curve + black lift',
      with_tone['holdout_error_de2000']['after']['mean'] < without_tone['holdout_error_de2000']['after']['mean'] * 0.5,
      f"with_tone={with_tone['holdout_error_de2000']['after']['mean']} vs no_tone={without_tone['holdout_error_de2000']['after']['mean']}")

tk = np.array(with_tone['tone_curve_knots'])
check('fitted 1D inverse tone curve is strictly monotone increasing', bool(np.all(np.diff(tk) > 0.0)))

# Finding #10: 3D LUT bounded tiling matches single-shot tetrahedral interpolation identically
lut_fit = dc.fit_group(garmin_overcast, mode='lut3d', lut_size=9)
lut_arr = np.asarray(lut_fit['lut3d'], dtype=np.float64)
test_pts = rng.uniform(0.0, 1.0, size=(31, 19, 3))
out_tiled = dc.apply_lut3d_linear(test_pts, lut_arr, tile_pixels=17)
out_full = dc.apply_lut3d_linear(test_pts, lut_arr, tile_pixels=100000)
check('3D LUT mode (tetrahedral) DE00 < 2.0 and bounded tiling matches single-shot identically',
      lut_fit['holdout_error_de2000']['after']['mean'] < 2.0
      and float(np.max(np.abs(out_tiled - out_full))) < 1e-12)


# ---------- 5. Finding #3 & #4: Presentation grouping, single-shot hold-out, and exact video frame sampling ----------

single_pres_dets = [
    {'_utc': 1000.0 + i, '_clip': 'clip_0001', '_clip_t': float(i), 'camera': 'garmin', 'lighting': 'overcast',
     'card_id': 'passport-video-2019', 'patches_linear': pv['linear_srgb'].tolist()}
    for i in range(4)
]
grouped_single = dc.assign_presentation_ids(single_pres_dets)
fit_single = dc.fit_group(grouped_single)
check('repeated samples 1 s apart share one presentation shot_id and report unavailable single-shot hold-out',
      len({d['shot_id'] for d in grouped_single}) == 1
      and fit_single['holdout_error_de2000'] is None
      and fit_single['holdout_status'] == 'unavailable_single_presentation',
      str((len({d['shot_id'] for d in grouped_single}), fit_single['holdout_status'])))

two_pres_dets = [
    {'_utc': 1000.0, '_clip': 'c1', '_clip_t': 59.0, 'camera': 'garmin', 'lighting': 'overcast',
     'card_id': 'passport-video-2019', 'patches_linear': pv['linear_srgb'].tolist()},
    {'_utc': 1002.0, '_clip': 'c2', '_clip_t': 1.0, 'camera': 'garmin', 'lighting': 'overcast',
     'card_id': 'passport-video-2019', 'patches_linear': pv['linear_srgb'].tolist()},
    {'_utc': 1030.0, '_clip': 'c2', '_clip_t': 29.0, 'camera': 'garmin', 'lighting': 'overcast',
     'card_id': 'passport-video-2019', 'patches_linear': pv['linear_srgb'].tolist()},
]
grouped_two = dc.assign_presentation_ids(two_pres_dets)
check('presentation grouping bridges clip boundaries within 8 s and splits after > 8 s gap',
      grouped_two[0]['shot_id'] == grouped_two[1]['shot_id']
      and grouped_two[2]['shot_id'] != grouped_two[0]['shot_id'])

pts_10fps = [i / 10.0 for i in range(20)]
sel_idx = dc.select_sample_frame_indices(pts_10fps, fps=2.0, windows=[(0.35, 1.15)])
check('select_sample_frame_indices picks exact frame indices inside stop window',
      sel_idx == [(4, 0.4), (9, 0.9)], str(sel_idx))

# Verify ffmpeg passthrough flag selection works across FFmpeg 4.x (-vsync 0) and 5.1+/9.x (-fps_mode passthrough)
with tempfile.TemporaryDirectory() as tmp:
    tdir = Path(tmp)
    ff_new = tdir / 'ffmpeg_new'
    ff_old = tdir / 'ffmpeg_old'
    ff_new.write_text(
        '#!/bin/sh\nprintf "  -fps_mode[:<stream_spec>]  set framerate mode for matching video streams\\n"\n',
        encoding='utf-8',
    )
    ff_old.write_text(
        '#!/bin/sh\nprintf "  -vsync              video sync method\\n"\n',
        encoding='utf-8',
    )
    os.chmod(ff_new, 0o755)
    os.chmod(ff_old, 0o755)
    check('ffmpeg passthrough selector picks -fps_mode passthrough for FFmpeg 5.1+/9.x and -vsync 0 for 4.x',
          dc._ffmpeg_passthrough_args(str(ff_new)) == ['-fps_mode', 'passthrough']
          and dc._ffmpeg_passthrough_args(str(ff_old)) == ['-vsync', '0'])

# If ffmpeg and ffprobe are present, verify video scan on a real 10 fps MP4 with one short card flash at frame 4
if shutil.which('ffmpeg') and shutil.which('ffprobe'):
    with tempfile.TemporaryDirectory() as tmp:
        tdir = Path(tmp)
        fdir = tdir / 'frames'
        fdir.mkdir()
        card_frame = composite_card_in_scene(
            render_card_bitmap('spydercheckr-24', rot_deg=0),
            dst_quad=np.array([[190.0, 48.0], [415.0, 56.0], [420.0, 362.0], [182.0, 355.0]]),
            bg_mode='outdoor', camera_fn=garmin_cast, seed=88,
        )
        for fi in range(10):
            img_f = card_frame if fi == 4 else blank
            Image.fromarray(img_f).save(fdir / f'f{fi:02d}.png')
        mp4 = tdir / 'flash.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-framerate', '10', '-i', str(fdir / 'f%02d.png'),
             '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', str(mp4)],
            check=True,
        )
        scan_v = tdir / 'scan_v'
        rc_v = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_v), str(mp4)])
        vdoc = json.loads((scan_v / 'observations.json').read_text(encoding='utf-8'))
        check('video regression: brief 1-frame card flash at frame 4 decodes same frame at full res',
              rc_v == 0 and vdoc['detected_frames'] == 1
              and vdoc['observations'][0]['card_id'] == 'spydercheckr-24'
              and vdoc['observations'][0]['frame_index'] == 4,
              str((vdoc.get('detected_frames'), vdoc.get('observations') and vdoc['observations'][0].get('frame_index'))))

        # Finding #3: multi-stream MP4 (card on v:0, higher-res blue blank on v:1) & 90 deg display rotation
        blue_blank = np.full((720, 960, 3), (20, 40, 220), dtype=np.uint8)
        Image.fromarray(blue_blank).save(tdir / 'blue.png')
        mp4_multi = tdir / 'multi.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-i', str(mp4), '-loop', '1', '-t', '1', '-r', '10',
             '-i', str(tdir / 'blue.png'), '-map', '0:v:0', '-map', '1:v:0',
             '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14',
             '-disposition:v:0', '0', '-disposition:v:1', 'default', str(mp4_multi)],
            check=True,
        )
        scan_m = tdir / 'scan_m'
        rc_m = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_m), str(mp4_multi)])
        mdoc = json.loads((scan_m / 'observations.json').read_text(encoding='utf-8'))
        check('video regression: -map 0:v:0 decodes probed stream v:0 even when v:1 is default/larger',
              rc_m == 0 and mdoc['detected_frames'] == 1 and mdoc['full_res_decode_failures'] == 0,
              str(mdoc.get('detected_frames')))

        mp4_rot = tdir / 'rot90.mp4'
        if '-display_rotation' in dc._ffmpeg_supported_options():
            rot_cmd = ['ffmpeg', '-v', 'error', '-y', '-display_rotation:v:0', '90', '-i', str(mp4), '-c', 'copy', str(mp4_rot)]
        else:
            rot_cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(mp4), '-c', 'copy', '-metadata:s:v:0', 'rotate=90', str(mp4_rot)]
        subprocess.run(rot_cmd, check=True)
        pr_rot = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', str(mp4_rot)],
            capture_output=True, text=True, check=True,
        )
        rot_streams = (json.loads(pr_rot.stdout or '{}')).get('streams') or []
        rot_side = rot_streams[0].get('side_data_list') or [] if rot_streams else []
        has_rot90 = any(abs(int(round(float(sd.get('rotation', 0))))) == 90 for sd in rot_side if 'rotation' in sd)
        scan_r = tdir / 'scan_r'
        rc_r = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_r), str(mp4_rot)])
        rdoc = json.loads((scan_r / 'observations.json').read_text(encoding='utf-8'))
        check('video regression: 90-deg display-rotated MP4 decodes coded dimensions consistently',
              has_rot90 and rc_r == 0 and rdoc['detected_frames'] == 1 and rdoc['full_res_decode_failures'] == 0,
              str((has_rot90, rdoc.get('detected_frames'))))

        # Failing ffmpeg subprocess during sampling must raise RuntimeError, not silently return 0 frames
        bad_bin = tdir / 'bad_bin'
        bad_bin.mkdir()
        bad_ff = bad_bin / 'ffmpeg'
        bad_ff.write_text('#!/bin/sh\necho "Unrecognized option" >&2\nexit 8\n', encoding='utf-8')
        os.chmod(bad_ff, 0o755)
        old_path = os.environ.get('PATH', '')
        os.environ['PATH'] = f'{bad_bin}:{old_path}'
        sampling_failed_loudly = False
        try:
            list(dc._sample_clip_exact_frames(mp4, fps=2.5))
        except RuntimeError as exc:
            sampling_failed_loudly = 'Unrecognized option' in str(exc)
        finally:
            os.environ['PATH'] = old_path
        check('video regression: non-zero ffmpeg exit during sampling raises RuntimeError', sampling_failed_loudly)

        # Truncated/short stdout from ffmpeg (exit 0) must raise RuntimeError rather than silently dropping frames
        short_bin = tdir / 'short_bin'
        short_bin.mkdir()
        short_ff = short_bin / 'ffmpeg'
        short_ff.write_text(
            '#!/bin/sh\nif [ "$1" = "-hide_banner" ]; then printf "  -fps_mode\\n"; exit 0; fi\nprintf "short"\n',
            encoding='utf-8',
        )
        os.chmod(short_ff, 0o755)
        os.environ['PATH'] = f'{short_bin}:{old_path}'
        short_failed_loudly = False
        try:
            list(dc._sample_clip_exact_frames(mp4, fps=2.5))
        except RuntimeError as exc:
            short_failed_loudly = 'byte mismatch' in str(exc)
        finally:
            os.environ['PATH'] = old_path
        check('video regression: unexpected byte count from ffmpeg raises RuntimeError', short_failed_loudly)

        # Stream-copy trimmed MP4 (-ss 0.35 -c copy): edit list drops pre-roll packets; decoded-frame timestamps align
        mp4_trim = tdir / 'trim.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-ss', '0.35', '-i', str(mp4), '-c', 'copy', str(mp4_trim)],
            check=True,
        )
        scan_t = tdir / 'scan_t'
        rc_t = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_t), str(mp4_trim)])
        tdoc = json.loads((scan_t / 'observations.json').read_text(encoding='utf-8')) if (scan_t / 'observations.json').exists() else {}
        check('video regression: stream-copy trimmed MP4 uses decoded-frame timestamps and finds card',
              rc_t == 0 and tdoc.get('detected_frames') == 1
              and tdoc['observations'][0]['card_id'] == 'spydercheckr-24'
              and tdoc['observations'][0]['frame_index'] == 0
              and tdoc['observations'][0]['clip_pts_s'] == 0.0
              and tdoc.get('full_res_decode_failures') == 0,
              str((rc_t, tdoc.get('detected_frames'), tdoc.get('observations'))))

        # Corrupt MP4 probe error must fail scan (exit 1), while valid audio-only MP4 (no video stream) exits 0
        mp4_bad = tdir / 'corrupt.mp4'
        mp4_bad.write_bytes(b'not a valid mp4 container')
        scan_bad = tdir / 'scan_bad'
        rc_bad = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_bad), str(mp4_bad)])
        mp4_audio = tdir / 'audio_only.mp4'
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', '0.5', '-c:a', 'aac', str(mp4_audio)],
            check=True,
        )
        scan_aud = tdir / 'scan_aud'
        rc_aud = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_aud), str(mp4_audio)])
        aud_doc = json.loads((scan_aud / 'observations.json').read_text(encoding='utf-8')) if (scan_aud / 'observations.json').exists() else {}
        check('video regression: corrupt MP4 fails probe (exit 1) while audio-only MP4 exits 0 with 0 detections',
              rc_bad == 1 and not (scan_bad / 'observations.json').exists()
              and rc_aud == 0 and aud_doc.get('detected_frames') == 0,
              str((rc_bad, rc_aud, aud_doc.get('detected_frames'))))

        # Intact MP4 headers with zeroed mdat payload: ffprobe exits 0 with NAL errors on stderr -> must fail scan (exit 1)
        mp4_zmdat = tdir / 'zero_mdat.mp4'
        zdata = bytearray(mp4.read_bytes())
        pos = 0
        zeroed_mdat = False
        while pos + 8 <= len(zdata):
            box_size = int.from_bytes(zdata[pos:pos + 4], 'big')
            box_type = zdata[pos + 4:pos + 8]
            hdr = 8
            if box_size == 1 and pos + 16 <= len(zdata):
                box_size = int.from_bytes(zdata[pos + 8:pos + 16], 'big')
                hdr = 16
            elif box_size == 0:
                box_size = len(zdata) - pos
            if box_size < hdr:
                break
            if box_type == b'mdat':
                zdata[pos + hdr:pos + box_size] = b'\x00' * (box_size - hdr)
                zeroed_mdat = True
                break
            pos += box_size
        mp4_zmdat.write_bytes(zdata)
        scan_zmdat = tdir / 'scan_zmdat'
        rc_zmdat = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_zmdat), str(mp4_zmdat)])
        check('video regression: corrupt video payload (zeroed mdat) surfaces ffprobe error and exits 1',
              zeroed_mdat and rc_zmdat == 1 and not (scan_zmdat / 'observations.json').exists(),
              str((zeroed_mdat, rc_zmdat)))

        # Late-packet corruption: metadata probe stays clean, frame probe exits 0 with stderr diagnostic, scan exits 1
        pkt_info = json.loads(subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pos,size', '-of', 'json', str(mp4)],
            capture_output=True, text=True, check=True,
        ).stdout)['packets']
        last_pkt = pkt_info[-1]
        late_bytes = bytearray(mp4.read_bytes())
        lp0, lsz = int(last_pkt['pos']), int(last_pkt['size'])
        late_bytes[lp0:lp0 + lsz] = b'\x00' * lsz
        mp4_late = tdir / 'late_corrupt.mp4'
        mp4_late.write_bytes(late_bytes)
        pr_late_meta = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0',
             '-show_entries', 'stream=width,height,start_time:format=start_time', '-of', 'json', str(mp4_late)],
            capture_output=True, text=True,
        )
        pr_late_frames = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'v:0',
             '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'csv=p=0', str(mp4_late)],
            capture_output=True, text=True,
        )
        scan_late = tdir / 'scan_late'
        import contextlib, io
        err_buf = io.StringIO()
        with contextlib.redirect_stderr(err_buf):
            rc_late = dc.main(['scan', '--camera', 'garmin', '--all-frames', '--fps', '2.5', '--out', str(scan_late), str(mp4_late)])
        late_err_text = err_buf.getvalue()
        fr_diag_first = (pr_late_frames.stderr or '').strip().splitlines()[0] if (pr_late_frames.stderr or '').strip() else ''
        fr_diag_msg = fr_diag_first.split('] ', 1)[-1] if '] ' in fr_diag_first else fr_diag_first
        check('video regression: late-packet corruption keeps metadata probe clean and surfaces frame-probe error',
              pr_late_meta.returncode == 0 and not (pr_late_meta.stderr or '').strip()
              and pr_late_frames.returncode == 0 and bool(fr_diag_msg)
              and rc_late == 1 and not (scan_late / 'observations.json').exists()
              and 'ffprobe frame probe failed' in late_err_text and fr_diag_msg in late_err_text,
              str((pr_late_meta.returncode, pr_late_meta.stderr.strip(), pr_late_frames.returncode, fr_diag_msg, rc_late, late_err_text[:200])))

        # Non-monotonic timestamps in a stop window (frame 3 blank at 0.5s, frame 4 card at 0.4s):
        # full-res extraction must use decoded index rather than -ss (which would return frame 3)
        nm_dir = tdir / 'nm_frames'
        nm_dir.mkdir()
        blank_card_size = np.full_like(card_frame, 120)
        for fi in range(6):
            Image.fromarray(card_frame if fi == 4 else blank_card_size).save(nm_dir / f'f{fi:02d}.png')
        mov_nm = tdir / 'nonmono.mov'
        sync_args = dc._ffmpeg_passthrough_args()
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-framerate', '10', '-i', str(nm_dir / 'f%02d.png'),
             '-vf', "setpts='if(eq(N,3),0.50/TB,if(eq(N,4),0.40/TB,N*0.1/TB))'",
             *sync_args, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14',
             '-video_track_timescale', '1000', str(mov_nm)],
            check=True,
        )
        sampled_nm = list(dc._sample_clip_exact_frames(mov_nm, fps=2.5, windows=[(0.35, 0.45)]))
        nm_ok = False
        if len(sampled_nm) == 1:
            nm_idx, nm_t, nm_low, nm_w, nm_h, nm_pts, nm_off = sampled_nm[0]
            nm_full = dc._decode_exact_frame(mov_nm, nm_pts, nm_idx, nm_off, nm_w, nm_h)
            nm_det_low = dc.detect_card(nm_low)
            nm_det_full = dc.detect_card(nm_full) if nm_full is not None else None
            nm_ok = (
                nm_idx == 4 and near(nm_t, 0.4, 1e-3)
                and not dc._timestamps_strictly_monotonic(nm_pts)
                and nm_det_low is not None and nm_det_low['card_id'] == 'spydercheckr-24'
                and nm_det_full is not None and nm_det_full['card_id'] == 'spydercheckr-24'
            )
        check('video regression: non-monotonic MOV in stop window decodes exact frame 4 via decoded index',
              nm_ok, str([(s[0], s[1], s[5]) for s in sampled_nm]))


# ---------- 6. Finding #4 & #7: Per-observation validation & invalid parameter rejection ----------

valid_sc_obs = {'shot_id': 'good_shot', 'camera': 'garmin', 'lighting': 'overcast',
                'card_id': 'spydercheckr-24', 'patches_linear': sc['linear_srgb'].tolist()}
zero_sc_obs = {'shot_id': 'bad_shot', 'camera': 'garmin', 'lighting': 'overcast',
               'card_id': 'spydercheckr-24', 'patches_linear': np.zeros((24, 3)).tolist()}
for bad_name, bad_fn in (
    ('all-zero 24 patches', lambda: dc.fit_group([zero_sc_obs])),
    ('all-zero train shot paired with valid holdout shot', lambda: dc.fit_group([zero_sc_obs, valid_sc_obs])),
    ('out-of-range sRGB (-0.5 / 2.0)', lambda: dc.fit_group([
        {'shot_id': 'oor', 'camera': 'garmin', 'lighting': 'overcast', 'card_id': 'spydercheckr-24',
         'patches_srgb': (sc['srgb'] * 2.5 - 0.5).tolist()},
    ])),
    ('flat grey monochrome patches', lambda: dc.fit_group([{'shot_id': 'm', 'camera': 'garmin', 'lighting': 'overcast',
                                                            'card_id': 'spydercheckr-24',
                                                            'patches_linear': np.repeat(np.linspace(0.05, 0.9, 24)[:, None], 3, axis=1).tolist()}])),
    ('severely saturated observation (44/72 clipped channels) paired with valid shot', lambda: dc.fit_group([
        {'shot_id': 'sat', 'camera': 'garmin', 'lighting': 'overcast', 'card_id': 'spydercheckr-24',
         'patches_linear': np.where(np.arange(72).reshape(24, 3) < 44, 1.0, sc['linear_srgb']).tolist()},
        {'shot_id': 'ok', 'camera': 'garmin', 'lighting': 'overcast', 'card_id': 'spydercheckr-24',
         'patches_linear': sc['linear_srgb'].tolist()},
    ])),
    ('lut_size=1', lambda: dc.fit_group(garmin_overcast, mode='lut3d', lut_size=1)),
    ('holdout_frac=0.9', lambda: dc.fit_group(garmin_overcast, holdout_frac=0.9)),
    ('non-finite fps=nan', lambda: dc.select_sample_frame_indices([0.0, 1.0], fps=float('nan'))),
    ('non-finite fps=inf', lambda: dc.select_sample_frame_indices([0.0, 1.0], fps=float('inf'))),
):
    try:
        bad_fn()
        check(f'rejects degenerate/invalid input: {bad_name}', False)
    except ValueError:
        check(f'rejects degenerate/invalid input: {bad_name}', True)


# ---------- 7. Pixel-level image correction & end-to-end CLI ----------

prof_g = fitted_nominal['profiles']['garmin']['lighting']['overcast']
card_clean = render_card_bitmap('passport-video-2019', rot_deg=0, card_w=160, card_h=240, add_passport_marks=False)
card_dist_lin = apply_synthetic_camera(dc.srgb_to_linear(card_clean), **CAMERA_SIMS['garmin']['overcast'])
card_dist_u8 = np.clip(np.round(dc.linear_to_srgb(card_dist_lin) * 255.0), 0, 255).astype(np.uint8)
corr_u8 = dc.correct_image(card_dist_u8, prof_g)
corr_ref_u8 = np.clip(np.round(dc.apply_profile_srgb(card_dist_u8 / 255.0, prof_g) * 255.0), 0, 255).astype(np.uint8)
check('fast uint8 image LUT matches exact float64 path within 1 code value',
      int(np.max(np.abs(corr_u8.astype(np.int32) - corr_ref_u8.astype(np.int32)))) <= 1)

det_after = dc.detect_card(corr_u8, expected_card='passport-video-2019')
de_img = float(np.mean(dc.ciede2000(dc.srgb_to_lab(det_after['patches_srgb']), pv['lab_d50']))) if det_after else 99.0
check('corrected synthetic card image recovers true patch colours (mean DE00 < 2.0)', de_img < 2.0, f'DE00={de_img:.3f}')

with tempfile.TemporaryDirectory() as tmp:
    tdir = Path(tmp)
    shots_dir = tdir / 'shots'
    shots_dir.mkdir()
    for i in range(4):
        bmp = render_card_bitmap('spydercheckr-24', rot_deg=0)
        q = np.array([[180.0 + i * 4, 48.0], [412.0 + i * 4, 58.0], [420.0 + i * 4, 360.0], [174.0 + i * 4, 352.0]])
        fr = composite_card_in_scene(bmp, dst_quad=q, bg_mode='outdoor', camera_fn=garmin_cast, seed=200 + i)
        Image.fromarray(fr).save(shots_dir / f'shot_{i:02d}.png')

    scan_out = tdir / 'scan'
    rc_scan = dc.main(['scan', '--camera', 'garmin', '--lighting', 'overcast', '--out', str(scan_out), str(shots_dir)])
    obs_file = scan_out / 'observations.json'
    obs_doc = json.loads(obs_file.read_text(encoding='utf-8')) if obs_file.exists() else {}
    check('CLI scan detects all 4 synthetic card PNGs', rc_scan == 0 and obs_doc.get('detected_frames') == 4)

    prof_file = tdir / 'profiles.json'
    cube_dir = tdir / 'cubes'
    rc_fit = dc.main(['fit', '--out', str(prof_file), '--export-cube-dir', str(cube_dir), '--lut-size', '9', str(obs_file)])
    prof_text = prof_file.read_text(encoding='utf-8') if prof_file.exists() else ''
    prof_doc = json.loads(prof_text) if prof_text else {}
    check('CLI fit writes verified profile JSON and .cube LUT',
          rc_fit == 0 and prof_doc.get('fitted') is True and prof_doc.get('default_active') is True
          and (cube_dir / 'garmin-overcast.cube').is_file())
    check('fitted profile JSON contains zero private paths or shot IDs',
          'shot_00' not in prof_text and str(tdir) not in prof_text and 'lat' not in prof_text and 'lon' not in prof_text)

    out_still = tdir / 'corrected.jpg'
    pair_file = tdir / 'before_after.png'
    rc_apply = dc.main([
        'apply', '--camera', 'garmin', '--lighting', 'overcast',
        '--profile', str(prof_file),
        '--in', str(shots_dir / 'shot_00.png'),
        '--out', str(out_still),
        '--before-after', str(pair_file),
    ])
    with Image.open(pair_file) as pim:
        pw, ph = pim.size
    check('CLI apply writes corrected still (with cache meta) and side-by-side pair',
          rc_apply == 0 and out_still.is_file() and pw == 640 * 2 + 6 and ph == 420
          and (dc.read_still_cache_meta(out_still) or {}).get('mode') == 'corrected')

    rc_info = dc.main(['info', '--profile', str(prof_file)])
    check('CLI info exits 0 on fitted profile', rc_info == 0)

    # Finding #2: two independent scan outputs (each starting at pres_0001) keep distinct presentations in fit
    d1, d2 = tdir / 'day1', tdir / 'day2'
    d1.mkdir(); d2.mkdir()
    shutil.copyfile(shots_dir / 'shot_00.png', d1 / 'card.png')
    shutil.copyfile(shots_dir / 'shot_01.png', d2 / 'card.png')
    s1, s2 = tdir / 'scan_d1', tdir / 'scan_d2'
    dc.main(['scan', '--camera', 'garmin', '--lighting', 'overcast', '--out', str(s1), str(d1)])
    dc.main(['scan', '--camera', 'garmin', '--lighting', 'overcast', '--out', str(s2), str(d2)])
    merged_prof = tdir / 'merged_profiles.json'
    dc.main(['fit', '--out', str(merged_prof), str(s1 / 'observations.json'), str(s2 / 'observations.json')])
    mp_doc = json.loads(merged_prof.read_text(encoding='utf-8'))
    mp_g = mp_doc['profiles']['garmin']['lighting']['overcast']
    check('merging two independent scans preserves 2 presentations and shot hold-out',
          mp_g['presentations_total'] == 2
          and mp_g['holdout_error_de2000'] is not None
          and mp_g['holdout_error_de2000']['split_level'] == 'shot',
          str((mp_g['presentations_total'], mp_g['holdout_status'])))

    # Duplicate/copied/overlapping GPS-free scans must NOT inflate presentation count or fabricate hold-out
    s1_copy = tdir / 'scan_d1_copy.json'
    shutil.copyfile(s1 / 'observations.json', s1_copy)
    s1_rescan = tdir / 'scan_d1_rescan'
    dc.main(['scan', '--camera', 'garmin', '--lighting', 'overcast', '--out', str(s1_rescan), str(d1)])
    dup_prof = tdir / 'dup_profiles.json'
    dc.main([
        'fit', '--out', str(dup_prof),
        str(s1 / 'observations.json'),
        str(s1 / 'observations.json'),
        str(s1_copy),
        str(s1_rescan / 'observations.json'),
    ])
    dp_g = json.loads(dup_prof.read_text(encoding='utf-8'))['profiles']['garmin']['lighting']['overcast']
    check('duplicate, copied, and rescanned GPS-free scans deduplicate to 1 presentation (no false hold-out)',
          dp_g['presentations_total'] == 1
          and dp_g['frames_total'] == 1
          and dp_g['holdout_status'] == 'unavailable_single_presentation'
          and dp_g['holdout_error_de2000'] is None,
          str((dp_g['presentations_total'], dp_g['frames_total'], dp_g['holdout_status'])))

    # Filesystem-identity source_id + order-independent mixed GPS / GPS-free overlapping scan merge
    alias_link = tdir / 'card_alias.png'
    alias_link.symlink_to(d1 / 'card.png')
    same_id = dc._source_file_id(d1 / 'card.png') == dc._source_file_id(alias_link)
    case_cand = d1 / 'CARD.PNG'
    if case_cand.exists():
        same_id = same_id and (dc._source_file_id(d1 / 'card.png') == dc._source_file_id(case_cand))
    base_obs = json.loads((s1 / 'observations.json').read_text(encoding='utf-8'))['observations'][0]
    gps_scan_p = tdir / 'scan_with_gps.json'
    nogps_scan_p = tdir / 'scan_without_gps.json'
    obs_gps = dict(base_obs, presentation_utc=1700000000.4, frame_index=4, clip_pts_s=0.4, lighting='low-sun')
    obs_nogps_same = dict(base_obs, frame_index=4, clip_pts_s=0.4, lighting='sun')
    obs_nogps_same.pop('presentation_utc', None)
    obs_nogps_next = dict(base_obs, frame_index=5, clip_pts_s=0.9, lighting='sun')
    obs_nogps_next.pop('presentation_utc', None)
    gps_scan_p.write_text(json.dumps({'observations': [obs_gps]}), encoding='utf-8')
    nogps_scan_p.write_text(json.dumps({'observations': [obs_nogps_same, obs_nogps_next]}), encoding='utf-8')
    m_ab = dc.merge_observation_files([gps_scan_p, nogps_scan_p])
    m_ba = dc.merge_observation_files([nogps_scan_p, gps_scan_p])
    f4_ab = [o for o in m_ab if o.get('frame_index') == 4]
    f4_ba = [o for o in m_ba if o.get('frame_index') == 4]
    check('source_id uses filesystem identity and mixed GPS/GPS-free merge preserves UTC & GPS lighting in both orders',
          same_id
          and len(m_ab) == 2 and len(m_ba) == 2
          and len({o['shot_id'] for o in m_ab}) == 1
          and len({o['shot_id'] for o in m_ba}) == 1
          and len(f4_ab) == 1 and f4_ab[0].get('presentation_utc') == 1700000000.4 and f4_ab[0].get('lighting') == 'low-sun'
          and len(f4_ba) == 1 and f4_ba[0].get('presentation_utc') == 1700000000.4 and f4_ba[0].get('lighting') == 'low-sun',
          str((same_id, f4_ab, f4_ba)))


# ---------- 8. Passport Video auxiliary pages (grey bars, WB panel, focus target) ----------

bars_img = np.zeros((200, 300, 3), dtype=np.float64)
bars_img[:, :100] = dc.linear_to_srgb(np.array([0.85 * 1.15, 0.85, 0.85 * 0.75]))
bars_img[:, 100:200] = dc.linear_to_srgb(np.array([0.18 * 1.15, 0.18, 0.18 * 0.75]))
bars_img[:, 200:] = dc.linear_to_srgb(np.array([0.02 * 1.15, 0.02, 0.02 * 0.75]))
gb = dc.detect_grey_balance_bars(bars_img)
gb_h = dc.detect_grey_balance_bars(np.transpose(bars_img, (1, 0, 2)))
check('Passport Video page 2 grey bars work in both vertical and horizontal layouts',
      near(gb['wb_gains_from_mid_grey'][0], 1.0 / 1.15, 0.02)
      and near(gb_h['wb_gains_from_mid_grey'][0], 1.0 / 1.15, 0.02)
      and gb['contrast_ratio'] > 25.0)

panel_img = np.broadcast_to(dc.linear_to_srgb(np.array([0.55 * 0.8, 0.55, 0.55 * 1.25])), (120, 120, 3)).copy()
wb_est = dc.estimate_wb_from_panel(panel_img)
check('Passport Video page 3 WB panel recovers channel gains',
      near(wb_est['wb_gains'][0], 1.25, 0.02) and near(wb_est['wb_gains'][2], 0.8, 0.02))

yy, xx = np.mgrid[-100:100, -100:100]
ang = np.arctan2(yy, xx)
sunburst = np.where((np.sin(18 * ang) >= 0) & (np.hypot(xx, yy) > 8), 240, 15).astype(np.uint8)
sb_rgb = np.stack([sunburst, sunburst, sunburst], axis=-1)
sb_mild = np.asarray(Image.fromarray(sb_rgb).filter(ImageFilter.GaussianBlur(radius=1.2)), dtype=np.uint8)
sb_blur = np.asarray(Image.fromarray(sb_rgb).filter(ImageFilter.GaussianBlur(radius=3.5)), dtype=np.uint8)
m0, m1, m2 = (dc.measure_focus_target_sharpness(im) for im in (sb_rgb, sb_mild, sb_blur))
check('Passport Video page 4 focus target ranks sharp > mild blur > heavy blur',
      m0['laplacian_var'] > m1['laplacian_var'] > m2['laplacian_var']
      and m0['tenengrad'] > m1['tenengrad'] > m2['tenengrad'])


# ---------- 9. Finding #9: Consistent lighting classification (card-excluded + overcast low-solar) ----------

check('camera resolver maps piqo-side FH/FL by clip name and width',
      dc.resolve_camera_key('piqo-side', clip_name='2026_1201_FH') == 'piqo-fh'
      and dc.resolve_camera_key('piqo-side', clip_name='2026_1201_FL') == 'piqo-fl'
      and dc.resolve_camera_key('piqo-side', width=848) == 'piqo-fl'
      and dc.resolve_camera_key('piqo-side', width=2560) == 'piqo-fh'
      and dc.resolve_camera_key('garmin') == 'garmin')

overcast_scene = np.full((240, 320, 3), 0.48, dtype=np.float64)
sunny_scene = np.vstack([np.full((120, 320, 3), 0.95), np.full((120, 320, 3), 0.12)])
# Insert a high-contrast colour card into the flat overcast scene and confirm exclude_quad keeps it 'overcast'
scene_with_card = overcast_scene.copy()
scene_with_card[40:200, 100:220] = 0.02
scene_with_card[50:190, 110:150] = 0.98
card_quad = np.array([[100.0, 40.0], [220.0, 40.0], [220.0, 200.0], [100.0, 200.0]])
check('lighting classifier matches with/without inserted card when exclude_quad is set & separates overcast low-solar',
      dc.classify_lighting(img_srgb=overcast_scene, halifax='2026-12-01 12:15:00') == 'overcast'
      and dc.classify_lighting(img_srgb=scene_with_card, halifax='2026-12-01 12:15:00', exclude_quad=card_quad) == 'overcast'
      and dc.classify_lighting(img_srgb=overcast_scene, halifax='2026-12-01 07:50:00') == 'overcast'
      and dc.classify_lighting(img_srgb=sunny_scene, halifax='2026-12-01 07:50:00') == 'low-sun'
      and dc.classify_lighting(img_srgb=sunny_scene, halifax='2026-12-01 12:15:00') == 'sun')


# ---------- 10. Finding #1 & #6: Auto-default gate, privacy guards, and symlink regressions ----------

committed = dc.load_profiles(dc.DEFAULT_PROFILE_PATH)
check('committed tools/dashcam-colour-profiles.json loads cleanly',
      committed.get('schema_version') == 1 and committed.get('default_active') is False and isinstance(committed.get('profiles'), dict))

with tempfile.TemporaryDirectory() as tmp:
    tdir = Path(tmp)
    unfitted_p = tdir / 'unfitted.json'
    unfitted_p.write_text(json.dumps({'schema_version': 1, 'fitted': False, 'default_active': False, 'profiles': {}}), encoding='utf-8')
    nominal_p = tdir / 'nominal.json'
    nominal_p.write_text(json.dumps(fitted_nominal), encoding='utf-8')
    verified_p = tdir / 'verified.json'
    verified_p.write_text(json.dumps(fitted_verified), encoding='utf-8')

    check('should_correct: OFF when unfitted or nominal-only, ON when verified, respects explicit flag',
          dc.should_correct('piqo-fh', profile_path=unfitted_p) is False
          and dc.should_correct('piqo-fh', profile_path=nominal_p) is False
          and dc.should_correct('piqo-fh', profile_path=verified_p) is True
          and dc.should_correct('piqo-fh', enabled=False, profile_path=verified_p) is False)

    sample_jpg = tdir / 'sample.jpg'
    Image.fromarray(blank).save(sample_jpg, format='JPEG', quality=88)
    raw_bytes_orig = sample_jpg.read_bytes()
    try:
        dc.correct_still_file(sample_jpg, tdir / 'out.jpg', camera='garmin', profile_path=unfitted_p, enabled=True)
        check('forcing --colour-correct on unfitted profile raises ValueError', False)
    except ValueError:
        check('forcing --colour-correct on unfitted profile raises ValueError', True)

    # Finding #6: raw / unfitted pass-through must preserve original JPEG bytes bit-for-bit (no re-encode!)
    noop_dst = tdir / 'noop.jpg'
    res_noop = dc.correct_still_file(sample_jpg, noop_dst, camera='garmin', profile_path=unfitted_p, enabled=None)
    res_off_ip = dc.correct_still_file(sample_jpg, sample_jpg, camera='garmin', profile_path=verified_p, enabled=False)
    check('unfitted and --no-colour-correct preserve exact raw JPEG bytes without re-encoding',
          res_noop['applied'] is False and res_noop['reason'] == 'unfitted'
          and noop_dst.read_bytes() == raw_bytes_orig
          and res_off_ip['applied'] is False and sample_jpg.read_bytes() == raw_bytes_orig)

    # Finding #1 symlink regressions: symlinks inside output dir pointing to tracked tools/ must NOT receive private writes!
    trap_dir = tdir / 'trap_out'
    trap_dir.mkdir()
    tracked_target = ROOT / 'tools' / '.should-never-exist-symlink-test'
    # 1a) Pre-existing observations.json.tmp symlink cannot redirect atomic JSON write (unique temp file used!)
    (trap_dir / 'observations.json.tmp').symlink_to(tracked_target)
    dc._write_json_atomic(trap_dir / 'observations.json', {'ok': True}, require_private=True)
    check('symlink at observations.json.tmp cannot write into tracked tools/',
          not tracked_target.exists() and (trap_dir / 'observations.json').is_file())
    # 1b) Direct symlink at observations.json, gps-cache, and image dst must be refused
    (trap_dir / 'bad.json').symlink_to(tracked_target)
    (trap_dir / 'gps-cache').symlink_to(ROOT / 'tools')
    (trap_dir / 'bad.jpg').symlink_to(tracked_target)
    sym_blocked = True
    for fn in (
        lambda: dc._write_json_atomic(trap_dir / 'bad.json', {'x': 1}, require_private=True),
        lambda: dc.assert_private_out_path(trap_dir / 'gps-cache', 'gps-cache'),
        lambda: dc.correct_still_file(sample_jpg, trap_dir / 'bad.jpg', camera='garmin', profile_path=unfitted_p, enabled=None),
    ):
        try:
            fn()
            sym_blocked = False
        except ValueError:
            pass
    check('symlinks at JSON, gps-cache, and image outputs into tracked tools/ are refused',
          sym_blocked and not tracked_target.exists())

    # Synthetic git worktree -> main checkout root discovery guards BOTH checkouts (including case aliases)
    fake_main = tdir / 'main-repo'
    fake_wt = tdir / 'worktree-repo'
    (fake_main / '.git' / 'worktrees' / 'wt1').mkdir(parents=True)
    (fake_main / 'tools').mkdir()
    (fake_main / 'data').mkdir()
    (fake_main / '.git' / 'worktrees' / 'wt1' / 'commondir').write_text('../..\n', encoding='utf-8')
    fake_wt.mkdir()
    (fake_wt / '.git').write_text(f'gitdir: {fake_main / ".git" / "worktrees" / "wt1"}\n', encoding='utf-8')
    roots_found = dc._guarded_repo_roots(fake_wt)
    check('linked worktree discovers both worktree and main checkout roots',
          len(roots_found) == 2
          and any(os.path.samefile(r, fake_wt) for r in roots_found)
          and any(os.path.samefile(r, fake_main) for r in roots_found))
    # Also verify active worktree guard (if running in a linked worktree) rejects its linked main checkout's tools/
    active_roots = dc._guarded_repo_roots()
    active_blocked = True
    for ar in active_roots:
        for cand_bad in (ar / 'tools' / 'bad.jpg', ar / 'TOOLS' / 'bad.jpg'):
            if cand_bad.parent.exists():
                try:
                    dc.assert_private_out_path(cand_bad, 'test')
                    active_blocked = False
                except ValueError:
                    pass
    check('private guard rejects tracked tools/ and case aliases across all linked checkout roots', active_blocked)

    # Misplaced data/ symlink pointing into tracked tools/ must NOT authorize writes to tools/ or data/
    bad_data_repo = tdir / 'bad-data-symlink-repo'
    (bad_data_repo / 'tools').mkdir(parents=True)
    (bad_data_repo / 'data').symlink_to(bad_data_repo / 'tools')
    bad_data_blocked = True
    for cand_bad in (bad_data_repo / 'tools' / 'evil.jpg', bad_data_repo / 'data' / 'evil.jpg'):
        try:
            dc.assert_private_out_path(cand_bad, 'test', repo_root=bad_data_repo)
            bad_data_blocked = False
        except ValueError:
            pass
    check('misplaced data/ -> tools/ symlink cannot authorize tracked writes', bad_data_blocked)

for bad_argv in (
    ['scan', '--camera', 'garmin', '--out', str(ROOT / 'tools' / 'bad-scan'), str(ROOT / 'README.md')],
    ['apply', '--camera', 'garmin', '--in', str(ROOT / 'README.md'), '--out', str(ROOT / 'tools' / 'bad-still.jpg')],
):
    try:
        dc.main(bad_argv)
        check('privacy guard refuses repo path outside data/: ' + bad_argv[0], False)
    except SystemExit as e:
        check('privacy guard refuses repo path outside data/: ' + bad_argv[0], e.code == 2)

# ---------- 11. Real-footage regressions: balanced select, small pocket card, holdout guard, measured ref ----------

# 11a) Balanced select expression keeps nesting shallow for 150+ frames (prevents FFmpeg av_expr_parse exit 244)
expr_150 = dc._balanced_select_expr(list(range(150)))
max_depth, cur_depth = 0, 0
for ch in expr_150:
    if ch == '(':
        cur_depth += 1
        if cur_depth > max_depth:
            max_depth = cur_depth
    elif ch == ')':
        cur_depth -= 1
check('balanced select expression keeps nesting depth shallow (<= 9 for 150 frames)',
      cur_depth == 0 and max_depth <= 9 and 'eq(n\\,149)' in expr_150)

if shutil.which('ffmpeg') and shutil.which('ffprobe'):
    with tempfile.TemporaryDirectory() as tmp_b:
        big_mp4 = Path(tmp_b) / 'many_frames.mp4'
        subprocess.run([
            'ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=64x48:r=30:d=4.4',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p', str(big_mp4),
        ], check=True)
        sampled_many = list(dc._sample_clip_exact_frames(big_mp4, fps=30.0))
        check('video regression: sampling >= 125 frames succeeds without ffmpeg expression-depth failure',
              len(sampled_many) >= 125)

# 11b) Small pocket Passport Video card + measured reference & profiles label consistency
meas_ref_path = ROOT / 'tools/colour-references/passport-video-2019-measured.json'
meas_card = dc.load_reference_file(meas_ref_path, base_card='passport-video-2019')
meas_text = meas_ref_path.read_text(encoding='utf-8')
meas_doc = json.loads(meas_text)
meas_neutrals = meas_card['lab_d50'][meas_card['neutral_indices']]
meas_neu_c = float(np.mean(np.hypot(meas_neutrals[:, 1], meas_neutrals[:, 2])))
check('committed ProRAW-measured Passport Video reference loads cleanly with neutral greys and zero private paths',
      meas_card['verified_reference'] is True
      and meas_card['lab_d50'].shape == (24, 3)
      and bool(np.all(np.isfinite(meas_card['lab_d50'])))
      and meas_neu_c < 2.0
      and not any(tok in meas_text for tok in ('/Users/', '/Volumes/', '.DNG', '.HEIC', '.MP4', 'IMG_')))

committed_text = dc.DEFAULT_PROFILE_PATH.read_text(encoding='utf-8')
committed_doc = json.loads(committed_text)
check('committed tools/dashcam-colour-profiles.json has zero private paths or clip names',
      not any(tok in committed_text for tok in ('/Users/', '/Volumes/', 'GRMN', 'NEXTBASE', '.MP4', 'IMG_')))

# Verify V16 High Gloss Black / V20 Shadow Grey 1 / V24 Shadow Grey 2 match across JSON, loader, and all profile reports
meas_json_names = [p['name'] for p in meas_doc['patches']]
profiles_labels_ok = True
for cam_doc in committed_doc.get('profiles', {}).values():
    for grp in cam_doc.get('lighting', {}).values():
        for err_key in ('train_error_de2000', 'holdout_error_de2000'):
            err = grp.get(err_key)
            if err and 'per_patch' in err:
                by_id = {pp['id']: pp['name'] for pp in err['per_patch']}
                if (by_id.get('V16') != 'High Gloss Black'
                        or by_id.get('V20') != 'Shadow Grey 1'
                        or by_id.get('V24') != 'Shadow Grey 2'):
                    profiles_labels_ok = False
check('High Gloss Black (V16) and Shadow Greys (V20, V24) agree across measured JSON, loader, and all profiles',
      meas_json_names == meas_card['patch_names']
      and meas_card['patch_names'][15] == 'High Gloss Black'
      and meas_card['lab_d50'][15, 0] < 5.0
      and meas_card['patch_names'][19] == 'Shadow Grey 1'
      and meas_card['patch_names'][23] == 'Shadow Grey 2'
      and profiles_labels_ok)

# Render a small 66x44 px patch grid (9x9 px patches, 2 px gutters) in 1280x720 to specifically verify Path 2b ROI refinement
small_scene = np.full((720, 1280, 3), 0.42, dtype=np.float64)
gw, gh, border_px, pitch_px, patch_px = 66, 44, 5, 11, 9
card_small_l = np.full((gh + 2 * border_px, gw + 2 * border_px, 3), 0.06, dtype=np.float64)
lab_grid = meas_card['srgb'].reshape(6, 4, 3)
land_grid = np.rot90(lab_grid, k=-1)  # 4x6 landscape (matches rot270 physical card)
for r in range(4):
    for c in range(6):
        y0 = border_px + r * pitch_px + 1
        x0 = border_px + c * pitch_px + 1
        card_small_l[y0:y0 + patch_px, x0:x0 + patch_px] = land_grid[r, c]
small_scene[380:380 + card_small_l.shape[0], 540:540 + card_small_l.shape[1]] = card_small_l
small_u8 = np.clip(np.round(small_scene * 255.0), 0, 255).astype(np.uint8)
det_small_on = dc.detect_card(small_u8, cards={'passport-video-2019': meas_card}, expected_card='passport-video-2019')
_orig_propose = dc._propose_card_quads
dc._propose_card_quads = lambda im, _allow_roi=True: _orig_propose(im, _allow_roi=False)
try:
    det_small_off = dc.detect_card(small_u8, cards={'passport-video-2019': meas_card}, expected_card='passport-video-2019')
finally:
    dc._propose_card_quads = _orig_propose
check('Path 2b ROI refinement detects 66x44 px pocket Passport Video card (2 px gutters) that fails without ROI',
      det_small_on is not None
      and det_small_on['card_id'] == 'passport-video-2019'
      and det_small_on['confidence'] >= 0.85
      and det_small_off is None)

# 11b2) Spatial-grid blob clustering matches brute-force BFS and stays fast on textured 1920x1080 8x8 tiles
rng_cl = np.random.default_rng(7)
synth_blobs = [
    {'id': k, 'cx': float(rng_cl.uniform(0.0, 320.0)), 'cy': float(rng_cl.uniform(0.0, 240.0)),
     'diag': float(rng_cl.uniform(3.0, 36.0))}
    for k in range(120)
]
def _brute_cluster(bl: list[dict], lm: float, sr: float) -> list[list[int]]:
    u = [False] * len(bl)
    res: list[list[int]] = []
    for ii in range(len(bl)):
        if u[ii]:
            continue
        u[ii] = True
        qq = [ii]
        cc = [bl[ii]['id']]
        while qq:
            cur = bl[qq.pop()]
            for jj, cand in enumerate(bl):
                if u[jj]:
                    continue
                if max(cur['diag'], cand['diag']) / max(1.0, min(cur['diag'], cand['diag'])) > sr:
                    continue
                if math.hypot(cur['cx'] - cand['cx'], cur['cy'] - cand['cy']) <= lm * max(cur['diag'], cand['diag']):
                    u[jj] = True
                    qq.append(jj)
                    cc.append(cand['id'])
        res.append(sorted(cc))
    return sorted(res)

grid_exact = True
for lm_t, sr_t in ((1.85, 1.55), (2.35, 1.80), (3.2, 2.2)):
    got_cl = sorted(sorted(b['id'] for b in cl) for cl in dc._cluster_blobs(synth_blobs, link_mult=lm_t, size_ratio=sr_t))
    if got_cl != _brute_cluster(synth_blobs, lm_t, sr_t):
        grid_exact = False
check('spatial-grid _cluster_blobs matches brute-force BFS across all Path 2 and Path 2b parameters', grid_exact)

tile_rgb = rng_cl.uniform(0.05, 0.95, size=(1080 // 8, 1920 // 8, 3))
tile_frame = np.repeat(np.repeat(tile_rgb, 8, axis=0), 8, axis=1)
tile_frame[::8, :, :] = 0.05
tile_frame[:, ::8, :] = 0.05
_t0 = time.perf_counter()
_ = dc._propose_card_quads(tile_frame)
_tile_dt = time.perf_counter() - _t0
check(f'candidate generation stays fast on textured 1920x1080 8x8 tile frame ({_tile_dt:.2f}s < 4.0s)',
      _tile_dt < 4.0)

# Textured grey-tile background chained onto a Passport Video card (>300 blobs on both passes) still detects via chromatic core
tex_scene = np.full((540, 920, 3), 0.12, dtype=np.float64)
for gy_i in range(15):
    for gx_i in range(20):
        ty0 = 40 + gy_i * 28
        tx0 = 260 + gx_i * 28
        tex_scene[ty0:ty0 + 20, tx0:tx0 + 20] = 0.65
tex_card = np.full((140, 200, 3), 0.06, dtype=np.float64)
for r in range(4):
    for c in range(6):
        ty0 = 14 + r * 28
        tx0 = 16 + c * 28
        tex_card[ty0:ty0 + 20, tx0:tx0 + 20] = land_grid[r, c]
tex_scene[140:280, 64:264] = tex_card
tex_u8 = np.clip(np.round(tex_scene * 255.0), 0, 255).astype(np.uint8)
det_tex = dc.detect_card(tex_u8, cards={'passport-video-2019': meas_card}, expected_card='passport-video-2019')
check('Passport Video card chained onto >300 grey background tiles still detects via chromatic-seeded core',
      det_tex is not None and det_tex['card_id'] == 'passport-video-2019' and det_tex['confidence'] >= 0.85)

# 11c) Hold-out regression guard disables default_active when held-out presentation worsens; --no-default-active flag works
ref_l = meas_card['linear_srgb']
# Shot 1 has strong blue cast (needing high R gain), Shot 2 has opposite strong orange cast -> hold-out worsens!
bad_obs = [
    {'camera': 'piqo-fh', 'lighting': 'overcast', 'card_id': 'passport-video-2019', 'shot_id': 'p1',
     'patches_linear': np.clip(ref_l * np.array([0.55, 0.85, 1.35]), 0.0, 1.0).tolist()},
    {'camera': 'piqo-fh', 'lighting': 'overcast', 'card_id': 'passport-video-2019', 'shot_id': 'p2',
     'patches_linear': np.clip(ref_l * np.array([1.25, 0.95, 0.65]), 0.0, 1.0).tolist()},
]
reg_prof = dc.fit_group(bad_obs, cards={'passport-video-2019': meas_card})
check('hold-out regression guard keeps default_active=False when held-out DE00 worsens',
      reg_prof['holdout_error_de2000'] is not None
      and reg_prof['holdout_error_de2000']['after']['mean'] >= reg_prof['holdout_error_de2000']['before']['mean']
      and reg_prof['default_active'] is False
      and reg_prof.get('default_active_reason') == 'holdout_did_not_improve')

good_obs = [
    {'camera': 'garmin', 'lighting': 'overcast', 'card_id': 'passport-video-2019', 'shot_id': 'g1',
     'patches_linear': np.clip(ref_l * np.array([0.75, 0.95, 1.10]), 0.0, 1.0).tolist()},
    {'camera': 'garmin', 'lighting': 'overcast', 'card_id': 'passport-video-2019', 'shot_id': 'g2',
     'patches_linear': np.clip(ref_l * np.array([0.76, 0.94, 1.09]), 0.0, 1.0).tolist()},
]
flag_off = dc.fit_group(good_obs, cards={'passport-video-2019': meas_card}, allow_default_active=False)
check('allow_default_active=False (--no-default-active) saves fit with default_active=False',
      flag_off['default_active'] is False and flag_off.get('default_active_reason') == 'disabled_by_flag')

print(f'{len(FAILS)} failed' if FAILS else 'all passed')
sys.exit(1 if FAILS else 0)
