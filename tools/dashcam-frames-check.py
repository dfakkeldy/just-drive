#!/usr/bin/env python3
"""Unit tests for tools/dashcam_frames.py on invented data. No footage, no ffmpeg, no network."""
import importlib.util
import math
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('dashcam_frames', ROOT / 'tools' / 'dashcam_frames.py')
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

FAILS = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        FAILS.append(name)


def near(a, b, tol):
    return a is not None and b is not None and abs(a - b) <= tol


# An invented straight drive due north at 10 m/s from 45.0 N, 61.0 W, with fixes every second from UTC 1000 s.
LAT0, LON0 = 45.0, -61.0
DEG_PER_M = 1 / (math.radians(1) * d.EARTH_R)
north = lambda m: LAT0 + m * DEG_PER_M


def exif_doc(rows):
    out = {}
    for i, r in enumerate(rows, 1):
        for k, v in r.items():
            out[f'Doc{i}:{k}'] = v
    return out


# ---- reading the embedded GPS ----
piqo = exif_doc([dict(SampleTime=t / 10, GPSDateTime=f'2026:01:02 03:04:{5 + t / 10:06.3f}Z', GPSLatitude=north(t), GPSLongitude=LON0)
                 for t in range(5)])
f = d.fixes_from_exif(piqo)
check('piqo: timed fixes kept with their own UTC', len(f) == 5 and near(f[1][1] - f[0][1], 0.1, 1e-6) and f[1][0] == 0.1)

# Garmin: real seconds in the untimed set, CreateDate + clip time in the timed set (here 2 s behind).
real = [dict(GPSDateTime=f'2026:01:02 03:04:{10 + t:02d}Z', GPSLatitude=north(10 * t), GPSLongitude=LON0) for t in range(6)]
synth = [dict(SampleTime=t, GPSDateTime=f'2026:01:02 03:04:{8 + t:02d}.000Z', GPSLatitude=north(10 * t), GPSLongitude=LON0) for t in range(6)]
f = d.fixes_from_exif(exif_doc(real + synth))
check('garmin: clip time from the timed set, UTC from the real set',
      len(f) == 6 and f[2][0] == 2 and near(f[2][1] - f[0][1], 2, 1e-6) and near(f[0][1] % 60, 10, 1e-6))
mixed = [dict(r, GPSLatitude=r['GPSLatitude'] + 0.01) for r in real]
f = d.fixes_from_exif(exif_doc(mixed + synth))
check('garmin: sets that do not pair up fall back to the timed set', len(f) == 6 and near(f[0][1] % 60, 8, 1e-6))
nofix = exif_doc([dict(SampleTime=0, GPSDateTime='2026:01:02 03:04:05Z', GPSLatitude=0.0, GPSLongitude=0.0)])
check('a (0, 0) fix is no fix', d.fixes_from_exif(nofix) == [])
placeholder = exif_doc([dict(SampleTime=0, GPSDateTime='0000:00:00 00:00:00Z', GPSLatitude=LAT0, GPSLongitude=LON0),
                        dict(SampleTime=1, GPSDateTime='2026:01:02 03:04:05Z', GPSLatitude='n/a', GPSLongitude=LON0),
                        dict(SampleTime=2, GPSDateTime='2026:01:02 03:04:06Z', GPSLatitude=LAT0, GPSLongitude=LON0)])
check('placeholder fixes are skipped, not fatal', len(d.fixes_from_exif(placeholder)) == 1)
f = d.fixes_from_exif(exif_doc(real[:2] + synth))
check('garmin: too few real fixes to pair with all timed ones falls back to the timed set', len(f) == 6 and near(f[0][1] % 60, 8, 1e-6))

# ---- clip start ----
check('sub-second clock: median of (UTC - clip time)', near(d.clip_start([(0, 100.4, 0, 0), (1, 101.4, 0, 0), (2, 107, 0, 0)]), 100.4, 1e-9))
check('sub-second clock that starts on a whole second is not read as whole-second',
      near(d.clip_start(d.fixes_from_exif(piqo)), d.parse_utc('2026:01:02 03:04:05Z').timestamp(), 1e-6))
