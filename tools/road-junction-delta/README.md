# Road-junction field delta (#1705)

Repairs `.r.png` road fields across all seven areas where a lower-class road (such as a farm track) meets a better road.
Inside `halfWidth + 0.75 m` of the better road, class priority (`highway > paved > gravel > rail trail > track`) wins.
Grass and ruts no longer cut across gravel or asphalt carriageways, and wheels keep even grip across junctions.

Only L5..L8 `.r.png` files change, and only at junctions of different road classes.
Bridges, same-class junctions, border-stitched edges, manifests, and all non-`.r.png` files stay byte-identical.

## What changes

| Area | Folder | L5 | L6 | L7 | L8 | Files | Size (bytes) |
|---|---|---:|---:|---:|---:|---:|---:|
| Mabou | `terrain` | 47 | 131 | 198 | 260 | 636 | 3,277,060 |
| Judique | `areas/judique` | 28 | 79 | 152 | 238 | 497 | 2,467,551 |
| Port Hood | `areas/porthood` | 33 | 95 | 193 | 314 | 635 | 3,338,007 |
| Point Tupper | `areas/pointtupper` | 47 | 125 | 253 | 396 | 821 | 4,894,013 |
| West Bay | `areas/westbay` | 63 | 164 | 313 | 457 | 997 | 5,010,921 |
| Canso Causeway | `areas/cansocauseway` | 33 | 73 | 144 | 240 | 490 | 2,731,982 |
| Glencoe | `areas/glencoe` | 10 | 41 | 70 | 96 | 217 | 1,075,425 |
| **Total** | **7 areas** | **261** | **708** | **1,323** | **2,001** | **4,293** | **22,794,959** |

## Staged delta

```
data/work/bakes/road-junction-1705/delta
```

## Verify, install and roll back

Only the main thread installs into live `data/baked`. Pass real filesystem paths (not symlinked `data/work/bakes`).

```bash
# Verify staged delta and live land (before or after install)
python3 tools/road-junction-delta/patch.py verify <REAL_DELTA_DIR> <REAL_BAKED_DIR>
python3 tools/road-junction-delta-check.py --land

# Install (main thread only; backs up replaced files into <REAL_DELTA_DIR>/<area>/before/)
python3 tools/road-junction-delta/patch.py install <REAL_DELTA_DIR> <REAL_BAKED_DIR>

# Roll back to exact prior state
python3 tools/road-junction-delta/patch.py rollback <REAL_DELTA_DIR> <REAL_BAKED_DIR>
```

After an interrupted install or rollback, run the same command (`install` or `rollback`) again to finish.
The opposite command is refused while `.road-junction-delta-in-progress.json` exists.
