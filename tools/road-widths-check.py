#!/usr/bin/env python3
"""Check road width and middle-line corrections against rules 1 to 8 and rulings."""
import ast, contextlib, copy, io, json, math, os, sys, tempfile, types
from unittest.mock import patch
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'pipeline'))
import dashcam_corrections
from dashcam_corrections import correct_road_widths

FAILURES = []


def check(ok, msg):
    if not ok: FAILURES.append(msg); print(f'FAIL {msg}', file=sys.stderr)
def poly_len(pts): return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
def stations(pts):
    out = [0.0]
    for a, b in zip(pts, pts[1:]): out.append(out[-1] + math.dist(a, b))
    return out
def list_ids(obj):
    if isinstance(obj, list): return {id(obj)} | set().union(*(list_ids(x) for x in obj))
    return set().union(*(list_ids(v) for v in obj.values())) if isinstance(obj, dict) and obj else set()
def project_pt(p, pts):
    best, along = (math.inf, 0.0), 0.0
    for a, b in zip(pts, pts[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        seg = math.hypot(dx, dy)
        if seg > 0:
            t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (seg * seg)))
            d = math.dist(p, (a[0] + t * dx, a[1] + t * dy))
            if d < best[0]: best = (d, along + t * seg)
            along += seg
    return best
def turn_deg(a, b, c):
    ux, uy, vx, vy = b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]
    lu, lv = math.hypot(ux, uy), math.hypot(vx, vy)
    return 0.0 if not lu or not lv else math.degrees(math.acos(max(-1.0, min(1.0, (ux * vx + uy * vy) / (lu * lv)))))
def last_turn(pts, end):
    return 0.0 if len(pts) < 3 else (turn_deg(pts[0], pts[1], pts[2]) if end == 0 else turn_deg(pts[-3], pts[-2], pts[-1]))
def old_turn_near(p, old_pts, radius=10.0):
    return max((turn_deg(a, b, c) for a, b, c in zip(old_pts, old_pts[1:], old_pts[2:]) if math.dist(p, b) <= radius), default=0.0)
def make_road(rid, name, pts, hw=3.6, kind=1, bridge=False, **extra):
    return dict(id=rid, name=name, kind=kind, halfWidth=hw, bridge=bridge, pts=pts, washboard=False, **extra)
def seg_cross(a, b, c, d):
    ax, ay, bx, by = b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]
    denom = ax * by - ay * bx
    if abs(denom) < 1e-12: return None
    dx, dy = c[0] - a[0], c[1] - a[1]
    t, u = (dx * by - dy * bx) / denom, (dx * ay - dy * ax) / denom
    return (t, [a[0] + t * ax, a[1] + t * ay]) if 0.0 <= t <= 1.0 and 0.0 <= u <= 1.0 else None


def find_crossing(pts, new_line, end, limit=15.0):
    """Return (seg_index, point) for the crossing nearest `end` within `limit` m along `pts`, or None."""
    walked = 0.0
    for i in (range(len(pts) - 1) if end == 0 else range(len(pts) - 2, -1, -1)):
        if walked >= limit: break
        a, b = pts[i], pts[i + 1]
        seg = math.dist(a, b)
        hits = []
        for c, d in zip(new_line, new_line[1:]):
            res = seg_cross(a, b, c, d)
            if res:
                t, pt = res
                along = walked + (t * seg if end == 0 else (1.0 - t) * seg)
                if along <= limit + 1e-9: hits.append((along, pt))
        if hits: return i, min(hits, key=lambda h: h[0])[1]
        walked += seg
    return None


def offset_and_extend(line, shift=2.0, ext=200.0, step=10.0):
    """Move a line sideways by `shift` metres and extend both ends by `ext` metres."""
    shifted = []
    for i, p in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        norm = math.hypot(dx, dy)
        shifted.append([round(p[0] + shift * dy / norm, 3), round(p[1] - shift * dx / norm, 3)])
    n_ext = int(round(ext / step))
    dx0, dy0 = shifted[1][0] - shifted[0][0], shifted[1][1] - shifted[0][1]
    dx1, dy1 = shifted[-1][0] - shifted[-2][0], shifted[-1][1] - shifted[-2][1]
    l0, l1 = math.hypot(dx0, dy0), math.hypot(dx1, dy1)
    pre = [[round(shifted[0][0] - dx0 / l0 * step * k, 3), round(shifted[0][1] - dy0 / l0 * step * k, 3)] for k in range(n_ext, 0, -1)]
    post = [[round(shifted[-1][0] + dx1 / l1 * step * k, 3), round(shifted[-1][1] + dy1 / l1 * step * k, 3)] for k in range(1, n_ext + 1)]
    return pre + shifted + post


def check_outer(label, side, piece, old_pts, st, cut_s, old_hw):
    check(abs(piece['halfWidth'] - old_hw) <= 1e-9, f'{label} [rule-3-{side}-hw]: outer halfWidth {piece["halfWidth"]} != {old_hw}')
    if side == 'start':
        kept = [old_pts[i] for i, s in enumerate(st) if s <= cut_s - 1.0]
        check(piece['pts'][:len(kept)] == kept, f'{label} [rule-3-start-pts]: outer start altered ({len(kept)} pts)')
        _, cut_got = project_pt(piece['pts'][-1], old_pts)
    else:
        kept = [old_pts[i] for i, s in enumerate(st) if s >= cut_s + 1.0]
        check(piece['pts'][-len(kept):] == kept, f'{label} [rule-3-end-pts]: outer end altered ({len(kept)} pts)')
        _, cut_got = project_pt(piece['pts'][0], old_pts)
    max_off = max(project_pt(q, old_pts)[0] for q in piece['pts'])
    check(max_off <= 0.01 and abs(cut_got - cut_s) <= 0.05, f'{label} [rule-3-{side}-cut]: cut at s={cut_got:.2f} m (max off {max_off:.4f} m), want {cut_s:.2f} m')
def expected_tapers(w0, w1, n):
    return [[round(w0 + (w1 - w0) * i / n, 4), round(w0 + (w1 - w0) * (i + 1) / n, 4)] for i in range(n)]


