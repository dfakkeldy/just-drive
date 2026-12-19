#!/usr/bin/env python3
"""Check road width and middle-line corrections against rules 1 to 8 and rulings."""
import copy, json, math, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'pipeline'))
from dashcam_corrections import correct_road_widths

FAILURES = []


def check(ok, msg):
    if not ok:
        FAILURES.append(msg)
        print(f'FAIL {msg}', file=sys.stderr)
def poly_len(pts): return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
def stations(pts):
    out = [0.0]
    for a, b in zip(pts, pts[1:]): out.append(out[-1] + math.dist(a, b))
    return out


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
    if len(pts) < 3: return 0.0
    return turn_deg(pts[0], pts[1], pts[2]) if end == 0 else turn_deg(pts[-3], pts[-2], pts[-1])
def old_turn_near(p, old_pts, radius=6.0):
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


def find_crossing(pts, new_line, end):
    """Return (seg_index, point) for the crossing closest along `pts` to `end`, or None."""
    for i in (range(len(pts) - 1) if end == 0 else range(len(pts) - 2, -1, -1)):
        hits = [res for c, d in zip(new_line, new_line[1:]) if (res := seg_cross(pts[i], pts[i + 1], c, d))]
        if hits:
            _, pt = min(hits, key=lambda h: h[0]) if end == 0 else max(hits, key=lambda h: h[0])
            return i, pt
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
    check(max_off <= 0.01 and abs(cut_got - cut_s) <= 0.05,
          f'{label} [rule-3-{side}-cut]: cut at s={cut_got:.2f} m (max off {max_off:.4f} m), want {cut_s:.2f} m')


