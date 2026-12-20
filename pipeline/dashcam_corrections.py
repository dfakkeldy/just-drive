"""Bounded corrections from dash-cam observations. No imagery or network access."""
import copy
import json
import math
from pathlib import Path

INPUT = json.loads(Path(__file__).with_name('dashcam_20261116.json').read_text())


NOV18 = json.loads(Path(__file__).with_name('dashcam_20261118.json').read_text())


WIDTHS = json.loads(Path(__file__).with_name('observed_road_widths.json').read_text())


def project(roads, point, name=None):
    hits = []
    for road in roads:
        if name is not None and (road['name'] != name or road['bridge']):
            continue
        along = 0
        for a, b in zip(road['pts'], road['pts'][1:]):
            dx, dy = b[0]-a[0], b[1]-a[1]
            length = math.hypot(dx, dy)
            if not length:
                continue
            t = max(0, min(1, ((point[0]-a[0])*dx+(point[1]-a[1])*dy)/length**2))
            hits.append((math.dist(point, (a[0]+t*dx, a[1]+t*dy)), road['id'], along+t*length))
            along += length
    gap, rid, station = min(hits)
    return gap, rid, station


def nearest(roads, point, name):
    gap, rid, station = project(roads, point, name)
    if gap > 15:
        raise ValueError(f'Correction is not on {name}: {gap:.1f} m')
    return rid, station


