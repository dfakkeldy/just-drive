#!/usr/bin/env python3
"""Offline public-road sidewalk recipe. Reads baked inputs; writes only tracked web JSON.

Shapely clips exact finite road surfaces, so a through road and either side of a
T junction use the same geometry. House and prop footprints are never published.
"""
import argparse, hashlib, heapq, json, math, subprocess
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from shapely import STRtree, Polygon, Point, LineString, box, unary_union

from land_receipt_pins import previous_digest

ROOT=Path(__file__).absolute().parents[1]
OUTPUT=ROOT/'web/src/sidewalks-plan.json'
DIRECTIONS={'north-west':(-1,1),'north-east':(1,1),'south-west':(-1,-1),'west':(-1,0)}
CLEAR=.025

def load_inputs():
    return json.loads(subprocess.check_output(['node','tools/sidewalks-inputs.mjs'],cwd=ROOT))

def half_at(road,p):
    if 'taper' not in road:return road['halfWidth']
    (x,y),(u,v)=road['pts']
    dx,dy=u-x,v-y
    t=((p[0]-x)*dx+(p[1]-y)*dy)/(dx*dx+dy*dy)
    a,b=road['taper']
    return a+(b-a)*min(1,max(0,t))

def road_surfaces(roads):
    """Flat ends distinguish the joining side; internal joins are filled by round joins."""
    records=[]
    public=[r for r in roads if 1<=r['kind']<=3 and not r['bridge']]
    lines=[LineString(r['pts']) for r in public];tree=STRtree(lines)
    for road in roads:
        pts=list(road['pts'])
        if road['kind']==4:
            # The props mouth rule: the nearest public road within 12 m, on either end.
            for k in [0,-1]:
                p=Point(pts[k]);i=int(tree.nearest(p));line=lines[i]
                if p.distance(line)<=12:
                    q=line.interpolate(line.project(p));pts=([(q.x,q.y)]+pts) if k==0 else (pts+[(q.x,q.y)])
        line=LineString(pts)
        if 'taper' in road:
            (x,y),(u,v)=pts
            nx,ny=(y-v)/line.length,(u-x)/line.length
            a,b=road['taper']
            shape=Polygon([(x+nx*a,y+ny*a),(u+nx*b,v+ny*b),(u-nx*b,v-ny*b),(x-nx*a,y-ny*a)])
        else:shape=line.buffer(road['halfWidth'],cap_style='flat',join_style='round')
        records.append({'road':road,'shape':shape,'line':line})
    return records

def section_data(run,route,road_by_id):
    values=[]
    for i,p in enumerate(route):
        a=route[max(0,i-1)];b=route[min(len(route)-1,i+1)]
        dx,dy=b[0]-a[0],b[1]-a[1];length=math.hypot(dx,dy) or 1
        nx,ny=-dy/length,dx/length;d=DIRECTIONS[run['side']]
        if nx*d[0]+ny*d[1]<0:nx,ny=-nx,-ny
        road=road_by_id[p[2]]
        # A unit averaged normal cuts the inside of a bend. Miter the centre offset,
        # retaining the measured slab width, so even LOW quads stay outside the road.
        cosines=[]
        for q in [route[max(0,i-1)],route[min(len(route)-1,i+1)]]:
            dx0,dy0=q[0]-p[0],q[1]-p[1];l=math.hypot(dx0,dy0)
            if l>1e-8:cosines.append(abs(nx*(-dy0/l)+ny*(dx0/l)))
        miter=1/max(.5,min(cosines,default=1.))
        offset=(half_at(road,p)+run['buffer']+CLEAR+run['width']/2)*miter
        values.append((p[0],p[1],nx,ny,p[0]+nx*offset,p[1]+ny*offset,p[2]))
    line=LineString([(p[4],p[5]) for p in values]);cum=[0.]
    for a,b in zip(values,values[1:]):cum.append(cum[-1]+math.hypot(b[4]-a[4],b[5]-a[5]))
    # Map survey stations to walk distances. Interpolate the strip only within a mouth.
    mouths={}
    strips=run.get('strips',[])
    if strips:
        survey=LineString(next(r['pts'] for r in road_by_id.values() if r.get('correction')=='width:Reeves Street' and r['halfWidth']==7.55))
        centre=LineString([p[:2] for p in values])
        chain=np.cumsum([0.]+[math.dist(a[:2],b[:2]) for a,b in zip(values,values[1:])])
        def along(station):
            return float(np.interp(centre.project(survey.interpolate(station)),chain,cum))
        strips=[(along(a),along(b),w) for a,b,w in strips]
    def at(s,width=None):
        import bisect
        i=min(len(values)-2,max(0,bisect.bisect_right(cum,s)-1));t=(s-cum[i])/(cum[i+1]-cum[i] or 1);a,b=values[i],values[i+1]
        e,n,nx,ny,x,y=[a[j]+(b[j]-a[j])*t for j in range(6)];length=math.hypot(nx,ny);nx/=length;ny/=length
        w=run['width'] if width is None else width
        strip=run['buffer']
        for lo,hi,target in strips:
            strip+=(target-strip)*min(1,max(0,(s-lo)/(hi-lo)))
        x+=nx*(strip-run['buffer']);y+=ny*(strip-run['buffer'])
        inner=[x-nx*run['width']/2,y-ny*run['width']/2];outer=[inner[0]+nx*w,inner[1]+ny*w]
        return {'centre':[e,n],'normal':[nx,ny],'inner':inner,'outer':outer,'road':b[6],'lift':0.,'along':s}
    if strips:
        mouths={k:[(along(a-.35),along(b+.35)) for a,b in run[k]] for k in ('flush','gaps')}
    return line,cum,at,mouths

def parts(geom):
    if geom.is_empty:return []
    if hasattr(geom,'geoms'):return [p for g in geom.geoms for p in parts(g)]
    return [geom]

def poly(piece):return Polygon([piece['a']['inner'],piece['b']['inner'],piece['b']['outer'],piece['a']['outer']])
def buffer_poly(piece,roads):
    def edge(s):
        half=half_at(roads[s['road']],s['centre'])+CLEAR
        return [s['centre'][0]+s['normal'][0]*half,s['centre'][1]+s['normal'][1]*half]
    return Polygon([edge(piece['a']),edge(piece['b']),piece['b']['inner'],piece['a']['inner']])