def check_taper(label, side, pieces, old_w, new_w, avail, rule_pavement=None, old_pavement=None):
    if avail <= 0: return
    check(len(pieces) >= 1, f'{label} [rule-5-taper]: {side} has {len(pieces)} taper pieces for {avail:.2f} m')
    if not pieces: return
    tlen, hi = sum(poly_len(p['pts']) for p in pieces), math.hypot(avail, 6.0) + 1.0
    check(avail - 1.0 <= tlen <= hi, f'{label} [rule-5-taper-len]: {side} taper length {tlen:.2f} m outside [{avail - 1.0:.2f}, {hi:.2f}]')
    w0, w1 = (old_w / 2.0, new_w / 2.0) if side == 'start' else (new_w / 2.0, old_w / 2.0)
    want_tapers = expected_tapers(w0, w1, len(pieces))
    want_pav = rule_pavement if rule_pavement is not None else old_pavement
    for i, (p, want_t) in enumerate(zip(pieces, want_tapers)):
        plen = poly_len(p['pts'])
        check(len(p['pts']) == 2 and plen <= 10.0 + 1e-6, f'{label} [rule-5-piece-len]: {side} piece {p["id"]} pts={len(p["pts"])} len={plen:.3f} m')
        want_hw = w0 + (w1 - w0) * (i + 1) / (len(pieces) + 1)
        check(math.isclose(p['halfWidth'], want_hw, rel_tol=0, abs_tol=1e-12),
              f'{label} [taper-hw]: {side} piece {p["id"]} halfWidth {p["halfWidth"]} != {want_hw}')
        check(p.get('taper') == want_t, f'{label} [taper-ends]: {side} piece {p["id"]} taper {p.get("taper")!r} != {want_t!r}')
        check(p.get('pavement') == want_pav and (('pavement' in p) == (want_pav is not None)),
              f'{label} [taper-pavement]: {side} piece {p["id"]} pavement {p.get("pavement")!r} != {want_pav!r}')
    for a, b in zip(pieces, pieces[1:]):
        if isinstance(a.get('taper'), list) and isinstance(b.get('taper'), list):
            check(a['taper'][1] == b['taper'][0], f'{label} [taper-meet]: {side} {a["id"]}->{b["id"]} {a["taper"]} vs {b["taper"]}')
    # Order full widths (2 * halfWidth) from old width toward new width.
    taper_ws = [2.0 * p['halfWidth'] for p in (pieces if side == 'start' else reversed(pieces))]
    ws = [old_w, *taper_ws, new_w]
    steps, sign = [b - a for a, b in zip(ws, ws[1:])], (1.0 if new_w >= old_w else -1.0)
    if abs(new_w - old_w) > 1e-9:
        min_s = min(s * sign for s in steps)
        check(min_s > 0, f'{label} [rule-5-monotone]: {side} min signed width step {min_s:.3f} m <= 0')
    max_step = max(abs(s) for s in steps)
    check(max_step <= 1.0 + 1e-6, f'{label} [rule-5-width-step]: {side} max width step {max_step:.3f} m (half {max_step / 2:.3f} m) > 1.0 m')
    if len(taper_ws) >= 2:
        inner = [abs(b - a) for a, b in zip(taper_ws, taper_ws[1:])]
        spread, end_diff = max(inner) - min(inner), abs(abs(taper_ws[0] - old_w) - abs(new_w - taper_ws[-1]))
        check(spread <= 0.05, f'{label} [rule-5-even-widths]: {side} inner width step spread {spread:.3f} m > 0.05 m')
        check(end_diff <= 0.05, f'{label} [rule-5-even-ends]: {side} end width steps differ by {end_diff:.3f} m')


def check_side_street(label, old_r, new_r, old_pts, combined, lo_chg, hi_chg, key):
    rid = old_r['id']
    check(new_r.get('correction') != key, f'{label} [rule-8-other]: road {rid} should not carry {key!r}')
    if old_r['bridge']:
        check(new_r == old_r, f'{label} [rule-7-bridge]: bridge {rid} changed')
        return
    ends = [end for end in (0, -1) if project_pt(old_r['pts'][end], old_pts)[0] <= 2.5
            and lo_chg <= project_pt(old_r['pts'][end], old_pts)[1] <= hi_chg]
    if not ends:
        check(new_r == old_r, f'{label} [rule-7-untouched]: road {rid} changed unexpectedly')
        return
    for k, v in old_r.items():
        if k != 'pts': check(new_r.get(k) == v, f'{label} [rule-7-fields]: road {rid} field {k!r} changed')
    old_p, new_p = old_r['pts'], new_r['pts']
    check(len(new_p) >= 2, f'{label} [rule-7-pts]: road {rid} has {len(new_p)} pts (< 2)')
    if len(new_p) < 2: return
    # R1/R2: reconnected side streets stay at least 1.0 m apart.
    min_seg = min(math.dist(u, v) for u, v in zip(new_p, new_p[1:]))
    check(min_seg >= 1.0 - 1e-6, f'{label} [rule-7-spacing]: road {rid} shortest segment {min_seg:.3f} m < 1.0 m')
    for end in ends:
        gap, d_end = project_pt(old_p[end], combined)[0], project_pt(new_p[end], combined)[0]
        check(d_end <= 0.05 + 1e-6, f'{label} [rule-7-snap]: road {rid} end {end} is {d_end:.4f} m off new line (> 0.05 m)')
        old_t, new_t = last_turn(old_p, end), last_turn(new_p, end)
        check(new_t <= 60.0 + 1e-6 or new_p == old_p, f'{label} [rule-7-turn]: road {rid} end {end} turns {new_t:.2f} deg (> 60; old {old_t:.2f})')
        if len(ends) != 1: continue
        if gap <= 0.05:
            check(new_p == old_p, f'{label} [rule-7-online]: road {rid} changed despite {gap:.3f} m gap')
            continue
        cross = find_crossing(old_p, combined, end, limit=15.0)
        if cross is not None:
            seg_i, cross_pt = cross
            kept = list(old_p[seg_i + 1:] if end == 0 else old_p[:seg_i + 1])
            # R2: an old point less than 1.0 m from the crossing may be dropped (never below 2 points).
            while len(kept) > 1 and math.dist(cross_pt, kept[0 if end == 0 else -1]) < 1.0:
                kept.pop(0 if end == 0 else -1)
            got_kept = new_p[1:] if end == 0 else new_p[:-1]
            check(len(new_p) == len(kept) + 1, f'{label} [rule-7a-count]: road {rid} has {len(new_p)} pts, want {len(kept) + 1}')
            check(got_kept == kept, f'{label} [rule-7a-keep]: road {rid} did not keep exact points past crossing')
            d_cross = math.dist(new_p[end], cross_pt)
            check(d_cross <= 0.05 + 1e-6, f'{label} [rule-7a-cross]: road {rid} end {d_cross:.4f} m off crossing')
        elif gap < 1.0:
            check(len(new_p) == len(old_p), f'{label} [rule-7b-count]: road {rid} has {len(new_p)} pts, want {len(old_p)} (gap {gap:.3f} m)')
            got_kept, want_kept = (new_p[1:], old_p[1:]) if end == 0 else (new_p[:-1], old_p[:-1])
            check(got_kept == want_kept, f'{label} [rule-7b-keep]: road {rid} moved non-end points')
        else:
            check(len(new_p) == len(old_p) + 1, f'{label} [rule-7c-count]: road {rid} has {len(new_p)} pts, want {len(old_p) + 1} (gap {gap:.3f} m)')
            got_kept = new_p[1:] if end == 0 else new_p[:-1]
            check(got_kept == old_p, f'{label} [rule-7c-keep]: road {rid} moved original points')


