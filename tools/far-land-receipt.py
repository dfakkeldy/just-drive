#!/usr/bin/env python3
"""Far views land receipt, in Python for hosts that install over a gated shell (no node).

The same rule as tools/far-delta-check.mjs landState(): every area is BEFORE (no far pack, old tall.json) or AFTER
(every file of tools/far-views-delta.json at its committed hash, manifest far keys equal to the committed patch),
never a mix.

  python3 tools/far-land-receipt.py [--baked DIR] [--expect before|after]   # FAR_EXPECT=before|after does what --expect does
  python3 tools/far-land-receipt.py --plan DIR      # print the install plan for a staged pack (data/work/bakes/far-views)
  python3 tools/far-land-receipt.py --mutations     # synthetic land: before/after accepted, seven mutants refused

Exit 0 with "PASS far land receipt: <state>", else exit 1 with the first difference. Reads only; never writes data/baked.
"""
import argparse
import hashlib
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIST = json.loads((ROOT / 'tools/far-views-delta.json').read_text())
GUYSBOROUGH_RECEIPT = ROOT / 'tools/guysborough-turbines-delta/hashes.json'
GUYSBOROUGH = json.loads(GUYSBOROUGH_RECEIPT.read_text()) if GUYSBOROUGH_RECEIPT.is_file() else None
TROY_RECEIPT = ROOT / 'tools/troy-westbay-delta/hashes.json'
TROY = json.loads(TROY_RECEIPT.read_text()) if TROY_RECEIPT.is_file() else None
CLEVELAND_RECEIPT = ROOT / 'tools/cleveland-delta/hashes.json'
CLEVELAND = json.loads(CLEVELAND_RECEIPT.read_text()) if CLEVELAND_RECEIPT.is_file() else None
SHORE_ROAD_RECEIPT = ROOT / 'tools/shore-road-delta/hashes.json'
SHORE_ROAD = json.loads(SHORE_ROAD_RECEIPT.read_text()) if SHORE_ROAD_RECEIPT.is_file() else None


def with_guysborough_delta(base=LIST, delta=GUYSBOROUGH, side='after'):
    if not delta:
        return None
    by_pack = {f['pack']: f for f in delta['files']}
    packs = {}
    for pack, entry in base['packs'].items():
        g = by_pack.get(pack)
        if not g:
            return None
        files = dict(entry['files'])
        manifest = dict(entry['manifest'])
        if side == 'before':
            if 'before' not in g or 'beforeManifestTall' not in g:
                return None
            files['tall.json'] = {'sha256': g['before'], 'bytes': g.get('beforeBytes', g['bytes'])}
            manifest['tall'] = g['beforeManifestTall']
        else:
            files['tall.json'] = {'sha256': g['sha256'], 'bytes': g['bytes']}
            manifest['tall'] = g['afterManifestTall']
        packs[pack] = {'files': files, 'manifest': manifest}
    return {**base, 'packs': packs}


def with_troy_westbay_delta(base, delta=TROY, side='after'):
    if not base or not delta:
        return None
    pack = delta.get('pack', 'areas/cansocauseway')
    entry = base['packs'].get(pack)
    if not entry:
        return None
    files = dict(entry['files'])
    manifest = dict(entry['manifest'])
    if side == 'before':
        if not isinstance(delta.get('beforeMid'), list):
            return None
        manifest['mid'] = delta['beforeMid']
    else:
        tall = next((f for f in delta.get('files', []) if f['file'] == f'{pack}/tall.json'), None)
        if not tall or not tall.get('sha256') or not isinstance(delta.get('afterMid'), list):
            return None
        files['tall.json'] = {'sha256': tall['sha256'], 'bytes': tall['bytes']}
        manifest['mid'] = delta['afterMid']
    packs = dict(base['packs'])
    packs[pack] = {'files': files, 'manifest': manifest}
    return {**base, 'packs': packs}