def fixed_posts():
    def read(name):
        return json.loads((ROOT/f'web/src/observed-{name}.json').read_bytes())
    lamps=read('street-lamps')['areas']['pointtupper']
    signals=[p for junction in read('signals')['junctions'].values() for p in junction['poles']]
    return STRtree([Point(p['east'],p['north']) for p in lamps+signals]+
                   [Point(p['at']) for p in read('road-signs')['signs'] if p.get('exact')])


def clear_posts(pieces,narrowed):
    posts=fixed_posts()
    trim={}
    for p in pieces:
        for index in posts.query(poly(p),'dwithin',distance=.15):
            base=posts.geometries[index]
            edge=LineString([p['a']['outer'],p['b']['outer']])
            q=edge.interpolate(edge.project(base))
            cut=.2+sum((v-u)*n for v,u,n in zip(q.coords[0],base.coords[0],p['a']['normal']))
            for s in [p['a'],p['b']]:
                key=(p['run'],s['along'])
                trim[key]=max(trim.get(key,0),cut)
    # Borrow from the strip where trimming the outer edge would leave less than a metre.
    for p in pieces:
        for s in [p['a'],p['b']]:
            cut=trim.get((p['run'],s['along']),0)
            if not cut:continue
            w=math.dist(s['inner'],s['outer'])
            for side,amount in [('outer',cut),('inner',max(0,cut+1-w))]:
                s[side]=[v-amount*n for v,n in zip(s[side],s['normal'])]
            if s is p['a']:narrowed.append(dict(run=p['run'],along=s['along'],width=max(1,w-cut)))
        if len(posts.query(poly(p),'dwithin',distance=.12)):raise ValueError('Slab hits a fixed post')


def fit_edges(pieces):
    # The two edges can change slope at different places. Each pair gives
    # the inner and outer distances along the run at a concrete joint.
    groups=json.loads((ROOT/'tools/reeves-delta/sections.json').read_text())
    changes={(run,round(a,5)):(b,cuts) for run,ranges in groups.items() for a,b,cuts in ranges}
    result=[]
    i=0
    while i<len(pieces):
        p=pieces[i];i+=1
        key=(p['run'],round(p['a']['along'],5))
        if key not in changes:
            result.append(p);continue
        end,cuts=changes[key]
        sections=[p['a'],p['b']]
        while sections[-1]['along']<end-.00001:
            sections.append(pieces[i]['b']);i+=1
        def sample(s):
            for a,b in zip(sections,sections[1:]):
                if s<=b['along']+.00001:
                    t=(s-a['along'])/(b['along']-a['along'])
                    q=dict(a,along=s)
                    for k in ('centre','normal','inner','outer'):
                        q[k]=[u+t*(v-u) for u,v in zip(a[k],b[k])]
                    q['normal']=[v/math.hypot(*q['normal']) for v in q['normal']]
                    return q
        a=sections[0]
        for x,y,*shift in cuts:
            b=sample(x)
            b['outer']=sample(y)['outer']
            if shift:
                for edge in ('inner','outer'):
                    b[edge]=[v+shift[0]*n for v,n in zip(b[edge],b['normal'])]
            result.append(dict(p,a=a,b=b));a=b
        result.append(dict(p,a=a,b=sections[-1]))
    return result