check('whole-second clock with clip times off the second', near(d.clip_start([(0.3 + i, 1000 + i, 0, 0) for i in range(5)]), 1000.2, 1e-9))
check('whole-second clock, disagreeing fixes: median plus 0.5', near(d.clip_start([(0, 100, 0, 0), (1, 103, 0, 0), (2, 102, 0, 0)]), 100.5, 1e-9))
check('whole-second clock: middle of the one-second window', near(d.clip_start([(0, 100, 0, 0), (1, 101, 0, 0)]), 100.5, 1e-9))
check('whole-second clock: a drift across a second narrows the window',
      near(d.clip_start([(0, 100, 0, 0), (1, 102, 0, 0), (2, 102, 0, 0)]), 101, 1e-9))

# ---- track maths ----
track = d.Track([(1000 + t, north(10 * t), LON0) for t in range(21)] + [(1005, north(50), LON0)])
check('track keeps one fix per time', len(track) == 21)
at = d.interpolate(track, 1002.25)
check('position between fixes', at and near((at[0] - LAT0) / DEG_PER_M, 22.5, 1e-6) and near(at[2], 0.25, 1e-9))
check('outside the track: no position', d.interpolate(track, 999) is None and d.interpolate(track, 1021) is None)
check('heading north while moving', near(d.travel_heading(track, 1010), 0, 0.01) or near(d.travel_heading(track, 1010), 360, 0.01))
check('speed 36 km/h', near(d.speed_kmh(track, 1010), 36, 0.01))
check('side camera faces east when driving north', near(d.camera_heading(d.travel_heading(track, 1010), 90), 90, 0.01))
stopped = d.Track([(t, LAT0, LON0) for t in range(5)])
check('no heading while stopped', d.travel_heading(stopped, 2) is None and d.camera_heading(None, 90) is None)

marks = d.targets_by_distance(track, 25, 1.5)
check('one target per 25 m', [round(m - 1000, 3) for m in marks] == [0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20])
stop_go = d.Track([(t, north(0), LON0) for t in range(10)] + [(9 + t, north(10 * t), LON0) for t in range(1, 4)])
check('a stop gives no targets; counting starts when the car moves',
      [round(m, 3) for m in d.targets_by_distance(stop_go, 25, 1.5)] == [9, 11.5])
gappy = d.Track([(1000, north(0), LON0), (1001, north(10), LON0), (1005, north(400), LON0), (1006, north(410), LON0)])
check('no target is invented inside a GPS gap', [round(m, 3) for m in d.targets_by_distance(gappy, 5, 1.5)] == [1000, 1000.5, 1001, 1005, 1005.5, 1006])
check('time targets', d.targets_by_time(track, 5, 1.5) == [1000, 1005, 1010, 1015])

# ---- frames ----
pts = [i / 30 for i in range(300)]
check('nearest frame', d.nearest_frame(pts, 2.51) == (75, 2.5) and d.nearest_frame(pts, -1) == (0, 0))
clip_fl = dict(name='C_FL', start_utc=1000, pts=pts, width=848)
clip_fh = dict(name='C_FH', start_utc=1000, pts=pts, width=2560)
frames, skipped = d.choose_frames([clip_fl, clip_fh], track, [1002.505, 1002.51, 1050], 0.1, 1.5)
check('full quality wins over low quality', frames and frames[0]['clip'] == 'C_FH')
check('position is taken at the frame time, not the target time',
      frames and frames[0]['pts'] == 2.5 and near((frames[0]['lat'] - LAT0) / DEG_PER_M, 25.0, 1e-6))
