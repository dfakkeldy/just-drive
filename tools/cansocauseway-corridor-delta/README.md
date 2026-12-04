# Canso Causeway corridor-shaping delta

Shapes the 1 m ground under Canso Causeway and Troy public roads and the Ceilidh Coastal Trail with `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`, preserving all road lines, road IDs, buildings, trees, props, streams, cemeteries, paved tiles, and byte-identical neighbour terrain seams (`E=628364` with West Bay and `N=5060324` with Point Tupper).

## What changes

- Replaces 767 L7 and L8 height tiles under `areas/cansocauseway/`.
- Updates `areas/cansocauseway/building-foundations.json` (`building-terrain-audit.py --verify`: `0` of `1,090` failures) and `areas/cansocauseway/bridge-decks.bin` (`101,176 -> 92,968` bytes).
- Owns only the `height` key in `areas/cansocauseway/manifest.json` (unchanged `min: -4.0`, `max: 334.72`). Unrelated manifest keys from earlier or later deltas survive install and rollback.
- Keeps unshaped tracks (`107.4 km`) and all hand-built site keep boxes untouched.

## Main-thread install and rollback

Verify the staged delta and live land (pass the real WD delta path, not a symlink):

```bash
python3 tools/cansocauseway-corridor-delta/patch.py verify <REAL_DELTA_DIR> data/baked
python3 tools/cansocauseway-corridor-delta-check.py --land
```

Install into live `data/baked` (backs up replaced files into `<REAL_DELTA_DIR>/before/`):

```bash
python3 tools/cansocauseway-corridor-delta/patch.py install <REAL_DELTA_DIR> data/baked
```

Roll back to the exact prior state:

```bash
python3 tools/cansocauseway-corridor-delta/patch.py rollback <REAL_DELTA_DIR> data/baked
```
