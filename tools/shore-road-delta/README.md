# Shore Road area land delta (#1669)

Extends `areas/porthood` ("Port Hood") south by two L5 rows (`mid_tiles=(8, 16, 14, 26)`, `mid=[607884, 5082852, 620172, 5103332]`, playable `N >= 5082972`) so all of Shore Road (11.18 km) is drivable end to end with zero seam dead zone, restores two named `RDTMP` local roads (`Blue Goose Drive`, outer `Forge Drive`), and adds 1 m L8 ground, road fields and road shaping for the Shore Road area's named private/dry-weather side roads and coastal lanes.

## What changes

- **`areas/porthood`** (739 added + 53 replaced files, ~29 MB):
  - 6 new 8 m tiles (`L5`), 22 new 4 m tiles (`L6`), 75 new 2 m tiles (`L7`), and 195 new 1 m tiles (`L8`) with matching road fields and 189 new tree tiles (`1,060,659` trees total, with corridor trees cleared along the restored roads).
  - Preserves all `712` existing Port Hood roads (`1..712`) and `1,173` existing buildings (`1..1869`). Adds `Blue Goose Drive` (`713`), outer `Forge Drive` (`714`), and `118` connecting roads from the southern overlap (`Shore Road`, `Hideaway Drive`, `Moose Lane`, `5024 Road`, `Stoney Brook Road`, `Highway 19`, `Rear Intervale Road`, `Gussieville Road`, `MacEachern Road`, `Hillsdale Road`, plus driveways/tracks).
  - Adds `126` overlapping buildings with matching styles, `81` overlap mailboxes, `319` poles, `39` service drops, updated `streams.json` (`339` runs, `107` culverts), `5` overlap paved tiles (`43` total), updated `cover.png`, updated `tall.json` `mid` box, unified `building-foundations.json`, and updated `bridge-decks.bin` (`25` spans).
  - Owned `areas/porthood/manifest.json` keys (10): `buildingStyles`, `buildings`, `cover`, `levels`, `mid`, `paved`, `props`, `roads`, `streams`, `trees`. Unrelated keys survive install and rollback.
- **`areas/judique`** (1 replaced file, 5,412 bytes):
  - Updates `areas/judique/building-foundations.json` for 3 buildings (`465`, `885`, `973`) where the new Port Hood 1 m L8 tiles provide finer ground; pins `areas/judique/manifest.json` `props` unchanged (required by `corridor-delta/base.py`, matching `best-everywhere-delta`), leaving manifest bytes identical.

## Staged delta

```
data/work/bakes/shore-road-1669/delta
```

## Verify, install and roll back

Only the main thread installs into live `data/baked`. Pass real filesystem paths (not symlinked `data/work/bakes`).

```bash
# Verify staged delta and live land (before or after install)
python3 tools/shore-road-delta/patch.py verify <REAL_DELTA_DIR> <REAL_BAKED_DIR>
python3 tools/shore-road-delta-check.py --land

# Install (main thread only; backs up replaced files into <REAL_DELTA_DIR>/<area>/before/)
python3 tools/shore-road-delta/patch.py install <REAL_DELTA_DIR> <REAL_BAKED_DIR>

# Roll back to exact prior state
python3 tools/shore-road-delta/patch.py rollback <REAL_DELTA_DIR> <REAL_BAKED_DIR>
```

After an interrupted install or rollback, re-run the same command (`install` or `rollback`) to finish; the opposite command is refused while `.shore-road-delta-in-progress.json` exists.