def check_taper(label, side, pieces, old_w, new_w, avail):
    if avail <= 0: return
    check(len(pieces) >= 1, f'{label} [rule-5-taper]: {side} has {len(pieces)} taper pieces for {avail:.2f} m')
    if not pieces: return
    tlen, hi = sum(poly_len(p['pts']) for p in pieces), math.hypot(avail, 6.0) + 1.0
    check(avail - 1.0 <= tlen <= hi, f'{label} [rule-5-taper-len]: {side} taper length {tlen:.2f} m outside [{avail - 1.0:.2f}, {hi:.2f}]')
    for p in pieces:
        plen = poly_len(p['pts'])
        check(plen <= 10.0 + 1e-6, f'{label} [rule-5-piece-len]: {side} piece {p["id"]} length {plen:.3f} m > 10.0 m')
    # Order full widths (2 * halfWidth) from old width toward new width.
    taper_ws = [2.0 * p['halfWidth'] for p in (pieces if side == 'start' else reversed(pieces))]
    ws = [old_w, *taper_ws, new_w]
    steps = [b - a for a, b in zip(ws, ws[1:])]
    sign = 1.0 if new_w >= old_w else -1.0
    if abs(new_w - old_w) > 1e-9:
        min_signed = min(s * sign for s in steps)
        check(min_signed > 0, f'{label} [rule-5-monotone]: {side} min signed width step {min_signed:.3f} m <= 0')
    max_step = max(abs(s) for s in steps)
    check(max_step <= 1.0 + 1e-6, f'{label} [rule-5-width-step]: {side} max width step {max_step:.3f} m (half {max_step / 2:.3f} m) > 1.0 m')
    if len(taper_ws) >= 2:
        inner = [abs(b - a) for a, b in zip(taper_ws, taper_ws[1:])]
        spread = max(inner) - min(inner)
        check(spread <= 0.05, f'{label} [rule-5-even-widths]: {side} inner width step spread {spread:.3f} m > 0.05 m')
        end_diff = abs(abs(taper_ws[0] - old_w) - abs(new_w - taper_ws[-1]))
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
    # Check each eligible end against rule 7 cases (a), (b), (c), turn limit, and 0.5 m spacing.
    min_seg = min(math.dist(u, v) for u, v in zip(new_p, new_p[1:]))
    check(min_seg >= 0.5 - 1e-6, f'{label} [rule-7-spacing]: road {rid} shortest segment {min_seg:.3f} m < 0.5 m')
    for end in ends:
        gap = project_pt(old_p[end], combined)[0]
        d_end = project_pt(new_p[end], combined)[0]
        check(d_end <= 0.05 + 1e-6, f'{label} [rule-7-snap]: road {rid} end {end} is {d_end:.4f} m off new line (> 0.05 m)')
        old_t, new_t = last_turn(old_p, end), last_turn(new_p, end)
        check(new_t <= old_t + 60.0 + 1e-6, f'{label} [rule-7-turn]: road {rid} end {end} turn {new_t:.2f} deg > {old_t + 60.0:.2f} deg (old {old_t:.2f} deg)')
        if len(ends) != 1: continue
        if gap <= 0.05:
            check(len(new_p) == len(old_p) and (new_p[1:] == old_p[1:] if end == 0 else new_p[:-1] == old_p[:-1]),
                  f'{label} [rule-7-online]: road {rid} altered other points despite {gap:.3f} m gap')
            continue
        cross = find_crossing(old_p, combined, end)
        if cross is not None:
            seg_i, cross_pt = cross
            kept = old_p[seg_i + 1:] if end == 0 else old_p[:seg_i + 1]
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
    if len(first_matches) != 1: return None
    ordered, key = [first_matches[0], *new_pieces], f'width:{street["name"]}'
    missing_tag = sum(r.get('correction') != key for r in ordered)
    check(missing_tag == 0, f'{label} [rule-8-tag]: {missing_tag}/{len(ordered)} target pieces missing correction={key!r}')
    old_pts = old_target['pts']
    st, total_len = stations(old_pts), poly_len(old_pts)
    d0, d1 = math.dist(ordered[0]['pts'][0], old_pts[0]), math.dist(ordered[-1]['pts'][-1], old_pts[-1])
    check(d0 <= 1e-6, f'{label} [rule-3-first-point]: original id {target_id} starts {d0:.4f} m off old start')
    check(d1 <= 1e-6, f'{label} [rule-3-last-point]: last piece {ordered[-1]["id"]} ends {d1:.4f} m off old end')
    # Rule 6: chaining, 1 m point spacing, and 8-degree turn limit at new points.
    for a, b in zip(ordered, ordered[1:]):
        gap = math.dist(a['pts'][-1], b['pts'][0])
        check(gap == 0.0, f'{label} [rule-6-chain]: piece {a["id"]} to {b["id"]} gap {gap:.6f} m != 0')
    min_seg = min(math.dist(u, v) for p in ordered for u, v in zip(p['pts'], p['pts'][1:]))
    check(min_seg >= 1.0 - 1e-6, f'{label} [rule-6-spacing]: shortest segment {min_seg:.3f} m < 1.0 m')
    combined = ordered[0]['pts'] + [q for p in ordered[1:] for q in p['pts'][1:]]
    worst = (0.0, 8.0, None)
    for a, b, c in zip(combined, combined[1:], combined[2:]):
        ang, lim = turn_deg(a, b, c), max(8.0, old_turn_near(b, old_pts) + 1e-6)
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
    if len(mids) != 1: return ordered
    mid_idx, mid = mids[0], ordered[mids[0]]
    e0, e1 = math.dist(mid['pts'][0], want_line[0]), math.dist(mid['pts'][-1], want_line[-1])
    check(max(e0, e1) <= 1e-6, f'{label} [rule-4-ends]: middle ends off data line by ({e0:.4f}, {e1:.4f}) m')
    dev = max(*(project_pt(q, want_line)[0] for q in mid['pts']), *(project_pt(q, mid['pts'])[0] for q in want_line))
    check(dev <= 0.05, f'{label} [rule-4-line]: middle piece deviates {dev:.4f} m from data line (> 0.05 m)')
    for p in ordered:
        for k, v in old_target.items():
            if k not in ('id', 'pts', 'halfWidth', 'correction'):
                check(p.get(k) == v, f'{label} [rule-4-fields]: piece {p["id"]} field {k!r}={p.get(k)!r}, want {v!r}')
    # Rule 3 outer parts and Rule 5 tapers.
    taper = street['taper']
    has_pre, has_post = s_lo > taper + 1.0, total_len - s_hi > taper + 1.0
    if has_pre: check_outer(label, 'start', ordered[0], old_pts, st, s_lo - taper, old_target['halfWidth'])
    if has_post: check_outer(label, 'end', ordered[-1], old_pts, st, s_hi + taper, old_target['halfWidth'])
    check_taper(label, 'start', ordered[1:mid_idx] if has_pre else ordered[:mid_idx], 2.0 * old_target['halfWidth'], 2.0 * street['halfWidth'], min(taper, s_lo))
    check_taper(label, 'end', ordered[mid_idx + 1:-1] if has_post else ordered[mid_idx + 1:], 2.0 * old_target['halfWidth'], 2.0 * street['halfWidth'], min(taper, total_len - s_hi))
    # Rule 7: side streets (a) cut at crossing, (b) move end < 1 m, (c) add one point; bridges untouched.
    lo_chg, hi_chg, by_id = max(0.0, s_lo - taper), min(total_len, s_hi + taper), {r['id']: r for r in out}
    for old_r in before:
        if old_r['id'] == target_id: continue
        new_r = by_id.get(old_r['id'])
        check(new_r is not None, f'{label} [rule-7-id]: other road {old_r["id"]} missing or id changed')
        if new_r is not None: check_side_street(label, old_r, new_r, old_pts, combined, lo_chg, hi_chg, key)
    return ordered