check('a second target on the same frame is skipped', skipped.get('same frame as the previous target') == 1)
check('a target no clip covers is skipped', skipped.get('no clip covers this time') == 1)
sparse = dict(name='S', start_utc=1000, pts=[0, 1, 2, 3], width=1)
_, skipped = d.choose_frames([sparse], track, [1001.5], 0.1, 1.5)
check('no frame within the tolerance is skipped', skipped.get('no frame within 100 ms') == 1)
_, skipped = d.choose_frames([clip_fh], gappy, [1003], 0.1, 1.5)
check('a frame inside a GPS gap is skipped', skipped == {'nearest GPS fix more than 1.5 s away': 1}, str(skipped))
check('no position inside a GPS gap', d.interpolate(gappy, 1001.4, 1.5) is None and d.interpolate(gappy, 1000.5, 1.5) is not None)
check('heading and speed at the edge of a gap stay inside the run',
      near(d.travel_heading(gappy, 1001), 0, 0.01) and near(d.speed_kmh(gappy, 1001), 36, 0.01))
check('no heading or speed inside a gap, outside the track or on no track',
      all(f(gappy, u) is None for f in (d.travel_heading, d.speed_kmh) for u in (1003, 1001.2, 999.5, 1006.5))
      and d.run_bounds(d.Track([]), 1, 1.5) is None)
c1 = dict(name='C001', start_utc=1000, pts=[i / 30 for i in range(1800)], width=100)
c2 = dict(name='C002', start_utc=1060.05, pts=[i / 30 for i in range(1800)], width=100)
long_track = d.Track([(1000 + t, north(10 * t), LON0) for t in range(130)])
fr, _ = d.choose_frames([c1, c2], long_track, [1059.96], 0.1, 1.5)
check('neighbouring clips: the nearer frame wins', fr and fr[0]['clip'] == 'C001', str(fr))
fh_drop = dict(name='D_FH', start_utc=1000, pts=[i / 30 for i in range(300) if not 70 <= i <= 80], width=2560)
fr, _ = d.choose_frames([fh_drop, clip_fl], track, [1002.5], 0.1, 1.5)
check('frames missing in FH: FL is used', fr and fr[0]['clip'] == 'C_FL', str(fr))

# ---- turns and runs ----
bend = [(t, 1000 + t, north(10 * t * math.cos(math.radians(a))), LON0 + 10 * t * math.sin(math.radians(a)) * DEG_PER_M / math.cos(math.radians(LAT0)))
        for t, a in enumerate([-20, -10, 0, 10, 20])]
rates = d.turn_rates(bend, 1000)
check('turn rate across north (350 to 10 deg) is small and positive', rates and all(0 < r[1] < 0.5 for r in rates), str(rates))
check('runs split at gaps', [len(x) for x in d.segments(d.Track([(0, 0, 0), (1, 0, 0), (9, 0, 0), (10, 0, 0)]))] == [2, 2])
names = d.clip_names([Path('/a/100/GRMN0001.MP4'), Path('/a/101/GRMN0001.MP4'), Path('/a/101/GRMN0002.MP4')])
check('same file name in two folders: unique clip names', sorted(names.values()) == ['100_GRMN0001', '101_GRMN0001', 'GRMN0002'])
names = d.clip_names([Path('/day1/DCIM/100/G1.MP4'), Path('/day2/DCIM/100/G1.MP4')])
check('same file and folder name on two days: still unique', len({n.casefold() for n in names.values()}) == 2, str(names))
names = d.clip_names([Path('/a/100/X.MP4'), Path('/b/101/X.MP4'), Path('/c/100_X.MP4')])
check('a prefixed name cannot meet another clip name', len({n.casefold() for n in names.values()}) == 3, str(names))

# ---- lag from turns ----
rates = [(t / 2, math.sin(t / 7) * 0.2 + math.sin(t / 3.1) * 0.05, 15.0) for t in range(130)]
vt = [i / 10 + 0.05 for i in range(600)]
lerp = lambda x: d._lerp([r[0] for r in rates], [r[1] for r in rates], x)
slide = [-40 * lerp(t + 0.6) if lerp(t + 0.6) is not None else 0.0 for t in vt]
lag = d.best_lag(vt, slide, rates)
check('turn test finds a 0.6 s lag', lag and near(lag[0], 0.6, 0.051) and lag[1] < -0.95, str(lag))
check('turn test needs movement', d.best_lag(vt, slide, [(r[0], r[1], 1.0) for r in rates]) is None)