def verify_case(label, roads_in, area, street, target_id, observations=None):
    before, max_old_id = copy.deepcopy(roads_in), max(r['id'] for r in roads_in)
    old_target = next(r for r in before if r['id'] == target_id)
    call = (lambda rs: correct_road_widths(rs, area)) if observations is None else (lambda rs: correct_road_widths(rs, area, observations))
    out = call(roads_in)
    check(out is not roads_in, f'{label} [input-immutable]: returned same list object')
    check(roads_in == before, f'{label} [input-immutable]: input changed ({sum(a != b for a, b in zip(roads_in, before))} roads)')
    # Rule 8: running twice gives the same result as once.
    out_snap = copy.deepcopy(out)
    out2 = call(out)
    check(out == out_snap, f'{label} [input-immutable]: second call mutated input')
    check(out2 == out, f'{label} [rule-8-idempotent]: second call changed output ({len(out)} -> {len(out2)} roads)')
    # Rule 3: unique ids, original id on first piece, new ids above highest id.
    ids = [r['id'] for r in out]
    check(len(ids) == len(set(ids)), f'{label} [rule-3-unique-ids]: {len(ids) - len(set(ids))} duplicate ids')
    first_matches = [r for r in out if r['id'] == target_id]
    new_pieces = sorted((r for r in out if r['id'] > max_old_id), key=lambda r: r['id'])
    check(len(first_matches) == 1, f'{label} [rule-3-orig-id]: expected 1 road with id {target_id}, got {len(first_matches)}')
    if len(first_matches) != 1: return None, out
    ordered, key = [first_matches[0], *new_pieces], f'width:{street["name"]}'
    missing_tag = sum(r.get('correction') != key for r in ordered)
    check(missing_tag == 0, f'{label} [rule-8-tag]: {missing_tag}/{len(ordered)} target pieces missing correction={key!r}')
    old_pts, st, total_len = old_target['pts'], stations(old_target['pts']), poly_len(old_target['pts'])
    d0, d1 = math.dist(ordered[0]['pts'][0], old_pts[0]), math.dist(ordered[-1]['pts'][-1], old_pts[-1])
    check(d0 <= 1e-6, f'{label} [rule-3-first-point]: original id {target_id} starts {d0:.4f} m off old start')
    check(d1 <= 1e-6, f'{label} [rule-3-last-point]: last piece {ordered[-1]["id"]} ends {d1:.4f} m off old end')
    # Rule 6 / R1: chaining, 1 m spacing, and turn <= old_turn_within_10m + 8 deg.
    for a, b in zip(ordered, ordered[1:]):
        gap = math.dist(a['pts'][-1], b['pts'][0])
        check(gap == 0.0, f'{label} [rule-6-chain]: piece {a["id"]} to {b["id"]} gap {gap:.6f} m != 0')
    min_seg = min(math.dist(u, v) for p in ordered for u, v in zip(p['pts'], p['pts'][1:]))
    check(min_seg >= 1.0 - 1e-6, f'{label} [rule-6-spacing]: shortest segment {min_seg:.3f} m < 1.0 m')
    combined = ordered[0]['pts'] + [q for p in ordered[1:] for q in p['pts'][1:]]
    worst = (0.0, 8.0, None)
    for a, b, c in zip(combined, combined[1:], combined[2:]):
        ang, lim = turn_deg(a, b, c), old_turn_near(b, old_pts, 10.0) + 8.0 + 1e-6
        if ang - lim > worst[0] - worst[1]: worst = (ang, lim, b)
    check(worst[0] <= worst[1], f'{label} [rule-6-turn]: max turn {worst[0]:.2f} deg > {worst[1]:.2f} deg at {worst[2]}')
    # Rule 4: middle piece follows line, uses data halfWidth, keeps all other fields.
    _, s_a = project_pt(street['line'][0], old_pts)
    _, s_b = project_pt(street['line'][-1], old_pts)
    forward = s_a < s_b
    s_lo, s_hi = (s_a, s_b) if forward else (s_b, s_a)
    want_line = street['line'] if forward else list(reversed(street['line']))
    mids = [i for i, p in enumerate(ordered) if abs(p['halfWidth'] - street['halfWidth']) <= 1e-9]
    check(len(mids) == 1, f'{label} [rule-4-middle]: expected 1 piece with halfWidth={street["halfWidth"]}, got {len(mids)}')
    if len(mids) != 1: return ordered, out
    mid_idx, mid = mids[0], ordered[mids[0]]
    e0, e1 = math.dist(mid['pts'][0], want_line[0]), math.dist(mid['pts'][-1], want_line[-1])
    check(max(e0, e1) <= 1e-6, f'{label} [rule-4-ends]: middle ends off data line by ({e0:.4f}, {e1:.4f}) m')
    dev = max(*(project_pt(q, want_line)[0] for q in mid['pts']), *(project_pt(q, mid['pts'])[0] for q in want_line))
    check(dev <= 0.05, f'{label} [rule-4-line]: middle piece deviates {dev:.4f} m from data line (> 0.05 m)')
    for p in ordered:
        for k, v in old_target.items():
            if k not in ('id', 'pts', 'halfWidth', 'correction', 'pavement'):
                check(p.get(k) == v, f'{label} [rule-4-fields]: piece {p["id"]} field {k!r}={p.get(k)!r}, want {v!r}')
    # Rule 3 outer parts and Rule 5 tapers.
    taper = street['taper']
    rule_pav, old_pav = street.get('pavement'), old_target.get('pavement')
    has_pre, has_post = s_lo > taper + 1.0, total_len - s_hi > taper + 1.0
    check('taper' not in mid, f'{label} [taper-mid]: middle piece must not have taper')
    check(mid.get('pavement') == (rule_pav if rule_pav is not None else old_pav),
          f'{label} [mid-pavement]: middle pavement {mid.get("pavement")!r}')
    if has_pre:
        check_outer(label, 'start', ordered[0], old_pts, st, s_lo - taper, old_target['halfWidth'])
        check('taper' not in ordered[0] and ordered[0].get('pavement') == old_pav and (('pavement' in ordered[0]) == (old_pav is not None)),
              f'{label} [outer-start-clean]: outer start gained taper or pavement')
    if has_post:
        check_outer(label, 'end', ordered[-1], old_pts, st, s_hi + taper, old_target['halfWidth'])
        check('taper' not in ordered[-1] and ordered[-1].get('pavement') == old_pav and (('pavement' in ordered[-1]) == (old_pav is not None)),
              f'{label} [outer-end-clean]: outer end gained taper or pavement')
    check_taper(label, 'start', ordered[1:mid_idx] if has_pre else ordered[:mid_idx], 2.0 * old_target['halfWidth'], 2.0 * street['halfWidth'], min(taper, s_lo), rule_pav, old_pav)
    check_taper(label, 'end', ordered[mid_idx + 1:-1] if has_post else ordered[mid_idx + 1:], 2.0 * old_target['halfWidth'], 2.0 * street['halfWidth'], min(taper, total_len - s_hi), rule_pav, old_pav)
    # Rule 7: side streets (a) cut within 15 m, (b) move end < 1 m, (c) add point; bridges untouched.
    lo_chg, hi_chg, by_id = max(0.0, s_lo - taper), min(total_len, s_hi + taper), {r['id']: r for r in out}
    for old_r in before:
        if old_r['id'] == target_id: continue
        new_r = by_id.get(old_r['id'])
        check(new_r is not None, f'{label} [rule-7-id]: other road {old_r["id"]} missing or id changed')
        if new_r is not None: check_side_street(label, old_r, new_r, old_pts, combined, lo_chg, hi_chg, key)
    return ordered, out


