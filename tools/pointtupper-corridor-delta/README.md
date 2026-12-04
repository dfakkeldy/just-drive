# Point Tupper corridor-shaping delta

Shapes the 1 m ground under Point Tupper, Port Hawkesbury, and Cleveland public roads and the Ceilidh Coastal Trail with `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`, keeping Industrial Park Road (road 107, `halfWidth=3.6 m`, double-yellow), all 70 Cleveland L5 tiles and 1,522 road IDs, all hand-built site keep boxes, and byte-identical neighbour terrain seams intact.

## What changes

- Replaces 1,300 L7/L8 height tiles and adds 5 new L8 height tiles (`8/147_214`, `147_215`, `148_214`, `149_213`, `149_214`) plus 4 matching L8 road-field tiles (`8/147_215.r.png`, `148_214.r.png`, `149_213.r.png`, `149_214.r.png`) along widened Industrial Park Road (road 107).
- Relocates the single Railroad 200 utility pole (`road=200, n=3`) that stood `1.4 m` from Industrial Park Road onto Railroad 200's opposite shoulder (`9.02 m` clear of Road 107, `5.80 m` from Railroad 200, `65.49 m` from the nearest pole), keeping all 988 rural mailboxes, 0 Port Hawkesbury mailboxes, and all 1,727 service drops identical.
- Updates `areas/pointtupper/building-foundations.json` (`building-terrain-audit.py --verify`: `0` of `3,412` failures) and `areas/pointtupper/bridge-decks.bin` (`184,184 -> 178,176` bytes).
- Owns only the `height`, `levels`, and `roads` keys in `areas/pointtupper/manifest.json` so unrelated manifest keys survive install and rollback.

## Main-thread install and rollback

Verify the staged delta and live land (pass the real WD delta path, not a symlink):

```bash
python3 tools/pointtupper-corridor-delta/patch.py verify <REAL_DELTA_DIR> data/baked
python3 tools/pointtupper-corridor-delta-check.py --land
```

Install into live `data/baked` (backs up replaced files into `<REAL_DELTA_DIR>/before/`):

```bash
python3 tools/pointtupper-corridor-delta/patch.py install <REAL_DELTA_DIR> data/baked
```

Roll back to the exact prior state:

```bash
python3 tools/pointtupper-corridor-delta/patch.py rollback <REAL_DELTA_DIR> data/baked
```