def build_plan(area,inputs,low=False):
    roads=inputs['roads'];rmap={r['id']:r for r in roads};surfaces=road_surfaces(roads);road_shapes=[s['shape'] for s in surfaces];road_tree=STRtree(road_shapes)
    obstacles=inputs['obstacles'];effective=[Polygon(o['polygon']) for o in obstacles];obs_ids=[o['id'] for o in obstacles]
    pieces=[];crossings=[];skipped=[];moves=[];narrowed=[]
    runs={r['id']:r for r in ALL_RUNS if r['area']==area}
    for run in runs.values():
        line,cum,at,mouths=section_data(run,inputs['routes'][run['id']],rmap);length=line.length
        # A finite side road can reach only its joining side. A through-road reaches both.
        intervals=[]
        corridor=[]
        for aa,bb in zip(cum,cum[1:]):
            sa,sb=at(aa),at(bb);corridor.append(Polygon([sa['inner'],sb['inner'],sb['outer'],sa['outer']]))
        corridor_tree=STRtree(corridor)
        for si in road_tree.query(line.buffer(run['width']/2+.1)):
            surface=surfaces[int(si)];road=surface['road']
            if road['name']==run['road']:continue
            candidates=[];boundary=surface['shape'].buffer(.025)
            for ci in corridor_tree.query(boundary,predicate='intersects'):
                cut=corridor[int(ci)].intersection(boundary)
                for fragment in parts(cut):
                    if fragment.geom_type!='Polygon' or fragment.area<1e-9:continue
                    ss=[line.project(Point(p)) for p in fragment.exterior.coords]
                    candidates.append((max(0,min(ss)-.025),min(length,max(ss)+.025)))
            # Join spans cut at centreline knots; preserve distinct intersections on looping roads.
            spans=[]
            for lo,hi in sorted(candidates):
                if spans and lo<=spans[-1][1]+.03:spans[-1]=(spans[-1][0],max(hi,spans[-1][1]))
                else:spans.append((lo,hi))
            for lo,hi in spans:
                intervals.append((lo,hi,road['id'],road['kind']==4))
                crossings.append({'run':run['id'],'road':road['id'],'driveway':road['kind']==4,'start':lo,'end':hi})
        # Clip genuinely impassable building frontage before LOW segmentation. A coarse
        # four-metre piece must not turn a nearby building into an extra false junction gap.
        min_line=LineString([(at(v)['inner'][0]+at(v)['normal'][0]*.5,at(v)['inner'][1]+at(v)['normal'][1]*.5) for v in cum])
        building_intervals=[]
        for obstacle in obstacles:
            if not (obstacle['id'].startswith('building-') or obstacle['id'].startswith('hand-site-')):continue
            shape=Polygon(obstacle['polygon'])
            if shape.distance(min_line)>.51:continue
            for segment in parts(min_line.intersection(shape.buffer(.505))):
                if segment.geom_type!='LineString' or segment.length<.001:continue
                ss=[line.project(Point(p)) for p in segment.coords];building_intervals.append((max(0,min(ss)-.01),min(length,max(ss)+.01),obstacle['id']))
        flush=mouths.get('flush',[])
        intervals.extend((a,b,'mouth',True) for a,b in mouths.get('gaps',[]))
        ramps=intervals+[(a,b,None,True) for a,b in flush]
        cuts={0.,length,*cum}
        for lo,hi,_ in building_intervals:cuts.update([lo,hi])
        for lo,hi,_,_ in ramps:cuts.update([lo,hi,max(0,lo-1.5),min(length,hi+1.5)])
        for a,b in zip(cum,cum[1:]):
            span=4 if low else 1.5
            # Keep every bend and taper knot. Straight spans can share one quad.
            if mouths and 'taper' not in rmap[at((a+b)/2)['road']]:
                span=9
            steps=math.ceil((b-a)/span)
            cuts.update(a+(b-a)*i/steps for i in range(1,steps))
        cuts=sorted(cuts)
        if mouths:cuts=[x for i,x in enumerate(cuts) if i==0 or x-cuts[i-1]>.05 or x==length]
        for start,end in zip(cuts,cuts[1:]):
            if end-start<.001:continue
            middle=(start+end)/2;blocked=next((i for i in intervals if i[0]<middle<i[1]),None)
            if blocked:
                skipped.append({'run':run['id'],'reason':f'road-{blocked[2]}','metres':end-start});continue
            building_block=next((i for i in building_intervals if i[0]<middle<i[1]),None)
            if building_block:
                skipped.append({'run':run['id'],'reason':building_block[2],'metres':end-start});continue
            a,b=at(start),at(end)
            for s in [a,b]:
                ramp=min(1,s['along']/1.5,(length-s['along'])/1.5)
                for lo,hi,_,_ in ramps:ramp=min(ramp,max(0,(lo-s['along'] if s['along']<lo else s['along']-hi)/1.5))
                height=.08 if run['id']=='reeves-sw' and s['along']>=1020 else .15
                s['lift']=height*ramp if run['curb']=='raised' else 0
            p={'run':run['id'],'a':a,'b':b,'material':'concrete' if run['id']=='harbour-corner' and middle<8 else run['material']}
            if any(lo<middle<hi for lo,hi in flush):p['flush']=True
            shape=poly(p)
            # Check every kind, including the owning curved road. Keep a real edge clearance.
            if any(shape.intersection(road_shapes[int(i)]).area>1e-7 for i in road_tree.query(shape)):
                skipped.append({'run':run['id'],'reason':'road-edge','metres':end-start});continue
            pieces.append(p)
    # Poles move to the back edge rather than punching holes in the walk.
    slab_shapes=[poly(p) for p in pieces];slab_tree=STRtree(slab_shapes)
    for oi,oid in enumerate(obs_ids):
        if not oid.startswith('poles-'):continue
        old=effective[oi];hits=slab_tree.query(old,predicate='intersects')
        if not len(hits):continue
        centre=old.centroid;p=min((pieces[int(i)] for i in hits),key=lambda p:poly(p).distance(centre))
        # A measured base stays fixed. The clearance pass narrows the slab around it.
        if area=='pointtupper' and inputs['props']['poles'][int(oid.split('-')[1])]['road']==1530:continue
        line=LineString([p['a']['outer'],p['b']['outer']]);q=line.interpolate(line.project(centre));n=p['a']['normal'];found=None
        for distance in [.95,1.2,1.6,2.]:
            for along in [0,1,-1,2,-2,4,-4]:
                x,y=q.x+n[0]*distance+n[1]*along,q.y+n[1]*distance-n[0]*along
                candidate=box(x-.65,y-.65,x+.65,y+.65)
                if any(candidate.intersects(slab_shapes[int(i)]) for i in slab_tree.query(candidate)):continue
                if any(candidate.distance(road_shapes[int(i)])<.5 for i in road_tree.query(candidate.buffer(.5))):continue
                if any(j!=oi and candidate.intersects(o) for j,o in enumerate(effective)):continue
                found=(x,y,candidate);break
            if found:break
        if not found:raise ValueError(f'No back-edge clearance for {area}/{oid}')
        x,y,shape=found;moves.append({'index':int(oid.split('-')[1]),'from':[centre.x,centre.y],'to':[x,y]});effective[oi]=shape
    obstacle_tree=STRtree(effective)
    kept=[]
    for p in pieces:
        shape=poly(p);hits=obstacle_tree.query(shape,predicate='intersects')
        if len(hits):
            # Preserve a full metre where buildings leave enough room.
            def narrowed_piece(width):
                q={**p,'a':dict(p['a']),'b':dict(p['b'])}
                for s in [q['a'],q['b']]:s['outer']=[s['inner'][0]+s['normal'][0]*width,s['inner'][1]+s['normal'][1]*width]
                return q
            minimum=narrowed_piece(1.0)
            if not len(obstacle_tree.query(poly(minimum),predicate='intersects')):
                lo,hi=1.,runs[p['run']]['width']
                for _ in range(12):
                    mid=(lo+hi)/2
                    if len(obstacle_tree.query(poly(narrowed_piece(mid)),predicate='intersects')):hi=mid
                    else:lo=mid
                p=narrowed_piece(max(1.,lo-.005));narrowed.append({'run':p['run'],'along':p['a']['along'],'width':max(1.,lo-.005)})
            else:
                skipped.append({'run':p['run'],'reason':obs_ids[int(hits[0])],'metres':p['b']['along']-p['a']['along']});continue
        kept.append(p)
    # Do not leave isolated stepping stones between clearances.
    pieces=[];component=[]
    for p in kept+[None]:
        if component and (p is None or p['run']!=component[-1]['run'] or abs(p['a']['along']-component[-1]['b']['along'])>.002):
            metres=component[-1]['b']['along']-component[0]['a']['along']
            if metres>=4:pieces.extend(component)
            else:skipped.append({'run':component[0]['run'],'reason':'short-section','metres':metres})
            component=[]
        if p is not None:component.append(p)
    if area=='pointtupper' and any('strips' in r for r in runs.values()):clear_posts(pieces,narrowed)
    # Width transitions share the smaller end width at adjoining sections.
    widths={}
    for p in pieces:
        for s in [p['a'],p['b']]:
            key=(p['run'],round(s['along'],6));w=math.dist(s['inner'],s['outer']);widths[key]=min(widths.get(key,2),w)
    for p in pieces:
        for s in [p['a'],p['b']]:
            w=widths[(p['run'],round(s['along'],6))];s['outer']=[s['inner'][0]+s['normal'][0]*w,s['inner'][1]+s['normal'][1]*w]
        run=runs[p['run']];strip=buffer_poly(p,rmap)
        p['buffer']=not p.get('flush') and run['buffer']>0 and not len(obstacle_tree.query(strip,predicate='intersects')) and not any(strip.intersection(road_shapes[int(i)]).area>1e-7 for i in road_tree.query(strip))
    if area=='pointtupper' and 'reeves-sw' in runs:pieces=fit_edges(pieces)
    slab_shapes=[poly(p) for p in pieces];slab_tree=STRtree(slab_shapes);furniture=[];used=set()
    for p in pieces:
        if p['run'] not in ['mabou-village','harbour-corner','harbour-west','porthood-main']:continue
        for kind,spacing,half,depth in [('lamp',42,.35,.35),('bench',160,1.,.45)]:
            key=(p['run'],kind,int(p['a']['along']/spacing))
            if key in used or p['a']['along']<12:continue
            s=p['a'];nx,ny=s['normal'];x,y=s['outer'][0]+nx*.75,s['outer'][1]+ny*.75
            coords=[[x+ny*u+nx*v,y-nx*u+ny*v] for u,v in [(-half,-depth),(half,-depth),(half,depth),(-half,depth)]];shape=Polygon(coords)
            if len(obstacle_tree.query(shape,predicate='intersects')) or len(slab_tree.query(shape,predicate='intersects')):continue
            if any(shape.distance(road_shapes[int(i)])<.5 for i in road_tree.query(shape.buffer(.5))):continue
            if any(shape.intersects(Polygon(f['polygon'])) for f in furniture):continue
            furniture.append({'run':p['run'],'kind':kind,'point':[x,y],'normal':[nx,ny],'polygon':coords});used.add(key)
    lengths={r:sum(p['b']['along']-p['a']['along'] for p in pieces if p['run']==r) for r in runs}
    return {'pieces':pieces,'furniture':furniture,'poleMoves':moves,'narrowed':narrowed,'crossings':crossings,'skipped':skipped,'lengths':lengths}