def correct_road_widths(roads, area, observations=WIDTHS):
    """Fit surveyed middle lines and reconnect side streets."""
    def stations(pts):
        out = [0]
        for a, b in zip(pts, pts[1:]):
            out.append(out[-1]+math.dist(a, b))
        return out

    def point_at(pts, distances, station):
        if station <= 0:
            return pts[0]
        for i, end in enumerate(distances[1:]):
            if station < end:
                t = (station-distances[i])/(end-distances[i])
                return [a+t*(b-a) for a, b in zip(pts[i], pts[i+1])]
        return pts[-1]

    def taper(start, stop, a, b, w0, w1):
        # Ease the sideways offset in and out along the old road.
        if start == stop:
            return []
        p = point_at(old, dist, start)
        q = point_at(old, dist, stop)
        shift = [(y-v)-(x-u) for x, y, u, v in zip(a, b, p, q)]
        length = stop-start
        count = max(1, math.ceil(2*abs(w1-w0))-1, math.ceil(length/10))
        while count <= length+math.hypot(*shift):
            points = [a]
            for i in range(1, count):
                t = i/count
                base = point_at(old, dist, start+t*length)
                blend = t*t*(3-2*t)
                points.append([x+(y-u)+blend*d for x, y, u, d in zip(base, a, p, shift)])
            points.append(b)
            lengths = [math.dist(x, y) for x, y in zip(points, points[1:])]
            if min(lengths) < 1:
                raise ValueError(f'Taper points too close on {name}')
            if max(lengths) <= 10:
                break
            count += 1
        else:
            raise ValueError(f'Taper too short for {name}')
        return [(points[i:i+2], w0+(w1-w0)*(i+1)/(count+1)) for i in range(count)]

    def crossings(a, b, line):
        dx, dy = b[0]-a[0], b[1]-a[1]
        for c, d in zip(line, line[1:]):
            ux, uy = d[0]-c[0], d[1]-c[1]
            det = dx*uy-dy*ux
            if not det:
                continue
            x, y = c[0]-a[0], c[1]-a[1]
            t, u = (x*uy-y*ux)/det, (x*dy-y*dx)/det
            if 0 <= t <= 1 and 0 <= u <= 1:
                yield t, [a[0]+t*dx, a[1]+t*dy]

    def turn(pts):
        if len(pts) < 3:
            return 0
        a, b, c = pts[:3]
        x, y = a[0]-b[0], a[1]-b[1]
        u, v = b[0]-c[0], b[1]-c[1]
        return math.atan2(abs(x*v-y*u), x*u+y*v)

    def too_close(pts):
        return any(math.dist(a, b) < 1 for a, b in zip(pts, pts[1:]))

    def nearby(first, second):
        if any(next(crossings(a, b, second), None) for a, b in zip(first, first[1:])):
            return True
        return any(project([dict(id=0, pts=line)], p)[0] <= 2.5
                   for line, other in ((first, second), (second, first)) for p in other)

    def reconnect(pts):
        # Only cut at a crossing in the first 15 m from this end.
        gap, _, station = project([road], pts[0])
        if gap > 2.5 or not left <= station <= right:
            return 0, []
        gap, _, station = project([new_road], pts[0])
        if gap <= 0.05:
            return 0, []
        remaining = 15
        for i, (a, b) in enumerate(zip(pts, pts[1:])):
            length = math.dist(a, b)
            hit = min(crossings(a, b, combined), default=None)
            if hit and hit[0]*length <= remaining:
                point = hit[1]
                drop = i+1
                if math.dist(point, b) < 1:
                    drop += 1
                return drop, [point]
            remaining -= length
            if remaining <= 0:
                break
        return (1 if gap < 1 else 0), [point_at(combined, new_dist, station)]

    roads = list(roads)
    changed = []
    names = set()
    for rule in observations['streets']:
        if rule['area'] != area:
            continue
        name = rule['name']
        if name in names:
            raise ValueError(f'{name} has more than one survey in this area')
        names.add(name)
        key = 'width:'+name
        if any(r.get('correction') == key for r in roads):
            continue
        line = rule['line']
        if (len(line) < 2 or any(len(p) != 2 or not all(map(math.isfinite, p)) for p in line)
                or not 0 < rule['taper'] < math.inf or not 0 < rule['halfWidth'] < math.inf):
            raise ValueError(f'{name} needs a line, a positive width and a positive taper')
        choices = [r for r in roads if r['name'] == name and not r['bridge'] and
                   len(r['pts']) >= 2 and stations(r['pts'])[-1] > 0 and
                   all(project([r], p)[0] <= 6 for p in line)]
        if len(choices) != 1:
            raise ValueError(f'Expected one road for {name}')
        road = choices[0]
        if 'pavement' in rule and (rule['pavement'] != 'lane-paint' or road['kind'] != 1):
            raise ValueError(f'{name} only supports lane-paint on kind 1')
        old = road['pts']
        dist = stations(old)
        start, stop = (project([road], p)[2] for p in (line[0], line[-1]))
        if start > stop:
            start, stop = stop, start
            line = line[::-1]
        width, target = road['halfWidth'], rule['halfWidth']
        if (start == stop or (start < 1 and (width != target or line[0] != old[0])) or
                (dist[-1]-stop < 1 and (width != target or line[-1] != old[-1]))):
            raise ValueError(f'{name} has no room for a taper at the survey ends')
        left = max(0, start-rule['taper'])
        right = min(dist[-1], stop+rule['taper'])
        if left < 1:
            left = 0
        if dist[-1]-right < 1:
            right = dist[-1]
        a, b = (point_at(old, dist, s) for s in (left, right))
        parts = []
        if left:
            parts.append(([p for p, s in zip(old, dist) if s <= left-1]+[a], width))
        parts.extend(taper(left, start, a, line[0], width, target))
        middle = len(parts)
        parts.append((line, target))
        parts.extend(taper(stop, right, line[-1], b, target, width))
        if right < dist[-1]:
            parts.append(([b]+[p for p, s in zip(old, dist) if s >= right+1], width))

        combined = [parts[0][0][0]]+[p for pts, _ in parts for p in pts[1:]]
        if combined[0] != old[0] or combined[-1] != old[-1] or too_close(combined):
            raise ValueError(f'{name} lost an endpoint or has points less than 1 m apart')
        for (before, w0), (after, w1) in zip(parts, parts[1:]):
            if before[-1] != after[0] or 2*abs(w1-w0) > 1+1e-9:
                raise ValueError(f'{name} has a gap or a width step over 1 m')
        bends = [(old[i], turn(old[i-1:i+2])) for i in range(1, len(old)-1)]
        for i in range(1, len(combined)-1):
            angle = turn(combined[i-1:i+2])
            if angle > math.radians(8):
                prior = max((t for p, t in bends if math.dist(p, combined[i]) <= 10), default=0)
                if angle > prior+math.radians(8):
                    raise ValueError(f'{name} turns too sharply near {combined[i]}')

        original = [a]+[p for p, s in zip(old, dist) if left < s < right]+[b]
        span = parts[1 if left else 0:-1 if right < dist[-1] else None]
        revised = [a]+[p for pts, _ in span for p in pts[1:]]
        if any(nearby(x, y) for x in changed for y in (original, revised)):
            raise ValueError(f'{name} comes within 2.5 m of another width change')
        changed.extend((original, revised))
        new_dist = stations(combined)
        new_road = dict(road, pts=combined)
        highest = max(r['id'] for r in roads)
        for i, r in enumerate(roads):
            if r is road:
                index = i
            elif not r['bridge']:
                pts = r['pts']
                if len(pts) < 2:
                    raise ValueError(f'{name} side street {r["id"]} has fewer than two points')
                front, first = reconnect(pts)
                back, last = reconnect(pts[::-1])
                if first or last:
                    joined = first+pts[front:len(pts)-back]+last
                    if (front+back > len(pts) or len(joined) < 2 or too_close(joined) or
                            (r.get('correction') or '').startswith('width:') or
                            (first and turn(joined) > math.radians(60)) or
                            (last and turn(joined[::-1]) > math.radians(60))):
                        raise ValueError(f'{name} cannot join side street {r["id"]} without a short segment or sharp turn')
                    roads[i] = dict(r, pts=joined)
        roads[index:index+1] = [dict(road, id=highest+i if i else road['id'],
                                     pts=pts, halfWidth=w, correction=key)
                                for i, (pts, w) in enumerate(parts)]
        # Tapers always have two points. Mark outer pieces that would
        # otherwise look just like them when step 28 reads the split roads.
        for i in range(len(parts)):
            if (i == 0 and left or i == len(parts)-1 and right < dist[-1]) and len(parts[i][0]) == 2:
                roads[index+i]['widthOuter'] = True
        first = index + int(left > 0)
        centre = index + middle
        for start_i, end_i, w0, w1 in ((first, centre, width, target),
                                      (centre+1, first+len(span), target, width)):
            count = end_i-start_i
            for i in range(count):
                roads[start_i+i]['taper'] = [round(w0+(w1-w0)*j/count, 4) for j in (i, i+1)]
        if 'pavement' in rule:
            for piece in roads[first:first+len(span)]:
                piece['pavement'] = rule['pavement']
    return copy.deepcopy(roads)


