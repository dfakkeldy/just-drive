#!/usr/bin/env python3
"""Rebuild road fields for all road-adjacent L5..L8 height tiles.

Exact world-coordinate point/segment distances. A spatial hash and conservative
patch bounds reduce work without approximating the field. R is signed lateral
distance, positive on the right. Outside 12.7 m, RGB is (255, 0, 0).
Ties use the earlier segment in roads.json, independent of tile or query order.
Run in the GDAL container after 23 and 24. No existing field is silently skipped.
"""
import collections
import importlib.util
import json
import math
import os
import re
import sys

import numpy as np
from osgeo import gdal

spec = importlib.util.spec_from_file_location('corridor', os.path.join(os.path.dirname(os.path.abspath(__file__)), '24_bake_corridor.py'))
corridor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corridor)
b = corridor.b


# The low nibble stays the physical surface kind. The two high bits are
# presentation only, with bridge and washboard bits left in place. They are
# read with the kind: on a paved lane (2) 64 is a double yellow line and 128
# worn asphalt; on a driveway (4) 64 is gravel rather than dirt ruts.
# On a highway (1), 64 leaves the lines to the lane paint layer.
PAVEMENT_FLAGS = {'double-yellow': 64, 'worn': 128, 'gravel': 64, 'lane-paint': 64}
PAVEMENT_KINDS = {'double-yellow': 2, 'worn': 2, 'gravel': 4, 'lane-paint': 1}


def flags_valid(flags):
    """Check the surface kind and its allowed pavement bits."""
    kind, high = flags & 15, flags & 192
    return np.isin(kind, (1, 2, 3, 4, 5)) & ((high == 0) | ((kind == 2) & np.isin(high, (64, 128))) | (np.isin(kind, (1, 4)) & (high == 64)))