def check_no_shared_lists(label, roads_in, out, target_id, obs_obj):
    """R7: output must not share any list object with observations or changed input roads."""
    shared_obs = list_ids(out) & list_ids(obs_obj)
    check(not shared_obs, f'{label} [r7-shared-obs]: output shares {len(shared_obs)} list object(s) with observations')
    by_id = {r['id']: r for r in out}
    changed_in = [r for r in roads_in if r['id'] == target_id or by_id.get(r['id']) != r]
    shared_in = list_ids(out) & list_ids(changed_in)
    check(not shared_in, f'{label} [r7-shared-input]: output shares {len(shared_in)} list object(s) with changed input roads')


def expect_refuse(label, roads_in, area, obs, names, extra_token=None):
    """Require a ValueError naming the street (and optional side-street id) with a plain reason."""
    before, names = copy.deepcopy(roads_in), ((names,) if isinstance(names, str) else tuple(names))
    try:
        correct_road_widths(roads_in, area, obs)
    except ValueError as err:
        msg = str(err)
        check(roads_in == before, f'{label} [input-immutable]: input mutated before ValueError')
        check(any(n in msg for n in names), f'{label} [refuse-name]: ValueError {msg!r} does not name {names}')
        check(len(msg.strip()) > min(len(n) for n in names) + 2, f'{label} [refuse-reason]: ValueError {msg!r} lacks a plain reason')
        if extra_token is not None:
            check(str(extra_token) in msg, f'{label} [refuse-id]: ValueError {msg!r} does not name side street id {extra_token}')
        return
    except Exception as err:
        check(False, f'{label} [refuse-type]: got {type(err).__name__} ({err}), want ValueError naming {names}')
        return
    check(False, f'{label} [refuse-none]: expected ValueError naming {names}, got normal return')


def check_refusal(output, helpers, refusal):
    with tempfile.TemporaryDirectory() as folder:
        old = Path(folder) / 'roads.json'
        old.write_bytes(b'old')
        ns = dict(OUT=folder, os=os, contextlib=contextlib, roads=[dict(id=1, pts=[])], smooth_line=list, WASHBOARD=(),
                  AREA=types.SimpleNamespace(id='test', legacy_manifest=True))
        exec(compile(helpers, 'pipeline/23_bake_roads.py', 'exec'), ns)
        with patch.object(dashcam_corrections, 'correct_road_widths', side_effect=refusal):
            try:
                exec(compile(ast.Module(body=[output], type_ignores=[]), 'pipeline/23_bake_roads.py', 'exec'), ns)
            except BaseException as err:
                check(err is refusal, 'Road step replaced the refusal')
            else:
                check(False, 'Road step swallowed the refusal')
        check(old.read_bytes() == b'old', 'Refusal changed roads.json')
        check(not (Path(folder) / 'roads.json.new').exists(), 'Refusal left roads.json.new')