# ---- privacy guard ----
try:
    d.main(['--camera', 'garmin', '--out', str(ROOT / 'tools' / 'tmp-out'), 'x.MP4'])
    check('refuses an output folder in the repository outside data/', False)
except SystemExit as e:
    check('refuses an output folder in the repository outside data/', e.code == 2 and not (ROOT / 'tools' / 'tmp-out').exists())

with tempfile.TemporaryDirectory() as tmp:
    fake = Path(tmp) / 'repo'
    (fake / 'tools').mkdir(parents=True)
    check('privacy guard accepts data/ before it exists',
          d.inside(fake / 'data' / 'work', fake / 'data') and not d.inside(fake / 'tools' / 'x', fake / 'data'))
    check('privacy guard sees through .. before data/ exists',
          d.inside(fake / 'data' / '..' / 'tools' / 'x', fake) and not d.inside(fake / 'data' / '..' / 'tools', fake / 'data'))
    (Path(tmp) / 'link').symlink_to(fake / 'tools')
    check('privacy guard follows symbolic links', d.inside(Path(tmp) / 'link' / 'out', fake))
    (fake / 'data').mkdir()
    check('privacy guard sees through ..',
          d.inside(fake / 'data' / '..' / 'tools' / 'x', fake) and not d.inside(fake / 'data' / '..' / 'tools', fake / 'data'))
    (fake / 'data' / 'sub').symlink_to(fake / 'tools')
    check('a link from data/ into the repo is not data/', not d.inside(fake / 'data' / 'sub' / 'out', fake / 'data'))
    wt = Path(tmp) / 'worktree'
    (wt / 'tools').mkdir(parents=True)
    (wt / 'data').symlink_to(fake / 'data')
    (fake / 'data' / 'wt-sub').symlink_to(wt / 'tools')
    check('worktree with linked data/ allows data/ and blocks repo paths',
          d.inside(wt / 'data' / 'work', wt / 'data')
          and not d.inside(wt / 'data' / 'work', wt)
          and d.inside(wt / 'tools' / '..' / 'tools' / 'x', wt)
          and not d.inside(wt / 'tools' / '..' / 'tools', wt / 'data')
          and d.inside(wt / 'data' / 'wt-sub' / 'out', wt)
          and not d.inside(wt / 'data' / 'wt-sub' / 'out', wt / 'data'))
other_case = Path(str(ROOT).swapcase())
check('privacy guard sees through letter case on a case-insensitive disk',
      not other_case.exists() or d.inside(other_case / 'tools', ROOT))
for bad in (['--every-m', '0'], ['--every-s', '-1'], ['--max-gap-s', '0'], ['--tolerance-ms', '-1']):
    try:
        d.main(['--camera', 'garmin', '--out', '/nonexistent-dir', *bad, 'x.MP4'])
        check('refuses ' + ' '.join(bad), False)
    except SystemExit as e:
        check('refuses ' + ' '.join(bad), e.code == 2)

