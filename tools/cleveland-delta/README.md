# Cleveland land extension delta (#1476)

Extends `areas/pointtupper` ("Point Tupper and Port Hawkesbury") east and north by 34 new 8 m L5 tiles (`mid_tiles = (14, 21, 24, 28)`, `mid = [620172, 5045988, 640652, 5060324]`, 70 L5 tiles total) so it includes Cleveland (Richmond County) and its real connecting roads: Highway 4, Highway 104 + Exit 44, Lower River Road, Evanston Road, Grantville, MacIntyre Lake, Barberton Road, and Port Malcolm Road.

All existing Point Tupper and Port Hawkesbury roads (`1..937`), buildings (`1..3280`), building styles (`2,537`), stockpiles, and L5–L8 terrain inside the original box are preserved. Before-land held 676 legacy roadside mailboxes inside the Town of Port Hawkesbury boundary. After-land removes those 676 in-town mailboxes (leaving zero inside town), preserves all 685 existing rural mailboxes outside town, and adds 303 new rural mailboxes in the extension (988 total). Removing the in-town mailbox obstructions on Reeves Street also adds 3 desktop (2 LOW) sidewalk pieces, so the delta includes the freshly baked `sidewalks-desktop.json` and `sidewalks-low.json` companions for `areas/pointtupper`.

## Staged delta

The rehearsed delta is staged outside git and outside `data/baked`:

```
data/work/bakes/cleveland-1476/delta
```

## Verify (before or after install)

```bash
python3 tools/cleveland-delta/patch.py verify data/work/bakes/cleveland-1476/delta data/baked
python3 tools/cleveland-delta-check.py --land
```

## Install (main thread only)

```bash
python3 tools/cleveland-delta/patch.py install data/work/bakes/cleveland-1476/delta data/baked
```

`install` checks every staged file against `tools/cleveland-delta/hashes.json`, checks every live file against its expected before-hash, and backs up replaced files into `<delta>/before/` before writing to live land. It replaces each file atomically (temp file plus rename) across multiple steps, then updates only its owned keys in `areas/pointtupper/manifest.json`. Because the whole delta applies in steps, an interrupted run can resume cleanly with the same `install` command (or roll back with `rollback`). Unrelated manifest keys (`stockpiles`, `farLand`, `tall`, etc.) stay intact.

## Roll back

```bash
python3 tools/cleveland-delta/patch.py rollback data/work/bakes/cleveland-1476/delta data/baked
```

`rollback` restores the owned manifest keys, puts every backed-up file back from `<delta>/before/`, and removes the added files.