class Field:
    # Junction class priority: highway (1) > paved (2) > gravel (3) > rail trail (5) > track (4).
    CLASS_RANK = (0, 5, 4, 3, 1, 2)
    # Half-texel diagonal at L8 (1 m/px) is sqrt(0.5) ~= 0.707 m; 0.75 m ensures the shader's
    # nearest-texel lookup never leaks a lower road class inside a carriageway at any angle.
    CLAIM_MARGIN = 0.75

    def __init__(self, network):
        entries, overlays = [], []
        for road in network:
            flags = road['kind'] | (16 if road['bridge'] else 0) | (32 if road.get('washboard') else 0)
            if 'pavement' in road:
                if road['kind'] != PAVEMENT_KINDS[road['pavement']]:
                    raise ValueError(f"Road {road.get('id')}: {road['pavement']} needs kind {PAVEMENT_KINDS[road['pavement']]}")
                flags |= PAVEMENT_FLAGS[road['pavement']]
            ends = road.get('taper', [road['halfWidth']]*2)
            if 'taper' in road and (len(road['pts']) != 2 or road['pts'][0] == road['pts'][1]
                    or not isinstance(ends, (list, tuple)) or len(ends) != 2
                    or not all(type(w) in (int, float) and 0 < w < math.inf for w in ends)):
                raise ValueError('A taper needs two distinct points and two positive finite widths')
            for a,c in zip(road['pts'][:-1],road['pts'][1:]):
                if a!=c:
                    entries.append([*a,*c,road['halfWidth'],flags,*ends])
                    overlays.append(bool(road.get('sources')) and road['bridge'])
        self.a = np.array(entries,dtype=np.float64)
        self.overlays=np.array(overlays,dtype=bool)
        self.has_overlays=bool(self.overlays.any())
        self.ranks = np.array([self.CLASS_RANK[int(f) & 15] for f in self.a[:, 5]], dtype=np.int64)
        self.bridges = (self.a[:, 5].astype(np.int64) & 16) != 0
        self.claim2 = (np.maximum(self.a[:, 6], self.a[:, 7]) + self.CLAIM_MARGIN) ** 2
        self.lo = np.minimum(self.a[:,:2],self.a[:,2:4])
        self.hi = np.maximum(self.a[:,:2],self.a[:,2:4])
        self.bins = collections.defaultdict(list)
        self.bin_size = 128
        for n,(lo,hi) in enumerate(zip(self.lo,self.hi)):
            for j in range(math.floor(lo[1]/128),math.floor(hi[1]/128)+1):
                for i in range(math.floor(lo[0]/128),math.floor(hi[0]/128)+1):
                    self.bins[(i,j)].append(n)

    def query(self,x0,y0,x1,y1):
        ids = set()
        for j in range(math.floor(y0/128),math.floor(y1/128)+1):
            for i in range(math.floor(x0/128),math.floor(x1/128)+1):
                ids.update(self.bins.get((i,j),()))
        ids = np.array(sorted(ids),dtype=np.int64)
        if ids.size:
            ids = ids[(self.hi[ids,0]>=x0)&(self.lo[ids,0]<=x1)&
                      (self.hi[ids,1]>=y0)&(self.lo[ids,1]<=y1)]
        return ids

    def d2(self,x,y,ids):
        a = self.a[ids]
        dx,dy = a[...,2]-a[...,0],a[...,3]-a[...,1]
        t = np.clip(((x-a[...,0])*dx+(y-a[...,1])*dy)/(dx*dx+dy*dy),0,1)
        return (x-a[...,0]-t*dx)**2+(y-a[...,1]-t*dy)**2

    def near(self,bb,radius=12.7):
        x0,y0,x1,y1=bb
        ids=self.query(x0-radius,y0-radius,x1+radius,y1+radius)
        if not len(ids):
            return False
        # Exact segment/rectangle distance, including corners and edge crossings.
        rect=corridor.roads.rectangle(bb)
        for n in ids:
            g=corridor.roads.ogr.Geometry(corridor.roads.ogr.wkbLineString)
            g.AddPoint_2D(*self.a[n,:2]); g.AddPoint_2D(*self.a[n,2:4])
            if g.Distance(rect)<=radius:
                return True
        return False

    def _nearest(self, xx, yy, ids):
        best = np.full((len(yy), xx.shape[1]), 12.7**2)
        winner = np.full(best.shape, len(self.a), dtype=np.int64)
        for n in ids:
            dx = np.maximum(np.maximum(self.lo[n, 0] - xx, xx - self.hi[n, 0]), 0)
            dy = np.maximum(np.maximum(self.lo[n, 1] - yy, yy - self.hi[n, 1]), 0)
            rr, cc = np.where(dx * dx + dy * dy <= best)
            if not len(rr):
                continue
            d = self.d2(xx[0, cc], yy[rr, 0], n)
            old = best[rr, cc]
            take = (d < old) | ((d == old) & (n < winner[rr, cc]))
            if self.has_overlays:
                # Projected endpoints are rounded to 1 mm. The R8 field resolves only 10 cm;
                # a sub-centimetre offset must not erase an overlapping source bridge flag.
                previous = np.minimum(winner[rr, cc], len(self.a) - 1)
                close = np.abs(np.sqrt(d) - np.sqrt(old)) <= .01
                was = self.overlays[previous] & (winner[rr, cc] < len(self.a))
                take = (take & ~(close & was & ~self.overlays[n])) | (close & self.overlays[n] & ~was)
            r, c = rr[take], cc[take]
            best[r, c] = d[take]
            winner[r, c] = n
        return best, winner

    def raster(self, xs, ys, *, priority=True):
        out = np.zeros((3, len(ys), len(xs)), dtype=np.uint8)
        out[0] = 255
        for row in range(0, len(ys), 64):
            yy = ys[row:row+64, None]
            for col in range(0, len(xs), 64):
                xx = xs[None, col:col+64]
                ids = self.query(float(xx.min() - 12.7), float(yy.min() - 12.7),
                                 float(xx.max() + 12.7), float(yy.max() + 12.7))
                if not len(ids):
                    continue
                best, winner = self._nearest(xx, yy, ids)
                if priority and self.ranks[ids].min() < self.ranks[ids].max():
                    max_rank = np.zeros(best.shape, dtype=np.int64)
                    claim_best = np.full(best.shape, 12.7**2)
                    claim_win = np.full(best.shape, len(self.a), dtype=np.int64)
                    for n in ids:
                        rn = self.ranks[n]
                        if rn <= 1 or self.bridges[n]:
                            continue
                        dx = np.maximum(np.maximum(self.lo[n, 0] - xx, xx - self.hi[n, 0]), 0)
                        dy = np.maximum(np.maximum(self.lo[n, 1] - yy, yy - self.hi[n, 1]), 0)
                        rr, cc = np.where((dx * dx + dy * dy <= self.claim2[n]) & (max_rank <= rn))
                        if not len(rr):
                            continue
                        d = self.d2(xx[0, cc], yy[rr, 0], n)
                        hit = d <= self.claim2[n]
                        if not hit.any():
                            continue
                        rh, ch, dh = rr[hit], cc[hit], d[hit]
                        cur = max_rank[rh, ch]
                        old = claim_best[rh, ch]
                        take = (rn > cur) | ((rn == cur) & ((dh < old) | ((dh == old) & (n < claim_win[rh, ch]))))
                        r, c = rh[take], ch[take]
                        max_rank[r, c] = rn
                        claim_best[r, c] = dh[take]
                        claim_win[r, c] = n
                    if max_rank.any():
                        orig_valid = winner < len(self.a)
                        orig_idx = np.minimum(winner, len(self.a) - 1)
                        orig_rank = np.where(orig_valid, self.ranks[orig_idx], 0)
                        orig_bridge = orig_valid & self.bridges[orig_idx]
                        override = (max_rank > orig_rank) & ~orig_bridge
                        best[override] = claim_best[override]
                        winner[override] = claim_win[override]
                valid = winner < len(self.a)
                rr, cc = np.where(valid)
                seg = self.a[winner[valid]]
                # Negative 2-D cross product means right in east/north space.
                cross = (seg[:, 2] - seg[:, 0]) * (yy[rr, 0] - seg[:, 1]) - (seg[:, 3] - seg[:, 1]) * (xx[0, cc] - seg[:, 0])
                signed = np.sqrt(best[valid]) * np.where(cross > 0, -1, 1)
                out[0, row+rr, col+cc] = np.clip(np.rint(signed * 10) + 128, 1, 255).astype(np.uint8)
                width = seg[:, 6].copy()
                ramp = width != seg[:, 7]
                if ramp.any():
                    x, y, u, v = seg[ramp, :4].T
                    dx, dy = u-x, v-y
                    t = ((xx[0, cc[ramp]]-x)*dx + (yy[rr[ramp], 0]-y)*dy)/(dx*dx+dy*dy)
                    width[ramp] += np.clip(t, 0, 1)*(seg[ramp, 7]-width[ramp])
                out[1, row+rr, col+cc] = np.clip(np.rint(width * 20), 0, 255).astype(np.uint8)
                out[2, row+rr, col+cc] = seg[:, 5].astype(np.uint8)
        return out