def correct_roads(roads, area, guardrails=True):
    """Split at existing vertices; keep all geometry and unrelated IDs. Idempotent."""
    roads = copy.deepcopy(roads)
    next_id = max(r['id'] for r in roads)+1
    for rule in INPUT['roads'].get(area, []):
        key = '16nov:'+rule['name']
        if any(r.get('correction') == key for r in roads):
            continue
        choices = [r for r in roads if r['name'] == rule['name'] and not r['bridge'] and
                   math.dist(r['pts'][0], rule['mouth']) < 5]
        if len(choices) != 1:
            raise ValueError(f'Expected one mouth for {rule["name"]}')
        road = choices[0]
        if road['kind'] != 3:
            raise ValueError('Expected gravel before correction')
        end = min(range(len(road['pts'])), key=lambda i: math.dist(road['pts'][i], rule['cut']))
        start = min(range(len(road['pts'])), key=lambda i: math.dist(road['pts'][i], rule['start'])) if 'start' in rule else 0
        if (not 0 <= start < end < len(road['pts'])-1 or math.dist(road['pts'][end], rule['cut']) > 5 or
                ('start' in rule and math.dist(road['pts'][start], rule['start']) > 5)):
            raise ValueError('Unexpected correction bounds')
        cuts = sorted(set([0, start, end, len(road['pts'])-1]))
        for index, (a, b) in enumerate(zip(cuts, cuts[1:])):
            part = copy.deepcopy(road)
            part['pts'] = road['pts'][a:b+1]
            part['correction'] = key
            if a == start:
                for field in ('kind', 'washboard'):
                    if field in rule:
                        part[field] = rule[field]
            if index == 0:
                replacement = part
            else:
                part['id'] = next_id
                next_id += 1
                roads.append(part)
        roads[roads.index(road)] = replacement
    if area == 'mabou':
        # Only the driven, public lower stretch. The remote track retains its source class.
        for road in roads:
            if road['name'] == 'MacKillop Road' and road['kind'] == 3:
                road['halfWidth'] = 2.25
    if guardrails:
        attach_guardrails(roads,area)
    return roads