def check_road_bed_guard():
    """Execute the real MMM_ROAD_BED block from pipeline/23_bake_roads.py against stubbed road_ground."""
    tree = ast.parse((ROOT / 'pipeline/23_bake_roads.py').read_text(), filename='pipeline/23_bake_roads.py')
    main_fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'main')
    stmts = next(n for n in main_fn.body if isinstance(n, ast.With)).body
    start_i = max(i for i, s in enumerate(stmts) if isinstance(s, ast.Assign) and 'correct_road_widths' in ast.unparse(s)) + 1
    end_i = max(i for i, s in enumerate(stmts) if isinstance(s, ast.If) and 'MMM_ROAD_BED' in ast.unparse(s))
    block = ast.Module(body=stmts[start_i:end_i + 1], type_ignores=[])
    helpers = ast.Module(body=[n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name != 'main'], type_ignores=[])

    # Refuse a street inside the real output block.
    output = next(n for n in main_fn.body if isinstance(n, ast.With))
    for refusal in (ValueError('Main Street'), KeyboardInterrupt()):
        check_refusal(output, helpers, refusal)

    def run_snippet(roads, bed_env):
        moved = []
        rg = types.ModuleType('road_ground')
        rg.DemSampler, rg.keep_lines_before = (lambda *a, **k: None), (lambda *a, **k: {})
        def spy_move(*a, **k): moved.append(True); raise RuntimeError('SENTINEL_MOVE_TO_BED')
        rg.move_to_bed = spy_move
        bs = types.ModuleType('bridge_spans')
        bs.source_bridges = bs.recover_bridge_spans = bs.inferred_bridge_spans = bs.bridge_keep_boxes = lambda *a, **k: []
        ns = dict(contextlib=contextlib, os=types.SimpleNamespace(environ={'MMM_ROAD_BED': '1'} if bed_env else {}), json=json,
                  open=lambda *a, **k: io.StringIO('{"elements":[]}'), RAW='raw', manifest={'mid': [0, 0, 1, 1]},
                  AREA=types.SimpleNamespace(id='pointtupper', keep_roads=(), elevation=lambda *a: 'dtm'),
                  terrain=types.SimpleNamespace(OVERVIEW='.'), roads=copy.deepcopy(roads), finish_observed_roads=lambda r, *a: r)
        prev = {k: sys.modules.get(k) for k in ('road_ground', 'bridge_spans')}
        sys.modules['road_ground'], sys.modules['bridge_spans'] = rg, bs
        try:
            exec(compile(helpers, 'pipeline/23_bake_roads.py', 'exec'), ns)
            ns['transform'] = lambda: types.SimpleNamespace(TransformPoint=lambda x, y: (x, y, 0))
            exec(compile(block, 'pipeline/23_bake_roads.py', 'exec'), ns)
            return None, bool(moved)
        except BaseException as exc: return exc, bool(moved)
        finally:
            for k, v in prev.items():
                if v is None: sys.modules.pop(k, None)
                else: sys.modules[k] = v

    w_roads = [make_road(1, 'Reeves Street', [[0.0, 0.0], [10.0, 0.0]], correction='width:Reeves Street')]
    n_roads = [make_road(1, 'Other Road', [[0.0, 0.0], [10.0, 0.0]], correction='16nov:Other Road')]
    exc, moved = run_snippet(w_roads, True)
    ok_stop = (not moved) and isinstance(exc, (RuntimeError, ValueError, SystemExit)) and 'SENTINEL_MOVE_TO_BED' not in str(exc) and bool(str(exc).strip())
    check(ok_stop, f'r8-bed-guard [r8-width-stop]: MMM_ROAD_BED=1 with width: road got moved={moved}, exc={exc!r}')
    exc2, moved2 = run_snippet(n_roads, True)
    check(moved2 and 'SENTINEL_MOVE_TO_BED' in str(exc2), f'r8-bed-guard [r8-nonwidth-ok]: MMM_ROAD_BED=1 without width: got moved={moved2}, exc={exc2!r}')
    exc3, moved3 = run_snippet(w_roads, False)
    check(exc3 is None and not moved3, f'r8-bed-guard [r8-bed-off]: MMM_ROAD_BED unset got moved={moved3}, exc={exc3!r}')
    # Any refusal must leave the old roads.json whole: write beside it, then swap.
    text = ast.unparse(tree)
    check("open(f'{OUT}/roads.json', 'w')" not in text and "os.replace(f'{OUT}/roads.json.new', f'{OUT}/roads.json')" in text,
          'r8-swap: roads.json must be written beside the old file and swapped in')


def installed_taper_state(pieces, w1):
    """Return 'live' (no taper/pavement on 14 tapers), 'tapered' (all 14 with both and exact ends), or None."""
    outer, mid = pieces[0], pieces[8]
    if 'taper' in outer or 'pavement' in outer or 'taper' in mid or mid.get('pavement') != 'lane-paint':
        return None
    tapers = [*pieces[1:8], *pieces[9:16]]
    if all('taper' not in p and 'pavement' not in p for p in tapers):
        return 'live'
    want = [*expected_tapers(3.6, w1, 7), *expected_tapers(w1, 3.6, 7)]
    if all(p.get('pavement') == 'lane-paint' and p.get('taper') == t for p, t in zip(tapers, want)):
        return 'tapered'
    return None