def bridge_network(data):
    """Source spans win a coincident field tie; original roads and their ids stay unchanged."""
    return [*data.get('bridgeSpans', []), *data['roads']]


def main():
    manifest=json.load(open(f'{b.OUT}/manifest.json'))
    data=json.load(open(f'{b.OUT}/roads.json'))
    # Coincident source bridge spans win a distance tie, retaining the bridge bit on an existing trail.
    network=bridge_network(data)
    field=Field(network)
    print(f'{len(field.a)} road segments',flush=True)
    levels={}
    total=0
    for level in (5,6,7,8):
        names=[]
        for name in manifest['levels'][str(level)]:
            i,j=map(int,name.split('_'))
            bb=corridor.bounds(level,i,j)
            if not field.near(bb):
                continue
            xs=bb[0]+np.arange(257,dtype=np.float64)*b.res(level)
            ys=bb[3]-np.arange(257,dtype=np.float64)*b.res(level)
            rgb=field.raster(xs,ys)
            path=f'{b.OUT}/{level}/{name}.r.png'
            b.write_png(path,rgb)
            total+=os.path.getsize(path)
            names.append(name)
            if len(names)%25==0:
                print(f'L{level}: {len(names)} fields written',flush=True)
        stale=[]
        wanted=set(names)
        for filename in os.listdir(f'{b.OUT}/{level}'):
            if filename.endswith('.r.png') and filename[:-6] not in wanted:
                os.remove(f'{b.OUT}/{level}/{filename}')
                stale.append(filename)
        levels[str(level)]=names
        print(f'L{level}: {len(names)} road tiles; removed {len(stale)} stale fields',flush=True)
    # Re-read immediately before updating our key; other bakes own other keys.
    manifest=json.load(open(f'{b.OUT}/manifest.json'))
    manifest['roads']=dict(file='roads.json',levels=levels,encoding=dict(distance=0.1,halfWidth=0.05,signed=True,zero=128))
    with open(f'{b.OUT}/manifest.json','w') as f:
        json.dump(manifest,f)
    print(f'Road field total: {total:,} bytes',flush=True)


