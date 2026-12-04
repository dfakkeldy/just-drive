#!/usr/bin/env python3
"""Tiny cache dependency, symlinked bakes offload and reviewed drop-set regressions; no real heights read."""
import json,os,sys,tempfile,types
from pathlib import Path
sys.path.insert(0,str(Path(__file__).absolute().parents[1]/'pipeline'))
from paved_work import cache_key,ensure,AREAS
from paved_audit import reviewed_drops
with tempfile.TemporaryDirectory(prefix='paved-key-') as tmp:
    root=Path(tmp)
    paths=[]
    for area in AREAS:
        folder=root/('data/baked/terrain' if area=='mabou' else f'data/baked/areas/{area}')
        (folder/'8').mkdir(parents=True)
        (folder/'manifest.json').write_text(json.dumps(dict(buildings=dict(file='buildings.json'),trees=dict(level=8,tiles=['0_0']))))
        for name in ('roads.json','buildings.json','8/0_0.t.bin'):(folder/name).write_bytes(b'original');paths.append(folder/name)
    original=cache_key(root,root)
    for path in paths:
        before=path.read_bytes();path.write_bytes(b'promoted')
        assert cache_key(root,root)!=original, f'Baked promotion must change cache key: {path}'
        path.write_bytes(before)
    assert cache_key(root,root)==original
# Symlinked data/work/bakes offload: ensure() keeps its cache in real data/work and rejects linked cache folders before writing.
with tempfile.TemporaryDirectory(prefix='paved-symlink-') as tmp:
    tmp=Path(tmp)
    proj=tmp/'proj';offload=tmp/'offload-bakes';outside=tmp/'outside'
    offload.mkdir();outside.mkdir()
    for area in AREAS:
        folder=proj/('data/baked/terrain' if area=='mabou' else f'data/baked/areas/{area}')
        (folder/'8').mkdir(parents=True)
        (folder/'manifest.json').write_text(json.dumps(dict(buildings=dict(file='buildings.json'),trees=dict(level=8,tiles=['0_0']))))
        for name in ('roads.json','buildings.json','8/0_0.t.bin'):(folder/name).write_bytes(b'original')
    (proj/'data/work').mkdir(parents=True)
    (proj/'data/work/bakes').symlink_to(offload,target_is_directory=True)
    worktree=tmp/'worktree';worktree.mkdir()
    (worktree/'data').symlink_to(proj/'data',target_is_directory=True)
    # Use a lightweight paved stand-in so this check runs without GDAL/osgeo while enforcing paved.bake()'s data/work guard.
    baked_areas=[]
    stub=types.ModuleType('paved')
    def stub_bake(root,source,output,area,correction=None):
        out=Path(output).resolve()
        if not any(out.is_relative_to((base/'data/work').resolve()) for base in (Path(root),worktree)):
            raise ValueError('Output must be under data/work')
        if out.exists() and any(out.iterdir()):raise RuntimeError('Output must be empty')
        (out/'paved').mkdir(parents=True)
        (out/'bake.json').write_text(json.dumps(dict(area=area.id))+'\n')
        (out/'paved/index.json').write_text(json.dumps(dict(tiles=[]))+'\n')
        baked_areas.append(area.id)
    stub.bake=stub_bake
    old_paved=sys.modules.get('paved')
    old_env=os.environ.pop('PAVED_WORK',None)
    sys.modules['paved']=stub
    try:
        work=ensure(worktree)
        assert work.resolve().is_relative_to((proj/'data/work').resolve()),'ensure() must keep its cache under real data/work'
        assert not work.resolve().is_relative_to(offload.resolve()),'ensure() must not write through symlinked data/work/bakes'
        assert not list(offload.iterdir()),'symlinked data/work/bakes target must stay untouched'
        assert (work/'complete.json').is_file()
        assert set(baked_areas)==set(AREAS)
        baked_areas.clear()
        assert ensure(worktree)==work and not baked_areas,'Second ensure() must reuse the cached work bake'
        # A symlinked cache root must fail before creating .lock or touching its target.
        for bad_name,make_target in (('outside',lambda _:outside),('baked',lambda p:p/'data/baked')):
            bad_proj=tmp/f'bad-cache-{bad_name}'
            for area in AREAS:
                folder=bad_proj/('data/baked/terrain' if area=='mabou' else f'data/baked/areas/{area}')
                (folder/'8').mkdir(parents=True)
                (folder/'manifest.json').write_text(json.dumps(dict(buildings=dict(file='buildings.json'),trees=dict(level=8,tiles=['0_0']))))
                for name in ('roads.json','buildings.json','8/0_0.t.bin'):(folder/name).write_bytes(b'original')
            (bad_proj/'data/work').mkdir(parents=True)
            target=make_target(bad_proj)
            before_names=sorted(p.name for p in target.iterdir())
            (bad_proj/'data/work/paved-open-checks').symlink_to(target,target_is_directory=True)
            try:ensure(bad_proj)
            except ValueError as e:assert 'Output must be under data/work' in str(e)
            else:raise AssertionError(f'Symlinked cache root accepted: {target}')
            assert sorted(p.name for p in target.iterdir())==before_names,'Refused cache root must not write .lock or files'
        # A symlinked cache entry must fail before rmtree or writes touch its target.
        bad_entry_proj=tmp/'bad-entry'
        for area in AREAS:
            folder=bad_entry_proj/('data/baked/terrain' if area=='mabou' else f'data/baked/areas/{area}')
            (folder/'8').mkdir(parents=True)
            (folder/'manifest.json').write_text(json.dumps(dict(buildings=dict(file='buildings.json'),trees=dict(level=8,tiles=['0_0']))))
            for name in ('roads.json','buildings.json','8/0_0.t.bin'):(folder/name).write_bytes(b'original')
        entry_target=tmp/'entry-target';entry_target.mkdir();marker=entry_target/'keep.txt';marker.write_text('keep')
        (bad_entry_proj/'data/work/paved-open-checks').mkdir(parents=True)
        entry_key=cache_key(bad_entry_proj,bad_entry_proj)[:20]
        (bad_entry_proj/'data/work/paved-open-checks'/entry_key).symlink_to(entry_target,target_is_directory=True)
        try:ensure(bad_entry_proj)
        except ValueError as e:assert 'Output must be under data/work' in str(e)
        else:raise AssertionError('Symlinked cache entry accepted')
        assert marker.read_text()=='keep','Refused cache entry must not delete or write target'
    finally:
        if old_paved is None:sys.modules.pop('paved',None)
        else:sys.modules['paved']=old_paved
        if old_env is not None:os.environ['PAVED_WORK']=old_env
for area in AREAS:
    expected=[dict(id=f'pointtupper-{n}',drop=True) for n in (13,30,46,53,63,64,75)] if area=='pointtupper' else []
    reviewed_drops(area,expected)
    mutants=[expected+[dict(id=area+'-999',drop=True)]]
    if expected:mutants.append(expected[:-1])
    for audit in mutants:
        try:reviewed_drops(area,audit)
        except AssertionError as e:assert 'Reviewed drop list changed' in str(e)
        else:raise AssertionError('Changed drop-set mutant survived')
print('PASS cache key: all 18 baked content changes; symlinked data/work/bakes offload and cache path guard; exact drops in all six areas and seven drop-set mutants')