def with_cleveland_delta(base, delta=CLEVELAND, side='after'):
    if not base or not delta:
        return None
    pack = delta.get('pack', 'areas/pointtupper')
    entry = base['packs'].get(pack)
    if not entry:
        return None
    files = dict(entry['files'])
    manifest = dict(entry['manifest'])
    if side == 'before':
        if not isinstance(delta.get('beforeMid'), list):
            return None
        manifest['mid'] = delta['beforeMid']
    else:
        tall = next((f for f in delta.get('files', []) if f['file'] == f'{pack}/tall.json'), None)
        if not tall or not tall.get('sha256') or not isinstance(delta.get('afterMid'), list):
            return None
        files['tall.json'] = {'sha256': tall['sha256'], 'bytes': tall['bytes']}
        manifest['mid'] = delta['afterMid']
    packs = dict(base['packs'])
    packs[pack] = {'files': files, 'manifest': manifest}
    return {**base, 'packs': packs}


def with_shore_road_delta(base, delta=SHORE_ROAD, side='after'):
    if not base or not delta:
        return None
    sub = delta.get('packs', {}).get('porthood', delta)
    pack = sub.get('pack', 'areas/porthood')
    entry = base['packs'].get(pack)
    if not entry:
        return None
    files = dict(entry['files'])
    manifest = dict(entry['manifest'])
    if side == 'before':
        mid = sub.get('beforeManifest', {}).get('mid')
        if not isinstance(mid, list):
            return None
        manifest['mid'] = mid
    else:
        tall = next((f for f in sub.get('files', []) if f['file'] == f'{pack}/tall.json'), None)
        mid = sub.get('afterManifest', {}).get('mid')
        if not tall or not tall.get('sha256') or not isinstance(mid, list):
            return None
        files['tall.json'] = {'sha256': tall['sha256'], 'bytes': tall['bytes']}
        manifest['mid'] = mid
    packs = dict(base['packs'])
    packs[pack] = {'files': files, 'manifest': manifest}
    return {**base, 'packs': packs}


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class Refused(Exception):
    pass


def check(ok, message):
    if not ok:
        raise Refused(message)


def _land_state_for(baked, listing):
    baked = Path(baked)
    states = set()
    for pack, entry in listing['packs'].items():
        files, patch = entry['files'], entry['manifest']
        folder = baked / pack
        manifest = json.loads((folder / 'manifest.json').read_text())
        far = [n for n in files if n != 'tall.json']
        present = [n for n in far if (folder / n).exists()]
        if not present and 'farLand' not in manifest:
            check('far' not in (manifest.get('tall') or {}), pack + ': manifest tall key has a far count without the far pack')
            if (folder / 'tall.json').exists():
                check(json.loads((folder / 'tall.json').read_text()).get('version') != 2, pack + ': v2 tall.json without the far pack')
            states.add('before')
            continue
        check(len(present) == len(far), pack + ': far pack incomplete (' + ', '.join(present) + ')')
        for name, want in files.items():
            path = folder / name
            check(path.exists(), pack + ': missing ' + name)
            check(sha(path) == want['sha256'], pack + '/' + name + ': sha256 differs from tools/far-views-delta.json')
        check(manifest.get('farLand') == patch['farLand'], pack + ': manifest farLand key')
        check(manifest.get('tall') == patch['tall'], pack + ': manifest tall key')
        if 'mid' in patch:
            check(manifest.get('mid') == patch['mid'], pack + ': manifest mid key')
        states.add('after')
    check(len(states) == 1, 'mixed land: some areas before, some after')
    return states.pop()


def land_state(baked, listing=LIST, alts=None):
    if alts is None:
        if listing is LIST:
            g_before = with_guysborough_delta(listing, GUYSBOROUGH, 'before')
            g_after = with_guysborough_delta(listing, GUYSBOROUGH, 'after')

            def bind_before(x):
                y = x
                if TROY:
                    y = with_troy_westbay_delta(y, TROY, 'before')
                if CLEVELAND:
                    y = with_cleveland_delta(y, CLEVELAND, 'before')
                if SHORE_ROAD:
                    y = with_shore_road_delta(y, SHORE_ROAD, 'before')
                return y

            if TROY or CLEVELAND or SHORE_ROAD:
                troy_after = with_troy_westbay_delta(g_after, TROY, 'after') if TROY else None
                if troy_after and CLEVELAND:
                    troy_after = with_cleveland_delta(troy_after, CLEVELAND, 'before')
                cleveland_only = with_cleveland_delta(g_after, CLEVELAND, 'after') if CLEVELAND else None
                if cleveland_only and TROY:
                    cleveland_only = with_troy_westbay_delta(cleveland_only, TROY, 'before')
                both_after = with_cleveland_delta(with_troy_westbay_delta(g_after, TROY, 'after'), CLEVELAND, 'after') if (TROY and CLEVELAND) else None
                extras = [x for x in (troy_after, cleveland_only, both_after) if x]
                shore_before = [with_shore_road_delta(x, SHORE_ROAD, 'before') if SHORE_ROAD else x for x in extras]
                shore_after = [with_shore_road_delta(x, SHORE_ROAD, 'after') for x in [*extras, g_after]] if SHORE_ROAD else []
                candidates = [x for x in (
                    bind_before(listing),
                    bind_before(g_before),
                    bind_before(g_after),
                    *shore_before,
                    *shore_after,
                ) if x]
            else:
                candidates = [x for x in (listing, g_before, g_after) if x]
        else:
            candidates = [listing]
    else:
        candidates = [listing, *alts]
    first_error = None
    for candidate in candidates:
        try:
            return _land_state_for(baked, candidate)
        except Refused as err:
            if first_error is None:
                first_error = err
    raise first_error