def self_test():
    """The pavement flags on one sample beside a 10 m road, and the kinds each flag refuses."""
    def road(kind, pavement=None, **extra):
        return dict(id=1, kind=kind, halfWidth=1.5, bridge=False, pts=[[0, 0], [10, 0]], **extra,
                    **({'pavement': pavement} if pavement else {}))
    xs, ys = np.array([5.0]), np.array([0.5])
    for args, flag in [((4, 'gravel'), 68), ((2, 'double-yellow'), 66), ((2, 'worn'), 130), ((4,), 4), ((3,), 3),
                       ((1,), 1), ((1, 'lane-paint'), 65), ((1, 'lane-paint', dict(washboard=True)), 97),
                       ((4, 'gravel', dict(washboard=True)), 100)]:
        sample = Field([road(*args[:2], **(args[2] if len(args) > 2 else {}))]).raster(xs, ys)[2]
        assert sample[0, 0] == flag and flags_valid(sample).all(), (args, sample)
    for kind, pavement in [(2, 'gravel'), (3, 'gravel'), (4, 'double-yellow'), (4, 'worn'),
                           (2, 'lane-paint'), (3, 'lane-paint'), (4, 'lane-paint'),
                           (1, 'double-yellow'), (1, 'worn'), (1, 'gravel')]:
        try:
            Field([road(kind, pavement)])
        except ValueError:
            continue
        raise AssertionError(f'{pavement} accepted on kind {kind}')
    assert not flags_valid(np.array([4 | 128, 3 | 64, 2 | 192, 4 | 192, 6, 1 | 128, 1 | 192, 5 | 64], dtype=np.uint8)).any()
    # The game keeps its own copy of the table.
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../web/src/eras/era-road-restore.ts')) as f:
        table = re.search(r'PAVEMENT_FLAGS[^=]*= \{(.*?)\}', f.read(), re.S)[1]
    copy = {k: int(v) for k, v in re.findall(r"'?([\w-]+)'?: (\d+)", table)}
    assert copy == PAVEMENT_FLAGS, copy
    # Junction class priority: better class (1 > 2 > 3 > 5 > 4) wins inside halfWidth + CLAIM_MARGIN.
    order = [(1, 3.6), (2, 3.0), (3, 2.6), (5, 1.6), (4, 1.5)]
    for idx, (hi_k, hi_hw) in enumerate(order):
        for lo_k, lo_hw in order[idx + 1:]:
            hi_r = dict(id=1, kind=hi_k, halfWidth=hi_hw, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]])
            lo_r = dict(id=2, kind=lo_k, halfWidth=lo_hw, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]])
            f = Field([hi_r, lo_r])
            # Inside hi_r's claim zone on lo_r's centreline: hi_r wins.
            inside = f.raster(np.array([0.0]), np.array([hi_hw + Field.CLAIM_MARGIN - 0.05]))[:, 0, 0]
            assert (inside[2] & 15) == hi_k, (hi_k, lo_k, inside)
            # Outside hi_r's claim zone on lo_r's centreline: lo_r wins.
            outside = f.raster(np.array([0.0]), np.array([hi_hw + Field.CLAIM_MARGIN + 0.1]))[:, 0, 0]
            assert (outside[2] & 15) == lo_k, (hi_k, lo_k, outside)
    # Same-class roads with different half-widths never change from nearest-centreline.
    same = Field([
        dict(id=1, kind=4, halfWidth=3.0, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    gx, gy = np.linspace(-5.0, 5.0, 21), np.linspace(5.0, -5.0, 21)
    assert np.array_equal(same.raster(gx, gy, priority=True), same.raster(gx, gy, priority=False))
    # Bridges are never overwritten by a higher-class non-bridge road, and never expand onto non-bridge pixels.
    br_field = Field([
        dict(id=1, kind=2, halfWidth=3.0, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=True, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    on_br = br_field.raster(np.array([0.0]), np.array([2.0]))[:, 0, 0]
    assert on_br[2] == (16 | 4), ('bridge pixel overwritten', on_br)
    # Washboard gravel keeps its washboard bit across a track junction.
    wash_field = Field([
        dict(id=1, kind=3, halfWidth=2.6, bridge=False, washboard=True, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
    ])
    on_wash = wash_field.raster(np.array([0.0]), np.array([2.5]))[:, 0, 0]
    assert on_wash[2] == (32 | 3), ('washboard lost at track junction', on_wash)
    # An unclaiming third higher-class road must never steal a pixel claimed by a lower-class road.
    third_field = Field([
        dict(id=1, kind=3, halfWidth=2.6, bridge=False, pts=[[-20.0, 0.0], [20.0, 0.0]]),
        dict(id=2, kind=4, halfWidth=1.5, bridge=False, pts=[[0.0, 0.0], [0.0, 20.0]]),
        dict(id=3, kind=2, halfWidth=1.5, bridge=False, pts=[[-20.0, 4.8], [20.0, 4.8]]),
    ])
    on_third = third_field.raster(np.array([0.0]), np.array([2.5]))[:, 0, 0]
    assert (on_third[2] & 15) == 3 and on_third[1] == 52, ('unclaiming paved road stole gravel pixel', on_third)
    # Tapered road fields (rules 2, A and B): validation, G ramp, claim margin, R/B parity, 40 m taper at 1/2/4/8 m.
    taper_seg = dict(id=1, kind=1, halfWidth=5.575, bridge=False, pavement='lane-paint',
                     pts=[[0.0, 0.0], [10.0, 0.0]], taper=[3.6, 7.55])
    bad_tapers = [
        dict(taper_seg, pts=[[0.0, 0.0]]), dict(taper_seg, pts=[[0.0, 0.0], [5.0, 0.0], [10.0, 0.0]]),
        dict(taper_seg, pts=[[5.0, 5.0], [5.0, 5.0]]),
        *(dict(taper_seg, taper=t) for t in ([], [3.6], [3.6, 5.0, 7.55], None, 3.6, [0.0, 4.0], [4.0, 0.0],
          [-1.0, 4.0], [4.0, -0.5], [float('nan'), 4.0], [4.0, float('nan')], [float('inf'), 4.0], [4.0, float('-inf')])),
    ]
    for bad in bad_tapers:
        try:
            Field([bad])
        except ValueError:
            continue
        raise AssertionError(f'bad taper accepted: {bad}')
    tf = Field([taper_seg])
    assert tf.a.shape[1] >= 6 and np.allclose(tf.a[0, :6], [0.0, 0.0, 10.0, 0.0, 5.575, 65.0]), tf.a[0]
    txs, tys = np.array([-3.0, 0.0, 2.5, 5.0, 7.5, 10.0, 13.0]), np.array([2.0, 0.0, -2.0])
    trgb = tf.raster(txs, tys)
    prgb = Field([{k: v for k, v in taper_seg.items() if k != 'taper'}]).raster(txs, tys)
    assert np.array_equal(trgb[[0, 2]], prgb[[0, 2]]), 'taper changed R or B channel'
    want_g = np.array([72, 72, 92, 112, 131, 151, 151], dtype=np.uint8)
    assert np.array_equal(trgb[1], np.broadcast_to(want_g, trgb[1].shape)), (trgb[1], want_g)
    # Claim margin uses the larger end of a taper (max(a, b) + 0.75 m), in either direction.
    for x_side, ends in ((9.0, [3.6, 7.55]), (1.0, [7.55, 3.6])):
        cf = Field([dict(taper_seg, taper=ends), dict(id=2, kind=2, halfWidth=3.0, bridge=False, pts=[[x_side, -2.0], [x_side, 20.0]])])
        assert (cf.raster(np.array([x_side]), np.array([8.2]))[2, 0, 0] & 15) == 1, ('larger taper end did not claim', ends)
        assert (cf.raster(np.array([x_side]), np.array([8.4]))[2, 0, 0] & 15) == 2, ('taper claimed past larger end + 0.75 m', ends)
    # Check B: 40 m made-up taper (7 pieces, 3.6 -> 7.55 m) at 1, 2, 4 and 8 m a sample.
    import hashlib
    w0, w1, n_seg = 3.6, 7.55, 7
    stepped = [dict(id=1, kind=1, halfWidth=w0, bridge=False, pts=[[-40.0, 0.0], [0.0, 0.0]]),
               *(dict(id=2 + i, kind=1, halfWidth=w0 + (w1 - w0) * (i + 1) / (n_seg + 1), bridge=False, pavement='lane-paint',
                      pts=[[40.0 * i / n_seg, 0.0], [40.0 * (i + 1) / n_seg, 0.0]]) for i in range(n_seg)),
               dict(id=9, kind=1, halfWidth=w1, bridge=False, pavement='lane-paint', pts=[[40.0, 0.0], [80.0, 0.0]])]
    tapered = [dict(r, taper=[round(w0 + (w1 - w0) * (i - 1) / n_seg, 4), round(w0 + (w1 - w0) * i / n_seg, 4)])
               if 1 <= i <= n_seg else dict(r) for i, r in enumerate(stepped)]
    stepped_sha = {1: 'e4562b815f0741c6', 2: '854d558f21f42810', 4: '57c83ef965f05b93', 8: '5f87cb9e6d3ff97c'}
    for res in (1, 2, 4, 8):
        gxs, gys = np.arange(-8.0, 48.0 + 0.5, float(res)), np.arange(10.0, -10.0 - 0.5, -float(res))
        xx, yy = np.meshgrid(gxs, gys)
        w_true = w0 + (w1 - w0) * np.clip(xx / 40.0, 0.0, 1.0)
        on = (xx >= 0.0) & (xx <= 40.0) & (np.abs(yy) <= w_true)
        rgb_s, rgb_t = Field(stepped).raster(gxs, gys), Field(tapered).raster(gxs, gys)
        assert hashlib.sha256(rgb_s.tobytes()).hexdigest()[:16] == stepped_sha[res], f'res={res}: no-taper bytes changed'
        assert on.any() and (rgb_s[2, on] != 0).all() and (rgb_t[2, on] != 0).all()
        assert float(np.max(np.abs(rgb_s[1, on].astype(np.float64) * 0.05 - w_true[on]))) > 0.03, f'res={res}: stepped control did not fail'
        assert float(np.max(np.abs(rgb_t[1, on].astype(np.float64) * 0.05 - w_true[on]))) <= 0.03, f'res={res}: tapered G err > 0.03 m'
        assert np.array_equal(rgb_t[[0, 2]], rgb_s[[0, 2]]), f'res={res}: tapered R/B changed'
    print('PASS road field flags, junction priority and tapered widths: 40 m taper <= 0.03 m at 1/2/4/8 m (stepped fails)')


if __name__=='__main__':
    self_test() if '--self-test' in sys.argv else main()
