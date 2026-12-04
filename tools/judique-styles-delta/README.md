# Judique building styles delta

This delta bakes deterministic building paint and detail flags for `areas/judique` using `pipeline/30_bake_building_styles.py` and `pipeline/observed_styles_judique.json`.

## What changes in the land data

- `areas/judique/building-styles.json`: replaces the 94-byte empty stub (`count: 0`) with 668 baked building styles (360 houses, 308 barns/sheds/large buildings; 38 of 70 nearby outbuildings inherit house paint; 174,194 bytes).
- `areas/judique/manifest.json`: updates only the `buildingStyles` key (`count: 0 -> 668`). Every other file and manifest key (`paved`, `props`, `tall`, `farLand`, `streams`, `cemeteries`, `buildings`, `roads`, terrain tiles) stays unchanged.

## Hand-built places and observed looks stay untouched

- **D.R.'s Lane house** (`web/src/drlane-site.ts`, building 273): removed from drawn buildings by `drawnWithout` in `web/src/main.ts`. Its surveyed envelope stays unchanged, and its hand-built model never reads `building-styles.json`.
- **River Denys Mountain church** (`web/src/church-site.ts`, surveyed box 9): removed by `churchSite.buildings` before drawing. Its hand-built model never reads `building-styles.json`.
- **Hand-built Judique village** (`web/src/judique-village*.ts`, six places / ten records): removed by `villageSite.buildings` before drawing.
- **Red Roof by the Brook** (`web/src/home-site.ts`) and **Baxters Cove** (`baxtersCoveBuildingArt`): replaced or layered on top in `web/src/main.ts`.
- **Observed property looks** (`web/src/property-looks/judique.json`, 145 overrides): layered on top of `building-styles.json`, so dash-cam colours always win.

## Build, install and rollback

Only the main thread installs into live `data/baked`. Pass real filesystem paths for both the staging folder and `data/baked` (not symlinked paths).

```sh
# Stage a fresh delta outside data/baked and verify against committed hashes.json
python3 tools/judique-styles-delta/patch.py make /path/to/data/baked /path/to/new-stage
python3 tools/judique-styles-delta/patch.py verify /path/to/new-stage /path/to/data/baked

# Main thread install (holds data/work/land-install.lock and install.lock; backs up before file into /path/to/new-stage/before/)
python3 tools/judique-styles-delta/patch.py install /path/to/new-stage /path/to/data/baked

# Verify after install
python3 tools/judique-styles-delta-check.py --land
node tools/run-node-check.mjs tools/property-looks-check.mjs
node tools/run-node-check.mjs tools/christmas-check.mjs

# Rollback (restores backed-up before building-styles.json and manifest buildingStyles key)
python3 tools/judique-styles-delta/patch.py rollback /path/to/new-stage /path/to/data/baked
```

## Hard-stop recovery

A killed process or power loss between replacing `building-styles.json` and updating `manifest.json` leaves the lock folders behind. Both `install` and `rollback` stop on the lock until cleared:

1. Confirm no land install is running, then remove `data/work/land-install.lock` and `data/work/install.lock`.
2. Re-run `install` with the same stage folder to finish the update, or run `rollback` with the same stage folder to restore the prior state.
3. Run `python3 tools/judique-styles-delta-check.py --land` to confirm a clean `before` or `after` state.

`EXPECT` in `tools/judique-styles-delta-check.py` is `None` (accepts before or after, never mixed) until the main thread installs the delta and flips it to `'after'`. `era-density` (`MANIFEST_UNREAD` in `tools/era-density-inputs.mjs`) ignores `manifest.buildingStyles`, and `web/src/christmas/showcase-registry.ts` pins the seven Judique showcase houses' baked entrance and front fields.
