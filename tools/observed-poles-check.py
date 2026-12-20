#!/usr/bin/env python3
"""Check the street line on invented roads and, when present, Point Tupper land."""
import builtins
from collections import Counter
import dis
import importlib
import json
import math
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pipeline'))
os.environ['MMM_AREA'] = AREA = 'pointtupper'
P = importlib.import_module('29_bake_props')
from dashcam_corrections import WIDTHS, correct_road_widths


def invented():
    main = dict(id=1, pts=[[0, 0], [200, 0]], halfWidth=6, correction='width:Test Street')
    taper = dict(main, id=2, halfWidth=4)
    roads = [main, taper]
    rows = [[10, 10, True, False], [90, 10, False, True]]
    guesses = [dict(road=r, x=x, y=y, n=n) for n, (r, x, y) in enumerate([
        (1, 40, -12), (2, -44, 0), (3, 18, 10), (4, 130, 6.4), (2, -46, 0), (3, 19, 10), (4, 130, 6.5)])]
    original = json.dumps([roads, guesses, rows])

    def apply(rs=roads, poles=guesses, area=AREA, points=rows, safe=lambda p: True):
        obs = dict(streets=[dict(area=AREA, name='Test Street', poles=points)])
        return P.observed_street_poles(rs, poles, area, safe, obs)

    assert apply([dict(main, correction=None)]) == guesses and apply(area='mabou') == guesses
    result = apply()
    expected = [dict(x=x, y=y, heading=90.0, road=1, transformer=t, light=l, n=n)
                for n, (x, y, t, l) in enumerate(rows)]
    assert json.dumps(result) == json.dumps(guesses[4:] + expected)
    assert json.dumps(apply(poles=result)) == json.dumps(result)
    assert json.dumps([roads, guesses, rows]) == original
    for reason, args in [('edge', dict(points=[[10, 6.5, True, False]])),
                         ('safe', dict(safe=lambda p: False)),
                         ('80 m', dict(points=[rows[0], [91, 10, False, True]])),
                         ('widest', dict(rs=[main, dict(taper, halfWidth=6)]))]:
        try:
            apply(**args)
        except RuntimeError as e:
            assert 'Test Street' in str(e) and reason in str(e)
            if reason in ('edge', 'safe'):
                assert 'pole 0' in str(e)
        else:
            raise AssertionError(reason)
    # Exercise both passes without the land files.
    street = next(s for s in WIDTHS['streets'] if s['name'] == 'Reeves Street')
    road = dict(main, name=street['name'], pts=street['line'], halfWidth=street['halfWidth'],
                correction='width:Reeves Street', kind=1, bridge=False)
    args = [road], P.Network([road]), [], lambda p: True, (0, 0)
    before = P.place_poles(*args)
    full = P.place_poles(*args, area=AREA)
    assert len(full) == 18 and full != before
    assert full == P.place_poles(*args, public_poles=before, area=AREA)
    assert full == P.place_poles(*args, public_poles=full, area=AREA)
    del road['correction']
    assert P.place_poles(*args, area=AREA) == before
    print('PASS invented streets')


def real():
    def read(name):
        return json.loads((P.OUT / (name + '.json')).read_text())

    roads = P.props_view(correct_road_widths(read('roads')['roads'], AREA), P.AREA.props_driveways)
    net = P.Network(roads)
    buildings = read('buildings')['buildings']
    safe = P.prop_safety(read('manifest')['mid'], roads, buildings, net)
    args = roads, net, buildings, safe, P.AREA.bake_anchor
    before = P.place_poles(*args)
    poles = P.place_poles(*args, area=AREA)
    public = [p for p in poles if P.public(net.roads[p['road']])]
    assert json.dumps(P.place_poles(*args, public_poles=public, area=AREA)) == json.dumps(poles)
    main = max((r for r in roads if r.get('correction') == 'width:Reeves Street'), key=lambda r: r['halfWidth'])
    line = P.Network([dict(main)])
    run = [p for p in public if p['road'] == main['id']]
    assert [p['n'] for p in run] == list(range(18)), len(run)
    assert sum(p['transformer'] for p in run) == 4 and sum(p['light'] for p in run) == 16
    points = [(p['x'], p['y']) for p in run]
    for point in points:
        hit = line.nearest(point)
        dx, dy = hit['u']
        x, y = hit['p']
        assert 10 <= hit['dist'] <= 16 and dx * (point[1]-y) > dy * (point[0]-x), hit['dist']
    assert all(not line.nearest((p['x'], p['y']), 8.05) for p in public)
    gap = max(map(math.dist, points, points[1:]))
    assert 74 < gap < 76, gap
    kept = set(map(json.dumps, poles))
    gone = [p for p in before if json.dumps(p) not in kept]
    print('Removed by road:', Counter((p['road'], net.roads[p['road']]['name']) for p in gone), 'max gap:', gap)
    assert all(net.roads[p['road']]['name'] == 'Reeves Street' for p in gone)
    assert list(map(json.dumps, (p for p in before if json.dumps(p) in kept))) == [
        json.dumps(p) for p in poles if p['road'] != main['id']]
    styles = read('building-styles')['styles']

    def drops(ps):
        return {d['building']: d for d in P.service_drops(net, ps, buildings, AREA, styles)}

    a, b = drops(before), drops(poles)
    print('Drops lost, gained, changed:', len(a.keys()-b.keys()), len(b.keys()-a.keys()),
          sum(a[k] != b[k] for k in a.keys() & b.keys()))


def names_exist():
    # A full bake needs the land, so CI cannot run it. At least every name that its functions use must exist.
    def walk(code):
        yield code
        for c in code.co_consts:
            if hasattr(c, 'co_code'):
                yield from walk(c)
    for name in ('main', 'prop_safety', 'place_poles', 'observed_street_poles', 'service_drops'):
        for code in walk(getattr(P, name).__code__):
            used = {i.argval for i in dis.get_instructions(code) if i.opname == 'LOAD_GLOBAL'}
            missing = sorted(n for n in used if not hasattr(P, n) and not hasattr(builtins, n))
            assert not missing, f'{name} uses names that do not exist: {missing}'
    print('PASS names in step 29')


names_exist()
invented()
if (P.OUT / 'roads.json').is_file():
    real()
else:
    print('SKIP real Point Tupper land without roads.json')
