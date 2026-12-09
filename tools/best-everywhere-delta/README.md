# Best-everywhere cross-area land delta (#1634)

This delta finishes the cross-area parity leftovers from `just-drive#345`:

1. **Roadside mailboxes** (`areas/{porthood,judique,cansocauseway,pointtupper,westbay}/props.json` and each area's `manifest.json` `props` key):
   - Every overlap mailbox is keyed by its property's real UTM anchor instead of per-area building IDs.
   - All six village 550 m exclusions, hand-built no-box sites, and the Port Hawkesbury municipal boundary (`web/src/port-hawkesbury-boundary.json`) apply across overlapping areas.
   - Mabou (`terrain/props.json`) stays untouched as the mail-game area; Port Hood syncs its 94 Mabou-overlap boxes from Mabou (projecting onto Port Hood's road shoulder only where Mabou's road-bed shift overlaps Port Hood's lane).
   - The four southern overlapping areas (`pointtupper`, `cansocauseway`, `westbay`, `judique`) share one unified placement on their deduplicated road network and skip `Railroad`.
2. **Building foundations** (`terrain/building-foundations.json` and `areas/{porthood,judique,cansocauseway,pointtupper,westbay}/building-foundations.json`):
   - Shared buildings matched by UTM anchor (<= 1.0 m) share one unified `floorGround` (`max` uphill mesh height across covering areas) and `foundationGround` (`min` downhill mesh height across covering areas), eliminating the up to 0.93 m (`0.79 m` house) cross-area floor differences.

Only the `props` key in `manifest.json` is owned (unchanged on `mabou` and `judique`), so every other manifest key survives install and rollback.

## Build, install and rollback

Only the Mabou main thread installs into live `data/baked`. Pass real filesystem paths (not symlinks).

```sh
# Stage a fresh delta outside data/baked and verify against committed hashes.json
python3 tools/best-everywhere-delta/patch.py make /path/to/data/baked /path/to/stage
python3 tools/best-everywhere-delta/patch.py verify /path/to/stage /path/to/data/baked

# Main thread install (backs up every replaced file into /path/to/stage/<area>/before/)
python3 tools/best-everywhere-delta/patch.py install /path/to/stage /path/to/data/baked

# Verify after install
python3 tools/best-everywhere-delta-check.py --land
node tools/run-node-check.mjs tools/property-looks-check.mjs

# Rollback (restores backed-up before files and manifest props keys)
python3 tools/best-everywhere-delta/patch.py rollback /path/to/stage /path/to/data/baked
```

`EXPECT` in `tools/best-everywhere-delta-check.py` is `None` (accepts all-before or all-after, never mixed) until the main thread installs the staged bake and flips it to `'after'`.
