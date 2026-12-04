# Port Hood corridor-shaping delta

Shapes the 1 m ground (L7 and L8 height tiles) under Port Hood public roads and the rail trail using `MMM_ROAD_GROUND=1 pipeline/24_bake_corridor.py`. Keeps all road lines, road IDs, buildings, trees, props, streams, cemeteries, paved tiles, and hand-built site keep boxes unchanged.

## Contents

- Changed L7 and L8 height tiles under `areas/porthood/7/` and `areas/porthood/8/` (783 PNGs).
- Re-pinned `areas/porthood/building-foundations.json` (zero buildings exceed the foundation threshold in `tools/building-terrain-audit.py`).
- Re-baked `areas/porthood/bridge-decks.bin` (matches `web/src/bridge-decks-assets.ts` `alt` descriptor).
- Owned `areas/porthood/manifest.json` key: `height` (`min: -4.0`, `max: 430.74`).

## Commands

Pass the real delta directory path (not a symlinked `data/work/bakes` path) to `patch.py`.

```bash
# Verify staged delta and baked land state (before or after)
python3 tools/porthood-corridor-delta/patch.py verify <REAL_DELTA_DIR> data/baked
python3 tools/porthood-corridor-delta-check.py --land

# Install (main thread only)
python3 tools/porthood-corridor-delta/patch.py install <REAL_DELTA_DIR> data/baked

# Roll back
python3 tools/porthood-corridor-delta/patch.py rollback <REAL_DELTA_DIR> data/baked
```