def plan(bake):
    """The files to copy and their committed hashes; the staged pack must hold every one of them."""
    bake = Path(bake)
    rows = []
    for pack, entry in LIST['packs'].items():
        for name, want in entry['files'].items():
            path = bake / pack / name
            check(path.exists() and sha(path) == want['sha256'], 'staged ' + pack + '/' + name + ' differs from tools/far-views-delta.json')
            rows.append((pack + '/' + name, want['bytes'], want['sha256']))
        patch = json.loads((bake / pack / 'manifest-patch.json').read_text())
        check(patch == entry['manifest'], 'staged ' + pack + '/manifest-patch.json differs from tools/far-views-delta.json')
    return rows


def mutations():
    listing = {'packs': {}}
    tmp = Path(tempfile.mkdtemp(prefix='far-receipt-'))
    try:
        def build(state):
            root = tmp / state
            for pack in ['terrain', 'areas/a']:
                folder = root / pack
                folder.mkdir(parents=True)
                files = {}
                for name, text in [('tall.json', json.dumps({'version': 2, 'pack': pack})), ('far-land.json', '{}'), ('far-land-desktop.bin', 'd' + pack), ('far-land-low.bin', 'l' + pack), ('far-land-coarse.bin', 'c' + pack)]:
                    (folder / name).write_text(text)
                    files[name] = {'sha256': sha(folder / name), 'bytes': len(text)}
                patch = {'tall': {'file': 'tall.json', 'turbines': 1, 'far': 2, 'towers': 0, 'lines': 0}, 'farLand': {'file': 'far-land.json'}}
                listing['packs'][pack] = {'files': files, 'manifest': patch}
                manifest = {'tall': patch['tall'], 'farLand': patch['farLand']} if state == 'after' else {'tall': {'file': 'tall.json', 'turbines': 1}}
                (folder / 'manifest.json').write_text(json.dumps(manifest))
                if state == 'before':
                    for name in files:
                        if name != 'tall.json':
                            (folder / name).unlink()
                    (folder / 'tall.json').write_text('{}')
            return root
        before, after = build('before'), build('after')
        assert land_state(before, listing) == 'before' and land_state(after, listing) == 'after'

        def refused(label, change):
            copy = tmp / ('m-' + label)
            shutil.copytree(after, copy)
            change(copy)
            try:
                land_state(copy, listing)
            except Refused:
                print('KILLED', label)
                return
            raise SystemExit('SURVIVED ' + label)
        refused('changed file', lambda d: (d / 'terrain/far-land-coarse.bin').write_text('x'))
        refused('missing coarse level', lambda d: (d / 'areas/a/far-land-coarse.bin').unlink())
        refused('missing key', lambda d: (d / 'terrain/manifest.json').write_text(json.dumps({'tall': listing['packs']['terrain']['manifest']['tall']})))
        refused('changed count', lambda d: (d / 'terrain/manifest.json').write_text(json.dumps({**listing['packs']['terrain']['manifest'], 'tall': {**listing['packs']['terrain']['manifest']['tall'], 'far': 3}})))

        def mixed(d):
            shutil.rmtree(d / 'areas/a')
            shutil.copytree(before / 'areas/a', d / 'areas/a')
        refused('mixed areas', mixed)

        def v2_without_pack(d):
            shutil.rmtree(d / 'areas/a')
            shutil.copytree(before / 'areas/a', d / 'areas/a')
            shutil.rmtree(d / 'terrain')
            shutil.copytree(before / 'terrain', d / 'terrain')
            (d / 'terrain/tall.json').write_text(json.dumps({'version': 2}))
        refused('v2 tall without pack', v2_without_pack)

        def far_count_without_pack(d):
            v2_without_pack(d)
            (d / 'terrain/tall.json').write_text('{}')
            (d / 'terrain/manifest.json').write_text(json.dumps({'tall': {'file': 'tall.json', 'far': 2}}))
        refused('far count without pack', far_count_without_pack)

        # Alternate Guysborough revisions (before and after): uniform alt accepted, mixed revisions refused.
        before_alt = tmp / 'before-alt'
        after_alt = tmp / 'after-alt'
        shutil.copytree(after, before_alt)
        shutil.copytree(after, after_alt)
        alt_files = []
        for pack in ['terrain', 'areas/a']:
            b_text = json.dumps({'version': 2, 'pack': pack, 'status': 'built'})
            (before_alt / pack / 'tall.json').write_text(b_text)
            bm = json.loads((before_alt / pack / 'manifest.json').read_text())
            bm['tall']['far'] += 1
            (before_alt / pack / 'manifest.json').write_text(json.dumps(bm))
            a_text = json.dumps({'version': 2, 'pack': pack, 'status': 'operating'})
            (after_alt / pack / 'tall.json').write_text(a_text)
            am = json.loads((after_alt / pack / 'manifest.json').read_text())
            am['tall']['far'] += 2
            (after_alt / pack / 'manifest.json').write_text(json.dumps(am))
            alt_files.append({
                'pack': pack,
                'before': sha(before_alt / pack / 'tall.json'), 'beforeBytes': len(b_text), 'beforeManifestTall': bm['tall'],
                'sha256': sha(after_alt / pack / 'tall.json'), 'bytes': len(a_text), 'afterManifestTall': am['tall'],
            })
        alt_listings = [
            with_guysborough_delta(listing, {'files': alt_files}, 'before'),
            with_guysborough_delta(listing, {'files': alt_files}, 'after'),
        ]
        assert land_state(before_alt, listing, alt_listings) == 'after'
        assert land_state(after_alt, listing, alt_listings) == 'after'
        mixed_alt = tmp / 'mixed-alt'
        shutil.copytree(before_alt, mixed_alt)
        shutil.copyfile(after_alt / 'areas/a/tall.json', mixed_alt / 'areas/a/tall.json')
        shutil.copyfile(after_alt / 'areas/a/manifest.json', mixed_alt / 'areas/a/manifest.json')
        try:
            land_state(mixed_alt, listing, alt_listings)
            raise SystemExit('SURVIVED mixed revisions')
        except Refused:
            print('KILLED mixed revisions')

        # Troy-West Bay cansocauseway mid-bound revision: matching mid accepted, cross-mismatches and tamper refused.
        troy_before_mid, troy_after_mid = [616076, 5054180, 626316, 5072612], [616076.0, 5054180.0, 628364.0, 5072612.0]
        troy_before_dir, troy_after_dir = tmp / 'troy-before', tmp / 'troy-after'
        shutil.copytree(after_alt, troy_before_dir)
        shutil.copytree(after_alt, troy_after_dir)

        def set_mid(root_dir, mid_val):
            mp = root_dir / 'areas/a/manifest.json'
            m = json.loads(mp.read_text())
            m['mid'] = mid_val
            mp.write_text(json.dumps(m))

        set_mid(troy_before_dir, troy_before_mid)
        set_mid(troy_after_dir, troy_after_mid)
        t_text = json.dumps({'version': 2, 'pack': 'areas/a', 'mid': troy_after_mid})
        (troy_after_dir / 'areas/a/tall.json').write_text(t_text)
        troy_delta = {
            'pack': 'areas/a', 'beforeMid': troy_before_mid, 'afterMid': troy_after_mid,
            'files': [{'file': 'areas/a/tall.json', 'sha256': sha(troy_after_dir / 'areas/a/tall.json'), 'bytes': len(t_text)}],
        }
        troy_before_listing = with_troy_westbay_delta(alt_listings[1], troy_delta, 'before')
        troy_after_listing = with_troy_westbay_delta(alt_listings[1], troy_delta, 'after')
        assert land_state(troy_before_dir, troy_before_listing, [troy_after_listing]) == 'after'
        assert land_state(troy_after_dir, troy_before_listing, [troy_after_listing]) == 'after'

        for label, src_dir, mutate in (
            ('after-tall with before-mid', troy_after_dir, lambda d: set_mid(d, troy_before_mid)),
            ('before-tall with after-mid', troy_before_dir, lambda d: set_mid(d, troy_after_mid)),
            ('tampered troy tall', troy_after_dir, lambda d: (d / 'areas/a/tall.json').write_text(json.dumps({'version': 2, 'mid': [0, 0, 1, 1]}))),
        ):
            case_dir = tmp / ('troy-m-' + label.replace(' ', '-'))
            shutil.copytree(src_dir, case_dir)
            mutate(case_dir)
            try:
                land_state(case_dir, troy_before_listing, [troy_after_listing])
                raise SystemExit('SURVIVED ' + label)
            except Refused:
                print('KILLED', label)

        # Cleveland pointtupper mid-bound revision: matching mid accepted, cross-mismatches and tamper refused.
        clev_before_mid, clev_after_mid = [620172, 5045988, 632460, 5058276], [620172.0, 5045988.0, 640652.0, 5060324.0]
        clev_before_dir, clev_after_dir = tmp / 'clev-before', tmp / 'clev-after'
        shutil.copytree(after_alt, clev_before_dir)
        shutil.copytree(after_alt, clev_after_dir)
        set_mid(clev_before_dir, clev_before_mid)
        set_mid(clev_after_dir, clev_after_mid)
        c_text = json.dumps({'version': 2, 'pack': 'areas/a', 'mid': clev_after_mid})
        (clev_after_dir / 'areas/a/tall.json').write_text(c_text)
        clev_delta = {
            'pack': 'areas/a', 'beforeMid': clev_before_mid, 'afterMid': clev_after_mid,
            'files': [{'file': 'areas/a/tall.json', 'sha256': sha(clev_after_dir / 'areas/a/tall.json'), 'bytes': len(c_text)}],
        }
        clev_before_listing = with_cleveland_delta(alt_listings[1], clev_delta, 'before')
        clev_after_listing = with_cleveland_delta(alt_listings[1], clev_delta, 'after')
        assert land_state(clev_before_dir, clev_before_listing, [clev_after_listing]) == 'after'
        assert land_state(clev_after_dir, clev_before_listing, [clev_after_listing]) == 'after'
        for label, src_dir, mutate in (
            ('clev after-tall with before-mid', clev_after_dir, lambda d: set_mid(d, clev_before_mid)),
            ('clev before-tall with after-mid', clev_before_dir, lambda d: set_mid(d, clev_after_mid)),
            ('tampered clev tall', clev_after_dir, lambda d: (d / 'areas/a/tall.json').write_text(json.dumps({'version': 2, 'mid': [0, 0, 2, 2]}))),
        ):
            case_dir = tmp / ('clev-m-' + label.replace(' ', '-'))
            shutil.copytree(src_dir, case_dir)
            mutate(case_dir)
            try:
                land_state(case_dir, clev_before_listing, [clev_after_listing])
                raise SystemExit('SURVIVED ' + label)
            except Refused:
                print('KILLED', label)
    finally:
        shutil.rmtree(tmp)
    print('PASS far land receipt mutations: before, after and alt-after accepted; 14 mutants refused')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--baked', default=str(ROOT / 'data/baked'))
    ap.add_argument('--expect', choices=['before', 'after'], default=os.environ.get('FAR_EXPECT') or None)  # as far-delta-check.mjs
    ap.add_argument('--plan', metavar='BAKE')
    ap.add_argument('--mutations', action='store_true')
    args = ap.parse_args()
    if args.mutations:
        mutations()
        return
    try:
        if args.plan:
            for path, size, digest in plan(args.plan):
                print(path, size, digest)
            print('PASS staged pack matches tools/far-views-delta.json')
            return
        state = land_state(args.baked)
        check(args.expect in (None, state), 'land is ' + state + ', expected ' + str(args.expect))
        print('PASS far land receipt: ' + state + ' in ' + str(len(LIST['packs'])) + ' areas')
    except Refused as error:
        print('REFUSED ' + str(error))
        sys.exit(1)


if __name__ == '__main__':
    main()
