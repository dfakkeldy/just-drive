import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';

const stateCache = new Map();

export function clevelandState(root, baked = resolve(root, 'data/baked')) {
  const key = `${resolve(root)}\0${resolve(baked)}`;
  if (stateCache.has(key)) return stateCache.get(key);
  const patchPy = resolve(root, 'tools/cleveland-delta/patch.py');
  if (!existsSync(patchPy) || !existsSync(baked)) {
    stateCache.set(key, 'before');
    return 'before';
  }
  const code = `
import importlib.util, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('cleveland_patch', sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
print('after' if mod.installed_receipt(Path(sys.argv[2]), require_pack=True) is not None else 'before')
`;
  const state = execFileSync('python3', ['-c', code, patchPy, resolve(baked)], {
    cwd: root,
    encoding: 'utf8',
    env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'},
  }).trim();
  stateCache.set(key, state);
  return state;
}

// Cleveland's receipt verifies the full chain before selecting a later plan.
export function reevesActive(root, baked = resolve(root,'data/baked')) {
  if (clevelandState(root,baked) !== 'after') return false;
  const roads = 'areas/pointtupper/roads.json';
  return wideRoads(root,createHash('sha256').update(readFileSync(resolve(baked,roads))).digest('hex'));
}

export function wideRoads(root,digest) {
  const ggPath=resolve(root,'tools/granville-green-track-delta/hashes.json');
  if(existsSync(ggPath)){
    const gg=JSON.parse(readFileSync(ggPath));
    const entry=gg.files?.find(f=>f.file==='areas/pointtupper/roads.json');
    if(entry&&digest===entry.sha256&&entry.before)digest=entry.before;
  }
  for(const name of ['reeves','cleveland']){
    const plan=JSON.parse(readFileSync(resolve(root,`tools/${name}-delta/sidewalks/plan.json`)));
    if(digest===plan.inputs['data/baked/areas/pointtupper/roads.json'])return name==='reeves';
  }
  throw new Error('Unknown Point Tupper roads.json hash: '+digest);
}

export function sidewalkPlanPath(root, area, baked) {
  if (area === 'pointtupper' && clevelandState(root, baked) === 'after') {
    return resolve(root, reevesActive(root,baked) ? 'tools/reeves-delta/sidewalks/plan-pointtupper.json' : 'tools/cleveland-delta/sidewalks/plan-pointtupper.json');
  }
  return resolve(root, `web/src/sidewalks-plan-${area}.json`);
}

export function sidewalkPackedPath(root, area, baked) {
  if (area === 'pointtupper' && clevelandState(root, baked) === 'after') {
    return resolve(root, reevesActive(root,baked) ? 'tools/reeves-delta/sidewalks/packed-pointtupper.json' : 'tools/cleveland-delta/sidewalks/packed-pointtupper.json');
  }
  return resolve(root, `web/src/sidewalks-packed-${area}.json`);
}

export function sidewalkExpectedAsset(root, area, _quality, asset, baked) {
  if (area === 'pointtupper' && clevelandState(root, baked) === 'after') {
    const wide = reevesActive(root,baked);
    const match = asset.alt?.find(v => !!v.reeves === wide);
    if (!match) throw new Error('Missing Point Tupper sidewalk variant for '+asset.file);
    return {file: asset.file, bytes: match.bytes, sha256: match.sha256};
  }
  return {file: asset.file, bytes: asset.bytes, sha256: asset.sha256};
}
