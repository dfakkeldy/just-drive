# West Bay corridor-shaping delta

Shapes the 1 m ground under West Bay public roads with `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`. Keeps all road lines, road IDs, buildings, trees, props, mailboxes, streams, cemeteries, paved tiles, the quarry stunt course and keep box (`630200-633200 E, 5061400-5066500 N`), the installed track 263 trough fix (`7/78_76.png`, `8/156_152.png`), and byte-identical neighbour terrain seams (`E=628364` with Canso Causeway / Troy, `N=5060324` and `E=640652` with Point Tupper, `N=5070564` and `E=632460` with Judique) intact.

## What changes

- Replaces 1,420 L7 and L8 height tiles under `areas/westbay/` (443 at L7, 977 at L8).
- Updates `areas/westbay/building-foundations.json` (24 of 1,348 buildings adjusted; `building-terrain-audit.py --verify`: `0` of `1,348` failures) and `areas/westbay/bridge-decks.bin` (`275,432 -> 274,176` bytes; 80 spans).
- Owns only the `height` key in `areas/westbay/manifest.json` (adds `min: -4.510000000000005`, `max: 329.51`). Unrelated manifest keys from earlier or later deltas survive install and rollback.
- Keeps unshaped tracks (`260.1 km`), both track 263 tiles, and the quarry keep box untouched.

## Main-thread install and rollback

Verify the staged delta and live land (pass the real WD delta path, not a symlink):

```bash
python3 tools/westbay-corridor-delta/patch.py verify <REAL_DELTA_DIR> data/baked
python3 tools/westbay-corridor-delta-check.py --land
```

Install into live `data/baked` (backs up replaced files into `<REAL_DELTA_DIR>/before/`):

```bash
python3 tools/westbay-corridor-delta/patch.py install <REAL_DELTA_DIR> data/baked
```

Roll back to the exact prior state:

```bash
python3 tools/westbay-corridor-delta/patch.py rollback <REAL_DELTA_DIR> data/baked
```
