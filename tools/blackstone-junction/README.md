# Blackstone Road junction land delta

The delta adds two level-5 tiles on the existing Mabou grid. Blackstone Road
reaches the junction with West Lake Ainslie Road. The playable extension
stops shortly past the junction so the player can turn around there.

The manifest keeps the original Mabou box and adds a separate playable
rectangle. Existing road and building IDs stay stable. The existing
Blackstone Road line joins new road pieces at its surveyed endpoint. The delta also adds the
surveyed side roads, driveways, bridge decks and LiDAR building
measurements with default finishes. Missing
LiDAR over Lake Ainslie uses the coarser terrain and its adjacent valid
lake surface height.

From the main checkout, use these commands with the staged delta folder.

```sh
delta=data/work/bakes/blackstone-junction-1453/delta
python3 tools/blackstone-junction/patch.py verify "$delta" data/baked
python3 tools/blackstone-junction/patch.py install "$delta" data/baked
python3 tools/blackstone-junction/patch.py verify "$delta" data/baked
```

The main thread runs installation after the code merges. Use these commands to restore the
previous files and manifest keys.

```sh
python3 tools/blackstone-junction/patch.py rollback "$delta" data/baked
python3 tools/blackstone-junction/patch.py verify "$delta" data/baked
```