def correct_nov18_roads(roads, area):
    """Keep the original centreline and tie order while splitting at the track junction."""
    if area != 'mabou':
        return roads
    rule = NOV18['harbour']
    key = '18nov:' + rule['name']
    if any(r.get('correction') == key for r in roads):
        return roads
    mouths = [(i, r) for i, r in enumerate(roads)
              if r['name'] == rule['name'] and r['kind'] == 3 and not r['bridge']
              and math.dist(r['pts'][0], rule['mouth']) <= 5]
    lanes = [(i, r) for i, r in enumerate(roads)
             if r['name'] == NOV18['lane'] and r['kind'] == 4 and not r['bridge']]
    if len(mouths) != 1 or len(lanes) != 1:
        raise ValueError('Expected one Harbour Road gravel mouth and one Weaver Lane track')
    index, harbour = mouths[0]
    lane_index, lane = lanes[0]
    pts = harbour['pts']
    cut = min(range(len(pts)), key=lambda i: math.dist(pts[i], rule['cut']))
    if cut in (0, len(pts)-1) or math.dist(pts[cut], rule['cut']) > 5:
        raise ValueError('Harbour Road cut must be at the track junction')
    result = list(roads)
    result[lane_index] = dict(lane, kind=2, pavement='worn')
    # Keep the gravel ID on the western remainder. Insert its paved prefix in
    # place so raster ties at junctions still favour the original centreline.
    next_id = max(r['id'] for r in roads) + 1
    result[index:index+1] = [
        dict(harbour, id=next_id, kind=2, halfWidth=3.0, pts=pts[:cut+1], pavement='double-yellow', correction=key),
        dict(harbour, pts=pts[cut:], correction=key),
    ]
    return result


DRIVEWAY = '18nov'


def nov18_driveways(roads, area, observations=NOV18):
    """Append each observed driveway as unnamed kind-4 gravel pieces (no name, mailbox or number), after every other
    road, so raster ties at the mouth keep the public road. Pieces join end to start; a wider piece is a turnaround or
    parking pad. The mouth lies on the named road it joins and nothing else comes near another road. Idempotent."""
    drives = observations.get('driveways', []) if area == 'mabou' else []
    if not drives:
        return roads
    if any(r.get('driveway') == DRIVEWAY for r in roads):
        return roads
    result = list(roads)
    next_id = max(r['id'] for r in roads) + 1
    boxes = [(r, min(q[0] for q in r['pts'])-30, min(q[1] for q in r['pts'])-30, max(q[0] for q in r['pts'])+30,
              max(q[1] for q in r['pts'])+30) for r in roads]
    for drive in drives:
        pieces = drive['pieces']
        if any(len(p['pts']) < 2 or not 1.5 <= p['halfWidth'] <= 3.5 for p in pieces):
            raise ValueError('Driveway pieces need two points and a half width of 1.5 to 3.5 m')
        if any(a['pts'][-1] != b['pts'][0] for a, b in zip(pieces, pieces[1:])):
            raise ValueError('Driveway pieces must join end to start')
        mouth = pieces[0]['pts'][0]
        gap, rid, _ = project(roads, mouth, drive['road'])
        road = next(r for r in roads if r['id'] == rid)
        if gap > road['halfWidth']:
            raise ValueError(f'Driveway mouth is {gap:.1f} m off {drive["road"]}')
        for piece in pieces:
            for p in along(piece['pts'], 1.0):
                # Only the mouth may come near a road: there the driveway leaves its own road.
                if math.dist(p, mouth) <= road['halfWidth'] + piece['halfWidth'] + 2:
                    continue
                near = [r for r, x0, y0, x1, y1 in boxes if x0 <= p[0] <= x1 and y0 <= p[1] <= y1]
                if not near:
                    continue
                other_gap, other, _ = project(near, p)
                width = next(r['halfWidth'] for r in near if r['id'] == other)
                if other_gap <= width + piece['halfWidth'] + 1:
                    raise ValueError(f'Driveway to {drive["road"]} comes within {other_gap:.1f} m of road {other}')
        for piece in pieces:
            result.append(dict(id=next_id, name=None, kind=4, halfWidth=piece['halfWidth'], bridge=False,
                               pts=[list(p) for p in piece['pts']], washboard=False, pavement='gravel', driveway=DRIVEWAY))
            next_id += 1
    return result


def along(pts, step):
    """Points every `step` metres or less along a line, with its vertices."""
    out = [tuple(pts[0])]
    for a, b in zip(pts, pts[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n) for k in range(1, n+1)]
    return out


def hand_building_specs():
    for observations in (INPUT, NOV18):
        for building in observations['buildings']:
            yield building, observations['provenance']


def attach_guardrails(roads, area):
    """Project observed run bounds onto the FINAL line, after any optional bed move. Metadata only."""
    if area != 'mabou':
        return roads
    rail = INPUT['guardrail']
    rid, s = nearest(roads, rail['point'], rail['name'])
    road = next(r for r in roads if r['id'] == rid)
    road['guardrailRuns'] = [dict(start=round(s-rail['halfLength'], 2), end=round(s+rail['halfLength'], 2),
                                 side=rail['side'], posts=rail['posts'])]
    return roads