# ---- colour-correction wiring, cache validity, and symlink guards ----
with tempfile.TemporaryDirectory() as tmp:
    tdir = Path(tmp)
    unfitted = tdir / 'unfitted.json'
    unfitted.write_text('{"schema_version": 1, "fitted": false, "default_active": false, "profiles": {}}')
    try:
        d.main(['--camera', 'garmin', '--out', str(tdir / 'out'), '--stills', '--colour-correct',
                '--colour-profile', str(unfitted), 'x.MP4'])
        check('refuses --colour-correct when profile is unfitted', False)
    except SystemExit as e:
        check('refuses --colour-correct when profile is unfitted', e.code == 2)
    res_off = d.apply_still_colour(tdir / 'missing.jpg', 'garmin', profile_path=unfitted, enabled=False)
    res_auto = d.apply_still_colour(tdir / 'missing.jpg', 'garmin', profile_path=unfitted, enabled=None)
    check('apply_still_colour no-ops when disabled or unfitted',
          res_off['applied'] is False and res_off['reason'] == 'disabled'
          and res_auto['applied'] is False and res_auto['reason'] == 'unfitted')

    # Cache validity: raw still must miss cache when verified profile is active; corrected still must preserve metadata
    # on a hit, and miss cache when switched back to --no-colour-correct or when profile fingerprint / lighting changes.
    from PIL import Image
    import json
    spec_cc = importlib.util.spec_from_file_location('dashcam_colour', ROOT / 'tools' / 'dashcam_colour.py')
    dc = importlib.util.module_from_spec(spec_cc)
    spec_cc.loader.exec_module(dc)

    prof_a = {
        'schema_version': 1, 'fitted': True, 'default_active': True, 'mode': 'matrix',
        'profiles': {'garmin': {'default_lighting': 'overcast', 'lighting': {
            'overcast': {'mode': 'matrix', 'verified_reference': True, 'default_active': True,
                         'tone_curve_knots': [i / 16.0 for i in range(17)], 'wb_gains': [1.0, 1.0, 1.0],
                         'matrix_3x3': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 'fingerprint': 'stale_fp'},
            'sun': {'mode': 'matrix', 'verified_reference': True, 'default_active': True,
                    'tone_curve_knots': [i / 16.0 for i in range(17)], 'wb_gains': [1.05, 1.0, 0.95],
                    'matrix_3x3': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 'fingerprint': 'stale_sun'},
            'low-sun': {'mode': 'matrix', 'verified_reference': True, 'default_active': True,
                        'tone_curve_knots': [i / 16.0 for i in range(17)], 'wb_gains': [0.92, 1.0, 1.12],
                        'matrix_3x3': [[1, 0, 0], [0, 1, 0], [0, 0, 1]], 'fingerprint': 'stale_low'},
        }}},
    }
    # Edit wb_gains while deliberately leaving the stored 'fingerprint' string unchanged!
    prof_b = json.loads(json.dumps(prof_a))
    prof_b['profiles']['garmin']['lighting']['overcast']['wb_gains'] = [1.04, 1.0, 0.96]
    # Nominal (default_active=False) sun profile paired with verified overcast
    prof_nom_sun = json.loads(json.dumps(prof_a))
    prof_nom_sun['profiles']['garmin']['lighting']['sun']['verified_reference'] = False
    prof_nom_sun['profiles']['garmin']['lighting']['sun']['default_active'] = False
    pa_path, pb_path, pns_path = tdir / 'prof_a.json', tdir / 'prof_b.json', tdir / 'prof_nom_sun.json'
    pa_path.write_text(json.dumps(prof_a))
    pb_path.write_text(json.dumps(prof_b))
    pns_path.write_text(json.dumps(prof_nom_sun))

    still_p = tdir / 'frame.jpg'
    Image.new('RGB', (32, 32), (100, 120, 140)).save(still_p, format='JPEG')
    # Pre-existing raw JPEG must NOT be returned as a cache hit when correction is enabled
    miss_raw = d._check_still_cache(still_p, dict(camera='garmin', lighting='overcast', profile_path=pa_path, enabled=True))
    check('pre-existing raw JPEG misses cache when colour correction is active', miss_raw is None)
    # Apply correction -> stamps JPEG comment -> cache hit preserves applied=True and lighting='overcast'
    dc.correct_still_file(still_p, still_p, camera='garmin', lighting='overcast', profile_path=pa_path, enabled=True)
    hit_cc = d._check_still_cache(still_p, dict(camera='garmin', lighting='overcast', profile_path=pa_path, enabled=None))
    check('corrected JPEG cache hit preserves applied=True and lighting metadata',
          hit_cc is not None and hit_cc['applied'] is True and hit_cc['lighting'] == 'overcast', str(hit_cc))
    # Switching to --no-colour-correct, another lighting override, or editing wb_gains (even with stale fingerprint string) must invalidate cache
    miss_off = d._check_still_cache(still_p, dict(camera='garmin', lighting='overcast', profile_path=pa_path, enabled=False))
    miss_light = d._check_still_cache(still_p, dict(camera='garmin', lighting='sun', profile_path=pa_path, enabled=None))
    miss_fp = d._check_still_cache(still_p, dict(camera='garmin', lighting='overcast', profile_path=pb_path, enabled=None))
    check('cache invalidates on --no-colour-correct, lighting change, and live coefficient edit',
          miss_off is None and miss_light is None and miss_fp is None)

    # Auto-lighting cache: hits on identical midday bright sun scene; misses on coefficient edit, timestamp shift to low-sun,
    # and forced nominal sun JPEG checked under auto policy (enabled=None).
    import numpy as np
    sun_still = tdir / 'sun_auto.jpg'
    sun_arr = np.vstack([np.full((32, 64, 3), 245, dtype=np.uint8), np.full((32, 64, 3), 28, dtype=np.uint8)])
    Image.fromarray(sun_arr).save(sun_still, format='JPEG', quality=92)
    res_auto_sun = dc.correct_still_file(
        sun_still, sun_still, camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00',
        profile_path=pa_path, enabled=None,
    )
    hit_auto_sun = d._check_still_cache(
        sun_still, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pa_path, enabled=None),
    )
    miss_auto_upd = d._check_still_cache(
        sun_still, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pb_path, enabled=None),
    )
    miss_auto_time = d._check_still_cache(
        sun_still, dict(camera='garmin', lighting='auto', halifax='2026-12-01 07:50:00', profile_path=pa_path, enabled=None),
    )
    check('auto-lighting cache hits on identical bright sun scene and invalidates on coeff edit or low-sun time shift',
          res_auto_sun['lighting'] == 'sun'
          and hit_auto_sun is not None and hit_auto_sun['applied'] is True and hit_auto_sun['lighting'] == 'sun'
          and miss_auto_upd is None and miss_auto_time is None,
          str((res_auto_sun, hit_auto_sun, miss_auto_upd, miss_auto_time)))

    nom_sun_still = tdir / 'nom_sun.jpg'
    Image.fromarray(sun_arr).save(nom_sun_still, format='JPEG', quality=92)
    res_forced_nom = dc.correct_still_file(
        nom_sun_still, nom_sun_still, camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00',
        profile_path=pns_path, enabled=True,
    )
    miss_nom_auto = d._check_still_cache(
        nom_sun_still, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pns_path, enabled=None),
    )
    check('forced nominal sun JPEG does not cache-hit a later auto (enabled=None) request',
          res_forced_nom['applied'] is True and res_forced_nom['lighting'] == 'sun' and miss_nom_auto is None,
          str((res_forced_nom, miss_nom_auto)))

    # Mixed eligibility (verified overcast + nominal sun): sunny frame stays raw under auto, hits cache on rerun,
    # and invalidates once sun becomes eligible (pa_path), forced (enabled=True), or timestamp shifts to low-sun!
    auto_raw_sun = tdir / 'auto_raw_sun.jpg'
    Image.fromarray(sun_arr).save(auto_raw_sun, format='JPEG', quality=92)
    res_auto_nom = dc.correct_still_file(
        auto_raw_sun, auto_raw_sun, camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00',
        profile_path=pns_path, enabled=None,
    )
    dc.stamp_raw_still_cache_meta(auto_raw_sun, stream='0:v:0', auto_raw_info=res_auto_nom)
    hit_auto_nom = d._check_still_cache(
        auto_raw_sun, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pns_path, enabled=None),
    )
    miss_now_verified = d._check_still_cache(
        auto_raw_sun, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pa_path, enabled=None),
    )
    miss_now_forced = d._check_still_cache(
        auto_raw_sun, dict(camera='garmin', lighting='auto', halifax='2026-12-01 12:15:00', profile_path=pns_path, enabled=True),
    )
    miss_now_low = d._check_still_cache(
        auto_raw_sun, dict(camera='garmin', lighting='auto', halifax='2026-12-01 07:50:00', profile_path=pns_path, enabled=None),
    )
    check('auto-mode raw sunny frame (nominal sun + verified overcast) caches on rerun and invalidates on eligibility/time change',
          res_auto_nom['applied'] is False and res_auto_nom['lighting'] == 'sun'
          and hit_auto_nom is not None and hit_auto_nom['applied'] is False and hit_auto_nom['cached'] is True
          and miss_now_verified is None and miss_now_forced is None and miss_now_low is None,
          str((res_auto_nom, hit_auto_nom, miss_now_verified, miss_now_forced, miss_now_low)))

    # Unlabelled Piqo FL clip (no FH/FL in clip_name, resolved via 848px width): raw FL sun still caches while
    # piqo-fl sun is nominal and invalidates as soon as piqo-fl sun becomes eligible (with or without explicit width).
    prof_fl_nom = {
        'schema_version': 1, 'fitted': True, 'default_active': True, 'mode': 'matrix',
        'profiles': {'piqo-fl': json.loads(json.dumps(prof_nom_sun['profiles']['garmin']))},
    }
    prof_fl_ver = {
        'schema_version': 1, 'fitted': True, 'default_active': True, 'mode': 'matrix',
        'profiles': {'piqo-fl': json.loads(json.dumps(prof_a['profiles']['garmin']))},
    }
    fl_nom_p, fl_ver_p = tdir / 'fl_nom.json', tdir / 'fl_ver.json'
    fl_nom_p.write_text(json.dumps(prof_fl_nom))
    fl_ver_p.write_text(json.dumps(prof_fl_ver))
    fl_still = tdir / 'unlabelled_fl.jpg'
    fl_arr = np.vstack([np.full((32, 848, 3), 245, dtype=np.uint8), np.full((32, 848, 3), 28, dtype=np.uint8)])
    Image.fromarray(fl_arr).save(fl_still, format='JPEG', quality=92)
    res_fl = dc.correct_still_file(
        fl_still, fl_still, camera='piqo-side', clip_name='clip001.mp4',
        lighting='auto', halifax='2026-12-01 12:15:00', profile_path=fl_nom_p, enabled=None,
    )
    dc.stamp_raw_still_cache_meta(fl_still, stream='0:v:0', auto_raw_info=res_fl)
    hit_fl_hdr = d._check_still_cache(
        fl_still, dict(camera='piqo-side', clip_name='clip001.mp4', lighting='auto',
                       halifax='2026-12-01 12:15:00', profile_path=fl_nom_p, enabled=None),
    )
    miss_fl_hdr = d._check_still_cache(
        fl_still, dict(camera='piqo-side', clip_name='clip001.mp4', lighting='auto',
                       halifax='2026-12-01 12:15:00', profile_path=fl_ver_p, enabled=None),
    )
    miss_fl_w = d._check_still_cache(
        fl_still, dict(camera='piqo-side', clip_name='clip001.mp4', width=848, lighting='auto',
                       halifax='2026-12-01 12:15:00', profile_path=fl_ver_p, enabled=None),
    )
    miss_fl_w0 = d._check_still_cache(
        fl_still, dict(camera='piqo-side', clip_name='clip001.mp4', width=0, lighting='auto',
                       halifax='2026-12-01 12:15:00', profile_path=fl_ver_p, enabled=None),
    )
    check('unlabelled Piqo FL still resolves width in cache lookup and invalidates when piqo-fl sun becomes eligible',
          res_fl['camera'] == 'piqo-fl' and res_fl['applied'] is False
          and hit_fl_hdr is not None and hit_fl_hdr['applied'] is False and hit_fl_hdr['cached'] is True
          and miss_fl_hdr is None and miss_fl_w is None and miss_fl_w0 is None,
          str((res_fl, hit_fl_hdr, miss_fl_hdr, miss_fl_w, miss_fl_w0)))

    # Partial-profile rerun (Garmin fitted, Piqo unfitted): raw Piqo cache check must NEVER crash on None.get();
    # untagged legacy raw misses once, and v2-stamped raw hits cleanly on rerun!
    piqo_still = tdir / 'piqo_raw.jpg'
    Image.new('RGB', (32, 32), (80, 90, 100)).save(piqo_still, format='JPEG', quality=90)
    piqo_colour = dict(camera='piqo-side', clip_name='2026_1201_FH', lighting='auto', profile_path=pa_path, enabled=None)
    miss_legacy_piqo = d._check_still_cache(piqo_still, piqo_colour)
    dc.stamp_raw_still_cache_meta(piqo_still, stream='0:v:0')
    hit_v2_piqo = d._check_still_cache(piqo_still, piqo_colour)
    check('partial-profile Piqo rerun invalidates untagged legacy raw and hits v2 raw cache cleanly without crashing',
          miss_legacy_piqo is None
          and hit_v2_piqo is not None and hit_v2_piqo['applied'] is False and hit_v2_piqo['cached'] is True,
          str((miss_legacy_piqo, hit_v2_piqo)))

    # Multi-stream MP4 regression: save_still must refresh an untagged legacy blue JPEG from stream 0:v:0 (red),
    # stamp it losslessly with v2 raw metadata, and cache-hit on rerun without re-decoding.
    import shutil, subprocess
    if shutil.which('ffmpeg'):
        ms_mp4 = tdir / 'multi.mp4'
        subprocess.run([
            'ffmpeg', '-v', 'error', '-y',
            '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=0.5:r=10',
            '-f', 'lavfi', '-i', 'color=c=blue:s=128x128:d=0.5:r=10',
            '-map', '0:v:0', '-map', '1:v:0',
            '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
            '-disposition:v:0', '0', '-disposition:v:1', 'default',
            str(ms_mp4),
        ], check=True)
        ms_out = tdir / 'ms_still.jpg'
        # Pre-seed an untagged legacy blue JPEG (as if extracted before -map 0:v:0)
        Image.new('RGB', (128, 128), (0, 0, 240)).save(ms_out, format='JPEG', quality=90)
        r1 = d.save_still(ms_mp4, [0.0, 0.1], 0, 0.0, ms_out, colour=piqo_colour)
        with Image.open(ms_out) as im_ms:
            arr_ms = np.asarray(im_ms.convert('RGB'), dtype=np.float64)
        r2 = d.save_still(ms_mp4, [0.0, 0.1], 0, 0.0, ms_out, colour=piqo_colour)
        check('save_still refreshes untagged legacy still from 0:v:0 (red) and hits v2 raw cache on rerun',
              arr_ms.shape[:2] == (64, 64) and float(arr_ms[..., 0].mean()) > 180 and float(arr_ms[..., 2].mean()) < 40
              and not r1.get('cached') and bool(r2.get('cached')) and r2.get('applied') is False,
              f'shape={arr_ms.shape} mean={arr_ms.mean(axis=(0, 1)).round(1).tolist()} r1={r1} r2={r2}')

    # Symlink guard in save_still & write_json + linked worktree/main checkout root guard + misplaced data/ symlink
    bad_dst = tdir / 'bad_still.jpg'
    tracked_target = ROOT / 'tools' / '.should-never-exist-frames-test'
    bad_dst.symlink_to(tracked_target)
    sym_ok = True
    for fn in (
        lambda: d.save_still(tdir / 'x.mp4', [0.0], 0, 0.0, bad_dst),
        lambda: d.write_json(bad_dst, {'x': 1}),
    ):
        try:
            fn()
            sym_ok = False
        except ValueError:
            pass
    roots_ok = True
    for ar in d._guarded_repo_roots():
        for cand_bad in (ar / 'tools' / '.should-never-exist', ar / 'TOOLS' / '.should-never-exist'):
            if cand_bad.parent.exists():
                try:
                    d._assert_private_path(cand_bad, 'test')
                    roots_ok = False
                except ValueError:
                    pass
    bad_data_repo = tdir / 'bad-data-repo'
    (bad_data_repo / 'tools').mkdir(parents=True)
    (bad_data_repo / 'data').symlink_to(bad_data_repo / 'tools')
    for cand_bad in (bad_data_repo / 'tools' / 'evil.jpg', bad_data_repo / 'data' / 'evil.jpg'):
        try:
            d._assert_private_path(cand_bad, 'test', repo=bad_data_repo)
            roots_ok = False
        except ValueError:
            pass
    check('save_still, write_json, linked checkout guards, and misplaced data/ symlink reject tracked paths',
          sym_ok and roots_ok and not tracked_target.exists())

print(f'{len(FAILS)} failed' if FAILS else 'all passed')
sys.exit(1 if FAILS else 0)