# Raster pixels store a conservative integer lower distance to the cleared footprint.
# Geometry tests happen here once, never in vegetationAt or a terrain frame.
def encode_runs(values,default=None):
    out=[];start=0
    while start<len(values):
        v=int(values[start]);end=start+1
        while end<len(values) and values[end]==v:end+=1
        if default is None:out.extend([v,end-start])
        elif v!=default:out.extend([start,end-start,v])
        start=end
    return out

def make_masks(plans,roads,manifest):
    footprints=[]
    for plan in plans:
        for p in plan['pieces']:
            # Include the mown buffer and the half metre beyond the back edge.
            q=buffer_poly(p,roads) if p['buffer'] else poly(p)
            footprints.append(unary_union([q,poly(p)]).buffer(.5))
        footprints.extend(Polygon(f['polygon']).buffer(.2) for f in plan['furniture'])
    whole=unary_union(footprints);minx,miny,maxx,maxy=whole.bounds
    e0,n0=math.floor(minx)-23,math.floor(miny)-23;w,h=math.ceil(maxx)-e0+24,math.ceil(maxy)-n0+24
    image=Image.new('L',(w,h),255);draw=ImageDraw.Draw(image)
    for footprint in footprints:
        for p in parts(footprint.buffer(.8)):
            draw.polygon([(x-e0,y-n0) for x,y in p.exterior.coords],fill=0)
    field=np.array(image);queue=deque((int(y),int(x)) for y,x in np.argwhere(field==0))
    while queue:
        y,x=queue.popleft();d=int(field[y,x])+1
        if d>21:continue
        for dy,dx in [(-1,0),(1,0),(0,-1),(0,1),(-1,-1),(-1,1),(1,-1),(1,1)]:
            yy,xx=y+dy,x+dx
            if 0<=yy<h and 0<=xx<w and field[yy,xx]>d:field[yy,xx]=d;queue.append((yy,xx))
    tiles=[]
    for ni in range(math.floor(n0/256),math.floor((n0+h-1)/256)+1):
        for ei in range(math.floor(e0/256),math.floor((e0+w-1)/256)+1):
            xa,ya=max(e0,ei*256),max(n0,ni*256);xb,yb=min(e0+w,(ei+1)*256),min(n0+h,(ni+1)*256)
            patch=field[ya-n0:yb-n0,xa-e0:xb-e0]
            if not np.any(patch<255):continue
            tiles.append([ei,ni,xa-ei*256,ya-ni*256,xb-xa,yb-ya,encode_runs(patch.ravel(),255)])
    def query_grid(es,ns):
        xs=np.floor(es-e0).astype(int);ys=np.floor(ns-n0).astype(int);valid=(xs>=0)&(xs<w)&(ys>=0)&(ys<h)
        values=np.zeros(xs.shape,dtype=np.uint8);values[valid]=(field[ys[valid],xs[valid]]==0);return values
    height_shapes=[[unary_union([poly(p),buffer_poly(p,roads)]).buffer(.001) if p['buffer'] else poly(p).buffer(.001) for p in plan['pieces']] for plan in plans]
    output={};origin=manifest['origin'];size=manifest['size'];v=manifest['village']
    for level in range(9):
        tile_size=size/2**level
        i0=math.floor((minx-origin[0])/tile_size);i1=math.floor((maxx-origin[0])/tile_size)
        j0=math.floor((origin[1]-maxy)/tile_size);j1=math.floor((origin[1]-miny)/tile_size)
        exists=set(manifest['levels'].get(str(level),[]))
        for j in range(j0,j1+1):
            for i in range(i0,i1+1):
                if f'{i}_{j}' not in exists:continue
                left,top=origin[0]+i*tile_size,origin[1]-j*tile_size
                e,n=np.meshgrid(left+np.arange(257)*tile_size/256,top-np.arange(257)*tile_size/256)
                pixel_mask=query_grid(e,n);indices=np.flatnonzero(pixel_mask.ravel())
                memberships=[];height_memberships=[]
                for quality,plan in enumerate(plans):
                    cell=box(left,top-tile_size,left+tile_size,top)
                    ids=[k for k,p in enumerate(plan['pieces']) if poly(p).intersects(cell)] if level>=6 else []
                    fs=[k for k,f in enumerate(plan['furniture']) if cell.covers(Point(f['point']))] if level>=6 else []
                    memberships.append([ids,fs])
                    hs=[k for k,shape in enumerate(height_shapes[quality]) if shape.intersects(cell)]
                    hf=[k for k,f in enumerate(plan['furniture']) if cell.intersects(Point(f['point']).buffer(.001))]
                    height_memberships.append([hs,hf])
                if not len(indices) and not any(ids or fs for ids,fs in height_memberships):continue
                output[f'{level}/{i}_{j}']={'pixels':encode_runs(pixel_mask.ravel(),0),'members':memberships,'heightMembers':height_memberships}
    return {'tiles':tiles,'terrain':output}