def measured_root_id_limit(buildings):
    """Hand IDs have a separate range; they never raise the generated-wing ID floor."""
    return max((b['id'] for b in buildings if b.get('source') != 'hand' and b.get('buildingId',b['id']) == b['id']),default=0)


def hand_buildings(kept, area, ground, roads=None, observations=INPUT):
    """Generic gable boxes; source terrain gives ground only, never invented roof measurements."""
    if area != 'mabou':
        return kept
    ids = {b['id'] for b in kept}
    result = list(kept)
    # A property's own driveway runs up to its buildings; the clearance below is from the mapped network.
    roads = [r for r in roads if r.get('driveway') != DRIVEWAY] if roads else roads
    for source in observations['buildings']:
        if source['id'] in ids:
            old = next(b for b in kept if b['id'] == source['id'])
            if old.get('source') != 'hand' or old.get('provenance') != observations['provenance']:
                raise ValueError('Hand-building ID collision')
            continue
        x, y, length, width = (source[k] for k in ('x', 'y', 'length', 'width'))
        if any(math.hypot(b['x']-x, b['y']-y) < (math.hypot(b['length'], b['width'])+math.hypot(length, width))/2+2 for b in result):
            raise ValueError('Hand building overlaps existing building; reconcile input first')
        a = math.radians(source['axisDeg'])
        u, v = (math.sin(a), math.cos(a)), (-math.cos(a), math.sin(a))
        footprint = [[round(x+u[0]*s*length/2+v[0]*t*width/2, 2),
                      round(y+u[1]*s*length/2+v[1]*t*width/2, 2)] for s,t in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        h = float(ground(x,y))
        if not math.isfinite(h) or h < -100:
            raise ValueError('Missing source ground for hand building')
        gap, rid = None, None
        if roads and observations is INPUT:
            gap, rid, _ = project(roads, (x,y), 'Southwest Ridge Road')
            half = next(r['halfWidth'] for r in roads if r['id'] == rid)
            if any(project(roads, p, 'Southwest Ridge Road')[0] <= half+2 for p in footprint):
                raise ValueError('Hand-building footprint is too close to road')
        elif roads:
            # These properties are well back from the mapped network. Include room
            # for the deck/overhang and check tracks as well as public roads.
            clearance = project(roads, (x,y))[0]
            if clearance <= math.hypot(length, width)/2 + max(r['halfWidth'] for r in roads) + 3:
                raise ValueError('Hand-building footprint is too close to road')
        result.append(dict(**{k:source[k] for k in ('id','x','y','length','width','axisDeg','eave','ridge','kind')},
                           ground=round(h,2), footprint=footprint, roof=source.get('roof', 'gable'), source='hand', confidence=.4,
                           provenance=observations['provenance'], nearRoad=rid, roadDist=round(gap,2) if gap is not None else None))
    return sorted(result, key=lambda b:b['id'])


def hand_styles(data, buildings, roads=(), observations=INPUT):
    paints = {'cream':'#e1d8be', 'pale yellow':'#e6d9a6', 'dark red':'#7b3937', 'weathered grey':'#85857a', 'grey':'#858b8d', 'pale grey':'#aeb3b7'}
    present = {b['id']:b for b in buildings if b.get('source') == 'hand'}
    for b in observations['buildings']:
        if b['id'] in present:
            data['styles'][str(b['id'])] = dict(wall=paints[b['wall']], wallName=b['wall'], roof='#515657',
                roofName='dark grey', trim='#dedfd8', roofMaterial='shingle', entrance='none', chimney=False,
                dormer=False, shutters=False, satelliteDish=False, skirting=False, silo=False)
            data['styles'][str(b['id'])].update(b.get('style', {}))
            if b['kind'] == 'house' and roads and observations is INPUT:
                actual = present[b['id']]
                gap, rid, station = project(roads,(actual['x'],actual['y']),'Southwest Ridge Road')
                road = next(r for r in roads if r['id']==rid)
                x,y = road['pts'][-1]
                for a,c in zip(road['pts'],road['pts'][1:]):
                    length = math.dist(a,c)
                    if station <= length:
                        t = station/length if length else 0
                        x,y = a[0]+t*(c[0]-a[0]), a[1]+t*(c[1]-a[1])
                        break
                    station -= length
                angle = math.radians(actual['axisDeg'])
                dx,dy = x-actual['x'],y-actual['y']
                u,v = dx*math.sin(angle)+dy*math.cos(angle),dx*math.cos(angle)-dy*math.sin(angle)
                end = abs(u)/actual['length'] > abs(v)/actual['width']
                data['styles'][str(b['id'])]['front'] = dict(end=end,side=1 if (u if end else v)>=0 else -1)
    return data


def remap_road_references(data, kind, roads):
    """Follow only split descendants of the referenced road; preserve all positions."""
    result = copy.deepcopy(data)
    groups = {}
    for road in roads:
        if road.get('correction'):
            groups.setdefault(road['correction'], []).append(road)
    parts = {r['id']: group for group in groups.values() if len(group) > 1 for r in group}

    def moved(rid, point):
        candidates = parts.get(rid)
        if not candidates:
            return rid
        return project(candidates, point, candidates[0]['name'])[1]

    if kind == 'cemeteries':
        for c in result['cemeteries']:
            r = c['road']
            r['id'] = moved(r['id'], r['point'])
    elif kind == 'buildings':
        for b in result['buildings']:
            if b.get('nearRoad') is not None:
                b['nearRoad'] = moved(b['nearRoad'], (b['x'], b['y']))
    elif kind == 'streams':
        for c in result['culverts']:
            point = [(a+b)/2 for a,b in zip(c['a'], c['b'])]
            c['road'] = moved(c['road'], point)
    elif kind == 'props':
        moved_poles = {}
        for p in result['poles']:
            rid = p['road']
            p['road'] = moved(rid, (p['x'], p['y']))
            if p['road'] != rid:
                moved_poles[rid, p['n']] = p['road']
        for drop in result.get('serviceDrops', []):
            drop['road'] = moved_poles.get((drop['road'], drop['n']), drop['road'])
    else:
        raise ValueError('Unknown road-reference schema: '+kind)
    return result


def correct_nov19_roads(roads, area):
    """Move the pavement limit on the installed centreline and grade the wharf access."""
    if area != 'mabou':
        return roads
    key = '19nov:Mabou Harbour Road'
    if any(r.get('correction') == key for r in roads):
        return roads
    old_key = '18nov:Mabou Harbour Road'
    paved = [(i, r) for i, r in enumerate(roads) if r.get('correction') == old_key and r['kind'] == 2]
    if len(paved) != 1:
        raise ValueError('Expected the paved Harbour Road piece')
    index, road = paved[0]
    cut = min(range(len(road['pts'])), key=lambda i: math.dist(road['pts'][i], (618290, 5105172)))
    if not 0 < cut < len(road['pts']) - 1 or math.dist(road['pts'][cut], (618290, 5105172)) > 6:
        raise ValueError('No centreline vertex at the 19 Nov pavement limit')
    ends = [(NOV18['harbour']['mouth'], (618663, 5104796)), ((618654, 5104748), (618751, 5104773))]
    gravel = dict(road, id=max(r['id'] for r in roads) + 1, kind=3, pts=road['pts'][cut:], correction=key)
    del gravel['pavement']
    result = list(roads)
    for start, end in ends:
        lanes = [(i, r) for i, r in enumerate(roads) if r['name'] is None and not r['bridge'] and r['kind'] == 4
                 and math.dist(r['pts'][0], start) < 5 and math.dist(r['pts'][-1], end) < 5]
        if len(lanes) != 1:
            raise ValueError('Expected one approach or apron lane at the wharf')
        i, lane = lanes[0]
        # Gravel for the wheels and renderer. Keep the service lanes out of public mail routes.
        result[i] = dict(lane, pavement='gravel')
    result[index:index+1] = [dict(road, pts=road['pts'][:cut+1], correction=key), gravel]
    return result



def finish_observed_roads(roads, area, before=None):
    """Apply final surveyed lines and preserve the corresponding pre-move stations."""
    # Observed driveways use final lines that join the moved public road.
    roads = nov18_driveways(roads, area)
    corrected = correct_nov19_roads(roads, area)
    if before is not None:
        for road in roads:
            before.setdefault(road['id'], road['pts'])
        if corrected is not roads:
            paved, gravel = [r for r in corrected if r.get('correction') == '19nov:Mabou Harbour Road']
            line = before[paved['id']]
            cut = len(paved['pts']) - 1
            before[paved['id']], before[gravel['id']] = line[:cut+1], line[cut:]
    return corrected
