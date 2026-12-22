# Granville Green track removal land delta

Baked road 296 in `areas/pointtupper` (kind 4, unnamed track) joined two NSTDB
segments at Granville Street `(627729.91, 5052361.74)`:

- `ROADSEGID 56732` (54.8 m, `ROADCLASS 'DW'`): crosses Granville Green park
  (`DAPK40`) where no road exists on the ground.
- `ROADSEGID 849035` (106.1 m, `ROADCLASS 'DR'`): a real driveway east of
  Granville Street running uphill to Pitt Street, outside the park.

`POINTTUPPER.dropped_roads = (56732,)` omits `56732` in `pipeline/23_bake_roads.py`.
This delta replaces road 296's points with `849035` alone, keeping road ID 296
and every other road ID unchanged.

## Changed files

Only seven files under `areas/pointtupper/` change:

- `roads.json` (only road 296 changes)
- `cemeteries.json` (all 15 cemetery rows stay identical; only `roadsSha256` updates)
- Five road-field tiles: `5/17_24.r.png`, `6/35_49.r.png`, `7/70_99.r.png`,
  `8/141_198.r.png`, `8/141_199.r.png`

`manifest.json`, `buildings.json`, `building-foundations.json`, `props.json`,
`bridge-decks.bin`, `paved/`, `sidewalks-*.json`, `8/*.t.bin`, height tiles and
every other area stay byte-identical.

## Build, verify, install and rollback

Only the main thread installs into live `data/baked`. Run from the repository root
with GDAL, NumPy and Shapely. Give the builder a new folder outside `data/baked`.

```sh
python3 tools/granville-green-track-delta/patch.py build "$BEFORE" "$DELTA"
python3 tools/granville-green-track-delta/patch.py verify "$DELTA" "$BEFORE"
python3 tools/granville-green-track-delta-check.py --land-root "$BEFORE" --delta "$DELTA"
```

Install and rollback use the Cleveland backup and recovery code. Keep `$DELTA`
with its `before/` backup folder for rollback.

```sh
python3 tools/granville-green-track-delta/patch.py install "$DELTA" "$BAKED"
python3 tools/granville-green-track-delta/patch.py verify "$DELTA" "$BAKED"
python3 tools/granville-green-track-delta-check.py --land-root "$BAKED"
```

Rollback:

```sh
python3 tools/granville-green-track-delta/patch.py rollback "$DELTA" "$BAKED"
python3 tools/granville-green-track-delta/patch.py verify "$DELTA" "$BAKED"
```