def compact(plan,roads,run_indices):
    # Repeated road polylines and object keys do not belong in the startup payload.
    pieces=[]
    for p in plan['pieces']:
        row=[run_indices[p['run']],1 if p['material']=='concrete' else 0,1 if p['buffer'] else 0]
        for s in [p['a'],p['b']]:row.extend([s['road'],*s['centre'],*s['normal'],*s['inner'],*s['outer'],s['lift'],s['along']])
        pieces.append(row)
    return {**plan,'pieces':pieces}

# Sidewalks read only manifest origin, size, village and levels; far-turbine installs update only manifest.tall.
MANIFEST_UNREAD=('tall',)

def manifest_digest(raw_bytes):
    doc=json.loads(raw_bytes)
    kept={k:v for k,v in doc.items() if k not in MANIFEST_UNREAD}
    return hashlib.sha256(json.dumps(kept,separators=(',',':'),sort_keys=True,allow_nan=False).encode()).hexdigest()

def fingerprints(sources=(),work_root=None):
    files=list(sources)+['web/src/terrain.ts','web/src/sidewalks-data.json','web/src/sidewalk-layout.ts','tools/sidewalks-inputs.mjs','tools/sidewalks_bake.py','tools/sidewalks-compile.mjs','tools/sidewalks-low-bake.mjs','web/src/sidewalks.ts','web/src/sidewalks-cache.ts','web/src/sidewalks-assets.ts','web/src/store.ts','web/src/sidewalks-worker.ts','web/src/sidewalks-heights.ts']
    files += [f'web/src/{s}-site.ts' for s in ['yard','home','church','porch','fishing','coast','quarry','mine']]
    for base in ['terrain','areas/porthood','areas/pointtupper']:
        files += [f'data/baked/{base}/{s}.json' for s in ['manifest','roads','props','buildings']]
    out={}
    for p in files:
        raw=((work_root/p) if work_root and p=='web/src/sidewalks-assets.ts' and (work_root/p).exists() else ROOT/p).read_bytes()
        out[p]=manifest_digest(raw) if p.endswith('/manifest.json') else hashlib.sha256(raw).hexdigest()
    return out

def bake():
    global ALL_RUNS
    data=load_inputs();ALL_RUNS=data['runs'];result={'version':2,'inputs':fingerprints(data['sources']),'areas':{}}
    run_indices={r['id']:i for i,r in enumerate(ALL_RUNS)}
    for area,inputs in data['areas'].items():
        plans=[build_plan(area,inputs,low) for low in [False,True]];roads={r['id']:r for r in inputs['roads']}
        masks=make_masks(plans,roads,inputs['manifest'])
        result['areas'][area]={'id':area,'roads':[[r['id'],r['name'],r['kind'],r['halfWidth'],r['bridge']]+([[*r['pts'],*r['taper']]] if 'taper' in r else []) for r in inputs['roads'] if any(p['a']['road']==r['id'] or p['b']['road']==r['id'] for p in plans[0]['pieces'])],
            'plans':[compact(p,roads,run_indices) for p in plans],**masks}
        print(area,[(len(p['pieces']),len(p['poleMoves']),len(p['narrowed'])) for p in plans],file=__import__('sys').stderr)
    return result

# The 18 Nov Mabou bake (tools/mabou-dashcam-18nov) leaves every sidewalk output byte for byte the same: re-baked on its
# promoted land on 19 Nov (houses), and again with its two driveways, only these input digests moved. So a land file at
# exactly that receipt's after bytes stands for the bytes it replaced, and its manifest (only the counts the receipt owns
# change) for the same manifest with those counts set back.
NOV18=ROOT/'tools/mabou-dashcam-18nov/hashes.json'
NOV19=ROOT/'tools/mabou-wharf/roads.json'
COMM1347=ROOT/'tools/community-mailboxes/hashes.json'
WIDTH1406=ROOT/'tools/industrial-surface/width-hashes.json'
CLEVELAND_PATCH=ROOT/'tools/cleveland-delta/patch.py'
CLEVELAND_SIDEWALKS_PLAN=ROOT/'tools/cleveland-delta/sidewalks/plan.json'
FAR_VIEWS_DELTA=ROOT/'tools/far-views-delta.json'
GUYSBOROUGH_DELTA=ROOT/'tools/guysborough-turbines-delta/hashes.json'
CHECK_SOURCE=ROOT/'tools/sidewalks-check-source.json'

def cleveland_sidewalk_plan(root=ROOT):
    """Return the Cleveland after-land sidewalk plan dict when Cleveland is verified installed, else None (raises on mixed)."""
    if not CLEVELAND_PATCH.is_file() or not CLEVELAND_SIDEWALKS_PLAN.is_file():
        return None
    import importlib.util
    spec = importlib.util.spec_from_file_location('cleveland_patch', CLEVELAND_PATCH)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if mod.installed_receipt(root / 'data/baked') is None:
        return None
    roads = 'data/baked/areas/pointtupper/roads.json'
    return sidewalk_revision(hashlib.sha256((root/roads).read_bytes()).hexdigest())

def sidewalk_revision(digest):
    gg_path = ROOT/'tools/granville-green-track-delta/hashes.json'
    if gg_path.is_file():
        digest = previous_digest(json.loads(gg_path.read_text()), 'areas/pointtupper/roads.json', digest, default=digest)
    for path in (ROOT/'tools/reeves-delta/sidewalks/plan.json', CLEVELAND_SIDEWALKS_PLAN):
        plan = json.loads(path.read_text())
        if digest == plan['inputs']['data/baked/areas/pointtupper/roads.json']:
            return plan
    raise ValueError(f'Unknown Point Tupper roads.json hash: {digest}')

def source_matches(check_source, file, digest, cached):
    if not cached or check_source is None:
        return False
    if previous_digest(check_source, file, digest) == cached:
        return True
    for entry in check_source.get('files', ()):
        if entry.get('file') == file and digest == entry.get('sha256') and cached in entry.get('previous', ()):
            return True
    return False

def _restore_unread_manifest_keys(manifest, base_manifest):
    out = dict(manifest)
    for k in MANIFEST_UNREAD:
        if k not in base_manifest:
            continue
        if k in out:
            out[k] = base_manifest[k]
        elif k == 'tall' and 'paved' in out:
            rebuilt = {}
            for mk, mv in out.items():
                if mk == 'paved':
                    rebuilt[k] = base_manifest[k]
                rebuilt[mk] = mv
            out = rebuilt
        else:
            out[k] = base_manifest[k]
    return out