def check_installed(roads, street):
    # The west end keeps the old id. The split adds seven tapers on each side.
    ids = [236, *range(1523, 1538)]
    tag = 'width:' + street['name']
    pieces = sorted((r for r in roads if r['id'] in ids or r.get('correction') == tag),
                    key=lambda r: r['id'])
    check([p['id'] for p in pieces] == ids, 'Installed Reeves pieces missing or duplicated')
    if len(pieces) != len(ids):
        return
    for piece, step in zip(pieces, [*range(9), *range(7, 0, -1)]):
        rid = piece['id']
        check(piece.get('correction') == tag and piece['name'] == street['name'],
              f'Reeves {rid} [rule-8-tag]: wrong name or correction')
        width = 3.6 + (street['halfWidth'] - 3.6) * step / 8
        check(math.isclose(piece['halfWidth'], width), f'Reeves {rid} [rule-5-width]: expected {width}')
    for a, b in zip(pieces, pieces[1:]):
        check(a['pts'][-1] == b['pts'][0], f"Reeves [rule-6-chain]: gap after {a['id']}")
    mid = pieces[8]
    check(mid['pts'] in (street['line'], street['line'][::-1]), 'Wrong installed Reeves line')
    state = installed_taper_state(pieces, street['halfWidth'])
    check(state in ('live', 'tapered'), 'Installed Reeves taper pieces must be all-live or all-tapered, never mixed')
    total = sum(poly_len(p['pts']) for p in pieces)
    check(abs(total - 1872.32) < .01, f'Installed Reeves length {total:.3f} m')
    print(f'INFO installed Reeves Street ({state}): {len(pieces)} pieces, {total:.2f} m')


def check_installed_state_machine():
    """Verify check E accepts all-live and all-tapered, and refuses every mixed state."""
    w1 = 7.55
    base = [make_road(236, 'Reeves Street', [[0, 0], [10, 0]], hw=3.6)]
    base += [make_road(1523 + i, 'Reeves Street', [[10 + i, 0], [11 + i, 0]], hw=3.6 + (w1 - 3.6) * (i + 1) / 8) for i in range(7)]
    base.append(make_road(1530, 'Reeves Street', [[17, 0], [27, 0]], hw=w1, pavement='lane-paint'))
    base += [make_road(1531 + i, 'Reeves Street', [[27 + i, 0], [28 + i, 0]], hw=w1 + (3.6 - w1) * (i + 1) / 8) for i in range(7)]
    check(installed_taper_state(base, w1) == 'live', 'state-machine [live]: expected live')
    full = copy.deepcopy(base)
    for p, t in zip([*full[1:8], *full[9:16]], [*expected_tapers(3.6, w1, 7), *expected_tapers(w1, 3.6, 7)]):
        p['taper'], p['pavement'] = t, 'lane-paint'
    check(installed_taper_state(full, w1) == 'tapered', 'state-machine [tapered]: expected tapered')
    bad = []
    m = copy.deepcopy(base); m[1]['taper'] = [3.6, 4.1643]; bad.append(('one-taper', m))
    m = copy.deepcopy(base); m[1]['pavement'] = 'lane-paint'; bad.append(('one-pav', m))
    m = copy.deepcopy(full); del m[1]['taper']; bad.append(('missing-one-taper', m))
    m = copy.deepcopy(full); del m[9]['pavement']; bad.append(('missing-one-pav', m))
    m = copy.deepcopy(full); m[1]['taper'] = [3.6, 4.2]; bad.append(('wrong-taper-val', m))
    m = copy.deepcopy(full); m[0]['pavement'] = 'lane-paint'; bad.append(('outer-pav', m))
    m = copy.deepcopy(full); m[0]['taper'] = [3.6, 3.6]; bad.append(('outer-taper', m))
    m = copy.deepcopy(full); m[8]['taper'] = [7.55, 7.55]; bad.append(('mid-taper', m))
    for tag, cand in bad:
        check(installed_taper_state(cand, w1) is None, f'state-machine [{tag}]: mixed state was accepted')


