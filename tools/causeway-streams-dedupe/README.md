# Canso Causeway streams deduplication delta

Re-bakes `areas/cansocauseway/streams.json` and its derived `areas/cansocauseway/bridge-decks.bin` to remove duplicate brook runs and culverts introduced in #226.

## What changes

- `areas/cansocauseway/streams.json`: re-baked with `pipeline/31_bake_streams.py` from the consistent 11 Nov provincial vectors (`cansocauseway` + `westbay` + `pointtupper`, filtered to `CANSOCAUSEWAY.fetch_box` and deduplicated by `OBJECTID` and canonical geometry). Drops 70 duplicate/split-duplicate brook runs (318 -> 248, 92.3 km -> 66.4 km) and 22 duplicate culverts (117 -> 95; 92 unique `streamCrossings()` vs 113 before). Fixes the three diameter conflicts from double-counted `upstream_lengths()` (Road 80: 0.6 m, Highway 105 / Lamey Brook road 40: 1.8 m, North Little River road 671: 0.9 m).
- `areas/cansocauseway/bridge-decks.bin`: re-baked by `tools/bridge-decks-bake.mjs` so its `streamsHash` header matches the deduplicated `streams.json` (26 spans, 101,176 bytes).
- `areas/cansocauseway/manifest.json`: updates only the `streams` key (`count: 248`, `culverts: 95`, `km: 66.4`). Every other file and manifest key stays unchanged.

## Main-thread install and rollback

Verify the staged delta and live land:

```bash
python3 tools/causeway-streams-dedupe/patch.py verify data/work/bakes/causeway-streams-dedupe data/baked
```

Install into live `data/baked` (backs up replaced files into `data/work/bakes/causeway-streams-dedupe/before/`):

```bash
python3 tools/causeway-streams-dedupe/patch.py install data/work/bakes/causeway-streams-dedupe data/baked
```

Roll back to the exact prior state:

```bash
python3 tools/causeway-streams-dedupe/patch.py rollback data/work/bakes/causeway-streams-dedupe data/baked
```