def nov18_stands_for(file,digest,cached,root=ROOT,report=None,check_source=None,far_delta=None,guysborough_delta=None):
    if not cached:
        return False
    if check_source is None and report is None and CHECK_SOURCE.exists():
        check_source = json.loads(CHECK_SOURCE.read_text())
    if far_delta is None and report is None and FAR_VIEWS_DELTA.exists():
        far_delta = json.loads(FAR_VIEWS_DELTA.read_text())
    if guysborough_delta is None and report is None and GUYSBOROUGH_DELTA.exists():
        guysborough_delta = json.loads(GUYSBOROUGH_DELTA.read_text())
    matches = lambda h: h == cached or source_matches(check_source, file, h, cached)
    if report is None and file == 'data/baked/areas/pointtupper/roads.json' and WIDTH1406.exists():
        # Road 107 lies outside Port Hawkesbury's sidewalk runs; widening it leaves all Point Tupper sidewalk bytes identical.
        before_width = previous_digest(json.loads(WIDTH1406.read_text()), 'roads.json', digest)
        if before_width is not None and matches(before_width):
            return True
    gg_path = ROOT/'tools/granville-green-track-delta/hashes.json'
    if report is None and file == 'data/baked/areas/pointtupper/roads.json' and gg_path.is_file():
        # Road 296 at Granville Green lies outside Port Hawkesbury's sidewalk runs; removing ROADSEGID 56732 leaves all Point Tupper sidewalk bytes identical.
        before_gg = previous_digest(json.loads(gg_path.read_text()), 'areas/pointtupper/roads.json', digest)
        if before_gg is not None and matches(before_gg):
            return True
    manifest_candidates = None
    if file.startswith('data/baked/') and file.endswith('/manifest.json'):
        raw = (root/file).read_bytes()
        if matches(hashlib.sha256(raw).hexdigest()) or matches(manifest_digest(raw)):
            return True
        orig_manifest = json.loads(raw)
        manifest_candidates = [orig_manifest]
        pack = file.removeprefix('data/baked/').removesuffix('/manifest.json')
        prior_manifests = []
        if far_delta is not None:
            base_manifest = far_delta.get('packs', {}).get(pack, {}).get('manifest', {})
            if base_manifest:
                prior_manifests.append(base_manifest)
        if guysborough_delta is not None:
            for entry in guysborough_delta.get('files', ()):
                if entry.get('pack') == pack and 'beforeManifestTall' in entry:
                    prior_manifests.append({'tall': entry['beforeManifestTall']})
        for base_manifest in prior_manifests:
            for cand in list(manifest_candidates):
                restored = _restore_unread_manifest_keys(cand, base_manifest)
                restored_bytes = (json.dumps(restored,separators=(',',':'),allow_nan=False)+'\n').encode()
                if matches(hashlib.sha256(restored_bytes).hexdigest()) or matches(manifest_digest(restored_bytes)):
                    return True
                manifest_candidates.append(restored)
    reports = [report] if report else [json.loads(p.read_text()) for p in (NOV19, COMM1347, NOV18) if p.exists()]
    for current in reports:
        before = previous_digest(current, file.removeprefix('data/baked/'), digest, cached=cached) if file.startswith('data/baked/') else None
        if before is not None:
            digest = before
            if matches(digest):
                return True
        for m in current.get('manifests', ()):
            if file != f"data/baked/{m['folder']}/manifest.json" or m['before'] == m['after']:
                continue
            if manifest_candidates is None:
                manifest_candidates = [json.loads((root/file).read_bytes())]
            for manifest in manifest_candidates:
                matched = True
                for k, v in m['after'].items():
                    if isinstance(v, dict) and set(v) == {'count'}:
                        if not isinstance(manifest.get(k), dict) or manifest[k].get('count') != v['count']:
                            matched = False; break
                    elif manifest.get(k) != v:
                        matched = False; break
                if not matched:
                    continue
                for k, v in m['before'].items():
                    if isinstance(v, dict) and set(v) == {'count'}:
                        manifest[k] = dict(manifest[k], count=v['count'])
                    else:
                        manifest[k] = v
                rewound_bytes = (json.dumps(manifest,separators=(',',':'),allow_nan=False)+'\n').encode()
                if matches(hashlib.sha256(rewound_bytes).hexdigest()) or matches(manifest_digest(rewound_bytes)):
                    return True
    return False