def expect_value_error(label, roads_in, area, obs):
    before = copy.deepcopy(roads_in)
    try:
        correct_road_widths(roads_in, area, obs)
    except ValueError:
        check(roads_in == before, f'{label} [input-immutable]: input mutated before ValueError')
        return
    check(False, f'{label} [rule-2-error]: expected ValueError, got normal return')


def main():
    street = dict(area='test', name='Main Street', halfWidth=7.55, taper=40, line=[[float(x), 2.0] for x in range(100, 201, 10)])
    obs, straight = dict(streets=[street]), [[float(x), 0.0] for x in range(0, 301, 10)]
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
    expect_value_error('missing-road', [make_road(1, 'Other Road', straight)], 'test', obs)
    expect_value_error('bridge-only', [make_road(1, 'Main Street', straight, bridge=True)], 'test', obs)
    expect_value_error('too-far', [make_road(1, 'Main Street', [[float(x), 9.0] for x in range(0, 301, 10)])], 'test', obs)
    expect_value_error('two-matches', [make_road(1, 'Main Street', straight),
                                       make_road(2, 'Main Street', [[float(x), 4.0] for x in range(0, 301, 10)])], 'test', obs)
    verify_case('straight', roads, 'test', street, 10, obs)
    # Road drawn in the opposite direction to the data line.
    rev_roads = [
        make_road(30, 'Main Street', list(reversed(straight)), pavement='double-yellow'),
        make_road(31, 'South Lane', [[140.0, -40.0], [140.0, -20.0], [140.0, 0.0]], hw=3.0, kind=2),
        make_road(32, 'North Lane', [[160.0, 0.0], [160.0, 20.0], [160.0, 40.0]], hw=3.0, kind=2),
    ]
    verify_case('reversed', rev_roads, 'test', street, 30, obs)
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
    verify_case('shifted-reeves', shifted_roads, reeves['area'], reeves, 50)
    # Optional real baked roads when data/ exists.
    baked = ROOT / 'data/baked/areas/pointtupper/roads.json'
    if baked.is_file():
        real_roads = json.loads(baked.read_text())['roads']
        matches = [r for r in real_roads if r['name'] == reeves['name'] and not r['bridge']
                   and max(project_pt(p, r['pts'])[0] for p in reeves['line']) <= 6.0]
        check(len(matches) == 1, f'real-pointtupper [rule-2-find]: expected 1 match, got {len(matches)}')
        if len(matches) == 1:
            old_len = poly_len(matches[0]['pts'])
            pieces = verify_case('real-pointtupper', real_roads, reeves['area'], reeves, matches[0]['id'])
            if pieces:
                new_len = sum(poly_len(p['pts']) for p in pieces)
                print(f'INFO real pointtupper {reeves["name"]}: old={old_len:.2f} m, new={new_len:.2f} m, pieces={len(pieces)}')
    else:
        print('SKIP real pointtupper roads: data/baked/areas/pointtupper/roads.json not present')
    if FAILURES:
        print(f'FAIL road-widths: {len(FAILURES)} failure(s)', file=sys.stderr)
        sys.exit(1)
    print('PASS road-widths: all rules 1-8 and input immutability verified')


if __name__ == '__main__':
    main()