def main():
    street = dict(area='test', name='Main Street', halfWidth=7.55, taper=40, line=[[float(x), 2.0] for x in range(100, 201, 10)])
    obs, straight = dict(streets=[street]), [[float(x), 0.0] for x in range(0, 301, 10)]
    plain = make_road(1, 'Main Street', straight)
    pieces = correct_road_widths([plain], 'test', obs)
    check(all('pavement' not in p for p in pieces), 'Plain street gained pavement')
    # Rule 1: a taper of one piece works, with pavement on tapers + middle and neither on outer pieces.
    one_st = dict(area='test', name='One St', halfWidth=4.0, taper=8, pavement='lane-paint', line=[[50.0, 0.0], [100.0, 0.0]])
    one_ord, _ = verify_case('one-piece-taper', [make_road(7, 'One St', [[0.0, 0.0], [150.0, 0.0]], hw=3.6)], 'test', one_st, 7, dict(streets=[one_st]))
    want_one = [(7, [[0.0, 0.0], [42.0, 0.0]], 3.6), (8, [[42.0, 0.0], [50.0, 0.0]], 3.8),
                (9, [[50.0, 0.0], [100.0, 0.0]], 4.0), (10, [[100.0, 0.0], [108.0, 0.0]], 3.8), (11, [[108.0, 0.0], [150.0, 0.0]], 3.6)]
    check(one_ord is not None and len(one_ord) == 5 and all(
        p['id'] == wid and math.isclose(p['halfWidth'], whw, abs_tol=1e-12) and len(p['pts']) == len(wpts)
        and all(math.dist(a, b) <= 1e-12 for a, b in zip(p['pts'], wpts))
        for p, (wid, wpts, whw) in zip(one_ord, want_one)), 'one-piece-taper [rule-1-unchanged]: id/pts/halfWidth drifted')
    check_installed_state_machine()
    for kind, pavement in [(1, 'worn'), (1, 'gravel'), (1, 'double-yellow'), (1, 'other'), (2, 'lane-paint'), (3, 'lane-paint'), (4, 'lane-paint')]:
        survey = dict(streets=[dict(street, pavement=pavement)])
        expect_refuse(f'{kind}-{pavement}', [dict(plain, kind=kind)], 'test', survey, 'Main Street')
    # Straight road with rule 7(a), 7(b), 7(c), fold-back trap, taper, online, outside, crossing, bridge, far twin.
    roads = [
        make_road(10, 'Main Street', straight, pavement='double-yellow'),
        make_road(11, 'Case C South', [[140.0, -40.0], [140.0, -20.0], [140.0, 0.0]], hw=3.0, kind=2),
        make_road(12, 'Case A North', [[160.0, 0.0], [160.0, 20.0], [160.0, 40.0]], hw=3.0, kind=2),
        make_road(13, 'Case B Close', [[130.0, -40.0], [130.0, -20.0], [130.0, 1.6]], hw=3.0, kind=2),
        make_road(14, 'Taper Lane', [[90.0, -40.0], [90.0, -20.0], [90.0, 0.0]], hw=3.0, kind=2),
        make_road(15, 'OnLine Lane', [[120.0, 2.02], [120.0, 20.0], [120.0, 40.0]], hw=3.0, kind=2),
        make_road(16, 'Outside Lane', [[55.0, -40.0], [55.0, -20.0], [55.0, 0.0]], hw=3.0, kind=2),
        make_road(17, 'Cross Road', [[150.0, -40.0], [150.0, 0.0], [150.0, 40.0]], hw=3.0, kind=2),
        make_road(18, 'Main Street', [[float(x), 1.0] for x in range(100, 201, 10)], bridge=True),
        make_road(19, 'Fold Trap', [[175.0, 40.0], [175.0, 20.0], [175.0, 1.0], [175.0, 0.0]], hw=3.0, kind=2),
        make_road(20, 'Main Street', [[float(x), 20.0] for x in range(100, 201, 10)]),
    ]
    # Rule 1: another area or no street returns a new list with the same roads.
    for tag, area_name, test_obs in (('other-area', 'mabou', obs), ('no-streets', 'test', dict(streets=[]))):
        snap = copy.deepcopy(roads)
        got = correct_road_widths(roads, area_name, test_obs)
        check(got is not roads, f'{tag} [rule-1-new-list]: returned same list object')
        check(got == snap and roads == snap, f'{tag} [rule-1-unchanged]: output or input changed ({len(got)} vs {len(snap)})')
    # Rule 2 error cases: missing road, bridge only, > 6 m away, two matches.
    expect_refuse('missing-road', [make_road(1, 'Other Road', straight)], 'test', obs, 'Main Street')
    expect_refuse('bridge-only', [make_road(1, 'Main Street', straight, bridge=True)], 'test', obs, 'Main Street')
    expect_refuse('too-far', [make_road(1, 'Main Street', [[float(x), 9.0] for x in range(0, 301, 10)])], 'test', obs, 'Main Street')
    expect_refuse('two-matches', [make_road(1, 'Main Street', straight),
                                  make_road(2, 'Main Street', [[float(x), 4.0] for x in range(0, 301, 10)])], 'test', obs, 'Main Street')
    _, straight_out = verify_case('straight', roads, 'test', street, 10, obs)
    # Road drawn in the opposite direction to the data line.
    rev_roads = [
        make_road(30, 'Main Street', list(reversed(straight)), pavement='double-yellow'),
        make_road(31, 'South Lane', [[140.0, -40.0], [140.0, -20.0], [140.0, 0.0]], hw=3.0, kind=2),
        make_road(32, 'North Lane', [[160.0, 0.0], [160.0, 20.0], [160.0, 40.0]], hw=3.0, kind=2),
    ]
    verify_case('reversed', rev_roads, 'test', street, 30, obs)
    # Round 2 cases (R1 to R8).
    check_no_shared_lists('r7-no-sharing', roads, straight_out, 10, obs)
    # R4: shallow side street near road end with no allowed joining point.
    short_old = [[float(x), 0.0] for x in range(0, 101, 10)]
    short_st = dict(area='test', name='Main Street', halfWidth=3.6, taper=40, line=[[float(x), 2.0] for x in range(0, 101, 10)])
    expect_refuse('r4-shallow', [make_road(10, 'Main Street', short_old),
                                 make_road(11, 'Shallow Lane', [[60.0, -3.5], [80.0, -1.75], [99.8, 0.0]], hw=3.0, kind=2)],
                  'test', dict(streets=[short_st]), 'Main Street')
    # R4: stub pointing away (either a clear refusal or a valid non-folding join is fine).
    stub_in = [make_road(10, 'Main Street', straight), make_road(11, 'Stub Lane', [[150.0, 1.5], [150.0, 0.0]], hw=3.0, kind=2)]
    stub_snap = copy.deepcopy(stub_in)
    try:
        stub_out = correct_road_widths(stub_in, 'test', obs)
    except ValueError as err:
        check(stub_in == stub_snap, 'r4-stub [input-immutable]: input mutated before ValueError')
        check('Main Street' in str(err), f'r4-stub [refuse-name]: ValueError {str(err)!r} does not name Main Street')
    except Exception as err:
        check(False, f'r4-stub [refuse-type]: got {type(err).__name__} ({err}), want ValueError or valid join')
    else:
        s_pts = next(r['pts'] for r in stub_out if r['id'] == 11)
        m_pts = next(r['pts'] for r in stub_out if abs(r['halfWidth'] - 7.55) <= 1e-9)
        min_s = min((math.dist(u, v) for u, v in zip(s_pts, s_pts[1:])), default=0.0)
        max_t = max((turn_deg(a, b, c) for a, b, c in zip(s_pts, s_pts[1:], s_pts[2:])), default=0.0)
        end_d = min(project_pt(s_pts[0], m_pts)[0], project_pt(s_pts[-1], m_pts)[0])
        check(len(s_pts) >= 2 and min_s >= 1.0 - 1e-6 and max_t <= 60.0 + 1e-6 and end_d <= 0.05 + 1e-6,
              f'r4-stub [join]: bad stub pts={len(s_pts)} min_seg={min_s:.3f} m max_turn={max_t:.1f} deg end_off={end_d:.3f} m')
    # R2/R4: two-point side street that would collapse below 2 points or 1 m.
    st_26 = dict(area='test', name='Main Street', halfWidth=7.55, taper=40, line=[[float(x), 2.6] for x in range(100, 201, 10)])
    expect_refuse('r2-collapse', [make_road(10, 'Main Street', straight),
                                  make_road(11, 'Short Stub', [[150.0, 0.0], [150.0, 2.9]], hw=3.0, kind=2)],
                  'test', dict(streets=[st_26]), 'Main Street', extra_token=11)
    # R2: rule 7(a) drops an old vertex less than 1.0 m from the crossing (keeps >= 2 points).
    verify_case('r2-drop-close', [make_road(10, 'Main Street', straight),
                                  make_road(11, 'Close Cross', [[185.0, 40.0], [185.0, 2.6], [185.0, 0.0]], hw=3.0, kind=2)],
                'test', street, 10, obs)
    # A side street that bends sharply near its end must not fold back on itself.
    for i, bend in enumerate(([[150.0, 0.0], [151.0, 1.5], [166.0, -8.5]], [[150.0, 0.0], [150.0, 1.5], [140.0, -10.0]])):
        expect_refuse(f'bent-side-{i}', [make_road(10, 'Main Street', straight), make_road(11, 'Bent Lane', bend, hw=3.0, kind=2)],
                      'test', obs, 'Main Street', extra_token=11)
    # R1: sharp turn where taper meets line (5 m shift in 12 m).
    sharp_st = dict(area='test', name='Main Street', halfWidth=4.0, taper=40, line=[[12.0, 5.0]] + [[float(x), 5.0] for x in range(20, 201, 10)])
    expect_refuse('r1-sharp-taper', [make_road(10, 'Main Street', straight, hw=3.6)], 'test', dict(streets=[sharp_st]), 'Main Street')
    # R5: two streets whose changed parts touch.
    touch_roads = [make_road(10, 'First Street', straight), make_road(20, 'Second Street', [[float(x), 0.0] for x in range(300, 601, 10)])]
    touch_obs = dict(streets=[
        dict(area='test', name='First Street', halfWidth=7.55, taper=40, line=[[float(x), 2.0] for x in range(180, 281, 10)]),
        dict(area='test', name='Second Street', halfWidth=7.55, taper=40, line=[[float(x), 2.0] for x in range(320, 421, 10)]),
    ])
    expect_refuse('r5-touching', touch_roads, 'test', touch_obs, ('First Street', 'Second Street'))
    # R3: looping side street crossing far away (> 15 m) keeps its far part.
    loop_pts = [[150.0, 0.0], [150.0, -30.0], [280.0, -30.0], [280.0, 30.0]]
    verify_case('r3-far-loop', [make_road(10, 'Main Street', straight), make_road(11, 'Loop Road', loop_pts, hw=3.0, kind=2)],
                'test', street, 10, obs)
    # R6: line starting 0 m and 0.5 m from road end with 2 m shift.
    for tag, x0 in (('r6-start-0m', 0.0), ('r6-start-0.5m', 0.5)):
        st_r6 = dict(area='test', name='Main Street', halfWidth=3.6, taper=40, line=[[x0, 2.0]] + [[float(x), 2.0] for x in range(10, 101, 10)])
        expect_refuse(tag, [make_road(10, 'Main Street', straight)], 'test', dict(streets=[st_r6]), 'Main Street')
    # R8: MMM_ROAD_BED=1 guard in pipeline/23_bake_roads.py.
    check_road_bed_guard()
    # Real observed_road_widths.json shifted 2 m sideways and extended 200 m at both ends.
    reeves = json.loads((ROOT / 'pipeline/observed_road_widths.json').read_text())['streets'][0]
    shifted = offset_and_extend(reeves['line'], shift=2.0, ext=200.0, step=10.0)
    mid_pt = shifted[len(shifted) // 2]
    shifted_roads = [
        make_road(50, reeves['name'], shifted, hw=3.6, kind=1),
        make_road(51, 'Side South', [[mid_pt[0], mid_pt[1] - 30.0], [mid_pt[0], mid_pt[1] - 15.0], list(mid_pt)], hw=3.0, kind=2),
        make_road(52, 'Side North', [list(mid_pt), [mid_pt[0], mid_pt[1] + 15.0], [mid_pt[0], mid_pt[1] + 30.0]], hw=3.0, kind=2),
        make_road(53, reeves['name'], [list(p) for p in reeves['line']], hw=3.6, kind=1, bridge=True),
    ]
    _, shifted_out = verify_case('shifted-reeves', shifted_roads, reeves['area'], reeves, 50)
    if getattr(dashcam_corrections, 'WIDTHS', None) is not None:
        check_no_shared_lists('r7-default-widths', shifted_roads, shifted_out, 50, dashcam_corrections.WIDTHS)
    # Optional real baked roads when data/ exists.
    baked = ROOT / 'data/baked/areas/pointtupper/roads.json'
    if baked.is_file():
        real_roads = json.loads(baked.read_text())['roads']
        matches = [r for r in real_roads if r['name'] == reeves['name'] and not r['bridge']
                   and max(project_pt(p, r['pts'])[0] for p in reeves['line']) <= 6.0]
        check(len(matches) == 1, f'real-pointtupper [rule-2-find]: expected 1 match, got {len(matches)}')
        if any(r.get('correction') == 'width:Reeves Street' for r in real_roads) or any(
                r['id'] == 1530 and r['name'] == reeves['name'] for r in real_roads):
            check_installed(real_roads, reeves)
        elif len(matches) == 1:
            old_len = poly_len(matches[0]['pts'])
            pieces, _ = verify_case('real-pointtupper', real_roads, reeves['area'], reeves, matches[0]['id'])
            if pieces:
                new_len = sum(poly_len(p['pts']) for p in pieces)
                print(f'INFO real pointtupper {reeves["name"]}: old={old_len:.2f} m, new={new_len:.2f} m, pieces={len(pieces)}')
    else:
        print('SKIP real pointtupper roads: data/baked/areas/pointtupper/roads.json not present')
    if FAILURES: print(f'FAIL road-widths: {len(FAILURES)} failure(s)', file=sys.stderr); sys.exit(1)
    print('PASS road-widths: all rules 1-8, rulings R1-R8, and input immutability verified')
if __name__ == '__main__': main()