def nov18_cases():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp);(root/'data/baked/terrain').mkdir(parents=True)
        compact=lambda d:(json.dumps(d,separators=(',',':'))+'\n').encode();sha=lambda b:hashlib.sha256(b).hexdigest()
        before=compact({'buildings':{'count':1},'other':'x'});after=compact({'buildings':{'count':2},'other':'x'})
        report={'files':[{'file':'terrain/roads.json','before':'b'*64,'sha256':'a'*64}],'manifests':[{'folder':'terrain','before':{'buildings':{'count':1}},'after':{'buildings':{'count':2}}}],
                'roadBed':{'files':[{'file':'terrain/roads.json','sha256':'d'*64}]}}
        name='data/baked/terrain/manifest.json'
        (root/name).write_bytes(after);assert nov18_stands_for(name,sha(after),sha(before),root,report),'manifest at the receipt counts'
        (root/name).write_bytes(compact({'buildings':{'count':2},'other':'y'}));assert not nov18_stands_for(name,'',sha(before),root,report),'another manifest key changed'
        (root/name).write_bytes(compact({'buildings':{'count':3},'other':'x'}));assert not nov18_stands_for(name,'',sha(before),root,report),'unknown counts'
        assert nov18_stands_for('data/baked/terrain/roads.json','a'*64,'b'*64,root,report),'roads at the receipt'
        assert nov18_stands_for('data/baked/terrain/roads.json','d'*64,'b'*64,root,report),'roads at the repaired receipt'
        assert nov18_stands_for('data/baked/terrain/roads.json','d'*64,'a'*64,root,report),'cache on the original after roads'
        assert not nov18_stands_for('data/baked/terrain/roads.json','c'*64,'b'*64,root,report),'unknown roads'
        assert not nov18_stands_for('data/baked/terrain/roads.json','a'*64,'c'*64,root,report),'a plan made on other land'
        assert not nov18_stands_for('web/src/terrain.ts','a'*64,'b'*64,root,report),'source files never map'
        full_before=compact({'props':{'file':'props.json','mailboxes':469},'other':'x'})
        full_after=compact({'props':{'file':'props.json','mailboxes':468},'other':'x'})
        prop_report={'files':[],'manifests':[{'folder':'terrain','before':{'props':{'file':'props.json','mailboxes':469}},'after':{'props':{'file':'props.json','mailboxes':468}}}]}
        (root/name).write_bytes(full_after);assert nov18_stands_for(name,sha(full_after),sha(full_before),root,prop_report),'manifest at full props key'
        (root/name).write_bytes(full_after);assert nov18_stands_for(name,sha(full_after),'e'*64,root,prop_report,{'files':[{'file':name,'before':'e'*64,'sha256':sha(full_before)}]}),'manifest chained through check_source'
        (root/name).write_bytes(compact({'props':{'file':'props.json','mailboxes':468},'other':'y'}));assert not nov18_stands_for(name,'',sha(full_before),root,prop_report),'another key changed beside props'
        # manifest.tall changes (value, nested key order, removal) pass on both canonical new plans and existing raw plans; any other key change fails.
        tall_base={'file':'tall.json','turbines':2,'far':162,'towers':3,'lines':1}
        tall_next={'file':'tall.json','turbines':2,'far':164,'towers':3,'lines':1}
        tall_reordered={'lines':1,'towers':3,'far':162,'turbines':2,'file':'tall.json'}
        far_delta={'packs':{'terrain':{'manifest':{'tall':tall_base}}}}
        tall_before=compact({'props':{'file':'props.json','mailboxes':469},'tall':tall_base,'paved':{'file':'paved/index.json'},'other':'x'})
        tall_only=compact({'props':{'file':'props.json','mailboxes':469},'tall':tall_next,'paved':{'file':'paved/index.json'},'other':'x'})
        tall_reord=compact({'props':{'file':'props.json','mailboxes':469},'tall':tall_reordered,'paved':{'file':'paved/index.json'},'other':'x'})
        tall_removed=compact({'props':{'file':'props.json','mailboxes':469},'paved':{'file':'paved/index.json'},'other':'x'})
        tall_and_props=compact({'props':{'file':'props.json','mailboxes':468},'tall':tall_next,'paved':{'file':'paved/index.json'},'other':'x'})
        tall_and_other=compact({'props':{'file':'props.json','mailboxes':469},'tall':tall_next,'paved':{'file':'paved/index.json'},'other':'y'})
        # Fresh canonical plans (manifest_digest omits tall and sorts keys):
        canon_cached=manifest_digest(tall_before)
        assert manifest_digest(tall_only)==canon_cached,'canonical digest ignores tall value changes'
        assert manifest_digest(tall_reord)==canon_cached,'canonical digest ignores tall nested key order'
        assert manifest_digest(tall_removed)==canon_cached,'canonical digest ignores tall removal'
        assert manifest_digest(tall_and_other)!=canon_cached,'canonical digest rejects other key change'
        (root/name).write_bytes(tall_and_props);assert nov18_stands_for(name,manifest_digest(tall_and_props),canon_cached,root,prop_report),'canonical plan rewinds receipt props'
        # Existing raw-byte plans (fallback via far_delta and guysborough_delta):
        tall_pre_install={'file':'tall.json','turbines':2,'far':163,'towers':3,'lines':1}
        tall_live=compact({'props':{'file':'props.json','mailboxes':469},'tall':tall_pre_install,'paved':{'file':'paved/index.json'},'other':'x'})
        guysborough_delta={'files':[{'pack':'terrain','beforeManifestTall':tall_pre_install}]}
        (root/name).write_bytes(tall_only);assert nov18_stands_for(name,manifest_digest(tall_only),sha(tall_before),root,prop_report,far_delta=far_delta),'existing raw plan ignores tall value change'
        (root/name).write_bytes(tall_only);assert nov18_stands_for(name,manifest_digest(tall_only),sha(tall_live),root,prop_report,far_delta=far_delta,guysborough_delta=guysborough_delta),'pre-install raw plan (163) passes on staged land (164)'
        (root/name).write_bytes(tall_and_props);assert nov18_stands_for(name,manifest_digest(tall_and_props),sha(tall_live),root,prop_report,far_delta=far_delta,guysborough_delta=guysborough_delta),'pre-install raw plan (163) rewinds receipt props on staged land (164)'
        (root/name).write_bytes(tall_and_other);assert not nov18_stands_for(name,manifest_digest(tall_and_other),sha(tall_live),root,prop_report,far_delta=far_delta,guysborough_delta=guysborough_delta),'pre-install raw plan refuses other key change on staged land'
        (root/name).write_bytes(tall_reord);assert nov18_stands_for(name,manifest_digest(tall_reord),sha(tall_before),root,prop_report,far_delta=far_delta),'existing raw plan ignores tall nested key reorder'
        (root/name).write_bytes(tall_removed);assert nov18_stands_for(name,manifest_digest(tall_removed),sha(tall_before),root,prop_report,far_delta=far_delta),'existing raw plan ignores tall removal'
        (root/name).write_bytes(tall_and_props);assert nov18_stands_for(name,manifest_digest(tall_and_props),sha(tall_before),root,prop_report,far_delta=far_delta),'existing raw plan accepts tall + receipt props change'
        (root/name).write_bytes(tall_and_props);assert nov18_stands_for(name,manifest_digest(tall_and_props),sha(tall_only),root,prop_report,far_delta=far_delta),'existing raw plan already at installed tall accepts receipt-only props change'
        (root/name).write_bytes(tall_only);assert not nov18_stands_for(name,manifest_digest(tall_only),None,root,prop_report,{'files':[]},far_delta=far_delta),'missing cached manifest fingerprint must be refused'
        (root/name).write_bytes(tall_and_other);assert not nov18_stands_for(name,manifest_digest(tall_and_other),sha(tall_before),root,prop_report,far_delta=far_delta),'existing raw plan refuses tall + other key change'
        src={'files':[{'file':'tools/sidewalks_bake.py','before':'1'*64,'previous':['2'*64],'sha256':'3'*64}]}
        assert source_matches(src,'tools/sidewalks_bake.py','3'*64,'1'*64),'source_matches accepts before'
        assert source_matches(src,'tools/sidewalks_bake.py','3'*64,'2'*64),'source_matches accepts previous predecessor'
        assert not source_matches(src,'tools/sidewalks_bake.py','3'*64,'4'*64),'source_matches refuses unknown hash'
        assert not source_matches(src,'tools/sidewalks_bake.py','3'*64,None),'source_matches refuses None'
        assert not source_matches(src,'tools/sidewalks_bake.py','4'*64,'2'*64),'source_matches refuses changed current digest'
    print('PASS 18 Nov receipt stands for its before land: receipt files, manifest.tall and counts only; other keys, unknown bytes and other land refused')

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true');parser.add_argument('--check-cases',action='store_true');parser.add_argument('--work-root',type=Path);args=parser.parse_args()
    if args.check_cases:
        # Land before the delta, after it, a partial install and a changed companion, in scratch roots.
        import shutil,sys,tempfile
        nov18_cases()
        try:
            sidewalk_revision('0'*64)
        except ValueError as error:
            assert 'Unknown Point Tupper' in str(error)
        else:
            raise AssertionError('Accepted unknown roads')
        plan=json.loads((ROOT/'web/src/sidewalks-plan.json').read_text());land=[f for f in plan['outputs'] if f.startswith('data/baked/')]
        source=Path(args.work_root).absolute() if args.work_root else ROOT
        have=all((source/f).exists() for f in land)
        clev_plan=cleveland_sidewalk_plan(ROOT)
        extra_files=[f for f in clev_plan['outputs'] if not f.startswith('data/baked/')] if clev_plan else []
        def case(name,files,mutate=None,ok=True):
            with tempfile.TemporaryDirectory() as tmp:
                t=Path(tmp)
                for f in ['web/src/sidewalks-plan.json','web/src/sidewalks-assets.ts',*[f for f in plan['outputs'] if f.startswith('web/src/sidewalks-p')],*extra_files]:
                    (t/f).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(ROOT/f,t/f)
                for f in files:(t/f).parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(source/f,t/f)
                if mutate:mutate(t)
                r=subprocess.run([sys.executable,__file__,'--check','--work-root',str(t)],cwd=ROOT,capture_output=True,text=True)
                assert (r.returncode==0)==ok,f'{name}: exit {r.returncode} {r.stdout}{r.stderr}'
                print(('ACCEPTED ' if ok else 'REJECTED ')+name)
        case('land before the data delta',[])
        if not have:print('NOT RUN after/partial/changed cases: the six companions are not installed here (pass --work-root of a bake)');raise SystemExit(0)
        case('land after the data delta',land)
        case('partial install (five of six)',land[:-1],ok=False)
        case('changed companion byte',land,lambda t:(t/land[0]).write_bytes((t/land[0]).read_bytes()[:-1]+b' '),ok=False)
        print('PASS sidewalk cache accepts land before or after the six-file delta, never a mix');raise SystemExit(0)
    work_root=args.work_root.absolute() if args.work_root else ROOT
    OUTPUT=work_root/'web/src/sidewalks-plan.json'
    if args.check:
        cached=json.loads(OUTPUT.read_text());current=fingerprints(load_inputs()['sources'],work_root)
        # The receipt-only edit changes the script hash. Keep the plan's original bake provenance.
        check_source=json.loads(CHECK_SOURCE.read_text())
        clev_plan=cleveland_sidewalk_plan(ROOT)
        expected_inputs=dict(cached['inputs'])
        outputs=dict(cached.get('outputs',{}))
        if clev_plan:
            expected_inputs.update(clev_plan['inputs'])
            for name in clev_plan['inputs']:
                if name.startswith('web/src/observed-') or name=='tools/reeves-delta/sections.json':current[name]=hashlib.sha256((ROOT/name).read_bytes()).hexdigest()
            outputs.pop('web/src/sidewalks-plan-pointtupper.json', None)
            outputs.pop('web/src/sidewalks-packed-pointtupper.json', None)
            outputs.update(clev_plan['outputs'])
        for file,digest in current.items():
            prior=expected_inputs.get(file)
            if not prior:
                raise SystemExit(f'Missing sidewalk bake input fingerprint: {file}; run python3 tools/sidewalks_bake.py')
            if prior==digest or source_matches(check_source,file,digest,prior):
                continue
            if not nov18_stands_for(file,digest,prior):
                raise SystemExit(f'Stale sidewalk bake: {file}; run python3 tools/sidewalks_bake.py')
        land=[f for f in outputs if f.startswith('data/baked/')]
        # The six companions arrive as a separate data install: all absent (before) or all present (after), never a mix.
        present=[f for f in land if (work_root/f).exists()]
        if present and len(present)!=len(land):raise SystemExit(f'Partial sidewalk data install: {len(present)} of {len(land)} companions present')
        for file,digest in outputs.items():
            if file in land and not present:continue
            actual=hashlib.sha256((work_root/file).read_bytes()).hexdigest()
            if actual!=digest and not (file=='web/src/sidewalks-assets.ts' and source_matches(check_source,file,actual,digest)):
                raise SystemExit(f'Changed generated sidewalk data: {file}; regenerate the bake')
        print('PASS sidewalk bake input and generated-data fingerprints;',f'all {len(land)} installed companions match' if present else f'{len(land)} companions not installed yet (land before the data delta)')
    else:
        if not args.work_root or work_root.resolve()==ROOT.resolve():raise SystemExit('Use an isolated --work-root; installation requires a separate data go')
        subprocess.run(['node','tools/sidewalks-low-bake.mjs','--assert-work-root',str(work_root)],cwd=ROOT,check=True)
        result=bake()
        OUTPUT.parent.mkdir(parents=True,exist_ok=True)
        for area,values in result['areas'].items():
            dest=OUTPUT.with_name(f'sidewalks-plan-{area}.json');dest.write_text(json.dumps(values,separators=(',',':'))+'\n');print(dest.name,dest.stat().st_size)
        subprocess.run(['node','tools/sidewalks-compile.mjs','--work-root',str(work_root)],cwd=ROOT,check=True)
        result['inputs']=fingerprints(result['inputs'].keys(),work_root)
        generated=[OUTPUT.with_name(f'{stem}{area}.json') for area in result['areas'] for stem in ['sidewalks-plan-','sidewalks-packed-']]
        generated+=[work_root/'web/src/sidewalks-assets.ts']
        generated+=[work_root/'data/baked'/('terrain' if area=='mabou' else f'areas/{area}')/f'sidewalks-{quality}.json' for area in result['areas'] for quality in ['desktop','low']]
        outputs={str(p.relative_to(work_root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in generated}
        OUTPUT.write_text(json.dumps({'version':result['version'],'inputs':result['inputs'],'outputs':outputs},separators=(',',':'))+'\n')
